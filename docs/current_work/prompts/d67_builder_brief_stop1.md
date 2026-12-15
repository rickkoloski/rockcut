# D67 builder brief: Stop 1 (recipe additions)

2026-12-09 · lead → builder.

## Stop 0, from the lead's side

Accepted (`f297836`..`58f220c`). Notes:
- **The user-reference indexes migration** went past the brief; accepted, it stays.
- **Schedule budget:** Matt chose to measure DEV at the Stop 6 gate. Until then the Stop 4 budget is
  provisional: **+20 % on your local Stop 0 figures** (first load 7.4 ms median, changed range 6.9 ms,
  same DB shape). The task board's slow All departments read stays watch-only; DEV numbers come at the gate.
- **One process note:** your migration took the lead's API down (503, ~5 min) and you migrated the lead's
  dev DB yourself. Next time: when you commit a migration, **tell me before anything hits the running
  API**, and I'll migrate the dev DB and restart. Run your own checks in the test DB (`mix test`) or on a
  copy, as you did for the reseed timings.
- The local API was restarted (20:45), so the timing lines are on.

## Read first

- **Spec:** **§9** (all of it), §2 decisions 13–15, §11 (the "Rename / delete" and "First Wort factor"
  rows), §15 "Recipe additions", §17 **L1** and **L14**.
- **Plan:** "Data (migrations)" item 1, "First Wort", "Where things are" (Recipes, Brewery settings).
- **D68 record** (`stepwise_results/d68_recipes_COMPLETE.md`): version numbering, `publish/4`,
  `discard/3`, gaps 10 and 25, and how the editor handles refusals (red cell, save line).

Same "Where and how" rules as Stop 0 (`d67_builder_brief_stop0.md`), plus the migration note above.
**Stop after Stop 1 and report.**

## Do

1. **First Wort** (§9.1).
   - Add `first_wort` to the **Hops, brew day** uses in `recipes/line.ex` (`@uses` ~17). No column change.
     Label "First Wort" in the editor's Use pull-down, listed first.
   - **Bittering:** a First Wort line can be the bittering hop. The refusal (~141) becomes "Only a Boil or
     First Wort hop can be the bittering hop". Check `move_bittering` and the bittering suggestion: the
     suggestion solves for a First Wort line's pounds through the same utilization (× factor).
   - **IBU in all three equations** (L1), in `recipes/calc.ex`: a First Wort line is a boil addition at
     `t = boil_min`, then × `first_wort_factor`, with the pellet / Cryo factor as for any pellet hop.
     - Tinseth: `t = boil_min`.
     - Modified Tinseth: the boil integral for the whole boil, plus the after-flame-out part as for a boil
       hop.
     - RC 2026 (`rc_2026_ibu/7`, boil only today): `t = boil_min` × factor.
     - `hop_line_ibu/7` (the hand checks) agrees.
   - **Brewery setting** `first_wort_factor`: default 1.10, 1.00–1.50, 2 places (`brewery_settings/settings.ex`
     `@numbers`), owners and Brewery managers edit, Brewery sees it. On `BrewerySettingsPage.tsx` beside
     the pellet factor. `calc_input.ex` `settings/1` passes it to Calc.
   - **Brew Log:** First Wort rows before the boil additions, labelled "First Wort (in the kettle during
     lauter)".
   - **Import** (`recipes/import.ex`): if the workbook's use text can carry First Wort, map it; if not,
     leave the import unchanged and say so. Don't open or print the real import file; read the import
     code and its tests.
2. **Version names** (§9.2).
   - A version **keeps its name** on publish (`publish/4` ~460 drops it today). `label/1` stays the number;
     add a display label "1.2 · Citra short" (number · name when there is a name) for the version picker,
     the version list, and the Brew Log.
   - Names are **unique per recipe across drafts and published versions** (today: drafts only, ~319–331 and
     the `unique_constraint` in `version.ex` ~84). Change the index in a migration; check existing data
     can't violate it (published rows have no names today; say what you checked). Sentence: "This recipe
     already has a version with that name".
   - **Rename** on any version, any time, by any Brewery member, including a used version. A retired
     recipe's versions can't be renamed (as recipe names, D68 gap 25). Editor: Rename on the version menu.
3. **Delete a version** (§9.3, L14 option b).
   - **Delete version** on a **published** version that no batch uses. In this stop "used" = any
     `brew_turns.recipe_version_id` row (the old brew turns). Stop 2 adds `batches.recipe_version_id`;
     put the "is it used" check in **one function** so Stop 2 extends it in one place, and leave a
     one-line comment saying so.
   - Used: 422 "Used by #41, #44: change their recipe to delete it" (batch numbers; P-/X-number for an
     unbrewed one).
   - The recipe's **only** version: 422 "Retire the recipe instead" (as D68).
   - Drafts based on it keep their base's base (D68 gap 10).
   - Deleted **completely** (version and lines). Numbers come from the highest **existing** published
     version, so deleting the latest frees its number (delete 1.2 → the next minor publish is 1.2); deleting
     an older one leaves a gap. Check `publish/4` already works that way; fix it if not.
   - `recipe_notes` table (recipe_id, text, user_id, inserted_at; migration): on delete, write "1.2 deleted
     by Jake Brewer, Dec 9, 2026" (Colorado date) in the same transaction. Shown under the version list.
     Delete and the note in one `BEGIN IMMEDIATE` write, like `publish/4`.
   - Editor: Delete version on the version menu with a confirm (the existing `ConfirmDialog`, phone Back
     closes it).
4. **Permissions** (§11): rename and delete for Brewery members, managers, and owners; the First Wort
   factor for managers and owners (view for members and the brewhouse device). Every new route goes
   through `Authz` and gets its rows in the route suites that fail the build when a route is missing
   (`authz_parity/`, `device_route_matrix_test.exs`, the `wrong_type_ids` sweep,
   `missing_parent_sweep_test.exs`, `param_ids.ex`).
5. **`impact.ts`:** new spec files go in the `recipes` project; add couplings only if a new spec reads
   another area (for example the Brewery settings page).

## Tests

- **ExUnit:**
  - First Wort IBU in all three equations, each equal to the same hop at full boil × factor. Pin the × 1.1
    figure with a **made-up** recipe of the Enos shape (2 lb at 3.5 % alpha, 120-minute boil; your own
    numbers, not the workbook's). Factor 1.0 equals full boil. Pellet / Cryo factor applies.
  - First Wort as bittering: allowed; the suggestion solves through the factor; Whirlpool still refused
    with the new sentence.
  - The setting's limits (0.99 and 1.51 refused) and permissions.
  - Name kept on publish; uniqueness across drafts and published; rename of a used version; a retired
    recipe's rename refused.
  - Delete: latest frees the number; older leaves a gap; used refused with the batch numbers; only
    version refused; draft based on it keeps the base's base; the note written in the same transaction.
  - The route suites green with the new routes.
- **Playwright** (`recipes` project, `[TEST-TEMP]` recipes of its own, cleaned up, worker-safe): the
  §15 "Recipe additions" scenarios: First Wort line and bittering; factor change as `breweryMgr` moves the
  IBU (restore the factor afterwards: it's shared state, add it to `SHARED_STATE` or use a lock as the
  D63/D68 settings specs do); publish with a name, rename after use (use an old brew turn fixture via the
  API or seed); delete latest, delete older, refused used, refused only version. One check at 360 px that
  the version menu's Rename and Delete are reachable without sideways scroll.

## Checks

- Full `mix test` once (report the count; Stop 0 ended at 3,328).
- `mix compile --warnings-as-errors`; `pnpm tsc --noEmit`; `tsc -p tsconfig.e2e.json`; lint (only the 3
  known errors).
- Your new and changed Playwright specs: twice, green. `pnpm e2e --changed --dry-run` output for this
  stop's diff.
- Runs-table rows in the COMPLETE doc; a Stop 1 section.
- Tell me when the migrations are committed so I can migrate the dev DB; then I'll check the editor by hand.

## Report

Commits; ExUnit and Playwright counts; the First Wort numbers your fixture pins (all three equations, 1.1
and 1.0); what `publish/4` did about numbers after a delete and whether you changed it; the import
finding; new routes and their suite rows; anything Stop 2 should know.
