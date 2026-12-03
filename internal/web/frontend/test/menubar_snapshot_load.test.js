// What loading a snapshot does to the cache and to the screen: a successful
// fetch replaces the last good entry, a failed one leaves it in place so the
// next open still paints instantly, and startup paints the cached snapshot
// before it fetches. A cache entry that cannot be painted must not wedge the
// popover either, so init drops it and fetches anyway.
//
// The page and its loading come from ./menubar.js, so localStorage and the DOM
// are happy-dom's; only the network is stubbed.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { mountMenubar, newKeys, resetMenubar, seedSnapshotCache, storageKeys, stubFetch } from './menubar.js';

const { init, loadSnapshot, readCachedSnapshot, state, writeCachedSnapshot } = await mountMenubar();

beforeEach(() => {
  // Nothing runs late: the page's fetch path schedules a deadline and its
  // render path an animation frame.
  vi.useFakeTimers();
});

afterEach(resetMenubar);

// A card the renderer accepts, as the server sends it.
function providerCard(overrides) {
  return {
    id: 'codex',
    label: 'Codex',
    base_provider: 'codex',
    status: 'healthy',
    highest_percent: 40,
    quotas: [],
    ...overrides,
  };
}

function snapshot(providers = [providerCard()]) {
  return { generated_at: '2026-01-01T00:00:00Z', providers };
}

function body() {
  return document.getElementById('menubar-body');
}

// holdRequests starts the page and keeps every request pending, so a test can
// look at what it painted before the answers land. The two endpoints answer
// differently, so answer() reads the url.
function holdRequests() {
  const held = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((url) => new Promise((resolve) => held.push({ url, resolve }))),
  );
  return held;
}

function answer(held, summary) {
  for (const { url, resolve } of held.splice(0)) {
    resolve({
      ok: true,
      json: async () => (url.endsWith('/api/menubar/preferences') ? { providers: [] } : summary),
    });
  }
}

describe('loadSnapshot and the cache', () => {
  it('writes the cache when the answer arrives', async () => {
    stubFetch(async () => ({ ok: true, json: async () => snapshot() }));

    await loadSnapshot();

    expect(readCachedSnapshot().providers[0].id).toBe('codex');
  });

  it('leaves the last good entry behind when the network fails', async () => {
    const good = snapshot([providerCard({ id: 'good' })]);
    const before = storageKeys();
    stubFetch(async () => ({ ok: true, json: async () => good }));
    await loadSnapshot();
    // The entry the successful load added, so the comparison below reads the
    // cache and not one of the page's preference entries.
    const [key] = newKeys(before);
    const stored = localStorage.getItem(key);

    stubFetch(async () => {
      throw new Error('offline');
    });
    await loadSnapshot();

    expect(localStorage.getItem(key)).toBe(stored);
    expect(readCachedSnapshot().providers[0].id).toBe('good');
    expect(state.error).toBe('offline');
  });

  it('leaves the last good entry behind when the response is not ok', async () => {
    const good = snapshot([providerCard({ id: 'good' })]);
    const before = storageKeys();
    stubFetch(async () => ({ ok: true, json: async () => good }));
    await loadSnapshot();
    const [key] = newKeys(before);
    const stored = localStorage.getItem(key);

    stubFetch(async () => ({ ok: false, status: 503 }));
    await loadSnapshot();

    expect(localStorage.getItem(key)).toBe(stored);
    expect(state.error).toContain('503');
  });
});

describe('init', () => {
  it('paints the cached snapshot before the first fetch lands', async () => {
    const cached = snapshot([providerCard({ id: 'cached' })]);
    writeCachedSnapshot(cached);
    const held = holdRequests();

    const started = init();

    // The paint is synchronous, so the popover shows the last known card while
    // the summary is still in flight instead of its placeholder.
    expect(state.snapshot).toEqual(cached);
    expect(body().querySelector('.provider-card')).not.toBeNull();
    expect(body().querySelector('.provider-card').textContent).toContain('Codex');

    answer(held, snapshot([providerCard({ id: 'fresh' })]));
    await started;

    expect(state.snapshot.providers[0].id).toBe('fresh');
    expect(readCachedSnapshot().providers[0].id).toBe('fresh');
  });

  it('drops an entry the renderer cannot read and fetches anyway', async () => {
    const key = seedSnapshotCache(writeCachedSnapshot, { providers: [null] });
    const held = holdRequests();

    const started = init();

    expect(state.snapshot).toBeNull();
    expect(localStorage.getItem(key)).toBeNull();
    expect(held.length).toBe(2);

    answer(held, snapshot([providerCard({ id: 'fresh' })]));
    await started;

    expect(state.snapshot.providers[0].id).toBe('fresh');
  });

  it('drops an entry whose first paint throws and fetches anyway', async () => {
    const key = seedSnapshotCache(writeCachedSnapshot, snapshot());
    const held = holdRequests();
    // A real paint failure: render() drives the settings panel's class list,
    // so one throwing call puts the popover in the state a broken render
    // leaves it in.
    const panel = document.getElementById('settings-panel');
    vi.spyOn(panel.classList, 'toggle').mockImplementationOnce(() => {
      throw new Error('render failed');
    });

    const started = init();

    expect(state.snapshot).toBeNull();
    expect(state.loading).toBe(true);
    expect(localStorage.getItem(key)).toBeNull();
    expect(body().textContent).toContain('Fetching quota snapshot');

    answer(held, snapshot([providerCard({ id: 'fresh' })]));
    await started;

    expect(state.snapshot.providers[0].id).toBe('fresh');
  });
});
