// The popover's stylesheet, checked through happy-dom's computed style: the
// attention ring's themed colours and the severity fill it must not replace are
// what a rule resolves to, not what its text says. The sheet is mounted by
// ./css.js. Some computed styles are cached per element, so every check creates a
// fresh element after setting its theme and never re-reads one across a switch.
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
// popover's engine and sees only -webkit-mask-image. Every block is read, nested
// or not, and the selector has to be one entry of the block's selector list, so a
// grouped or @media-wrapped rule counts and a later override is seen.
const prefixedMaskTargets = (selector) => {
  const files = [];
  for (const { prelude, body } of cssBlocks(withoutComments(stylesheetText('menubar.css')))) {
    if (!prelude.split(',').some((entry) => entry.trim() === selector)) continue;
    for (const match of body.matchAll(/-webkit-mask-image\s*:\s*([^;]+);/g)) {
      for (const target of urlTargets(match[1])) files.push(urlPath(target));
    }
  }
  return files;
};

// cssBlocks returns every { prelude, body } pair in a stylesheet, descending into
// nested blocks so a rule inside an @media block is read as the rule it is. The
// sheets here hold no braces in strings; a url() inside a comment is gone before
// this runs.
const cssBlocks = (css) => {
  const found = [];
  let start = 0;
  for (;;) {
    const open = css.indexOf('{', start);
    if (open < 0) return found;
    let depth = 0;
    let close = -1;
    for (let i = open; i < css.length; i += 1) {
      if (css[i] === '{') depth += 1;
      else if (css[i] === '}') {
        depth -= 1;
        if (depth === 0) {
          close = i;
          break;
        }
      }
    }
    if (close < 0) return found;
    const prelude = css.slice(start, open).trim();
    const body = css.slice(open + 1, close);
    found.push({ prelude, body }, ...cssBlocks(body));
    start = close + 1;
  }
};

describe('the provider icon masks', () => {
  // The popover icon map falls through to the OpenAI mark for unknown providers,
  // so each of these needs its own, in both declarations. The element carries the
  // classes the page builds it with: the base mark class and the provider's.
  it.each([
    ['.provider-icon-zenmux', 'zenmux'],
    ['.provider-icon-commandcode', 'commandcode'],
  ])('points %s at its own icon', (selector, provider) => {
    theme('dark');
    const classes = `provider-icon ${selector.slice(1)}`;
    const standard = urlTargets(computed(classes, 'mask-image')).map(urlPath);
    const prefixed = prefixedMaskTargets(selector);

    expect(standard).toEqual([`/static/icons/${provider}.svg`]);
    expect(new Set(prefixed)).toEqual(new Set([`/static/icons/${provider}.svg`]));
    expect(prefixed.at(-1)).toBe(`/static/icons/${provider}.svg`);
  });
});
