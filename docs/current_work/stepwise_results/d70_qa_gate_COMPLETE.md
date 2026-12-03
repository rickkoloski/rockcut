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

---

## Follow-Up Items

- [ ] `pwwatch.sh` (local, `~/.config/herdr/`) updated by the lead for the runner's markers (Stop 1, G7).
- [x] Stop 2: known flakes recorded in `impact.ts` `KNOWN_FLAKES` (Matt, 2026-12-03); `src/lib` split
  into shared and area files (Matt, 2026-12-03; spec decision 2 changed).

---

## Notes

(Stub.)
