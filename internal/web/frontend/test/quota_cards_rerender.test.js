// A provider's quota cards follow the set of windows the API reports: an answer
// with the same windows is drawn into the cards already on screen, and an answer
// whose names changed (one window gone, another arrived) is rendered afresh.
// Skipping that comparison, always calling it a match, or comparing only the
// number of cards all leave the stale cards up.
//
// The page decides which provider tab it is on from the one quota-grid element
// present (getCurrentProvider), so each case mounts exactly one grid and checks
// the provider the page asked the API for: a second grid, or another provider's
// id, would quietly test that provider instead.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { addElement, resetDashboard, stubCurrentAPI } from './dashboard.js';

const cases = [
  {
    provider: 'muse',
    // One probe frame can carry a reading for only one of the plan's two windows.
    setA: [{ name: 'window_5h', utilization: 34, format: 'percent' }],
    sameSet: [{ name: 'window_5h', utilization: 41, format: 'percent' }],
    setB: [{ name: 'weekly', utilization: 12.5, format: 'percent' }],
    fraction: '34.0% used',
    updatedFraction: '41.0% used',
    percent: '34.0%',
    updatedPercent: '41.0%',
  },
  {
    provider: 'ollama',
    // Ollama has one window and answers an empty quota list until the first
    // snapshot, so its set changes between that empty state and the monthly card.
    // A set with the same count and other names cannot occur, so this case cannot
    // tell a name comparison from a count comparison.
    setA: [{ name: 'monthly', format: 'currency', used: 7.5, limitUnknown: true }],
    sameSet: [{ name: 'monthly', format: 'currency', used: 8.25, limitUnknown: true }],
    setB: [],
    fraction: '$7.50 used',
    updatedFraction: '$8.25 used',
    percent: '--',
    updatedPercent: '--',
    emptyText: 'No Ollama data available',
  },
  {
    provider: 'opencode',
    setA: [
      { name: 'five_hour', format: 'currency', used: 1.5, limit: 10, utilization: 15 },
      { name: 'weekly', format: 'currency', used: 3, limit: 10, utilization: 30 },
    ],
    sameSet: [
      { name: 'five_hour', format: 'currency', used: 2.5, limit: 10, utilization: 25 },
      { name: 'weekly', format: 'currency', used: 3, limit: 10, utilization: 30 },
    ],
    setB: [
      { name: 'five_hour', format: 'currency', used: 2.5, limit: 10, utilization: 25 },
      { name: 'monthly', format: 'currency', used: 1.25, limit: 20, utilization: 6.25 },
    ],
    fraction: '$1.50 / $10.00',
    updatedFraction: '$2.50 / $10.00',
    percent: '15.0%',
    updatedPercent: '25.0%',
  },
  {
    provider: 'commandcode',
    setA: [
      { name: 'five_hour', format: 'credits', used: 1.5, limit: 14, utilization: 6.64 },
      { name: 'weekly', format: 'credits', used: 19, limit: 35, utilization: 54.3 },
    ],
    sameSet: [
      { name: 'five_hour', format: 'credits', used: 2.5, limit: 14, utilization: 12 },
      { name: 'weekly', format: 'credits', used: 19, limit: 35, utilization: 54.3 },
    ],
    setB: [
      { name: 'five_hour', format: 'credits', used: 2.5, limit: 14, utilization: 12 },
      { name: 'monthly', format: 'currency', used: 18.99, limit: 69.98, utilization: 27.14 },
    ],
    fraction: '1.50 / 14.00 cr',
    updatedFraction: '2.50 / 14.00 cr',
    percent: '6.6%',
    updatedPercent: '12.0%',
  },
];

const cards = (grid) => [...grid.querySelectorAll('[data-quota]')];
const cardNames = (grid) => cards(grid).map((card) => card.dataset.quota);
const cardFor = (grid, name) => grid.querySelector(`[data-quota="${name}"]`);

// getCurrentProvider reads the page, so the provider the page put in its request
// is how a test says which grid it mounted.
const askedProvider = (mock) =>
  new URL(mock.mock.calls.at(-1)[0], 'http://localhost').searchParams.get('provider');

// update*Card animates a percent change over 400ms of animation frames, so the
// figure read straight after the fetch is a frame in the middle of it: wait for
// the number it lands on. A figure written directly matches on the first pass.
async function settledText(el, expected) {
  const deadline = performance.now() + 2000;
  while (el.textContent !== expected && performance.now() < deadline) {
    await new Promise((resolve) => requestAnimationFrame(resolve));
  }
  expect(el.textContent).toBe(expected);
}

beforeEach(() => {
  // fetchCurrent reads the clock; only Date is faked, so the frames it draws in
  // and every timer stay real.
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-04T20:00:00Z'));
});

afterEach(resetDashboard);

describe('the quota cards on a provider tab', () => {
  it.each(cases)('follow the quota set the API reports ($provider)', async (c) => {
    const grid = addElement(`quota-grid-${c.provider}`);
    const api = stubCurrentAPI();
    expect(document.querySelectorAll('[id^="quota-grid-"]')).toHaveLength(1);

    // The first answer draws the provider's cards into the empty grid.
    await api.answer({ quotas: c.setA });
    expect(askedProvider(api.mock)).toBe(c.provider);
    expect(cardNames(grid)).toEqual(c.setA.map((q) => q.name));
    for (const eachCard of cards(grid)) expect(eachCard.dataset.provider).toBe(c.provider);

    const [first] = c.setA;
    const card = cardFor(grid, first.name);
    const fraction = card.querySelector('.usage-fraction');
    const percent = card.querySelector('.usage-percent');
    expect(fraction.textContent).toBe(c.fraction);
    expect(percent.textContent).toBe(c.percent);

    // The same windows with new figures land in the cards already on screen: the
    // nodes keep their identity and only their text changes.
    await api.answer({ quotas: c.sameSet });
    expect(cardFor(grid, first.name)).toBe(card);
    expect(card.querySelector('.usage-fraction')).toBe(fraction);
    expect(fraction.textContent).toBe(c.updatedFraction);
    await settledText(percent, c.updatedPercent);

    // A set with one window gone and another in its place is drawn afresh: the
    // old nodes are replaced rather than updated.
    await api.answer({ quotas: c.setB });
    expect(card.isConnected).toBe(false);
    expect(cardNames(grid)).toEqual(c.setB.map((q) => q.name));
    if (c.emptyText) expect(grid.textContent).toContain(c.emptyText);

    // And the window that comes back is a new card, not the old node.
    await api.answer({ quotas: c.setA });
    expect(cardNames(grid)).toEqual(c.setA.map((q) => q.name));
    expect(cardFor(grid, first.name)).not.toBe(card);
  });
});

// Command Code is never answered an empty quota list today, but the branch draws
// a placeholder for one, and the match check compares against that same
// placeholder list: an empty answer must leave the card standing rather than
// rebuild it on every poll.
describe('the Command Code placeholder', () => {
  it('stands until the first reading arrives', async () => {
    const grid = addElement('quota-grid-commandcode');
    const api = stubCurrentAPI();
    const reading = cases.find((c) => c.provider === 'commandcode').setA;

    await api.answer({ quotas: [] });

    const placeholder = grid.querySelector('[data-quota]');
    expect(placeholder.dataset.quota).toBe('five_hour');
    expect(placeholder.querySelector('.usage-percent').textContent).toBe('0.0%');

    // Still nothing to report: the same card, not a rebuilt one.
    await api.answer({ quotas: [] });
    expect(grid.querySelector('[data-quota]')).toBe(placeholder);
    expect(placeholder.querySelector('.usage-percent').textContent).toBe('0.0%');

    // The first reading replaces it with the plan's windows.
    await api.answer({ quotas: reading });
    expect(placeholder.isConnected).toBe(false);
    expect(cardNames(grid)).toEqual(reading.map((q) => q.name));
  });
});
