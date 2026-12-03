// The CSS checks read the stylesheets the pages ship. A rule is checked through
// happy-dom's computed style, which resolves the cascade (source order,
// specificity, !important, @media against the viewport, theme attribute
// selectors and var()); a file that a url() names is checked by scanning the
// sheet's text, which needs no cascade at all.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const mounted = new Set();

const URL_REF = /url\(\s*(?:"([^"]*)"|'([^']*)'|([^"')\s]+))\s*\)/g;

// stylesheetText returns a stylesheet's text as it ships, comments included.
export function stylesheetText(name) {
  return readFileSync(join(import.meta.dirname, '..', '..', 'static', name), 'utf8');
}

// withoutComments drops the /* */ comments, so a commented-out url() or
// declaration is not read as a live one. It does not know about strings: a /*
// inside a quoted url() would be read as a comment start, which no stylesheet
// here has.
export function withoutComments(text) {
  return text.replace(/\/\*[\s\S]*?\*\//g, '');
}

// mountStylesheet appends a stylesheet to the document head once per test file,
// so the elements the checks create are painted by the real rules. Mounting it
// twice would double every rule; throwing says so instead of leaving the second
// call to depend on which copy came last.
export function mountStylesheet(name) {
  if (mounted.has(name)) throw new Error(`${name} is already mounted in this test file`);
  const style = document.createElement('style');
  style.textContent = stylesheetText(name);
  document.head.append(style);
  mounted.add(name);
}

// theme sets the theme the mounted stylesheet paints, which its
// :root[data-theme="light"] rules read. Call it before creating the element: an
// element measured under one theme and re-read after the attribute changes keeps
// the first answer, so a fresh element per theme is the only right way.
export function theme(name) {
  document.documentElement.setAttribute('data-theme', name);
}

// urlTargets returns the url(...) targets in one declaration value. Quoted with
// " or ', or unquoted, all read the same: how a stylesheet spells it is not what
// a check is about. undefined (a property no rule sets) has no targets.
export function urlTargets(value) {
  return [...(value ?? '').matchAll(URL_REF)].map((match) => match[1] ?? match[2] ?? match[3]);
}

// urlPath returns the file a url(...) target names. A ?query or #fragment is a
// cache buster rather than part of the filename, and a target may be written with
// the Go template's BasePath prefix in front of it.
export function urlPath(target) {
  return target.replace(/^\{\{\s*\$?\.BasePath\s*\}\}/, '').split(/[?#]/)[0];
}
