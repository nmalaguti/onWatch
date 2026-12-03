// Every file the stylesheets point at has to be embedded: a renamed icon leaves
// the rule painting nothing, and neither page would say why. The sheets are read
// as text with the comments stripped (see ./css.js), because happy-dom cannot
// answer whether a file exists.
import { existsSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { stylesheetText, urlPath, urlTargets, withoutComments } from './css.js';

// The embedded tree as the stylesheets name it from their own folder.
const webDir = join(import.meta.dirname, '..', '..');

const staticRefs = ['style.css', 'menubar.css'].flatMap((name) =>
  urlTargets(withoutComments(stylesheetText(name)))
    .map(urlPath)
    .filter((url) => url.startsWith('/static/'))
    .map((url) => ({ name, url })),
);

describe('the stylesheet references', () => {
  it('all point at embedded files', () => {
    for (const { name, url } of staticRefs) {
      expect(existsSync(join(webDir, url.replace(/^\//, ''))), `${name} references ${url}`).toBe(true);
    }
  });

  // The floor is the number of urls these two sheets carry today, so a url() form
  // this reader stops seeing cannot turn the check into one that passes over
  // nothing. Each masked icon is declared twice, once per mask property.
  it('are all found', () => {
    expect(staticRefs.length).toBeGreaterThanOrEqual(38);
  });
});
