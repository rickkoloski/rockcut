# D68 builder brief — Stop 0 (carry-ins)

2026-11-25 · lead → builder.

## Read first

- **Spec (approved):** `docs/current_work/specs/d68_recipes_spec.md`: §3 (Stop 0), §12 stage 0, §13 "Stop 0".
  Skim §1–§2 so you know where D68 goes; **this brief covers Stop 0 only**.
- **Plan:** `docs/current_work/planning/d68_recipes_plan.md`: "Stops" and "Risks".
- **Where these came from:** `docs/current_work/stepwise_results/d63_foundations_COMPLETE.md`
  ("Carried") and `d63_dev_qa_report.md`.

Stop after Stop 0 and report. Stop 1 (data and calculations) comes as its own brief.

## Where and how

- Work in `~/src/rockcut` on branch **`d68-recipes`**. It's checked out. Don't switch branches.
- **Commits:** small (`fix: D68 …` / `test: D68 …` / `chore: D68 …`), paths staged by name. Don't push,
  merge, rebase or stash. End each message with:
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`
- **Servers:** the lead owns them (API :4002, UI :5174). Ask if you need a restart. Stop 0 has **no
  migrations**. Say so when you start a revert run (it hot-reloads the servers the lead tests on).
- **Formatting:** no repo-wide `mix format`; format only files you touch.
- **Data:** tests never edit or delete seeded reference rows. Revoke or delete only your own
  `[TEST-TEMP]` rows, by exact id.
- Never print a synthetic token. When reading Playwright failures, filter `Authorization` and `Bearer`.
  Don't read `.playwright-auth` files from a script; use the harness (`apiAs`, `authFile`).
- **Local-only files:** `docs/current_work/reference/` is git-excluded and holds Rockcut's real recipes.
  You don't need it in Stop 0. Never copy anything from it into code, tests, commits or reports.
- **UI copy** uses the Oxford comma.

## Do

Every fix gets a test that fails with the fix reverted. Actually revert and rerun, and say which you
proved. Item 1 is first and gets its own commits.

1. **Use order link (Matt: must be first).** Nothing in the app links to a hop's page
   (`/ingredients/:id`, where D63's **Use order** section lives) when the hop has products: the Hops
   list opens the product page, and `ProductPage.tsx` has no link back.
   - On **hop** product pages: a **Use order** button that opens the hop's page at its Use order
     section (scrolled to it).
   - On **every** product page (all categories): the **ingredient name** is a link to that
     ingredient's page.
   - Works for the brewhouse device and at 360 px; keyboard-reachable.
   - **Playwright: reach it by tapping through**, never by URL: Hops → a `[SEED]` hop → its product
     page → **Use order** → the use order list shows; back on the product page, the ingredient name
     opens the same page. One grain product's ingredient name too.
   - Don't change the Hops or Grains list behavior.
2. **db_connection** 2.10.2 → 2.10.3 or later (EEF-CVE-2026-133555, HIGH). `mix.lock` only (no
   `mix.exs` change unless a constraint blocks it; tell me if so). `mix hex.audit` shows it gone; full
   ExUnit. Its own commit.
3. **T9** (`tests/regression/brewery/recipe_sort_order.spec.ts`): flaky; the category select still says
   "Grains" when the option list opens. Find the real cause (a wait on the right signal, not a sleep)
   and fix the test. These recipe pages are replaced in Stage 3; if the fix is costly, tell me instead.
4. **Formulas raw error:** `POST /api/formulas/execute` for a deleted (or missing) recipe returns a raw
   Ecto error inside a 200 body. Return that call's result as an error with a sentence ("Recipe not
   found") and the right status for the batch shape the endpoint uses (look at how other errors come
   back; keep the response shape the UI expects). ExUnit.
5. **OfferDialog:** Edit offer allows Save before its Pack list has loaded: `listsLoading`
   (`OfferDialog.tsx` ~53) waits for parties, not categories. Wait for both. Vitest or Playwright
   (throttled network), whichever proves it; the intermittent `d63-fix-2.spec.ts:76` "an offer" should
   then be steady.
6. **Wording:** a deleted product's page says "Maltster product not found". Say "Product not found"
   (all categories; find where the text is built).
7. **Tests:** `d63-stop-2` `afterAll` cleanup overruns 30 s on DEV: make it faster (one API call per
   batch, not per row) or give it an explicit limit, your call, and say which. **P26**
   (`tests/regression/production/steps.spec.ts:50`): its wait; find what it waits on and wait for the
   real signal.
8. Start a **D68 section in `rockcut-ui/tests/COVERAGE.md`** mapping each item to its test.

## Done when

- `mix test` passes twice (note the seed of each run), and
  `MIX_ENV=test mix compile --warnings-as-errors --force` is clean. `mix hex.audit` is clean.
- vitest, `tsc -p tsconfig.app.json` and `vite build` are clean. `pnpm lint` shows no new errors (the
  8 old ones stay until Stage 3).
- The specs you touched pass locally (run T9 and P26 five times each). **I run the full suite** in its
  own tab.
- **Reply with:** your commits; test counts before and after; item → test, saying which you proved by
  revert; for T9 and P26 the cause you found; and `LEAD:` notes for anything open or that didn't fit.

---

# Stop 0b: the brewhouse device sees ingredients

2026-11-25 · lead. **Stop 0 reviewed** (`3c394d2` … `0e4647a`), accepted. Your LEAD notes: 2 (per-call
"Recipe not found" in the 200 batch) and 3 (180 s limit) accepted; 5 noted for Stage 3; 6 is Matt's.
**Note 1, decided by Matt:** the brewhouse device should **see** the ingredient pages but **not edit**.
Spec §3 and §9 are updated.

## Do

1. **Authz:** the brewhouse device (a device whose home is Brewery) gets `:read` on ingredients:
   the Ingredient Library lists, ingredient and product pages, lots, movements history, offers and
   prices as shown to a Brewery member, and `GET /api/hop_use_lists`. **Every ingredient write stays
   refused** (403) for it: add/edit/delete of ingredients, products, offers, prices and lots; record
   movement, count, receive, orders, contracts, `PUT /api/hop_use_lists/order`, ingredient settings
   (hide used-up lots, packs/total toggle: the device may keep these per device if that already works
   for its other pages; otherwise leave them off and tell me). Other devices stay refused on all of it.
   Purchasing (orders, contracts, To order, Totals): **read only too** unless a route is plainly an
   office-only page; list what you chose.
2. **UI:** the device gets the Ingredient Library in its menu (`DEVICE_PAGES` and the nav), and every
   page renders **without** edit controls (buttons hidden, not just disabled; drag handles and arrows
   off on Use order). No staff code is needed to view (as with Brewery settings).
3. **Tests:** update the D31 parity suite, `device_route_matrix_test.exs` and the device allowlist
   tests: the brewhouse device's ingredient reads allowed, every write 403; a Taproom device still 403
   on all. Playwright as the brewhouse device (`breweryDevice` persona): Ingredient Library → Hops →
   a `[SEED]` hop product → **Use order** → the list shows with no handles or arrows; no Add/Edit
   buttons anywhere on those pages.
4. COVERAGE: extend the D68 section.

Done when: as Stop 0 (ExUnit twice, compile clean, vitest/tsc/build clean, lint no new errors, your
specs pass). Reply with commits, counts, the route list you opened for read, and LEAD notes.

---

# Stop 1: data and `Recipes.Calc`

2026-11-26 · lead. **Stop 0b reviewed** (`0d0bf55` … `03705b9`), accepted. Full local Playwright after
Stop 0/0b: green (the first pass's two Gantt failures were seed dates across midnight; reseeded, the
production chain reran 766/766).

## Read first

- **Spec:** §4 (all), §5 (all), §11, §14 A1, A3, A6. §2 decisions 19–33 for what the numbers mean.
- **Plan:** "Shape" → "Calculations first, and alone" and "Data"; "Stops"; "Risks".
- This brief covers **Stop 1 only**. The new API (controllers, routes, `[SEED]` recipes) is Stop 2.

## Lead findings (checked 2026-11-26, so you needn't)

- **`production/flags.ex` is unrelated.** Its "recipe version" is the sign-off *signature* format
  (`@signature_version "v1"`), not brewing recipes. Nothing to change; the plan's risk is closed.
- **Brewery settings** (`brewery_settings/settings.ex`): `ibu_equation_hold` and `ibu_equation_print`
  (both `"rc_2026"`) become one `ibu_equation`, default `"modified_tinseth"`. There is no Ale/Lager
  knockout in settings today; it starts life on `brand_categories`.
- **`brew_turns.recipe_id`** is required in `BrewTurn.changeset`; `batch_log_entries` has no recipe
  column (leave it alone).
- **Formulas:** `formula_catalog.ex` `est_og` / `est_ibu` take `recipe_id`. The only UI caller is the old
  `useRecipeEstimates` / `recipeEstimates.ts` (D60's grain Est. OG is a different call: check, don't
  assume).
- **Old recipe UI that breaks when the tables go:** `pages/recipes/*`, the `App.tsx` route ~287,
  `BrandDetail` (recipe list, estimates, `RecipeFormDialog`), `BreweryDashboard` (Recent Recipes card
  and the Recipes count), `BatchDetail` (Recipe column), `BrewTurnDialog` (Recipe select),
  `useRecipeEstimates`, `lib/recipeEstimates*`, `Recipe` in `lib/types.ts`, `inventory.ts` /
  `GrainLotDialog` (recipe lot picker), and the T9 spec `tests/regression/brewery/recipe_sort_order.spec.ts`.

## Lead decisions for this stop

1. **Retire the old recipe code now, API and UI**, not in Stop 3: once the tables drop, the old pages
   can't work and the suites must stay green. Remove the old schemas, context functions, controllers,
   routes, pages, dialogs, hooks, estimates, their unit tests, and the T9 spec. `BrandDetail` loses its
   recipe list for now; `BreweryDashboard` loses the Recent Recipes card and the Recipes count. Leave
   the nav label "Brands & Recipes" as is (Stop 3 adds Brewery → Recipes). Note in COVERAGE that the
   4084 lint errors go with them; tell me the new lint count.
2. **Brew turns:** `recipe_id` → `recipe_version_id`, **nullable** until D66. `BrewTurnDialog` drops its
   Recipe select; `BatchDetail` drops the Recipe column. No other brew-turn change.
3. **Ale / Lager backfill:** the migration puts **every existing brand in Ale**. The import (Stop 5)
   places the 19 recipes' brands by the yeast rule and sets their templates, so at release every brand
   is placed as the spec says. No brand-name matching in a migration.
4. **est_og / est_ibu:** take `recipe_version_id` and return `Recipes.Calc`'s OG (°P) and default-equation
   IBU (DR-2). Keep the "not found" sentence from Stop 0 (now "Recipe version not found").
5. **Settings UI:** `BrewerySettingsPage` shows one **IBU equation** select instead of two, and the new
   numbers (mash rest / vorlauf / lauter minutes, slurry cell count, slurry density) wherever the page
   already lists numbers. Nothing else on that page.

## Where and how

As Stop 0 (branch `d68-recipes`, small commits staged by name, the `Co-Authored-By` line, no push /
merge / rebase / stash / branch switch, format only files you touch, no token printing, Oxford comma).
Plus:
- **Migrations:** this stop has them. **Ask me before you migrate the dev database**; I'll stop the API
  and restart it after. Test DB: as you like.
- **Local-only files:** never open, copy, or quote `docs/current_work/reference/`. The fixtures use
  made-up recipes and the spec's published check numbers only.

## Do

1. **Migrations** (plan "Data"):
   - **M1:** refuse with a sentence naming the table if any of `recipe_ingredients`, `mash_steps`,
     `recipe_process_steps`, `water_profiles`, `recipes`, or `brew_turns` (with a recipe) has rows; drop
     the old tables; `brew_turns.recipe_version_id` (nullable); create `recipes`, `recipe_versions`,
     `recipe_lines`, `recipe_steps`, `recipe_salts` (spec §4.1–4.4). DB checks: section and use values;
     bittering only on a `hop_brew_day` Boil line; at most one bittering line per version (partial
     unique index); unique (recipe, major, minor); draft names unique within a recipe (published
     versions have none); recipe names unique within a brand (case-insensitive, like D65 products).
   - **M2:** brand fields (attenuation low / typical / high, knockout override, whirlpool and hop stand
     minute overrides, `process_template_id`), `brand_categories` (Ale 68 °F, Lager 53 °F),
     `brands.category_id` (all → Ale, then required).
   - **M3:** settings: `ibu_equation` (copy nothing; set `modified_tinseth`), drop the two D63 columns;
     mash rest 45, vorlauf 15, lauter 90 (0–600); slurry cell count 1.0 (0.1–10, billion cells/mL);
     slurry density 8.8 (8.0–10.0, lb/gal).
   - Each migration rolls back cleanly on an empty DB (`mix ecto.rollback --step 3` then migrate). Say
     you ran it.
2. **Schemas and changesets** for the new tables and fields, with `Brewing.Ranges` style checks
   (attenuation may exceed 100; amounts ≥ 0; `.`-only decimals as elsewhere), `lock_version` on
   versions, and the publish numbering rule as a context function inside `BEGIN IMMEDIATE` (no route
   yet; ExUnit with two concurrent publishes taking different numbers).
3. **`Recipes.Calc`** (pure; no Repo) and **`Recipes.CalcInput`** (builds Calc's map from the DB):
   - Every number in spec §5: volumes (§5.1), extract, OG, preboil gravity, eOG, FG, ABV (§5.2), the
     three IBUs per line and in total plus the bittering suggestion (§5.3), SRM (§5.4), ions (§5.5),
     yeast cells / slurry volume / slurry lb (§5.6), auto process-aid amounts (§5.10), and unit
     conversion (§5.9). Document the output map's keys in the moduledoc; Stop 2 serves it as `calc`.
   - `CalcInput`: a lot's own FGDB / moisture over the product's standard specs; hop alpha from the
     first use-order lot with stock, spilling into the next with a weighted alpha, "short" when none is
     left; grain: oldest received lot with stock; a line's **lot preference** wins while it has stock,
     else back to use order with a flag saying so (A6). Read-only: no lot is reserved or moved.
   - **Fixtures, worked by hand, not by running Calc:** the spec's published checks (7 bbl chain 7.50 /
     7.71 / 0.29 / 8.00 / 8.34; ABV 21.44 / 2.5 → 10.63 %, 12.45 / 2.4 → 5.36 %; the °P cubic both ways;
     Malowicki 0.673 at 202 °F and 0.174 at 170 °F), plus two **made-up** recipes (call them A and B;
     A: single infusion, boil hops only, one kettle sugar; B: three-step mash, whirlpool and hop stand,
     a fermenter fruit, an auto Whirlfloc and Clarity Ferm, a bittering line). Show the arithmetic in the
     test's comments so I can check it. These two become Stop 2's `[SEED]` recipes, so keep their
     values in one fixture module.
   - The local `:workbook` check (plan) is a test tagged `:workbook`, excluded by default, that reads
     `docs/current_work/reference/d68_recipes_import.json` **only if it exists** and is skipped
     otherwise. Write it against the import file's shape as you'd expect it (Stop 5 makes the file);
     don't open the reference folder.
4. **Retire the old recipe code** (decision 1 and 2) and update every list that names old routes:
   `authz_parity/brewing_test.exs`, `device_route_matrix_test.exs`, `wrong_type_ids_sweep_test.exs`,
   `param_ids.ex`, `missing_parent_test.exs`, `Seeds.Synthetic` (cleanup ~314–341, ~970), the
   `Inventory` lot-delete refusal ("A recipe uses this lot") and lot picker label. A lot delete is now
   refused when a **recipe line prefers** it (sentence: "A recipe prefers this lot"). ExUnit for that.
5. **Settings** (decision 5): validation, the page, its existing tests updated.
6. **COVERAGE:** extend the D68 section (each item → its test).

## Not in Stop 1

Controllers and routes for the new tables, `brew_log`, `[SEED]` recipes in `Seeds.Synthetic`, Authz
`:recipes` (Stop 2); the editor, brand fields and categories in the UI (Stop 3); Brew Log (Stop 4);
import (Stop 5).

## Done when

- `mix test` twice (note seeds), `MIX_ENV=test mix compile --warnings-as-errors --force` clean,
  `mix hex.audit` clean.
- vitest, `tsc -p tsconfig.app.json`, `vite build` clean; `pnpm lint`: say the count (expected to drop).
- The Playwright specs you touched pass locally (settings page, brand page, dashboard, batch page);
  **I run the full suite**.
- **Reply with:** commits; test counts before and after; the Calc output keys; item → test; any spec
  reading you had to choose (formula detail, rounding, units) as `LEAD:` notes, never silently.

---

# Stop 1 fixes

2026-11-26 · lead. **Stop 1 reviewed** (`42c0925` … `89e4bdc`), accepted with the fixes below. LEAD notes
2–15 accepted as written (5: decision 31 is right; §5.3's wording will be aligned). The commit-order
problem is accepted (the branch lands as one PR). The four reformatted files are restored by the lead.

## Do

1. **RC 2026, exactly (LEAD note 1).** The lead read the workbook's formula. Per boil hop line, with
   `t` its boil minutes, `V` the hot end-of-boil volume (bbl), `evap` the settings' bbl/hr, `OG_SG`
   Calc's `og_sg`, `alpha` as a fraction:
   - `G = 0.5 × OG_SG × (1 + V ÷ (V + evap × t ÷ 60))` (the whole SG scaled by volume, averaged
     with OG: that's "whole-SG scaling")
   - `util = P × ((1 − e^(−0.04·t)) ÷ 4.15) × 1.65 × 0.000125^(G − 1)`, `P` = the pellet factor
     on pellets and cryo, else 1
   - `IBU = 7489 × 16 × lb × alpha × util ÷ (V × 31)`
   - Whirlpool and hop stand lines count 0 (as you had). Water to fermenter dilutes it as in note 7.
   - **Check (spec §5.3, the published number):** 1.0 lb, alpha 0.154, pellet, 90 min, V = 8.00,
     evap 0.23, OG_SG 1.058954396 → util 0.304881, IBU **22.685**. Put that in `calc_test` as a
     published check, and redo A's and B's RC numbers by hand.
   - Tinseth and Modified Tinseth stay as you built them.
2. **`tsc -p tsconfig.e2e.json`** (LEAD note 16): fix `d68-stop-0.spec.ts:168` (`.name` on `{ id }`).
   It's ours. Then `tsc -p tsconfig.e2e.json` must be clean; add it to your gate list from now on.
3. COVERAGE: the RC check row.

Done when: as Stop 1 (ExUnit twice, compile clean, vitest/tsc app **and e2e**/build clean, lint 3).
Reply with commits, counts, and the A/B RC numbers before → after.
