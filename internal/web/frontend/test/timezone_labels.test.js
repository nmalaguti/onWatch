// A reset label is written by formatResetTime, which renders the instant in the
// dashboard's effective zone and appends that zone's offset; the date is left
// off when the reset falls on today in that zone. A formatter that ignored the
// saved zone, or that always printed the date, would mislabel every reset while
// looking right in a browser sitting in the same zone as the settings.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { resetDashboard } from './dashboard.js';
import { useTimezone } from './timezone.js';

useTimezone('America/Los_Angeles');

const { formatResetTime, invalidateSettingsData, loadTimezoneFromAPI, setResetTimeElement } = globalThis;

// An instant at 09:00 in Tokyo is 19:00 on the day before in New York.
// Whether the label carries a date is decided against today in the saved zone,
// so the clock is fixed: NOW is 10:00 on 4 December in Tokyo and 20:00 on the 3rd
// in New York, and INSTANT is 09:00 on the 4th in Tokyo, 19:00 on the 3rd in New
// York - the same day as NOW in both.
const NOW = '2026-12-04T01:00:00Z';
const INSTANT = '2026-12-04T00:00:00Z';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(NOW));
});

afterEach(() => {
  invalidateSettingsData();
  resetDashboard();
});

// useZone goes through the page's own setting: loadTimezoneFromAPI reads
// /api/settings and makes the saved zone the effective one.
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

  expect(tokyo).toBe('Reset at 09:00 UTC+9');
  expect(newYork).toBe('Reset at 19:00 UTC-5');
});

it('omits the date when the reset is today in the saved zone', async () => {
  await useZone('Asia/Tokyo');

  expect(formatResetTime(INSTANT)).toBe('Reset at 09:00 UTC+9');
});

it('shows the date when the reset is on another day', async () => {
  await useZone('Asia/Tokyo');

  // Midnight UTC on the 5th is already 09:00 on the 5th in Tokyo, a day after NOW there.
  expect(formatResetTime('2026-12-05T00:00:00Z')).toBe('Reset at Dec 5, 09:00 UTC+9');
});

it('writes the label into the reset element and keeps the instant for a re-render', async () => {
  await useZone('Asia/Tokyo');
  const el = document.createElement('span');
  el.className = 'reset-time';
  el.textContent = 'stale';
  document.body.append(el);

  setResetTimeElement(el, INSTANT);
  expect(el.textContent).toBe('Reset at 09:00 UTC+9');
  expect(el.dataset.resetAt).toBe(INSTANT);

  setResetTimeElement(el, '');
  expect(el.textContent).toBe('');
  expect(el.dataset.resetAt).toBeUndefined();
});
