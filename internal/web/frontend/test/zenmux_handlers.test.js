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

describe('the Zenmux cards: status and reset', () => {
  afterEach(resetDashboard);

  it('shows the remaining percentage and its status, and counts down only a future reset', () => {
    const future = new Date(Date.now() + 3600000).toISOString();
    const past = new Date(Date.now() - 3600000).toISOString();
    const rows = [
      { name: 'five_hour', utilization: 92, cardPercent: 8, cardLabel: 'Remaining', resetsAt: future },
      // The reset already happened, so there is nothing to count down.
      { name: 'weekly', resetsAt: past },
      { name: 'monthly', limit: 42 },
    ];

    // The provider view and the All Providers view render the same cards.
    for (const html of [
      zenmuxCardsHTML(rows),
      renderProviderKPIHTML(normalizeBothQuotas('zenmux', { quotas: rows }), 'zenmux'),
    ]) {
      expect(html).toContain('8.0%');
      expect(html).toContain('Remaining');
      // The status follows utilization, not the remaining percentage shown.
      expect(html).toContain('data-status="critical"');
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

  it('renders known values, keeps unknown ones unknown and draws the history series', () => {
    const rows = [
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

    const html = zenmuxCardsHTML(rows);
    // A known zero is a value; the missing weekly figures are not.
    expect(html).toContain('0.0%');
    expect(html).toContain('Early resets remaining: 0');
    expect(html).toContain('Usage unavailable');
    expect(html).toContain('34,560 flows');
    expect(html).toContain('Used value: $1.88');
    expect(html).toContain('Limit value: $26.27');
    expect(html).not.toContain('NaN');
    expect(html).not.toContain('monthly reset');

    // Zenmux publishes a monthly cap but no monthly reset, so that card shows
    // neither a reset time nor a countdown.
    const page = new DOMParser().parseFromString(html, 'text/html');
    const monthly = page.querySelector('.quota-card[data-quota="monthly"]');
    expect(monthly.querySelector('.reset-time, .countdown')).toBeNull();

    const charts = zenmuxHistoryDatasets(
      [
        {
          capturedAt: '2026-11-01T00:00:00Z',
          quotas: [{ name: 'five_hour', utilization: 0 }, { name: 'weekly' }],
        },
        { capturedAt: '2026-11-01T00:01:00Z', quotas: [{ name: 'five_hour' }] },
      ],
      '6h',
    );
    expect(charts).toHaveLength(1);
    expect(charts[0].data[0].y).toBe(0);
    expect(charts[0].data[1].y).toBeNull();
    expect(charts[0].spanGaps).toBe(false);

    const bothQuotas = normalizeBothQuotas('zenmux', { quotas: rows });
    const bothHTML = renderProviderKPIHTML(bothQuotas, 'zenmux');
    expect(bothHTML).toContain('Usage unavailable');
    expect(bothHTML).not.toContain('NaN');
    expect(bothHTML).toContain('0.0%');

    const bothCharts = buildProviderCardDatasets(
      'zenmux',
      [
        {
          capturedAt: '2026-11-01T00:00:00Z',
          quotas: [{ name: 'five_hour', utilization: 0 }, { name: 'weekly' }],
        },
      ],
      '6h',
    );
    expect(bothCharts).toHaveLength(1);
    expect(bothCharts[0].data[0].y).toBe(0);
  });
});
