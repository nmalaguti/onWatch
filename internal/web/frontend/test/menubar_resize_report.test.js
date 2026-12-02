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

beforeEach(() => {
  // The re-arm events also ask for a fresh snapshot; a stubbed fetch keeps the
  // page from leaving the test.
  stubFetch(async () => ({ ok: true, json: async () => ({ providers: [] }) }));
  // Nothing runs late: the page's render path schedules animation frames and
  // the fetch path a deadline.
  vi.useFakeTimers();
});

afterEach(resetMenubar);

// setContentHeight fixes what the page measures for the popover body. Each test
// picks its own height: the page only debounces a repeat of the height it last
// reported, so a new one starts from a clean slate whatever a previous test did.
function setContentHeight(height) {
  Object.defineProperty(document.getElementById('menubar-body'), 'scrollHeight', {
    configurable: true,
    value: height,
  });
}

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
    setContentHeight(300);
    const posted = [];
    vi.spyOn(window, 'postMessage').mockImplementation((payload) => posted.push(payload));

    reportPreferredHeight();
    reportPreferredHeight();

    // Nothing is listening, so neither report is a delivery - and because none
    // was delivered the debounce stays off and the same height goes out again.
    expect(posted).toEqual([
      { type: 'resize', height: 300 },
      { type: 'resize', height: 300 },
    ]);
  });

  it('delivers a report once the iframe host appears, then debounces the same height', () => {
    setContentHeight(310);

    reportPreferredHeight();

    const heights = stubParentHost();
    reportPreferredHeight();
    expect(heights).toEqual([310]);

    reportPreferredHeight();
    expect(heights).toEqual([310]);
  });

  it('delivers the same height again after either re-arm signal', () => {
    setContentHeight(320);
    const heights = stubHost();
    reportPreferredHeight();
    reportPreferredHeight();
    expect(heights).toEqual([320]);

    // Focus and a visible tab are the two signals that re-arm the debounce: a
    // host that missed the first report gets a later one.
    window.dispatchEvent(new Event('focus'));
    reportPreferredHeight();
    expect(heights).toEqual([320, 320]);

    reportPreferredHeight();
    expect(heights).toEqual([320, 320]);
    document.dispatchEvent(new Event('visibilitychange'));
    reportPreferredHeight();
    expect(heights).toEqual([320, 320, 320]);
  });

  it('carries its channel on a WebView2 host, which has one string channel', () => {
    setContentHeight(330);
    const messages = [];
    vi.stubGlobal('chrome', {
      webview: { postMessage: (raw) => messages.push(JSON.parse(raw)) },
    });

    reportPreferredHeight();

    expect(messages).toEqual([{ channel: 'onwatchResize', body: { height: 330 } }]);
  });
});
