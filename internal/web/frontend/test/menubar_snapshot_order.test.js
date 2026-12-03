// Manual, periodic, native-show and recovery refreshes overlap. A response that
// completes out of order must not replace newer live or persisted state, and a
// superseded request's failure must not put an error over newer data.
//
// The page and its loading come from ./menubar.js. Its own file because the
// generation and build-time guards are module state that resetMenubar cannot
// reset: they start from zero here, every snapshot below is built strictly
// newer than the last, and the guard a case exercises depends on what the cases
// before it applied. So these cases rely on running in file order - no
// it.only, no it.concurrent, no reordering.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { mountMenubar, resetMenubar } from './menubar.js';

const { loadSnapshot, readCachedSnapshot, state } = await mountMenubar();

// Every snapshot is built strictly after the last one this file used: a fixed
// date would be rejected as older than an earlier test's build.
let buildTime = Date.parse('2026-01-01T00:00:00Z');

function build(value) {
  buildTime += 60 * 1000;
  return {
    generated_at: new Date(buildTime).toISOString(),
    providers: [{ id: 'codex', quotas: [], value }],
  };
}

let held;

beforeEach(() => {
  vi.useFakeTimers();
  held = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((url) => new Promise((resolve) => held.push({ url, resolve }))),
  );
});

afterEach(resetMenubar);

// answer settles the request at index with the given summary.
function answer(index, summary) {
  held[index].resolve({ ok: true, json: async () => summary });
}

describe('overlapping snapshot requests', () => {
  it('keeps the newer state when an earlier request answers last', async () => {
    const older = build('old');
    const newer = build('new');

    const first = loadSnapshot();
    const second = loadSnapshot();
    expect(held.length).toBe(2);

    answer(1, newer);
    await second;
    expect(state.snapshot.providers[0].value).toBe('new');
    expect(readCachedSnapshot().providers[0].value).toBe('new');

    answer(0, older);
    await first;
    expect(state.snapshot.providers[0].value).toBe('new');
    expect(readCachedSnapshot().providers[0].value).toBe('new');
  });

  it('rejects a later request that carries an older build', async () => {
    // Allocated first, so its build time is older than the applied one's.
    const timeTravel = build('time-travel');
    const applied = build('new');

    const first = loadSnapshot();
    answer(0, applied);
    await first;
    expect(state.snapshot.providers[0].value).toBe('new');

    const later = loadSnapshot();
    answer(1, timeTravel);
    await later;

    expect(state.snapshot.providers[0].value).toBe('new');
    expect(readCachedSnapshot().providers[0].value).toBe('new');
  });

  it('rejects a response without a build time that a newer request overtook', async () => {
    // No generated_at, so the build time cannot order the two: the request's
    // own generation is the only thing that can reject the late answer.
    const older = { providers: [{ id: 'codex', quotas: [], value: 'old' }] };
    const newer = { providers: [{ id: 'codex', quotas: [], value: 'new' }] };

    const first = loadSnapshot();
    const second = loadSnapshot();
    answer(1, newer);
    await second;
    expect(state.snapshot.providers[0].value).toBe('new');

    answer(0, older);
    await first;

    expect(state.snapshot.providers[0].value).toBe('new');
    expect(readCachedSnapshot().providers[0].value).toBe('new');
  });

  it('applies and persists a genuinely newer build', async () => {
    const first = loadSnapshot();
    answer(0, build('new'));
    await first;

    const second = loadSnapshot();
    answer(1, build('newest'));
    await second;

    expect(state.snapshot.providers[0].value).toBe('newest');
    expect(readCachedSnapshot().providers[0].value).toBe('newest');
  });

  it('keeps an older request failure off the newer state', async () => {
    const failing = loadSnapshot();
    const succeeding = loadSnapshot();

    answer(1, build('newest'));
    await succeeding;
    held[0].resolve({ ok: false, status: 503 });
    await failing;

    expect(state.error).toBe('');
    expect(state.snapshot.providers[0].value).toBe('newest');
  });
});
