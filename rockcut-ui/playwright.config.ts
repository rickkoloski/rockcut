import { defineConfig, devices } from '@playwright/test'
import { existsSync, readFileSync } from 'node:fs'
import { activeProfile } from './tests/config/targets'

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
  reporter: [['list']],
  use: {
    baseURL: profile.uiUrl,
    trace: 'retain-on-failure',
  },
  // D70: `pnpm e2e` (scripts/e2e.mjs) runs these projects in stages with
  // --no-deps, so a failure never skips a later project. Its STAGES list keeps
  // the order these `dependencies` give; change both together.
  projects: [
    // Runner: stage 0 (scripts/e2e.mjs STAGES).
    { name: 'setup', testMatch: /auth\.setup\.ts/ },
    // Runner: stage 1 (scripts/e2e.mjs STAGES).
    {
      name: 'chromium',
      testMatch: /.*\.spec\.ts/,
      testIgnore: [/beer-board-replace\.spec\.ts/, /task-board-.*\.spec\.ts/, /pwa-update\//, /regression\/production\//, /regression\/ideas\//, /regression\/owners\//, /regression\/d58\//, /regression\/timeoff\//, /regression\/ingredients\//, /regression\/recipes\//],
      dependencies: ['setup'],
      use: { ...devices['Desktop Chrome'] },
    },
    // D38: the Brewery task board is one shared board, and "Move all to today"
    // moves every open past task, so its specs run one at a time (beside
    // `chromium`, which never touches the board). D49: production steps are
    // tasks on that board, so the production specs' batches would land on it
    // mid-spec; it runs after `production` (`--no-deps` to run it alone).
    // Runner: stage 2, after `production` in stage 1 (scripts/e2e.mjs STAGES).
    {
      name: 'brewery-board',
      testMatch: /task-board-.*\.spec\.ts/,
      dependencies: ['setup', 'production'],
      workers: 1,
      use: { ...devices['Desktop Chrome'] },
    },
    // D46: tanks, phases, step types and templates are shared lists, and a
    // reorder names every active row, so the production specs run one at a
    // time (beside the rest of the suite, which never touches them).
    // Runner: stage 1 (scripts/e2e.mjs STAGES).
    {
      name: 'production',
      testMatch: /regression\/production\/.*\.spec\.ts/,
      dependencies: ['setup'],
      workers: 1,
      use: { ...devices['Desktop Chrome'] },
    },
    // D53: the Idea Boards are shared, and a list's position counts every list
    // on its board, so their specs run one at a time (beside `chromium`).
    // Runner: stage 1 (scripts/e2e.mjs STAGES).
    {
      name: 'idea-boards',
      testMatch: /regression\/ideas\/.*\.spec\.ts/,
      dependencies: ['setup'],
      workers: 1,
      use: { ...devices['Desktop Chrome'] },
    },
    // D59: the Owners department. One worker: O2 puts office1 in Owners for a
    // while (the other files assert office1 isn't), and the Owners boards are
    // shared by every file here.
    // Runner: stage 1 (scripts/e2e.mjs STAGES).
    {
      name: 'owners',
      testMatch: /regression\/owners\/.*\.spec\.ts/,
      dependencies: ['setup'],
      workers: 1,
      use: { ...devices['Desktop Chrome'] },
    },
    // D58: board settings are per account on the server, and these specs
    // change the personas' own (brewer1, owner, the tablets) and the Brewery
    // board, as `brewery-board` does: one worker, after it (`--no-deps` to
    // run it alone).
    // Runner: stage 4, after `ingredients` in stage 3 (scripts/e2e.mjs STAGES).
    {
      name: 'd58',
      testMatch: /regression\/d58\/.*\.spec\.ts/,
      dependencies: ['setup', 'ingredients'],
      workers: 1,
      use: { ...devices['Desktop Chrome'] },
    },
    // D44: badge counts are every pending request a person sees, so the time
    // off specs run one at a time (beside `chromium`, which makes no Taproom
    // time off; the Brewery board's brewer2 requests don't reach these counts).
    // Runner: stage 1 (scripts/e2e.mjs STAGES).
    {
      name: 'timeoff',
      testMatch: /regression\/timeoff\/.*\.spec\.ts/,
      dependencies: ['setup'],
      workers: 1,
      use: { ...devices['Desktop Chrome'] },
    },
    // D60: the sacks/lb toggle is per account on the server, and the specs
    // set the same personas' (brewer1, brewer2, breweryMgr), so they run one
    // at a time (beside `chromium`; their products and lots are their own).
    // D64: they also brew batches and make board tasks, so they run after the
    // schedule and board specs, whose seed checks would see them, and before
    // d58, whose load flakes (5911) would skip them (`--no-deps` to run alone).
    // Runner: stage 3, after `brewery-board` in stage 2 (scripts/e2e.mjs STAGES).
    {
      name: 'ingredients',
      testMatch: /regression\/ingredients\/.*\.spec\.ts/,
      dependencies: ['setup', 'brewery-board'],
      workers: 1,
      use: { ...devices['Desktop Chrome'] },
    },
    {
      // D68 Stop 3: the recipe editor. One at a time, after `ingredients`:
      // the specs change the shared Brewery settings (the IBU equation),
      // Ale's knockout and the [SEED] brands' targets (each put back after),
      // which `ingredients`' settings spec (d63-stop-3) reads. They change no
      // lot. Run alone with --no-deps.
      // Runner: stage 4, after `ingredients` in stage 3 (scripts/e2e.mjs STAGES).
      name: 'recipes',
      testMatch: /regression\/recipes\/.*\.spec\.ts/,
      dependencies: ['setup', 'ingredients'],
      workers: 1,
      use: { ...devices['Desktop Chrome'] },
    },
    // D37: Import → Replace clears the whole shared board, so those specs run
    // alone: one worker, after every other spec has finished.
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
