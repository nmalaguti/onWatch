// The popover's stylesheet: the attention ring, its theme variables and the
// provider icon masks. Read with postcss (see ./css.js), so a commented-out
// declaration cannot satisfy a check and a rule inside an @media block is not
// mistaken for its top-level one.
import { describe, expect, it } from 'vitest';

import { declarations, loadStylesheet, rules, winning } from './css.js';

const menubar = loadStylesheet('menubar.css');

describe('the menubar attention dot', () => {
  // The attention dot and the tooltip must be defined for both themes: the
  // variables the rules read have to exist under the default (dark) root and
  // under the light override, and the tooltip needs a light-surface shadow.
  it('covers both themes', () => {
    const dark = rules(menubar, ':root');
    const light = rules(menubar, ':root[data-theme="light"]');

    expect(dark).not.toHaveLength(0);
    expect(light).not.toHaveLength(0);
    for (const variable of ['--attention', '--attention-halo']) {
      expect(declarations(dark[0]).has(variable), `dark theme is missing ${variable}`).toBe(true);
      expect(declarations(light[0]).has(variable), `light theme is missing ${variable}`).toBe(true);
    }

    // The rules that read those variables have to exist, and the tooltip needs
    // its own light-theme override.
    expect(rules(menubar, '.provider-status-dot.status-attention')).not.toHaveLength(0);
    expect(rules(menubar, '.provider-status-tip')).not.toHaveLength(0);
    expect(rules(menubar, ':root[data-theme="light"] .provider-status-tip')).not.toHaveLength(0);
  });

  // A paused account at 100% still reads red: attention is a ring, never a
  // background of its own. The markup side of this (which classes a card's dot
  // gets) is covered by the other menubar tests.
  it('keeps the severity fill and adds a themed ring', () => {
    const [rule] = rules(menubar, '.provider-status-dot.status-attention');

    expect(rule).toBeDefined();
    const declared = declarations(rule);
    expect(declared.has('background')).toBe(false);
    expect(declared.get('box-shadow')).toBeDefined();
    expect(declared.get('box-shadow')).toContain('var(--attention)');
    expect(declared.get('box-shadow')).toContain('var(--attention-halo)');
  });
});

describe('the provider icon masks', () => {
  // The popover icon map falls through to the OpenAI mark for unknown providers,
  // so each of these needs its own. Both declarations are checked: WebKit needs
  // the prefixed property, and Firefox has no idea what it is.
  it.each([
    ['.provider-icon-zenmux', 'zenmux'],
    ['.provider-icon-commandcode', 'commandcode'],
  ])('points %s at its own icon', (selector, provider) => {
    const [rule] = rules(menubar, selector);

    expect(rule).toBeDefined();
    for (const property of ['-webkit-mask-image', 'mask-image']) {
      expect(winning([rule], property)).toBe(`url("/static/icons/${provider}.svg")`);
    }
  });
});
