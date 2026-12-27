# D69 local QA: recheck 2 (after QA fix 2)

The local stack (API :4002, UI :5174) was reseeded, and `auth/` was re-minted (8 hours, minted HH:MM). Every rule in
BRIEF.md still applies:
- No python heredocs, no `sed -i`, no `perl -pi`, and no `perl`/`echo` redirects that write scripts. Write scripts
  with the Write tool.
- Don't read `auth/` files.
- Revoke, delete, or deactivate only by exact id, and only your own `[TEST-TEMP]` rows.

Make fresh `[TEST-TEMP]` data and new staff users as in Q2. Name them with " R2" and use emails
`test-temp-qa-d69r2@…`, `…d69r2b@…`, and `…d69r2c@…`.

Progress goes in `results/progress.log` in the qawatch format, using `[n/7]`. The report goes in
`results/d69_qa_recheck2_report.md`, numbering new gaps from 22. Each gap gives path → expected → observed → repro,
with a size: must-fix, should-fix, or minor.

The builder's answers (commits on `d69-fermentation`):

| Gap | Builder's answer |
|---|---|
| 1, 17 | A retried Check with the same client_id now answers as the first save did, for a single line or a group, with nothing written twice. No route on the fermentation controller returns an HTML 500. Corrections, readings, Set FG, notes, and Add to pitch had the same replay checked. |
| 19 | A split copies every + Add addition line to the parts by share. Lines already checked stay on the parent. Undo split adds the parts' amounts back onto the parent's lines, including lines added on a part after the split. |
| 20 | Two tabs correcting one line: the 409 names the latest change ("X changed this line to 2 lb at HH:MM. It shows what it is now."), and the Correct… dialog refreshes to what is stored. |
| 18 | The batch page Summary's FG is rounded to 3 dp, like Targets and the list. Only the FG box shows the typed value. |
| ABV | One format everywhere: "6.0 %". |
| eOG Log | A group Check that raises eOG names every fermentable in it. |
| 21 | Not a gap. The Dashboard's existing OG and Ferm Start columns use the ledger; no FG or ABV columns were added. Don't retest. |

## Scenarios

- **R0: baseline.** Snapshot as in R0 of recheck 1 (`results/r2_baseline.json`).
- **R1: gaps 1 and 17.** Drop the first response (`slow()` plus the drop) on:
  - a single-line Check and a 3-line group, on the desktop as brewer1 and on the device;
  - a correction;
  - a reading;
  - a note;
  - Set FG;
  - Add to pitch.

  Each ends showing saved, with nothing written twice and no HTML anywhere. A third retry also answers cleanly.
- **R2: gap 19.** On a fresh batch:
  1. + Add addition: a dry hop of 9 lb and a process aid of 50 mL. Check the process aid before splitting.
  2. Split 50/50. Each part has 4.5 lb of the hop, and the board and planned need show the halves. The checked
     process aid stays on the parent's record and isn't need on the parts.
  3. Add a line on part 1, then Undo split. The parent has the full 9 lb plus part 1's line, and the cards are right.
  4. Split again and check the hop on one part only. That part's card clears, and the other part's stays.
- **R3: gap 20.** Two tabs, both on Correct… of one line, as in recheck 1. Check the sentence and that the dialog
  refreshes. Do it twice.
- **R4: minors.**
  - Gap 18: type FG 1.0115 as brewer2. The Summary reads 1.012.
  - ABV reads "6.0 %" in the FG box, Readings, the Log, Targets, Summary, and the Batches list.
  - A group Check of two fermentables names both in the eOG Log line.
- **R5: bittering "Draft 1 made · Open".** Follow these steps exactly, on a computer, not the device:
  1. As brewer1, make a hop product with two lots, one 12 % AA and one 20 % AA, and a grain with stock.
  2. Make a recipe on a new brand: 300 lb of the grain, and the hop at 1.5 lb, Boil, 60 min, with the recipe
     editor's **Bittering** box ticked, at the 12 % lot's alpha. Publish it as 1.0.
  3. Set the brand's Target IBU to the recipe's own IBU (the Summary bar's IBU, rounded).
  4. Plan a batch on that version, brewed today, 2 turns.
  5. Open turn 1 and Start it.
  6. Check the bittering hop with ⋮ → Change amount or lot… → the **20 %** lot, 1.5 lb.
  7. Under the hop, the Boil stage asks the bittering question with Yes / No. Tap **Yes**.

  The line should read "Draft 1 made · Open", and still read the same after a reload. Open goes to the draft. If it
  doesn't appear, record exactly where it diverged. Note: the "over the aim … SKIP IT / KEEP" line is D66's hop swap
  prompt, a different prompt.
- **R6: quick regression.** As brewer1, on one fresh batch:
  - a reading;
  - Set FG;
  - a note;
  - + Add addition and its check;
  - Plug dump;
  - the batch's warning cards on the board.

  Spot-check pass 1's fixed gaps 8, 9, and 16. All at 360 px and 1440 px.
- **R7: diff and cleanup** as owner, as in R8 of recheck 1. Deactivate the R2 users and put brewer2's unit back.

Say `DONE pass` or `DONE fail` on the last line of `progress.log`.
