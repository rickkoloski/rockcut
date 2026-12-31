# D73 builder brief: Stop 1 (turn times)

2026-12-31 · lead → builder. The Stop 0 review passed; nothing to redo.

## Read first

- **Spec (approved):** `docs/current_work/specs/d73_turn_times_listed_abv_spec.md`: **§4.1–4.3** (this stop), §4.4 (Stop 2,
  so you don't build against it), §7–§9, §11 "Turn times", and §12 L1–L5.
- **Plan:** `docs/current_work/planning/d73_turn_times_listed_abv_plan.md`: "Where things are", **"Turn times:
  `Production.TurnTimes`"**, "The time controls", "Testing midnight without waiting for it", and "Risks". Build that shape.
  If the code shows that part of it is wrong, stop and ask (`LEAD:`).
- **Mock** (local only; never copy its sample data into seeds): `docs/current_work/reference/d73_mock/`: the turn-time
  screens.
- **Record:** `docs/current_work/stepwise_results/d73_turn_times_listed_abv_COMPLETE.md`. Add a Stop 1 section and Runs
  rows.

Do Stop 1 only, then stop and report.

## Where and how

The same rules as Stop 0 (`prompts/d73_builder_brief_stop0.md`, "Where and how"). Also:
- **Migration:** ask me with `LEAD:` when it's ready for the dev database. I stop the API, you migrate, and I start it.
- **Before editing `brew_day.ex` times,** run its existing tests once, so you know what they cover.

## Do

### 1. The rule (API)

- `Production.TurnTimes`, pure, with `now` passed in: `days`, `entered_later?`, `previous`, `resolve`, and `planned`, per
  the plan. Use Colorado days and wall-clock time through the app's existing zone helpers.
- The shared cases in `rockcut_api/test/fixtures/turn_times.json`. Include:
  - every time key on a same-day turn (today's answer, unchanged);
  - both sides of midnight; no earlier step; a tie; a time that would be in the future on one of the days;
  - an explicit day that beats the guess; HH:MM with no day (an old cached page);
  - a correction to an earlier row once later rows have times: the later rows don't move;
  - Added at for a boil line, a flame out line, and a mash line, including one before Start was pressed;
  - the March and November clock changes, when an HH:MM can be missing or happen twice. Say what you chose.
- Readings and Added at both go through it, for the first save and for corrections. The old Added at bounds (not before
  Start, 24 hours) go. A future time, by more than 2 minutes, is now refused for readings too. First grep the ExUnit and
  Playwright specs for times typed in the future.
- **A save must never fail because of the guess.** Only a future time or a day that isn't one of the two is refused.
- Refusals are plain sentences that give the two days or the current time.

### 2. On schedule (API)

- The migration: `brew_turn_readings.on_schedule`, boolean, not null, default false, reversible.
- Planned times for every key in the plan's table, chained over the rows this turn has. ExUnit per key: a turn with mash
  steps, one with no Vorlauf, and one with a hop stand.
- **Hop stand minutes:** the sheet uses the hop stand's own whirl and rest minutes, and `TurnCalc.clock/3` appears to use
  the whirlpool's. Confirm it with a test. If it's so, give `clock/3` the sheet's minutes, so the timers, the sheet, and On
  schedule agree. IBU must not change: compare it before and after on a hop stand recipe.
- The write takes the time the person saw. If the API's own planned time differs, answer 409 `stale_schedule` with the new
  one. Refuse it before the planned time arrives. An edit, Now, or a clear removes the mark.
- The payload: `turn.days`, `turn.entered_later`, `planned_times`, and a day with each time (plan, "Payload").

### 3. The screen

- `lib/turnTimes.ts` mirrors the guess for the picker's preview. Vitest reads the same JSON fixture.
- `TimeControls.tsx` (time, day picker, Now, On schedule), used by the reading rows, the line's Added at, and
  `CorrectDialog.tsx`. On schedule is for time rows only. **Fermentation's Correct dialog must not change.**
- **The picker** shows once today is after the brew date, taken from the screen's running clock, so it appears at midnight
  on an open page. The screen sends the day it shows. Changing the day of a saved time saves at once.
- **Now** is hidden when today isn't one of the turn's two days.
- **On schedule** has no button without a planned time, is greyed until it's due, and stays after a time is entered. On a
  409, the button takes the new time and says why; it doesn't save by itself.
- **The live refresh** never replaces a time or a day the person is editing (`livePins.ts`: pin the two together).
- 48 px targets on the tablet. On the phone, the time and picker share a line, and Now and On schedule the next.
- Check the longest labels at 800 and 360 px ("Wed 12/30", "On schedule 10:40"): nothing is wider than the screen.

### 4. The day in the text

When a time falls on the day after, its day shows on the turn screen, in the Turn log, History, and the batch Log. The Brew
Log sheet marks it "+1" and still fits its page. An on-schedule reading says "· on schedule" in History and the Turn log.
A time on the brew date reads as it does today. Changing the day shows both days in History.

### Not in this stop

Entered later (§4.4): no header chip, no hidden timers, and no Check off dialog. A check with no Added at saves as it does
today; Stop 2 changes that. Nothing in ABV or split parts.

## Tests

- ExUnit and Vitest as above, plus parity and route rows if you add a route.
- Playwright, a new `production/d73-turn-times.spec.ts`: §11 "Turn times" at 1440 × 900, 800 × 1154 (the brewhouse device
  with a staff code), and 360 × 780. **It must pass at any hour**: use brew dates two days ago, as the plan says, and
  `page.clock` only where nothing is saved. Say how you set `started_at` in the past.
- Two people: one changes Mash in while the other presses an old On schedule.
- `impact.ts` and COVERAGE rows for the new spec.

## Checks

- API: the full `mix test`, with its seed.
- UI: `pnpm typecheck`, `pnpm lint` (0 errors), `vitest`, `pnpm e2e --dry-run` exits 0.
- Playwright, named files first: the new spec, `d66-readings`, `d66-brew-turn`, `d72-lines`, `d72-timers`, `d72-shell`,
  `d72-brew-log`, `d69-ferm-screen`, and `recipes/brew-log`.
- Then `pnpm e2e --changed` once, with `caffeinate -dims`, in its own tab with `tee -i` and the `pwwatch.sh` split. It may
  select nearly everything and take about an hour. Don't start it between 23:00 and midnight.
- `git diff` shows no reformatting outside your changes.

## Report

- commits (SHA and subject);
- the hop stand finding, with the minutes before and after;
- existing tests you had to change, and why;
- what looks different on a same-day turn (it should only be On schedule);
- checks and runs, with results, and anything you couldn't settle.

Mark questions with `LEAD:`. Keep it short.
