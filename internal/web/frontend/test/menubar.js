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
  const start = html.indexOf('<body>') + '<body>'.length;
  const body = html.slice(start, html.indexOf('<script'));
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
  mounted = { state: legacy.state, asLoaded: structuredClone(legacy.state) };
  return { ...legacy };
}

// resetMenubar puts the page back after each test. The mounted nodes stay:
// legacy.js holds references to them, so remounting would leave the script
// driving elements that are no longer on the page. Its markup cache goes with
// the body's contents, or the next render of the same card would write nothing.
export function resetMenubar() {
  if (!mounted) {
    return;
  }
  for (const key of Object.keys(mounted.state)) delete mounted.state[key];
  Object.assign(mounted.state, structuredClone(mounted.asLoaded));
  const body = document.getElementById('menubar-body');
  body.innerHTML = '';
  delete body.__onwatchHTML;
  localStorage.clear();
  sessionStorage.clear();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
}
