// Shared setup for the menubar popover tests: it mounts the real page and runs
// the script, handing back the names those tests drive.
//
// happy-dom supplies document, window, localStorage, sessionStorage, navigator
// and getComputedStyle (see vitest.config.mjs), so the page is built from its
// own template and only the network and a native host's channels are faked.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { vi } from 'vitest';

export { quietWarnings, stubFetch } from './helpers.js';

// The page's own markup, not a copy: legacy.js looks its elements up by id at
// import, so a hand-written shell would stop noticing a template change. The
// body only, up to the first script tag: the head's links and the page's
// scripts are the server's business. A Go template action would reach the DOM
// as literal text, so a body that grew one fails here instead.
const pageMarkup = (() => {
  // import.meta.dirname, not new URL(...): vitest rewrites the URL form to the
  // dev server's http address, which node:fs refuses.
  const file = join(import.meta.dirname, '..', '..', 'templates', 'menubar.html');
  const html = readFileSync(file, 'utf8');
  // Matched, not searched: a body tag that grew an attribute would make a plain
  // indexOf miss, and the slice would start from the wrong offset.
  const bodyTag = /<body[^>]*>/.exec(html);
  const firstScript = html.indexOf('<script');
  if (!bodyTag || firstScript < 0) {
    throw new Error(`the menubar template has no body tag or no script tag: ${file}`);
  }
  const body = html.slice(bodyTag.index + bodyTag[0].length, firstScript);
  if (body.includes('{{')) {
    throw new Error('the menubar template body holds Go template actions; the tests need the real markup');
  }
  return body;
})();

let mounted = null;

// mountMenubar builds the page and only then imports legacy.js: the script
// looks its elements up at import time, so the DOM has to be in place first.
// It runs once per test file (the vm pool gives every file a fresh context),
// hence the guard: a second call would mount a page the script never sees.
export async function mountMenubar({ data } = {}) {
  if (mounted) {
    throw new Error('the menubar page is already mounted in this test file');
  }
  document.body.innerHTML = pageMarkup;
  if (data) {
    const block = document.createElement('script');
    block.type = 'application/json';
    block.id = 'onwatch-menubar-data';
    block.textContent = JSON.stringify(data);
    document.body.append(block);
  }
  const legacy = await import('../menubar/legacy.js');
  mounted = {
    state: legacy.state,
    asLoaded: structuredClone(legacy.state),
    pageNodes: new Set(document.body.children),
  };
  return { ...legacy };
}

// storageKeys lists what localStorage holds, and newKeys the entries that
// appeared since a test took that list: the page stores its preferences there
// too, so a test that counted localStorage.length or read its first key would
// be reading a preference as soon as one existed.
export function storageKeys() {
  return Array.from({ length: localStorage.length }, (_unused, index) => localStorage.key(index));
}

export function newKeys(before) {
  return storageKeys().filter((key) => !before.includes(key));
}

// seedSnapshotCache leaves a stored snapshot cache entry behind, one the page's
// own writer would refuse: a corrupt shape, or a version an older build wrote.
// It writes a valid entry with the page's writer first, then swaps in the
// snapshot, so the key and the cache version stay the page's own and a change
// to either does not have to be repeated in the tests.
export function seedSnapshotCache(writeCachedSnapshot, snapshot, { version } = {}) {
  const before = storageKeys();
  writeCachedSnapshot({ providers: [] });
  const [key] = newKeys(before);
  if (!key) {
    throw new Error('the page wrote no new localStorage key; a snapshot cache entry was already there');
  }
  const entry = JSON.parse(localStorage.getItem(key));
  localStorage.setItem(key, JSON.stringify({ ...entry, version: version ?? entry.version, snapshot }));
  return key;
}

// resetMenubar puts the page back after each test: the state it loaded with, the
// page's own nodes and an empty body, the theme applyTheme set on the document,
// and no stub or mock left behind. The mounted nodes stay - legacy.js holds
// references to them, so remounting would leave the script driving elements that
// are no longer on the page - and what a test added around them is removed, or
// the page's own queries would keep finding it. The body's markup cache goes with
// its contents, or a later render of the same card would write nothing.
//
// It is not a full reset: legacy.js keeps module-level bindings an importer cannot
// assign - the resize report's delivered flag and last reported height, the
// refresh timers, the snapshot generation counters - and the page leaves its
// handlers (window.__onwatchMenubarShown, __onwatchMenubarRefresh,
// __onwatchBrowserGrantResult) and window.__ONWATCH_MENUBAR__ behind. A test that
// depends on one of those has to restore it itself: the resize flag by
// dispatching a focus event, the last reported height by measuring another one.
export function resetMenubar() {
  if (!mounted) {
    return;
  }
  for (const key of Object.keys(mounted.state)) delete mounted.state[key];
  Object.assign(mounted.state, structuredClone(mounted.asLoaded));
  for (const child of [...document.body.children]) {
    if (!mounted.pageNodes.has(child)) {
      child.remove();
    }
  }
  const body = document.getElementById('menubar-body');
  body.innerHTML = '';
  delete body.__onwatchHTML;
  document.documentElement.removeAttribute('data-theme');
  document.documentElement.style.colorScheme = '';
  localStorage.clear();
  sessionStorage.clear();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
}
