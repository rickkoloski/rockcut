# D72: local QA recheck 7

Same rules as `BRIEF.md` (personas, tokens, staff codes, `[TEST-TEMP]` data, seeded rows read only,
destructive steps only by exact id, sizes, progress log format, report rules). Read it again first.
**Scripts:** write and edit them with the Write/Edit tools only (no sed, no heredocs, no `rm`). Never print
a Playwright trace step title or parameters (they can carry staff codes).

Recheck 6 (`results/d72_qa_recheck6_report.md`) found gaps 38 (must-fix) and 39 (minor). The builder fixed both
(Stop 6g). Still not gaps: 30 (backlog), 35 (a saved Change's lot counts in Calc), 36 (text over ~28 characters cut at
6 px). Local was reseeded and `auth/` re-minted for this pass; make fresh data and two fresh staff users. Reuse your
recheck-6 scripts. **`results/progress.log` was emptied** (recheck 6 is in `progress_pass7.log`). N = 4. Number new
gaps from **40**. Short pass.

## What the builder changed (check against these)

- **Gap 38:** the batch's yeast need follows the calc rule (the turn as planned, the lots drawn on checked lines) the
  same way open and finished; Finish changes no number. The builder also checked the other yeast figures on the same
  input (pitch weight / pitchables, the Brew Log's Pitch row, the batch page's Yeast section, the planned need).
- **Gap 39 (D66 code):** Start and Undo start now re-sync the Brewery board's linked tasks for every batch they
  renumber (the started / undone batch and the planned batches whose P-numbers move), device included. Task labels
  match the API right after Start and Undo start.

## Scenarios

| # | Recheck |
|---|---|
| T1 | Setup: your data (a malt with two lots of different extract, hops, yeast with a brink and a lot), two staff users with codes, two or three planned batches with Brew day tasks on the Brewery board; a fresh baseline. |
| T2 | **Gap 38:** a turn with the malt drawn from the other lot: the yeast need (turn screen Pitch line, batch page, API `yeast.need`), the pitch weight or pitchables, the Brew Log Pitch row and the planned need, before and after the check, open and after Finish (identical); agree with the Calc OG. Also a planned brink and a planned lot. |
| T3 | **Gap 39:** Start and Undo start on one of several planned batches (UI, and the device with a code): every linked Brew day task's label on Tasks (brewer1, breweryMgr, the device) matches the API and Production right away and after a reload, with no other write in between. |
| T4 | **Regression sweep, then cleanup:** gaps 32, 34, 37 (one check each), the Brew Log redesign (a quick look), gap 9 (1 run), Undo start (gap 13's four cases), the 7092 swap, 360 px and phone Back. Then diff against T1, clean up, and deactivate your two users by id. |

## Report

`results/d72_qa_recheck7_report.md`: per gap (38, 39) fixed / not fixed / partly, with evidence; the sweep; new gaps
from 40; ids made and cleaned up; `DONE <pass | pass with gaps | fail>` last in the log.
