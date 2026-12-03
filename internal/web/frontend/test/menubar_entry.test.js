// The entry module is what starts the popover page. Importing the script alone
// does nothing (test/menubar.test.js), so without this call the page would sit
// on its "Loading" card forever; the summary request is the first thing init()
// does beyond its render.
//
// Its own file: it imports main.js, which runs init() for real, and the other
// files' tests only hold that the script does not.
import { afterEach, expect, it, vi } from 'vitest';

import { mountMenubar, resetMenubar } from './menubar.js';

// Mounted but not started; a fetch here would be the script starting itself.
await mountMenubar();
vi.useFakeTimers();

afterEach(resetMenubar);

it('starts the page from the entry module', async () => {
  const requested = vi.fn(async () => ({ ok: true, json: async () => ({ providers: [] }) }));
  vi.stubGlobal('fetch', requested);
  expect(requested).not.toHaveBeenCalled();

  await import('../menubar/main.js');

  expect(requested.mock.calls.map(([url]) => url)).toContain('/api/menubar/summary');
});
