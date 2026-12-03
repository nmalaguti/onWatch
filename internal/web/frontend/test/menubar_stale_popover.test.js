// The stale indicator: a card whose data is older than its cadence gets an amber
// age label and a hollow dot, with the reason on the existing custom tooltip. It
// must coexist with the attention ring, and the local 30s ticker must be able to
// turn a card stale with no new response.
//
// The page and every function here come from ./menubar.js, so the markup is the
// page's own; the clock is the only thing faked.
import { afterEach, describe, expect, it, vi } from 'vitest';

import { mountMenubar, resetMenubar } from './menubar.js';

const MINUTE = 60 * 1000;
const NOW = 1_700_000_000_000;

const {
  providerStaleFromAttributes,
  providerStaleNow,
  renderStandardCard,
  standardHeaderMarkup,
  state,
  staleTooltipText,
  updateAgeLabels,
} = await mountMenubar();

afterEach(resetMenubar);

function freezeClock() {
  vi.useFakeTimers({ now: NOW });
}

const ago = (ms) => new Date(NOW - ms).toISOString();

// renderInto puts markup in the page and hands back its root, so the assertions
// read the elements the page builds instead of matching its text.
function renderInto(markup) {
  const root = document.createElement('div');
  root.innerHTML = markup;
  document.body.append(root);
  return root;
}

// The card the server marks stale: 14 minutes old against a 15 minute cadence,
// with a class reason for the tooltip.
function staleProvider() {
  return {
    label: 'Anthropic',
    id: 'anthropic',
    base_provider: 'anthropic',
    status: 'healthy',
    highest_percent: 40,
    updated_at_time: ago(14 * MINUTE),
    stale: true,
    stale_reason: 'network error',
    stale_after_seconds: 900,
    quotas: [{ key: 'five_hour', label: '5-Hour', percent: 40, status: 'healthy' }],
  };
}

describe('a stale card', () => {
  it('marks the age label and the status dot', () => {
    freezeClock();
    const header = renderInto(standardHeaderMarkup(staleProvider()));

    expect(header.querySelector('.provider-age')).not.toBeNull();
    expect(header.querySelector('.provider-age').querySelector('.is-stale')).not.toBeNull();
    expect(header.querySelector('.provider-status-dot').classList.contains('is-stale')).toBe(true);
  });

  it('pairs the age with the reason on the tooltip', () => {
    freezeClock();
    const header = renderInto(standardHeaderMarkup(staleProvider()));

    expect(header.querySelector('.provider-age .provider-status-tip').textContent).toBe(
      'Last updated 14m ago - network error',
    );
  });

  it('keeps the usage severity on the dot', () => {
    freezeClock();
    const header = renderInto(standardHeaderMarkup(staleProvider()));
    const dot = header.querySelector('.provider-status-dot');

    // The ring is a CSS treatment of is-stale; the fill still says healthy.
    expect(dot.classList.contains('status-healthy')).toBe(true);
    expect(dot.classList.contains('status-attention')).toBe(false);
  });

  it('shows a generic server reason as it is', () => {
    freezeClock();
    const provider = { ...staleProvider(), stale_reason: 'no update in 14m' };
    const header = renderInto(standardHeaderMarkup(provider));

    expect(header.querySelector('.provider-age .provider-status-tip').textContent).toBe('no update in 14m');
  });

  it('shows both treatments with an attention state, attention wording on the dot', () => {
    freezeClock();
    const provider = { ...staleProvider(), connection_status: 'paused' };
    const header = renderInto(standardHeaderMarkup(provider));
    const dot = header.querySelector('.provider-status-dot');

    expect(dot.classList.contains('status-attention')).toBe(true);
    expect(dot.classList.contains('is-stale')).toBe(true);
    expect(header.querySelector('.provider-status .provider-status-tip').textContent).toContain(
      'auth failed',
    );
  });

  it('leaves a fresh card plain', () => {
    freezeClock();
    const provider = { ...staleProvider(), stale: false, updated_at_time: ago(0) };
    const header = renderInto(standardHeaderMarkup(provider));

    expect(header.querySelector('.is-stale')).toBeNull();
    expect(header.textContent).not.toContain('Last updated');
  });

  it('still renders the quota numbers', () => {
    freezeClock();
    const card = renderInto(renderStandardCard(staleProvider(), 2));

    expect(card.querySelector('.quota-ring-pct').textContent).toBe('40%');
    // The tile keeps the page's compact label for a 5-hour window.
    expect(card.querySelector('.quota-tile-label').textContent).toBe('5hr');
  });
});

describe('the stale ticker', () => {
  it('decides staleness from the attributes alone', () => {
    freezeClock();

    expect(providerStaleFromAttributes(ago(2 * MINUTE), '300')).toBe(false);
    expect(providerStaleFromAttributes(ago(10 * MINUTE), '300')).toBe(true);
    // Manual cards carry no cadence and never age out.
    expect(providerStaleFromAttributes(ago(10 * MINUTE), '0')).toBe(false);
    expect(providerStaleFromAttributes(ago(10 * MINUTE), '')).toBe(false);
    expect(providerStaleFromAttributes('', '300')).toBe(false);
    // A zero timestamp is "no data", not 1970: it must not read as ancient.
    expect(providerStaleFromAttributes('1970-01-01T00:00:00Z', '300')).toBe(false);
  });

  it('keeps the reason while advancing the age phrase', () => {
    freezeClock();

    expect(staleTooltipText(ago(20 * MINUTE), '20m', 'Last updated 14m ago - network error')).toBe(
      'Last updated 20m ago - network error',
    );
    expect(staleTooltipText(ago(20 * MINUTE), '20m', 'no update in 14m')).toBe('no update in 20m');
    expect(staleTooltipText(ago(20 * MINUTE), 'now', 'Last updated 14m ago - auth')).toBe(
      'Last updated just now - auth',
    );
  });
});

describe('updateAgeLabels', () => {
  // A status cluster as the page renders it, with the dot not yet stale.
  function renderStatus(updatedAt, staleAfter) {
    const cluster = document.createElement('span');
    cluster.className = 'provider-status';
    cluster.setAttribute('data-updated-at', updatedAt);
    cluster.setAttribute('data-stale-after', staleAfter);
    cluster.innerHTML = '<span class="provider-status-dot status-healthy"></span>';
    document.getElementById('menubar-body').append(cluster);
    return cluster;
  }

  it('re-renders once a card crosses its stale window', () => {
    freezeClock();
    state.loading = false;
    renderStatus(ago(15 * MINUTE), '300');

    updateAgeLabels();

    const body = document.getElementById('menubar-body');
    expect(body.querySelector('.provider-status')).toBeNull();
    expect(body.textContent).toContain('No Data');
  });

  it('leaves a card inside its window where it is', () => {
    freezeClock();
    state.loading = false;
    renderStatus(ago(2 * MINUTE), '300');

    updateAgeLabels();

    const body = document.getElementById('menubar-body');
    expect(body.querySelector('.provider-status')).not.toBeNull();
    expect(body.textContent).not.toContain('No Data');
  });
});

describe('stale_checked_at', () => {
  const HOUR = 60 * MINUTE;
  const old = () => ago(3 * HOUR);
  const fresh = () => ago(MINUTE);

  // An Anthropic hybrid card carries the honest oldest quota age in
  // updated_at_time but judges staleness from the statusline-fed primary
  // windows, which is what stale_checked_at records.
  function hybrid(updatedAt, checkedAt) {
    return {
      label: 'Anthropic',
      id: 'anthropic',
      base_provider: 'anthropic',
      status: 'healthy',
      highest_percent: 40,
      updated_at_time: updatedAt,
      stale_checked_at: checkedAt,
      stale_after_seconds: 900,
      quotas: [],
    };
  }

  it('judges the card stale from it, not from the oldest quota', () => {
    freezeClock();

    expect(providerStaleNow(hybrid(old(), fresh()))).toBe(false);
    expect(renderInto(standardHeaderMarkup(hybrid(old(), fresh()))).querySelector('.is-stale')).toBeNull();
    expect(providerStaleNow(hybrid(fresh(), old()))).toBe(true);
  });

  it('wins over the updated time in the ticker', () => {
    freezeClock();

    expect(providerStaleFromAttributes(fresh(), '900', old())).toBe(true);
    expect(providerStaleFromAttributes(fresh(), '900', '')).toBe(false);
    expect(providerStaleFromAttributes(old(), '900', '')).toBe(true);
    expect(providerStaleFromAttributes(old(), '900', fresh())).toBe(false);
  });

  it('reaches the dot as a data attribute for the ticker', () => {
    freezeClock();
    const header = renderInto(standardHeaderMarkup(hybrid(old(), fresh())));

    expect(header.querySelector('.provider-status').getAttribute('data-stale-checked-at')).toBe(fresh());
  });
});
