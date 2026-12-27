# D72 builder brief: local QA fixes, round 4 (Stop 6d)

2026-12-23 · lead → builder.

## Where things are

Stop 6c is done (`687c6b88`…`b21cdd83`). QA recheck 3 **failed**: gaps 20–25 are all fixed and the regression
sweep is clean, but it found gaps 26–31. The report is
`docs/current_work/stepwise_results/d72_local_qa_recheck3_report.md`; read "New gaps (26 on)" in full.
**Matt's decision:** fix 26, 27, 28, 29 and 31 in this round; **gap 30 goes to the backlog** (app-wide
device targets outside the turn screen; don't touch it).

Same rules as Stops 6a–6c (`d72_builder_brief_qa_fix_3.md`): a test per fix that fails before it; a row per
gap in a new "Stop 6d: local QA fixes, round 4" table in the COMPLETE doc; COVERAGE rows; a migration
committed alone and then **stop for me**; your own specs only; `pnpm typecheck`; no repo-wide `mix format`;
no Playwright run starting 23:00–midnight; never print trace step params; test rows deleted only by exact id.

## Fix

1. **Gap 26 (must-fix): a Change on an automatic line (Whirlfloc, 16 each) saves but does nothing.** The
   PATCH returns 200 and stores `amount_text "18"` with `overridden ["amount","amount_text"]`, but `planned`
   stays 16, nothing is logged, and Check draws 16. A Change on an auto line must work like any other line:
   planned 18, a "Changed … 16 → 18 each" entry, Check draws 18, and the override wins over the automatic
   amount for its scope (This turn / Remaining turns). If you find auto lines are meant to be fixed by design
   (a spec rule), stop and tell me before changing anything; never leave a Save that stores a value and
   ignores it. Check every other line kind the Change dialog is offered on for the same shape.
2. **Gap 29 (must-fix): finishing a turn moves Recipe expected IBU onto the lots drawn.** E1 read 24.7 before
   Finish and 27.6 after (recipe amounts at HA2's alpha); open turns with the same draw read 24.7. The gap 14
   rule holds on finished turns too: Recipe expected (Targets row and the Brew Log's "… calc on … brand
   target", OG, SRM, ABV) is the batch's recipe, and moves only when the batch's own recipe is edited. The
   actual figure follows the lots. Test the same turn open and finished, with a lot of different alpha and
   with a split.
3. **Gap 27 (minor): a salt entered in oz reads in lb.** Gypsum 2 oz shows "planned 0.13 lb" on the turn
   screen (field 0.125) and "0.125 lb" on the batch page; the recipe and the Brew Log say oz (D66 §5.2
   "Salts (oz)"). Show salts in the recipe's unit (oz here) on the turn screen, its field, the batch page and
   the logs; the draw stays correct in the lot's unit.
4. **Gap 28 (minor): the split-check Correct dialog's Lot field looks empty.** It should show "Same lots,
   scaled" as chosen (it's the first option but not selected). The Draws sentence and Save are right.
5. **Gap 31 (minor): the Hop / Product field in Change amount or time can't be searched.** Typing snaps back
   to the current product and the list narrows to it. Typing filters the list; picking still works. First say
   whether D72 (or D66) made this; fix it either way unless it's in a shared component used outside the turn
   screen, in which case tell me where else it's used before changing it.

## Before you stop

- ExUnit and vitest green; `pnpm typecheck` and lint clean (0 errors).
- Every `d66-*` / `d72-*` spec, `d47-qa-fixes` and `recipes` green twice.
- The COMPLETE doc: the Stop 6d table and Runs rows; COVERAGE rows.
- Reply with: the commits; the causes of 26 and 29; what else the gap 26 shape touched; where gap 31 came from;
  anything for me to migrate or restart. Then I run QA recheck 4 and the full local run.
