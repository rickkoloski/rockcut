import { defineConfig, devices } from '@playwright/test'
import { existsSync, readFileSync } from 'node:fs'
import { activeProfile } from './tests/config/targets'
import { COPYING_PROJECTS } from './tests/config/test-env'

// Local secrets for login-flow specs (gitignored): SEED_PASSWORD=...
if (existsSync('.env.test.local')) {
  for (const line of readFileSync('.env.test.local', 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z_]+)\s*=\s*"?(.*?)"?\s*$/)
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2]
  }
}

// D30 — E2E_TARGET=local (default) | dev. The prod guard in activeProfile()
// refuses production hosts. See tests/RUNNING.md.
const profile = activeProfile()

export default defineConfig({
  testDir: 'tests',
  fullyParallel: true,
  // One retry on DEV only (spec §3.3); a retried pass is reported as flaky. E2E_RETRIES overrides it
  // for local checks of the retry path only (tests/RUNNING.md).
  retries: process.env.E2E_RETRIES !== undefined ? Number(process.env.E2E_RETRIES) : profile.name === 'dev' ? 1 : 0,
  reporter: [['list']],
  use: {
    baseURL: profile.uiUrl,
    trace: 'retain-on-failure',
  },
  // D70: `pnpm e2e` (scripts/e2e.mjs) runs these projects in stages with
  // --no-deps, so a failure never skips a later project. Its STAGES list keeps
  // the order these `dependencies` give; change both together. Why each
  // project is kept apart, and what a change to it affects, is recorded once
  // in tests/impact.ts (couplings, with their source); `pnpm e2e --changed`
  // uses it.
  projects: [
    // Runner: stage 0 (scripts/e2e.mjs STAGES).
    { name: 'setup', testMatch: /auth\.setup\.ts/ },
    // Runner: stage 1 (scripts/e2e.mjs STAGES).
    {
      name: 'chromium',
      testMatch: /.*\.spec\.ts/,
      testIgnore: [/beer-board-replace\.spec\.ts/, /task-board-.*\.spec\.ts/, /pwa-update\//, /regression\/production\//, /regression\/production-solo\//, /regression\/ideas\//, /regression\/owners\//, /regression\/d58\//, /regression\/timeoff\//, /regression\/ingredients\//, /regression\/recipes\//],
      dependencies: ['setup'],
      use: { ...devices['Desktop Chrome'] },
    },
    // One worker, after `production` (D38, D49; tests/impact.ts).
    // Runner: stage 2, after `production` in stage 1 (scripts/e2e.mjs STAGES).
    // D71: signs in as its worker's copies of brewer1, brewer2 and breweryMgr
    // (COPYING_PROJECTS, tests/config/test-env.ts).
    {
      name: 'brewery-board',
      testMatch: COPYING_PROJECTS['brewery-board'],
      dependencies: ['setup', 'production'],
      workers: 1,
      use: { ...devices['Desktop Chrome'] },
    },
    // One worker: shared lists (D46; tests/impact.ts).
    // Runner: stage 1, lane a (scripts/e2e.mjs STAGES).
    // D71: signs in as its worker's copies (COPYING_PROJECTS).
    {
      name: 'production',
      testMatch: COPYING_PROJECTS.production,
      dependencies: ['setup'],
      workers: 1,
      use: { ...devices['Desktop Chrome'] },
    },
    // One worker: shared Idea Boards (D53; tests/impact.ts).
    // Runner: stage 1 (scripts/e2e.mjs STAGES).
    {
      name: 'idea-boards',
      testMatch: /regression\/ideas\/.*\.spec\.ts/,
      dependencies: ['setup'],
      workers: 1,
      use: { ...devices['Desktop Chrome'] },
    },
    // One worker: O2 puts office1 in Owners for a while; shared Owners boards (D59; tests/impact.ts).
    // Runner: stage 1 (scripts/e2e.mjs STAGES).
    {
      name: 'owners',
      testMatch: /regression\/owners\/.*\.spec\.ts/,
      dependencies: ['setup'],
      workers: 1,
      use: { ...devices['Desktop Chrome'] },
    },
    // One worker, after the Brewery board specs (D58, D64; tests/impact.ts).
    // Runner: stage 4, after `ingredients` in stage 3 (scripts/e2e.mjs STAGES).
    {
      name: 'd58',
      testMatch: /regression\/d58\/.*\.spec\.ts/,
      dependencies: ['setup', 'ingredients'],
      workers: 1,
      use: { ...devices['Desktop Chrome'] },
    },
    // One worker: badge counts are every pending request (D44; tests/impact.ts).
    // Runner: stage 1 (scripts/e2e.mjs STAGES).
    {
      name: 'timeoff',
      testMatch: /regression\/timeoff\/.*\.spec\.ts/,
      dependencies: ['setup'],
      workers: 1,
      use: { ...devices['Desktop Chrome'] },
    },
    // One worker, after the schedule and board specs (D60, D64; tests/impact.ts).
    // Runner: stage 3, after `brewery-board` in stage 2 (scripts/e2e.mjs STAGES).
    {
      name: 'ingredients',
      testMatch: /regression\/ingredients\/.*\.spec\.ts/,
      dependencies: ['setup', 'brewery-board'],
      workers: 1,
      use: { ...devices['Desktop Chrome'] },
    },
    {
      // D71: one worker, after `ingredients` (so after `production` and `brewery-board`):
      // P13 renames the shared built-in Transfer step type (tests/impact.ts).
      // Runner: stage 4, after `ingredients` in stage 3 (scripts/e2e.mjs STAGES).
      name: 'production-solo',
      testMatch: /regression\/production-solo\/.*\.spec\.ts/,
      dependencies: ['setup', 'ingredients'],
      workers: 1,
      use: { ...devices['Desktop Chrome'] },
    },
    {
      // One worker, after `ingredients`: Brewery settings (D68; tests/impact.ts).
      // Runner: stage 4, after `ingredients` in stage 3 (scripts/e2e.mjs STAGES).
      name: 'recipes',
      testMatch: /regression\/recipes\/.*\.spec\.ts/,
      dependencies: ['setup', 'ingredients'],
      workers: 1,
      use: { ...devices['Desktop Chrome'] },
    },
    // Alone, after `chromium`: Replace clears the whole board (D37; tests/impact.ts).
    // Runner: stage 2, after `chromium` in stage 1 (scripts/e2e.mjs STAGES).
    {
      name: 'board-replace',
      testMatch: /beer-board-replace\.spec\.ts/,
      dependencies: ['setup', 'chromium'],
      workers: 1,
      use: { ...devices['Desktop Chrome'] },
    },
    // D45: the "New version available" prompt, against two builds behind
    // `vite preview` (:4173). Only with PWA_UPDATE=1: it builds the app twice.
    // See tests/RUNNING.md.
    // Runner: stage 5, last and alone, only with PWA_UPDATE=1 (scripts/e2e.mjs STAGES).
    ...(process.env.PWA_UPDATE
      ? [
          {
            name: 'pwa-update',
            testMatch: /pwa-update\/.*\.spec\.ts/,
            dependencies: ['setup'],
            workers: 1,
            use: { ...devices['Desktop Chrome'], baseURL: 'http://localhost:4173' },
          },
        ]
      : []),
  ],
})
