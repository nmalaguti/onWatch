// The peak schedule is read from UTC accessors, and a getUTCDay() that slipped
// to getDay() only shows where local time is not UTC. CI has no TZ set, which
// is UTC, so the run is pinned to a zone west of UTC in vitest.config.mjs,
// before the pool's workers start: a worker's isolate caches its zone at first
// use and Node does not refresh a worker's cache when process.env.TZ is
// assigned afterwards, so a file cannot switch zone for itself.
//
// useTimezone says which zone a file's instants are written for, and fails the
// file when the run is not in it. Without that check the file would quietly go
// back to passing in UTC if the pin were lost, which is the whole regression
// this guards.
import { beforeAll, expect } from 'vitest';

export function useTimezone(zone) {
  beforeAll(() => {
    expect(process.env.TZ).toBe(zone);
    // 2026-10-22T00:30Z is the middle of a UTC day; west of UTC its local date
    // is the day before, so a zero offset means the zone never took effect.
    expect(new Date('2026-10-22T00:30:00Z').getTimezoneOffset()).toBeGreaterThan(0);
  });
}
