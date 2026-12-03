// The per-card age label must count from the provider's own last successful
// data time against the client wall clock, so it keeps growing both when the
// client cannot reach the daemon and when the daemon is up but that provider is
// not syncing. It must not jump in steps on its scale.
//
// The page comes from ./menubar.js: happy-dom supplies the document and the
// script is the real one, so only the clock is faked.
import { afterEach, describe, expect, it, vi } from 'vitest';

import { mountMenubar, resetMenubar } from './menubar.js';

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const NOW = 1_700_000_000_000;

const { ageLabelFromTimestamp, providerAgeLabel } = await mountMenubar();

afterEach(resetMenubar);

// An RFC3339 timestamp that many milliseconds before the frozen clock.
const ago = (ms) => new Date(NOW - ms).toISOString();

function freezeClock() {
  vi.useFakeTimers({ now: NOW });
}

describe('providerAgeLabel', () => {
  it('counts a timestamp on a compact scale', () => {
    freezeClock();

    expect(providerAgeLabel({ updated_at_time: ago(0) })).toBe('now');
    expect(providerAgeLabel({ updated_at_time: ago(90 * 1000) })).toBe('1m');
    expect(providerAgeLabel({ updated_at_time: ago(2 * MINUTE) })).toBe('2m');
    expect(providerAgeLabel({ updated_at_time: ago(59 * MINUTE) })).toBe('59m');
    expect(providerAgeLabel({ updated_at_time: ago(HOUR) })).toBe('1h');
    expect(providerAgeLabel({ updated_at_time: ago(23 * HOUR) })).toBe('23h');
    expect(providerAgeLabel({ updated_at_time: ago(DAY) })).toBe('1d');
    expect(providerAgeLabel({ updated_at_time: ago(2 * DAY) })).toBe('2d');
  });

  it('keeps growing as the wall clock advances, with no API call', () => {
    freezeClock();
    const provider = { updated_at_time: ago(0) };
    expect(providerAgeLabel(provider)).toBe('now');

    vi.setSystemTime(NOW + 5 * MINUTE);
    expect(providerAgeLabel(provider)).toBe('5m');

    vi.setSystemTime(NOW + 3 * HOUR);
    expect(providerAgeLabel(provider)).toBe('3h');
  });

  it('falls back to the pre-rendered server string, and to -- with no provider', () => {
    freezeClock();

    expect(providerAgeLabel({ updated_at: '7m ago' })).toBe('7m');
    expect(providerAgeLabel(null)).toBe('--');
  });
});

describe('ageLabelFromTimestamp', () => {
  it('falls back rather than render an absurd age', () => {
    freezeClock();

    // A zero Go time.Time serializes as 0001-01-01, which would read as
    // hundreds of thousands of days; an earlier than 2000 date and an
    // unparseable one are rejected the same way.
    expect(ageLabelFromTimestamp('0001-01-01T00:00:00Z', '5m ago')).toBe('5m');
    expect(ageLabelFromTimestamp('1999-12-31T23:59:59Z', '5m ago')).toBe('5m');
    expect(ageLabelFromTimestamp('not-a-date', '5m ago')).toBe('5m');
  });
});
