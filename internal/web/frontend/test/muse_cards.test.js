// The Muse coding plan's two windows. The card is titled with the window's
// display name, and before the first poll the grid shows the 5h window at zero
// rather than an empty panel.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { addElement, resetDashboard, stubCurrentAPI } from './dashboard.js';

const quota = (name, utilization) => ({ name, utilization, format: 'percent' });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-04T20:00:00Z'));
});

afterEach(resetDashboard);

describe('the Muse quota windows', () => {
  it('titles each window with its display name', async () => {
    const grid = addElement('quota-grid-muse');
    const api = stubCurrentAPI();

    await api.answer({ quotas: [quota('window_5h', 34), quota('weekly', 12.5)] });

    const cards = [...grid.querySelectorAll('.muse-card')];
    expect(cards.map((card) => card.querySelector('.quota-title').textContent.trim())).toEqual([
      '5h Prompts',
      'Weekly',
    ]);
    expect(cards.map((card) => card.querySelector('.usage-fraction').textContent)).toEqual([
      '34.0% used',
      '12.5% used',
    ]);
  });

  it('shows the 5h window at zero before the first reading', async () => {
    const grid = addElement('quota-grid-muse');
    const api = stubCurrentAPI();

    await api.answer({ quotas: [] });

    const cards = [...grid.querySelectorAll('.muse-card')];
    expect(cards).toHaveLength(1);
    expect(cards[0].dataset.quota).toBe('window_5h');
    expect(cards[0].querySelector('.usage-percent').textContent).toBe('0.0%');
    expect(cards[0].querySelector('.usage-fraction').textContent).toBe('0.0% used');
  });
});
