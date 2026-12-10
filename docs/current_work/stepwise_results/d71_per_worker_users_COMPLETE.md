# D71: Per-worker test users — Complete

**Spec:** `specs/d71_per_worker_test_users_spec.md` · **Plan:** `planning/d71_per_worker_test_users_plan.md`
**Branch:** `d71-per-worker-users`, from `develop` @ `ee41456`
**Completed:** 2026-12-09, **COMPLETE**. Stops 1–3 2026-12-06, Stop 4 2026-12-07, Stops 5–6 2026-12-08, Stop 7 (local gate, local QA, DEV gate) 2026-12-08/09. Verdict: PR #104 comment (https://github.com/rickkoloski/rockcut/pull/104#issuecomment-7545095267). Merged to `develop`, not on prod.
**Last code commit → ready:** `d44f635` 2026-12-09 00:04 → DEV gate passed and merged 01:32 = **1 h 28 min**.

**Fallback point (#6722 §5):** tag `pre-d71-2026-12-06` → `ee4145697ce8eb414787ec2b5e186f5a77c0e669`.
DEV snapshot `vs_Z7YonnZYMlkiX85GDbK` (2026-12-06, 5-day retention); a fresh one is taken right before
the first D71 DEV deploy and recorded here.

---

## Summary

`production` and `brewery-board` run at 4 workers instead of 1. Each worker signs in as its own copies of
brewer1, brewer2 and breweryMgr (12 synthetic `@rockcut-test.com` users, `brewer1W1` … `breweryMgrW4`, not
schedulable, no staff codes), picked by `authFile()` / `apiAs()` from the worker's index; every other
project keeps the originals. The tests those two projects share were made worker-safe (own rows, what the
page drew, loose P-numbers, locks for the tank order, the Brewery Daily card, the brewhouse tablet and
shared personas' board settings; whole-list tests to `production-solo` / `brewery-solo`). The runner runs
`production` alone first (layout c) and refuses a child with more than 4 workers on a copying project.
Full local run: 73.8 min (D70) → 57.3 / 58.4 / 57.6 min. One product change (Matt): the schedule read in
one transaction (probe 9's 500). DEV gate green on `d44f635` (run 3: 1167 / 0 / 0, 55.4 min at 2 workers).

## Scenarios (U1–U10)

| # | Result | Evidence |
|---|---|---|
| U1 | **Met** | Local QA Q1: 12 copies, active, authenticate; SQL: `schedulable=0`, the original's memberships and role, no `[SEED]` rows or staff codes (`synthetic.status` doesn't print departments: QA gap 1). |
| U2 | **Met** | DEV run 3's log (`dev-gate3-20261209-0015.log`, `synthetic_status` after the 00:15 reseed): the 12 copies exist, active, authenticate. Prod untouched (`Seeds.Guard`; no prod deploy). |
| U3 | **Met** | Local QA Q2: `/api/roster`, View Schedule and the Scheduler (two weeks each, Add shift's Assignee): 0 copies. |
| U4 | **Met** (as changed 2026-12-06, Matt's choice A) | Local QA Q3: the Brewery task board's picker lists no copy; the 9 picker tests pick the originals (Runs 14:03, 2026-12-06). The Gantt and Idea Board pickers do list the copies; Matt kept that (2026-12-08). |
| U5 | **Met** | `production` alone at 4 workers: probes 12, 13, 14 green in a row (434 / 434 each, `--repeat-each=2`). |
| U6 | **Met** | Two full local runs on `7122faa`, layout c: 1166 / 0, 57.3 and 58.4 min; again 57.6 min on `dcd2268` (Stop 7 local gate). |
| U7 | **Met** | S73 ×5 alone on DEV, retries off: 5 / 5 (`dev-s73x5-20261209-0111.log`), and passed in DEV run 3. |
| U8 | **Met** | Stop 2 probe and local QA Q4: a `production` spec gets `brewer1W<n>` for its page and `apiAs` without naming it. |
| U9 | **Met** | Stop 2 probe and local QA Q5: `chromium`, `production-solo`, `brewery-solo` use the original brewer1. |
| U10 | **Met** | DEV run 3 on `d44f635`, `E2E_TARGET=dev pnpm e2e --workers=2`: 1167 passed, 0 failed, 0 flaky, 2 skipped, 0 not run, 55.4 min; the copies minted on DEV with the rest. |

## Matt's decisions at close-out

- The copies **stay visible** in the Gantt's "Assigned to" / "Assign to…" and the Idea Board people
  pickers (2026-12-08; spec §2.5 note, RUNNING, the credentials policy).
- **S123 stays a known flake** (DEV load; `KNOWN_FLAKES`).
- **S138's `test.slow()` and a Taproom Daily lock: not added, watch-only** (Found, not fixed).
- **DEV's 6.5–7 s changed-range fetch: not investigated** (Found, not fixed).

---

## Runs

Every gate run, full or partial, local and DEV: one row per run, filled from its summary
(`rockcut-ui/e2e-results/<ts>/summary.md` for `pnpm e2e`). **Misses** = a test a fix loop's selection
didn't run that a later run failed. **Notes:** what the run was for, every failure, and every flaky or
possibly non-deterministic test (what it depends on, and fixed or filed as 5911).

| When (Denver) | Where | SHA | Workers | Projects | Passed | Failed | Flaky | Not run | Min | Reruns | Misses | Notes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 2026-12-06 12:37 | local | `245f461` + Stop 1 (committed as `945d703`, `d06f4ed`) | ExUnit (max_cases 16) | `mix test` (full ExUnit, not Playwright) | 3,317 | 0 | 0 | 0 (1 excluded, `:workbook`) | 3.5 | 0 | — | Stop 1. D70 ended at 3,310; +7 in `d71_worker_copies_test.exs`. Seed tests alone (`test/rockcut_api/seeds/`): 92 passed. `mix compile --warnings-as-errors` clean. |
| 2026-12-06 13:06 | local | `dc7c9d9` + name edits (committed as `824ee1c`) | 1 (config) | `production` only, `--no-deps`, copies on (W1) | 218 | 0 | 0 | 0 | 18.3 | 0 | — | Stop 2 U4 run. All green with the copies. |
| 2026-12-06 13:25 | local | same | 1 (config) | `brewery-board` only, `--no-deps`, copies on (W1) | 222 | 11 | 0 | 0 | 22.6 | 0 | — | Stop 2 U4 run. 2 initials (`JW` for `Jake Brewer W1`): fixed. 9 can't pick a copy in the assignee picker (roster excludes `schedulable: false`): fixed by Matt's choice A, 14:03 row. |
| 2026-12-06 13:46 | local | `824ee1c` | 1 | `brewery-board`: multi-assignee :98, :523 and `ui/task-board-ui.spec.ts` | 10 | 0 | 0 | 0 | 0.5 | 0 | — | Rerun of the 2 initials failures + the Daily restore change. |
| 2026-12-06 13:50 | local | `824ee1c` | default (4) | `chromium`: 14 people-list files (below) | 102 | 0 | 0 | 0 (1 skipped: DEV banner) | 2.0 | 0 | — | Copies exist for everyone; nothing to fix. |
| 2026-12-06 13:52 | local | `824ee1c` | 1 | `timeoff` (whole project: reviewers, notifications) | 27 | 0 | 0 | 0 | 1.6 | 0 | — | breweryMgr copies are Brewery managers; no count changed. |
| 2026-12-06 13:53 | local | `824ee1c` | 1 | `d58/managers.spec.ts` (every manager lists everyone) | 11 | 0 | 0 | 0 | 0.9 | 0 | — | |
| 2026-12-06 13:54 | local | `824ee1c` | 1 | `ideas/boards-scenarios.spec.ts` (board people pickers) | 36 | 0 | 0 | 0 | 2.3 | 0 | — | |
| 2026-12-06 14:03 | local | `71e440b` + picker edits (committed as `8cac88a`) | 1 (config) | `brewery-board`: multi-assignee, recurring, tasks, linked (the 9 picker tests' files) | 68 | 0 | 0 | 0 | 5.9 | 0 | — | Choice A: the 9 pick the original brewer1/brewer2. All 9 pass, and the rest of their files. |
| 2026-12-06 14:10 | local | `1f0f293` | 4 (lanes: production 1, rest 3) | `pnpm e2e`, all stages (lead; end of Stop 2, copies on in `production` and `brewery-board` at 1 worker) | 1166 | 0 | 0 | 0 | 72.5 | 0 | — | After a fresh reseed. 3 skipped (known). Stages 0.0 / 22.1 (a 22.1, b 11.3) / 18.7 / 22.9 / 8.7. D70 final local: 73.8. Results `e2e-results/20261206-141035/`. |
| 2026-12-06 15:39 | local (lead) | `7057bbc` + probe config (temporary) | 4 | `production` alone, no `workers: 1` (**U5 probe 1**), after a reseed | 216 | 2 | 0 | 0 | 7.9 | 0 | — | Stop 3. `batches` P32 (:220): another worker's tanks/batches above the target changed in the mid-drag refetch, moving its row from under the pointer (the drop correctly follows the pointer by tank id). `d48-toolbar` P119 (:61): looped over a tank list read at the start; another worker retired one (caret gone). Both fixed (below). Log: `rockcut-d71-runs/probe1-20261206-1539.log`. |
| 2026-12-06 16:00 | local | P32/P119 fixes (committed as below) + probe config | 4 | `production`: `batches.spec.ts`, `d48-toolbar.spec.ts` | 21 | 0 | 0 | 0 | 0.9 | 0 | — | Rerun of probe 1's two failures. |
| 2026-12-06 16:02 | local | same | 4 | `production`: batches, d48-toolbar, tanks, followups-4650 | 36 | 0 | 0 | 0 | 1.4 | 0 | — | The same beside the two tank-reorder files (the most tank churn). |
| 2026-12-06 15:52 | local (lead) | `54bc089` + probe config (temporary) | 4 | `production` alone, no `workers: 1` (**U5 probe 2**), after a reseed | 217 | 1 | 0 | 0 | 8.3 | 0 | — | Stop 3. `batches` P32 again (:248). Trace: pointer over the target at y 1068; the refetch removed or shrank a row above both the source and the target, so both moved up ~54 px; the follow put the pointer on the target's new middle (y 1014), only 10 px from the drag's start (1004). The Gantt counts a lane change only past `TRACK_H/2` (27 px) of pointer travel plus scroll since the drag began (`GanttGrid` :294, :643), so no drop target. Not test-fixable reliably (the target can land on the start point); isolation proposed to the lead. Log: `rockcut-d71-runs/probe2-20261206-1552.log`. |
| 2026-12-06 16:03 | local | `67fb59d` + P32 under the lock (uncommitted) + probe config | 4, `--repeat-each=10` | `production`: batches P32 (:220), tanks.spec, followups-4650 (160 tests) | 147 | 13 | 0 | 0 | 6.3 | 0 | — | Lead's check of the P32 isolation. 7× P1 "listed last" (another copy's tank added between save and reload: a real race, rarer at 1×); P2 and P32 timeouts: the lock's wait counted against the 30 s test timeout. Fixed: P1 as P3 (after every tank active before it), the lock's wait added to the timeout. |
| 2026-12-06 16:10 | local | same + those fixes | 4, `--repeat-each=10` | same 160 | 149 | 11 | 0 | 0 | 7.0 | 0 | — | P32 10/10. P2 10× drag made no room: 25+ active tanks overflowed the 1400 px window (the drag uses screen positions); the Gantt/Set up test counted rows against a later API read. Fixed: P2 sizes the window to the list; the row check against the schedule the page drew. |
| 2026-12-06 16:17 | local | same + those fixes | 4, `--repeat-each=10` | same 160 | 158 | 2 | 0 | 0 | 5.9 | 0 | — | `pageSchedules` read a body after the page navigated away (now skipped); P2 refused as stale 3× running (now up to 5 tries, as the API helpers). |
| 2026-12-06 16:24 | local | same + those fixes (committed as below) | 4, `--repeat-each=10` | same 160 | 160 | 0 | 0 | 0 | 6.2 | 0 | — | Green: P32 10/10, P2 10/10, item 10 10/10. Then `d49-pencilled` at 4 workers: 5 passed. |
| 2026-12-06 16:31 | local (lead) | `5e9e82d` + probe config (temporary) | 4 | `production` alone (**U5 probe 3**), after a reseed | 217 | 1 | 0 | 0 | 8.5 | 0 | — | Stop 3. `templates` P18 (:249): "the new template" = the first not in a set read before; it picked another worker's `[TEST-TEMP] Lager with transfer …`. Fixed from the Duplicate call's own response, and the same pattern swept (below). Log: `rockcut-d71-runs/probe3-20261206-1631.log`. |
| 2026-12-06 16:42 | local | P18 + sweep fixes, probe config also uncapping `brewery-board` (temporary) | 4 | `production`: templates, flags-cips, gantt; `brewery-board`: task-board-departments | 38 | 1 | 0 | 0 | 1.6 | 0 | — | Sweep check 1. `gantt` P46 (:80): looped over a tank list read earlier; another worker retired one. Fixed (the carets the page shows). |
| 2026-12-06 16:43 | local | same | 4 | same | 39 | 0 | 0 | 0 | 1.6 | 0 | — | Sweep check 2 (before the P46 fix; passed). |
| 2026-12-06 16:45 | local | + P46 fix (committed as below) | 4 | same | 39 | 0 | 0 | 0 | 1.5 | 0 | — | Sweep check 3. |
| 2026-12-06 16:47 | local | same | 4 | same | 39 | 0 | 0 | 0 | 1.6 | 0 | — | Sweep check 4. Probe config put back to `production` only. |
| 2026-12-06 16:50 | local (lead) | `e53eeac` + probe config (temporary) | 4 | `production` alone (**U5 probe 4**), after a reseed | 217 | 1 | 0 | 0 | 8.5 | 0 | — | Stop 3. `gantt` P20 @smoke (:35): each status line against a later `schedule()` read; another worker put tank 13273 out of service in between (page: "Out of service · Valve repair", read: "Empty · clean"). Fixed against the schedule the page drew; same shape swept (P47). Log: `rockcut-d71-runs/probe4-20261206-1649.log`. |
| 2026-12-06 16:59 | local | P20 + P47 fixes (committed as below) | 4 | `production`: gantt, out-of-service, gantt-outages | 18 | 0 | 0 | 0 | 0.5 | 0 | — | Fix check 1, beside the outage specs. |
| 2026-12-06 16:59 | local | same | 4 | same | 18 | 0 | 0 | 0 | 0.5 | 0 | — | Fix check 2. |
| 2026-12-06 17:01 | local | P52 on its own tank (committed as below) | 4 | `production`: flags-cips, gantt | 13 | 0 | 0 | 0 | 0.4 | 0 | — | Serving 1 fix check 1 (P52 beside P49–P51). |
| 2026-12-06 17:02 | local | same | 4 | same | 13 | 0 | 0 | 0 | 0.4 | 0 | — | Serving 1 fix check 2. |
| 2026-12-06 17:03 | local (lead) | `7c3d259` + probe config (temporary) | 4 | `production` alone (**U5 probe 5**), after a reseed | 218 | 0 | 0 | 0 | 8.4 | 0 | — | Stop 3. Green. Log: `rockcut-d71-runs/probe56-20261206-1703.log`. |
| 2026-12-06 17:12 | local (lead) | same | 4 | `production` alone (**U5 probe 6**), after a reseed | 217 | 1 | 0 | 0 | 8.8 | 0 | — | Stop 3. `d48-fix-cycle-7` AA1 path A (:32), timeout. Trace: load, not a collision (all its own rows). The owner closed the batch dialog at 12.3 s, so its Undo snackbar hid at 18.3 s (6 s, `snackAutoHide`); breweryMgr's reload (2.3 s), bar (1.8 s) and check-off (1.6 s) in the second browser ended at 18.8 s, and the owner's Undo click waited for a button that had gone. Fixed: the owner's batch dialog stays open until after the Undo (the app keeps an Undo snackbar up while a dialog is open). Same log. |
| 2026-12-06 17:22 | local | AA1 fix (committed as below) + probe config | 4, `--repeat-each=5` | `production`: d48-fix-cycle-7, batches | 85 | 0 | 0 | 0 | 3.4 | 0 | — | AA1 5/5 beside batches.spec 80/80. |
| 2026-12-06 17:26 | local (lead) | `632a380` + probe config (temporary) | 4 | `production` alone (**U5 probe 7**), after a reseed | 217 | 1 | 0 | 0 | 8.6 | 0 | — | Stop 3. `lists` P11 (:18): the new step type checked as `.last()` of the list; another worker's `[TEST-TEMP] Fining …` was last. Log: `rockcut-d71-runs/probe78-20261206-1726.log`. |
| 2026-12-06 17:35 | local (lead) | same | 4 | `production` alone (**U5 probe 8**), after a reseed | 217 | 1 | 0 | 0 | 8.9 | 0 | — | Stop 3. `gantt` P46 (:62): FV4 already open when the page loaded (DOM snapshots: "Collapse FV4" before the click, "Expand FV4" after), so the click closed it. The worker's brewer1 copy carried FV4 open from an earlier test: a caret click saves at once, and one still on its way when a test ended (d48-toolbar P121 clicks FV4 and ends) can land after that test's afterEach reset; gantt.spec reset only after. Same log. After these two, the lead switched to a systematic audit (below). |
| 2026-12-06 17:47 | local | audit fixes (committed as below) + probe config | 4 | `production`: gantt, steps, d48-toolbar, d56-gantt, lists, d50-brewhouse-device | 42 | 0 | 0 | 0 | 1.3 | 0 | — | Audit check 1. |
| 2026-12-06 17:49 | local | same | 4 | same | 42 | 0 | 0 | 0 | 1.4 | 0 | — | Audit check 2. |
| 2026-12-06 17:51 | local (lead) | `e95ff33` + probe config (temporary) | 4, `--repeat-each=2` | `production` alone (**U5 probe 9**), after a reseed | 435 | 1 | 0 | 0 | 17.2 | 0 | — | Stop 3. The one failure is an **app 500**, not a test: `d50-brewhouse-touch` (:64) got `FunctionClauseError` at `GET /api/production/schedule` (`Date.to_gregorian_days(nil)` in `Flags.overlaps/2`). Investigated below (Found, not fixed). Log: `rockcut-d71-runs/probe910-20261206-1751.log` (~line 335). |
| 2026-12-06 18:09 | local (lead) | same | 4, `--repeat-each=2` | `production` alone (**U5 probe 10**), after a reseed | 436 | 0 | 0 | 0 | 17.0 | 0 | — | Stop 3. Green. Same log. |
| 2026-12-06 18:40 | local | P13 moved (committed as below) | 1 | `production-solo` (P13) + `production/lists.spec` | 4 | 0 | 0 | 0 | 0.3 | 0 | — | P13 in its own project; lists.spec without it. `pnpm e2e --dry-run`: stage 4 `recipes 70, d58 47, production-solo 1`. |
| 2026-12-06 18:30 | local | `f21e3e2` + the new test only (no fix) | ExUnit | `schedule_read_consistency_test.exs` | 1 | 1 | 0 | 0 | 0.0 | 0 | — | The race test without the fix: `FunctionClauseError` in `Date.to_iso_days/1` ← `Flags.overlaps/2` (`flags.ex:117`) ← `Flags.compute/2` (`:70`), probe 9's stack. |
| 2026-12-06 18:37 | local | + the fix (committed as below) | ExUnit | `schedule_read_consistency_test.exs`; `test/rockcut_api/production/`; the production schedule and device controller tests | 2; 296; 31 | 0 | 0 | 0 | 0.3 | 0 | — | With the fix. |
| 2026-12-06 18:39 | local | same | ExUnit (max_cases 16) | full `mix test` | 3,319 | 0 | 0 | 0 (1 excluded, `:workbook`) | 3.5 | 0 | — | +2 (the new file). `mix compile --warnings-as-errors` clean; `mix format` on the two touched files. |
| 2026-12-06 18:44 | local (lead) | `88a3f8d` + probe config; API restarted with the schedule-read fix | 4, `--repeat-each=2` | `production` alone (**U5 probe 11**, 217 tests now that P13 moved), after a reseed | 431 | 3 | 0 | 0 | 16.6 | 0 | — | Stop 3. (a) `flags-cips` P55–P57 (:49, at `schedule.ts:337`): the drag never lifted (offset 0): the press missed the no-tank batch's Brew day dot in the shared Unassigned lane (a dialog backdrop still fading out, or a re-stacked lane after a refetch; no trace left, probe 12 cleared `test-results/`). (b) `pre-brew` DEV gap 11 (:221), both repeats: Brew day still on the old day at :245. Apply closes the prompt, then posts the move; the test read the batch on the prompt closing, before the move's answer. More likely now that a write can queue behind other workers' schedule reads (one connection, the read transaction); the test's read, not the app. Log: `rockcut-d71-runs/probe1112-20261206-1844.log`. |
| 2026-12-06 19:05 | local (lead) | same | 4, `--repeat-each=2` | `production` alone (**U5 probe 12**), after a reseed | 434 | 0 | 0 | 0 | 17.8 | 0 | — | Stop 3. Green. Same log. |
| 2026-12-06 19:21 | local | probe-11 fixes (committed as below) + probe config | 4, `--repeat-each=3` | `production`: flags-cips, pre-brew and every other `dragBy` user (d47-qa-fixes, d50-fix1, batches, d50-brewhouse-device, steps, d48-split-select, d48-fix-cycle-1) | 228 | 0 | 0 | 0 | 9.2 | 0 | — | Green. |
| 2026-12-06 (evening) | local (lead) | `3b14acb` + probe config (temporary) | 4, `--repeat-each=2` | `production` alone (**U5 probe 13**), after a reseed | 434 | 0 | 0 | 0 | 17.7 | 0 | — | Stop 3. Green. Traces kept in `rockcut-ui/e2e-results/probe-13/`. Log: `rockcut-d71-runs/probe1314-20261206-1931.log`. |
| 2026-12-06 (evening) | local (lead) | same | 4, `--repeat-each=2` | `production` alone (**U5 probe 14**), after a reseed | 434 | 0 | 0 | 0 | 18.0 | 0 | — | Stop 3. Green. **U5 met** (probes 12, 13 and 14 green in a row). Probe config deleted after. Same log. |
| 2026-12-06 20:28 | local | `ac81e0f` + Stop 4 (first version) | 1 (config) | `brewery-board`: task-board-phone × 3; the other drag specs (range, daily, daily-items, recurring, drag, future, linked); `idea-boards`: smoke, scenarios | 66; 68; 47 | 0; 3; 0 | 0 | 0 | 16.0 | 0 | — | Stop 4. S13, S23d, S23e (`mouseDrag` between two tasks): the new `dropSpot` had dropped the "still moving" settle; `mouseDrag` reads `before`'s box once the placeholder is last, so it read a sliding card's box (its DEV S23e hazard). Settle gate put back; the three passed (3 of 3). |
| 2026-12-07 11:48 | local | `89b1d82` (fresh tokens: the 8-hour ones had run out overnight) | 1 | the same | 66; 71; 42 | 0; 0; 5 | 0 | 0 | 70.3 | 0 | — | The 5 `idea-boards` failures (bartender1 scenarios, 5–16 min each, the board never loaded): **the Mac was asleep** (pmset: repeated sleeps 12:01–12:56, full wake 12:56), not D71 or the API. Rerun at 12:59: 47 of 47, 2.8 min. |
| 2026-12-07 13:02 | local (lead) | `89b1d82` after a reseed | 1 | S73 (`task-board-phone.spec.ts:549`, by title), `--repeat-each=3` | 2 | 1 | 0 | 0 | 0.6 | 0 | — | U-S73 check 1. The failure: the placeholder settled one below `before` ("3 of 10, with the target card at 2") for the whole 15 s. Log: `rockcut-d71-runs/s73-local-20261207-1302.log`; traces `rockcut-ui/e2e-results/s73-local/`. |
| 2026-12-07 13:04 | local | + aim at the target's layout slot | 1 | task-board-phone × 5 | 105 | 5 | 0 | 0 | 12.1 | 0 | — | S73 5 of 5 failed, same state. A dump at the failure: the finger crossing today's list on its way in had already put the lifted card just before `before` (DOM order); aiming at `before` then moved it past (in a sortable list the lifted card takes the place of the card under the finger, after it from above). Fixed: aim chosen from the DOM order (below). The rest of this run and my debug runs after it overlapped with my own still-running mouse-drag stage (same worker copy, same board): not counted. |
| 2026-12-07 13:53 | local | the final `touchDrag` (committed as below), nothing else running | 1 | task-board-phone × 5; the other drag specs; `idea-boards` smoke, scenarios | 110; 69; 47 | 0; 2; 0 | 0 | 0 | 54.4 | 0 | — | S73 5 of 5 in the phone runs. The 2 failures (`daily-items` S28 ×2, 17 min each, the board still loading): **the Mac went to idle sleep on battery** at 14:05:23, between two separately caffeinated runs, and woke at 14:39 (pmset). Rerun at once: `task-board-daily-items` 10 of 10, 52 s. |
| 2026-12-07 14:50 | local (lead) | `b86b44b` after a reseed, caffeinated | 1 | S73 (by title), `--repeat-each=3` | 3 | 0 | 0 | 0 | 0.5 | 0 | — | Stop 4 check, set 1. |
| 2026-12-07 21:58 | local (lead) | same, after a fresh reseed, caffeinated | 1 | S73 (by title), `--repeat-each=3` | 3 | 0 | 0 | 0 | 0.4 | 0 | — | Stop 4 check, set 2. Stop 4 done. |
| 2026-12-07 22:15 | local | Stop 5 items 1–3 (before brewery-solo; committed as below) | 1 | `brewery-board`: the 12 edited files (future, phone, tasks, history, daily, daily-items, dashboard, linked, qa-followups, tablets, follow-ups, task-board-ui) | 119 | 0 | 0 | 0 | 9.9 | 0 | — | Stop 5 correctness check (not parallel safety: that's the lead's probe). Caffeinated as one script. |
| 2026-12-07 22:50 | local | + brewery-solo (committed as below) | 1 | `brewery-solo`; `brewery-board`: task-board-range, -future | 3; 13 | 0 | 0 | 0 | 1.7 | 0 | — | First brewery-solo try: S20 and S23h failed (the original brewer1's board settings, a filter left on from earlier runs, hid tasks from the counts; range/future had reset them around each test); `resetBoardSettingsAroundEach()` added, 3 of 3. |
| 2026-12-07 22:36 | local (lead) | `1ca8c43` | 4 | `brewery-board` alone (**probe 1**), after a reseed | 147 | 82 | 0 | 1 | 9.0 | 0 | — | Stop 5. Triage below ("brewery-board probe 1 triage"): 57 from `cleanupTasks` deleting every `[TEST-TEMP]` task on the board, 19 from a Daily-lock timeout that emptied the Daily card, 3 brewhouse-device, 2 P-number labels, 1 page-vs-read. Log: `rockcut-d71-runs/bb-probe1-20261207-2236.log`; traces `rockcut-ui/test-results/bb-probe-1/`. |
| 2026-12-07 23:01 | local | probe-1 fixes (committed as below), no reseed | 1 | `brewery-board`: daily-items, follow-ups, tablets, linked, range, access, d64-harvest | 55 | 15 | 0 | 0 | 4.5 | 0 | — | All 15 are the Daily-card tests, failing at their start: the dev DB still has probe 1's damage (all four default Daily items retired by the old empty-list restore; checked through the API). The new guard makes them fail at once instead of restoring from a bad list. Needs the reseed before probe 2. |
| 2026-12-07 23:06 | local (lead) | `8168109` | 4 | `brewery-board` alone (**probe 2**), after a reseed | 196 | 33 | 0 | 1 | 7.4 | 0 | — | Stop 5. 82 → 33. Triage below: ~28 from the Daily card still broken from probe 1 (the reseed didn't restore it), 3 own-row positions, 1 exact P-label, 1 `S124` position. Log: `rockcut-d71-runs/bb-probe2-20261207-2306.log`; traces `rockcut-ui/test-results/bb-probe-2/`. |
| 2026-12-07 23:16 | local | probe-2 fixes (committed as below), no reseed | 1 | `brewery-board` -g S23e, S124, S15 (bottom), P99/P100; ExUnit `test/rockcut_api/seeds/` | 4; 93 | 0 | 0 | 0 | 0.5; 0.7 | 0 | — | The non-Daily fixes, and the seed's new default-Daily-items heal (its ExUnit test included). The Daily ones need the reseed. |
| 2026-12-07 23:18 | local (lead) | `273dee1` | 4 | `brewery-board` alone (**probe 3**), after a reseed | 229 | 1 | 0 | 0 | 8.2 | 0 | — | Stop 5. Only tablets S9g (:91): it took the newest entry on the Brewery board's shared History; another worker's Daily untick (by `Jake Brewer W2`) came in on top. Fixed: the newest entry for its own task (by its unique title), and the Taproom tablet test's (:322) the same way. Not run again (after 23:45). Log: `rockcut-d71-runs/bb-probe3-20261207-2318.log`. |
| 2026-12-08 12:47 | local (lead) | `5b61160` | 4, `--repeat-each=2` | `brewery-board` alone (**probe 4**), after a reseed | 458 | 2 | 0 | 0 | 17.2 | 0 | — | Stop 5. Both compared a whole shared day list: drag S14 (:138, `listKeys` equal to `before`) and finish-elsewhere S8a (:58, `listKeys(today)` equal to a later API read); another worker's task came or went between. Fixed with the test's own cards, and the same shape swept (below). Log: `rockcut-d71-runs/bb-probe4-20261208-1247.log`. |
| 2026-12-08 13:12 | local | probe-4 fixes (committed as below) | 4 | `brewery-board`: drag, finish-elsewhere, future, tasks | 32 | 0 | 0 | 0 | 1.4 | 0 | — | Fix check 1 (two earlier tries failed my own new code in "Move up / Move down": a list read before the page drew it, and a poll that passed on an empty list; fixed). |
| 2026-12-08 13:13 | local | same | 4 | same | 32 | 0 | 0 | 0 | 1.5 | 0 | — | Fix check 2. |
| 2026-12-08 13:16 | local (lead) | `fa0fd9f` | 4 | `brewery-board` alone (**probe 5**), after a reseed | 229 | 1 | 0 | 0 | 9.3 | 0 | — | Stop 5. d56 S19 (:129): the linked task's title compared exactly, `P3` → `P2` (another worker's planned batch went). Fixed with the loose title (below). Log: `rockcut-d71-runs/bb-probe56-20261208-1316.log`; traces `rockcut-ui/test-results/bb-probe-5/`. |
| 2026-12-08 ~13:27 | local (lead) | same | 4, `--repeat-each=2` | `brewery-board` alone (**probe 6**), after a reseed | 457 | 3 | 0 | 0 | 19.0 | 0 | — | Stop 5. d56 S19 ×2 (the same P-number), departments S119 at phone width (:533) ×1: the owner's one-day setting reset by S118/S119's `beforeEach` in another worker before the page loaded (below). Same log; traces `rockcut-ui/test-results/bb-probe-6/`. |
| 2026-12-08 13:47 | local | probe-5/6 fixes (committed as below), no reseed, caffeinated as one script | 4 | `brewery-board`: d56, linked, and the seven files with `resetBoardSettingsAroundEach` (departments, follow-ups, multi-assignee, tasks, phone, range, hide-shifts) | 125 | 0 | 0 | 0 | 4.8 | 0 | — | Fix check 1. |
| 2026-12-08 13:52 | local | same | 4 | same | 125 | 0 | 0 | 0 | 5.2 | 0 | — | Fix check 2. `tsc -p tsconfig.e2e.json` clean, lint 0 errors on the touched files, `selector-log --check` up to date (regenerated: a line moved in `schedule.ts`), `pnpm e2e --dry-run` exit 0. |
| 2026-12-08 | local (lead) | `2f53ab0` | 4 | `brewery-board` alone (**probe 7**), after a reseed | 230 | 0 | 0 | 0 | 9.8 | 0 | — | Stop 5. Green. |
| 2026-12-08 | local (lead) | same | 4, `--repeat-each=2` | `brewery-board` alone (**probe 8**), after a reseed | 460 | 0 | 0 | 0 | 18.9 | 0 | — | Stop 5. Green: `brewery-board` at 4 workers green twice (the brief's check). Next: the layout runs (a, b, c). |
| 2026-12-08 14:28 | local (lead) | `ad873fc` | 4 | full `pnpm e2e`, **layout a**, after a reseed | 1165 | 1 | 0 | 0 | 61.9 | 0 | — | Stop 5. Stage 1 19.4 (lane a `production` at 2: 18.5; lane b 19.4), stage 2 10.2, stage 3 23.3, stage 4 8.7, stage 5 0.2; 3 skipped. `production` steps P41–P44 (:129): another worker's bar tooltip (interactive MUI, z-index over the dialog) blocked the step dialog's Close for 30 s; fixed by `clearTooltips` and the sweep (below). Log: `rockcut-d71-runs/layout-a-20261208-1428.log`; results `e2e-results/20261208-142824/`. |
| 2026-12-08 15:30 | local (lead) | same (my uncommitted P41–P44 and sweep edits were being made during it) | 4 (stage 1: 4 + 3 = 7 browsers) | full `pnpm e2e`, **layout b**, after a reseed | 1152 | 14 | 0 | 0 | 61.2 | 0 | — | Stop 5. Stage 1 19.1 (lane a 16.8, lane b 19.1), stage 2 9.9, stage 3 23.1, stage 4 8.8; 3 skipped. 11 `production` (batches P21, P22; fix-cycle-7 AA1; split-select P79–P82, P115; d48-toolbar P119; d56-gantt S16; d64-harvest Undo; followups-4650 N4b; pre-brew S3; templates P15), 2 `chromium` (d52 :30, :61), 1 `timeoff` (dev-fixes :214): nearly all timeouts in both lanes, from 7 browsers at once (lead). Not fixed: the layout's load. Log: `rockcut-d71-runs/layout-b-20261208-1530.log`; results `e2e-results/20261208-153046/`. |
| 2026-12-08 16:33 | local (lead) | `ad873fc` + the uncommitted tooltip sweep and the `KNOWN_FLAKES` line fix (committed after as `8e485b5`) | 4 | full `pnpm e2e`, **layout c**, after a reseed | 1166 | 0 | 0 | 0 | 60.0 | 0 | — | Stop 5. **Green.** Stage 1 `production` alone 8.6, stage 2 9.8, stage 3 9.2, stage 4 23.2, stage 5 8.7, stage 6 0.2; 3 skipped. A first attempt at 16:32 refused before stage 0: `KNOWN_FLAKES` d49-undo-retry :33 no longer a test line after the sweep moved BB1 to :34 (fixed). Log: `rockcut-d71-runs/layout-c-20261208-1633.log`; results `e2e-results/20261208-163351/`. **Decision: c is the default** (below). Next: U6, two green full runs. |
| 2026-12-08 17:52 | local (lead) | `7122faa` | 4 | full `pnpm e2e`, default layout c (**U6 run 1**), after a reseed | 1166 | 0 | 0 | 0 | 57.3 | 0 | — | Stop 5. **Green.** Stage 1 `production` 7.7, stage 2 8.8, stage 3 8.4, stage 4 23.2, stage 5 8.7, stage 6 0.2; 3 skipped. Results `e2e-results/20261208-175244/`. |
| 2026-12-08 18:50 | local (lead) | same | 4 | full `pnpm e2e`, default layout c (**U6 run 2**), after a reseed | 1166 | 0 | 0 | 0 | 58.4 | 0 | — | Stop 5. **Green.** Stages 8.2, 9.5, 8.5, 23.2, 8.7, 0.2; 3 skipped. Results `e2e-results/20261208-185009/`. **U6 met**: green twice, `production` and `brewery-board` at 4 workers, 0 not run. Stop 5 done. |
| 2026-12-08 20:30 | local (lead) | `dcd2268` | 4 | full `pnpm e2e`, default layout c (**Stop 7 final local gate**), after a reseed | 1166 | 0 | 0 | 0 | 57.6 | 0 | — | Stop 7 step 1. **Green.** Stages 7.6, 9.1, 8.5, 23.2, 8.7, 0.2; 3 skipped. Results `e2e-results/20261208-203012/`. |
| 2026-12-08 | local (lead) | `dcd2268` | — | vitest | 664 | 0 | 0 | 0 | — | 0 | — | Stop 7 step 1. 64 files. |
| 2026-12-08 | local (lead) | `dcd2268` | ExUnit | full `mix test`, run 1 | 3,320 | 0 | 0 | 0 (1 excluded, `:workbook`) | 3.6 | 0 | — | Stop 7 step 1 (~213 s). |
| 2026-12-08 | local (lead) | `dcd2268` | ExUnit | full `mix test`, run 2 | 3,320 | 0 | 0 | 0 (1 excluded, `:workbook`) | 3.6 | 0 | — | Stop 7 step 1 (~213 s). |
| 2026-12-08 22:08 | local | `2c22b99` | 4 | `setup` + `production`: gantt-outages, d48-fix-cycle-1, d48-split-select, flags-cips (`npx playwright test … --workers=4`), no reseed | 20 | 0 | 0 | 0 | 0.8 | 0 | — | Stop 7 QA fix-up, GAP 8 (`clearTooltips` after the Gantt dialog closes). 19 tests + setup, all green. Log: `rockcut-d71-runs/qa-fix-gap8-2208.log`. |
| 2026-12-08 22:24 | DEV (lead) | `4b5299f` | 2 | full `E2E_TARGET=dev pnpm e2e --workers=2` (**Stop 7 DEV run 1**), after a DEV reseed | 1165 | 1 | 1 | 0 | 54.8 | 0 | — | Stop 7 step 3. **S138** (`task-board-follow-ups.spec.ts:499`, owner, `brewery-board`) failed and failed its retry: `day-2026-12-07` not found in 5 s after First day → Monday on All departments. Cause: DEV fetch time, not a collision (DEV fix cycle 1 below). S123 flaky (known DEV load). 2 skipped. Stages 0.1 / 7.6 / 6.7 / 13.4 / 20.2 / 6.3 / 0.3. Log: `rockcut-d71-runs/dev-gate-20261208-2224.log`; results `e2e-results/20261208-222432/`. |
| 2026-12-08 23:19 | DEV (lead) | `4b5299f` | 1 | S138 rerun, **mis-filtered** (no `--no-deps`, so `production` ran first); stopped by the lead | 69 | 0 | 0 | 149 (1 interrupted) | 5.1 | 0 | — | Not a result: stopped before `brewery-board`. Log: `rockcut-d71-runs/dev-s138-alone-20261208-2319.log`. |
| 2026-12-08 23:25 | DEV (lead) | `4b5299f` | 1, `--repeat-each=3` | `brewery-board` `--no-deps`, S138 alone | 3 | 0 | 0 | 0 | 0.3 | 0 | — | 3 of 3 alone on DEV. Log: `rockcut-d71-runs/dev-s138-alone-20261208-2325b.log`. |
| 2026-12-08 23:35 | local | `4e05c4f` (the spec as on `4b5299f`) + a temporary 7 s delay on every board-tasks GET (`page.route`, not committed) | 4 | `brewery-board` `--no-deps`, `-g "S13[6-9]"`: **before the fix** | 0 | 4 | 0 | 0 | 0.3 | 0 | — | Reproduces DEV: S138 fails at `:507` (`day-2026-12-07`), as on DEV; S136, S137, S139 the same way. (A first try at 23:34 got 401s: the auth files held DEV's tokens; `setup` re-minted local ones.) Log: `rockcut-d71-runs/dev-fix1-before-slow7s-2335.log`. |
| 2026-12-08 23:35 | local | fix (committed as `a53f726`) + the same 7 s delay on **every** GET | 4, `--repeat-each=2` | same | 4 | 4 | 0 | 0 | 1.1 | 0 | — | S137, S139 2/2. The range checks all passed; S136 (after the reload) and S138 (its second All-departments open) ran out of the 30 s test time with every load 7 s (4–5 in a row). Harsher than DEV, where the first load took 0.4–4 s. Log: `rockcut-d71-runs/dev-fix1-after-slow7s-2335.log`. |
| 2026-12-08 23:37 | local | fix + DEV's pattern: 7 s only on a changed range's GET (`from` ≠ today) | 4, `--repeat-each=2` | same | 6 | 2 | 0 | 0 | 0.9 | 0 | — | **S138 2/2** (24.0, 27.9 s), S137 2/2, S139 2/2. S136 2× out of test time at its last step (Next), after three delayed loads; it never failed on DEV. Log: `rockcut-d71-runs/dev-fix1-after-devpattern7s-2337.log`. |
| 2026-12-08 23:38 | local | `a53f726` (no delay) | 4, `--repeat-each=2` | `brewery-board` `--no-deps`: task-board-follow-ups, task-board-departments, task-board-hide-shifts, task-board-tablets (the lead's owner candidates) | 103 | 1 | 0 | 0 | 3.6 | 0 | — | S136–S140 all green ×2. One failure, not S138's: departments S104 (owner) expected no Daily items on the Taproom board while barMgr's S107–S108 (or S126) had one; an unlocked shared Taproom Daily card ("Found, not fixed"). Log: `rockcut-d71-runs/dev-fix1-after-owner-files-2338.log`. |
| 2026-12-09 00:03 | DEV (lead) | `1afd373` | 2 | full `E2E_TARGET=dev pnpm e2e --workers=2` (**DEV run 2**), after a DEV reseed | 0 | 0 | 0 | — | 0 | 0 | — | Refused before any test (exit 2) by the runner's `impact.ts` self-check: `KNOWN_FLAKES` S123 at `task-board-follow-ups.spec.ts:127`, "not a test or describe line" (moved by `a53f726`). Fixed by the lead in `d44f635`, redeployed. Log: `rockcut-d71-runs/dev-gate2-20261209-0003.log`. |
| 2026-12-09 00:15 | DEV (lead) | `d44f635` | 2 (DEV 2x / 2 GB) | full `E2E_TARGET=dev pnpm e2e --workers=2` (**DEV run 3**), after a DEV reseed | 1167 | 0 | 0 | 0 | 55.4 | 0 | — | **Green. U10 met.** 2 skipped. Stages 0.1 / 7.7 / 6.8 / 14.0 (a 14.0, b 0.1) / 20.0 / 6.5 / 0.3. The 12 copies in `synthetic_status` (U2). Log: `rockcut-d71-runs/dev-gate3-20261209-0015.log`. |
| 2026-12-09 01:11 | DEV (lead) | `d44f635` | 1, `--repeat-each=5`, retries off | S73 (`task-board-phone.spec.ts:573`) alone | 5 | 0 | 0 | 0 | 0.7 | 0 | — | **U7 met** (5 / 5; it also passed in run 3). Log: `rockcut-d71-runs/dev-s73x5-20261209-0111.log`. |
| 2026-12-09 01:12 | DEV (lead) | `d44f635` | 4 | `production` alone (**A1 measurement**), no reseed after run 3 | 207 | 4 | 6 | 0 | 15.6 | 0 | — | Measurement only (A1), not the gate. Failed: d49-pencilled P131/P132, d49-task-list P102, d49-undo-retry BB1, flags-cips P55–P57; flaky: d49-task-list (Show planned), d56-gantt S16, d64-harvest ×3, pre-brew S6. Slower than 2 workers (run 3 stage 1: 7.7 min). **DEV gate runs stay at `--workers=2`.** Log: `rockcut-d71-runs/dev-prod4w-20261209-0112.log`. |

---

## Stop 1: the copies in the seed (spec 3.1)

- `seeds/synthetic.ex`: `worker_copies/0` builds the 12 copies from `@personas` (`@worker_copy_of`
  `brewer1`, `brewer2`, `breweryMgr` × W1–W4): key `<key>W<n>`, email `<local>.w<n>@rockcut-test.com`,
  name `<name> W<n>`, the original's memberships, default flags with `schedulable: false`; each map also
  carries `original` and `worker` for Stop 2's TypeScript mirror. `personas/0` = `base_personas/0` (the
  named ones) ++ the copies, so `setup/1`, `reset_board_settings/0`, `status/0` and `mint_tokens/0`
  cover them without changes. `worker_copy?/1`.
- **Scenario builders:** one loop walks every persona, the `seed.welcome` notification; it now skips the
  copies. Everything else is keyed to named personas. `sync_staff_codes/1` clears every persona's code
  (copies included) before restoring `SYNTHETIC_STAFF_CODES`, so copies have none.
- `test/support/persona_fixtures.ex`: `personas(:all)` uses `base_personas/0`, so the D31 parity suite's
  people are unchanged; copies only by key.
- **Staff codes (for Stop 2):** no brewery-board device spec (`regression/brewery/`, `regression/tasks/`)
  acts with brewer1's, brewer2's or breweryMgr's own code. They make `[TEST-TEMP]` people with codes
  (`staffWithCode` in `production/device.ts` and `task-board-tablets.spec.ts`; `createTempPerson` +
  `apiAs('breweryMgr')` in `task-board-multi-assignee.spec.ts` S222). breweryMgr only *sets* those codes
  through the API, which a copy (a Brewery manager) can do too. Copies get no codes.

**Checks pending (lead):** U1 (`mix rockcut.synthetic.setup` + status locally), U3 (owner's View Schedule
and Scheduler show no copy).

---

## Implementation Details

### Files Created

| File | Purpose |
|------|---------|
| `rockcut_api/test/rockcut_api/seeds/d71_worker_copies_test.exs` | Stop 1 ExUnit |

### Files Modified

| File | Changes |
|------|---------|
| `rockcut_api/lib/rockcut_api/seeds/synthetic.ex` | Stop 1 copies |
| `rockcut_api/test/support/persona_fixtures.ex` | `:all` = named personas only |
| `rockcut_api/test/rockcut_api/seeds/synthetic_test.exs` | counts 20 → 32 |

---

## Testing

Stub: per stop, in Runs.

---

## Stop 2: the copies in the suite (spec 3.2)

- `tests/config/test-env.ts`: the 12 copies generated from `WORKER_COPY_OF` (mirrors `worker_copies/0`),
  `WorkerCopyKey` in `PersonaKey`, `isWorkerCopy()`, `personaName()`, `personaEmail()`,
  `personaInitials()`, `resolvePersona()`; `authFile()` resolves, `authFileOf()` doesn't.
  `auth.setup.ts` checks the mint returned exactly the suite's active personas (copies included).
- **The switch:** `COPYING_PROJECTS` (production, brewery-board) holds the two projects' file patterns;
  `playwright.config.ts` uses them as those projects' `testMatch`. A spec copies when its file matches.
  The file comes from `test.info().file` in a test or hook, and from the stack while the file loads
  (`test.use({ storageState: authFile(…) })`, before any `test.info()`). Why not an env var or a project
  option: a worker knows its parallel index but not its project at load time; `npx playwright test` runs
  every project in one process tree; the runner's stage 2 runs `brewery-board` beside `board-replace`.
  Works the same under `npx playwright test` and `pnpm e2e`.
- **Index:** `TEST_PARALLEL_INDEX` 0–3 → W1–W4, error at ≥ 4. The index is numbered across the whole
  run, not per project (the U8 probe, run beside `chromium`, got W2). Safe while every Playwright child
  that runs a copying project has at most 4 workers (the default on an 8-core Mac); `--workers 5+` on a
  child that runs `production` or `brewery-board` fails loudly. Relevant to Stop 5's lane layout.
- **U8 / U9** (throwaway probe, not committed): a `production` spec, at load and in the test:
  `tests/.playwright-auth/brewer1W2.json` (W2: it ran beside `chromium`; at 1 worker alone, W1);
  `personaName('brewer1')` = `Jake Brewer W2`; `owner` unchanged. A `chromium` spec:
  `tests/.playwright-auth/brewer1.json`, `Jake Brewer`.
- `apiAs()` (`scheduler/helpers.ts`, the only definition; the others re-export it) caches by resolved
  file; `apiAsOriginal()` for putting back what the seed's own person did.

## Stop 2: people lists

Names and initials (production, brewery-board), all "how the expected value is got", not what's checked:

| Spec | Was | Now |
|---|---|---|
| `brewery/task-board-header.spec.ts:75, 88, 114` | "Jake Brewer · …", "Riley Wort · …" | `personaName` |
| `brewery/task-board-history.spec.ts:86, 89` | "Assigned Jake Brewer …", meta | `personaName` |
| `brewery/task-board-multi-assignee.spec.ts:69, 117, 129, 360` | chip, tooltip, menu header, History | `personaName` |
| `brewery/task-board-multi-assignee.spec.ts:77, 107, 393, 506, 507, 536` | `JB` / `RW` | `personaInitials` (copy: `JW`, `RW`) |
| `brewery/task-board-tasks.spec.ts:82` | `JB` | `personaInitials` |
| `tasks/task-board-departments.spec.ts:162` | "Jake Brewer must be a Taproom member" | `personaName` |
| `tasks/task-board-qa-followups.spec.ts:67` | "removed Riley Wort, Morgan Mash" | `personaName` |
| `ui/task-board-ui.spec.ts:97–103` | re-ticked the seed's Daily ticks via `apiAs` (would be the copy) | `apiAsOriginal`, so the seed's "who" stays |
| `production/d48-split-select.spec.ts:186, 187, 257` | menu item, snackbar, tooltip | `personaName` (menu item `exact: true`: `Riley Wort` is a prefix of the copies' names) |
| `production/d49-task-list.spec.ts:65` | "Riley Wort" | `personaName` |
| `production/flags-cips.spec.ts:55, 67` | "Signed off by Jake Brewer" | `personaName` |
| `production/steps.spec.ts:136, 150, 151, 155` | option, aria-label, `RW` | `personaName` (option `exact: true`), `personaInitials` |

`production/gantt.spec.ts:68` (`· JB`) stays: that step is the seed's, assigned to the original brewer1.

People-list specs outside the two projects, run once with the copies present, all green, nothing changed:
`smoke/roles`, `ui/schedule`, `ui/d52`, `ui/layout`, `ui/notification-prefs`,
`scheduler/calendar_feed_rotation`, `scheduler/events_manager`, `scheduler/time_off_conflicts`,
`auth/manager_removes_member`, `auth/profile`, `devices/shared_devices_admin`, `taproom/staff-codes`,
`messaging/channel_urls`, `brewery/route_gating`; the `timeoff` project; `d58/managers`;
`ideas/boards-scenarios`.

**The assignee picker (resolved, Matt's choice A, spec U4 updated in `71e440b`).** The task boards'
picker is the department's roster (`TaskDialog` `members: RosterEntry[]`; `Accounts.list_roster/1` keeps
`schedulable == true`), so a copy is never an option, the same as `hidden`. The tests that pick brewer1 or
brewer2 there pick the **original** instead: `originalId(key)` (`taskBoardHelpers.ts`, through
`apiAsOriginal`), `originalName(key)` and `originalInitials(key)` (`test-env.ts`); expected names and
initials are the original's. Inside the copying projects no other worker signs in as an original, so
this stays worker-safe at 4 workers.

| Test | Change |
|---|---|
| `brewery/task-board-multi-assignee.spec.ts:58` S216 | picks original brewer2; chip `originalName`, initials `originalInitials` |
| `brewery/task-board-multi-assignee.spec.ts:84` (Add dialog) | picks original brewer1 + brewer2 (was "me", the copy) |
| `brewery/task-board-multi-assignee.spec.ts:363` S220 | original brewer1/brewer2 (picker, the 422 call, the step's assignee); `originalInitials` |
| `brewery/task-board-multi-assignee.spec.ts:488` S222 | picks original brewer1 + brewer2; `originalInitials` |
| `brewery/task-board-multi-assignee.spec.ts:566` (phone, back) | picks original brewer2; the task's starting "me" stays the copy |
| `brewery/task-board-recurring.spec.ts:315` S60/S69/S61 | picks original brewer2 |
| `brewery/task-board-recurring.spec.ts:439` G1 | picks original brewer1 (was "me") |
| `brewery/task-board-tasks.spec.ts:66` S7 | picks original brewer1; its My tasks page (`authFileOf`) and notifications (`apiAsOriginal`) are the original's |
| `tasks/task-board-linked.spec.ts:200` P96–P98 | picks original brewer2 |

---

## Stop 3: the global-data collisions (spec 3.3)

**Summary.** `production` alone at 4 workers (U5), 14 probes after a reseed each (the last six with
`--repeat-each=2`): green three times in a row (probes 12–14, 434 of 434, about 18 min against 1 worker's
~20). Every probe failure was found from its trace and fixed at the cause, never with a retry or a wait:

- **Global data a test read whole** (spec §3.3): P131, P36–P39, then what the probes turned up: positions,
  counts and "the new row" over shared lists (tanks, step types, phases, templates, Gantt rows), page
  assertions checked against a later API read instead of what the page drew (`pageSchedules`), and a
  systematic audit of every position and count over a shared list (below).
- **Shared rows a test changed:** the tank order (P2, item 10, P32 under `withTankOrderLock`), the seed's
  Serving 1 (P52 now on its own tank), the built-in Transfer step type (P13 in `production-solo`).
- **The worker's own carried state:** the Gantt view left open by a late save (`resetGanttViewAfter`).
- **Timing at 4 workers:** AA1's Undo window, a move read before its save (gap 11), a press on a
  moving or covered dot (`dragBy`).
- **One app fix** (Matt): the schedule read in one transaction (probe 9's 500).
- `d49-task-list`, P119, P121 and S16 were resolved by the copies (Stop 2). `SHARED_STATE` updated; the
  candidates for `brewery-board` at 4 workers are in "Stop 5 notes".

| Test | Compared against before | Now |
|---|---|---|
| `tanks.spec.ts` P2 | index `before.length - 2` / last in the whole list | its neighbours at the time: after Up, directly above the tank that was above it (in the order the page sent and the API saved, and on the page); after the drag, first and directly above the tank that was first (sent and saved), then first on reload and for brewer2. A save refused as stale (`invalid_order`: another worker added or retired a tank since the page loaded) is retried from a fresh page, up to 3 times |
| `followups-4650.spec.ts` item 10 | the API's list for the tank above | the page's list; checked in the sent and saved order; stale save retried |
| P2 and item 10 together | — | take turns through `withTankOrderLock()` (`production/helpers.ts`, a lock directory in the OS temp dir, a dead holder's taken over): a reorder saves the whole list, so two at once undo each other. Each retires its own tank inside the lock; no order snapshot put back (each moves only its own tank, and one worker's snapshot would undo another's move mid-test). `retireTanks(…, order)` retries a stale reorder |
| `d49-pencilled.spec.ts` P131 | a later API read of every un-muted flag | the newest schedule response the page received (`pageSchedules(page).latest()`), counted as `flagChip` counts (every flag but muted ones) |
| `batches.spec.ts` P36–P39 | `next_batch_number` read just before or just after | the check-off preview the number prompt was filled from (`POST …/steps/<id>/complete`, `preview: true`) |
| `batches.spec.ts` P32 (probes 1, 2) | the target lane under the pointer after the refetch, with other workers' rows above it free to change | unchanged drag; its two tanks go to the top of the order (`tanksFirst`) inside `withTankOrderLock()`, so the refetch changes no row above the target; both retired inside the lock. Probe 1's "follow the target" workaround removed: it failed in probe 2 (the travel rule, below) |
| `tanks.spec.ts` P1 (repeat run) | last in the list | after every tank active before it was added (as P3), on the page after Save and after a reload |
| `tanks.spec.ts` Gantt and Set up (repeat run) | row count against a later API read | the rows against the tanks of the schedule the page drew |
| `tanks.spec.ts` P2 drag (repeat run) | a 1400 px window | the window sized to the whole list before the drag (it uses screen positions) |
| `withTankOrderLock()` (repeat run) | — | the time spent waiting for the lock is added to the test's timeout |
| `templates.spec.ts` P18 (probe 3) | the first template not in a set read before | the Duplicate call's own response (`POST …/templates/<id>/duplicate`, 201) |
| `flags-cips.spec.ts` P52 (sweep) | its CIP = any new CIP in the seed tank Serving 1 (could claim and delete another worker's) | the Add CIP call's own response (`POST …/cips`, 201) |
| `task-board-departments.spec.ts` S107 (sweep) | the Brewery's Daily item count before and after | by id: the seeded Brewery items are all still there, and the Taproom's new item isn't among them |
| `gantt.spec.ts` P20 (sweep) | row count and order against a later API read | the rows against the tanks of the schedule the page drew |
| `gantt.spec.ts` P20 status lines (probe 4) | each tank's status line against a later `schedule()` read | against the schedule the page drew (`pageSchedules`), all lines in one look, retried until they agree |
| `gantt.spec.ts` P47 (probe 4 sweep) | FV4's status line in the tooltip from a read after the page loaded | from the schedule the page drew |
| `gantt.spec.ts` "rows follow the Tanks list order" (sweep) | the rows equal a later Tanks list read | same order over the tanks in both (and at least the seeded ones), Unassigned last |
| `gantt.spec.ts` P46 (sweep run 1) | Expand all checked over a tank list read earlier | the carets the page shows, looked at again if one goes |
| `flags-cips.spec.ts` P52 (lead, after probe 4) | a done CIP on the seed's Serving 1, whose line and flag `gantt` P49–P51 check literally at the same time | a `[TEST-TEMP]` serving tank of its own, marked dirty 8 days ago (the same "Empty · dirty N days · no CIP planned" line and `dirty_no_cip` flag, now checked first); same CIP, "Sani 0 days", flag cleared, Undo. Its CIP goes with its tank (`Made`). Sweep: no other `production` test writes a seed tank's state (CIPs, condition marks, outages, edits and retires all target the test's own tanks); P49–P51 now own Serving 1 alone |
| `d48-fix-cycle-7.spec.ts` AA1 path A (probe 6) | the owner closed the batch dialog, then waited for breweryMgr's steps in a second browser before Undo; the snackbar hides 6 s after the dialog closes | the owner's batch dialog stays open until after the Undo, which keeps the snackbar up (`snackAutoHide`); load, not data: no `test.slow()` (the limit was the 6 s window, not the 30 s test) |
| `pre-brew.spec.ts` DEV gap 11 (probe 11) | read the batch when the move prompt closed (Apply closes it, then posts the move) | waits for the move's own response (`POST /steps/move`, not the preview) and checks 200 first, as `steps.spec` P26. Sweep of all 25 `move-apply` clicks: every other one reads after the snackbar, the write's response, the step dialog closing (only after its write), or with a retrying page check |
| `schedule.ts` `dragBy` (probe 11, P55–P57) | pressed at the element's box read once | presses only when the element is the topmost one at that point, its box read again each try (a fading backdrop, or a re-stacked Unassigned lane, took the press) |
| `d48-toolbar.spec.ts` P119 (probe 1) | the API's tank list read at the start; its first two tanks | two seeded tanks as the mix; the carets the page shows at each check (retried if one goes meanwhile); "open every tank" repeats until none is closed |
| `d49-task-list.spec.ts`, `d48-toolbar` P121, `d56-gantt` S16 | — | resolved by the copies (passed in probe 1) |

`SHARED_STATE` (P32 added as `lock` after probe 2): removed d49-task-list, task-board-linked (brewer1's Show planned batches: the worker's copy),
batches P36–P39 and d49-pencilled P131; task-board-hide-shifts and task-board-ui now name only what's
still shared; added tanks.spec and followups-4650 as `lock` (a new outcome).

## Stop 4: S73 (spec 3.4)

- **Fix 3:** S73 turns its worker's brewer1 copy's Show planned batches off for the test (`PUT
  /api/me/show_planned_batches` as the copy, put back in `afterEach` through `restores`) and first checks
  that no planned-batch card (`task-planned-…`) is in the Unfinished card or today's list.
- **Fix 2, `touchDrag`:** after the long press lifts the card (it waits for the lift, not a time), the
  finger rests at the screen's edge toward the target, so @dnd-kit scrolls the page, until the target
  (`before`'s middle, or the list's bottom edge) is between 30% and 70% of the screen; it used to rest
  until the list's bottom was on screen, which put a `before` near the top on a long list. Then it aims,
  re-reading the boxes each try, until `dropSpot` says the placeholder is there:
  - aiming by **layout slots**: dnd-kit hit-tests the finger against each card's slot without its
    transform (`getTransformAgnosticClientRect`), so a slot is a card's box less the shift it's drawn
    with;
  - choosing the card **from the DOM order**: within a list the lifted card takes the place of the card
    under the finger, after it if the lifted card is above it, before it if below. So the finger goes to
    `before`'s slot when the lifted card is below it, else to the slot of the card just before `before`
    (the lifted card's own when it's already there: the finger crossing the list on its way in often
    puts it there).
- **`dropSpot`** reads order from the DOM: each card's layout slot (`offsetTop`) plus the shift dnd-kit
  set for it (its inline `style.transform`, the target value), not boxes measured mid-drag. It still says
  "still moving" while a card slides: `mouseDrag` reads `before`'s box once the placeholder is last and
  needs nothing shifting then.
- **Other drag users:** `touchDrag` is only in `task-board-phone.spec.ts` (S15 ×2, S72, S73, S74);
  `dropSpot` also serves `mouseDrag` (`task-board-range`, `-daily`, `-daily-items`, `-recurring`,
  `-drag`, `-future`, `tasks/task-board-linked`, `ideas/idea-boards-smoke`, `ideas/boards-scenarios`):
  all green (Runs).
- U7 (DEV 5 of 5) is at the gate.
- **Done (2026-12-07):** S73 locally, two sets of 3 after a fresh reseed each: 3 of 3 and 3 of 3; the
  phone spec 110 of 110 (× 5) and every other drag spec green.

## Stop 5: two lanes at 4 workers (spec 3.5) (done 2026-12-08)

**U6 met** (2026-12-08): two full `pnpm e2e` runs on `7122faa` with the default layout c, each after a
reseed: 1166 passed, 0 failed, 0 flaky, 0 not run (3 skipped), 57.3 and 58.4 min, with `production`
and `brewery-board` at 4 workers (Runs, above). Layout c chosen from the measurement (below).

- **Vite (item 1):** `vite.config.ts` `server.watch.ignored: ['**/e2e-results/**']`, added to Vite 7.3.7's
  own list (`.git`, `node_modules`, `test-results`, its cache), not replacing it. The 13:03 reload wasn't
  reproduced (a new or changed `.html` file under `e2e-results/` reloaded nothing with or without it);
  kept as hygiene. **Tailwind (noted, left as is, lead):** an edit under `tests/` makes Vite push
  `hot updated: /src/index.css` to every open page (Tailwind v4 scans tracked files; `e2e-results/` is
  gitignored, so not scanned). `@source not "../tests"` stopped that but made every test-file edit a
  **full page reload** instead, and dropped one rule from the built CSS (`.grow`, unused in the app,
  picked up from the word in `tests/COVERAGE.md`); reverted.
- **`brewery-board` audit (item 2):** every `.first()`, `.last()`, `.nth()`, index, `slice`,
  `toHaveCount` and length in its specs and helpers, against the shared lists (a day, Future, the
  Unfinished card, the Daily card, History, the Today's tasks card):

| Where | Over | Verdict | Change |
|---|---|---|---|
| `task-board-future` S23c :54, S23f :128 and :130, S23g :155 | Future list, a day | collision ("last", `slice(-2)`) | after every card that was there before (`afterEvery`), and `there` before `f` |
| `task-board-future` S23c, S23g: the page's Future list equal to a later API read | Future list | collision | against the board the page drew (`pageBoards`, new in `taskBoardHelpers.ts`) |
| `task-board-tasks` S6 :60 | today | collision (last of today's own) | after every task of today's that was there before |
| `task-board-phone` S73 :567, :585 | today | collision (`slice(0, 2)`, `slice(0, 3)`: the top of today) | first and second next to each other; then first, late, second consecutive wherever they are |
| `task-board-phone` strip counts (each stop, My tasks, Unassigned) and S23j's Future count | every day, Future | collision (a later API read) | against the board the page drew |
| `task-board-phone` S15 "visitors" | today | collision (a later API read) | the visitors from the board the page drew |
| `task-board-qa-followups` :66 | History | collision (the newest entry on the board) | the newest entry for its own task (`li[data-task-id]`) |
| `task-board-dashboard` S50 | Today's tasks card, Daily, Unfinished | collision | against the board the card drew; its task moved to the top until it's first there; under the Daily lock |
| `task-board-linked` decision 8.3, QA 3 | Today's tasks card (first five) | collision (another worker's top tasks) | moved to the top until the card shows them |
| Daily card: `task-board-daily` (all), `-daily-items` (all), `follow-ups` breweryMgr describe (S127, S128, S133, …), `history` S10 (Daily entries), `task-board-ui` Daily group (S163, S164), `tablets` S43, S50 | the Daily card (items, order, the 12-item cap, each day's ticks): one per board | can't be its own rows | **cross-worker lock** `BREWERY_DAILY` (`tests/regression/workerLock.ts`; the tank-order lock now uses the same module): per test (`lockBeforeEach` / `unlockAfterEach` after the restores), the serial group from `beforeAll` to `afterAll`, single tests `withWorkerLock`. A worker's own stale lock (a skipped afterEach) is taken over |
| S20/S21 (Move all to today), S23h (no overdue anywhere), S23i (empties Future) | every overdue or Future task | can't be made worker-safe | moved to `regression/brewery-solo/unfinished-and-future.spec.ts`: project `brewery-solo`, one worker, runner **stage 5 alone** (after stage 4, not beside d58), original personas (lead) |
| `task-board-drag` `own[0]`, `finish-elsewhere` history length, `multi-assignee` rows by task, recurring lengths, tablets occurrences | the test's own tasks | safe | — |
| `header`, `range` day-title counts, `phone` strip stops, `departments` menus | the range / the UI, not data | safe | — |
| `taskBoardHelpers` `dropSpot`, `LIFTED` counts | the lifted card | safe | — |

- **Config (item 3):** `production` and `brewery-board` without `workers: 1`; their comments say why.
- **Runner (item 4):** stages come from `stagesFor(layout)`; `E2E_LAYOUT=a|b|c` picks stage 1's layout
  (a: `production` lane 2 + lane b the rest; b: `production` 4 + lane b 3; c: `production` alone at 4 as
  stage 1, its old lane-b projects as stage 2, every later stage one up). Default `a` until the measurement,
  then `c` (below). Stage 2 is two lanes: `brewery-board` at 4, `board-replace` the rest. **The index rule
  is enforced:** lanes that run `production` or `brewery-board` have fixed workers (capped by a smaller
  `--workers`); `checkIndexRule` works out every child's workers before anything runs (`--dry-run`
  included) and stops with the lanes over `WORKER_COUNT` (exit 2), and the lane setup checks again on
  the lanes that actually run. The copying projects and the limit come from `tests/config/test-env.ts`
  (`COPYING_PROJECTS`, `WORKER_COUNT`). Checked with a temporary copy whose `brewery-board` lane had 6:
  refused, with the lane named. `--dry-run` now shows `· workers <n>` on each stage line and the layout.
- **`impact.ts` (item 5):** `area-production` and `area-task-boards` say why they're parallel now (source
  D71 Stop 5); `SHARED_STATE` adds the six Daily-card specs (`lock`, `BREWERY_DAILY`) and `brewery-solo`;
  `task-board-ui`'s entry says its serial group holds the lock. `--changed` selects as before (plus
  `brewery-solo` with `brewery-board`, `production-solo` with `production`).
- **Header lines (item 6):** the format is unchanged; `--- E2E stage <n> lane <id>: … · workers <w> ---`
  now also shows for the `brewery-board` stage (lanes a, b), and layout c numbers the stages one higher
  from stage 2 on (`pwwatch.sh`).
- **`KNOWN_FLAKES`:** S73's line (wrong since Stop 4: `pnpm e2e`'s self-check would have refused) and
  S123's, moved by these edits.

## Stop 6: process wording (spec 3.6) (done 2026-12-08)

Docs only, no Playwright. Files changed: `rockcut-ui/tests/RUNNING.md` (Worker copies, Writing a test for
a copying project, times now, `E2E_LAYOUT=a|b` for measuring, the index rule under `--workers=2`, the
`chromium` row, copies in setup and never by hand), `docs/process/test-credentials-policy.md` (the copies
under rule 1; agents act as a copy only through the harness), `rockcut-ui/tests/COVERAGE.md` (the
"one-worker" `production` / `brewery-board` lines; S20/S21, S23h, S23i and P13 in their solo projects;
P52 on its own tank). `docs/process/three_environment_workflow.md` unchanged (no gate step changed; it
names no `--workers`). CLAUDE.md left for close-out.

## Stop 7: gates

**Step 1, the final local gate (lead, 2026-12-08, on `dcd2268`): green.**

- Full `pnpm e2e` at 20:30 after a reseed (layout c, 4 workers): 1166 passed, 0 failed, 0 flaky, 3
  skipped, 0 not run, 57.6 min (stages 1–6: 7.6, 9.1, 8.5, 23.2, 8.7, 0.2). Results
  `e2e-results/20261208-203012/`.
- vitest 664 of 664 (64 files).
- `tsc -b` and `tsc -p tsconfig.e2e.json` clean; `pnpm build` OK.
- Lint: 3 errors (the 3 known `react-hooks` ones, D66 Stop 0 carry-in) + 615 warnings.
- `selector-log --check` up to date, 0 unmarked.
- ExUnit twice: 3,320 passed, 1 excluded, both runs (~213 s each).

Next: step 2 (independent local QA), step 3 (DEV gate).

## Local QA (Stop 7 step 2, 2026-12-08)

**Verdict: PASS WITH GAPS** (independent QA agent, on `9041b95`; code as gated `dcd2268`). Report, with a
repro per gap: `~/src/rockcut-d71-qa/d71_local_qa_report.md`. Ten gaps, one must-fix (a doc), five
should-fix, four minor; no product-code or test failure of D71's own.

**Matt's decision (2026-12-08):** the copies **stay visible** in the Gantt pickers ("Assigned to" and
"Assign to…") and the Idea Board people pickers. No product code changes: spec §2.5 already treats the
copies as ordinary users; only the docs were wrong (spec note added to §2.5).

| Gap | Severity | What was done |
|---|---|---|
| 1 `synthetic.status` doesn't show schedulable / departments | minor | Carried (Found, not fixed) |
| 2 copies in the Gantt and Idea Board pickers | should-fix | Matt: kept as is; documented with GAP 9 |
| 3 a test declared in a helper module gets the original in `apiAs` | minor | Carried (Found, not fixed) |
| 4 `task-board-*` names match `brewery-board` in any folder | minor | Carried (Found, not fixed) |
| 5 RUNNING's `npx` examples use the default workers | should-fix | `--workers=4` on those examples, with why (`cea1c06`) |
| 6 Runs table: missing log citations and minutes | minor | Fixed in the table: probe 4 log, probes 7/8 8.6 and 8.9 min, probes 13/14 log |
| 7 `Schedule.batches/2` reads outside a transaction | minor | Carried (Found, not fixed) |
| 8 four Gantt dialog closes without `clearTooltips` | should-fix | Added in `gantt-outages`, `d48-fix-cycle-1`, `d48-split-select` (2), `flags-cips` (`2c22b99`); the four files 20/20 at 4 workers |
| 9 the policy and RUNNING say the copies are in no assignee picker | **must-fix** | Policy rule 1 and RUNNING "Worker copies": where they don't show (anything from `/api/roster`) and where they do, checked against the code; the rule for tests; spec §2.5 note (`b0f2425`) |
| 10 nothing says how to add a copy or change the count | should-fix | RUNNING "Adding a copy / changing the worker count", every name checked in the code (`0735a8e`) |

On GAP 9's rule: the brief offered "or run in a solo project" as an alternative to expecting the copies.
It isn't one (the copies are rows in the database whichever persona signs in), so RUNNING says a test
that counts people there must expect them in every project.

Checks after the fix-up (on `2c22b99`): lint 3 errors (the known `react-hooks` three) + 615 warnings, as at
the gate; `tsc -p tsconfig.e2e.json` clean; `selector-log --check` up to date, 0 unmarked.

## DEV gate (Stop 7 step 3, 2026-12-08/09): passed

- **Run 1** (22:24, `4b5299f`): 1165 / 1 / 1 (S123, known). S138 failed: DEV fetch time; DEV fix cycle 1.
- **Run 2** (00:03, `1afd373`): refused by the runner's `impact.ts` self-check before any test
  (`KNOWN_FLAKES` S123 at line 127, moved by `a53f726`); the lead fixed it in `d44f635` and redeployed.
- **Run 3** (00:15, `d44f635`, after a DEV reseed, `--workers=2`, DEV at 2x / 2 GB): **1167 passed, 0 failed,
  0 flaky, 2 skipped, 0 not run, 55.4 min.** **U10 met.**
- **S73 ×5** alone on DEV, retries off: 5 / 5. **U7 met.**
- **A1 measurement:** `production` alone at 4 workers on DEV (01:12, no reseed after run 3): 207 passed,
  4 failed, 6 flaky, 15.6 min (2-worker DEV stage 1 in run 3: 7.7 min). **DEV gate runs stay at
  `--workers=2`** (RUNNING says so).
- Verdict: PR #104 comment (https://github.com/rickkoloski/rockcut/pull/104#issuecomment-7545095267).

## brewery-board probe 1 triage (2026-12-07, no fixes yet)

`brewery-board` alone at 4 workers after a reseed: 147 passed, 82 failed, 1 not run (the serial Daily
group's second test after its first failed), 9.0 min (about 22 at one worker). Grouped from the log and
the traces (error, page snapshot, network):

| # | Cause | Tests | Example and evidence | Fix shape |
|---|---|---|---|---|
| 1 | **`cleanupTasks` deletes every `[TEST-TEMP]` task on the board** (±30 days), not only the ids it's given (`taskBoardHelpers.ts:97`: a D38-era leftovers sweep, safe at one worker). At 4 workers each test's `afterEach` deletes the other workers' tasks mid-test: their cards vanish, their writes get 404/410, and `boardWrite` waits for an OK that never comes | ~57 (access, d52, drag, finish-elsewhere, future, multi-assignee, phone, range S19, recurring, tasks, tablets S9g, history filter, linked…) | S40 (`task-board-access:124`): it creates its task as owner, opens the board, and the page shows other workers' `[TEST-TEMP]` tasks but not its own; its cleanup's `DELETE …/tasks/287198` got **410 Gone** (already deleted), then deleted two other workers' tasks (204). The same in S216 (410, then 204 on another's), S9b, S59 | **Own rows:** `cleanupTasks` deletes only the ids it's given (each test already pushes its ids; audit for tasks made through the UI that aren't pushed). The leftovers sweep goes to the reseed (`cleanup_temp` already deletes `[TEST-TEMP]` tasks) or a one-worker teardown |
| 2 | **The Daily lock's wait timed out, and the restore then emptied the Daily card.** `acquire` adds the wait to the timeout only after it gets the lock, so a queue over 30 s fails the test in `beforeEach` (G1). Its `afterEach` still runs `restoreDailyItems(defaults)` with `defaults` empty or stale, and that retires every item. From then on every Daily test sees no items or the wrong ones | 19 (daily-items 3, daily 4, follow-ups' breweryMgr 4 + S126, history S10, task-board-ui S163, tablets S43, header S2, phone S70, departments S104 and S118: the Daily card gone) | G1: "Test timeout … while running beforeEach hook" at `lockBeforeEach`; then follow-ups S127–S133 "`expect(defaults.length).toBe(4)` … Received: 0" | **Lock:** no test timeout while waiting (unlimited, then the test's own time from the moment it's held); the restore runs only in a test that holds the lock and read its `defaults` under it. Maybe also one Daily test file (fewer, longer holds) |
| 3 | **The brewhouse tablet is one shared device** (`breweryDevice`, not copied): its staff-code "Acting as" window and its wrong-code limiter are per device | 3 (tablets S44, S45, the Acting banner) | S45 (a Taproom code refused) found its task already checked: another worker's acting person, or its tasks wiped (cause 1); S44's titles missing its own two tasks | **Lock** around the tablet tests (`brewery-device`), or **solo** (`brewery-solo`), after cause 1 |
| 4 | **P-numbers shift** (any planned batch renumbers them): a linked task's title compared with a label read earlier | 2 (linked P130, P99) | P130: expected `… P4 · FDH`, got `… P5 · FDH` | **Loose labels** (`labelSource` / `said`, as production since D70) |
| 5 | **A page compared with a later API read** | 1 (range S18) | S18: the Unfinished list against `board.unfinished` read after the page loaded | **What the page drew** (`pageBoards`) |

**Fixed (2026-12-07, before probe 2):**
1. `tempTag()` records each tag it makes in the worker (`takeMadeTags`, `carriesTag` in
   `scheduler/helpers.ts`); `cleanupTasks` deletes the ids it's given plus the board's `[TEST-TEMP]`
   tasks whose titles carry **this worker's** tags (tasks made through the UI, a split series' new
   occurrences), never another worker's. The same for `follow-ups`' Daily-item clean-up, which also swept
   every `[TEST-TEMP]` Daily item (on both boards) after each of its tests.
2. `workerLock.ts` waits with no test timeout, then gives the test its own time from the moment it holds
   the lock. `daily-items` and the `follow-ups` breweryMgr describe restore only items they read as the
   defaults under the lock (`readDefaults`); `restoreDailyItems([])` does nothing.
3. **The brewhouse tablet: a lock**, `BREWERY_DEVICE`, around the five describes that use `breweryDevice`
   in `brewery-board` (d52, multi-assignee, d64-harvest, linked, tablets). Not `brewery-solo`: they're
   about 20 tests, and the lock lets them interleave with the rest instead of lengthening the one-worker
   tail. Tablets S43 takes the device lock, then the Daily one; nothing takes them the other way round.
4. Linked P99/P130: the P-number loose (`looseTitle`, `labelSource`).
5. Range S18: against the board the page drew (`pageBoards`).
`SHARED_STATE`: the five device describes (`lock`). The `follow-ups` S123 `KNOWN_FLAKES` line moved to 127.

**Work estimate.** Causes 1 and 2 break any parallel run (2 workers as much as 4), so they're needed
either way: 1 is a helper change plus an audit of tests that make tasks through the UI without pushing
their ids (about 2–3 hours with runs); 2 is small (the lock and the Daily restores, about 1 hour). 3–5 are
small (about 1 hour together). After those, expect a long tail like `production`'s: one shared board
means more coupling (every day list, Unfinished, Future, History, the Today's card), so **4 workers**: the
fixes above, then probe rounds the Stop 3 way, likely 1 to 1½ days. **2 workers**: the same fixes; the
tail shows up about half as often (fewer neighbours at a time), so perhaps half the probe rounds, but the
runtime saving is smaller (about 22 min to roughly 12, against roughly 7–9 at 4). Recommendation: fix
1–5, probe at 4; if two or three rounds still turn up new collisions, settle `brewery-board` at 2 for D71
and leave 4 for later.

## brewery-board probe 2 triage (2026-12-07)

196 passed, 33 failed, 1 not run, 7.4 min (probe 1: 82 failed).

| Cause | Tests | Evidence | Fix |
|---|---|---|---|
| **The reseed never restored the Daily card**: probe 1's cascade retired all four default Brewery Daily items, and the synthetic `setup` deletes `[TEST-TEMP]` items but doesn't reactivate retired defaults (only `reset/0` did, `restore_daily_items`). Every Daily test, and every test that needs the Daily card on the page, failed from the start | ~28 (daily-items 10, daily 5, follow-ups' breweryMgr describe 4, task-board-ui S163, S151 ×2, header S2, phone S70, departments S103, S104, S118, history S10, tablets S43) | daily-items S28, the first Daily test: "the Daily items should start as the four defaults"; the API after the run: Backups, Gravities, Pressures, Temps all `active: false` | **Seed:** `setup` now puts the four defaults back, active and in order, deleting nothing (`heal_default_daily_items/0`; ExUnit in `d71_worker_copies_test.exs`). With probe 1's fixes (no more empty-list restore, own-tag clean-ups), nothing should retire them mid-run again |
| "Last" or "the last three" on a shared list | 2 | future S23e: three other workers' Future tasks after its [a, t, b]; phone S15: another worker's visitor after its visitors | **Own rows:** its cards next to each other / before the visitors, only newcomers between |
| A task's exact position compared | 1 | follow-ups S124: position 3 → 2 (another worker's Taproom task went) | **Own rows:** the day's cards in the same order around it |
| An exact title with a P-number (a second spot missed in probe 1's fix) | 1 | linked P99 :270 | **Loose label** (`looseTitle`) |

`KNOWN_FLAKES` S73's line moved again (to 573) with the phone edit; line-pinned entries break on every edit
above them (a title match would be steadier: a later change, not D71's).

## brewery-board probe 4: whole day lists (2026-12-08)

Every `listKeys(…)` and whole-list `toEqual` in `brewery-board`'s specs and helpers:

| Where | Was | Now |
|---|---|---|
| drag S14 (:126–138) | the day's whole list equal to `before` | its own two cards' order (`orderOf`); "saves nothing" stays the no-move-request check |
| drag S12 (:68) | its card at index 0 | above every card that was on the day before the drag |
| finish-elsewhere S8a (:58) | the screen equal to a later API read of today | the screen against the board the page drew (`pageBoards`), which has its task |
| tasks "Move up / Move down" (:249, and the Down-disabled checks) | the whole day equal to an expected list; Down disabled on its own B (last) | among the cards that were on the day before, B moved above the card that was just above it; Down disabled on the day's last card on the page |
| future S23d (:97) | its three cards as the last three | next to each other in order (as S23e) |
| phone :212, :540, :609; drag `orderOf`; tasks :206; range :66 and future :54 (against `pageBoards`) | neighbours next to each other, or only its own cards | safe (no one else can put a task between two cards they don't know, and new tasks go at the end) |
| helpers `dayTitles`, `futureTitles` | whole lists | not used by any spec |

## brewery-board probes 5 and 6 (2026-12-08)

| Cause | Tests | Evidence | Fix |
|---|---|---|---|
| **An exact P-number in a linked task's title** (a third spot after linked P99/P130) | d56 S19 (:129), all 3 times | expected `… S19 mxf5aw67mktw P3 · FDH`, got `… P2 · FDH`: the title read before "Take off" vs. after the step dialog put it back; another worker's planned batch went between | `looseTitle` / `looseTitleIn` moved to `production/schedule.ts` (P or X, a part's `.n` exact), used in d56 S19 and every linked-task title in `task-board-linked` |
| **A shared persona's board settings** (`owner` isn't copied per worker; `fullyParallel` puts a file's tests in different workers) | departments S119 at phone width (:533), once | the test `PUT` the owner's `all` board `phone_view: day` at 13:33:06; S118 and S119 (started just before it, in other workers) reset the owner's settings in `resetBoardSettingsAroundEach`; the page at 13:33:09 opened in **All days** (pressed in the snapshot), so no `phone-stop-*` strip | `resetBoardSettingsAroundEach` holds a lock per account (`board-settings-<token hash>`, sorted when there are several) from its `beforeEach` reset to its `afterEach` reset. A worker's own copies never wait; shared personas' tests in those files take turns. Lock order: settings (file level) before `BREWERY_DAILY` / `BREWERY_DEVICE` (describe level); nothing takes them the other way round |

**Sweep: exact P- or X-numbers** in every `brewery-board` spec and helper (`.title`, `.label`, `said`/`saying`, `toHaveText`/`toContainText`/`getByText`/a checkbox name with a linked task's title):

| Where | Was | Now |
|---|---|---|
| d56 S19 :129 | `toBe(c.title)` | `toMatch(looseTitle(c.title))` |
| linked P90 :77, P101 :277 (`title()`) | `toBe` with `batch.label` | `title()` returns `looseTitle(…)`, `toMatch` |
| linked decision 8.3 (:371, :378, :382), QA 3 (:398, :410) | brew day's title in `toContainText`, the checkbox's name, `getByText(…, exact)` (a negative check a stale title would pass) | `looseTitleIn` / `looseTitle` |
| linked P99/P100 (:254–268), P130 (:346) | already loose (probes 1–2) | P99/P100 on the shared `looseTitle`; P130 `labelSource` as before |
| linked P95 :196 (`#number`), P130 :339 (P stripped), CIP titles | no P-number | safe |
| dashboard S50 | open tasks' titles | safe: from the board the card drew (`pageBoards`) |
| d64-harvest, tablets, helpers | no linked-task titles or labels compared | safe |

## The stage 1 layout (2026-12-08): c is the default

Full `pnpm e2e` runs at 4 workers, each after a reseed (Runs, above):

| Layout | Stage 1 | Browsers at once | Minutes | Failed | `production` |
|---|---|---|---|---|---|
| a | `production` lane at 2 beside the others | 4 (2 + 2) | 61.9 | 1 (P41–P44, a foreign tooltip; fixed since) | 18.5 |
| b | `production` lane at 4 beside the others at 3 | 7 | 61.2 | 14 (nearly all timeouts, both lanes) | 16.8 |
| **c** | `production` alone at 4, the others as stage 2 | 4 | **60.0** | **0** | 8.6 |

**Decision (lead): c.** The fastest, the only green run, and no lane beside `production` (b's 7 browsers caused its timeouts). Under a and b,
stage 1 waits on its slower lane, so `production`'s own speed-up barely moves the total; c runs
`production` in 8.6 min with no load beside it and the rest in 9.8. Done: `DEFAULT_LAYOUT = 'c'` in
`scripts/e2e.mjs` (a and b stay under `E2E_LAYOUT` for comparison), and the stage numbers in
`playwright.config.ts`, `tests/RUNNING.md`, `tests/config/test-env.ts` and `tests/impact.ts` follow c
(stage 1 `production`, 2 the other `setup`-only projects, 3 `brewery-board` + `board-replace`,
4 `ingredients`, 5 `recipes` + `d58` + `production-solo`, 6 `brewery-solo`, 7 `pwa-update`).

**The P41–P44 tooltip and its sweep** (layout a's failure, fixed in `8e485b5`): the Gantt refetches after
every write, every 60 s and on focus, and Chromium hovers again under a still pointer when the page
redraws, so another worker's bar could slide under the pointer and open its tooltip. A MUI tooltip is
interactive (it stays open while the pointer is on it) and sits over dialogs (1500 vs 1300), so it took
the click on Close for the whole 30 s. `clearTooltips(page)` (`production/schedule.ts`) moves the pointer to the
top bar and waits for no `.MuiTooltip-popper`. It is called in `dragBy`, `dragToLane` and every
`openBatch` (10 specs), and before 16 chart clicks that follow a dialog over the chart or a reload
(`batches`, `d47-qa-fixes`, `d48-fix-cycle-3`, `d48-split-select`, `d49-clean-not-sanitized`,
`d49-pencilled`, `d50-links`, `d64-harvest`), and in `steps` P41–P44. Not needed, and left as they are:
a drag straight into its prompt, a second click in a dialog still open (the backdrop covers the
chart), a previous click off the chart, the pointer on the test's own element, pages without the Gantt
(the template editor), and touch helpers.

## Stop 5 notes

- **Probe 4 sweep, the rest of `production`:** every other page assertion with an expected value from a
  `schedule()` read is about the test's own batches or tanks (filtered by their ids), or the seed
  template (never changed).
- **For `brewery-board` at 4 workers** (seen in the Stop 3 sweep, not changed: they're on the shared
  Brewery board, Stop 5's run decides): `brewery/task-board-future.spec.ts:54` and `:128` (the new or moved
  task is last on the shared Future list), `:129` (`slice(-2)` of a day's cards), and
  `brewery/task-board-daily.spec.ts:125` S26 (ticks every active item on the shared Daily card but the
  last, and counts it).

- `TEST_PARALLEL_INDEX` is numbered across the whole Playwright run, not per project, so the lane
  worker totals must keep every copying worker's index below 4: any child that runs `production` or
  `brewery-board` gets at most 4 workers in all, counting the other projects it runs beside.

---

## Stop 3: P13 in a project of its own (lead, after probe 8)

`lists.spec` P13 renames the built-in Transfer step type to "Rack" for about a second (built-in types
are seed-only, so it can't use a row of its own). Template steps show their type's name live and a batch
step copies it when planned, so it must never run beside a test that plans from a Transfer template or
reads the name. Moved to `regression/production-solo/step-type-rename.spec.ts`, project
`production-solo` (one worker, `dependencies: ['setup', 'ingredients']`, not copying), runner stage 4
beside `recipes` and `d58` (neither reads step types or touches production; `ingredients`, the last
stage before, plans from its own `[TEST-TEMP]` template with no Transfer). `chromium`'s `testIgnore`
excludes the folder; `impact.ts` coupling `production-solo-with-production` (any `production` run takes
it too); `RUNNING.md` stage and project tables. The `steps.spec` `KNOWN_FLAKES` line moved to 52 (the
audit's two added lines).

## Stop 3: the schedule read in one transaction (Matt, after probe 9; spec note `f21e3e2`)

The one app change in D71 (a fix, not new behavior). Probe 9's 500 at `GET /api/production/schedule`:
`Schedule.batches/2` read batches, vessels and steps in separate queries outside a transaction, and with
one SQLite connection (`pool_size` 1 in dev and prod) another request's write could run between two of
them. A planned batch deleted (`Batches.delete_planned/1`: steps, links, vessels in one commit) after the
vessels read and before the steps read came back with vessels and no steps; its part had no fill and no
days, so `start` was nil (`parts.ex:93`), and `Flags.overlaps/2` (`flags.ex:117`) raised
`FunctionClauseError`. Any change that removes a vessel with its steps in one commit (a transfer
removed, Undo of a plan or split) had the same shape. A real user could hit it, rarely: a Gantt refetch
(every minute and on focus; the brewhouse tablet) in the same few milliseconds as someone's delete; that
request failed until the next refetch; no data harmed.

- **Fix:** `Schedule.load/3` reads everything in one `Repo.transaction/1` (the old body is now
  `read/3`); its contract is unchanged (`{:ok, sched}`, `{:error, :range_invalid}`). The queries see one
  moment, and a write waits for the read (about 0.1 to 0.4 s here), as writes already wait for each
  other on one connection. `Signoffs.muted?/1` reads through `load/3`, so it's covered too.
- **Test:** `test/rockcut_api/production/schedule_read_consistency_test.exs`. A `:telemetry` handler on
  the repo's queries starts `Batches.delete_planned/1` in another process right after the
  `batch_vessels` read and gives it up to 300 ms before the read goes on. Without the fix the delete runs
  in between and the load raises probe 9's error and stack; with it the delete waits for the read's
  transaction, and the batch comes back whole (or not at all), with its steps and tank. Plus the range
  check, unchanged.
- **Other multi-query reads on the same data, checked, not changed** (no crash on a mid-read delete;
  at worst one response mixes two moments, gone on the next refetch):
  - `Tasks.board/5` (the Brewery board, also the Gantt's Task list): tasks, then their production steps
    by preload. A step deleted in between leaves that task's `production_step` nil for one response;
    `TaskLink.describe/1` handles nil (the card shows without its step name). Wrapping it would hold the
    one connection for the whole board read (many queries per board, more for All departments).
  - `Schedule.batches/2` from the write responses (`render_write/4`, after the write's own
    transaction) and from `ConditionMarks.parts_in/1`: `production_batch/1` only serializes the lists,
    and `Parts.emptied?/1` is false for a part with no steps, so no crash.

## Stop 3: the audit of positions and counts over shared lists (after probe 8)

Every `.first()`, `.last()`, `.nth()`, index, `toHaveCount` and length in `production/*.spec.ts` and the
`production` helpers, read against one question: is the list one that other workers add to or change
(step types, templates, tanks, phases, batches, Gantt rows, menus of those)?

| Where | Over | Verdict | Change |
|---|---|---|---|
| `lists.spec.ts` P11 (`.last()` of step types) | shared | collision (probe 7) | the new type by its id, after every type active before it was added (`afterEvery`) |
| `lists.spec.ts` new phase (`.last()` of phases) | shared | collision | the same, for phases |
| `d50-brewhouse-device.spec.ts` P106 (`.first()` template link) | shared (a `[TEST-TEMP]` template can sort first and be retired before the click) | collision | the seed template's own link (`templateId('[SEED] Standard ale')`) |
| `gantt.spec.ts` P46 (probe 8) | the worker's own view, carried between its tests | collision with the worker's own earlier test | `resetGanttView()` before each test in `gantt.spec` and `steps.spec` (as `d48-toolbar`, `d56-gantt`); every Gantt-view afterEach now `resetGanttViewAfter(page)`: waits for the page's own view saves (`networkidle`) before resetting |
| `tanks.spec.ts` P1, P2, the Gantt/Set up rows; `gantt.spec` P20, P46 loop, Tanks-order test; `d48-toolbar` P119 | shared | fixed earlier in Stop 3 | (rows above) |
| `tanks.spec.ts` drag `.first()` rows; `followups-4650` rows | shared, under `withTankOrderLock` | safe | — |
| `gantt.spec.ts` `.first()` move-all / move-only link | any link on the page (only ever more) | safe | — |
| `d48-toolbar` `slice(0, 2)` | seeded tanks only (`[TEST-TEMP]` filtered out) | safe | — |
| `schedule.ts` `snack()` `.last()`; `d48-batch-changes` dialog `.last()`; `d48-split-select`, `d50-links` confirm `.last()`; `templates.spec` entry `.first()`, option `.first()`; `pre-brew` entry `.first()` | the test's own page, dialog, template or batch | safe | — |
| `d52-gantt` preview counts; `d49-task-list`, `qa-fixes`, `gantt-outages`, `d48-fix-cycle-*` counts | the seed template (never changed) or the test's own rows | safe | — |
| `helpers.ts` `idOf()` `.first()` | unused by `production` (recipes only) | n/a | — |

`tests/SELECTOR_LOG.md` refreshed (`node scripts/selector-log.mjs`): the fixed `.last()` / `.first()`
rows are gone with the code; the four new prefix locators (`lists` `afterEvery`, `gantt` P20 and P46,
`d48-toolbar` P119) marked intentional with a D71 note. `--check`: up to date, 0 unmarked.

## DEV fix cycle 1 (S138, 2026-12-08)

**Failure.** DEV run 1 on `4b5299f`: S138 (`task-board-follow-ups.spec.ts:499`, owner, `brewery-board`) twice
(first try and retry): after Span → 1 week and First day → Monday on All departments, `day-2026-12-07` didn't
appear in 5 s; the board still showed Today (Tue 12/8) + 14 days. 3 of 3 alone on DEV; green in every local run.

**Cause: DEV fetch time, not a collision.** From both traces (`e2e-results/20261208-222432/stage-3a/*05ab9*`):
- The page saved both settings (`PUT /api/me/board_settings/all` 200; the server answered `span 7,
  first_day monday`) and asked for the right week: `GET /api/boards/all/tasks?from=2026-12-07&to=2026-12-13`.
- That GET took **6.95 s** (first try) and **6.53 s** (retry); the one before it (12/08–12/14) 6.49 s and
  7.14 s. The board keeps drawing the range it has until the new one's tasks arrive, so the 5 s expect
  timed out ~2 s before the week came. The first load (14 days) took 4.1 s and 0.4 s.
- No other request touched the owner's settings in between. The only other `board_settings/all` PUT is
  this test's own afterEach reset, after the failure.
- The code agrees: every `brewery-board` test that writes owner settings (`task-board-departments`,
  `-follow-ups`, `-hide-shifts`, `-multi-assignee`) holds the account's `board-settings-<token>` lock
  (`resetBoardSettingsAroundEach`, D71 probe 6) from its beforeEach reset to its afterEach reset; the other
  owner files there (`-tablets`, `task-board-ui`, `-daily-items`, `-access`) don't change settings. So the
  lead's guess (another owner test changing All's settings meanwhile) can't happen, and no lock or
  `brewery-solo` move was needed.

**Fix (`a53f726`, test only).** `boardRanges(page)` in the spec records each board range the page finished
loading; `loaded(board, from, days)` polls (30 s) until the page has the new range, and only then are the
days checked. A range already loaded counts, so it doesn't hang on a Monday (S136, S138) or a Sunday (S137),
when "First day" asks for nothing new; `reset()` before S136's reload. Applied where a setting or Next
changes the range before a 5 s day check: S138, and the same shape in S136 (pick, reload, Next), S137 (pick,
Next) and S139 (pick, `from` only). RUNNING has the rule (`2f6907e`). No `KNOWN_FLAKES` or `SHARED_STATE`
change: not shared state.

**Evidence.** It doesn't reproduce locally as is (local fetches are fast), so the proof runs add a temporary
7 s delay to the board-tasks GETs (`page.route`, never committed): before the fix S138 fails at `:507` exactly
as on DEV; with the fix and DEV's pattern (only changed ranges slow) S138 passes 2/2. Without the delay,
S136–S140 pass ×2 beside the lead's owner candidates at 4 workers. Rows in the Runs table.

**Lesson.** `a53f726` moved S123's line in `task-board-follow-ups.spec.ts`, and `KNOWN_FLAKES` still named
line 127: the runner's `impact.ts` self-check refused DEV run 2 before any test (fixed by the lead in
`d44f635`). The proof runs used `npx playwright test`, which skips that check. After a change that moves a
test's line in a spec named in `impact.ts`, run `pnpm e2e --dry-run` (the self-check) before handing over.

**Left for the lead** (decided at close-out: see "Matt's decisions").
- **S138's time budget.** With the fix, S138 under DEV's pattern took 24–28 s of its 30 s test timeout (four
  board loads, two of them 7 s). If DEV's fetches are slower than run 1's, it can time out the test instead
  of the expect. Not changed (a longer timeout is a wait); `test.slow()` on S138 is the one-line option.
- **Why DEV's range GETs took 6.5–7 s** while the first load took 0.4–4 s: not investigated (DEV load at
  2 workers plus the other lane; no API logs kept).

## Found, not fixed

- **Gantt drag: a lane change counts the pointer's travel, not the row under it** (probe 2, P32's trace).
  `GanttGrid.tsx:294` (the drop highlight) and `:643` (the drop) treat a bar as changing rows only when
  the pointer has moved more than `TRACK_H / 2` (27 px, scroll included) since the drag began, then take
  the row under the pointer. If a refetch mid-drag shifts the rows (a row above removed or shrunk), the
  pointer can sit over another tank's row less than 27 px from where it started: no highlight, and the
  drop stays in the source tank. P32's own scenario (a refetch mid-drag), with a row above changing
  instead of a tank added below. Matt (2026-12-06): kept as a note, no backlog item. D71 changes no product behavior.
- **DEV fix cycle 1 proof run: the Taproom (and Office, Sales, Owners) Daily card is shared and unlocked in
  `brewery-board`.** `task-board-departments` S104 (owner) expects "Set up Daily checks" (no items) on
  those boards, while barMgr's S107–S108 (same file) and S126 (`task-board-follow-ups`) add Taproom Daily
  items; at 4 workers with `--repeat-each=2` S104 saw "Edit Daily items". Green in every full run and on
  DEV so far. Likely fix: a `TAPROOM_DAILY` lock (`workerLock.ts`, as `BREWERY_DAILY`) on those three
  tests and a `SHARED_STATE` entry. **Matt: not added, watch-only.**
- **S138's time budget on DEV** (DEV fix cycle 1): 24–28 s of 30 under DEV's fetch times; `test.slow()` is the
  one-line option. **Matt: not added, watch-only.**
- **DEV's changed-range board fetch took 6.5–7 s** (DEV run 1; the first load 0.4–4 s). **Matt: not
  investigated.**
- **QA gap 1:** `mix rockcut.synthetic.status` prints only exists / active / authenticates, not a
  copy's schedulable flag, departments and role (U1 was checked by SQL).
- **QA gap 3:** a copy is chosen by `test.info().file`, so a `test()` declared in a helper module gets the
  copy for its page but the original in `apiAs` / `personaName`; none does today, and RUNNING doesn't say
  tests must be declared in the spec file.
- **QA gap 4:** `COPYING_PROJECTS['brewery-board']` matches `task-board-*.spec.ts` in any folder, so such a
  file under `regression/brewery-solo/` would run in both projects. Latent (today's file has another name).
- **QA gap 6:** the record only; fixed in the Runs table (Local QA above).
- **QA gap 7:** `Schedule.batches/2` in `ProductionScheduleController.render_write/4` reads batches,
  vessels, steps and links outside a transaction; a delete in between gives that response a batch with
  no steps. Not the probe-9 500 (nothing there builds parts or flags) and the page refetches.

## Deviations from Spec

- **U4 changed** (Matt, 2026-12-06, choice A): the task boards' picker lists the roster, so tests pick the
  originals there.
- **§2.5 clarified** (Matt, 2026-12-08): the copies show in lists built from department membership (the
  Gantt and Idea Board pickers, channels, Managers, time-off reviewers); dated note in the spec.
- **One product change** (Matt, after probe 9; spec note `f21e3e2`): `Schedule.load/3`'s reads in one
  transaction.
- **P13 and the whole-list board tests** moved to `production-solo` / `brewery-solo` (spec §2.8 kept the
  other single-worker lanes as they were).
- **DEV gate at `--workers=2`** (A1 answered as suggested; the 4-worker DEV measurement confirmed it).

---

## Follow-Up Items

- The watch-only items in "Found, not fixed" (Taproom Daily lock, S138's budget, DEV's changed-range fetch).
- QA gaps 1, 3, 4 and 7 (Found, not fixed).
- Next in the series: D67 → D66 → D69.

---

## Notes

- Line-pinned `KNOWN_FLAKES` entries break whenever a spec's lines move (S73 twice, S123 once): run
  `pnpm e2e --dry-run` after editing a spec named in `tests/impact.ts`.
