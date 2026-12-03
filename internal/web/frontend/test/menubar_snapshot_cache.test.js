// The snapshot cache is one versioned localStorage entry: written on every
// successful fetch, read on load for an instant first paint, and cleared when
// it is corrupt or was written by a different version. A version-1 entry can be
// valid JSON and still be structurally corrupt - providers:[null] passes a
// shallow "providers is an array" check and then the first sort dereferences
// item.id - so the reader validates the nested card and quota shapes the
// renderer needs.
//
// The page and the cache functions come from ./menubar.js, so localStorage is
// happy-dom's own and nothing here is faked.
import { afterEach, describe, expect, it } from 'vitest';

import { mountMenubar, newKeys, resetMenubar, seedSnapshotCache, storageKeys } from './menubar.js';

const { readCachedSnapshot, restoreCachedSnapshot, state, writeCachedSnapshot } = await mountMenubar();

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

// seedSnapshotCache stores an entry as another writer would have left it: the
// writer here refuses exactly the entries the tests below need to place.
const seed = (stored, options) => seedSnapshotCache(writeCachedSnapshot, stored, options);

describe('the cache entry', () => {
  it('round trips through one entry', () => {
    const before = storageKeys();
    const written = snapshot();

    writeCachedSnapshot(written);

    expect(readCachedSnapshot()).toEqual(written);
    expect(newKeys(before).length).toBe(1);
  });

  it('overwrites the entry instead of appending to it', () => {
    const before = storageKeys();

    writeCachedSnapshot(snapshot());
    const first = newKeys(before);
    writeCachedSnapshot(snapshot([providerCard({ id: 'anthropic' })]));

    // The same single key, rewritten: a second entry would show up as another
    // key here.
    expect(newKeys(before)).toEqual(first);
    expect(readCachedSnapshot().providers[0].id).toBe('anthropic');
  });

  it('reads nothing when there is no entry', () => {
    expect(readCachedSnapshot()).toBeNull();
  });

  it('clears an entry it cannot parse', () => {
    const key = seed(snapshot());
    localStorage.setItem(key, '{not json');

    expect(readCachedSnapshot()).toBeNull();
    expect(localStorage.getItem(key)).toBeNull();
  });

  it('clears an entry a different version wrote', () => {
    const key = seed(snapshot(), { version: 999 });

    expect(readCachedSnapshot()).toBeNull();
    expect(localStorage.getItem(key)).toBeNull();
  });

  it('clears an entry without a providers array', () => {
    const key = seed({ generated_at: 'x' });

    expect(readCachedSnapshot()).toBeNull();
    expect(localStorage.getItem(key)).toBeNull();
  });

  it('leaves the entry alone when the snapshot is not renderable', () => {
    const key = seed(snapshot());
    const stored = localStorage.getItem(key);

    writeCachedSnapshot(null);
    writeCachedSnapshot({});

    expect(localStorage.getItem(key)).toBe(stored);
  });
});

describe('an entry whose nested shape the renderer cannot read', () => {
  it.each([
    ['providers:[null]', { providers: [null] }],
    ['an empty provider id', { providers: [{ id: '', quotas: [] }] }],
    ['a provider without quotas', { providers: [{ id: 'codex' }] }],
    ['null quotas', { providers: [{ id: 'codex', quotas: null }] }],
    ['a null quota', { providers: [{ id: 'codex', quotas: [null] }] }],
    ['a string provider', { providers: ['codex'] }],
    ['a non-array providers field', { providers: 'codex' }],
  ])('is rejected and cleared for %s', (_label, stored) => {
    const key = seed(stored);

    expect(readCachedSnapshot()).toBeNull();
    expect(localStorage.getItem(key)).toBeNull();
  });

  it('accepts a provider with an empty quota list', () => {
    seed(snapshot());

    const cached = readCachedSnapshot();

    expect(cached).not.toBeNull();
    expect(cached.providers[0].id).toBe('codex');
  });

  it('accepts quota objects', () => {
    seed(snapshot([providerCard({ quotas: [{ key: 'weekly', label: 'Weekly', percent: 40 }] })]));

    const cached = readCachedSnapshot();

    expect(cached).not.toBeNull();
    expect(cached.providers[0].quotas[0].percent).toBe(40);
  });
});

describe('restoreCachedSnapshot', () => {
  it('paints the cached snapshot and clears the loading state', () => {
    const written = snapshot();
    writeCachedSnapshot(written);

    restoreCachedSnapshot();

    expect(state.snapshot).toEqual(written);
    expect(state.loading).toBe(false);
  });

  it('never replaces a snapshot already in memory', () => {
    writeCachedSnapshot(snapshot());
    state.snapshot = snapshot([providerCard({ id: 'fresh' })]);

    restoreCachedSnapshot();

    expect(state.snapshot.providers[0].id).toBe('fresh');
  });
});
