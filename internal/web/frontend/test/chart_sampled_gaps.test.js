// The history chart's gap detection on sampled history. Long ranges arrive
// sampled in SQL (about 200 evenly spread points), so their normal spacing
// exceeds the poll-based gap threshold.
import { afterEach, describe, expect, it } from 'vitest';
import { resetDashboard } from './dashboard.js';

const { anthropicQuotaLabel, isChartSeriesKey, processDataWithGaps } = globalThis;

const start = Date.UTC(2026, 9, 15);
// 7 days sampled to 200 points: ~50 minutes apart.
const step = (7 * 24 * 3600 * 1000) / 199;
const sampled = Array.from({ length: 200 }, (_, i) => ({ x: new Date(start + i * step), y: i % 100 }));

// The last index has no following segment, so only real segments matter.
const gaps = (result, points) => [...result.gapSegments].filter((i) => i < points.length - 1);

describe('sampled history ranges', () => {
  afterEach(resetDashboard);

  it('draws a continuous line, still flags an outage, and labels series and weekly buckets', () => {
    for (const range of ['7d', '30d']) {
      const result = processDataWithGaps(sampled, range);
      expect(gaps(result, sampled)).toHaveLength(0);
      expect(result.pointRadii.slice(1, -1).every((radius) => radius === 0)).toBe(true);
    }

    // A real outage (a full day missing) is still a gap.
    const withOutage = sampled.filter((_, i) => i < 80 || i > 110);
    const outage = processDataWithGaps(withOutage, '7d');
    expect(gaps(outage, withOutage)).toHaveLength(1);
    // The gap starts at the last point before the outage.
    expect(outage.gapSegments.has(79)).toBe(true);

    // Metadata fields are not series; normal keys are.
    expect(isChartSeriesKey('_source')).toBe(false);
    expect(isChartSeriesKey('capturedAt')).toBe(false);
    expect(isChartSeriesKey('five_hour')).toBe(true);

    // Per-model weekly buckets get a readable label.
    expect(anthropicQuotaLabel('seven_day_scoped_fable')).toBe('Weekly Fable');
  });
});
