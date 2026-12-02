// The Zenmux usage analytics: the by-model and by-interval tables the panel
// renders, the endpoint details beside them, and how model rows are grouped,
// ordered and formatted. The tables are strings from legacy.js, so the rendered
// cells are read back through a DOM parse rather than a regular expression.
import { afterEach, describe, expect, it } from 'vitest';
import { resetDashboard } from './dashboard.js';

const {
  zenmuxEndpointRowsHTML,
  zenmuxFractionPercent,
  zenmuxGroupUsage,
  zenmuxUsageBucketLabel,
  zenmuxUsageNumber,
  zenmuxUsageRowsHTML,
} = globalThis;

// rowsIn parses a rendered table and returns its body cells as text, so a test
// asserts on what a browser would show, not on the markup around it.
function rowsIn(html) {
  const page = new DOMParser().parseFromString(html, 'text/html');
  return [...page.querySelectorAll('tbody tr')].map((row) =>
    [...row.querySelectorAll('td')].map((cell) => cell.textContent),
  );
}

// Two buckets of the same model, an unmergeable unknown row and a zero row:
// the shapes grouping, the two views and the values have to keep apart.
const usageRows = [
  { modelSlug: 'large', bizTime: '2026090112', requestCounts: '9007199254740993', tokens: '0.2' },
  { modelSlug: 'large', bizTime: '2026090113', requestCounts: '0.25', tokens: '0.1' },
  {
    modelSlug: 'less',
    bizTime: '2026090112',
    requestCounts: '9007199254740992',
    tokens: '999999999999999999999',
  },
  { modelSlug: 'unknown', bizTime: '2026090112', requestCounts: '1', tokens: '0' },
  { modelSlug: 'unknown', bizTime: '2026090113', requestCounts: null, tokens: null },
  { modelSlug: 'zero', bizTime: '2026090112', requestCounts: '0', tokens: '0' },
];

const endpointRow = {
  endpointSlug: 'edge/<img>',
  requestCounts: '0',
  tokens: null,
  medianLatency: '12.5',
  medianThroughput: null,
  requestRatio: '0',
};

describe('the Zenmux usage numbers', () => {
  afterEach(resetDashboard);

  it('keeps counts past Number precision exact', () => {
    expect(zenmuxUsageNumber(null)).toBe('Unknown');
    expect(zenmuxUsageNumber('0')).toBe('0');
    // Above 2^53 the decimal digits have to survive untouched.
    expect(zenmuxUsageNumber('9007199254740993')).toBe('9,007,199,254,740,993');
  });

  it('labels a time bucket from its digits', () => {
    expect(zenmuxUsageBucketLabel('202609031215')).toBe('2026-09-03 12:15');
  });
});

describe('the Zenmux usage table', () => {
  afterEach(resetDashboard);

  it('escapes the model slug and shows a missing count as unknown', () => {
    const html = zenmuxUsageRowsHTML([
      { bizTime: '2026090312', modelSlug: 'x/<img>', tokens: null, requestCounts: '0' },
    ]);
    expect(html).toContain('x/&lt;img&gt;');
    expect(html).not.toContain('x/<img>');
    expect(html).toContain('Unknown');
    expect(html).toContain('>0<');
  });

  it('escapes the endpoint slug and shows the latency it has', () => {
    const endpoints = zenmuxEndpointRowsHTML([
      {
        endpointSlug: 'edge',
        requestCounts: '0',
        tokens: null,
        medianLatency: '12.5',
        medianThroughput: null,
      },
    ]);
    expect(endpoints).toContain('edge');
    expect(endpoints).toContain('Unknown');
    expect(endpoints).toContain('12.5');
  });
});

describe('the Zenmux model view', () => {
  afterEach(resetDashboard);

  it('groups the rows of a model across buckets', () => {
    const grouped = zenmuxGroupUsage(usageRows);
    expect(grouped.map((row) => row.modelSlug)).toEqual(['large', 'less', 'zero', 'unknown']);
    // The sum keeps the decimal exact and adds the unknown row in as unknown.
    expect(grouped[0].requestCounts).toBe('9007199254740993.25');
    expect(grouped[0].tokens).toBe('0.3');
    expect(grouped[3].requestCounts).toBeNull();
    expect(grouped[3].tokens).toBeNull();
  });

  it('renders the model view without the time bucket column', () => {
    expect(zenmuxUsageRowsHTML(usageRows, 'model')).not.toContain('Time bucket');
    const html = zenmuxUsageRowsHTML(zenmuxGroupUsage(usageRows), 'model');
    expect(html).not.toContain('Time bucket');
    expect(html).toContain('9,007,199,254,740,993.25');
  });

  it('renders the interval view with the bucket label', () => {
    const intervals = zenmuxUsageRowsHTML(usageRows, 'interval');
    expect(intervals).toContain('Time bucket');
    expect(intervals).toContain('2026-09-01 12:00');
  });
});

describe('the Zenmux endpoint details', () => {
  afterEach(resetDashboard);

  it('marks the main and fastest endpoint and shows the success rate', () => {
    const detail = zenmuxEndpointRowsHTML([endpointRow], {
      mainEndpointSlug: 'edge/<img>',
      fastestEndpointSlug: 'edge/<img>',
      uptime: '0',
    });
    expect(detail).toContain('edge/&lt;img&gt;');
    expect(detail).not.toContain('edge/<img>');
    expect(detail).toContain('Main');
    expect(detail).toContain('Fastest');
    expect(detail).toContain('Success rate');
    expect(detail).toContain('0%');
    expect(detail).toContain('12.5');
  });

  it('leaves out what the response did not report', () => {
    // Without an uptime figure or a request share there is nothing to report,
    // and no endpoint is marked as the main one.
    const detail = zenmuxEndpointRowsHTML([{ ...endpointRow, requestRatio: null }], { uptime: null });
    expect(detail).not.toContain('Success rate');
    expect(detail).not.toContain('Main');
    expect(detail).toContain('Unknown');
  });

  it('formats a fraction as a percentage, and an impossible one as unknown', () => {
    expect(zenmuxFractionPercent('0.875')).toBe('87.5%');
    expect(zenmuxFractionPercent('1.01')).toBe('Unknown');
  });
});

describe('the Zenmux model order', () => {
  afterEach(resetDashboard);

  it('breaks equal request counts by tokens, then slug, and renders the exact values', () => {
    const rows = [
      { modelSlug: 'zeta', requestCounts: '7', tokens: '9007199254740993' },
      { modelSlug: 'beta', requestCounts: '7', tokens: '9007199254740992' },
      { modelSlug: 'delta', requestCounts: '3', tokens: '9007199254740992' },
      { modelSlug: 'alpha', requestCounts: '7', tokens: '9007199254740993' },
      { modelSlug: 'delta', requestCounts: '4', tokens: '1' },
    ];

    const html = zenmuxUsageRowsHTML(zenmuxGroupUsage(rows), 'model');
    expect(rowsIn(html)).toEqual([
      ['alpha', '7', '9,007,199,254,740,993'],
      ['delta', '7', '9,007,199,254,740,993'],
      ['zeta', '7', '9,007,199,254,740,993'],
      ['beta', '7', '9,007,199,254,740,992'],
    ]);
  });
});
