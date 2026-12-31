# D73: Turn times, listed ABV, and split-part removals — Plan

2026-12-31 · lead. **Spec:** `specs/d73_turn_times_listed_abv_spec.md` (approved by Matt 2026-12-31, L1–L10 as written).
**Branch:** `d73-turn-times-listed-abv`, from `develop` after PR #113 (D74) merges. The builder works in `~/src/rockcut`.
Never push, merge, or check out; the lead lands each stop.

**Mock** (approved; never copy its sample data into seeds): https://claude.ai/artifact/5EURRR1ixAVbQ43M1Mndvu. The lead
saves a copy of its screens in `docs/current_work/reference/` (local only) before Stop 1, since the link is private to Matt.

## Where things are (read on `d74-qa-gate-flakes` @ `70c56f85`)

- **Turn times, API:** `production/brew_day.ex`: `start_turn/4` ~306 (`started_at: now()`, `brew_date!/2` ~479), `check/4`
  ~502, `correct/3` ~837, `added_at!/3` ~1015 (rolls a day only when before Start; refuses before Start and after 24 h),
  `write_reading` ~1564, `reading_value!` ~1709, `time!/2` ~1761 (always the brew date; no future check), `reading_text/1`
  ~1796. `production/brew_turn_reading.ex` (`at` is a full UTC time).
- **Planned minutes:** `production/turn_calc.ex` `clock/3` ~516, `boil_clock/2` ~706, `minutes_actual/2` ~737, and ~608
  (`added_at || checked_at`). Time rows in order: `recipes/brew_log.ex` `steps/5` ~334, `@time_keys` ~427, plus `rest_N`.
- **Payload:** `controllers/brew_day_controller.ex` `screen` ~500 (`clock` ~560), `check_json` ~659, `reading_json` ~686.
  Text: `production/turn_sentences.ex`, `production/turn_brew_log.ex` ~475 (the sheet's `%H:%M`).
- **Turn times, UI:** `pages/batches/turn/`: `Readings.tsx`, `TurnLines.tsx` (`addedAt` ~182–196; salts ~389),
  `CorrectDialog.tsx` (shared with Fermentation through `added`), `TurnScreen.tsx` ~186–192 (timers, alarm, wake lock),
  `TurnHeader.tsx`, `lineText.ts` ~35 and ~50, `stages.ts` ~70, `livePins.ts`; `lib/timers.ts`, `hooks/useTurnTimers.ts`.
- **ABV:** `brewing/batch.ex` (`fg_*` columns; `refuse_typed` ~186), `fermentation/fg.ex`, `fermentation/list_values.ex` ~131,
  `fermentation/screen.ex` (`fg_json` ~808, ~979), `fermentation/batch_section.ex` ~98; UI `ReadingsStage.tsx` (the FG box),
  `SetFgDialog.tsx`, `fermTargets.ts`, `BatchPageSections.tsx` ~160–175, `BatchesList.tsx` ~63, `batchFerm.ts`.
- **Packaging:** `production/steps.ex` ~799 (check-off → `completed`), ~997 (un-check). The Split step also sets the parent
  `completed` (~804): that is not packaging. Undo (`production/undo.ex` `@order` ~62) snapshots whole `batches` rows.
- **Settings:** `brewery_settings/settings.ex` (`@numbers`), UI `lib/brewerySettings.ts` (`SETTING_GROUPS`).
- **Removal:** `fermentation/checks.ex` `remove/3` ~540 (refuses a part ~554), `fermentation/lines.ex` (`own_lines/1`),
  `production/batch_copy.ex` `skip_line/3` ~763; need: `planning/need.ex` `batch_entries` ~215 and `own/9` ~369
  (`ferm_checked?`), `planning/need_input.ex`; UI `fermStages.ts` `removeLabel` ~140, `AdditionGroup.tsx`.
- **Chart:** `fermentation/FermChart.tsx` `pick` ~57.
- **Permissions:** `authz.ex` ~590 and `authz/device.ex` ~177 (`:fermentation`); `StaffCodeActing`.

## Shape

### Turn times: `Production.TurnTimes` (new, pure)
One module owns the day rule and the planned times. It takes the turn, its readings, the recipe's time rows, the minutes, and
`now` as arguments, so every case is tested without the real clock.
- `days(turn)` → `[brew_date, brew_date + 1]`.
- `entered_later?(turn)` → the Colorado date of `started_at` is after `brew_date`. Derived; no column.
- `resolve(input, turn, key_or_line, readings, now)` → `{:ok, at}` or a sentence. Input is `now`, HH:MM with or without
  `day`, or a full ISO time. The guess is spec §4.1. All forms are held to the two days and 2 minutes' grace. `now` is
  refused when today isn't one of the days.
- `previous(key, rows, readings)` → the latest earlier row with a time, in the sheet's order.
- `planned(key, rows, readings, minutes)` → the planned time or nil. It chains over **the rows this turn has**:

| Key | From |
|---|---|
| `mash_in`, `knockout_end`, `pitch` | none |
| `rest_1` | `mash_in` |
| `rest_N` | `rest_N-1` + its minutes |
| `vorlauf` | the last rest + its minutes if that rest has a time; else `mash_in` + the mash minutes |
| `lauter_start` | `vorlauf` + vorlauf minutes; with no Vorlauf row, as `vorlauf` |
| `lauter_end` | `lauter_start` + lauter minutes |
| `boil` | `lauter_end` |
| `flame_out` | `boil` + boil minutes |
| `hop_stand` | `flame_out` |
| `whirlpool` | `hop_stand` + cooling minutes if the turn has a hop stand; else `flame_out` |
| `whirl_rest` | `whirlpool` + whirl minutes |
| `knockout_start` | `whirl_rest` + rest minutes |

- **Hop stand minutes.** The sheet uses the hop stand's own whirl and rest minutes, but `TurnCalc.clock/3` always uses the
  whirlpool's, so the timers can disagree with the sheet on those recipes. Stop 1 confirms it with a test and gives
  `clock/3` the sheet's minutes, so the timers, the sheet, and On schedule agree.

**Wire format.** A reading: `{key, at: "00:50", day: "2027-01-08"}`; On schedule: `{key, at: "<ISO>", on_schedule: true}`,
where the API recomputes and answers 409 `stale_schedule` with the new time if it differs. A check or correction:
`added_at` plus `added_day`. HH:MM with no day gets the guess, so an old cached page keeps working.

**Payload.** `turn.days`, `turn.entered_later`; per time reading `date` and `on_schedule`; `planned_times: {key: iso}`; per
check `added_date`.

**The screen's guess.** `lib/turnTimes.ts` mirrors `resolve` for the picker's preview. Both read one fixture,
`rockcut_api/test/fixtures/turn_times.json`, in ExUnit and Vitest, so they can't drift.

**Migration:** `brew_turn_readings.on_schedule`, boolean, default false.

### Entered later
- API: a check with no `added_at` on an entered-later turn stores nil, not the present. Every `added_at || checked_at` read
  (TurnCalc ~608, `check_values`, `check_json`, sentences) goes through one helper that returns nil there. `minutes_actual/2`
  then gives nil and IBU uses the recipe's minutes, as spec §4.4 asks.
- UI: `useTurnTimers(source, brewing && !enteredLater)`, and the same for the countdowns, alarm, and wake lock; the header
  chip; `CheckOffDialog.tsx` for boil and flame out lines, filled from the payload's per-line planned time.

### The time controls
`TimeControls.tsx`: the time field, day picker, Now, and On schedule. Used by `Readings.tsx`, the line's Added at,
`CorrectDialog.tsx`, and `CheckOffDialog.tsx`. Fermentation's use of `CorrectDialog` keeps its full date and time field.
Today comes from the screen's running clock, so the picker appears at midnight on an open page. `livePins.ts` pins the time
and day together, so a refresh never splits them.

### ABV: `Fermentation.Abv` (new)
- **Pure:** `actual(batch)` → `%{value, source: :recorded | :calculated | nil, calculated}`; `suggested(actual, target,
  tolerance)`; `listed(batch, target, tolerance)` → `%{value, source, flag, text}`. Integer tenths inside, so 5.5 − 0.3 never
  meets a float. `ListValues`, `Screen`, `BatchSection`, and the batch page all call it; none does its own math.
- **Writes:** `record/3` and `list/3` (a value, or "use the calculated" / "use the suggested"), with `lock_version`, a repeat
  that changes nothing writing nothing, and `batch_events` (`abv_recorded`, `abv_cleared`, `abv_listed`,
  `abv_listed_cleared`, `abv_listed_packaged`) worded in `TurnSentences`.
- **Packaging:** `Abv.packaged!/2` in the full Package branch only (not Partial, not Split) and `Abv.unpackaged!/2` in the
  un-check branch. The schedule's Undo restores the columns with the row; ExUnit proves it.
- **Migration, `batches`:** `recorded_abv`, `recorded_abv_note`, `recorded_abv_at`, `recorded_abv_by_id`,
  `recorded_abv_device_id`; `listed_abv`, `listed_abv_source` (`packaged` / `brewer`), `listed_abv_actual`, `listed_abv_note`,
  `listed_abv_at`, `listed_abv_by_id`, `listed_abv_device_id`. None is cast by `Batch.changeset`.
- **Migration, `brewery_settings`:** `listed_abv_tolerance`, decimal, not null, default 0.3.
- **Routes:** `PUT /api/batches/:id/fermentation/recorded_abv` and `…/listed_abv`, with new `Authz` actions `:record_abv` and
  `:list_abv` on `:fermentation`, for people and the brewhouse device with a code.
- The batch list's `abv` stays the actual, so an old cached page shows the right number; `abv_source` and `listed_abv` are
  new fields.

### Removal on a split part
- **Migration:** `fermentation_removed_lines` (`batch_id` cascade, `kind`, `recipe_day`, the item as
  `fermentation_checks` stores it (`product_id`, or `ingredient_id` + `form`), who, device, time; unique per batch and line). This is the key D69's checks and links use. A step that moves changes the link's day, not
  `recipe_day`, so a removal survives the move.
- `Lines.own_lines/1` drops a part's removed keys. `NeedInput` loads them and `Need.own/9` skips them beside
  `ferm_checked?`. ExUnit asserts that the screen and need agree.
- `Lines.removed/1` returns the struck-through rows for parts (this table) and unsplit batches (skipped copy lines).
- `Checks.put_back/3` is Undo: it deletes the row, or clears `skipped` through `BatchCopy.change_line/4`, and re-opens the
  step if the removal had checked it off (kept on the event). Route `POST …/fermentation/lines/:key/put_back`, action
  `:remove`.
- The table joins `Undo`'s `@order`, the batch delete, and `cleanup_temp`.

## Stops

0. **Carry-ins** (spec §3): 7110 first, as a failing test or as evidence that it holds; 7111's test; 7248's nearest-dot pick
   (both axes, in pixels) and tap. If 7110 turns out to be more than a small fix, stop and report. Short Playwright:
   `d69-readings`, `d66-batch-page`.
1. **Times:** `TurnTimes`, the fixture, the migration, readings and Added at on it, `planned_times`, `TimeControls`, the
   picker, On schedule, the day in every text and "+1" on the sheet, the hop stand minutes. Playwright at three sizes, then
   `--changed`.
2. **Entered later:** the nil Added at, the header, no timers, `CheckOffDialog`. ExUnit compares IBU before and after for
   turns that weren't entered later: no change.
3. **ABV, API:** both migrations, `Abv`, writes, packaging, un-check and Undo, the setting, permissions, sentences.
4. **ABV, screens:** the box, both dialogs, the Targets row, batch page, Batches list, the settings group, dark mode.
5. **Removal on a part:** the table, lines and need together, the struck-through row, Undo.
6. **Reseed and close-out:** spec §8's reseed, `[TEST-TEMP]` cleanup for the new table and columns, `impact.ts` couplings,
   COVERAGE, the selector log.
7. **Gate** (the spec's Stop 6): full local gate → local QA → **ask Matt about DEV once all of that is green** → DEV (claim
   in conv 80, deploy with the SHA build args, scale up, migrate, reseed, `pnpm e2e --workers=2`, a shorter DEV QA, scale
   down, release the claim).

The spec lists stops 0–6; this plan splits its close-out from the gate, so there are 0–7. Each stop gets its own brief and
ends with a report to the lead. The lead decides whether to clear the builder between stops. Every Playwright, QA, and deploy
run gets its own herdr tab with `tee` and a status split; full runs use `caffeinate -dims` and don't start 23:00–midnight.

## Testing midnight without waiting for it

The API uses the real clock, and `page.clock` changes only the browser. So:
- **ExUnit** covers the rule by passing `now` to `TurnTimes`.
- **Playwright** uses seeded turns with a brew date **two days ago**: one with `started_at` that evening (past midnight,
  live), one with `started_at` today (entered later). Both have two past days, so no typed time is ever in the future,
  whatever hour the run starts. A third, with yesterday's brew date, covers Now.
- **The picker appearing at midnight** on an open page, and On schedule turning from grey to live, use `page.clock` with
  no write.

## Risks

| Risk | Guard |
|---|---|
| The new day rule moves times on ordinary same-day turns | Fixture cases for every key on a same-day turn give today's answer; D66 and D72 ExUnit and Playwright unchanged |
| The API and the screen guess different days | One shared fixture; the screen sends the day it shows, so the person's view always wins |
| Refusing future readings breaks a test or a habit | Grep the specs for typed future times first; 2 minutes' grace; the sentence gives the current time |
| Nil Added at breaks a reader | One helper; grep for every `added_at` and `checked_at`; ExUnit on the Brew Log, batch page, History, and IBU |
| IBU changes on turns already brewed | ExUnit compares IBU before and after on seeded finished turns. The hop stand change touches timers, not IBU |
| ABV math off by a tenth | Integer tenths; the spec's table plus every tenth from 3.0 to 9.0 as a property test |
| A split parent or a partial package saves a listed ABV | Hook only in the full Package branch; ExUnit on Split and Package - Partial |
| Packaging's Undo is refused after an ABV change | As with Set FG today (the row changed since); ExUnit pins the sentence, and un-checking the step still works |
| The screen and need disagree on a removed line | The same key in both; ExUnit compares them for a part, its sibling, and the parent |
| The time row overflows on the tablet or phone | Measured at 800 and 360 px in Playwright, with the longest labels ("Wed 12/30", "On schedule 10:40") |
| Device writes widen | Each new write has its own route and `Authz.Device` entry; `device_route_matrix_test` and parity rows |

## Release

D73 can ship on its own, from a tag on `main`, on Matt's go.
- **Migrations:** four, all additive: `on_schedule`, the ABV columns, the tolerance, and `fermentation_removed_lines`.
- **Rollback:** the previous images run on the new columns. Anything entered in them wouldn't show until D73 is back. The
  pre-release snapshot is the fallback.
- **Prod times saved a day early are not repaired** (spec §8). The lead can list turns whose times run backward, read-only
  and only with Matt's OK, so a brewer can correct them with the day picker.
- **Matt's checks on prod:** a turn on the Brewery tablet shows On schedule and no picker; Settings shows 0.3; Record actual on
  a Canyon Crusher batch shows the right ABV on the batch page and the list.
