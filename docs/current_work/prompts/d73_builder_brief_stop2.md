# D73 builder brief: Stop 2 (entered later)

2026-12-31 · lead → builder.

## Read first

- **Spec:** `specs/d73_turn_times_listed_abv_spec.md` **§4.4** (this stop), §4.1–4.3 (built), §7, §11 "Entered later", and
  §12 L3 and L4.
- **Plan:** `planning/d73_turn_times_listed_abv_plan.md`: "Entered later", "The time controls", "Testing midnight without
  waiting for it", and "Risks".
- **Mock** (local only): `reference/d73_mock/shots/EnteredLater.png`: the header and the Check off dialog.
- **Record:** the Stop 1 section of `stepwise_results/d73_turn_times_listed_abv_COMPLETE.md`. Add a Stop 2 section, Runs
  rows, and "Narrow runs" rows.

Do Stop 2 only, then stop and report. The working rules are Stop 0's ("Where and how"). No migration is expected; if you
need one, ask with `LEAD:`.

## Do

### 0. First, a small `--changed` rule (its own commit)

Stop 1b passed review, and Matt approved using the narrower runs. We won't split `lib/brewDay.ts`. Instead, an edit that
changes only types or comments shouldn't select anything:
- For a changed TRACED file that isn't SHARED and exists at both ends, compare the two versions compiled to JavaScript
  (TypeScript's transpile, comments removed). The same output: "types or comments only: no tests". `pnpm typecheck` covers
  those.
- If the base version can't be read or either one doesn't parse, follow its importers as now.
- Unit tests: a new field on an interface; a comment; a changed constant; a value import turned into `import type`; a new
  file. One line in RUNNING.md and in `impact.ts`'s header.
- Keep this stop's new types in `brewDay.ts` types-only, and put new functions in the turn's own files.

### 1. Added at may be empty (API)

- On an entered-later turn, a check with no `added_at` stores nil. On any other turn it stores the present, as today.
- **One helper** gives a check's added time: `added_at`; else `checked_at`; else nil when the turn is entered later.
  `TurnCalc` (~687), `check_values` and `correct` (`brew_day.ex` ~875 and ~991), and `check_json` all use it. Grep every other
  `added_at` and `checked_at` read on turn checks. `Fermentation.Check` is a different table; leave it alone.
- `check_json`: `added_at`, `added_time`, and `added_date` are null. `time` still means when it was checked. The UI's
  `c.added_time ?? c.time` fallback would then show today's time, so fix it (`lineText.ts`).
- **IBU:** with nil, `minutes_actual/2` gives nil and the recipe's minutes stand. First Wort keeps using the boil's length.
- **Correct:** changing only the amount or lot keeps nil. Typing a time sets it. History must record that: today
  `added_changed?` skips an empty old value, so nil → 10:20 would write nothing. Use "Changed Columbus added at: no time →
  10:20", but keep old events that have no `added_at` key reading as they do now. Clearing a saved time isn't offered.
- **`Seeds.Synthetic.heal_added_at`** fills every nil with `checked_at`, so a reseed would undo this. Skip entered-later turns,
  and update its test.
- **Stock** stays dated on the brew date. Add a test for a turn started two days later.
- **The pitch:** check what date and time a pitch gets on an entered-later turn. Report it with `LEAD:`; don't change it.

### 2. Each line's planned time (API)

Per unchecked boil and flame out line, `planned_added_at` (ISO or null), from a pure function in `TurnTimes`:
- boil: the recorded Boil + the boil minutes − the line's minutes;
- flame out: the recorded Flame out, else the recorded Boil + the boil minutes;
- null when Boil has no time (Boil's own planned time isn't used), when the line has no minutes, or when the result is in the
  future or not on one of the turn's two days.

### 3. The screen

- **Header:** "Entered later: no timers" in place of the timer boxes and the bell, at all three widths. Under the title:
  "Brew date Tue 12/29 · entered Thu 12/31", as in the mock.
- **Off:** step timer, NEXT, line countdowns, alarm, and wake lock. **The clock must keep ticking**, since the picker, Now, and
  On schedule use it (`useTurnTimers`' third argument).
- **`CheckOffDialog.tsx`,** for boil and flame out **lines** (by `group`), not salts, First Wort, hop stand, or whirlpool:
  - The row shows Check with no Added at field. Check opens the dialog with the row's amount and lot.
  - "Check off Citra T90, 2 lb"; "Filled in with its planned time: 30 min left in the boil." (or "at flame out"); Added at
    with the day picker; Cancel; Check off.
  - No planned time: the field is empty and the line reads "Boil has no time yet. Enter when it went in, or leave it empty to
    use the recipe's minutes." For flame out lines, leave out the part about minutes.
  - Clearing a filled-in time saves none.
  - A live refresh never changes what's in an open dialog. If someone else checked the line, say who, as the row does now. A
    refusal shows in the dialog and keeps what was typed.
  - Staff code on the device as today; Enter submits; the phone's Back closes it; 48 px targets on the tablet.
- **Other lines and salts:** no dialog. The Added at field stays, optional, with no "Now" hint. Left empty, the row reads
  "✓ Tue 12/29 · Jake" (the brew date, no time). Every place that prints a check's time handles none: the lines, the Turn log,
  History, the batch page and its Log, and the Brew Log.
- The same rules hold on a finished entered-later turn under Edit.

### 4. A day with no time (from the Stop 1 review)

Picking a day for Added at and leaving the time blank ignores the day and saves the present. Now Check doesn't save: the
field asks "Enter the time, or press the day again to clear it." Pressing the picked day again clears it. Only a day the
person pressed counts, not the one shown by default. The API refuses `added_day` without `added_at` with a plain sentence.
This applies to every line and salt, on live and entered-later turns, and in the dialog.

### Not in this stop

ABV, split parts, or any change to saved data.

## Tests

- **ExUnit:** nil on entered-later and the present otherwise; each reader; the correction cases; `planned_added_at` (boil,
  flame out, no Boil time, past midnight, future); IBU equal to the plan at the filled-in time and with no time; stock on the
  brew date; `heal_added_at`; the device; L3 (started 00:20 with yesterday's brew date).
- **IBU before and after** on seeded finished turns that weren't entered later: no change.
- **Vitest:** the row's words with no time, and the day-with-no-time rule.
- **Playwright,** `production/d73-entered-later.spec.ts`: §11 "Entered later" at 1440 × 900, 800 × 1154 (the brewhouse device
  with a staff code), and 360 × 780 (nothing wider than the screen). It must pass at any hour. Yesterday's brew date: Now is
  there. Two people: one has the dialog open while the other checks the line. Plus §4 on a live turn. Add `impact.ts` and
  COVERAGE rows.
- Stop 1's `d73-turn-times.spec.ts` starts turns with a brew date two days ago, so they're entered later. Update what this stop
  changes there, and say what you changed.

## Checks

- The full `mix test` with its seed; `pnpm typecheck`; `pnpm lint` (0 errors); `vitest`; `pnpm e2e --dry-run` exits 0.
- Named files: the new spec, `d73-turn-times`, `d66-brew-turn`, `d72-lines`, `d72-timers`, `d72-shell`, `d72-brew-log`, and
  `d66-batch-page`.
- Then `pnpm e2e --changed` once, with no range and a clean tree, so a pass is recorded. The lead has marked the commit this
  stop starts from as passed. Expect roughly 300–500 tests; if it picks far more, say which file caused it. Log it in "Narrow
  runs". If the day has changed since the last
  load, run `mix rockcut.synthetic.setup` first. No full run starts between 23:00 and midnight.

## Report

Commits; existing tests you changed, and why; what looks different on a turn that isn't entered later (only §4); the pitch
finding; checks and runs; and anything you couldn't settle. Mark questions with `LEAD:`. Keep it short.
