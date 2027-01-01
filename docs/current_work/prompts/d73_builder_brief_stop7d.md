# D73 builder brief: Stop 7d (fixes from the QA recheck)

2027-01-01 · lead → builder. Matt's call: fix gaps **12, 13, 6 (the rest), 14, 16, and 17**. Gap 15 is in the backlog: leave it.

## Read first

- `stepwise_results/d73_local_qa_recheck_report.md`: steps and what was seen. Screenshots: `~/src/rockcut-d73-qa/results/` (read only; not `auth/` or `staff_codes.json`).
- `stepwise_results/d73_turn_times_listed_abv_COMPLETE.md`: "Stop 7b" (the code you're building on) and "Local QA recheck".
- Working rules: "Where and how" in `prompts/d73_builder_brief_stop0.md`. Same branch, local only, no push.

Causes marked "lead" come from reading the code. Confirm each with a failing test first; if one is wrong, fix the real one and say so.
Keep each fix small.

## Fix

**12 and 13: a row changed again while it's saving.** One fix for both.

- **Required:** a reading row sends one save at a time, and what ends up stored is always the last thing the person entered,
  including a change back to the old value, the other day, a clear, Now, or On schedule. Changes made during a save wait for its
  answer, and only the newest is sent, with the new `lock_version`. The row says Saving until the last one is answered.
- "Someone else changed it" shows only when someone else did. If someone else changed it between the two, the person's newest entry
  is refused as now, with what they typed.
- If the first save is lost, the row says "Not saved", and Retry sends the newest entry. The same if they type again after "Not
  saved". If the first is refused for another reason, its message shows, and a newer entry is still tried.
- Same value entered twice, or a double tap, still writes and logs once. The leave warning covers a waiting entry too.
- **All reading rows:** times, pH, temperature, volume, and gravity.
- **Where (lead):** `turn/TimeControls.tsx` `commit` and `pickDay` compare with the last answer (`initial`, `date`), not with what was
  just sent; `CommitField` in `turn/Readings.tsx` does the same; check the gravity field. `TurnScreen.tsx` `writeReading` takes the
  `lock_version` from the last render. `ReadingLine`'s `key` holds the `lock_version`, so the row is rebuilt when a save is answered:
  text being typed at that moment must not be lost.
- **Not in this fix:** check-off lines, unless the same fault shows there. If it does, tell me before changing them.

**17: cancelling the staff code.** Matt's decision: **the typed value stays, and the row says "Not saved" with Retry.** Retry asks for the
code again. Leaving the page asks first. It goes when the value is saved or put back to what's stored. Now and On schedule type
nothing, so a cancel there just leaves the row as it was. `TurnScreen.tsx` `save`, where `run` answers null (lead).

**6, the rest: the Batches list.** Opening it fetches the current listed ABV and tolerance, as Fermentation now does. Cause not traced.

**14: a turn opened again.** Opening a turn fetches it, instead of trusting a copy up to 30 s old (`TurnScreen.tsx:146`, lead). What's being
typed isn't lost when the answer comes.

For 6 and 14, change those queries only, not the app-wide default.

**16: the row's message out of view.** When a refusal shows at a row or line, the page scrolls just enough to show all of it, clear of
the sticky header and anything fixed at the bottom. No scroll when it's already in view, and the focus and typing aren't disturbed.

## Tests

One or more per gap, each seen failing first. For 12 and 13: a slow save, then back to the old value; the other day; a third change;
a clear; a lost first save; someone else's change in between; and a temperature and a gravity. Desktop, and the tablet with a staff
code; 16 at 1440 and 360. Read back what's stored, and count the Log lines.

## Checks

1. `pnpm typecheck`, `pnpm lint` (0 errors), `vitest`, `pnpm build`, the selector log check, and `pnpm e2e --dry-run` (exit 0).
2. Playwright, named files with `--no-deps`: every `d73-*`, `d72-*`, `d66-*`, and `d69-*` spec, `batches`, and any other spec that uses a file
   you changed.
3. The full `mix test`, alone, only if the API changes. These should all be UI fixes; if one isn't, say why.
4. **Don't run `pnpm e2e --changed` or the full suite.** The lead runs that next. A failure gets one rerun alone, then its cause.

Close your run tabs when their runs end.

## Report

Add a Stop 7d section and Runs rows to the record. Then: commits; the cause and change for each gap; tests added and changed, with why;
checks and runs; anything you chose yourself or couldn't settle. Mark questions with `LEAD:`. Keep it short.
