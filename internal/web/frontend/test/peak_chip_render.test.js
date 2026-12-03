// The DeepSeek peak chip on the dashboard's cards: the KPI card of each
// provider the schedule applies to, the DeepSeek balance card, and no chip for
// Anthropic. The renderers are the page's own (renderProviderKPIHTML,
// renderBalanceCards) and the chip's text is the shared helper's, so the clock
// is the only thing faked.
//
// The page's 30s peak ticker is here too: it is what keeps a chip right without
// a refetch, and nothing else covers that it is wired to the helper.
import { afterEach, describe, expect, it, vi } from 'vitest';

import { addElement, resetDashboard, State, stubFetch } from './dashboard.js';
import { useTimezone } from './timezone.js';

await import('../../static/peak-hours.js');

const { renderBalanceCards, renderProviderKPIHTML, startAutoRefresh } = globalThis;

useTimezone('America/Los_Angeles');

afterEach(() => {
  // The page's own intervals: useRealTimers drops the fake clock anyway, but
  // clearing them first keeps the ticker out of the next test either way.
  clearInterval(State.peakTickInterval);
  clearInterval(State.refreshInterval);
  resetDashboard();
});

function freezeAt(iso) {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(iso));
}

const twoQuotas = [
  { name: 'five_hour', cardPercent: 20, status: 'healthy' },
  { name: 'weekly', cardPercent: 30, status: 'healthy' },
];

// The KPI view's markup for a provider, parsed so the assertions read elements.
function kpiCards(provider) {
  const root = document.createElement('div');
  root.innerHTML = renderProviderKPIHTML(twoQuotas, provider);
  return root;
}

function singleChip(card) {
  expect(card.querySelectorAll('.peak-chip-wrap')).toHaveLength(1);
  return card.querySelector('.peak-chip');
}

// Two quotas, and only the first card carries the chip: the renderer's
// index === 0 guard is what keeps it off the rest of the stack.
function expectChipOnFirstCard(root) {
  const cards = root.querySelectorAll('.quota-card');
  expect(cards).toHaveLength(2);
  expect(cards[0].querySelector('.peak-chip')).not.toBeNull();
  expect(cards[1].querySelector('.peak-chip')).toBeNull();
}

describe('the dashboard peak chip', () => {
  it('sits once on the Command Code KPI card with the countdown and the price', () => {
    freezeAt('2026-10-22T07:50:00Z');
    const card = kpiCards('commandcode');

    expect(singleChip(card).textContent).toBe('Peak till 2h 10m');
    expect(card.querySelector('.peak-chip-tip').textContent).toContain('peak $0.30 / $1.20');
    expectChipOnFirstCard(card);
  });

  it('sits once on the OpenCode KPI card, naming its models', () => {
    freezeAt('2026-10-22T07:50:00Z');
    const card = kpiCards('opencode');

    expect(singleChip(card).textContent).toBe('Peak till 2h 10m');
    expect(card.querySelector('.peak-chip-tip').textContent).toContain('DeepSeek V4.1 Flash / V4 Pro');
    expectChipOnFirstCard(card);
  });

  it('sits once on the DeepSeek KPI card', () => {
    freezeAt('2026-10-22T07:50:00Z');
    const root = document.createElement('div');
    root.innerHTML = renderProviderKPIHTML(
      [{ name: 'balance', cardPercent: 20, status: 'healthy' }],
      'deepseek',
    );

    expect(singleChip(root).textContent).toBe('Peak till 2h 10m');
  });

  it('never appears on an Anthropic KPI card', () => {
    freezeAt('2026-10-22T07:50:00Z');

    expect(kpiCards('anthropic').querySelector('.peak-chip-wrap')).toBeNull();
  });

  it('sits once on the DeepSeek balance card, on the primary balance', () => {
    freezeAt('2026-10-22T07:50:00Z');
    const grid = addElement('quota-grid-deepseek');
    renderBalanceCards('deepseek', { status: 'healthy', currency: 'USD', total: 4.2 }, 'quota-grid-deepseek');

    expect(singleChip(grid).textContent).toBe('Peak till 2h 10m');
    expect(grid.textContent).toContain('Total Balance');
  });

  it('follows the schedule into the off-peak weekend', () => {
    freezeAt('2026-10-24T12:00:00Z');
    const label = singleChip(kpiCards('opencode'));

    expect(label.textContent).toBe('Off-peak till 37h');
    expect(label.classList.contains('promo-offpeak')).toBe(true);
  });
});

describe('the 30 second peak ticker', () => {
  // startAutoRefresh owns both intervals: the 2 minute data refresh and the 30s
  // peak tick. Only Date and the interval API are faked (never
  // requestAnimationFrame, which happy-dom runs as setImmediate), so the clock
  // and the ticker move but a render between frames still completes.
  function freezeWithTicker(iso) {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    vi.setSystemTime(new Date(iso));
  }

  it('refreshes the chips when it starts and again on every tick', () => {
    freezeWithTicker('2026-10-22T07:50:00Z');
    // Nothing here should reach the network; the data refresh is not due yet.
    stubFetch(async () => ({ ok: true, json: async () => ({}) }));
    const grid = addElement('quota-grid-deepseek');
    renderBalanceCards('deepseek', { status: 'healthy', currency: 'USD', total: 4.2 }, 'quota-grid-deepseek');
    const label = grid.querySelector('.peak-chip');
    expect(label.textContent).toBe('Peak till 2h 10m');

    // Cross a window edge before starting: the ticker has not run, so only the
    // refresh on start can rewrite the chip.
    vi.setSystemTime(new Date('2026-10-22T10:00:00Z'));
    startAutoRefresh();
    expect(label.textContent).toBe('Off-peak till 15h');
    expect(label.classList.contains('promo-offpeak')).toBe(true);

    // And the following window, reached by the tick alone: 30s later the clock
    // stands on the 01:00 edge.
    vi.setSystemTime(new Date('2026-10-23T00:59:30Z'));
    vi.advanceTimersByTime(30_000);
    expect(grid.querySelector('.peak-chip')).toBe(label);
    expect(label.textContent).toBe('Peak till 3h');
    expect(label.classList.contains('promo-peak')).toBe(true);
  });
});
