// A card that needs the user to act (re-auth, reconnect, browser access) must
// not print an inline tag next to the provider name. The reason and the action
// live on the status dot's custom tooltip, and the dot carries a distinct
// attention state that rides on top of the usage severity rather than replacing
// it. The age label alone shows staleness, so a stale card gets neither.
//
// The page and the markup come from ./menubar.js: the header and the card are
// built by the page's own functions, so the assertions read its elements.
import { afterEach, describe, expect, it } from 'vitest';

import { mountMenubar, resetMenubar } from './menubar.js';

const MINUTE = 60 * 1000;

const { providerHeaderMarkup, renderDetailedCard, renderStandardCard, standardHeaderMarkup } =
  await mountMenubar();

afterEach(resetMenubar);

// The card the popover shows for a healthy-but-warning provider.
function codex(overrides) {
  return {
    label: 'Codex',
    id: 'codex',
    base_provider: 'codex',
    status: 'warning',
    highest_percent: 42,
    updated_at_time: new Date(Date.now() - 5 * MINUTE).toISOString(),
    quotas: [{ key: 'weekly', label: 'Weekly', percent: 42, status: 'warning' }],
    ...overrides,
  };
}

// renderInto puts markup in the page and hands back its root, so the assertions
// read the elements the page builds instead of matching its text.
function renderInto(markup) {
  const root = document.createElement('div');
  root.innerHTML = markup;
  document.body.append(root);
  return root;
}

function dotOf(header) {
  return header.querySelector('.provider-status-dot');
}

function tipOf(header) {
  return header.querySelector('.provider-status .provider-status-tip');
}

describe('a card that needs an action', () => {
  it('marks the dot and puts the reason and the fix on its tooltip', () => {
    const header = renderInto(standardHeaderMarkup(codex({ connection_status: 'paused' })));

    expect(dotOf(header)).not.toBeNull();
    expect(dotOf(header).classList.contains('status-attention')).toBe(true);
    expect(tipOf(header).textContent).toContain('Codex auth failed');
    // The reason is announced even where the tooltip is not shown.
    expect(header.querySelector('.provider-status').getAttribute('aria-label')).toContain(
      'Codex auth failed',
    );
    expect(header.querySelector('.quota-source-tag')).toBeNull();
  });

  it('reads reconnect and browser access the same way', () => {
    const reconnect = renderInto(standardHeaderMarkup(codex({ connection_status: 'reconnect' })));

    expect(dotOf(reconnect).classList.contains('status-attention')).toBe(true);
    expect(tipOf(reconnect).textContent).toContain('Reconnect required');
    expect(reconnect.querySelector('.quota-source-tag')).toBeNull();

    const denied = renderInto(
      standardHeaderMarkup(codex({ connection: { reason: 'browser_access_denied' } })),
    );

    expect(dotOf(denied).classList.contains('status-attention')).toBe(true);
    expect(tipOf(denied).textContent).toContain('Browser access required');
    expect(denied.querySelector('.quota-source-tag')).toBeNull();
  });

  it('prints no inline tag in either card view', () => {
    // The three actions a card can ask for, each rendered the way the standard
    // and the detailed view build it: the tag used to sit next to the provider
    // name in both, so a card-level check has to cover both.
    const cards = {
      reconnect: codex({ connection_status: 'reconnect' }),
      denied: codex({ connection: { reason: 'browser_access_denied' } }),
      // Re-authentication: a paused provider that is not Codex.
      reauth: codex({
        id: 'anthropic',
        label: 'Anthropic',
        base_provider: 'anthropic',
        connection_status: 'paused',
      }),
    };

    for (const [action, provider] of Object.entries(cards)) {
      for (const markup of [renderStandardCard(provider, 2), renderDetailedCard(provider)]) {
        const card = renderInto(markup);
        expect(card.outerHTML, action).not.toContain('quota-source-tag');
      }
    }
  });

  it('keeps the age and the quotas visible', () => {
    const header = renderInto(standardHeaderMarkup(codex({ connection_status: 'paused' })));
    const card = renderInto(renderStandardCard(codex({ connection_status: 'paused' }), 2));

    expect(header.querySelector('.provider-updated').textContent).toBe('5m');
    expect(card.querySelector('.quota-tile')).not.toBeNull();
    expect(card.querySelector('.quota-ring-pct').textContent).toBe('42%');
    // The tile keeps the page's semantic label for the weekly window.
    expect(card.querySelector('.quota-tile-label').textContent).toBe('Weekly');
    expect(card.querySelector('.quota-source-tag')).toBeNull();
    // A card that asks for an action still shows its numbers: the tile is only
    // worth asserting if nothing above it hides it.
    const grid = card.querySelector('.quota-grid');
    expect(grid).not.toBeNull();
    expect(grid.closest('.hidden')).toBeNull();
    expect(grid.style.display).not.toBe('none');
  });
});

describe('a card that needs nothing', () => {
  it('keeps a plain severity dot when it is healthy', () => {
    const header = renderInto(standardHeaderMarkup(codex({ status: 'healthy', connection_status: '' })));

    expect(dotOf(header)).not.toBeNull();
    expect(dotOf(header).classList.contains('status-attention')).toBe(false);
    expect(header.querySelector('.quota-source-tag')).toBeNull();
  });

  it('keeps the severity dot for high usage with no action to take', () => {
    const header = renderInto(
      standardHeaderMarkup(codex({ status: 'critical', connection_status: '', highest_percent: 97 })),
    );

    expect(dotOf(header).classList.contains('status-attention')).toBe(false);
    expect(dotOf(header).classList.contains('status-critical')).toBe(true);
    expect(tipOf(header).textContent).not.toContain('auth failed');
  });

  it('leaves staleness to the age label', () => {
    const header = renderInto(standardHeaderMarkup(codex({ connection_status: 'stale' })));

    expect(dotOf(header).classList.contains('status-attention')).toBe(false);
    expect(header.querySelector('.quota-source-tag')).toBeNull();
    // The markup, not the text: the phrase moved onto an attribute once, where
    // textContent could not see it.
    expect(header.outerHTML).not.toContain('Updates unavailable');
  });
});

describe('the shared header', () => {
  it('shows the same dot for the minimal and detailed views', () => {
    const header = renderInto(providerHeaderMarkup(codex({ connection_status: 'paused' })));

    expect(dotOf(header)).not.toBeNull();
    expect(dotOf(header).classList.contains('status-attention')).toBe(true);
    expect(header.querySelector('.quota-source-tag')).toBeNull();
  });
});

describe('the attention state and the severity fill', () => {
  it('adds the attention ring without dropping the severity class', () => {
    const header = renderInto(
      standardHeaderMarkup(
        codex({
          status: 'critical',
          highest_percent: 100,
          connection_status: 'paused',
          quotas: [{ key: 'weekly', label: 'Weekly', percent: 100, status: 'critical' }],
        }),
      ),
    );

    expect(dotOf(header).classList.contains('status-critical')).toBe(true);
    expect(dotOf(header).classList.contains('status-attention')).toBe(true);
    expect(tipOf(header)).not.toBeNull();
  });

  it('leaves a healthy card at its own severity when it is only stale', () => {
    const header = renderInto(
      standardHeaderMarkup(
        codex({
          status: 'healthy',
          highest_percent: 20,
          connection_status: 'stale',
          quotas: [{ key: 'weekly', label: 'Weekly', percent: 20, status: 'healthy' }],
        }),
      ),
    );

    expect(dotOf(header).classList.contains('status-healthy')).toBe(true);
    expect(dotOf(header).classList.contains('status-attention')).toBe(false);
    expect(dotOf(header).classList.contains('status-critical')).toBe(false);
    expect(header.querySelector('.quota-source-tag')).toBeNull();
  });
});
