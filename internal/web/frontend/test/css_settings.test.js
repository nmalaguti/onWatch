// The dashboard's stylesheet: the settings density and tab-order rules that keep
// the provider list from turning the settings page into a scroll. The rules are
// read with postcss (see ./css.js), so a duplicate rule later in the sheet is seen
// and a commented-out declaration is not.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { loadStylesheet, mediaRules, rules, winning } from './css.js';

const style = loadStylesheet('style.css');

// A row stacks its children when the direction starts with "column" — column or
// column-reverse — and flex-flow sets the same thing in one declaration.
const expectNoColumn = (matched) => {
  const direction = winning(matched, 'flex-direction');
  if (direction !== undefined) expect(direction).not.toMatch(/^column/);

  const flow = winning(matched, 'flex-flow');
  if (flow !== undefined) expect(flow).not.toMatch(/\bcolumn\b/);
};

// The one check here that is not about the stylesheet: the short webhook event and
// notification options have to carry the compact variant's classes.
const settingsPage = readFileSync(
  join(import.meta.dirname, '..', '..', 'templates', 'settings.html'),
  'utf8',
);

describe('the dashboard tab order', () => {
  // The list is one row per provider, so a row that stacks its label and input
  // vertically turns this section into roughly 1,900px of scrolling.
  it('lays each row out horizontally', () => {
    const row = rules(style, '.dashboard-tab-order-item');

    expect(winning(row, 'display')).toBe('grid');
    expect(winning(row, 'grid-template-columns')).toBeDefined();
    expectNoColumn(rules(style, '.dashboard-tab-order-fields'));
  });

  // Stacking the two reorder arrows vertically forces the row taller than its
  // text content needs.
  it('keeps the reorder arrows side by side', () => {
    expectNoColumn(rules(style, '.dashboard-tab-order-move'));
  });

  // The grid only makes sense while there is room for it; narrow viewports must
  // fall back to the stacked layout rather than crushing the rename input. Other
  // sections share this width, so every block for it is collected and the one
  // naming the row rule has to carry the restack.
  it('restacks the rows on narrow viewports', () => {
    const narrow = mediaRules(style, '(max-width: 720px)', '.dashboard-tab-order-item');

    expect(narrow).not.toHaveLength(0);
    expect(winning(narrow, 'grid-template-columns')).toBe('auto minmax(0, 1fr) auto');
  });
});

describe('the settings density', () => {
  // Density is the point of the change, so pin the paddings that drive row height
  // against the values they replaced. The three rules have to exist: a selector
  // that went missing would otherwise pass a not-toMatch on undefined.
  it('keeps the sections compact', () => {
    const section = winning(rules(style, '.settings-section'), 'padding');
    const description = winning(rules(style, '.settings-section-desc'), 'margin');
    const toggleRow = winning(rules(style, '.settings-toggle-row'), 'padding');

    expect(section).toBeDefined();
    expect(section).not.toMatch(/^24px/);
    expect(description).toBeDefined();
    expect(description).not.toMatch(/^0 0 20px/);
    expect(toggleRow).toBeDefined();
    expect(toggleRow).not.toMatch(/^14px 16px/);
  });

  // Short checkbox labels waste half the row when forced full width.
  it('pairs short checkbox lists into two columns', () => {
    expect(rules(style, '.settings-checkbox-row-compact')).not.toHaveLength(0);
    expect(settingsPage).toContain('settings-checkbox-row settings-checkbox-row-compact');
  });

  // Cards without a gear button let the toggle group slide right, so the
  // Telemetry and Dashboard columns landed at a different x on almost every card.
  // A fixed toggle width plus a reserved gear slot keep the columns straight.
  it('holds the provider card toggle columns in line', () => {
    expect(winning(rules(style, '.settings-toggle-item'), 'width')).toBeDefined();
    expect(rules(style, '.settings-toggle-gear-slot')).not.toHaveLength(0);
  });

  // The column was pinned to 760px while the dashboard already scales to
  // var(--layout-max-width), so on a wide window more than half the page was
  // empty margin.
  it('lets the settings column use the full page width', () => {
    const maxWidth = winning(rules(style, '.settings-main'), 'max-width');

    expect(maxWidth).toBeDefined();
    expect(maxWidth).not.toBe('760px');
    expect(maxWidth).toContain('var(--layout-max-width');
  });

  // With that width available the Providers tab puts the tab-order list and the
  // provider controls side by side, and collapses back to one column on narrow
  // windows.
  it('puts the providers panel in two columns', () => {
    const panel = rules(style, '#panel-providers.settings-panel.active');

    expect(winning(panel, 'display')).toBe('grid');
    expect(winning(panel, 'grid-template-columns')).toBeDefined();

    const collapse = mediaRules(style, '(max-width: 1100px)', '#panel-providers.settings-panel.active');
    expect(collapse).not.toHaveLength(0);
    expect(winning(collapse, 'grid-template-columns')).toBe('minmax(0, 1fr)');
  });
});
