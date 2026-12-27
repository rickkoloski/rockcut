# D67 builder brief: Stop 6, part 1 (COVERAGE, run docs, and the brewery-board timing)

2026-12-10 · lead → builder.

## Stop 5, from the lead's side

Accepted (`6709872`..`236781f`). The tsc fix and `pnpm typecheck` are right. After a reseed the lead's full
local run was **green: 1,212 passed, 0 failed, 0 flaky, 3 skipped** (65.6 min, started 15:30, log
`/tmp/claude-501/pwlogs/d67_stop5_full_1530.log`, results `rockcut-ui/e2e-results/20261210-153058/`). Add it
to the Runs table. **Flag wording:** Matt keeps "P3 Enos Pils: …" for the D67 flags (lead decisions 1
item 5). It isn't a gap.

An independent QA agent tests D67 locally while you do this stop. **Don't change app code, seeds, or
specs**, and don't restart or reseed anything: this stop is docs and reading only.

## Do

1. **The brewery-board timing.** Full local runs today: 59.4 min (09:29, `20261210-092933`), 63.8 (12:25,
   `20261210-122529`), and 65.6 (15:30, `20261210-153058`). `brewery-board` went 8.8 → 9.5 → 10.3 min with
   **no new tests**. `production` and `ingredients` grew too, partly from new tests. From the three runs'
   `e2e-results/` folders (and the logs in `/tmp/claude-501/pwlogs/`), compare per-test durations in
   `brewery-board`:
   - Is the increase spread across all its tests (the machine), or concentrated in some (a D67 change:
     the schedule header, linked tasks, `TaskLink.sync!`, the schedule read with need and flags)?
   - Name the 10 tests that grew most, with before and after times.
   - If it points at D67 code, say which read or write and what you'd measure next. **Don't fix anything
     now.** The lead decides with Matt.
   - Put the table and your reading in the COMPLETE doc under the Runs table.
2. **`rockcut-ui/tests/COVERAGE.md`**: add D67's scenarios (spec §15) and which spec file and test covers
   each. Mark any scenario covered only by ExUnit, or not at all, and say why.
3. **`rockcut-ui/tests/RUNNING.md`**: audit what D67 changed (new specs, `SHARED_STATE` rows, couplings,
   `pickBrand`, locations in the reseed cleanup, `pnpm typecheck`). Fix anything stale.
4. **`docs/process/three_environment_workflow.md`**: only if a gate step changed. Say if none did.
5. **COMPLETE doc**: fill the "Implementation Details" and "Testing" stubs (short: point to the stop
   sections), and the "Follow-Up Items" (carried items, for example 6711 and 6712, the budget watch, and the
   old briefs naming `pnpm tsc --noEmit`). Add a "Commit → ready" line placeholder at the top for the lead to
   fill at the gate.
6. Don't touch CLAUDE.md (close-out only).

## Checks

Every path, function, and spec name the docs mention exists (grep each). One or two commits, docs only.

## Report

The commits; the brewery-board table and your reading; per doc, a two-line summary of what changed;
anything stale you left alone and why.
