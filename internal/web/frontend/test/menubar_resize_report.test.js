// reportPreferredHeight must not let a first report that lands before the native
// bridge / iframe host is ready suppress every later same-height report. The
// debounce only applies once a report has actually been delivered, and
// visibilitychange/focus re-arm it.
//
// The page and its measurement come from ./menubar.js: happy-dom reports a
// zero-sized layout, so a test sets the one number measuredScrollableHeight
// reads, and the host channels are stubs.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { mountMenubar, resetMenubar, stubFetch } from './menubar.js';

const { reportPreferredHeight } = await mountMenubar();

// What the page measures for the popover body. It is the same in every test
// because the debounce is re-armed in beforeEach, so a repeat of it is only
// suppressed where a test says so.
const CONTENT_HEIGHT = 300;

beforeEach(() => {
  // The re-arm events also ask for a fresh snapshot; a stubbed fetch keeps the
  // page from leaving the test.
  stubFetch(async () => ({ ok: true, json: async () => ({ providers: [] }) }));
  // Nothing runs late: the page's render path schedules animation frames and
  // the fetch path a deadline.
  vi.useFakeTimers();
  Object.defineProperty(document.getElementById('menubar-body'), 'scrollHeight', {
    configurable: true,
    value: CONTENT_HEIGHT,
  });
  // The delivered flag and the last reported height are module-level bindings
  // that survive resetMenubar, so a test that reported to a host would leave the
  // next one's debounce armed. Focus is the page's own re-arm signal and the only
  // way to clear the flag from outside; the snapshot it asks for rides the stub
  // above, and its timers die with the test.
  window.dispatchEvent(new Event('focus'));
});

afterEach(resetMenubar);

// stubHost stands in for a native host on the channel resize reports use.
function stubHost() {
  const heights = [];
  vi.stubGlobal('webkit', {
    messageHandlers: { onwatchResize: { postMessage: (payload) => heights.push(payload.height) } },
  });
  return heights;
}

// stubParentHost is the iframe host the page is embedded in: a parent window
// with a listener of its own.
function stubParentHost() {
  const heights = [];
  vi.stubGlobal('parent', { postMessage: (payload) => heights.push(payload.height) });
  return heights;
}

describe('reportPreferredHeight', () => {
  it('attempts a report with no host channel and retries the same height', () => {
    const posted = [];
    vi.spyOn(window, 'postMessage').mockImplementation((payload) => posted.push(payload));

    reportPreferredHeight();
    reportPreferredHeight();

    // Nothing is listening, so neither report is a delivery - and because none
    // was delivered the debounce stays off and the same height goes out again.
    expect(posted).toEqual([
      { type: 'resize', height: CONTENT_HEIGHT },
      { type: 'resize', height: CONTENT_HEIGHT },
    ]);
  });

  it('delivers a report once the iframe host appears, then debounces the same height', () => {
    reportPreferredHeight();

    const heights = stubParentHost();
    reportPreferredHeight();
    expect(heights).toEqual([CONTENT_HEIGHT]);

    reportPreferredHeight();
    expect(heights).toEqual([CONTENT_HEIGHT]);
  });

  it('delivers the same height again after either re-arm signal', () => {
    const heights = stubHost();
    reportPreferredHeight();
    reportPreferredHeight();
    expect(heights).toEqual([CONTENT_HEIGHT]);

    // Focus and a visible tab are the two signals that re-arm the debounce: a
    // host that missed the first report gets a later one.
    window.dispatchEvent(new Event('focus'));
    reportPreferredHeight();
    expect(heights).toEqual([CONTENT_HEIGHT, CONTENT_HEIGHT]);

    reportPreferredHeight();
    expect(heights).toEqual([CONTENT_HEIGHT, CONTENT_HEIGHT]);
    document.dispatchEvent(new Event('visibilitychange'));
    reportPreferredHeight();
    expect(heights).toEqual([CONTENT_HEIGHT, CONTENT_HEIGHT, CONTENT_HEIGHT]);
  });

  it('carries its channel on a WebView2 host, which has one string channel', () => {
    const messages = [];
    vi.stubGlobal('chrome', {
      webview: { postMessage: (raw) => messages.push(JSON.parse(raw)) },
    });

    reportPreferredHeight();

    expect(messages).toEqual([{ channel: 'onwatchResize', body: { height: CONTENT_HEIGHT } }]);
  });
});
