// The DeepSeek peak chip on the dashboard's cards: the KPI card of each
// provider the schedule applies to, the DeepSeek balance card, and no chip for
// Anthropic. The renderers are the page's own (renderProviderKPIHTML,
// renderBalanceCards) and the chip's text is the shared helper's, so the clock
// is the only thing faked.
import { afterEach, describe, expect, it, vi } from 'vitest';

import { addElement, resetDashboard } from './dashboard.js';

await import('../../static/peak-hours.js');

const { renderBalanceCards, renderProviderKPIHTML } = globalThis;

afterEach(resetDashboard);

function freezeAt(iso) {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(iso));
}

const twoQuotas = [
  { name: 'five_hour', cardPercent: 20, status: 'healthy' },
  { name: 'weekly', cardPercent: 30, status: 'healthy' },
];

// The KPI view's markup for a provider, parsed so the assertions read elements.
// Two quotas, because only the first card carries the chip.
function kpiCards(provider) {
  const root = document.createElement('div');
  root.innerHTML = renderProviderKPIHTML(twoQuotas, provider);
  return root;
}

function singleChip(card) {
  expect(card.querySelectorAll('.peak-chip-wrap')).toHaveLength(1);
  return card.querySelector('.peak-chip');
}

describe('the dashboard peak chip', () => {
  it('sits once on the Command Code KPI card with the countdown and the price', () => {
    freezeAt('2026-10-22T07:50:00Z');
    const card = kpiCards('commandcode');

    expect(singleChip(card).textContent).toBe('Peak till 2h 10m');
    expect(card.querySelector('.peak-chip-tip').textContent).toContain('peak $0.30 / $1.20');
  });

  it('sits once on the OpenCode KPI card, naming its models', () => {
    freezeAt('2026-10-22T07:50:00Z');
    const card = kpiCards('opencode');

    expect(singleChip(card).textContent).toBe('Peak till 2h 10m');
    expect(card.querySelector('.peak-chip-tip').textContent).toContain('DeepSeek V4.1 Flash / V4 Pro');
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
