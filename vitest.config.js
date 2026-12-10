import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    env: {
      SESSION_SECRET: 'kizuna-rail-test-only',
    },
    globalSetup: ['./tests/global-setup.js'],
    setupFiles: ['./tests/setup.js'],
    fileParallelism: false,
    hookTimeout: 120_000,
  },
});
