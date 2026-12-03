// The settings page's init: it fills the timezone select from the saved settings,
// and it wires the password form before the loads that fill that select resolve,
// so a save clicked during a slow load is not lost. Both are behaviours of
// initSettingsPage, driven on the shared mount in ./settings.js.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { resetDashboard } from './dashboard.js';
import { answer, mountSettingsPage, stubSettingsAPI } from './settings.js';
import { useTimezone } from './timezone.js';

useTimezone('America/Los_Angeles');

const { initSettingsPage } = globalThis;

beforeEach(() => {
  // The password feedback hides itself on a 5 s timer; a fake one keeps it from
  // outliving the test.
  vi.useFakeTimers({ toFake: ['setTimeout'] });
});

afterEach(() => {
  resetDashboard();
});

it('selects the saved timezone even when it is not one of the default options', async () => {
  const page = mountSettingsPage();
  stubSettingsAPI({ timezone: 'Asia/Singapore' });

  await initSettingsPage();

  const select = page.querySelector('#settings-timezone');
  expect(select.value).toBe('Asia/Singapore');
  const saved = [...select.options].filter((option) => option.value === 'Asia/Singapore');
  expect(saved).toHaveLength(1);
  expect(select.querySelector('option[value=""]').textContent).toBe('Browser Default (America/Los_Angeles)');
  expect(page.getAttribute('data-ready')).toBe('true');
});

it('wires the password form before the first load resolves', async () => {
  const page = mountSettingsPage();
  // Nothing resolves until released is set, so the page is still loading when the
  // password form is exercised below.
  const pending = [];
  let released = false;
  vi.stubGlobal(
    'fetch',
    vi.fn((url) => {
      const response = answer(url, url === '/api/settings' ? { timezone: 'Asia/Tokyo' } : undefined);
      return released
        ? Promise.resolve(response)
        : new Promise((resolve) => pending.push(() => resolve(response)));
    }),
  );

  const init = initSettingsPage();

  page.querySelector('#password-save-btn').click();
  const feedback = page.querySelector('#settings-password-feedback');
  expect(feedback.textContent).toBe('Please fill in all password fields.');
  expect(feedback.hidden).toBe(false);
  // The marker is for the e2e suite and means every control is wired, so it
  // must not be set while a load is still in flight.
  expect(page.hasAttribute('data-ready')).toBe(false);

  released = true;
  for (const resolve of pending.splice(0)) resolve();
  await init;

  expect(page.getAttribute('data-ready')).toBe('true');
  const select = page.querySelector('#settings-timezone');
  expect(select.value).toBe('Asia/Tokyo');
  // Asia/Tokyo is one of the default options, so the saved zone must be the
  // option the select was filled with, not a second one appended beside it.
  expect([...select.options].filter((option) => option.value === 'Asia/Tokyo')).toHaveLength(1);
});
