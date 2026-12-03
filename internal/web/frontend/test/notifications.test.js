// The repeat toggle of the notification settings: the saved settings decide the
// checkbox, and the saved payload follows it. Nothing else in the notifications
// block is covered here: the other checkboxes and the channels were not part of
// the Go source-text test this replaces.
//
// loadSettings is called directly rather than through initSettingsPage: the
// webhook tests need a second load on a page they have already initialised, and a
// second initSettingsPage would wire the page's handlers twice.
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

it.each([
  { name: 'leave notify_repeat out', notifications: { cooldown_minutes: 15 } },
  { name: 'carry no notifications settings at all', notifications: {} },
])('turns the repeat box off when the saved settings $name', async ({ notifications }) => {
  const page = mountSettingsPage();
  page.querySelector('#notify-repeat').checked = true;
  stubSettingsAPI({ notifications });

  await loadSettings();

  expect(page.querySelector('#notify-repeat').checked).toBe(false);
});

it.each([true, false])('saves notify_repeat from the repeat box (%s)', (checked) => {
  const page = mountSettingsPage();
  page.querySelector('#notify-repeat').checked = checked;

  expect(gatherSettings().notifications.notify_repeat).toBe(checked);
});
