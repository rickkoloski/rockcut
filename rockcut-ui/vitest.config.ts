import { defineConfig } from 'vitest/config'

// D38: unit tests for pure logic (the drag layer's move model; D40: the
// tablet's acting store, with the signed-in account mocked).
// Kept apart from vite.config.ts so the PWA plugin doesn't load for tests.
export default defineConfig({
  test: {
    // D73 Stop 1b: and what `pnpm e2e --changed` picks (scripts/e2e-*.test.mjs).
    include: ['src/**/*.test.ts', 'scripts/**/*.test.mjs'],
    environment: 'node',
  },
})
