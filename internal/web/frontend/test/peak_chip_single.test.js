// The DeepSeek peak chip: every provider card renders exactly one. The
// individual views put it on the first quota (or the primary balance) card; the
// All Providers view must not add a second one in the card header, and must
// still show one for balance-only providers.
//
// happy-dom supplies the page, so the chip is counted in the real DOM. The chip
// itself comes from static/peak-hours.js, the same helper the page loads.
import { afterEach, describe, expect, it } from 'vitest';
import { addElement, resetDashboard, State } from './dashboard.js';

await import('../../static/peak-hours.js');

const { renderAllProvidersView, renderBalanceCards, renderCommandCodeQuotaCards, renderOpenCodeQuotaCards } =
  globalThis;

const chips = (root) => root.querySelectorAll('.peak-chip-wrap').length;

const twoQuotas = [
  { name: 'five_hour', utilization: 20, status: 'healthy' },
  { name: 'weekly', utilization: 30, status: 'healthy' },
];

// getBothViewProviders reads the provider tabs, which decide the order of the
// All Providers cards.
function providerTabs() {
  const tabs = addElement('provider-tabs');
  for (const provider of ['commandcode', 'opencode', 'deepseek']) {
    const tab = document.createElement('button');
    tab.className = 'provider-tab';
    tab.dataset.provider = provider;
    tabs.append(tab);
  }
}

describe('the DeepSeek peak chip', () => {
  afterEach(resetDashboard);

  it('appears once on every provider card', () => {
    State.currentRange = '6h';

    // Individual provider views: one chip per grid.
    const commandCode = addElement('quota-grid-commandcode');
    renderCommandCodeQuotaCards(twoQuotas, 'quota-grid-commandcode');
    expect(chips(commandCode)).toBe(1);

    const openCode = addElement('quota-grid-opencode');
    renderOpenCodeQuotaCards(twoQuotas, 'quota-grid-opencode');
    expect(chips(openCode)).toBe(1);

    const deepSeek = addElement('quota-grid-deepseek');
    renderBalanceCards(
      'deepseek',
      { status: 'healthy', currency: 'USD', total: 4.2, granted: 1, toppedUp: 3.2 },
      'quota-grid-deepseek',
    );
    expect(chips(deepSeek)).toBe(1);

    // All Providers view: one chip per provider card.
    providerTabs();
    State.allProvidersCurrent = {
      commandcode: { quotas: twoQuotas, planType: '' },
      opencode: { quotas: [twoQuotas[0]], planName: '' },
      deepseek: {
        capturedAt: new Date().toISOString(),
        balance: { status: 'healthy', currency: 'USD', total: 4.2 },
      },
    };
    State.allProvidersInsights = {};
    State.allProvidersHistory = {};
    const all = addElement('all-providers-container');
    renderAllProvidersView();

    const cards = all.querySelectorAll('.provider-card');
    expect(cards).toHaveLength(3);
    for (const card of cards) {
      expect(chips(card), `${card.dataset.provider} All Providers card`).toBe(1);
    }
  });
});
