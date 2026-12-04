# D70: QA gate, Phase 1 — Complete

**Spec:** `specs/d70_qa_gate_phase1_spec.md`
**Plan:** `planning/d70_qa_gate_phase1_plan.md`
**Completed:** (in progress: Stop 1 done 2026-12-02; Stop 1 follow-up 2026-12-03)

---

## Summary

(Stub: filled at the end of D70.)

---

## Runs

Every gate run, full or partial, local and DEV (spec §3.11). Filled from the runner's summary
(`rockcut-ui/e2e-results/<ts>/summary.md`; Stop 1's runs wrote `test-results/e2e-<ts>/`). **Misses** = a test a fix loop's selection didn't
run that a later run failed (spec §3.12; from Stop 2 on).

| When (Denver) | Where | SHA | Workers | Projects | Passed | Failed | Flaky | Not run | Min | Reruns | Misses | Notes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 2026-12-02 20:53 | local | 03a5c6c + runner (uncommitted) | default | all stages, filter that matched nothing | 1 | 0 | 0 | 0 | 0.1 | 0 | — | Stop 1, accidental: zsh passed the file list as one argument. Stages 1–4 shown as skipped, exit 0. |
| 2026-12-02 20:53 | local | 03a5c6c + runner (uncommitted) | default | stages 0–4, one or two small specs per project (not `board-replace`) | 21 | 1 | 0 | 0 | 1.2 | 0 | — | Stop 1 **G1**: deliberate failure in `production` `d48-fix-cycle-7.spec.ts:32` (local edit, reverted, never committed). Stages 2–4 ran; exit 1. Total 22 = `--list --no-deps` 21 + setup 1. |
| 2026-12-02 20:55 | local | 03a5c6c + runner (uncommitted) | default | stages 0, 1, 2, 4 (3 empty) | 6 | 0 | 0 | 0 | 0.7 | 0 | — | Stop 1 **empty stage**: no `ingredients` test matched; stage 3 skipped; exit 0. `--list --no-deps` 5 + setup 1. |
| 2026-12-02 20:56 | local | 03a5c6c + runner (uncommitted) | default | stages 0, 1 (scratch spec) | 1 | 0 | 1 | 0 | 0.1 | 0 | — | Stop 1 **flaky**: scratch spec failing on attempt 0 and passing on retry, `--retries=1` passed through: counted flaky (JSON `status: "flaky"`, results `0:failed,1:passed`), exit 0. Spec deleted. |
| 2026-12-02 20:57 | local | f208387 | 1 (projects' own) | `npx playwright test --project=brewery-board tests/regression/tasks/task-board-d56.spec.ts` (the old way) | 221 | 0 | 0 | 0 | 18.7 | 0 | — | Stop 1 **G3**: `dependencies` still apply: setup (1), then all 218 `production` tests (#2–219), then the 2 board tests (#220–221); exit 0. `--list` 1169 before and after the config edit. |
| 2026-12-02 21:17 | local | c3e2c7f | 4 | all (stages 0–4) | 1,167 | 1 | 0 | 0 | 76.6 | 0 | 0 | Lead's **G2** after a fresh reseed (1 skipped). S73 known flake (phone drag). +8.3 % against 70.7: `production` started ~5½ min late in stage 1 (first test at step 227 of 552); stage minutes 25.2 / 19.0 / 23.3 / 8.9. Only `stage-4.json` and `summary.md` left: each stage's run cleared `test-results/`. Both fixed in the follow-up. |
| 2026-12-03 09:00 | local | c3e2c7f + follow-up (uncommitted) | 4 | stages 0–4, 13 small specs (3 `production` files, a few per other project) | 27 | 0 | 0 | 0 | 1.6 | 0 | — | Follow-up **lanes**: stage-1 lane a (`production`) workers 1 and lane b workers 3; both JSON `stats.startTime` 16:00:13 UTC (lane a 0.7 min, b 0.5). All 12 stage/lane/list files and `summary.md` left in `e2e-results/20261203-090008/`. Total 27 = `--list --no-deps` 26 + setup 1; exit 0. |
| 2026-12-03 09:02 | local | c3e2c7f + follow-up (uncommitted) | default (4) | same filter, no `--workers` | 26 | 1 | 0 | 0 | 1.4 | 0 | — | Follow-up **lane failure**: deliberate failure in `production` `d48-fix-cycle-7.spec.ts:32` (local edit, reverted, never committed). Lane b and stages 2–4 ran, 0 not run, exit 1. Lanes got workers 1 / 3 (config default 50 % of 8). |
| 2026-12-03 09:04 | local | c3e2c7f + follow-up (uncommitted) | default (4) | same filter, SIGINT to the run's process group ~12 s into stage 1 | 5 | 0 | 0 | 22 | 0.3 | 0 | — | Follow-up **Ctrl-C**: 24 Playwright processes mid-stage-1, none after (`pgrep -fl playwright`, MCP server excluded). Tests cut off count as not run (an earlier try, 09:03, showed them as skipped; fixed). Exit 1, "Interrupted". |
| 2026-12-03 10:12 | local | 2ddb31c + per-stage output (uncommitted) | 4 | stages 0–4, the same 13-file filter | 26 | 1 | 0 | 0 | 1.4 | 0 | — | **Per-stage `--output`**: deliberate failure in stage-1 `production` `d48-fix-cycle-7.spec.ts:32` (local edit, reverted, `git diff` empty). Its `trace.zip` and `error-context.md` (written 10:12:52) still in `e2e-results/20261203-101232/stage-1a/…` after stage 4 ended (10:13:58); every stage has its own `stage-<n>[<lane>]/`. Exit 1, 0 not run. |
| 2026-12-03 10:15 | local | 6330921 | 4 (lanes 1 + 3 in stage 1) | all stages, unfiltered (**G2 rerun**) | 1167 | 1 | 0 | 0 | 74.1 | 0 | — | After a fresh reseed. **+4.8 %** against 70.7, inside the 5 % target. Stages: 1 22.9 (lane a `production` 22.8, lane b 11.9), 2 18.8, 3 23.4, 4 8.9. `production` ran 3 min slower than in G2 (22.8 against 19.8) while sharing the machine with lane b. Failure: `timeoff` `manager.spec.ts:128` M5, `ECONNRESET` on `GET /api/notifications` (a dropped connection to the API, not an assertion). Every stage folder and JSON file was kept in `e2e-results/20261203-101527/`. |
| 2026-12-03 12:13–12:20 | local | 1fc24ab → 95d8316 | — | `--dry-run` only (nothing run) | — | — | — | — | — | 0 | — | Stop 2 **dry-run checks**: G12 (made-up edit in `src/pages/production/TanksPage.tsx`, `--changed HEAD`: `production` + `brewery-board` (D49) + `d58` (D58) + `brewhouse_show_planned`, 499 tests, each entry printed with why and source); G13 (`src/lib/production.ts` edit → full, "shared"; D68 commit `55b95f0` deleting `src/pages/Recipes.tsx` → full, "no entry: add one"); self-check (a temporary `pages/nowhere/**` glob → exit 2 naming the entry and glob); G14 (entry `ingredients-brew-batches-and-make-board-tasks` removed: D64 "lead decisions 6" selects 285 tests and misses S73, d58 managers and S16; restored byte-identical: 767 tests, all covered); the D63–D68 check (23 ranges, below). All made-up edits reverted (`git status` clean). |
| 2026-12-03 12:19 | local | 95d8316 + 2 made-up spec edits (reverted) | 4 | `--changed HEAD`: `brewery/brand-ranges` (stage 1) + `d58/follow-ups` (stage 4) | 7 | 0 | 0 | 0 | 0.4 | 0 | — | Stop 2 **real run** of a selection: 6 selected + setup; stages 2 and 3 skipped (no tests), lane a skipped; expected = listed in every stage (no warning); exit 0. |
| 2026-12-03 12:37–12:45 | local | 7624b30 | — | `--dry-run` only (nothing run) | — | — | — | — | — | 0 | 0 | Stop 2 follow-up **dry-run checks**: G12 (`TanksPage.tsx` → 499 tests: production, brewery-board, d58 + 1 spec); `lib/purchasing.ts` (area file) → 762 tests, not full; G13 (`lib/api.ts` → full, "shared"; `55b95f0` → full, "no entry: add one"); self-checks exit 2 for a bad glob, for `lib/purchasing.ts` imported from `pages/production/OutageDialog.tsx`, and for a known flake on a non-test line; G14 (D64 entry removed: lead decisions 6 → 285 tests, S73 **miss**, d58 specs recorded (flake); restored byte-identical: 767, all covered); the D63–D68 rerun (15 of 23 full, 0 misses). Every temporary edit restored (`cmp`), `git status` clean. |
| 2026-12-03 12:39 | local | 7624b30 + a deliberate failure in M5 (restored) | 4 | `--changed HEAD`: `timeoff/manager.spec.ts` | 11 | 1 | 0 | 0 | 0.8 | 0 | — | Stop 2 follow-up **real run**: M5 failed on purpose; its summary line ends `known flake: timing` (KNOWN_FLAKES, source "D70 G2 rerun"); counted failed, exit 1. Stages 2–4 skipped. |
| 2026-12-03 13:05 | local | 0498d4f + Stop 3 (uncommitted) | 1 | `chromium` throwaway `retry-probe.spec.ts`, `--retries=1` | 4 | 0 | 2 | 0 | 0.0 | 1 | — | Stop 3 **step 1**: Playwright 1.63.0 retry behavior (below). Spec deleted. |
| 2026-12-03 13:20 | local | 0498d4f + Stop 3 (uncommitted) | 1 | `owners` O2 alone (`-g "O2:"`) | 1 | 0 | 0 | 0 | 0.3 | 0 | — | Stop 3: O2 after its restore moved to `afterEach`; 17.1 s. |
| 2026-12-03 13:26 | local | 0498d4f + Stop 3 (uncommitted) | default | `pnpm e2e`, `E2E_RETRIES=1`, throwaway `g5.spec.ts` | 1 | 1 | 1 | 0 | 0.1 | 1 | — | Stop 3 **G5 (local)**: "fails on attempt 0" is flaky (JSON `0:failed, 1:passed`), with `known flake: timing` from a temporary KNOWN_FLAKES line; "fails both" is failed (`0:failed, 1:failed`); 0 not run; exit 1. Spec deleted, `impact.ts` restored (`cmp`). |
| 2026-12-03 13:30 | local | 0498d4f + Stop 3 (uncommitted) | 1 | O2 (`owners`) and d63-stop-3 "the equation, the slurry density…" (`ingredients`), `E2E_RETRIES=1` | 0 | 0 | 2 | 0 | — | 2 | — | Stop 3 **G6 (local)**: each made to fail on attempt 0 after its shared change (office1 in Owners; Brewery settings changed), local edits restored (`cmp`). Both flaky; O2's retry starts by asserting office1 is Office-only (passed: restored by `afterEach`). office1's memberships and the Brewery settings read through the API (throwaway reader spec, breweryMgr and owner) are the same after the run as before it. |
| 2026-12-03 13:42–14:03 | local (worktree at `8d4b41d`) | 8d4b41d | default | 8 groups (P1–P4, R7, I1, C, B), 1 pass each | 229 | 8 | 0 | 0 | 21 | 0 | — | Stop 4 **before times**. The 8 failures are the setup stage, once per run (the worktree's `mix` has no deps; the existing auth files were used). |
| 2026-12-03 14:03–15:09 | local | 9a9f2f8 and earlier (Stop 4, uncommitted then) | default | groups P1–P4, C, B, I1, I2, R7 at `--repeat-each=3` | 738 | 9 | 0 | 0 | 64 | 0 | — | Stop 4: 9 failures were my own signals (tanks P2 ×3, d63-stop-2 2 tests ×3); fixed. IB not started (15:00 stop). |
| 2026-12-03 18:32–18:56 | local | ac97a2e … 7fec369 | default | T (tanks), I1 ×2, IB at `--repeat-each=3` | 268 | 6 | 0 | 0 | 22 | 0 | — | Stop 4 reruns: tanks 19/19; I1 failed 6 again (DOM order), fixed once more, then 73/73; IB 109/109. |
| 2026-12-03 18:57 | local | eb8013a + `update_prompt` (uncommitted) | 1 (project's own) | `PWA_UPDATE=1 pnpm e2e tests/pwa-update` | 11 | 0 | 0 | 0 | 2.2 | 0 | — | Stop 4, the lead's **pwa-update** check: S173, S177 (×2), and S189 now use `page.clock`. The project took 2.1 min; RUNNING.md says about 3½ min before. Stages 1–4 skipped (no tests). |
| 2026-12-03 18:59 | local | eb8013a + `update_prompt` (uncommitted) | 1 (project's own) | the same with `--repeat-each=3` | 31 | 0 | 0 | 0 | 6.1 | 0 | — | Stop 4: pwa-update 3×, 0 flaky. |
| 2026-12-03 19:05 | local | 6e38d14 | 4 (lanes 1 + 3 in stage 1) | all stages, unfiltered (**G2 after Stop 4**) | 1168 | 0 | 0 | 0 | 72.8 | 0 | — | After a fresh reseed. **All green.** 1.3 min faster than the G2 rerun (74.1), in line with spec §3.5's 1–2 min. +3.0 % against the old chained run's 70.7. Stages: 1 22.2 (lane a `production` 22.1, lane b 11.3), 2 18.7, 3 23.1, 4 8.7. The new drag waits held at full load; no color-mode clash. |

---

## D63–D68 check (Stop 2, spec §3.12)

`pnpm e2e --changed <range> --dry-run` for each deliverable's merge range and each fix cycle (the
commits between a QA report or decisions brief and the next), against the specs that failed in that
deliverable's gates (COMPLETE docs and QA reports). ✓ = selected (or the range went to the full suite).

**Failed specs**

| Deliverable | Spec (scenario) | Where found | Flake? |
|---|---|---|---|
| D63 | `brewery/recipe_sort_order.spec.ts` (T9; gone since D68, was `chromium`) | local final full run | yes: passed on rerun; a wait race fixed in D68 Stop 0 (`b0ec3da`) |
| D63 | `production/steps.spec.ts` (P26) | DEV full run | DEV load; its wait fixed in D68 Stop 0 |
| D63 | `ingredients/d63-stop-2.spec.ts` | DEV rerun | passed with a longer limit |
| D63 | `ingredients/d63-fix-2.spec.ts:76` ("an offer") | DEV rerun | yes: "fails now and then" |
| D64 | `brewery/task-board-phone.spec.ts:545` (S73) | local full run, Stop 4 | **no: a real regression** (D64's `[SEED]` yeast tasks and specs leaving tasks on the board; lead decisions 2, fix `70b8944`) |
| D64 | `d58/managers.spec.ts` | DEV full run | yes: DEV load, 5911 |
| D64, D65 | `d58/sweep.spec.ts` (S16) | DEV full run | yes: DEV load, 5911 |
| D65 | `tasks/task-board-follow-ups.spec.ts:119` (S123) | DEV full run | yes: passed on rerun |
| D65 | one D65 test timed out: `ingredients/d65-stop2.spec.ts` or `d65.spec.ts` (`test.slow()` added to both, `5e7029f`) | DEV full run | timing; the record doesn't say which |
| D68 | S73 (as above) | local final full run | yes: phone drag, passed alone |
| D68 | R2: `ingredients/refusals.spec.ts:38` or `production/d48-fix-cycle-3.spec.ts` (the record doesn't say which) | DEV full run | DEV load; passed alone |
| D68 | `owners/owner.spec.ts:285` (O13) | DEV full run | DEV load; passed alone |
| D68 | S123 (as above) | DEV rerun | yes |
| D68 | `d58/managers.spec.ts` ("the manager test") | DEV rerun | DEV load; passed alone |
| D68 | `ui/schedule.spec.ts:121` (S160) | D68 runs (not filed) | yes: Scheduler Move-mode flake |

**Selections** (rerun after Matt's decisions, 2026-12-03: area files out of shared `lib`/components/hooks,
`KNOWN_FLAKES`). Covered = selected or full; recorded = in `KNOWN_FLAKES`; miss = neither. D64's S73
was a real regression, so it can only be covered, never recorded.

| Deliverable | Range | Selection | Failed specs |
|---|---|---|---|
| D63 | merge #99 `77078d8^1...77078d8^2` | full (29 reasons, e.g. `src/App.tsx`, migrations) | all 4 covered |
| D63 | fix cycle 1 `8cc9857..c39f9ad` | full (`hooks/useApiMutation.ts`, …) | all 4 covered |
| D63 | fix cycle 2 `c39f9ad..043ba75` | full (`lib/notFound.ts`, shared) | all 4 covered |
| D64 | merge #94 `b302cf4^1...b302cf4^2` | full (31 reasons) | all 3 covered |
| D64 | lead decisions 1–2 (S73) `682e41e..6a790a2` | full (`seeds/synthetic.ex`) | all 3 covered |
| D64 | lead decisions 3–5 `6a790a2..084f2f6` | full (`components/RemovePitchDialog.tsx`, …) | all 3 covered |
| D64 | lead decisions 6 `084f2f6..49587c1` | 767 tests: `ingredients`, `production`, `brewery-board`, `d58` + 1 spec | all 3 covered (through the D64 → D49/D58 couplings) |
| D64 | lead decisions 7 `49587c1..435aaf3` | full (`playwright.config.ts`, …) | all 3 covered |
| D64 | lead decisions 8 `435aaf3..46793b0` | full (`lib/types.ts`, …) | all 3 covered |
| D64 | lead decisions 9 `46793b0..7884df4` | full (`playwright.config.ts`, …) | all 3 covered |
| D65 | merge #90 `bd09cda^1...bd09cda^2` | full (15 reasons) | all 4 covered |
| D65 | Stop 0, D62 DEV fixes `52112e5..50eb3d0` | **788 tests** (was full): `ingredients`, `production`, `brewery-board`, `d58` + 1 spec | all 4 covered |
| D65 | lead decisions 1 `857923a..53e6a4a` | full (`components/FormDialog.tsx`, …) | all 4 covered |
| D65 | lead decisions 2 `53e6a4a..ed3aa31` | full (`components/DecimalInput.tsx`, …) | all 4 covered |
| D65 | lead decisions 3 `ed3aa31..75b67da` | **762 tests** (was full; `lib/purchasing.ts` is an area file) | all 4 covered |
| D65 | lead decisions 4 `75b67da..a78c185` | **762 tests** (was full) | all 4 covered |
| D68 | merge #102 `29facb7^1...29facb7^2` | full (32 reasons) | all 7 covered |
| D68 | Stop 7 `a8bc563..6edec89` | full (`src/App.tsx`, …) | all 7 covered |
| D68 | Stop 7b `6edec89..41af661` | **89 tests** (was full; `lib/brewLogFit.ts` is an area file): `recipes` + `d63-stop-3` | all 7 recorded (flake) |
| D68 | Stop 7c `41af661..dc19bc0` | full (`lib/recipes.ts`, shared) | all 7 covered |
| D68 | Stop 7d `dc19bc0..a0b5c69` | 89 tests: `recipes` + `d63-stop-3` | all 7 recorded (flake) |
| D68 | Stop 8 `1668161..8252dae` | 50 tests: `stop7`, `stop8`, `d63-stop-3` | all 7 recorded (flake) |
| D68 | Stop 8→9 `8252dae..7305bcf` | 89 tests: `recipes` + `d63-stop-3` | all 7 recorded (flake) |

**Full-suite ranges: 20 of 23 before the split, 15 of 23 after.** Misses: 0. Every merge range still goes
full (migrations, `App.tsx`, `playwright.config.ts`). The remaining full fix cycles hit shared files
(`lib/notFound.ts`, `lib/types.ts`, `lib/recipes.ts`, `components/FormDialog.tsx`,
`components/DecimalInput.tsx`, `hooks/useApiMutation.ts`) or the harness.

**Area files** (import scan, 2026-12-03; listed by name in `impact.ts`):
- `lib`: 18 of 49 files. `activity`, `userRoles` (people); `amountExpr`, `brewLogFit`, `cellRules`,
  `draftQueue`, `recipeFormat` (recipes); `beerBoard` (Taproom); `brewerySettings` (Brewery settings);
  `channels` (messaging); `conflicts`, `positions` (scheduling); `libraryView`, `purchasing`,
  `saveQueue`, `tsv` (ingredients); `undoSnack` (production); `swNavigation` (service worker).
- `components`: 6. `ConvertButton`, `CopyTableButton`, `HideUsedUpSwitch`, `QuantityInput`,
  `QuantityToggle` (ingredients); `dnd/DropTarget` (Idea Boards).
- `hooks`: 2. `useRefusal` (production), `useStrainTypes` (ingredients).
- Shared by the scan, though named as area examples: `lib/production.ts` (also `hooks/useAuth.ts`,
  `brands/BrandBrewing`, View Schedule, the boards), `lib/recipes.ts` (`BrandBrewing`,
  `BreweryDashboard`), `lib/harvest.ts` (batches and production). `lib/codedApi.ts` is imported only
  by production but stays shared, as the lead listed it.

---

## Retries and order dependence (Stop 3, spec §3.3)

**Playwright 1.63.0, checked with a throwaway spec** (`--retries=1`, 1 worker; worker pids logged):
- When a test fails, its file's `afterAll` runs in the same worker before that worker is thrown away
  (`plain afterAll` after p2's failure, pid 91197).
- The retry starts in a fresh worker (pid 91199), with `beforeAll` run again; the file's later tests
  continue in that worker.
- `mode: 'serial'`: the whole group reruns in a fresh worker after the group's `afterAll` (s1, s2, s3
  at retry 1; s3 was skipped on attempt 0). Only the failed test counts as flaky; s1 passes both times.

So an `afterAll` restore already runs before a retry; the risk is a test that relies on an earlier test.

**Config:** `retries`: 1 when `E2E_TARGET=dev`, otherwise 0; `E2E_RETRIES` overrides it for local
checks (RUNNING.md). `--list` 1,169.

**The check:** 81 files have an `afterAll` or `mode: 'serial'` (`grep -rlE "afterAll|mode: 'serial'"`):
77 specs with `afterAll` (5 of them serial too, or serial only), and 3 helpers that define the
clean-up. Each file's hooks were read, every file- or describe-level variable written in one test and
read in another was listed (7 candidates, all local variables that shadow the file-level name), and
every `beforeAll` fixture was checked for tests that change it. No test relies on an earlier test.
`d63-stop-3` (a known case, no `afterAll`) is added.

**Outcomes:** (a) 68, (b) 6, (c) 5, (d) 0, helpers 3. One change: O2's restore of office1 moved from
`afterAll` to `afterEach` (it was alone in its group, so the same in effect; now also safe for a test
added there later). The (b) and (c) files are recorded in `tests/impact.ts` `SHARED_STATE` (a new list,
not `KNOWN_FLAKES`: a failure there is real), with what they change and where it's put back; the runner's
self-check fails if one names a spec that isn't there.

| File | afterAll or serial | What's shared | Outcome | Change |
|---|---|---|---|---|
| `pwa-update/app_name.spec.ts` | afterAll | the :4173 preview server (pwa-update, PWA_UPDATE=1 only) | a | none |
| `pwa-update/update_prompt.spec.ts` | afterAll | [TEST-TEMP] people (staff codes); [TEST-TEMP] tasks; the :4173 preview server (pwa-update, PWA_UPDATE=1 only) | a | none |
| `regression/brewery/task-board-hide-shifts.spec.ts` | afterAll | Hide shifts in brewer1's and the Taproom tablet's board settings | **b**: resetBoardSettingsAroundEach() | none (already in place) |
| `regression/brewery/task-board-multi-assignee.spec.ts` | afterAll | [TEST-TEMP] people (staff codes); [TEST-TEMP] tasks | a | none |
| `regression/d58/follow-ups.spec.ts` | afterAll | [TEST-TEMP] people (staff codes); [TEST-TEMP] board entries | a | none |
| `regression/d58/managers.spec.ts` | afterAll | [TEST-TEMP] people (staff codes) | a | none |
| `regression/d58/settings.spec.ts` | afterAll | the personas' board settings (brewer1, bartender1, owner, breweryMgr, both tablets) | **b**: resetBoardSettingsAroundEach(), and afterAll | none (already in place) |
| `regression/devices/brewhouse_show_planned.spec.ts` | afterAll | [TEST-TEMP] devices | a | none |
| `regression/ingredients/brewer.spec.ts` | afterAll | [TEST-TEMP] ingredients, lots, orders; the persona's packs/total toggle (set in beforeEach) | a | none |
| `regression/ingredients/contracts.spec.ts` | afterAll | [TEST-TEMP] ingredients, lots, orders; the persona's packs/total toggle (set in beforeEach) | a | none |
| `regression/ingredients/d62-dev-fixes-4.spec.ts` | afterAll | [TEST-TEMP] ingredients, lots, orders | a | none |
| `regression/ingredients/d62-fix-cycle-1.spec.ts` | afterAll | [TEST-TEMP] ingredients, lots, orders | a | none |
| `regression/ingredients/d62-fix-cycle-2.spec.ts` | afterAll | [TEST-TEMP] ingredients, lots, orders | a | none |
| `regression/ingredients/d63-stop-1.spec.ts` | afterAll | [TEST-TEMP] ingredients, lots, orders; the persona's packs/total toggle (set in beforeEach) | a | none |
| `regression/ingredients/d63-stop-2.spec.ts` | afterAll | [TEST-TEMP] ingredients, lots, orders; the persona's packs/total toggle (set in beforeEach); Hide used-up (set in beforeEach) | a | none |
| `regression/ingredients/d64-stop2.spec.ts` | afterAll | [TEST-TEMP] strain types, brinks | a | none |
| `regression/ingredients/d64.spec.ts` | afterAll | [TEST-TEMP] ingredients, lots, orders; the persona's packs/total toggle (set in beforeEach); [TEST-TEMP] strain types, brinks | a | none |
| `regression/ingredients/d65-fix-1.spec.ts` | afterAll | [TEST-TEMP] ingredients, lots, orders; the persona's packs/total toggle (set in beforeEach) | a | none |
| `regression/ingredients/d65-fix-2.spec.ts` | afterAll | [TEST-TEMP] ingredients, lots, orders; the persona's packs/total toggle (set in beforeEach) | a | none |
| `regression/ingredients/d65-fix-3.spec.ts` | afterAll | [TEST-TEMP] ingredients, lots, orders; the persona's packs/total toggle (set in beforeEach) | a | none |
| `regression/ingredients/d65-fix-4.spec.ts` | afterAll | [TEST-TEMP] ingredients, lots, orders; the persona's packs/total toggle (set in beforeEach) | a | none |
| `regression/ingredients/d65-stop-0.spec.ts` | afterAll | [TEST-TEMP] ingredients, lots, orders | a | none |
| `regression/ingredients/d65-stop2.spec.ts` | afterAll | [TEST-TEMP] ingredients, lots, orders; the persona's packs/total toggle (set in beforeEach) | a | none |
| `regression/ingredients/d65.spec.ts` | afterAll | [TEST-TEMP] ingredients, lots, orders | a | none |
| `regression/ingredients/d68-stop-0.spec.ts` | afterAll | [TEST-TEMP] ingredients, lots, orders | a | none |
| `regression/ingredients/dev-qa-fixes.spec.ts` | afterAll | [TEST-TEMP] ingredients, lots, orders | a | none |
| `regression/ingredients/helpers.ts` | helper | defines clean-up the specs call | — (not a spec) | none |
| `regression/ingredients/hops-edges.spec.ts` | afterAll | [TEST-TEMP] ingredients, lots, orders; the persona's packs/total toggle (set in beforeEach) | a | none |
| `regression/ingredients/hops.spec.ts` | afterAll | [TEST-TEMP] ingredients, lots, orders; the persona's packs/total toggle (set in beforeEach) | a | none |
| `regression/ingredients/lots.spec.ts` | afterAll | [TEST-TEMP] ingredients, lots, orders; the persona's packs/total toggle (set in beforeEach) | a | none |
| `regression/ingredients/manager.spec.ts` | afterAll | [TEST-TEMP] ingredients, lots, orders; the persona's packs/total toggle (set in beforeEach) | a | none |
| `regression/ingredients/orders.spec.ts` | afterAll | [TEST-TEMP] ingredients, lots, orders; the persona's packs/total toggle (set in beforeEach) | a | none |
| `regression/ingredients/owner.spec.ts` | afterAll | [TEST-TEMP] ingredients, lots, orders | a | none |
| `regression/ingredients/phone.spec.ts` | afterAll | [TEST-TEMP] ingredients, lots, orders; the persona's packs/total toggle (set in beforeEach) | a | none |
| `regression/ingredients/qa-fixes.spec.ts` | afterAll | [TEST-TEMP] ingredients, lots, orders; the persona's packs/total toggle (set in beforeEach) | a | none |
| `regression/ingredients/reorder-totals.spec.ts` | afterAll | [TEST-TEMP] ingredients, lots, orders; the persona's packs/total toggle (set in beforeEach) | a | none |
| `regression/ingredients/slow.spec.ts` | afterAll | [TEST-TEMP] ingredients, lots, orders; the persona's packs/total toggle (set in beforeEach) | a | none |
| `regression/owners/negatives.spec.ts` | afterAll | [TEST-TEMP] people (staff codes) | a | none |
| `regression/owners/owner.spec.ts` | afterAll | O2 puts office1 in Owners (other owners files assert office1 isn't) | **b**: the O2 group's afterEach (was afterAll, D70 Stop 3) | O2's restore moved from afterAll to afterEach |
| `regression/owners/owners-asst.spec.ts` | afterAll | watched personas' notification prefs (beforeAll saves, afterAll restores; symmetric per worker); [TEST-TEMP] Owners tasks, ideas | a | none |
| `regression/production/d49-pencilled.spec.ts` | afterAll | [TEST-TEMP] batches, templates, tanks | a | none |
| `regression/production/d50-brewhouse-device.spec.ts` | afterAll | [TEST-TEMP] batches, templates, tanks; [TEST-TEMP] people (staff codes) | a | none |
| `regression/production/d50-brewhouse-touch.spec.ts` | afterAll | [TEST-TEMP] batches, templates, tanks; [TEST-TEMP] people (staff codes) | a | none |
| `regression/production/d50-fix1.spec.ts` | afterAll | [TEST-TEMP] batches, templates, tanks; [TEST-TEMP] people (staff codes) | a | none |
| `regression/production/d50-links.spec.ts` | afterAll | [TEST-TEMP] batches, templates, tanks; [TEST-TEMP] templates | a | none |
| `regression/production/d56-template-save.spec.ts` | afterAll | [TEST-TEMP] templates | a | none |
| `regression/production/d56.ts` | helper | defines clean-up the specs call | — (not a spec) | none |
| `regression/production/flags-cips.spec.ts` | afterAll | CIPs the tests add to seed tanks (deleted) | a | none |
| `regression/production/followups-4650.spec.ts` | afterAll | [TEST-TEMP] tanks; [TEST-TEMP] templates | a | none |
| `regression/production/gantt-outages.spec.ts` | afterAll | [TEST-TEMP] batches, templates, tanks | a | none |
| `regression/production/lists.spec.ts` | afterAll | [TEST-TEMP] templates; [TEST-TEMP] step types, phases | a | none |
| `regression/production/out-of-service.spec.ts` | afterAll | [TEST-TEMP] tanks | a | none |
| `regression/production/pre-brew.spec.ts` | afterAll | [TEST-TEMP] batches, templates, tanks | a | none |
| `regression/production/qa-fixes.spec.ts` | afterAll | [TEST-TEMP] tanks; [TEST-TEMP] templates | a | none |
| `regression/production/schedule.ts` | helper | defines clean-up the specs call | — (not a spec) | none |
| `regression/production/steps.spec.ts` | afterAll | [TEST-TEMP] batches, templates, tanks | a | none |
| `regression/production/tanks.spec.ts` | afterAll | [TEST-TEMP] batches, templates, tanks; [TEST-TEMP] tanks | a | none |
| `regression/production/templates.spec.ts` | afterAll | [TEST-TEMP] templates | a | none |
| `regression/production/test-results.spec.ts` | afterAll | [TEST-TEMP] batches, templates, tanks; [TEST-TEMP] people (staff codes) | a | none |
| `regression/recipes/brands-settings.spec.ts` | afterAll | the IBU equation (Brewery settings), Ale's knockout, [SEED] brand attenuation and knockout | **b**: afterEach runs the restores each test registers before its change | none (already in place) |
| `regression/recipes/editor.spec.ts` | afterAll | [TEST-TEMP] recipes | a | none |
| `regression/recipes/list.spec.ts` | afterAll | [TEST-TEMP] recipes | a | none |
| `regression/recipes/refusals.spec.ts` | afterAll | [TEST-TEMP] recipes | a | none |
| `regression/recipes/slow-network.spec.ts` | afterAll | [TEST-TEMP] recipes | a | none |
| `regression/recipes/stop7.spec.ts` | afterAll | [TEST-TEMP] ingredients, lots, orders; [TEST-TEMP] recipes | a | none |
| `regression/recipes/stop8.spec.ts` | afterAll | [TEST-TEMP] recipes | a | none |
| `regression/recipes/stop9.spec.ts` | afterAll | [TEST-TEMP] recipes | a | none |
| `regression/recipes/two-people.spec.ts` | afterAll | [TEST-TEMP] recipes | a | none |
| `regression/recipes/versions.spec.ts` | afterAll | [TEST-TEMP] recipes | a | none |
| `regression/scheduler/calendar_feed_rotation.spec.ts` | afterAll | [TEST-TEMP] people (staff codes); a [TEST-TEMP] person (deactivated) | a | none |
| `regression/scheduler/view_schedule_default.spec.ts` | afterAll | [TEST-TEMP] shifts, events | a | none |
| `regression/taproom/beer-board-device.spec.ts` | afterAll | [TEST-TEMP] people (staff codes); [TEST-TEMP] board entries | a | none |
| `regression/taproom/beer-board-replace.spec.ts` | serial | Import → Replace clears the whole Buy-a-Beer board | **c**: serial; each test snapshots the board in beforeEach and replaces it back in afterEach | none (already in place) |
| `regression/tasks/task-board-d64-harvest.spec.ts` | afterAll | [TEST-TEMP] people (staff codes) | a | none |
| `regression/tasks/task-board-linked.spec.ts` | afterAll | brewer1's Show planned batches | **b**: afterEach puts it back on | none (already in place) |
| `regression/tasks/task-board-tablets.spec.ts` | afterAll | [TEST-TEMP] people (staff codes); [TEST-TEMP] tasks | a | none |
| `regression/ui/layout.spec.ts` | afterAll | a [TEST-TEMP] category | a | none |
| `regression/ui/position-menu.spec.ts` | serial | the owner's color mode | **c**: serial; afterAll sets it back to light | none (already in place) |
| `regression/ui/schedule.spec.ts` | serial | S160–S161 Move mode: the roster order | **c**: serial group; beforeAll saves the order, afterAll puts it back | none (already in place) |
| `regression/ui/task-board-ui.spec.ts` | serial | the Daily card's ticks today and yesterday; breweryMgr's color mode | **c**: serial group; afterEach and afterAll put them back | none (already in place) |
| `regression/ui/theme.spec.ts` | serial | the owner's, a [TEST-TEMP] person's and the brewhouse tablet's color mode | **c**: serial; beforeEach and afterAll set light | none (already in place) |
| `regression/ingredients/d63-stop-3.spec.ts` | (neither; a known case) | the one Brewery settings row | **b**: beforeEach and afterEach save the starting values | none (already in place) |


---

## Fixed waits, pixel positions, drag pauses, page.clock (Stop 4, spec §3.4, §3.5)

**Count:** `grep -rn waitForTimeout rockcut-ui/tests`: **34 before** (19 files, as the plan listed), **0 after**.
No pause was kept: even the long-press holds wait for the app's own signal (the Gantt lifts the armed
element; dnd-kit sets `aria-pressed`), and the app constants they stand in for are named in comments.
The `pwa-update` edits (page.clock in S173, S177 ×2, S189) are in the working tree, not committed: the
lead runs `pwa-update` (`PWA_UPDATE=1`).

**Change log** (every fixed wait, drag pause and pixel position; file:line as before the change):

| Where | Before | After |
|---|---|---|
| `production/device.ts:61` `longPress` | `waitForTimeout(650)` hold | Held until the Gantt arms the drag: the dot is lifted (`opacity: 0.9`, GanttGrid `lifted`). The app's `LONG_PRESS_MS` (450, `Gantt/useTimelineDrag.ts`) is named in the comment; not imported (the e2e tsconfig doesn't include `src`, and the module imports React). |
| `production/device.ts:76` `touchDragBy` | `waitForTimeout(650)` hold | Same: held until armed. |
| `production/device.ts:79` `touchDragBy` | `waitForTimeout(100)` before letting go | `expect.poll` until the lifted element's transform shows the snapped days (`liftedX`). |
| `production/schedule.ts:261` `dragBy` | `waitForTimeout(100)` before letting go | `expect.poll` on `liftedX(el)` / px = the days (new `liftedX` helper: the `translate(snap(dx) × dayPx)` the Gantt draws). |
| `production/schedule.ts:308` `followToLane` | `waitForTimeout(40)` per step, up to 200 | `nextScroll`: waits for the grid's next auto-scroll frame (scrollTop/Left change, at most 1 s), then looks at the lane again. `dragToLane`'s `tick` (page.clock) path unchanged. |
| `production/d47-qa-fixes.spec.ts:47` | `waitForTimeout(300)` after typing a date | `expect(input).toHaveValue(target)` (every keystroke in), `painted`, then no prompt and no move request. |
| `production/d47-qa-fixes.spec.ts:246` | `waitForTimeout(300)` after a drag back to its start | The drag hint is gone, `painted`, then nothing opened. |
| `production/d47-qa-fixes.spec.ts:290` | `waitForTimeout(200)` after the 61 s refetch | The refetched tank's row (`gantt-lane-<id>`) is in the grid behind the open menu. |
| `production/batches.spec.ts:251` | `waitForTimeout(300)` after a double-click on Apply | `painted`. |
| `production/tanks.spec.ts:132` | `waitForTimeout(150)` before the drop | dnd-kit has made room: the top row's sortable wrapper is shifted down (`translateY > 0`) before `mouse.up`. (First try waited for the DOM order, which dnd-kit changes only on the drop: failed 3/3, fixed.) |
| `production/d48-fix-cycle-1.spec.ts:90` | `waitForTimeout(600)` for `CLICK_THROUGH_MS` (500) to pass | The bar is clicked more than `CLICK_THROUGH_PX` (6) from where Close was pressed, so the guard can't apply; asserted. |
| `production/d56-gantt.spec.ts:102` | `waitForTimeout(7000)` | `page.clock.install()` before `openGantt`, `fastForward(7_000)`. |
| `production/d49-undo-retry.spec.ts:70` | `waitForTimeout(7_000)` | Same. |
| `ingredients/d63-stop-2.spec.ts:159` touch | `waitForTimeout(400)` hold | Held until dnd-kit picks it up (`aria-pressed="true"` on the list's own handle; TouchSensor delay 250 ms in `SortableLists.tsx`). |
| `ingredients/d63-stop-2.spec.ts:161` touch | `waitForTimeout(100)` before letting go | `expect.poll` until `onto` is shifted down to make room (`shiftedBy`, its sortable wrapper's `translateY`). |
| `ingredients/d63-stop-2.spec.ts:224, 226` keyboard | `waitForTimeout(100)`, `(250)` | Picked up (`aria-pressed` on the list's own handle: `.first()`, as the drag overlay draws a second one), then `a` shifted down to make room, then Space. (First tries: strict mode on the overlay's handle, then the DOM order: failed 3/3 each, fixed.) |
| `ingredients/d63-stop-2.spec.ts:490` | 4 s of sampling every 50 ms | A MutationObserver records every order shown from that point; the test waits for both held saves' answers (`answers` = 2) and `painted`, then reads the record. |
| `ingredients/d62-fix-cycle-2.spec.ts:40` | `waitForTimeout(600)` | The new list's option is visible, then the menu is still open (`aria-expanded`, listbox visible). |
| `ingredients/d64.spec.ts:63` `refusedBeforeSending` | `waitForTimeout(300)` | The browser's `invalid` event on the empty required field (FormDialog is a `<form>`): the submit was stopped. |
| `ingredients/d65.spec.ts:222` | `waitForTimeout(500)` | The `/api/ingredients` answer and `painted`: the moment "No products" would show. |
| `recipes/stop7.spec.ts:660, 663` | `waitForTimeout(6_000)`, `(5_000)` | `page.clock.install()` before the reload; `fastForward(6_000)`, `(5_000)` (each removal's own 10 s Undo). |
| `recipes/stop9.spec.ts:105` | a loop with `waitForTimeout(100)` | `expect.poll` releasing the held saves until 3 are sent. |
| `tasks/task-board-d56.spec.ts:69` | `waitForTimeout(300)` before `loads.me` is 0 | No pause: a read here would also make the later `loads.me` of 1 fail. |
| `tasks/task-board-d56.spec.ts:83` | `waitForTimeout(500)` after the failed /api/me | The 500 answer (`waitForResponse`), then one MessageChannel task (after React's render; page.clock is installed, so no frames). |
| `ideas/list-drag.spec.ts:65` | `waitForTimeout(500)` | `painted`, then the server order. |
| `ideas/boards-scenarios.spec.ts:598` | `waitForTimeout(800)` | The menu is gone (`idea-list-menu-items-<id>` count 0), then the input is still focused. |
| `ui/theme.spec.ts:146` | `waitForTimeout(800)` | The message is visible first, then Escape and a click. |
| `devices/stray_401.spec.ts` gap 2 | real time: 2 × `expect.poll`/`waitForResponse` up to 25 s, `setTimeout(90_000)` | `page.clock.install()`, `fastForward(10_000)` for each recheck; default timeout. |
| `pwa-update/update_prompt.spec.ts:88` S173 | `waitForTimeout(12_000)` | `page.clock.install()` before `openOnA`; `fastForward(12_000)` (past `TABLET_RELOAD_DELAY_MS`). |
| `pwa-update/update_prompt.spec.ts:134` S177 | `waitForTimeout(15_000)`; then a 45 s poll | `fastForward(15_000)`; after Escape `fastForward(30_000)` (`TABLET_RECHECK_MS`), then a 15 s poll. |
| `pwa-update/update_prompt.spec.ts:164` S177 acting | `waitForTimeout(15_000)`; then a 45 s poll | Same. |
| `pwa-update/update_prompt.spec.ts:189, 196` S189 | `waitForTimeout(5_000)`, `(3_000)` | `page.clock.install()` before `goto`; `fastForward(5_000)`, `(3_000)` (the page's reload fallback timer). |
| **Pixel** `settingsMenu.ts:44` | `page.mouse.click(2, 2)` | `settings-menu-backdrop` (new `data-testid`) clicked at its own (2, 2). |
| **Pixel** `ui/theme.spec.ts:148` | `page.mouse.click(5, 400)` | `getByRole('main').click({ position: { x: 4, y: 4 } })`: the page's own margin. |
| **Pixel** `brewery/task-board-d52.spec.ts:70` | `page.mouse.move(0, 0)` | `getByRole('main').hover({ position: { x: 4, y: 4 } })`. |
| **Pixel** `brewery/task-board-phone.spec.ts:343` | `page.mouse.click(180, 40)` | `task-menu-backdrop` (new `data-testid`) clicked 40 px down its middle. |

New test helper: `tests/regression/settle.ts` `painted(page)` (two animation frames): for "nothing happened" checks after an event, once React has rendered.

**`data-testid`s added (product code, no behavior change):** `settings-menu-backdrop` (`components/SettingsMenu.tsx`, the Menu's `slotProps.backdrop`), `task-menu-backdrop` (`pages/tasks/TaskMenu.tsx`, the phone sheet Drawer's `slotProps.backdrop`).

**App races:** none found. Three of my own first signals were wrong and failed 3/3 (`tanks`: DOM order
during a dnd-kit drag; `d63-stop-2`: the drag overlay's second handle, then DOM order); each was fixed
and rerun 3/3.

**`beer-board-device` S9** (the Stop 3 note): recorded in `impact.ts` `SHARED_STATE` with outcome
`expires`: the wrong code counts toward the Taproom tablet's lockout (5 in 10 minutes,
`StaffCodes.RateLimiter`, in the API's memory, no reset API), and a retry adds one. Not fixed.

**`--repeat-each=3` through `pnpm e2e`** (file groups under ~10 min; setup counts 1 per run):

| Group | Files | Result | Wall min |
|---|---|---|---|
| P1 | production: batches, d48-fix-cycle-1, d48-fix-cycle-2 | 73/73 | 5.7 |
| P2 | production: d47-qa-fixes, d48-batch-changes, d49-pencilled, d49-undo-retry | 73/73 | 5.7 |
| P3 | production: d48-split-select, d50-brewhouse-device, d50-brewhouse-touch, d50-fix1, d48-fix-cycle-4 | 88/88 | 7.3 |
| P4 | production: d56-gantt, flags-cips, pre-brew, steps, tanks | 91 passed, 3 failed (tanks P2, my signal) | 9.1 |
| T | production: tanks (after the fix) | 19/19 | 2.0 |
| C | stray_401, theme, list-drag, stop9, d58/settings (settingsMenu.ts) | 115/115 | 5.1 |
| B | task-board-phone, task-board-d52, task-board-d56 | 100/100 | 9.1 |
| I1 | ingredients: d63-stop-2, d62-fix-cycle-2 | 67 passed, 6 failed (strict mode); then 67/6 again (DOM order) | 6.2, 6.8 |
| I1 | after the second fix | 73/73 | 6.4 |
| I2 | ingredients: d64, d65 | 52/52 | 5.3 |
| R7 | recipes: stop7 | 79/79 | 11.5 |
| IB | ideas: boards-scenarios | 109/109 | 7.0 |

0 flaky in every group.

**Per-file times** (seconds; before = one pass on `8d4b41d` in a temporary worktree, the same file
filter; after = the 3-repeat total ÷ 3). The gains are where `page.clock` replaced real waiting; the drag
helpers cost nothing measurable.

| File | Before | After | Result |
|---|---|---|---|
| `production/batches.spec.ts` | 79.1 | 78.1 | all passed |
| `production/d48-fix-cycle-1.spec.ts` | 20.6 | 19.8 | all passed |
| `production/d48-fix-cycle-2.spec.ts` | 13.8 | 14.0 | all passed |
| `production/d47-qa-fixes.spec.ts` | 40.3 | 40.0 | all passed |
| `production/d48-batch-changes.spec.ts` | 34.6 | 34.0 | all passed |
| `production/d49-pencilled.spec.ts` | 30.7 | 30.5 | all passed |
| `production/d49-undo-retry.spec.ts` | 14.4 | 7.3 | all passed |
| `production/d48-fix-cycle-4.spec.ts` | 17.1 | 16.5 | all passed |
| `production/d48-split-select.spec.ts` | 41.8 | 41.4 | all passed |
| `production/d50-brewhouse-device.spec.ts` | 55.6 | 54.5 | all passed |
| `production/d50-brewhouse-touch.spec.ts` | 13.6 | 13.7 | all passed |
| `production/d50-fix1.spec.ts` | 11.3 | 11.0 | all passed |
| `production/d56-gantt.spec.ts` | 29.8 | 22.4 | all passed |
| `production/flags-cips.spec.ts` | 25.8 | 25.5 | all passed |
| `production/pre-brew.spec.ts` | 60.3 | 60.0 | all passed |
| `production/steps.spec.ts` | 31.3 | 30.9 | all passed |
| `d58/settings.spec.ts` | 57.5 | 57.3 | all passed |
| `devices/stray_401.spec.ts` | 93.8 | 72.8 | all passed |
| `ideas/list-drag.spec.ts` | 13.6 | 13.9 | all passed |
| `recipes/stop9.spec.ts` | 20.1 | 20.2 | all passed |
| `ui/theme.spec.ts` | 47.0 | 51.2 | all passed |
| `brewery/task-board-d52.spec.ts` | 28.3 | 28.4 | all passed |
| `brewery/task-board-phone.spec.ts` | 131.5 | 132.8 | all passed |
| `tasks/task-board-d56.spec.ts` | 19.0 | 18.1 | all passed |
| `production/tanks.spec.ts` | 32.8 | 36.4 | all passed (rerun after the fix) |
| `ingredients/d62-fix-cycle-2.spec.ts` | 31.4 | 30.1 | all passed |
| `ingredients/d63-stop-2.spec.ts` | 85.9 | 85.8 | all passed (after two fixes) |
| `recipes/stop7.spec.ts` | 239.9 | 226.1 | all passed |
| `ingredients/d64.spec.ts`, `d65.spec.ts` | — | 36.9, 64.0 | all passed (no clock or drag change, not timed before) |
| `ideas/boards-scenarios.spec.ts` | — | 137.8 | all passed (not timed before) |


---

## Implementation Details

### What Was Built

- **Stop 1:** `pnpm e2e` (`rockcut-ui/scripts/e2e.mjs`), the stage runner (spec §3.1); config comments
  pointing at its stage list; this Runs table.
- **Stop 1 follow-up:** stage 1 runs as two lanes at the same time (`production` alone with 1 worker;
  the rest with the run's workers minus 1, min 1); every stage and each stage-1 lane gets its own
  `--output=e2e-results/<ts>/stage-<n>[<lane>]/` (a runner `--output <dir>` becomes the parent:
  `<dir>/stage-<n>[<lane>]/`), so no stage's start clears another's traces and screenshots. The run's
  files go to `rockcut-ui/e2e-results/<ts>/` (gitignored), which Playwright never clears. Tests cut off
  by Ctrl-C count as not run.
- **Stop 2:** `rockcut-ui/tests/impact.ts` (8 couplings, 15 areas, 30 `SHARED` and 16 `NO_TESTS`
  globs, a glob self-check), `scripts/e2e-select.mjs` (the selection, plan steps 1–7; smoke is a
  marked hook for Stop 6), `pnpm e2e --changed [range]` and `--dry-run`; config comments now point to
  `impact.ts`; RUNNING.md section on `--changed` and adding an entry after a miss.
- **Stop 2 follow-up (Matt's decisions):** area files in `lib`, components and hooks listed by name
  under their areas (18 + 6 + 2), with an import self-check; `KNOWN_FLAKES` (18 entries) and the
  summary's `known flake: <depends on>`; the D64 ingredients → production coupling kept whole, its cost
  in its `why`.
- **Stop 3:** `retries` 1 on DEV only (`E2E_RETRIES` for local checks); the `afterAll`/serial check of 81
  files (68 a, 6 b, 5 c, 0 d), O2's restore in `afterEach`, `impact.ts` `SHARED_STATE` with a self-check;
  RUNNING.md on retries.
- **Stop 4:** every `waitForTimeout` (34) replaced with the app's signal or `page.clock`; the drag helpers
  wait for the Gantt's lifted transform, the grid's scroll frame and dnd-kit's state; 4 pixel positions
  replaced; `settle.ts` `painted()`; two backdrop `data-testid`s; S9 in `SHARED_STATE`.

### Files Created

| File | Purpose |
|------|---------|
| `rockcut-ui/scripts/e2e.mjs` | The stage runner |
| `rockcut-ui/tests/impact.ts` | Recorded test knowledge (Stop 2) |
| `rockcut-ui/scripts/e2e-select.mjs` | `--changed` selection (Stop 2) |

### Files Modified

| File | Changes |
|------|---------|
| `rockcut-ui/package.json` | `"e2e": "node scripts/e2e.mjs"` |
| `rockcut-ui/playwright.config.ts` | Comments only: each project names its runner stage; the D37 comment moved to `board-replace` |
| `rockcut-ui/.gitignore` | `e2e-results/` (follow-up) |
| `rockcut-ui/tests/RUNNING.md` | `pnpm e2e --changed`, `--dry-run`, adding an entry after a miss (Stop 2) |

---

## Testing

(Stub.)

---

## Deviations from Spec

- **Stop 1:** stage 0 (`setup`) runs unfiltered (it keeps only `--config`/`--tsconfig`): a file or grep
  filter would otherwise skip the token mint. This matches today, where Playwright runs a dependency in
  full whatever the filter.
- **Stop 1:** no `.gitignore` line added: `rockcut-ui/.gitignore` already ignores `test-results/`
  (checked with `git check-ignore`). Superseded by the follow-up.
- **Stop 1 follow-up:** results in `rockcut-ui/e2e-results/<ts>/`, not the spec's
  `test-results/e2e-<timestamp>/` (each Playwright run clears `test-results/`); `e2e-results/` added
  to `.gitignore`.
- **Stop 2:** `NO_TESTS` is checked before `SHARED` (the plan has `SHARED` first), so a Vitest file in
  `src/lib` or a Markdown file doesn't send a change to the full suite.
- **Stop 2:** `--changed` refuses a file filter or `--grep` (the selection is the filter).
- **Stop 2:** couplings fire for a project selected whole or for a spec that **changed**; a spec only
  added by an entry (e.g. `d63-stop-3` from a recipes change) doesn't set off its project's couplings.
- **Stop 4:** the long-press holds aren't kept as pauses (the brief expected `longPress` to stay): they
  wait for the app's own armed state instead (the Gantt's lifted element, dnd-kit's `aria-pressed`), so
  `grep waitForTimeout` finds nothing; `LONG_PRESS_MS` and the TouchSensor delay are named in comments,
  not imported (the e2e tsconfig doesn't include `src`).

---

## Follow-Up Items

- [ ] Stop 4: `pwa-update/update_prompt.spec.ts` (page.clock in S173, S177 ×2, S189) is uncommitted until
  the lead's `PWA_UPDATE=1` run passes. S189's "no loop" check now uses `fastForward(5_000)`: a reload
  loop driven by a service-worker event rather than a page timer would need real time again.
- [ ] Stop 4: remove the before-timing worktree when the lead says (`git worktree remove --force /private/tmp/claude-501/-Users-mgheiser-src-rockcut/f76b63d8-81b4-46a3-986e-ae7f6cc78240/scratchpad/before`;
  detached at `8d4b41d`, `node_modules`/`.playwright-auth`/`.env.test.local` symlinked).
- [ ] `pwwatch.sh` (local, `~/.config/herdr/`) updated by the lead for the runner's markers (Stop 1, G7).
- [x] Stop 2: known flakes recorded in `impact.ts` `KNOWN_FLAKES` (Matt, 2026-12-03); `src/lib` split
  into shared and area files (Matt, 2026-12-03; spec decision 2 changed).

---

## Notes

(Stub.)
