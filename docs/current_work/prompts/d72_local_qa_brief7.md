# D72: local QA recheck 6

Same rules as `BRIEF.md` (personas, tokens, staff codes, `[TEST-TEMP]` data, seeded rows read only,
destructive steps only by exact id, sizes, progress log format, report rules). Read it again first.
**Scripts:** write and edit them with the Write/Edit tools only (no sed, no heredocs, no `rm`). Never print
a Playwright trace step title or parameters (they can carry staff codes).

Recheck 5 (`results/d72_qa_recheck5_report.md`) found gaps 34–37. Matt's decisions: **34 and 37 fixed** (Stop 6f);
**35 is not a gap** (a lot set in a saved *Change amount or time…* is part of the turn as planned and counts in Calc
before the check; only the screen-only *Change lot or split lots…* pick doesn't); **36 accepted** (text over ~28
characters cut at the 6 px floor). Gap 30 is backlogged. Don't retest 35, 36 or 30 as gaps.

Local was reseeded and `auth/` re-minted for this pass; make fresh data and two fresh staff users. Reuse your
recheck-5 scripts. **`results/progress.log` was emptied** (recheck 5 is in `progress_pass6.log`). N = 4. Number new
gaps from **38**. This is a short pass.

## What the builder changed (check against these)

- **Gap 34:** the turn screen's Current turn figures use the lots drawn on checked lines whether the turn is open or
  finished, and agree with the Brew Log's Calc; Finish changes no number. The builder found the same cause also moved,
  at Finish, hops' "(plan …)" IBU, reading rows' gravity targets and the sugar offer's target; all fixed. Recipe
  expected is unchanged (the recipe's).
- **Gap 37:** Undo start is refused once the Brew day step for the turn's day is checked off: the turn menu doesn't
  offer UNDO START (desktop, phone, device), and the API refuses with "Brew day is checked off, so turn 2's start
  can't be undone. Mark Brew day not done on Brewery → Production first." After Mark not done (Production, or the
  linked Brewery board task) the batch is back to Brewing and Undo start works. Unchanged: Undo start on a finished
  turn before the check-off. One kept exception: a start that cleared a No brew record approval can still be undone
  (it puts the approval back).
- **Gap 35 pinned:** a saved Change's lot moves Calc before the check; an unsaved lot pick doesn't.

## Scenarios

| # | Recheck |
|---|---|
| T1 | Setup: your data (a malt with two lots of different color and extract, hops of different alpha, a sugar), two staff users with codes, batches as you need them (1-turn and 2-turn); a fresh baseline. |
| T2 | **Gap 34:** a turn with the malt drawn from the other lot and a hop from the other lot: every Current turn figure (OG, IBU, SRM, ABV), each hop's "(plan …)" IBU, the reading rows' gravity targets and the sugar offer, before and after each check, open and after Finish (identical); they agree with the Brew Log Calc; Recipe expected unchanged. Also: a saved Change with a lot moves Calc before the check, an unsaved lot pick doesn't (gap 35's rule). |
| T3 | **Gap 37:** 1-turn and 2-turn batches, Brew day checked off (Check off now, and the header's Check off): no UNDO START for a manager, the brewer or the device; the API refuses with the sentence; Mark Brew day not done (Production, and the Brewery board task) puts the batch back to Brewing and Undo start then works; Undo start before the check-off still works. |
| T4 | **Regression sweep, then cleanup:** the Brew Log redesign (header, brand target, hops Calc / Act and Totals, ✓, When, steps, fit), gaps 9, 20–29, 31–33 (one check each), Undo start (gap 13's four cases), the 7092 swap, the stale sentence, slow-network Saving / Retry, 360 px and phone Back. Then diff against T1, clean up, and deactivate your two users by id. |

## Report

`results/d72_qa_recheck6_report.md`: per gap (34, 37) fixed / not fixed / partly, with evidence; the sweep; new gaps
from 38; ids made and cleaned up; `DONE <pass | pass with gaps | fail>` last in the log.
