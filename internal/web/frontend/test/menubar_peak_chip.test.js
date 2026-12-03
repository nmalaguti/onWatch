// The popover header carries the DeepSeek peak chip next to the provider name
// for the cards the server sends peak metadata for, and never for Anthropic.
// The header is the page's own markup (standardHeaderMarkup for the standard
// card, providerHeaderMarkup for the detailed one), mounted from the page's
// template, so a drift in either fails here.
//
// The page's 30s age ticker refreshes the chips too: it is what keeps a chip
// right while the popover sits open, and nothing else covers that it calls the
// helper.
import { afterEach, describe, expect, it, vi } from 'vitest';

import { mountMenubar, resetMenubar } from './menubar.js';
import { useTimezone } from './timezone.js';

await import('../../static/peak-hours.js');

const { providerHeaderMarkup, resetRefreshTimer, standardHeaderMarkup, state, updateAgeLabels } =
  await mountMenubar();

useTimezone('America/Los_Angeles');

const MINUTE = 60 * 1000;

afterEach(resetMenubar);

function freezeAt(iso) {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(iso));
}

// Command Code is one of the providers the DeepSeek schedule applies to; the
// daemon sends its metadata as `peak` beside the status and the quotas.
function commandCode() {
  return {
    label: 'Command Code',
    id: 'commandcode',
    base_provider: 'commandcode',
    status: 'healthy',
    highest_percent: 20,
    updated_at_time: new Date(Date.now() - 5 * MINUTE).toISOString(),
    peak: {
      provider: 'commandcode',
      model_note: 'Command Code DeepSeek models',
      pricing: 'peak $0.30 / $1.20',
    },
    quotas: [{ key: 'five_hour', label: '5-Hour', percent: 20, status: 'healthy' }],
  };
}

// Into the page, not just parsed: the ticker looks the chips up in the
// document.
function renderInto(markup) {
  const root = document.createElement('div');
  root.innerHTML = markup;
  document.body.append(root);
  return root;
}

function header(provider) {
  return renderInto(standardHeaderMarkup(provider));
}

describe('the popover peak chip', () => {
  it('sits by the provider name, with the countdown and the whole tooltip', () => {
    freezeAt('2026-10-22T07:50:00Z');
    const card = header(commandCode());
    const wrap = card.querySelector('.provider-copy .peak-chip-wrap');

    expect(card.querySelectorAll('.peak-chip-wrap')).toHaveLength(1);
    expect(card.querySelector('.peak-chip').classList.contains('promo-peak')).toBe(true);
    expect(card.querySelector('.peak-chip').textContent).toBe('Peak till 2h 10m');
    expect(wrap.getAttribute('data-peak-tip')).toBe(
      'DeepSeek peak 01:00-04:00 and 06:00-10:00 UTC, Mon-Fri; off-peak all other hours; Command Code DeepSeek models; peak $0.30 / $1.20',
    );
  });

  it('turns off-peak over the weekend', () => {
    freezeAt('2026-10-24T12:00:00Z');
    const card = header(commandCode());

    expect(card.querySelector('.peak-chip').classList.contains('promo-offpeak')).toBe(true);
    expect(card.querySelector('.peak-chip').textContent).toBe('Off-peak till 37h');
  });

  it('keeps the freshness label and the status dot', () => {
    freezeAt('2026-10-22T07:50:00Z');
    const card = header(commandCode());

    expect(card.querySelector('.provider-updated')).not.toBeNull();
    expect(card.querySelector('.provider-status-dot')).not.toBeNull();
  });

  it('renders no chip without peak metadata', () => {
    freezeAt('2026-10-22T07:50:00Z');
    const plain = commandCode();
    delete plain.peak;
    const card = header(plain);

    expect(card.querySelector('.peak-chip-wrap')).toBeNull();
    expect(card.innerHTML).not.toContain('peak-chip');
  });

  it('renders no chip and no promo for Anthropic', () => {
    freezeAt('2026-10-22T07:50:00Z');
    const anthropic = { ...commandCode(), label: 'Anthropic', id: 'anthropic', base_provider: 'anthropic' };
    delete anthropic.peak;
    const card = header(anthropic);

    expect(card.querySelector('.peak-chip')).toBeNull();
    expect(card.innerHTML).not.toContain('peak-chip');
    expect(card.innerHTML).not.toContain('promo');
  });
});

// The detailed card's header is a second copy of the standard one; the server
// may render either, so both must carry the chip.
describe('the detailed card header', () => {
  function detailedHeader(provider) {
    return renderInto(providerHeaderMarkup(provider));
  }

  it('carries the chip with the countdown', () => {
    freezeAt('2026-10-22T07:50:00Z');
    const card = detailedHeader(commandCode());

    expect(card.querySelectorAll('.peak-chip-wrap')).toHaveLength(1);
    expect(card.querySelector('.peak-chip').textContent).toBe('Peak till 2h 10m');
    expect(card.querySelector('.peak-chip').classList.contains('promo-peak')).toBe(true);
  });

  it('turns off-peak over the weekend', () => {
    freezeAt('2026-10-24T12:00:00Z');
    const label = detailedHeader(commandCode()).querySelector('.peak-chip');

    expect(label.textContent).toBe('Off-peak till 37h');
    expect(label.classList.contains('promo-offpeak')).toBe(true);
  });

  it('renders no chip without peak metadata', () => {
    freezeAt('2026-10-22T07:50:00Z');
    const plain = commandCode();
    delete plain.peak;

    expect(detailedHeader(plain).querySelector('.peak-chip-wrap')).toBeNull();
  });
});

// The popover's 30s age ticker is the only thing that moves a chip while the
// page sits open. It is driven through the page's own paths, not by calling the
// helper: updateAgeLabels is the tick handler, and resetRefreshTimer is what
// registers it.
describe('the 30 second age ticker', () => {
  it('refreshes the chips from updateAgeLabels', () => {
    freezeAt('2026-10-22T07:50:00Z');
    const card = header(commandCode());
    const label = card.querySelector('.peak-chip');
    expect(label.textContent).toBe('Peak till 2h 10m');

    vi.setSystemTime(new Date('2026-10-22T10:00:00Z'));
    updateAgeLabels();

    expect(card.querySelector('.peak-chip')).toBe(label);
    expect(label.textContent).toBe('Off-peak till 15h');
    expect(label.classList.contains('promo-offpeak')).toBe(true);
  });

  it('refreshes the chips as soon as it restarts the page timers', () => {
    // Both of the page's intervals are faked and none is advanced: only the
    // refresh resetRefreshTimer makes itself can have moved the chip here.
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    vi.setSystemTime(new Date('2026-10-22T07:50:00Z'));
    state.preferences.refresh_seconds = 60;
    const card = header(commandCode());
    expect(card.querySelector('.peak-chip').textContent).toBe('Peak till 2h 10m');

    vi.setSystemTime(new Date('2026-10-22T10:00:00Z'));
    resetRefreshTimer();

    expect(card.querySelector('.peak-chip').textContent).toBe('Off-peak till 15h');
    expect(card.querySelector('.peak-chip').classList.contains('promo-offpeak')).toBe(true);
  });

  it('registers that tick when it restarts the page timers', () => {
    // Both of the page's intervals are faked, so only the ticker's own 30s
    // timer can move the clock's chip. The data refresh stays out of reach: it
    // is set to a minute and the tick advances 30s.
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    vi.setSystemTime(new Date('2026-10-22T07:50:00Z'));
    state.preferences.refresh_seconds = 60;
    const card = header(commandCode());

    resetRefreshTimer();
    // 30s later the clock stands exactly on the 10:00 edge, so only the
    // ticker's own timer can have moved the chip.
    vi.setSystemTime(new Date('2026-10-22T09:59:30Z'));
    vi.advanceTimersByTime(30_000);

    expect(card.querySelector('.peak-chip').textContent).toBe('Off-peak till 15h');
    expect(card.querySelector('.peak-chip').classList.contains('promo-offpeak')).toBe(true);
  });
});
