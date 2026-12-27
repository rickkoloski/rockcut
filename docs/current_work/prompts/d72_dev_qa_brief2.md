# D72: DEV QA recheck 1

Same rules as `BRIEF.md` (the app and its URLs, personas, tokens, staff codes, `[TEST-TEMP]` data, seeded rows read
only, destructive steps only by exact id on your own rows, sizes, progress log format, report rules). Read it again
first. Differences:

- **The build under test is `5c78703`.** Check the `DEV · <sha>` ribbon first. It's daytime in Denver now.
- **Scripts:** write and edit them with the Write/Edit tools only (no sed, no heredocs, no `rm`). Never print a
  Playwright trace step title or parameters (they can carry staff codes). Reuse your pass-1 scripts.
- DEV was reseeded and `auth/` re-minted for this pass. Make fresh data, and two fresh staff users with **new**
  emails (`test-temp-devqa-d72-r1@rockcut-test.com`, `test-temp-devqa-d72-r1b@rockcut-test.com`), as in pass 1.
- `results/progress.log` was emptied (pass 1 is in `progress_pass1.log`). N = 5. Number new gaps from **13**.
  Short pass.
- New in `docs/`: `d72_calc_rule.md` (read it before R2), and refreshed `d72_turn_screen_redesign_spec.md` (decision
  26 now names the bittering prompt's full condition) and `COVERAGE.md`.

## Pass 1's gaps and what happened to them

- **Gaps 1–3 are not gaps (Matt).** Pass 1's brief, item 9, overstated the rule: the hop "(plan …)" IBU, the reading
  targets and the sugar target stay at the turn's plan at its expected lots, and the Current turn row is the live
  estimate from measurements, not the Brew Log's Calc. `docs/d72_calc_rule.md` has the four kinds of figure. Check
  against it; don't re-raise 1–3 unless a figure breaks that rule.
- **Fixed (Stop 7b), check each:**
  - 4: a turn not started (no saved Change) shows its salt lines, on screen and in `GET …/turns/<n>`.
  - 5: the Brew Log's split gravity box shows "16.25 °P" and "1.0577 SG" whole; still one Letter page.
  - 6: Brew Log hop cells: name plus a short form (T90, Leaf); the form never shrinks; text stops at **7 px** (Matt:
    OK), then the name ends in "…".
  - 7: Link a source by the same person who pitched records who linked, when and on which device.
  - 8: a reload on the device keeps the held staff code in that browser tab (30 idle minutes); no question on the
    next write; it's recorded as the holder. Not kept in localStorage; gone after Forget, Finish, Hand over, a
    refused code, unpairing, or a new tab.
  - 9: "1 pitchable" / "1 brick" (singular for exactly 1) everywhere a count shows.
  - 10: on a phone (360 px) "#45 · Turn 1 of 1" always shows whole; only the brand name shortens.
  - 11: after the 30-minute hold, a new code makes that person the turn's holder (header, `turn.holder`) and logs a
    "joined" line.
  - 12: not a bug: pass 1 ticked Bittering on the **batch's own recipe**; the prompt reads the **recipe version's**
    Bittering hop. Decision 26 has the full condition. **The brand needs a target IBU (Matt):** set one on your
    brand (or confirm it has one) before you try it.

## Scenarios

| # | Recheck |
|---|---|
| R1 | Setup: your brand **with a target IBU** and target EOG, a recipe (salts in mash, lauter and kettle; a bittering hop ticked **Bittering on the recipe**; hops with two lots of different alpha; a yeast with a brink and a lot of pitchables, one of them a count of 1), two or three planned batches, the device paired view, two staff users with codes; a fresh baseline. |
| R2 | **Gaps 4, 9, 12** (API and UI): salts before Start; singular counts (pitch row, summary, Turn log, Brew Log Pitch row, pickers); the bittering prompt under the condition in decision 26 (Yes twice → one draft; No stays gone), and still nothing when Bittering is ticked only on the batch's own recipe. |
| R3 | **Gaps 7, 8, 11** on the device: Link a source by the same person; reload keeps the code (and each way it should be forgotten); the 30-minute hold (`page.clock`) then a new code → holder and "joined". |
| R4 | **Gaps 5, 6, 10:** the Brew Log printed (Letter, one page; °P and SG whole; hop cells at the 7 px floor); the turn screen at 360 px and on the tablet portrait 800×1154. |
| R5 | **Regression sweep, then cleanup:** the calc rule's four kinds on one turn (one reading, one lot change), Undo start (gap 13's four cases), the 7092 swap, phone Back. Then diff against R1, clean up, and deactivate your two users **by id**. |

## Report

`results/d72_dev_qa_recheck1_report.md`: per gap (4–12) fixed / not fixed / partly, with evidence; the sweep; new
gaps from 13; ids made and cleaned up; `DONE <pass | pass with gaps | fail>` last in the log.
