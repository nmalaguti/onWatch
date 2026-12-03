// The header age must track the newest provider data (latest_at), not the
// snapshot build time, so it keeps growing when every provider has stopped
// polling. The page must also report its effective theme to a native host so
// the host can match its own background layers.
//
// The page comes from ./menubar.js, so the header element and the theme it sets
// on the document are the real ones; the native host is the only stub.
import { afterEach, describe, expect, it, vi } from 'vitest';

import { mountMenubar, resetMenubar } from './menubar.js';

const HOUR = 60 * 60 * 1000;
const NOW = 1_700_000_000_000;

const { ageLabelFromTimestamp, applyTheme, state, updateHeader } = await mountMenubar();

afterEach(resetMenubar);

function freezeClock() {
  vi.useFakeTimers({ now: NOW });
}

// A snapshot built now whose newest data is already two hours old: the age in
// the header must follow latest_at, or a daemon that stopped polling would look
// live forever.
function staleSnapshot() {
  return {
    generated_at: new Date(NOW).toISOString(),
    latest_at: new Date(NOW - 2 * HOUR).toISOString(),
    updated_ago: 'just now',
    providers: [],
  };
}

// stubNativeHost stands in for a macOS WKWebView host, which registers one
// handler per channel; the messages the page posts land in the returned list.
function stubNativeHost() {
  const posted = [];
  vi.stubGlobal('webkit', {
    messageHandlers: { onwatchAction: { postMessage: (action) => posted.push(action) } },
  });
  return posted;
}

describe('header age', () => {
  it('renders the age of latest_at, not of the snapshot build time', () => {
    freezeClock();
    state.snapshot = staleSnapshot();

    updateHeader();

    expect(document.getElementById('header-updated').textContent).toBe('2h');
  });

  it('counts the snapshot age from latest_at', () => {
    freezeClock();
    const snapshot = staleSnapshot();

    expect(ageLabelFromTimestamp(snapshot.latest_at, snapshot.updated_ago)).toBe('2h');
  });

  it('falls back to the pre-rendered server string without latest_at', () => {
    freezeClock();
    const snapshot = staleSnapshot();

    expect(ageLabelFromTimestamp(undefined, snapshot.updated_ago)).toBe('now');
  });
});

describe('theme report', () => {
  it('applies an explicit theme and reports it through the native channel', () => {
    freezeClock();
    const posted = stubNativeHost();
    state.preferences.theme = 'dark';
    state.draft = null;
    state.settingsOpen = false;

    applyTheme();

    expect(posted).toEqual([{ action: 'theme', theme: 'dark' }]);
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    expect(document.documentElement.style.colorScheme).toBe('dark');
  });

  it('reports the OS theme when the preference follows the system', () => {
    freezeClock();
    const posted = stubNativeHost();
    state.preferences.theme = 'system';
    state.systemPrefersDark = true;

    applyTheme();

    expect(posted).toEqual([{ action: 'theme', theme: 'dark' }]);
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');

    state.systemPrefersDark = false;
    applyTheme();

    expect(posted).toEqual([
      { action: 'theme', theme: 'dark' },
      { action: 'theme', theme: 'light' },
    ]);
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
  });
});
