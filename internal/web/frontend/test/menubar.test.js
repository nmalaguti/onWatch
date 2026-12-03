// The shared menubar helper itself: the page it mounts is the template's own
// markup, the server data block reaches the script, and importing the script
// does not start the page (no fetch, no timer) - the entry module does that.
import { afterEach, expect, it, vi } from 'vitest';

import { mountMenubar, resetMenubar } from './menubar.js';

// Stubbed before the import below, and the clock faked, so a fetch or a timer
// started while the script loads is caught instead of running the test.
const requested = vi.fn(async () => ({ ok: true, json: async () => ({}) }));
vi.stubGlobal('fetch', requested);
vi.useFakeTimers();

const page = await mountMenubar({ data: { version: '2.0.0-test', bootstrap: { default_view: 'minimal' } } });
// Read here, at import: an afterEach puts real timers back and restores the
// mocks, which would hide a timer or a fetch the import had started.
const started = { fetches: requested.mock.calls.length, timers: vi.getTimerCount() };

afterEach(resetMenubar);

it('mounts the page from the template body', () => {
  expect(document.getElementById('menubar-shell')).not.toBeNull();
  expect(document.querySelector('.menubar-header')).not.toBeNull();
  expect(document.getElementById('menubar-body').innerHTML).toBe('');
});

it('hands the page the server data block it was given', () => {
  expect(document.getElementById('onwatch-menubar-data')).not.toBeNull();
  expect(document.getElementById('footer-version').textContent).toBe('v2.0.0-test');
  expect(page.state.view).toBe('minimal');
});

it('starts nothing when the script is imported', () => {
  expect(started.fetches).toBe(0);
  expect(started.timers).toBe(0);
});

it('takes the theme the page set back off the document', () => {
  document.documentElement.setAttribute('data-theme', 'dark');
  document.documentElement.style.colorScheme = 'dark';

  resetMenubar();

  expect(document.documentElement.getAttribute('data-theme')).toBeNull();
  expect(document.documentElement.style.colorScheme).toBe('');
});
