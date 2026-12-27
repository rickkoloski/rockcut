# D66 builder brief: Stop 3 (readings, gravity, IBU)

2026-12-16 · lead → builder.

## Read first

- **Spec (approved):** `docs/current_work/specs/d66_brew_day_spec.md`: §2 decisions 8, 12, 13, 18–21, **§5.2
  (items 2, 5–10), §5.4, §5.5, §5.6, §5.7, §8**, §6.1 (a recipe-less turn), §11, §15 "Brewing a turn"
  (the readings, sugar, IBU and turn 2 bullets), §16, §17 L2, L8, L9, L11, L12, L13, L18. Skim the rest;
  **this brief covers Stop 3 only**.
- **Plan:** `docs/current_work/planning/d66_brew_day_plan.md`: "Shape" → "Readings, gravity, IBU", "Stops"
  (Stop 3), "Risks".
- **Record:** `docs/current_work/stepwise_results/d66_brew_day_COMPLETE.md`: Stop 2's section and its
  "Notes for Stop 3".

Stop after Stop 3 and report. Stop 4 (yeast) comes as its own brief.

## Where and how

Same rules as Stop 0's brief ("Where and how" in `d66_builder_brief_stop0.md`), plus Stop 2's: a commit's
task number is the task it is for, or just "D66"; **one `mix test` at a time** on the test DB. Never paste
recipe data from `reference/` into code, tests, commits or the record; fixtures are made-up `[SEED]` /
`[TEST-TEMP]` rows.

**No full-suite Playwright runs**: run the specs you add or change, and the existing specs on screens you
change. The lead runs the full suite after Stop 5. Stop 2's review found a regression that a changed
screen's other specs would have caught (13a and `d63-fix-1`), so for every UI file you touch, run the specs
`impact.ts` couples to it, not only your own.

## Lead answers carried in (Matt, 2026-12-16)

- **LEAD 5 (Stop 2):** **Add line** on a turn of a batch with **no recipe** (L8: "readings and Add line
  only") is built in this stop. The record's "Line moves … Stop 3" note was a misreading and is corrected:
  it means Add line, not moving lines between sections or turns.
- LEAD 2 (No brew record on every batch), LEAD 3 (per-line staleness), LEAD 4 (Undo start) and LEAD 6 are
  done; keep them working.

## Do

### A. Readings (API)

1. **Migration:** `brew_turn_readings` (turn, key, value, unit, at, by, device; history kept: a change adds
   a row or keeps the old value in `turn_events`, per L18). One list of reading keys in `Recipes.BrewLog`
   (the sheet's time and reading rows plus `flame_out_gravity`, `post_boil_ph`, `knockout_volume`; kettle
   fill keys `fill_<bbl>_{grant_ph, grant_gravity, kettle_ph, kettle_gravity}` from the 3rd bbl to
   ceil(pre-boil volume), L11), so the screen, the sheet and validation share it. Kettle-salt timing stays on
   the salt check (Stop 2). List the migrations for the lead in the report.
2. **One source for OG, volume and knockout volume.** Stop 2's `finish_turn` reads the turn's `actual_og` and
   `knockout_volume_bbl`, and `undo_start`'s `readings?/1` reads the turn's columns. After this stop both
   read the readings table (Undo start is refused when the turn has any reading). Keep the old turn columns
   only as far as the old `BrewTurnDialog` needs them until Stop 5; say in the report which you kept.
3. **Writes:** `BrewDay.set_reading/4` (and clear) in one `BEGIN IMMEDIATE` transaction, the same holder,
   staff code and device rules as a check, with a `client_id` and per-reading staleness like Stop 2's checks
   (LEAD 3). Time rows take **Now** or an edited time, as Denver wall-clock (L2). Values go through
   `Brewing.Ranges` (gravity stored as **SG**, temps °F, volumes bbl, pH). Authz `{:brew_turn, _}` gains
   the reading actions; `Authz.Device` and every route suite get the new routes (`authz_parity/`,
   `device_route_matrix_test.exs`, `wrong_type_ids`, `missing_parent_sweep_test.exs`, `param_ids.ex`).
4. **Add line on a recipe-less turn (LEAD 5, L8):** a turn of a batch with no recipe can add a brew-day line
   (product or ingredient, amount, Use and minutes); it is marked "added on brew day", is checked off and
   drawn like any other line (Stop 2's `check/4`), and shows in that turn's lines and the Brew Log. Reuse
   the batch copy's `added_on_brew_day` lines; don't create a second line store.

### B. Gravity, ledger, IBU, swap, sugar (pure first)

5. **°P and SG (§8, 4987):** expose `Recipes.Calc.plato/1` and `sg/1` to the client as `lib/gravity.ts`, the
   same cubic; one shared table of SG ↔ °P pairs tested by ExUnit and vitest. No other conversion anywhere.
6. **`Recipes.Ledger` (pure, new; decision 21, §5.5, L13):** turn → expected volume and extract at each point
   from the checked lines' lots (extract, moisture), with a measured gravity or volume overriding it from
   that point on; unfermentables follow the brand's attenuation; batch → blend of finished turns by extract
   and knockout volume. It calls `Recipes.Calc` for what they share. A different grain lot's extract changes
   the expected OG, never the lb (decision 8).
7. **IBU per lot (§5.6):** each hop line's IBU through `hop_line_ibu/7` at the drawn lots' weighted alpha
   (spill included; `weightedAlpha` in `lib/brewDay.ts` is the client's version for one line, so keep them
   agreeing), using the Brewery setting's equation; the turn's total and the batch's average.
8. **`Recipes.HopSwap` (pure, new; decisions 19, 20):** input: the turn's hop lines with state (checked or
   not, bittering or not), the target, `ibu_tolerance` (Brewery setting, default 2), the batch average;
   output: decision 19's suggestion set. Before the bittering is in: bittering 0 **and** reduce the
   over-target line, each a separate choice. After: the amount for the current addition (skip, keep, or a
   portion). Never negative, never applied by itself, nothing within tolerance. Turn 2+: **Recipe target**
   (default) or **Bring the batch average back**. One ExUnit test per branch.
9. **Bittering default prompt (decision 20):** after a brew-day hop lot change, offer "Change the recipe's
   bittering default to X lb to hit the brand IBU?"; Yes **makes a draft** on the recipe (never edits a
   published version). That brew-day change adjusts only that brew.
10. **Sugar calculator (decision 18, §5.7, L9):** a pure function in the ledger. After a pre-boil or
    end-of-boil gravity, when the expected OG is more than **0.5 °P** below target: lb of the chosen Sugar
    (those with an extract value, dextrose first) to close it, rounded to 0.5 lb. Accepting adds a kettle
    sugar line to this turn marked "added on brew day", ready to check off (the same path as item 4).

### C. The turn screen (UI)

11. **Reading sections** in the Stop 2 placeholders (`turn-section-*`), in Brew Log order: Mash and lauter
    (times and readings), Kettle fill (the rows of item 1), Boil (pre-boil volume, gravity, pH), Flame out
    (kettle volume, end-of-boil gravity, post-boil pH), Hop stand and whirlpool (times, hop stand temp),
    Knockout (start, OG, knockout pH, end, knockout volume, HeatX, ferm and set temps). Each reading shows
    its **target** at the right, as the printed sheet does. Each one saves on its own with Saving / Saved /
    Not saved + Retry, and the Stop 2 leave guard and phone Back cover readings too. Pitch stays a
    placeholder (Stop 4).
12. **`GravityField`** (new, shared; the batch page uses it in Stop 5): °P with SG beside it; accepts either;
    a unit toggle that remembers the person's last choice (`board_settings` per person, as the plan says; a
    device remembers its own); stores SG.
13. **Targets bar** (`turn-targets`): target and expected OG (°P with SG beside it), IBU (recipe target,
    this turn's actual so far, the batch average), SRM, volume into the fermenter. It updates after each
    check and reading.
14. **Swap prompt and sugar offer:** shown only when the pure functions say so; nothing changes until the
    brewer picks. "Aim for: Recipe target / Bring the batch average back" on turn 2+.
15. **Add line** (item 4) on a recipe-less turn. 360 px: no sideways scroll (6897 rules).

### D. Tests

16. **ExUnit:** readings (set, change with history, clear, ranges, staleness, idempotent `client_id`, device
    with a code only), Finish's list and Undo start reading the readings table, the ledger (override from a
    measurement, the batch blend, the grain extract case), IBU per lot with a spill, every HopSwap branch,
    the sugar calculator (threshold, rounding, product order), Add line on a recipe-less batch through to a
    check's movement, the °P ↔ SG table, parity rows and the route suites.
17. **vitest:** `lib/gravity.ts` against the same table; `weightedAlpha` agreeing with the API on the
    fixture.
18. **Playwright:** extend `d66-brew-turn.spec.ts` or add `d66-readings.spec.ts` for §15's readings bullets
    (pre-boil 13.2 °P at 8.3 bbl → sugar offer → accept → check it off → expected OG updates; end-of-boil
    1.059 SG typed → shown 14.5 °P; turn 2's Aim for choice), the brewhouse device entering a reading with a
    held code, Add line on a recipe-less batch, and 360 px. Per-worker `[TEST-TEMP]` rows; clean up through
    Undo start (clear readings first) and delete by exact id. Update `impact.ts`.

### E. Record

19. Stop 3 in the COMPLETE record: what changed, Runs rows, the Bundle row, the schedule read and NeedInput
    query counts (readings must not add a per-batch query), and notes for Stop 4.

## Checks

- `mix test` for touched files, then the full `mix test` once, alone (Stop 2 ended at 3,648).
- `mix compile --warnings-as-errors`; `pnpm typecheck` (never `pnpm tsc --noEmit`), `pnpm exec vite build`,
  `pnpm lint` (2 known errors), `vitest` (Stop 2: 698).
- Your new or changed Playwright specs: twice, green, at `--workers=4` where their project copies, plus the
  specs coupled to each UI file you touched, once.

## Report

Commits; counts; the migrations to run; the query counts; the bundle row; per item one line; anything Stop 4
should know. Questions for me as `LEAD:`. Keep it short.
