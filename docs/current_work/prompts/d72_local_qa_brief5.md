# D72: local QA recheck 4

Same rules as `BRIEF.md` (personas, tokens, staff codes, `[TEST-TEMP]` data, seeded rows read only,
destructive steps only by exact id, sizes, progress log format, report rules). Read it again first.
**Scripts:** write and edit them with the Write/Edit tools only (no sed, no heredocs, no `rm`). Never print
a Playwright trace step title or parameters (they can carry staff codes).

Recheck 3 (`results/d72_qa_recheck3_report.md`) found gaps 26–31. The builder fixed 26, 27, 28, 29 and 31
(Stop 6d). **Gap 30 is backlogged** (app-wide device targets outside the turn screen): don't retest or
report it. Local was reseeded and `auth/` re-minted for this pass; make fresh data and two fresh staff users
(the old ones are gone). Your recheck-3 scripts are in `scripts/`; reuse them.

**`results/progress.log` was emptied** (recheck 3 is in `progress_pass4.log`). N = 7. Number new gaps from
**32**.

## What the builder changed (check against these)

- **Gap 26:** a Change on an automatic line (Whirlfloc) makes the line not automatic on that turn, so the
  amount typed is planned, logged ("Changed … 16 → 18 each") and drawn. The builder checked a This-turn
  amount Change on every line kind (grist, hops, sugar, process aid, spice). Salts have no Change.
- **Gap 29:** Finish saves the recipe's own lot figures on the turn; Recipe expected and the Brew Log header
  (calc, OG, SRM, ABV) read those, never the lots drawn. Actual figures still follow the lots.
- **Gap 27:** salts read in the recipe's unit (oz) on the turn screen, the field, the check, the logs and the
  batch page. Stock is still drawn in lb (2 oz = 0.125 lb).
- **Gap 28:** the Correct dialog's Lot field shows its choice: "Same lots, scaled" on a split check, "Use
  order" in Change….
- **Gap 31:** the Hop / Product field in Change amount or time (and Add line) can be searched by typing; live
  refreshes no longer put the line's product back. The recipe editors' catalog is unchanged.

## Scenarios

| # | Recheck |
|---|---|
| T1 | Setup: your data (hop lots of different alpha, a malt, Whirlfloc with two lots, gypsum in oz in the recipe, a spice or sugar), two staff users with codes, batches as you need them; a fresh baseline (settings, bells, seeded batches, brinks, a few lots). |
| T2 | **Gap 26:** Change amount on Whirlfloc (This turn and Remaining turns), with and without a lot pick, on desktop, phone and device: planned, logged, drawn, after a reload too; turn 2 follows a Remaining turns Change. Spot-check one other line kind. |
| T3 | **Gap 29:** a turn drawn from a lot of different alpha, and a split: Recipe expected and the Brew Log calc / OG / SRM / ABV before and after Finish, and after a finished-turn correction; an open turn with the same draw agrees; an Edit of the batch's own recipe still moves it. |
| T4 | **Gap 27:** gypsum (and any other salt) in oz on the turn screen, field, check, Turn log, History, batch page and Brew Log; the lot moves the right lb. Try a non-round oz amount. |
| T5 | **Gap 28:** the Correct dialog on split checks shows "Same lots, scaled" selected; Change… shows "Use order"; switching to a lot and back works; Save behaves as in recheck 3. |
| T6 | **Gap 31:** type in the Hop / Product field (key by key, select-all + type, clear) in Change… and Add line on desktop, phone and device, including during a live refresh from another person: the list filters and the pick saves. The recipe editor's ingredient pickers still work. |
| T7 | **Regression sweep, then cleanup:** gap 9 live refresh (3 runs: focused, held Saving, Not saved), gaps 21–25 (one check each: a 1,250 Change logged right, the field follows a Change, a split correction scales, the bittering draft on target, Total grist follows the rows), gap 20 app bar on the device, SG as typed, late-brew title, Undo start (gap 13's four cases), the 7092 swap, the stale sentence, slow-network Saving / Retry, 360 px no sideways scroll and phone Back. Then diff against T1, clean up, and deactivate your two users by id. |

## Report

`results/d72_qa_recheck4_report.md`: per gap (26–29, 31) fixed / not fixed / partly, with evidence; the
sweep; new gaps from 32; ids made and cleaned up; `DONE <pass | pass with gaps | fail>` last in the log.
