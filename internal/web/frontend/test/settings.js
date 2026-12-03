// The settings page's DOM as the dashboard finds it, for the tests that run its
// init (initSettingsPage) or its load and save functions against it.
//
// The markup carries the ids and attributes of templates/settings.html that the
// tested behaviour reads, on plain elements: no SVGs, and no panels whose setup
// returns early when its elements are missing (providers, SMTP, push, overrides,
// the menubar shells), which is why nothing here covers them. Only two classes are
// there: `settings-page` is what initSettingsPage marks `data-ready`, and the tab
// is found by `.settings-tab[data-tab="menubar"]`. Both are kept because they make
// initSettingsPage's first await wait on a real request.
import { vi } from 'vitest';

export function mountSettingsPage() {
  const page = document.createElement('div');
  page.className = 'settings-page';
  page.innerHTML = `
    <button class="settings-tab" data-tab="menubar" role="tab" aria-selected="false" hidden>Menubar</button>
    <div id="panel-menubar" hidden></div>
    <select id="settings-timezone"><option value="">Browser Default</option></select>
    <span id="settings-timezone-hint"></span>
    <input type="password" id="settings-current-password">
    <input type="password" id="settings-new-password">
    <input type="password" id="settings-confirm-password">
    <button id="password-save-btn" type="button">Update Password</button>
    <div id="settings-password-feedback" hidden></div>
    <input type="checkbox" id="channel-email" checked>
    <input type="checkbox" id="channel-push">
    <input type="checkbox" id="channel-webhook">
    <div id="webhook-config-section" hidden>
      <input type="url" id="webhook-url">
      <input type="password" id="webhook-token">
      <span id="webhook-token-hint">Stored encrypted. Leave blank to keep the saved token.</span>
      <textarea id="webhook-headers"></textarea>
      <input type="number" id="webhook-timeout" value="5">
      <input type="number" id="webhook-retries" value="2">
      <input type="checkbox" id="webhook-event-warning" checked>
      <input type="checkbox" id="webhook-event-critical" checked>
      <input type="checkbox" id="webhook-event-reset">
      <input type="checkbox" id="webhook-event-auth-error">
      <input type="checkbox" id="webhook-event-reset-credit-expiry">
      <input type="checkbox" id="webhook-event-starter-success">
      <input type="checkbox" id="webhook-event-starter-failure">
      <button id="webhook-test-btn" type="button">Send Test Webhook</button>
      <span id="webhook-test-result"></span>
    </div>
    <input type="number" id="threshold-warning" value="80">
    <input type="number" id="threshold-critical" value="95">
    <input type="range" id="threshold-warning-slider" min="0" max="100" value="80">
    <input type="range" id="threshold-critical-slider" min="0" max="100" value="95">
    <input type="checkbox" id="notify-warning" checked>
    <input type="checkbox" id="notify-critical" checked>
    <input type="checkbox" id="notify-reset" checked>
    <input type="checkbox" id="notify-auth-error">
    <input type="checkbox" id="notify-reset-credit-expiry" checked>
    <input type="checkbox" id="notify-repeat">
    <input type="number" id="notify-cooldown" value="30">
    <div id="settings-feedback" hidden></div>
    <button id="settings-save-btn" type="button">Save Settings</button>
  `;
  document.body.append(page);
  return page;
}

// The capabilities answer keeps the page off the menubar path (only darwin has
// one), so the menubar settings loads add no further elements or requests.
const ANSWERS = { '/api/capabilities': { platform: 'linux' } };

export function answer(url, body) {
  return { ok: true, status: 200, json: async () => body ?? ANSWERS[url] ?? {} };
}

export function stubSettingsAPI(settings) {
  const answers = { ...ANSWERS, '/api/settings': settings };
  const mock = vi.fn(async (url) => answer(url, answers[url]));
  vi.stubGlobal('fetch', mock);
  return mock;
}

// The page's click handlers are async: a click returns before their fetch settles,
// so a test that clicks one drains to the next macrotask, where every await the
// handler has taken has resumed. A fixed count of Promise.resolve() hops would put
// the test in a race with the handler: too few and an "it was not sent" check
// passes before the send happens.
export async function settle() {
  await new Promise((resolve) => setImmediate(resolve));
}
