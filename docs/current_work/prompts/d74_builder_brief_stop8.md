# D74 builder brief: Stop 8 (close-out)

2026-12-31 · lead → builder. Same rules as `prompts/d74_builder_brief_stop6.md` ("Read first"). Local only:
no DEV, no push, no PR, no PortableMind. The lead does those after Matt's OK.

## Where D74 stands

- **G10 (local):** passed on 2026-12-29 (local run 4). Since then there have been two full `--changed` runs after
  app fixes: 2026-12-30 13:15 (1 failure, P119) and 19:49 (**PASS**, 1,437/0/0).
- **G9 (DEV, 2 workers):** gate 1 (2026-12-30 00:01, 83d2d32a) **PASS**, 1,424/0/3 flaky, 120.0 min. Gate 2 (09:31)
  FAIL, which led to Stops 6c–6e. Matt decided gate 1 plus one clean rerun after the fixes counts as the
  pair. Gate 3 (2026-12-30 20:54, 162eaa24) **PASS**: 1,435 passed, 0 failed, 3 flaky, 2 skipped, 128.5 min,
  0 API retries. Results `rockcut-ui/e2e-results/20261230-205423/` (timing report `request-timing.md` there),
  log `rockcut-ui/e2e-results/d74-s6-dev-gate3.log`.
- **G11 (worker trial, spec §3.7):** 3 workers (2026-12-31 00:02, 162eaa24) **FAIL**: 1,413 passed, 7 failed,
  8 flaky, 12 skipped, 115.0 min, 0 API retries. 2 failures outside `KNOWN_FLAKES` (`d66-own-recipe:125`,
  `d69-readings:410`); the other 5 are "DEV load" entries. Database-connection queue: 61 % of request time
  (44 % at 2 workers), 15,626 s of request time (10,024 at 2). The failures checked were 5 s page checks
  that timed out while the server queued. 4 workers wasn't run. **Result: the DEV gate count stays at 2.**
  Results `rockcut-ui/e2e-results/20261231-000247/` (timing report there), log
  `rockcut-ui/e2e-results/d74-s7-dev-w3.log`.

## Do

1. **Runs table** (COMPLETE doc, `## Runs`): add rows for DEV gate 3 and the 3-worker run. Then compare the
   table against `rockcut-ui/e2e-results/` and the Stop 6 notes, and add any gate run that's missing: in
   particular local runs 3 and 4 of Stop 6 (2026-12-29), the 83d2d32a local run, and the DEV production run.
   Every failure and flaky test goes in Notes with its `KNOWN_FLAKES` status.
2. **Stop 7 section** in the COMPLETE doc: the trial, the numbers above, the result ("count stays at 2", with
   the reason), and the note that `GET …/pitch_sources` (100–250 queries a request, up to 12.9 s, almost all of
   it queue) is the slowest route on DEV at both counts. That's a candidate for later, not D74 work.
3. **`KNOWN_FLAKES` review** (spec §3.6, §5): every entry that D74 fixed comes out. Every one that's left has
   a current note (the cause, or what was ruled out) and `source` 5911 or D74. For the flaky tests from gate 3
   (`d67-fixes:140`, `d69-readings:180`, `d63-stop-1:116`) and the failed and flaky tests from the 3-worker
   run, use the timing reports' "Failed and flaky tests" sections:
   - If it failed or flaked **at 2 workers** and isn't listed: add it, with what the report shows (for
     example `d67-fixes:140`'s first try waited 6.2 s for `…/need`, 5.5 s of it queued, during the
     `pitch_sources` burst).
   - If it only failed **at 3 workers**: don't add it. Note it in the Stop 7 section instead, since the gate
     runs at 2.
   - Don't fix tests in this stop. If an entry looks like an app bug, stop and ask with `LEAD:`.
   - Move any `impact.ts` line that shifts; `pnpm e2e --dry-run` exits 0.
   - Give the counts before and after (spec §5: 48 at the start).
4. **Selector log:** `node scripts/selector-log.mjs --check` has been stale since before Stop 6 (41 unmarked
   D69/D72 rows, 1 dropped `brew-log.spec.ts:179`). Refresh it so `--check` passes. If refreshing it means
   more than marking and moving rows (any real selector change), stop and ask with `LEAD:`.
5. **Workflow doc in the repo:** if `docs/process/three_environment_workflow.md` (or another repo doc) gives
   a DEV gate worker count, it says 2 and gives the reason in one line. The lead updates the local herdr
   workflow doc.
6. **The COMPLETE record's top section:** the outcome against spec §4 (G1–G11) and §5 (each measure: before,
   after), and the app changes D74 made: the turn page's queries (Stop 4); the Scheduler's `?week=` and Back
   after a delete (Stop 5); the recipe line name box keeps typed text (Stop 6e); and the board-settings save
   queue (P119, Stop 6e). List the tasks to close at the merge: 5911, 7268, and 7251.
7. **Checks:** `pnpm typecheck`, `pnpm lint` (0 errors), `pnpm e2e --dry-run` exits 0. No Playwright or
   ExUnit runs: nothing here changes app or test code. If a change does touch test code beyond `impact.ts`
   lines, say so, and ask before running anything long.

## Report

Commits (record, `KNOWN_FLAKES`, and selector log apart), the `KNOWN_FLAKES` counts, anything you couldn't
place, and any `LEAD:` questions. Keep it short.
