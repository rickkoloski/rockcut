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

Not started.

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
