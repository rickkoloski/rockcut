# D73: short independent QA check (local)

You're the independent QA tester for D73 of Rockcut. Your recheck this morning found gaps 12–17. All but 15 were fixed today, plus three
related cases found since. **Your job: prove each is really gone for a real user, and find what the fixes broke.** You test and report. You
don't fix anything, and you don't read the app's source.

**Read `BRIEF.md` first.** Its rules all still apply: the app, people, sign-ins, your data, scripts, the known issues, and what must-fix means. Skip its
Scenarios and "The clock tonight". Then read `docs/recheck_report.md` for each gap's steps. The sample data was reloaded just now and the
sign-ins renewed. Earlier results are in `results_pass1/` and `results_pass2/`; write to `results/`.

**The clock:** check it first, and again if you pass midnight. Nothing may be in the future. Use batches brewed yesterday or earlier when you
need times on both days.

**Staff codes:** make two new users the usual way, `[TEST-TEMP] QA D73 Five` and `… Six` (`test-temp-qa-d73e@rockcut-test.com`, `…d73f@…`). Keep the codes
in a file in `results/`, and don't print codes or temporary passwords. Deactivate both at the end, by exact id.

## What should happen now

- **A turn's readings and notes save one at a time,** and the last thing entered is what's stored (12, 13). "Someone changed it" shows only when
  someone else did. Then the box shows what's stored, and the message keeps what was typed.
- **Cancelling the staff code (17)** keeps the typed value, with "Not saved" and Retry. Now and On schedule just leave the row as it was.
- **Opening the Batches list or a turn (6, 14)** shows the current values at once.
- **A message at a row (16)** scrolls into view, clear of the header, without moving the focus.
- **A refused value (new)**, such as pH 55, a future time, or a check-off of 2,000,000 lb, stays as typed. The row says "Not saved" with the reason, in
  view, with no Retry. Leaving the page asks first. A new value tries again, and putting back what was stored clears it. A refusal about
  the turn itself (its start undone, the batch packaged) still shows at the top.
- **A gravity typed in the wrong unit** is refused at the row. Switching the unit then saves it, if it reads in that unit.
- **Known, don't report:** gap 15 (7365); a check-off changed after a lost reply is refused under the person's own name (7366); Retry of a lost
  Now records the Retry's time (7367); a refused yeast pitch shows its reason only at the top, and the form empties (7368).

## Scenarios

Use the screen for everything a person would do. For each gap, repeat its steps exactly, then try to get round the fix.

| # | Who | What to check |
|---|---|---|
| F1 | `owner`, `breweryMgr` | **Setup.** A short baseline of the sample batches, the tolerance (0.3), and a few seeded lots. Make your data |
| F2 | `brewer1` | **12, 13.** On a slow network: a time, pH, temperature, volume, and gravity changed during their save, back to the old value, to the other day, a third time, and cleared. Now during a save. A double tap. Read back what's stored, and count the Log lines |
| F3 | `brewer1`, `brewer2` | **Someone else in between.** The same row and the notes, with the other person's change arriving before, during, and after the save, and after "Not saved" (wait 15 s for the screen's own refresh, then Retry) |
| F4 | `brewer1` | **Notes.** Changed twice and three times on a slow network; back to the old text; cleared; offline, then Retry; long and with several lines; typing while a save is answered |
| F5 | `brewer1`; device with codes | **Refused values.** Every kind of reading, and check-offs of an ingredient, a salt, and an added line. Then a good value, the old value, and leaving the page (both answers). Two refused rows at once. A reload leaves nothing behind |
| F6 | device with codes, 800 × 1154 | **17.** Cancel the code on a time, a pH, a gravity, notes, Now, and On schedule. Retry, a new value, put back, and leaving. Then the right code |
| F7 | `brewer1`, `brewer2`, `breweryMgr` | **6, 14.** Someone else changes the listed ABV, the tolerance, and a turn's reading; then open the Batches list and the turn by link, by Back, and from the menu. Put the tolerance back to 0.3 right after |
| F8 | `brewer1` at 1440 and 360; device | **16.** Messages near the bottom and the top of the window, with the keyboard focus still in the box. No jump when it's already in view |
| F9 | `brewer1`, then `owner` | **What the fixes may have broken, then the comparison.** One whole turn on a good network, start to finish: times across midnight, On schedule, gravity in both units, check-offs, a correction, a yeast pitch, notes, and Finish. Then a reading on the Fermentation screen, the listed ABV, and Package. The Brew Log and both Logs read right. Then compare with F1: nothing seeded changed, and the tolerance is 0.3. Clean up |

Check `page.problems` in every scenario.

## Log and report

- `results/progress.log`, in the forms `BRIEF.md` gives, as `[3/9] F3 START …`. Number new gaps **from 18**. If an old gap isn't fixed, log it
  under its own number. End with `DONE pass`, `DONE pass with gaps`, or `DONE fail`.
- `results/d73_qa_final_report.md`, written as you go: **a table with one row per gap and new case, fixed or not, and how you know;** the
  scenarios; each new gap with its path, expected, what happened, steps, and size; what was done only through the API; what wasn't
  tested. Repeat each gap once from scratch before you report it.
- List every id you made in `results/ids.md`.

Nobody will answer questions while you work. If something blocks a scenario, mark it PARTIAL and go on.
