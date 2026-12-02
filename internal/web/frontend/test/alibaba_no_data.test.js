// The Alibaba Token Plan card before the first successful poll, and what a
// failed storage read does to it.
//
// happy-dom supplies document, window, localStorage, sessionStorage, navigator
// and getComputedStyle, so the grid is a real element; nothing else is needed
// from the page.
import { afterEach, describe, expect, it } from 'vitest';
import { addElement, resetDashboard } from './dashboard.js';

const {
  alibabaCanRenderPayload,
  alibabaEffectiveQuotas,
  alibabaQuotaSetsMatch,
  alibabaShowReadError,
  renderAlibabaQuotaCards,
} = globalThis;

const healthyQuota = { name: 'five_hour', utilization: 12.5, status: 'healthy' };

describe('the Alibaba card before the first poll', () => {
  afterEach(resetDashboard);

  it('shows a no-data state instead of a fabricated healthy 0%', () => {
    // No fabricated placeholder list.
    expect(alibabaEffectiveQuotas([])).toEqual([]);
    expect(alibabaEffectiveQuotas(null)).toEqual([]);

    const grid = addElement('quota-grid-alibaba');
    expect(alibabaQuotaSetsMatch(grid, [])).toBe(false);

    renderAlibabaQuotaCards([], 'quota-grid-alibaba');
    expect(grid.innerHTML).toContain('empty-state');
    expect(grid.innerHTML).not.toContain('0.0%');
    expect(grid.innerHTML).toContain('No Alibaba data yet');
    // The rendered empty state counts as a match, so it is not redrawn: the real
    // grid lets the check find the paragraph the render just wrote, rather than
    // needing the empty state faked for it.
    expect(alibabaQuotaSetsMatch(grid, [])).toBe(true);

    // A real payload still renders cards.
    const real = addElement('quota-grid-real');
    renderAlibabaQuotaCards([healthyQuota], 'quota-grid-real');
    expect(real.innerHTML).not.toContain('empty-state');
    expect(real.innerHTML).toContain('12.5%');
  });
});

describe('an Alibaba storage read that failed', () => {
  afterEach(resetDashboard);

  it('keeps rendered cards and explains a blank panel only on the first load', () => {
    // A failed read carries no rows and must be ignored, so the grid is untouched.
    expect(alibabaCanRenderPayload({ quotas: [], readOK: false })).toBe(false);
    expect(alibabaCanRenderPayload({ quotas: null, readOK: false })).toBe(false);
    // A successful empty read renders the empty state once.
    expect(alibabaCanRenderPayload({ quotas: [], readOK: true })).toBe(true);
    expect(alibabaCanRenderPayload({ quotas: [{ name: 'five_hour', utilization: 1 }] })).toBe(true);

    // First load + failed read: nothing is rendered yet, so the panel explains
    // the failed read in the empty-state style instead of staying blank.
    const first = addElement('quota-grid-alibaba');
    alibabaShowReadError('quota-grid-alibaba');
    expect(first.innerHTML).toContain('empty-state');
    expect(first.innerHTML).toContain('Could not load Alibaba data');

    // The read-error marker keeps the message from counting as the real empty
    // state, so a later successful load redraws the grid.
    expect(alibabaQuotaSetsMatch(first, [])).toBe(false);
    // fetchCurrent only redraws when the grid does not already match.
    if (!alibabaQuotaSetsMatch(first, [healthyQuota])) {
      renderAlibabaQuotaCards([healthyQuota], 'quota-grid-alibaba');
    }
    expect(first.innerHTML).not.toContain('Could not load Alibaba data');
    expect(first.innerHTML).not.toContain('empty-state');
    expect(first.innerHTML).toContain('12.5%');

    // Populated grid + failed read: the cards stay and no message replaces them.
    const grid = addElement('quota-grid-populated');
    renderAlibabaQuotaCards([{ name: 'five_hour', utilization: 1 }], 'quota-grid-populated');
    const before = grid.innerHTML;
    expect(grid.querySelectorAll('.alibaba-card')).toHaveLength(1);
    if (alibabaCanRenderPayload({ quotas: [], readOK: false })) {
      renderAlibabaQuotaCards([], 'quota-grid-populated');
    }
    alibabaShowReadError('quota-grid-populated');
    expect(grid.querySelectorAll('.alibaba-card')).toHaveLength(1);
    expect(grid.innerHTML).toBe(before);
    expect(grid.innerHTML).not.toContain('Could not load Alibaba data');
  });
});
