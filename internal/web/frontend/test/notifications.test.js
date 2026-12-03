// The repeat toggle of the notification settings: the saved settings decide the
// checkbox, and the saved payload follows it. Nothing else in the notifications
// block is covered here: the other checkboxes and the channels were not part of
// the Go source-text test this replaces.
import { afterEach, expect, it } from 'vitest';
import { resetDashboard } from './dashboard.js';
import { mountSettingsPage, stubSettingsAPI } from './settings.js';

const { gatherSettings, loadSettings } = globalThis;

afterEach(() => {
  resetDashboard();
});

it.each([
  { saved: true, expected: true },
  { saved: false, expected: false },
])('loads a saved notify_repeat of $saved into the repeat box', async ({ saved, expected }) => {
  const page = mountSettingsPage();
  // Start from the other state, so checking the expected one proves the load
  // wrote it rather than left the element as the markup had it.
  page.querySelector('#notify-repeat').checked = !expected;
  stubSettingsAPI({ notifications: { notify_repeat: saved } });

  await loadSettings();

  expect(page.querySelector('#notify-repeat').checked).toBe(expected);
});

it('turns the repeat box off when the saved settings leave notify_repeat out', async () => {
  const page = mountSettingsPage();
  page.querySelector('#notify-repeat').checked = true;
  stubSettingsAPI({ notifications: { cooldown_minutes: 15 } });

  await loadSettings();

  expect(page.querySelector('#notify-repeat').checked).toBe(false);
});

it.each([true, false])('saves notify_repeat from the repeat box (%s)', (checked) => {
  const page = mountSettingsPage();
  page.querySelector('#notify-repeat').checked = checked;

  expect(gatherSettings().notifications.notify_repeat).toBe(checked);
});
