# D72 builder brief: local QA fixes, round 6 (Stop 6f)

2026-12-23 · lead → builder.

## Where things are

Stop 6e and its lead decisions 1 are done (through `4bb1c64e`, plus the lead's `576bffbb`). QA recheck 5 **failed**:
the Brew Log redesign, gaps 32 and 33 and the sweep all pass, but it found gaps 34–37. Report:
`docs/current_work/stepwise_results/d72_local_qa_recheck5_report.md` (read "New gaps" in full).

**Matt's decisions (2026-12-23):**
- **Gap 34: fix.**
- **Gap 35: not a gap.** A lot set in a saved **Change amount or time…** is part of the turn as planned, so it counts in
  Calc before the check (the calc rule's "with this turn's Changes"). Only the screen-only **Change lot or split
  lots…** pick doesn't count. Make sure a test pins this (a saved Change's lot moves Calc before the check; an
  unsaved pick doesn't), and word the COMPLETE doc's calc rule so it's clear.
- **Gap 36: accepted** (text over ~28 characters cut off at the 6 px floor; realistic names fit). No change.
- **Gap 37: fix.**

Same rules as Stops 6a–6e (`d72_builder_brief_qa_fix_5.md`): a test per fix that fails before it; a "Stop 6f" table in
the COMPLETE doc; COVERAGE rows; a migration committed alone, then stop for me; your own specs only; `pnpm typecheck`;
no repo-wide `mix format`; no Playwright run starting 23:00–midnight; never print trace step params; test rows deleted
only by exact id. Leave `CLAUDE.md` alone.

## Fix

1. **Gap 34 (must-fix): the turn screen's "Current turn" SRM ignores the grist lot drawn until Finish.** A1 / B1 drew
   Malt 390 lb from M2 (6 °L): open, Current turn SRM reads 3.3 (API `targets.srm` 3.27) while the Brew Log Calc
   Color reads 7.0; after Finish, with no new data, 7. Same pattern as gap 32. The turn screen's Current turn figures
   (OG, IBU, SRM, ABV, whatever the targets bar shows) must use the lots drawn on checked lines whether the turn is open
   or finished, and agree with the Brew Log's Calc; Finish changes no number. Check every Current turn figure, not
   just SRM. Recipe expected stays the recipe's (unchanged).
2. **Gap 37 (should-fix): Undo start after Brew day is checked off.** A Brewery manager can Undo start on the day's last
   turn after it's finished and Brew day is checked off; the batch stays fermenting with a turn not started and can't
   be deleted. Rule: **Undo start is refused once the batch's Brew day is checked off** (menu doesn't offer it; the API
   refuses with a plain sentence, e.g. "Brew day is checked off. Un-check it on the batch first." — pick wording that
   matches how un-checking Brew day actually works today, and say what it is). Undo start on a finished turn *before*
   the check-off stays as it is. Cover the UI and the API, the 1-turn and 2-turn cases, and the device.

## Before you stop

- ExUnit and vitest green; `pnpm typecheck` and lint clean (0 errors).
- Every `d66-*` / `d72-*` spec, `d47-qa-fixes` and `recipes` green twice.
- The COMPLETE doc: Stop 6f table (decisions as "Matt 2026-12-23"), Runs rows; COVERAGE rows.
- Reply with: the commits; the gap 34 cause and which figures it touched; the gap 37 rule and wording as built;
  anything for me to migrate or restart. Then I run QA recheck 6 and the full local run.
