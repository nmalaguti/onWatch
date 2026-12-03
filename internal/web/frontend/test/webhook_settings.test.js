// The webhook section of the settings page: the "Name: value" lines the headers
// textarea takes, the round trip between the saved settings and the form, the
// delivery-channel toggle, and the test button.
//
// The token is write-only: the server masks it, so a load must leave the field
// empty and only say whether a token is stored, and a save must not send the
// masked value back.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { resetDashboard } from './dashboard.js';
import { mountSettingsPage, settle, stubSettingsAPI } from './settings.js';

const { gatherSettings, initSettingsPage } = globalThis;

beforeEach(() => {
  // The feedback lines hide themselves on a 5 s timer; a fake one keeps them from
  // outliving the test.
  vi.useFakeTimers({ toFake: ['setTimeout'] });
});

afterEach(() => {
  resetDashboard();
});

// A saved webhook as /api/settings answers it. Its values are all off their
// defaults (9 s, 0 retries, warning off) so a field that is not loaded, or
// collected from what the page started with, cannot pass.
const SAVED_WEBHOOK = {
  url: 'http://localhost:8080/onwatch',
  bearer_token_set: true,
  headers: { 'X-Title': 'onWatch alert', 'X-Priority': 'high' },
  timeout_seconds: 9,
  retries: 0,
  events: {
    warning: false,
    critical: true,
    reset: true,
    auth_error: true,
    reset_credit_expiry: true,
    starter_success: true,
    starter_failure: true,
  },
};

// loadedPage mounts the page and runs its init against one /api/settings answer,
// so the fields are filled by the page's own load rather than by the test.
async function loadedPage(settings) {
  const page = mountSettingsPage();
  stubSettingsAPI(settings);
  await initSettingsPage();
  return page;
}

it('takes one "Name: value" per line and reports a line it cannot parse', () => {
  const page = mountSettingsPage();
  const headers = (text) => {
    page.querySelector('#webhook-headers').value = text;
    return gatherSettings().webhook.headers;
  };

  expect(headers('X-Title: onWatch alert\nX-Priority: high')).toEqual({
    'X-Title': 'onWatch alert',
    'X-Priority': 'high',
  });
  // Blank and whitespace-only lines separate pairs without becoming one.
  expect(headers('\nX-Title: onWatch alert\n   \n')).toEqual({ 'X-Title': 'onWatch alert' });
  // The name and the value are trimmed, and only the first colon separates them,
  // so a URL keeps its own.
  expect(headers('  X-Title :  onWatch alert  ')).toEqual({ 'X-Title': 'onWatch alert' });
  expect(headers('Endpoint: http://localhost:8080/x?a=b:c')).toEqual({
    Endpoint: 'http://localhost:8080/x?a=b:c',
  });
  // A repeated name is not an error; the later line wins.
  expect(headers('X-Tag: one\nX-Tag: two')).toEqual({ 'X-Tag': 'two' });
  expect(headers('')).toEqual({});

  // A line with no colon, or one with no name before its colon, is refused rather
  // than skipped, so a typo cannot silently drop a header.
  const refusal = 'Custom headers must use "Name: value" on each line.';
  for (const bad of ['X-Title onWatch alert', ': onWatch alert', 'First: ok\nbroken']) {
    page.querySelector('#webhook-headers').value = bad;
    expect(() => gatherSettings()).toThrow(refusal);
  }
});

it('reports a header it cannot parse from a save instead of sending it', async () => {
  const page = await loadedPage({});
  const mock = globalThis.fetch;
  const requestsBefore = mock.mock.calls.length;

  page.querySelector('#webhook-headers').value = 'X-Title onWatch alert';
  page.querySelector('#settings-save-btn').click();
  await settle();

  const feedback = page.querySelector('#settings-feedback');
  expect(feedback.textContent).toBe('Custom headers must use "Name: value" on each line.');
  expect(feedback.className).toBe('settings-feedback error');
  expect(feedback.hidden).toBe(false);
  expect(mock.mock.calls).toHaveLength(requestsBefore);
});

it('loads every webhook field from the saved settings and collects the same values back', async () => {
  const page = await loadedPage({ webhook: SAVED_WEBHOOK });

  expect(page.querySelector('#webhook-url').value).toBe(SAVED_WEBHOOK.url);
  expect(page.querySelector('#webhook-timeout').value).toBe('9');
  expect(page.querySelector('#webhook-retries').value).toBe('0');
  expect(page.querySelector('#webhook-headers').value).toBe('X-Title: onWatch alert\nX-Priority: high');
  const checked = (id) => page.querySelector(id).checked;
  expect(checked('#webhook-event-warning')).toBe(false);
  expect(checked('#webhook-event-critical')).toBe(true);
  expect(checked('#webhook-event-reset')).toBe(true);
  expect(checked('#webhook-event-auth-error')).toBe(true);
  expect(checked('#webhook-event-reset-credit-expiry')).toBe(true);
  expect(checked('#webhook-event-starter-success')).toBe(true);
  expect(checked('#webhook-event-starter-failure')).toBe(true);

  expect(gatherSettings().webhook).toEqual({
    url: SAVED_WEBHOOK.url,
    bearer_token: '',
    headers: SAVED_WEBHOOK.headers,
    timeout_seconds: 9,
    retries: 0,
    events: SAVED_WEBHOOK.events,
  });
});

it('saves the webhook channel from its checkbox, on and off', () => {
  const page = mountSettingsPage();
  const toggle = page.querySelector('#channel-webhook');

  expect(gatherSettings().notifications.channels.webhook).toBe(false);
  toggle.checked = true;
  expect(gatherSettings().notifications.channels.webhook).toBe(true);
  toggle.checked = false;
  expect(gatherSettings().notifications.channels.webhook).toBe(false);
});

it('unfolds the webhook fields only while the webhook channel is on', async () => {
  const page = await loadedPage({ notifications: { channels: { webhook: true } } });
  const section = page.querySelector('#webhook-config-section');
  expect(section.hidden).toBe(false);

  const toggle = page.querySelector('#channel-webhook');
  toggle.checked = false;
  toggle.dispatchEvent(new Event('change'));
  expect(section.hidden).toBe(true);
});

it.each([
  { tokenSet: true, hint: 'A token is saved. Leave blank to keep it.' },
  { tokenSet: false, hint: 'Stored encrypted. Leave blank to keep the saved token.' },
])(
  'clears the token field and only reports one as saved (tokenSet=$tokenSet)',
  async ({ tokenSet, hint }) => {
    const page = mountSettingsPage();
    // Whatever the field holds before the load must not survive it: the token
    // comes from the person typing, never from the stored, masked value.
    page.querySelector('#webhook-token').value = 'typed-before-load';
    stubSettingsAPI({
      webhook: { ...SAVED_WEBHOOK, bearer_token: 'masked-value', bearer_token_set: tokenSet },
    });

    await initSettingsPage();

    expect(page.querySelector('#webhook-token').value).toBe('');
    expect(page.querySelector('#webhook-token-hint').textContent).toBe(hint);
    expect(gatherSettings().webhook.bearer_token).toBe('');
  },
);

// The button answers with the message the server sent, or a wording for each
// outcome when it sent none, and the class says which one it was.
it.each([
  {
    name: 'a delivered test',
    reply: { success: true, message: 'Delivered to 1 endpoint.' },
    text: 'Delivered to 1 endpoint.',
    kind: 'success',
  },
  {
    name: 'a delivered test with no message',
    reply: { success: true },
    text: 'Test webhook delivered.',
    kind: 'success',
  },
  {
    name: 'a refused test',
    reply: { success: false, error: 'endpoint unreachable' },
    text: 'endpoint unreachable',
    kind: 'error',
  },
  { name: 'a refused test with no error', reply: { success: false }, text: 'Test failed.', kind: 'error' },
])('shows the answer to $name', async ({ reply, text, kind }) => {
  const page = mountSettingsPage();
  const mock = vi.fn(async (url) =>
    url === '/api/settings/webhook/test'
      ? { ok: true, status: 200, json: async () => reply }
      : { ok: true, status: 200, json: async () => ({ platform: 'linux' }) },
  );
  vi.stubGlobal('fetch', mock);
  await initSettingsPage();

  page.querySelector('#webhook-test-btn').click();
  await settle();

  // The test uses the saved configuration (the page says so), so it carries no
  // body: a request with the fields in it would test something without saying it.
  const test = mock.mock.calls.filter(([url]) => url === '/api/settings/webhook/test');
  expect(test).toHaveLength(1);
  expect(test[0][1]).toMatchObject({ method: 'POST' });
  expect(test[0][1].body).toBeUndefined();
  const result = page.querySelector('#webhook-test-result');
  expect(result.textContent).toBe(text);
  expect(result.className).toBe(`settings-test-result ${kind}`);
});

it('reports a test that never reaches the server as a network error', async () => {
  const page = mountSettingsPage();
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url) => {
      if (url === '/api/settings/webhook/test') throw new Error('connection refused');
      return { ok: true, status: 200, json: async () => ({ platform: 'linux' }) };
    }),
  );
  await initSettingsPage();

  page.querySelector('#webhook-test-btn').click();
  await settle();

  const result = page.querySelector('#webhook-test-result');
  expect(result.textContent).toBe('Network error.');
  expect(result.className).toBe('settings-test-result error');
});
