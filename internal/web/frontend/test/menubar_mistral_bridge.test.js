// The quick view's bridge to the recovery controller: a native host replays a
// status through window.__onwatchBrowserGrantResult and drives the popover's show
// path through window.__onwatchMenubarRefresh. Neither may fetch the snapshot
// twice, and a new completion must bring a fresh one.
//
// The page is the real one and builds the real controller, because the static
// script is loaded before it; only the network is a stub, so the assertions count
// snapshot requests instead of reading the page's internals.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { mountMenubar, resetMenubar } from './menubar.js';

// Before the mount: legacy.js picks the controller up when it is imported.
await import('../../static/mistral-recovery.js');

await mountMenubar();

beforeEach(() => {
  // The controller's retry watch and the page's fetch deadline are timers; no
  // test here advances them, so nothing fires behind a later test's back.
  vi.useFakeTimers();
});

afterEach(() => {
  // The popover closes between tests. The file mounts the controller once, and
  // its retry watch is a timer id on that instance: resetMenubar discards the
  // fake clock, which would leave the id set and the next test's watch refusing
  // to arm.
  window.dispatchEvent(new Event('pagehide'));
  resetMenubar();
});

// stubPageFetch records every request and answers both endpoints, so a test
// counts the snapshot fetches the page made.
function stubPageFetch() {
  const urls = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url) => {
      urls.push(String(url));
      return { ok: true, headers: { get: () => null }, json: async () => ({ providers: [] }) };
    }),
  );
  return urls;
}

const summaryFetches = (urls) => urls.filter((url) => url.endsWith('/api/menubar/summary'));
const preferenceFetches = (urls) => urls.filter((url) => url.endsWith('/api/menubar/preferences'));

// flush drains the page's promise chain: a refresh is started with void, so
// there is no promise to await.
async function flush() {
  for (let round = 0; round < 20; round += 1) {
    await Promise.resolve();
  }
}

describe('the native grant bridge', () => {
  it('fetches no snapshot for a replayed status', async () => {
    const urls = stubPageFetch();

    window.__onwatchBrowserGrantResult('cancelled', false);
    await flush();

    expect(urls).toEqual([]);
  });

  it('refreshes the page once from the show path', async () => {
    const urls = stubPageFetch();
    window.__onwatchBrowserGrantResult('cancelled', false);

    window.__onwatchMenubarRefresh();
    await flush();

    expect(summaryFetches(urls)).toHaveLength(1);
    expect(preferenceFetches(urls)).toHaveLength(1);
  });

  it('fetches the snapshot when a completion reports retrying', async () => {
    const urls = stubPageFetch();

    window.__onwatchBrowserGrantResult('retrying', true);
    await flush();

    expect(summaryFetches(urls)).toHaveLength(1);
  });
});
