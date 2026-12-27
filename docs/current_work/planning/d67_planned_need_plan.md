# D67: Planned Need — Plan

2026-12-09 · lead. **Spec:** `specs/d67_planned_need_spec.md` (approved by Matt 2026-12-09, `dbc1ae2`;
L1–L16 reviewed). **Branch:** `d67-planned-need`, from `develop` @ `c89ad64`. The builder works in
`~/src/rockcut`. Never push, merge or check out; the lead lands each stop.

**Local-only references (git-excluded, never commit, never paste recipe data into briefs or commits):**
`docs/current_work/reference/d68_recipes_import.json` (the 19 recipes), `Recipes Current.xlsx`. Tests use
made-up `[SEED]` / `[TEST-TEMP]` recipes only.

## Where things are (as of `c89ad64`)

- **Batches:** `brewing/batch.ex` (`brand_id`, `template_id`, `volume_bbl`, `brew_two_days`, `pencilled`,
  `split_parent_id`, `part_number`, `status`); production context `production/batches.ex` (`plan/1` ~220,
  `update/2` ~717, `copy_steps!/4` ~383: a two-day brew gets "1 of 2" and a linked "2 of 2" the next day,
  `shift/3`, `delete_planned/1`); `splits.ex`, `parts.ex`, `batch_changes.ex`, `undo.ex`.
- **Schedule read:** `production/schedule.ex` `load/3` reads everything in **one transaction** (D71
  probe 9) and calls `Flags.compute(world, signoffs)` (`flags.ex` ~56: a list of flag functions, then
  `mute/2` for pencilled batches, `with_signoff/2`, sort). Flags are keyed and signed (`signature/1`).
  Controller `production_schedule_controller.ex`; JSON in `json_helpers.ex` (~703 batch fields).
- **Gantt UI:** `pages/production/Gantt/` — `PlanBatchDialog.tsx` (Add/plan), `BatchDialog.tsx` (batch
  detail and edits), `FlagsDialog.tsx`, `GanttPage.tsx`, `TaskListPanel.tsx`, `flows.tsx`.
  Old Edit Batch: `pages/batches/BatchFormDialog.tsx` + `BatchDetail.tsx` (6285).
- **Recipes (D68):** `recipes.ex` (`publish/4` ~460 takes the number in `BEGIN IMMEDIATE` and drops the
  draft name; `discard/3` ~519 drafts only; `update_recipe/2`), `recipes/version.ex` (`label/1`: number when
  published), `recipes/line.ex` (`@uses` ~17; `day` 0–365 for dry hop and Use = fermenter lines; the
  bittering rule ~138), `recipes/calc.ex` (pure; `utilization/5` per use ~495, `rc_2026_ibu/7` boil only,
  `hop_line_ibu/7` for hand checks), `recipes/calc_input.ex` (`build/1`, `settings/1`, expected lots),
  `recipes/import.ex` (`Release.import_recipes/2`). UI `pages/recipes/RecipeEditorPage.tsx`,
  `sectionColumns.tsx` (`minOrDayColumn`), the Brew Log page.
- **Inventory (D60–D65):** `ingredients/movement.ex` (table `inventory_movements`, kinds `opening received
  used traded_out traded_in loaned_out loaned_in count`; counts write signed differences),
  `ingredients/inventory.ex` (`on_hand_by_lot/1`, `on_hand_by_product/1`, `stock_by_product/1`,
  `allocate/3` oldest-first or a lot, `create_movement/3`, `pitch/3`, `count/3`, `sync_status!/1`),
  `orders.ex` (receiving `allocations!/4` ~568), `reorder.ex` (To order ~80–118), `use_order.ex`
  (`use_order/2`, `sort/1`), `valuation.ex`, `products.ex`, lots in `brewing/ingredient_lot.ex`.
  UI `pages/ingredients/`: `ProductPage`, `IngredientDetail` + `UseOrderSection`, `MovementDialog`,
  `CountDialog`, `ReceiveDialog`, `ToOrderPage`, `TotalsPage`, `OrderPage`, lot dialogs.
  **21 lib files and 22 test files** mention movements: Stop 3's footprint.
- **Brewery settings:** `brewery_settings/settings.ex` (`@numbers`/`@starts`, `ibu_equation`),
  `BrewerySettingsPage.tsx`.
- **Seeds:** `seeds/synthetic.ex` (`Release.seed_synthetic/0`, the DEV reseed that times out after a full
  DEV run).
- **Route suites that fail the build when a route is missing:** `authz_parity/`, `device_route_matrix_test.exs`,
  `wrong_type_ids` sweep, `missing_parent_sweep_test.exs`, `param_ids.ex`.
- **Tests:** `rockcut-ui/tests/impact.ts` (couplings, `KNOWN_FLAKES`, `SHARED_STATE`, `COPYING_PROJECTS`
  = `production`, `brewery-board`; per-worker copies from D71).

## Shape

### Planned need: one pure module, one read
- `RockcutApi.Planning.Need` is **pure** (like `Recipes.Calc`): input = the counted batches (each with
  its turns by day, use days, lines resolved to product or hop variety + form, lot preference, any
  substitution), the stock (on hand per lot **per location**, not expired), the hop use lists, the "Ready to
  use" settings and today; output = per batch line the draws (lot, location, amount), the short amount, and
  the flags (`ingredient_short`, `not_ready_to_use`, `volume_mismatch`), plus per product the planned need
  with its batch list.
- `Planning.NeedInput.build/1` gathers that in a **fixed number of queries** (batches + steps, versions'
  lines, stock grouped by lot and location, use lists, settings), never per batch. Line amounts come from
  `Recipes.Calc` (auto amounts for Whirlfloc, Clarity Ferm, zinc, Amylo) once per **version**, cached
  for the request.
- **Callers:** the schedule read (`Schedule.load/3`, inside its transaction, so flags and need see the same
  moment), To order (`Reorder`), product and Use order pages, the batch Need tab. One computation per
  request.
- **Budget:** Stop 0 measures the schedule read; Stop 4 must stay within +20 % of the Stop 0 figure on
  the seeded data and on a copy with the 19 recipes on every planned batch. If it can't, a per-request
  memo first; an ETS cache invalidated by writes only if measured necessary (and decided with Matt).
- **ExUnit first** (Stop 4): order by use day / brew day / P-number, spill through the use list, lot
  preference first, substitutions, turns by day, split shares, pencilled never counted, the L5 interim
  rule, locations and the Ready to use rule, rounding (L16).

### Data (migrations)
1. **Stop 1:** recipe line Use `first_wort` (the `@uses` list; no column change), the bittering check
   ("Boil or First Wort"), versions keep `name` on publish (unique per recipe across drafts and published;
   a migration step for existing published rows: none have names), `recipe_notes` (recipe_id, text,
   inserted_at, user). Brewery settings: `first_wort_factor` (1.10, 1.00–1.50, 2 dp).
2. **Stop 2:** `batches.recipe_version_id`, `batches.turns`, `batches.day_one_turns`, with checks (turns
   1–3; day_one_turns 0..turns and null unless two-day).
3. **Stop 3:** `stock_locations` (seeded Warehouse, On-site); `inventory_movements.location_id`, filled by
   the lot's category (grain and hops → Warehouse, everything else → On-site), then NOT NULL; kind `moved`;
   `location_readiness` (category key, location_id, available) + per-category lead time (seeded per spec
   §8.3). Reversible; the migration test covers the fill rule.
4. **Stop 5:** `product_substitutes` (product_id, substitute_product_id, position; grain only),
   `batch_substitutions` (batch_id, recipe_line_id, product_id, amount).

### Locations: keep totals untouched
- Every existing reader of on hand keeps summing **all** movements of a lot, so totals, valuation, To order
  and Totals don't change. Location is **added** to reads (on hand per location) and **required** on
  writes: `create_movement/3` (default per spec §8.2), `count/3` (per location; differences written to that
  location only), `pitch/3`, receiving (`allocations!` gets a location per allocation), opening, trades,
  loans, yeast and D64 paths that write movements, `allocate/3` (which location to draw from: the one with
  the most on hand, then spill).
- **Move** = two `moved` rows (out, in) in one `BEGIN IMMEDIATE` write, refusing more than is there.
- Stop 3 starts by listing every write path (grep `insert_movements!`, `create_movement`, `Movement.`)
  in the brief's report, so none is missed.

### Recipe on the batch
- `Batches.plan/1` and `update/2` take `recipe_version_id`, `turns`, `day_one_turns`; defaults per spec
  §4.2 computed on the server too (the client shows them). A brewed batch refuses a recipe change (422
  sentence). Changing brand clears the recipe. Undo (D47) restores them like other batch fields.
- **Publish → Move batches:** `publish/4` answers the list of unbrewed batches on earlier versions of the
  same recipe; a second call `POST /api/recipe_versions/:id/move_batches` `{batch_ids}` moves the ticked
  ones and writes their History lines. The editor shows the dialog after a publish that returned batches.
- `Release.attach_recipes/1` (dry-run by default) for the prod release (L15); written and tested in Stop 2,
  run only at the D66/D67/D68 release.

### First Wort
- `Calc.utilization/5`: a `first_wort` line = the boil clause at `t = boil_min` (modified Tinseth: boil
  integral + after-flame-out from `boil_min`), × `first_wort_factor`; `rc_2026_ibu` with `t = boil_min` ×
  factor (L1). Bittering suggestion solves through the same function. ExUnit pins the Enos-shaped check
  with a made-up recipe (2 lb at 3.5 % in a 120-minute boil: full boil 6.58, × 1.1 7.24 on that shape is
  the lead's reference; the fixture uses its own made-up numbers).
- Brew Log: First Wort rows first, "First Wort (in the kettle during lauter)".

### Flags and fix buttons
- New flag functions in `flags.ex` read the need output from `world` (no queries inside `Flags`).
  Signatures: `ingredient_short` = product (or variety + form), short amount, day; `not_ready_to_use` =
  category, day, lots and amounts not ready; `volume_mismatch` = volume, turns, yield. Pencilled batches
  muted by the existing `mute/2`.
- Fix buttons are client flows (`flows.tsx`) opening existing dialogs with values filled: Add to an order
  (`OrderDialog` on the supplier's single open order or a new one, L8), substitute picker (new), the
  batch's Recipe picker, the move hint, lot **Move**, Change turns / Set volume.

### To order
- `Reorder` gets planned need from `Planning.Need` (one call for all products on the page); formula per
  spec §7; products with no minimum get a To order when need exceeds on hand + on order. Hops: need split
  across products by the use list (L9). `ToOrderPage` and `TotalsPage` add the Planned need column and
  its batch list; Copy (TSV) includes it.

### Stop 0 details
- **6285:** `BatchFormDialog` and its API path stop requiring `batch_number` for planned batches and
  split parts; ExUnit + Playwright.
- **Schedule fetch:** time `Schedule.load/3` by part (queries, `Flags.compute`, JSON) locally on a reseeded
  DB and on DEV (server timing logs, no tokens printed); fix what dominates; record before/after in the
  COMPLETE doc's Runs table. This sets the Stop 4 budget.
- **Reseed timeout:** split `seed_synthetic()` into stages, each in its own transaction under 15 s on DEV
  (or a per-call timeout if splitting is unsafe), with a note in `RUNNING.md`. Lead files the PortableMind
  task.
- **`impact.ts`:** couplings recipes ↔ production and ingredients ↔ production (and the reverse), new spec
  folders as they appear.

## Stops

0. **Carry-ins** (spec §3): 6285, the schedule fetch (budget), the reseed, `impact.ts`. No new tables.
1. **Recipe additions** (§9): First Wort (line, Calc, bittering, Brew Log, settings field), version names
   kept and renamed, delete version (option b, `recipe_notes`). Editor UI.
2. **Recipe on the batch** (§4): fields, Plan/Edit dialogs (Gantt and the old Edit Batch), turns by day,
   Publish → Move batches, `Release.attach_recipes/1`, `[SEED]` planned batches given recipes.
3. **Locations** (§8.1–8.2): table, migration fill, every movement write path, Move, counts and receiving
   by location, Locations list, Ready to use settings page (no flag yet).
4. **Planned need + To order** (§5, §7): `Planning.Need` + input, the batch Need tab, product / Use order
   need, To order column; the budget check.
5. **Flags + fixes + substitutes** (§6, §8.3, §4.2 mismatch): three flags, fix buttons, grain substitutes
   and batch substitutions.
6. COVERAGE, then the gate: full local gate → local QA (360 px, slow network, two people on one batch,
   every screen by tapping through, destructive steps by exact id on `[TEST-TEMP]` rows) → DEV: delete the
   Galactic test recipe, import the 19 recipes, scale up, reseed, `pnpm e2e --workers=2`, DEV QA.

Each stop ends with a report to the lead and gets its own brief; the builder is cleared between stops
unless its context is small. Full local Playwright after Stops 2, 3 and 5 (each touches shared code);
`--changed` in between.

## Risks

| Risk | Guard |
|---|---|
| Schedule read gets slow (need + three flags in every read) | Stop 0 budget; one `NeedInput` with fixed queries; Stop 4 measured on seeded data and on the 19-recipe copy |
| A movement write path misses its location (NOT NULL fails at runtime) | Stop 3 lists every path first; the column is NOT NULL so a miss fails ExUnit, not prod; full ExUnit + Playwright `ingredients` project |
| Totals or valuation change by accident | Readers keep summing all movements; ExUnit snapshot of Totals and valuation before/after the migration on the seed |
| The migration's fill rule is wrong for a category | Migration test per category key (Grains, Hops, Sugars and Extracts, Fruits, Spices & Flavorings, Other Consumables) |
| Need differs between Gantt, To order and the product page | One module, one input builder; ExUnit asserts the same product total from each caller |
| Flags reopen on every read (unstable signature) | Signatures from stable values only (ids, rounded amounts, dates); ExUnit re-reads twice |
| Real recipe data leaks into git or a brief | Import file stays git-excluded; fixtures made up; lead checks `git diff` for workbook names before each landing |
| The DEV reseed or cleanup removes the imported recipes | Check what `seed_synthetic()` deletes before the DEV import; import after the reseed, and keep `[SEED]`/`[TEST-TEMP]` cleanup to its own names |
| 4-worker `production` runs collide on shared stock | New production tests use per-worker products/lots or `[TEST-TEMP]` items of their own; shared seeds go in `SHARED_STATE`; D71 copies for personas |
| A run crossing midnight | Don't start a full run after 23:00 Denver |

## Release
D67 doesn't release alone: D66, D67 and D68 go to prod together (decision 18). The train's release plan
carries: the pre-release snapshot; read-only checks (recipe tables empty, movements count, no location
column yet); the recipe import, then `Release.attach_recipes(dry_run: false)` (L15); Matt's checks (a
planned batch's Need, To order, a hop not-ready flag). Rollback = the snapshot, then the previous images.
