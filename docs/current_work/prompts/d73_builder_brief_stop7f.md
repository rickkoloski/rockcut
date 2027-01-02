# D73 builder brief: Stop 7f (a half-filled time, and a long notes message)

2027-01-02 · lead → builder. Matt's call: fix gaps **18 and 19** from the short QA check.

## Read first

- `stepwise_results/d73_local_qa_final_report.md`, GAP 18 and 19. Screenshots: `~/src/rockcut-d73-qa/results/gap18_*.png`, `f8_phone_notes_*.png` (read only; not `auth/` or
  `staff_codes.json`).
- `stepwise_results/d73_turn_times_listed_abv_COMPLETE.md`, "Stop 7d" and "Stop 7e": the code you're building on.
- Working rules: "Where and how" in `prompts/d73_builder_brief_stop0.md`. Same branch, local only, no push.

Causes marked "lead" come from reading the code. Confirm each with a failing test first. Keep both fixes small.

## 18. A half-filled time

**Seen:** on a 12-hour browser, 10:20 typed with no AM or PM: nothing is stored, the row says nothing, and leaving doesn't ask. On a saved row, erase only the
hour and click away: the stored time is deleted and the row says "Saved".

- **Required:** a half-filled time is never sent, and never clears anything. What's in the box stays, and the row says
  **"Not saved: Enter the whole time, or clear it."**, in view, with no Retry, as a refused value does. Leaving the page asks first.
- Completing it saves it. Putting the stored time back, or emptying the box of an empty row, clears the message and sends nothing. Emptying **every** part of a
  saved time still clears the reading, as today.
- Now and On schedule work as usual from a half-filled box, and the box then shows the stored time. A day pressed with a half-filled time waits for the time.
- On the tablet no staff code is asked for, since nothing is sent.
- The live refresh, or a change by someone else, doesn't wipe what's half typed.
- **Where (lead):** `turn/TimeControls.tsx`. The browser gives a half-filled `type="time"` as `''`, so `typedTime` answers null, a clear. `validity.badInput` tells the two apart.
  From an empty box no change event may fire at all, so check the input when it's left and on Enter. React won't redraw a box whose value is
  already `''`, so putting the row back may need the input itself reset.
- **Added at is the same kind of box** (the lines, salts, and the Check off, Correct, and Change dialogs). If half filled there, a check-off may save with no time or the
  wrong one without saying so. Check each, and give any with the fault the same sentence where its other messages show, with nothing sent. Say
  what you found for each.
- **Not in this stop:** time boxes outside the turn and Added at (notes' times on Fermentation and the batch page, schedule, time off). Tell me if one can lose
  stored data.

## 19. The long notes message

- **Required:** when a message is taller than the space for it, the page shows its **start**, clear of the header, so the reason is read first. Shorter ones stay as they are.
- **Where (lead):** `lib/keepInView.ts` scrolls with `block: 'nearest'`, which picks the end.

## Tests

- **18, each seen failing first:** an empty row and a saved row half filled; completed; put back; every part cleared; Now from a half-filled box; leaving asks; Added
  at. Real keys in Chromium's box at 1440 (a 12-hour locale), and the tablet once. Read back what's stored, and count the Log lines.
- **19:** 2,000 characters at 360 px, and a short message that doesn't change.

## Checks

1. `pnpm typecheck`, `pnpm lint` (0 errors), `vitest`, `pnpm build`, the selector log check, and `pnpm e2e --dry-run` (exit 0).
2. Playwright with `--no-deps`, in its own tab: every `d73-*` spec in `production`, `d66-readings`, `d66-brew-turn`, and every `d72-*`. **It's late: a Playwright run mustn't be going at
   midnight.** Before 00:00, only runs that end before then; the long one starts after midnight.
3. **Don't run `pnpm e2e --changed` or the full suite.** I start it right after my check. A failure gets one rerun alone, then its cause.

## Report

Add a Stop 7f section and Runs rows to the record, commit, close your tab, and report briefly **after your runs have finished**: causes, changes, tests, runs, what you
found for each Added at, and anything you chose. Mark questions with `LEAD:`.
