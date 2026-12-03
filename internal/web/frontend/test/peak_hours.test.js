// The peak/off-peak schedule the dashboard and the popover share: when the
// DeepSeek windows open and close, the countdown wording, the chip and its
// tooltip, and the in-place refresh the pages' ticker calls on the cards the
// dashboard rendered.
//
// static/peak-hours.js is a plain browser script, so it is imported for the
// window.OnWatchPeak global it installs. Only Date is faked: the helper owns no
// timer, and happy-dom runs requestAnimationFrame as setImmediate, so faking
// every timer would stall anything that renders between frames.
import { afterEach, describe, expect, it, vi } from 'vitest';

import { addElement, resetDashboard } from './dashboard.js';
import { useTimezone } from './timezone.js';

await import('../../static/peak-hours.js');

// The schedule is UTC; a zone west of UTC is where the UTC accessors earn their
// keep.
useTimezone('America/Los_Angeles');

const { renderBalanceCards } = globalThis;
const peak = window.OnWatchPeak;

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;

afterEach(resetDashboard);

// The helper reads the page's clock; a test says which instant that is.
function freezeAt(iso) {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(iso));
  return new Date(iso);
}

// Windows are half-open and UTC: exactly 01:00 opens one, exactly 04:00 and
// exactly 10:00 close one. 2026-10-22 is a Thursday.
describe('the weekday windows', () => {
  it.each([
    {
      at: '2026-10-22T00:00:00Z',
      peak: false,
      until: '2026-10-22T01:00:00.000Z',
      remainingMs: HOUR,
      why: 'before the first window',
    },
    {
      at: '2026-10-22T01:00:00Z',
      peak: true,
      until: '2026-10-22T04:00:00.000Z',
      remainingMs: 3 * HOUR,
      why: 'exactly 01:00 opens a window',
    },
    {
      at: '2026-10-22T03:59:59Z',
      peak: true,
      until: '2026-10-22T04:00:00.000Z',
      remainingMs: 1000,
      why: 'the last second of the window is still peak',
    },
    {
      at: '2026-10-22T04:00:00Z',
      peak: false,
      until: '2026-10-22T06:00:00.000Z',
      remainingMs: 2 * HOUR,
      why: 'exactly 04:00 falls in the 04:00-06:00 gap',
    },
    {
      at: '2026-10-22T05:59:00Z',
      peak: false,
      until: '2026-10-22T06:00:00.000Z',
      remainingMs: MINUTE,
      why: 'a minute before the second window',
    },
    {
      at: '2026-10-22T06:00:00Z',
      peak: true,
      until: '2026-10-22T10:00:00.000Z',
      remainingMs: 4 * HOUR,
      why: 'exactly 06:00 opens the second window',
    },
    {
      at: '2026-10-22T10:00:00Z',
      peak: false,
      until: '2026-10-23T01:00:00.000Z',
      remainingMs: 15 * HOUR,
      why: 'exactly 10:00 closes it until the next day',
    },
  ])('$why ($at)', ({ at, peak: windowOpen, until, remainingMs }) => {
    const state = peak.peakStateAt(freezeAt(at));

    expect(state.peak).toBe(windowOpen);
    expect(state.until.toISOString()).toBe(until);
    expect(state.remainingMs).toBe(remainingMs);
  });
});

// The whole UTC weekend is off-peak, and the countdown spans it: Friday 10:00
// waits 63 hours for Monday 01:00.
describe('the weekend', () => {
  it.each([
    {
      at: '2026-10-23T10:00:00Z',
      until: '2026-10-26T01:00:00.000Z',
      remainingMs: 63 * HOUR,
      why: 'Friday 10:00 waits for Monday 01:00',
    },
    {
      at: '2026-10-24T02:00:00Z',
      until: '2026-10-26T01:00:00.000Z',
      remainingMs: 47 * HOUR,
      why: 'a Saturday hour inside a weekday window is off-peak too',
    },
    {
      at: '2026-10-24T12:00:00Z',
      until: '2026-10-26T01:00:00.000Z',
      remainingMs: 37 * HOUR,
      why: 'Saturday never peaks',
    },
    {
      at: '2026-10-25T07:00:00Z',
      until: '2026-10-26T01:00:00.000Z',
      remainingMs: 18 * HOUR,
      why: 'a Sunday hour inside a weekday window is off-peak too',
    },
    {
      at: '2026-10-25T23:59:00Z',
      until: '2026-10-26T01:00:00.000Z',
      remainingMs: 61 * MINUTE,
      why: 'Sunday 23:59 is a minute from the next window',
    },
    {
      // In a zone west of UTC the local date here is still October: mixing it
      // with the UTC month would start the scan a month away.
      at: '2026-11-01T00:00:00Z',
      until: '2026-11-02T01:00:00.000Z',
      remainingMs: 25 * HOUR,
      why: 'a Sunday at a month boundary waits for Monday 01:00',
    },
  ])('$why ($at)', ({ at, until, remainingMs }) => {
    const state = peak.peakStateAt(freezeAt(at));

    expect(state.peak).toBe(false);
    expect(state.until.toISOString()).toBe(until);
    expect(state.remainingMs).toBe(remainingMs);
  });

  it('starts the next peak at Monday 01:00', () => {
    expect(peak.peakStateAt(freezeAt('2026-10-26T01:00:00Z')).peak).toBe(true);
  });
});

describe('the countdown', () => {
  it.each([
    { remainingMs: 0, text: '' },
    { remainingMs: -1000, text: '' },
    { remainingMs: 39 * 1000, text: '39s' },
    // Sub-minute values round up, so the last tick never reads early.
    { remainingMs: 39 * 1000 + 500, text: '40s' },
    { remainingMs: MINUTE, text: '1m' },
    { remainingMs: 45 * MINUTE, text: '45m' },
    { remainingMs: 2 * HOUR + 10 * MINUTE, text: '2h 10m' },
    // Whole minutes truncate: 2h 10m 30s is not 2h 11m.
    { remainingMs: 2 * HOUR + 10 * MINUTE + 30 * 1000, text: '2h 10m' },
    { remainingMs: 15 * HOUR, text: '15h' },
    { remainingMs: 17 * HOUR + 50 * MINUTE, text: '17h 50m' },
  ])('$remainingMs ms reads "$text"', ({ remainingMs, text }) => {
    expect(peak.peakCountdownText(remainingMs)).toBe(text);
  });

  it('is the chip wording', () => {
    expect(peak.peakLabel(freezeAt('2026-10-22T07:50:00Z')).text).toBe('Peak till 2h 10m');
    expect(peak.peakLabel(freezeAt('2026-10-24T12:00:00Z')).text).toBe('Off-peak till 37h');
  });
});

// The chip markup as the page parses it, so the assertions read the elements
// both pages put on a card.
function renderChip(meta) {
  const root = document.createElement('div');
  root.innerHTML = peak.peakChipMarkup(meta);
  return root.firstElementChild;
}

describe('the chip', () => {
  const meta = {
    provider: 'commandcode',
    model_note: 'Command Code DeepSeek models',
    pricing: 'peak $0.30 / $1.20',
  };

  it('names the schedule, the models and the price on its tooltip', () => {
    expect(peak.peakTooltip(meta)).toBe(
      'DeepSeek peak 01:00-04:00 and 06:00-10:00 UTC, Mon-Fri; off-peak all other hours; Command Code DeepSeek models; peak $0.30 / $1.20',
    );
    expect(peak.peakTooltip({ provider: 'opencode', model_note: 'DeepSeek V4.1 Flash / V4 Pro' })).toBe(
      'DeepSeek peak 01:00-04:00 and 06:00-10:00 UTC, Mon-Fri; off-peak all other hours; DeepSeek V4.1 Flash / V4 Pro',
    );
  });

  it('marks a peak instant and shows the countdown', () => {
    freezeAt('2026-10-22T07:50:00Z');
    const wrap = renderChip(meta);
    const label = wrap.querySelector('.peak-chip');
    const tip = wrap.querySelector('.peak-chip-tip');

    expect(wrap.classList.contains('peak-chip-wrap')).toBe(true);
    expect(wrap.dataset.peakProvider).toBe('commandcode');
    expect(wrap.getAttribute('role')).toBe('img');
    expect(wrap.getAttribute('tabindex')).toBe('0');
    expect(label.classList.contains('promo-peak')).toBe(true);
    expect(label.textContent).toBe('Peak till 2h 10m');
    expect(tip.getAttribute('role')).toBe('tooltip');
    expect(tip.textContent).toBe(peak.peakTooltip(meta));
    expect(tip.textContent).toContain('peak $0.30 / $1.20');
    expect(wrap.getAttribute('data-peak-tip')).toBe(peak.peakTooltip(meta));
    expect(wrap.getAttribute('aria-label')).toBe(`Peak till 2h 10m. ${peak.peakTooltip(meta)}`);
  });

  it('marks an off-peak instant', () => {
    freezeAt('2026-10-24T12:00:00Z');
    const label = renderChip(meta).querySelector('.peak-chip');

    expect(label.classList.contains('promo-offpeak')).toBe(true);
    expect(label.classList.contains('promo-peak')).toBe(false);
    expect(label.textContent).toBe('Off-peak till 37h');
  });

  it('renders nothing without metadata', () => {
    expect(peak.peakChipMarkup(null)).toBe('');
  });

  it('escapes the tooltip and the provider into the attributes', () => {
    freezeAt('2026-10-22T07:50:00Z');
    const meta = { provider: 'x"y', pricing: '"quoted" \'a\' <b> & co' };
    const markup = peak.peakChipMarkup(meta);

    // The parser hands back the original provider, and the raw markup never
    // carries the quote that would end the attribute early.
    expect(renderChip(meta).dataset.peakProvider).toBe('x"y');
    expect(markup).not.toContain('x"y');
    expect(markup).toContain('&quot;quoted&quot;');
    expect(markup).not.toContain('"quoted"');
    expect(markup).toContain('&#39;a&#39;');
    expect(markup).toContain('&lt;b&gt;');
    expect(markup).toContain('&amp; co');
  });
});

// The pages' 30s ticker calls the helper's refresh instead of refetching: the
// chip on a card the dashboard rendered has to change in place when the
// schedule crosses a window edge.
describe('the in-place refresh', () => {
  it('updates the rendered chip across a window edge', () => {
    freezeAt('2026-10-22T07:50:00Z');
    const grid = addElement('quota-grid-deepseek');
    renderBalanceCards('deepseek', { status: 'healthy', currency: 'USD', total: 4.2 }, 'quota-grid-deepseek');
    const label = grid.querySelector('.peak-chip');

    expect(label.textContent).toBe('Peak till 2h 10m');
    expect(label.classList.contains('promo-peak')).toBe(true);

    vi.setSystemTime(new Date('2026-10-22T10:00:00Z'));
    window.OnWatchPeak.refreshPeakChips();

    // The same element, not a re-render: the card is not fetched again.
    expect(grid.querySelector('.peak-chip')).toBe(label);
    expect(label.textContent).toBe('Off-peak till 15h');
    expect(label.classList.contains('promo-offpeak')).toBe(true);
    expect(label.classList.contains('promo-peak')).toBe(false);
  });
});
