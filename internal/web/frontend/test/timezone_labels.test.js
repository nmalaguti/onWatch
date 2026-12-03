// A reset label is written by formatResetTime, which renders the instant in the
// dashboard's effective zone and appends that zone's offset; the date is left off
// when the reset falls on today in that zone. Reading that date decision in UTC,
// in the browser's zone or in any other zone, or taking the offset from the moment
// of the render instead of the instant, still looks right wherever the zones
// agree, so the fixtures below keep the saved zone apart from both.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { resetDashboard } from './dashboard.js';
import { useTimezone } from './timezone.js';

useTimezone('America/Los_Angeles');

const { formatResetTime, invalidateSettingsData, loadTimezoneFromAPI, setResetTimeElement } = globalThis;

// NOW and INSTANT are the same day in Tokyo and different days in UTC and in the
// browser's zone: NOW is 4 December 01:00 in Tokyo, but 3 December 16:00 in UTC
// and 08:00 on the 3rd in Los Angeles, and INSTANT is 4 December 19:00 in Tokyo,
// 10:00 on the 4th in UTC and 02:00 on the 4th in Los Angeles.
const NOW = '2026-12-03T16:00:00Z';
const INSTANT = '2026-12-04T10:00:00Z';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(NOW));
});

afterEach(() => {
  invalidateSettingsData();
  resetDashboard();
});

// useZone goes through the page's own setting: loadTimezoneFromAPI reads
// /api/settings and makes the saved zone the effective one. The settings read is
// cached, so switching zone twice in one test drops the cache first.
async function useZone(zone) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ timezone: zone }) })),
  );
  await loadTimezoneFromAPI();
}

it('renders one instant in the saved zone, with that zone offset', async () => {
  await useZone('Asia/Tokyo');
  const tokyo = formatResetTime(INSTANT);

  invalidateSettingsData();
  await useZone('America/New_York');
  const newYork = formatResetTime(INSTANT);

  expect(tokyo).toBe('Reset at 19:00 UTC+9');
  expect(newYork).toBe('Reset at Dec 4, 05:00 UTC-5');
});

it('leaves the date off when the reset is today in the saved zone', async () => {
  await useZone('Asia/Tokyo');

  // Both UTC (4 December) and Los Angeles (3 December) put NOW and INSTANT on
  // different days, so a date on this label would mean the decision ignored the
  // saved zone.
  expect(formatResetTime(INSTANT)).toBe('Reset at 19:00 UTC+9');
});

it('shows the date when the reset is on another day', async () => {
  await useZone('Asia/Tokyo');

  // Midnight UTC on the 5th is 09:00 on the 5th in Tokyo, a day after NOW there.
  expect(formatResetTime('2026-12-05T00:00:00Z')).toBe('Reset at Dec 5, 09:00 UTC+9');
});

it('prints an offset with minutes', async () => {
  await useZone('Asia/Kolkata');

  // 18:00Z on the 3rd is 23:30 the same day in India, whose offset is not a whole
  // number of hours.
  expect(formatResetTime('2026-12-03T18:00:00Z')).toBe('Reset at 23:30 UTC+5:30');
});

it('takes the offset from the instant, not from now', async () => {
  await useZone('America/New_York');

  // NOW is December, when New York is on UTC-5; this July instant is on daylight
  // time, UTC-4.
  expect(formatResetTime('2026-07-01T12:00:00Z')).toBe('Reset at Jul 1, 08:00 UTC-4');
});

it('writes the label into the reset element and keeps the instant for a re-render', async () => {
  await useZone('Asia/Tokyo');
  const el = document.createElement('span');
  el.className = 'reset-time';
  el.textContent = 'stale';
  document.body.append(el);

  setResetTimeElement(el, INSTANT);
  expect(el.textContent).toBe('Reset at 19:00 UTC+9');
  expect(el.dataset.resetAt).toBe(INSTANT);

  setResetTimeElement(el, '');
  expect(el.textContent).toBe('');
  expect(el.dataset.resetAt).toBeUndefined();
});
