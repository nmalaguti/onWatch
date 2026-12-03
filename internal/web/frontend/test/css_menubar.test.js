// The popover's stylesheet, checked through happy-dom's computed style: the
// attention ring's themed colours and the severity fill it must not replace are
// what a rule resolves to, not what its text says. The sheets are mounted by
// ./css.js; each element is created fresh after the theme is set, because
// happy-dom keeps the first computed style it gave an element.
import { describe, expect, it } from 'vitest';

import { mountStylesheet, stylesheetText, theme, urlPath, urlTargets, withoutComments } from './css.js';

mountStylesheet('menubar.css');

// An element painted by the mounted stylesheet, created after the theme is set.
const element = (className) => {
  const el = document.createElement('span');
  el.className = className;
  document.body.append(el);
  return el;
};

const computed = (className, property) => getComputedStyle(element(className)).getPropertyValue(property);

const themedValue = (property) =>
  getComputedStyle(document.documentElement).getPropertyValue(property).trim();

describe('the menubar attention dot', () => {
  // A paused account at 100% still reads red: attention is a ring, never a
  // background of its own.
  it('keeps the severity fill', () => {
    theme('dark');

    const attention = computed('provider-status-dot status-critical status-attention', 'background-color');
    const severity = computed('provider-status-dot status-critical', 'background-color');

    expect(severity).not.toBe('');
    expect(severity).not.toBe('transparent');
    expect(attention).toBe(severity);
  });

  // The ring has to be themed: the same rule reads --attention and
  // --attention-halo, and each theme defines them differently. A theme that
  // stops defining one inherits the other theme's value, so "defined" alone is
  // not enough: the two themes' values have to differ, or the dot keeps the
  // wrong amber on that surface.
  it.each(['dark', 'light'])('rings the dot with the %s theme colours', (name) => {
    const other = name === 'dark' ? 'light' : 'dark';

    theme(name);
    const attention = themedValue('--attention');
    const halo = themedValue('--attention-halo');
    theme(other);
    const otherAttention = themedValue('--attention');
    const otherHalo = themedValue('--attention-halo');

    expect(attention).not.toBe('');
    expect(halo).not.toBe('');
    expect(attention).not.toBe(otherAttention);
    expect(halo).not.toBe(otherHalo);

    theme(name);
    const ring = computed('provider-status-dot status-critical status-attention', 'box-shadow');
    expect(ring).toContain(attention);
    expect(ring).toContain(halo);
  });

  // The tooltip carries a shadow on the dark surface and a lighter one on the
  // light surface; a tooltip with both themes' rules pointing nowhere would read
  // the same in each.
  it('shadows the tooltip differently in each theme', () => {
    theme('dark');
    const dark = computed('provider-status-tip', 'box-shadow');
    theme('light');
    const light = computed('provider-status-tip', 'box-shadow');

    expect(dark).not.toBe('');
    expect(light).not.toBe('');
    expect(dark).not.toBe(light);
  });
});

// happy-dom does not resolve the prefixed property at all (it comes back empty),
// so the WebKit copy is read from the sheet's text; WKWebView is the macOS
// popover's engine and sees only -webkit-mask-image.
const prefixedMaskTargets = (selector) => {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const rule = new RegExp(`(?:^|\\})\\s*${escaped}\\s*\\{([^}]*)\\}`, 'm').exec(
    withoutComments(stylesheetText('menubar.css')),
  );
  if (!rule) return [];
  return [...rule[1].matchAll(/-webkit-mask-image\s*:\s*([^;]+);/g)].flatMap((match) =>
    urlTargets(match[1]).map(urlPath),
  );
};

describe('the provider icon masks', () => {
  // The popover icon map falls through to the OpenAI mark for unknown providers,
  // so each of these needs its own, in both declarations.
  it.each([
    ['.provider-icon-zenmux', 'zenmux'],
    ['.provider-icon-commandcode', 'commandcode'],
  ])('points %s at its own icon', (selector, provider) => {
    theme('dark');
    const standard = urlTargets(computed(selector.slice(1), 'mask-image')).map(urlPath);

    expect(standard).toEqual([`/static/icons/${provider}.svg`]);
    expect(prefixedMaskTargets(selector)).toEqual([`/static/icons/${provider}.svg`]);
  });
});
