# D73 final QA check

Run on 2027-01-01, 22:09 to 23:31 Denver time, against http://localhost:5174, by the independent tester.

**Result: pass with gaps.** Gaps 6, 12, 13, 14, 16, and 17 and the three new cases are fixed. I found no must-fix gap. Two new gaps: one should-fix (18) and one minor (19). No seeded row changed, stock went back to its opening amounts, and the tolerance is 0.3.

## Each gap and new case

| Gap or case | Fixed? | How I know |
|---|---|---|
| 12. A change back during a save was dropped | **Yes** | The recheck's steps now store 22:30, and Fri 00:20. So did changes back, to the other day, a third time, and cleared, and Now during a save, for times, pH, temperature, volume, and gravity: 36 sequences on each of two batches, one with slow requests and one with slow answers. The stored value was the last one entered every time |
| 13. Your own second edit was refused as someone else's | **Yes** | None of those 72 runs showed the message. Each stored change has one Log line; values replaced before they were sent have none. A double tap on Now wrote once |
| Someone else in between | **Works** | With the other person's save before, during, or after mine, or after "Not saved", nothing was overwritten silently. The box showed their value and the message kept mine. Entering it again saved. Checked on a time, a temperature, a gravity, and the notes |
| 17. Cancelled staff code looked entered | **Yes** | A time, pH, gravity, day, and notes say "Not saved" with Retry, still there after 16 seconds. Leaving asks. Now and On schedule leave the row as it was. Escape and a tap outside do the same as Cancel. Retry with the right code saved |
| 6. Batches list showed an old listed ABV | **Yes** | The new value showed about 0.1 s after the old one, from the menu, Back, and Fermentation, and after a tolerance change. On a network slowed by 1.5 s it took about 1.7 s |
| 14. A reopened turn showed old times | **Yes** | The new values showed about 0.13 s after the old ones, by link, Back, Forward, and the menu, on two batches |
| 16. Message out of view | **Yes** | 114 of 114 messages were in view and clear of the header, at 1440, 360, and on the tablet, with the row at the bottom, the top, partly under the header, and in the middle. The focus stayed in the box, and nothing jumped when it was already in view. Long notes are gap 19 |
| New: a refused value | **Works** | pH, temperature, volume, gravity, future times, and check-offs of an ingredient, a salt, and an added line stay as typed, with the reason in view and no Retry. A new value saves, and putting back the old one clears it. Leaving asks, both answers work, and a reload leaves nothing. Two refused rows at once are independent |
| New: a refusal about the turn | **Works** | With the start undone, or the batch packaged by someone else, the reason is at the top and the row says "Not saved" with what was typed |
| New: a gravity in the wrong unit | **Works** | 1.050 in °P and 12.5 in SG are refused at the row, and switching the unit saves them. 500 is refused in both |

## Scenarios

| | Scenario | Result | Gaps |
|---|---|---|---|
| F1 | Setup | PASS | |
| F2 | 12, 13 | PASS | 18 |
| F3 | Someone else in between | PASS | |
| F4 | Notes | PASS | |
| F5 | Refused values | PASS | |
| F6 | 17 | PASS | |
| F7 | 6, 14 | PASS | |
| F8 | 16 | PASS | 19 |
| F9 | Whole turn, comparison, cleanup | PASS | |

Check counts in `progress.log` are my own tallies, so read them as approximate. `page.problems` had nothing except the server errors I made on purpose.

## New gaps

### GAP 18, should-fix. A half-filled time looks entered, and on a saved row it deletes the time
- **Path:** Batches › batch › turn › any time row, typing on a computer whose browser shows AM and PM.
- **Expected:** the row says it isn't saved, as it now does for every other value that isn't. A saved time stays until the person clears it.
- **What happened, empty row:** the box shows "10:20 --" and the row says nothing. Nothing is stored. Leaving the page doesn't ask, and the value is gone.
- **What happened, saved row:** the box shows "--:20 AM", the row says "Saved", and the stored time has been deleted. The Log says "Cleared Lauter end (was 22:20)".
- **Steps, empty row:** click a time box, type 10 20 without A or P, then click elsewhere.
- **Steps, saved row:** click the hour of a saved time, press Backspace, then click elsewhere.
- **Seen:** both on three batches. `gap18_empty_F9S.png`, `gap18_saved_F9S.png`
- **Size:** the screen shows times as 22:20 but the box wants AM or PM, so leaving it out is easy. It's the same risk as gap 17. I kept it below must-fix because the box is visibly incomplete and the Log records the clearing. It needs no slow network. I didn't check whether it's older than today's fixes.

### GAP 19, minor. Long notes: the reason is hidden at 360 px
- **Path:** the phone › turn › Notes, when someone else has changed them.
- **Expected:** the message scrolls into view, clear of the header.
- **What happened:** the message repeats the whole note. With about 1,200 characters or more it is taller than the space, and the page shows its end. "Someone changed the notes" is above, behind the header.
- **Steps:** two people open the notes. One saves. The other, at 360 px, writes 2,000 characters and leaves the box.
- **Seen:** on two batches. `f4_conflict_360.png`, `f8_phone_notes_2000.png`
- **Size:** nothing is lost, and scrolling up shows the reason. At 1440 it fits.

## A whole turn
- Times from 20:10 to 01:35 landed on the right days, and the six On schedule times were marked.
- Gravity in °P, SG, and back stored what was typed.
- Double-tapped check-offs on a slow network took stock once each, the two salts included.
- The correction, notes, yeast pitch, and Finish worked. The Turn log, batch Log, and Brew Log read right ("+1" on the right rows, one page).
- A Fermentation reading saved. On another batch, listed 5.3 stayed after Package when the actual was recorded as 5.9, and it was flagged.
- A same-day turn has no day picker and keeps On schedule.

## Done only through the API
- Making the products, lots, recipe lines, and batches, and brewing the Fermentation test batches.
- Most of the cleanup, and reading back what was stored.

## How the network was simulated
Slow, failed, and lost answers were simulated in the browser. Offline notes used the browser's own offline mode; other dropped saves were simulated.

## Not tested
- **Passing midnight with a turn open.** The run ended at 23:31.
- A real tablet or phone, or an on-screen keyboard. Both were emulated in Chromium.
- A browser set to a 24-hour clock, where gap 18's empty-row case shouldn't arise.
- Packaging the whole-turn batch itself, as its Package step isn't due yet. I packaged an older test batch.
- A refused yeast pitch, which is on the known list.

## Worth knowing, not counted as gaps
- A Batches list left open doesn't update when someone else changes a listed ABV (watched for 40 seconds). Opening it again does.
- If a refusal comes while you're already typing in a row far away, the page stays with you, so the message is off screen. Leaving the page still asks.
- The Finish dialog doesn't mention a refused value. The value and its message stay on the row after Finish.
- Notes stop at 4,000 characters. A longer paste is cut off with no message.
- On the tablet, a save refused because of someone else's change doesn't count as giving the code, so the next save asks for it again.

## Comparison with F1, and cleanup
- All 23 seeded batches, with their pages, turns, Fermentation screens, and logs, match F1. So do the seeded brands, recipes, ingredients, products, and lots.
- The tolerance is 0.3. I set it to 0.1 once and put it back right after. The settings' version number went from 373 to 375.
- All 19 test batches and 11 lots are deleted, and every lot was back at its opening amount first. What the app won't delete is retired or inactive. Both users are deactivated. Ids are in `results/ids.md`.
