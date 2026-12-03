// The Ollama card's percent and fraction lines, and the page's per-model
// breakdown of the same payload.
//
// Ollama bills included usage in dollars and does not always know the cap: such a
// card shows the dollars used and a "--" percent instead of a share of a limit it
// cannot compute, and keeps doing so when a later poll updates it in place.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { addElement, resetDashboard, stubCurrentAPI } from './dashboard.js';

const ollama = (quota, extra = {}) => ({ quotas: [quota], ...extra });

// One monthly quota and the two lines the card draws from it. A zero limit means
// the same thing as a cap the poll could not read.
const cardLines = [
  {
    title: 'dollars used when the cap is unknown',
    quota: { used: 7.5, limitUnknown: true },
    percent: '--',
    fraction: '$7.50 used',
  },
  {
    title: 'three decimals below a cent',
    quota: { used: 0.001, limitUnknown: true },
    percent: '--',
    fraction: '$0.001 used',
  },
  {
    title: 'nothing used yet',
    quota: { used: 0, limitUnknown: true },
    percent: '--',
    fraction: '$0.00 used',
  },
  {
    title: 'a zero limit with no flag',
    quota: { used: 7.5, limit: 0 },
    percent: '--',
    fraction: '$7.50 used',
  },
  {
    title: 'a known cap keeps the percentage',
    quota: { used: 7.5, limit: 25, utilization: 30 },
    percent: '30.0%',
    fraction: '$7.50 / $25.00',
  },
];

const monthly = (quota) => ({ name: 'monthly', format: 'currency', ...quota });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-04T20:00:00Z'));
});

afterEach(resetDashboard);

describe('the Ollama monthly card', () => {
  it.each(cardLines)('shows $title', async ({ quota, percent, fraction }) => {
    const grid = addElement('quota-grid-ollama');
    const api = stubCurrentAPI();

    await api.answer(ollama(monthly(quota)));

    const card = grid.querySelector('[data-quota="monthly"]');
    expect(card.querySelector('.usage-percent').textContent).toBe(percent);
    expect(card.querySelector('.usage-fraction').textContent).toBe(fraction);
  });

  it('keeps the "--" percent when a later poll updates the card in place', async () => {
    const grid = addElement('quota-grid-ollama');
    const api = stubCurrentAPI();

    await api.answer(ollama(monthly({ used: 7.5, limitUnknown: true })));
    const card = grid.querySelector('[data-quota="monthly"]');

    await api.answer(ollama(monthly({ used: 12, limitUnknown: true })));

    expect(grid.querySelector('[data-quota="monthly"]')).toBe(card);
    expect(card.querySelector('.usage-percent').textContent).toBe('--');
    expect(card.querySelector('.usage-fraction').textContent).toBe('$12.00 used');
  });

  it('lists the per-model usage of the same payload, busiest model first', async () => {
    addElement('quota-grid-ollama');
    const breakdown = addElement('ollama-model-breakdown');
    const api = stubCurrentAPI();
    // The quieter model is listed first, so only a sort puts the busiest first.
    const models = [
      { name: 'qwen3:32b', requestCount: 2, cost: 0 },
      { name: 'llama3.2:8b', requestCount: 1234, cost: 0.5 },
    ];

    await api.answer(ollama(monthly({ used: 7.5, limitUnknown: true }), { models }));

    // The payload names no range, so the title does not guess one.
    expect(breakdown.querySelector('.ollama-model-title').textContent).toBe('Model Usage');
    const rows = [...breakdown.querySelectorAll('.ollama-model-row')];
    expect(rows.map((row) => row.querySelector('.ollama-model-name').textContent)).toEqual([
      'llama3.2:8b',
      'qwen3:32b',
    ]);
    expect(rows[0].querySelector('.ollama-model-reqs').textContent).toBe(`${(1234).toLocaleString()} req`);
    expect(rows[0].querySelector('.ollama-model-cost').textContent).toBe('$0.50');
    // A model that cost nothing shows leaves the cost span out rather than $0.00.
    expect(rows[1].querySelector('.ollama-model-cost')).toBeNull();

    await api.answer(ollama(monthly({ used: 7.5, limitUnknown: true }), { models: [] }));
    expect(breakdown.querySelectorAll('.ollama-model-row')).toHaveLength(0);
    expect(breakdown.querySelector('.ollama-model-title')).toBeNull();
  });

  it('names the 7-day range only when the payload says so', async () => {
    addElement('quota-grid-ollama');
    const breakdown = addElement('ollama-model-breakdown');
    const api = stubCurrentAPI();
    const models = [{ name: 'llama3.2:8b', requestCount: 3, cost: 0 }];

    await api.answer(ollama(monthly({ used: 7.5, limitUnknown: true }), { models, modelsRange: '7d' }));

    expect(breakdown.querySelector('.ollama-model-title').textContent).toBe('Model Usage - Last 7 Days');
  });

  it('renders a model name as text, never as markup', async () => {
    addElement('quota-grid-ollama');
    const breakdown = addElement('ollama-model-breakdown');
    const api = stubCurrentAPI();
    const name = '<b>x</b> & y';

    await api.answer(
      ollama(monthly({ used: 1, limitUnknown: true }), { models: [{ name, requestCount: 3 }] }),
    );

    const row = breakdown.querySelector('.ollama-model-row');
    expect(row.querySelector('.ollama-model-name').textContent).toBe(name);
    expect(row.querySelector('b')).toBeNull();
  });
});
