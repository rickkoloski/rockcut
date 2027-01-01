# D73 QA recheck

Run on 2027-01-01, 10:23 to about 11:50 Denver time, against http://localhost:5174, by the independent tester.

**Result: pass with gaps.** Nine of the ten old gaps are fixed. Gap 6 is only partly fixed: the Batches list still goes stale. **One new gap is must-fix (12):** a time or day changed back while the first save is still running is dropped, and the row says "Saved". Three more new gaps are should-fix (13, 14, 17) and two are minor (15, 16). No seeded row changed, stock went back to its opening amounts, and the tolerance is 0.3.

## The old gaps

| Gap | Fixed? | How I know |
|---|---|---|
| 2. Retyping a time lost the picked day | **Yes** | Last night's steps now store Fri 1/1 00:20. The pick also held after a reload, for a second brewer, on the tablet, in Correct, and after the step before changed. A time in the future on the picked day is guessed again. A guessed 23:50 retyped as 00:10 moved to Fri. See 12, 13, and 15 for what is left around it |
| 3. On schedule logged every press | **Yes** | Three presses made one Log line. A matching time typed by hand was marked, and logged once. A double tap on a slow network wrote once |
| 4. Clearing Added at looked saved | **Yes** | The dialog stays open with the agreed sentence and sends nothing: alone, with a new amount, with a new lot, with a day pressed, and with spaces. Typing a time then saves. A line with no saved time still saves empty. A dry hop on Fermentation does the same |
| 5. Long ABV note stretched the box | **Yes** | With 1,900 characters, one long word, 25 lines, and emoji, the box stayed 470 to 548 px tall at 1440 and 509 to 626 px at 360. Show all and Show less work, and the buttons stay in reach |
| 6. Old listed ABV after a change | **Partly** | Fermentation is right within about 250 ms, from the batch page, the list, and Back. **The Batches list isn't:** see below |
| 7. Conflict message off screen | **Yes** | The reason is at the row with what was typed, for times, temperature, gravity, cleared readings, check-offs, corrections, and un-checks, at 1440, 800, and 360. Entering it again saved, and the message went. One edge case is gap 16 |
| 8. Refused removal explained off screen | **Yes** | The dialog stays open with the reason when someone else checked or removed the line, on a server error, offline, and while slow. Undo shows its own at the line. Same at 1440 and 360. Need drops and comes back, and the step checks off and reopens |
| 9. "Not saved: Not saved" | **Yes** | Offline: "Not saved" once and one Retry, on rows, check-offs, and dialogs. Retry saved each one when the network was back. On a server error, dialogs show the server's sentence and keep their own Save button, with no separate Retry |
| 10. Closing a dialog lost the change | **Yes** | In all six dialogs, Escape, a tap outside, Cancel, and Back don't close it while it saves. A failure stays on screen with what was typed. With no answer, it says "Not saved" with Retry after 20 seconds. Retry never wrote twice, even when the first request had reached the server |
| 11. Undo start offered, then refused | **Yes** | It is absent with a reading, a note, a checked line, a pitch on that turn, or a pitch from Yeast, and back once each is removed. A pitch on turn 1 leaves turn 2's alone. Undo start works, and the turn can be started again |

### GAP 6, what is left (should-fix)
- **Path:** Batches › batch › Batches.
- **Expected:** every screen agrees as soon as it has loaded (spec §5).
- **What happened:** the batch page showed 5.4 and the list, opened right after it, showed 5.7. It was still wrong at 27 seconds and had not asked the server again. A tolerance change did the same: 5.3 in the list, 5.2 on Fermentation.
- **Steps:** brewer 1 opens Batches. Brewer 2 changes a listed ABV. Brewer 1 opens the batch, then goes to Batches from the menu.
- **Seen:** three times. In one other try the list corrected itself in half a second. `gap6_list_5.4.png`

## Scenarios

| | Scenario | Result | Gaps |
|---|---|---|---|
| R1 | Setup | PASS | |
| R2 | Gap 2 | PARTIAL | 12, 13, 14, 15 |
| R3 | Gap 3 | PASS | |
| R4 | Gap 4 | PASS | |
| R5 | Gap 5 | PASS | |
| R6 | Gap 6 | PARTIAL | 6 |
| R7 | Gap 7 | PASS | 16 |
| R8 | Gap 8 | PASS | |
| R9 | Gap 9 | PASS | |
| R10 | Gap 10 | PASS | 17 |
| R11 | Gap 11 and the related case | PASS | |
| R12 | Whole turn, comparison, cleanup | PASS | |

PARTIAL means it ran to the end, but found a must-fix gap or an old gap that isn't fully fixed. Check counts in `progress.log` are my own tallies, so read them as approximate.

## New gaps

### GAP 12, must-fix. Changing a time or day back while it saves is dropped, and the row says "Saved"
- **Path:** Batches › batch › turn › any time row.
- **Expected:** the last thing the person entered is stored, or the row says it isn't.
- **What happened:** the second change is never sent. The row goes back to the first change and shows "Saved".
- **Steps, time:**
  1. Save Lauter end as 22:30.
  2. On a slow network, type 22:40.
  3. Before it finishes, type 22:30 again.
  4. 22:40 is stored, with "Saved".
- **Steps, day:** with a saved Fri time, press Thu, then Fri before the save finishes. Fri lights up, then the row returns to Thu with "Saved".
- **Seen:** three times, on two batches (the day twice, the time once). One request was sent each time. `r2_toggle_saving.png`, `r2_toggle_after.png`
- **Size:** the stored value differs from what was entered, with no sign of it. It needs a slow save and a quick correction. Undoing a mis-tap is the likely case.

### GAP 13, should-fix. A second edit during a save is refused as someone else's change
- **Path:** the same time rows.
- **Expected:** the second edit saves after the first.
- **What happened:** the row keeps the first value and says "Jake Brewer changed this reading at 10:31. It shows what it is now. You entered 00:55." Jake Brewer is the person typing.
- **Steps:** on a slow network, type a time. Before it saves, type a different time, or press the other day.
- **Seen:** six times on three batches, with saves slowed to between 0.6 and 2.5 seconds. `gap12_self.png` (this gap, despite the file name), `r2_self.png`
- **Size:** nothing is lost quietly, but typing a time and then fixing its guessed day is a normal thing to do.

### GAP 14, should-fix. A turn opened again shows old times for about 13 seconds
- **Path:** turn › batch page › the same turn.
- **Expected:** what is stored, as Fermentation now does.
- **What happened:** brewer 2 reopened a turn and saw 01:25 after brewer 1 had saved 01:31. It corrected itself at 13 seconds. In another run, a save made in that time was refused.
- **Steps:** brewer 2 opens a turn. Brewer 1 changes a time on it. Brewer 2 goes to the batch page and back to the turn.
- **Seen:** twice, on one batch.

### GAP 17, should-fix. Cancelling the staff code leaves a typed value that looks entered
- **Path:** the tablet › turn › any row, before a code has been given.
- **Expected:** the row says it isn't saved, or goes back to what is stored.
- **What happened:** the typed value stays in the box with no message. It was still there 16 seconds later. Leaving the page didn't ask, and the value was gone.
- **Steps:** on the tablet, type a Flame out time, then press Cancel on "Who's brewing?".
- **Seen:** three times on two batches, for times and a temperature. `r12_cancel_flame_out.png`
- **Size:** the person did press Cancel, so I kept it below must-fix. Someone else reading the tablet would take the time as recorded. Dialogs handle the same Cancel well: they stay open with what was typed.

### Minor
- **GAP 15.** Pressing the day that is already highlighted isn't kept as a pick after a reload. Steps: type Boil 23:50 (guessed Thu), press Thu, reload, and type 00:12. It is stored as Fri. Without the reload it stays Thu. Expected: the pick holds both times. Seen twice, on two batches.
- **GAP 16.** When a row sits at the bottom edge of the window, the message about someone else's change lands just below it, out of view. Steps: scroll until the row is the last thing showing, then make the gap 7 conflict. Expected: the page moves to show it. At 1440 this happened on every row tried there, and at 360 on one row of three. `r7_edge_desk_og.png`

## A whole turn
- Every time from 20:10 to 01:35 landed on the right day, and the On schedule times were marked.
- Double-tapped check-offs on a slow network took stock once each.
- The Turn log, batch Log, and Brew Log read correctly ("+1" on the right rows, one page).
- After packaging, listed stayed 5.3 when the actual was recorded as 5.9, and it was flagged.
- A same-day turn has no day picker and keeps On schedule.
- `page.problems` had nothing except the server errors I made on purpose.

## Done only through the API
- Making the products, lots, recipe lines, and batches, and brewing the Fermentation test batches.
- Resetting check-offs between tries, and most of the cleanup.

## How the network was simulated
Slow, failed, and unanswered requests were simulated in the browser, on saves only. Offline used the browser's own offline mode on the turn screen. Elsewhere the saves were dropped.

## Not tested
- A real tablet or phone. Both were emulated in Chromium.
- **Record actual and Change listed with the network off.** They were tested with server errors and with no answer.
- **Two people checking off the same dry hop on Fermentation,** and check-offs there with the network off. Removal there was tested both ways.
- **Packaging the batch from the whole-turn run.** Its Package step isn't due until 1/25, and the Fermentation screen gave no check-off for it. I packaged an older test batch on screen instead.
- Putting back a pitch on a tablet, and harvested yeast.

## Worth knowing, not counted as gaps
- With two dry hops removed from one day, undoing the first one removed leaves the step checked off with an open line until the second is undone. This looks like the decided rule.
- After "Not saved" with no answer, the change may have reached the server. Retry on a removal then says you already removed the line.

## Comparison with R1, and cleanup
- All 23 seeded batches, with their pages, turns, Fermentation screens, and logs, match R1. So do the seeded brands, recipes, ingredients, products, and lots.
- The tolerance is 0.3. I set it to 0.2 once and put it back right after. The settings' version number went from 313 to 315.
- All 20 test batches and 10 lots are deleted, and every lot was back at its opening amount first. What the app won't delete is retired or inactive. Both users are deactivated. Ids are in `results/ids.md`.
