// Every file the stylesheets point at has to be embedded: a renamed icon leaves
// the rule painting nothing, and neither page would say why. Read with postcss
// (see ./css.js), so a url() inside a comment or a string is not counted.
import { existsSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { loadStylesheet, urls } from './css.js';

// The embedded tree as the stylesheets name it from their own folder.
const webDir = join(import.meta.dirname, '..', '..');

// A ?query or #fragment is a cache buster, not part of the filename.
const filePath = (url) => join(webDir, url.replace(/^\//, '').split(/[?#]/)[0]);

const staticRefs = ['style.css', 'menubar.css'].flatMap((name) =>
  urls(loadStylesheet(name))
    .filter((url) => url.startsWith('/static/'))
    .map((url) => ({ name, url })),
);

describe('the stylesheet references', () => {
  it('all point at embedded files', () => {
    for (const { name, url } of staticRefs) {
      expect(existsSync(filePath(url)), `${name} references ${url}`).toBe(true);
    }
  });

  // The floor is the number of urls these two sheets carry today, so a url() form
  // this reader stops seeing cannot turn the check into one that passes over
  // nothing. Each masked icon is declared twice, once per mask property.
  it('are all found', () => {
    expect(staticRefs.length).toBeGreaterThanOrEqual(38);
  });
});
