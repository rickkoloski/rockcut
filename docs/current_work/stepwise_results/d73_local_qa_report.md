# D73 QA report

Run overnight on 2027-01-01, finished about 02:35 Denver time, against http://localhost:5174, by the independent tester.

**Result: pass with gaps.** All 14 scenarios ran. Most of D73 works as the spec says. **Four gaps are must-fix by the brief's definition** (2, 4, 7, 10). In each one, a person can believe a change was saved when it wasn't, or was saved differently. No seeded row changed, stock moved correctly in every case checked, and the tolerance is back at 0.3.

## Scenarios

| | Scenario | Result | Gaps |
|---|---|---|---|
| Q1 | Baseline and setup | PASS | |
| Q2 | Turn across midnight | PARTIAL | 2 |
| Q3 | On schedule | PASS | 3 |
| Q4 | Entered later | PARTIAL | 4 |
| Q5 | Tablet with staff codes | PASS | |
| Q6 | Phone, 360 × 780 | PASS | |
| Q7 | ABV before packaging | PASS | 5 |
| Q8 | Packaging and splits | PASS | |
| Q9 | Tolerance | PASS | 6 |
| Q10 | Removal on a split part | PASS | |
| Q11 | Two people at once | PARTIAL | 7, 8 |
| Q12 | Slow, broken, and offline | PARTIAL | 8, 9, 10 |
| Q13 | Permissions and the chart | PASS | |
| Q14 | Own hunt and comparison | PASS | 11 |

PARTIAL means the scenario ran to the end and has a must-fix gap. The check counts in `progress.log` are my own tallies, so read them as approximate. Gap numbers start at 2; there is no gap 1.

## Must-fix

### GAP 2. Retyping a saved time throws away the day the person picked
- **Path:** Batches › batch › turn › any time row with the day picker.
- **Expected:** §4.1, "The person's pick in the day picker always wins over the guess."
- **What happened:** the time went back to the guessed day, so it was stored 24 hours early.
- **Steps:**
  1. Start a turn with brew date Thu 12/31. Enter Mash in 12:00.
  2. Enter Knockout end 00:10. The app guesses Thu. Pick Fri; it saves.
  3. Reload, and retype the time as 00:20.
  4. It is saved as Thu 12/31 00:20.
- **Seen:** on two batches. `gap_pick_lost.png`
- **Size:** I logged this as should-fix during the run. The stored value differs from what the person chose, so it meets the must-fix definition, and I've raised it here. The log line still says should-fix.

### GAP 4. Clearing "Added at" looks saved but isn't
- **Path:** turn › a checked hop › ⋮ › Correct amount, lot, or time added….
- **Expected:** the cleared time is stored, or the dialog says it can't be cleared. A hop can be saved with no time when it is first checked off.
- **What happened:** the dialog closes as if it saved. The request leaves the time out, and the old time stays.
- **Steps:** check off a boil hop with a time, open Correct, clear Added at, Save, and read the line.
- **Seen:** on two batches. `gap_clear.png`, `gap_clear2.png`
- **Workaround:** un-check the line and check it again with no time.

### GAP 7. When two people edit one time, the second person's entry is dropped and the message is off screen
- **Path:** turn › any time row below the top of the page. Checking off and correcting a hop do the same.
- **Expected:** Q11, "nothing typed is lost, and nothing is overwritten silently".
- **What happened:** the server refuses the second save, correctly. The row then switches to the first person's time. The explanation ("Jake Brewer changed this reading at 02:12. It shows what it is now.") is a banner at the top of the page, 2,800 px above the row in one run and 4,000 px on the tablet. Nothing shows at the row.
- **Steps:**
  1. Two brewers open the same turn.
  2. The first enters Whirlpool 02:03.
  3. The second, without reloading, scrolls to Whirlpool and enters 02:05.
  4. The second brewer's field changes to 02:03 with no visible reason.
- **Seen:** on Vorlauf, Whirlpool, Knockout start (tablet), a check-off, and a correction. `q11_conflict.png`, `q11_conflict_low.png`
- **Note:** a stale On schedule already does this well, with its message in the row. The stored data was right every time.

### GAP 10. Closing a dialog while it saves loses the change silently if the save fails
- **Path:** Fermentation › Record actual… and Change listed…; turn › Check off and Correct.
- **Expected:** Q12, "going Back while saving loses nothing quietly".
- **What happened:** Escape or the browser's Back closes the dialog while it is saving. If the save then fails, no message appears and the old value stays.
- **Steps:**
  1. On a slow network, open Change listed…, enter 5.1, and save.
  2. Press Escape, or go Back, before it finishes.
  3. Let the request fail. Nothing is shown, and listed is still the old number.
- **Seen:** in all four dialogs. `q12_esc_list.png`, `q12_esc_record.png`, `q12_back_abv.png`, `q12_cor.png`
- **Note:** time rows handle this well. Leaving the turn asks "Some changes haven't saved yet. If you leave now, they're lost."

## Should-fix

### GAP 6. Fermentation can show an old listed ABV for about 20 seconds
- **Path:** Fermentation, left and opened again through the app.
- **Expected:** §5, one listed ABV everywhere.
- **What happened:** after someone else's change, the batch page showed 5.4 and Fermentation, one tap later, showed 5.2. It was still wrong at 15 seconds and right at 26. A tolerance change shows the same delay.
- **Steps:** brewer 1 opens Fermentation. Brewer 2 lists 5.4. Brewer 1 goes to the batch page and back.
- **Seen:** twice. `q9_stale.png`
- **Size:** two screens do disagree for a while. I kept it at should-fix because it corrects itself and a save from the old screen is refused.

### GAP 8. A removal that doesn't go through gives its reason off screen
- **Path:** Fermentation › a dry hop › ⋮ › Remove from this batch.
- **Expected:** the reason shows in the dialog or at the line.
- **What happened:** the dialog closes and the line stays, looking as it did before. The reason is in a banner about 400 to 700 px above the visible page. A slow removal also shows no "Saving".
- **Steps:** two brewers open one batch. The first checks a dry hop. The second removes it from the old page.
- **Seen:** when someone else had checked the line, when someone else had removed it, on a server error, and offline. `q11_B.png`, `q12_rm500.png`, `q12_rmoff.png`

## Minor

- **GAP 3.** Pressing On schedule again on a time it already holds adds "01:05 → 01:05 · on schedule" to the Turn log each time. Steps: press On schedule twice on one row, then open the Turn log. Expected: no log line when nothing changed. `gap_noop.png`
- **GAP 5.** A long ABV note is shown in full. A note near the 2,000-character limit stretches the ABV box by thousands of pixels and pushes its buttons off screen. Steps: save a 1,900-character note in either ABV dialog. Expected: it is shortened, with a way to read the rest. `q7_longbox.png`
- **GAP 9.** With no network, a time row reads "Not saved: Not saved · Retry" next to a Retry button. Steps: go offline and enter a time. Expected: the message once. `q12_time_drop.png`
- **GAP 11.** Undo start is offered on a turn that has readings, and is refused only after the confirm ("Turn 1 has readings, so its start can't be undone. Clear them first."). Steps: start a turn, enter Mash in, then Turn menu › Undo start. Expected: the menu or dialog says so first. Read literally, "the screen offers what the API refuses" is must-fix. I sized it minor because the reason is clear and on screen, and nothing is lost. `q14_undoref.png`

## What works

- **Times:** apart from gap 2, every time typed across midnight landed on the right day, and every planned time matches the §4.3 table.
- **ABV:** the suggestion, the flag, and both dialogs agree on the list, the batch page, and Fermentation (gap 6 aside). A packaged batch keeps its listed number through a new actual, a new brand target, and a new tolerance.
- **Tolerance:** 0 and 5 are accepted; 5.1, blank, negatives, and two decimals are refused. The recipe editor marked the same recipes the same way at 0.3 and 0.2.
- **Split parts:** a removal lowers need, Short, Not ready, and To order by that part's share only. Undo brings it all back, including after the step moved on the Gantt.
- **Two people:** the server refused every stale save, and both ABV dialogs kept what was typed and showed the current value.
- **Bad network:** double taps and a lost reply each wrote once, in stock and in the Log.
- **Permissions:** `bartender1`, `barMgr`, `office1`, and `taproomDevice` got 403 on every D73 write and read, and can't reach the pages. The brewery tablet was refused without a code, and its records name the person and the tablet.

## Done only through the API

- Most test batches were planned, started, given an OG, and finished through the API. Q2 to Q6 cover those steps on screen.
- Recipe versions 1.1 to 1.3, and the two recipes for the editor check.
- Packaging on batches QA8B, QA8P, QA10.1, and QA10U, and the brand target change. Packaging QA8 was done on screen.
- All the 403 checks, and the refusals on packaged, checked, and split-parent rows.
- To order and the Gantt flags were compared as API values. The To order page was opened once to confirm where they show.
- Cleanup, except one batch and the recipes, which were done on screen.

## How time and the network were simulated

- Timers, the greyed On schedule, and midnight used a fake screen clock. It doesn't change the server's clock, so the server's refusal was checked separately with real times.
- Slow and failed requests were simulated in the browser, on saves only.

## Not tested

- A real tablet or phone. Both were emulated in Chromium.
- Pitching yeast. The only choices were seeded yeast.
- The November clock change.
- Whether gaps 7 and 8 look the same at 360 px. They were seen at desktop size, and gap 7 also on the tablet.

## Worth knowing, not counted as gaps

- Changing the listed ABV keeps the last person's note in the box, so their note can end up under the next person's name.
- The Start dialog suggests the next number (53) and today's date even when the batch is planned for another day.
- Fermentation says "brewed Fri 1/1" when Brew day is checked off today, though the turn says 12/30.
- In dark mode, the small green headings and "✓ Added" text have a contrast of 3.8:1.

## Comparison with Q1, and cleanup

- All 23 seeded batches, with their turns, Fermentation screens, and logs, match the Q1 snapshot. So do the seeded brands, recipes, ingredients, products, and lots.
- Two planned seeded batches show as P1 and P2 where the snapshot has P3 and P4. Those labels count planned batches, and mine were in the list when I took the snapshot.
- The tolerance is 0.3. The settings' version number went from 278 to 282 because of my four saves.
- All 31 test batches and 8 lots are deleted. What the app wouldn't delete is retired or inactive. Every id is in `results/ids.md`.
- **Passwords shown in the session:** the temporary passwords of my two test users, and one staff code that was suggested but never saved, appeared in my own tool output. They aren't in the log or this report. Both users are deactivated.
