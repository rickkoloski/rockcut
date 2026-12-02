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

---

# Stop 2: the recipe API

2026-11-26 · lead. **Stop 1 accepted** with its fixes (`8bdedda`, `c5b46a4`, `eee96e2`: RC 2026 is the
workbook's formula on the kettle OG). Full local Playwright on Stop 1: see my prompt.

## Read first

- **Spec:** §4 (the data you built), §6.1, §6.3–6.6 (what the editor will need from you), §7 (the
  Brew Log's contents), §9 (permissions), §13 (Versions, Refusals).
- **Plan:** "Shape" → "API" (the route list is there); "Risks" (autosave races, publish numbering).
- This brief covers **Stop 2 only**: API, Authz, `[SEED]` recipes. No new UI (Stop 3).

## Lead decisions for this stop

1. **"Version in use"** = the recipe's latest published version. `/recipes/:id` (Stop 3) opens it.
2. **Stale base:** a draft answers `based_on` ("1.0") and `latest_published` ("1.1") so the UI can say
   "Based on 1.0; 1.1 has been published since". No sentence from the server for this one.
3. **Discarding the only version** of a recipe that has never been published is refused: "This
   recipe has no published version yet. Retire the recipe instead." (422).
4. **Server-side defaults on a new line** (§6.3): mash-step minutes from settings by type; whirlpool /
   hop-stand minutes from the version, then the brand, then settings; an auto process aid (Whirlfloc,
   Clarity Ferm, Zinc, Amylo300, as Calc recognises them) starts `auto: true` with no typed amount.
   Typing an amount on an auto line sets `auto: false`. Clearing it sets it back to auto.
5. **Amounts:** the API parses `amount_text` itself (spec §2.9, §6.3): numbers with `+ − x × * / ( )`,
   an optional unit (lb, oz, g, kg, mL, L, and the product's own unit, e.g. tablets) converted to the
   line's unit. Refuse with "Use numbers with + − x / ( ), such as 55 x 1.5" (bad expression, a comma
   decimal, a unit that doesn't fit the line) and "Amounts can't be negative." Keep `amount_text` as
   typed; store `amount` in the line's unit. One parser module with its own unit tests (Stop 3's
   `amountExpr.ts` must agree; leave a table of cases in the moduledoc for it).

## Do

1. **Authz** (`:recipes`): `:read` Brewery members (managers, owners as elsewhere) and the brewhouse
   device; `:write` Brewery members, never a device. Brand recipe fields (attenuation, knockout
   override, whirlpool / hop stand overrides, template, category): Brewery members. Category knockout
   defaults: `:brewery_settings :manage`; categories readable like Brewery settings (device too).
   Through `Authz` only (the boundary test enforces it).
2. **Routes** (plan "API", flat params, the usual `PathIds` / `ParamIds` / `validate_parents`):
   - `GET /api/recipes` (`brand_id` optional): name, brand, status, version in use, draft count, last
     changed. `POST /api/recipes`: blank (one draft "Draft 1", recipe named after the brand if it's
     the brand's first, else a name is required) or from a version (`from_version_id`; name defaults to
     "<recipe name> <x.y>"). Names unique within a brand, case-insensitive (422 sentence).
     `PATCH /api/recipes/:id` (name, status in use / retired). `GET /api/recipes/:id` (versions: drafts
     first with name, based on, last changed by; then published, newest first).
   - `GET /api/recipe_versions/:id` → version, lines (by section and position), steps, salts, `calc`.
   - Draft writes, each taking `lock_version` and answering the whole draft + `calc`:
     `PATCH /api/recipe_versions/:id` (values, name), `POST/PATCH/DELETE …/lines`,
     `PUT …/lines/order` (section + ids), `POST/PATCH/DELETE …/steps`, `PUT …/steps/order`,
     `PUT …/salts`. Stale → **409** with "Someone else changed this draft. Here is the current one."
     and the current draft + `calc` in the body. A published version refuses every write: 422 "Version
     x.y is published. Make a new draft to change it."
   - `POST /api/recipe_versions/:id/drafts` (`name`, default the next "Draft n"; copies lines, steps,
     salts, values), `POST …/publish` (`kind: minor | major`; Stop 1's numbering under
     `BEGIN IMMEDIATE`), `DELETE /api/recipe_versions/:id` (drafts only; decision 3).
   - App-kept steps (spec §4.4): boil / whirlpool / hop_stand rows rewritten in the same transaction
     whenever boil minutes, whirlpool or hop-stand values, or hop uses change.
   - Validation: a hop line's ingredient + form exist among active hop products; a lot preference
     belongs to the line's product (grain) or ingredient + form (hops), else 422; bittering only on a
     Boil `hop_brew_day` line (the DB check stays the backstop; answer a sentence, not a 500).
   - `GET /api/recipe_versions/:id/brew_log?turn=1..3` (turn outside 1–3 → 422): everything spec §7
     prints, computed by `Calc` (header, salts with ions, grist with expected lots and % extract,
     additions, hops with lot / AA and When, kettle fill rows from bbl 3 to ceil(preboil), the brew
     steps in order with their targets, the draft's name and base when it's a draft). No math left
     for the UI. The default IBU equation's name is in the header.
   - Brands: `PATCH /api/brands/:id` takes the new fields (`category_id`, `process_template_id` must
     be an active template). `GET /api/brand_categories`, `PATCH /api/brand_categories/:id`
     (knockout °F, 32–100).
3. **`[SEED]` recipes** in `Seeds.Synthetic` from `Recipes.Samples` (A and B) on `[SEED]` brands, each
   published 1.0 by the same code path as the API; A also has one draft "Draft 1". Idempotent like the
   other seeds; cleanup handles `[TEST-TEMP]` recipes.
4. **Suites:** every new route in the D31 parity suite, `device_route_matrix_test.exs` (brewhouse
   device: reads 200, writes 403; Taproom device: all 403), `wrong_type_ids_sweep_test.exs`,
   `missing_parent_test.exs`. ExUnit per route: happy path, 403s, 404s, 422 sentences, 409 with the
   current draft (two connections), concurrent publish through the API, discard rules, copy-from-draft
   keeps the lines, published read-only, brew_log for B (three-step mash, whirlpool and hop stand:
   step order and targets) and for a draft (name, base).
5. **Playwright:** bring back **B10** (a lot a recipe line prefers can't be deleted) using the API to
   make the line. No other new UI specs this stop.
6. **COVERAGE:** extend the D68 section.

## Not in Stop 2

The editor, the recipe list page, brand and category UI (Stop 3); the Brew Log page (Stop 4); the
import (Stop 5).

## Done when

As Stop 1 (ExUnit twice with seeds, compile clean, `hex.audit` clean, vitest, `tsc` app **and e2e**,
`vite build` clean, lint 3, your specs pass; I run the full suite). Ask me before any dev-DB
migration (none expected). **Reply with:** commits, counts, the route list with who may call each,
item → test, and `LEAD:` notes.

---

# Stop 2 fixes

2026-11-26 · lead. **Stop 2 reviewed** (`c63fd5d` … `c5c872d`), accepted with three fixes. LEAD notes
1, 2, 4–7, and 10–12 accepted. Note 8 accepted except Max temp (fix 1). Note 3 → fix 2. Note 9 → fix 3.

## Do

1. **Max temp target** (note 8): spec §7 defines it: Lauter end's **Max temp = the lauter step's
   temperature** when the Lauter step has one (blank otherwise). Likewise **Mash temp** at Lauter start
   = the last rest's temperature, if it isn't already. Strike temp stays blank (nothing defines it).
   ExUnit on B's brew_log.
2. **Stale base for a draft copied from a draft** (note 3): keep `based_on` as you have it, and add
   `based_on_published` = the nearest published version up the `based_on` chain ("1.0"). The stale test
   is `based_on_published != latest_published`. ExUnit: 1.0 → Draft 1 → Draft 2; publish another draft
   as 1.1; Draft 2 is stale against 1.0.
3. **`[SEED]` lots** (note 9): give each `[SEED] Sample` grain and hop product **one lot** with stock
   (enough for both recipes) whose own specs equal the samples' (alpha, FGDB, moisture), so `calc`
   still gives exactly the samples' numbers **and** the Brew Log shows lot numbers, not "short". The
   `synthetic_test` "exact numbers" case must still pass; add an assertion that B's brew_log hop and
   grist lines carry a lot.
4. COVERAGE rows.

Done when: as Stop 2 (gates, `brewer` spec). Reply with commits and counts.

---

# Stop 3: the recipe editor

2026-11-26 · lead. **Stop 2 accepted** with its fixes (`f04a452`, `f5959b2`, `11a6702`). Full local
Playwright on Stop 2: see my prompt.

## Read first

- **Spec:** §2 decisions 4, 6–18, 20 (the editor's behavior), §6 (all), §9, §13 "Editor", "Versions",
  "Brands and settings", "Refusals".
- **Plan:** "Shape" → "Editor".
- **The mockup:** `docs/current_work/reference/recipe_editor_mockup.html` (local only, git-excluded).
  **You may open it in a browser** (Playwright MCP, `file://`) to see the layout and behavior. Its data
  is a real Rockcut recipe: **never copy any of its names, amounts, or numbers** into code, tests,
  fixtures, commits, or your reply. Build from its behavior, not its code. Use `[SEED]` A and B for
  every test.
- This brief covers **Stop 3 only**. The Brew Log page is Stop 4 (the editor's **Show Brew Log**
  button can open `/recipes/:id/versions/:vid/brew-log?turn=1` as a placeholder route that says "Brew
  Log comes next" until then).

## Lead decisions for this stop

1. **Nav:** Brewery → **Recipes** (`/recipes`) after Production. The brewhouse device gets it
   (`DEVICE_PAGES`), read-only. The top-level "Brands & Recipes" label becomes **"Brands"**.
2. **Recipe list** (`/recipes`): grouped by brand (name, version in use, a draft badge with the count,
   last changed), a filter for retired recipes (hidden by default), **New recipe** (inline, no dialog
   over another screen: a bar or a small page asking brand, blank or from a version, and the name with
   the §14 A5 default). A brand's page lists its recipes and links to them.
   `BreweryDashboard` gets back a Recipes count linking to `/recipes`.
3. **Editor route:** `/recipes/:id` (latest published; a never-published recipe: its draft) and
   `/recipes/:id/versions/:vid`. The version picker changes the URL.
4. **One `RecipeGrid`** with a per-section config (columns, catalog, units, defaults), as the plan says.
   Every section uses it. Reorder uses the shared `components/dnd` layer (drag handle, ▲/▼, Alt+↑/↓),
   like `OrderedList`.
5. **`lib/amountExpr.ts`** must agree with the API parser on every case in its moduledoc table: a
   Vitest table test with the same cases. The client shows the parsed value at once (and the red
   sentence on a bad entry, without saving); the server's answer wins.
6. **Save queue:** one write in flight per draft; later commits queue and send with the newest
   `lock_version`. A 409 shows the server's sentence in a bar, replaces the draft with the one in the
   409 body, and keeps no queued writes. A failed save (network) keeps the cell and says "Not saved.
   Retry" with Retry.

## Do

1. **Pages and nav** (decisions 1–3), with the device read-only (no editable cells, no Publish / New
   draft / New recipe, no handles or arrows; buttons hidden, not disabled).
2. **The editor** (§6.2–6.6 and decisions 6–18, 20): title bar (name, draft name and "based on",
   or "Version x.y"; Show Brew Log; Publish or New draft, each an inline bar); summary bar (Brand and
   This recipe lines, gold outside tolerance, the IBU pull-down for viewing only); the top bar (Volumes
   | Process values | Mash) folding as one; Grist, Sugar and fruit, Hops brew day, Hops dry hop,
   Process aids, Spices, Yeast, Water (salts as rows for every water-salt ingredient, ions beside);
   chevrons with one-line folded summaries; the bittering row under the bittering hop with **Use x lb**;
   the key-stat columns (§2.12); the yield scale bar (§6.5); ✕ with a 10-second Undo; "Based on 1.0;
   1.1 has been published since" from `based_on_published` / `latest_published`; number display
   (§2.18, decimal-aligned); keyboard (§2.10). Every number on screen comes from `calc`; no math in
   the UI except the amount preview.
3. **Brand page:** the new fields (attenuation low / typical / high, knockout override, whirlpool and
   hop stand overrides, default process template, Ale / Lager), editable by Brewery members.
   **Brewery settings page:** an "Ale and Lager" section with the two knockout defaults (managers;
   view for others and the device).
4. **Retire** whatever of the old recipe UI is left (Stop 1 took most of it), and `pages/Recipes.tsx`
   (the unrouted demo) if nothing uses it.
5. **Playwright** (new `tests/regression/recipes/`), every screen **reached by tapping through** from
   the nav, never by URL (except the device's URL-goes-Home refusal): all of §13 "Editor" and
   "Versions" on `[SEED]` A and B (use `[TEST-TEMP]` copies made through the app when a test changes a
   recipe, so A and B stay as seeded; delete them after by exact id); "Brands and settings" (restore
   what you change); "Refusals" (brewhouse device sees and has no edit controls; `bartender1`,
   `office1`, a Taproom device: no Recipes nav, URL goes Home); two people on one draft (two browser
   contexts: the second's stale save shows the sentence and the current draft); 360 px (every section
   reachable, no page sideways scroll); a slow-network save (throttled: the indicator, then saved).
   Put them in a project that runs with the `ingredients` chain if they touch lots, otherwise
   `chromium`; say which and why.
6. **Vitest:** `amountExpr` table; the save queue (one in flight, 409 drops the queue); number display
   (2-decimal volumes, 1-decimal efficiency, lb at least 1 decimal and more when typed).
7. **COVERAGE:** the Stop 3 section; mark which §13 scenarios are covered and by which test.

## Not in Stop 3

The Brew Log page and print layout (Stop 4); the import (Stop 5); any batch screen (D67/D66).

## Done when

As Stop 2 (gates incl. `tsc` e2e, lint: say the count; it should not rise). Your new specs pass five
times in a row locally (`--repeat-each 5`), and the two-person and slow-network specs ten. Ask me
before any dev-DB migration (none expected). **Reply with:** commits, counts, the §13 scenario →
test table, screenshots at 360 px and desktop of A's editor (save them under
`/private/tmp/claude-501/` and give the paths), and `LEAD:` notes.

---

# Stop 4: the Brew Log (and Stop 3 carry-ins)

2026-11-26 · lead. **Stop 3 accepted** (`8d4dcf9` … `6a43c9f`; LEAD notes 1–11 accepted). Your context
was cleared before this stop: everything you need is in this section and the files it names.

## Where things are

- Branch `d68-recipes` in `~/src/rockcut`; Stops 0–3 done (this file, sections above, for history).
- API: `lib/rockcut_api/recipes.ex`, `recipes/{calc,calc_input,brew_log,samples,…}.ex`;
  `GET /api/recipe_versions/:id/brew_log?turn=1..3` already returns everything the sheet prints
  (Stop 2): header, salts with ions, grist with expected lots, additions, hops, kettle fill rows, brew
  steps with targets as display strings, and a draft's name and base.
- UI: the editor under `rockcut-ui/src/pages/recipes/` (Stop 3); **Show Brew Log** opens the placeholder
  route `/recipes/:id/versions/:vid/brew-log?turn=` ("Brew Log comes next").
- Tests: Playwright project `recipes` (`tests/regression/recipes/`), one worker after `ingredients`.
  `[SEED]` recipes A ("[SEED] Sample Trail Pale") and B (three-step mash, whirlpool and hop stand).
- Rules as before: small commits staged by name with the `Co-Authored-By` line; no push / merge /
  rebase / stash / branch switch / `git checkout`; format only files you touch; never print tokens;
  Oxford comma; ask me before a dev-DB migration or server restart.

## Read first

- **Spec** `docs/current_work/specs/d68_recipes_spec.md`: §2 decisions 34–37, §7 (all), §13 "Brew Log".
- **Plan** `docs/current_work/planning/d68_recipes_plan.md`: "Brew Log".
- **The mockup's Brew Log, layout B:** `docs/current_work/reference/recipe_editor_mockup.html` (local
  only). As in Stop 3: serve only that folder on 127.0.0.1 briefly to look, delete any screenshots or
  snapshots after, and **never copy its names, amounts, or numbers** anywhere.

## Do

1. **The Brew Log page** at the existing route: renders the `brew_log` answer as layout B (§2.35–36):
   left 57 % (header, salts with Water ppm beside them, grist, kettle / fermenter additions, hops,
   notes), right 43 % (kettle fill readings with the four equal columns G-pH, G-grav, K-pH, K-grav, and
   the brew steps: bold time rows at the left, indented reading rows, targets at the right, split boxes
   for gravity / pH). No column headers on the steps. Blank boxes stay blank. No math in the UI.
   - A turn picker (1–3) and a version picker (default: the one the editor had open); the header says
     the turn, and a draft prints its name and "based on x.y".
   - **Print:** `@page { size: letter portrait; margin: 0.5in }`; a Print button; the app chrome
     (nav, top bar, pickers) hidden in print.
   - **Fit to one page** (§2.34, plan): on load and before print (`beforeprint`), shrink row height
     from 24 px toward 14 px, then shrink text per cell, never wrapping, until the sheet fits one
     Letter page. Put the fit logic in a pure function with Vitest where you can.
   - Reached from the editor's **Show Brew Log** (new tab is fine), from the recipe list (a row
     action), and on the brewhouse device (it can view and print).
2. **Stop 3 carry-ins** (lead's look at your screenshots):
   a. **Inherited values aren't blank:** Knockout temp, Whirlpool rest, and Hop stand rest show the
      value in effect, greyed, with where it comes from ("68 · Ale", "20 · settings") when the version
      doesn't override it; typing sets the override, clearing returns to inherited.
   b. **Hop Lot column** is cut off at desktop width: give it room or ellipsis with the full text on
      hover/focus.
   c. **Yeast row:** the slurry lb (36.5 on A) sits between columns; pitch rate (M cells/mL/°P) and
      ferm temp are empty. Align each value under its header and show pitch rate (the line's, else
      the settings' default, greyed) and ferm temp from the product.
   d. **360 px summary bar:** only OG, eOG, and FG show; IBU, ABV, SRM, attenuation, and yield must
      wrap onto further rows, not hide.
   e. **Brewery settings** page: drop "Recipes start using these in an upcoming release."
   f. **Water:** list **active** water-salt ingredients only (a salt the version already has stays,
      marked inactive).
3. **Playwright** (in `recipes`), reached by tapping through:
   - §13 "Brew Log": from `[SEED]` A, Show Brew Log → one Letter page; steps and targets as §7; turn 2
     says Turn 2; a draft prints its name and "based on x.y".
   - **The longest shape fits one page** at Letter (`page.pdf({ format: 'Letter' })` page count = 1,
     and no cell's `scrollWidth > clientWidth`): a `[TEST-TEMP]` copy of B grown through the app to
     three mash rests, a hop stand, 10 hop lines, 6 grains, and 4 additions.
   - The brewhouse device opens and prints it; no edit controls.
   - Each carry-in (a–f) has a check.
4. **COVERAGE:** the Stop 4 section, and §13 "Brew Log" rows filled in.

## Done when

As before: ExUnit twice (seeds), compile with warnings as errors, `hex.audit`, vitest, `tsc` app and
e2e, `vite build`, lint (say the count; not above 3). Your new specs pass five times in a row.
**Reply with:** commits, counts, the scenario → test rows, PDFs or screenshots of A's and the longest
copy's Brew Log (under `/private/tmp/claude-501/d68s4/`), and `LEAD:` notes.

---

# Stop 4 fixes

2026-11-30 · lead. **Stop 4 reviewed** (`f8f2298` … `c5a535f`), accepted with three fixes. LEAD notes 2–8
accepted. Note 1 → fix 1. Note 9 → fix 2.

1. **Whirlpool and Whirl rest** (note 1): one source of truth, the values the editor and Calc use.
   - **Whirlpool** row: the whirl minutes (settings' whirlpool whirl; with a hop stand, the hop stand
     whirl). **Whirl rest** row: the rest minutes in effect (version override → brand → settings; with
     a hop stand, the hop stand rest). Never their sum.
   - **Hop stand** row: the cooling minutes (it already prints 15; keep it).
   - If the app-kept `recipe_steps` rows hold whirl + rest as one number, fix them to hold what the
     Brew Log and D66 need (whirl and rest separately, or the Brew Log reads the effective values from
     `calc`); say which. ExUnit on A and on B (with the hop stand), and the BL spec's step checks.
2. **Blank minutes** (note 9): a hop line with no minutes prints a blank When, not "0 min" (Hops
   table and the steps). A real 0 (flame out) still prints "0 min".
3. **Units on the sheet:** a product whose unit is `each` prints its pack word ("tablets"), as D65's
   screens do, in the additions table and the steps.

Done when: as Stop 4 (gates; the `recipes` project passes). Regenerate `a.pdf` / `longest.pdf` and the
PNGs in `/private/tmp/claude-501/d68s4/`. Reply with commits and counts.

---

# Stop 5: the recipe import (the importer only)

2026-11-30 · lead. **Stop 4 accepted** with its fixes (`c034d15`).

## How this stop is split

- **You build the importer** against a JSON format **you define and document**, and test it with a
  **made-up** fixture. You never open the workbook or the real import file.
- **The lead** writes the local script that turns the workbook into that JSON
  (`docs/current_work/reference/d68_recipes_import.json`, git-excluded), runs your importer on a copy of
  the dev DB, and runs the `:workbook` check (OG ±0.1 °P, Modified Tinseth IBU ±0.5 per recipe).

## Read first

- **Spec:** §8 (all), §14 A1, A2, A5, A6; §2 decision 5 (default templates); §11 (release).
- **Plan:** "Shape" → "Import (A2)", "Release".
- `test/rockcut_api/recipes/workbook_test.exs` (Stop 1): update it to read your format.

## Do

1. **The format** (`RockcutApi.Recipes.Import` moduledoc, with a full example using made-up names):
   - **Brands:** name, status for a new brand (`seasonal`), category (`Ale` / `Lager`), default
     process template **by name**, target IBU, attenuation low / typical / high.
   - **Recipes:** brand name, recipe name, the version's values (§4.2), lines per section, mash steps,
     salts, notes.
   - **How a line names things** (resolution keys, exact and case-insensitive): grain / sugar / fruit /
     process aid / spice / yeast products by **maker name + product name** (maker "None" allowed);
     hops by **ingredient name + form**; salts by **water-salt ingredient name**; a lot preference by
     **lot number** within the line's product (or hop ingredient + form).
   - Amounts as numbers in the line's unit, plus optional `amount_text`.
2. **`Recipes.Import.run(path_or_map, replace: false)`**, and `Release.import_recipes(path, opts)` for
   `fly ssh`, and `mix rockcut.import_recipes PATH [--replace] [--dry-run]` for local:
   - **Resolve everything first.** If any name doesn't resolve (product, hop + form, salt, template,
     lot), **write nothing** and return the full list of unresolved names, grouped by kind.
   - **One transaction:** create missing brands (status from the file), set every listed brand's
     category, template, target IBU, and attenuation; create each recipe and **publish 1.0 through the
     same code path as the app** (`Recipes` context, not raw inserts), with `published_by` = the first
     active owner (say how you pick it).
   - An existing recipe name in that brand is **skipped** (listed) unless `replace: true`, which
     retires the old recipe and creates the new one (never deletes: published history stays).
   - `--dry-run` resolves and computes, writes nothing, and prints the report.
   - **Report** (returned and printed): brands created / updated, recipes created / skipped /
     replaced, and per recipe: OG °P, Modified Tinseth IBU, SRM, ABV from `calc`.
3. **Tests:** a made-up fixture (`test/support/fixtures/d68_import/…`, two brands, three recipes:
   an ale, a lager with a three-step mash, one with whirlpool + hop stand + fermenter fruit + a lot
   preference) exercising: create, run again (all skipped), `replace: true`, an unresolved name (nothing
   written; the list), a missing template, `--dry-run`, the report's numbers (worked by hand for one
   recipe). The `:workbook` test reads the real file only if present (skipped otherwise; never in CI),
   imports it into the test DB, and asserts each recipe's OG and IBU against expected values **stored
   in that same file** (`expected: {og_plato, ibu_modified_tinseth}`), so no recipe data is in git.
4. **COVERAGE:** the Stop 5 section.

## Rules

As before (commits by name, `Co-Authored-By`, no push / merge / rebase / stash / branch switch /
checkout, no tokens printed, Oxford comma). **Never open `docs/current_work/reference/`.** No dev-DB
migration is expected; ask if one is.

## Done when

Gates as Stop 4 (ExUnit twice, compile, `hex.audit`, vitest, `tsc` app and e2e, build, lint ≤ 3).
**Reply with:** commits, counts, the format's moduledoc path, and `LEAD:` notes, including anything the
lead's script must know (key spellings, units, how mash steps and salts are listed).

# Stop 5 fixes

2026-11-30 · lead. **Stop 5 reviewed** (`062f05c` … `b0b1b5f`), accepted with one fix, which the
`:workbook` check found. LEAD notes 1–10 accepted (the lead's file uses your spellings; every name
resolved first try). The lead's check: **OG passes for all 19 recipes; Modified Tinseth fails for all
19, 30–55 % high.** RC 2026 and Tinseth match. The spec's own check (§5.3: Galactic Modified 21.3) is
missed too (the app gives 33).

1. **Modified Tinseth: integrate in clock time, not stretched time** (spec §5.3, "the mIBU integral").
   `Calc` now turns temperature into "effective minutes" and uses `1 − e^(−0.04 × effective)`. The spec
   means the integral, where Malowicki's factor scales the **rate**, and the decay runs in clock time:

   `util = bigness(G) ÷ 4.15 × ∫ 0.04 · e^(−0.04·t) · M(T(t)) dt`, t = minutes since the hop went in.

   - At a constant temperature the integral from t₀ to t₁ is `M(T) × (e^(−0.04·t₀) − e^(−0.04·t₁))`.
     The cooling ramp (boil → hop stand temperature, straight line) stays numeric (your Simpson's rule
     is fine), with the `e^(−0.04·t)` inside it.
   - **Boil hop** (`t` boil minutes): the boil part, t = 0 → t at the boil temperature, with G = the
     gravity averaged over its own boil time (as now); then, **clock continuing from t**, the
     post–flame-out part at the end-of-boil gravity: whirl + rest at the boil temperature, or, with a
     hop stand in the recipe, the cooling ramp, then the hop stand whirl + rest at its temperature.
   - **Whirlpool hop:** from t = 0, the same post–flame-out path as a boil hop, end-of-boil gravity:
     whirl + rest at the boil temperature, or, with a hop stand in the recipe (decision 31: whirlpool
     hops go in at flame out), the cooling ramp, then the hop stand whirl + rest. As `Calc` does now.
   - **Hop stand hop:** t = 0 → hop stand whirl + rest at the hop stand temperature, end-of-boil gravity.
   - Tinseth and RC 2026 unchanged. The bittering suggestion follows on its own.

   **Check (made-up, put it in `calc_test`):** settings as seeded (boil 202 °F, hop stand 170 °F,
   cooling 15, whirl 20 + rest 20 for both, pellet 1.1); 1 lb, 10.0 % alpha, T90 Pellet; 60-minute boil;
   preboil 11.0 °P, end of boil 12.0 °P; hot end of boil 8.00 bbl; no water to fermenter.
   M(202) = 0.673125, M(170) = 0.174305.

   | Line | No hop stand | With a hop stand |
   |---|---|---|
   | Boil 60 min | 9.1998 | 8.8505 |
   | Boil 15 min | 8.2086 | 6.0955 |
   | Boil 0 min (flame out) | 7.3501 | 3.4997 |
   | Whirlpool | 7.3501 | 3.4997 |
   | Hop stand line | (none) | 1.9033 |

   (to ±0.001; the gravity is the cubic's SG, the volume 8.00 × 31 gal.) The hand-worked samples A
   and B, the Brew Log's IBU box, the import fixture's report numbers, and any e2e that reads a
   Modified value change with it. Rework them, and say in the reply which numbers moved and by how
   much.
2. **Spec wording:** none needed from you (the lead aligns §5.3).

Done when: gates as Stop 5 (ExUnit twice, compile, `hex.audit`, vitest, `tsc` app and e2e, build,
lint ≤ 3, the `recipes` project). Reply with commits and counts. The lead reruns the `:workbook` check.

# Stop 6: COVERAGE and the local gate

2026-11-30 · lead. **Stop 5 fixes accepted** (`5f34d85`, `9864aff`). The lead's `:workbook` check passes
for all 19 recipes (worst IBU off by 0.14, worst OG by 0.02 °P). Full local Playwright after them:
1,133 passed, 1 skipped, 0 failed (1.2 h). This stop finishes D68's tests. QA and DEV come after it, and
**nothing goes to DEV in this stop**.

## Read first

Spec §12, §13 (every persona scenario), and the plan's Risks table. COVERAGE's D68 section as it stands.

## Do

1. **§13 → tests.** Add a "Persona scenarios (§13)" table at the end of COVERAGE's D68 section: one row per
   §13 bullet (all of Stop 0, Editor, Versions, Brew Log, Brands and settings, Refusals), each mapped to the
   test that walks it, or **manual-only** with the reason. Where a bullet has no test, write one. Write it
   the way §12 says QA will: start from Home and **reach the screen by tapping**, not by URL. Where §13
   names prod data (Galactic), use the `[SEED]` recipe.
2. **The plan's Risks table → tests.** Confirm each guard has a test and name it in COVERAGE: autosave races
   (client write queue, `lock_version`, the two-browser test), two concurrent publishes (ExUnit), the
   longest-shape Brew Log on one Letter page, dropping the old tables (full ExUnit). Add whatever is missing.
3. **Open "not covered" rows.** COVERAGE's D68 section has three rows marked "not covered by a test" or
   manual. Close each with a test, or keep it and say why in the row (for example, a real phone's
   long-press is Matt's on DEV).
4. **No data from the workbook.** Tests and COVERAGE use only `[SEED]`, `[TEST-TEMP]` and made-up names, as
   before.

## Rules

As before (commits by name, `Co-Authored-By`, no push / merge / rebase / stash / branch switch / checkout,
no tokens printed, Oxford comma, **never open `docs/current_work/reference/`**, no disk-wide searches). No
migration expected. Run new and changed specs alone. **Don't run the full Playwright suite:** the lead runs
it, so the runs never overlap.

## Done when

Gates as Stop 5 (ExUnit twice, compile with warnings as errors, `hex.audit`, vitest, `tsc` app and e2e,
build, lint ≤ 3), plus the whole `recipes` project and `d68-stop-0` green alone. **Reply with:** commits,
counts (with seeds), the new tests (§13 bullet → test, which you proved by revert), the rows still
manual and why, and `LEAD:` notes.

# Stop 7: QA fixes (all 21 gaps)

2026-12-01 · lead. **Stop 6 accepted** (`b3ddfaf`, `de2b698`). Full local Playwright after it: 1,135
passed, 1 skipped, 0 failed (70.7 min). The independent local QA failed with 21 gaps, and Matt wants
**every one fixed, the minors included**. The report is
`docs/current_work/stepwise_results/d68_local_qa_report.md`. Read it whole: each gap has the path, what
was expected, and what happened. **Nothing goes to DEV in this stop.**

## Do

Fix each gap as below. For each one, add a regression test that fails before the fix (prove it by
revert), reaching the screen by tapping from Home where it's a UI gap.

**Must-fix**
- **7, Scale ingredients and the salts.** Scale rounds the salts to the precision they're stored at (3
  decimals), and the lines to theirs, so nothing is refused. More broadly: if any part of a save fails,
  the indicator says **Not saved** with Retry. It never says Saved while a part failed.
- **10, Discard and copied drafts.** Discarding a draft must not erase the base of drafts copied from
  it. A child draft's `based_on` moves to the discarded draft's own base, and `based_on_published` is
  kept. If this needs a migration (for example, an FK's `on_delete`), write one, and say so in your reply.
- **14, Brew Log overflow (Matt: option a).** Shrink first, as now. If it still doesn't fit one Letter
  page at the smallest rows, it **continues onto a second page**. Nothing is ever cut off. The on-screen
  notice says it will print on 2 pages. Test: QA's long shape (42 lines, an 11-step plan with a 5-step
  mash, all 6 salts) prints every step through Set temp, plus the Notes box.
- **21, Discard on a never-published recipe.** Don't offer **Discard draft** when the recipe has no
  published version. Offer **Retire recipe** there instead (see 16).

**Missing from the spec**
- **1, Brew Log in its own tab** (§7). This applies to Show Brew Log in the editor, the list's Brew Log
  link, and the brewhouse device's link. Use `target="_blank" rel="noopener"`.
- **9, Rename a draft** (§4.1). Rename it in place from the title bar (and the version picker if that
  fits). A duplicate is refused with the API's sentence. A published version has no rename.
- **16, Retire a recipe** (§10: the roles that can make a recipe). Retire is on the recipe's page and
  in the editor, with a confirm, and there's a **Put back in use** to undo it. Retired recipes leave the
  default list and the brand page's list, and a "Show retired" toggle brings them back.
- **17, A retired recipe is read only.** It opens with a **Retired** mark and offers no edit, New draft,
  or Publish, until it's put back in use. The API refuses those writes with a sentence. Its Brew Log
  still prints.

**Cells and saving**
- **12, Entering a cell selects its text** (click, tap, or Tab), so typing replaces it, as in a
  spreadsheet.
- **13, A pending or failed save keeps what was typed** in the cell, never the old value. A failed cell
  is marked, and Retry sends it.
- **3, An empty amount** turns the cell red with a sentence (to remove the line, use ✕). Nothing is
  saved.
- **4, Minutes and Day** check on the client, the way amounts do: the API's own limits, a red cell, a
  plain sentence, nothing sent, and the typed text kept. Any 422 from the server on a cell is shown the
  same way, never as a raw "minutes: must be …" toast, and never by snapping back.
- **20, Silent rounding.** The stored value is what the cell shows. A non-zero entry that would be
  stored as 0 is refused with a sentence naming the smallest amount. Results of conversions and
  expressions may round to the stored precision, and the cell then shows the rounded value.
- **19, An upper limit:** 10,000 lb per line (converted for other units), and a sensible matching
  limit for salts. Enforce it on the client and the API, with a sentence.
- **11, A draft discarded by someone else.** On a 404 for the open draft, show a sentence (the draft
  was discarded by someone else) with a link back to the recipe, and stop editing. The indicator must
  not say Saved.
- **18, A line whose product went inactive** is marked **inactive** (as salts are). Its amount can still
  be edited and the line removed. The API refuses an inactive product only when a line is **chosen** or
  **changed to** it, not when an existing line's amount is edited.

**Minors**
- **2:** the taproom device on a typed `/recipes…` or Brew Log URL goes Home, as people do.
- **5:** Tab skips the read-only Lot text. It isn't a tab stop.
- **6:** the pull-down filters on what was typed (a case-insensitive match on the name, product, and
  maker), so "Munich" doesn't list 2-Row. Esc on the empty line clears the typed text.
- **8:** the summary bar shows eOG only when the recipe has fermenter sugar or fruit. The Brew Log header
  stays as §7 says.
- **15:** a draft copied from a draft says `based on "<draft name>" (from x.y)` in the editor and the
  Brew Log.

## Rules

As before: commits by name, with `Co-Authored-By`; no push, merge, rebase, stash, branch switch, or
checkout; no tokens printed; the Oxford comma; **never open `docs/current_work/reference/`**; no
disk-wide searches; only `[SEED]`, `[TEST-TEMP]`, and made-up names. Run new and changed specs alone.
**Don't run the full Playwright suite.** The lead runs it. If a migration is needed, tell me before you
run it against the dev DB, since the API is running.

## Done when

Gates as Stop 5: ExUnit twice, compile with warnings as errors, `hex.audit`, vitest, `tsc` for app and
e2e, build, and lint ≤ 3. Plus the whole `recipes` project and `d68-stop-0` green when run alone, and
COVERAGE updated with a row per gap. **Reply with:** commits; counts, with seeds; gap → test (proved by
revert); any migration; and `LEAD:` notes.

# Stop 7b: recheck fixes

2026-12-01 · lead. **Stop 7 accepted** (`ecde99d` to `cab407f`). Full local Playwright: every test
passed. Three timing flakes outside recipes (Scheduler Move mode, the d47 tank menu, and the Idea Boards
smoke) passed when rerun alone, and the projects they had held up then passed. The lead also checked that
the 19 real recipes print on one page for every turn. QA's recheck
(`docs/current_work/stepwise_results/d68_local_qa_recheck_report.md`) found 20 of the 21 gaps fixed, but
gap 6 is not fixed and there are 4 new gaps. Matt: **fix all**. Read the report's "New and remaining gaps".
**Nothing goes to DEV.**

## Do

- **24 (must-fix), Undo of a removed line whose product is inactive.** Undo brings the line back as it was,
  inactive mark included. The API's "no active product" refusal applies only when someone **chooses** a
  product for a line (a new line, or a changed product). It doesn't apply to restoring a line. Undo must
  never end at Not saved with a Retry that can't work.
- **23 (should-fix), the overflow is exactly 2 pages.** When the Brew Log can't fit one page, keep both
  columns and flow onto a second page, never 3. Keep the Notes box whole (never split across a page
  break). Rows that are already at their smallest stay there. Test both the 40-line / 8-step shape and the
  42-line / 11-step shape on all 3 turns, using `page.pdf` Letter = 2 pages, and assert that the last step
  (Set temp) and the Notes box are both present. Keep the 37-line shape at 1 page.
- **6 (minor, not fixed), the pull-down filter.** "Crystal" and "Munich" must list only items whose
  name, product, or maker contains the typed text (case-insensitive), and "Dextrose" must not list the
  purées. Find out why the extra items match (QA says the word appears nowhere in their library data), and
  test the grist and the sugar and fruit pull-downs.
- **22 (minor), the Rename bar.** Enter saves (as the button does), Esc cancels, and opening the bar
  puts the cursor in the name box with the text selected.
- **25 (minor), renaming a retired recipe.** The API refuses it with the same "This recipe is retired…"
  sentence.

## Rules and done when

As Stop 7: a regression test per gap, each proved by revert; commits by name; never open
`docs/current_work/reference/`; and **no full Playwright suite**. Gates as Stop 5, the whole `recipes`
project and `d68-stop-0` green alone, and COVERAGE rows for 22–25 (and 6 updated). Reply in Stop 7's
format.

# Stop 7c: recheck 2 minors

2026-12-01 · lead. **Stop 7b accepted** (`40dbd2e` to `40ad0f5`). The lead's check found all 19 real
recipes still on one page. QA recheck 2
(`docs/current_work/stepwise_results/d68_local_qa_recheck2_report.md`) found all 5 gaps fixed and
reported **pass with gaps**: 3 new minors. Matt: **fix all**. Read the report's "New gaps".

## Do

- **26, Esc on an existing line's pull-down.** Esc puts the line's current name back in the box at once
  (the list closes, nothing is sent), so the next key starts fresh, as the Add pull-down already does.
- **27, `restore: true` adds any inactive line.** This reverses my Stop 7b call: the server must check.
  When a line is removed, remember it (for example, a short-lived record of the removed line keyed by
  version, or a soft delete) and accept `restore` only for that same line, on the same draft and in the
  same section, within the Undo window plus a margin (about a minute). Anything else with `restore` is
  treated as a plain add (so an inactive product is refused). If this needs a migration, tell me before you
  run it against the dev DB.
- **28, a copied recipe's base.** A draft whose base is another recipe's version names it:
  `based on "[SEED] Sample Trail Pale" 1.0` in the title, the picker, and the Brew Log. The "has been
  published since" note compares only against **this** recipe's published versions. When the base is
  another recipe's version, it says, for example, "Copied from [SEED] Sample Trail Pale 1.0; this recipe's
  1.0 has been published since".

## Rules and done when

As Stop 7b: a regression test per gap, proved by revert; commits by name; never open
`docs/current_work/reference/`; no full Playwright suite. Gates as Stop 5, `recipes` and `d68-stop-0`
green alone, and COVERAGE rows for 26–28. Reply in Stop 7's format.

# Stop 7d: recheck 3 gaps

2026-12-01 · lead. **Stop 7c accepted** (`0002fd0` to `d17bf48`). QA recheck 3
(`docs/current_work/stepwise_results/d68_local_qa_recheck3_report.md`) found gaps 26, 27, and 28 fixed and
reported **pass with gaps**, with 3 new ones. Matt's standing call is to fix all of them. Read the report's
"New gaps". **Nothing goes to DEV.**

## Do

- **30 (should-fix), a pull-down pick that's pending or failed.** Like the cells (gap 13): the box shows the
  picked product at once, while it's Saving and after a failure. A failed pick marks the line with "Not
  saved yet." and Retry sends it. Test both a slow save and a blocked save.
- **29 (minor), a refused restore uses up the record.** This reverses your Stop 7c note: only a
  **successful** restore uses up the remembered line. A refused one (wrong section, product, or draft)
  leaves it, so the correct restore inside the window still works.
- **31 (minor), two removals and one Undo.** Every removal stays undoable for its own 10 s. Removals
  within the window share one Undo bar ("Removed 2 lines"), and Undo restores all of them in their old
  positions. Test two active lines, and an active line with an inactive one.

## Rules and done when

As Stop 7c: a regression test per gap, proved by revert; commits by name; never open
`docs/current_work/reference/`; no full Playwright suite (the lead runs it next). If the API needs a
restart, tell me rather than restarting it yourself. Gates as Stop 5, `recipes` and `d68-stop-0` green
alone, and COVERAGE rows for 29–31. Reply in Stop 7's format.

# Stop 8: DEV QA gaps and the two carried minors

2026-12-02 · lead. **Stop 7d accepted** (`70d2d32` to `dd89f6d`). The DEV gate on `a0b5c69`: Playwright
green after reruns (DEV load timeouts only). DEV QA (`docs/current_work/stepwise_results/d68_dev_qa_report.md`)
reported **pass with gaps**. Matt's call: fix DEV gaps 1 and 3, leave gap 2 as it is (a blank Minutes or
Day is an allowed value, and the Brew Log prints a blank When), and also fix local gaps 32 and 33 from
`d68_local_qa_recheck4_report.md`. Read both reports' gap sections. **Nothing goes to DEV.**

## Do

- **DEV 1 (must-fix), a second Bittering hop.** Ticking Bittering on another Boil hop **moves** the mark:
  the old line is cleared and the new one set, in one request the API accepts (no 422 in the UI path).
  The API's own rule (at most one, Boil only) stays for direct writes. The suggestion row follows the
  new line.
- **DEV 3 (minor), a draft published from another tab.** An edit refused because the version is now
  published shows the sentence and moves the editor to the published, read-only version (as with a stale
  save: the sentence plus the current state). No "Not saved · Retry" that can never succeed.
- **Both, the stuck "Not saved".** A refusal that Retry can't fix (a 422 the user must change, or a
  published or retired version) shows its sentence on the cell or the line and does **not** leave the
  save indicator at "Not saved · Retry". Later saves that succeed read Saved. Retry stays for failures a
  retry can fix (network, 5xx, timeout).
- **32 (minor), a pending or failed pick.** While a pick is Saving or failed, the whole row reads as the
  picked product: Maltster, Extract %, °L, Lot (or its equivalent in each section), and the section's
  summary line. A failed pick that's put back (Esc) shows the stored product's details again.
- **33 (minor), typing into a pull-down whose pick is saving.** Either a fresh search works while the
  first pick saves (keys are not dropped, and ↓ Enter picks from the new list), or the box says it's busy
  and takes no keys until the save lands. Pick one, and nothing may be picked from a stale list.

## Rules and done when

As Stop 7d: a regression test per gap, proved by revert; commits by name; never open
`docs/current_work/reference/`; no full Playwright suite (the lead runs it next). If the API needs a
restart, tell me rather than restarting it yourself. Use `caffeinate -ims` for long runs. Gates as Stop 5,
`recipes` and `d68-stop-0` green alone, and COVERAGE rows for DEV 1, DEV 3, 32, and 33. Also commit
`docs/current_work/stepwise_results/d68_dev_qa_report.md` as is. Reply in Stop 7's format.

# Stop 9: recheck 5 gaps

2026-12-02 · lead. **Stop 8 accepted** (`5bfe570` to `dbb4777`); the full local Playwright run is green.
QA recheck 5 (`docs/current_work/stepwise_results/d68_local_qa_recheck5_report.md`) found DEV 1, DEV 3, 32,
and 33 fixed, and reported **pass with gaps**, with 2 new ones. Matt's call: fix both. Read the report's
gap sections. **Nothing goes to DEV.**

## Do

- **34 (should-fix), Undo of a removed bittering hop after the mark moved.** Undo brings the line back in
  its place, with its amount and lot, **without** the bittering mark when another line has it now (with
  the mark when none does, as today). The restore is never refused for the mark alone. The Undo bar's
  usual rules stay.
- **35 (should-fix), the hop Use pull-down while saving or queued.** As gap 30 did for products: the
  control shows the Use just chosen at once, while it's Saving, queued behind a failed save, failed, or
  refused (then the sentence, and Esc puts the stored Use back). Choosing the same Use again sends
  nothing. Check the other pull-downs and choosers in the editor's lines (for example a sugar's or a spice's
  place, Mash / Kettle / Fermenter) and give them the same treatment if they have the same problem.

## Rules and done when

As Stop 8: a regression test per gap, proved by revert; commits by name; never open
`docs/current_work/reference/`; no full Playwright suite; if the API needs a restart, tell me. Use
`caffeinate -ims` for long runs. Gates as Stop 5, `recipes` and `d68-stop-0` green alone, and COVERAGE rows
for 34 and 35. Also commit `docs/current_work/stepwise_results/d68_local_qa_recheck5_report.md` as is.
Reply in Stop 7's format.
