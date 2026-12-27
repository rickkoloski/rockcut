# D67 builder brief: Stop 2 (a recipe on the batch)

2026-12-09 · lead → builder.

## Stop 1, from the lead's side

Accepted (`1ee51bf`..`5db43c2`). The table rebuild, the separate delete route, and `Recipes.used_by/1` are
all fine. **"Draft n" dropped on publish, typed names kept:** confirmed by Matt (2026-12-09). Add a line to
the COMPLETE doc's decisions.

## No Playwright runs in this stop (Matt, 2026-12-09)

It's late, and full runs don't start after 23:00. **Write and type-check the Playwright specs, but don't
run any Playwright** (not your own specs, not `--changed`, not the full suite). Stop and report when the
code, ExUnit, and the specs are written. The lead runs Playwright tomorrow in its own herdr tab with a
watch split.

## Read first

- **Spec:** **§4** (all of it), §2 decisions 1–2, §11 (the "Set a batch's recipe / turns" row), §13
  (Prod), §15 "Recipe on the batch" and "Publish → Move batches", §17 **L2, L3, L4, L13, L15**.
- **Plan:** "Data (migrations)" item 2, "Recipe on the batch", "Where things are" (Batches, Gantt UI).
- **D47–D50 code** you'll touch: `production/batches.ex` (`plan/1` ~220, `update/2` ~717,
  `copy_steps!/4` ~383 for "1 of 2" / "2 of 2"), `splits.ex`, `parts.ex`, `undo.ex`, `batch_changes.ex`;
  `Gantt/PlanBatchDialog.tsx`, `Gantt/BatchDialog.tsx`, `pages/batches/BatchFormDialog.tsx`.

Same "Where and how" rules as Stop 0 (`d67_builder_brief_stop0.md`). **Migrations:** commit the migration
on its own first and tell me; I migrate the dev DB and restart the API before your schema changes load
(the dev server reloads from this tree).

## Do

1. **Data** (migration): `batches.recipe_version_id` (nullable, FK to `recipe_versions`), `batches.turns`
   (1–3, nullable while no recipe), `batches.day_one_turns` (nullable; 0..turns; null unless the batch is
   brewed over two days). CHECKs in the table (SQLite rebuild if needed, as Stop 1 did; say so).
   A version with a batch on it can't be deleted: extend `Recipes.used_by/1` with batches (planned,
   pencilled, brewed). Refusal names them ("#41", "P2", "X1").
2. **Choosing the recipe** (§4.2), API first:
   - `Batches.plan/1` and `update/2` take `recipe_version_id`, `turns`, `day_one_turns`. Only **published**
     versions of a recipe **of the batch's brand** that is in use (not retired); anything else is a 422
     sentence.
   - **Defaults** computed on the server too (the client shows them): the brand's recipe in use (first by
     position), newest published version; turns = round(volume ÷ target yield), clamped 1–3. No recipe is
     allowed (a brand with none). Changing the **brand** clears the recipe and applies the new brand's
     default unless the request names one.
   - **Turns by day** (L4): a two-day brew splits larger half first (2 = 1 + 1, 3 = 2 + 1); a changed split
     is kept in `day_one_turns`; blank follows the default, also when turns change; unticking "over two
     days" puts all turns on day 1. One pure function for "turns on day 1 / day 2" that Stop 4 will call.
   - A **brewed** batch refuses a recipe or turns change (422 sentence; D66 owns its own copy).
   - A **split part** has no recipe of its own (L3): its share = its volume ÷ the parent's volume; the
     parent's recipe and turns apply to the whole tree. A part's update refuses recipe fields (422), and
     its JSON shows the parent's recipe as read-only data.
   - **Pencilled** batches can have a recipe (it counts nowhere until planned; Stop 4).
   - **Undo** (D47) restores recipe, turns, and day_one_turns like other batch fields. History lines for
     recipe changes ("Recipe A 1.0 → 1.1", "Turns 2 → 3").
   - **The brewhouse device** sets recipe and turns with a staff code (L13, D50 `StaffCodeActing`); other
     devices 403. Route-suite rows for anything new.
   - Batch JSON: `recipe_version_id`, the recipe and version display label ("Recipe A 1.0" / "1.2 · Citra
     short"), `turns`, `day_one_turns`, the computed day split, and the target yield.
3. **Dialogs** (UI):
   - **Plan batch** (`PlanBatchDialog`), **Gantt batch dialog** (`BatchDialog`), and the old **Edit batch**
     (`BatchFormDialog`): a **Recipe** picker (the brand's recipes in use, each with its published versions,
     newest first, no drafts), **Turns** (1–3) with "2 turns × 7 bbl = 14 bbl" beside the volume, and
     **Day 1: _ turns · Day 2: _ turns** when the batch is brewed over two days.
   - When volume ≠ turns × yield (2 places), the dialog shows the §4.2 sentence before saving ("batch is
     15 bbl, 2 turns × 7 bbl = 14 bbl"). Save is never refused. **The flag itself is Stop 5**; don't add
     it now.
   - No recipe: "No recipe: planned need not counted" in the dialog and the bar tooltip.
   - A part's dialog shows the parent's recipe and its share read-only. A brewed batch's recipe is
     read-only.
   - 360 px: reachable without sideways scroll; phone Back closes new dialogs (`useBackCloses`).
4. **Publish → Move batches** (§4.3):
   - `publish/4` answers the list of **unbrewed** batches (planned and pencilled, parts excluded: the parent
     carries the recipe) on **earlier versions of the same recipe**.
   - `POST /api/recipe_versions/:id/move_batches` `{batch_ids}` moves the ticked ones in one
     `BEGIN IMMEDIATE` write, each with a History line; refuses batches not on that recipe, brewed, or
     already moved (422 naming them). Permissions per §11 (Brewery people; the brewhouse device with a
     staff code).
   - Editor: after a publish that returned batches, the **Move batches to x.y?** dialog: one row per batch
     (label, brand, brew day, version now), planned ticked, pencilled unticked; **Move** / **Not now**.
     No batches: no dialog.
5. **`Release.attach_recipes/1`** (L15), dry-run by default: each unbrewed planned batch without a recipe
   gets its brand's recipe in use and default turns (and the default day split); brands with none get none;
   prints a summary (counts per brand, no recipe contents). Tested; **not run** anywhere but the test DB.
6. **Seeds:** give the `[SEED]` planned batches recipes (made-up `[SEED]` recipes; the seed already has
   recipes for brands A/B, check). Keep the existing production specs' expectations working: report which
   seeded batches you changed and why each spec that reads them still holds. Reseed timings stay within
   Stop 0's stages.
7. **`impact.ts`:** narrow the Stop 0 recipes ↔ production couplings to the specs that actually read
   recipes on batches (your new specs, plus any existing production spec that does), as Stop 0's report
   suggested. Register the new specs.

## Tests

- **ExUnit:** defaults (turns rounding and clamping; brand default by position; newest published); a draft
  or another brand's version refused; brand change clears; turns by day (all the L4 cases, including 1
  turn on day 2 and a kept split surviving a turns change only when still valid; say what you chose when
  it isn't); brewed batch refused; part refused and its share; Undo restores; History lines; device with
  and without a staff code; `used_by` with batches; publish answers the list (planned, pencilled, not
  parts, not brewed, not other recipes); `move_batches` (moves, refusals, one transaction);
  `attach_recipes` dry run and real run in the test DB; the route suites with the new route.
- **Playwright** (written and type-checked, **not run**): §15 "Recipe on the batch" except the volume
  mismatch flag and Need lines (Stops 4–5; leave a `test.fixme` naming the stop), and "Publish → Move
  batches". `production` project, worker-safe at 4 workers (D71 copies, `[TEST-TEMP]` batches and recipes
  of its own, cleaned up). The 6285 scenario already exists; extend it only if the dialogs changed it.

## Checks

- Full `mix test` once (Stop 1 ended at 3,363); `mix compile --warnings-as-errors`.
- `pnpm tsc --noEmit`, `tsc -p tsconfig.e2e.json`, lint (only the 3 known errors), vitest.
- `pnpm e2e --changed --dry-run` output (a dry run lists tests; it doesn't run them, so it's allowed). If
  `--help`-style flags start the setup stage, don't use them.
- COMPLETE doc: a Stop 2 section and Runs-table rows for what you ran.

## Report

Commits; ExUnit count; what you chose for the edge cases above; the seeded batches you changed; the
`attach_recipes` dry-run summary on the test DB; the dry-run selection; the specs written and which
scenarios are `fixme` for later stops; anything Stop 3 should know.
