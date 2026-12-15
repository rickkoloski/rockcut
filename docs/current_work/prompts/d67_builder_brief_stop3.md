# D67 builder brief: Stop 3 (locations)

2026-12-10 · lead → builder.

## Stop 2, from the lead's side

Accepted (`c89ad64`..`604647a`). The lead ran the full local Playwright on 2026-12-10 after a reseed:
**1,181 passed, 2 failed, 0 flaky, 5 skipped** (59.4 min). Both failures were in
`d67-batch-recipe.spec.ts` (`:104`, `:161`) and had one cause: `BatchRecipeSection.tsx` put
`data-testid="batch-recipe"` on its outer box, and `RecipeFields` gives the Recipe select the same id, so
`getByTestId('batch-recipe')` broke strict mode. The lead renamed the outer box to `batch-recipe-section`
(`b02a5c9`); the spec reran green (8 passed, 2 `fixme` skipped). Add the full run and the rerun to the
COMPLETE doc's Runs table and a line in Stop 2's section.

**Lesson for this stop:** when a component takes a `testId` prefix, never give its wrapper an id that the
prefix also produces.

## Read first

- **Spec:** **§8.1–8.2**, §8.3 (only its settings bullets: the page is in this stop, the flag isn't), §2
  decisions 10–12, §11 (the "Move stock…", "Locations list", and "Ready to use settings" rows), §13, §15
  **"Locations"** (and "Ready to use" for what the settings must later support), §17 **L11, L12**.
- **Plan:** "Data (migrations)" item 3, "Locations: keep totals untouched", the Risks rows on movement
  write paths, totals and valuation, and the fill rule.
- **Lead decisions 1, item 4** (the recipe editor's product-list fetches): `prompts/d67_lead_decisions_1.md`.
- **COMPLETE doc:** Stop 0–2 sections and "For Stop 3".
- **D60–D65 code:** `ingredients/movement.ex`, `ingredients/inventory.ex` (`on_hand_by_lot/1`,
  `on_hand_by_product/1`, `stock_by_product/1`, `allocate/3`, `create_movement/3`, `pitch/3`, `count/3`),
  `orders.ex` (`allocations!/4` ~568), `reorder.ex`, `use_order.ex`, `valuation.ex`; UI
  `pages/ingredients/` (`ProductPage`, `IngredientDetail`, `UseOrderSection`, `MovementDialog`,
  `CountDialog`, `ReceiveDialog`, `TotalsPage`, the lot dialogs, `IngredientsList`'s settings gear).

Same "Where and how" rules as Stop 0 (`d67_builder_brief_stop0.md`). **Migrations:** commit the migration
on its own first and tell me; I back up the dev DB, migrate, and restart the API before your schema
changes load. **Playwright:** you may run your own new specs and `pnpm e2e --changed`, but not the full
suite (the lead runs it after this stop in its own tab), and start no run after 23:00 Denver.

## Do

### 0. First: the recipe editor's product-list fetches (lead decisions 1, item 4)

In one 7-minute DEV run (D70's timeout report, Rick's check-in in conv 80, msg 122156) the recipe editor
fetched the ingredient product list **634 times**. Find the refetch or re-render loop
(`RecipeEditorPage.tsx`, `sectionColumns.tsx`, the line pickers, `useApiQuery` keys built from objects or
arrays that change identity every render, `invalidateQueries` on every line write, polling, focus
refetch). Fix it at the cause. Then **add a check that fails when it comes back**: a Playwright test (or a
vitest with the query client, if that's faithful) that opens the editor, edits and adds a few lines, and
counts product-list requests: **one on load, plus at most one per write that changes the product list**.
Report the cause, the fix, and the counts before and after. Commit this on its own before the locations
work.

### 1. Write paths first (report before coding)

List **every** code path that writes `inventory_movements` (grep `insert_movements!`, `create_movement`,
`Movement.`, `Repo.insert` on `Movement`, `insert_all` into `inventory_movements`, seeds, `Release`
helpers, yeast/D64 paths, `pitch/3`, `count/3`, receiving, opening, trades, loans, expired, D63's hop use
order). For each: file and function, the movement kinds it writes, and the location it will write (from
the request, a default, or the lot's existing location). Put the list in your report and in the COMPLETE
doc's Stop 3 section. A path you can't place: ask before choosing.

### 2. Data (migration, committed alone)

- `stock_locations` (name, position, active, timestamps); name unique case-insensitively among all rows.
  Seeded **Warehouse** (position 1) and **On-site** (2).
- `inventory_movements.location_id` FK, filled by the lot's category: **grain and hops → Warehouse;
  everything else → On-site** (decision 11), then **NOT NULL** (SQLite rebuild if needed; say so).
- Kind **`moved`** added to the kinds (and any CHECK).
- `location_readiness` (category key, location_id, available boolean) and a per-category **lead time** in
  days (0–14; its own table or a column on a per-category settings row, your choice, say which). Seeded per
  spec §8.3: On-site available for every type, Warehouse for **Grains** only, lead time **1** everywhere.
  The types: Grains, Hops, Sugars and Extracts, Fruits, Spices & Flavorings, Water Salts, Process Aids
  (use the `Ingredients.Catalog` keys).
- **Reversible.** A migration test covers the fill rule per category key (Grains, Hops, Sugars and
  Extracts, Fruits, Spices & Flavorings, Other Consumables / Water Salts / Process Aids, Yeast if yeast
  movements are in this table) and the `down`.

### 3. The API

- **Readers keep totals.** Every existing on-hand reader still sums **all** of a lot's movements; totals,
  valuation, To order, and Totals don't change. **Add** on hand per location to the lot, product, Use
  order, and Totals reads.
- **Writers require a location** (§8.2, L11):
  - `create_movement/3` (used, traded, loaned): takes `location_id`; the default is the location with the
    most on hand for that lot (ties: lowest position).
  - `count/3`: per location; the difference is written to that location only; "Counted, no change" per
    location.
  - Receiving (`allocations!/4`): a location per allocation; default Warehouse for grain and hops, On-site
    for everything else.
  - `allocate/3`: draws from the location with the most on hand, then spills to the next.
  - Opening, trades, loans, pitch, yeast, expired, and the rest of your item 1 list: each gets its rule.
- **Move:** two `moved` rows (out of one location, into the other; same date and note) in one
  `BEGIN IMMEDIATE` write. Moving more than is there is refused with a sentence (422). Same location both
  sides: refused.
- **Locations list:** owners and Brewery managers add, rename, reorder, deactivate (§11). A location with
  stock can't be deactivated (the sentence names the lots). At least one stays active. A new location
  starts **unticked** for every type in Ready to use (L12).
- **Ready to use settings:** read for anyone in Brewery; edit for owners and Brewery managers; the brewhouse
  device views only. **No flag yet** (Stop 5).
- Route-suite rows for every new route (`authz_parity/`, `device_route_matrix_test.exs`, `wrong_type_ids`,
  `missing_parent_sweep_test.exs`, `param_ids.ex`).

### 4. Screens

- **Lot page:** on hand per location, and **Move** (from, to, amount, date, note).
- **Receive dialog:** a location per allocation, with the default.
- **Count dialog:** by location.
- **Record movement:** a location picker with the default.
- **Product and Use order pages:** on hand per location. **Totals:** by location and in all (Copy/TSV
  includes the location columns).
- **Locations list:** in Ingredient settings (`IngredientsList`'s settings gear).
- **Brewery settings → Ready to use:** one row per type, a tick per active location, a lead time (0–14).
- 360 px: reachable without sideways scroll; phone Back closes new dialogs (`useBackCloses`).
- Oxford commas in every new sentence.

### 5. Seeds

Seeded lots get their locations by the migration rule; give at least one seeded hop lot and one grain lot
quantity in **both** locations so specs and QA have a split lot. Report which seeded rows changed and why
existing ingredients specs still hold. Reseed timings stay within Stop 0's stages.

### 6. `impact.ts`

Couplings for the new screens and specs (ingredients ↔ settings, ingredients ↔ production where the reads
changed), and register the new specs.

## Tests

- **ExUnit:** the migration fill rule per category and its `down`; per-location sums equal the lot's total;
  **Totals and valuation snapshot unchanged** before/after the migration on the seed (plan Risks); every
  write path from item 1 writes a location (a test per path, or one table-driven test); Move (moves,
  too much refused, same location refused, one transaction); counts change one location only; receiving
  defaults and overrides; `allocate/3` spill across locations; Locations list rules (deactivate with
  stock refused naming the lots, last active kept, new location unticked); Ready to use read/edit
  permissions; the device rows; the route suites.
- **Playwright:** §15 "Locations" (all five) in the `ingredients` project, plus the Ready to use settings
  page (edit and view only; the flag scenarios are Stop 5, `test.fixme` naming the stop), plus item 0's
  fetch-count check. `[TEST-TEMP]` products, lots, and locations of their own, cleaned up; a
  `[TEST-TEMP]` location left with stock is deactivated or emptied by the spec. The `ingredients` project
  runs at one worker today (6711 is the backlog task to change that, not now).

## Checks

- Full `mix test` once (Stop 2 ended at 3,397); `mix compile --warnings-as-errors`.
- `pnpm tsc --noEmit`, `tsc -p tsconfig.e2e.json`, lint (only the 3 known errors), vitest.
- Your new specs run green; `pnpm e2e --changed --dry-run` output in the report.
- COMPLETE doc: a Stop 3 section (with the write-path list) and Runs-table rows for what you ran.

## Report

Commits; item 0's cause, fix, and counts; the write-path list; the migration (rebuild or not, lead-time
storage choice); ExUnit count; the seeded rows you changed; the specs written and run, with results and
any `fixme`s; the dry-run selection; anything Stop 4 should know (on hand per location as `Planning.Need`
input).
