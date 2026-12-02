# D68: Recipes — Plan

2026-11-25 · lead. **Spec:** `specs/d68_recipes_spec.md` (approved by Matt 2026-11-25; A1–A6
answered; UDM mapping §4.7). **Branch:** `d68-recipes`, from `develop` @ `78756c0` (spec commit
`9d8fd37`). The builder works in `~/src/rockcut`.

**Local-only references (git-excluded, never commit, never paste recipe data into briefs or commits):**
`docs/current_work/reference/Recipes Current.xlsx` (the workbook), `recipe_editor_mockup.html` (the
mockup; open it in a browser, it runs on its own), and the import file `d68_recipes_import.json`
(made in Stop 5).

## Where things are (as of `78756c0`)

- **Old recipe API:** `lib/rockcut_api/brewing/{recipe,recipe_ingredient,mash_step,recipe_process_step,water_profile,brew_turn,batch_log_entry}.ex`,
  context `brewing.ex`; controllers `recipe_*`, `mash_step_`, `water_profile_`, `brew_turn_`;
  router ~271–282 (personal scope) and ~465–472 (device scope: brands, brewery_settings).
  `recipe_ingredients.lot_id` points at a **lot** (the model D68 replaces).
- **Old recipe UI:** `pages/recipes/` (`RecipeDetail` + `tabs/{GrainBill,Mash,Process,Water}Tab`,
  four dialogs), route `/brands/:brandId/recipes/:id` (`App.tsx` ~286); `BrandDetail` lists recipes;
  `BreweryDashboard` shows recent recipes; `hooks/useRecipeEstimates.ts`, `lib/recipeEstimates.ts`.
- **Formulas:** `formulas/formula_catalog.ex` (`est_og`, `est_ibu` by `recipe_id`),
  `formulas/functions/brewing_calcs.ex` (1.050 gravity: DR-2), `/api/formulas/execute`
  (Stop 0's raw-error carry-in), parity test `brewing_calcs_parity_test.exs`.
- **Things that read recipes today:** `Inventory` lot delete refusal ("A recipe uses this lot", ~936–976)
  and the lot picker label (~676); `GrainLotDialog` and `lib/inventory.ts` ~132 (recipe lot picker);
  `Seeds.Synthetic` cleanup (~314–341, ~970); `production/flags.ex` signs a "recipe version" string
  (D48) — check what it hashes before the tables change; `authz_parity/brewing_test.exs`,
  `device_route_matrix_test.exs`, `wrong_type_ids_sweep_test.exs`, `param_ids.ex`,
  `missing_parent_test.exs` list the old routes.
- **Brewery settings (D63):** `lib/rockcut_api/brewery_settings/settings.ex` (`@numbers`, `@starts`,
  two equation fields), context `brewery_settings.ex`, `BrewerySettingsPage.tsx`.
- **Catalog and inventory (D60–D65):** `ingredients/{catalog,products,inventory,use_order,units,ions,features}.ex`.
  `UseOrder.use_order(ingredient_id, form)` gives a hop's list across makers. `Ions` has the
  water-salt ion contributions. Product pages: `pages/ingredients/ProductPage.tsx`, hop use order
  `UseOrderSection.tsx` on `IngredientDetail.tsx`.
- **Brands:** `brewing/brand.ex` (`target_abv/ibu/srm`, status), `pages/brands/`.
- **Process templates (D46):** `lib/rockcut_api/production/` (templates); brands don't link to one yet.
- **Ordered lists:** `pages/production/OrderedList.tsx` over `components/dnd/` (D63 reused it).
- **Permissions:** `authz.ex` (`:brewing` area; `:brewery_settings`), devices deny-by-default with
  the D31 parity suite; UI `DEVICE_PAGES` and the nav in `App.tsx`.
- **Seeds:** `priv/repo/seeds.exs` + `seeds/*_reference.exs` (run every release), `Release.seed/0`.

## Shape

### Calculations first, and alone
`RockcutApi.Recipes.Calc` is a **pure module**: it takes a plain map (the version's values, lines
with their resolved product specs and expected-lot values, steps, salts, brand, settings) and returns
every number in spec §5. No Repo calls inside it. A separate `Recipes.CalcInput` builds that map from
the database (expected lots, use order, settings, overrides). That keeps the math testable from
fixtures and lets D67/D66 call it with a batch's own lots.

- **Fixtures:** ExUnit fixtures with the two `[SEED]` recipes and hand-worked numbers, plus the
  workbook-derived checks the spec names that aren't recipe data: the Calcs-tab ABV pairs
  (21.44/2.5 → 10.63 %, 12.45/2.4 → 5.36 %), the 7 bbl volume chain (7.50 / 7.71 / 0.29 / 8.00 / 8.34),
  the °P cubic, Malowicki factors (0.673 at 202 °F, 0.174 at 170 °F).
- **The 19-recipe check is local only:** a test tagged `:workbook` that reads
  `d68_recipes_import.json` when it exists (skipped otherwise, never in CI) and asserts each recipe's
  OG (±0.1 °P) and Modified Tinseth IBU (±0.5) against the scoping values. The lead runs it.
- **Precision:** Decimal in storage; floats inside `Calc` are fine (the workbook is floating point);
  round only for display and storage of calculated values.

### Data
- **Migration 1 (refuse if any row):** drop `recipe_ingredients`, `mash_steps`,
  `recipe_process_steps`, `water_profiles`, old `recipes`; repoint `brew_turns.recipe_id` →
  `recipe_version_id` and `batch_log_entries` as needed (both empty on prod); create `recipes`,
  `recipe_versions`, `recipe_lines`, `recipe_steps`, `recipe_salts` (spec §4). The migration checks
  each old table is empty and raises a sentence if not.
- **Migration 2:** brand fields (attenuation low/typical/high, knockout override, whirlpool/hop stand
  overrides, `process_template_id`), `brand_categories` (Ale 68 °F, Lager 53 °F) and
  `brands.category_id` (backfill: German Monk Lager brands and the lager templates → Lager, else Ale;
  required after backfill). **Migration 3:** brewery settings: one `ibu_equation`
  (`modified_tinseth`; drop the two D63 columns), mash defaults 45/15/90, slurry cell count 1.0,
  slurry density 8.8.
- **Versions:** a draft has `name` (unique among the recipe's drafts), `based_on_version_id`;
  `major/minor` null until published; publish takes the number inside a `BEGIN IMMEDIATE` write
  (two publishes at once can't take the same number); `lock_version` on every draft write.
- **Lines:** one table with a `section` enum (spec §4.3); `product_id` for product sections,
  `ingredient_id` + `form` for hops; `amount`, `unit`, `amount_text`; `use`, `minutes`, `day`,
  `note`, `bittering`, `auto`, `pitch_rate`, `preferred_lot_id`. DB checks: bittering only on a boil
  hop line, at most one per version (partial unique index).
- **Steps:** `recipe_steps` for mash types (typed) and boil/whirlpool/hop_stand (written by the app
  whenever the version's boil, whirlpool or hop-stand values or hop uses change, so a published
  version's routing is complete).

### API
- `GET /api/recipes` (by brand, counts of drafts), `POST /api/recipes` (blank or copy of a version,
  name rule §14 A5), `PATCH` (name, status), `GET /api/recipes/:id` (versions list).
- `GET /api/recipe_versions/:id` → the version, lines, steps, salts, **and `calc`** (spec §5).
- Draft writes, each with `lock_version`, each answering the whole draft + `calc`:
  `PATCH /api/recipe_versions/:id` (values, name), `POST/PATCH/DELETE …/lines`, `PUT …/lines/order`
  (section + ids, like D63's reorder), same for steps; `PUT …/salts`.
- `POST /api/recipe_versions/:id/drafts` (new draft from any version), `POST …/publish`
  (`{kind: minor|major}`), `DELETE` a draft. Published versions refuse writes (422 sentence).
- `GET /api/recipe_versions/:id/brew_log?turn=` → everything the sheet prints (calc, expected lots,
  steps with targets), so the sheet has no math of its own.
- `est_og` / `est_ibu` formulas call `Calc` for a version (DR-2); the raw-error carry-in is fixed in
  Stop 0 regardless.
- Authz: `:recipes` (`:read` Brewery members + brewhouse device; `:write` Brewery members, no
  devices); `brand_categories` defaults under `:brewery_settings :manage`. Add every route to the
  parity, device-matrix, wrong-type-ids and missing-parent suites (they fail the build otherwise).

### Editor (the biggest UI piece)
- Build from the mockup's behavior, not its code: MUI table cells styled as the mockup, a shared
  `RecipeGrid` (section config: columns, catalog, defaults) used by every section, so empty-line,
  Tab/Enter/Esc, math/units, reorder (OrderedList's drag + arrows + Alt+↑/↓) and decimal alignment
  live in one place.
- `lib/amountExpr.ts`: the math/units parser (`55 x 1.5`, `8 oz`, parentheses, ×, x, *), pure, with
  Vitest. The API re-parses `amount_text` and refuses what it can't read (it doesn't trust the client).
- Save per committed cell; a small queue so fast typing never sends two writes at once; 409 → the
  sentence and the server's draft.
- Summary bar and bittering row read `calc` from the last answer; the IBU pull-down only switches
  which `calc` value shows.
- Retire `pages/recipes/*`, `useRecipeEstimates`, `recipeEstimates.ts`, their routes and specs;
  `BrandDetail` and `BreweryDashboard` link to the new pages. This clears 4084's five lint errors.

### Brew Log
- `/recipes/:id/versions/:vid/brew-log?turn=` renders the sheet (layout B) from the `brew_log`
  answer; print CSS `@page { size: letter portrait; margin: 0.5in }`. The fit loop (row height 24 →
  14 px, then per-cell text shrink, never wrap) runs on load and before print.
- Test the fit with the longest recipe shape (three-step mash, hop stand, 10 hop lines, 6 grains,
  4 additions) in Playwright at the Letter size: one page, no cell overflowing.

### Import (A2)
- `scripts` (local, lead-run): read the workbook → `d68_recipes_import.json` (git-excluded) with the
  name mapping table below; refuse unmapped names with a list.
- `Release.import_recipes(path, replace: false)`: creates the 8 brands (seasonal), sets categories,
  templates, target IBUs, attenuation; creates each recipe and publishes 1.0 by the same code path
  as the app; skips an existing recipe name unless `replace: true`. Run on DEV first (with the
  file copied up and deleted after), then prod after the release, both over `fly ssh`.
- **Name mapping** (workbook → catalog), kept in the import script, filled while building it:
  2-Row Genie Pale → Root Shoot 2-Row; Wheat, Malted White → Root Shoot Wheat, White; Columbus
  (any crop) → Columbus T90 Pellet; Citra (24-cryo) → Citra Cryo; Candy Syrup (Mayhem); lime →
  None Lime (fermenter); … every other name matched exactly or listed for the lead.

## Stops

0. **Carry-ins** (spec §3): Use order button + ingredient-name links (tap-through tests) first, then
   db_connection, T9, formulas 404, OfferDialog, wording, the two test fixes. No migrations. Matt's
   phone check of the long-press drag happens when this is on DEV.
1. **Data + `Calc`** (§4, §5): migrations, schemas, `CalcInput`, `Calc` with fixtures; flags.ex
   checked; old tables gone from every suite.
2. **API** (§6.4, §9): recipes, versions, drafts, publish, lines, steps, salts, brew_log, Authz
   and the route suites; `[SEED]` recipes A and B (made-up) in `Seeds.Synthetic`.
3. **Editor** (§6) replacing the old pages; brand fields and categories on the brand page;
   Brewery settings additions on the settings page.
4. **Brew Log** (§7).
5. **Import** (§8, A2): the local JSON, `Release.import_recipes`, the `:workbook` check (lead).
6. COVERAGE, then the gate: local gate → local QA (360 px, slow network, two people on one draft;
   every screen reached by tapping through) → DEV Playwright + DEV QA → import on DEV.

Each stop ends with a report to the lead; the next has its own brief. Expect a fix cycle after QA.

## Risks

| Risk | Guard |
|---|---|
| Recipe data leaks into git or a brief | Import file and workbook are git-excluded; `[SEED]` recipes are made up; the `:workbook` test reads the file only if present; lead checks `git diff` for workbook names before each landing |
| Calc drifts from the workbook | Fixture checks for every formula; the 19-recipe check before the release |
| Autosave races (fast Tab, two people) | Client write queue; `lock_version` on every write; Playwright two-browser test |
| Publish numbering collides | Number taken inside `BEGIN IMMEDIATE`; ExUnit with two concurrent publishes |
| Dropping the old tables breaks other suites | The migration refuses non-empty tables; every route list updated in Stop 1–2; full ExUnit each stop |
| Brew Log overflows a page on a long recipe | The longest-shape Playwright check at Letter size |
| flags.ex signatures change meaning | Read what it hashes in Stop 1; keep its input stable or migrate the stored hashes |
| A run crossing midnight | Don't start a long run after 23:00 (5911) |

## Release
Rollback restores the snapshot (spec §11). Read-only prod checks before it (recipe tables and brew
turns empty, the eight brands absent, every mapped product present). After the release: the import
over `fly ssh`, then Matt's checks (Galactic and one lager against the sheet, a printed Brew Log).
