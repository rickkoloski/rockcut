# D70: QA gate, Phase 1 — Plan

2026-12-02 · lead. **Spec:** `specs/d70_qa_gate_phase1_spec.md` (approved by Matt 2026-12-02; A1–A4
answered). **Branch:** `d70-qa-gate`, from `develop` @ `29facb7` (spec commit `a0b77b6`). The builder
works in `~/src/rockcut`.

**Ground rules for every stop:**
- Each stop is one or more commits that leave `npx playwright test` green. We can stop after any of them.
- **No product behavior changes.** The only app edits are `data-testid` attributes, and only where a
  fixed test needs one.
- Long runs go in their own herdr tab with `2>&1 | tee -i <log>` (`-i`: Ctrl-C leaves `tee` to log the summary) and a status split; never `> log`.
  Start full runs before 23:00 Denver.
- Fix loops in D70 already follow the new rule: the affected specs plus smoke (once smoke exists), and
  the full suite at the end of a stop only if the stop touched shared code or the runner itself.
- Record every run in the Runs table draft (`stepwise_results/d70_qa_gate_COMPLETE.md`, started in
  Stop 1), and every flaky or possibly non-deterministic test with its cause or a 5911 line.

## Where things are (as of `29facb7`)

- **Config:** `rockcut-ui/playwright.config.ts`: `fullyParallel`, `reporter: [['list']]`,
  `trace: 'retain-on-failure'`, no `retries`. Projects and their `dependencies`: `setup`; `chromium`;
  `production`; `brewery-board` (after `production`); `idea-boards`; `owners`; `timeoff`;
  `ingredients` (after `brewery-board`); `recipes` and `d58` (after `ingredients`); `board-replace`
  (after `chromium`); `pwa-update` (only with `PWA_UPDATE=1`). One worker each except `chromium`.
- **Target:** `tests/config/targets.ts` `activeProfile()` reads `E2E_TARGET` (`local` default, `dev`).
- **Setup:** `tests/auth.setup.ts` mints tokens into `tests/.playwright-auth/<persona>.json` and
  clears every synthetic account's board settings.
- **Docs:** `tests/RUNNING.md` (projects table, `--no-deps` notes), `tests/COVERAGE.md`,
  `docs/process/three_environment_workflow.md` §3, §4, and §6, `docs/templates/stepwise_result_template.md`.
- **Watchers (local only, not in the repo):** `~/.config/herdr/scripts/pwwatch.sh` reads `[n/N]` and the
  `N passed/failed` summary from a line-reporter log, and stops when that summary appears and no
  `playwright test` process is left.
- **Fixed waits (34):** `regression/ingredients/d63-stop-2.spec.ts` 5, `pwa-update/update_prompt.spec.ts` 5,
  `regression/production/device.ts` 3 (`longPress` 650 ms ×2, 100 ms), `regression/production/d47-qa-fixes.spec.ts` 3,
  `regression/tasks/task-board-d56.spec.ts` 2, `regression/recipes/stop7.spec.ts` 2,
  `regression/production/schedule.ts` 2 (`dragBy` 100 ms at 261, `followToLane` 40 ms steps at 308),
  and one each in `ui/theme`, `recipes/stop9`, `production/tanks`, `production/d56-gantt` (102),
  `production/d49-undo-retry` (70), `production/d48-fix-cycle-1`, `production/batches`,
  `ingredients/d65`, `ingredients/d64`, `ingredients/d62-fix-cycle-2`, `ideas/list-drag`,
  `ideas/boards-scenarios`.
- **Pixel positions (4):** `regression/settingsMenu.ts:44` `mouse.click(2, 2)`,
  `regression/ui/theme.spec.ts:148` `mouse.click(5, 400)`, `regression/brewery/task-board-d52.spec.ts:70`
  `mouse.move(0, 0)`, `regression/brewery/task-board-phone.spec.ts:343` `mouse.click(180, 40)`.
- **Drag helpers:** `production/schedule.ts` `dragBy` (251), `dragToLane` (273), `followToLane` (284);
  `production/device.ts` `longPress` (56).
- **`seedState()`:** `production/schedule.ts:100`; strips ` P\d+` from labels, not X-numbers.
- **`page.clock`** is used in 9 files already. `devices/stray_401.spec.ts` gap 2 runs on real time
  (90 s timeout, the app's 10 s recheck).
- **`afterAll`:** 82 files use it, most for `[TEST-TEMP]` clean-up. 5 files use serial mode.
- **Lint:** `eslint.config.js` (flat config, `typescript-eslint`, react-hooks, react-refresh) over the
  whole UI including `tests/`. Fails today with 3 `react-hooks/set-state-in-effect` errors in the batch
  dialogs (spec A1: logged, carried to D66). `eslint-plugin-playwright` is at 2.12.2 on npm.
- **Playwright** 1.63.0. Its own `--only-changed` selects test files by their import graph only; it
  can't see app-code or shared-data couplings, so it doesn't replace §3.12.

## Stops

### Stop 1: the runner and the Runs table (spec 3.1, 3.11)

**Files:** `rockcut-ui/scripts/e2e.mjs` (new), `package.json` (`"e2e": "node scripts/e2e.mjs"`),
`.gitignore` (`test-results/e2e-*`), `playwright.config.ts` (comments only),
`stepwise_results/d70_qa_gate_COMPLETE.md` (started, with the Runs table).

- **Stages** as in spec §3.1, defined at the top of the script with one comment each saying which
  `dependencies` it replaces. Stage 0 runs `--project=setup`; every later stage runs its projects with
  `--no-deps`. Skip `pwa-update` unless `PWA_UPDATE=1`.
- **Each stage** is one `npx playwright test` child process with `--reporter=line,json` and
  `PLAYWRIGHT_JSON_OUTPUT_NAME=test-results/e2e-<ts>/stage-<n>.json`. Its stdout and stderr pass straight
  through. Print a header first: `=== E2E stage n/N: <projects> ===`.
- **Pass-through arguments:** everything after the runner's own flags (`--changed`, `--full`) goes to
  each stage: `--workers`, `--grep`, file filters. `E2E_TARGET` passes through the environment. When a
  file filter leaves a stage empty, Playwright exits with "No tests found". Treat that as "skipped"
  (run `--list` first, per stage, to know).
- **Counts per project** from the JSON: passed (`expected`), failed (`unexpected`), flaky, skipped.
  **Not run** = the count from a per-stage `--list` minus the tests that have results. The total must
  equal `npx playwright test --list` for the same filter (G2).
- **Summary** after the last stage: the marker line `=== E2E SUMMARY ===`, then the table (stage,
  project, passed, failed, flaky, skipped, not run, min), totals, wall clock, and every failed and
  flaky test as `file:line  title`. Write the same summary to `test-results/e2e-<ts>/summary.md` for the
  Runs table. Exit 1 if anything failed or didn't run.
- **Midnight warning:** if the local time in `America/Denver` is 23:00 or later at the start of a run
  with no file or grep filter, print a warning line and continue.
- **Config:** keep `dependencies` (so `npx playwright test` is unchanged). Add one line to each project's
  comment pointing at the runner's stage list.
- **`pwwatch.sh`** (local, not committed): show the current stage header; count failures across
  stages; stop on `=== E2E SUMMARY ===` and print the summary block. Keep the old behavior when the
  marker never appears (plain `npx playwright test` logs). Note the change in the COMPLETE doc.
- **Checks:**
  - **G1:** temporarily make one `production` test fail (local edit, never committed). Stages 2–4 run,
    the summary shows the failure and 0 not run, and the exit code is 1. Revert.
  - **G2:** one green full run through `pnpm e2e` at 4 workers. Compare the wall clock with 70.7 min.
    If it's more than about 5 % slower, stop and report before Stop 2, with the per-stage minutes and a
    proposal (for example starting stage 2 when `production` ends rather than the whole of stage 1).
  - **G3:** `npx playwright test --list` count unchanged; spot-run one dependent project the old way.
  - **G7:** the G2 run is watched with the updated `pwwatch.sh`.

### Stop 2: recorded test knowledge and `--changed` (spec 3.12)

**Files:** `rockcut-ui/tests/impact.ts` (new), `scripts/e2e.mjs`, `tests/RUNNING.md` (short section).

- **Entry shape** (TypeScript, so it's typed and lintable):
  ```ts
  type Entry = {
    id: string                     // short, stable: 'production-steps-are-board-tasks'
    when: { paths?: string[]; projects?: string[] }   // globs from the repo root; or "this project is selected"
    run: { projects?: string[]; specs?: string[] }    // what to add
    why: string                    // one line
    source: string                 // 'D49', 'D68 DEV run 2', '5911', …
  }
  export const SHARED: string[]   // globs that always mean the full suite (spec §2 decision 2)
  export const NO_TESTS: string[] // globs that need no tests: docs/**, *.md outside tests/, …
  export const ENTRIES: Entry[]
  ```
- **Selection** for `--changed <range>` (default `develop...HEAD`):
  1. `git diff --name-only <range>`.
  2. Any path in `SHARED` → full suite, reason printed.
  3. A changed spec file → that spec. A changed helper under `tests/` → the specs that import it (a
     simple import scan) or, if that's unclear, its folder.
  4. Every other path must match an entry's `when.paths`, or `NO_TESTS`. **Any path that matches
     neither → full suite**, with the path printed as "no entry: add one".
  5. Then apply entries whose `when.projects` includes a selected project, repeatedly until nothing
     new is added (the couplings: production → brewery-board, and so on).
  6. Add `--grep @smoke` across all projects (once smoke exists in Stop 6; until then, only the
     selected specs).
  7. Print the entries applied, each with its `why`, then run the selection through the stages.
- **Starting entries:** one per coupling in the `playwright.config.ts` comments and RUNNING.md (D37
  Replace, D38/D49 board, D46 shared lists and reorders, D53 Idea Boards, D58 per-account board settings,
  D59 Owners, D44 badge counts, D60/D62 per-account packs/lb, D64 batches and board tasks from
  ingredients, D68 recipes ↔ Brewery settings and `d63-stop-3`), plus a `when.paths` entry per app
  area: `rockcut_api/lib/rockcut_api/production/**` and `rockcut-ui/src/pages/production/**` →
  `production`, and so on for each area. The `SHARED` list: `rockcut-ui/src/lib/**`,
  `rockcut-ui/src/components/**`, `rockcut-ui/src/hooks/**`, auth (`src/auth*`, `rockcut_api/lib/rockcut_api/accounts/**`,
  `authz*.ex`, plugs), routing (`App.tsx`, `router.ex`), `rockcut_api/priv/repo/migrations/**`, the
  seeds, `playwright.config.ts`, `tests/auth.setup.ts`, `tests/config/**`, `package.json`, the lock files.
  Confirm area paths against the tree; don't guess.
- **The D63–D68 check (spec §3.12):** for each of D63, D64, D65, and D68, take the deliverable's diff
  (its PR's merge range on `develop`) and run the selection with `--dry-run` (prints, doesn't run).
  List the specs that failed during its gates from `stepwise_results/d6x_*_COMPLETE.md` and its QA
  reports. Every failed spec must be in the selection, or the diff must have hit the full suite. Fix
  entries until it holds. Put the table (deliverable, selection size or "full", failed specs, all
  covered?) in the COMPLETE doc. Expect most of these diffs to hit `SHARED` (migrations); say so, and
  also run the check on each deliverable's fix-cycle commits, which are the loops this is for.
- **Checks:** G12 (a change under `src/pages/production/` selects `production`, `brewery-board`, and
  `ingredients`' coupled specs as the entries say), G13 (`src/lib/` → full; an unmapped file → full
  with "no entry"), and G14 by a dry run: remove one entry, show the D-check misses it, put it back.

### Stop 3: one retry on DEV and the order-dependence check (spec 3.3)

**Files:** `playwright.config.ts` (`retries: profile.name === 'dev' ? 1 : 0`), the specs the check
turns up, `tests/RUNNING.md`.

- **First confirm Playwright 1.63's behavior** with a throwaway spec (not committed): when a test fails,
  `afterAll` runs before the worker is discarded, and the retry starts in a fresh worker with
  `beforeAll` run again. If that holds, an `afterAll` restore already runs before the retry. Record the
  result in the COMPLETE doc.
- **The real risk is order dependence:** a test that relies on what an earlier test in the same file
  did. A retry runs it alone, without the earlier test. Check the 82 `afterAll` files and the 5
  serial-mode files for it, starting with `recipes` (IBU equation, Ale's knockout, `[SEED]` brand
  targets), `ingredients/d63-stop-3` (Brewery settings), and `owners` O2 (`office1` in Owners). For
  each: make the test set up what it needs, or mark the file
  `test.describe.configure({ mode: 'serial' })` (a retry then reruns the group), or retries 0 for the
  file with a one-line reason. List every file and its outcome in the COMPLETE doc.
- **The runner** shows a retried-then-passed test as **flaky**, never as passed (from the JSON).
- **Check:** G5 locally with `E2E_TARGET` left local but `retries` forced to 1 for one run (env
  override, not committed), using a test made to fail once (a file-based counter, local only). It must
  show as flaky. G6 on one of the order-dependent files.

### Stop 4: fixed waits, pixel positions, drag pauses, and `page.clock` (spec 3.4, 3.5)

**Files:** the 19 files with fixed waits, the 4 pixel cases, `production/schedule.ts`,
`production/device.ts`, `devices/stray_401.spec.ts`, and any component that needs a `data-testid`.

- **Each fixed wait:** read what it's waiting for, then replace it with the real signal: a web-first
  `expect`, `expect.poll`, `page.waitForResponse`, or `page.clock` for app timers (the 7 s snackbars at
  `d56-gantt:102` and `d49-undo-retry:70`, the 10 s recheck in `stray_401` gap 2). For `pwa-update`,
  first try `page.clock`; if the service worker's timers don't follow it, poll for the bar or
  `<html data-build>`.
- **`longPress`** (`device.ts`): the 650 ms hold imitates the app's long-press threshold. Keep it with a
  comment naming the app constant it must exceed (find it in `src/components/dnd/`). Replace the 100 ms
  pause with a wait for the drag state (an attribute or the overlay).
- **`dragBy`** 100 ms and **`followToLane`** 40 ms steps: replace with a wait for the drag overlay or
  the target lane to change. Keep a pause only if dnd-kit needs it between moves, with the reason.
- **Pixel cases:** click outside to close with `Escape` or a click on the named backdrop, and move the
  mouse away with a position taken from a found element.
- **Log every change** (file:line, before, after, or "kept, because…") in the COMPLETE doc.
- **Removing a wait can expose a real race.** If it does, that's a finding: fix the wait properly, or
  file the app bug (5911 or a new task), and say which.
- **Checks:** `grep -rn waitForTimeout rockcut-ui/tests` finds only the kept, commented pauses (expected
  none; `longPress` should be a `page.waitForTimeout` only if no signal exists, and it's then an
  `eslint-disable-next-line` with the reason). Run each touched file 3 times with `--repeat-each=3` to
  catch new flakiness.

### Stop 5: no literal batch numbers (spec 3.6)

**Files:** `production/schedule.ts`, the production specs the grep and the probe list name.

- `seedState()`: strip a trailing ` X\d+` as it strips ` P\d+`, and check the label format of
  pencilled batches against the API (D49) before writing the regex.
- Find the assertions: start from #6262 Part E's list, then grep production specs for expected text
  containing a batch number. For each, read the number from the API for that batch, or compute it from
  the test's own batches. Don't touch scenario IDs in test titles (`P21: …` is a scenario, not a batch).
- **Probe (G10):** a temporary untracked config (`playwright.probe.config.ts`, deleted after) that
  imports the real one and only drops `production`'s `workers: 1` and `dependencies`. Run `production`
  at 4 workers after a fresh `mix rockcut.synthetic.setup`. No literal-number or seed-guard failures;
  list the other collisions (tank order, view state) for D71 in the COMPLETE doc. Reseed after.

### Stop 6: smoke (spec 3.2)

**Files:** about 40–60 existing tests across the areas the spec lists.

- Tag with `{ tag: '@smoke' }` on the test (Playwright's tag option), not in the title.
- Pick by the spec's area list: the fastest stable happy path per area, no `[TEST-TEMP]`-heavy setup,
  none of the order-dependent tests from Stop 3. Include tablet pairing and a staff-code action, the
  recipe editor, and the Brew Log.
- **Check (G4):** `pnpm e2e --grep @smoke` locally, 6 min or less, green, run twice. Record both.
- Update Stop 2's selection to add smoke.

### Stop 7: the selector log and the lint rules (spec 3.7, 3.8)

**Files:** `rockcut-ui/tests/SELECTOR_LOG.md` (new), `eslint.config.js`, `package.json`.

- **The log:** a small script (kept in `scripts/`, so the counts can be refreshed) lists every
  `locator('…')` with a CSS or text selector, and every `.nth()`, `.first()`, and `.last()` in
  `tests/`. The builder then reads each and fills in the `data-testid` it needs (and its component) and
  the mark: **stand-in**, or **intentional, because…**. Counts by kind and by project at the top.
  About 600 lines to classify; this is the biggest manual job in D70.
- **Lint:** add `eslint-plugin-playwright` (check its README for the flat-config export and the rule
  names; likely `no-wait-for-timeout`, `no-nth-methods`, `no-raw-locators`). Apply to `tests/**` only:
  `no-wait-for-timeout` as **error**, the other two as **warn**. `pnpm lint` shows only the 3 known
  errors from A1, plus warnings. Record the warning counts in the COMPLETE doc as the starting point.
- **Check (G8):** a scratch test with `waitForTimeout` fails lint; with `.nth()` it warns. Delete it.

### Stop 8: process wording (spec 3.9)

**Files:** `docs/process/three_environment_workflow.md`, `rockcut-ui/tests/RUNNING.md`,
`docs/templates/stepwise_result_template.md`, `CLAUDE.md`.

- Workflow §3: fix loops run `pnpm e2e --changed` (with smoke); a miss adds an entry; the final local
  gate is one full `pnpm e2e`; the `SHARED` list, pointing to `tests/impact.ts`; ExUnit once per loop
  and twice at the final gate; the D44 gate order with independent local QA.
- Workflow §4: step 5 is `pnpm e2e` once per DEV deploy, one retry; after a DEV fix,
  `pnpm e2e --changed` unless shared code; step 7's verdict lists duration, workers, not run, flaky, and
  possibly non-deterministic tests, each fixed or filed.
- Workflow §6: selectors point to `SELECTOR_LOG.md` and the lint rules; the "fix only that flake"
  exception.
- RUNNING.md: `pnpm e2e` first, the stages, `--changed`, smoke, DEV retries; the `--no-deps` notes kept
  for single projects.
- Template: the Runs table (when, where, SHA, workers, projects, passed, failed, flaky, not run,
  minutes, reruns, misses, non-deterministic notes).
- CLAUDE.md: the gate-order line no longer "waits on Rick"; the series D70 → D71 → D67 → D66 → D69;
  next ID D72; D70 in the completed table at the end.
- Have Matt read the workflow diff before the final gate; it's his process.

### Stop 9: gates

1. **Final local gate:** `MIX_ENV=test mix test` twice; tsc, build, and lint (3 known errors only);
   vitest; one full `pnpm e2e` at 4 workers, watched. Record it.
2. **Independent local QA:** a fresh agent, scoped to the runner and the tooling, not the app: G1, G5,
   G7, G12–G14 from the spec, the summary's counts against `--list`, a smoke run, and the docs read as a
   newcomer would. It reports gaps as path → expected → observed → repro.
3. **DEV gate:** claim DEV in conv 80; deploy the branch SHA (API and UI, though only test files and
   `data-testid`s changed); reseed; `E2E_TARGET=dev pnpm e2e --workers=2`; the verdict in the PR.
4. **Timeout report** to conv 80 in the spec §3.10 format, from the retained traces and
   `fly logs -a rockcut-api-dev` for the run window; time any suspect request with its test run alone.
5. PR to `develop` with the handoff note; Matt merges. Then the D71 prerequisites (the
   `pre-d71-YYYY-MM-DD` tag and a DEV snapshot) are D71's Stop 0, not D70's.

## Risks and how the plan handles them

- **Staging is slower:** measured at Stop 1 before anything else depends on it.
- **The impact file starts with gaps:** unknown paths run the full suite; the D63–D68 check and the
  miss rule close them.
- **Removing waits exposes races:** each is a finding, logged; `--repeat-each=3` on every touched file.
- **The selector log is large:** classification only in D70, no fixes beyond the spec's exception.
- **DEV load:** 2 workers and one retry; the timeout report says whether DEV needs to be bigger.

## Effort

About 3 days of builder time: Stop 1 ½ day, Stop 2 ½ day, Stop 3 2–3 h, Stop 4 ½ day, Stop 5 2–3 h,
Stop 6 2–3 h, Stop 7 ½ day, Stop 8 1–2 h, plus the gates' run time.
