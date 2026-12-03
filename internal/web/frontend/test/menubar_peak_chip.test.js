// The popover header carries the DeepSeek peak chip next to the provider name
// for the cards the server sends peak metadata for, and never for Anthropic.
// The header is the page's own standardHeaderMarkup, mounted from the page's
// template, so a drift in the header fails here.
import { afterEach, describe, expect, it, vi } from 'vitest';

import { mountMenubar, resetMenubar } from './menubar.js';

await import('../../static/peak-hours.js');

const { standardHeaderMarkup } = await mountMenubar();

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

function renderHeader(provider) {
  const root = document.createElement('div');
  root.innerHTML = standardHeaderMarkup(provider);
  return root;
}

describe('the popover peak chip', () => {
  it('sits by the provider name, with the countdown and the whole tooltip', () => {
    freezeAt('2026-10-22T07:50:00Z');
    const header = renderHeader(commandCode());
    const wrap = header.querySelector('.provider-copy .peak-chip-wrap');

    expect(header.querySelectorAll('.peak-chip-wrap')).toHaveLength(1);
    expect(header.querySelector('.peak-chip').classList.contains('promo-peak')).toBe(true);
    expect(header.querySelector('.peak-chip').textContent).toBe('Peak till 2h 10m');
    expect(wrap.getAttribute('data-peak-tip')).toBe(
      'DeepSeek peak 01:00-04:00 and 06:00-10:00 UTC, Mon-Fri; off-peak all other hours; Command Code DeepSeek models; peak $0.30 / $1.20',
    );
  });

  it('turns off-peak over the weekend', () => {
    freezeAt('2026-10-24T12:00:00Z');
    const header = renderHeader(commandCode());

    expect(header.querySelector('.peak-chip').classList.contains('promo-offpeak')).toBe(true);
    expect(header.querySelector('.peak-chip').textContent).toBe('Off-peak till 37h');
  });

  it('keeps the freshness label and the status dot', () => {
    freezeAt('2026-10-22T07:50:00Z');
    const header = renderHeader(commandCode());

    expect(header.querySelector('.provider-updated')).not.toBeNull();
    expect(header.querySelector('.provider-status-dot')).not.toBeNull();
  });

  it('renders no chip without peak metadata', () => {
    freezeAt('2026-10-22T07:50:00Z');
    const plain = commandCode();
    delete plain.peak;
    const header = renderHeader(plain);

    expect(header.querySelector('.peak-chip-wrap')).toBeNull();
    expect(header.innerHTML).not.toContain('peak-chip');
  });

  it('renders no chip and no promo for Anthropic', () => {
    freezeAt('2026-10-22T07:50:00Z');
    const anthropic = { ...commandCode(), label: 'Anthropic', id: 'anthropic', base_provider: 'anthropic' };
    delete anthropic.peak;
    const header = renderHeader(anthropic);

    expect(header.querySelector('.peak-chip')).toBeNull();
    expect(header.innerHTML).not.toContain('peak-chip');
    expect(header.innerHTML).not.toContain('promo');
  });
});
