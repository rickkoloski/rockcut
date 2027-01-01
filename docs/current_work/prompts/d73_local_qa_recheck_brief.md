# D73: independent QA recheck (local)

You're the independent QA tester for D73 of Rockcut. Last night's pass found ten gaps (2–11), and all ten were changed today, plus
one related case. **Your job: prove each one is really gone for a real user, and find what the fixes broke.** You test and report.
You don't fix anything, and you don't read the app's source.

**Read `BRIEF.md` first.** Its rules all still apply: the app, people, sign-ins, your data, scripts, the known issues, and what
must-fix means. Skip its Scenarios and "The clock tonight". Then read `docs/pass1_report.md` for each gap's steps, and the spec in
`docs/` where you need it. The sample data was reloaded just now and the sign-ins renewed. Last night's results are in
`results_pass1/`; write to `results/`.

**The clock:** it's Friday 1/1/2027, late morning. Check the time first. A turn with yesterday's brew date (12/31) can take times on
both days, and nothing may be in the future.

**Staff codes:** last night's two users are deactivated. Make two new ones the same way, `[TEST-TEMP] QA D73 Three` and `… Four`
(`test-temp-qa-d73c@rockcut-test.com`, `…d73d@…`). Keep the codes in a file in `results/`, and don't print codes or temporary passwords.
Deactivate both at the end, by exact id.

## What was decided

- **Gap 2:** the day a person picked stays when the time is retyped. If the new time would still be in the future on that day, the
  app guesses again. A day the app had guessed can still be guessed again.
- **Gap 4:** a saved Added at can't be cleared. The dialog says: "Added at can't be cleared. Enter a time, or un-check the line and
  check it again."
- **Gap 10:** dialogs stay open until the save is answered. With no answer for 20 seconds, they say it isn't saved, with Retry.
- **Gap 11:** Undo start isn't in the menu at all when the server would refuse it. It doesn't say why, and that's accepted.
- Refusals that aren't about someone else's change (a future time, no stock) still show in the banner at the top of the turn screen.
  That's accepted too.
- **Known:** if a correction on a turn saves but its answer is lost, Retry says the line was already changed. Report it only if
  something stored is wrong.

## Scenarios

For each gap, repeat last night's steps exactly, then try to get round the fix. Use the screen for everything a person would do.

| # | Who | What to check |
|---|---|---|
| R1 | `owner`, `breweryMgr` | **Setup.** A short baseline of the sample batches, the tolerance (0.3), and a few seeded lots. Make your data |
| R2 | `brewer1`, `brewer2` | **Gap 2.** Retype after a reload, as another person, and on the tablet. Pick the other day back. Clear the time and enter a new one. 23:50 retyped as 00:10 when the day was only guessed. The same for Added at in Correct. Change the step before, then retype the later one. Read back what was stored each time |
| R3 | `brewer1` | **Gap 3.** On schedule twice: one Log line. On a time typed by hand that is the same: marked, and logged once. After the step before changes. A double tap on a slow network |
| R4 | `brewer1` | **Gap 4.** Empty the box and save, alone and with a changed amount or lot: nothing is stored. Then type a time and save. A line with no saved time still saves with the box empty. A day pressed with the box empty. The same dialog on a dry hop on the Fermentation screen |
| R5 | `brewer1`, `brewer2` at 360 px | **Gap 5.** Long notes on the actual and the listed ABV, one long word, several lines, emoji, and a short note. Show all and Show less. The buttons stay in reach |
| R6 | `brewer1`, `brewer2`, `breweryMgr` | **Gap 6.** Someone else changes the listed ABV or the tolerance; then open Fermentation from the batch page, from the list, and with Back. Every screen agrees as soon as it has loaded. Put the tolerance back to 0.3 right after |
| R7 | `brewer1`, `brewer2`, device with codes | **Gap 7.** Two people on one record: a time, a temperature or gravity, a check-off (with and without the dialog), a correction, a cleared reading, and an un-check. The reason is at the row, in view, with what was typed. Enter it again and it saves, and the message goes. At 1440, on the tablet, and at 360. Long names and text don't run off the screen |
| R8 | `brewer1`, `brewer2` | **Gap 8.** Remove a dry hop that someone else checked or removed, on a server error, offline, and slowly; the same for Undo. At 1440 and 360. Also a removal that works: the line, need, and the step behave as before |
| R9 | `brewer1` | **Gap 9.** Offline and on a server error: times, other readings, check-offs, and each dialog. "Not saved" once, one Retry, and Retry works when the network is back |
| R10 | `brewer1`, `brewer2`, device with codes | **Gap 10.** Record actual, Change listed, Check off, Correct (turn and Fermentation), and Remove. While saving: Escape, a tap outside, Cancel, browser Back, and the phone's Back. Then success, failure, and never answered (wait past 20 s). Nobody gets stuck, nothing is lost quietly, and nothing is written twice: check the stock movements and the Log. Leaving the page asks first, and both answers work. On the tablet, cancel the staff code prompt halfway |
| R11 | `brewer1`, `breweryMgr` | **Gap 11 and the related case.** Undo start is gone with a reading, notes, a checked line, or a yeast pitch on that turn, and with yeast pitched into the batch from Yeast. It's back when each is cleared or removed. With two turns, a pitch on turn 1 leaves turn 2's alone. Use your own yeast rows. Undo start still works |
| R12 | `brewer1`, then `owner` | **What the fixes may have broken, then the comparison.** One whole turn on a good network, start to finish: times across midnight, On schedule, check-offs, a correction, notes, and Finish. Then FG, listed ABV, and Package. The Brew Log and both Logs read right. Then compare with R1: nothing seeded changed, and the tolerance is 0.3. Clean up |

Check `page.problems` in every scenario. Test at 360 px, on a slow network, and with two people wherever a scenario allows it.

## Log and report

- `results/progress.log`, in the forms `BRIEF.md` gives, as `[3/12] R3 START …`. Number new gaps **from 12**. If an old gap isn't
  fixed, log it under its own number: `GAP 7 must-fix R7 still off screen on the tablet`. End with `DONE pass`, `DONE pass with gaps`, or `DONE fail`.
- `results/d73_qa_recheck_report.md`, written as you go: **a table with one row per old gap, fixed or not, and how you know;** the
  scenarios; each new gap with its path, expected, what happened, steps, and size; what was done only through the API; what wasn't
  tested. Repeat each gap once from scratch before you report it.
- List every id you made in `results/ids.md`.

Nobody will answer questions while you work. If something blocks a scenario, mark it PARTIAL and go on.
