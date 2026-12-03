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

  // The placeholder is what the grid shows until the first reading, and the match
  // check compares against the same placeholder list: an empty answer must leave
  // that card standing instead of tearing it down and rebuilding it every poll.
  it('shows the 5h window at zero before the first reading, and keeps it there', async () => {
    const grid = addElement('quota-grid-muse');
    const api = stubCurrentAPI();

    await api.answer({ quotas: [] });

    const placeholder = grid.querySelector('.muse-card');
    expect([...grid.querySelectorAll('.muse-card')]).toHaveLength(1);
    expect(placeholder.dataset.quota).toBe('window_5h');
    expect(placeholder.querySelector('.usage-percent').textContent).toBe('0.0%');
    expect(placeholder.querySelector('.usage-fraction').textContent).toBe('0.0% used');

    // Still nothing to report: the same card, not a rebuilt one.
    await api.answer({ quotas: [] });
    expect(grid.querySelector('.muse-card')).toBe(placeholder);
    expect(placeholder.querySelector('.usage-percent').textContent).toBe('0.0%');

    // The first reading replaces it with the plan's windows.
    await api.answer({ quotas: [quota('window_5h', 34), quota('weekly', 12.5)] });
    expect(placeholder.isConnected).toBe(false);
    expect([...grid.querySelectorAll('.muse-card')].map((card) => card.dataset.quota)).toEqual([
      'window_5h',
      'weekly',
    ]);
  });
});
