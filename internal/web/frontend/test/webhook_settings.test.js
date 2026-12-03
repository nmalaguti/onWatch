// The webhook section of the settings page: the "Name: value" lines the headers
// textarea takes, the round trip between the saved settings and the form, the
// delivery-channel toggle, and the test button.
//
// The token is write-only: the server masks it, so a load must leave the field
// empty and only say whether a token is stored, and a save must not send the
// masked value back.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { resetDashboard } from './dashboard.js';
import { answer, mountSettingsPage, settle, stubSettingsAPI } from './settings.js';

const { gatherSettings, initSettingsPage, loadSettings } = globalThis;

beforeEach(() => {
  // The feedback lines hide themselves on a 5 s timer; a fake one keeps them from
  // outliving the test.
  vi.useFakeTimers({ toFake: ['setTimeout'] });
});

afterEach(() => {
  resetDashboard();
});

// Every event flag and the checkbox it belongs to. A flag that is wired to the
// wrong box, or read from one, is invisible while the others are also set, so
// each is loaded and collected on its own below.
const EVENT_FIELDS = [
  ['warning', '#webhook-event-warning'],
  ['critical', '#webhook-event-critical'],
  ['reset', '#webhook-event-reset'],
  ['auth_error', '#webhook-event-auth-error'],
  ['reset_credit_expiry', '#webhook-event-reset-credit-expiry'],
  ['starter_success', '#webhook-event-starter-success'],
  ['starter_failure', '#webhook-event-starter-failure'],
];

const ALL_EVENTS_OFF = {
  warning: false,
  critical: false,
  reset: false,
  auth_error: false,
  reset_credit_expiry: false,
  starter_success: false,
  starter_failure: false,
};

// A saved webhook as /api/settings answers it. Its values are all off their
// defaults (9 s, 0 retries, warning off) so a field that is not loaded, or
// collected from what the page started with, cannot pass.
const SAVED_WEBHOOK = {
  url: 'http://localhost:8080/onwatch',
  bearer_token_set: true,
  headers: { 'X-Title': 'onWatch alert', 'X-Priority': 'high' },
  timeout_seconds: 9,
  retries: 0,
  events: { ...ALL_EVENTS_OFF, critical: true, reset: true, auth_error: true },
};

// loadedPage mounts the page and runs its init against one /api/settings answer,
// so the fields are filled by the page's own load rather than by the test.
async function loadedPage(settings) {
  const page = mountSettingsPage();
  stubSettingsAPI(settings);
  await initSettingsPage();
  return page;
}

// The settings requests the page saved (a PUT), bodies parsed: that is what the
// server would store.
function savedBodies(mock) {
  return mock.mock.calls
    .filter(([url, options]) => url === '/api/settings' && options?.method === 'PUT')
    .map(([, options]) => JSON.parse(options.body));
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
  expect(checked('#webhook-event-reset-credit-expiry')).toBe(false);
  expect(checked('#webhook-event-starter-success')).toBe(false);
  expect(checked('#webhook-event-starter-failure')).toBe(false);

  expect(gatherSettings().webhook).toEqual({
    url: SAVED_WEBHOOK.url,
    bearer_token: '',
    headers: SAVED_WEBHOOK.headers,
    timeout_seconds: 9,
    retries: 0,
    events: SAVED_WEBHOOK.events,
  });
});

it.each(EVENT_FIELDS)('loads and saves the %s flag on its own', async (key, id) => {
  const page = mountSettingsPage();
  const events = { ...ALL_EVENTS_OFF, [key]: true };
  stubSettingsAPI({ webhook: { ...SAVED_WEBHOOK, events } });

  await initSettingsPage();

  expect(page.querySelector(id).checked).toBe(true);
  const loaded = EVENT_FIELDS.map(([name, selector]) => `${name}=${page.querySelector(selector).checked}`);
  expect(loaded).toEqual(EVENT_FIELDS.map(([name]) => `${name}=${name === key}`));
  const collected = gatherSettings().webhook.events;
  expect(EVENT_FIELDS.map(([name]) => `${name}=${collected[name]}`)).toEqual(loaded);
});

it('turns every webhook flag off for a saved webhook that has no events', async () => {
  const page = mountSettingsPage();
  for (const [, id] of EVENT_FIELDS) page.querySelector(id).checked = true;
  stubSettingsAPI({ webhook: { url: SAVED_WEBHOOK.url } });

  await initSettingsPage();

  const checked = EVENT_FIELDS.filter(([, id]) => page.querySelector(id).checked);
  expect(checked).toEqual([]);
});

it('loads the defaults for a webhook that was never saved', async () => {
  const page = mountSettingsPage();
  // The page starts on the opposite of the defaults, so a value left as it was
  // cannot pass: the documented defaults are a 5 s timeout, 2 retries, no URL,
  // warning and critical on and the other five flags off.
  const DEFAULT_ON = ['warning', 'critical'];
  page.querySelector('#webhook-url').value = 'http://typed-before-load';
  page.querySelector('#webhook-timeout').value = '9';
  page.querySelector('#webhook-retries').value = '7';
  for (const [name, id] of EVENT_FIELDS) page.querySelector(id).checked = !DEFAULT_ON.includes(name);
  stubSettingsAPI({});

  await initSettingsPage();

  expect(page.querySelector('#webhook-url').value).toBe('');
  expect(page.querySelector('#webhook-timeout').value).toBe('5');
  expect(page.querySelector('#webhook-retries').value).toBe('2');
  const loaded = EVENT_FIELDS.map(([name, id]) => `${name}=${page.querySelector(id).checked}`);
  expect(loaded).toEqual(EVENT_FIELDS.map(([name]) => `${name}=${DEFAULT_ON.includes(name)}`));
});

it('loads a padded saved URL as the field holds it and sends it back unchanged', async () => {
  // A url input applies the HTML value sanitisation to what it is given, which
  // strips leading and trailing whitespace, so the padding never reaches the field
  // and a padded saved URL is collected as it reads.
  const page = await loadedPage({ webhook: { ...SAVED_WEBHOOK, url: '  http://localhost:8080/onwatch  ' } });

  expect(page.querySelector('#webhook-url').value).toBe('http://localhost:8080/onwatch');
  expect(gatherSettings().webhook.url).toBe('http://localhost:8080/onwatch');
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

it('unchecks the webhook channel when the saved settings leave it out', async () => {
  const page = mountSettingsPage();
  page.querySelector('#channel-webhook').checked = true;
  stubSettingsAPI({ notifications: { channels: {} } });

  await initSettingsPage();

  expect(page.querySelector('#channel-webhook').checked).toBe(false);
});

it('folds the webhook fields while the channel is off and unfolds them again', async () => {
  const page = await loadedPage({ notifications: { channels: { webhook: true } } });
  const section = page.querySelector('#webhook-config-section');
  expect(section.hidden).toBe(false);

  const toggle = page.querySelector('#channel-webhook');
  toggle.checked = false;
  toggle.dispatchEvent(new Event('change'));
  expect(section.hidden).toBe(true);

  toggle.checked = true;
  toggle.dispatchEvent(new Event('change'));
  expect(section.hidden).toBe(false);
});

it.each([
  { tokenSet: true, hint: 'A token is saved. Leave blank to keep it.' },
  { tokenSet: false, hint: 'Stored encrypted. Leave blank to keep the saved token.' },
])(
  'clears the token field and only reports one as saved (tokenSet=$tokenSet)',
  async ({ tokenSet, hint }) => {
    const page = mountSettingsPage();
    // Whatever the field and the hint hold before the load must not survive it:
    // the token comes from the person typing, never from the stored, masked value,
    // and the mount's hint is the text of one of the two branches.
    page.querySelector('#webhook-token').value = 'typed-before-load';
    page.querySelector('#webhook-token-hint').textContent = '';
    stubSettingsAPI({
      webhook: { ...SAVED_WEBHOOK, bearer_token: 'masked-value', bearer_token_set: tokenSet },
    });

    await initSettingsPage();

    expect(page.querySelector('#webhook-token').value).toBe('');
    expect(page.querySelector('#webhook-token-hint').textContent).toBe(hint);
    expect(gatherSettings().webhook.bearer_token).toBe('');
  },
);

it('never saves the masked token back, saves what was typed, and clears it on the next load', async () => {
  const page = mountSettingsPage();
  const mock = stubSettingsAPI({
    webhook: { ...SAVED_WEBHOOK, bearer_token: 'masked-value', bearer_token_set: true },
  });
  await initSettingsPage();

  page.querySelector('#settings-save-btn').click();
  await settle();

  const [first] = savedBodies(mock);
  expect(first.webhook.bearer_token).toBe('');
  // Only these two parts: the mount has no SMTP settings or provider toggles.
  expect(first.notifications.channels.webhook).toBe(false);
  const feedback = page.querySelector('#settings-feedback');
  expect(feedback.textContent).toBe(
    'Settings saved successfully. Reload the dashboard to apply tab order and names.',
  );
  expect(feedback.className).toBe('settings-feedback success');
  expect(feedback.hidden).toBe(false);

  page.querySelector('#webhook-token').value = 'test-token';
  page.querySelector('#settings-save-btn').click();
  await settle();

  const bodies = savedBodies(mock);
  expect(bodies).toHaveLength(2);
  expect(bodies[1].webhook.bearer_token).toBe('test-token');

  // The settings answer still carries the masked value, and a later load must not
  // put it (or anything else) back in the field. loadSettings is called directly
  // because a second initSettingsPage would wire the page's handlers twice.
  await loadSettings();
  expect(page.querySelector('#webhook-token').value).toBe('');
});

it('hides the previous save feedback while the next save is in flight', async () => {
  const page = mountSettingsPage();
  stubSettingsAPI({});
  await initSettingsPage();
  const feedback = page.querySelector('#settings-feedback');

  // A save that fails leaves its message up, which the next save must clear while
  // it runs: a stale "error" beside a save in progress reads as this one's.
  page.querySelector('#webhook-headers').value = 'X-Title onWatch alert';
  page.querySelector('#settings-save-btn').click();
  await settle();
  expect(feedback.hidden).toBe(false);

  page.querySelector('#webhook-headers').value = 'X-Title: onWatch alert';
  let release;
  const inFlight = new Promise((resolve) => {
    release = resolve;
  });
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url, options) => {
      if (url === '/api/settings' && options?.method === 'PUT') await inFlight;
      return answer(url, url === '/api/settings' ? {} : undefined);
    }),
  );

  page.querySelector('#settings-save-btn').click();
  await settle();
  expect(feedback.hidden).toBe(true);

  release();
  await settle();
  expect(feedback.hidden).toBe(false);
  expect(feedback.className).toBe('settings-feedback success');
});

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

  const button = page.querySelector('#webhook-test-btn');
  button.click();
  // The button is out of action while the request runs, or a second click would
  // send a second test.
  expect(button.disabled).toBe(true);
  expect(button.textContent).toBe('Sending...');
  await settle();
  expect(button.disabled).toBe(false);
  expect(button.textContent.trim()).toBe('Send Test Webhook');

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

  const button = page.querySelector('#webhook-test-btn');
  button.click();
  await settle();

  const result = page.querySelector('#webhook-test-result');
  expect(result.textContent).toBe('Network error.');
  expect(result.className).toBe('settings-test-result error');
  expect(button.disabled).toBe(false);
  expect(button.textContent.trim()).toBe('Send Test Webhook');
});
