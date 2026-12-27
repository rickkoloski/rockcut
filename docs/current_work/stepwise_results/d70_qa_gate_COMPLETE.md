# D70: QA gate, Phase 1 — Complete

**Spec:** `specs/d70_qa_gate_phase1_spec.md`
**Plan:** `planning/d70_qa_gate_phase1_plan.md`
**Completed:** 2026-12-06, **COMPLETE**. Stop 1 2026-12-02/03, Stops 2–8 2026-12-03, Stop 9 (local gate, local QA, DEV gate) 2026-12-04/06. Merged to `develop` as PR #103 (`ee41456`), not on prod. S73 carried to D71 (Matt). Record filled by the lead 2026-12-09 (Rick's check-in, conv 80 msg 122156).
**Last code commit → ready:** `ed023d0` 2026-12-06 10:13 → DEV gate passed and merged 11:59 = **1 h 46 min** (the figure D70 set out to shorten was ~6 h).

---

## Summary

D70 made the Playwright gate a runner instead of a string of hand-run projects, and made what we learn
about the tests a file instead of memory:

- **`pnpm e2e`** (`scripts/e2e.mjs`): the projects in stages, stage 1 in two lanes, per-stage output that
  survives the run, `summary.md`, Ctrl-C and crash handling, and **no "not run" tests** (D68's gates had 381
  and 614).
- **`--changed`** from `tests/impact.ts`: areas, couplings, `KNOWN_FLAKES`, `SHARED_STATE`, and self-checks
  that refuse a bad glob or a stale entry; misses are counted in the Runs table.
- **`@smoke`** (44 tests) added to every `--changed` run.
- **Retries on DEV only**; every fixed wait (34) and pixel position replaced by the app's own signal or
  `page.clock`; no literal P-/X-numbers (59 assertions in 18 specs).
- **`SELECTOR_LOG.md`** and `eslint-plugin-playwright` on `tests/**`.
- **The gate order** local → local QA → DEV, with DEV scaled up for the run
  (`three_environment_workflow.md` §3–4).

Results: the full local run stayed within 5 % of the old chained run (73.8 against 70.7 min) while running
more in parallel; the 4-worker `production` probe had no batch-number failures (Rick's 11-29 probe: ~22);
DEV run time fell from 83.2 to 49.7–65.3 min once scaled. One DEV exception, S73, went to D71, which fixed
it.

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
| 2026-12-03 20:34–21:08 | local | ae5c748 + Stop 5 (uncommitted) | 1 (project's own) | S1 once, then S1–S4 at `--repeat-each=3` (touched specs) | 392 | 0 | 0 | 0 | 34 | 0 | — | Stop 5: S1 31/31; 3×: S1 91, S2 91, S3 103, S4 76 (each total includes setup). |
| 2026-12-03 21:08 | local | ae5c748 + Stop 5 + shifter (temporary) | 1 | collision check, new specs, `E2E_SHIFT=1` (9 files) | 59 | 1 | 0 | 0 | 5.4 | 0 | — | Stop 5: the one failure is P131's global flag count (not a number). |
| 2026-12-03 21:14 | local | ae5c748 + old specs + shifter (temporary) | 1 | collision check, the old specs, same files | 50 | 10 | 0 | 0 | 5.8 | 0 | — | Stop 5: every failure a stale P-/X-number. Files restored (`cmp`). |
| 2026-12-03 21:20–21:30 | local | ae5c748 + Stop 5 (uncommitted) | 1 (projects' own) | U1, U2 once: the rest of `production` + `task-board-multi-assignee` | 122 | 0 | 0 | 0 | 10 | 0 | — | Stop 5: `seedState()` changed under them. |
| 2026-12-03 21:33 | local | 7f3142e + a temporary probe config (deleted) | 4 | `production` alone, without `workers: 1` or `dependencies` (**G10 probe**) | 214 | 4 | 0 | 0 | 8.0 | 0 | — | After a fresh reseed. **No batch-number or seed-schedule failures** (Rick's probe on 2026-11-29: 27 failed, about 22 of them those). The 4 left are D71's or later, as spec §3.6 says: `tanks` P2 reorder (the tank list order), `d48-toolbar` P119 and P121 (the Tanks setting on a shared persona; P121 timed out waiting for a row), and `d56-gantt` S16 (an expanded tank on a shared persona). P131, `d49-task-list`, and P36–P39 passed. Reseeded after. |
| 2026-12-03 21:52 | local | b458087 + tags (uncommitted, committed as 7904077) | default (4) | `pnpm e2e --grep @smoke` (**G4** 1) | 43 | 0 | 0 | 0 | 1.9 | 0 | — | Stop 6: +1 skipped (DEV banner), setup 1. Stages 0.0 / 0.8 (a 0.4, b 0.8) / 0.4 / 0.3 / 0.4. |
| 2026-12-03 21:54 | local | same | default (4) | `pnpm e2e --grep @smoke` (**G4** 2) | 43 | 0 | 0 | 0 | 1.9 | 0 | — | Stop 6: the same; 0 flaky. |
| 2026-12-03 21:58 | local | 7904077 + a made-up spec edit (restored) | default (4) | `pnpm e2e --changed HEAD`: `channel_urls` + smoke | 48 | 0 | 0 | 0 | 1.9 | 0 | — | Stop 6: smoke added as `file:line` through every stage; +1 skipped. |
| 2026-12-03 22:27 | local | bd03f7b | 4 (lanes 1 + 3 in stage 1) | all stages, unfiltered (**final local full run, Stop 9**) | 1168 | 0 | 0 | 0 | 73.8 | 0 | — | After a fresh reseed; ended 23:41, before midnight. **All green**, 1 skipped as before. Stages: 1 23.0 (lane a `production` 23.0, lane b 12.2), 2 18.7, 3 23.3, 4 8.7. +4.4 % against the old chained run's 70.7 (inside 5 %); 1.0 min slower than the 19:05 run, from stage 1. No `timeoff` M5 or color-mode clash. |
| 2026-12-04 00:34–00:44 | local | e0303e5 → 4a27fc4 (runner uncommitted at first) | — | `--dry-run` and refusals only (nothing run) | — | — | — | — | — | 0 | — | Stop 9 fix: `tests/regression/recipes --dry-run` 70 (was 785, gap 10); a typo filter `e2e: no tests match …` exit 1 (gap 12); `--changed <path>` and bad ranges refused by the runner (gap 11); `--changed --dry-run` takes an uncommitted `TanksPage.tsx` edit and an untracked spec (gap 5); `selector-log.mjs` → "no tests" (gap 6); a bad glob stops a plain run, `… matches no file` (gaps 7, 8). |
| 2026-12-04 00:35 / 00:41 | local | runner uncommitted / 4a27fc4, + `const = ;` in `d65-fix-4.spec.ts` (restored) | default | `recipes/list.spec.ts` + the broken spec (QA's gap 1 repro) | 3 | 0 | 0 | 1 | 0.3 | 0 | — | Stop 9 **gap 1**: stage 3 `--list failed, exit 1` with the SyntaxError's `file:line` under Problems; stage 4 still ran; FAIL (exit 1). Was PASS (exit 0). |
| 2026-12-04 00:35 / 00:41 | local | same | default | `tests/regression/ingredients` + `recipes/list.spec.ts` | 3 | 0 | 0 | 264 | 0.3 | 0 | — | Stop 9 **gap 1**: all 264 `ingredients` tests not run (263 recounted without the broken file + its 1); FAIL. |
| 2026-12-04 00:35 / 00:41 | local | same, + a top-level `throw` outside `--list` (restored) | default | QA's gap 2 repro | 3 | 0 | 0 | 1 | 0.3 | 0 | — | Stop 9 **gap 2**: `(stage 3: Playwright exit 1, crashed: …)` and the row note `crashed, exit 1`; FAIL. |
| 2026-12-04 00:36 / 00:42 | local | same / 4a27fc4 | default | `d56-gantt.spec.ts` + `recipes/list.spec.ts`, SIGINT to the process group 8 s into stage 1, three forms (plain, `\| tee`, `\| tee -i`) | 3 | 0 | 0 | 15 | — | 0 | — | Stop 9 **gaps 3, 4**: `summary.md` in all three within 1 s; no later-stage `--list` (4 list files: all, 0, 1a, 1b); `tee` loses the printed summary, `tee -i` keeps it; 0 Playwright processes left. Each run: setup passed, 3 + 2 not run, `interrupted`. |
| 2026-12-04 00:43 | local | 4a27fc4 | default (4) | `pnpm e2e --grep @smoke` | 44 | 0 | 0 | 0 | 1.9 | 0 | — | Stop 9 fix, the brief's smoke run: +1 skipped (DEV banner), setup 1. Stages 0.0 / 0.8 (a 0.4, b 0.8) / 0.4 / 0.3 / 0.4. |
| 2026-12-04 10:52 | DEV | cfa43ba | 2 | all stages, unfiltered (DEV run 1, after a reseed; lead) | 1154 | 6 | 9 | 0 | 83.2 | 0 | — | DEV API at 1 shared CPU, 512 MB. Failed: BB1 `d49-undo-retry:33`, `brands-settings:86`, `brew-log:54`, `:146`, `editor:43`, `:139`. Flaky: `staff-codes:174`, `d64-scenarios:182`, `d65-fix-3:127`, `managers:165`, `brew-log:136`, `:194`, `carry-ins:17`, `editor:106`, `:186`. 500s from DEV at 19:06:20–24Z. Verdicts: "Stop 9 DEV fix cycle 1". Log `~/src/rockcut-d70-runs/dev-full-20261204-1052.log`. |
| 2026-12-04 12:16 | DEV | cfa43ba | 2 | `recipes` + BB1 (run 1's failures, alone; lead) | 72 | 0 | 0 | 0 | 6.9 | 0 | — | Run 1b: all passed, 0 flaky. |
| 2026-12-04 16:05 | DEV | cfa43ba | 2 | all stages, unfiltered (DEV run 2; lead) | 1165 | 1 | 3 | 0 | 49.7 | 0 | — | DEV API scaled to shared-cpu-2x, 2 GB (workflow §4, `e1a808a`): 83.2 → 49.7 min. Failed: `d65-fix-3:127` (an app bug, below). Flaky: `d52:130`, `brands-settings:120` (test races, fixed), `editor:139` (DEV load). |
| 2026-12-04 16:58–17:07 | local | cfa43ba + scratch copies (deleted) | default | `d65-fix-3` gap 2 (desktop grain), scratch copies (7 runs, setup not counted) | 18 | 6 | 0 | 0 | — | 0 | — | DEV fix cycle 1, item 1: CPU ×4 (6 of 6 pass) and a focus probe (4 of 4) on the dev server; against the production build (served by `page.route`): 1 of 4 fail, as on DEV; Enter instrumented: 5 of 6 land in the search box; typing one key at a time keeps only the first character (the app bug). |
| 2026-12-04 17:11–17:18 | local | cfa43ba + d52 / brands-settings fixes (fb15c74, 52d62aa) and scratch copies (deleted) | default | `d52:130` and `brands-settings:120`, scratch copies (19 runs, setup not counted) | 32 | 5 | 0 | 0 | — | 0 | — | DEV fix cycle 1, item 2. d52: API delays and a narrow first viewport don't fail it; the gear 26 px low for 1.5 s after load does (old 2 of 2 fail); new 2 of 2 pass, fails if it never settles (as it should), 5 of 5 unheld. brands-settings: PATCH held 1.5 s, old 2 of 2 fail with "68 · Ale" as on DEV, new 2 of 2 pass, 5 of 5 unheld. |
| 2026-12-04 17:21 | local | 7378b41 | default (4) | `pnpm e2e --grep @smoke` | 44 | 0 | 0 | 0 | 1.9 | 0 | — | DEV fix cycle 1, the brief's smoke run: +1 skipped (DEV banner), setup 1. Stages 0.0 / 0.8 (a 0.4, b 0.8) / 0.4 / 0.3 / 0.4. Type checks pass; lint 3 known errors, 623 warnings; `selector-log --check` 0 unmarked. |
| 2026-12-06 10:00–10:12 | local | 445f122 (old) / 4dedd55, ed023d0 (new) + scratch copies (deleted) | default | `d65-fix-3:127` desktop grain (production build via `page.route`) and the whole file; `d64-scenarios:182` | 64 | 2 | 0 | 0 | — | 0 | — | DEV fix cycle 1, Matt's decisions (6 runs, setup not counted). d65: old 1 of 8 fail on the production build (the listbox, as on DEV); new 16 of 16, and 16 of 16 again counting Enters (4 of 32 picks took a second); the file ×5 on the dev server 40 of 40. d64: a scratch copy sent back to the Gantt fails with "not settled (D70 DEV run 1): the tab went back to the Gantt…" (expected); the real test 3 of 3. |
| 2026-12-06 10:14 | local | ed023d0 | default (4) | `pnpm e2e --grep @smoke` | 44 | 0 | 0 | 0 | 1.9 | 0 | — | The smoke run after Matt's decisions: +1 skipped (DEV banner), setup 1. Stages 0.0 / 0.8 (a 0.4, b 0.8) / 0.4 / 0.3 / 0.4. Type checks pass; lint 3 known errors, 623 warnings; `selector-log --check` 0 unmarked. |
| 2026-12-06 10:18 | DEV | ee049a1 | 2 | all stages, unfiltered (DEV run 3; lead) | 1167 | 1 | 1 | 0 | 65.3 | 0 | — | DEV API shared-cpu-2x, 2 GB. Failed: S73 `task-board-phone:546`, both tries (the move write's wait timed out): **the DEV gate's one exception, carried to D71** (Matt; below). Flaky: `d63-stop-2:394` (known, DEV load). Stages 0.1 / 17.9 (a 17.9, b 16.2) / 18.0 / 22.9 / 6.3. Results `e2e-results/20261206-101847/`. |
| 2026-12-06 11:24 | DEV | ee049a1 | 1 | S73 alone, `--repeat-each=5` (lead) | 0 | 5 | 0 | 0 | 5.6 | 0 | — | Every try fails as in run 3 (Unfinished 36). `e2e-results/20261206-112448/`. |
| 2026-12-06 11:30 | local | ee049a1 | 1 | S73 alone, `--repeat-each=3`, after a local reseed (lead) | 3 | 0 | 0 | 0 | 0.5 | 0 | — | `e2e-results/20261206-113049/`. |
| 2026-12-06 11:31 | DEV | ee049a1 | 1 | S73 alone, `--repeat-each=3`, after a fresh DEV reseed (lead) | 0 | 3 | 0 | 0 | 3.3 | 0 | — | Every try fails; the planned-batch cards are back after the reseed. `e2e-results/20261206-113130/`. |
| 2026-12-06 11:42 | local | ee049a1 + a read-only scratch spec (deleted) | default | `brewery-board`: one scratch test that reads brewer1's board | 1 | 0 | 0 | 0 | — | 0 | — | S73 look (lead): the local board today has Unfinished 6 (4 [SEED], 2 production) and 7 cards on 12/6 (4 [SEED], 3 production); DEV run 3 had Unfinished 36 and 12 on 12/6 (10 before S73's own two). Nothing written. |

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


## No literal batch numbers (Stop 5, spec §3.6)

### The format, and numbering by design

- **API** (`Batches.p_numbers/2`, `batches.ex:71`): computed on every read, never stored. Planned
  batches only, two sequences: **P** for scheduled ones and **X** for pencilled ones (`b.pencilled`).
  Each sequence is ordered by the first Brew day's date, then id, and numbered from 1. `number_label/2`:
  a brewed batch is `#<batch_number>`; a planned one `P2` / `X1`; a split part `P2.1` / `X1.2` / `#40.1`;
  a planned batch with no Brew day is `""` (label `"<brand> "`). The label is `"<brand> <number>"`.
  `/schedule` returns `p_number` (`"P2"` / `"X1"`, `null` once brewed) and `label` per batch.
- **UI:** the label as the API gives it (bars, dialog titles, prompts, snackbars). "Batch numbers
  updated: Enos P2 → P1, …" (`scheduleText.ts:52`) comes from the write's response: `with_renumbering/1`
  compares the numbers before and after inside the write's transaction. A message's own label is the
  page's copy (`BatchDialog` delete) or the response's (`PlanBatchDialog`).
- **By design:** D46 spec §3.5 ("P-numbers: computed, never stored. Planned top-level batches sorted
  by first brew day, then by id") and D49 §3.12b ("X1, X2… by brew date, a separate sequence from
  P-numbers and renumbered the same way"). Global numbering is the product rule, not a bug.

### What the probe's failures really were

No production spec asserts a typed-in `P3` or `X1`. The grep for `[PX]\d+` in expected text finds only
scenario IDs and `[TEST-TEMP]` names (list below). The failing assertions compare page text with a
label the spec **read from the API earlier**, usually `made.plan()`'s return value at the top of the
test. Another worker's batch planned in between shifts the number on the page, so the old label no
longer matches. The fix pattern is the same idea as the brief's, in one helper (`schedule.ts`):

- `said`…`` / `saying`…``: a tagged template. A batch interpolated as `${b}` becomes its label with
  the P- or X-number **loose** (`P\d+`); the brand (the spec's own `[TEST-TEMP]` one), the letter
  (P against X), a part's `.n`, and a brewed `#40` stay exact. Every other value is escaped and exact.
  `said` matches the whole text (`toHaveText`, `toMatch`); `saying` matches anywhere (`toContainText`).
- `renumberings(text)`: parses the "Batch numbers updated" list. That list is written in the same
  transaction as the change, so it's exact even while other batches come and go: the renumbering tests
  (P21, P60) now prove "+1" / "−1" from it, against their own second batch.
- Reading the number from the API "for that batch" at assertion time can't be exact either: the read
  and the page's render are two moments, and another worker can plan between them. So the loose number
  is the comparison, and the exact checks are the relative ones.

### `seedState()` before and after

- **Before** (`schedule.ts:100`): per seed batch (no `[TEST-TEMP]` in the label), the label with a
  trailing ` P\d+(\.\d+)?` stripped, plus the batch id; one line per vessel (`tank`), one per step
  (`due`, `done`). Not compared: the batch's status or pencilled flag. **Not stripped: ` X\d+`**, so the
  seed's pencilled Oktoberfest (`X1`) moving to `X4` failed the guard.
- **After:** strips a trailing ` [PX]\d+(\.\d+)?`; adds one line per batch with its `status` and
  `pencilled`. Compared: id, brand label without the number, status, pencilled, each vessel's tank, each
  step's due and done day. Never a number.

### Changes

59 assertions in 18 spec files, plus `seedState()`. "Loose" below means `said`/`saying` with the batch
interpolated: the brand, the letter (P or X), a part's `.n` and every other word stay exact; only the
digits of a P- or X-number may differ. Paths under `rockcut-ui/tests/regression/production/`.

| file:line | Before | After | Still proves |
|---|---|---|---|
| `schedule.ts:91–127` | — | `labelSource`, `said`, `saying`, `renumberings` | The helpers (above) |
| `schedule.ts:138–152` `seedState()` | label minus ` P\d+`; vessels; steps | label minus ` [PX]\d+`; + status and pencilled per batch | The seed's state, tanks and days never change |
| `batches.spec.ts:77–85` P21 | snack contains `${batch.label} planned.` and every "X Pa → Pb" from two `pNumbers()` reads around the plan | snack loose `${batch} planned. Batch numbers updated: `; the server's list: every entry +1 (P only), the test's own second batch (+30 days, new) named once, after the new number | Planning renumbers later batches by one and names them |
| `batches.spec.ts:90` P21 | bar contains `${batch.label} · 20 bbl` | loose | The bar shows the batch with its P-number |
| `batches.spec.ts:130` P23 | a = b − 1 (one read) | a < b | The first planned keeps the lower number (another batch on that day may come between) |
| `batches.spec.ts:150` P30, `:222` P32 DEV, `:278` P32, `:289` P33 | snack with `${batch.label}` | loose | Same messages |
| `batches.spec.ts:300, 348` P36, P40 | `taken` = any batch with a plain number | a seed one (`seedNumbered`) | The duplicate refusal names its batch (another worker's could be deleted meanwhile) |
| `batches.spec.ts:312` P36 | `Brew day for ${a.label}` | loose | Same |
| `batches.spec.ts:313, 328` P36, P37 | the input = `next_batch_number` read before the test | `suggested()`: the input = the API's value read just before or just after | The suggestion is the API's next number; a non-plain number doesn't change it |
| `batches.spec.ts:373` P54 | flag message `toBe` with `${big.label}` | `toMatch` loose | Same message |
| `batches.spec.ts:386–392` P60 | snack `${doomed.label} deleted.`; every batch's number from two `pNumbers()` reads (−1 if after the doomed one) | snack loose `… deleted. Batch numbers updated: `; the server's list: every entry −1, the test's own later batch named once; that batch still has a P-number | Delete renumbers the later batches by one |
| `d47-qa-fixes.spec.ts:80` M2 | `taken` = any plain-number batch | a seed one | Same |
| `d47-qa-fixes.spec.ts:241, 259` N7 | tooltip contains `b.label` | loose | The tooltip names the batch |
| `d48-batch-changes.spec.ts:53, 75, 90, 138, 174, 203, 225` P65, P67, P68, P70, P74, P83, P84 | snacks with `${b.label}` (P83 also `${after.label}`) | loose | Same messages, brand change included |
| `d48-fix-cycle-1.spec.ts:100` minor 1 | `${pn}.2 · the real number…`, `pn` read after the click | `/^P\d+\.2 · the real number…$/` | A planned part shows a P-number with its `.2` |
| `d48-fix-cycle-1.spec.ts:152–153` | prompt groups contain `a.label`, `c.label` | loose | Each batch is named |
| `d48-fix-cycle-2.spec.ts:66` | `… of ${planned.label} move to …` | loose | Same |
| `d48-fix-cycle-3.spec.ts:182–185` | flag message `toEqual([message])` and the dialog contains it | `stringMatching` anchored, and `saying` | Same message |
| `d48-fix-cycle-5.spec.ts:53, 56, 73` Y1 | `${b.label}`, `p.label`, `${p1.label} and ${p2.label}` | loose | The prompt and snack name the parent and parts |
| `d48-fix-cycle-5.spec.ts:101` Y2 | `p_number` = the one read at the start | `/^P\d+$/` | Still planned with a P-number |
| `d48-split-select.spec.ts:61, 62, 90` P75, P76 | snack/error with `${b.label}` and `${b.label}.1/.2` | loose | Same |
| `d48-split-select.spec.ts:65` P75 | parts' labels = `${b.label}.1`, `.2` | `stringMatching` loose | The parts are `.1` and `.2` of their parent |
| `d48-split-select.spec.ts:152–156` P82 | `pn` and the parts from two reads | parent and parts from one `schedule()` read | Planned parts carry the parent's P-number |
| `d49-clean-not-sanitized.spec.ts:109` | `${b.label} fills …` | loose | Same |
| `d49-pencilled.spec.ts:66, 75, 92, 141, 199, 215` P130–P134 | `${b.label}` etc. (X- and P-labels) | loose (X stays X, P stays P) | Same; P130's "+1 X" check on the server list kept |
| `d49-task-list.spec.ts:91, 96` | `getByText(`${b.label} · Brew day`)` | loose | Shown, then hidden with the toggle |
| `d50-brewhouse-device.spec.ts:150, 215` | board titles contain, snack | loose | Same |
| `d56-gantt.spec.ts:41, 49` S16 | `other.label`; options `[a.label, b.label]` | loose | Same |
| `d64-harvest.spec.ts:284` | `${planned.label} has yeast …` | loose | Same |
| `flags-cips.spec.ts:52`, `gantt-outages.spec.ts:36`, `steps.spec.ts:67`, `tanks.spec.ts:100` | `${b.label}` / `batch.label` | loose (`steps`: `toContainEqual(stringMatching)`) | Same |

Not changed: brewed labels (`#T…`, `#9…`; stable), and API-to-API comparisons from one read (for
example P130's `b.label.endsWith(b.p_number)`). Outside `production`: `tasks/task-board-linked`,
`ingredients/d64*` compare labels too, but their projects run alone (stages 2 and 3), so nothing
renumbers under them.

`impact.ts` `SHARED_STATE` (new outcome `reads`: changes nothing, reads a value other workers change):
`d49-task-list` (b: turns brewer1's Show planned batches off for one test), `batches` P36–P39 (reads
`next_batch_number`), `d49-pencilled` P131 (the Flags chip's global count; see the collision check).

### Checks

- **3× at production's 1 worker** (`pnpm e2e --repeat-each=3`): S1 (batches, d48-fix-cycle-1/2/3/5)
  91/91; S2 (d47-qa-fixes, d48-batch-changes, d49-pencilled, d56-gantt, flags-cips) 91/91; S3
  (d48-split-select, d50-brewhouse-device, steps, tanks) 103/103; S4 (d64-harvest, d49-task-list,
  d49-clean-not-sanitized, gantt-outages) 76/76. 0 failed, 0 flaky.
- **The rest of `production`** (`seedState()` changed under it) and `brewery/task-board-multi-assignee`
  (`brewery-board`, stage 2, uses `Made`; corrected in Stop 6: my Stop 5 reply called it chromium and
  said it plans a batch beside `production`; it doesn't, stage 2 starts after `production`), once:
  34/34 and 88/88.
- **Collision check:** a temporary edit to `schedule.ts` (never committed; `cmp` against the saved
  files after): with `E2E_SHIFT=1`, every `schedule()` read is followed by one more planned and one
  more pencilled `[TEST-TEMP]` batch brewed 250 days ago, so every P- and X-number the spec has just
  read is one higher on the page: the 4-worker race, at 1 worker. Removed with the test's cleanup.
  Files: batches, d48-batch-changes, d48-fix-cycle-1/2/4/5, d47-qa-fixes, d49-pencilled,
  d48-split-select (60 tests).
  - **Old specs + shifter: 10 failed**, all on a stale number: P21 (expected `Altruism P2 → P5`, got
    `P3 → P4`), P36 (`… P2` / `… P4`), P60 (`P2 deleted` / `P3 deleted`), N7 (tooltip P3 / P4), P83
    (`is now … P5` / `P4`), Y1 (P4 / P5), Y2 (`p_number`), P79–P82 (parts' `pn.1`), P131 (`X2 →` /
    `X3 →`), P134 (`X2 is pencilled in` / `X3`).
  - **New specs + shifter: 59 passed, 1 failed:** P131 line 101, the Flags chip's count against the
    API's count of every flag (the shifter's batches add flags between the page's fetch and the read).
    A global count, not a number; recorded in `SHARED_STATE` and left for G10.
  - Afterwards, through the API (a throwaway reader spec, counts and labels only): 0 shifter brands or
    batches. 2 `[TEST-TEMP]` batches and 5 brands remain, all made 19:47–20:15, during the G2 run before
    Stop 5's first run (20:34): two brewed yeast batches (`#89…`, refused by delete) and their brands,
    and recipes/ingredients brands. A reseed clears them.
- **Grep** for `[PX]\d+` in production specs' code (comments, test titles and `describe`s excluded):
  9 hits, all scenario IDs inside `[TEST-TEMP]` template names (`batches:401` and
  `followups-4650:173` 'P109 split', `followups-4650:204` 'P111 partial', `lists:30/43` 'P11/P12
  template', `d49-pencilled:154` 'P133 pre-brew', `templates:158/188/220` 'P15 ramp', 'P16 link',
  'P17 package'). Format checks (`toMatch(/^P\d+$/)`) aren't literals and stay.
- Lint: the 3 known errors. Both typechecks clean. Self-checks pass. `--list` 1,169.

## Smoke (Stop 6, spec §3.2)

44 existing tests tagged `{ tag: '@smoke' }` (no new tests, no copies; 43 run locally, the DEV banner
check is skipped off DEV). Picked from G2's per-test durations (`e2e-results/20261203-190556/`, the
stage JSON): per area, the fastest **passing happy path**, then checked against `impact.ts`: none is in
`KNOWN_FLAKES`, none in a `SHARED_STATE` test (P30 is in `batches.spec.ts`, whose entry is P36–P39 only;
`owner.spec.ts` (O2) and `beer-board-device.spec.ts` (S9) were left out whole), no serial groups. Sum of
G2 seconds: 212.

By area: sign-in and roles 8 (all of `tests/smoke/`), ingredients 5, production 4, recipes and the Brew
Log 4, Scheduler 3, time off 3, beer board 3, tablets 3 (pairing, a paired tablet, a staff-code action),
Brewery board 3, Idea Boards 3, Owners 2, the update prompt's non-PWA part 2, messaging 1.

- **"The non-PWA part of the update prompt":** D45's spec has three items: the prompt (service worker
  only: `pwa-update`, S170–S178, S189), View Schedule's 7-day default (S179–S183), and Hide shifts
  (S184–S188). The prompt itself has no non-PWA happy path in Playwright (its logic has Vitest:
  `src/lib/updatePrompt.test.ts`). Picked S179 and S182; Hide shifts is in `SHARED_STATE`, so left out.
- **Messaging:** one candidate only (`channel_urls` "a normal post"); the other messaging tests are
  refusals.

| Area | spec:line | Title | G2 s | Why |
|---|---|---|---|---|
| sign-in | `smoke/login.spec.ts:9` | login form › a persona can sign in | 3.4 | The UI sign-in (only with SEED_PASSWORD; skipped otherwise) |
| sign-in | `smoke/login.spec.ts:17` | login form › an inactive persona is refused | 3.1 | The refused sign-in |
| sign-in | `smoke/roles.spec.ts:18` | owner › sees Admin, Scheduler and every department | 2.8 | Owner nav |
| sign-in | `smoke/roles.spec.ts:30` | manager (barMgr) › sees Scheduler and Admin, not Brewery | 2.5 | Manager nav |
| sign-in | `smoke/roles.spec.ts:40` | employee (bartender1) › sees the schedule but no Scheduler or Admin | 2.9 | Employee nav |
| sign-in | `smoke/roles.spec.ts:49` | brewery employee (brewer1) › sees the Brewery section | 3.3 | Brewery employee nav |
| sign-in | `smoke/roles.spec.ts:57` | no department (noDept) › gets only the baseline | 2.6 | No-department baseline |
| sign-in | `smoke/roles.spec.ts:67` | environment banner › DEV shows the banner | 0.1 (skipped) | DEV banner (skipped locally; runs on DEV) |
| Scheduler | `regression/scheduler/add_dialog_week.spec.ts:23` | dualMgr, viewing next week › Add shift defaults to that week and saves there | 5.4 | Add a shift (fastest Scheduler write) |
| Scheduler | `regression/scheduler/events_manager.spec.ts:72` | barMgr in the Scheduler › S2: Publish week publishes shifts and events together | 6.0 | Publish week: shifts and events |
| Scheduler | `regression/scheduler/events_visibility.spec.ts:28` | bartender1 (employee) › S4: sees a published event read-only, with its notes | 4.4 | An employee reads a published event |
| time off | `regression/timeoff/employee.spec.ts:26` | E1: requests PTO; the badge goes up without a reload and stays; reviewers are told, onc… | 9.1 | Request time off; badge; reviewers told |
| time off | `regression/timeoff/manager.spec.ts:28` | M1: approves from the Scheduler with a note; chip and badges update without a reload; S… | 8.8 | Approve from the Scheduler |
| time off | `regression/timeoff/manager.spec.ts:111` | M4: approves a pending request from the agenda | 7.8 | Approve from the agenda |
| beer board | `regression/taproom/beer-board-staff.spec.ts:17` | as bartender1 › S5/S31: Taproom → Buy-a-Beer Board; add with no code; persists; no History | 6.0 | Open the board and add an entry |
| beer board | `regression/taproom/beer-board-staff.spec.ts:52` | as bartender1 › S18: one search box matches For or Bought by; columns sort | 3.5 | Search and sort |
| beer board | `regression/taproom/beer-board-staff.spec.ts:110` | as bartender1 › S8: redeeming the last beer warns, then removes the entry | 6.0 | Redeem (the last beer) |
| tablets | `regression/devices/pairing.spec.ts:23` | barMgr (manager of the home department) › S2: pairs a tablet from Shared devices; it si… | 12.9 | Pair a tablet (the only pairing happy path) |
| tablets | `regression/devices/device_session.spec.ts:24` | S6: the tablet’s nav and app bar | 2.5 | A paired tablet's own nav |
| tablets | `regression/tasks/task-board-tablets.spec.ts:154` | the brewhouse tablet › S44: add a task, 5 idle minutes, the second add asks again | 3.6 | Staff-code action: add a task on the brewhouse tablet (not the beer-board tablet, whose S9 lockout is in SHARED_STATE) |
| Brewery board | `regression/brewery/task-board-tasks.spec.ts:43` | S6: + Add a task on today adds it at the bottom, unassigned, and it persists | 4.9 | Add a task |
| Brewery board | `regression/brewery/task-board-tasks.spec.ts:103` | as brewer2 › S8: checking a task on today asks nothing; it shows struck through with ✓ … | 6.9 | Check a task off |
| Brewery board | `regression/brewery/task-board-tasks.spec.ts:147` | S9a: the menu offers Add notes; it opens the dialog in Notes, and then the card has a n… | 5.6 | Notes from the task menu |
| production | `regression/production/gantt.spec.ts:18` | brewer1 › P20: tank rows in display order then Unassigned; today line; 6 weeks; every s… | 2.5 | The Gantt draws (rows, today, statuses) |
| production | `regression/production/batches.spec.ts:144` | P30: drag a planned bar 3 days later: every step moves, no prompt; Undo | 7.1 | Drag a planned bar; Undo |
| production | `regression/production/steps.spec.ts:31` | P25: drag FDH 2 days later: "Move all following steps" by default, listing them; Apply … | 3.9 | Drag a step: the move prompt |
| production | `regression/production/steps.spec.ts:96` | P34: checking off "Set temp - 58°" due today sets the tank’s temperature | 3.2 | Check off a step; the tank follows |
| ingredients | `regression/ingredients/lots.spec.ts:14` | L1: a lot with an opening amount of 12 sacks; extract shows the standard; a changed moi… | 2.7 | Add a lot |
| ingredients | `regression/ingredients/brewer.spec.ts:330` | B9: a count that matches on-hand is recorded as "Counted, no change"; dates stop at today | 2.7 | A count (no change) |
| ingredients | `regression/ingredients/manager.spec.ts:15` | breweryMgr (Brewery manager) › M1: a total 2 sacks under on-hand comes off the oldest l… | 3.1 | A count by lot |
| ingredients | `regression/ingredients/hops.spec.ts:138` | brewer1 › H4: Used in brewing, 6.5 lb Oldest first across two lots; Total reads 37.5 lb | 2.7 | Use from lots, oldest first |
| ingredients | `regression/ingredients/orders.spec.ts:158` | PO5: first delivery: the line starts on New lot # with the standard specs under Specs; … | 3.3 | Receive an order into a new lot |
| recipes | `regression/recipes/list.spec.ts:48` | the Brewery dashboard counts recipes and opens Recipes | 2.2 | Recipes from the dashboard |
| recipes | `regression/recipes/editor.spec.ts:28` | 55 x 1.5 in a grain line, Tab: 82.5 shows and OG changes; after a reload 82.5 stays and… | 8.0 | Edit a line: OG changes, persists |
| recipes | `regression/recipes/versions.spec.ts:85` | version 1.0 opens read-only and offers Show Brew Log; a draft shows its name | 5.0 | A published version, read-only |
| recipes | `regression/recipes/brew-log.spec.ts:54` | brewer1 › from [SEED] A, Show Brew Log: one Letter page; the steps and targets as §7; t… | 6.2 | The Brew Log |
| messaging | `regression/messaging/channel_urls.spec.ts:67` | bartender1 (can post) › a normal post still works and persists after reload | 6.4 | Post a message, persists |
| Idea Boards | `regression/ideas/idea-boards-smoke.spec.ts:17` | bartender1 › S223: nav → Boards opens the Taproom board with its four lists; the switch… | 2.4 | Open a board |
| Idea Boards | `regression/ideas/idea-boards-smoke.spec.ts:34` | bartender1 › S224 smoke: a list and a card from the board; the card dialog saves; reloa… | 6.6 | Add a list and a card |
| Idea Boards | `regression/ideas/idea-boards-smoke.spec.ts:100` | bartender1 › drag a card to another list (mouse) | 4.0 | Drag a card |
| Owners | `regression/owners/owners-asst.spec.ts:34` | O3: Tasks → Owners; ticks a task and moves one to tomorrow; no History or Edit Daily items | 8.8 | Owners task board |
| Owners | `regression/owners/owners-asst.spec.ts:72` | O4: Boards → Owners; adds a card; a card the owner locked is refused with the owners wo… | 12.2 | Owners Idea Board: add a card |
| update prompt (D45 non-PWA) | `regression/scheduler/view_schedule_default.spec.ts:49` | brewer1 › S179: opens on today through today + 6; only those days listed | 2.6 | View Schedule opens on today + 6 |
| update prompt (D45 non-PWA) | `regression/scheduler/view_schedule_default.spec.ts:80` | S182: taproomDevice › same 7-day default | 2.5 | The same on a shared tablet |

**Added after D70** (`tests/RUNNING.md` keeps the count): D67's `regression/recipes/d67-product-fetches.spec.ts`
(the recipe editor's one product read), and D66's `regression/production/d66-brew-turn.spec.ts:266`, phone
(360 px) › one column, no sideways scroll, a line checked off (brew day, LEAD 2 at the D66 gate; ~4 s). 46 in all.

**Selection (step 6):** `SMOKE_TAG = '@smoke'` in `scripts/e2e-select.mjs`. `--changed` reads the smoke
tests from its `--list` (the JSON's `spec.tags`) and adds each as `file:line` unless its file is already
selected whole; a full-suite selection adds none. `--dry-run` prints `Smoke: 44 @smoke tests: <n> in the
selected files already, <m> added` and each added `file:line`; the per-stage expected counts include them.
A selection with nothing to run (every path needs no tests) stays empty.

### Checks (G4)

- `pnpm e2e --grep @smoke` twice: 21:52 and 21:54, each **1.9 min**, 43 passed, 1 skipped (DEV banner),
  0 failed, 0 flaky. Stages both times: 0 0.0, 1 0.8 (lane a `production` 0.4, lane b 0.8), 2 0.4,
  3 0.3, 4 0.4. Well under 6 min, so no stage change suggested: the single-worker stages 2–4 cost about
  1.1 min together.
- `--changed HEAD --dry-run` with a made-up line in `src/pages/production/TanksPage.tsx` (restored,
  `cmp`): `535 tests: projects brewery-board, d58, production; 1 more spec; smoke +36`; `Smoke: 44 @smoke
  tests: 8 in the selected files already, 36 added` (the 4 production and 4 brewery-board smoke tests are
  inside their whole projects). 535 = 218 + 233 + 47 + 1 + 36: nothing counted twice. With a made-up line
  in `src/lib/api.ts`: full suite, `Smoke: 44 @smoke tests, all in the full suite`, stage counts = the
  suite's (1,168 + setup).
- A real `--changed HEAD` run with a made-up line in `messaging/channel_urls.spec.ts` (restored, `cmp`):
  48 tests (its 5 + 43 smoke `file:line`s), every stage, no expected-count warning, green, 1.9 min.
- `--list --grep @smoke --no-deps`: 44 tests in 28 files (without `--no-deps`, Playwright lists the
  dependency projects in full: 747).
- Lint: the 3 known errors. Both typechecks clean. Self-checks pass. `--list` 1,169.

## The selector log and the lint rules (Stop 7, spec §3.7, §3.8)

### The log

`rockcut-ui/scripts/selector-log.mjs` (TypeScript's parser, no new dependency) writes
`rockcut-ui/tests/SELECTOR_LOG.md`: every raw `locator()` / `frameLocator()` call with a CSS, text or
XPath selector (a dynamic one counts too), and every `.nth()`, `.first()`, `.last()`, under `tests/`, with
file:line, project (a helper's: the projects of the specs that import it), kind and the expression.
`getByText` isn't listed (the optional item): role, label and text queries are fine (conv 80), and a
text query that stands in for a test id shows up through its `.first()` when it's ambiguous.

Marks are kept by a row id: a hash of file, kind, expression and its occurrence among identical
expressions in that file (no line number). The marks live in the log's own cells and are read back on
each refresh. A refresh prints new (unmarked), gone (dropped) and moved rows; `--check` exits 1 when the
log is stale or has unmarked rows.

**All 648 items read and marked: 144 stand-in, 504 intentional, 0 unmarked.**

| kind | items | stand-in | intentional |
|---|---|---|---|
| css (raw `locator()`) | 433 | 79 | 354 |
| `.first()` | 152 | 56 | 96 |
| `.nth()` | 27 | 2 | 25 |
| `.last()` | 16 | 6 | 10 |
| xpath | 12 | 1 | 11 |
| css (dynamic selector) | 8 | 0 | 8 |

| project | items | stand-in | intentional |
|---|---|---|---|
| recipes | 165 | 19 | 146 |
| ingredients | 127 | 33 | 94 |
| chromium | 119 | 49 | 70 |
| production | 70 | 9 | 61 |
| brewery-board | 66 | 8 | 58 |
| idea-boards | 45 | 1 | 44 |
| helpers used by several projects | 21 | 5 | 16 |
| timeoff | 19 | 12 | 7 |
| d58 | 5 | 3 | 2 |
| owners | 5 | 2 | 3 |
| pwa-update | 4 | 3 | 1 |
| board-replace | 2 | 0 | 2 |

**Where test ids pay off most** (stand-ins by component): `App.tsx` 68 (the nav drawer paper, nav items
and section headings, logo, badges: one `nav-drawer` test id on the Drawer paper alone covers 44),
`PageTitle.tsx` 11 (`header h1`; a `page-title` id), the yeast products table 6, `pages/timeoff/TimeOff.tsx`
6 (request cards found by note text), `WeekGrid.tsx` 6 (row ⋮ menus and row totals). Then
`HistoryDialog.tsx`, `ConfirmDialog.tsx` and `BrewLogPage.tsx`, 5 each.

**Most intentional rows are test-id families:** a prefix or suffix match on test ids (`[data-testid^="grid-grist-row-"]`,
`[data-testid$="-amount-shown"]`), where the full id carries a database id the test finds by name; the
recipe editor alone has about 100. Others: the native input inside a test-id'd MUI field; MUI Select's
inner element; the rows of a test-id'd table (the Brew Log is a printed table); the newest snackbar or
History entry; dnd-kit's own attributes and live region; order and position checks. Each row says which.

**Refresh evidence:** two refreshes in a row: the second prints "no change". Three blank lines put at the
top of `ui/layout.spec.ts` (temporary): "moved (mark kept): 21", e.g. `7051a55a` 49 → 52, still
"stand-in · page-title · PageTitle.tsx"; reverted (`cmp`), refreshed, and the log is byte-identical to
the committed one. A scratch spec with a raw locator and `.nth()`: "new (unmarked until read): 2",
`--check` "STALE"; deleted: "gone (dropped): 2", unmarked 0.

### Lint

`eslint-plugin-playwright` 2.12.2 (`pnpm add -D`), flat config, `files: ['tests/**/*.ts']` only, the
three rules named in its README (not its whole `flat/recommended`):

| rule | level | starting count |
|---|---|---|
| `playwright/no-wait-for-timeout` | error | 0 |
| `playwright/no-nth-methods` | warn | 195 |
| `playwright/no-raw-locators` | warn | 428 |

`pnpm lint`: 626 problems, the 3 known errors and 623 warnings. The log lists 648: it also counts
template-literal and dynamic selectors the rule skips, and every call on a line (lint reports 428
messages on 419 lines).

**The plugin's other recommended rules** (run once with a temporary config, deleted): they'd add **9
errors** (`no-networkidle` 3, `prefer-web-first-assertions` 4, `valid-title` 2) and warnings
(`consistent-spacing-between-blocks` 226, `no-conditional-in-test` 77, `no-conditional-expect` 47,
`expect-expect` 11, `prefer-to-have-length` 9, `prefer-hooks-in-order` 7, `no-skipped-test` 3,
`prefer-to-have-count` 2, `no-force-option` 1). Left off; for later.

**G8:** a scratch spec (never committed) with `page.waitForTimeout(500)` and
`page.locator('.MuiDrawer-paper').getByRole('button').nth(2)`: `eslint` exits 1 with
`4:9 error … playwright/no-wait-for-timeout`, and warns `playwright/no-raw-locators` (5:9) and
`playwright/no-nth-methods` (5:62). Deleted.

### D66 carry-in: the 3 `react-hooks` errors (spec A1)

`pnpm lint` fails on `develop` with three `react-hooks/set-state-in-effect` errors ("Calling setState
synchronously within an effect can trigger cascading renders"), each a dialog resetting its fields in an
effect when it opens:

- `rockcut-ui/src/pages/batches/BatchFormDialog.tsx:45`
- `rockcut-ui/src/pages/batches/BatchLogEntryDialog.tsx:32`
- `rockcut-ui/src/pages/batches/BrewTurnDialog.tsx:28`

D70 leaves them (Matt, A1): D66 rebuilds these dialogs (brew day), so it fixes them there, for example by
keying the dialog's form on the record so it remounts, or setting the fields from the open handler.

### Checks

Both typechecks clean; the `impact.ts` self-checks pass; `--list` 1,169; `selector-log.mjs --check`
exit 0. No Playwright run (no spec changed).

---

## Stop 9 fix cycle: local QA gaps 1–15

QA's report: `~/src/rockcut-d70-qa/d70_local_qa_report.md` (verdict FAIL: gap 1 must-fix). Matt: fix all 15.

| Gap | Fix | Where |
|---|---|---|
| 1 (must) | A lane's `--list` that fails (a load error; `No tests found.` is an empty lane, as before) counts its projects as **not run**: recounted by listing the lane's other files (`testMatch`/`testIgnore` from the list JSON's config) plus the broken file's own `test(` calls. The errors go under Problems, later stages still run, exit 1. | `e2e.mjs` |
| 2 | Run-time crash: `(stage n: Playwright exit n, crashed: …)` and `crashed, exit n` in the note. | `e2e.mjs` |
| 3 | `summary.md` before printing; EPIPE on stdout/stderr ignored. Watch form `tee -i` in RUNNING.md, workflow §3, the spec and plan. | `e2e.mjs`, docs |
| 4 | After Ctrl-C, later stages aren't listed; their counts come from the up-front list. | `e2e.mjs` |
| 5 | `--changed` with no range: `develop...HEAD` + `git diff --name-only HEAD` + untracked; a named range is exactly that range; the CHANGED and SELECTION lines say which. | `e2e-select.mjs`, `e2e.mjs` |
| 6 | `selector-log.mjs` in `NO_TESTS`; a scan of all 1,789 tracked paths finds none uncovered. | `impact.ts` |
| 7 | `<where>: <glob> matches no file`. | `impact.ts` |
| 8 | The self-check runs on every `pnpm e2e`. | `e2e.mjs` |
| 9 | The two rows QA named, and the same mix-up elsewhere: 26 css rows had their `.first()`/`.nth()`'s position reason, 17 position rows had their selector's reason, 4 position steps were stand-ins with their selector; 4 history notes fixed. 140 stand-in, 508 intentional. | `SELECTOR_LOG.md` |
| 10 | One up-front `--list --no-deps` with the run's filters: the dry run counts what the stages run. | `e2e.mjs` |
| 11 | `--changed <x>` checks x is a commit or range (`git rev-parse --verify`); a path gets the runner's refusal. | `e2e.mjs` |
| 12 | A filter or `--grep` that matches no test: `e2e: no tests match <filter>`, exit 1 (a `--changed` docs-only selection still exits 0). | `e2e.mjs` |
| 13 | Projects table: every project, its files, its stage and lane, plain Playwright's `dependencies` as a column; `STAGES` named as the source. | RUNNING.md |
| 14 | Output section: the self-check and up-front list, WARNING, the `(…)` lines, Problems, every note value, PASS, the files, Ctrl-C. | RUNNING.md |
| 15 | `pnpm e2e --prune <days>` (alone): deletes `<ts>` run folders last written over that many days ago, never the newest. Prune after merge. | `e2e.mjs`, RUNNING.md |

Checks at 4a27fc4: both type checks clean; `pnpm lint` 626 problems (the 3 known `react-hooks` errors, 623 warnings); `selector-log --check` 0 unmarked; smoke 44 passed (Runs).

## Stop 9 DEV fix cycle 1: the failed and flaky tests of DEV runs 1 and 2

From each trace (`e2e-results/20261204-105207/`, `…-160523/`): the actions before the failure beside the
page's API calls. *DEV load* = the server slower than the wait, and the test passed on retry, alone (run 1b) or
in run 2; those are in `KNOWN_FLAKES` (`c0d9830`). *Test race* = fixed and proved locally.

| Test | Run | Verdict | Evidence |
|---|---|---|---|
| `ingredients/d65-fix-3.spec.ts:127` | 1 flaky, 2 failed | **app bug**, carried to D66 Stop 0 (Matt); the test retries (`4dedd55`) | After the search narrows the list, its first option takes focus (MUI's menu item focus); the menu's `onEntered` puts it back in the search box ~20 ms later, and Enter lands there. A person typing one key at a time on Add keeps only the first character (carry-in below). The desktop pick now retries arrows and Enter until the list closes: on the production build the old test failed 1 of 8, the new one passed 16 of 16 (4 of 32 picks took a second Enter), and the file 5 times on the dev server 40 of 40. |
| `ui/d52.spec.ts:130` | 2 flaky | test race, fixed (`fb15c74`) | Two boxes read once as the page first drew, 52 px apart; the frames after show one row. Now polled. |
| `recipes/brands-settings.spec.ts:120` | 2 flaky | test race, fixed (`52d62aa`) | Save is disabled while saving, so the test left the page with the PATCH in flight (trace: `-1`, cancelled) and the recipe showed 68. Now waits for the 200. |
| `ingredients/d64-scenarios.spec.ts:182` | 1 flaky | **not settled** | Not DEV load (every call < 1.1 s). The goto to Brinks loaded, and 3 ms later the same tab loaded `/brewery/production` again; no Brinks call in 5 s. No desktop code path found; `sw.ts` re-navigates pages on a takeover, but only one `sw.js` install in that context. In `KNOWN_FLAKES` (timing, "not settled", `ed023d0`); if the Brinks row doesn't come, the test now checks the address first and names the reload. |
| `production/d49-undo-retry.spec.ts:33` (BB1) | 1 failed | DEV load | 23 s of slow setup writes (2–5 s each) before the Gantt, then the 30 s timeout. The 422 un-check was the cleanup beside the timed-out test (the test's own un-check got 200), then the retry's dialog waited on a 2.7 s check-off and a schedule read. Passed in run 2. |
| `taproom/staff-codes.spec.ts:174` | 1 flaky | DEV load | PUT memberships 4.1 s within Save. |
| `d58/managers.spec.ts:165` | 1 flaky | DEV load (known) | Password changes 4.6–5.1 s; 30 s timeout. |
| `recipes/brands-settings.spec.ts:86`, `brew-log.spec.ts:54`, `:136`, `:194` | 1 | DEV load | The Brew Log waits on `/api/me` (1.5–2.8 s), then the recipe (1.4–3.5 s), then `brew_log`, past 5 s. |
| `recipes/brew-log.spec.ts:146`, `carry-ins.spec.ts:17`, `editor.spec.ts:106`, `:186` | 1 | DEV load | One save past the 5 s "Saved" wait (line POST 7.4 s; PATCH 5.05 s; PATCH and DELETE still going). |
| `recipes/editor.spec.ts:43` | 1 failed | DEV load, with 500s | A line PATCH and the product reads got 500s at 19:06:20–24Z ("Not saved. Retry"); the retry's reload waited past 5 s. |
| `recipes/editor.spec.ts:139` | 1 failed, 2 flaky | DEV load | Scale saves each line in turn: 5 PATCHes at 0.2–1.8 s on the 2 GB box, past 5 s. |

### S73: the DEV gate's one exception, carried to D71 (Matt, 2026-12-06)

S73 (`brewery/task-board-phone.spec.ts:546`, a touch drag from the Unfinished card to between today's first
and second) fails every time on DEV since Sunday 12-06: run 3 both tries, alone 5 of 5, and 3 of 3 after a fresh
DEV reseed. It passes locally (3 of 3 after a reseed) and passed in both Friday DEV runs. Nothing touching it
changed between `cfa43ba` and `ee049a1`. Matt accepted it as the gate's one exception; no S73 change in D70.

**Findings (from the traces):** the lift (0.3 s) and the trip down to today's list (0.65 s) are quick, so the
long Unfinished card (36) isn't what fails. Today's list is: on DEV it has 13 cards in the drag (10 of the
board's own, 6 of them planned-batch production cards such as "FV6 · Crusher P2 · Transfer", plus S73's three),
against 7 locally with no planned batches (Friday's DEV list: 7). The drag first brings the list's bottom on
screen, which puts the target, second in the list, near the top; aiming at it, the drag chases it up, the page
scrolls, and the card is let go in the Unfinished card ("It stays where it was"), so no move is written and the
wait for it times out. The planned batches come back with a reseed, and which day their steps fall on decides
the list's length, so it depends on the date. One part isn't pinned down: the trace keeps no boxes, and the
drop-spot check ("9 of 13") and the frames don't fully agree on where the drift starts.

**D71 carry-in, the fixes (any of them):**
1. Test-side, smallest: S73 turns brewer1's "Show planned batches" off for the test (the spec already resets
   board settings around each test); check that it takes the planned-batch cards off both lists.
2. Test-side, sturdier: `touchDrag` aims at the target card itself, kept mid-screen, instead of the list's
   bottom first, and `dropSpot` reads the cards' order in the DOM rather than by their tops mid-drag.
3. D71's own fix: per-worker hidden test users, each with its own settings and no other batches on its board.
4. Data: the DEV reseed removes or reschedules the planned batches' overdue steps (or the seed stops making
   them), so DEV's Unfinished card is near local's (6).

### D66 Stop 0 carry-in: the maker search loses typing after the first key (Matt, 2026-12-04)

Found in DEV runs 1 and 2 (`d65-fix-3.spec.ts:127`). `ProductDialog.tsx`, the "Other maltster…" /
"Other manufacturer…" / "Other lab…" search, on **Add** (no maker chosen yet). Edit is fine: the current maker
keeps focus.

1. Ingredient Library → Add → Maltster product (any product dialog with a maker).
2. Open the Maltster list and choose **Other maltster…**; the full list opens with the search box focused.
3. Type a company's name one key at a time, about 150 ms apart.
4. Only the first letter stays in the box: after it the list narrows, MUI gives the narrowed list's first
   option focus (no value is chosen, so the first item takes it), and every later key goes to the list's
   jump-to-letter. In the dev server and the production build alike. When the narrowing comes inside the
   menu's opening transition, its `onEntered` puts focus back in the box ~20 ms later, so an Enter in
   between does nothing (the DEV test failure).

**Suggested fix:** while the full list shows, don't let the menu focus an item: `MenuProps={{
disableAutoFocusItem: showAll, … }}` on the maker `Select` (`ProductDialog.tsx` ~line 321). The search box
already takes focus (`onEntered` and the `setTimeout` after "Other …"), and its ArrowDown already moves into
the list.

**The stricter test to add with it** (`d65-fix-3.spec.ts` `pickOther`, desktop): after "Other …", wait for
the search box's focus; type the fragment with `pressSequentially(…, { delay: 150 })` and check the box holds
all of it and keeps focus; then ArrowDown until the maker's option `toBeFocused`, and one Enter. Take out the
D70 retry (`toPass` around arrows and Enter) in the same change. Today's app fails the typing check.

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
- **Stop 5:** no stale batch numbers: `schedule.ts` `said`/`saying` (a label with its P-/X-number loose)
  and `renumberings` (the server's renumber list) in 59 assertions of 18 production specs; `seedState()`
  ignores X-numbers and compares status and pencilled; `SHARED_STATE` outcome `reads` and 3 entries.
- **Stop 6:** 44 existing tests tagged `@smoke` across the spec's areas; `--changed` adds them
  (`file:line`, never twice); RUNNING.md on smoke.
- **Stop 7:** `scripts/selector-log.mjs` and `tests/SELECTOR_LOG.md` (648 items, all marked: 144
  stand-in, 504 intentional); `eslint-plugin-playwright` on `tests/**` (fixed wait error, nth and raw
  locator warn); RUNNING.md on the log; the D66 carry-in.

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

- **Local full runs** (fresh reseed, 4 workers): final `bd03f7b` **1,168 passed, 0 failed, 0 flaky**, 73.8
  min (Runs table, 2026-12-03 22:27).
- **Local QA** (independent agent, Stop 9): gaps 1–15, fixed in "Stop 9 fix cycle".
- **DEV gate** (`--workers=2`, retries 1): run 1 at 1 CPU / 512 MB 1,154 / 6 / 9 (83.2 min); run 2 at 2 CPU /
  2 GB 1,165 / 1 / 3 (49.7); run 3 `ee049a1` **1,167 / 1 / 1** (65.3), the one failure S73 (carried to D71 by
  Matt), the flaky `d63-stop-2:394` known DEV load.
- **Runner checks** (G1–G14): deliberate failures, empty stages, lanes, Ctrl-C, crashes, dry runs, and the
  D63–D68 miss check (23 ranges, 0 misses after the follow-up). All in the Runs table.
- ExUnit was not touched by D70 (test-only deliverable).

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
- **Stop 5:** the probe's failures weren't literal numbers (no spec types one) but labels read from the
  API earlier in the test; the fix makes the number loose in those comparisons rather than re-reading it
  from the API, which would race the page the same way. The renumbering tests (P21, P60) prove "+1" /
  "−1" from the server's own list against a second batch of their own. P23 asserts "lower", not "one
  lower".

---

## Follow-Up Items

- [x] Stop 4: (committed in 6e38d14 after the lead's runs) `pwa-update/update_prompt.spec.ts` (page.clock in S173, S177 ×2, S189) is uncommitted until
  the lead's `PWA_UPDATE=1` run passes. S189's "no loop" check now uses `fastForward(5_000)`: a reload
  loop driven by a service-worker event rather than a page timer would need real time again.
- [ ] Stop 4: remove the before-timing worktree when the lead says (`git worktree remove --force /private/tmp/claude-501/-Users-mgheiser-src-rockcut/f76b63d8-81b4-46a3-986e-ae7f6cc78240/scratchpad/before`;
  detached at `8d4b41d`, `node_modules`/`.playwright-auth`/`.env.test.local` symlinked).
- [ ] Stop 5: G10 (the lead's 4-worker `production` probe), then a reseed (2 `[TEST-TEMP]` yeast
  batches and 5 brands from the G2 run at 19:05 are still there).
- [ ] D71: the collisions Stop 5 leaves (tank order, per-account view state, `d49-task-list`'s toggle,
  P131's global flag count, P36's `next_batch_number`).
- [ ] **D66 carry-in (A1):** the 3 `react-hooks/set-state-in-effect` errors in `BatchFormDialog.tsx:45`,
  `BatchLogEntryDialog.tsx:32`, `BrewTurnDialog.tsx:28` (Stop 7 section).
- [ ] **D71 carry-in (Matt):** S73, the DEV gate's one exception (planned batches on today; fixes 1–4 in "Stop 9 DEV fix cycle 1").
- [ ] **D66 Stop 0 carry-in (Matt):** the maker search loses typing after the first key on Add (`ProductDialog.tsx`);
  steps, fix and the stricter test in "Stop 9 DEV fix cycle 1". Take out `d65-fix-3`'s retry with it.
- [ ] The selector log's 144 stand-ins: flaky first, touched specs in their change, a sweep after D66;
  the plugin's other recommended rules (9 errors, ~390 warnings) for later.
- [ ] `pwwatch.sh` (local, `~/.config/herdr/`) updated by the lead for the runner's markers (Stop 1, G7).
- [x] Stop 2: known flakes recorded in `impact.ts` `KNOWN_FLAKES` (Matt, 2026-12-03); `src/lib` split
  into shared and area files (Matt, 2026-12-03; spec decision 2 changed).

---

## Notes

- **Carried:** S73 → D71 (done there); the maker search bug and the 3 `react-hooks` errors → D66 Stop 0;
  the selector log's 144 stand-ins → touched specs and a sweep after D66.
- **Next speed lever (Rick, 2026-12-09):** `ingredients` is now the longest stage (23.2 of D71's 57.6 min)
  and runs at one worker; with D71's worker copies, moving `d63-stop-3` to a solo project and fixing two
  count assertions might take the full run toward ~40 min (estimate). Backlog, after D67 Stop 3 (which
  rewrites much of the ingredients code).
- **Commit → ready** is recorded at the top of each COMPLETE doc from D70 on (Rick's suggestion).
