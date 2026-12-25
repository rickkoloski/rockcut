# D72: local QA recheck 3

Same rules as `BRIEF.md` (personas, tokens, staff codes, `[TEST-TEMP]` data, seeded rows read only,
destructive steps only by exact id, sizes, progress log format, report rules). Read it again first.
**Scripts:** write and edit them with the Write/Edit tools only (no sed, no heredocs, no `rm`). Never print
a Playwright trace step title or parameters (they can carry staff codes).

Recheck 2 (`results/d72_qa_recheck2_report.md`) found gaps 20–25. The builder fixed all six (Stop 6c).
Local was reseeded and `auth/` re-minted (about 09:00 today, 8 hours) for this pass; make fresh data and two
fresh staff users (the old ones are gone). Your recheck-2 scripts are in `scripts/`; reuse them.

**`results/progress.log` was emptied** (recheck 2 is in `progress_pass3.log`). N = 8. Number new gaps from
**26**.

## What the builder changed (check against these)

- **Gap 21:** a Change's history event stores plain amounts ("1250"); grouping happens only when the sentence
  is written. Events stored with "1,250" before the fix also read correctly. The Brew Log no longer compares
  grouped text as numbers (an unchanged 1,250 lb line would have read "1,250.0 (plan 1,250.0)").
- **Gap 22:** after a Change (your own, or another person's arriving by refresh), an unchecked line's fields
  follow the new plan: amount, sacks + loose, and the lot unless you picked one; salt rows too. A field you
  have typed in keeps your text.
- **Gap 25:** an amount-only correction of a check drawn from two or more lots keeps the lots, each scaled by
  new ÷ old (2 places; whole numbers for each, tablets, bricks, pitchables), the remainder on the lot drawn
  most. The dialog's Lot field reads "Same lots, scaled" and, before Save, "Draws HA1 0.33 lb + HA2 0.77 lb:
  the same split, scaled." A lot short of its share is refused with "Lot … has … on hand, less than its share
  of the new amount (…). Pick the lot to draw from." and Save waits for a pick. The Turn log reads
  "1 lb HA1 + HA2 → 1.1 lb HA1 + HA2". A one-lot check behaves as before.
- **Gap 24:** the bittering Yes weight is sized for the lot drawn most, which is the lot the draft carries. So
  a split drawn mostly from the recipe's own lot no longer asks the bittering question.
- **Gap 23:** Brew Log Total grist follows the rows: used where a line is checked, the plan where it isn't.
- **Gap 20:** on a shared device only, the app bar's Open navigation, Expand navigation and Sign out (button
  and narrow-width icon) are 48 px or more. Personal sign-ins (desktop, phone) look as before.

## Scenarios

| # | Recheck |
|---|---|
| T1 | Setup: your data (hop lots HA1/HA2 at different alpha, a malt with ≥ 6,000 lb), two staff users with codes, batches as you need them; a fresh baseline (settings, bells, seeded batches, brinks, a few lots). |
| T2 | **Gap 21:** Changes to 1,250, 1,500 and 9,500 lb (This turn and Remaining turns), and one under 1,000: Turn log, History and batch Log read "390 → 1,250 lb" etc.; the Brew Log row and the planned amount agree. Check the stored payload is plain. |
| T3 | **Gap 22:** your own Change, then Check with no reload (amount, sacks + loose if offered, a salt row): the field and the draw follow the new plan. Another person's Change (phone and device) arriving by refresh: same. A field you typed in before the Change keeps your text. Stock moves match the amounts checked. |
| T4 | **Gap 25:** finished-turn Edit → Correct amount… on split checks (0.3 + 0.7, 0.49 + 0.51, a three-lot or each-unit split if you can): the dialog shows the scaled draws before Save; stock moves per lot match; the Turn log reads as above. A share larger than its lot has: the refusal sentence, Save waits, then pick a lot. A one-lot correction as before. Also check the Brew Log, IBU and bittering after a correction. |
| T5 | **Gap 24:** bittering Yes after 0.49/0.51, 0.3/0.7, 0.7/0.3 (mostly the recipe's lot) and one-lot changes: each draft reads on target with no new suggestion; the prompt's weight equals the draft's; the mostly-recipe-lot case asks nothing or is on target. |
| T6 | **Gap 23:** Brew Log Total grist with lines checked, unchecked, changed then checked; the total equals the rows. Any other Brew Log total follows its rows. |
| T7 | **Gap 20:** on the brewhouse device at 800 × 1154 and 1154 × 800, measure the app bar and every interactive element of the turn screen, its menus and dialogs: all ≥ 48 px (measure only; never press Sign out). Also look at the device on one other page it reaches (task board or Production). Then brewer1 on desktop and brewer2 at 360 px: the app bar looks as before (sizes noted). |
| T8 | **Regression sweep, then cleanup:** gap 9 live refresh (3 runs: focused, held Saving, Not saved), SG as typed, Recipe expected after a Change, grouping on lot on-hand and the Brew Log, the late-brew title, finished-turn Edit, Undo start (gap 13's four cases), the 7092 swap, the stale sentence, slow-network Saving / Retry, 360 px no sideways scroll and phone Back. Then diff against T1, clean up, and deactivate your two users by id. |

## Report

`results/d72_qa_recheck3_report.md`: per gap (20–25) fixed / not fixed / partly, with evidence; the sweep;
new gaps from 26; ids made and cleaned up; `DONE <pass | pass with gaps | fail>` last in the log.
