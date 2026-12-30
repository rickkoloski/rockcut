# D74 builder brief: Stop 6c (DEV gate 2 failure and flakes)

2026-12-30 · lead → builder. Same rules as `prompts/d74_builder_brief_stop6.md` ("Read first"). Local only: no
DEV, no push.

## Why

Two full DEV gates at `83d2d32a`, `--workers=2` (shared-cpu-2x / 2 GB, reseeded before each):

- **Gate 1** (00:01, `e2e-results/20261230-000112/`, log `rockcut-ui/e2e-results/d74-s6-dev-gate1.log`): 1,424
  passed, 0 failed, 3 flaky, 120.0 min. PASS.
- **Gate 2** (09:31, `e2e-results/20261230-093109/`, log `rockcut-ui/e2e-results/d74-s6-dev-gate2.log`): 1,429
  passed, **2 failed**, 6 flaky, 120.4 min. FAIL on `brewery/task-board-range.spec.ts:86` (the other failure,
  `d69-readings:256`, is a known flake).

Matt: fix them all. The plan is one more clean DEV gate after this, which pairs with gate 1.

## Do (one commit per item is fine)

1. **`brewery/task-board-range.spec.ts:86`** (failed on both tries, line 118). In the error context the lifted
   card's placeholder is in **Wed 1/6**'s list. Unfinished held **47** cards (mostly leftover
   `No tank · [TEST-TEMP] D69 …` board steps, see item 6), so the list's box runs far past the visible card and
   `u.y + u.height - 4` put the pointer over another day. Aim the "empty end" move at the part of the Unfinished
   list that is on screen (clamp it to its scroll container and the viewport), keeping what the test checks.
   **Proof:** make about 50 overdue `[TEST-TEMP]` tasks first (by API, delete them by id after), then
   `--repeat-each=10`; and the plain `--repeat-each=20 --workers=4`.
2. **`brewery/task-board-daily-items.spec.ts:181`** (G4, flaky in gate 1): "route.fetch: Test ended" from the
   `page.route` on `/api/boards/brewery/tasks?` (line 208). On DEV the board fetch is still in flight when the
   test ends. Unroute before the end (`page.unrouteAll({ behavior: 'ignoreErrors' })`) or await the in-flight
   fetch. Check the other `page.route(... route.fetch())` sites in `tests/regression` for the same gap and fix
   them the same way.
3. **`brewery/task-board-recurring.spec.ts:367`** (S62, flaky in gate 1): 30 s test timeout on DEV. Find which
   step is slow (the trace or timings in `e2e-results/20261230-000112/stage-3a/…e13a3…`), then give the test the
   budget it needs the way other DEV-heavy tests do (`test.slow()` or the existing budget pattern), not raw
   timeouts on single expects.
4. **`ingredients/d64-local-qa.spec.ts:163`** (gap 15, flaky in gate 1): line 204 reads `recount_due` through the
   API as soon as the History row is gone. Check whether the screen drops the row before the DELETE returns. If
   so, wait for the DELETE's response (or `expect.poll` the value) before reading. If the app reports the delete
   done before it is saved, stop and ask with `LEAD:`.
5. **`recipes/stop7.spec.ts:276`** (S7c gap 26, flaky in gate 2): after typing "Crystal" in the first grist
   line's name, `grist-<id>-name-option` didn't show in 5 s (line 286). Find out why from the error context
   (`e2e-results/20261230-093109/stage-6/…86f46…`): likely the pull-down's list wasn't loaded yet when typing
   started. Fix it in the test (wait for what the pull-down needs before typing) unless the app is at fault
   (then `LEAD:`).
6. **D69 board-step leftovers.** During gate 2 Unfinished collected 47 overdue cards, mostly
   `No tank · [TEST-TEMP] D69 Device …` and `D69 Checks …` (PDH, FDH, Brew day, Gravity check, FG check, Set
   temp). Find which specs leave those batches or their steps behind (grep the titles' prefixes in
   `tests/regression/production`), and fix their cleanup (afterAll / afterEach, by exact id, own `[TEST-TEMP]`
   rows only). **Proof:** run those specs locally, then show the board's Unfinished has no new `[TEST-TEMP] D69`
   cards (API list before and after).

**Not in this stop:** the `read ETIMEDOUT` failures in gate 2 (test API calls that never reached DEV). The lead
is looking at the cause; a change to `tests/config/e2eTag.ts` may follow in a later brief. Don't touch it.

## Checks

- `pnpm typecheck`, `pnpm lint` (0 errors), `vitest`.
- **`pnpm e2e --dry-run` must exit 0.** Any line you move in a file named in `KNOWN_FLAKES` or the other
  `impact.ts` lists moves there too.
- Each fixed test: `--repeat-each=20 --workers=4` (item 1 also the crowded-board run above), then one run of
  every changed spec file at 4 workers. Long runs in their own tab (`tee -i`, `pwwatch.sh` split).
- Assertion counts not lower (a moved expect is fine; say so). No new raw timeouts.

## Record and report

COMPLETE doc, Stop 6 section: a **Stop 6c** line per item (cause, fix, proof) and Runs rows (the two DEV gates
and yours). Report the commits, the proofs, and anything left alone and why. `LEAD:` for questions. Keep it short.
