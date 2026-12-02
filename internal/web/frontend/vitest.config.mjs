import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/**/*.test.js'],
    environment: 'happy-dom',
    // A fresh vm context per file keeps the isolation (legacy.js re-evaluated,
    // State not shared); happy-dom is then set up once per worker lane instead
    // of once per file. Vitest marks the vm pools experimental.
    pool: 'vmThreads',
  },
});
