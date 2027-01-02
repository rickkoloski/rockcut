# D73: Turn times, listed ABV, and split-part removals — Complete

**Spec:** `docs/current_work/specs/d73_turn_times_listed_abv_spec.md`
**Plan:** `docs/current_work/planning/d73_turn_times_listed_abv_plan.md`
**Branch:** `d73-turn-times-listed-abv` (from `develop` @ `b7f0f33b`, PR #113 merged)
**Status:** **IN PROGRESS.** Stops 0, 1, 1b (test tooling), 2, 3, 4, 5, and 6 built 2026-12-31. Stop 7's local gate and local QA ran overnight; Stops 7b and 7c (the QA gaps), 7d (the recheck's gaps), and 7e (a refused value, and notes changed while they save) built 2027-01-01. The lead's full run and DEV to come.

## Stop 0: carry-ins (spec §3)

Brief: `prompts/d73_builder_brief_stop0.md`. 7110 and 7111 hold on the current code (tests added); 7248 is fixed.

### 7110: two IBU mismatches: **holds** (tests kept, no code change)

ExUnit `production/d73_carry_ins_test.exs`, "7110 (a)" and "7110 (b)". Fixture: 390 lb malt, two boil hops from lot HA1
(12.0 % alpha): 1.5 lb at 60 min and 2.0 lb at 20 min, two turns, 14 bbl, Modified Tinseth. Every hop checked unless the
row says otherwise. Figures are the Brew Log's, as printed (header calc · header actual; each hop's Calc · Act).

| Case (one thing changed) | Header calc · actual | 60 min hop calc · act | 20 min hop calc · act | Which explains the gap |
|---|---|---|---|---|
| As planned: the plan's lot, amount, and minutes, no boil clock | 37.4 · 37.4 | 16.8 · 16.8 | 20.6 · 20.6 | none: equal |
| As planned, with the boil clock recorded (boil start, hops in at 0 and 40, flame out at 60) | 37.4 · 37.4 | 16.8 · 16.8 | 20.6 · 20.6 | none: equal |
| **Minutes:** the 60 min hop in 10 minutes late (boiled 50) | 37.4 · 37.2 | 16.8 · 16.6 | 20.6 · 20.6 | only the late hop's Act; a real cause (D72's actual minutes) |
| **Lot alpha:** the 60 min hop drawn from HA2 (15.0 %) | equal | 21.0 · 21.0 (16.8 × 15/12) | 20.6 · 20.6 | none: calc follows the lot drawn (D72 Stop 6e §1) |
| **Lot alpha:** a spill, 0.5 lb HA1 + 1.0 lb HA2 (QA's turn 1) | equal | ≈19.6 · ≈19.6 (weighted 14.0 %) | 20.6 · 20.6 | none |
| **Amount:** 1.65 lb of the 60 min hop | 37.4 · 39.1 | 16.8 · 18.5 (× 1.1) | 20.6 · 20.6 | only that hop's Act; a real cause (calc is the plan's amount) |

The 2 lb at 20 min reads above the 1.5 lb at 60 because Modified Tinseth counts the time after flame out too; that is the
model, not a fault.

- **(a) "28.6 actual · 29.6 calc"** (D66 DEV QA, A turn 1, before any lot change): no longer reproduces. With every hop in as
  planned, actual equals calc; any gap now has one of two real causes, the amount used or the actual minutes. D66's turn 1
  had a hop spill into lot DQ-HA2 ("Switched to lot DQ-HA2 for 1 lb"), and at D66 the Brew Log's calc was at the recipe's
  expected lots while Act was at the lots drawn. D72 Stop 6e §1 (and gap 32) put the calc on the lots drawn, so a spill
  moves both sides alike (the spill row above).
- **(b) "IBU with every hop in 28.6" assumed HA1 while the check drew HA2:** holds. With turn 2's 60 min hop checked from HA2
  and the 20 min hop not checked: the checked hop's alpha is 15.0 and its IBU is the planned one × 15/12; the unchecked hop
  stays at HA1's 12.0 and its planned IBU; `ibu_projected` (the targets bar's projected IBU) is their sum and `ibu_turn`
  the checked hop's alone (all to 1e-6). `TurnCalc.hop_ibus/4` works on the brewed lines (`brewed_line/3`: the drawn lots'
  weighted alpha on a checked line, the expected lot's on an unchecked one).
- Bittering suggestion and the Bittering tick untouched (Matt, 2026-12-31).

### 7111: salts on an unbrewed batch's page: **holds** (tests added)

- **API:** ExUnit "7111": a planned batch (two turns, not started) whose recipe has gypsum 2 oz mash, 0 lauter, and 1.35 oz
  kettle lists two salt rows in `BatchPage.build/1`'s `recipe`: Mash planned 4 oz, Kettle planned 2.70 oz (summed over the
  turns), `used` nil, both turns unchecked, `brew_day` true; no lauter row (0 oz). `recipe_rows/1`'s `salt_part` rows
  already did it.
- **Page:** `d66-batch-page` "7111: an unbrewed batch lists its mash and kettle salts…": Mash "4 oz", Kettle "2.7 oz", Used
  "—", turn 2 "not checked". `NeedRecipes.recipe` takes optional salts (default none, so every other caller is unchanged).

### 7248: the Readings chart's hover: **fixed** (`58a15814`)

- **Cause of the hover:** `FermChart.pick` compared only the horizontal position, so every dot on one day picked the same
  (first) reading.
- **The tap on touch:** not reproduced. In Chromium's touch emulation (360 × 780, `hasTouch`), a tap on the old chart fired
  pointerdown, touchstart, pointerup, touchend, then the compatibility mousemove, mousedown, mouseup, and click, and the
  tooltip showed (probe run, not kept). The old code depended on those compatibility mouse events and on landing within 28
  px horizontally of a dot; a tap anywhere else, the chart's centre included, showed nothing by design. QA's recheck 3
  report isn't in the repo, so I can't say which device or tap it was. The new code doesn't rely on compatibility events.
- **Fix:**
  - `fermReadings.ts`: `nearestDot` (distance across and up in screen pixels, `CHART_REACH` 28; either of a reading's two
    dots picks it; dots in one place pick the later day and time, then the later reading, every time), `chartTip` (the
    tooltip's lines), `tipPlace` (beside the dot, inside the chart). `ChartPoint` gains `key`, `seq`, `time`, and
    `gravityText` (the gravity as the table shows it).
  - `FermChart.tsx`: pointer events: a mouse moves the pick and leaving closes it; a touch or pen tap (pointerup within 10 px
    of its pointerdown) shows the dot under it or closes the tooltip when no dot is near; a pointerdown anywhere off the
    chart closes it. Scrolling still works (no `touch-action` change: a pan cancels the pointer, so no pick). The picked
    reading's dots get a ring; the tooltip has `data-reading`, and each dot a `<g>` with `ferm-chart-g-<key>` /
    `ferm-chart-t-<key>` (the gravity circle keeps `ferm-chart-point`).
- **What looks different:** hover or tap picks the dot under the pointer, not the day; the picked dot is ringed; the
  tooltip sits beside the dot (below it in the chart's top half, above it in the bottom half), never outside the chart (it
  could overflow on the right at 360 px before); its first line adds the time ("Day 0 · 09:20 · Reading"), its second reads
  gravity · temperature · ABV ("5.0 °P · 68°F · 5.2 % ABV"; was gravity · ABV · temperature), with the gravity as the table
  shows it (as typed in the viewer's unit); a tap elsewhere closes it. Checked by screenshot in light, dark (theme
  `background.paper`, `text.primary`, `divider`; the ring in `text.primary`), and at 360 px.
- **Tests:** vitest `fermReadings.test` "the chart pick (7248)" (6 cases); Playwright `production/d73-ferm-chart.spec.ts`
  (new): 1440, hover each of three same-day readings' gravity and temperature dots (its own time, values, and ring, inside
  the chart; nothing away from the dots); 360 × 780 with touch: tap one, tap another, tap away on the chart, tap off it.
  `impact.ts`: added to the `fermentation-screen` entry's specs. COVERAGE: a D73 section.

### Stop 0 commits

| SHA | Subject |
|---|---|
| `8082561a` | test: D73 7110 IBU checks and 7111 salts on an unbrewed batch page |
| `58a15814` | fix: D73 7248 the Readings chart picks the dot nearest the pointer, and a tap works on touch |
| `d2e74370` | test: D73 7111 an unbrewed batch page lists its salts |
| `c204490d` | test: D73 7248 the chart's hover and tap at 1440 and 360 touch |

## Stop 1: the day rule, the day picker, and On schedule (spec §4.1–4.3)

**Rule (`Production.TurnTimes`; mirrored for the picker by `rockcut-ui/src/lib/turnTimes.ts`).** A typed time is on the
turn's brew date or the day after: the day closest to the step before, a tie to the brew date, never a day that puts it in
the future (2 minutes' grace). With no step before: from Start when Start was on the brew date, else the brew date. A
picked day wins. Added at measures from the start of the line's stage, else the step before that. Both sides run
`rockcut_api/test/fixtures/turn_times.json`.

- **Clock changes:** a time that happens twice (November) is the first one; a time that doesn't happen (March, 02:30) is
  the moment the clocks jump (03:00). Both are what the API did before D73.
- **Old bounds gone:** Added at may be before Start; readings more than 2 minutes in the future are refused now too.
- **Refusals:** "Pick one of this turn's two days: Thu 1/7 or Fri 1/8."; "Boil can't be in the future. It's 10:41 now.";
  "Today is Sat 1/9, and this turn's times are on Thu 1/7 or Fri 1/8. Type the time instead."

**On schedule.** Migration `20261231120000` (`brew_turn_readings.on_schedule`, default false, reversible). The planned time
of each row is in the turn's payload (`planned_times`); the screen sends back the one it showed, and a different one is a
409 `stale_schedule` with the new time (the row says why, the button takes it, nothing saves by itself). Not saved before
it's due. An edit, Now, or a clear takes the mark off.

**The hop stand's minutes.** `TurnCalc.clock/3` used the whirlpool's whirl and rest on a hop stand recipe, while the Brew Log
prints the hop stand's. Confirmed on the code before D73 with settings that differ (whirlpool 15 / 20, hop stand 25 / 35):
the sheet 25 / 35, the timers 15 / 20. Now both 25 / 35. IBU before and after: boil 18.2447, whirlpool 7.8683, hop stand
5.3143 (the same). With the default settings (all 20) nothing changes. `d73_hop_stand_clock_test`.

**Screen.** `TimeControls.tsx` (field, day buttons, Now, On schedule), `useDayPick.ts`, day buttons under Added at (`LineRow`'s
optional `day`) and in the Change dialog with Now (the Fermentation screen's dialog has neither). The picker shows once
today is later than the brew date, by the screen's running clock. A finished turn under Edit ticks too. The day is named in
the stages' summaries, the lines, History, the Turn log, and the batch Log when it isn't the brew date; the Brew Log prints
"+1".

- **What looks different on a same-day turn:** On schedule only.
- **Also fixed here:** a reading saved with the focus in its field could keep its row pinned against the live refresh until
  the focus moved; and Now pressed with an unsaved time typed could send two
  saves, the second refused (both found by reading the code, not reproduced).
- **Existing tests changed:** `d72_added_at_test` (the before-Start and 24-hour bounds are gone; the two days instead);
  `d66_readings_test`, `d66_batch_page_test`, and Playwright `d66-batch-page` typed 06:30 or 07:15 on today's turn, which is
  in the future early in the morning (now 00:00); `d73_carry_ins_test` sets the brew date with its start time.
- **Playwright:** `production/d73-turn-times.spec.ts` (10 tests). Turns that save a typed time have a brew date two days ago
  (Start's own `brew_date`); `started_at` is left as it is (today), which the rule ignores on a later day.

### Stop 1 commits

| SHA | Subject |
|---|---|
| `bb02f946` | feat: D73 turn times on two days, On schedule, and the hop stand's timer minutes (API) |
| `2dc2dc78` | feat: D73 the turn's day picker, On schedule, and the day in its texts (UI) |
| `363c3d0e` | test: D73 turn times at 1440, 800, and 360, with impact and COVERAGE rows |
| `48a62950` | fix: D73 name the reading's kind check a data rule for the authz boundary |
| `a1f03221` | test: D73 impact follows turnTimes.ts by its imports |
| `e775a8b9` | test: D73 mash-in at a time that has come at any hour; History by its row's name |

## Stop 1b: narrower `--changed` runs (test tooling)

Brief: `prompts/d73_builder_brief_stop1b.md`. No app code. How it works now is in `rockcut-ui/tests/RUNNING.md`.

- **Base** (`scripts/e2e-base.mjs`): the last passed run, else the merge base with `origin/develop`; `--from-develop`,
  `--mark-passed "<reason>"`. A run that needed `pwa-update` and skipped it isn't recorded.
- **Shared UI files** (`trail` in `scripts/e2e-select.mjs`): followed by who imports them, at most 3 areas
  (`MAX_TRAIL_AREAS`, with the counts behind it in `impact.ts`).
- **Brew day and fermentation** (`BREW_DAY_CODE`): split from `PRODUCTION_CODE`. Kept in production, because the schedule
  reads or writes them: `brew_turn.ex`, `brew_turns.ex`, `batch.ex`, `batches`, `batch_copy`, `batch_recipe`,
  `planned_pitch`, `steps`, `task_link`, `undo`, `flags`, `schedule`, and `fermentation/{link,links}.ex`.
- **Migrations** (`scripts/e2e-migration.mjs`): only-adds runs its tables' entries; anything else is full.
- **Tests:** 56 Vitest cases in `scripts/e2e-*.test.mjs`. `e2e-select.mjs` moved to `NO_TESTS`; `e2e.mjs` stays `SHARED`.
- **Leftover water salt:** `d66-batch-page`'s 7111 test (added in Stop 0) put its salt on a recipe's only version, which can't be
  deleted, so the salt couldn't be either. `NeedRecipes.recipe` now puts salts on a 1.1 that its clean-up deletes.

### Replay: past failures against the new rules

D69, D72, and D74 runs that failed on a real bug, or on a test the change broke. "Alone" is the causing commit or file by
itself, the harder case: most of these runs' whole ranges are still full.

| Run | Failing spec | Change | Picked or missed |
|---|---|---|---|
| D72 12-22 00:54 `b578e575` | `recipes/brew-log:54` | one pitch weight (`5445b3df`) | **Picked:** the range is full (`release.ex`); alone 1,176 |
| D72 12-22 13:28 `a28d6a44` | `d47-qa-fixes:32` (M1) | the planned pitch source in the Gantt's dialog (`3b017fa7`) | **Picked:** the range is full; alone 1,176 |
| D69 12-25 08:37 `5efc6d8d` | `steps:98` (P34; a miss then) | the Crash reminder (`33c45a14`..`7aea033c`) | **Picked:** full (`authz.ex`); `checks.ex`, `readings.ex`, and `steps.ex` alone each pick it |
| D69 12-25 18:50 `b10d5f76` | `steps` P25, `d47-qa-fixes` minor 9 and M1 | new sample data (`6ab720de`) | **Picked:** seeds are always full |
| D69 12-25 11:27 `a0355058` | `recipes/stop7:698` | water salts D72's specs had left behind, not the change under test | **Picked** by that range (full). A leaking spec's own change selects only itself, before and now. The guard is the runner's leftover count |
| D74 12-30 13:15 `a37f2530` | `d48-toolbar:62` (P119) | an old race in saving board settings; the run's app change was a recipe line's name box (`a1f57672`) | **Picked** by that range (full: the harness changed). **Missed** by the app commit alone (163), before and now. No entry added: nothing links the two, so only a full run finds it |
| D69 DEV 12-26 11:37 `e6989929` | `d56-gantt:118` | none: the test measured an option that DEV's longer list had scrolled out of view | **Picked:** DEV gates are full. A fermentation-only change wouldn't pick it; it needed DEV's data |

Left out, since no selection rule applies: races under load (`d63-fix-1:70`, X2, P123, S74, S104, multi-assignee,
`d64-local-qa` gap 25, `d64-scenarios`, `d68-stop-0`, `d66-brew-turn:305`, D74's four on 12-29), slow DEV loads, sample data
loaded a day early, year-end dates (`timeoff/dev-fixes:214`), the Mac asleep (12-28 14:03), and `events_manager:18` (12-24, a
one-off timeout whose cause isn't recorded).

### What real commits select, before and after

Counted on today's 1,451 tests, `@smoke` included.

| Commit | Change | Before | After |
|---|---|---|---|
| `26e4da19` D72 | 48 px touch targets (`touchTheme.ts`) | 1,451 (full) | 1,451 (full, on purpose) |
| `d6cb0caf` D72 | a reading shown as typed (`gravity.ts`) | 1,451 (full) | 545 |
| `f45a2920` D72 | migration: one new column | 1,451 (full) | 320 |
| `8a96c581` D72 | a test only | 48 | 48 |
| `929833b5` D69 | the overdue Not ready flag (`flags`) | 1,060 | 1,060 |
| `9923431a` D69 | the OG ledger note on a phone | 1,149 | 320 |
| `0c40b138` D69 | the batch page's Summary | 1,451 (full) | 1,110 |
| `3b9c6a15` D69 | the chart's axis | 1,149 | 337 |
| `4ed3ac09` D74 | Back after a delete (`useApiMutation`) | 1,451 (full) | 1,451 (full) |
| `de24497f` D74 | the Scheduler's week in the address (`datetime.ts`) | 1,451 (full) | 1,451 (full) |
| `e7586f1a` D74 | used-up lots | 1,451 (full) | 1,056 |
| `a1f57672` D74 | a recipe line's name box | 163 | 163 |
| `445444c2` D74 | board settings saves (`useAuth`) | 1,451 (full) | 1,451 (full) |
| `58a15814` D73 | the chart's hover | 1,149 | 337 |
| `2dc2dc78` D73 | Stop 1's UI | 1,451 (full) | 1,110 |
| `bb02f946` D73 | Stop 1's API | 1,451 (full) | 466 |

All of Stop 1 (`b95556ef..e775a8b9`) selects 1,164; it was full. One file keeps it wide: `lib/brewDay.ts`, with 32 importers
across the turn, the Gantt, and the boards. `turnTimes.ts` or `TurnScreen.tsx` alone selects 350.

### Full on purpose

- The app shell, sign-in, the API client, theme, navigation, the shared dialogs, seeds, `authz`, `e2e.mjs`, and the device
  theme (`touchTheme.ts`).
- Files with no entry: `rockcut.history_load.ex`, `number_text.ex`, `repo/health.ex`, `batch_recipe_controller.ex`,
  `read_timing_reply.ex`.

### Stop 1b commits

| SHA | Subject |
|---|---|
| `b403dea6` | test: D73 the batch page's salt test leaves no water salt behind |
| `38fcd2dd` | test: D73 Stop 1b narrower --changed runs |
| (next) | docs: D73 Stop 1b record, RUNNING.md, and the workflow; the golden scripts need no tests |

## Stop 2: entered later (spec §4.4)

**Rule.** A turn is entered later when Start's Colorado day is after its brew date (`TurnTimes.entered_later?/1`). No
migration, and no saved row changes.

- **No Added at saves none.** `TurnTimes.added_at/2` is the one answer to when a line went in: the time saved, else when it
  was checked, else (entered later) nothing. The payload, IBU, corrections, and History read it. With no time, a boil hop's
  IBU uses the recipe's minutes and First Wort the boil's length. `Fermentation.Check` is unchanged.
- **Planned time.** Each unchecked boil and flame out line carries `planned_added_at` (`TurnTimes.planned_added_at/5`), null
  when there is none, it's still ahead, or it's on neither of the turn's days.
- **Corrections.** The amount or lot alone keeps no time; a typed time sets it ("added at: no time → 10:20"). An event from
  before Added at still names none. A saved time can't be cleared.
- **A day with no time** is refused by the API on every turn ("Added at has a day but no time. Enter the time too."). On the
  screen Check waits: "Enter the time, or press the day again to clear it." Only a pressed day counts.
- **The seed's** `heal_added_at` leaves these turns alone.

**Screen.** A pill "Entered later: no timers" replaces both timer boxes and the bell; "Brew date … · entered …" is under the
title (its own line on the phone, where it was cut off beside Back and the menu). No countdowns, alarm, or wake lock; the
clock still ticks. `CheckOffDialog.tsx` asks for boil and flame out lines, starting from the turn as last read when it
opens; it waits for a Boil or Flame out time still being saved. Rules and words are in `addedAt.ts`, state in
`useAddedAt.ts` (rows, salts, both dialogs).

- **Wording added:** Boil has a time but the line has no planned one (no minutes, or still ahead): "It has no planned time."
  in place of "Boil has no time yet."
- **What looks different on a turn not entered later:** only a pressed day with no time.
- **IBU before and after:** `d73_seeds_test` compares every seeded finished turn's hops with the rule before D73, with and
  without Added at: the same. The local dev DB's 6 finished turns (12 hops): the same, though none used a clock time.
- **The pitch (not changed):** a turn's pitch has a day and no time. The screen sends no day, so it gets the brew date, and
  its stock or brink draw is dated on it. `later_test` "a pitch gets the brew date and no time".
- **Existing tests changed:** `d73-turn-times.spec.ts`'s turns are started today with a brew date two days ago, so they're
  entered later now: the past-midnight hop goes through the dialog; the tablet and phone measure the grain line's Added at;
  the timers test reads its turn with `entered_later` false. `lineText.test`: a null `added_time` means no time.
  `d72_seeds_test`: one case added. `d73_turn_times_api_test`: a comment.
- **Not covered in Playwright:** a flame out line (a hop can't be one; ExUnit and vitest have it), and the wake lock and
  alarm themselves (the bell and boxes are checked gone).

### Stop 2 commits

| SHA | Subject |
|---|---|
| `c2d8a5a6` | test: D73 --changed: a shared UI file whose types or comments alone changed needs no tests |
| `be1fde0b` | feat: D73 entered later: a check with no Added at saves none, and each line's planned time (API) |
| `6e17ecea` | feat: D73 entered later: no timers, the Check off dialog, and a day with no time (UI) |
| `d9f78a21` | test: D73 entered later at three widths, and the turn-times spec on turns entered later |
| (next) | docs: D73 Stop 2 record |

## Stop 3: ABV data, rules, setting, and packaging (spec §5, API)

Brief: `prompts/d73_builder_brief_stop3.md`. No UI.

**Migrations.** `20261231130000` (12 nullable columns on `batches`) and `20261231130001` (`listed_abv_tolerance`, not null, 0.3).
Tried up, down, and up on a copy of the dev DB: the same row counts, and the same schema after rolling back. Dev DB migrated
at 15:04; its backup is `/tmp/claude-501/rockcut_api_dev-before-d73-stop3-20261231-150431.db`.

**Rules (`Fermentation.Abv`).** One module for the list, the Fermentation screen, and the batch page, on whole tenths.
`listed/4` takes `split_parent: true` for a split's parent. A number saved at packaging doesn't count on a batch that is open
again.

**Writes.** `PUT /api/production/batches/:id/fermentation/recorded_abv` (`abv`, `note`, or `use_calculated: true`) and
`…/listed_abv` (`abv`, `note`, or `use_suggested: true`), each with `lock_version`. They sit beside Set FG's route, so the path
has `/production`, which the brief's doesn't. Both answer `{batch_id, abv}`, the screen's `abv` block.

- The same save again writes nothing, whatever version it sends. The same listed number against a changed actual is a real
  change: it accepts the new actual ("Kept listed ABV 5.0 % (actual 5.6 %)").
- "Use the suggested" on a packaged batch is an `abv_listed` event under the person's name, with source `packaged`, so
  un-checking Package clears it.
- Un-checking Package is an `abv_listed_cleared` event ("… no longer packaged").

**Packaging.** Only the check-off that makes the batch `completed` saves the number: a second full Package doesn't, and
neither does setting the status to Completed in Edit Batch (that batch lists "Not set").

**Split (Matt, 2026-12-31; spec §5.1).** Each part starts with a copy of the parent's recorded ABV: the number, note, when,
who, and device. A calculated ABV and the listed ABV aren't copied. (Set FG's columns still aren't copied at Split.)

- Each copy is its own: changing or clearing one touches neither the other part nor the parent. The parent keeps its
  numbers, lists nothing, and refuses both writes while it's split.
- Each part gets an `abv_carried_over` event, a sixth kind, under the person who split it: "Actual ABV 4.2 % carried over
  from the batch at the split · Blended". With no recorded ABV on the parent there is no copy and no event.
- Undo split deletes the parts' numbers and drops the carried-over events; the parent's numbers count again. A change made
  by hand on a part still joins the parent's Log, as every part event does. The schedule's Undo of a split removes both, and
  is refused once a part's ABV changed.

**Payload.** The screen's `abv`: `lock_version`, `target`, `tolerance`, `can` (`record`, `list`), `actual` (`value`, `source`,
`calculated`, `recorded` with the note, who, when, and device, `history`), and `listed` (`value`, `source`, `suggested`, `flag`,
`text`, `accepted`, `saved`, `history`). The list and the Summary add `abv_source` and `listed_abv` with its `_text` and `_flag`
(the Summary also `_source` and `_accepted`).

- An old batch with a typed ABV, no FG, and readings: the Targets and the Summary show the latest reading's (as the brief
  says), while the list and the `abv` block show the typed one.
- A typed ABV with two decimals ending in 5 can show 0.1 higher in the list than before (5.35: 5.3 → 5.4), because it now
  rounds half up. Set FG's ABV always has one decimal, so it doesn't change.

**Reads wrongly on today's screens until Stop 4,** once an ABV is recorded (which no screen can do yet):

- With no FG, the recorded ABV is marked "on latest" in the Targets' This batch row and the Summary.
- With an FG whose ABV has moved since, "now 7.5 %" / "ABV now 7.5 %" shows beside the recorded one. It's about the calculated
  ABV.
- The FG box and the batch page's Fermentation section show the calculated ABV with no label, beside a different actual.
- Nothing says the ABV is recorded, on any of them or on the list.

**Existing tests changed:** `d69_list_values_test` (four queries, was two: the parents of splits, and the tolerance; still the
same for any number of batches), `d69_batch_page_test` (`abv.ex` joins the files that may name `actual_abv`),
`d63_brewery_settings_test`, `fermentation_test` (parity), and `device_route_matrix_test` (new rows).

**Not covered:** Set FG doesn't change `lock_version`, so an override typed while someone else changes the FG is saved, and
counts as accepted, against an actual the person didn't see. Set FG was to stay as it is.

**No `pnpm e2e --changed` in this stop,** as the brief says: `authz.ex` and `router.ex` make it the full suite. One full run
after Stop 4 covers both stops, and is the midway run of the narrow-runs trial.

### Stop 3 commits

| SHA | Subject |
|---|---|
| `4b2448b0` | feat: D73 actual and listed ABV: rules, writes, packaging, and the tolerance (API) |
| `56f38a17` | test: D73 ABV rules, writes, packaging, and permissions, with impact rows |
| `02b6bdad` | docs: D73 Stop 3 record |
| `66ec5133` | feat: D73 a split's parts start with the batch's recorded ABV (API) |
| `faabdca5` | docs: D73 the split rule in the spec and the record |

## Stop 4: ABV screens (spec §5.3–5.4)

Built 2026-12-31.

**API.** A listed ABV is checked against the actual the person saw, so one typed against an actual that has since moved is
refused. The screens show one actual everywhere, with its source. The API also sends the accepted listing's sentence.

**Screens.** The ABV box on the Fermentation screen with its two dialogs (record the actual, list an ABV); the Targets, the FG
box, the batch page's Summary and Fermentation section, the Batches list (Actual ABV, and Listed ABV with a warning icon when
it's flagged), and the listed ABV tolerance in Brewery settings. This ends Stop 3's "Reads wrongly on today's screens".

**A finished turn entered later** shows its brew date and the day it was entered in the header; the separate "entered" line
goes once the turn is finished.

**The time field with a 12-hour clock.** "11:50 PM" was cut off. The value needs 106 px and the field had 92, at every width,
not only at 360 px. `develop` has the same width, so it's older than D73. Fixed by width alone (136 px, 124 on a phone).

**Beyond the brief:** "Clear the listed ABV" on an open batch that has an override and no actual; a gap between the settings
groups and the Ready to use card; the turn header's buttons no longer shrink.

**Differs from the mocks:** buttons are uppercase (the app's theme); History shows only when there is some, and wraps under the
two buttons at 350 px; the box and dialogs say "5.0%" as the mocks do, while the older screens keep "5.0 %"; the Summary shows
the whole flag sentence, which the mock shortened.

**Existing tests changed:** `d73-entered-later` (the finished turn's new header), `d69-batch-page` (the "Actual ABV" label and
the list's column headers), `d63-stop-3` (the new setting and its heading), and Vitest `batchFerm`, `batchListValues`,
`fermTargets`, `fermReadings`, `turnTimes`, and `d63Stop3` (the new labels, values, and setting).

**Open for the lead:** the flag's `warning.dark` text on white is about 3.8:1 in light mode (the spec's color), under 4.5:1;
and the settings page's note still says "Used by recipes.", which the tolerance isn't.

### Stop 4 commits

| SHA | Subject |
|---|---|
| `6bf206c7` | feat: D73 a listed ABV checks the actual the person saw; one actual on every screen (API) |
| `9b920283` | fix: D73 a turn's time field fits a 12-hour clock ("11:50 PM" was cut off) |
| `7a0504cb` | feat: D73 a finished turn entered later shows its brew date and the day it was entered |
| `e4ff6d02` | feat: D73 the ABV box, its two dialogs, and the listed ABV on the batch page, the Batches list, and Settings |
| `3c1ce6b7` | test: D73 the ABV screens and the listed ABV tolerance |
| `29a98905` | fix: D73 a gap between the settings groups and Ready to use |
| `f76cd18d` | docs: D73 Stop 4 record |

### Stop 4b: three fixes after the lead's review

Built 2026-12-31.

- **The ABV box under the FG box on the desktop** (Matt's decision, 2026-12-31; spec §5.3 changed to match): one 350 px column
  to the right of the chart. At 1440 px the spec checks that the ABV box is under the FG box, that both have the same width,
  and that the chart is at least 700 px wide. Tablet and phone are as they were.
- **A split's parent said "Packaged."** once its Split step was checked off, because `packagedText` went by the status
  `completed`. Confirmed by the split test before the fix. `isPackaged` (completed, with no parts) now decides it, for the box
  and for the listed dialog's `packaged` prop (the prop did no harm: a parent has no Change listed… button and no suggestion).
  The Batches list was right already: the API sends a parent no "Not set". The test checks that too, and that a packaged part
  still says "Packaged".
- **The settings note:** "Used by recipes and listed ABV." (`d63-stop-3` and `recipes/carry-ins` changed to match).
- The flag's `warning.dark` stays (the lead: it's the spec's color).

**The narrow run** (`pnpm e2e --changed`, the lead's go-ahead after a dry run of 434 tests): 427 passed, 4 failed, 3 skipped.
The four are `d66-readings.spec.ts:150`, `:201`, and `:226`, and `d66-yeast.spec.ts:160`. Each stopped at Start turn, on a 5 s wait.
Rerun once, both files whole: 11 of 11 passed.

- **Cause: a slow API for about three minutes (17:52 to 17:55), not a wrong answer.** Start turn and the batch's recipe took 3 to
  6 s in the browser, and all answered 200. Two tests were waiting for "Brewing" with the turn already in the Turn log, and two
  for the Start dialog's number.
- The API's request timing, against the same tests in the 16:26 full run: a start ran 13 queries both times, but its median went
  from 11 to 132 ms. The wait for the one database connection went from 5.2 to 18.7 s in all, with fewer requests. By 17:57 the
  times were back to the full run's, with more rows in the database, so it isn't the rows left behind.
- **What slowed the Mac then isn't known.** Stop 4b changed no API file, and the turn screen imports none of the files it changed.

| SHA | Subject |
|---|---|
| `adcbec00` | docs: D73 the ABV box goes under the FG box on the desktop (Matt's decision) |
| `99ea1161` | fix: D73 the settings note says "Used by recipes and listed ABV." |
| `70cb4e92` | fix: D73 the ABV box sits under the FG box on the desktop, and a split's parent never says "Packaged" |
| `d00cf7a9` | docs: D73 Stop 4b record |
| (next) | docs: D73 Stop 4b's narrow run |

## Stop 5: removal on a split part (spec §6)

Built 2026-12-31.

**What changed.** On a split's part, ⋮ → Remove from this part takes an unchecked dry hop or fermenter line off that part only.
On an unsplit batch Remove skips the line in the batch's own recipe, as before. Either way the line stays in its day stage,
struck through, with who, when, and **Undo**, until the batch or part is packaged or dumped.

**Table** `fermentation_removed_lines` (`20261231140000`): one row per batch and line, keyed as `fermentation_checks` keys it,
with the step the removal checked off and, on an unsplit batch, the copy lines it skipped. Additive, nothing filled in. Tried up,
down, and up on a copy of the dev DB: the same row counts, and the same schema after rolling back. Dev DB migrated at 20:46; its
backup is `/tmp/claude-501/rockcut_api_dev-before-d73-stop5-20261231-204631.db`.

**Each reader, checked for a part, its sibling, and the parent** (`d73_removed_lines_test`):

| Reader | A part's removed line |
|---|---|
| `Lines`, `Need`, `NeedInput` | Gone from both, and their open lines and amounts agree. One more query when a batch is split, however many there are |
| The Gantt step's lines, Check all as planned, the move prompt | Leave it out |
| Short, Not ready to use (the Gantt's flags and the board's cards) | Gone for that part; back after Undo |
| To order | Planned need drops by the part's amount |
| The batch page's Recipe, Need, and Fermentation sections | Need and Fermentation leave it out. The parent's Recipe keeps the recipe's planned amount, and sums what the parts used |
| The OG / eOG ledger, `stay_checked` | Unchanged: they read checks, and a checked line can't be removed |
| `Links` | A removal stays when its step moves, and the removed line shows on the step's new day |

An addition made later with the same item, day, and kind is its own line: it shows and counts.

**Undo.** One transaction. It opens the step again only if the removal checked it off and it is still checked. A second Undo
changes nothing. It is refused when the same line was added again since and that one is checked.

**Lines removed before D73 have no row, so they have no Undo.** They can still be put back in the batch recipe editor.

**Lead's decisions, 2026-12-31:**

- **A line only some turns use is refused:** "Only some turns use Mosaic T90 Pellet, so it can't be removed from the whole batch."
  Before, Remove changed nothing and still said "Removed" in the banner and the Log. The same when a hop is on the whole batch
  with more on one turn, since part of it would stay. The sentence gives no way out because no screen has one: the batch recipe
  editor skips for the whole batch only, and the turn screen shows these lines as text. No screen can make such a line either.
- **A line put back onto a step that another line's check has since checked off** stays open on a checked-off step. It shows,
  counts as need, and can be checked (tested).

**Also fixed:** cancelling the staff code dialog on Remove no longer says "Removed …"; Remove and Undo refresh the Gantt and the
batch page.

**Backlog candidate (not fixed): removing one turn's swapped hop takes the recipe's hop off the other turns.** Older than D73.
Only the API can set it up:

1. An unsplit batch of two turns, brewed, with a Citra dry hop on day 7 (2 lb a turn), not checked.
2. `GET /api/production/batches/:id/recipe` for the Citra line's id and the batch's `lock_version`.
3. `PATCH /api/batches/:id/recipe/lines/:line_id` with `{ "scope": "turn", "turn": 1, "ingredient_id": <Mosaic>, "form": "T90
   Pellet", "lock_version": … }` (and `"of": "version"` if the batch has no recipe of its own yet). The Fermentation screen now
   shows Mosaic 2 lb and Citra 2 lb.
4. Remove Mosaic (⋮, or `DELETE /api/production/batches/:id/fermentation/lines/:key`).

Result: Citra goes too, and only Mosaic is listed as removed. Undo brings both back. The cause: both are one copy line, and
Remove skips that line for the whole batch. Confirmed in a throwaway ExUnit test through the same functions, not over HTTP.

**Existing tests changed:** `authz_parity/fermentation_test` and `device_route_matrix_test` (the new route), `d69_seeds_test` (the
cleanup takes the new rows), and `abv.ts` (`recipes` is no longer private, so the new spec can share it). `fermStages.test` only
gained tests.

**Not run: `pnpm e2e --changed`.** The new route, and Stop 6's sample data, force the full suite; the local gate runs it after Stop 6.

**Screenshots:** `/tmp/claude-501/d73-stop5-shots/` (`removed-desktop.png`, `removed-tablet.png`, `removed-phone.png`,
`removed-dark.png`). The header in mid-page is the sticky one, in a full-page picture.

### Stop 5 commits

| SHA | Subject |
|---|---|
| `9403f918` | fix: D73 Remove from this batch works on a split part, with Undo (API) |
| `515f5c89` | test: D73 removed lines and their Undo (ExUnit) |
| `79d148f8` | fix: D73 a removed line stays on the Fermentation screen, struck through, with Undo |
| `06f1bd6d` | fix: D73 Remove refuses a line only some turns use |
| `c91305e5` | test: D73 the refusal, and a line put back onto a step that stays checked off |
| `54e23b01` | test: D73 Remove from this part and its Undo (Playwright) |
| (next) | docs: D73 Stop 5 record |

## Stop 6: reseed and close-out

Brief: `prompts/d73_builder_brief_stop6.md`. No app code changed.

### The new sample batches

Stage `scenario_d73` (`seeds/synthetic_d73.ex`), after the fermenting batches. Numbers and days are for a setup on 2026-12-31; a
number is the next free one. Open each as `brewer1`; the Taproom's people are refused. `breweryDevice` opens them too (a staff code
to change anything). Edit the tolerance as `breweryMgr`.

| Brief's row | Batch | Tank | Where to look |
|---|---|---|---|
| 1 and 3 | [SEED] Ridge Pale #50, brewed 12/16 | FV13 | Turn 1: started 20:10, Flame out and the 10 min hop the next day, "+1" on the Brew Log. Fermentation: 5.2 against a 5.0 target, listed 5.0, no flag |
| 2 and 4 | [SEED] Ridge Pale #51, brewed 12/16, entered 12/18 | FV14 | Turn 1: "entered"; the 60 min hop has its planned time, the 10 min hop has none. Fermentation: 5.5, listed 5.2, flagged |
| 5 | [SEED] Canyon Blend #49 | FV15 | 7.4 calculated, 4.2 recorded with a note |
| 6 | [SEED] Cellar Pale #48, packaged 20 days ago | FV13 then; open it from Brewery → Batches | Listed 5.2 at packaging, changed to 5.3 by `brewer2`; both in History |
| 7 | [SEED] Cellar Pale #47, packaged 21 days ago | FV14 then; from Brewery → Batches | "Not set" |
| 8 | [SEED] Ridge Pale #52, split yesterday into #52.1 and #52.2 | FV16 and FV17 | #52.1: Mosaic struck through with Undo; #52.2 still has it, and its need. Both still have the Magnum |

**Written directly, since no function takes a past time:** a turn's start and finish, the entry times of readings, checks, History,
removals, FG, and ABV, the steps checked off on their day, and the packaging of #47 (packaging now would save a listed ABV).

**Kept out of the way:** own tanks (FV13–FV17), own lots, used up by the two turns, nothing on the Brewery's task list, and nothing
due today. The split batch's open dry hops add 3 lb of need to the samples' hops.

### Five new tank rows, and five Gantt tests: **settled**

The five rows make the Production chart taller than the 1400 px window many Gantt specs use. Before, the seed plus a test's own
three tanks fit; now the chart is 206 px too tall and scrolls.

| Test | 4 workers | 1 worker |
|---|---|---|
| `batches:305` (P32, P33) | failed | **failed** |
| `batches:110` (P22), `d47-qa-fixes:139` (minor 3), `d47-qa-fixes:165` (drag hint) | failed | passed |
| `d49-clean-not-sanitized:214` (P129) | failed | not run |

- **P32's cause is known, and it's an app fault older than D73** (D73 doesn't touch `pages/production`): a bar dragged to the bottom edge
  makes the grid's content taller, so the grid scrolls past its real end (`scrollTop` 364, real limit 206). It jumps back when the
  pointer leaves the edge, and the drop lands two rows too high. Measured frame by frame in a throwaway spec, since deleted.
- **The other four are likely the same extra height** (each uses a row at the bottom), but that isn't proven.
- **Fewer rows can't fix it.** Rows 3, 4, and 8 need four tanks at once, and only FV6 is free; there was room for one more row at most.

**Matt's decision, 2026-12-31:** the scrolling bug is fixed in D76 (task 7348), not in D73. The three specs get a taller window:
1400 → 1800 px in `batches`, `d47-qa-fixes`, and `d49-clean-not-sanitized` (`3bdc6b3d`), each with a comment naming 7348. All five
tests pass with 4 workers (the 22:58 run), which also bears out the extra height as the other four's cause.

### Cleanup, and batch 4127

- Setup and the `[TEST-TEMP]` cleanup take the removed lines, the ABV events, and the On schedule readings with their batch, and put the
  tolerance back to 0.3 (`reset_abv_tolerance/0`).
- **4127 isn't D73's.** `ingredients/d64-local-qa.spec.ts:127` ("gap 5: a count since…") made it in the 16:26 full run. It stays on
  purpose: its pitch was counted afterwards, so it can't be taken back, and the spec leaves it for the next setup. It wasn't deleted by
  hand; this stop's reload removed it, as setup does every `[TEST-TEMP]` row. The backup still has it.
- **Backup before the reload:** `/tmp/claude-501/rockcut_api_dev-before-d73-stop6-20261231-221753.db`. The API stayed up.

### Existing tests changed

| Test | Change | Why |
|---|---|---|
| `synthetic_test` | Tanks 16 → 21 | FV13–FV17 |
| `synthetic_test` | The sample recipes' list reads `[SEED] Sample…` only | "[SEED] Ridge Pale" is a recipe too |
| `synthetic_test` | "Brewed batches stay without one" leaves out Ridge Pale | Its batches have a recipe |
| `d67_setup_stages_test` | The stage list has `:scenario_d73` | The new stage |
| `batches`, `d47-qa-fixes`, `d49-clean-not-sanitized` (Playwright) | Window 1400 → 1800 px | The five new tank rows (Matt's decision, above) |
| `d73_seeds_test` | Rewritten: 13 tests | The brief |
| `d73_abv_writes_test` | One test added | §11's "enter 4.8" on a batch packaged with none |

The two `synthetic_test` filters are more than a count or a name; the lead accepted them.

### Close-out

- **`impact.ts`:** no change needed. Every D73 file maps to an entry, a trail, or `SHARED`; its self-check is empty.
- **COVERAGE.md:** the §11 scenarios with no row have one now.
- **§11 with no automated test, for local QA by hand:** the recipe editor is unchanged when the tolerance changes (none at all), and
  "Not set" on a batch packaged before D73, on screen (ExUnit and vitest only).

### Stop 6 commits

| SHA | Subject |
|---|---|
| `0253846a` | feat: D73 sample data: turns past midnight and entered later, listed ABV, and a removal on a split part |
| `98d205bc` | test: D73 a typed listed ABV on a batch packaged with none, and the Stop 6 coverage rows |
| `2cedcf44` | docs: D73 Stop 6 record |
| `3bdc6b3d` | test: D73 a taller window for three Gantt specs, so the chart fits the new tanks (7348) |
| (next) | docs: D73 Stop 6, the Gantt tests settled |

## Stop 7: the gate

### The local gate (overnight, 2026-12-31 to 2027-01-01)

Everything passed but two things: 4 Playwright tests, which passed alone, and the selector log, which is out of date. No app code
changed.

| Failed in the full run | Cause | Alone |
|---|---|---|
| `d72-shell.spec.ts:529`, and `:561` (boil running, after flame out) | **The time of day.** They ran at 00:17, on turns started that minute, and sent a boil time of 70 or 20 minutes ago (23:07, 23:57). Those times were yesterday, before the turn's brew date, so the day rule read them as today and refused them: "Boil can't be in the future. It's 00:17 now." That is what §4.1 and L2 ask for. Before D73 a future reading was accepted, so they passed at any hour. They fail from 00:00 to 01:10 | passed at 01:12 |
| `gantt-outages.spec.ts:72` (P7) | **The window's height, very likely** (as in Stop 6). Its window is 1400 px, and it clicked its tank's row at y = 1398, where the row ran past the window's bottom edge, so no menu opened. Other workers' tanks make the chart taller. This file wasn't one of the three that got the taller window | passed |

**To do, both in test files (not done overnight):**

- `d72-shell`: times that don't cross midnight, or a start time of 01:15 or later for full runs.
- `gantt-outages`: the 1800 px window.
- **The selector log is stale** (`node scripts/selector-log.mjs`): 9 selectors in `d73-abv-tolerance` and `d73-abv` need their reasons.

### Local QA

2027-01-01, 01:16 to 02:34, on `49eff3c8`'s app code: **pass with gaps.** All 14 scenarios ran. Report: `d73_local_qa_report.md` (gap numbers start
at 2); brief: `prompts/d73_local_qa_brief.md`; screenshots: `~/src/rockcut-d73-qa/results/`. Findings only: no app code changed overnight
(Matt, 2026-12-31). Both by-hand checks passed: the recipe editor is unchanged by the tolerance, and #47 says "Not set".

The lead checked gaps 2, 4, 7, 8, 10, and 11 against the code, not by repeating them. Nothing is fixed yet; what to fix is Matt's call.

| Gap | QA's size | What the code shows | New in D73? |
|---|---|---|---|
| 2: retyping a saved time drops the picked day | must-fix | True: after a reload the typed time is guessed again (`useDayPick`). The picker shows the new day before the save. It needs a guess that was wrong the first time, so a gap of about 12 hours or no step before | yes |
| 4: clearing Added at in the Correct dialog looks saved | must-fix | True: an empty time is left out of the request (`addedBody`), and the dialog closes. Stop 2 settled that a saved time can't be cleared, but nothing says so | older; it matters more now that "no time" is a real answer |
| 7: a refused time shows its reason only at the top of the page | must-fix | True: `TurnScreen`'s banner. The stored time is right | older |
| 10: a dialog closed while it saves hides a failure | must-fix | True: the dialogs close on Escape, Back, or Cancel while saving | the ABV and Check off dialogs are new; Correct is older |
| 6: Fermentation shows an old listed ABV for up to 30 s | should-fix | Not traced; the app's 30 s query cache fits | the cache is older; the number is new |
| 8: a refused removal gives its reason off screen | should-fix | True: the same kind of banner | older |
| 3: On schedule pressed twice logs "01:05 → 01:05" | minor | Not checked | yes |
| 5: a long ABV note stretches the box | minor | Not checked | yes |
| 9: "Not saved: Not saved · Retry" | minor | Not checked | not checked |
| 11: Undo start is offered on a turn with readings | minor | True: the menu looks at checks, not readings | older |

**Matt's decisions (2027-01-01):** fix all ten gaps before DEV, 9 and 11 included. Gap 2: keep the picked day. Gap 4: a saved
Added at can't be cleared; the dialog says so, and to un-check the line and check it again. The work is Stop 7b
(`prompts/d73_builder_brief_stop7b.md`).

## Stop 7b: the local QA gaps

Brief: `prompts/d73_builder_brief_stop7b.md`. All ten gaps are fixed, each with a test seen failing first (`7bt` =
`d73-stop7b-turn.spec.ts`, `7bf` = `d73-stop7b-ferm.spec.ts`: 19 of 19 failed on `6740f76b`'s app code). No migration. The only
API change is gap 3's.

| Gap | Cause, confirmed by the failing test | The change |
|---|---|---|
| 2 | Retyping guesses the day again and forgets the saved one | `turnTimes.retypedDay`: a saved day that isn't the guess for its own time stays. For time rows, and Added at in Correct. **Chosen here:** if the new time is still in the future on the picked day, it's guessed again |
| 3 | The press was written whatever the row held | `BrewDay.write_reading`: already marked and at that time, nothing is written or logged |
| 4 | An emptied box was left out of the request, and the dialog closed | `CorrectDialog`: refused at the field, nothing sent. The Fermentation screen uses the same dialog, so it does this too |
| 5 | The box drew the whole note | Shortened at 120 characters, with Show all; in full it scrolls inside 160 px |
| 6 | The Fermentation query used the app's 30 s cache. The batch page's didn't | `staleTime: 0` on the Fermentation query only |
| 7 | The turn screen put every refusal in the top banner. After Enter, the field also kept its old value and old lock | The row says who changed it and "You entered …". Correct closes and says it at its line. **Also:** correcting or un-checking a line someone un-checked said "Not found"; it now says "Someone un-checked this line since you opened it. It shows what it is now." |
| 8 | Remove closed its dialog before it was sent, and its refusal went to the banner. Its Undo already spoke at the line | The dialog stays open with Saving and the reason, and the page under it refreshes |
| 9 | The row put "Not saved: " before "Not saved · Retry" | Said once |
| 10 | The dialogs closed on Escape, a tap outside, Cancel, and Back while saving; nothing ended an unanswered save | They stay open until answered. An unanswered save ends after 20 s (`SAVE_TIMEOUT_MS`, these dialogs' requests only) as "Not saved", with Retry. Leaving the page asks first; if the save is refused while it asks, the page stays |
| 11 | The menu looked at checks, not readings | The API's rule: any reading, or notes, on the turn. A cleared reading doesn't count |

Refusals that aren't about someone else's change of the same thing (a future time, no stock, a finished turn) still use the top banner.

**Not in the brief, left alone:** `d72-timers` adds 60 minutes to now, so it could fail from about 23:00 to midnight, when no full run starts.

### Tests

- New: the two specs above with `saving.ts`; vitest `refusedText.test`, and cases in `turnTimes.test` and `fermAbv.test`; one ExUnit test (gap 3).
- `d73-entered-later` "…someone else checks the line": the reason is at the line, not in the banner (gap 7). It also checks what was typed.
- `d72-shell` (`:529`, `:561`): minutes-ago times stop at 00:00 (`todayAgo`).
- `d72-lines` (two) and `d73-ferm-chart`: the same fault, found by reading. From 23:55 to 00:05 they wait for 00:05 (`waitOutMidnight`).
- **The midnight fixes haven't run at midnight.** `todayAgo`'s times were worked out for 00:02, 00:30, 01:10, and 12:00.
- `gantt-outages`: the 1800 px window.
- The selector log has reasons for the nine, and `--check` passes.

### Stop 7c: Undo start after a pitch

Brief: `prompts/d73_builder_brief_stop7c.md`. The menu offered Undo start with yeast pitched, and the API refused it. The turn's payload
lists its own pitches but not yeast pitched outside the turns, so the rule comes from the API: `undo_start_refused` now gives the yeast
refusals too, from the same function `BrewDay.undo_start` uses (`yeast_refusal`). The refusals, their sentences, and their order are
unchanged. At most three more queries per page; the query limits pass as they were.

- A pitch on this turn (a "Yeast source needed" one too) hides it, and so does yeast pitched into the batch outside its turns.
- **Another turn's pitch doesn't hide it**, because the API doesn't refuse that (D66 Stop 4).
- Removing the pitch offers it again.
- Tests, both seen failing first: `d72-pitch-flow` "Undo start after a pitch", and `d66_yeast_test` "the screen says why, as Undo start does…".

Commit: `26547226`.

### Stop 7b commits

`6740f76b` (gap 3), `619bab77` (2), `4473fd9a` (5), `74e24dc5` (4, 7, 9, 10, 11), `b6f85658` (6, 8, 10), `a53c1aaa` (tests),
`f81aa9f5` (midnight, the window), `a247fa26` (the selector log).

## Local QA recheck (2027-01-01, 10:23–11:46)

Brief: `prompts/d73_local_qa_recheck_brief.md`; report: `stepwise_results/d73_local_qa_recheck_report.md`. **Pass with gaps.** Gaps 2–5 and
7–11 are fixed. Gap 6 is fixed on Fermentation, but the Batches list still goes stale. Six new gaps. The lead read the code for 12, 13,
14, and 17 (not repeated); in the local DB, both QA users are inactive, its batches are gone, and the tolerance is 0.3.

| Gap | QA's rating | The lead's check | New in D73? |
|---|---|---|---|
| 12: a time or day changed back while it's saving is dropped, and the row says "Saved" | must-fix | True: the field compares with the last answer (`initial`, `date`), not with what it just sent. `CommitField` (pH, temperature, volume) has the same comparison | the day, yes; a typed time, no |
| 13: a second edit during a save is refused, in the person's own name | should-fix | True: the second save goes out with the old `lock_version` | older, but the day picker makes it likelier |
| 6, the rest: the Batches list shows an old listed ABV | should-fix | Not traced | the column is |
| 14: a turn opened again shows old times for about 13 s | should-fix | True: the turn query uses the 30 s cache until the 12 s refresh | older |
| 17: cancelling the staff code leaves a typed value with nothing saying it isn't saved | should-fix | True: a cancelled save just drops the row's state | older |
| 15: a press on the day already highlighted isn't kept after a reload | minor | Follows from Stop 7b: only a day that differs from the guess counts as picked | yes |
| 16: the row's message can land below the window's edge | minor | Not checked | yes (Stop 7b) |

**Matt (2027-01-01):** fix 12, 13, the rest of 6, 14, 16, and 17 (Stop 7d). 17: the typed value stays, with "Not saved" and Retry. 15 goes to
the backlog (task 7365).

## Stop 7d: the recheck's gaps

Brief: `prompts/d73_builder_brief_stop7d.md`. Gaps 12, 13, 6 (the rest), 14, 16, and 17 are fixed, all in the UI: no API change, so no `mix test`.
Tests: `d73-stop7d.spec.ts` (14). On the old code 12 failed as meant; the other two (someone else's change in between, and On schedule
cancelled) check behavior that had to stay.

| Gap | Cause, confirmed by the failing test | The change |
|---|---|---|
| 12, 13 | As the lead read it: the field compared with the last answer, and the next save took the last render's `lock_version` | `turn/readingQueue.ts`: each reading row sends one save at a time; the newest entry waits and goes out on top of the answer. `turn/useReadingText.ts`: the row is no longer rebuilt when a save is answered, so what's being typed stays. Times, pH, temperature, volume, and gravity |
| 17 | `run` answered null and the row's state was dropped | The typed value stays, "Not saved" with Retry, until it's saved or put back. Now and On schedule leave the row as it was |
| 6 | The list's query used the app's 30 s cache | `staleTime: 0` on the Batches list's query only |
| 14 | The turn's query did too | `staleTime: 0` on the turn's query only |
| 16 | Nothing scrolled to the message | `lib/keepInView.ts`: scrolls just enough, clear of the sticky header and anything fixed at the bottom, and follows the re-read that moves the rows until the person does something |

**A lost save that had reached the API.** The next entry would be refused in the person's own name. The row then sends the lost one again with its
own `client_id`, which the API answers without writing if it has it; the newest entry goes on top. If it's really someone else's change, it
says so as before.

**Chosen here**

- A reading's save ends after 20 s with no answer (`SAVE_TIMEOUT_MS`), as the dialogs' do: a newer entry waits for it.
- After "Not saved", leaving the field no longer sends it again by itself. Retry or a new entry does.
- Gap 17 covers the turn's notes too: the same cancel, the same lost text.
- Gap 16 covers "Not saved" at a row or line too, and the Fermentation screen's lines.
- A save's answer cancels a read of the turn that was still out. Opening a turn now always starts one, and it could have put old values back.
- If the first save is refused for its own reason and the newer one is saved, the first one's message stays in the top banner.

**Seen in the code, not repeated, and left alone**

- **Check-offs:** the fault of 12 and 13 isn't there (Check is off while it saves). But after a check's answer is lost, changing the amount and
  pressing Check again is refused in the person's own name.
- **Notes:** edited again while they save, the second edit is refused as "Someone changed the notes".
- **Retry of a lost Now** saves the time of the Retry, not of the press.

**The lead's check (2027-01-01).** All the app code read; no fault found in the six fixes. Two older faults reproduced with a throwaway spec
(not kept), and **waiting on Matt**:

- **A refused value stays in its box.** First pH 55: nothing is stored, the box still shows 55, the row says nothing, and the reason ("Enter a pH
  from 0 to 14.") is in the top banner, about 520 px above the window.
- **Notes edited again while they save:** the second edit is lost. The box goes back to the first text, and "Someone changed the notes…" is in the
  top banner, about 3,280 px above the window.

**Matt (2027-01-01):** fix both now (Stop 7e). The check-off after a lost reply and Retry of a lost Now go to the backlog (7366, 7367).

### Stop 7d tests

- New: `d73-stop7d.spec.ts` and vitest `readingQueue.test` (12). No existing test changed. `impact.ts`, COVERAGE, and the selector log have their rows.
- `d69-batch-page:321` failed once in the named run and passed alone. Very likely the Dashboard's Active Batches grid, which shows the five
  newest: other workers' newer batches push the test's own to page 2. The grid isn't in this stop's changes. Left alone.

### Stop 7d commits

`9729821e` (6), `895b409a` (12, 13, 14, 16, 17), `7b19004e` (tests).

## Stop 7e: a refused value, and notes changed again while they save

Brief: `prompts/d73_builder_brief_stop7e.md`. Both are fixed, all in the UI: no API change, so no `mix test`. On the old code, 10 of the new
spec's first 11 tests failed as meant. Two checks were **not** seen failing first: "what is being typed…" passed on the old code (a count
of Log lines was added to it after), and "the turn is gone…" was written after the fix, for a fault the fix would have caused.

| Fault | Cause, confirmed by the failing test | The change |
|---|---|---|
| A | As the lead read it: a refused entry was dropped from the queue, and the reason went to the banner. A future time did the same. A gravity out of range never reached the queue: the field refused it itself, so leaving didn't ask | `turn/readingQueue.ts` keeps a refused entry with its reason: "Not saved: …" at the row, in view, no Retry. A newer entry is tried, and nothing is said about the first. A gravity now goes to the API like the others |
| B | As the lead read it: the second edit went out with the last render's text as `previous` | The notes use the same queue, with the stored text as their version, and the readings' text hook. Someone else's change is said at the box, with "You wrote: …" |

**`ReadingQueue` for the notes:** it fitted with a type parameter for the version and one function for what a save leaves stored.

**Chosen here**

- **About the value or not:** the API answers 422 for both, so after one the screen reads the turn again. If its start was undone or the batch is
  packaged, the reason moves to the banner. The row still says "Not saved", and what was typed stays.
- **Switching the unit on a refused gravity** (1.059 typed in °P) tries it again at once, if it reads in the other unit.
- **The stored value put back while the refused one is still saving** sends nothing.
- **Now or On schedule refused** brings back what was typed before it, if anything was. `stale_schedule` drops it, as before.
- On a tablet with no brewer's code held, a gravity out of range now asks for the code before it's refused, as a pH does.
- The notes' save ends after 20 s with no answer, as the readings' does.
- A turn that's gone shows its "not found" page. Leaving it with something unsaved would have been blocked with no question shown; it asks now.

**LEAD: a check-off line has part of fault A** (tried with 2,000,000 lb; left alone). The reason ("That amount is too large.") is only in the top
banner, and the row says nothing. It doesn't look saved: Check is still there and the amount stays. Leaving doesn't ask. Negative amounts and
text never go out (Check is off). From the code only: a future Added at is refused the same way.

**Follow-up: the box after Retry meets someone else's change** (`prompts/d73_builder_brief_stop7e2.md`; the lead's find)

- **Cause, confirmed:** `useReadingText` took the stored version in while the unsaved entry was shown, so nothing was left to show once the entry
  was gone. It now keeps the version its text stands for until the entry is gone, then shows what's stored.
- **Readings had it too.** An unsaved reading is pinned against the 12 s refresh, which is why the lead's pH probe came out right. The answer to
  another reading's save on the same screen isn't pinned, and brought theirs in early. Seen failing with a temperature; a time and a gravity
  share the hook and are covered.
- **Also covered:** a slow first save. One more case found: the Notes stage closed and opened again while "Not saved". The entry now carries the
  version it was typed over.
- What's being typed when the refusal comes stays. If it's then saved, it's refused too, since it was typed over the old text.

**The lead's check (2027-01-01, 18:04).** All the app code read. A throwaway spec (not kept) found the notes box still showing the person's own text when
Retry met someone else's change; the follow-up fixed it (`0a4bd7e4`), and the same spec then showed what's stored, for notes and a pH. **Matt:**
check-off lines get fault A's fix too (`prompts/d73_builder_brief_stop7e3.md`); then the `--changed` run and, if it passes, the short QA check.

**Part 3: a refused check-off** (`prompts/d73_builder_brief_stop7e3.md`; Matt: yes, the same fix)

- **Cause:** as the lead read it: `save` dropped the line's state and put the reason in the banner. A future Added at did the same (confirmed).
- **The change:** the line says "Not saved: …" in view, what was typed stays, and Check tries again. `turn/useRefusedCheck.ts` compares the line with
  what was sent and with what it was before anyone typed. All lines and salts use it.
- **Changed but not put back:** the reason goes, and the line still says "Not saved", so leaving still asks.
- **Not about the values** (no permission, the turn un-started, the batch packaged): said on top, as for the readings. An un-started turn's own
  lines go with its start, so nothing is left to say "Not saved".
- **Chosen here:** closing a stage has always dropped what's typed on its lines. A refused line's "Not saved" now goes with it.

**LEAD: the pitch has part of the fault** (left alone). The form checks the weight itself and says so beside it (20,000 lb tried), so few refusals
reach the API. From the code only: one that does goes to the top banner, and the form was emptied when Pitch was pressed, so what was entered is gone.
The same emptying happens before a lost save, but its Retry still sends what was entered.

**Part 4: a refused line someone else checks** (`prompts/d73_builder_brief_stop7e4.md`; the lead's find, caused by part 3)

- **Cause, confirmed:** the refusal was cleared only by a change to the line's inputs, and a checked line has none.
- **The change:** `useRefusedCheck` is told whether the line has a check. Once it does, the refusal is gone and the row starts over, so un-checked
  later it shows the planned amount, not the one typed. A line gone from the turn was covered already (its row closes). A lost save is unchanged.

**The lead's check of parts 3 and 4 (2027-01-01, 21:14).** All the app code read. A throwaway spec found a refused line keeping "Not saved" after someone else
checked it; part 4 fixed it, and the same spec then passed. The pitch has part of fault A too (from the code only).
Matt: backlog (7368).

### Stop 7e tests

- New: `d73-stop7e.spec.ts` (12, and 3 in the follow-up: two failed first; "the old text never comes back" passed before and after, as it should) and seven in vitest `readingQueue.test`. Part 3 added 8. Seven were seen failing first as meant; "put back" failed on the test's own field name, and wasn't run again on the old code (the un-started turn's was then rewritten to match what it shows, with a no-permission case). Part 4 added 1 (a grain line, a salt, and an added line), seen failing first. The two Stop 7d and 7e specs share `production/readings.ts` (moved out of
  `d73-stop7d`). `impact.ts`, COVERAGE, and the selector log have their rows.
- Changed: `d73-stop7d` "a first save refused for its own reason" and its vitest twin expected the banner; the brief replaces that.
  `gravity.test` calls `gravityReadingBody` with the typed text and its unit, its new arguments.

### Stop 7e commits

`53b11d8e` (the fix), `97d86969` (tests). Follow-up: `0a4bd7e4` (the fix), `b47b7655` (tests). Part 3: `45166673` (the fix), `5fa24f16` (tests). Part 4: `20881fe2` (the fix), `16aaccc1` (tests).

## Short local QA check (2027-01-01, 22:09–23:31)

Brief: `prompts/d73_local_qa_final_brief.md`. Report: `d73_local_qa_final_report.md`. **Pass with gaps:** 6, 12, 13, 14, 16, 17, and the Stop 7e cases are fixed. No
must-fix. The seeded data and the tolerance (0.3) are unchanged; the lead checked in the database that the tester's users are inactive and its batches gone.

| Gap | Size | The lead's check |
|---|---|---|
| 18: a half-filled time (no AM or PM) isn't saved and says nothing; on a saved row it clears the stored time and says "Saved" | should-fix | From the code and the screenshots: the browser gives a half-filled time as empty, and `TimeControls` takes that as a clear. Older than D73: `CommitField` at `b7f0f33b` did the same |
| 19: at 360 px, someone else's change to notes of about 1,200 characters or more shows the end of the message, its reason behind the header | minor | From the code: `keepInView` scrolls to the nearest edge, which is the end when the message is taller than the space. From Stop 7e's "You wrote: …" |

**Matt:** fix both now (Stop 7f), then the `--changed` run.

## Live check over midnight (2027-01-01 23:38 to 2027-01-02 00:05)

Asked for by Matt. Report: `d73_local_qa_midnight_report.md`. Real clock, one turn open on a computer and the emulated tablet, and a Thursday turn beside it. **Pass with one
gap.** The day buttons appeared by 00:00:10 without a reload, the timers and the typed pH carried on, and all 15 entries after midnight were stored on the right day.

| Gap | Size | The lead's check |
|---|---|---|
| 20: after midnight, "Check off now" stores Brew day as Saturday, "1 day late", and by default moves the 13 later steps a day | should-fix | From the code and the screenshot: the turn screen calls `checkOffNow`, which is always today. Older than D73, but against decision 3 (spec §2: the turn stays on its brew date, on the Gantt too). `useCheckOff`'s `checkOff` already takes a date |

**Matt (2027-01-02):** fix 20 before DEV (Stop 7g). The half-filled times outside the turn screen (Stop 7f's list) go to the backlog: 7378 (Add note), 7379 (Events and time off).

## Stop 7f: a half-filled time, and a long notes message

Brief: `prompts/d73_builder_brief_stop7f.md`. Gaps 18 and 19 are fixed, all in the UI: no API change, so no `mix test`. On the old code 8 of the new
spec's first 10 tests failed as meant; the other two are Added at's, which doesn't have the fault.

| Gap | Cause, confirmed by the failing test | The change |
|---|---|---|
| 18 | As the lead read it: Chromium gives a half-filled time as `''`, which `TimeControls` took as a clear (a saved row) or as nothing typed (an empty one, where no change event fires) | `turn/TimeControls.tsx` asks the box itself (`validity.badInput`) when it's left and on Enter. Half filled: nothing is sent, it stays, and `TurnScreen` counts the row as not saved, with the sentence, so leaving asks and the refresh leaves it alone |
| 19 | As the lead read it: `block: 'nearest'` picks the end of a message taller than the space | `lib/keepInView.ts` uses the start for those. Shorter ones are as they were |

**Added at, each tried with `10`, `10:`, `10:2`, `:20`, and `1020`:** it's a plain text box, not the browser's time box, so what's typed is always sent and the API
refuses part of a time. None has the fault, and none was changed.

| Where | What happens |
|---|---|
| A grain line, a hop, and a salt | "Not saved: Enter the time as HH:MM." on the line; what was typed stays; nothing is checked; leaving asks |
| The Check off dialog (a turn entered later) | The same reason in the dialog, which stays open; nothing is checked |
| The Correct dialog | The same; the stored time stays. Emptied, it's refused already (Stop 7b) |
| The Change dialog | It has no Added at |

**Chosen here**

- The message comes when the box is left or on Enter, not while typing, and goes the same way.
- Now or On schedule refused (or its staff code cancelled) from a half-filled box: the box goes back to what was stored, not to the half-typed time.
- Closing the stage drops what was half typed, and its "Not saved", as on a refused line.
- **The stored time typed again with another day pressed now saves that day.** It sent nothing before, and a half-filled time made that easy to reach.
- Emptying a half-filled box that had nothing stored, after someone else entered a time there, sends nothing and shows theirs.
- At 360 px the field was rebuilt when the day buttons appeared at midnight, which would have dropped what was typed. It's one layout now.

**Time boxes outside this stop (from the code only; none was tried).** None can delete a stored time:

- **Add note (Fermentation and the batch page):** a half-filled time saves the note as **now**, without saying so. New notes only.
- **Shift:** refused with "Position, start, and end are required".
- **Events and time off:** turning it into a date fails before anything is sent, so Save seems to do nothing, with no message.
- **Availability and a position's hours:** sent as ":00", which the API refuses.

**Not tried:** Safari and Firefox. The fix relies on the browser saying that the box is half filled.

**QA's crash at about 23:41 (`d73_local_qa_midnight_report.md`) was very likely my edit.** I copied the four changed files in at 23:41:12 while QA was setting up, and the dev server
hot-reloaded them one by one. The new `TimeControls` calls a handler that the old `Readings` didn't pass yet, which throws as its row is redrawn. The crash was between 23:41:07
and 23:42:08, and a fresh open at 23:42 worked. Not reproduced; a built app can't have that mix.

**The lead's check (2027-01-02):** all the app code read; no fault found.

### Stop 7f tests

- New: `d73-stop7f.spec.ts` (11), with real keys in Chromium's 12-hour box. "The day buttons appear at midnight" was written after the fix and not seen failing. No existing
  test changed. `impact.ts` and COVERAGE have their rows; the selector log has nothing new.

### Stop 7f commits

`40eac8dc` (the fix), `89a9dc2d` (tests).

## Stop 7g: Brew day is checked off on its brew date

Brief: `prompts/d73_builder_brief_stop7g.md`. Gap 20 is fixed. On the old code 7 of the spec's first 8 tests failed as meant; the other is the same-day brew.

| Part | The change |
|---|---|
| The API, `production/brew_day.ex` | `check_off`, `brew_day_step`, and `unchecked_brew_days` each give `brewed_on`: the brew date of that day's first turn (by turn number; on a two-day brew, day 2's own). Null with no turn or no brew date |
| `useCheckOff` | `checkOffBrewDay` checks off on `brewed_on`, or today when it's null. The turn screen (after Finish, and the header's link) and the batch page use it |
| The words | "Check off Brew day as done today?" when the brew date is today, else "… as done Fri 1/1?" |

The late or early question, the staff code, the batch-number and No brew record questions, and Undo are the same flow as before, given another date. The Gantt, Tasks, and the
Fermentation screen's steps are unchanged.

**What follows from the step's date**

| What | Found | How |
|---|---|---|
| The later steps (Lag and the rest) | They keep their dates when Brew day was brewed as planned | Tests |
| Fermentation day 0, and Ferm Start on the Batches list | The brew date. Both read the step's day | Tests |
| The Brewery board's card | Done on the brew date | ExUnit |
| Who, and when it was pressed | The person, and the moment it was pressed | Tests |
| The first day a reading or Added at is allowed on the Fermentation screen | The brew date. It was the day after, which refused anything from the brewing night | The code only |
| Turn 1's knockout with no time typed, in the OG ledger | The start of the brew date, as meant | The code only |
| Stock | Not affected: what a turn draws is dated by the turn | The code only |

**Added here: a refused check-off says why.** Both screens did nothing at all when the check-off was refused. The brew date makes one refusal easier to reach: brewed on another day than
planned, with a step before brew day checked off after the brew date ("Prep grain was done Sat Jan 2; brew day can't be before it."). The turn screen now shows the reason on top, and
the batch page under the link. Brew day can still be checked off on another day from the Gantt.

**The lead's check (2027-01-02):** all the app code read; no fault found. The full `mix test` was run again at 04:30, for the six failures from the hour: **4,315 passed, 0 failed** (seed 107008).

### Stop 7g tests

- New: `d73-stop7g.spec.ts` (9) and `d73_brew_day_date_test.exs` (6). Seven of the 9 were seen failing first. "Planned and brewed today" passes on the old code, as it should. "Refused…" was
  written after the fix and not seen failing.
- No existing test expected today where it's now the brew date, so none was changed for that.
- `d73-ferm-chart.spec.ts` now sets its gravity unit to °P. It failed in the named run and again alone: `d73-stop7e` leaves that worker's brewer1 on SG, and the chart then says "1.024 SG".
  Not an app fault, and not from this stop.
- **`mix test` had 6 failures, all from the hour (it ran from 00:57 to 01:05):** `d69_og_test` `:317`, `:349`, `d69_batch_page_test` `:156`, `:387`, and `d72_added_at_test` `:223`, `:294`. They
  enter times 1 to 4 hours ago and expect them to be today. The same six fail on `f92da53d`, without this stop's change. They weren't changed, and passed at 04:30.
- `impact.ts`, COVERAGE, and the selector log have their rows.

### Stop 7g commits

`0c855495` (the fix), `81fad05e` (tests), `27311b0d` (the chart spec).

## Runs

Every run, full or partial, local and DEV: one row per run. **ExUnit seed:** the `mix test` seed, so a failure can be
replayed with `mix test --seed N`.

| When (Denver) | Where | SHA | Workers | Projects | Passed | Failed | Flaky | Not run | Min | ExUnit seed | Notes |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 2026-12-31 09:01 | local | 8082561a (tests only) | ExUnit | `d73_carry_ins_test` | 6 | 0 | 0 | 0 | 0.0 | 970040 and later | Stop 0: 7110 and 7111; numbers fixed after the first runs |
| 2026-12-31 09:19 | local | uncommitted (58a15814's tree) | vitest | all | 981 | 0 | 0 | 0 | 0.1 | — | Stop 0; `pnpm typecheck` clean, `pnpm lint` 0 errors |
| 2026-12-31 09:21 | local | uncommitted (c204490d's tree) | default | `production`: `d73-ferm-chart`, `d69-readings`, `d66-batch-page` | 18 | 0 | 0 | 0 | 0.8 | — | Stop 0 (incl. `setup`); log `/tmp/claude-501/pwlogs/d73-stop0-pw1.log`. `pnpm e2e --dry-run` exit 0 |
| 2026-12-31 09:26 | local | c204490d | ExUnit | full `mix test` | 4,126 | 0 | 0 | 1 excluded | 5.5 | 694716 | Stop 0; log `/tmp/claude-501/pwlogs/d73-stop0-mix.log` |
| 2026-12-31 09:52 | local | uncommitted (2dc2dc78's tree, before two fixes) | default | `production`: `d73-turn-times` | 8 | 2 | 0 | 0 | 1.6 | — | Stop 1, first run. Day buttons 40 px on the tablet (fixed, 48), and the test's own History step |
| 2026-12-31 09:55 | local | uncommitted (2dc2dc78's tree) | default | `production`: `d73-turn-times` | 9 | 1 | 0 | 0 | 1.6 | — | Stop 1; the same History step (the test opened no menu) |
| 2026-12-31 09:57 | local | 363c3d0e | ExUnit | full `mix test` | 4,202 | 1 | 0 | 1 excluded | 5.5 | 601833 | Stop 1; `authz_boundary_test`: a reading's `.kind ==` read as an account's; marked a data rule |
| 2026-12-31 10:03 | local | (stopped) | 4 | named files | 163 | 0 | 0 | 808 | 7.5 | — | Stop 1; stopped by hand: `recipes` ran its dependency projects whole. 4 interrupted; no rows left behind |
| 2026-12-31 10:11 | local | working tree (tests) | 4 | `d73-turn-times`, `d66-readings`, `d66-brew-turn`, `d66-batch-page`, `d72-lines`, `d72-timers`, `d72-shell`, `d72-brew-log`, `d69-ferm-screen`, `recipes/brew-log` | 87 | 1 | 0 | 0 | 5.9 | — | Stop 1; the new spec's row name ("Whirlpool"), fixed |
| 2026-12-31 10:16 | local | working tree (tests) | 4 | `production`: `d73-turn-times` | 10 | 0 | 0 | 0 | 0.6 | — | Stop 1 |
| 2026-12-31 10:17 | local | e775a8b9 | ExUnit | full `mix test` | 4,203 | 0 | 0 | 1 excluded | 5.6 | 615011 | Stop 1; log `/tmp/claude-501/pwlogs/d73-stop1-mix2.log` |
| 2026-12-31 | local | 2dc2dc78's UI | vitest | all | 1,030 | 0 | 0 | 0 | 0.1 | — | Stop 1; `pnpm typecheck` clean, `pnpm lint` 0 errors, `pnpm e2e --dry-run` exit 0 |
| 2026-12-31 10:23 | local | e775a8b9 | 4 | `pnpm e2e --changed` (chose the full suite) | 1,447 | 2 | 0 | 3 | 65.1 | — | Stop 1; `gantt.spec.ts:46` and `:64` (P49–P51, P46) expect Crusher #42's "Set temp - 58°" due today. The seed was loaded 2026-12-30 13:15, so it was a day late; D73 doesn't touch the schedule. Rerun after a reseed: next row. `[TEST-TEMP]` water salts 3 → 4: `d66-batch-page`'s 7111 test (Stop 0), fixed in Stop 1b. `rockcut-ui/e2e-results/20261231-102314/` |
| 2026-12-31 11:30 | local (lead) | ebb2c6d1 | default | `production`: `gantt.spec.ts` | 9 | 0 | 0 | 0 | — | — | After a local reseed (about 11:30): `:46` and `:64` pass, so the 10:23 failures were day-old sample data |
| 2026-12-31 11:45 | local | uncommitted (b403dea6's tree) | 4 | `production`: `d66-batch-page` | 7 | 0 | 0 | 0 | 0.4 | — | Stop 1b; water salts left behind 0 → 0 |
| 2026-12-31 11:46 | local | 38fcd2dd | 4 | `pnpm e2e --changed b95556ef..HEAD~9` (Stop 1's API commits, to `bb02f946`) | 464 | 0 | 0 | 0 (3 skipped) | 26.7 | — | Stop 1b's proving run: 466 selected + `setup`; water salts 0 → 0. `rockcut-ui/e2e-results/20261231-114614/` |
| 2026-12-31 11:48 | local | 38fcd2dd + `NO_TESTS` | vitest | all | 1,086 | 0 | 0 | 0 | 0.2 | — | Stop 1b; 56 new. `pnpm typecheck` clean, `pnpm lint` 0 errors, `pnpm e2e --dry-run` exit 0 |
| 2026-12-31 12:36 | local (lead) | 5729fd73 | default | `ingredients-solo`: `d67-locations` | 15 | 0 | 0 | 0 | 1.0 | — | The one importer of `need.ts` that Stop 1b's proving run didn't cover |
| 2026-12-31 12:38 | local (lead) | 5729fd73 | — | `pnpm e2e --mark-passed` | — | — | — | — | — | — | Marked by hand as the last passed run (runs nothing): Stop 1's full run at e775a8b9, `gantt:46` and `:64` after a reseed, Stop 1b's proving run, and `d67-locations` |
| 2026-12-31 12:49 | local | uncommitted (6e17ecea's tree, before the header fixes) | default | `production`: `d73-entered-later`, `d73-turn-times` | 10 | 10 | 0 | 0 | 0.9 | — | Stop 2, first run. The new spec's setup looked for a grist line by its use (it has none); `d73-turn-times` all passed |
| 2026-12-31 12:50 | local | the same | default | `production`: `d73-entered-later` | 10 | 1 | 0 | 0 | 0.6 | — | Stop 2; the test read `/api/me`'s name from the wrong place |
| 2026-12-31 12:51 | local | uncommitted (d9f78a21's tree) | default | `production`: `d73-entered-later`, `d73-turn-times`, `d66-brew-turn`, `d72-lines`, `d72-timers`, `d72-shell`, `d72-brew-log`, `d66-batch-page` | 73 | 0 | 0 | 0 | 4.3 | — | Stop 2 (incl. `setup`); log `/tmp/claude-501/pwlogs/named1.log` |
| 2026-12-31 12:56 | local | d9f78a21's tree | vitest | all | 1,100 | 0 | 0 | 0 | 0.1 | — | Stop 2; `pnpm typecheck` clean, `pnpm lint` 0 errors, `pnpm e2e --changed --dry-run` exit 0 |
| 2026-12-31 12:56 | local | d9f78a21 | ExUnit | full `mix test` | 4,224 | 0 | 0 | 1 excluded | 5.5 | 889947 | Stop 2; log `/tmp/claude-501/pwlogs/mix1.log` |
| 2026-12-31 13:02 | local | d9f78a21 | 4 | `pnpm e2e --changed` (chose the full suite) | 1,458 | 1 | 0 | 0 (3 skipped) | 67.4 | — | Stop 2; `d69-batch-page.spec.ts:442`: "+ Add note" was clicked and its dialog didn't open. Cause not found; next row. Not recorded as the last passed run. Water salts 0 → 0. `rockcut-ui/e2e-results/20261231-130231/` |
| 2026-12-31 14:11 | local | d9f78a21 | default | `production`: `d69-batch-page.spec.ts:442` × 20 | 21 | 0 | 0 | 0 | 1.2 | — | Stop 2 (incl. `setup`); alone, it passes every time |
| 2026-12-31 15:03 | local | 56f38a17 | ExUnit | full `mix test` | 4,257 | 0 | 0 | 1 excluded | 5.7 | 381664 | Stop 3; log `/tmp/claude-501/pwlogs/d73-stop3-mix1.log` |
| 2026-12-31 15:02 | local | 56f38a17's tree | vitest | `scripts` | 61 | 0 | 0 | 0 | 0.1 | — | Stop 3 (`impact.ts` rows only); `pnpm typecheck` clean, `pnpm e2e --dry-run` exit 0 |
| 2026-12-31 15:10 | local | 56f38a17 | default | `production`: `d69-readings`, `d69-og`, `d69-batch-page`, `d69-ferm-screen`, `d66-batch-page`, `d66-batches-list`, `d67-edit-batch`, `batches`, `d47-qa-fixes`, `d48-fix-cycle-6` | 79 | 0 | 0 | 0 | 3.6 | — | Stop 3 (incl. `setup`). The last three check off Package: partial, full, and a part's. Log `/tmp/claude-501/pwlogs/d73-stop3-pw1.log` |
| 2026-12-31 15:13 | local | 56f38a17 | default | `ingredients-solo`: `d63-stop-3` | 19 | 0 | 0 | 0 | 0.9 | — | Stop 3; Brewery settings, `--no-deps`. Log `/tmp/claude-501/pwlogs/d73-stop3-pw2.log` |
| 2026-12-31 15:15 | local | 66ec5133 | ExUnit | full `mix test` | 4,261 | 0 | 0 | 1 excluded | 5.7 | 911749 | Stop 3, the split rule; log `/tmp/claude-501/pwlogs/d73-stop3-mix2.log` |
| 2026-12-31 15:21 | local | 66ec5133 | default | `production`: `d48-fix-cycle-1` to `-7`, `d48-split-select`, `d49-undo-retry`, `d67-batch-recipe`, `d67-edit-batch`, `d69-batch-page`, `d69-ferm-screen` | 73 | 0 | 0 | 0 | 4.3 | — | Stop 3, the specs that split a batch (incl. `setup`); log `/tmp/claude-501/pwlogs/d73-stop3-pw3.log` |
| 2026-12-31 15:25 | local | 66ec5133 | default | `task-board-d69-warnings`, `d64-local-qa` | 26 | 0 | 0 | 0 | 1.4 | — | Stop 3, the same, in other projects (`--no-deps`); log `/tmp/claude-501/pwlogs/d73-stop3-pw4.log` |
| 2026-12-31 | local | 6bf206c7 | ExUnit | the two ABV files | 41 | 0 | 0 | 0 | — | 643560 | Stop 4 |
| 2026-12-31 | local | uncommitted (3c1ce6b7's tree, before a test fix) | default | `production`: `d73-abv` | 11 | 1 | 0 | 0 | — | — | Stop 4, first run. The test's Split was on brew day, which is refused; it splits tomorrow now |
| 2026-12-31 | local | uncommitted (3c1ce6b7's tree) | default | `production`: `d73-abv`, `d73-entered-later`, `d73-turn-times` | 31 | 0 | 0 | 0 | 1.7 | — | Stop 4 |
| 2026-12-31 | local | (stopped) | default | named files | 280 (about) | 0 | 0 | 696 | 16.6 | — | Stop 4; stopped by hand: without `--no-deps`, a solo spec ran its dependency projects whole. 4 interrupted. Reseeded before the full run |
| 2026-12-31 | local | 3c1ce6b7's tree | ExUnit | full `mix test` | 4,262 | 3 | 0 | 1 excluded | — | 609013 | Stop 4; "Database busy" in `undo_cips_test:274` and `:227`, and `d69_readings_test:515`, while Playwright was running. Alone: next row but one |
| 2026-12-31 16:14 | local | 3c1ce6b7 | default | `d73-abv`, `d73-abv-tolerance`, `d73-entered-later`, `d73-turn-times`, `d73-ferm-chart`, `d69-*`, `d66-batch-page`, `d66-batches-list`, `d63-stop-3` | 114 | 0 | 0 | 0 | 6.1 | — | Stop 4, `--no-deps` |
| 2026-12-31 16:20 | local | 3c1ce6b7's API | ExUnit | full `mix test` | 4,265 | 0 | 0 | 1 excluded | 5.7 | 935362 | Stop 4, alone; log `/tmp/claude-501/pwlogs/d73-stop4-mix2.log` |
| 2026-12-31 | local | 3c1ce6b7's tree | vitest | all | 1,118 | 0 | 0 | 0 | — | — | Stop 4; `pnpm typecheck` clean, `pnpm lint` 0 errors, `pnpm e2e --dry-run` exit 0 |
| 2026-12-31 16:26 | local | 29a98905 | 4 | `pnpm e2e --changed` (chose the full suite) | 1,472 | 0 | 0 | 0 (3 skipped) | 74.8 | — | Stops 3 and 4; after a reseed. `d69-batch-page.spec.ts:442` passed. Recorded as the last passed run. Water salts 0 → 0. `rockcut-ui/e2e-results/20261231-162626/` |
| 2026-12-31 17:43 | local | uncommitted (the new checks, before the fixes) | default | `production`: `d73-abv`, 2 tests | 0 | 2 | 0 | 0 | 0.3 | — | Stop 4b; failing as they should: the ABV box beside the FG box, and "Packaged." on a split's parent. Log `/tmp/claude-501/pwlogs/d73-stop4b-pw0.log` |
| 2026-12-31 17:44 | local | uncommitted (70cb4e92's tree) | vitest | all | 1,118 | 0 | 0 | 0 | 0.1 | — | Stop 4b; `pnpm typecheck` clean, `pnpm lint` 0 errors |
| 2026-12-31 17:44 | local | uncommitted (70cb4e92's tree) | default | `production`: `d73-abv`, `d69-readings`, `d69-ferm-screen`, `d69-og` | 40 | 0 | 0 | 0 | 2.3 | — | Stop 4b, `--no-deps`; log `/tmp/claude-501/pwlogs/d73-stop4b-pw1.log` |
| 2026-12-31 17:47 | local | uncommitted (70cb4e92's tree) | default | `ingredients-solo`: `d63-stop-3`, `d73-abv-tolerance` | 21 | 0 | 0 | 0 | 1.2 | — | Stop 4b, `--no-deps`; log `/tmp/claude-501/pwlogs/d73-stop4b-pw2.log` |
| 2026-12-31 17:48 | local | uncommitted (70cb4e92's tree) | default | `production`: `d73-abv`, desktop | 9 | 0 | 0 | 0 | 0.6 | — | Stop 4b, for the desktop screenshots; log `/tmp/claude-501/pwlogs/d73-stop4b-pw3.log` |
| 2026-12-31 17:49 | local | 70cb4e92 | default | `recipes`: `carry-ins` | 6 | 0 | 0 | 0 | 0.5 | — | Stop 4b, `--no-deps` (its settings note changed); log `/tmp/claude-501/pwlogs/d73-stop4b-pw4.log` |
| 2026-12-31 17:50 | local | d00cf7a9 | 4 | `pnpm e2e --changed` (narrow) | 427 | 4 | 0 | 0 (3 skipped) | 35.6 | — | Stop 4b; `d66-readings:150`, `:201`, `:226`, and `d66-yeast:160`, all at Start turn while the API was slow (see Stop 4b). Next row. Not recorded as the last passed run. Water salts 0 → 0. `rockcut-ui/e2e-results/20261231-175044/` |
| 2026-12-31 18:27 | local | d00cf7a9 | default | `production`: `d66-readings`, `d66-yeast` | 11 | 0 | 0 | 0 | 0.9 | — | Stop 4b, the one rerun, `--no-deps`; log `/tmp/claude-501/pwlogs/d73-stop4b-rerun.log` |
| 2026-12-31 20:33 | local | uncommitted (9403f918's tree) | ExUnit | `d73_removed_lines_test` | 12 | 15 | 0 | 0 | 0.1 | 400529 | Stop 5, first run; all 15 in the test's own helper (it looked for the Split step by the wrong name) |
| 2026-12-31 20:34 | local | the same | ExUnit | `d73_removed_lines_test` | 22 | 5 | 0 | 0 | 0.1 | 107659 | Stop 5; mistakes in the test (URL encoding, the move answer, a day, the shape of `planned_need`) |
| 2026-12-31 20:34 | local | the same | ExUnit | `fermentation`, `planning`, parity, device routes, `d69_seeds_test` | 276 | 0 | 0 | 0 | 0.5 | 834099 | Stop 5; log `/tmp/claude-501/pwlogs/d73-stop5-mixC.log` |
| 2026-12-31 20:36 | local | uncommitted (515f5c89's tree) | ExUnit | `d73_removed_lines_test` | 27 | 1 | 0 | 0 | 0.1 | 129275 | Stop 5; the new auto-amount test made its catalog twice, fixed |
| 2026-12-31 20:36 | local | 515f5c89's tree | ExUnit | full `mix test` | 4,293 | 0 | 0 | 1 excluded | 5.7 | 424737 | Stop 5; log `/tmp/claude-501/pwlogs/d73-stop5-mixE.log` |
| 2026-12-31 20:47 | local | uncommitted (c91305e5's tree, with a throwaway test) | ExUnit | `d73_removed_lines_test` | 30 | 0 | 0 | 0 | 0.1 | 217248 | Stop 5; the throwaway test is the backlog candidate's |
| 2026-12-31 20:47 | local | uncommitted (c91305e5's tree) | ExUnit | the same files as 20:34 (276) | 278 | 0 | 0 | 0 | 0.5 | 554116 | Stop 5, after the refusal; log `/tmp/claude-501/pwlogs/d73-stop5-mixG.log` |
| 2026-12-31 20:48 | local | c91305e5 + the spec | 2 | `production`: `d73-part-removal` | 8 | 0 | 0 | 0 | 0.8 | — | Stop 5, `--no-deps`; log `/tmp/claude-501/pwlogs/d73-stop5-pw1.log` |
| 2026-12-31 20:49 | local | c91305e5 + the spec | 4 | `d69-*`, `d66-batch-page`, `d48-split-select`, `d48-fix-cycle-1` to `-7`, `d67-*` (`production`, and `ingredients/d67-planned-need`), `reorder-totals`, `orders`, `task-board-d69-warnings`, `d73-abv` | 155 | 0 | 0 | 0 | 7.5 | — | Stop 5, `--no-deps`; log `/tmp/claude-501/pwlogs/d73-stop5-pw2.log`. No batches or removal rows left behind, and every `[TEST-TEMP]` tank is retired. One older `[TEST-TEMP]` batch (id 4127, made 17:18) was there before these runs |
| 2026-12-31 20:57 | local | 54e23b01's tree | vitest | all | 1,122 | 0 | 0 | 0 | 0.1 | — | Stop 5; `pnpm typecheck` clean, `pnpm lint` 0 errors, `pnpm e2e --dry-run` exit 0 |
| 2026-12-31 20:58 | local | 54e23b01 | ExUnit | full `mix test` | 4,294 | 0 | 0 | 1 excluded | 5.9 | 860991 | Stop 5, the final tree, alone; log `/tmp/claude-501/pwlogs/d73-stop5-mixH.log` |
| 2026-12-31 22:05 | local | uncommitted (before 0253846a) | ExUnit | `d73_seeds_test` | 0 | 13 | 0 | 0 | — | 849389 | Stop 6, first run; one error in the new seed module (a salt line has no `amount`) |
| 2026-12-31 | local | uncommitted (before 0253846a) | ExUnit | `d73_seeds_test` | 9 | 4 | 0 | 0 | 0.6 | 143926 | Stop 6; the test read a step's name without its type |
| 2026-12-31 | local | 0253846a's tree | ExUnit | `test/rockcut_api/seeds` | 133 | 0 | 0 | 0 | 2.9 | 783237 | Stop 6; log `/tmp/claude-501/pwlogs/d73-stop6-mix3.log` |
| 2026-12-31 | local | 0253846a | ExUnit | full `mix test` | 4,306 | 0 | 0 | 1 excluded | 7.3 | 150808 | Stop 6, alone; log `/tmp/claude-501/pwlogs/d73-stop6-full.log`. After it: one test added (next row) and a moduledoc paragraph |
| 2026-12-31 | local | uncommitted | ExUnit | `d73_abv_writes_test` | 29 | 0 | 0 | 0 | 0.0 | 398388 | Stop 6, with the added test |
| 2026-12-31 22:18 | local | 0253846a's UI | vitest | all | 1,122 | 0 | 0 | 0 | 0.1 | — | Stop 6; `pnpm typecheck` clean, `pnpm lint` 0 errors, `pnpm e2e --dry-run` exit 0 |
| 2026-12-31 22:19 | local | 0253846a, after the reload | 4 | `production`: `d73-*`, `d69-*`, `gantt`, `batches`, `d66-batches-list`, `d66-batch-page`, `d48-toolbar`, `d47-qa-fixes`, `d52-gantt`, `d56-gantt`, `tanks`, `d49-task-list` | 156 | 4 | 0 | 0 | 7.7 | — | Stop 6, `--no-deps`; `batches:110`, `:305`, `d47-qa-fixes:139`, `:165` (see Stop 6). Log `/tmp/claude-501/pwlogs/d73-stop6-pw1.log` |
| 2026-12-31 22:26 | local | 0253846a | 4 | `task-board-d69-warnings`, `-dashboard`, `-d56`, `-linked`, `ingredients/d67-planned-need`, `ingredients/d64-stop2`, `recipes` | 121 | 0 | 0 | 0 | 12.9 | — | Stop 6, `--no-deps`; log `/tmp/claude-501/pwlogs/d73-stop6-pw2.log` |
| 2026-12-31 22:39 | local | 0253846a | 4 | `ingredients-solo`: `d73-abv-tolerance`, `d63-stop-3`, `d67-locations` | 35 | 0 | 0 | 0 | 1.9 | — | Stop 6, `--no-deps`; log `/tmp/claude-501/pwlogs/d73-stop6-pw3.log` |
| 2026-12-31 22:41 | local | 0253846a | 1 | `production`: `batches`, `d47-qa-fixes` | 25 | 1 | 0 | 0 | 2.5 | — | Stop 6, the rerun; `batches:305` again. Log `/tmp/claude-501/pwlogs/d73-stop6-pw4.log` |
| 2026-12-31 22:44 | local | 0253846a + a throwaway spec | 1 | `production`: the throwaway spec | 3 | 0 | 0 | 0 | 0.3 | — | Stop 6, two runs to measure P32's drag (and one before them that didn't load) |
| 2026-12-31 22:45 | local | 0253846a | 4 | `production`: the other specs with a tall window (`d48-*`, `d49-*`, `d50-*`, `flags-cips`, `gantt-outages`, `steps`, `pre-brew`, `test-results`) | 115 | 1 | 0 | 0 | 4.9 | — | Stop 6, `--no-deps`; `d49-clean-not-sanitized:214`. Log `/tmp/claude-501/pwlogs/d73-stop6-pw5.log`. No `[TEST-TEMP]` batches or live tanks left behind |
| 2026-12-31 22:58 | local | 3bdc6b3d's tree | 4 | `production`: `batches`, `d47-qa-fixes`, `d49-clean-not-sanitized` | 35 | 0 | 0 | 0 | 1.4 | — | Stop 6, `--no-deps`, with the taller window; the five failures above pass. Log `/tmp/claude-501/pwlogs/d73-stop6-pw6.log` |
| 2026-12-31 23:02 | local | 7d884ea9 | ExUnit | full `mix test`, twice | 4,307 each | 0 | 0 | 1 excluded | 7.3 each | 407865, 141198 | Stop 7, the gate; logs `/tmp/claude-501/pwlogs/d73-gate-mix1.log` and `-mix2.log` |
| 2026-12-31 23:17 | local | 7d884ea9 | vitest | all | 1,122 | 0 | 0 | 0 | 0.1 | — | Stop 7; `pnpm typecheck` and the build clean, `pnpm lint` 0 errors; the selector log check failed (stale) |
| 2027-01-01 00:03 | local | 0e1faf44, after a reload | 4 | `pnpm e2e` (the full suite) | 1,466 | 4 | 0 | 0 (13 skipped) | 61.4 | — | Stop 7; `d72-shell:529`, `:561` (two), `gantt-outages:72` (see Stop 7). Not recorded as the last passed run. `rockcut-ui/e2e-results/20270101-000304/` |
| 2027-01-01 01:12 | local | 0e1faf44 | default | `production`: `d72-shell:529`, `:561`, `gantt-outages:72` | 6 | 0 | 0 | 0 | 0.9 | — | Stop 7, the rerun (incl. `setup` and `:561`'s third shape); log `/tmp/claude-501/pwlogs/d73-gate-rerun.log` |
| 2027-01-01 07:10 | local | 6740f76b's app code, tests uncommitted | default | `production`: the two `d73-stop7b` specs | 0 | 19 | 0 | 0 | — | — | Stop 7b, before the fixes: every one failed as meant |
| 2027-01-01 07:15 | local | uncommitted | default | the same | 15 | 4 | 0 | 0 | 2.6 | — | One app fault (gap 7: on the tablet the code dialog gave the field its focus back, so the old value stayed), and three test faults |
| 2027-01-01 07:19 | local | uncommitted | default | the same | 18 | 1 | 0 | 0 | 1.4 | — | The last test fault: the line was scrolled under the sticky header; fixed, and the gap 7 tests passed at 07:21. Shorter runs of single tests between these aren't listed |
| 2027-01-01 07:23 | local | f81aa9f5 (committed after) | 4 | `production`: every `d66-*`, `d69-*`, `d72-*`, `d73-*`, and `gantt-outages` | 232 | 0 | 0 | 0 | 12.9 | — | Stop 7b; log `/tmp/claude-501/pwlogs/s7b-prod.log` |
| 2027-01-01 07:36 | local | f81aa9f5 | 4 | `chromium`: `d66-*`; `recipes`: `d6*`, `stop*`, `slow-network` (the leave warning) | 56 | 0 | 0 | 0 | 7.4 | — | Stop 7b |
| 2027-01-01 07:43 | local | a247fa26 (committed after) | 1, then default | `ingredients-solo`: `d73-abv-tolerance`; then `7bf` "gap 8" | 4 | 0 | 0 | 0 | 0.3 | — | Stop 7b. `pnpm typecheck` clean, `pnpm lint` 0 errors, vitest 1,132, `pnpm build`, the selector log check, and `pnpm e2e --dry-run` (exit 0) |
| 2027-01-01 07:44 | local | a247fa26 (committed after) | ExUnit | all, alone | 4,308 | 0 | 0 | 0 (1 excluded) | 7.3 | 940932 | Stop 7b |
| 2027-01-01 08:08 | local | 26547226 (committed after) | 4 | `production`: the 20 specs that use Undo start | 160 | 0 | 0 | 0 | 9.6 | — | Stop 7c. `pnpm typecheck` clean, `pnpm lint` 0 errors, vitest 1,132, the selector log check, and `pnpm e2e --dry-run` (exit 0) |
| 2027-01-01 08:17 | local | 26547226 (committed after) | ExUnit | all, alone | 4,309 | 0 | 0 | 0 (1 excluded) | 7.2 | 567159 | Stop 7c |
| 2027-01-01 09:08 | local | 55921877, after a reload | 4 | `pnpm e2e --changed` (chose the full suite) | 1,500 | 0 | 0 | 0 (3 skipped) | 71.6 | — | After Stops 7b and 7c. Recorded as the last passed run. Water salts 0 → 0. `rockcut-ui/e2e-results/20270101-090845/` |
| 2027-01-01 12:13 | local | 794a145a's app code, tests uncommitted | default | `production`: `d73-stop7d` | 2 | 12 | 0 | 0 | 0.9 | — | Stop 7d, before the fixes: the 12 failed as meant |
| 2027-01-01 12:14 | local | uncommitted (895b409a's tree) | default | the same | 11 | 3 | 0 | 0 | 2.1 | — | Three test faults: a value typed that was already stored (two), and a field filled before the leave question had closed |
| 2027-01-01 12:16 | local | uncommitted (895b409a's tree) | default | the same, "gap 16" and "gap 17" | 4 | 0 | 0 | 0 | 0.2 | — | |
| 2027-01-01 12:18 | local | 895b409a | 4 | (stopped) | — | — | — | — | — | — | Stopped by hand in its first minute: its log wasn't being kept. No `[TEST-TEMP]` batches left behind |
| 2027-01-01 12:18 | local | 895b409a, tests as 7b19004e | 4 | `production`: every `d66-*`, `d69-*`, `d72-*`, `d73-*`, and `batches` | 259 | 1 | 0 | 0 | 15.9 | — | Stop 7d, `--no-deps`; `d69-batch-page:321` (see Stop 7d). Log `/tmp/claude-501/pwlogs/s7d-named.log`, with the next two |
| 2027-01-01 | local | 895b409a | 4 | `recipes`; `d66-*` in `app` and `devices`; `task-board-d69-warnings`, `route_gating`, `d63-fix-1`, `d63-stop-0`, `d64` | 164 | 0 | 0 | 0 | 14.0 | — | Stop 7d, the others that open a turn or the list |
| 2027-01-01 | local | 895b409a | default | `ingredients-solo`: `d73-abv-tolerance` | 2 | 0 | 0 | 0 | 0.1 | — | Stop 7d |
| 2027-01-01 12:48 | local | 895b409a | 1 | `production`: `d69-batch-page:321` | 1 | 0 | 0 | 0 | 0.2 | — | Stop 7d, the one rerun. `pnpm typecheck` clean, `pnpm lint` 0 errors, vitest 1,144, `pnpm build`, the selector log check, and `pnpm e2e --dry-run` (exit 0) |
| 2027-01-01 17:14 | local | 309d5317's app code, tests uncommitted | default | `production`: `d73-stop7e` | 1 | 10 | 0 | 0 | 0.7 | — | Stop 7e, before the fixes: the 10 failed as meant |
| 2027-01-01 17:17 | local | uncommitted (53b11d8e's tree) | default | `production`: `d73-stop7e`, `d73-stop7d`, `d66-readings` | 30 | 0 | 0 | 0 | 1.6 | — | Stop 7e, `--no-deps` |
| 2027-01-01 17:19 | local | uncommitted | default | `production`: `d73-stop7e`, and a throwaway spec | 13 | 0 | 0 | 0 | 0.7 | — | Stop 7e; "the turn is gone" added. The throwaway spec looked at a refused check-off |
| 2027-01-01 17:21 | local | 97d86969 | 4 | `production`: every `d66-*`, `d69-*`, `d72-*`, `d73-*`, and `batches` | 272 | 0 | 0 | 0 | 16.5 | — | Stop 7e, `--no-deps`; log `/tmp/claude-501/pwlogs/s7e-named.log`, with the next two |
| 2027-01-01 | local | 97d86969 | 4 | `recipes`; `d66-*` in `app` and `devices`; `task-board-d69-warnings`, `route_gating`, `d64` | 167 | 0 | 0 | 0 | 15.2 | — | Stop 7e, the others that open a turn or use a changed file |
| 2027-01-01 | local | 97d86969 | default | `ingredients-solo`: `d73-abv-tolerance`, `d63-stop-3` | 21 | 0 | 0 | 0 | 1.0 | — | Stop 7e. `pnpm typecheck` clean, `pnpm lint` 0 errors, vitest 1,150, `pnpm build`, the selector log check, and `pnpm e2e --dry-run` (exit 0) |
| 2027-01-01 | local | 8ac90302's app code, tests uncommitted | default | `production`: `d73-stop7e`, the 3 new | 1 | 2 | 0 | 0 | 0.4 | — | Stop 7e follow-up, before the fix: the 2 failed as meant |
| 2027-01-01 | local | uncommitted (0a4bd7e4's tree) | default | the same | 3 | 0 | 0 | 0 | 0.9 | — | |
| 2027-01-01 18:00 | local | b47b7655 | 4 | `production`: `d73-stop7e`, `d73-stop7d`, `d66-readings`, `d73-turn-times`, `d73-stop7b-turn` | 54 | 0 | 0 | 0 | 3.4 | — | Stop 7e follow-up, `--no-deps`; log `/tmp/claude-501/pwlogs/s7e2-named.log`. `pnpm typecheck` clean, `pnpm lint` 0 errors, vitest 1,150, `pnpm build`, the selector log check, and `pnpm e2e --dry-run` (exit 0) |
| 2027-01-01 | local | 4d9c82e5's app code, tests uncommitted | default | `production`: `d73-stop7e`, the 8 of part 3 | 0 | 8 | 0 | 0 | — | — | Stop 7e part 3, before the fix: 7 failed as meant; "put back" first on the test's own field name (it used the wrong amount box). Two runs before it: expired sign-ins, then wrong row ids |
| 2027-01-01 | local | uncommitted (45166673's tree) | default | `production`: `d73-stop7e` | 22 | 1 | 0 | 0 | 1.4 | — | The un-started turn: the test looked for a line that goes with the start |
| 2027-01-01 | local | uncommitted (45166673's tree) | default | the 8, and a throwaway spec | 9 | 0 | 0 | 0 | 0.7 | — | The throwaway spec looked at a refused pitch |
| 2027-01-01 20:54 | local | 5fa24f16 | 4 | `production`: every `d73-*`, `d72-*`, and `d66-*` | 214 | 0 | 0 | 0 | 12.3 | — | Stop 7e part 3, `--no-deps`; log `/tmp/claude-501/pwlogs/s7e3-named.log`. `pnpm typecheck` clean, `pnpm lint` 0 errors, vitest 1,150, `pnpm build`, the selector log check, and `pnpm e2e --dry-run` (exit 0) |
| 2027-01-01 | local | fa8b2c47's app code, tests uncommitted | default | `production`: `d73-stop7e`, the new one | 0 | 1 | 0 | 0 | — | — | Stop 7e part 4, before the fix: failed as meant |
| 2027-01-01 21:10 | local | uncommitted (16aaccc1's tree) | 4 | `production`: `d73-stop7e`, `d73-stop7b-turn`, `d72-lines` | 45 | 0 | 0 | 0 | 3.0 | — | Stop 7e part 4, `--no-deps`; log `/tmp/claude-501/pwlogs/s7e4-named.log`. `pnpm typecheck` clean, `pnpm lint` 0 errors, vitest 1,150, `pnpm build`, the selector log check, and `pnpm e2e --dry-run` (exit 0) |
| 2027-01-01 21:14 | local | bcc58f8d, after a reload | 4 | `pnpm e2e --changed` (narrow: 1,214 tests) | 1,212 | 0 | 0 | 0 (3 skipped) | 54.3 | — | After Stops 7d and 7e. Recorded as the last passed run. Water salts 0 → 0. `rockcut-ui/e2e-results/20270101-211416/` |
| 2027-01-01 23:38 | local | 8d50ca8b's app code, tests uncommitted | default | `production`: `d73-stop7f` | 2 | 8 | 0 | 0 | 0.8 | — | Stop 7f, before the fixes: the 8 failed as meant; the 2 are Added at's |
| 2027-01-01 23:41 | local | uncommitted (40eac8dc's tree) | default | the same | 8 | 2 | 0 | 0 | 0.7 | — | Test faults: a row's message expected in view after another row was worked on |
| 2027-01-01 23:42 | local | uncommitted (40eac8dc's tree) | default | the same | 10 | 0 | 0 | 0 | 0.8 | — | |
| 2027-01-01 23:44 | local | uncommitted (40eac8dc's tree) | default | the same, "midnight" (new) | 1 | 0 | 0 | 0 | 0.1 | — | `pnpm typecheck` clean, `pnpm lint` 0 errors, vitest 1,150, `pnpm build`, the selector log check, and `pnpm e2e --dry-run` (exit 0) |
| 2027-01-02 00:12 | local | 89a9dc2d | 4 | `production`: every `d73-*` and `d72-*`, `d66-readings`, and `d66-brew-turn` | 191 | 0 | 0 | 0 | 11.3 | — | Stop 7f, `--no-deps`; log `/tmp/claude-501/pwlogs/s7f-named.log` |
| 2027-01-02 00:24 | local | ead0a7bc, after a reload | 4 | `pnpm e2e --changed` (narrow: 448 tests) | 442 | 0 | 0 | 0 (7 skipped) | 22.5 | — | After Stop 7f. Recorded as the last passed run. Four `d69-batch-page` tests skipped themselves: they need 30 minutes of the day. Run alone at 00:48, see the next row. `rockcut-ui/e2e-results/20270102-002450/` |
| 2027-01-02 00:48 | local | ead0a7bc | 2 | `production`: `d69-batch-page:201`, `:241`, `:257`, `:321` | 4 | 0 | 0 | 0 | 0.3 | — | `--no-deps`; the four that had skipped |
| 2027-01-02 00:51 | local | f92da53d's app code, tests uncommitted | default | `production`: `d73-stop7g` | 1 | 7 | 0 | 0 | 0.4 | — | Stop 7g, before the fix: 6 failed as meant; the tablet's batch page one first on the test's own check, then, run alone, as meant |
| 2027-01-02 00:56 | local | uncommitted (0c855495's tree) | default | the same, "refused" added | 9 | 0 | 0 | 0 | 0.4 | — | `pnpm typecheck` clean, `pnpm lint` 0 errors, vitest 1,150, `pnpm build`, the selector log check, and `pnpm e2e --dry-run` (exit 0) |
| 2027-01-02 00:57 | local | 81fad05e | ExUnit | all, alone | 4,309 | 6 | 0 | 0 (1 excluded) | 7.5 | 287095 | Stop 7g; the 6 are from the hour (see Stop 7g). Log `/tmp/claude-501/pwlogs/s7g-mix.log` |
| 2027-01-02 01:05 | local | f92da53d, in a worktree of its own | ExUnit | the 6 | 0 | 6 | 0 | 0 | — | 451322 | The same 6 fail without the change |
| 2027-01-02 01:06 | local | 81fad05e | 4 | `production`: every `d73-*` and `d72-*`, `d66-brew-turn`, `d66-batch-page`, `d66-brew-entry`, and `d69-batch-page` | 216 | 1 | 0 | 0 | 12.4 | — | Stop 7g, `--no-deps`; `d73-ferm-chart:139`, and again alone (see Stop 7g). Log `/tmp/claude-501/pwlogs/s7g-named.log` |
| 2027-01-02 01:19 | local | 27311b0d (committed after) | 1, then default | `production`: `d73-ferm-chart`, then `d73-stop7g` | 11 | 0 | 0 | 0 | 0.5 | — | The chart spec fixed; the worker's brewer1 was still on SG. `pnpm typecheck` clean, eslint 0 errors, the selector log check |
| 2027-01-02 01:23 | local | 66eeea1d, after a reload | 4 | `pnpm e2e --changed` (narrow: 569 tests) | 567 | 0 | 0 | 0 (3 skipped) | 26.4 | — | After Stop 7g. Recorded as the last passed run. Water salts 0 → 0. `rockcut-ui/e2e-results/20270102-012302/` |

## Narrow runs

Matt's trial (D73 and the next two deliverables): one row per `pnpm e2e` run of the suite. The rule is in
`rockcut-ui/tests/RUNNING.md`. **Misses:** for a full run, every real failure in a spec the narrow runs since the last full
run didn't select.

| When (Denver) | SHA | Base | Narrow or full | Tests selected | Min | Failures | Misses (full runs) |
|---|---|---|---|---|---|---|---|
| 2026-12-31 10:23 | e775a8b9 | b7f0f33b (`develop...HEAD`, the old rules) | full (`--changed` chose it) | 1,452 with `setup` | 65.1 | 2: `gantt.spec.ts:46`, `:64`, day-old sample data | none: no narrow run before it, and neither failure was real |
| 2026-12-31 11:46 | 38fcd2dd (range ends at bb02f946) | b95556ef (the range given) | narrow | 466 | 26.7 | 0 | — |
| 2026-12-31 13:02 | d9f78a21 | 5729fd73 (the last passed run, by hand) | full (`--changed` chose it: `scripts/e2e.mjs`, `seeds/synthetic.ex`) | 1,462 with `setup` | 67.4 | 1: `d69-batch-page.spec.ts:442`, cause not found; 20 of 20 alone | none known: the failure isn't tied to a change since the last full run |
| 2026-12-31 16:26 | 29a98905 | 7170d059 (the last passed run, by hand) | full (`--changed` chose it: `codedApi.ts`, `authz.ex`, `authz/device.ex`, and one more) | 1,475 with `setup` | 74.8 | 0 | none: no failures |
| 2026-12-31 17:50 | d00cf7a9 | 29a98905 (the last passed run) | narrow | 434 with `setup` | 35.6 | 4: `d66-readings.spec.ts:150`, `:201`, `:226`, `d66-yeast.spec.ts:160`; a slow API for about three minutes, and 11 of 11 on the rerun | — |
| 2027-01-01 00:03 | 0e1faf44 | — | full (the gate) | 1,483 with `setup` | 61.4 | 4: `d72-shell.spec.ts:529`, `:561` (two), `gantt-outages.spec.ts:72` | none counted: no app fault. The 17:50 narrow run had selected `d72-shell` but not `gantt-outages`, whose cause (the new tank rows) came after it, in Stop 6 |
| 2027-01-01 09:08 | 55921877 | c95a11c8 (the last passed run) | full (`--changed` chose it: `api.ts`, `codedApi.ts`, `seeds/synthetic.ex`, and three more) | 1,503 with `setup` | 71.6 | 0 | none: no failures |
| 2027-01-01 21:14 | bcc58f8d | 55921877 (the last passed run) | narrow | 1,215 with `setup` | 54.3 | 0 | — |
| 2027-01-02 00:24 | ead0a7bc | bcc58f8d (the last passed run) | narrow | 449 with `setup` | 22.5 | 0 | — |
| 2027-01-02 01:23 | 66eeea1d | ead0a7bc (the last passed run) | narrow | 570 with `setup` | 26.4 | 0 | — |

Stop 6 had no `pnpm e2e` run of the suite: named files only, as its brief says.

**Findings for the end of the trial**

- **`area-brew-day` takes any change under `pages/batches/fermentation/`.** In the 17:50 run, moving one box on the Fermentation screen
  selected 239 `production` tests, many of them about the turn screen, which imports none of the changed files. `impact.ts` is
  left as it is until the trial ends (the lead, 2026-12-31).
