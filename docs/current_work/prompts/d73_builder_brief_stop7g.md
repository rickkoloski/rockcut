# D73 builder brief: Stop 7g (Brew day is checked off on its brew date)

2027-01-02 · lead → builder. Matt's call: fix gap **20** from the live midnight check, before DEV.

## Read first

- `stepwise_results/d73_local_qa_midnight_report.md`, GAP 20. Screenshots: `~/src/rockcut-d73-qa/results/m4_*.png` (read only; not `auth/` or `staff_codes.json`).
- The spec §2, decision 3: a turn that runs past midnight stays on its brew date (Gantt, stock, Brew Log).
- Working rules: "Where and how" in `prompts/d73_builder_brief_stop0.md`. Same branch, local only, no push.

## The fault

Finish a Friday turn after midnight, then Check off now: "Check off Brew day as done today?", then "Brew day done 1 day late … now Sat Jan 2". The default moves the 13 later
steps a day. No choice keeps Brew day on Friday. A turn entered a day or more later does the same.

**Cause (lead, from the code):** `checkOffDay` in `turn/TurnScreen.tsx` and the batch page's "Brew day not checked off · Check off" (`BatchPageSections.tsx`) call `checkOffNow`, which
is always today. `useCheckOff`'s `checkOff(step, doneOn, label)` already takes a date. The API's `check_off`, `brew_day_step`, and `unchecked_brew_days`
(`production/brew_day.ex`) give no date.

## Fix

- **Required:** checking off Brew day from the turn screen (after Finish, and from the header's link) and from the batch page uses that day's **brew date**. With more than one turn
  that day, it's the **first turn's** brew date. On a two-day brew, day 2's step uses day 2's first turn.
- **Planned and brewed on the same date:** checked off with no late question, and nothing moves.
- **Really brewed on another day than planned:** the early or late question comes as now, worked out from the brew date, not from today.
- **The words:** when the brew date is today, as now ("as done today?"). Otherwise: **"Check off Brew day as done Fri 1/1?"**, in the date form the turn screen uses.
- One source for the date: the API, in those three functions, so the two screens can't disagree.
- Who did it and when it was pressed are recorded as now. The staff code, the batch-number and No brew record questions, and Undo work as now. Check what follows from
  the step's date (fermentation day 0, Lag, ferm start, stock), and say what you found.
- **Not changed:** checking off from the Gantt and Tasks, and the Fermentation screen's own steps, which stay on the day the person picks or today. A turn with no brew date
  falls back to today.

## Tests

- **ExUnit:** the date in all three functions: one turn, two turns with different dates, a two-day brew, and no turn or no date.
- **Playwright, seen failing first:** a turn brewed yesterday and finished today: Check off now, no late question, Brew day and the later steps keep their dates (read back), the
  Batches list shows the brew date. The same from the header and the batch page. One planned for two days ago and brewed yesterday: "1 day late". A same-day brew as
  before. Desktop, and the tablet with a staff code.
- List any existing test that expected today and that you had to change, with why.

## Checks

1. `pnpm typecheck`, `pnpm lint` (0 errors), `vitest`, `pnpm build`, the selector log check, and `pnpm e2e --dry-run` (exit 0).
2. The full `mix test`, alone.
3. Playwright with `--no-deps`, in its own tab: the new spec, every `d73-*` and `d72-*` spec, `d66-brew-turn`, `d66-batch-page`, `d66-brew-entry`, `d69-batch-page`, and any other spec that checks off Brew day from
   those screens.
4. **Don't run `pnpm e2e --changed` or the full suite.** I start it right after my check. A failure gets one rerun alone, then its cause.

## Report

Add a Stop 7g section and Runs rows to the record, commit, close your tab, and report briefly **after your runs have finished**. Don't end your turn while a run is going. Mark questions
with `LEAD:`.
