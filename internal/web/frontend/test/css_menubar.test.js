// The popover's stylesheet: the attention ring, its theme variables and the
// provider icon masks. Read with postcss (see ./css.js), so a commented-out
// declaration cannot satisfy a check and a rule inside an @media block is not
// mistaken for its top-level one. Every check reads all the rules for a selector,
// so a later duplicate cannot hide behind the first one.
import { describe, expect, it } from 'vitest';

import { declarations, loadStylesheet, rules, urlPath, urlTargets, winning } from './css.js';

const menubar = loadStylesheet('menubar.css');

// A theme variable counts only when some rule for that root sets it to something:
// "--attention: ;" removes nothing a rule reading it could use.
const defines = (matched, variable) =>
  matched.some((rule) => (declarations(rule).get(variable) ?? '').trim() !== '');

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
      expect(defines(dark, variable), `dark theme is missing ${variable}`).toBe(true);
      expect(defines(light, variable), `light theme is missing ${variable}`).toBe(true);
    }

    // The rules that read those variables have to exist, and the tooltip needs
    // its own light-theme override.
    expect(rules(menubar, '.provider-status-dot.status-attention')).not.toHaveLength(0);
    expect(rules(menubar, '.provider-status-tip')).not.toHaveLength(0);
    expect(rules(menubar, ':root[data-theme="light"] .provider-status-tip')).not.toHaveLength(0);
  });

  // A paused account at 100% still reads red: attention is a ring, never a
  // background of its own, in any rule for it. The markup side of this (which
  // classes a card's dot gets) is covered by the other menubar tests.
  it('keeps the severity fill and adds a themed ring', () => {
    const attention = rules(menubar, '.provider-status-dot.status-attention');

    expect(attention).not.toHaveLength(0);
    expect(
      attention.some(
        (rule) => declarations(rule).has('background') || declarations(rule).has('background-color'),
      ),
      'the attention rule must not override the severity background',
    ).toBe(false);

    const ring = winning(attention, 'box-shadow');
    expect(ring).toBeDefined();
    expect(ring).toContain('var(--attention)');
    expect(ring).toContain('var(--attention-halo)');
  });
});

describe('the provider icon masks', () => {
  // The popover icon map falls through to the OpenAI mark for unknown providers,
  // so each of these needs its own. Both declarations are checked: WebKit needs
  // the prefixed property, and Firefox has no idea what it is. The target is
  // read the way the other stylesheet checks read one, so its quoting and a cache
  // buster on it do not matter, only the file it names.
  it.each([
    ['.provider-icon-zenmux', 'zenmux'],
    ['.provider-icon-commandcode', 'commandcode'],
  ])('points %s at its own icon', (selector, provider) => {
    const mask = rules(menubar, selector);

    expect(mask).not.toHaveLength(0);
    for (const property of ['-webkit-mask-image', 'mask-image']) {
      expect(urlTargets(winning(mask, property)).map(urlPath), `${property} of ${selector}`).toEqual([
        `/static/icons/${provider}.svg`,
      ]);
    }
  });
});
