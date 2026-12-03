// The recovery script is a separate request, so it can fail on its own. The
// quick view must keep painting cards and answering its native hosts when it
// did not load: legacy.js then runs a stand-in controller that renders nothing
// and ignores the completions.
//
// static/mistral-recovery.js is deliberately not imported here, which is the
// state a failed request leaves the page in.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { mountMenubar, resetMenubar } from './menubar.js';

const { loadSnapshot } = await mountMenubar();

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(resetMenubar);

// The card the server sends for a provider whose browser folder is gone: the
// recovery controller is what would explain it and offer the retry.
function mistralCard() {
  return {
    id: 'mistral',
    label: 'Mistral',
    base_provider: 'mistral',
    status: 'healthy',
    highest_percent: 40,
    connection_status: 'reconnect',
    connection: { reason: 'no_session', canRetry: true },
    quotas: [{ key: 'five_hour', label: '5-Hour', percent: 40, status: 'healthy' }],
  };
}

function snapshot() {
  return { generated_at: '2026-01-01T00:00:00Z', providers: [mistralCard()] };
}

function stubSummary() {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({ ok: true, json: async () => snapshot() })),
  );
}

// flush drains the page's promise chain: a refresh is started with void.
async function flush() {
  for (let round = 0; round < 20; round += 1) {
    await Promise.resolve();
  }
}

describe('the quick view without the recovery script', () => {
  it('renders the provider card with no recovery markup', async () => {
    stubSummary();

    await loadSnapshot();

    const card = document.querySelector('.provider-card');
    expect(card.textContent).toContain('Mistral');
    expect(document.querySelector('.mistral-recovery')).toBeNull();
  });

  it('takes a native completion and a close without throwing', async () => {
    stubSummary();
    await loadSnapshot();
    // A native host on the action channel, so the close is taken there instead
    // of falling through to the page's browser path.
    const actions = [];
    vi.stubGlobal('webkit', {
      messageHandlers: { onwatchAction: { postMessage: (action) => actions.push(action) } },
    });

    expect(() => window.__onwatchBrowserGrantResult('cancelled')).not.toThrow();
    expect(() => document.getElementById('close-button').click()).not.toThrow();
    // The completion starts a snapshot of its own; let it settle in this test.
    await flush();

    expect(actions).toContain('close');
  });

  it('still refreshes from the show path', async () => {
    const urls = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url) => {
        urls.push(String(url));
        return { ok: true, json: async () => ({ providers: [] }) };
      }),
    );

    window.__onwatchMenubarRefresh();
    await flush();

    // One summary request: the stand-in controller in place of the script still
    // rides the page's own refresh, exactly once.
    expect(urls.filter((url) => url.endsWith('/api/menubar/summary'))).toHaveLength(1);
  });
});
