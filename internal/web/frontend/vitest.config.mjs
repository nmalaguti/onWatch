import { defineConfig } from 'vitest/config';

// Every test runs in a zone west of UTC, so that a local-time slip in code that
// should read UTC (getUTCDay read as getDay, getUTCDate as getDate) shows up:
// where local time is UTC, as CI has it with no TZ set, the two agree and the
// regression passes. It is set here, in the main thread before the pool's
// workers start, because a worker's isolate caches its zone at first use and
// Node does not refresh that cache when process.env.TZ is assigned later: a
// setup file, test.env or a per-file helper all land after the cache exists
// (measured on the vmThreads pool), while the shell's TZ is inherited and no
// longer decides what the suite runs in. test/timezone.js checks the zone each
// file assumes is the one in effect.
process.env.TZ = 'America/Los_Angeles';

export default defineConfig({
  test: {
    include: ['test/**/*.test.js'],
    environment: 'happy-dom',
    // happy-dom's cold start (module load and warm-up, ~300ms) is paid once per
    // worker lane rather than once per file; each file still gets a fresh vm
    // context, so legacy.js is re-evaluated and State is not shared. Not
    // isolate: false, which leaks globals, vi.stubGlobal stubs and State between
    // files in a lane. The vm pools are experimental: delete this line for forks.
    pool: 'vmThreads',
  },
});
