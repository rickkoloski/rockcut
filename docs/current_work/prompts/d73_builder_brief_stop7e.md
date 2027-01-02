# D73 builder brief: Stop 7e (a refused value, and notes changed again while saving)

2027-01-01 · lead → builder. Matt's call: fix the two faults below. Both are older than Stop 7d, and the lead reproduced both on `add6525f`.

## Read first

- `stepwise_results/d73_turn_times_listed_abv_COMPLETE.md`: "Stop 7d", including "The lead's check". You're building on its `turn/readingQueue.ts` and
  `turn/useReadingText.ts`.
- Working rules: "Where and how" in `prompts/d73_builder_brief_stop0.md`. Same branch, local only, no push.

Causes marked "lead" come from reading the code. Confirm each with a failing test first; if one is wrong, fix the real one and say so.
Keep each fix small.

## Fix

**A. A refused value looks saved.** Type 55 in First pH: nothing is stored, but the box keeps 55, the row says nothing, and "Enter a pH from 0 to
14." is in the top banner, out of view. A time in the future does the same (lead, from the code only).

- **Required:** the value stays in its box, and the row says "Not saved" with the API's reason, scrolled into view as in gap 16. The reason isn't
  repeated in the top banner.
- No Retry, since the same value would be refused again. Typing a new value tries again. Putting back what's stored clears the message
  and sends nothing.
- Leaving the page asks first, as for any unsaved value.
- A newer entry made while the refused one was saving is still tried. If it's saved, the row says Saved and nothing is left of the first refusal.
  This replaces Stop 7d's choice to keep the first one's message in the banner.
- Now and On schedule type nothing: if one is refused, the row goes back to what it was and the reason shows at the row.
- A refusal that isn't about the value (the turn was finished or removed, no permission) keeps its banner. The box still mustn't look saved.
- `stale_schedule` and "someone else changed it" stay as they are.
- **All reading rows:** times, pH, temperature, volume, and gravity.
- **Where (lead):** `ReadingQueue.run` calls `deps.refused`, then `end(null)`, which drops the entry; `TurnScreen.tsx` `refused` sets the banner.

**B. Notes changed again while they save.** The second edit is refused as "Someone changed the notes…", the box goes back to the first text, and the
second is gone.

- **Required:** notes send one save at a time, and the last thing typed is what's stored, including a change back to the old text and a clear.
  The second edit waits for the first one's answer and goes out with the first one's text as `previous`.
- If the first save is lost, the row says "Not saved", and Retry sends the newest text. If the lost one had reached the API, the person isn't told
  that someone else changed the notes. The API answers the same text again without writing, so sending the lost one again first should
  settle it (lead).
- If someone else really did change them, the message shows at the notes box, in view, with what the person typed, as the reading rows do. Their
  text must not just disappear.
- Any other refusal follows A: the text stays, with "Not saved" and the reason at the box.
- What's being typed isn't lost when an answer comes. A cancelled staff code still works as in gap 17. The leave warning covers a waiting edit.
- **Where (lead):** `NotesSection` in `turn/TurnPitch.tsx` sends `previous` from the last render, and `saveNotes` in `TurnScreen.tsx` uses `save`. Reuse
  `ReadingQueue` if it fits without bending it; otherwise write the smallest thing that does the job, and say why.

**Not in this stop:** check-offs changed after a lost reply (7366) and Retry of a lost Now (7367); both are in the backlog. If a typed amount on a
check-off line has fault A, tell me before changing it.

## Tests

Each seen failing first.

- **A:** pH 55; a future time; a temperature or volume; a gravity; a good value after a refused one; putting back the stored value; a newer good value
  entered during the refused save; leaving the page; Now refused.
- **B:** a second edit during a slow save; back to the old text; a third edit; a clear; a lost first save that did and one that didn't reach the API;
  someone else's change in between.
- Desktop, and the tablet with a staff code. Message in view at 1440 and 360. Read back what's stored, and count the Log lines.
- List any existing test that expected the banner and that you had to change, with why.

## Checks

1. `pnpm typecheck`, `pnpm lint` (0 errors), `vitest`, `pnpm build`, the selector log check, and `pnpm e2e --dry-run` (exit 0).
2. Playwright, named files with `--no-deps`: every `d73-*`, `d72-*`, `d66-*`, and `d69-*` spec, and any other spec that uses a file you changed.
   Show each run in its own tab, as the working rules say, and close the tabs when the runs end.
3. The full `mix test`, alone, only if the API changes. Both should be UI fixes; if one isn't, say why.
4. **Don't run `pnpm e2e --changed` or the full suite.** The lead runs that next. A failure gets one rerun alone, then its cause.

## Report

Add a Stop 7e section and Runs rows to the record. Then: commits; the cause and change for each; tests added and changed, with why; checks and
runs; anything you chose yourself or couldn't settle. Mark questions with `LEAD:`. Keep it short.
