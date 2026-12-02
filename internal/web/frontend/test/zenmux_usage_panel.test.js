// The Zenmux usage panel. It drives the real setupZenmuxUsage code: a failed
// refresh must leave the previously rendered rows in place and mark them stale
// instead of blanking the panel.
//
// happy-dom supplies the page, so the panel is built from real elements. The
// form's own requestSubmit() is what loads a page, on setup and on every submit.
import { afterEach, describe, expect, it } from 'vitest';
import { addElement, resetDashboard, stubFetch } from './dashboard.js';

const { setupZenmuxUsage } = globalThis;

const usage = {
  data: {
    tokensByModel: [{ bizTime: '20260901', modelSlug: 'sample/model', requestCounts: '2', tokens: '9' }],
  },
};

// The submit handler is async and requestSubmit does not wait for it: one
// macrotask turn lets its fetch and render finish.
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

async function submit(form) {
  form.requestSubmit();
  await settle();
}

// buildPanel builds the elements the page has for the panel. The dimension is a
// select so its value sticks; the period controls only need to hold the values
// setupZenmuxUsage writes into them.
function buildPanel() {
  const form = addElement('zenmux-usage-form', 'form');
  const dimension = addElement('zenmux-usage-dimension', 'select');
  dimension.innerHTML = '<option value="BIZ_MTH">Month</option><option value="BIZ_DT">Day</option>';
  dimension.value = 'BIZ_MTH';
  const billing = addElement('zenmux-usage-billing', 'select');
  billing.innerHTML = '<option value=""></option>';
  addElement('zenmux-usage-month', 'input');
  addElement('zenmux-usage-day', 'input');
  addElement('zenmux-usage-hour', 'input');
  addElement('zenmux-endpoint-results');
  return {
    form,
    results: addElement('zenmux-usage-results'),
    status: addElement('zenmux-usage-status'),
    stale: addElement('zenmux-usage-stale-dot'),
  };
}

describe('the Zenmux usage panel', () => {
  afterEach(resetDashboard);

  it('keeps the last results and marks them stale when a refresh fails', async () => {
    let failing = false;
    stubFetch(async () => {
      if (failing) throw new TypeError('Failed to fetch');
      return { ok: true, status: 200, json: async () => usage };
    });

    const panel = buildPanel();
    // setupZenmuxUsage submits the form itself, so this is the first load.
    setupZenmuxUsage();
    await settle();

    expect(panel.results.innerHTML).toContain('sample/model');
    expect(panel.status.textContent).toBe('');
    expect(panel.stale.classList.contains('stale')).toBe(false);

    const rendered = panel.results.innerHTML;
    failing = true;
    await submit(panel.form);
    expect(panel.results.innerHTML).toBe(rendered);
    expect(panel.status.textContent).toContain('unavailable');
    expect(panel.stale.classList.contains('stale')).toBe(true);
    expect(panel.stale.getAttribute('title')).toBeTruthy();

    failing = false;
    await submit(panel.form);
    expect(panel.stale.classList.contains('stale')).toBe(false);
    expect(panel.status.textContent).toBe('');
  });
});
