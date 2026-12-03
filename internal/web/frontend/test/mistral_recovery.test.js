// The Mistral recovery controller: what it paints, what a retry does to the
// network, and how a native grant completion moves it. static/mistral-recovery.js
// is a hand-written classic script rather than a module of the frontend bundle,
// so the test imports the file the server serves and drives the class it puts on
// window, as the dashboard and the quick view do.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

await import('../../static/mistral-recovery.js');

const MistralRecovery = window.MistralRecovery;

const ENDPOINT = '/watch/api/mistral/retry';

let controllers = [];

beforeEach(() => {
  // Polling, the request deadline and the retry watch are all timers; a test
  // that wants one to fire advances it itself.
  vi.useFakeTimers();
});

afterEach(() => {
  for (const recovery of controllers) {
    recovery.dispose();
  }
  controllers = [];
  vi.useRealTimers();
  vi.unstubAllGlobals();
  document.body.innerHTML = '';
});

// newRecovery builds a controller over a real element, so the click delegation
// and the document and window listeners are the ones the class installs.
function newRecovery(options = {}) {
  const root = document.createElement('div');
  document.body.append(root);
  const renders = vi.fn();
  const refreshes = vi.fn(async () => ({ canRetry: true }));
  const recovery = new MistralRecovery({
    root,
    endpoint: ENDPOINT,
    refresh: refreshes,
    render: renders,
    ...options,
  });
  controllers.push(recovery);
  return { recovery, renders, refreshes };
}

// renderMarkup paints a card and hands back its root, so the assertions read the
// elements instead of matching the markup string.
function renderMarkup(recovery, connection, status) {
  const card = document.createElement('div');
  card.innerHTML = recovery.markup(connection, status);
  return card;
}

function grantButton(card) {
  return card.querySelector('[data-mistral-grant]');
}

function retryButton(card) {
  return card.querySelector('[data-mistral-retry]');
}

// aGrantRequest is the native side's callback: the picker opened.
function aGrantRequest() {
  return vi.fn(() => true);
}

describe('the recovery card', () => {
  it('escapes a provider message so it stays text', () => {
    const { recovery } = newRecovery();

    const card = renderMarkup(
      recovery,
      { canRetry: true, reason: 'import_failed', message: '<script>private</script>' },
      'reconnect',
    );

    expect(card.querySelector('script')).toBeNull();
    expect(card.textContent).toContain('<script>private</script>');
  });
});

describe('a retry request', () => {
  it('posts once while a retry is already in flight and repaints around it', async () => {
    const { recovery, renders } = newRecovery();
    recovery.markup({ canRetry: true, reason: 'no_session' }, 'reconnect');
    const requests = [];
    let settle;
    vi.stubGlobal(
      'fetch',
      vi.fn((url, options) => {
        requests.push({ url, options });
        return new Promise((resolve) => {
          settle = resolve;
        });
      }),
    );

    const inFlight = recovery.retry();
    await recovery.retry();

    expect(requests).toHaveLength(1);
    expect(requests[0].url).toBe(ENDPOINT);
    expect(requests[0].options.method).toBe('POST');
    expect(requests[0].options.headers['X-Requested-With']).toBe('XMLHttpRequest');
    expect(renders).toHaveBeenCalledTimes(1);

    settle({ status: 202 });
    await inFlight;

    // Repainted once the request landed, so the card leaves its busy state.
    expect(renders).toHaveBeenCalledTimes(2);
  });

  it('leaves no timer behind when the view closes mid-request', async () => {
    const { recovery } = newRecovery();
    recovery.markup({ canRetry: true, reason: 'no_session' }, 'reconnect');
    let settle;
    vi.stubGlobal(
      'fetch',
      vi.fn(
        () =>
          new Promise((resolve) => {
            settle = resolve;
          }),
      ),
    );

    const inFlight = recovery.retry();
    window.dispatchEvent(new Event('pagehide'));
    settle({ status: 202 });
    await inFlight;

    expect(vi.getTimerCount()).toBe(0);
  });

  it('reports the server wait and refreshes once from the next poll', async () => {
    const { recovery, refreshes } = newRecovery();
    recovery.markup({ canRetry: true, reason: 'no_session' }, 'reconnect');
    // Not the fallback's 30: a value of its own is what shows the header is read.
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ status: 429, headers: { get: () => '45' } })),
    );

    await recovery.retry();

    expect(recovery.feedback).toContain('45');

    await recovery.tick();

    expect(refreshes).toHaveBeenCalledTimes(1);
  });

  it('leaves no timer behind when disposed', async () => {
    const { recovery } = newRecovery();
    recovery.markup({ canRetry: true, reason: 'no_session' }, 'reconnect');
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ status: 202 })),
    );

    await recovery.retry();
    expect(vi.getTimerCount()).toBeGreaterThan(0);

    recovery.dispose();

    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('granting browser access', () => {
  it('puts Grant Browser Access before Retry connection', () => {
    const { recovery } = newRecovery({ grant: aGrantRequest() });

    const card = renderMarkup(recovery, { reason: 'browser_access_denied', canRetry: true }, 'reconnect');

    const buttons = [...card.querySelectorAll('button')];
    expect(buttons[0]).toBe(grantButton(card));
    expect(buttons[0].textContent).toBe('Grant Browser Access');
    expect(buttons[1]).toBe(retryButton(card));
  });

  it('starts one grant request and disables the button while it runs', () => {
    const grant = aGrantRequest();
    const { recovery } = newRecovery({ grant });
    recovery.markup({ reason: 'browser_access_denied', canRetry: true }, 'reconnect');

    recovery.requestGrant();
    recovery.requestGrant();

    expect(grant).toHaveBeenCalledTimes(1);
    const card = renderMarkup(recovery, { reason: 'browser_access_denied', canRetry: true });
    expect(grantButton(card).hasAttribute('disabled')).toBe(true);
  });

  it('releases the page when the request is cancelled', () => {
    const { recovery } = newRecovery({ grant: aGrantRequest() });
    recovery.markup({ reason: 'browser_access_denied', canRetry: true }, 'reconnect');
    recovery.requestGrant();

    recovery.grantResult('cancelled');

    const card = renderMarkup(recovery, { reason: 'browser_access_denied', canRetry: true });
    expect(retryButton(card).hasAttribute('disabled')).toBe(false);
    expect(card.textContent).toContain('Browser access request cancelled');
  });

  it('releases an idle replay but keeps the feedback it should not clear', () => {
    const { recovery } = newRecovery({ grant: aGrantRequest() });
    recovery.markup({ reason: 'browser_access_denied', canRetry: true }, 'reconnect');
    recovery.requestGrant();
    recovery.grantResult('cancelled');
    // A page that missed the completion still believes a picker is open.
    recovery.granting = true;

    recovery.grantResult('idle');

    const released = renderMarkup(recovery, { reason: 'browser_access_denied', canRetry: true });
    expect(retryButton(released).hasAttribute('disabled')).toBe(false);

    recovery.grantResult('idle');

    const replayed = renderMarkup(recovery, { reason: 'browser_access_denied', canRetry: true });
    expect(replayed.textContent).toContain('Browser access request cancelled');
  });

  it('hides the grant button for a connection that cannot grant', () => {
    const { recovery } = newRecovery({ grant: aGrantRequest() });

    const card = renderMarkup(recovery, { reason: 'no_session', canRetry: true }, 'reconnect');

    // The card renders its retry, so an absent grant button is a decision.
    expect(retryButton(card)).not.toBeNull();
    expect(grantButton(card)).toBeNull();
  });

  it('does not resume polling for a closed view on a native completion', () => {
    const { recovery } = newRecovery({ grant: aGrantRequest() });
    recovery.markup({ reason: 'browser_access_denied', canRetry: true }, 'reconnect');
    recovery.requestGrant();

    recovery.grantResult('retrying');
    // The completion starts the watch, or there would be nothing to resume.
    expect(vi.getTimerCount()).toBe(1);

    // The popover closes; the native host then replays the completion.
    recovery.hide();
    expect(vi.getTimerCount()).toBe(0);

    recovery.grantResult('retrying');

    expect(vi.getTimerCount()).toBe(0);
  });

  it('releases the page when the native side reports retrying', async () => {
    const { recovery } = newRecovery({ grant: aGrantRequest() });
    recovery.markup({ reason: 'browser_access_denied', canRetry: true }, 'reconnect');
    recovery.requestGrant();
    const requests = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url) => {
        requests.push(String(url));
        return { status: 202 };
      }),
    );

    recovery.grantResult('retrying');

    const card = renderMarkup(recovery, { reason: 'browser_access_denied', canRetry: true });
    expect(retryButton(card).hasAttribute('disabled')).toBe(false);
    expect(card.textContent).not.toContain('Waiting for browser access');

    // The page is no longer waiting on the picker, so the button works again.
    await recovery.retry();
    expect(requests).toEqual([ENDPOINT]);

    recovery.dispose();

    expect(vi.getTimerCount()).toBe(0);
  });

  it('reports a browser that is still unavailable', () => {
    const { recovery } = newRecovery({ grant: aGrantRequest() });

    recovery.grantResult('unavailable');

    const card = renderMarkup(recovery, { reason: 'browser_access_denied', canRetry: true });
    expect(card.textContent).toContain('Browser access is still unavailable');
  });

  it('reports a retry that could not start and points at the retry button', () => {
    const { recovery } = newRecovery({ grant: aGrantRequest() });

    recovery.grantResult('retry_failed');

    const card = renderMarkup(recovery, { reason: 'browser_access_denied', canRetry: true });
    // The feedback element, not the card: the button's own label says it too.
    const feedback = card.querySelector('[role="status"]');
    expect(feedback.textContent).toContain('Could not start the retry');
    expect(feedback.textContent).toContain('Retry connection');
  });

  it('discards stale grant feedback on a healthy state', () => {
    const { recovery } = newRecovery({ grant: aGrantRequest() });
    recovery.markup({ reason: 'browser_access_denied', canRetry: true }, 'reconnect');
    recovery.grantResult('unavailable');

    const card = renderMarkup(recovery, { canRetry: true }, 'ok');

    expect(card.textContent).toBe('');
  });

  it('renders no grant button without a grant callback', () => {
    const { recovery } = newRecovery();

    const card = renderMarkup(recovery, { reason: 'browser_access_denied', canRetry: true }, 'reconnect');

    // The card renders its retry, so an absent grant button is a decision.
    expect(retryButton(card)).not.toBeNull();
    expect(grantButton(card)).toBeNull();
  });
});
