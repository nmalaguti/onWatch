// The stylesheets the pages load, read as parsed CSS rather than text. A check
// on a rule has to see the declaration the cascade actually uses, and a regex
// over the file cannot tell a comment, a quoted brace or a url(data:...) from
// the real thing; postcss can.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import postcss from 'postcss';

// loadStylesheet parses one of the embedded stylesheets, static/<name>.
export function loadStylesheet(name) {
  const path = join(import.meta.dirname, '..', '..', 'static', name);
  return postcss.parse(readFileSync(path, 'utf8'), { from: path });
}

// rules returns every top-level rule whose selector list has the selector as a
// standalone entry: a rule that merely ends with it (".a > .b" for ".b") or sits
// inside an @media block is not one. All matches come back in source order, so a
// later duplicate is seen instead of hidden.
export function rules(root, selector) {
  return (root.nodes ?? []).filter((node) => node.type === 'rule' && node.selectors.includes(selector));
}

// mediaRules returns the rules for the selector inside every @media block whose
// params name the same query, whitespace and the colon's spacing aside: one width
// is used by more than one section, and "@media (max-width: 720px) and (...)" is a
// different query.
export function mediaRules(root, params, selector) {
  const want = normaliseParams(params);
  const found = [];
  for (const node of root.nodes ?? []) {
    if (node.type !== 'atrule' || node.name.toLowerCase() !== 'media') continue;
    if (normaliseParams(node.params) !== want) continue;
    for (const inner of node.nodes ?? []) {
      if (inner.type === 'rule' && inner.selectors.includes(selector)) found.push(inner);
    }
  }
  return found;
}

// winning returns the last declaration of the property among the top-level rules
// for the selector, in source order, so a later rule that overrides an earlier one
// is what the checks see. It is not a cascade: !important, specificity and rules
// inside at-rules are ignored, which is enough because these stylesheets do not
// use them to set the properties checked here.
export function winning(matched, property) {
  let value;
  for (const rule of matched) {
    for (const node of rule.nodes ?? []) {
      if (node.type === 'decl' && node.prop === property) value = node.value;
    }
  }
  return value;
}

// declarations returns a rule's properties by name. The lookup is exact, so
// "width" never answers for "max-width", nor "mask-image" for
// "-webkit-mask-image".
export function declarations(rule) {
  const found = new Map();
  for (const node of rule?.nodes ?? []) {
    if (node.type === 'decl') found.set(node.prop, node.value);
  }
  return found;
}

// urls returns every url(...) target a stylesheet sets, from the values postcss
// has already stripped the comments out of.
export function urls(root) {
  const found = [];
  root.walkDecls((decl) => found.push(...urlTargets(decl.value)));
  return found;
}

// urlTargets returns the url(...) targets in one declaration value. Quoted with
// " or ', or unquoted, all read the same: how the stylesheet spells it is not
// what a check is about. undefined (a property no rule sets) has no targets.
export function urlTargets(value) {
  return [...(value ?? '').matchAll(URL_REF)].map((match) => match[1] ?? match[2] ?? match[3]);
}

// urlPath returns the file a url(...) target names. A ?query or #fragment is a
// cache buster rather than part of the filename, and the stylesheets are not
// templated, but a target may still be written with the Go template's BasePath
// prefix in front of it.
export function urlPath(target) {
  return target.replace(/^\{\{\s*\$?\.BasePath\s*\}\}/, '').split(/[?#]/)[0];
}

// Comments are nodes of their own in postcss, so a rule's selectors and a
// declaration's value never carry one.
const URL_REF = /url\(\s*(?:"([^"]*)"|'([^']*)'|([^"')\s]+))\s*\)/g;

// The colon's spacing is not part of a media query: "(max-width:720px)" asks for
// the same viewport as "(max-width: 720px)".
function normaliseParams(params) {
  return params
    .replace(/\s*:\s*/g, ': ')
    .replace(/\s+/g, ' ')
    .trim();
}
