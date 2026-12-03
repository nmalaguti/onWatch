// A daemon that accepts the connection and never replies must not wedge the
// popover: every request goes through menubarFetch, which aborts at its
// deadline, and loadSnapshot clears the in-flight flag afterwards so the next
// show or focus still asks for a fresh snapshot.
//
// The page and menubarFetch come from ./menubar.js, so the deadline, the abort
// and the in-flight flag are the page's own; only the network is a stub.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { mountMenubar, resetMenubar, stubFetch } from './menubar.js';

const { init, menubarFetch, requestFreshSnapshot, state } = await mountMenubar();

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(resetMenubar);

// The page's own deadline, as the popover spends it on a real request.
const DEADLINE_MS = 20000;

// stubHungFetch answers nothing: only an abort settles the request, which is
// exactly the deadline case. Every request's signal is kept for the assertions.
function stubHungFetch() {
  const requests = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((url, options) => {
      requests.push({ url, signal: options.signal });
      return new Promise((_resolve, reject) => {
        options.signal.addEventListener('abort', () => reject(new Error('aborted')));
      });
    }),
  );
  return requests;
}

describe('a hung daemon', () => {
  it('aborts both of the page requests at its deadline', async () => {
    const requests = stubHungFetch();

    const started = init();
    await vi.advanceTimersByTimeAsync(DEADLINE_MS - 1);
    expect(requests.every(({ signal }) => !signal.aborted)).toBe(true);

    await vi.advanceTimersByTimeAsync(1);
    await started;

    expect(requests.map(({ url }) => url)).toEqual(['/api/menubar/preferences', '/api/menubar/summary']);
    expect(requests.every(({ signal }) => signal.aborted)).toBe(true);
  });

  it('lets an external abort win over the deadline', async () => {
    stubHungFetch();
    const external = new AbortController();
    let settled = false;

    // A deadline close enough to the abort to tell which one ended the request.
    const request = menubarFetch('/api/menubar/summary', { signal: external.signal }, 100);
    request.catch(() => {
      settled = true;
    });
    await vi.advanceTimersByTimeAsync(20);
    expect(settled).toBe(false);

    external.abort();
    await vi.advanceTimersByTimeAsync(1);
    expect(settled).toBe(true);

    // The deadline it beat left nothing behind either.
    await vi.advanceTimersByTimeAsync(100);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('asks for a new snapshot after a timed-out one', async () => {
    const requests = stubHungFetch();

    requestFreshSnapshot();
    await vi.advanceTimersByTimeAsync(DEADLINE_MS);
    expect(requests.length).toBe(1);

    // A stuck in-flight flag would swallow this show, and the popover would
    // stay on its last paint until the next reload.
    requestFreshSnapshot();
    await vi.advanceTimersByTimeAsync(DEADLINE_MS);

    expect(requests.length).toBe(2);
    // A failed refresh never blanks the screen or fabricates a snapshot.
    expect(state.snapshot).toBeNull();
  });

  it('resolves a normal response and leaves no timer behind', async () => {
    stubFetch(async () => ({ ok: true, json: async () => ({ providers: [] }) }));

    const response = await menubarFetch('/api/menubar/summary', {});

    expect(response.ok).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });
});
