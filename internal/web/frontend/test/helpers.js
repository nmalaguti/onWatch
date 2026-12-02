// Helpers both pages' tests use. They live here rather than in one of the page
// helpers because importing a page helper evaluates that page's script, which a
// test of the other page must not do.
import { vi } from 'vitest';

// A failed fetch warns on purpose; silencing it keeps the run readable. A test
// that checks the warning reads it from the returned spy.
export function quietWarnings() {
  return vi.spyOn(console, 'warn').mockImplementation(() => {});
}

export function stubFetch(handler) {
  vi.stubGlobal('fetch', vi.fn(handler));
}
