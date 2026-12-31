import { defineConfig, devices } from '@playwright/test'
import { existsSync, readFileSync } from 'node:fs'
import { activeProfile } from './tests/config/targets'
import { COPYING_PROJECTS } from './tests/config/test-env'
import { workerTagHeaders } from './tests/config/e2eTag'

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
    // D74: browser requests name their worker (x-e2e-test) for the API's request timing log;
    // API contexts name their test (tests/config/e2eTag.ts). Local and DEV only.
    extraHTTPHeaders: workerTagHeaders(),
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
    // Runner: stage 2, after `production` (layout c; scripts/e2e.mjs STAGES).
    {
      name: 'chromium',
      testMatch: /.*\.spec\.ts/,
      testIgnore: [/beer-board-replace\.spec\.ts/, /task-board-.*\.spec\.ts/, /pwa-update\//, /regression\/production\//, /regression\/production-solo\//, /regression\/brewery-solo\//, /regression\/ideas\//, /regression\/owners\//, /regression\/d58\//, /regression\/timeoff\//, /regression\/ingredients\//, /regression\/ingredients-solo\//, /regression\/recipes\//],
      dependencies: ['setup'],
      use: { ...devices['Desktop Chrome'] },
    },
    // After `production` (D38, D49: production steps are tasks on the Brewery board; tests/impact.ts).
    // Runner: stage 3, after `production` in stage 1 (scripts/e2e.mjs STAGES).
    // D71: parallel (was one worker). Each worker signs in as its own copies of brewer1, brewer2
    // and breweryMgr (COPYING_PROJECTS, tests/config/test-env.ts), so per-person settings don't
    // collide; tests check their own tasks against what was there before (D71 Stop 5); the shared
    // Daily card takes turns (BREWERY_DAILY, tests/regression/workerLock.ts). At most 4 workers
    // in the child that runs it: TEST_PARALLEL_INDEX picks the copy (the runner checks).
    {
      name: 'brewery-board',
      testMatch: COPYING_PROJECTS['brewery-board'],
      dependencies: ['setup', 'production'],
      use: { ...devices['Desktop Chrome'] },
    },
    // Runner: stage 1, alone (layout c) (scripts/e2e.mjs STAGES).
    // D71: parallel (was one worker: shared lists, D46). Each worker signs in as its own copies
    // (COPYING_PROJECTS); tests read only their own rows, or what the page drew (D71 Stop 3); the
    // tank order takes turns (withTankOrderLock); P13, which renames a shared step type, runs in
    // `production-solo`. At most 4 workers in the child that runs it (TEST_PARALLEL_INDEX).
    {
      name: 'production',
      testMatch: COPYING_PROJECTS.production,
      dependencies: ['setup'],
      use: { ...devices['Desktop Chrome'] },
    },
    // One worker: shared Idea Boards (D53; tests/impact.ts).
    // Runner: stage 2, after `production` (layout c; scripts/e2e.mjs STAGES).
    {
      name: 'idea-boards',
      testMatch: /regression\/ideas\/.*\.spec\.ts/,
      dependencies: ['setup'],
      workers: 1,
      use: { ...devices['Desktop Chrome'] },
    },
    // One worker: O2 puts office1 in Owners for a while; shared Owners boards (D59; tests/impact.ts).
    // Runner: stage 2, after `production` (layout c; scripts/e2e.mjs STAGES).
    {
      name: 'owners',
      testMatch: /regression\/owners\/.*\.spec\.ts/,
      dependencies: ['setup'],
      workers: 1,
      use: { ...devices['Desktop Chrome'] },
    },
    // One worker, after the Brewery board specs (D58, D64; tests/impact.ts).
    // Runner: stage 6, after `ingredients-solo` in stage 5 (scripts/e2e.mjs STAGES).
    {
      name: 'd58',
      testMatch: /regression\/d58\/.*\.spec\.ts/,
      dependencies: ['setup', 'ingredients-solo'],
      workers: 1,
      use: { ...devices['Desktop Chrome'] },
    },
    // One worker: badge counts are every pending request (D44; tests/impact.ts).
    // Runner: stage 2, after `production` (layout c; scripts/e2e.mjs STAGES).
    {
      name: 'timeoff',
      testMatch: /regression\/timeoff\/.*\.spec\.ts/,
      dependencies: ['setup'],
      workers: 1,
      use: { ...devices['Desktop Chrome'] },
    },
    // After the schedule and board specs (D60, D64; tests/impact.ts).
    // Runner: stage 4, after `brewery-board` in stage 3 (scripts/e2e.mjs STAGES).
    // D66 Stop 0 (6711): parallel, each worker as its own copies (COPYING_PROJECTS; was one
    // worker). At most 4 workers in the child that runs it (TEST_PARALLEL_INDEX).
    {
      name: 'ingredients',
      testMatch: COPYING_PROJECTS.ingredients,
      dependencies: ['setup', 'brewery-board'],
      use: { ...devices['Desktop Chrome'] },
    },
    // D66 Stop 0 (6711): one worker, alone, after `ingredients`: the one Brewery settings row
    // (d63-stop-3) and the one Ready to use set (d67-locations), which recipes and the
    // production flags read. Original personas (not copying).
    // Runner: stage 5, alone (scripts/e2e.mjs STAGES; tests/impact.ts).
    {
      name: 'ingredients-solo',
      testMatch: /regression\/ingredients-solo\/.*\.spec\.ts/,
      dependencies: ['setup', 'ingredients'],
      workers: 1,
      use: { ...devices['Desktop Chrome'] },
    },
    {
      // D71: one worker, after `ingredients-solo` (so after `production` and `brewery-board`):
      // P13 renames the shared built-in Transfer step type (tests/impact.ts).
      // Runner: stage 6, after `ingredients-solo` in stage 5 (scripts/e2e.mjs STAGES).
      name: 'production-solo',
      testMatch: /regression\/production-solo\/.*\.spec\.ts/,
      dependencies: ['setup', 'ingredients-solo'],
      workers: 1,
      use: { ...devices['Desktop Chrome'] },
    },
    // D71: one worker, alone, after stage 6 (so after `brewery-board`, `ingredients` and `d58`):
    // S20/S21, S23h and S23i act on a whole shared Brewery board list (every overdue task, every
    // Future task). Not beside d58, which reads the Brewery board and the same personas. Original
    // personas (not copying). Runner: stage 7, alone (scripts/e2e.mjs STAGES; tests/impact.ts).
    {
      name: 'brewery-solo',
      testMatch: /regression\/brewery-solo\/.*\.spec\.ts/,
      dependencies: ['setup', 'recipes', 'd58', 'production-solo'],
      workers: 1,
      use: { ...devices['Desktop Chrome'] },
    },
    {
      // One worker, after `ingredients-solo`: Brewery settings (D68; tests/impact.ts).
      // Runner: stage 6, after `ingredients-solo` in stage 5 (scripts/e2e.mjs STAGES).
      name: 'recipes',
      testMatch: /regression\/recipes\/.*\.spec\.ts/,
      dependencies: ['setup', 'ingredients-solo'],
      workers: 1,
      use: { ...devices['Desktop Chrome'] },
    },
    // Alone, after `chromium`: Replace clears the whole board (D37; tests/impact.ts).
    // Runner: stage 3, after `chromium` in stage 2 (scripts/e2e.mjs STAGES).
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
    // Runner: stage 8, last and alone, only with PWA_UPDATE=1 (scripts/e2e.mjs STAGES).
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
