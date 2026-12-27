# D72 builder brief: local QA fixes, round 7 (Stop 6g)

2026-12-23 · lead → builder.

## Where things are

Stop 6f is done (`ab31bbad`…`e1d60b07`). QA recheck 6 **failed**: gaps 34 and 37 are fixed and the sweep is clean, but
it found gaps 38 (must-fix) and 39 (minor). Report: `docs/current_work/stepwise_results/d72_local_qa_recheck6_report.md`
(read "New gaps" in full). **Matt: fix both.**

Same rules as Stops 6a–6f (`d72_builder_brief_qa_fix_6.md`): a test per fix that fails before it; a "Stop 6g" table in
the COMPLETE doc; COVERAGE rows; a migration committed alone, then stop for me; your own specs only; `pnpm typecheck`;
no repo-wide `mix format`; **no Playwright run starting 23:00–midnight** (a short run in that hour only if it ends
before 00:00); never print trace step params; test rows deleted only by exact id. Leave `CLAUDE.md` alone.

## Fix

1. **Gap 38 (must-fix): the batch's yeast need ignores an open turn's drawn grist lot and moves at Finish.** A1 / C1
   drew Malt 360 lb from M2 (Calc OG 9.2 against the recipe's 9.8): while open, the turn screen's Pitch line, the batch
   page and the API `yeast.need` read "Needs 16,774 billion cells" (the recipe's gravity); right after Finish, with no
   new data, 16,228. Same pattern as gaps 32 and 34. The yeast need follows the calc rule (the turn as planned, the lots
   drawn on checked lines) the same way open and finished; Finish changes no number. Look for anything else still on
   the finished-only input (the pitch weight / pitchables, the Brew Log's Pitch row, the batch page's Yeast section,
   the D67 planned need) and fix the same way; extend Stop 6f's open-against-finished test to cover the yeast figures.
2. **Gap 39 (minor): after Undo start frees a batch number, the Brewery task list keeps the old label.** E: Undo start
   200, API and Production read P2 planned, but Tasks shows "… #46 · Brew day | Planned batch" for brewer1 and
   breweryMgr, after a minute and a fresh load; B and D caught up only after another batch's Brew day step changed.
   Most likely a missed `TaskLink.sync!` (or the equivalent) after Undo start renumbers batches. The task labels (all
   batches renumbered, not just the undone one) must match the API right after Undo start. Say whether D72 or earlier
   code caused it.

## Before you stop

- ExUnit and vitest green; `pnpm typecheck` and lint clean (0 errors).
- Every `d66-*` / `d72-*` spec, `d47-qa-fixes`, `recipes` and the Brewery board specs you touch, green twice.
- The COMPLETE doc: Stop 6g table, Runs rows; COVERAGE rows.
- Reply with: the commits; the gap 38 cause and every figure it touched; the gap 39 cause and where it came from;
  anything for me to migrate or restart. Then I run QA recheck 7 and the full local run.
