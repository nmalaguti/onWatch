// The Zenmux cards: what a quota card shows in the Remaining display mode, and
// that known values reach the card while unknown ones stay unknown instead of
// turning into 0 or NaN.
import { afterEach, describe, expect, it } from 'vitest';
import { resetDashboard } from './dashboard.js';

const {
  buildProviderCardDatasets,
  normalizeBothQuotas,
  renderProviderKPIHTML,
  zenmuxCardsHTML,
  zenmuxHistoryDatasets,
} = globalThis;

// A card with a remaining percentage, a card whose reset already happened and a
// card with a cap but no usage: the three shapes the cards have to tell apart.
const cardRows = [
  {
    name: 'five_hour',
    displayName: '5-Hour Flows',
    utilization: 0,
    used: 0,
    limit: 800,
    remainingResets: 0,
    usedValueUsd: 1.88,
    maxValueUsd: 26.27,
  },
  { name: 'weekly', displayName: '7-Day Flows', used: null, limit: null },
  { name: 'monthly', displayName: 'Monthly Flow Limit', limit: 34560 },
];

// The five-hour window is the only one with a utilization, so it is the only
// series the history chart draws; the second row leaves it missing.
const historyRows = [
  {
    capturedAt: '2026-11-01T00:00:00Z',
    quotas: [{ name: 'five_hour', utilization: 0 }, { name: 'weekly' }],
  },
  { capturedAt: '2026-11-01T00:01:00Z', quotas: [{ name: 'five_hour' }] },
];

// Both views render the same cards: the provider grid and the All Providers
// card take different paths to zenmuxCardsHTML.
function remainingCards() {
  const future = new Date(Date.now() + 3600000).toISOString();
  const past = new Date(Date.now() - 3600000).toISOString();
  const rows = [
    { name: 'five_hour', utilization: 92, cardPercent: 8, cardLabel: 'Remaining', resetsAt: future },
    // The reset already happened, so there is nothing to count down.
    { name: 'weekly', resetsAt: past },
    { name: 'monthly', limit: 42 },
  ];
  return {
    future,
    past,
    both: [
      zenmuxCardsHTML(rows),
      renderProviderKPIHTML(normalizeBothQuotas('zenmux', { quotas: rows }), 'zenmux'),
    ],
  };
}

describe('the Zenmux cards: remaining mode and status', () => {
  afterEach(resetDashboard);

  it('shows the remaining percentage with the status from utilization', () => {
    for (const html of remainingCards().both) {
      expect(html).toContain('8.0%');
      expect(html).toContain('Remaining');
      // The status follows utilization, not the remaining percentage shown.
      expect(html).toContain('data-status="critical"');
    }
  });

  it('counts down only a future reset', () => {
    const { future, past, both } = remainingCards();
    for (const html of both) {
      expect(html).toContain('class="reset-time"');
      expect(html).toContain(`data-reset-at="${future}"`);
      expect(html).toContain('class="countdown zenmux-countdown"');
      expect(html).not.toContain(`data-reset-at="${past}"`);
      expect(html).not.toContain('id="countdown-zenmux');
    }
  });
});

describe('the Zenmux dashboard values', () => {
  afterEach(resetDashboard);

  it('renders known values and keeps unknown ones unknown', () => {
    const html = zenmuxCardsHTML(cardRows);
    // A known zero is a value; the missing weekly figures are not.
    expect(html).toContain('0.0%');
    expect(html).toContain('Early resets remaining: 0');
    expect(html).toContain('Usage unavailable');
    expect(html).toContain('34,560 flows');
    expect(html).toContain('Used value: $1.88');
    expect(html).toContain('Limit value: $26.27');
    expect(html).not.toContain('NaN');
    expect(html).not.toContain('monthly reset');
  });

  it('shows no reset on the monthly card', () => {
    // Zenmux publishes a monthly cap but no monthly reset, so that card shows
    // neither a reset time nor a countdown.
    const page = new DOMParser().parseFromString(zenmuxCardsHTML(cardRows), 'text/html');
    const monthly = page.querySelector('.quota-card[data-quota="monthly"]');
    expect(monthly.querySelector('.reset-time, .countdown')).toBeNull();
  });

  it('draws the history series only for the windows that have a utilization', () => {
    const charts = zenmuxHistoryDatasets(historyRows, '6h');
    expect(charts).toHaveLength(1);
    expect(charts[0].data[0].y).toBe(0);
    expect(charts[0].data[1].y).toBeNull();
    expect(charts[0].spanGaps).toBe(false);
  });

  it('renders the All Providers KPI cards the same way', () => {
    const bothHTML = renderProviderKPIHTML(normalizeBothQuotas('zenmux', { quotas: cardRows }), 'zenmux');
    expect(bothHTML).toContain('Usage unavailable');
    expect(bothHTML).not.toContain('NaN');
    expect(bothHTML).toContain('0.0%');
  });

  it('draws the All Providers card datasets', () => {
    const bothCharts = buildProviderCardDatasets('zenmux', historyRows, '6h');
    expect(bothCharts).toHaveLength(1);
    expect(bothCharts[0].data[0].y).toBe(0);
  });
});
