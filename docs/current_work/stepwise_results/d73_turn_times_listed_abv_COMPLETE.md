# D73: Turn times, listed ABV, and split-part removals — Complete

**Spec:** `docs/current_work/specs/d73_turn_times_listed_abv_spec.md`
**Plan:** `docs/current_work/planning/d73_turn_times_listed_abv_plan.md`
**Branch:** `d73-turn-times-listed-abv` (from `develop` @ `b7f0f33b`, PR #113 merged)
**Status:** **IN PROGRESS.** Stop 0 (carry-ins) built 2026-12-31. Stops 1–7 to come.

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

## Stop 2: entered later (spec §4.4)

Not started.

## Stop 3: ABV data, rules, setting, and packaging (spec §5, API)

Not started.

## Stop 4: ABV screens (spec §5.3–5.4)

Not started.

## Stop 5: removal on a split part (spec §6)

Not started.

## Stop 6: reseed and close-out

Not started.

## Stop 7: the gate

Not started.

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
| 2026-12-31 10:23 | local | e775a8b9 | 4 | `pnpm e2e --changed` (chose the full suite) | 1,447 | 2 | 0 | 3 | 65.1 | — | Stop 1; `gantt.spec.ts:46` and `:64` (P49–P51, P46) expect Crusher #42's "Set temp - 58°" due today. The seed was loaded 2026-12-30 13:15, so it was a day late; D73 doesn't touch the schedule. Not rerun after a reseed. `[TEST-TEMP]` water salts 3 → 4 (the D73 spec makes none; which spec left it wasn't traced). `rockcut-ui/e2e-results/20261231-102314/` |
