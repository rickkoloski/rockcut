# D69: Fermentation — Complete

**Spec:** `docs/current_work/specs/d69_fermentation_spec.md`
**Plan:** `docs/current_work/planning/d69_fermentation_plan.md`
**Branch:** `d69-fermentation` (from `develop`)
**Fallback point:** local tag `pre-d69-2026-12-24` on `ed939fc3` (the plan commit).
**Completed:** 2026-12-27. Stops 0–8 built 2026-12-24/25; local gate PASS, local QA pass 1 and rechecks 1–3 with QA fixes 1–4 through 2026-12-26; the DEV gate on `e6989929` (Playwright, DEV fixes 1–2), the DEV QA pass and rechecks 1–3 with DEV fixes 3–4, final DEV build `876d114c`; merged to `develop` (Matt: close out, 2026-12-27). Matt's Samsung tablet check is still to do, before the prod release.

---

## Summary

### What D69 does (for the release notes)

- **The Fermentation screen** (Brewery → a batch → Open Fermentation, or from the Gantt and the board's linked
  tasks): from Brew day check-off until packaging, in a desktop, tablet (the brewhouse device) and phone layout.
  The header shows the day, the phase and set temperature, what's due today and what's next; Targets; then the
  Log, Readings and Yeast stages and one stage per day with something on it. It refreshes every 12 seconds and
  never overwrites what you're typing.
- **Dry hops and fermenter additions** come from the batch's recipe and are tied to their Gantt step (PDH, FDH,
  Dry hop, Addition, Amylo, Fining). Check a day's group in one go (untick what didn't go in), change an amount or
  lot first, correct or un-check later: stock moves with it. The step checks itself off when its last line is in;
  moving the step on the Gantt moves its lines and their planned need. A line on a day with no step shows "Not on
  the Gantt" with + Add to the Gantt. Lines sum the brewed turns ("4 lb · 2 turns × 2 lb"); + Add addition adds
  something the recipe didn't have.
- **Readings and FG:** + Add reading (gravity in °P or SG as you like, temperature, pH, note), each with its ABV
  and attenuation on the eOG in force then, a table and a chart. Set FG… (from a reading or typed) with History.
  Gravity check takes a reading; the new **FG check** takes a reading and Pass / Fail (Fail can add a retest; Pass
  offers Set FG). Checking off the start of Crash with no FG reminds you, never blocks.
- **OG and eOG:** a ledger from each turn's knockout and the sugars and fruit added since; a turn brewed the next
  day changes the OG and volume from then.
- **Yeast:** + Add to pitch (saved on the batch), plug dumps (+ Plug dump), harvests through D64's Harvest dialog.
- **The batch page** shows Phase, OG / eOG, FG, ABV, attenuation, Next and a Fermentation section; Edit Batch no
  longer takes the seven typed fields (old values stay read-only, "typed before D69"). + Add note writes to the
  batch's one Log.
- **Brewery board warning cards:** a Not ready to use or Short flag shows the day before it's needed (or today,
  once late) with its fix buttons.
- **The brewhouse device** does all of it with a staff code (5 idle minutes).
- **After the deploy (Matt, prod):** in Production → Templates, change the last Gravity check in each template to
  FG check.

### Status

**Complete.** The gate, in order:

- **Local gate:** PASS (Stop 8, 1,391 / 0).
- **Local QA:** pass 1, then rechecks 1 and 2 failed, with QA fixes 1–3. Recheck 3 passed. QA fix 4 covered gap 27
  and the split past an overdue step.
- **DEV Playwright** on `e6989929` (2 CPU / 2 GB, `--workers=2`, reseeded, 139.3 min): 1,390 passed, 12 failed and
  5 flaky. 17 of the 18 passed alone. The last one, `d56-gantt:118`, was a test problem, fixed in DEV fixes 1 and 2;
  the menu itself was right. The DEV-load tests are in `KNOWN_FLAKES` and task 5911.
- **DEV QA** (`~/src/rockcut-d69-devqa/results/`):
  - **pass 1** on `e698992` failed with 12 gaps: 9 real, and gaps 2, 5 and 10 not gaps;
  - **DEV fix 3** fixed the nine (and `d63-fix-1:70` went into `KNOWN_FLAKES`);
  - **recheck 1** on `a55d679` passed all nine and found gap 13 (the chart's °F axis). Its gap 14 was QA's setup;
  - **recheck 2** passed the bittering "Draft 1 made · Open" offer (D72 gap 13 carry-in);
  - **DEV fix 4** fixed gap 13;
  - **recheck 3** on `876d114` passed it, with one new minor gap 15 (the chart hover), backlogged as task 7248 (Matt).
- **Matt's Samsung tablet check (the D72 carry-in): passed 2026-12-28**, after the prod release, on DEV at the hotfix
  build `c1701d82` (the same turn screen as prod), on the D72 turn screen (Altruism #16652, turn 1, backdated Boil time).
  The alarm tone played, the screen stayed on with the filled bell (wake lock), and the tablet has no vibration motor,
  so vibration has nothing to test there.

---

## Runs

Every gate run, full or partial, local and DEV: one row per run. **Misses** = specs a later run failed that the
fix loop's `--changed` didn't select. **Notes:** what the run was for, every failure, and every flaky or possibly
non-deterministic test.

| When (Denver) | Where | SHA | Workers | Projects | Passed | Failed | Flaky | Not run | Min | Reruns | Misses | Notes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 2026-12-24 22:19 | local | work tree = `6df2c031` | 4 | `production`, `d72-lines` + `d72-carry-ins` (`--no-deps`) | 17 | 0 | 0 | 0 | 1.0 | 0 | — | Stop 0 run 1: the two changed specs (15 before + the gap 13 and option B tests). |
| 2026-12-24 22:20 | local | the same | 4 | the same | 17 | 0 | 0 | 0 | 1.0 | 0 | — | Stop 0 run 2. |
| 2026-12-24 22:2x | ExUnit | the same | — | `mix test` (all) | 3,920 | 0 | 0 | 0 (1 excluded) | 4.5 | 0 | — | Same count as D72's last (3,920): one existing test extended, none added. `mix compile --warnings-as-errors` clean. vitest 872 / 872 (90 files; 868 + 4); `pnpm typecheck` clean; lint 0 errors (692 warnings, unchanged). |
| 2026-12-24 22:28 | local (lead) | `8cbbd5ff` | 4 | `pnpm e2e --changed` (full suite: `src/lib/brewDay.ts` is SHARED; a stray empty `rockcut_api_dev.db` at the repo root, no entry, was the second reason; deleted and ignored in `1fb924a8`) | 1,351 | 1 | 0 | 0 (3 skipped) | 59.9 | 0 | 0 | Results `rockcut-ui/e2e-results/20261224-222815/`. The 1: `ingredients/d63-fix-1:70` 360 px Back after deleting (batch), the known 4-worker flake (D72 Runs, 2026-12-22 21:33; task 5911). No D69 code in that page. |
| 2026-12-24 23:30 | local (lead) | the same | default | `ingredients` (`--no-deps`): `d63-fix-1.spec.ts:70` alone (5 pages × 2 widths) | 10 | 0 | 0 | 0 | 0.3 | 0 | 0 | All passed. Stop 0's local check is green. |
| 2026-12-24 23:5x | ExUnit | work tree = `9b0116b4` + the move preview | — | production, planning, fermentation, authz_parity, web controllers, `device_route_matrix_test` | 2,620 | 0 | 0 | 0 | 2.0 | 0 | — | Stop 1: the touched suites before the commits. |
| 2026-12-25 00:01 | local | work tree = `985f6a50` | 4 | `production` (`--no-deps`): `lists.spec.ts` | 4 | 0 | 0 | 0 | 0.2 | 0 | — | Stop 1 run 1: the changed spec (3 + the D69 has_result lock case). |
| 2026-12-25 00:01 | local | the same | 4 | the same | 4 | 0 | 0 | 0 | 0.1 | 0 | — | Stop 1 run 2. |
| 2026-12-25 00:01 | ExUnit | the same | — | `mix test` (all) | 3,952 | 2 | 0 | 0 (1 excluded) | 4.7 | 0 | — | 3,954 = 3,920 + 34 (Stop 1's new and changed tests). The 2: `authz_boundary_test` (a `&1.kind ==` in `fermentation/checks.ex`, fixed in `7f612bf4`; rerun green), and `d72_added_at_test` "HH:MM is the turn's day…", **clock-dependent**: it fails 00:00–00:10 Denver (10 minutes ago as HH:MM is read as today, in the future); the run reached it at 00:05. Not D69 code; rerun after 00:10 below. `mix compile --warnings-as-errors` clean (test and dev). vitest 874 / 874 (91 files; 872 + 2); `pnpm typecheck` clean; lint 0 errors (692 warnings, unchanged). |
| 2026-12-25 00:10 | ExUnit | `7f612bf4` | — | `authz_boundary_test` + `d72_added_at_test` | 22 | 0 | 0 | 0 | 0.1 | 1 | — | The two above, green (00:08 still failed the clock test, as expected inside the window). Full count with both: 3,954 / 3,954. |
| 2026-12-25 00:13 | ExUnit | work tree = `b9f9a0a9` + lead decisions 1.1 | — | the touched suites (production, planning, fermentation, authz_parity, authz_boundary, web controllers, device matrix) | 2,626 | 0 | 0 | 0 | 1.9 | 0 | — | Lead decisions 1.1 (`prompts/d69_lead_decisions_1_1.md`). |
| 2026-12-25 00:16 | ExUnit | the same | — | `mix test` (all) | 3,958 | 0 | 0 | 0 (1 excluded) | 4.6 | 0 | — | 3,954 + 4 (decisions 2 and 3). `mix compile --warnings-as-errors` clean; vitest 874 / 874; `pnpm typecheck` clean; lint 0 errors (692 warnings). |
| 2026-12-25 00:22 | local (lead) | `e25f04c9` (Stop 1 + lead decisions 1_1), reseeded | 4 | **full** Playwright (`pnpm e2e`) | 1,353 | 0 | 0 | 0 (3 skipped) | 54.2 | 0 | 0 | Results `rockcut-ui/e2e-results/20261225-002233/`. Stop 1's local check is green. |
| 2026-12-25 01:51 | local | work tree = `2ebd0b2a` + the UI | default | `production` (`--no-deps`): `d69-ferm-screen` | 7 | 2 | 0 | 0 | 0.7 | 0 | — | Stop 2 run 1. The 2: "staff codes" expected the person and device on a done line made by two Checks (the test was wrong: no shared time or person then; now read from the API); "two people": the group's ⋮ Change dialog didn't hold the live refresh (a bug: MUI focuses the dialog's container, outside `[role="dialog"]`). |
| 2026-12-25 01:52 | local | the same + `inDialog` focus | default | the same | 8 | 1 | 0 | 0 | 0.7 | 0 | — | Run 2: "two people" again; fixed by the group telling the screen its dialog is open (`onDialog`), as D72 counts its dialogs. |
| 2026-12-25 01:53 | local | the same + `onDialog` | default | the same | 9 | 0 | 0 | 0 | 0.6 | 0 | — | Run 3. |
| 2026-12-25 01:54 | local | the same | default | the same | 9 | 0 | 0 | 0 | 0.6 | 0 | — | Run 4. Then the screenshot fixes (the phone title overlap, the phone's clipped Check, the step state not red, "In FV" in the closed line) and a phone assertion. |
| 2026-12-25 01:56 | local | the final work tree | default | the same | 9 | 0 | 0 | 0 | 0.6 | 0 | — | Run 5. |
| 2026-12-25 01:56 | local | the same | default | the same | 9 | 0 | 0 | 0 | 0.6 | 0 | — | Run 6: twice green on the final UI. |
| 2026-12-25 02:01 | local | the same | default | `production` (`--no-deps`): the 8 `d72-*` specs + `d66-brew-turn` | 77 | 0 | 0 | 0 | 4.9 | 0 | — | D72's blocks changed in place (`Stage`, `LineRow`, `TimerBox`, `TargetsTable`, `CorrectDialog`, `stages.ts`, the Gantt prompt): green. |
| 2026-12-25 02:02 | ExUnit | the same | — | `mix test` (all) | 3,965 | 0 | 0 | 0 (1 excluded) | 4.6 | 0 | — | 3,958 + 7 (`d69_screen_test`). `mix compile --warnings-as-errors` clean; vitest 887 / 887 (92 files; 874 + 13); `pnpm typecheck` clean; lint 0 errors (692 warnings, unchanged); `pnpm e2e --changed --dry-run` self-check clean. |
| 2026-12-25 02:09 | local (lead) | `c88907ce` (Stop 2 + lead decisions 2_1 doc) | 4 | **full** Playwright (`pnpm e2e`) | 1,362 | 0 | 0 | 0 (3 skipped) | 55.7 | 0 | 0 | Results `rockcut-ui/e2e-results/20261225-020916/`. 1,362 = 1,353 + the 9 new `d69-ferm-screen` tests. Stop 2's local check is green. |
| 2026-12-25 07:4x | ExUnit | work tree = `1dc10a2b` + the Stop 3 API | — | `fermentation/d69_readings_test`; `authz_parity/fermentation_test` + `test/rockcut_api_web` | 13; 1,414 | 0 | 0 | 0 | 0.6 | 0 | — | Stop 3 API before the UI. |
| 2026-12-25 07:57 | local | work tree + the UI | default | `production` (`--no-deps`): `d69-readings` | 4 | 2 | 0 | 0 | 0.3 | 0 | — | Stop 3 run 1. The 2: the spec expected 200 from add step (it's 201) and a one-word name. Its batch had no OG (No brew record), so ABV never showed: the spec now brews both turns by API with a knockout OG. |
| 2026-12-25 07:58 | local | the same + the spec | default | the same | 0 | 6 | 0 | 0 | 0.4 | 0 | — | Run 2: every test body passed; every cleanup failed (a batch with started turns can't be deleted). Cleanup now un-checks the steps, clears the turns' readings and undoes their starts. The 6 leaked `[TEST-TEMP]` batches (and run 3's 2) removed by a one-off spec, not committed. |
| 2026-12-25 07:59 | local | the same | default | the same | 3 | 3 | 0 | 0 | 0.4 | 0 | — | Run 3. The 3: two cleanups (`done_after_brew`: Brew day must be un-checked last); "+ Add addition" picked an older run's `[TEST-TEMP]` hop with the same label (`.first()`); it matches the exact tagged name now. |
| 2026-12-25 08:01 | local | the same | default | the same | 6 | 0 | 0 | 0 | 0.4 | 0 | — | Run 4. Then the screenshot fixes (the chart's overlapping step labels, its range through the crash, the top and panel gaps, the tablet table's wrapped numbers). |
| 2026-12-25 08:02 | local | the same | default | the same | 6 | 0 | 0 | 0 | 0.4 | 0 | — | Run 5. |
| 2026-12-25 08:04 | local | the same | default | `production` (`--no-deps`): `d69-readings`, `d69-ferm-screen`, `d72-lines`, `d66-readings` | 28 | 2 | 0 | 0 | 1.8 | 0 | — | Run 6 (the screen's and AddLineDialog's specs). The 2: `d69-ferm-screen` "additions" and "staff codes": a step no longer checked itself off. **A bug of this stop**: `opts[:preview] and …` raised when `:preview` wasn't given (every real check-off); `&&` now. `mix test` of fermentation + production then found 2 Stop 1 tests checking off a Gravity check with no reading (decision 10 now requires one; changed). |
| 2026-12-25 08:07 | local | the same + the fix | default | the same | 30 | 0 | 0 | 0 | 1.8 | 0 | — | Run 7. |
| 2026-12-25 08:09 | local | the same | default | the same | 28 | 2 | 0 | 0 | 2.1 | 0 | — | Run 8. The 2: `d66-readings:150` and `:201`, the turn page still on its spinner after 5 s (`openTurnStages`); green in runs 7, 9 and 10 on the same code. **Possibly non-deterministic** (a slow first load at 4 workers). Not a known flake. Then the 5 lint warnings in the new spec fixed. |
| 2026-12-25 08:11 | local | the final work tree | default | the same | 30 | 0 | 0 | 0 | 1.8 | 0 | — | Run 9. |
| 2026-12-25 08:13 | local | the same | default | the same | 30 | 0 | 0 | 0 | 1.8 | 0 | — | Run 10: twice green on the final code. |
| 2026-12-25 08:15 | ExUnit | the same | — | `mix test` (all) | 3,974 | 4 | 0 | 0 (1 excluded) | 4.7 | 0 | — | 3,978 = 3,965 + 13 (`d69_readings_test`). The 4: `authz_boundary_test` (three `kind ==` data filters in `added.ex` / `links.ex`, marked `# authz-boundary: data invariant`) and 3 `need_input_test` query-count caps (+1: the added lines are one more fixed query, not one per batch; caps 21 / 22 / 23). |
| 2026-12-25 08:2x | ExUnit | `69136401` | — | `need_input_test`, `authz_boundary_test`, `fermentation/` | 43 | 0 | 0 | 0 | 0.1 | 1 | — | The 4 green. Full count 3,978 / 3,978. `mix compile --warnings-as-errors` clean; vitest 905 / 905 (93 files; 887 + 18); `pnpm typecheck` clean; lint 0 errors (692 warnings, unchanged); `pnpm e2e --changed --dry-run` self-check clean. |
| 2026-12-25 08:3x | local | work tree = `2cd69323` + decisions 3_2 | default | `production` (`--no-deps`): `d69-readings`, `d69-ferm-screen` | 14 | 1 | 0 | 0 | 0.8 | 0 | — | Lead decisions 3_2 run 1. The 1: the new phone label check; two staggered rows 0.3 px apart at 360 (the SVG scales up a little); rows now 11 apart. |
| 2026-12-25 08:4x | local | the final work tree | default | the same | 15 | 0 | 0 | 0 | 0.8 | 0 | — | Run 2. Screenshots checked (tablet table fits; phone labels staggered) and saved to the lead's `d69s3-shots/`. |
| 2026-12-25 08:4x | local | the same | default | the same | 15 | 0 | 0 | 0 | 0.8 | 0 | — | Run 3: twice green on the final code. |
| 2026-12-25 08:5x | ExUnit | the same | — | `mix test` (all) | 3,978 | 0 | 0 | 0 (1 excluded) | 4.7 | 0 | — | One full run (no API change in 3_2). vitest 908 / 908 (93 files; 905 + 3 label tests); `pnpm typecheck` clean; lint 0 errors (692 warnings, unchanged). |
| 2026-12-25 08:37 | local (lead) | `5efc6d8d` (Stop 3 + lead decisions 3_1, 3_2) | 4 | **full** Playwright (`pnpm e2e`) | 1,367 | 1 | 0 | 0 (3 skipped) | 56.5 | 0 | 1 | Results `rockcut-ui/e2e-results/20261225-083725/`. The 1: `production/steps.spec.ts:98` P34, checking off "Set temp - 58°" (the step that starts the Crash phase) now opens Stop 3's Crash reminder (no FG), so the step dialog stays open. Correct behavior (spec §6.3); the test predates it. **Miss:** the fix loop's runs didn't select `steps.spec.ts` (no coupling from the check-off flow / `steps.ex` Crash rule). |
| 2026-12-25 09:3x | local (lead) | the same | default | `steps.spec.ts:98` alone | 1 | 1 | 0 | 0 | 0.3 | 1 | — | Fails the same way every time: D69's reminder, not a flake. To the builder (lead decisions 3_3). |
| 2026-12-25 09:3x | local | work tree = `5efc6d8d` + the P34 fix | default | `production` (`--no-deps`): `steps.spec.ts` | 8 | 0 | 0 | 0 | 0.3 | 0 | — | Decisions 3_3 run 1: P34 asserts "No FG yet." and picks Check off anyway. |
| 2026-12-25 09:3x | local | the same | default | the same | 8 | 0 | 0 | 0 | 0.3 | 0 | — | Run 2. |
| 2026-12-25 09:37 | local | `ae8900b3` | 4 | `pnpm e2e --changed` (full suite: 15 reasons, e.g. `src/App.tsx`, `src/lib/brewDay.ts`, `src/lib/fermentation.ts` are SHARED) | 1,368 | 0 | 0 | 0 (3 skipped) | 58.9 | 0 | 0 | Results `rockcut-ui/e2e-results/20261225-093739/`. 1,368 = 1,367 + P34. The new `step-check-off-prompts` coupling is in the selection. |
| 2026-12-25 10:3x | ExUnit | `027a2a7f` (before the migration) | — | the 13 D64 / D66 / D72 yeast, harvest and pitch suites | 325 | 0 | 0 | 0 | 0.6 | 0 | — | Stop 4 baseline before `20261225100007_d69_batch_pitches`. |
| 2026-12-25 10:39 | local | the same | default | `production` (`--no-deps`): `d64-harvest`, `d64-harvest-touch`, `d66-yeast`, `d72-pitch-flow` | 32 | 0 | 0 | 0 | 1.8 | 0 | — | Stop 4 baseline Playwright before the migration. |
| 2026-12-25 10:5x | ExUnit | `42b0f045` (the migration run on dev: 0 of 0) | — | `fermentation/`, `migrations/d69_batch_pitches_test`, the 13 yeast suites; device matrix + parity + missing-parent; wrong-type ids + plugs + authz boundary / contracts | 368; 37; 52 | 0 | 0 | 0 | 1.2 | 0 | — | Stop 4 API. The migration test backfills 3 pitches on two batches (one with two turns), then down and up. |
| 2026-12-25 11:01 | local | work tree = `42b0f045` + the UI | default | `production` (`--no-deps`): `d69-yeast` | 3 | 1 | 0 | 0 | 0.2 | 0 | — | Stop 4 run 1. The 1: D64's Harvest dialog asks for the strain when nothing was pitched into the batch (the test's batch had no pitch); the test picks US-05, as a brewer would. |
| 2026-12-25 11:02 | local | the same + the spec | default | the same | 4 | 0 | 0 | 0 | 0.2 | 0 | — | Run 2. |
| 2026-12-25 11:02 | local | the same | default | the same | 4 | 0 | 0 | 0 | 0.2 | 0 | — | Run 3. |
| 2026-12-25 11:03 | local | the same | default | `production` (`--no-deps`): the 4 D64 / D66 / D72 yeast specs | 32 | 0 | 0 | 0 | 1.8 | 0 | — | After the migration and the Pitch form move (`usePitchForm`): the same 32 green. |
| 2026-12-25 11:06 | ExUnit | `1e7aba26` | — | `mix test` (all) | 3,990 | 1 | 0 | 0 (1 excluded) | 5.2 | 0 | — | 3,991 = 3,978 + 13 (`d69_yeast_test` 12, the migration test 1). The 1: `seeds/d72_seeds_test` inserts a pitch with no `batch_id` (fixed); that led to the synthetic clean-up fix (an Add to pitch's lot movement) and its test. |
| 2026-12-25 11:08 | local | `f8346fd0` (rows fit at 800 px) | default | `production` (`--no-deps`): `d69-yeast` | 4 | 0 | 0 | 0 | 0.2 | 0 | — | Runs 4–6 after the screenshot fixes (the done line squeezed the name at 800 px; the stage shots under the sticky header). |
| 2026-12-25 11:09 | local | the same | default | the same | 4 | 0 | 0 | 0 | 0.2 | 0 | — | Run 6. |
| 2026-12-25 11:22 | ExUnit | `a0355058` | — | `mix test` (all) | 3,992 | 0 | 0 | 0 (1 excluded) | 5.2 | 0 | — | 3,992 = 3,991 + 1 (the clean-up test). `mix compile --warnings-as-errors` clean; vitest 918 / 918 (94 files; 908 + 10); `pnpm typecheck` clean; lint 0 errors (692 warnings, unchanged); `pnpm e2e --changed --dry-run` self-check clean. |
| 2026-12-25 11:22 | local | the same | default | `production` (`--no-deps`): `d69-yeast` | 4 | 0 | 0 | 0 | 0.2 | 0 | — | Run 7. |
| 2026-12-25 11:23 | local | the same | default | the same | 4 | 0 | 0 | 0 | 0.2 | 0 | — | Run 8: twice green on the final code. Screenshots saved to the lead's `d69s4-shots/`. |
| 2026-12-25 11:27 | local | `a0355058` | 4 | `pnpm e2e --changed` (full suite: 16 reasons, e.g. `src/App.tsx`, `src/lib/brewDay.ts`, `src/lib/fermentation.ts` are SHARED) | 1,368 | 4 | 0 | 0 (3 skipped) | 58.5 | 0 | 0 | Results `rockcut-ui/e2e-results/20261225-112757/`. 1,372 = 1,368 + the 4 `d69-yeast` tests. The 4: `d48-fix-cycle-4:29` X2 (known flake: another worker's batch in the lane), `task-board-departments:220` S104 (a board already had Daily items), `d63-fix-1:70` (known 4-worker flake, task 5911), and `recipes/stop7:698`, the 42-line Brew Log on 3 pages, not 2 (next row). |
| 2026-12-25 12:27 | local | the same | 1 | the 4 alone (`--no-deps`, each in its project) | 12 | 1 | 0 | 0 | 1.5 | 1 | — | X2, S104 and `d63-fix-1:70` pass alone. `stop7:698` fails again: **test data, not Stop 4 code**. Its 42-line step adds every water salt in the DB to the recipe, and the dev DB has 53 `[TEST-TEMP]` water salts (27 made by this run alone, mostly "D72 6e / 7b … gypsum"), so the salt rows push the log to 3 pages. Each full run adds more. LEAD: a reseed; D72's specs leak their water salts. |
| 2026-12-25 12:31 | local (lead) | `316f9588` (Stop 4), reseeded (926 `[TEST-TEMP]` products → 0) | 4 | **full** Playwright (`pnpm e2e`) | 1,372 | 0 | 0 | 0 (3 skipped) | 55.8 | 0 | 0 | Results `rockcut-ui/e2e-results/20261225-123108/`. Stop 4's local check is green. Lead decisions 4_1 in `prompts/`. |
| 2026-12-25 ~13:20 | local | Stop 5 work (before `a1394a46`) | default | `production` (`--no-deps`): `d69-og` | 0 | 3 | 0 | 0 | 0.2 | 0 | — | First run: the fixture read the `added_lines` answer as 201 with the key under `data`; it is 200 with `key` on top. Fixture fixed. |
| 2026-12-25 ~13:30 | local | `efb97a45` | default | `production` (`--no-deps`): `d69-og`, `d69-readings`, `d69-ferm-screen` | 18 | 0 | 0 | 0 | 1.0 | 0 | — | Stop 5's new spec with its neighbours. |
| 2026-12-25 ~13:40 | local | the same | default | `production` (`--no-deps`): `d69-og` | 3 | 0 | 0 | 0 | 0.2 | 0 | — | Twice green. Screenshots in `d69s5-shots/`. |
| 2026-12-25 13:57 | local | `e379b4d6` | 4 | `pnpm e2e --changed` (full suite: 16 reasons, e.g. `src/App.tsx`, `src/lib/brewDay.ts`, `src/lib/fermentation.ts` are SHARED) | 1,375 | 0 | 0 | 0 (3 skipped) | 55.9 | 0 | 0 | Results `rockcut-ui/e2e-results/20261225-135715/`. Counts as Stop 5's full local check (lead decisions 5_1, item 2). |
| 2026-12-25 14:54 | local | phone fix, first try | default | `production` (`--no-deps`): `d69-og`, `d69-readings`, twice | 8 + 8 | 1 + 1 | 0 | 0 | 1.1 | 0 | — | The new 360 px check (decisions 5_1, item 1) failed both runs: scrollWidth 446. The name column didn't wrap (the table's `nowrap` rule outranks a cell's own sx). |
| 2026-12-25 14:57 | local | `9923431a` | default | the same, twice | 9 + 9 | 0 | 0 | 0 | 1.1 | 0 | — | Twice green. The note fits at 360 (names wrap, When shows the time only, no Extract column). New `og-targets-phone.png` in `d69s5-shots/`. |
| 2026-12-25 15:12 | local | Stop 6 work | default | `production` (`--no-deps`): `d69-batch-page` | 4 | 0 | 0 | 0 | 0.3 | 0 | — | Run 1. The tablet shot showed a new note below entries made seconds before it (the dialog sent its minute); fixed to send "now" when the time is left alone, and the spec checks it's the newest. |
| 2026-12-25 15:17 | local | `8e18e89a`…`df4368cd` (as committed) | default | the same | 4 | 0 | 0 | 0 | 0.2 | 0 | — | Run 2. |
| 2026-12-25 15:18 | local | the same | default | the same | 4 | 0 | 0 | 0 | 0.2 | 0 | — | Run 3: twice green on the final code. Screenshots in the lead's `d69s6-shots/`. |
| 2026-12-25 15:20 | ExUnit | the same | — | `mix test` (all) | 4,006 | 0 | 0 | 0 (1 excluded) | 12.9 | 0 | — | `mix compile --warnings-as-errors` clean; vitest 935 / 935 (96 files); `pnpm typecheck` clean; lint 0 errors. |
| 2026-12-25 15:20 | local | the same | 4 | `pnpm e2e --changed` (full suite: 17 reasons, e.g. `src/App.tsx`, `src/lib/batchPage.ts`, `src/lib/brewDay.ts` are SHARED) | 1,378 | 1 | 0 | 0 (3 skipped) | 58.8 | 0 | 0 | Results `rockcut-ui/e2e-results/20261225-152003/`. 1,382 = 1,378 + 4 `d69-batch-page`. The 1: `d63-fix-1:70` (known 4-worker flake, task 5911). |
| 2026-12-25 16:20 | local | the same | 1 | `ingredients` (`--no-deps`): `d63-fix-1.spec.ts:70` alone | 10 | 0 | 0 | 0 | 0.3 | 0 | — | Passes alone. |
| 2026-12-25 16:35 | local | 6_1 fix round (before commit) | default | `production` (`--no-deps`): `d69-batch-page`, `d66-batch-page` | 10 | 0 | 0 | 0 | 0.5 | 0 | — | Run 1: the new list / Dashboard test, the 800 px Turns check, no "· None" in the Log. |
| 2026-12-25 16:38 | local | the same + `BatchListValues` moved to `types.ts` (types only) | default | `production` (`--no-deps`): `d69-batch-page` | 5 | 0 | 0 | 0 | 0.3 | 0 | — | Run 2. |
| 2026-12-25 16:40 | local | the same | default | the same | 5 | 0 | 0 | 0 | 0.3 | 0 | — | Run 3: twice green. New `batches-list-desktop.png`, `brewery-dashboard-desktop.png`, `batch-page-tablet.png` in `d69s6-shots/`. ExUnit `fermentation` + `production` + boundary 699 / 699 (after a clause-order fix for warnings-as-errors); batch controller tests + `d69_list_values_test` 53 / 53; vitest 937 / 937; typecheck clean; lint 0 errors; `--changed --dry-run` self-check clean. No full run (Stop 7's). |
| 2026-12-25 16:20–16:52 | local | Stop 7 work → `11a9e7b6` | default | `brewery-board` (`--no-deps`): `task-board-d69-warnings`, 4 rounds of two | 7 × 8 | 0 | 0 | 0 | ~0.6 each | 0 | — | Green every run; between rounds the note's dark tooltip and the shots with animations off. Screenshots in the lead's `d69s7-shots/`. |
| 2026-12-25 ~17:00 | ExUnit | the same | — | `mix test` (all) | 4,026 | 0 | 0 | 0 (1 excluded) | — | 0 | — | `mix compile --warnings-as-errors` clean; vitest 942 / 942 (98 files); `pnpm typecheck` clean; lint 0 errors. |
| 2026-12-25 16:59 | local | `11a9e7b6` + the record | 4 | `pnpm e2e --changed` (full suite: 19 reasons, e.g. `src/App.tsx`, `src/lib/batchPage.ts`, `src/lib/brewDay.ts` are SHARED) | 1,385 | 2 | 0 | 0 (3 skipped) | 58.6 | 0 | 0 | Results `rockcut-ui/e2e-results/20261225-165914/`. **Stop 7's and 6_1's full local check** (lead decisions 7_1 #4). Both failures **flakes**: `production/d48-fix-cycle-4:29` X2 (known flake: timing) and `ingredients/d63-fix-1:70` 360 px Back after deleting (brand) (the known 4-worker flake, task 5911). Neither touches Stop 7 code. |
| 2026-12-25 18:00 | local | the same | default | `ingredients` (`--no-deps`): `d63-fix-1` "Back after deleting" × 2; `production` (`--no-deps`): `d48-fix-cycle-4` "X2 and the lock" × 2 | 20 + 2 | 0 | 0 | 0 | 0.7 | 0 | — | Both flakes pass alone (`--repeat-each=2`). A first try with `file:line` filters selected 652 tests and was stopped at 221 passed; no failures. |
| 2026-12-25 18:13 | ExUnit | 7_1 #3 (before commit) | — | `warnings_test` + the 26 files naming Flags, TurnSentences, `display_name` or the two flags | 12; 355 | 0 | 0 | 0 | 0.4 | 0 | — | `mix compile --warnings-as-errors` clean; `pnpm typecheck` clean; the spec lints clean. |
| 2026-12-25 18:13 | local | `94f09e73`, `b316069f` (as committed) | default | `brewery-board` (`--no-deps`): `task-board-d69-warnings`; `production` (`--no-deps`): `d67-fixes`, `d67-planned-need`; twice | 8 + 12, 8 + 12 | 0 | 0 | 0 | 1.9 | 0 | — | Twice green. Then the device test alone for the retaken `d69s7-800.png` (1 passed): the seed's cards read "[SEED] Sample Dextrose Dry short 60 lb". No full run (Stop 8's). |
| 2026-12-25 18:2x | ExUnit | Stop 8 work (before `6ab720de`) | — | `seeds/` (all 9 files) | 109 | 3 | 0 | 0 | 1.5 | 0 | — | Stop 8: the three expected by the reseed (sixteen tanks, the Lager's FG check, brewed [SEED] Galactic batches with a recipe); tests updated; then `seeds/` green and `d69_seeds_test` 8 / 8. |
| 2026-12-25 18:3x | local | `b9ffb037` + the GAP tests (work tree), reseeded | default | `production` (`--no-deps`): `d69-readings`, `d72-brew-log`, `d72-stop7b`; `recipes`: `stop7` gap 14; twice | 14 + 1, 16 + 1 | 3, 1 | 0 | 0 | 2.2 | 0 | — | Stop 8 run 1. The new tests' mistakes (the retest is "FG check - retest"; the Summary's FG has no ABV and its note is "typed before D69") and **a bug**: the SG viewer saw the Log stage's "Newest: …" in °P (fixed in `e07f3b46`). Leftovers after: water salts 0 (the leak's fix holds). |
| 2026-12-25 18:4x | local | `e2716105` (as committed) | default | the same + `d69-ferm-screen`; twice | 26 + 1, 26 + 1 | 0 | 0 | 0 | 2.0 each | 0 | — | Stop 8 runs 2–3: twice green on the final code. Leftovers after: products 48, ingredients 116, recipes 88, water salts 0. |
| 2026-12-25 18:44 | ExUnit | `b10d5f76` | — | `mix test` (all) | 4,036 | 0 | 0 | 0 (1 excluded) | 5.4 | 0 | — | 4,036 = 4,026 + 8 (`d69_seeds_test`) + 2 changed. `mix compile --warnings-as-errors` clean; vitest 943 / 943 (98 files); `pnpm typecheck` clean; lint 0 errors (692 warnings, unchanged); `--changed --dry-run` self-check clean. |
| 2026-12-25 19:57 | local | `6eb37d6d` | 4 | `pnpm e2e` (Stop 9 lead gate, after a reseed) | 1,391 | 0 | 0 | 0 (3 skipped) | 58.1 | 0 | 0 | Results `rockcut-ui/e2e-results/20261225-195750/`. **Local gate PASS.** Left on the dev DB: water salts 0 → 0. (The first try at 19:55 stopped at the self-check on a stale `KNOWN_FLAKES` line; fixed in `6eb37d6d`.) |
| 2026-12-25 18:50 | local | `b10d5f76` + the COMPLETE doc, reseeded | layout c, 4 workers | `pnpm e2e --changed` (full suite, 22 reasons) | 1,387 | 4 | 0 | 3 | 58.6 | 0 | — | Stop 8's full check. 3 from the reseed's FG check in the [SEED] ale template: P25 and minor 9 count 9 following steps (were 8), M1 clicked a field the extra row had moved (measured again); fixed in `0ddbfb95`. `d63-fix-1` "Back after deleting (brand)" passed twice on its own (a flake; not D69's). Leftovers 0 → 229 products, 187 ingredients, 1 water salt, 235 recipes: the salt was `d65-stop2`'s, whose UI-made products weren't tracked (fixed: `adoptProduct`). |
| 2026-12-25 19:50 | local | `0ddbfb95` (as committed) | default | `d47-qa-fixes`, `steps`, `d63-fix-1`, `d65-stop2`, twice | 18 + 24, 18 + 24 | 0 | 0 | 0 | ~4 | 0 | — | The four and the salt fix, twice green (M1 alone twice after its fix). No new water salt. |
| 2026-12-25 23:2x | ExUnit | QA fix 1 work (before `cddca71e`…`22817e35`) | — | `fermentation/`, `planning/`, `production/`, `ingredients/`, web controllers | 780; 2,165; 1,964 | 0 | 0 | 0 | ~1.8 each | 0 | — | QA fix 1 gaps 1, 8, 16, 9 and 7 against their neighbours; each new test failed before its fix (gaps 1 and 8 checked by reversing the patch: 0 / 3). |
| 2026-12-25 23:2x | local | `cbdecf44` + gap 2 (work tree) | default | `production` (`--no-deps`): `d69-ferm-screen` | 11 | 0 | 0 | 0 | 0.7 | 0 | — | QA fix 1 run 1: the 2 new group Check tests (desktop, the device with a staff code and the 48 px checks). |
| 2026-12-25 23:3x | local | `9eae8161` + the work tree | default | `production` (`--no-deps`): `d69-og`, `d69-batch-page` | 9 | 0 | 0 | 0 | 0.5 | 0 | — | The new GAP 6 test (a typed FG) with its neighbours. |
| 2026-12-25 23:2x–23:3x | local | `9eae8161` | 4 | `production` + `brewery-board` (`--no-deps`): every `d69-*`, `d72-*`, `d66-brew-turn`, `d66-readings`, `d66-batch-page`, `task-board-d69-warnings` | 130 | 0 | 0 | 0 | 7.4 | 0 | — | QA fix 1 before the migration (touch theme, the After brew day stage, Not saved · Retry, the warning card). |
| 2026-12-25 23:33 | local | `d56ca829` (after the lead migrated `20261225230001`) | 4 | the same 130 | 130 | 0 | 0 | 0 | 7.9 | 0 | — | Final run 1 (L12 amended). vitest 948 / 948 (99 files; 943 + 5); `pnpm typecheck` clean; lint 0 errors (692 warnings, unchanged). |
| 2026-12-25 23:4x | ExUnit | `d56ca829` | — | `mix test` (all) | 4,048 | 1 | 0 | 0 (1 excluded) | 5.5 | 0 | — | 4,049 (the doctest included) = 4,036 + 13 (12 `d69_qa_fix_1_test`, 1 `d69_og_test`). The 1: `migrations/d69_batch_pitches_test` rolled back one step after migrating to the newest, so it reverted the new `d69_batch_note_client_id`; it rolls back to its own version now (`8e8f1190`): `migrations/` 87 / 87, so the full count 4,049 / 4,049. `mix compile --warnings-as-errors` clean. |
| 2026-12-25 23:49 | local | `8e8f1190` | 4 | the same 130 | 130 | 0 | 0 | 0 | 8.2 | 0 | — | Final run 2: twice green on the final code. `pnpm e2e --changed --dry-run` self-check clean (the full suite: shared files changed). |
| 2026-12-26 00:00 | local | `f60b3951` | 4 (layout c) | `pnpm e2e --changed` (the full suite: 27 shared files), `e2e-results/20261226-000009/` | 1,385 | 2 | 0 | 12 | 57.1 | 0 | — | QA fix 1's `--changed` run. The 2: `gantt.spec` P49–P51 and P46, the seed's day: the DB was seeded on 12-25 and the run started at 00:00, so the seed's "set to 58° today" step (Fri Dec 25) was late ("58° change late", `data-state="late"`). After a reseed (`mix rockcut.synthetic.setup`, 00:58) `gantt.spec` 9 / 9 (00:59). Left on the dev DB: products 380 → 609, ingredients 446 → 635, recipes 391 → 622, water salts 0 → 0. |
| 2026-12-26 01:5x–02:1x | ExUnit | QA fix 2 work (before `ec4989b2`…`e415629a`) | — | `d69_qa_fix_2_controller_test`, `d69_qa_fix_2_test`; `fermentation/`, `planning/`, `production/`, web controllers | 7; 8; 2,024 | 0 | 0 | 0 | ~1.7 | 0 | — | QA fix 2. Each new test was run with its lib change reversed: gaps 1/17/20 6 / 7 failed (the 7th, the never-corrected sentence, passed before too), gap 19 6 / 6, the eOG line and ABV 2 / 2. |
| 2026-12-26 02:0x | local | `ec4989b2` work tree | 4 | `production` (`--no-deps`): `d69-ferm-screen` -g "QA fix" | 4, then 2 / 2 failed with the API fix reversed, then 1 (two tabs) | 0 | 0 | 0 | ~0.3 each | 0 | — | Gap 1's lost-answer tests (desktop, device) and gap 20's two pages. |
| 2026-12-26 02:1x | local | `6447f93b` work tree | 1 | `brewery-board` (`--no-deps`): `task-board-d69-warnings` -g "QA fix 2" | 1, then 1 failed with gap 19's fix reversed | 0 | 0 | 0 | 0.2 | 0 | — | Gap 19's split test. |
| 2026-12-26 02:17 | ExUnit | `e415629a` | — | `mix test` (all) | 4,061 | 2 | 0 | 0 (1 excluded) | 5.6 | 0 | — | 4,063 = 4,048 + 15 (7 + 8 new). The 2: `authz_boundary_test` (two new data rules unmarked; fixed in `39a8633f`, 2 / 2 after) and `seeds/synthetic_test` "Brewery task board (D38)…": **depends on the date and was there before QA fix 2** (it fails with all of `lib` since `a36c533e` reversed; passed on 12-25). vitest 950 / 950 (99 files; 948 + 2); `pnpm typecheck` clean; lint 0 errors (692 warnings, unchanged). |
| 2026-12-26 02:2x | local | `39a8633f` | 4 | `production` + `brewery-board` (`--no-deps`): every `d69-*`, `d72-*`, `task-board-d69-warnings` | 115 | 0 | 0 | 0 | 6.3 | 0 | — | QA fix 2 targeted run 1. |
| 2026-12-26 02:3x | local | `39a8633f` | 4 | the same 115 | 115 | 0 | 0 | 0 | 6.4 | 0 | — | QA fix 2 targeted run 2: twice green. Reseeded at 02:38 (`mix rockcut.synthetic.setup`); `--changed --dry-run` self-check clean (the full suite). |
| 2026-12-26 02:38 | local | `39a8633f` + this doc | 4 (layout c) | `pnpm e2e --changed` (the full suite: 27 shared files) | 1,400 | 0 | 0 | 3 | 56.8 | 0 | — | QA fix 2 gate, after the 02:38 reseed. `e2e-results/20261226-023842/`. |
| 2026-12-26 04:4x | ExUnit | QA fix 3 gap 25 (before `861d8ac4`) | — | `d69_list_values_test`; then with the old `ListValues` | 7; 6 | 0; 1 | 0 | 0 | 0.1 | 0 | — | Gap 25's two new cases; the no-knockout one failed with `list_values.ex` reversed (Ferm Start today). Then `fermentation/`, `authz_boundary`, the batch controller tests and `seeds/` 215 / 216: the date-dependent `seeds/synthetic_test` "Brewery task board (D38)…" (QA fix 2's Follow-Up). |
| 2026-12-26 04:4x | local | the same | 1 | `production` (`--no-deps`): `d69-batch-page` -g "GAP 25", after then before | 1; 0 | 0; 1 | 0 | 0 | 0.2 | 0 | — | Before: "2026-12-26" for "2026-12-19", QA's symptom. |
| 2026-12-26 04:5x | local | gap 22 work tree | 1 | `production` (`--no-deps`): `d69-ferm-screen` -g "QA fix 3" (the retry test alone) | 1 | 0 | 0 | 0 | 0.3 | 0 | — | The single-line retry on the device passed as the code stood: the replay itself was fine. |
| 2026-12-26 04:5x | local | the same + the refresh test | 2 | the same (2 tests) | 1 | 1 | 0 | 0 | 0.5 | 0 | — | Before: the refresh test failed (no ✓ in 20 s). A third run with temporary logging (removed) showed one GET in 15 s and the screen held: `focusHeld` stuck from the staff-code dialog. |
| 2026-12-26 05:0x | local | gap 22 fix (work tree) | 2 | the same | 1, then 2 | 1, then 0 | 0 | 0 | 1.5; 0.4 | 0 | — | After: the refresh test's checks passed; its last step (`doneActing`) found no banner, since a write with no answer never confirmed the code. That step was replaced by "no banner"; then 2 / 2. |
| 2026-12-26 05:0x | ExUnit | gap 23 work tree | — | `d69_qa_fix_3_controller_test`, QA fix 2's controller test, `fermentation/`, the device route matrix, `authz_boundary` | 137 | 0 | 0 | 0 | ~0.5 | 0 | — | The sweep found QA's 500 and two more (a map `lock_version` on readings and pitches). Rerun on the pre-gap-23 code at 05:28: 4 / 6 failed. |
| 2026-12-26 05:0x | local | gap 24 work tree | 1 | `production` (`--no-deps`): `d69-batch-page` -g "GAP 24", 3 runs, then before | 0, 0, 1; 0 | 1, 1, 0; 1 | 0 | 0 | ~0.2 each | 0 | — | Run 1: my test split on brew day (`split_before_brew`), moved to tomorrow. Run 2: the test passed, the spec's cleanup failed on an API refusal I had added (no un-check of a split parent's check); refusal dropped. Run 3 green. Before: no Recipe row (QA's symptom); its cleanup also failed on the old code (yeast pitched, turn 2's start); the reseed cleared it. |
| 2026-12-26 05:0x | local | gap 26 work tree | 1 | `brewery-board` (`--no-deps`): `task-board-d69-warnings` -g "QA fix 3", after then before | 1; 0 | 0; 1 | 0 | 0 | 0.2 | 0 | — | Before: no card on today. |
| 2026-12-26 05:0x | ExUnit | gaps 22–26 work tree | — | `planning/`, `production/`, `fermentation/`, web controllers, `authz_boundary` | 2,042 | 1 | 0 | 0 | 1.8 | 0 | — | The 1: `authz_boundary` on the new `&1.kind == :later` (a data rule); moved into `in_window?/2` with the marker, 21 / 21 after (with `d69_qa_fix_3_test`, `warnings_test`). |
| 2026-12-26 05:1x | ExUnit | `c8c2a805` | — | `mix test` (all) | 4,079 | 1 | 0 | 0 (1 excluded) | 5.6 | 0 | — | 4,080 with the doctest. The 1: `seeds/synthetic_test` "Brewery task board (D38)…", the date-dependent one from QA fix 2's Follow-Up (not QA fix 3's). `mix compile --warnings-as-errors` clean; vitest 950 / 950 (99 files); `pnpm typecheck` clean; lint 0 errors (692 warnings, unchanged). |
| 2026-12-26 05:14 | local | `c8c2a805` | 4 | `production` + `brewery-board` (`--no-deps`): every `d69-*`, `d72-*`, `task-board-d69-warnings` | 120 | 0 | 0 | 0 | 6.6 | 0 | — | QA fix 3 targeted run 1 (115 + 5 new). |
| 2026-12-26 05:21 | local | `c8c2a805` | 4 | the same 120 | 120 | 0 | 0 | 0 | 6.7 | 0 | — | Targeted run 2: twice green. Reseeded at 05:28 (`mix rockcut.synthetic.setup`); `--changed --dry-run` clean (the full suite). |
| 2026-12-26 05:29 | local | `c8c2a805` + this doc, reseeded | layout c, 4 workers | `pnpm e2e --changed` (full suite, 28 reasons, e.g. `src/App.tsx`, `src/components/ActingCode.tsx`, `scripts/e2e.mjs` are SHARED) | 1,404 | 1 | 0 | 0 (3 skipped) | 57.6 | 0 | 0 | QA fix 3's full check. Results `rockcut-ui/e2e-results/20261226-052901/`. The 1: `d63-fix-1.spec.ts:70` 360 px "Back after deleting (batch)…" (`toHaveLength(1)`, got 0, line 102). This is the same ingredients flake as Stop 0, Stop 4 and Stop 7, and it passes alone (next row). Left on the dev DB: [TEST-TEMP] products 234, ingredients 212, recipes 249 (other suites', as before). |
| 2026-12-26 06:27 | local | the same | default | `ingredients` (`--no-deps`): `d63-fix-1.spec.ts:70` × 2 (`--repeat-each=2`) | 20 | 0 | 0 | 0 | 0.5 | 1 | — | Passes alone twice: a flake, not QA fix 3. |
| 2026-12-26 07:0x | ExUnit | gap 27 + split work tree, then each fix reverted | — | `fermentation/d69_qa_fix_4_test.exs` before, then after | 2; 7 | 5; 0 | 0 | 0 | ~0.3 | 0 | — | Before (fixes reverted): 5 of 7 fail (gap 27: dated when the OG was typed, with its time; split: no `before_split`); the 2 controls pass. After: 7/7. `fermentation/` + the D69 controller tests: 130 passed. |
| 2026-12-26 07:1x | local | the same | 1 | `production` (`--no-deps`): `d69-batch-page` -g "GAP 25\|QA fix 4", before then after | 0; 2 | 2; 0 | 0 | 0 | 0.2 | 0 | — | Before: the knockout row read "7 · 12/26 07:12" (today, typed time), and the part's dry hop line offered + Add to the Gantt. After: "Brew 12/19", no time, one chart point at "Day 0 · Turn 1 knockout"; "Before the split (12/26) · #… DH is still open", no + Add. |
| 2026-12-26 07:14 | ExUnit | `25cb354e` | — | `mix test` (all) | 4,086 | 1 | 0 | 0 (1 excluded) | 5.7 | 0 | — | 4,087 with the doctest. The 1: `seeds/synthetic_test` "Brewery task board (D38)…", the known date-dependent one (Follow-Ups). `mix compile --warnings-as-errors` clean. vitest 951/951, typecheck clean, lint 0 errors / 692 warnings (unchanged). |
| 2026-12-26 07:19 | local | `25cb354e` | 4 | `production` + `brewery-board` (`--no-deps`): every `d69-*`, `d72-*`, `task-board-d69-warnings` | 121 | 0 | 0 | 0 | 6.8 | 0 | — | QA fix 4 targeted run 1 (120 + the split test). |
| 2026-12-26 07:26 | local | `25cb354e` | 4 | the same 121 | 121 | 0 | 0 | 0 | 7.4 | 0 | — | Targeted run 2: twice green. Reseeded at 07:44 (`mix rockcut.synthetic.setup`, 32 personas). |
| 2026-12-26 07:44 | local | `84e45aa0` + this doc, reseeded | layout c, 4 workers | `pnpm e2e --changed` (full suite, 28 reasons, e.g. `src/App.tsx`, `src/components/ActingCode.tsx`, `scripts/e2e.mjs` are SHARED) | 1,403 | 3 | 0 | 0 (3 skipped) | 62.1 | 0 | 0 | QA fix 4's full check. Results `rockcut-ui/e2e-results/20261226-074448/`. The 3: `d49-clean-not-sanitized:99` P123, `brewery/task-board-phone:615` S74 (long press onto Future: "target … still scrolling") and `ingredients/d63-fix-1:70` 360 px Back after deleting (brand), the known flake. None of them touch QA fix 4 code (next rows). Left on the dev DB: [TEST-TEMP] products 234, ingredients 213, recipes 250. |
| 2026-12-26 08:47 | local | the same | default | each alone (`--no-deps`, `--repeat-each=2`): P123, S74, `d63-fix-1` "Back after deleting" | 1 + 2 + 20 | 1 | 0 | 0 | 1.4 | 1 | — | S74 2/2 and `d63-fix-1` 20/20: flakes. P123 failed 1 of 2. |
| 2026-12-26 08:49 | local | the same | default | `production` (`--no-deps`): P123 × 5 | 3 | 2 | 0 | 0 | 0.5 | 1 | — | **P123 is flaky, 2 of 5, and not from D69.** In `addCipDone` the click on the tank option doesn't take (the list stays at Unassigned, and the open menu covers the "done" switch until the 30 s timeout). The list is long because every run leaves `[TEST-TEMP] Serving 1 …` tanks. D69 hasn't changed `CipAddDialog.tsx` or tanks, and P123 passed in every earlier full run on this branch. LEAD: task 5911 (wait for the menu to close after the pick, or clean up the tanks). |
| 2026-12-26 11:37–13:57 | DEV (lead) | `e6989929` (API v129 / UI v134, reseeded, API shared-cpu-2x / 2 GB) | 2 | `E2E_TARGET=dev pnpm e2e --workers=2`, all stages | 1,390 | 12 | 5 | 0 (2 skipped) | 139.3 | 0 | — | **DEV gate.** Results `rockcut-ui/e2e-results/20261226-113732/`, log `/tmp/claude-501/pwlogs/d69-dev-e2e.log`. Failed (production 11, brewery-board 1): `d48-fix-cycle-4:29` X2, `d56-gantt:118` DEV gap 1, `d66-readings:262`, `:309`, `d66-yeast:160`, `:194`, `d72-lines:312`, `:379`, `:397`, `:445`, `d72-shell:561` (boil running), `task-board-linked:239` P99/P100. Flaky: `d69-readings:256`, `d72-lines:282`, `d72-stop7b:257`, `d72-timers:159`, `:220`. Next row. |
| 2026-12-26 14:0x | DEV (lead) | the same | 1, `--retries=0` | the 12 failures and 5 flakes alone: `--project=production --no-deps`, then `--project=brewery-board --no-deps` P99 | 18 | 1 | 0 | 0 | 4.6 | 0 | — | Log `/tmp/claude-501/pwlogs/d69-dev-rerun.log`. production 17 passed, 1 failed (18 tests: `d72-shell:561` runs its three cases); brewery-board P99 passed. **All but `d56-gantt:118` passed alone: DEV timing under 2-worker load**, as in D72's gate. `d56-gantt:118` failed in the run, its retry and alone: DEV fix 1. |
| 2026-12-26 16:0x | local | `e6989929` + the new test | 1, `--retries=0` | `production`: `d56-gantt` "DEV gap 1" at 1366 × 768, 1366 × 480, 800 × 1154, 1154 × 800 | 4 | 0 | 0 | 0 | 0.4 | 0 | — | DEV fix 1. The new test **passed on the old code**: the menu already ends above the snackbar. Log `d69-devfix1-before.log`. |
| 2026-12-26 16:0x | local | the same | 1, `--retries=0` | a throwaway copy of the **old** test at 1366 × 480, measuring the menu too (deleted) | 0 | 1 | 0 | 0 | 0.2 | 0 | — | DEV's failure reproduced locally: menu 16–400, snackbar top 408, the last option at 600–636, below the fold inside the scrolling menu (17 options). Expected ≤ 408, got 636. Log `d69-devfix1-old480.log`. |
| 2026-12-26 16:0x | local | the same, with `flows.tsx`'s `fitAbove` call turned off (put back) | 1, `--retries=0` | the new test, 4 sizes | 1 | 3 | 0 | 0 | 0.4 | 0 | — | Mutation check: without the fit the menu ends 56 px into the snackbar at 1366 × 768, 1366 × 480 and 1154 × 800 (the portrait tablet's list fits anyway). The new test guards the fix. Log `d69-devfix1-mutant.log`. |
| 2026-12-26 16:1x | local | `e6989929` + the work tree (= `dbb4341b`) | 4, `--repeat-each=2` | `production`: `d56-gantt`, `d48-batch-changes`, `d66-batch-dialog`, `d48-split-select`, `steps` | 64 | 0 | 0 | 0 | 2.9 | 0 | — | The Gantt batch-dialog specs twice (32 × 2). Log `d69-devfix1-gantt2x.log`. |
| 2026-12-26 16:14 | local | `dbb4341b` | 4 | `pnpm e2e --changed` (full suite: the branch's SHARED files, as in QA fix 4) | 1,408 | 1 | 0 | 0 (3 skipped) | ~65 | 0 | 0 | Results `rockcut-ui/e2e-results/20261226-161416/`, log `/tmp/claude-501/pwlogs/d69-devfix1-changed.log`. All `production` 412 green, `d56-gantt` DEV gap 1's 4 cases included. The 1: `brewery/task-board-phone:615` S74, a long-press drag onto Future (the same flake as QA fix 4's run, 2026-12-26 08:47); no D69 code there. Next row. |
| 2026-12-26 17:2x | local | the same | 1, `--repeat-each=2`, `--retries=0` | `brewery-board` (`--no-deps`): S74 × 2 | 2 | 0 | 0 | 0 | 0.6 | 1 | — | S74 2 of 2 alone: flake (touch-drag timing at 4 workers). Log `d69-devfix1-s74.log`. |
| 2026-12-26 17:49 | DEV (lead) | `dbb4341b` (DEV's build unchanged; the test from the work tree) | 1, `--retries=0` | `production`: `d56-gantt` "DEV gap 1", 4 cases (+ setup) | 4 | 1 | 0 | 0 | 0.4 | 0 | — | Log `/tmp/claude-501/pwlogs/d69-dev-d56gap1.log`. **1366 × 768 failed at the scroll check** (`expected false, received true`): DEV's 19 step types scroll at 768 too. The menu's bottom above the snackbar (the line before) passed. The other 3 sizes passed. DEV fix 2. |
| 2026-12-26 17:5x | local | `b3d78881` + the work tree (DEV fix 2) | 4, `--repeat-each=2`, `--retries=0` | `production`: `d56-gantt.spec.ts` whole | 12 | 0 | 0 | 0 | 0.6 | 0 | — | DEV fix 2: the scroll check required only at 1366 × 480. 6 tests × 2 (+ setup). Log `d69-devfix2-d56x2.log`. |
| 2026-12-26 16:10–19:00 | DEV (QA) | `e6989929` | — | the independent DEV QA pass (`~/src/rockcut-d69-devqa/results/d69_dev_qa_report.md`) | — | — | — | — | — | — | — | **Fail: 12 gaps, 9 fixed in DEV fix 3 and 3 not gaps (2, 5, 10).** |
| 2026-12-26 21:xx | ExUnit | `46cd213f` lib (the old code) + the new test | — | `fermentation/d69_dev_fix_3_test.exs` | 2 | 4 | 0 | 0 | 0.1 | 0 | — | DEV fix 3 before: the 3 gap 1 tests and gap 3's date test fail; gap 11's correction path and gap 3's same-day case pass (guards). |
| 2026-12-26 21:59 | local | the work tree (DEV fix 3) | 4, `--no-deps` | `production`: `d69-dev-fix-3.spec.ts` | 9 | 0 | 0 | 0 | 0.4 | 0 | — | DEV fix 3 after. Log `df3-2.log`. |
| 2026-12-26 22:00 | local | the same spec, the 23 changed API and UI source files at `46cd213f` (put back) | 4, `--no-deps`, `--retries=0` | the same | 1 | 8 | 0 | 0 | 0.5 | 0 | — | DEV fix 3 before: gaps 1, 6 (× 3 widths), 7, 8, 9 and 11 fail. Gap 11 fails **only at Targets** (`ferm-targets-batch-abv` "6.2 %", no "now"); its FG box "ABV now" check passed on the old code. The Add product guard passes (already there). Log `df3-old.log`. |
| 2026-12-26 22:01 | ExUnit | the work tree | — | `mix test` (all) | 4,091 | 2 | 0 | 0 (1 excluded) | 5.6 | 0 | — | 4,093 = QA fix 4's 4,087 + 6 (`d69_dev_fix_3_test`). The 2: `authz_boundary_test` (a `specs.kind ==` in my new `screen.ex` line; now a function head, boundary and fermentation 125 / 125 green), and the **known date-dependent seed failure** `seeds/synthetic_test.exs:879` "[SEED] Glycol check" (no card today; QA fix 2's row). `d69_qa_fix_2_test` "one group Check of two fermentables" now sets an extract on its two sugars (they had none, so under gap 1 they no longer move the eOG). `mix compile --warnings-as-errors` clean. vitest 958 / 958; `pnpm typecheck` clean; lint 0 errors (693 warnings: + 1 `no-nth-methods` in the new spec). |
| 2026-12-26 22:08 | local | the work tree | 4, `--no-deps` | `production` + `brewery-board`: every `d69-*`, `d72-*` (the warnings spec missed by a wrong path) | 117 | 2 | 0 | 0 | 6.7 | 0 | — | Both from gap 12: "… · 4 lb in the Warehouse, not ready to use" on lines not yet due (`d69-readings:316`) and due today (`d69-ferm-screen:147`). Changed: the note shows only on a line due or overdue (the Gantt flags from use day − lead days, default 1, so the screen says less, never more). Log `df3-targeted1.log`. |
| 2026-12-26 22:16 | local | the same + that change | 4, `--no-deps` | the 130 (with `task-board-d69-warnings`) | 129 | 1 | 0 | 0 | 7.2 | 0 | — | `d69-ferm-screen:147`: its PDH line is due today with its lot in the Warehouse; the test now expects the note. Log `df3-targeted2.log`. |
| 2026-12-26 22:26 | local | the same (= `e92627e8`) | 4, `--no-deps` | the 130 | 130 | 0 | 0 | 0 | 7.2 | 0 | — | Targeted run 1. Log `df3-targeted3.log`. |
| 2026-12-26 22:36 | local | the same | 4, `--no-deps` | the 130 | 130 | 0 | 0 | 0 | 7.2 | 0 | — | Targeted run 2: twice green. Log `df3-targeted4.log`. |
| 2026-12-26 22:46 | local | `e92627e8` + the record | 4 | `pnpm e2e --changed` (full suite: 28 reasons, the branch's SHARED files) | 1,417 | 1 | 0 | 0 (3 skipped) | 62.4 | 0 | 0 | Results `rockcut-ui/e2e-results/20261226-224605/`, log `/tmp/claude-501/pwlogs/df3-changed.log`. All `production` 421 green, `d69-dev-fix-3` included. The 1: `ingredients/d63-fix-1:70` 360 px Back after deleting (batch), the known 4-worker flake (Stop 0 and QA fix 4 runs; task 5911). No DEV fix 3 code on that page. |
| 2026-12-26 23:5x | local | the same | default, `--repeat-each=5`, `--retries=0` | `ingredients` (`--no-deps`): `d63-fix-1.spec.ts:70` (10 cases × 5) | 49 | 1 | 0 | 0 | 1.2 | 1 | — | Flaky alone too: 1 of 50 ("reads" 0, not 1: the Back read raced the listener). Log `df3-d63.log`. |
| 2026-12-26 23:58 – 12-27 00:56 | DEV (QA) | `a55d679b` | — | DEV QA recheck 1 (`~/src/rockcut-d69-devqa/results/d69_dev_qa_recheck1_report.md`) | — | — | — | — | — | — | — | The nine DEV fix 3 fixes pass. Gap 13 new (the °F labels); gap 14 was the setup (the recipe had no bittering hop marked). |
| 2026-12-27 09:53 | local | `a55d679b` + DEV fix 4 | 2, `--no-deps`, `--retries=0` | `production`: `d69-dev-fix-3` "gap 13" (1440, 360) | 2 | 0 | 0 | 0 | 0.1 | 0 | — | DEV fix 4 after. (A first try at 09:4x got 401s: the 8-hour tokens had expired; `setup` minted again, local only.) Log `df4-new.log`. |
| 2026-12-27 09:55 | local | the same, `fermReadings.ts` and `FermChart.tsx` at `a55d679b` (put back) | 2, `--no-deps`, `--retries=0` | the same, + vitest `fermReadings.test` | 0 + 26 | 2 + 4 | 0 | 0 | 0.2 | 0 | — | DEV fix 4 before: both sizes draw 30°–75° every 5°, each label overlapping the next (10 px apart for 15 px labels at 1440, 5.4 px for 10 px at 360); the 4 new vitest cases fail. Log `df4-old.log`. |
| 2026-12-27 09:5x | vitest etc. | the work tree | — | vitest (all), `pnpm typecheck`, `pnpm lint`, `pnpm e2e --changed --dry-run` | 962 | 0 | 0 | 0 | — | 0 | — | vitest 962 / 962; typecheck clean; lint 0 errors (695 warnings: + 2 `no-raw-locators` for the chart's SVG text in the new test); the dry run selects the **full suite** (the branch's SHARED files vs `develop`), so per the brief only the targeted set ran (next rows). No `mix test`: UI only. |
| 2026-12-27 09:58 | local | the work tree | 4, `--no-deps` | `production` + `brewery-board`: every `d69-*`, `d72-*`, `task-board-d69-warnings` (132) | 132 | 0 | 0 | 0 | 7.3 | 0 | — | Targeted run 1. Log `df4-targeted1.log`. |
| 2026-12-27 10:08 | local | the same | 4, `--no-deps` | the same 132 | 132 | 0 | 0 | 0 | 7.4 | 0 | — | Targeted run 2: twice green. Log `df4-targeted2.log`. |

---

## Carry-ins (Stop 0)

| Item | Cause | What changed | Tests | Commit |
|---|---|---|---|---|
| D72 gap 13 (minor): after Yes on the bittering prompt the line read "Draft Draft 1 made · Open" | `BitteringPrompt.tsx` put "Draft " in front of the draft's label, and a draft's label is already its name ("Draft 1"). Decision 25's "Draft v1.3" can't be shown: a draft has no number until it's published, and minor or major is chosen then (`Recipes.publish/4`) | The line names the draft by its own label: **"Draft 1 made · Open"** (matches the Turn log's "made Draft 1"). A renamed draft gets "Draft" in front ("Draft Citra short made"); one published since reads "Draft published as v1.3". `bittering_drafts` on the turn screen carries the version's `status` (`BitteringAnswers.drafts/1`); the words are `bitteringMadeText` in `turn/turnText.ts` | vitest `turnText.test` "bitteringMadeText" (3); ExUnit `d72_carry_ins_test` "Yes twice at once…" (label "Draft n", status "draft", after a reload); Playwright `d72-carry-ins` "D72 gap 13…" (Yes, then a reload) | `d5b45401` |
| Option B: a checked boil hop showed "(plan …)" only once the boil had a start time | `hopDetail` (`turn/lineText.ts`) showed the plan only in the full form (with `minutes_actual`) | A checked Boil, Kettle or First Wort hop with no boil times yet: **"Boil · 60 min · 21 IBU (plan 16.8)"** on the recipe's minutes; with times, the full form unchanged. The API already sent `planned_ibu` before the boil starts (`TurnCalc.hop_ibus/4`, the recipe's minutes): **no API change**. Whirlpool and hop stand lines are unchanged ("Whirlpool · 20 min · planned 1 lb · 17.8 IBU") | vitest `lineText.test` "D69 Stop 0 (option B)…"; Playwright `d72-lines` "option B…" (checked before the boil, then the boil a minute back and a reload) | `6df2c031` |

`tests/COVERAGE.md`: a new D69 section with both rows. `tests/impact.ts`: no new coupling (`pages/batches/turn/**`
already selects `d72-carry-ins` and `d72-lines`; `production/**` selects the production specs). The test helper
`regression/production/need.ts` takes an optional `bittering` on a brew-day hop line.

---

## Stop 1: data and the Gantt link

Commits: `fcad0ffe` (step behaviors), `c2fd98dd` (the draw moves to `Production.Draw`), `2bfb881b` (links,
tables, need), `9b0116b4` (checks, routes, events), `985f6a50` (the Gantt prompt), and the tests/docs commit
below. Migrations (the lead ran all four on the dev DB, 2026-12-24):
`20261225100001_d69_step_type_behaviors`, `20261225100002_d69_fermentation_links`,
`20261225100003_d69_batch_events`, `20261225100004_d69_fermentation_checks` (also adds
`inventory_movements.fermentation_check_id`).

### Step behaviors (spec §6.4, §12, L3, L14)

- New behaviors `addition`, `gravity_check`, `fg_check` and `plug_dump`, **all built in** (lead accepted). The
  migration matches by lower-case name on not-retired `plain` types: PDH, FDH, Dry hop, Addition, Amylo and
  Fining → `addition`; Gravity check → `gravity_check` with `has_result` off; Plug dump → `plug_dump`; FG check
  added (`fg_check`, Pass / Fail, on the task list) after Gravity check (a plain "FG check" would be taken over).
  It logs every name it doesn't find. `down` puts them back (FG check is deleted only if nothing uses it).
- `StepType.plain_like?/1` (plain and the four) replaces every test of `plain`. **Call sites changed:** API
  `steps.ex` `name/1`, `pre_brew_kind?/1` and `retest_allowed?/1`; `production.ex` `pre_brew!` (~1029);
  `batch_changes.ex` (~777); `flags.ex` `failed_tests` (a step type that no longer has a result stops counting).
  UI `lib/gantt.ts` `preBrewKind`, `EntryDialogs.tsx` `notBeforeBrew`, `Gantt/BatchChangeDialogs.tsx`.
  **Kept as `plain`:** `production.ex` ~236 (a new step type's default behavior).
- The `has_result` lock: the changeset refuses a change on Gravity check / FG check with a sentence ("Gravity
  check takes a reading, not Pass / Fail; that can't be changed."); `ListsPage` shows the box disabled with
  "Takes a reading" / "Takes a reading and Pass / Fail" and doesn't send it.
- Gravity check loses Pass / Fail (an old Fail no longer flags; `change_result` is `:result_not_here`); FG check
  uses D56 Pass / Fail and retest.

### Line ↔ step link (spec §5.1, L4–L7)

- `fermentation_links` (batch, recipe day, kind `dry_hop` / `other`, step; unique per batch, day and kind).
  `Fermentation.Lines` sums a batch's later lines per day, kind and item over its counted turns (the planned
  turns until Brew day is checked off, then the turns brewed), × a part's share; a parent with parts has none.
- `Fermentation.Links.sync!/1` **fills gaps only** (L4: the addition step due on first brew day + day; with
  several, the name that matches the kind, then the first by time). It runs in `Undo.track/4` (so after every
  schedule write, splits included, per part), in Undo's restore, after `BatchCopy.write/3` (the batch's recipe)
  and in `BrewDay.sync_tasks!`, and once in the synthetic seed. Moving never re-links; a deleted step's links go
  (the foreign key).
- Need (`NeedInput` 3 more queries, `Need`): a linked line is on its step's due day, else first brew day + day; it
  counts until checked (reason `"checked"`; the old "used" date rule, L5, is gone); after Brew day only the
  brewed turns count. Entries carry `recipe_day`, `ferm_kind` and `step_id`.
- Gantt (`flows.tsx`, used by `StepDialog` and the board): checking off an addition step with open lines asks
  **Check all N as planned** / **Check off the step only** (`FermLinesPrompt`: each line with its lots and
  locations, Source needed, a not-ready warning; Check all is disabled when a line has no planned amount).
  "Open the Fermentation screen" is a `TODO(D69 Stop 2)`. The move prompt and the snackbar say "FDH's 3 hops move
  to day 9" (`lines_moving` in the move preview).

### Additions and stock (spec §5.2–5.3)

- `Production.Draw`: the D66 lot draw out of `BrewDay`, no behavior change (BrewDay keeps `first_lot` and
  `continued_lot` and wraps the rest). D66 / D72 draw ExUnit (21 files): **304 passed before and after**.
- `Fermentation.Checks`: `check/3` (one line or a group, amounts, lots, one Added at, `client_id` for a repeat,
  one `BEGIN IMMEDIATE` transaction; Source needed never blocks); `correct/3` and `uncheck/3` per line
  (`lock_version`, 409 `stale_ferm_check`; refused once packaged or counted since); the step checks itself off
  when its last line is checked (`Steps.complete` today, `move_only`) and re-opens when one is un-checked (L7);
  `step_lines!/2` for the Gantt's Check all, inside `Steps.complete/4` (`lines: "all"`;
  `Fermentation.check_step/3`).
- `batch_events` with `TurnSentences`: "Checked FDH: Citra T90 Pellet 6 lb (CT-24-01 3 + CT-24-02 3), …",
  "Changed Citra T90 Pellet: 6 → 6.5 lb …", "Un-checked …"; the batch page's Log reads them (`BatchLog.timeline/1`,
  `source: "batch"`).
- Routes: `GET /api/production/batches/:id/fermentation/lines`, `POST …/fermentation/checks`,
  `PATCH` / `DELETE /api/production/fermentation_checks/:id`.

### Permissions (spec §11)

- `Authz` `:fermentation` (`:read`, `:check`, `:correct`, `:uncheck`): Brewery members of any role; owners above.
  `Authz.Device`: the Brewery-home device, every write through `StaffCodeActing` (422 without a code). Parity
  `authz_parity/fermentation_test` (13); 4 rows in `device_route_matrix_test`.

### Tests and records

- ExUnit added: `d69_step_behaviors_test` (8), `migrations/d69_step_types_test` (3), `fermentation/d69_checks_test`
  (8), `authz_parity/fermentation_test` (13), `fermentation_controller_test` (1); `need_test` (L5's test → D69's,
  plus links and brewed turns), `need_input_test` query ceilings +2. vitest `lib/fermentation.test.ts` (2).
  Playwright `production/lists` "D69: Gravity check and FG check show Takes a result locked…".
- `tests/impact.ts`: `fermentation-links-and-checks` (`fermentation.ex`, `fermentation/**`,
  `fermentation_controller.ex` → `production`, `brewery-board` and `ingredients/d67-planned-need`). For a change in
  `fermentation/links.ex` alone the selector gives: that entry, then `production-steps-are-board-tasks`,
  `d58-shares-the-brewery-board`, `brewery-solo-with-brewery-board` and `production-solo-with-production`:
  projects `brewery-board`, `brewery-solo`, `d58`, `production` and `production-solo`, plus spec
  `ingredients/d67-planned-need` (not the full suite).
- `tests/COVERAGE.md`: the Stop 1 rows; the **GAPs** (the links on screen, the Gantt prompt and the move line in
  Playwright) wait for Stop 2's screen and spec.

---

## Stop 2: the Fermentation screen's read and additions

Brief `prompts/d69_builder_brief_stop2.md`. No migration.

1. **Payload** (`Fermentation.Screen.build/2`, `GET /api/production/batches/:id/fermentation`, beside Stop 1's
   routes, not the brief's `/api/batches/…`): the batch (number, brand, recipe, tank, status, first brew day, a
   part's parent and share, a parent's parts), Day N (L2), the Gantt phase, the latest Set temp, NEXT, the stage
   steps (from brew day; no Brew day, markers, plug dumps or harvests) with due / overdue / later / done
   (decision 27), the summed lines with their group, step, draws, check and per-turn parts, the lots by item,
   Targets (Brand target, Recipe expected from the batch's copy × turns × share, This batch's OG and IBU from the
   batch page; eOG, FG and ABV "—" until Stop 5), the turns' knockouts and pitches (summaries), and the Log (notes
   and batch events, newest first). Nothing but the batch before Brew day; read-only once packaged (L1).
   ⋮ Remove from this batch is `DELETE …/fermentation/lines/:key` (`Checks.remove/3`: skips the batch copy's
   lines, a `ferm_removed` event and sentence, and checks the step off when nothing is left, L7). A split part is
   planned until its parent's Split (D48 Z1); its screen and checks go by its parent's status (`Checks.status/1`).
   Authz `:fermentation` gains `:remove`; device rows for both routes.
2. **Screen** `/brewery/batches/:id/fermentation` (`pages/batches/fermentation/`: `FermentationScreen.tsx`,
   `FermHeader.tsx`, `fermStages.ts`, `fermTargets.ts`, `AdditionGroup.tsx`, `FermLog.tsx`), in the people and
   brewhouse device route trees: the header in three layouts with the two black boxes and the status chip (no
   "+ Add reading" yet), Targets open on desktop and minimized on the tablet and phone (kept for the session),
   the stages with D72's open rules (Readings and today open, Now, Up next, kept when today moves), red names,
   the 12 s live refresh with D72's guard (an open dialog, the group's own ⋮ Change dialog included, holds it).
3. **Groups and checks:** a block per day and group ("Primary dry hop · 2 hops · 6 lb", the step type's full name),
   every open line ticked with its lot and amount; untick counts down ("Check 1 · 4 lb" and the hint); ⋮ Change
   amount or lot… (kept on the screen, sent with the Check), Remove from this batch; checked: ⋮ Correct amount,
   lot, or time added… (a dated Added at, "YYYY-MM-DD HH:MM") and Un-check; one Added at and one Check; "✓ All 2
   added 12/25 09:10 · Staff 2 on Brewhouse" for one Check (no shared time or person across two); a process aid is one
   row with its own Check; the held sentence (lead decisions 1.1 #3) under the group.
4. **Not on the Gantt:** the tag and "+ Add to the Gantt" (asks first; D48's add step with the Dry hop or
   Addition type on the line's day; `Links.sync!` links it); checkable either way (L5).
5. **Ways in:** the Gantt prompt's "Open the Fermentation screen" (panel 3; nothing checked off; not offered on
   the screen itself), a linked task's ⋮ "Open Fermentation" on a fermenting batch, the batch page's "Open
   Fermentation" button. The Gantt's un-check wording now says "on the Fermentation screen" (the TODO is gone).
6. **Staff codes:** writes on the device go through `actingRun` (the boards' 5-minute session) with
   `ActingBanner` ("Acting as … · Done") under the header; the stage summary says "· Check asks for a staff code".
7. **Split parts:** a part's header says "Part of #… · its 50% share" with a link; a parent's lists its parts
   ("each part checks its own additions"); the part's lines are its share (ExUnit; no Playwright split).

**D72 blocks reused, changed in place** (D72 / D66 turn specs green after, 77 / 77): `Stage` (`alert`: the name
only, red; `-name` test id), `LineRow` (`lead`: a control in the when column), `TimerBox` exported from
`TurnHeader` (`sub` on desktop), `TargetsTable` (`TargetsFrame` and a generic `TargetsGrid` split out; the turn's
table unchanged), `CorrectDialog` (`added`: a dated Added at), `openNow` / `keptOnMove` generic over the stage id,
`FermLinesPrompt` (`canOpenScreen`), `flows.tsx` (navigates on 'screen'). Unchanged and reused: `useLiveRefresh`,
`useLayout`, `useSessionState`, `touchTheme`, `LotSelect`, `SaveLine`, `inDialog`, `useCheckOff` (a step with no
lines checks off from its row).

### Tests and records

- ExUnit: `fermentation/d69_screen_test` (7), `authz_parity/fermentation_test` (the screen and remove rows),
  `device_route_matrix_test` (2 routes); wording in `d69_checks_test` and `fermentation_controller_test`.
- vitest `fermStages.test` (13). Playwright `production/d69-ferm-screen.spec.ts` (9: 1440 × 900, 800 × 1154 as
  the brewhouse device, 360 × 780); helper `need.ts` sugar lines take `use: 'fermenter'` and `day`.
- `tests/impact.ts`: new `fermentation-screen` (the screen's files, `fermentationApi.ts`, `FermLinesPrompt.tsx`,
  `TaskMenu.tsx`, `screen.ex`, and D72's blocks it imports → `d69-ferm-screen`); `turn-screen-shell` also runs
  `d69-ferm-screen`. Self-check clean.
- `tests/COVERAGE.md`: the Stop 2 rows; Stop 1's link and Gantt-prompt GAPs closed. Still a GAP: the board task's
  ⋮ Open Fermentation (Stop 7's cards).

---

## Stop 3: readings, FG and + Add addition

Brief `prompts/d69_builder_brief_stop3.md`, lead decisions `prompts/d69_lead_decisions_3_1.md` and `…_3_2.md`. Two migrations
(`20261225100005_d69_fermentation_readings`, `…100006_d69_fermentation_added_lines`), run on the dev DB by the lead.

0. **The Log's Gantt check-offs** (lead decision 2_1 #2): `Fermentation.Screen.log/3` merges the batch's own done
   steps after brew day (not Brew day, pre-brew steps or markers) with the timeline, newest first: "Checked off
   Set temp" (" · Pass" for an old result), by and device. A Gravity check or FG check whose reading or `fg_check`
   event says it already isn't repeated. Read-side only: **un-checks aren't shown**. Nothing records them
   (`Steps.uncomplete` clears the done fields; Undo records expire; no history row), so showing them needs a
   new row, which the brief rules out (LEAD question in the report).
1. **Data and API.** `fermentation_readings` (gravity in °P with the typed unit and text, temp °F, pH, at, note,
   step, by, device, client_id, lock_version; a CHECK: a gravity or a temperature) and the batch's FG fields
   (`fg_plato`, `fg_abv`, `fg_reading_id`, typed unit and text, set at / by / device, note). `Fermentation.Readings`
   add / change / remove (L10 bounds: °P −13.5–43.9, SG 0.950–1.200, 25–120 °F, pH 0–14, not in the future, not
   before brew day; L11: a gravity or a temperature, "pH alone isn't a reading"; client_id repeats answer the
   first; a stale lock_version is a 409 with who and when), `Fermentation.Fg.set/3` (a reading of this batch, or a
   typed gravity; ABV per L12 from the eOG at that reading), each a `batch_events` row (`ferm_reading_added` /
   `_changed` / `_removed`, `fg_set` / `fg_changed`) with TurnSentences' words. All refused once packaged (L1) and
   before Brew day. Routes beside Stop 1's (`/api/production/batches/:id/fermentation/readings`, `…/fg`,
   `/api/production/fermentation_readings/:id`); Authz `:fermentation` gains `:reading`, `:set_fg`, `:add_line`
   (Brewery members; the Brewery-home device with a staff code); parity and device rows.
2. **+ Add reading** in the header ("+ Reading" on the phone) and on the Readings stage (`ReadingDialog`): the
   viewer's unit with a °P / SG switch (remembered, `useGravityUnit`), kept as typed (D72 gap 12), Taken at "now"
   (YYYY-MM-DD HH:MM), the live "ABV 7.1 % · attenuation 83 %" and the expected FG for reference.
3. **The Readings stage** (`ReadingsStage`): the summary (`readingsSummary`), the chart beside the FG box (stacked
   on the tablet and phone), the table (cards on the phone) with each turn's knockout row from the turns (no ⋮,
   "—" for ABV and attenuation) and each reading's ⋮ Change… / Remove…. **FermChart** is two panels on one day
   axis, gravity over temperature (the dataviz rule: no second y-scale; the mock's right-hand temperature axis
   is a dual axis). The gravity panel has the ABV on its left grid (each gridline's ABV on the eOG), the expected
   FG dashed and the latest value labelled; the Gantt's steps are marked through the crash, with labels only
   where they fit; today is shaded, knockouts are hollow dots, and hover / tap shows a day. Gravity is in the
   viewer's unit only. Widths 640 / 740 / 330. The series colors are the dataviz default slots 1 and 2. Step labels (lead decisions
   3_2 #2, `placeStepLabels`): right of the mark (left near the right edge), in the first of two rows where no
   placed label collides, else skipped; the dashed marks always; the same rule at every width. The tablet's table
   (3_2 #1) fits the stage: By as the first name · the device's first word (the full one on hover), the knockout
   note on one line without its chip, "Att.", tighter cells.
   Lead decisions 3_3: the full run's one failure (P34, the Crash reminder on a Gantt check-off with no FG) was a
   test that predated the reminder; it now answers Check off anyway. No other spec checks off a Crash-phase step
   through the UI with no FG (the others check it off by API, which the reminder doesn't touch, or only move it),
   and no ExUnit test needed a change (the API never refuses). `impact.ts`'s new `step-check-off-prompts`
   coupling selects the check-off specs for a change to the check-off flow or the Crash rule.
4. **Set FG…** (`SetFgDialog`, panel 1): the last three readings, "The last two readings differ by …", the latest
   (or an FG check's) filled in, "Typed by you." once changed, a note, the ABV it saves. The FG box: "FG not set ·
   expected 2.4 °P" or "FG 2.5 °P · 6.9 % ABV · Ana 12/21", Change… and History (the fg events, newest first).
   Targets' This batch FG / ABV come from Set FG, else the latest reading.
5. **The Crash reminder:** the step that starts Crash (`phase_id` = the Crash phase) previews `fg_missing: true`
   while no FG is set; `flows.checkOff` asks "No FG yet …" with Set FG… / Check off anyway (Cancel too); never
   refused. The Crash day stage's tag "No FG yet · Set it" and a warning with Set it.
6. **Gravity check and FG check**, through the one `flows.checkOff` (the Gantt, the board and the screen): the
   preview says `takes_reading` / `needs_reading`; the reading form replaces the Pass / Fail prompt; its Save
   previews again with the reading (the API checks it, so a refusal shows in the form), then the usual move prompt
   and the check-off with `reading` (and the outcome; done on the reading's date). A Gravity check needs a gravity
   or a temperature (`reading_required`). An FG check needs Pass / Fail, with "Retest after [2] days" on a Fail
   (D56), and its reading is optional (the latest as context). With none, the Log and History say "FG check · Pass
   · no new reading (latest 2.5 °P, 12/21)". A Pass offers Set FG… (that reading, else the latest) / Not now. Both
   kinds show in the table and chart with their step ("Gravity check", "FG check · Pass").
7. **+ Add addition** (decision 43, lead decisions 3_1) at the bottom of each day stage: D66's `AddLineDialog` in
   a fermentation mode (Dry hop, Sugar or fruit, Spice, Process aid; no use or minutes; "the batch's total"),
   Dry hop first on a dry-hop day. `fermentation_added_lines` (its own table): the same item, kind and day as an
   unchecked recipe line adds to it ("2 turns × 2 lb + 1 lb added"), and ⋮ Remove takes only the added part
   ("Remove the 1 lb added"). Otherwise it's its own line ("Added to this batch"). It's refused with decision
   3_1 #2's sentence when that line is already checked, and on a parent with parts ("Add it on a part (#57.1 or
   #57.2)."; the button is hidden there) or once packaged. It links through `Links.link_day!` (else Not on the
   Gantt), counts as need until checked (`NeedInput` / `Need`), and is checked, corrected and removed like any
   line; staff code on the device.

**eOG before Stop 5:** every per-reading ABV / attenuation and Set FG's ABV call `Fermentation.Og.eog_at/2`
(`TODO(D69 Stop 5)`), which returns the brewed turns' knockout OG (`BatchPage` summary) for any time. Stop 5
replaces `Og.ledger/2` and `Og.eog_at/2`; the screen's `eog` and each reading's `eog` follow.

### Tests and records

- ExUnit: `fermentation/d69_readings_test` (13); `authz_parity/fermentation_test` (6 routes × personas, device);
  `device_route_matrix_test` (GET readings; 5 writes with a code); `production/d69_step_behaviors_test`: two
  Stop 1 tests changed (a Gravity check now takes a reading, decision 10).
- vitest `fermReadings.test` (18: units, ABV = `Recipes.Calc.abv/2`, attenuation, summary, FG box, differ, step
  marks, table rows, chart data, ranges, added-line words).
- Playwright `production/d69-readings.spec.ts` (6: 1440 × 900 ×4, 800 × 1154 `breweryDevice`, 360 × 780). Its
  batches are brewed today by API (two turns started, OG 1.059 and 7 bbl, finished; Brew day checked), so ABV
  shows; cleanup un-checks the steps (Brew day last), clears the turns' readings and undoes their starts.
- `tests/impact.ts`: new `fermentation-readings` (readings / FG / added API, steps, sentences, `flows.tsx`,
  `AddLineDialog.tsx`, `fermentationApi.ts` → `d69-readings`); `fermentation-screen` runs `d69-readings` too.
  Self-check clean.
- `tests/COVERAGE.md`: the Stop 3 rows, with 3 GAPs (an SG persona in the browser; Set FG's "differ" and
  Change… history; FG check Fail → retest and Pass → Set FG filled in), each covered by ExUnit / vitest.
- Screenshots (not committed): `rockcut-ui/test-results/…/readings-desktop.png`, `readings-tablet.png`,
  `readings-phone.png`.

## Stop 4: yeast (Add to pitch, plug dumps, harvests)

Brief `prompts/d69_builder_brief_stop4.md`. One migration (`20261225100007_d69_batch_pitches`), run on the dev DB by
the lead ("backfilled batch_id on 0 of 0 pitch(es)", `foreign_key_check` empty).

1. **Pitches on the batch.** `brew_turn_pitches` rebuilt with `brew_turn_id` nullable and `batch_id` not null
   (cascade with the batch), backfilled from each pitch's turn (the count is checked; a mismatch raises), the
   indexes again plus `batch_id`, and a unique `(batch_id, client_id)` for turn-less pitches. `down` deletes the
   turn-less pitches (their movements lose the link first) and rebuilds the old table. `TurnPitches` reads
   brew-day pitches by turn as before (`for_batch/1`, the need, "more needed" and pitched text count brew-day
   pitches only); Add to pitch is written with the batch only (L15). **Split parts:** an Add to pitch is saved on
   the part (its own `batch_id`); D64's family rule (`Generations.family/1` = part + parent) makes the part's
   harvest count the parent's pitches and its own (generation max + 1; tested 7 vs 3). A parent with parts is
   refused: "Add it on a part (#X.1)."
2. **PITCH** (`YeastStage`, `fermYeast.ts`): the planned source, the brew-day pitches as recorded ("Brew · Pitch ·
   US-05 · Turn 1"), then each Add to pitch ("Day N · Add to pitch · US-05 · Added after brew day · on <device> ·
   note", the brink or lot, the amount, "✓ Pitched m/d HH:MM · name"; the time only when saved on its pitch day).
   **+ Add to pitch** (panel 6, `AddPitchDialog`): D66's Pitch form, moved to `turn/usePitchForm.tsx` (turn and add
   modes; the turn screen's markup and test ids unchanged), in add mode: strain, "Pitched on" (today, not in the
   future, not before brew day), the planned source first ("The planned source"), any brink or lot, No record,
   the amount empty, a note. Drawn as a brew-day pitch is (`Harvests.pitch/3` for a brink, `Inventory.pitch/4` for
   a lot); several allowed; D64's generation. ⋮ Change… / Remove… / Link a source… reuse D66's dialogs (exported
   from `TurnPitch.tsx`), until packaged (L1). Each write is a `batch_events` row (`pitch_added`, `_corrected`,
   `_removed`, `_linked`) with a TurnSentences sentence. The brink's History refuses removing one ("This pitch was
   added on the Fermentation screen. Remove it there."); D64's batch page lists them under Pitched (Stop 6 owns
   that page).
3. **PLUG DUMPS AND HARVESTS:** the batch's own Plug dump and Yeast harvest steps, in day order (due date,
   position, id). A plug dump's **Check off** asks (panel 7: "Check off Plug dump · #57 FV3 — A plug dump is
   recorded as done, nothing more: the same check-off as the Gantt step.") and runs the shared check-off
   (`useCheckOff().checkOffNow`). **Harvest…** runs the same check-off, which opens D64's Harvest dialog as it is;
   the row then shows "YB3 · 38 lb · US-05 gen 4 · ✓ Harvested 12/25 09:20 · Ana" (from the D64 entry on that
   step). **+ Plug dump** confirms, then one server write (`POST …/fermentation/plug_dumps`: D48's
   `BatchChanges.add_step` today, then `Steps.complete`, inside `Undo.track`), so one Undo takes both back.
   **+ Yeast harvest** adds the step today (D48's add step through `flows.write`, with its Undo snackbar), then
   opens the Harvest dialog on it. **If the Harvest dialog is cancelled, the added step stays on the Gantt,
   unchecked** (its row shows Harvest…). The stage's summary ("Pitched 36.5 lb YB2 + 12 lb YB4 · 2 plug dumps ·
   harvests due days 10 and 14"), tag ("Harvest day 10") and red name when one is due or overdue (decision 27).
   A late step checked off from the screen moves to today, as D47's check-off does on the Gantt.
4. **The Log:** Add to pitch and its change, removal and link each say one sentence ("Added to the pitch: 12 lb
   US-05 from YB4 · note"); a harvest step says "Yeast harvest: 38 lb US-05 gen 4 into YB3" (or "yeast dumped") in
   place of "Checked off Yeast harvest" (`Screen.log/3`, no doubled entry); a plug dump is the usual "Checked off
   Plug dump".
5. **Permissions:** Authz `:fermentation` gains `:pitch` and `:yeast_step` (Brewery members; the Brewery-home
   device with a staff code in the 5-minute window); parity, device matrix (GET pitch_form + 5 writes) and the
   routes test (a Taproom person's code and a Taproom tablet refused).

### Tests and records

- ExUnit: `migrations/d69_batch_pitches_test` (pitches on two batches, one with two turns, a movement; up, the
  turn-less pitch rules, down, up, the turn cascade); `fermentation/d69_yeast_test` (13: brink, lot, None, pitch
  day, change / remove, refusals, split part, + Plug dump with Undo, + Yeast harvest cancelled then harvested,
  day order, routes, device, the synthetic clean-up); `authz_parity/fermentation_test`, `device_route_matrix_test`;
  `seeds/d72_seeds_test` (its pitch now has a batch).
- vitest `fermYeast.test` (10: pitch rows, a lot's count, No record, backdated, day counting, step rows, the
  harvest result, summary, tag, red name).
- Playwright `production/d69-yeast.spec.ts` (4: 1440 × 900 ×2, 800 × 1154 `breweryDevice` with a staff code,
  360 × 780). Each test's own `[TEST-TEMP]` brand, batch (`Yeast` lean: the seeded ale brewed 8 days ago with two
  Yeast harvest steps) and brinks; cleanup removes the added pitches on the screen first (D64's Remove refuses
  them), then `Yeast.cleanup`.
- `tests/impact.ts`: new `fermentation-yeast` (yeast API, pitches, sentences, batch changes, the controller,
  `TurnPitch` / `usePitchForm` / `PitchStrainSelect`, `pitchSource.ts`, the Harvest dialog, `flows.tsx` →
  `d69-yeast`, `d66-yeast`, `d72-pitch-flow`, `d64-harvest`, `d64-harvest-touch`); `fermentation-screen` runs
  `d69-yeast` and lists `PlannedSourcePicker.tsx` (the self-check asked); `planned-pitch-source` runs `d69-yeast`.
- `tests/COVERAGE.md`: the Stop 4 rows.
- `synthetic.ex`: `cleanup_temp` also takes the movements of a `[TEST-TEMP]` batch's turn-less pitches (else the
  movement's batch would block the delete); tested failing without it.
- Screenshots (not committed): the lead's `d69s4-shots/` (`yeast-desktop-pitch`, `yeast-desktop-steps`,
  `yeast-tablet`, `yeast-phone`).

---

## Stop 6: the batch page, Edit Batch, + Add note, one Log

**Carry-ins (lead decisions 5_2):**
- **#1 OG "—" with its reason:** `Og.og_reason/1` ("Turn 2 has no knockout gravity"; "Turns 1 and 2 have …"), on
  the batch page Summary (under the OG) and the Fermentation screen's Targets This batch OG note; no expected stand-in.
- **#2 ABV now:** `Screen.fg_json/3` adds `abv_now` (the FG's reading's ABV on the eOG then; a typed FG on the latest
  eOG) when it differs from the stored one; the FG box says "ABV now 6.8 % · Change… to update". The stored ABV
  still changes only when FG is set again.
- **#4 a split part's eOG:** `OgInput` gives a part its parent's checked fermentables up to the split (the parent's
  Split check-off; all of them until it's checked off) as `whole_tank` additions (not ÷ share), then its own. The
  ledger marks them `before_split` ("(before the split)" in the table).

**Items:**
1. **Summary** (`Fermentation.BatchSection`, merged into `summary` by `BatchPageController`): OG, eOG and volume from
   the ledger (the D66 finished-turn blend is replaced), Phase (the Gantt's, with the day), FG / ABV from Set FG else
   the latest reading's (`fg_latest`, "on latest"), Attenuation (the FG's on the eOG its ABV used, else the latest's),
   Next (steps due today, then the next one). The OG cell opens the ledger (`OgLedgerTable` in a popover;
   `og_ledger` on the page). Gravities in the viewer's unit.
2. **Fermentation section** after Turns (`BatchFermentationSection.tsx`, words in `batchFerm.ts`): phase "… · day N
   of M" (M = the first brew day to the batch's last step), latest reading, FG ("Not set · expected …"), Due (red
   when due or overdue; the phone form of the lines, "FDH today: 3 hops · 12 lb"), a counts line, **Open
   Fermentation** (replaces Stop 2's plain button). Before Brew day: "Nothing is fermenting yet…", no button;
   packaged: read-only, no Due. Yeast and Log sit side by side at ≥ 1200 px (the mock).
3. **Edit Batch** loses the seven fields (a caption says where they come from). `Batch.changeset` no longer casts
   them; `refuse_typed/2` compares each one sent with the stored value (cast, blank = null) and refuses a difference
   with a `base` sentence ("Actual FG comes from Set FG on the Fermentation screen now, so it can't be typed here.");
   an echo of the stored value or null over null passes (an old cached UI). Values typed before D69 come in `typed`
   and show read-only "Typed before D69" in the Summary. **Who sent them:** only `BatchFormDialog.tsx` (now gone)
   and tests (the D66 4989 range rows, `ranges_test`, `brewing_ranges_controller_test`; moved to `rating`). No seed,
   synthetic seed, `import_recipes` or CSV import ever wrote them (an ExUnit source scan guards it). The Batches list
   and the Brewery Dashboard grid still *show* `actual_og` / `actual_fg` / `actual_abv` / `ferm_start_date` columns
   (read only): LEAD below.
4. **+ Add note** at the top of the Log stage on every layout (hidden once packaged), `FermNoteDialog` → D66's
   `POST …/log_entries` (`fermApi.addNote`), the device through the screen's acting session (5 min). Left at its
   default time it sends "now", so the note sorts above what was just logged.
5. **One Log:** `Screen.batch_log/1` is the batch page's Log: `BatchLog.timeline/1` plus the Fermentation screen's
   step check-offs and the eOG changes, the same `entries/5` the Log stage uses. New derived kinds from the ledger
   (`source: "ledger"`, not stored, so an un-checked addition takes its line away): `eog_changed` ("eOG 15.2 → 15.6
   °P · Dextrose day 6") and `turn_joined` ("Turn 3 into FV4 · OG 15.2 → 15.0 °P (turns 1–3) · 29.6 → 44.6 bbl"),
   both with SG forms. The batch page shows `text_sg` for an SG viewer (it showed °P before). The FG History is the
   same entries. No sentence differed between screens otherwise; the batch page simply lacked the step check-offs.

### Tests and records
- ExUnit: `d69_batch_page_test.exs` (7: Summary and section fermenting / before Brew day / packaged, the seven
  fields, the source scan, Add note from the device, one sentence per kind across the three Logs), `d69_og_test.exs`
  +2 (split part pure and loader) and ABV-now asserts. Full `mix test` 4,006 / 4,006.
- Vitest `batchFerm.test.ts` (9) and `fermReadings.test.ts` +1; all 935 / 935.
- Playwright `d69-batch-page.spec.ts` (4: 1440, Edit Batch, 800 × 1154 device Notes, 360); `impact.ts` coupling
  `fermentation-batch-page`. Its batch needs 30 minutes of today in Denver (skips 00:00–00:30, as `d69-og`).

### Fix round (lead decisions 6_1)
1. **Batches list and Dashboard columns from the ledger** (Matt): `Fermentation.ListValues.for_batches/1` on
   `GET /api/batches` (`list_values`): OG = the root's blended OG (`Og.compute/1` over its brewed turns; an untyped
   knockout volume is the planned volume ÷ turns, since the Summary's recipe-math volume is too dear per row), FG /
   ABV = Set FG's, Ferm Start = the first knockout's Colorado day; each falls back to the typed `actual_og`,
   `actual_fg`, `actual_abv`, `ferm_start_date` when the ledger has none. Two queries for any page (turns, their
   readings; a third only for a part whose parent is off the page). Same column names; the viewer's °P / SG
   (`batchListValues.ts`). ExUnit `d69_list_values_test.exs` (5: ledger and Set FG, untyped volumes and a part,
   no knockout gravity, the fallback, the query count 2 vs 8 batches and `for_batches` = 2).
2. **Tablet Turns table:** below 900 px it drops Brew date, Brewer and IBU (the turn screen has them), lets Turn
   and OG wrap, and stacks Open / Show Brew Log; `d69-batch-page` checks the card doesn't scroll at 800 and both
   buttons end inside the screen.
3. **"Dry · None":** the line name is the library's display name, and a product with no manufacturer is "… ·
   None" there (D65 decision 8). `TurnSentences` drops a trailing " · None" from every payload `line` as it reads
   it, so events saved before read the same, on the Log stage, the batch page's Log, the FG History and the turn's
   History alike ("Checked … Dextrose Dry: 40 lb"). The library and the line rows keep "· None".
4. "History" = the Readings stage's FG History; the turn's History is unchanged. 5. Nothing to do.

## Stop 7: task board warnings

1. **`Fermentation.Warnings.for_board/4`** (Brewery only; `[]` for every other board and for the Gantt's Task
   list read, `linked: true`): `Flags.compute/2` over `Planning.need/1` (readiness included) and
   `Schedule.short_on_order/1` (now public), with the sign-offs, the parts / CIPs / tanks left empty, so only the
   need flags come out. Kept: `ingredient_short` and `not_ready_to_use`, not muted (pencilled), not signed off.
   The day (`day/2`, pure): the flag's `fix.use_day` − 1 while that's today or later, else today with `since` =
   use day − 1 (the use day itself and a past use day still flagged, L17); never twice. Each card carries `use`
   (brew day / dry hop / fermenter, from the flag's own need entries), the second line (`text`: "Rahr 2-Row short
   90 lb", "Citra T90 Pellet not On-site"), the flag's sentence (`note`), its `fix`, and `planned`. `board/5`
   adds `warnings`; `json_helpers` renders them. 20 queries for the read (need's, on order's, the sign-offs'),
   the same for 2 and 12 batches.
2. **The cards** (`WarningCard.tsx`, words in `lib/boardWarnings.ts`): amber, under the day's header and above
   the Daily card, outside the sortable list (not tickable, draggable or archivable). "⚠ #57 dry hop today" /
   "… brews tomorrow" / "… brew day was Tue 12/22" (relative to the card's day), the second line, "Showing since
   Thu 12/24" once moved, and the flag's fix buttons as the Gantt offers them: **Order…** (Add to an order) and
   **Substitute…** (a grain's lines, `substituteLines/1` now shared with `FlagFixes`), **Move…** per lot (a lot's
   Move). The dialogs are FlagFixes' own (`AddToOrder`, `SubstituteDialog`, `LotMove`, now exported, with an
   `onDone`). The note (kind, sentence, since, what clears it) is a dark tooltip on hover; on a screen with no
   hover the first tap opens it and the next opens the batch (`/batches/:id`). Hide shifts, Hide completed and My
   tasks don't hide them; Show planned batches does (a planned batch's). Phone one-day and vertical views and the
   tablet through `DayColumn`.
3. **Clearing:** a card is there only while its flag is (open, not signed off), so it goes on the board's next
   read; after a fix from the card the board refetches at once (Substitute… through `flows.write`, Order… and
   Move… through `onDone`).
4. **The device:** the brewhouse device reads the cards with the board (no code); its buttons follow D67 §11:
   Substitute… (asks for a staff code through the flows' acting session, 5 min), never Order… or a lot's Move…;
   48 px buttons. The Taproom tablet and every other board get `[]`.
5. **Open Fermentation from the board task** (Stop 2 carry-in): in `task-board-d69-warnings`.

### Tests and records
- ExUnit `fermentation/warnings_test.exs` (10: `day/2`, ahead of time with words, not ready the day before, moved
  to the use day with since and not on the day before, past and still flagged on today (L17), the range, a
  sign-off, a pencilled batch, other boards and the linked read, the query count 2 vs 12 ≤ 22) and
  `d69_board_warnings_test.exs` (4 device / board rows). Full `mix test` 4,026 / 4,026.
- Vitest `boardWarnings.test.ts` (5); all 942 / 942. `pnpm typecheck`, `pnpm lint` 0 errors, `mix compile
  --warnings-as-errors`.
- Playwright `tasks/task-board-d69-warnings.spec.ts` (7: 1440 not ready / short / Taproom / Open Fermentation,
  800 × 1154 device × 2, 360 one-day and vertical), green 4 times. `impact.ts` coupling `board-warnings` (Flags,
  schedule, `tasks.ex`, FlagFixes, the board files → this spec and `d67-fixes`).
- `pnpm e2e --changed`: 1,390 tests: 1,385 passed, 2 failed, 3 skipped, 58.6 min (2026-12-25 16:59, full suite selected). The 2 failures passed alone, each twice (`--repeat-each=2`): `d48-fix-cycle-4` X2 (known timing flake) and `d63-fix-1` 360 px Back after deleting (brand) (20/20 with its siblings). Neither touches Stop 7 code. This is also the full check for 6_1.

### Lead decisions 7_1
- #1 one card per flag at its first short day, and #2 the tap-then-tap on touch screens: kept as built.
- #3 **" · None" fixed at the source:** `Ingredients.Products.line_name/1` drops a trailing " · None" (the
  library's name for a product with no manufacturer, D65 decision 8). `Flags` uses it for the Short flag's
  sentence and fix name and for the Not ready to use lot names, so the Gantt flags, their fix dialogs and the
  board cards (text and note) all read "Dextrose Dry"; `TurnSentences` calls the same helper. The library and the
  line rows are unchanged. The UI builds no flag names. ExUnit: a Whirlfloc with no manufacturer short on a
  card, its note and fix, and `line_name/1`. Playwright: a `[TEST-TEMP]` dextrose with no manufacturer (card,
  note, the Gantt flag's message and fix name) and no card on the board with "· None", the seed's included.
- #4 the `--changed` run above is Stop 7's and 6_1's full local check; both failures marked flakes in Runs.

## Stop 8: reseed and close-out

1. **The reseed** (`RockcutApi.Seeds.SyntheticD69`, the setup stage `:scenario_fermentation` after the recipes,
   fail-closed like the rest): a "[SEED] Galactic" recipe (sample A plus PDH hops on day 5, a day 3 dextrose with no
   step, Amylo's dextrose and Clarity Ferm on day 9, FDH hops on day 11), a `[SEED] DX-1` dextrose lot (250 lb),
   and three Galactic batches on the "[SEED] Hazy with AMG" template in three new tanks (FV10–FV12, so they share
   no tank with the other seeded batches), each brewed through D66's own functions (start, knockout OG and volume,
   finish, Brew day) and then dated back to its brew day. The numbers are the next free ones (#44–#46 on a fresh
   seed). For QA:
   - **#44 (FV10, day 11)**, as `brewer1` / `brewer2` / `breweryDevice`: FDH due today and open (Citra, Cascade,
     Columbus, 2 turns × …), its hops not On-site; PDH's group checked on day 5 (by `brewer2`); Amylo's dextrose
     and Clarity Ferm (the process aid) checked on day 9, so the eOG goes 15.2 → 16.0 °P from then; the day 3
     dextrose "Not on the Gantt", not checked; readings days 1–10; an Add to pitch on day 2 with no record (Yeast
     source needed); plug dumps on days 4 and 7; FG check day 15, Crash from day 16; no FG.
   - **#45 (FV11, day 16)**: every addition checked; readings days 1–15; FG check Pass yesterday; FG 2.5 °P set
     from the last reading ("Steady three days"), ABV 7.5 %; Crash (Set temp - 58°) due today.
   - **#46 (FV12, day 3), the double brew**: turns 1 and 2 on brew day, turn 3 the next morning (OG 15.0 °P,
     21 bbl); readings days 1–2; the day 3 dextrose today (not on the Gantt); PDH in 2 days.
   - **The harvest due:** Galactic #40's Yeast harvest today (D64's, unchanged).
   - **The Brewery board** (`brewer1`, `breweryMgr`, `breweryDevice`): today, "⚠ #44 dry hop today / … not On-site"
     showing since yesterday; tomorrow, "⚠ P1 brews tomorrow / [SEED] Sample Gypsum short …" (and Calcium
     Chloride); later Short cards for Whirlfloc, Clarity Ferm and the raspberry purée. The Taproom board has none.
   - **The FG check in the [SEED] templates:** Standard ale day 17 and Hazy day 15 (the day before Crash), Lager
     day 15 (with the Diacetyl test, the day before its Crash). The older seeded batches get it too (checked off
     with no result where its day has passed, as `check_off_through` does for every step).
   Idempotent: setup twice gives the same D69 rows (`d69_seeds_test`; `d67_setup_stages_test` "setup twice: the same
   rows" counts every table).
2. **`[TEST-TEMP]` clean-up:** a `[TEST-TEMP]` batch's fermentation checks go with the movements they made (the
   stock goes back), then its added lines, readings, links and batch events (`delete_fermentation_rows/1`; its Add
   to pitch went with Stop 4). A `[TEST-TEMP]` product checked or added on any batch takes its checks (with their
   movements) and added lines with it (both restrict the product). **The D72 water-salt leak:** `d72-brew-log`
   and `d72-stop7b` retired their recipe with the salted 1.1 still on it, so the salt's delete was refused; they now
   delete the published 1.1 once its batch is gone, and `cleanupIngredients` deletes the salt. `recipes/stop7` gap
   14 adds the library's own salts only. **The check:** `pnpm e2e` (local) runs `mix rockcut.synthetic.leftovers`
   before and after and prints "Left on the dev DB ([TEST-TEMP], before → after): products …, ingredients …, water
   salts …, recipes …"; a new `[TEST-TEMP]` water salt is a problem (the run FAILs). The other counts are a line to
   watch, not a check (see Follow-Up Items).
3. **The three Stop 3 browser GAPs**, in `d69-readings`: an SG viewer (`brewer2`'s worker copy set to SG and back:
   the table, the summary, the FG box, knockouts and the Log in SG only; it **found a bug**: the Log stage's
   "Newest: …" summary used the °P sentence; `buildFermStages` now takes the viewer's unit, vitest case added);
   Set FG with 2.6 and 2.4 ("differ by 0.2 °P"), 2.5 with a note, the batch page's Summary FG and ABV, Change… to
   2.4 with both in History and the Log; FG check Fail with Retest after 2 days ("FG check - retest" 2 days on) and
   Pass with a reading → Set FG… filled in.
4. **Coverage sweep:** COVERAGE.md has rows for Stops 5–8 (they were missing) and a §14 index (each scenario and its
   test). GAPs left: the moved-step words ("FDH's 3 hops move to day 9", vitest only), #61's turn added the next
   day in a browser (ExUnit only), and the 5-minute expiry on the Fermentation screen itself (vitest `acting.test`;
   the session is D40's). `impact.ts`: every D69 spec has an entry; the seed is under `rockcut_api/lib/rockcut_api/
   seeds/**` (the full suite); `--changed --dry-run`'s self-check is clean.
5. **Clock-dependent tests:** `d72_added_at_test` "HH:MM is the turn's day…" uses today's 00:00 when 10 minutes ago
   is yesterday. The D69 specs: `d69-og` and `d69-batch-page` skip 00:00–00:30; the rest only break if midnight
   falls inside the test. RUNNING.md's clock notes say so.
6. This record.

### Tests and records
- ExUnit `seeds/d69_seeds_test.exs` (8: #44, #45, #46, the templates, the cards, setup twice; the clean-up of a
  `[TEST-TEMP]` batch and of a `[TEST-TEMP]` product on a `[SEED]` batch); `synthetic_test` (sixteen tanks, the
  Lager's FG check, the brewed Galactic batches), `d67_setup_stages_test` (the new stage).
- Vitest `fermStages.test` (the Log's newest entry in SG).
- Playwright `d69-readings` (3 new tests), `d72-brew-log`, `d72-stop7b`, `recipes/stop7` gap 14, `d69-ferm-screen`.

## QA fix 1 (local QA pass 1)

Brief: `prompts/d69_builder_brief_qa_fix_1.md`; the report: `stepwise_results/d69_local_qa_report.md` (16 gaps).
ExUnit for the API gaps: `fermentation/d69_qa_fix_1_test.exs` (one `describe` per gap) and `d69_og_test.exs`.

| Gap | Result | Commit | Test |
|---|---|---|---|
| 1 (must) group Check of 2+ lines → 500 | **Fixed.** The group's `client_id` is its `group_key`; only its first line stores the `client_id` (the unique index), and a repeat finds every line of the group by its key, so a retried group writes nothing new (also after one of its lines was un-checked). A unique-constraint error on the check route answers 409 `stale_ferm_check` with a sentence, never a 500. | `cddca71e`, `9f71ef97` | ExUnit GAP 1 (2- and 3-line groups, a retry, a retry after an un-check), failing before the fix; Playwright `d69-ferm-screen` "QA fix 1: a group Check of 2…" (desktop) and the device's group Check with a staff code |
| 16 (must) correction amount ≠ its lots | **Fixed: refuse (422).** A check or correction whose lots don't add up to its amount: "4 lb doesn't match the lots: 3 lb from QHB-1." D66's turn correction does **not** refuse: there the rest becomes Source needed (`Draw.draw!` with lots under the amount); left as it is (the turn screen's dialog always sends the lots summing to the amount). The same one lot in another share now logs the amount drawn ("Changed Hop B T90 Pellet: 3 → 4 lb (QHB-1)"), in `TurnSentences` (turn corrections too). | `cddca71e` | ExUnit GAP 16 (check POST, correct PATCH with and without an amount, the sentence) |
| 8 (must) `draws[].ready` false for an On-site process aid | **Fixed: the API was wrong.** `Draw.type_key` (the check's draws, `ready`) and `Inventory` read the raw category key, "consumables" for Process Aids and Water Salts, which has no Ready to use row; the need (the board's and the Gantt's flags) maps those children by name (D67 §8.3). One function now: `Catalog.type_key/1` (`product_type_key/1`, `ingredient_type_key/1`), used by `NeedInput.type_key/1`, `Draw` and `Inventory`. | `cddca71e` | ExUnit GAP 8 (On-site ready → true; moved to the Warehouse → false; the screen's read says the same), failing before |
| 9 (should) screen 2 lb vs board 3 lb to move | **Fixed: one function.** The board's Move… comes from the planned need's draws (stock in brew-day order); the screen's from the stock as it is. **Yes, the 1 lb was B's overdue FDH:** its undone line still counts (L17) and draws the On-site stock first in the need's order, so E needs 1 lb more from the Warehouse. The screen and the Gantt's check-off preview now read an open line's draws from the planned need (`Checks.with_planned_draws/2`), so all three say the board's number; a line the need has no entry for falls back to the stock as it is. | `760a8eab` | ExUnit GAP 9 (B overdue, E on the same hop: 1 vs 2 before, 2 and 2 after) |
| 10 (should) a lost reading save stored twice | **Fixed.** The API already answered a repeat `client_id` (readings, + Add addition, Add to pitch: 200 with the stored row); the dialogs sent a new one on each Save. The screen keeps one `client_id` per open dialog and per group Check until it saves or the dialog closes (`src/lib/clientIds.ts`); the batch page's Add note keeps one too. Set FG with the values it already has changes nothing and logs nothing. + Add note had no `client_id`: migration `20261225230001_d69_batch_note_client_id` adds one (lead ran it on dev) (a repeat answers the first). | `cbdecf44`, `8bf0cd8c` | vitest `clientIds.test`; ExUnit GAP 10 (a reading repeated, Set FG repeated, a note repeated) |
| 7 (should) batch page Used "—" | **Fixed.** A dry hop or fermenter line's Used is its Fermentation check's amount (corrections included; a parent's page sums its parts); a checked + Add addition of an item the recipe lacks is a row of its own, marked Added. | `22817e35`, `9eae8161` | ExUnit GAP 7; Playwright `d69-batch-page` "QA fix 1 (GAP 7)…" (a dry hop's Used 4 lb, the dextrose's 40 lb) |
| 2 (should) device targets under 48 px | **Fixed.** The staff-code dialog (shown on shared devices only) takes the tablet touch theme on every device screen; in the touch theme a small field's own input is 48 px (was 40). Phone and desktop unchanged. | `9f71ef97` | Playwright `d69-ferm-screen` tablet test: boundingBox ≥ 48 for the code field, Cancel, Continue, and the reading dialog's fields and Save at 800 × 1154 |
| 6 (should) ABV stale after a sugar | **Fixed, with L12 amended (lead, 2026-12-25).** A typed FG already showed "ABV now … · Change… to update" after a sugar; an FG **set from a reading** kept that reading's eOG (L12), so a sugar checked after the reading changed nothing, and Change… from the same reading stored the same ABV (QA used Set FG from a reading). Now Set FG stores the ABV on the eOG in force now, from a reading or typed, and "ABV now" compares against it; the Set FG dialog's preview and the Summary's attenuation follow. The batch Summary's FG says "ABV now …" too. | `1dbce7af`, `d56ca829` | ExUnit `d69_og_test` "QA fix 1: Set FG, then a sugar…" (typed, and from a reading taken before the sugar) and its L12 case updated; Playwright `d69-og` "QA fix 1: Set FG, then check a dextrose…" |
| 3 (minor) "Base …" and ".." | **Fixed.** A `base` refusal shows alone, as written (the sentence started with a `[TEST-TEMP]` name, so `recipeError` took it for a field's words). | `ca207256` | vitest `cellRules.test` |
| 4 (minor) one FG three ways | **Fixed.** One half-up rounding (`fixedHalfUp`: SG 3, °P 1, on the float cleaned to 12 digits) for every gravity shown; the FG box shows what was typed. The preview's 1.011 was `toFixed` on 1.01149…. | `ca207256` | vitest `fermReadings.test` |
| 5 (minor) impossible reading saved silently | **Fixed.** "Above the eOG (14.5 °P). Save anyway?" and the same gravity pressed again saves; no ABV or attenuation above the eOG, API and UI ("—"). | `ca207256` | vitest `fermReadings.test`; ExUnit GAP 5 |
| 11 (minor) "Network Error" | **Fixed.** A save with no answer says "Not saved · Retry" (`apiError`, the turn screen's words; its own line says "Not saved" + Retry). | `ca207256` | vitest `turnText.test` |
| 14 (minor) "Later (D69)" | **Fixed: renamed "After brew day"** (the dry hop and fermenter lines, checked on the Fermentation screen; its empty summary already said "Nothing after brew day"). | `ca207256` | vitest `stages.test` |
| Observation: "Due: Gravity check today: 4 additions…" | **Fixed.** A step names only its own lines; others are listed apart: "Gravity check today · 4 additions · 4 lb due". | `ca207256` | vitest `batchFerm.test` |
| 12 device cards with no buttons | **Not a gap (as the lead said); added** one muted line "Fix it on a computer" on a device card with no fix button (a grain Short card keeps Substitute…). | `9eae8161` | Playwright `task-board-d69-warnings` device test |
| 13, 15, a note after packaging | **Not gaps.** No change. | — | — |

**Miss (GAP 1):** `d69-ferm-screen`'s additions test unticks B before the first Check and checks the rest later,
so each UI Check sent one line; its Gantt test uses Check all as planned (`step_lines!`, which sends no
`client_id`); `d69_checks_test`'s "a group…" test checks one line with a `client_id`. Nothing checked two lines
in one request with a `client_id`.

### Tests and records (QA fix 1)

- ExUnit `fermentation/d69_qa_fix_1_test.exs` (new, 12), `d69_og_test.exs` (1 new, 1 changed).
- Vitest `clientIds.test` (new), `cellRules.test`, `fermReadings.test`, `turnText.test`, `stages.test`, `batchFerm.test`.
- Playwright `d69-ferm-screen` (2 new), `d69-og` (1 new), `d69-batch-page` (1 new), `task-board-d69-warnings` (1 new, 1 changed).
- Migration `20261225230001_d69_batch_note_client_id` (`batch_log_entries.client_id`, unique per batch).

## QA fix 2 (local QA recheck 1)

Brief: `prompts/d69_builder_brief_qa_fix_2.md`; the report: `stepwise_results/d69_local_qa_recheck1_report.md`
(gaps 1 not fixed, 17–21, observations). ExUnit: `rockcut_api_web/controllers/d69_qa_fix_2_controller_test.exs`
(through the routes) and `fermentation/d69_qa_fix_2_test.exs`. No migration.

| Gap | Result | Commit | Test |
|---|---|---|---|
| 1, 17 (must) a Check sent again → HTML 500 | **Fixed: a 200 replay.** The repeat path (`client_id` found) answered the stored checks without their preloads, so `check_json` raised `KeyError … :checked_by`. It now loads each stored check (who, device, lots), so a retry of one line or a group answers 200 with `repeat: true`, as the first save did; the screen shows ✓. Nothing is written twice. A **correction** sent again also answers 200: its `client_id` goes in the `ferm_corrected` event's payload (with `check_id`), and a PATCH whose `lock_version` is one behind is the same save when that event carries its `client_id`, or when the stored check already holds what it asks (amount, lots, Added at). The Correct… dialog keeps one `client_id` until it saves or closes. **The fermentation controller can't answer an HTML 500 now:** `action/2` rescues anything with a status of 500 or more and answers JSON `{error: "server_error", message: "Something went wrong on the server. Reload to see what is saved."}`. Exceptions under 500 (404s, 400s) go on as before. **The same pattern elsewhere:** readings, + Add addition, Add to pitch (`TurnPitches.load/1`) and + Add note already reply from what they reload or from ids. Set FG has no `client_id`, and the same values change nothing. Only checks and corrections needed the fix. | `ec4989b2` | ExUnit (routes): a single line, a 3-line group, a device group with a staff code, a correction (with and without its `client_id`), the JSON 500. 6 of 7 failed before (the 7th, the never-corrected sentence, already passed). Playwright `d69-ferm-screen` "QA fix 2: a group Check whose answer is lost…" (desktop) and "…the device…" (staff code entered again, since a write with no answer never confirmed it). Both failed before (the API change reversed) and pass after. |
| 19 (must) a split drops the + Add addition lines | **Fixed (write-time copies).** `Splits.split/2` calls `Added.split!/2`: each **unchecked** added line of the parent is copied onto every part at the part's share (amount × share, 4 dp, as `Lines` scales the recipe lines). Each copy's `client_id` is `"split:<parent line id>"`, a value no client sends. The parent keeps its own rows: a parent with parts has no lines and no need, so they are inert until Undo split. A **checked** one stays on the parent's record (its check, the Log) and goes to no part, since nothing of it is left to do. **Why copies, not a read-time share:** the parts' own added lines already drive planned need, the board's cards, the Gantt links and the check-off draws (`NeedInput`'s `ferm_added`, `Lines.merge_added`), so the copies flow everywhere with no change to those readers. A read-time share would have needed every reader changed. **Undo split** (`Added.unsplit!/2`, before the parts are deleted) sums back per line: the parent's amount, less the shares the split gave, plus what the parts hold now. So a line added on a part (Coriander +1 oz) comes back on the parent, more added to a copy is kept, and a copy removed on a part takes its share off. A split undone with nothing changed leaves the parent as it was. The Gantt's 2-minute Undo now tracks `fermentation_added_lines`. **Found on the way (same rule): a recipe line checked on the parent before the split showed on each part as still to do** (stock could be drawn twice). `Lines.lines/1` and `NeedInput`'s `ferm_checked` now treat the parent's checked lines as done for its parts. A part with a checked line can't be undone: the existing `batch_has_stock` refusal covers it, so it isn't deleted with stock drawn. | `6447f93b` | ExUnit `d69_qa_fix_2_test` (6): split by share with need; undo with a line added on a part and more on a copy, then split and undo again; a checked added line stays on the parent; a recipe line checked before the split; undo refused with a part's check; the Gantt's token Undo. 6 / 6 failed before. Playwright `task-board-d69-warnings` "QA fix 2: split a batch with an added dry hop…": both parts' screens say 4.5 lb, and each part's Not ready card's Move… says 4.5 lb. It failed before and passes after. |
| 20 (should) two tabs correcting one line | **Fixed.** The 409 names the line's latest action: "Jake Brewer changed this line to 2 lb at 01:21. It shows what it is now." (`Checks.stale_sentence/1` reads the latest `ferm_corrected` event for the check; never corrected: "… checked this line at …"). The 409 carries the stored check (`Screen.check_json`), and the open Correct… dialog takes it, so "Checked: ✓ 2 lb" is what is stored. A second Save then applies on top of it, the person having seen it. | `ec4989b2` | ExUnit "the 409 names the latest correction and carries the stored check" (failed before); Playwright `d69-ferm-screen` "QA fix 2: two tabs correct one line…" (two pages) |
| 18 (minor) the Summary's FG unrounded | **Fixed.** The batch page Summary (`fgCell`), the batch page's Fermentation section FG and the Readings stage summary round the FG (`platoShown`). Only the FG box shows it as typed. | `e415629a` | vitest `batchFerm.test` "QA fix 2: a typed FG is rounded in the Summary" |
| ABV format (minor) | **One decimal, with a space: "6.0 %"** (most places already wrote it so). One helper, `abvText` in `lib/gravity.ts`, is used by the Summary, the Batches list, the Fermentation Targets and closed line, the turn screen's Targets (was "6.9%"), the FG box, the Readings rows and summary, Set FG, the chart's hover and "ABV now". The API's Log sentence for Set FG / Change… writes one decimal (`TurnSentences`). Attenuation stays whole ("81 %"). | `e415629a` | vitest `batchFerm.test` "QA fix 2: ABV with one decimal…", `fermTargets.test` (updated); ExUnit "the Log's FG line says ABV with one decimal" |
| eOG Log line names one fermentable (minor) | **Fixed.** The ledger's additions carry the check's `group_key`; the Log's eOG entries merge one group Check's fermentables into one line with the last one's eOG and every name: "eOG 14.7 → 15.5 °P · Dextrose day 6, Mango day 6". | `e415629a` | ExUnit "one group Check of two fermentables: one eOG line naming both" (failed before) |
| 21 (minor) no FG / ABV on the Dashboard | **Not a gap** (lead): the Dashboard's existing OG and Ferm Start columns read the ledger; no columns were added. No change. | — | — |
| Obs.: a split part's status is "planned" | **Pre-existing (D48), no change.** On `develop`, `Splits.split/2` inserts each part with `status: "planned"`, and "Checking the Split off completes the parent and the parts become `fermenting`" (`Steps.complete/4`). D69 didn't change it; its screen already reads a part's fermentation status from its parent (`Checks.status/1`, L13). | — | — |
| Obs.: lines checked on another day move the step's done date | **Expected** (lead). No change. | — | — |
| Bittering "Draft 1 made · Open" | **Not reached because of the recipe, not a gap.** The prompt (`turn-bittering-default`) needs three things. (1) The recipe's Boil or First Wort hop is marked **Bittering** (the recipe editor's Bittering box on that hop row); `Calc.bittering` has no line without it. (2) It is checked on the turn from a lot whose alpha differs from the recipe's expected lot by more than 0.05 %. (3) At that alpha the IBU misses the brand's target by more than the Brewery setting's IBU tolerance (2.0), and the weight that hits it differs from the line's by at least 0.05 lb. It is never shown on the device (`!isDevice`), people only. QA's payload had `bittering_default: null`. The "51.9 IBU … over the aim · Next addition … SKIP IT / KEEP" line QA saw is D66's **hop swap** prompt for the next hop, a different prompt. **Steps (the seed has no recipe with a Bittering hop, so make one):** as brewer1, (a) make a hop product and two lots of it, one 12 % AA and one 20 % AA, and a grain with stock; (b) make a recipe on a new brand: 300 lb of the grain, and the hop at 1.5 lb, Boil, 60 min, **Bittering ticked**, at the 12 % lot's alpha; publish it as 1.0; (c) set the brand's Target IBU to the recipe's own IBU (the Summary bar's IBU, rounded); (d) Plan a batch on that version, brewed today, 2 turns; (e) open turn 1 on a computer (not the device) and Start it; (f) check the bittering hop with ⋮ → Change amount or lot… → the **20 %** lot, 1.5 lb; (g) the Boil stage shows the bittering question under the hop with Yes / No: tap **Yes**. It reads "Draft 1 made · Open", and the same after a reload; Open goes to the draft. | — | Playwright `d72-carry-ins` "D72 gap 13: Yes on the bittering prompt reads "Draft n made · Open", also after a reload" (these steps through the API, then Yes on the page) |

**Miss (GAP 1, QA fix 1's retried-group test):** `d69_qa_fix_1_test` GAP 1 called `Checks.check/3` twice and
compared ids. It never went through the controller, so it never built the JSON (`check_json` reads `checked_by`),
which is where the replay broke. QA fix 1's Playwright group tests sent each group once with an answer. None dropped
the answer and pressed Check again. The new tests go through the routes, and the Playwright ones drop the first answer.

**Found while testing (not mine, for the lead):** `seeds/synthetic_test` "Brewery task board (D38) seeds three
recurring tasks…" fails on 2026-12-26, with QA fix 2's lib changes in place **and reversed** (all of `lib` since
`a36c533e`). It passed in QA fix 1's 12-25 run. The "[SEED] Glycol check" (monthly, by weekday, from today) has no card on
the board's days today (Sat 12/26). It depends on the date and was there before QA fix 2.

### Tests and records (QA fix 2)

- ExUnit `rockcut_api_web/controllers/d69_qa_fix_2_controller_test.exs` (new, 7), `fermentation/d69_qa_fix_2_test.exs` (new, 8).
- Vitest `batchFerm.test` (2 new), `fermTargets.test` (the ABV format).
- Playwright `d69-ferm-screen` (3 new: the lost answer on desktop and the device, two tabs), `task-board-d69-warnings` (1 new: the split).
- No migration.

## QA fix 3 (local QA recheck 2)

Brief: `prompts/d69_builder_brief_qa_fix_3.md`; the report: `stepwise_results/d69_local_qa_recheck2_report.md`
(gaps 22–26, observations). ExUnit: `rockcut_api_web/controllers/d69_qa_fix_3_controller_test.exs` (gap 23,
through the routes), `fermentation/d69_qa_fix_3_test.exs` (gaps 24, 26, Undo split Log) and two new cases in
`d69_list_values_test.exs` (gap 25). No migration.

| Gap | Result | Commit | Test |
|---|---|---|---|
| 25 (must) Ferm Start is today with no knockout start | **Fixed: one function.** `Links.first_brew_on_by_root/1` (the roots' first Brew day, one query) is now what the screen's day 0 (`first_brew_on/1`) and the Batches list's and Dashboard's Ferm Start (`ListValues`) both read. The list took the first knockout's time, and with no Knockout start or end typed that fell back to when the OG was typed (today). Ferm Start shows once a turn has started or the batch is past planned (a planned batch has none, as before). **Query count kept at 2:** the turns and their knockout readings are one query now (a left join), the brew days the second. | `861d8ac4` | ExUnit `d69_list_values_test` "QA fix 3 gap 25: no knockout start typed…" (the list, `for_batches`, a part; failed before: 2026-12-26 vs 12-16) and "a planned batch… no Ferm Start"; the query-count test still says 2. Playwright `d69-batch-page` "QA fix 3 (GAP 25)…": brewed 7 days back with no knockout times; the screen's "Day 7", the list and the Dashboard say day 0. Failed before ("2026-12-26" for "2026-12-19"), passes after. |
| 22 (should) device single-line Check keeps "Not saved · Retry" | **Fixed; the device-only path was the screen's focus hold, not the staff-code wrapper's answer.** `actingRun` resolves a 200 replay as it should (my first repro, retrying before the refresh, passed as the code stood). On the device, tapping Check moves focus to the staff-code field. The screen's `onBlurCapture` saw a field in a dialog and set `focusHeld`. That dialog is the App's (outside the screen), so no focus event ever came back to release it. The 12 s live refresh then stopped applying until the screen's next own write. So the lost save never showed ✓ by itself. QA's script also took the Check button 9 s later, and the "200 with the same client_id" in its log fits its third send. Fixes: (1) the staff-code dialog isn't a focus hold (`inActingDialog`), since the write it waits on applies as the screen's own anyway; (2) a Check's error belongs to the lines it sent and shows only while one of them is still unchecked (`AdditionGroup`, `ProcessAidRow`), so a lost answer that saved clears itself once the refresh shows ✓. The 3-line group and the desktop take the same path. **For the lead:** `TurnScreen` has the same `inDialog(relatedTarget)` pattern (the turn holds its own code, so probably not the App dialog). I didn't change it. | `cdaa0d1d` | Playwright `d69-ferm-screen` (device, 800 × 1154): "QA fix 3: … then the live refresh shows ✓: no Not saved" failed before (the refresh never applied; one GET in 15 s, the screen held) and passes after; "… Check again shows ✓ and no Not saved" (13 s past the refresh) passed before and after. |
| 24 (should) a split parent's page drops a checked + Add addition | **Fixed; I chose to show them on both.** `Checks.parent_checked/1` gives a split parent's own lines checked before the split (recipe and added, via `Lines.own_lines/1`, the parent's lines as if it had no parts), with `read_only: true`. **The batch page** adds them to the Recipe rows. A checked added line is its own row ("Added · 50 mL · 50 mL", as unsplit). A recipe line checked before the split gets its Used back too: it had the same gap, since `drop_parent_checked` takes it off the parts. **The Fermentation screen** lists them in their day stage with ✓ and no ⋮ (and no + Add to the Gantt), so they show read-only, as the brief asks. The API still takes a Correct or Un-check of such a check: a refusal broke the specs' cleanup, which un-checks before Undo split as QA's did. | `41a552ca` | ExUnit `d69_qa_fix_3_test` GAP 24 (3): the page (aid Added 50 / 50; the hop's Used 2 lb), the screen (read-only, day 3), `[]` for unsplit and parts. 3 / 3 failed before. Playwright `d69-batch-page` "QA fix 3 (GAP 24)…": the parent's dextrose row Added · 40 lb · 40 lb; on its screen the line, no ⋮. Failed before (no row), passes after. |
| 26 (should) overdue added line not On-site: no flag, no card | **Fixed, and recipe lines had it too (the brief's "recipe lines do this" doesn't hold).** `Flags.not_ready_to_use` ran from the use day − lead time **through** the use day for every line. An overdue recipe dry hop in the Warehouse got no flag either. `warnings_test` "a past use day still flagged…" even asserts that ("Not ready to use ends on its use day") for a brew day. QA compared a past day with tomorrow, not recipe with added. **The rule now (L17):** a dry hop or fermenter line (`:later`) still to do keeps its flag past its use day until it's checked or moved, with its moves (Move…), and the board shows it on today with "Showing since". Brew-day lines keep their window, so that test is unchanged. One function, `in_window?/2`, for recipe and added lines alike. **For the lead:** a rule change to D67's flag window for later lines. | `929833b5` | ExUnit `d69_qa_fix_3_test` GAP 26 (4): an overdue added hop (flag, moves 3 lb from CT-24-01, card on today since the day before), an overdue recipe dry hop (the same), a control for tomorrow, gone once checked. The first two failed before; the control passed before and after. Playwright `task-board-d69-warnings` "QA fix 3: an overdue added dry hop…": the card on today, Move… 3 lb, the Gantt's flag. Failed before (no card), passes after. |
| 23 (minor) a non-number amount → 500 | **Fixed: one check for every number field.** The 500 was `Checks.holds?/3`, the replay test for a correction one version behind: `dec("lots")` is nil, so `nil and …` raised `BadBooleanError`. With the current `lock_version`, the amount already got "Enter the amount as a number.". The sweep found two more: a `lock_version` that was a map raised `String.Chars` in readings and pitches. `RockcutApiWeb.FermNumbers.check/1` runs on all 14 fermentation write actions after the staff code. It checks `amount`, `lb`, `quantity`, `gravity`, `temp_f`, `ph` and `day`, each lot's and line's `amount` and `lock_version`. Each must be blank, a JSON number or a string of one. Anything else is 422 "Enter … as a number." Ranges and units stay the contexts'. `Checks` also checks a correction's numbers before the replay test, and `holds?` can't raise. | `86abe416` | ExUnit `d69_qa_fix_3_controller_test` (6): QA's exact request → 422 with the sentence; then a sweep. Every number field on check, correct (current and one behind), uncheck, readings (add, change), Set FG, + Add addition, Add to pitch, its correction and its delete. Each is sent "lots", "2..5", a list, a map and `true`, and each answers a 4xx JSON sentence with nothing changed. 4 / 6 failed before (QA's request, Correct, readings, pitches: the 500s above); Check and + Add addition already refused. |
| 6 Undo split Log | **Simpler of the two: the parts' own entries come back.** Undo split moves the parts' batch events and notes onto the parent before the parts are deleted (both cascaded with the part), so "Added … Coriander 1 oz" is on the parent's Log as it was written. A note whose `client_id` the parent already has stays and goes with its part (the unique index). | `c8c2a805` | ExUnit `d69_qa_fix_3_test` "Undo split Log…": a line added and a note on part 1 are on the parent's Log after Undo split. Failed before. |
| Correct… after a 409; Not ready lead time | Not gaps (lead). No change. | — | — |
| `undo_start` refused as brewer1 | **Not a D69 regression.** QA's brew script (`r2_brew.js`) ran as brewer1, and every turn was then finished. Finish clears the turn's holder (`holder_id: nil`). `Authz.can?(_, :undo_start, …)` allows the holder or a Brewery manager (D72 gap 13, `294dabc1`), so after Finish only breweryMgr can undo a start. No change. | — | — |
| Brand page's general edit button has no accessible name | Carry item (Follow-Up Items). Not fixed. | — | — |

**Miss (GAP 25, 6_1's column test):** `d69-batch-page` "6_1 #1…" and `d69_list_values_test` brewed their batches
today and typed a Knockout end (Playwright) or none at all on a batch brewed today (ExUnit). Every fallback the old
`at/3` had (knockout end, knockout start, the OG's entered time, the turn's finish) was today, as was the Brew day.
Nothing brewed on a past day with the knockout times left empty, so the two days never differed.

**Found while testing:** the device's live refresh after any staff-code write (gap 22) stopped applying until the
screen's next own write. That covers every write on the device, not only a lost one, so it was more than the gap.
The fix is the same one.

### Tests and records (QA fix 3)

- ExUnit `rockcut_api_web/controllers/d69_qa_fix_3_controller_test.exs` (new, 6), `fermentation/d69_qa_fix_3_test.exs` (new, 8), `d69_list_values_test.exs` (2 new; the query-count comment).
- Playwright `d69-batch-page` (2 new: gaps 25, 24), `d69-ferm-screen` (2 new: gap 22), `task-board-d69-warnings` (1 new: gap 26).
- New: `RockcutApiWeb.FermNumbers`; `Links.first_brew_on_by_root/1`; `Lines.own_lines/1`, `Lines.has_parts?/1` (public); `Checks.parent_checked/1`; `FermLine.read_only`.
- No migration.

## QA fix 4 (local QA recheck 3)

Brief: `prompts/d69_builder_brief_qa_fix_4.md`. The report: `stepwise_results/d69_local_qa_recheck3_report.md`
(pass; gap 27 and the split observation). ExUnit: `fermentation/d69_qa_fix_4_test.exs` (7). No migration. There's no
recheck after this one, so each fix has a test that fails before and passes after; each was run on the old code.

| Item | Result | Commit | Test |
|---|---|---|---|
| 27 (minor) knockout row dated when the OG was typed | **Fixed at the source, the OG ledger's input (`OgInput.knockout_at/4`), not only the row.** With no Knockout end or start typed, the ledger fell back to when the OG was typed. On a backdated brew that put the knockout days after day 0. The ledger's time also decides the eOG each reading is worked on, so **a reading dated before that time had no eOG or ABV** (my test's day 3 reading: `eog` nil before). QA didn't see that, because its readings were typed after the OG. **The rule now:** a typed Knockout end, else start, as before (the ledger has always taken end first; the brief says start; with only a start typed, as in QA's #48, they agree). Otherwise the start of the brew day in Colorado, untimed. Turn 1 takes day 0 (`Links.first_brew_on/1`, gap 25's), and a later turn takes its own Brew date (it may be brewed the next day); each falls back on the other. **Shown:** the date with no time (`knockouts[].time` and the ledger row's `time` are null). The chart plots it at day 0, and the tooltip says "Day 0 · Turn 1 knockout". `ListValues` uses the same function, so the Batches list's OG can't drift from it. | `a857e665` | ExUnit `d69_qa_fix_4_test` GAP 27 (4), through `GET …/fermentation`: no knockout time (date = day 0, time nil, the ledger row too); a day 3 reading gets the knockout's eOG and an ABV; turn 1 started without a Brew date is still day 0; a Knockout start 13:00 still shows 13:00 (control). 3 / 4 failed before; the control passed. `d69_og_test`'s "SG-typed knockouts…" asserted a time on an untimed knockout and now asserts the brew day with no time. Playwright `d69-batch-page` "QA fix 3 (GAP 25)…" extended: the row is "Brew · 12/19" with no time, one chart point, tooltip "Day 0". Failed before (the row read "7 · 12/26 07:12", QA's symptom), passes after. |
| Split past an overdue step (QA observation) | **Found and written up, plus one small fix (the lead chose "minimal + follow-up").** **Recipe lines and + Add addition lines both do it.** On the same day and kind they're one line (`dry_hop:7:…`, 2 + 3 lb → 2.5 lb a part), so both go unlinked together. **Where it comes from:** the step staying on the parent is develop's split (D48). `Splits.split/2` moves only open steps due on or after the split day, so an overdue PDH/FDH stays. The lines going unlinked comes from D69's per-batch links (L13, a part links only to its own steps). It doesn't come from gap 19's copy. **What a brewer sees (ExUnit, before the fix):** a part's line **can be checked** (stock drawn). The parent's step has no lines, so it **never checks itself off**. It **checks off by hand** from the Gantt or the board, with D47's usual late-step question (move all / move only). Until then the Gantt and the board show it overdue, and after it's checked off nothing else changes. **One thing was broken:** the part's "Not on the Gantt" line offered **+ Add to the Gantt**, and a part refuses any step before its split ("A step can't come before the split.", `:before_split`). **The fix:** a part's line with no step whose day is before its parent's Split gets `before_split` (`split_on`, `parent_label`, `parent_step`, `parent_step_done`). The screen shows "Not on the Gantt · Before the split (12/26) · #51's FDH is still open" (or "is checked off") and no + Add to the Gantt. Not changed (D48's rule; for the lead): copying an overdue addition step to the parts. | `25cb354e` | ExUnit `d69_qa_fix_4_test` "split past an overdue dry hop" (3): the step stays on the parent and each part's one line has no step, has `before_split`, and `add_step` on that day is refused; a part's line checks, and the parent's FDH asks `answer_required` and checks off with `move_only`, after which the other part says "checked off"; after Undo split, the parent's line is back on its FDH with no `before_split` (control). 2 / 3 failed before; the control passed. Playwright `d69-batch-page` "QA fix 4: split past an overdue dry hop…": brewed 9 days back, split today; the part's day 7 group says it's before the split and has no + Add to the Gantt. Failed before (no `before_split`), passes after. vitest `fermStages.test` `beforeSplitText` (3 cases). |
| Device retry asks for the code again | Not a gap (brief). No change. | — | — |
| HTML 404 on `GET /api/batches/<deleted id>` | Not a gap: `config/dev.exs` sets `debug_errors: true` (Phoenix's HTML debug page). `config/config.exs` renders errors as `ErrorJSON` only, and prod doesn't turn on `debug_errors`. No change. | — | — |

### Tests and records (QA fix 4)

- ExUnit `fermentation/d69_qa_fix_4_test.exs` (new, 7; committed with `25cb354e`, since its split cases need that commit), `d69_og_test.exs` (1 assertion).
- Playwright `d69-batch-page` (1 new: the split; GAP 25's test extended for gap 27). vitest `fermStages.test` (1 new).
- New: `OgInput.knockout_at/4` (public; `ListValues` calls it), the ledger turn row's `timed`, `FermLine.before_split`, `beforeSplitText`.
- No migration.
- Runs: before and after for each fix (ExUnit 5 → 0 failed, Playwright 2 → 0); `mix test` 4,086 + 1 known; vitest 951; typecheck and lint clean; the targeted 121 twice green; reseed; `pnpm e2e --changed` 1,403 passed and 3 failed (S74 and `d63-fix-1` pass alone; P123 is a d49 test flake, 2 of 5 alone, in a dialog D69 doesn't touch). See Runs, 2026-12-26 07:0x–08:49.

## DEV fix 1 (DEV gate, Playwright)

Brief: `prompts/d69_builder_brief_dev_fix_1.md`. The DEV gate (Runs, 2026-12-26 11:37) had one real DEV failure:
`d56-gantt:118`, D56's DEV gap 1. At 1366 × 768 with the Undo snackbar up, the last option ("Something else") of the
batch dialog's Add step → Step menu measured 708 at its bottom, with the snackbar's top at 696. Local work only (DEV
QA was running); UI tests only, no API change, so no `mix test`.

| Item | Result | Commit | Test |
|---|---|---|---|
| DEV gap 1's Step menu over the snackbar | **Not a product bug: the test measured an option that was out of sight.** The menu already ends above the snackbar and scrolls. DEV's 19 step types make the list taller than MUI's menu limit (the screen less 96 px, 672 px at 768). MUI would put it at 80–752 (16 px from the bottom); D56's fit (`flows.tsx`, `fitAbove`) moves it up to 16–688, 8 px above the snackbar's top at 696; the list scrolls inside it. The last option's box, 672–708, is the part of the list below the fold (16 + 8 px padding + 19 × 36 px = 708), hidden by the menu and not drawn over the snackbar. The old test read that box without scrolling to it. Locally, at 1366 × 480, the old test fails the same way (menu 16–400, snackbar 408, option 600–636), and a person sees the menu end above the snackbar and scrolls to "Something else". Playwright's click scrolls to it too, so on DEV the click would have worked; the test failed before it. **The test now** checks the menu's own bottom against the snackbar's top. It also checks whether the list scrolls (expected only at 1366 × 480 with our seed), then scrolls to "Something else" and checks that it is above the snackbar, that it's what's under its centre, that it can be clicked, and that the Undo is still there. It runs at 1366 × 768 (QA's), 1366 × 480 (too short for the seed's list, so it scrolls as DEV's did; no shared rows), and the brewhouse tablet in portrait 800 × 1154 and landscape 1154 × 800. **No product change.** | `dbb4341b` | `d56-gantt` "DEV gap 1 … (W × H)", 4 cases. **Before:** the old assertions at 1366 × 480 fail as on DEV (Runs, 16:0x). The new test passes on the old code, because the product already did this. With the fit turned off it fails at 3 of 4 sizes (56 px into the snackbar), so it still guards the fit. |
| Other menus in the batch dialog and the Gantt's dialogs | **The same placement, and the same fit: nothing to fix.** The fit runs over every `.MuiPopover-paper` while the snackbar shows. Every Select in `BatchChangeDialogs.tsx` (Step, Package, Assigned to, the ramp's phase, Transfer or filter, Split method, the split tanks), `TankSelect`, `StepLinks`, and the Gantt's `Menu`s (`GanttPage.tsx` assign and the bar menu, `GanttToolbar.tsx`) open in a MUI Popover and get it. None of the Gantt's dialogs uses an Autocomplete or Popper (which the fit doesn't cover). `DateField` is a native date input. A long Tank or Assigned to list behaves like the Step list (it ends above the snackbar and scrolls). | — | — |
| The 11 failures and 5 flakes that passed alone | **DEV timing**, as in D72's gate. `d48-fix-cycle-4:29` X2 was already in `KNOWN_FLAKES` ('timing'). **The other 15 added to `KNOWN_FLAKES`** as 'DEV load' entries (they match only on a DEV run, so a local failure isn't labelled), source "D69 DEV run (20261226-113732 …); 5911". Failures: `d66-readings:262`, `:309`, `d66-yeast:160`, `:194`, `d72-lines:312`, `:379`, `:397`, `:445`, `d72-shell:561` (the line has three cases; "boil running" failed), `task-board-linked:239` P99/P100. Flakes: `d69-readings:256`, `d72-lines:282`, `d72-stop7b:257`, `d72-timers:159`, `:220`. LEAD: name them on task 5911 (I can't reach it from here). | `dbb4341b` | The runner's `KNOWN_FLAKES` self-check (`--changed --dry-run`) passes. |

### Tests and records (DEV fix 1)

- Playwright `d56-gantt` "DEV gap 1" now 4 cases (one test before). `tests/impact.ts`: 15 `KNOWN_FLAKES` entries.
- No app code, no API, no migration; no `mix test` (UI tests only).
- Runs: vitest 951 passed; `pnpm typecheck` clean; lint 0 errors (`d56-gantt` 3 warnings, as before); the
  Gantt batch-dialog specs twice, 64 passed; `pnpm e2e --changed` 1,408 passed and 1 failed (S74, the known touch-drag
  flake, 2 of 2 alone). See Runs, 2026-12-26 11:37–17:2x.

## DEV fix 2 (DEV gap 1's new test, on DEV)

Brief: `prompts/d69_builder_brief_dev_fix_2.md`. The lead ran DEV fix 1's test on DEV (Runs, 2026-12-26 17:49). At
1366 × 768 the menu ended above the snackbar, as it should. The test then expected the list not to scroll, which only
holds for our seed's count: DEV's 19 step types scroll at 768 too, and prod will have its own count.

| Item | Result | Commit | Test |
|---|---|---|---|
| The scroll check tied to the seed's step-type count | **Fixed in the test.** The case's flag is now `mustScroll`, which is true only at 1366 × 480. That screen is shorter than any list of step types the seed or DEV has, so it is sure to scroll with our seed and still exercises the scroll path locally. At the other sizes the list may scroll or not, and the test doesn't check which. Every other check stays at all 4 sizes: the menu above the snackbar; scroll to "Something else"; it's above the snackbar, under its own centre and clickable; Undo still there. These hold whether the list scrolls or not. No product change. | (this commit) | `d56-gantt` "DEV gap 1 … (W × H)". The whole spec twice locally: 12 of 12. The case DEV failed, 1366 × 768 with a scrolling list, now passes the same way as 1366 × 480 does locally. |


## DEV fix 3 (the DEV QA pass)

Brief: `prompts/d69_builder_brief_dev_fix_3.md`. DEV QA pass on `e698992`, 2026-12-26 16:10–19:00: **fail, 12 gaps, 9
fixed here and 3 not gaps** (report `~/src/rockcut-d69-devqa/results/d69_dev_qa_report.md`). Local work only (DEV
claimed, QA's data on it). ExUnit `fermentation/d69_dev_fix_3_test.exs` (6), Playwright
`production/d69-dev-fix-3.spec.ts` (9). No migration. Each fix's test was run on the old code first (Runs, 21:xx–22:00).

| Gap | Result | Commit | Test |
|---|---|---|---|
| 1 (must) a sugar with no extract lowered the eOG | **Fixed.** `Og.compute/1` leaves out an addition whose extract isn't known (a sugar with no Extract % FGDB, a fruit with no Brix): neither its extract nor its weight, so the eOG is unchanged. A typed 0 still counts (it dilutes, as before). The ledger lists them (`no_extract`). **Said in plain words:** the line, open or checked, says "No extract set, so eOG is unchanged · Set it on the product" (link to `/ingredients/products/:id`; "No Brix set" for fruit); Targets' eOG cell and the batch page's eOG add "<name> day N not counted: no extract set"; the Log has "eOG unchanged · <name> day N: no extract set, so it isn't counted". Setting the extract later counts it from its Added at. **The Add product paths:** the ingredient page's Add product and the Ingredient Library's Add → Product both already show Extract (% FGDB) for a sugar and Brix low / High for a fruit, before and after a Form is picked (`ProductDialog` d65 feature fields). + Add addition has no new-product path (it picks an existing product). No change there; the new test guards both. | `e92627e8` | ExUnit gap 1 (3): no extract → eOG = OG, both lines' `no_extract`, Targets, Log, batch page, then an extract set; a typed 0; `Og.compute` with fruit (no Brix and Brix 60). 3 / 3 failed before. Playwright "gap 1: a sugar with no extract…" (failed before: no line note) and "gap 1: Add product has Extract… / Brix…" (a guard, passed before). vitest `fermStages.test` `noExtractText`, `fermTargets.test` and `batchFerm.test` eOG notes. `d69_qa_fix_2_test` "two fermentables" now gives its sugars an extract. |
| 11 (must) the FG box showed no "ABV now" after a sugar | **Why local passed and DEV "didn't": the FG box line was there on DEV.** `8e18e89a` (the `ferm-fg-abv-now` line) is in `e698992`; the screen and the batch page take `abv_now` from the same `Screen.fg_json/3` with the same ledger; and on the old code my Playwright test of QA's path B (Set FG, + Add addition, Check, Correct… 4 → 40 lb, then a reload) **shows "ABV now … · Change… to update" in the FG box**. QA's scripts never read `ferm-fg-abv-now`: they grep the page's text by line for `^FG \d|eOG|…`, and the hint is its own line, so the quote "FG 3.1 °P · 6.3 % ABV" is the line above it. **What did contradict it: Targets' This batch ABV**, the stored ABV with no hint. Fixed: Targets' ABV cell notes "now 6.4 %" whenever the FG box says ABV now (the closed Targets line too: "ABV 6.3 % (now 6.4 %)"). The stored ABV stays in Targets and the Batches list (lead decisions 5_2). | `e92627e8` | Playwright "gap 11: a sugar checked, then corrected 4 → 40 lb…": the FG box (also after a reload) and Targets. Failed before **at Targets only**. ExUnit gap 11: the correction path's `fg.abv_now` = `Og.abv(eog, 3.1)` = the batch page's (a guard; passed before). vitest `fermTargets.test` gap 11. |
| 6 (should) the phone's today and Next titles overflow | **Fixed.** `TimerBox` (`turn/TurnHeader.tsx`) takes `wrap`; the Fermentation header's two boxes pass it, so on a phone the value wraps inside its box (15 px, centred, `overflowWrap: anywhere`); the turn screen's boxes are unchanged. | `e92627e8` | Playwright "gap 6: at 360 / 390 / 412 px…" (a long today: three steps added): label, value and sub inside their own box, the boxes side by side, the value not cut. 3 / 3 failed before (the value 51 px outside the box at 360). |
| 8 (should) no Saving… / Saved on Save reading, Set FG, Add note | **Fixed.** The three dialogs show "Saving…" while the write is out (`fermentation/DialogSave.tsx`), and the screen's `write` carries a save key, so after it closes "Saved" shows by the Readings stage (`ferm-reading-save`, `ferm-fg-save`) and the Log (`ferm-note-save`), as Check's line does (D72's `SaveLine`), kept through the live refresh. | `e92627e8` | Playwright "gap 8: on a slow network…" (each write held 1.5 s). Failed before. |
| 9 (minor) "Not saved · Retry" wasn't a button | **Fixed.** In the reading, Set FG and note dialogs a lost save shows "Not saved" and a **Retry** button that sends the same save again with the same `client_id` (kept until it saves or the dialog closes), so a write that did land isn't stored twice. | `e92627e8` | Playwright "gap 9: offline…": offline Save → Not saved + Retry, online, Retry → one reading. Failed before (no button). |
| 3 (minor) a corrected Added at lost its date | **Fixed.** A check's values carry `added_on` (its Colorado date); a correction that moves the day reads "added at: 12/19 14:05 → 12/26 10:00"; a same-day change stays times only. | `e92627e8` | ExUnit gap 3 (2): the moved day (failed before) and the same day (a guard). |
| 4 (minor) PDH and FDH on one day in one group | **Fixed.** A day's groups split by their step: two steps of one kind on one day are two groups, each step's lines under its own (one step keeps the old key). | `e92627e8` | vitest `fermStages.test` gap 4 (failed before). |
| 7 (minor) the phone Set FG table cut off; "0.000 SG" for 0.1 °P | **Fixed.** On a phone the Last readings table drops Atten. and By to a caption under the day and pads less, so it fits 360 px. "differ by" shows 4 decimals of SG when it's under 0.0005, with the °P beside it ("0.0004 SG (0.1 °P)"), and 2 of °P under 0.05. | `e92627e8` | Playwright "gap 7: Set FG's Last readings table fits the dialog at 360 px" (failed before). vitest `fermReadings.test` `differText`. |
| 12 (minor) "QWH-A + QWH-A · 5 lb" on an overdue line | **Fixed.** A lot drawn from two places shows once, and a line **due or overdue** says what isn't ready, as the Gantt flag and the board card do: "3 lb in the Warehouse, not ready to use". Not on a later line: the Gantt flags from the use day less the type's lead days (default 1), so the screen says it on fewer days, never more. | `e92627e8` | vitest `fermStages.test` gap 12 (`drawLotsText`, `notReadyText`, the due / later rule; failed before). `d69-ferm-screen` "the screen…" now expects the note on its PDH line (due today, lot in the Warehouse). |
| 2, 5, 10 | Not gaps (brief): Dashboard FG/ABV, Collapse navigation 30 × 30 (D72 backlog), no Substitute… on a hop card. No change. Observations: no change. | — | — |
| brewer2's `board_settings` reset on DEV (~17:42–17:50) | **Found: any e2e run does it, not that spec.** Every run's `setup` project (`tests/auth.setup.ts`) mints tokens with `Synthetic.mint_tokens/0` (on DEV through `fly ssh` → `Release.mint_tokens_json/0`, the same function), which calls `reset_board_settings/0` (`seeds/synthetic.ex`): every `@rockcut-test.com` account's `board_settings`, `gravity_unit` included, back to `%{}`. The lead's 17:49 DEV run of `d56-gantt` "DEV gap 1" ran `setup` first, so it reset QA's personas mid-pass. `d56-gantt` itself doesn't touch settings. **Not changed (listed for the lead):** during a DEV QA pass, either don't run e2e on DEV, or run it with tokens minted **before** the pass starts (`E2E_TOKENS_JSON`, which skips the mint; every mint resets, so minting mid-pass doesn't help). Making the mint not reset would let one run's settings leak into the next. | — | Read: `auth.setup.ts`, `Synthetic.mint_tokens/0`. |

### Tests and records (DEV fix 3)

- ExUnit `fermentation/d69_dev_fix_3_test.exs` (new, 6); `d69_qa_fix_2_test.exs` (1 test given extracts).
- Playwright `production/d69-dev-fix-3.spec.ts` (new, 9; in `tests/impact.ts` under `fermentation-screen` and `fermentation-og`; own rows only, no `SHARED_STATE`); `d69-ferm-screen` (1 expectation).
- vitest: `fermStages.test`, `fermTargets.test`, `batchFerm.test`, `fermReadings.test`.
- New: `Og` ledger `no_extract`, `FermLine.no_extract`, Targets / summary `eog_no_extract`, the `eog_no_extract` Log entry, check values' `added_on`, `DialogSave`, `TimerBox` `wrap`, `drawLotsText`, `notReadyText`, `noExtractText`, `abvNowNote`, `noExtractNote`.
- No migration.
- Runs: before and after for each fix (ExUnit 4 → 0 failed, Playwright 8 → 0); `mix test` 4,093 with 1 known (the Glycol seed date) after the boundary fix; vitest 958; typecheck clean; lint 0 errors; the targeted 130 twice green; `pnpm e2e --changed` 1,417 passed and 1 failed (`d63-fix-1:70`, the known flake, 49 of 50 alone). See Runs, 2026-12-26 21:xx–23:5x.


## DEV fix 4 (DEV QA recheck 1, gap 13)

Brief: `prompts/d69_builder_brief_dev_fix_4.md`. **DEV QA recheck 1 on `a55d679`, 2026-12-26/27 23:58–00:56: the nine
DEV fix 3 fixes pass; gap 13 is new; gap 14 was the setup (the recipe had no bittering hop marked).** Report
`~/src/rockcut-d69-devqa/results/d69_dev_qa_recheck1_report.md`. (`a55d679b`, after DEV fix 3's record: `d63-fix-1:70`'s
"Back after deleting" read-count race in `KNOWN_FLAKES`, 'timing', 5911; the title prefix covers the loop's five cases.)
Local work only (DEV QA running). UI only: no API change, so no `mix test`.

| Gap | Result | Commit | Test |
|---|---|---|---|
| 13 (minor) the chart's °F labels overlap | **Fixed.** The °F step was 5° unless the span passed 75°, whatever the panel's height (70 px desktop, 56 px phone), so a crash's 30–75° range drew 10 labels 10 px apart (desktop, 15 px tall labels as drawn) or 5.4 px apart (360 px, 10 px tall). **Now each axis's step comes from its span and its height** (`axisStep`, `fermReadings.ts`): the smallest of a list of round steps, never less than the old rule's, whose labels are at least 14 px apart (`TICK_GAP`). °F: 5, 10, 15, 20, 25, 50 (the crash: 10° on desktop, 15° on a phone); gridlines fall on whole multiples of the step (`ticks`). **The gravity axis had the same problem only for wide ranges** (e.g. SG 1.000–1.120 at 0.01 over 120 px is 10 px apart): it steps the same way (SG 0.005, 0.01, 0.02, 0.05, 0.1; °P 2, 4, 5, 10, 20), and the usual ranges keep the old steps. The panels' heights don't change with width, so 412 px draws as 1440 does. | (this commit) | vitest `fermReadings.test` "DEV fix 4 (gap 13)" (4): the crash range at 70 and 56 px, a narrow span keeps 5°, gravity's usual and wide ranges, `axisStep`. 4 / 4 failed on the old code. Playwright `d69-dev-fix-3` "gap 13: readings 36–66 °F…" at 1440 × 900 and 360 × 780: no two °F labels' boxes overlap, nor two gravity labels. Both failed on the old code (10 labels, each overlapping the next) and pass after. |

---

## Deviations from Spec

- Gap 13's wording: "Draft 1 made · Open", not decision 25's "Draft v1.3 made · Open" (see Carry-ins). For the lead.
- Stop 1: one `batch_events` row per group check (its lines in the payload), not one per line; correct and
  un-check are one row each. **Kept** (lead decisions 1.1 #1).
- Stop 1: un-checking an addition step on the Gantt leaves its line checks as they are (the stock stays drawn);
  only un-checking a line re-opens the step. **Kept** (lead decisions 1.1 #2), and the Gantt's un-check and the
  Undo of a check-off say so: "FDH's 3 checked lines stay checked; un-check them on the Fermentation screen."
  (`Checks.stay_checked/1`, Stop 2). Checking the step off again with every line checked asks nothing.
- Stop 1: the brief's `ingredient_movements` is the existing `inventory_movements` table.
- Stop 2: the read is `GET /api/production/batches/:id/fermentation` (beside Stop 1's routes), not the brief's
  `/api/batches/:id/fermentation`. For the lead.
- Stop 2: the Log stage shows notes and batch events only; Gantt step check-offs aren't batch events, so they
  don't show there. For the lead.
- Stop 2: the mock's "+ Add addition" isn't in the brief and isn't built. For the lead. **Built in Stop 3**
  (decision 43).
- Stop 3: FermChart is two stacked panels (gravity, temperature) on one day axis, not the mock's one panel with
  temperature on a right-hand axis (a dual axis). ABV stays on the gravity panel's left grid, as in the mock.
- Stop 3: the Log shows Gantt step check-offs but not un-checks (nothing records an un-check). **Kept** (lead
  decisions 3_2 #3).
- Stop 4: Add to pitch takes a day (`pitched_on`), not a time; the row shows the save time only when saved on that
  day. No time column was added. For the lead.
- Stop 4: Add to pitch doesn't lower the turn screen's "more needed" or the pitch weight target (brew-day pitches
  only). For the lead.
- Stop 3: a Gravity check un-checked on the Gantt leaves its reading on the batch (it's a reading like any other;
  remove it from the table). **Kept** (lead decisions 3_2 #4): the reading keeps its step tag; checking the step
  off again asks for a reading as usual.
- Stop 7: one card per flag, on the flag's use day: a shortage (`ingredient_short`, one per batch and item) uses
  its first short day, so an item short on two days is one card, not one per day. For the lead.
- Stop 7: on a screen with no hover, the first tap on a card opens the note and the second opens the batch (the
  spec has both "a tap on the tablet" for the note and "tapping the card opens the batch"). For the lead.
- Stop 7: the board specs date their batches from the real Colorado today; the cards' days come from the server,
  so no page clock.
- Stop 8: the reseed's D69 batches are in three new tanks (FV10–FV12), not among FV1–FV9, so no other seeded batch
  or flag changes; their numbers are the next free ones (#44–#46), not the mock's #57 / #61. For the lead.
- QA fix 1: L12 amended (lead, 2026-12-25): Set FG's ABV is on the eOG in force now, from a reading or typed
  (was: a reading's eOG then).
- QA fix 1 (GAP 9): an open line's draws on the Fermentation screen and the Gantt's check-off preview are the
  planned need's (brew-day order, another batch's overdue line first), not the stock as it is, so they match the
  board's Move…. Checking the line still draws from the stock as it is then.
- QA fix 1 (GAP 16): D66's turn correction keeps its rule (lots under the amount: the rest is Source needed); only
  D69's checks and corrections refuse lots that don't add up. For the lead.
- Stop 8: the leftover check fails a run only on a new `[TEST-TEMP]` water salt; products, ingredients and recipes
  are counted, not checked (the specs retire their recipes by design, and many specs' products stay until the
  next setup). For the lead.
- QA fix 2 (GAP 1): a Check or correction sent again answers **200 as saved** (`repeat: true`), not 409. A
  correction counts as the same save when its `client_id` is on the check's last `ferm_corrected` event, or when
  the stored check already holds what it asks (the second also answers 200 to another person who typed the
  same value).
- QA fix 2 (GAP 19): + Add addition lines are copied onto the parts at a split (`client_id` `"split:<id>"`) and
  summed back on Undo split. A line checked on the parent before the split, recipe or added, is no part's to-do or
  need now (it was one before for recipe lines). For the lead.
- QA fix 2: ABV is "6.0 %" on the turn screen's Targets too (D72's was "6.9%"), so it is one format everywhere.
- QA fix 3 (GAP 26, L17): D67's Not ready to use flag for a dry hop or fermenter line still to do no longer ends on
  its use day. It stays (and its board card on today) until the line is checked or moved; brew-day lines keep the
  old window. For the lead.
- QA fix 3 (GAP 25): Ferm Start on the Batches list and the Dashboard is the first Brew day (the screen's day 0), not
  the first knockout's time (Matt's decision).

---

## Follow-Up Items

- [ ] QA fix 2: `seeds/synthetic_test` "Brewery task board (D38) seeds three recurring tasks…" fails on
  2026-12-26 with or without QA fix 2 (the "[SEED] Glycol check" has no card today). It depends on the date. For the lead.

- [ ] QA fix 3 (carry): the brand page's general section edit button has no accessible name (only the Brewing
  section's EDIT is labelled). Not fixed.
- [ ] QA fix 4 (lead): a split past an overdue addition step leaves that step on the parent (D48's rule) and the
  parts' lines unlinked. They check, and the parent's step checks off by hand, but it never checks itself off. If
  wanted: copy an open addition step that still has lines onto the parts (on the split day), link the parts' lines
  to the copies, and restore the date and link on Undo split. That changes D48's split rule, so it's not done here.
- [ ] QA fix 3: `TurnScreen` releases its focus hold the same way the Fermentation screen did
  (`inDialog(e.relatedTarget)` on blur). If an App-level dialog ever takes focus from it, its live refresh would
  stick the same way. For the lead.

- [x] D69 Stop 0 carry-in: Matt's Samsung tablet check passed 2026-12-28 on DEV (`c1701d82`): tone yes, wake lock
  yes, vibration n/a (no motor on the tablet).
- [ ] DEV QA recheck 3 gap 15 (minor): the Readings chart's hover shows one reading per day, not the dot under the
  pointer, and a tap shows nothing on touch. Backlog task 7248 (Matt, 2026-12-27).
- [ ] DEV QA pass gap 5: Collapse navigation at 30 × 30 on the device in landscape. Already backlogged with D72
  (task 7165).
- [ ] Every e2e run's `setup` mints tokens, and minting resets every synthetic persona's `board_settings`. Don't run
  e2e on DEV during a DEV QA pass, or use `E2E_TOKENS_JSON` minted before it (task 5911 note).
- [x] `d72_added_at_test` "HH:MM is the turn's day…" fails 00:00–00:10 Denver (clock-dependent, D72's test): pin
  its times off midnight. Found in D69 Stop 1's full run. **Done in Stop 8.**
- [x] Stop 2: Playwright for the links on screen and the Gantt's lines prompt (`d69-ferm-screen`). The move
  snackbar's "FDH's 3 hops move to day 9" stays vitest only.
- [x] Stop 7: Playwright for a linked task's ⋮ Open Fermentation (`task-board-d69-warnings`).
- [ ] Un-checks of fermentation steps aren't in the Log (no event row records them; lead decisions 3_2 #3). If
  wanted later, `Steps.uncomplete` would need to write one.
- [x] D72's specs (`d72-6e…`, `d72-stop7b…`, "D72 lot gypsum") leave their `[TEST-TEMP]` water salts on the dev DB
  (27 per full run on 2026-12-25); `recipes/stop7:698` adds every water salt, so its Brew Log outgrows 2 pages.
  A reseed clears it; the specs' cleanup should take the salts (found in Stop 4's `--changed` run). **Done in Stop 8**
  (and `pnpm e2e`'s leftover line).
- [x] Stop 8: the three Stop 3 browser GAPs (an SG viewer; Set FG's "differ" with Change… history; FG check Fail
  → retest and Pass → Set FG filled in), in `tests/COVERAGE.md` (lead decisions 3_2 #5). **Done in Stop 8.**
- [ ] Other specs leave `[TEST-TEMP]` rows until the next setup: in Stop 8's two small runs, 48 products, 116
  ingredients and 88 recipes (`NeedRecipes.cleanup` retires recipes by design; a retired recipe keeps its
  ingredients). `pnpm e2e` prints the counts; only water salts fail a run. If wanted, the specs' clean-ups could
  delete what they can, or the runner could fail on any growth.
- [x] `d65-stop2` made `[TEST-TEMP]` "Calcium Chloride" water salts (its UI-made products weren't tracked, so the
  salt's delete was refused). **Fixed in Stop 8** (`adoptProduct`).

---

## Notes

- Stop 1: a step's own check-off from its last line uses `move_only` (a step done early or late moves alone).
  Lead decisions 1.1 #3 (Matt: what was done is always saved): it runs in its own transaction **after** the lines
  are saved, so a refusal (the order rules) leaves the lines checked, the stock drawn and the event written; the
  step stays open and the reply's `held` carries `{step_id, name, message}` (the refusal's own sentence,
  `ProductionErrors.sentence/1`) for Stop 2's "Checked. FDH stays open: <sentence>".
- Stop 3: the reading form's Save previews the check-off with the reading, so the API's refusal ("A reading can't
  be in the future.", the bounds) shows in the form before any other prompt; the write sends the same reading.
- Stop 4: a cancelled Harvest dialog after + Yeast harvest leaves the added step on the Gantt, unchecked (its Undo
  snackbar can take it back; otherwise remove it on the Gantt).
- Stop 5: each reading's ABV and attenuation use the eOG in force at its time, so a later sugar doesn't change
  them; a finished turn with no knockout gravity makes the OG and eOG "—" from then, with the reason, on both
  screens (lead decisions 5_2 #1); a stored FG's ABV stays until FG is set again, and the FG box says "ABV now … ·
  Change… to update" when the reading's ABV differs (5_2 #2); a split part's eOG starts from the parent's at the
  split, then its own additions (5_2 #4); additions in gal add no extract, as the recipe math (5_2 #5).
- Stop 6: the Batches list and the Brewery Dashboard read OG from the ledger and FG / ABV from Set FG, falling back
  to the old typed values for batches before D69, in one query per page (lead decisions 6_1 #1); "· None" never
  prints in a Log line (6_1 #3, then 7_1 #3 at the source).
- Stop 7: one card per flag, on its use day (a shortage on its first short day), computed on each board read, so
  a fix clears it on the next read.
- Stop 8: the seed brews its batches through D66's code and then dates the rows back (turns, knockout readings,
  turn events, Brew day's day). A step that checks itself off from its last line is a `move_only` check-off today,
  so the seed puts each one back on its own day. Readings are 08:30 on each day before today, so a setup early in
  the morning never makes a reading in the future. `check_off_through` still checks off has_result steps with no
  result (the older seeded batches' Diacetyl test and FG check); only #45's FG check has a Pass.
