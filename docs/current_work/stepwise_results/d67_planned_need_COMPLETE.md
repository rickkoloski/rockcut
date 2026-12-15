# D67: Planned Need — Complete

**Spec:** `docs/current_work/specs/d67_planned_need_spec.md`
**Plan:** `docs/current_work/planning/d67_planned_need_plan.md`
**Completed:** 2026-12-15 (DEV gate; Stops 0, 1 and 2 done 2026-12-09; Stops 3, 4 and 5 done 2026-12-10; Stop 6
part 1 (docs) 2026-12-10). Ships with D66 and D68.
**Last code commit → ready:** `33f4970d` 2026-12-15 08:38 → DEV gate passed and merge approved by Matt
2026-12-15 13:02 (4 h 24 min). Gate run on `b287b87`; the commit after it adds only this record and one
`KNOWN_FLAKES` entry (no app or test-behavior change, no rerun).

**Fallback point:** tag `pre-d67-2026-12-09` → `c89ad642a9e186f25030638bb5e87a094c0a84b7`.
**DEV snapshot:** `vs_Rw9Qxxy96ojSy5Gzag` (2026-12-15, before the first D67 DEV deploy; 5-day retention). DEV data: Galactic test recipe (id 56) deleted, then reseed, then the 19 recipes imported (brand `template` keys left out: DEV has only the `[SEED]` templates). PR #105.

---

## Summary

_Stub: written at close-out._

---

## Runs

Every gate run, full or partial, local and DEV: one row per `pnpm e2e` run, filled from its summary
(`rockcut-ui/e2e-results/<ts>/summary.md`). **Misses** = specs a later run failed that the fix loop's
`--changed` didn't select. **Notes:** what the run was for, every failure, and every flaky or possibly
non-deterministic test (what it depends on, and fixed or filed as 5911).

| When (Denver) | Where | SHA | Workers | Projects | Passed | Failed | Flaky | Not run | Min | Reruns | Misses | Notes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 2026-12-09 20:2x | local | `f297836` (uncommitted then) | 4, `--repeat-each=2` | `production` `--no-deps`: `d67-edit-batch.spec.ts` | 0 | 2 | 0 | 0 | 0.2 | 0 | — | Stop 0 (6285). 401 in `Made.cleanup`: the auth files were stale. `setup` run, then again. |
| 2026-12-09 20:2x | local | same | 4, `--repeat-each=2` | same | 0 | 2 | 0 | 0 | 0.2 | 0 | — | The spec's `getByLabel('Notes')` matched Tasting Notes too; `exact: true`. |
| 2026-12-09 20:2x | local | same | 4, `--repeat-each=4` | same | 4 | 0 | 0 | 0 | 0.2 | 0 | — | Four copies at once (D71 worker copies). |
| 2026-12-09 20:36 | local | `db267cf` | 4 | same | 1 | 0 | 0 | 0 | 0.2 | 0 | — | Stop 0 check, run 1. |
| 2026-12-09 20:36 | local | `db267cf` | 4 | same | 1 | 0 | 0 | 0 | 0.1 | 0 | — | Stop 0 check, run 2. |
| 2026-12-09 20:36 | local | `db267cf` | ExUnit | full `mix test` | 3,328 | 0 | 0 | 0 (1 excluded, `:workbook`) | 3.6 | 0 | — | Stop 0. D71: 3,320; +8 new (3 + 2 + 3). Ecto printed its out-of-order notice for `20261106120001` (a migration test re-runs it after the new `20261209120001`); no failure. |
| 2026-12-09 22:00 | local | `1ee51bf` + Stop 1 work tree | ExUnit | full `mix test` | 3,363 | 0 | 0 | 0 (1 excluded, `:workbook`) | 3.6 | 0 | — | Stop 1. +35 on Stop 0's 3,328 (new: 8 First Wort calc, 18 recipe additions API, 1 import, 12 authz parity rows; 4 existing tests' sentences and labels updated for D67, 1 settings row). |
| 2026-12-09 22:0x | local | same | 1 | `recipes` `--no-deps`: `d67-additions.spec.ts` | 6 | 0 | 0 | 0 | 0.9 | 0 | — | Stop 1, first run of the new spec (after the lead migrated the dev DB). |
| 2026-12-09 22:1x | local | same | 1 + 1 | `recipes` + `ingredients` `--no-deps`: d67-additions, stop7, versions, stop8, d63-stop-3 | 56 | 4 | 0 | 0 | 6.2 | 0 | — | Mistake: two projects side by side (the runner never does). d63-stop-3 and the d67 factor test both wrote the one settings row. Two real: S7b gap 22 (the menu took the Rename field's focus; fixed in the editor) and S7c gap 28 (expected the old unnamed "Version 1.0"; now "Version 1.0 · S7c second"). |
| 2026-12-09 22:21 | local | `ba4b625` (specs uncommitted) | 1 | `recipes` `--no-deps`: d67-additions, stop7, versions, stop8 | 41 | 0 | 0 | 0 | 6.0 | 0 | — | Stop 1 check, run 1. |
| 2026-12-09 22:27 | local | same | 1 | same | 41 | 0 | 0 | 0 | 6.0 | 0 | — | Stop 1 check, run 2. |
| 2026-12-09 22:33 | local | same | 1 | `ingredients` `--no-deps`: d63-stop-3 | 19 | 0 | 0 | 0 | 0.9 | 0 | — | Stop 1 check (the settings page gained First Wort factor), run 1. |
| 2026-12-09 22:34 | local | same | 1 | same | 19 | 0 | 0 | 0 | 0.9 | 0 | — | Run 2. Factor back at 1.1, no `[TEST-TEMP] d67` batches left. |
| 2026-12-09 23:0x | local | `26e18d2`..`830065b` + Stop 2 work tree | ExUnit | full `mix test` | 3,397 | 0 | 0 | 0 (1 excluded, `:workbook`) | 3.9 | 0 | — | Stop 2, mid-work (started before the recipes list's `published` field). |
| 2026-12-09 23:2x | local | `72ae6b1` | ExUnit | full `mix test` | 3,397 | 0 | 0 | 0 (1 excluded, `:workbook`) | 3.7 | 0 | — | Stop 2 check. +34 on Stop 1's 3,363 (18 `batch_recipe_test`, 15 `d67_batch_recipe_test`, 1 seed test; the route matrix test reads a real batch). |
| 2026-12-09 23:18 | local | `aec03cf` + specs | — | `pnpm e2e --changed --dry-run` (lists only) | — | — | — | — | — | — | — | Stop 2. **Full suite** (shared paths: `lib/production.ts`, `lib/recipes.ts`, `lib/batchRecipe.ts`, `router.ex`, the four D67 migrations). Entries: `brewery-settings`, `area-brands-and-batches`, `batches-in-recipes`, `stock-shows-planned-need`, `area-production`, `recipes-on-batches`, `area-recipes`, and the project followers. No Playwright run in Stop 2 (Matt). |
| 2026-12-10 | local | `604647a` (after a reseed) | 4 | full `pnpm e2e` (lead) | 1,181 | 2 | 0 | 5 skipped | 59.4 | 0 | — | Stop 2 gate, lead's run. Both failures in `production/d67-batch-recipe.spec.ts` (`:104`, `:161`), one cause: `BatchRecipeSection`'s outer box had `data-testid="batch-recipe"`, the id `RecipeFields` gives the Recipe select, so `getByTestId('batch-recipe')` broke strict mode. Lead renamed the box `batch-recipe-section` (`b02a5c9`). |
| 2026-12-10 | local | `b02a5c9` | 4 | `production` `--no-deps`: `d67-batch-recipe.spec.ts` (lead) | 8 | 0 | 0 | 2 `fixme` | — | 0 | — | Stop 2 rerun after `b02a5c9`: green. |
| 2026-12-10 10:5x | local | `b02a5c9` + item 0 measuring spec | 1 | `recipes` `--no-deps`: `d67-product-fetches.spec.ts` (measuring) | 0 | 1 | 0 | 0 | 0.3 | 0 | — | Stop 3 item 0, **before** the fix: one open of the editor = **8** product-list requests (`/api/ingredient_products?category_id=` 1, 7, 5, 6, 4, 3, 69, then 68, plus `/api/ingredients` for the salts); none more for 3 amount edits, 2 adds, idle, or focus. The failure was the measuring spec's own assertion (the salts request comes after the first seven). |
| 2026-12-10 11:0x | local | item 0 work tree | 1 | `recipes` `--no-deps`: `d67-product-fetches.spec.ts` | 1 | 0 | 0 | 0 | 0.2 | 0 | — | Stop 3 item 0, **after** the fix: 1 request per open (2 over two opens), 0 for 3 edits, 2 adds, a removal and its Undo. |
| 2026-12-10 11:1x | local | same | 1 | `recipes` `--no-deps`: d67-product-fetches, editor, stop7, carry-ins | 43 | 0 | 0 | 0 | 5.5 | 0 | — | Stop 3 item 0: the pull-downs, Water's salts, and the inactive-line marks still fill the same from the one list. Committed `0728134`. |
| 2026-12-10 11:2x | local | `04df79e` + API work tree | ExUnit | full `mix test` | 3,431 | 4 | 0 | 0 (1 excluded, `:workbook`) | 3.7 | 0 | — | Stop 3, first run with locations: 2 old migration tests and a schema test inserted movements with no location; the product list counted 8 queries (6 expected). Fixed (location given; stock per location folded into the stock query: 7). |
| 2026-12-10 11:4x | local | `6986c98` (work tree then) | ExUnit | full `mix test` | 3,457 | 0 | 0 | 0 (1 excluded, `:workbook`) | 3.7 | 0 | — | Stop 3 check. +60 on Stop 2's 3,397 (21 `d67_locations_test`, 36 locations parity, 2 migration, 1 seed). The clean-up test came after (`57c29f9`; that file 22 passed). |
| 2026-12-10 11:5x | local | `57c29f9` + UI work tree | 1 | `ingredients` `--no-deps`: `d67-locations.spec.ts` | 10 | 0 | 0 | 1 `fixme` | 0.6 | 0 | — | Stop 3, after 2 spec fixes (an unpriced hop offer; a select's text includes its label). Then twice more: 10 passed each. |
| 2026-12-10 12:0x | local | same | 1 | `ingredients` `--no-deps` (the whole project) | 269 | 5 | 0 | 1 `fixme` | 24.3 | 0 | — | Stop 3 regression check on the changed screens. 4: `orders` PO3, PO5, PO6 and `slow` S4 took `row.getByRole('combobox')`, now two (the new Location select): named "Goes to". 1: `dev-qa-fixes` D6 expects brewer1 on packs; `d67-locations` left lb (now puts packs back, as `brewer.spec`). |
| 2026-12-10 12:3x | local | same | 1 | `ingredients` `--no-deps`: orders, slow, d67-locations, dev-qa-fixes | 28 | 1 | 0 | 1 `fixme` | 2.3 | 0 | — | The receive fixes pass; D6 still failed (brewer1 left on lb by the earlier run). |
| 2026-12-10 12:4x | local | same | 1 | `ingredients` `--no-deps`: d67-locations, dev-qa-fixes | 17 | 0 | 0 | 1 `fixme` | 1.3 | 0 | — | Green with the restore. |
| 2026-12-10 12:5x | local | `57c29f9` + UI work tree | — | `pnpm e2e --changed --dry-run` (lists only) | — | — | — | — | — | — | — | Stop 3. **Full suite** (19 reasons; shared paths include `lib/inventory.ts`, `lib/types.ts`, `router.ex`, the D67 migrations). Stage 4 `ingredients` 275, stage 5 `recipes` 77 (with `d67-product-fetches`). New entries hit: `recipe-editor-reads-the-product-list`, `ready-to-use-on-brewery-settings`, `planned-need-reads-stock`, `area-ingredients`. |
| 2026-12-10 12:25 | local | `26e7058` (after a reseed) | 4 | full `pnpm e2e` (lead) | 1,194 | 0 | 0 | 6 skipped (the known `fixme`s) | 63.8 | 0 | — | Stop 3 gate, lead's run (log `/tmp/claude-501/pwlogs/d67_stop3_full_1225.log`). Every stage 5–15 % slower than the morning's 59.4 min run: machine load, not Stop 3 (the lead checks the next full run). |
| 2026-12-10 13:5x | local | `a3ebc92` | 4 | `production` `--no-deps`: `d67-planned-need.spec.ts` | 4 | 0 | 0 | 1 `fixme` (Stop 5 flag) | 0.2 | 0 | — | Stop 4, first run of the new spec. |
| 2026-12-10 13:5x | local | `a3ebc92` + specs | 4 | `production` `--no-deps`: `d67-batch-recipe.spec.ts` | 8 | 1 | 0 | 1 `fixme` | 0.4 | 0 | — | The new Need test passed. **Failed:** `:163` (brand change → "No recipe"): the second Brand pick's option click lands but selects nothing (no PATCH; the menu stays open). Repeated 3 × (`--repeat-each=3`): 3 failed; again with the Need section taken out of the dialog: failed, so not Stop 4's dialog change. The Brand menu has 55 brands, 47 `[TEST-TEMP]` (42 from D67 specs since the last reseed: brands with a recipe can't be deleted); the option needs scrolling to. Lead: rerun after a reseed. |
| 2026-12-10 14:0x | local | same | 1 | `ingredients` `--no-deps`: `d67-planned-need.spec.ts` | 3 | 0 | 0 | 0 | 0.4 | 0 | — | Stop 4, run 1. |
| 2026-12-10 14:0x | local | same | 1 | `ingredients` `--no-deps`: d62-fix-cycle-1, reorder-totals, qa-fixes, d62-fix-cycle-2, d62-dev-fixes-4, d65-stop2, d68-stop-0, d63-stop-1, d64-scenarios | 67 | 0 | 0 | 0 | 6.8 | 0 | — | Regression check: every existing spec that reads To order (a new column; the `[SEED]` recipes now put planned need on seed products). |
| 2026-12-10 14:0x | local | same | 4, `--repeat-each=2` | `production` `--no-deps`: `d67-planned-need.spec.ts` | 8 | 0 | 0 | 2 `fixme` | 0.3 | 0 | — | Stop 4, run 2 (two copies at once). |
| 2026-12-10 14:0x | local | same | 1 | `ingredients` `--no-deps`: `d67-planned-need.spec.ts` | 3 | 0 | 0 | 0 | 0.3 | 0 | — | Stop 4, run 2. Then the two tests edited for lint (no `first()`/`last()`): 1 + 2 (`--repeat-each=2`) passed. |
| 2026-12-10 14:0x | local | `a3ebc92` + work tree | ExUnit | full `mix test` | 3,497 | 0 | 0 | 0 (1 excluded, `:workbook`) | 3.7 | 0 | — | Stop 4. +39 on Stop 3's 3,458 (22 `need_test`, 9 `need_input_test`, 8 `d67_planned_need_test`; the route matrix row). |
| 2026-12-10 14:14 | local | `3eac1a5` | — | `pnpm e2e --changed 6d656d6..HEAD --dry-run` (lists only) | — | — | — | — | — | — | — | Stop 4. **Full suite** (5 reasons: shared `lib/plannedNeed.ts`, `lib/production.ts`, `lib/types.ts`, `json_helpers.ex`, `router.ex`). 12 entries applied, the new `planned-need-module` by the three `planning` files. |
| 2026-12-10 14:4x | local | `8eafc71` (after the lead's reseed: 0 `[TEST-TEMP]` brands) | 1 | `production` `--no-deps`: `d67-batch-recipe.spec.ts:163` | 1 | 0 | 0 | 0 | 0.1 | 0 | — | Lead's item 1: the brand-change test passes on the reseeded DB (confirms the brand build-up, not Stop 4). |
| 2026-12-10 14:5x | local | work tree | 4, `--repeat-each=2` | `production` `--no-deps`: `d67-batch-recipe.spec.ts` | 12 | 6 | 0 | 2 `fixme` | 1.0 | 0 | — | Lead's item 2, first try: one hardened `pick` for every Select (focus the option, Enter, the menu closes, the select shows the option's text). The brand picks passed; the 3 Plan tests failed at the **tank** pick (`plan-tank-0`, a different picker whose option text isn't what the select shows). |
| 2026-12-10 15:0x | local | work tree | 4, `--repeat-each=2` | same | 18 | 0 | 0 | 2 `fixme` | 0.8 | 0 | — | `pick` back to the plain click; `pickBrand` (focus + Enter, the menu closed, the select shows the brand's name, retried in `toPass`) for the 4 brand picks (Plan × 3 tests, the batch dialog × 2 picks). |
| 2026-12-10 15:0x | local | same | 4, `--repeat-each=2` | `production` `--no-deps`: `d67-batch-recipe.spec.ts` `-g` the 4 brand-picking tests | 8 | 0 | 0 | 0 | 0.5 | 0 | — | With the Brand menu at **130 brands** (45 throwaway `[TEST-TEMP] D67 pad` brands without recipes made by a scratch spec first, deleted after; the scratch spec never committed). |
| 2026-12-10 15:1x | local | `14aeedf` + specs | 4 | `production` `--no-deps`: `d67-fixes.spec.ts` | 4 | 1 | 0 | 0 | 0.3 | 0 | — | Stop 5, first run of the new spec. The 1: "Pick another recipe" passed its steps, then `cleanupIngredients` (afterEach) got `socket hang up` from the API; `/api/health` ok right after. Not seen again (below); likely the dev server reloading code. |
| 2026-12-10 15:1x | local | same | 4, `--repeat-each=2` | same | 10 | 0 | 0 | 0 | 0.5 | 0 | — | Stop 5: the five tests twice at once (D71 copies). |
| 2026-12-10 15:2x | local | same | 4, `--repeat-each=2` | `production` `--no-deps`: `d67-planned-need.spec.ts`, `d67-batch-recipe.spec.ts` `-g` the two former Stop 5 `fixme`s | 4 | 0 | 0 | 0 | 0.2 | 0 | — | The shortage flag and the volume mismatch flag (fix buttons, sign-off reopening). |
| 2026-12-10 15:2x | local | same | 4 | `production` `--no-deps`: both files whole | 15 | 0 | 0 | 0 | 0.7 | 0 | — | No `fixme` left in either. |
| 2026-12-10 15:2x | local | same | 1 | `ingredients` `--no-deps`: `d67-locations.spec.ts` | 12 | 1 | 0 | 0 | 0.8 | 0 | — | RF1 read the amount at `move-quantity` (it's `move-quantity-lb` in lb mode). Fixed. |
| 2026-12-10 15:3x | local | same | 1, `--repeat-each=2` | `ingredients` `--no-deps`: `d67-locations.spec.ts` `-g "Stop 5"` (RF1–RF3) | 6 | 0 | 0 | 0 | 0.3 | 0 | — | Ready to use put back after each (read before, PUT after). |
| 2026-12-10 15:3x | local | `94f0cbb` | — | `pnpm e2e --changed b95cdb9..HEAD --dry-run` (lists only) | — | — | — | — | — | — | — | Stop 5. **Full suite** (6 reasons: shared `lib/plannedNeed.ts`, `lib/production.ts`, `lib/types.ts`, `json_helpers.ex`, `router.ex`, the migration). 14 entries, the new `need-flags-read-ready-to-use` and `fix-buttons-open-ingredient-dialogs` among them; self-check clean. Stages: production 240, chromium 237, brewery-board 230, ingredients 280, recipes 77. |
| 2026-12-10 15:4x | local | `94f0cbb` | ExUnit | full `mix test` | 3,521 | 1 | 0 | 0 (1 excluded, `:workbook`) | 3.8 | 0 | — | Stop 5. The 1: `AuthzBoundaryTest` read the flags' `&1.kind == :brew_day` (a need entry's kind) as a role check; marked `# authz-boundary: data invariant` (`c2a4ae8`); that file and `need_flags_test` then 20 passed. +25 on Stop 4's 3,497 (1 migration, 18 `need_flags_test`, 6 `d67_fixes_api_test`). |
| 2026-12-10 15:2x | local | `99ef428` + work tree | — | `pnpm typecheck` (new: `tsc -b` + `tsc -p tsconfig.e2e.json --noEmit`), vitest, lint | 672 (vitest) | 0 | 0 | 0 | 0.1 | 0 | — | Lead's fix 1. Before: `tsc -b` 3 errors (`gantt.test.ts:91`, `MoveDialog.tsx:73`, `MovementDialog.tsx:168`); after: 0, e2e config 0. Lint at the 3 known errors. |
| 2026-12-10 15:27 | local | same | 1, `--repeat-each=2` | `ingredients` `--no-deps`: `d67-locations.spec.ts`, `brewer.spec.ts` | 46 | 0 | 0 | 0 | 2.9 | 0 | — | Lead's fix 2: the specs that use Move's "To" and the Movement dialog's Location. |
| 2026-12-10 15:30 | local | `236781f` (after a reseed) | 4 | full `pnpm e2e` (lead) | 1,212 | 0 | 0 | 3 skipped | 65.6 | 0 | — | Stop 5 gate, lead's run (log `/tmp/claude-501/pwlogs/d67_stop5_full_1530.log`, results `rockcut-ui/e2e-results/20261210-153058/`). Green. Per stage: `production` 9.8 (240), stage 2 9.9, `brewery-board` 10.3 (230, no new tests), `ingredients` 24.7 (280), stage 5 10.4, `brewery-solo` 0.2. `brewery-board`'s growth: next section. |
| 2026-12-11 00:13 | local | `2c214fb` (migration only; gap 8 not built) | ExUnit | full `mix test` | 3,537 | 0 | 0 | 0 (1 excluded, `:workbook`) | 3.8 | 0 | — | QA fixes, before the stop for the migration. Ecto's out-of-order notices are the migration tests' reruns (as Stop 0). |
| 2026-12-11 00:2x | local | `9a263c1` | 4, `--repeat-each=2` | `production` `--no-deps`: `d67-batch-recipe`, `d67-fixes`, `d67-planned-need`, `d67-edit-batch` | 50 | 8 | 0 | 0 | 2.5 | 0 | — | First run of the QA-fix tests. 8 test faults, not app faults: P-/X-numbers moved under 4 workers (gap 2 ×3, gap 10 ×2); gap 1's snackbar named the brand twice (the text now uses the old label: app wording changed); gap 4's product kept `makeProduct`'s [SEED] BSG offer, so the second run reused the first run's open BSG order (my order 3644, `[TEST-TEMP]` only; cancelled). |
| 2026-12-11 00:2x | local | same | 1, `--repeat-each=3` | `production`: `d67-fixes` -g "QA gap 4" | 0 | 3 | 0 | 0 | 0.5 | 0 | — | The BSG order above, reproduced; a debug line showed the target (BSG, `order_id` 3644). |
| 2026-12-11 00:31 | local | `538b714` | 4, `--repeat-each=2` | same four `production` specs | 58 | 0 | 0 | 0 | 2.5 | 0 | — | QA fixes check. |
| 2026-12-11 00:34 | local | same | 1, `--repeat-each=2` | `ingredients` `--no-deps`: `d67-locations.spec.ts` | 28 | 0 | 0 | 0 | 1.6 | 0 | — | QA fixes check (RF4, gap 5; Ready to use is shared, one worker). |
| 2026-12-11 00:3x | local | same | ExUnit | full `mix test` | 3,539 | 0 | 0 | 0 (1 excluded) | 3.8 | 0 | — | After gap 8. Also `mix compile --warnings-as-errors`, `pnpm typecheck` clean; lint 3 known errors; vitest 681; `selector-log --check` clean. `pnpm e2e --changed --dry-run`: full suite (23 reasons from `develop...HEAD`). |
| 2026-12-11 01:01 | local | `2de639a` (after restarting both servers and a reseed) | 4 | full `pnpm e2e` (lead) | 1,218 | 3 | 0 | 3 skipped | 61.7 | 0 | — | QA-fix gate, lead's run (log `/tmp/claude-501/pwlogs/d67_qafix_full_0101.log`, results `rockcut-ui/e2e-results/20261211-010103/`). `brewery-board` 8.5 min (10.3 at 15:30). Failed: `d48-batch-changes:181` (the old brand-change snackbar text), `d67-fixes:194` (ECONNRESET in cleanup after a 500 on a product delete: D68's FK bug, below), `task-board-d52:52` (a test race at 4 workers). |
| 2026-12-11 02:0x | local | `2de639a` + spec fixes | 4, `--repeat-each=3` | `production` `--no-deps`: `d48-batch-changes`, `d67-fixes` | 39 | 3 | 0 | 0 | 1.7 | 0 | — | `d67-fixes` 3 of 3 (no reset). `d48:181` P83–P84 3 of 3 failed: the brand pick (a plain click) missed an option that had to be scrolled to; the Brand menu had grown with my runs' `[TEST-TEMP]` brands since the reseed. `pickBrand` moved to `production/schedule.ts` and used. |
| 2026-12-11 02:0x | local | same | 4, `--repeat-each=3` | `brewery-board` `--no-deps`: `task-board-d52` | 27 | 0 | 0 | 0 | 0.6 | 0 | — | The notes popup's hover and click retried (`toPass`). |
| 2026-12-11 02:1x | local | same + `pickBrand` shared | 4, `--repeat-each=3` | `production`: `d48-batch-changes`; then `d67-batch-recipe` once | 24 + 14 | 0 | 0 | 0 | 1.5 | 0 | — | Check after the move. |
| 2026-12-11 02:1x | local | `73d4019` | ExUnit | full `mix test` | 3,543 | 0 | 0 | 0 (1 excluded) | 3.8 | 0 | — | The D68 delete fix (+4 in `d67_qa_delete_refusals_test`). |
| 2026-12-11 02:16 | local | same | 4 | `ingredients` `--no-deps` (every file) | 281 | 0 | 0 | 0 | 24.6 | 0 | — | The specs that delete products, after the D68 delete fix. |
| 2026-12-11 02:4x | local | same | 4 | `production`: `d67-planned-need`, `d67-fixes`; then `recipes`: `stop7` | 12 + 26 | 0 | 0 | 0 | 4.5 | 0 | — | The other specs that clean up products (`cleanupIngredients`). No reset. |
| 2026-12-15 07:17 | local | `b68ed8a` (after restarting both servers and a reseed) | 4 | full `pnpm e2e` (lead) | 1,223 | 0 | 0 | 3 skipped | 62.9 | 0 | — | Local gate, lead's run (log `/tmp/claude-501/pwlogs/d67_localgate_full_0717.log`, results `rockcut-ui/e2e-results/20261215-071722/`). Green. Per stage: `production` 10.1 (250), stage 2 9.5, `brewery-board` 8.5 (230), `ingredients` 24.0 (281), stage 5 10.3 (`recipes` 77), `brewery-solo` 0.2. |
| 2026-12-15 | local | `b68ed8a` | ExUnit | full `mix test` ×3 (lead) | 3,544 | 0 | 0 | 0 (1 excluded) | — | 0 | — | Local gate. `pnpm typecheck` clean, lint the 3 known errors, `selector-log --check` up to date. `vite build` failed: the next section. |
| 2026-12-15 10:31 | DEV (lead) | `b287b87` | 2 | full `E2E_TARGET=dev pnpm e2e --workers=2` (**DEV run 1**), after the Galactic delete, a DEV reseed and the 19-recipe import; DEV at shared-cpu-2x / 2 GB | 1,222 | 0 | 2 | 0 (2 skipped) | 58.0 | 0 | — | DEV gate run. **Flaky:** `d48-fix-cycle-4.spec.ts:29` X2 (new: the second `dragToLane` never started a drag, `gantt-drag-hint` not found; filed on 5911) and `d63-stop-2.spec.ts:394` (known flake, DEV load). Stages 0.1 / 7.1 / 7.5 / 15.8 / 19.8 / 7.2 / 0.4. Log `/tmp/claude-501/pwlogs/d67_devgate_full_1031.log`; results `e2e-results/20261215-103122/`. |
| 2026-12-15 11:3x | DEV (lead) | `b287b87` | 1, `--repeat-each=3`, `--retries=0` | `production` `--no-deps`: `d48-fix-cycle-4.spec.ts:29` alone | 3 | 0 | 0 | 0 | 0.2 | 0 | — | X2 3 of 3 alone on DEV: a timing flake under 2-worker load, not D67 code. Log `/tmp/claude-501/pwlogs/d67_devgate_x2_rerun.log`. |

### `brewery-board` timing over the three full runs (Stop 6)

`brewery-board` (stage 3 lane a, 4 workers, 230 tests in all three) took 8.8 → 9.5 → 10.3 min in the full
runs of 2026-12-10 (09:29 `20261210-092933`, 12:25 `20261210-122529`, 15:30 `20261210-153058`; each after a
reseed). Per-test durations from each run's `stage-3a.json` (a scratchpad script; seconds; the summed test
time of the 4 workers, so not the wall clock):

| | 09:29 | 12:25 | 15:30 |
|---|---|---|---|
| All 230 tests, summed (min) | 34.5 | 37.5 | 40.6 |
| The 121 tests in files without a `workerLock` (min) | 17.7 | 19.2 | 21.5 |
| Those 121: median growth on 09:29 | | +8 % | **+23 %** (p25 +14 %, p75 +32 %) |
| Those 121: grew more than 10 % / 25 % / shrank (15:30 on 09:29) | | | 100 / 51 / 9 |

**A test's time includes its wait for a lock.** `lockBeforeEach` (D71, `tests/regression/workerLock.ts`) runs
inside the test, so a `BREWERY_DAILY` or `BREWERY_DEVICE` test's duration is its queue wait plus its own
work. Six of the ten that grew most hold one of those locks; their growth is where they landed in the
queue (`task-board-daily-items`'s three gained 36–48 s while `task-board-daily` lost 29 s, the same lock).

The 10 that grew most (seconds; "Lock" = the file takes a `workerLock`):

| Spec | Test | Lock | 09:29 | 12:25 | 15:30 | Δ |
|---|---|---|---|---|---|---|
| `task-board-daily-items` | O-2: the open dialog picks up a rename made elsewhere… | yes | 3.5 | 36.6 | 51.4 | +48.0 |
| `task-board-daily-items` | Decision 1: a retired item ticked today shows a disabled box… | yes | 4.8 | 4.7 | 47.2 | +42.4 |
| `task-board-daily-items` | S75: Restore brings Temps back at the bottom… | yes | 8.9 | 34.4 | 45.2 | +36.3 |
| `task-board-tablets` | the brewhouse tablet > S68: a recurring task asks for a code… | yes | 16.0 | 9.1 | 34.1 | +18.2 |
| `task-board-follow-ups` | as breweryMgr > S128: DELETE on an active item is not_retired… | yes | 10.6 | 22.0 | 25.7 | +15.1 |
| `task-board-tablets` | the brewhouse tablet > S43: tick Temps with a code… | yes | 8.1 | 7.6 | 19.3 | +11.3 |
| `task-board-hide-shifts` | owner > S185: remembered after a reload… | no | 13.6 | 20.1 | 19.1 | +5.5 |
| `task-board-tasks` | as brewer2 > S7: assigning to brewer1 shows their initials… | no | 16.7 | 17.9 | 21.9 | +5.2 |
| `task-board-phone` | D39 vertical view > S74: a long press drags a task onto the Future list… | no | 19.1 | 22.3 | 24.1 | +5.0 |
| `task-board-tasks` | S9b: Change day… to six weeks out takes it out of the range… | no | 11.9 | 13.6 | 16.8 | +5.0 |

Without the lock files, the ten that grew most account for 48 s of the 227 s (21 %): no test or file stands
out. The same per-test medians in the other projects (15:30 on 09:29): one worker `ingredients` +2 %,
`recipes` +2 %, `d58` 0 %; 4 workers `chromium` +12 % (+19 % at 12:25), `production` +14 % (+15 %).

**Reading: spread across the project, not a D67 change on the board's path.**

- **Spread:** 202 of 230 tests grew; the growth isn't concentrated in a few tests or in the linked-task
  files. The two files that write the production schedule (`task-board-linked`, `task-board-d64-harvest`, 21
  tests) grew about as much as the other 209 (median +21 % against +22 %).
- **D67 didn't change what the board reads.** `Tasks.board/5`, `RockcutApi.Production.TaskLink`,
  `src/pages/tasks/` and `src/lib/tasks.ts` are unchanged since `pre-d67-2026-12-09`;
  `task_board_controller.ex` only gained the `ReadTiming` wrapper (`2fe8ae6`, before all three runs). The
  board page never fetches the production schedule (nothing under `src/pages/tasks/` uses `SCHEDULE_KEY`),
  so the need and flags work of Stops 4 and 5 isn't on its path. And between 09:29 and 12:25 (+8 %) D67
  changed only locations and the recipe editor's fetches (Stop 3), nothing the board reads.
- **Same shape in both later runs:** the stage's first files (`access`, `d52`, `daily`, `drag`,
  `finish-elsewhere`) and its last (`tablets`, `ui`) held steady; the middle ones (`multi-assignee`,
  `recurring`, `phone`, `tasks`, `range`, `header`, `hide-shifts`, `history`) grew. It follows the files, not
  a time window, so it isn't one burst of outside load either. What those files share that the steady ones
  don't is not settled by these numbers.
- **Where it points:** projects at one worker stayed flat all day and the ones at 4 workers grew, so the
  cost shows up under parallel load: 4 browsers on the Vite dev server and the Phoenix dev server, both
  long-running and reloading D67's code through the day. The record doesn't say when either was last
  restarted.

**After restarting both servers (lead, 2026-12-11 01:01):** `brewery-board` took 8.5 min in the full run on
`2de639a`, against 10.3 at 15:30 the day before with no board change between. That supports the reading
above: the long-running dev servers, not D67's code, caused the slowdown.

**What to measure next** (nothing fixed; the lead decides with Matt):

1. Restart the API and Vite on the same SHA, reseed, and run `npx playwright test --project=brewery-board
   --no-deps --workers=4`; compare per-file with 15:30. Back near 09:29's times: the servers' state, not
   the code.
2. In that run, read the `board_read` lines (`ReadTiming`, on in dev): if `load` stays near Stop 0's 13–15 ms
   for a Brewery week, the server read isn't where the seconds went, and the browser and Vite side are next.
3. The middle files (`multi-assignee`, `recurring`, `phone`, `tasks`) at `--workers=1` against 4: separates
   parallel contention from per-test cost.

---

## Schedule read timings (Stop 0 sets the Stop 4 budget)

`ReadTiming` (`2fe8ae6`): per request one `:info` line and a `Server-Timing` header, on in dev and DEV
(`:schedule_timing`, `SCHEDULE_TIMING=1|0`), off in prod and test. Parts: `load` (the whole
`Schedule.load/3`, its queries grouped and named by part: `in_range`, `going`, `p_numbers`, `batches`,
`cips`, `tanks`, `phases`, `step_types`, `parts`, `marks`, `signoffs`, `statuses`, `flags`, `sanitize`,
`next_number`, `brewers`), `db` (all queries), `json` (building the map), `encode` (Jason).

Local numbers were taken **in-process** (the controller's calls, no HTTP; scratchpad script) on the local
dev DB as the lead left it (14 batches, 182 steps), not after a reseed. First = today − 7 … + 35; changed
= today + 28 … + 70. 5 runs each; the worst of "first" is the cold first call. ms.

| Where | Case | Part | Median | Worst | SHA |
|---|---|---|---|---|---|
| local | first | total | 7.4 | 38.4 | `2fe8ae6` |
| local | first | load | 6.3 | 34.2 | `2fe8ae6` |
| local | first | db (35 queries) | 3.2 | 3.8 | `2fe8ae6` |
| local | first | `batches` part (14 queries) | 3.3 | 14.4 | `2fe8ae6` |
| local | first | `tanks` part | 1.5 | 6.2 | `2fe8ae6` |
| local | first | `Flags.compute` | 0.1 | 2.9 | `2fe8ae6` |
| local | first | json | 0.3 | 1.5 | `2fe8ae6` |
| local | first | encode (139 KB) | 0.9 | 2.8 | `2fe8ae6` |
| local | changed | total | 6.9 | 7.4 | `2fe8ae6` |
| local | changed | load | 6.6 | 6.9 | `2fe8ae6` |
| local | changed | db (35 queries) | 3.3 | 3.6 | `2fe8ae6` |
| local | changed | `batches` part | 3.4 | 3.9 | `2fe8ae6` |
| local | changed | `Flags.compute` | 0.1 | 0.1 | `2fe8ae6` |
| local | changed | json | 0.1 | 0.1 | `2fe8ae6` |
| local | changed | encode (38 KB) | 0.3 | 0.4 | `2fe8ae6` |
| DEV | first | total | **26.4** (26.5 in a second set) | 33.5 | `b287b87` |
| DEV | changed | total | **23.0** (24.4) | 28.7 | `b287b87` |

**DEV gate (2026-12-15, lead).** `b287b87` on DEV at shared-cpu-2x / 2 GB, after the reseed and the 19-recipe
import (15 batches in the first range, 2 in the changed one, 22 flags, 53 queries). Over HTTP from a scratch
Playwright script as `owner` (the `Server-Timing` header; the UI's `/api` proxy drops it, so the API origin),
15 calls a case, medians, while the DEV QA agent was also working. Board read for comparison: Brewery
week (`board_read`) **44.8 ms** median (worst 59), against Stop 0's 13–15 ms locally.

- **DEV runs every read about 3× local** (schedule 26.4 / 23.0 against local B's 8.4 / 7.7; the board read
  45 against 13–15, which D67 doesn't change). The local budget (8.9 / 8.3) doesn't carry over to DEV, and
  there is no pre-D67 DEV figure (Stop 0's DEV rows were never taken).
- **D67's share on DEV is the same as locally:** from the `schedule_read` log lines (changed range), `need`
  4.7–5.2 ms, `on_order` 0.2, `flags` 0.6–0.7: about 6 of 23–25 ms (≈ 24 %; locally ≈ 2 of 8.4). The
  largest parts are older: `batches` 9.2–9.6 ms and `tanks` 4.0–4.9 ms.
- The changed range (2 batches) costs nearly as much as the first (15): need and flags run over every
  planned batch whatever the range (by design: a shortage depends on every earlier use).

**Stop 4 (planned need in the read).** The same in-process method (Stop 0's script, the DB path set to a
copy), 15 runs a case, medians; the worst of "first" is the cold first call. **Before** = the pre-Stop 4
code (`6d656d6`, built apart in the scratchpad) on the same copy. Budget (lead decisions 1, item 1): +20 %
on Stop 0's local medians, **8.9 ms** first and **8.3 ms** changed. Counts only (no recipe data).

| Where | Data | Case | Before median | After median | After worst | `need` part (after) | Queries (before → after) | SHA |
|---|---|---|---|---|---|---|---|---|
| local copy | reseeded (12 batches, 5 planned (3 not parts) with `[SEED]` recipes, 152 steps, 48 recipe lines) | first | 5.8 | **7.6** | 54.3 | 1.8 | 36 → 48 | `65d4904` |
| local copy | same | changed | 5.1 | **6.9** | 7.5 | 1.7 | 36 → 48 | `65d4904` |
| local copy | + the 19 recipes imported (19 versions, 268 lines), `attach_recipes(dry_run: false)` (attached 0: the 3 unbrewed batches already had `[SEED]` recipes), then the 3 moved onto imported versions so every planned batch has one of the 19 | first | 5.9 | **7.8** | 55.3 | 2.0 | 36 → 48 | `65d4904` |
| local copy | same | changed | 5.2 | **7.0** | 7.5 | 2.0 | 36 → 48 | `65d4904` |
| local copy | heavier (not in the budget): the 19-recipe copy + 19 planned 14 bbl batches, one per imported recipe (22 planned with a recipe, 399 steps, 353 need entries) | first | 9.6 | 15.9 | 71.4 | 6.0 | 36 → 48 | `65d4904` |
| local copy | same | changed | 9.4 | 16.0 | 16.5 | 6.2 | 36 → 48 | `65d4904` |

- **Within budget** on both briefed copies (7.6 / 6.9 and 7.8 / 7.0 ms). Stop 0's 7.4 / 6.9 were on the dev
  DB as it was then (14 batches, not reseeded); on the same reseeded data the pre-Stop 4 read is 5.8 / 5.1,
  so need costs about 1.8 ms here (+31 % / +35 % on that data).
- `need` = `Planning.need/1` inside the read: 13 queries (12 before the trim below), whatever the batches;
  about half queries, half Elixir. Before the trim (`b9d47ed`) the 19-recipe copy read 8.1 / 8.0 ms with
  `need` 2.4–2.6 ms, close to the 8.3 limit, so `65d4904` selects only the fields need reads (lines as
  maps, products as bare structs, the settings row without its user): on the heavier copy `NeedInput.build`
  6.1 → 4.7 ms. `Recipes.Calc` for the 19 versions' auto amounts is 0.8 ms of it.
- **No memo or cache built:** one `Planning.need/1` per request already (the schedule, the Need endpoint,
  the product read, the use lists, To order and Totals each run it once). The heavier copy shows how it
  grows with planned batches × lines (about 6 ms for 22 batches); the pre-Stop 4 read itself is already 9.4–9.6 ms
  there. The copies and the scratch build were deleted after.

**Stop 5 (the three flags in the read).** The same in-process method (a scratchpad script: `Schedule.load/3`,
the JSON and Jason as the controller runs them, `ReadTiming` parts; 15 runs a case, medians; the worst of
"first" is the cold first call) on two copies of the dev DB (`.backup`, the Stop 5 migration in), deleted
after. **A** = reseeded (`Seeds.Synthetic.setup/0` on the copy). **B** = A + the 19 workbook recipes
imported (19 versions, 268 lines; the reseeded copy has none of the 4 templates the file's brands name, so
4 were added on the copy as duplicates of a seeded one, named so), `attach_recipes(dry_run: false)`, then
the 3 planned roots put on imported versions. Counts only. Budget: **8.9 / 8.3 ms**.

| Where | Data | Case | Median (passes) | Worst | `need` | `on_order` | `Flags.compute` | Queries (Stop 4 → 5) | Need flags | SHA |
|---|---|---|---|---|---|---|---|---|---|---|
| local copy A | 12 batches, 3 planned roots with a recipe, 152 steps, 25 need entries | first | **7.3** (7.4, 9.5, 7.3, 7.2) | 68–73 | 1.7–2.0 | 0.05–0.08 | 0.20–0.27 | 48 → 53 | 10 short, 3 volume | `2ec6ca1` |
| local copy A | same | changed | **6.4** (6.5, 6.8, 6.4, 6.4) | 8.2–8.6 | 1.6–1.7 | 0.06 | 0.13 | 48 → 53 | same | `2ec6ca1` |
| local copy B | A + the 19 recipes (53 need entries) | first | **8.4** (8.4, 8.4) | 74–76 | 1.9–2.0 | 0.08 | 0.26–0.31 | 48 → 53 | 37 short, 3 volume | `2ec6ca1` |
| local copy B | same | changed | **7.7** (7.8, 7.7) | 9.1–9.5 | 2.1 | 0.08 | 0.34–0.36 | 48 → 53 | same | `2ec6ca1` |

- **Within budget** on both, no memo or cache: B is 8.4 / 7.7 against 8.9 / 8.3 (Stop 4's B: 7.8 / 7.0, so
  Stop 5 adds about 0.6–0.7 ms there). A's 9.5 was one pass of four; the same code read 7.2–7.4 in the
  other three. No not-ready flag on either copy today (none of their brew days is inside a lead time).
- **+5 queries a read:** `batch_substitutions` (1, inside `NeedInput`, always), `Locations.readiness/0` (3:
  active locations, readiness rows, lead times) and `Reorder.on_order/1` over the short items' products (1;
  none when nothing is short). `NeedInput`'s count is still flat with the batches (2 vs 12: 14 each,
  `need_input_test`).
- **Headroom is small on B (0.5 ms first).** If D66/D69 add more to the read, the cheapest next step is
  `readiness/0` in one query (or read with the locations `positions/0` already reads: 1 query less).

**Before / after:** no change to the read: nothing dominates locally (35 queries a request whatever the
range, none per batch or per step; `Flags.compute` 0.1 ms). The only change is the timing itself.

**The D71 case was the task board, not the Gantt.** D71's 6.5–7 s "changed-range fetch" was the board's
tasks GET (S138, All departments; D71 COMPLETE "DEV's changed-range board fetch"). The same timing is on
`GET /api/boards/:dept/tasks` and `/api/boards/all/tasks` (`board_read` lines). Local, in-process, 3 runs:

| Where | Case | Part | Median | Worst | SHA |
|---|---|---|---|---|---|
| local | Brewery board, this week | load (20 queries) | 14.5 | 54.7 | `2fe8ae6` |
| local | Brewery board, next week | load (19 queries) | 13.1 | 13.3 | `2fe8ae6` |
| local | All departments, this week | load (49 queries) | 60.0 | 62.8 | `2fe8ae6` |
| local | All departments, next week | load (42 queries) | 58.4 | 58.6 | `2fe8ae6` |
| DEV | Brewery board, this week (over HTTP, `Server-Timing`) | `board_read` | 44.8 | 59 | `b287b87` |

---

## Reseed stages (task 6710)

`Synthetic.setup/1` in nine stages, each its own transaction, logged as `Synthetic setup stage <name>: <n> ms`
(`ffbb9cf`). Measured on **copies** of the local dev DB (a DB after many runs: 9,288 sessions, 56k
`task_events`, 30k `audit_log`, 17k `idea_events`, 108 `[TEST-TEMP]` throwaway people), in-process. Run 1
cleans the leftovers; run 2 is a setup straight after. Argon2 hashing (before the stages) not included. ms.

| Stage | Run 1, no indexes | Run 2, no indexes | Run 1, with the indexes | Run 2, with the indexes |
|---|---|---|---|---|
| cleanup (`[TEST-TEMP]` rows, Daily items) | 90 | 21 | 90 | 33 |
| temp_people (throwaway people) | **1,023** | 0 | **21** | 1 |
| people (personas, devices) | 8 | 5 | 8 | 6 |
| access (staff codes, device tokens, board settings) | 2 | 0 | 1 | 1 |
| scenario_people (clears `[SEED]`; shifts, time off, messages, beer board) | 18 | 13 | 18 | 13 |
| scenario_boards | 36 | 29 | 36 | 29 |
| scenario_production | 144 | 117 | 143 | 118 |
| scenario_inventory | 30 | 18 | 29 | 18 |
| scenario_recipes (and the welcome notifications) | 62 | 45 | 61 | 43 |
| **whole setup** | **1,474** | 275 | **467** | 289 |

**Stop 2** (`4aade08`, the `[SEED]` recipes on the unbrewed batches), the same way on a copy of the local
dev DB: run 1 / run 2 = cleanup 98 / 21, temp_people 23 / 1, people 26 / 4, access 2 / 0, scenario_people
20 / 25, scenario_boards 52 / 18, scenario_production 149 / 114, scenario_inventory 32 / 18,
**scenario_recipes 72 / 50** (Stop 0: 61 / 43; three recipe copies and publishes), whole setup 537 / 277.

The cost was SQLite checking every table that references `users` for each deleted person; six of them had
no index on the column and grow every run. Migration `20261209120001_d67_user_reference_indexes` indexes
`task_events.actor_id`, `task_events.device_id`, `audit_log.target_id`, `idea_events.actor_id`,
`beer_board_events.actor_id` and `beer_board_events.device_id`. DEV: _(lead's numbers after the deploy)_.

---

## Stop 0

- **6285** (`f297836`): the old Edit Batch shows a planned batch's P- or X-number, or a split part's label,
  read-only where the number was; the number is needed once a batch is brewed. `Batch.changeset`: a part
  never needs one; any other batch not planned gets "A brewed batch needs a batch number." (422). Batch JSON
  carries `split_parent_id`. ExUnit `batch_edit_number_test.exs` (3); Playwright `d67-edit-batch.spec.ts`.
- **Read timing** (`2fe8ae6`): above. `ReadTiming`, `ReadTimingReply`; `Schedule.read/3` names its parts
  (same queries, same transaction, `Signoffs.list/0` read before the flags instead of inside the map). ExUnit
  `read_timing_test.exs` (2).
- **Reseed** (`ffbb9cf`, task 6710): above. ExUnit `d67_setup_stages_test.exs` (3): the stage order, setup
  twice gives the same rows, an injected failure in `scenario_boards` leaves the earlier stages and a rerun
  finishes. `RUNNING.md` "Reseeding: the setup stages".
- **`impact.ts`** (`db267cf`): `recipes-on-batches`, `batches-in-recipes`, `planned-need-reads-stock`,
  `stock-shows-planned-need` (source D67), path-based on `PRODUCTION_CODE`, `INGREDIENTS_CODE`,
  `RECIPES_CODE` (the areas' lists, now shared).

---

## Stop 1 (recipe additions)

Commits: `1ee51bf` migration, `6366de5` First Wort, `8915b0b` names / rename / delete, `ba4b625` editor,
then the specs and this record.

- **Migration** `20261209130001_d67_recipe_additions`. The brief said "no column change". That holds, but the
  tables' own CHECKs refused both a `first_wort` Use (and its bittering mark) and a named published version.
  So `recipe_lines` and `recipe_versions` are rebuilt from their `sqlite_master` SQL with only the check text
  replaced (D65's pattern: foreign keys off, `foreign_key_check` empty). It also adds `recipe_notes` and
  `brewery_settings.first_wort_factor` (1.1). Up, down and up are clean on the test DB and on a copy of the
  local dev DB (405 lines, 58 versions, 317 steps and 104 salts kept; integrity ok). `down` refuses while a
  First Wort line or a named published version exists.
- **Name uniqueness:** the index `recipe_versions_recipe_id_lower_name_index` was already on
  `(recipe_id, lower(name))` over every row. It bound drafts only because published names were NULL, so it
  stays as it is and now binds both. Existing data can't break it: the old check made every published name
  NULL. The sentence is "This recipe already has a version with that name".
- **First Wort:** `Calc.hop_ibu/7` treats a `first_wort` line as `boil` at `t = boil_min` in all three
  equations, then multiplies by `first_wort_factor`. `hop_line_ibu/7` and the bittering suggestion go through
  it. A caller's settings map without the factor uses 1.10. The Brew Log lists First Wort rows first ("First
  Wort (in the kettle during lauter)"), and in the steps after "Lauter start". Fixture (made up, Enos shape:
  2 lb at 3.5 % T90, 120-minute boil, beside a 1.25 lb 13 % bittering hop at 70 minutes), line full boil →
  × 1.1, with totals in brackets:

  | Equation | Full boil (= factor 1.0) | × 1.1 |
  |---|---|---|
  | Modified Tinseth | 6.77 (22.19) | 7.45 (22.87) |
  | Tinseth | 9.99 (31.79) | 10.99 (32.79) |
  | RC 2026 | 12.67 (37.80) | 13.94 (39.06) |

- **Names:** `publish/4` keeps the draft's name, except a default "Draft n" (that name only says it was a
  draft; otherwise every published version would read "1.3 · Draft 4"). `Version.display_label/1` gives
  "1.2 · Citra short". It's in the JSON (`display_label` on a version, a published list item and refs), the
  picker and chip, and the Brew Log header. `next_draft_name/1` skips names on published versions too.
  `PUT /api/recipe_versions/:id/name` renames any version, with no `lock_version` and no bump. A published
  version's name may be cleared. A retired recipe's versions are refused.
- **Delete:** `DELETE /api/recipe_versions/:id/published`. Drafts keep their `DELETE /:id` Discard, which
  still refuses a published version, so a stale Discard can't delete one. In one `BEGIN IMMEDIATE` write:
  refuse a draft, a retired recipe, the only version, or a used one ("Used by #41, #44, P2: change their
  recipe to delete it", sorted). Then drafts and versions based on it take its base (gap 10), the version
  goes (lines, steps and salts by cascade), and the note "1.2 deleted by Jake Brewer, Dec 9, 2026" (Colorado
  date) is written. "Used" is `Recipes.used_by/1`, today `brew_turns.recipe_version_id`; Stop 2 adds
  `batches.recipe_version_id` there. `publish/4` already numbered from the highest existing published
  version, so it needed no change.
- **Import:** the JSON's `use` goes to `Line.changeset` as written, so `"use": "first_wort"` imports with
  no import change (test added). The doc table lists it. The workbook-to-JSON step isn't in the app.
- **Routes:** both people-only (`Authz` `:recipes` `:write`). The rows are in `device_route_matrix_test`,
  plus `authz_parity/recipes_test` (12 personas: members 200/204, others 403). The `wrong_type_ids` and
  `missing_parent` sweeps pick them up from the router and the schemas (`Note` has no changeset; the name
  changeset casts no parent). `param_ids.ex` needed nothing.
- **Editor:** a ⋮ version menu (`recipe-version-menu`) holds Rename (any version) and Delete version
  (published), with `ConfirmDialog` (phone Back closes it); a refusal shows in the dialog. Notes sit under
  the picker. The Use pull-down lists First Wort first, and the Bittering tick is enabled for Boil and First
  Wort. Brewery settings shows "First Wort factor" after the pellet factor.
- **Specs:** new `recipes/d67-additions.spec.ts` (6). `stop7` (Rename via the menu, the "version"
  sentence, a published version offers Rename, the S7c label), `versions` (the sentence, named labels) and
  `d63-stop-3` (the new setting) changed. `impact.ts`: a `SHARED_STATE` row for the factor; no new
  coupling (`brewery-settings` and `recipes-change-brewery-settings` already cover it).
- **Dry run** (`pnpm e2e --changed 58f220c..HEAD --dry-run`): **full suite**. `lib/recipes.ts`, `router.ex`
  and the migration are SHARED paths. The entries applied: `brewery-settings`, `recipes-on-batches`,
  `area-recipes`, `production-steps-are-board-tasks`, `production-solo-with-production` and
  `recipes-change-brewery-settings`.

---

## Stop 2 (a recipe on the batch)

Commits: `26e18d2` migration (batches), `830065b` migration (`batch_history`), `8102a5b` API, `4aade08`
seeds, `aec03cf` UI, `72ae6b1` specs and `impact.ts`, then this record. **No Playwright was run** (Matt,
2026-12-09: no runs after 23:00); the specs are written and type-checked.

- **Decision recorded (Matt, 2026-12-09):** on publish a default "Draft n" name is dropped; typed names are
  kept (confirms Stop 1's call).
- **Migration** `20261209140001_d67_batch_recipe`: `batches.recipe_version_id` (FK, `ON DELETE RESTRICT`),
  `turns`, `day_one_turns`, with named CHECKs: `batches_part_recipe` (a split's part has none),
  `batches_turns` (1–3 with a recipe, NULL without), `batches_day_one_turns` (NULL unless
  `brew_two_days`, then 0..turns). **No rebuild**: SQLite's `ADD COLUMN` takes a named CHECK that reads
  other columns, and every existing row passes. `down` drops the columns in reverse order and refuses while
  a batch has a recipe. Up, down, up clean on the test DB.
- **Migration** `20261209140002_d67_batch_history` (lead decisions 1, item 3: no batch History existed):
  `batch_history` (batch_id cascade, user_id and device_id nilify, text, inserted_at).
- **`Production.BatchRecipe`** (the rules in one place): `resolve/3` for Plan, the Gantt PATCH and the old
  Edit Batch; `turns_by_day/3` (the pure function Stop 4 calls); `default_version/1`, `default_turns/2`,
  `check_version/2`, `history/2`, `move_candidates/1`, `move_batches/3`. Refusals are 422 `base`
  sentences: "<draft> is a draft. Pick a published version.", "That recipe is for another brand. Pick one of
  this brand's recipes.", "<recipe> is retired. Pick a recipe in use.", "Turns are 1, 2 or 3.", "Day 1 takes
  0 to 3 turns; day 2 takes the rest.", "This batch has been brewed, so its recipe can't be changed here.",
  "This is a part of a split batch: it brews its parent's recipe. Change it on the parent."
- **Edge cases chosen:**
  - **Default:** the first recipe in use by position (then id) **that has a published version**; a
    recipe in use with only drafts is skipped. Turns round half up (10.5 ÷ 7 → 2).
  - **Another version without turns named** takes that version's default turns; the same version keeps
    the turns it has. A **volume change** keeps the turns (the Stop 5 flag catches the difference).
  - **Turns with no recipe** are ignored (stored NULL), not refused.
  - **Turns by day:** a split equal to the default is stored blank, so it keeps following the default
    (an explicit "2 + 1" on 3 turns, then 2 turns → 1 + 1). A kept split survives a turns change while day 1
    ≤ turns (0 + 3 → 0 + 2); otherwise it goes blank (3 + 0 → 2 turns: 1 + 1). On a one-day batch
    `day_one_turns` is ignored. 1 turn: day 1 (default) or day 2 (`day_one_turns` 0).
  - **"Untick over two days"** is in Plan batch only: `brew_two_days` can't change after planning (D47:
    it decides the "2 of 2" step), so an existing batch has no switch. In Plan, unticking hides the day
    split and sends no `day_one_turns`.
  - **Sending the value a locked batch already has** isn't a change (the old Edit Batch sends the whole
    form).
  - **Brewed:** status ≠ planned. The old Edit Batch judges it on the status before the save (a batch
    marked brewed in the same save is still planned for its recipe).
  - **Move batches:** turns and the day split stay as they are (no recompute for the new version's yield).
    The move isn't on Production Undo (it's a recipe-editor action).
  - **`attach_recipes`:** scheduled batches only (with vessels), planned **and pencilled**, not parts;
    History line "Recipe: none → <label> (release)".
- **History lines:** "Recipe A 1.0 → 1.1 · Citra short" (same recipe), "Recipe: A 1.0 → B 1.0", "Recipe:
  none → …", "Recipe: … → none", "Turns 2 → 3", "Turns by day 2 + 1 → 1 + 2". By person, "on <device>".
  A plan writes none; seeded batches get none. `GET /api/production/batches/:id/history` (Brewery people,
  the brewhouse device).
- **Undo:** `Production.Undo` tracks `batch_history` by batch (after `tank_condition_marks` in its
  order), so Undo puts back recipe, turns and day split (columns on `batches`) and removes the lines.
- **`used_by/1`:** batches on the version (planned, pencilled or brewed) plus the old brew turns; labels
  "#41", "P2", "X1".
- **JSON** (schedule batches and the old `/api/batches`): `recipe_version_id`, `recipe_id`, `recipe_name`,
  `recipe_version_label`, `recipe_label` ("[SEED] Altruism 1.0"), `target_yield_bbl`, `turns`,
  `day_one_turns`, `turns_by_day` [day 1, day 2], `recipe_from_parent`, `share`, `recipe_editable`. The
  schedule read adds two preloads (versions with their recipes, for batches and their parents): a fixed 4
  more queries, not per batch. `/api/recipes` list items carry `published` (newest first, with
  `target_yield_bbl`) for the picker.
- **Publish → Move:** `publish` answers `move_batches` beside `data` (unbrewed, not parts, on the recipe's
  other versions; planned first, by brew day). `POST /api/recipe_versions/:id/move_batches` `{batch_ids}`:
  one `BEGIN IMMEDIATE` write; refuses a draft version, a retired recipe, an empty list, and batches that
  are parts, brewed, already on it or on another recipe ("#7201 is already brewed. Untick it and try
  again."); a missing id is 404. In the device scope with `StaffCodeActing` on `:production`.
- **Permissions:** the batch PATCH is D50's (people with `:production` write; the brewhouse device with a
  staff code). Route matrix: `GET …/batches/:id/history` in `@brewery_device_ok`, `POST …/move_batches` in
  `@brewery_device_with_code`. `wrong_type_ids`, `missing_parent` and `authz_parity` pass unchanged.
- **UI:** `RecipeFields` (Plan, the Gantt batch dialog, the old Edit Batch): Recipe (No recipe, then each
  recipe in use with its published versions), Turns with "2 turns × 7 bbl = 14 bbl", "Day 1: _ · Day 2: _ turns"
  on a two-day brew, and "The batch is 15 bbl, 2 turns × 7 bbl = 14 bbl." before saving. Turns follow the
  volume in Plan until picked. The Gantt dialog saves with **Save recipe**; a part shows "Recipe (the
  parent's): … · this part's share 50 %", a brewed batch "Recipe: …", both read-only. History is a
  collapsed list at the bottom of the batch dialog. The bar tooltip of a planned batch with no recipe adds
  "No recipe: planned need not counted". The editor shows **Move batches to 1.1?** after a publish that
  returned batches (`ConfirmDialog`: Move / Not now; phone Back closes it). Helpers in `lib/batchRecipe.ts`
  (vitest, 4) and `Gantt/recipeChoice.ts`. `batchRecipe.ts` imports nothing from `lib/recipes.ts`: the e2e
  type-check reads `lib/production.ts`, and `recipes.ts` brings the API client.
- **Seeds** (`4aade08`): the unbrewed `[SEED]` batches **Altruism P1** (Standard ale, 20 bbl), **Enos**
  (Lager, 35 bbl) and **Oktoberfest X1** (pencilled, 20 bbl) each get a made-up "[SEED] <brand>" recipe,
  a copy of sample A (B for the lager template) published 1.0, turns 3 (20 ÷ 7 rounds to 3; 35 ÷ 7 = 5 is
  kept to 3), written straight to the rows. Brewed seed batches and Altruism #39's parts have none. The
  production specs that read these batches (`seedState`: status, tanks, steps and days; labels; flags) don't
  read recipe fields, the planned bars' tooltips don't change (they have recipes), and the flags don't read
  recipes until Stop 5, so they still hold. The `[TEST-TEMP]` cleanup and the recipes stage clear batch
  recipes on the versions they delete first (the FK restricts). On DEV the "[SEED] <brand>" recipe sits
  after any imported recipe of that brand (position), so a real one stays the brand's default.
- **`attach_recipes` dry run, test DB** (a sandboxed script: synthetic setup, every batch's recipe cleared,
  then the dry run; all rolled back, the test DB left empty):

  ```
  DRY RUN (nothing written). Pass dry_run: false to attach.
    Altruism: 1 planned, 0 pencilled → [SEED] Altruism 1.0
    Enos: 1 planned, 0 pencilled → [SEED] Enos 1.0
    Oktoberfest: 0 planned, 1 pencilled → [SEED] Oktoberfest 1.0
  3 batches get a recipe; 0 stay without one.
  ```

- **Specs (written, type-checked, not run):** `production/d67-batch-recipe.spec.ts`: Plan at 14 bbl
  (default, Turns 2, the turns text, turns follow the volume, reload), Turns 3 (the sentence, Save, History,
  Undo), brand change and a brand with none (the tooltip), Plan with no recipe, two days at 21 bbl (2 + 1,
  1 + 2 kept after reload, untick in Plan), a split part read-only with its share (Gantt and old Edit Batch),
  breweryMgr on the old Edit Batch, 360 px. `test.fixme`: **Stop 5** the volume mismatch flag; **Stop 4**
  Need by day and a part's Need. `production/d67-move-batches.spec.ts`: the §15 Move scenario (#1, #2
  ticked, X1 not; untick #2; History) and Not now / a recipe with no batches. Each test's own `[TEST-TEMP]`
  brands, recipes (copies of the sample, retired after), tanks and batches; brands with a recipe are left
  for the reseed (a brand with a recipe can't be deleted). The 6285 spec (`d67-edit-batch`) is unchanged:
  its planned batch has no recipe and Save still saves.
- **`impact.ts`:** `recipes-on-batches` now runs the two new production specs (was the whole `production`
  project); `batches-in-recipes` runs `recipes/d67-additions.spec.ts` (was the whole `recipes` project). The
  new specs are in `production` by folder (`COPYING_PROJECTS`).
- **Checks:** `mix compile --warnings-as-errors` clean; `pnpm tsc --noEmit` and `tsc -p tsconfig.e2e.json`
  clean; lint: the 3 known errors, no new warnings in the new specs; vitest 668 passed.
- **For Stop 3:** a brand with a recipe can't be deleted, so Playwright brands that get recipes stay until
  the reseed (cleanup handles them). `batch_history` is there for any batch change worth a line.
  Lead decisions 1 item 4 (the editor's 634 product-list fetches) is the top of Stop 3.
- **Lead's gate (2026-12-10):** full local run 1,181 passed, 2 failed (one cause: the duplicate
  `batch-recipe` test id; fixed by the lead in `b02a5c9`, the spec reran green). Rows in the Runs table.

---

## Stop 3 (locations)

### Item 0: the recipe editor's product-list fetches (lead decisions 1 item 4) — `0728134`

- **Cause:** not a re-render or refetch loop. `useRecipeCatalog` asked for the product list **once per
  category**: seven `GET /api/ingredient_products?category_id=…` (grains, sugars, fruits, spices, yeast,
  hops, process aids), then `/api/ingredients` and an eighth product list for Water Salts, under its own
  `['recipe_catalog', ids]` key. Each is a full product read (`Products.list/1` with `fill/1`). Measured
  locally: **8 product-list requests on every open**, none more for edits, adds, idle (past the 30 s stale
  time) or focus. The recipe specs open the editor ~100 times (`tempCopy`, `openRecipe`, reloads, second
  pages), so ~80 opens × 8 ≈ the 634 in D70's 7-minute DEV run.
- **Fix:** one `GET /api/ingredient_products` (the whole list) under `['ingredient_products']`, the key
  Totals, To order and the order dialog already use for the same request, so the cache is shared and every
  product write's `GRAIN_KEYS` invalidation refreshes it. Bucketed on the client by `category_key`;
  Process Aids and Water Salts (children of Other Consumables, no key of their own) by the ingredient's
  category id; the salts list is the active salt products' ingredients (was a separate `/api/ingredients`
  read). Options, order and the sugar section's sugars-then-fruits are unchanged.
- **Counts:** before **8 per open**; after **1 per open**, **0** for 3 amount edits, 2 adds, a removal and
  its Undo. The editor makes no product write, so "one per write that changes the product list" is 0 here.
- **Check:** `recipes/d67-product-fetches.spec.ts` (`@smoke`): reload → 1; edits, adds, remove + Undo → still
  1; reload → 2; an edit → still 2. `impact.ts`: `recipe-editor-reads-the-product-list` runs it on any
  ingredients change (it's in `recipes` by folder for recipe changes).

### Item 1: every path that writes `inventory_movements`

Greps: `insert_movements!`, `create_movement`, `%Movement{`, `Movement.changeset`, `Repo.insert` /
`insert_all` on movements, `inventory_movements` in `lib`, `priv/repo`, `test`. Yeast (D64): brinks,
harvests, generations and yeast counts write their own tables; only a pitch of purchased yeast writes a
movement. D63's use order only orders lots (`UseOrder.insert_lot` writes the lot, not a movement). Planning
writes none (spec §12).

**Category default** below = the migration rule (decision 11, L11): grain and hops → Warehouse,
everything else → On-site.

| # | Path (file, function) | Reached from | Kinds written | Location it will write |
|---|---|---|---|---|
| 1 | `Ingredients.Inventory.create_movement/3` → `insert_movements!/3` | `POST /api/inventory_movements` (Record movement) | outgoing `used`, `traded_out`, `loaned_out`; incoming `opening`, `received`, `traded_in`, `loaned_in` (onto a lot) | `location_id` from the request. **Outgoing on a lot**, none given: the lot's location with the most on hand (ties: lowest position). **Outgoing Oldest first** (a product): `allocate/3`. A location given on an outgoing draw: only that location's stock (more than is there → 422 naming the location). **Incoming**, none given: the lot's location with the most on hand; a lot with none → category default. |
| 2 | `Inventory.pitch/3` → `create_movement/3` with `batch_id` | `POST /api/ingredient_products/:id/pitch` (D64 pitch dialog) | `used` + `batch_id` | As #1 (yeast is On-site by the rule, so in practice On-site). |
| 3 | `Inventory.count/3` → `count_parts/3` → `insert_movements!/3` | `POST /api/ingredient_products/:id/count` (Count dialog) | `count` (±, and the 0 "Counted, no change" row) | **Per location**: `location_id` in the request; total and by-lot compare against **that location's** on hand only and write there only (a shortfall off the oldest lots' stock there; an overage onto the newest non-expired lot; the 0 row there). None given: the one location where the product has stock (none anywhere → category default); stock in two or more → 422 "Pick the location you counted". |
| 4 | `Ingredients.Orders.receive/3` → `allocations!/4` (`Movement.changeset` + `Repo.insert!`) | `POST /api/purchase_orders/:id/receive` (Receive dialog) | `received` (+ `unit_cost`, `purchase_order_line_id`) | `location_id` **per allocation**; none given → category default. A line with no allocations (all into the previous lot, A3) → category default. |
| 5 | `Inventory.create_lot/2` (the initial movement) → `insert_movements!/3` | `POST /api/ingredient_lots` (Add lot) | `opening` or `received` | `initial_location_id`; none given → category default. |
| 6 | **New** `Inventory.move/…` | `POST /api/ingredient_lots/:id/move` (Move) | `moved` × 2 (−from, +to; same date and note) | From and to given (both required, active, different). |
| 7 | `Yeast.LotPitches.remove/2` | `DELETE` of a pitch (D64 gap 5) | none: **deletes** a `used` row | No write; the stock returns to the location it came from. |
| 8 | `Inventory.delete_lot/1` | `DELETE /api/ingredient_lots/:id` | none: the lot's one movement goes with it | — |
| 9 | `Inventory.update_lot/2` (Expired by hand, D60) | `PATCH /api/ingredient_lots/:id` | none (status only) | — |
| 10 | `Seeds.Synthetic` (`lib/rockcut_api/seeds/synthetic.ex`): grain [SEED] lots (~1439), D65 [SEED] products (~1524), [SEED] hops (~1602, `opening` + `used`), [SEED] yeast (~1758) | `mix rockcut.synthetic.setup`, `Release.seed_synthetic/0` | `opening`, `used` | Category default; plus item 5's split lots (one hop, one grain) as a `moved` pair. Its cleanup deletes / unlinks movements (no new rows). |
| 11 | `Recipes.Samples` (`lib/rockcut_api/recipes/samples.ex` ~456) | the recipe sample data (D68 scenario) | `opening` | Category default. |
| 12 | `priv/repo/seeds/hop_reference.exs` (~299), `d63_reference.exs` (~243) | `seeds.exs` / `Release.seed/0` — **runs on prod** (idempotent; existing lots skipped) | `opening` | Category default (hops → Warehouse). After the migration on prod, a new reference lot gets the same location the fill gives the old ones. |
| 13 | Test support: `test/support/ingredient_fixtures.ex` (2 sites), the frozen `test/support/fixtures/d64_seeds/seeds/hop_reference.exs`, and direct `%Movement{}` inserts in 10 test files | ExUnit | `opening` and others | Category default through one helper (`Locations.default_id_for_lot/1` or a fixture), so a NOT NULL miss fails the test, not prod. |
| 14 | The Stop 3 migration | — | — (fills every existing row) | Category default by the lot's ingredient's category (its own key, else its parent's). |

**The lead's two readings (confirmed 2026-12-10):**
- **`allocate/3` order:** lots stay oldest first (a hop's in use order); **within a lot**, the location with
  the most on hand first (ties: lowest position), then the next. A location never jumps an older lot.
  **Replaced** by lead decisions 1 item 7 (QA gap 5, 2026-12-10): see "Local QA fixes".
- **Count with no location:** defaulted only when the product's stock is in one location (none anywhere:
  the category default); otherwise 422 "Pick the location you counted". The UI always sends one.

### Item 2: the migration — `0a073f8` (test `04df79e`)

`20261210120001_d67_stock_locations`. **A rebuild:** SQLite can't add a NOT NULL column without a default,
so `inventory_movements` is rebuilt as D65's `20261121120002` rebuilt `ingredient_products` (foreign keys
off, rows copied with their ids, the location filled in the same INSERT, `foreign_key_check` empty before the
commit; no table points at `inventory_movements`). `stock_locations` (Warehouse 1, On-site 2; names unique
in any case, `name COLLATE NOCASE`). Kind `moved` needs no table change (no CHECK on `kind`). **Lead time:**
a `category_settings` row per type key (`lead_days` 0–14, CHECK), beside `location_readiness` (category_key,
location_id, available). **Type keys** (lead-confirmed): `grains`, `hops`, `sugars`, `fruits`, `spices`
(Catalog keys) and `water_salts`, `process_aids` (Other Consumables' children). `down` deletes the `moved`
pairs (they net to 0 per lot; refuses if one doesn't) and puts the table back. Dry run on a `.backup` copy
of the dev DB: 134 rows kept, every lot's sum unchanged (grains 48 and hops 67 → Warehouse; consumables 6,
fruits 3, sugars 1, yeast 9 → On-site), `down` back to the same sums. The lead backed up the dev DB
(`rockcut_api/backups/rockcut_api_dev_pre_d67s3_20261210_1127.db`), migrated, and restarted the API.

### Item 3: the API — `6986c98`

- `Ingredients.Locations` (the list, defaults, per-location sums, Ready to use); `StockLocation`,
  `LocationReadiness`, `CategorySetting` schemas. `Movement`: `location_id` required, kind `moved`.
- **Defaults:** `default_name_for_key/1` is the migration's rule; `default_id_for_key/1` looks the name up
  among active locations (a renamed or inactive default falls back to the first active by position).
  The reference seeds and the synthetic seed use `default_id_for_lot/1`.
- **Writers:** as the item 1 table. `create_movement/3` and `pitch/3` take `location_id`; `count/3` is of
  one location; receiving takes `location_id` per allocation (and per line for the no-allocation case);
  `create_lot/2` takes `initial_location_id`; **Move** is `POST /api/ingredient_lots/:id/move`
  (`from_location_id`, `to_location_id`, `quantity`, `occurred_on`, `note`), refusing more than is there
  ("That's more than lot L-1 has in On-site (4 lb)"), the same location, and a missing side.
- **Readers keep totals.** Every on-hand reader still sums all of a lot's movements. Added: lots'
  `on_hand_by_location` (and in the use order), products' (one stock query for both, so the list is 7
  queries, was 6: +1 for the location names), movements' `location_id` and `location`, Totals' row
  `by_location`, `locations` (columns), and `total.by_location`.
- **Locations list:** `GET /api/stock_locations` (Brewery members, the brewhouse device),
  `POST`, `PATCH /:id` (rename, `active`), `PUT /order` (owners and Brewery managers, `Authz`
  `:brewery_settings` `:manage`, the rule Ready to use shares). Refusals: "There's already a location named
  Warehouse"; "On-site still holds stock (lot L-A of Rahr 2-Row and lot L-B of Rahr 2-Row). Move or use it
  before you deactivate the location."; "At least one location stays active". A new location has no
  readiness rows: unticked for every type.
- **Ready to use:** `GET /api/location_readiness` (members, the device), `PUT` (`types: [{key, lead_days,
  available}]`, managers and owners). No flag (Stop 5).
- **Route suites:** `device_route_matrix_test` (the two GETs in the brewhouse device's ingredient reads; the
  five writes in `@denied`); `authz_parity/locations_test.exs` (36 rows); the wrong-type and missing-parent
  sweeps are built from the router and schemas, so they cover the new routes and `location_id` as is.
- **Synthetic cleanup:** `[TEST-TEMP]` locations no movement names are deleted.

### Item 4: the screens

- **Product page:** on hand per location under the total; each lot row's on hand per location; a
  **Location** column in Movements; **Move** in the toolbar.
- **Lot dialog** (the lot row; there is no separate lot page): on hand per location and **Move** (opens
  Move on that lot). **Move dialog:** lot, From (the lot's locations with stock, the most first), To (other
  active locations), amount, date, note.
- **Record movement:** a Location select; its default is the API's ("Most on hand first (Warehouse)" out;
  "Where most of the lot is (…)" in). Out is now "Ready to use first (…)", the one draw order (QA gap 5).
- **Count:** a Location select (default: where most of the product is), the on hand and each lot's box for
  that location, "Only this location changes". With all of a product in one location it reads as before.
- **Receive:** a Location select on every lot row (default Warehouse for grain and hops, On-site otherwise).
- **Use order:** each lot's on hand per location. **Totals:** each row's quantity per location and the
  total per location (both views); **Copy** appends one column per location (general view: the location
  name; Grains view: "Warehouse lb"), so the existing columns keep their places.
- **Locations list:** Ingredient settings (the gear) → Locations: add, rename, up/down, deactivate /
  reactivate, read-only for everyone but managers and owners. The brewhouse device's library has no gear
  (D68 Stop 0b, asserted by `d68-stop-0`), so the device sees the locations on Brewery settings → Ready to
  use.
- **Brewery settings → Ready to use:** a row per type, a tick per active location, the lead time; Edit /
  Save / Cancel for managers and owners.
- 360 px: tables scroll in their boxes; the new dialogs are `FormDialog phone` (Back closes them).

### Item 5: seeds

- `Seeds.Synthetic`: **[SEED] Rahr 2-Row B** (550 lb) has 165 lb (3 sacks) moved On-site, and **[SEED]
  Summit Cone C** (33 lb) has 11 lb moved On-site, each a `moved` pair on its received date ("[SEED] Moved for
  the split-lot scenario"). Every other seeded movement gets its category default. Totals per lot are as
  before, so the existing specs that read those lots (on hand, use order) still hold; the specs that count or
  move make their own `[TEST-TEMP]` products, all in one location. `grain_seeds_test` now expects the pair on
  the newer Rahr lot; `hop_seeds_test` checks both split lots and that every reference hop movement is in the
  Warehouse. The split lots appear after the next `mix rockcut.synthetic.setup` (not run by the builder).
  The pair is two inserts in `scenario_inventory`; the stage times stay where Stop 0 left them.

### Item 6: `impact.ts`

`INGREDIENTS_CODE` gains the two controllers, `lib/locations.ts` and `ReadyToUseSection.tsx`; new coupling
`ready-to-use-on-brewery-settings` (the settings page, its controller and `locations.ex` → `d67-locations`);
`recipe-editor-reads-the-product-list` (item 0); `SHARED_STATE` entry for `d67-locations` (Ready to use rows
put back in afterEach; its location deactivated after, deleted by setup). The new specs are in their
projects by folder.

### Tests and checks

- **ExUnit:** `d67_stock_locations_test` (2, migration fill per category and `down`),
  `d67_locations_test` (22: the default rule against the migration's SQL for 11 categories and the seed
  files, the fallback, used / ties / spill / named location / Oldest first across lots / incoming / refusals,
  pitch, counts (total, by lot, no location), receiving defaults and overrides, a new lot's location, Move
  (pair, refusals, one transaction via a trigger that fails the second row), reads keep totals (Totals,
  valuation, product list, To order unchanged after moves; per-location sums equal totals; product, use
  order and Totals by location), the Locations list rules, Ready to use, the synthetic clean-up),
  `authz_parity/locations_test` (36), route matrix rows, seed tests. Full `mix test`: **3,457 passed** (Stop
  2: 3,397). `mix compile --warnings-as-errors` clean.
- **Playwright:** `ingredients/d67-locations.spec.ts`: §15 L1–L5, Ready to use R1–R4 (manager edits; 360 px;
  brewer1 and the brewhouse device view only), P1 (Move at 360 px, Back closes); `test.fixme` **Stop 5**: the
  not-ready-to-use flag and its Move fix button. Existing specs changed: `d62-fix-cycle-1` and `reorder-totals`
  check the Copy header's first columns and then the location columns; `orders` (PO3, PO5, PO6) and `slow`
  (S4) name the lot select ("Goes to"), since each receive row now has a Location select too.
- `pnpm tsc --noEmit` and `tsc -p tsconfig.e2e.json` clean; lint: the 3 known errors, none in the changed files;
  vitest 668 passed.

### For Stop 4

- **On hand per location as `Planning.Need` input:** `Locations.on_hand(lot_ids)` gives
  `%{lot_id => %{location_id => q}}` in one query; `Inventory.stock_and_locations(product_ids)` the same per
  product with the totals. Draw order for need is `allocate/4`'s (lots oldest first / use order, the most-held
  location first within a lot), and `allocate/4` takes a `location_id` to restrict. **Replaced** (QA gap 5,
  lead decisions 1 item 7): both use `Locations.draw_order/5` (ready to use first, oldest lot, smallest share). Ready to use is
  `Locations.readiness/0` (`types: [%{key, lead_days, available}]`; a type with no row for a location is
  unavailable). The type key of a product: its Catalog key, except Other Consumables' children
  (`water_salts`, `process_aids`) by child name.
- `[TEST-TEMP]` locations accumulate until the next setup (deactivated by the spec).

## Stop 4 (planned need and To order)

Commits: `6b2276d` `Planning.Need` and `NeedInput` (pure module first, its ExUnit), `b9d47ed` the callers
(schedule read, Need endpoint, product, Use order, To order, Totals), `a3ebc92` UI, `65d4904` the
`NeedInput` trim (budget), `4206b07` To order blank, `3eac1a5` Playwright and `impact.ts`. **No migration.**

### The module

- **`RockcutApi.Planning.Need`** (pure, no Repo or clock) and **`Planning.NeedInput.build/1`** (13 queries
  whatever the batches: batches, brew days, P-numbers, versions, lines, salts, products, lots with on hand
  per location, recent orders, locations' order; and settings + product and lot specs only when a version
  has an auto line). `Planning.need/1` = build + compute; `for_product/2`, `for_hop/3`, `for_batch/2`.
  ExUnit asserts 2 batches and 12 give the same query count.
- **Items:** `{:product, id}` (grain, sugars, fruit, spices, process aids), `{:hop, ingredient, form}` (drawn
  through the use list across makers), `{:salt, ingredient}` (L6: a version's salt, mash + lauter + kettle
  oz, converted to its products' unit, drawn across the salt's products oldest first). Yeast lines are
  left out in the query; water isn't a line.
- **Amounts:** per-turn amount × the turns that day × the part's share, as Decimals, converted from the
  line's unit to the item's (lb/oz/g/kg, mL/L/fl oz/gal; a line whose unit doesn't convert has no amount and
  `unit_mismatch`, shown "its unit doesn't convert to the product's"). Auto amounts: `Recipes.Calc` once per
  version with an auto line, its grist and sugar specs as `CalcInput` takes them (the expected lot's, else
  the product's standard); ExUnit checks Whirlfloc against `Calc` through `CalcInput`.
- **Days:** brew-day lines (mash, boil, First Wort, whirlpool, hop stand, kettle, flame out, salts) on their
  turns' brew day: `BatchRecipe.turns_by_day/3`, day 1 = the first Brew day step, day 2 = the second (or day
  1 + 1). Dry hop and fermenter lines on the first brew day + the line's day.
- **Order:** use day, then first brew day, then P-number (X-numbers after every P), part number, batch, line.
- **Draws:** the line's lot preference first while it has stock left (`preference` `used` / `used_up`), then
  the use list (hops) or oldest received first (no date is the oldest); within a lot the location with the
  most left first (ties: position), Stop 3's order. Stock = every location, expired lots never, minus what
  earlier entries took. On order never covers (L7); the Need endpoint shows it beside Short.
- **Splits (L3):** the parent brews every turn, so the brew-day lines are the parent's; dry hop and
  fermenter lines are the parts', each × its share (volume ÷ the parent's), and the parent doesn't count
  them. A part also shows its share of the brew-day lines, never counted (`on_parent`, "counted on the
  parent"), so its Need reads as half the parent's (§15). Choice: every later line goes to the parts, even
  one whose day falls before the Split.
- **L5 interim, `Need.counts/4`** (one function, its doc names D66 and D69): pencilled (the batch or its
  parent) never; planned always; `completed` (packaged) or `dumped` never; a brewed batch's brew-day lines
  never (D66 replaces this half); its dry hop and fermenter lines until their day has passed (on the day
  itself they still count). A pencilled batch's entries are worked out against the stock left at their place
  in the order, nothing taken, `reason` `pencilled`.
- **Rounding (L16):** Decimals inside; `places/1`: `each` (and tablets, bricks, pitchables) 0, `oz` 1, every
  other unit 2. **Boundary:** a remainder is a shortage only if it is above 0 after rounding **half up** to
  those places: 0.004 lb is covered (`short` 0, `short_raw` 0.004), 0.005 lb is 0.01 short; 2.04 oz → 0, 2.05
  oz → 0.1; 0.4 each → 0. The rounded amount is `short`; `lines_short` counts those above 0.
- **Output for Stop 5:** `entries` (each with `batch_id`, `item`, `type_key` — the Ready to use key: Catalog
  key, Other Consumables' children by name —, `use_day`, `turn_day`, `counted`, `draws` with `lot_id`,
  `product_id`, `location_id` and amount, `short`, `short_raw`, `preference`), `by_batch`, `batches`
  (per batch `has_recipe`, `counted`, `lines`, `lines_short`, `volume_bbl`, `turns`, `target_yield_bbl`: the
  volume-mismatch facts), `items` and `by_product` (total, batch count, batches behind it), `item_info`
  (name, unit, type key, `fallback_product_id`, `product_ids`). `NeedInput.build(readiness: true)` adds
  `Locations.readiness/0` (3 queries), off in the schedule read until Stop 5 needs it.

### Callers (one computation per request)

- **Schedule read:** `Schedule.load/3` runs `Planning.need/1` inside its transaction (the `need` part, with
  the read's P-numbers) and keeps it in the map (`sched.need`) for Stop 5's flags. The JSON gives each shown
  batch `need: {has_recipe, counted, lines, lines_short}`; write answers leave it out.
- **Need: its own endpoint** (keeps the schedule JSON small): `GET /api/production/batches/:id/need`
  (Brewery people and the brewhouse device, read-only; route matrix row): `has_recipe`, `counted`, `reason`,
  `lines_short`, `entries` with amounts at display places, draws with location names, `short`, and
  `on_order` (the item's products' open order lines) beside a shortage.
- **Product read** (`GET /api/ingredient_products/:id`) and **hop use lists** (`GET /api/hop_use_lists`):
  `planned_need` (`total`, `unit`, `batch_count`, `batches`: batch, brew day, use day, amount). A hop
  product's is its L9 share; the use list's is the variety + form's.
- **To order** (`Reorder.list/1`, `status/2`): one `Planning.need/1` for the page; listed: a minimum or
  planned need. To order = ⌈planned need + minimum − on hand − on order⌉ in the reorder offer's packs (need,
  on hand and on order each in packs to 2 places, as before), never below 0; no minimum = 0, so only need
  over on hand + on order orders anything; Below minimum unchanged (false with no minimum). Rows carry
  `planned_need` and `planned_need_packs`. The product list's `status/1` leaves need out (it shows only Below
  minimum). **L9:** a hop's need per product by the lots it draws; a shortfall to the preferred lot's
  product, else the product with the most recent order line, else the lowest id. Salts the same way.
- **Totals (Inventory):** each row's planned need (today's) and `total.planned_need_by_unit`; Copy (TSV)
  adds a last column (general: "Planned need" in the row's unit; Grains view: "Planned need lb"), after the
  location columns, so the existing columns keep their places. Totals lists stocked products only; a
  product with need and no stock is on To order.
- **One answer:** ExUnit asserts the same total from `Schedule.load/3`, the product read, the use list, To
  order and Totals (grain 110 lb; hop 4 lb split over two products).

### Screens

- **Gantt batch dialog → Need** (under Recipe): a collapsible section like History (the dialog has no tabs),
  closed by default, "Need · 1 line short" on its button from the schedule summary; open, it reads the
  endpoint (under the schedule's query key, so every Gantt write reads it again). Each line: name, amount,
  "Brew day · Mar 3" / "Brew day 2 of 2 · Mar 4" / "Dry hop · Mar 10" / "Fermenter · Mar 10", the lots it
  draws ("L-1 · Warehouse 4 lb, L-2 · Warehouse 1 lb"), why it isn't counted, and **Short 0.75 lb (22 lb on
  order)**. Pencilled: "Pencilled: this need is not counted."; a part: "This part's share: 50 % of the
  parent's recipe."; no recipe: "No recipe: planned need not counted". The brewhouse device sees it (no
  writes on it). Bar tooltip adds "Need: 2 lines short".
- **Product page:** "Planned need: 110 lb over 2 batches" under on hand; **Use order:** the same per form;
  both open the batch list (batch, brew day, use day, amount; phone full screen, Back closes it).
- **To order:** a **Planned need** column ("110 lb · 2 sacks", the packs follow the offer picked), opening
  the batch list; at phone width under the product. The formula line reads "To order = planned need +
  minimum − on hand − on order". A row listed for planned need only shows Minimum blank and To order blank
  when 0. The UI's `toOrder()` takes the need (vitest).
- **Totals:** the Planned need column and total line, in both views.
- `lib/plannedNeed.ts` (types and sentences, vitest 4); `PlannedNeedButton.tsx`; `BatchNeedSection.tsx`.

### Tests and checks

- **ExUnit** (+39): `planning/need_test.exs` (22, the pure module: order; the two-batch hop case; day 7 dry
  hop vs day 3 boil; spill; preference first and used up, and a later batch's preference after an earlier
  one took the lot; oldest first; two locations in full; expired; no stock; pencilled; L5 (before, on and
  after the day, packaged); no recipe; no amount; salts across products; turns 2 → 1; two-day 2 + 1, 1 + 2,
  0 + 3; split 7 / 7; rounding at 0.004 / 0.005 lb, oz and each; totals; L9), `planning/need_input_test.exs`
  (9: flat query count 2 vs 12 batches; amounts, yeast out, salts in, Calc's auto amount; the two-batch
  case; pencilled; no recipe; split; two days; unit mismatch; conversions), `d67_planned_need_test.exs` (8:
  one answer everywhere incl. Totals; To order 3; no minimum; on order lowers To order, never Short; L9;
  the Need endpoint; pencilled and no recipe; device reads, Taproom person and device 403, 404, no write).
  Full `mix test` **3,497 passed**. `mix compile --warnings-as-errors` clean.
- **Playwright:** `production/d67-planned-need.spec.ts` (§15 Planned need: two batches / use list / Short;
  day 3 before day 7; pencilled "not counted" and To order unchanged; Turns 2 → 1), `test.fixme` **Stop 5**
  for the shortage flag. `production/d67-batch-recipe.spec.ts`: Stop 2's Need `fixme` is now a test (two
  days 2 + 1 → 1 + 2, kept after reload; a split part's Need half the parent's, read from the API and the
  section). `ingredients/d67-planned-need.spec.ts` (§15 To order: minimum 4 / 3 on hand / 2 sacks = 3 and the
  batch list; no minimum above and below stock; product page; Totals column; Use order; 360 px, Back).
  Shared helper `production/need.ts`: each test's own `[TEST-TEMP]` brand and a recipe with only its own
  `[TEST-TEMP]` products' lines (a copy of the sample, lines and salts removed), so Short reads stock no
  other worker touches. Results in the Runs table; the existing `d67-batch-recipe` `:163` failure is there
  too (not Stop 4; brand build-up). **After Stop 4 (lead):** it passed after the reseed; its brand picks now
  go through `pickBrand` (focus the option, Enter, the menu must close and the select show the brand, retried),
  which held with 130 brands in the menu. No other D67 spec picks a brand from that menu (the others plan
  through the API).
- `pnpm tsc --noEmit`, `tsc -p tsconfig.e2e.json` clean; lint: the 3 known errors, no warnings in the new
  or changed files; vitest **672** passed (668 + 4).
- **`impact.ts`:** `PLANNING_CODE` (`planning.ex`, `planning/**`) and the coupling `planned-need-module` → the
  three specs above (the schedule, the product and Use order pages, To order and Totals all read it); a
  `SHARED_STATE` row for the ingredients spec (brewer1's packs/lb, put back after). `lib/plannedNeed.ts`
  stays shared (`lib/production.ts` and `lib/types.ts` import it). The new specs are in their projects by
  folder. `pnpm e2e --dry-run` self-checks pass.

### For Stop 5

- Flags read `sched.need` (no queries in `Flags`): `ingredient_short` per batch and item from `entries`
  (`counted`, `short` > 0, `use_day`, `item`, `name`); "on order" = `Reorder.on_order/1` over
  `item_info[item].product_ids` (one query; the Need endpoint does the same). `not_ready_to_use` per batch,
  type and use day from `entries`' `draws` (`location_id`) and `type_key`, with `NeedInput.build(readiness:
  true)` (or one `Locations.readiness/0` beside it). `volume_mismatch` from `batches[id]`.
- Pencilled entries are worked out (`reason` `pencilled`), so muted flags can read them too.
- `Need.counts/4` is where D66/D69 change what counts.
- **Budget watch:** the heavier copy shows need growing with planned batches × lines (about 6 ms at 22
  batches); Stop 5 adds readiness (3 queries) and the flags' passes over `entries`.

## Stop 5 (flags, fix buttons, and grain substitutes)

Commits: `6709872` (migration, alone), `2ec6ca1` (flags, substitutions, fix-button APIs), `14aeedf` (fix
buttons, product-page Substitutes, Remove substitute), `94f0cbb` (Playwright, `impact.ts`), `c2a4ae8`
(Authz boundary marker), and this record.

### Item 1: the migration — `6709872` (test in the same commit)

`20261210130001_d67_substitutes`: `product_substitutes` (product, substitute, position; CHECK no self,
unique pair, one-way) and `batch_substitutions` (batch, recipe line, product, amount per turn in the line's
unit, CHECK > 0, unique per batch and line). **Deletes** (lead accepted): a product in a list, either side →
its list rows go (CASCADE); a batch → its substitutions go (CASCADE); a recipe line → its substitutions go
(CASCADE; a batch's version can't be deleted, so only unused versions); a product a batch uses as its
substitute → refused (RESTRICT; `Products.delete/1` answers first: "… is the substitute on Enos Pils P3.
Remove it there first."). "Grain only" is in the code (it crosses tables). A batch's recipe or version
change removes its substitutions with a History line ("Substitutes removed with the recipe change: A → B"),
in `Batches.update/3`'s recipe path (a brand change too) and in Publish → Move batches. Reversible
(`d67_substitutes_test`: constraints, the four delete rules, down and up).

### Item 2: the three flags (`production/flags.ex`)

`Flags.compute/2` reads `world.need` (now from `Planning.need(readiness: true)`) and `world.on_order`; no
queries in `Flags`. Each new flag carries `fix` (what its buttons need). Muting is the existing `mute/2`,
with the pencilled set taken from the parts **and** need's batches (a pencilled batch out of range).

- **`ingredient_short`**: per batch and item (product; hop variety + form; salt) over its counted (or
  pencilled, muted) entries with `short` > 0. Day = the first day short; amount = the item's shortfall that
  batch, at the unit's places. Text "P3 Enos Pils: Galaxy T90 Pellet short 0.75 lb on Mar 3 (2 packs on
  order)", the on-order part only when packs are on open orders of the item's products (L7: in the text
  only, not the signature). Key `ingredient_short:<batch>:<p12 | h5:T90 Pellet | s7>`. Signature: item, short,
  day. A grain with no stock is short like anything else (there's no "stock through standard specs" case in
  need: specs never stand in for quantity).
- **`not_ready_to_use`**: per batch, type and use day, from use day − the type's lead time through the use
  day (Colorado's today, as the read's), while any draw of that day's entries is in a location not ticked
  for the type. Per lot and location, at the unit's places; those rounding to 0 left out. Text "P3 Enos
  Pils: brew day Mar 10 — 4 lb Citra T90 Pellet in the Warehouse, not ready to use (lot 2025-14)" (several:
  each with its lot, then ", not ready to use"; "on site" for On-site). Day words: brew day, dry hop day,
  fermenter addition day. Signature: type, day, `lot:location:amount` each. `fix.moves`: lot, from, to (the
  first location ticked for the type, by position), amount.
- **`volume_mismatch`**: a planned root batch with a recipe whose volume ≠ turns × target yield at 2 places.
  Text "P3 Enos Pils: batch is 15 bbl, 2 turns × 7 bbl = 14 bbl". Signature: volume, turns, yield.
- Titles are "#41 Enos Pils" / "P3 Enos Pils" / "X1 …" (spec §6.1's order; the older flags keep "Enos Pils
  #41"). `NeedInput` now gives each batch its `number` and `brand`.
- `need_flags_test` (18): each rule, text and signature; two reads give the same keys and signatures;
  sign-off holds, and reopens on a change; pencilled muted for all three; the lead-time window (before,
  first day, use day, after; lead 8 brings the dry hop day); grain ready from the Warehouse, hops not;
  unticking grain; a new location unticked, then ticked; stock split across two locations with only the part
  not ready named; on order in the text, the signature unchanged; equal at 2 places (14.004) no flag.

### Item 3: fix buttons (`FlagFixes.tsx`, on every flag row: the Flags list and the batch dialog)

Not on a muted or signed-off flag. "Open the batch at Recipe / Turns" comes from the Gantt page
(`flagFixContext.ts`); the rest are self-contained.

- **Add to an order** (not on the device: the button isn't there and `GET /api/ingredient_reorder/target`
  is a people-only route, 403): the target is the reorder offer (D61's picked, else the latest order's,
  else the first active), ⌈short ÷ pack size⌉ packs (at least 1), and the supplier's open order when it has
  exactly one (L8); it opens `OrderDialog` on that order with the packs added to the line on that offer (or
  a new line), else a new order. Saving refetches the schedule: the flag says "(3 packs on order)";
  receiving clears it.
- **Use a substitute** (grain only): the product's substitutes with their stock in every location; an
  amount per turn (blank = the line's, L10). `POST /api/production/batches/:id/substitutions` (a schedule
  write: `Undo.track`, the brewhouse device with a staff code, L13). Need reads it (`NeedInput`: one query,
  in the fixed set) and the Need section shows "Pilsner → Pilsner-Barke (substitute)". **Undo:** the
  snackbar's Undo (D47; `batch_substitutions` is tracked by batch in `Production.Undo`), and later
  **Remove substitute** on that Need line (`DELETE …/substitutions/:line_id`, also undoable). Each change
  writes a History line ("Substitute: A → B (100 lb per turn)", "Substitute removed: B (back to A)"). A
  split's part refuses (the parent brews the grain); a brewed batch refuses.
- **Pick another recipe or version**: opens the batch dialog with the Recipe picker focused (closing the
  Flags list first).
- **Move the batch**: `GET /api/production/batches/:id/cover_day?item=` and a small dialog with the brew
  day filled, then D47's `moveSteps` (the move-all / move-only prompt). **How the date is found:** on hand
  doesn't change from planning and on order never counts (L7), so the only stock a move can free is what
  batches drawing before it would take. Moving **later** puts more batches ahead of it and never helps;
  moving **earlier** puts it ahead of them. So the date is the latest day before its brew day (the smallest
  move), never before today, on which none of its entries of that item (its parts' too) is short: a
  bisection over that range, each step one `Need.compute/1` on a copy of the input with the whole batch
  shifted (two-day brews and dry hop days keep their gaps; one `NeedInput` read). Nil when even today
  doesn't cover it: the dialog says so and leaves the day as it is.
- **Not ready to use → Move** (not on the device): the lot's Move dialog (Stop 3) with from, to and the
  amount filled; saving refetches the schedule.
- **Volume mismatch → Change turns** (the batch dialog, Turns focused) and **Set volume to 14 bbl** (a
  batch PATCH through the flows: Undo as any batch edit).

### Item 4: grain substitutes on the product page

`SubstitutesSection.tsx` on a grain product's page (the read answers `substitutes: null` for other
categories, so it isn't shown): the ordered list with stock in every location; owners and Brewery managers
add (a picker of other active grain products), reorder (up / down) and remove, each saving the whole list
(`PUT /api/ingredient_products/:id/substitutes`, `:brewery_settings` `:manage`, people only: a brewer 403,
the device 403); anyone in Brewery and the device see it. `Ingredients.Substitutes` refuses a non-grain
product or substitute, the product itself, and a repeat (422 sentences).

### Item 5: budget

In "Schedule read timings" above: 7.3 / 6.4 (A) and 8.4 / 7.7 ms (B) against 8.9 / 8.3; no memo or cache.

### Item 6: `impact.ts`

`planned-need-module` also runs `d67-fixes` and `d67-locations`. New: `need-flags-read-ready-to-use` (flags,
schedule, substitutions, the fix and Need components → `d67-locations`, `d67-fixes`) and
`fix-buttons-open-ingredient-dialogs` (the Order, Move and Substitutes UI, Reorder, Locations, Orders,
Products, their controllers and the Ready to use section → `d67-fixes`, `d67-planned-need`). The
`d67-locations` `SHARED_STATE` row now names RF1–RF3. The project-level couplings
(`planned-need-reads-stock`, `stock-shows-planned-need`) still run whole projects both ways.

### Tests and checks

- ExUnit **3,522** (+25): `d67_substitutes_test` (1), `need_flags_test` (18), `d67_fixes_api_test` (6: the
  schedule's `fix` for a person and the device; substitutions as a brewer with Undo and Remove; the device
  with a staff code, without one 422, a bartender 403; the order target with 0, 1 and 2 open orders, the
  price, the device 403; substitutes PUT and GET rights; `cover_day` for both). Route matrix: the 5 new
  routes classified. `need_input_test`'s query ceiling 13 → 14 (the substitutions query).
  `mix compile --warnings-as-errors` clean.
- Playwright (all green, Runs table): new `production/d67-fixes.spec.ts` (§15 "Shortages and fix buttons":
  the four fixes, and the device's buttons), at 4 workers `--repeat-each=2`; the three Stop 5 `fixme`s are
  tests now: `d67-planned-need` (the shortage flag), `d67-batch-recipe` (volume mismatch: Set volume,
  sign-off reopening, Change turns' focus), `d67-locations` RF1–RF3 (§15 "Ready to use", all three bullets,
  RF1 through the flag's Move). No `fixme` names Stop 5.
- **Shared Ready to use state:** RF1–RF3 sit in `d67-locations` (project `ingredients`: one worker, stage 4,
  after `production`), each reading the settings before and putting them back after; RF2 deactivates its
  `[TEST-TEMP]` location after moving its stock out. `production` workers never see changed settings, and
  their own batches brew 10+ days out, outside any lead time.
- UI: `pnpm tsc --noEmit` clean; `tsc -p tsconfig.e2e.json` clean; lint at the 3 known errors; vitest 672.
  **Note:** the root `pnpm tsc --noEmit` checks no files (the root tsconfig only has references);
  `tsc -b` (what `pnpm build` runs) reports 3 errors in lines this stop didn't change:
  `src/lib/gantt.test.ts:91` (`recipe_version_id` optional in a fixture), `MoveDialog.tsx:73` (`to ===
  ''` on a number) and `MovementDialog.tsx:168` (the same pattern). The Docker build runs `vite build`
  only (D28), so they don't stop a deploy; flagged for the lead.

### Deviations

- **Move the batch's date** is the latest covering day *before* the brew day (see Item 3): later dates
  never cover with planning's stock. §15's "moving later than a receipt clears the flag" can't be offered
  as a date because receipts aren't planned (on order never counts); after a receipt the flag clears by
  itself.
- **Fix buttons** aren't shown on muted (pencilled) or signed-off flags.
- **Substitution amount** is per turn (as recipe lines are); blank in the picker means the line's.
- **Title order:** the three new flags write "P3 Enos Pils" (spec §6.1); the D47–D56 flags keep their
  "Enos Pils P3".

### For Stop 6

- COVERAGE: the new spec file and the three converted tests; the device's fix buttons are covered by one
  test (`d67-fixes` "the brewhouse device"); the substitute write with a staff code is ExUnit only.
- The full suite now sees the new flags on every batch with a recipe (the `[SEED]` brands' planned
  batches get short and volume flags: 10 + 3 on a reseeded copy). Existing production specs plan on
  `[TEST-TEMP]` brands without recipes and filter flags by batch, so none counted them; watch any test that
  counts all open flags (`chipCount` reads the drawn schedule, so it follows).
- Local QA: the Flags list at 360 px with fix buttons (they wrap); two people on one batch (a substitute
  and a recipe change at once: the recipe change removes the substitution with a History line);
  slow network on Add to an order (two fetches before the Order dialog opens).
- One `socket hang up` from the dev API in a cleanup during the first run (Runs table); not seen again.

---

## Stop 6 part 1 (docs; QA testing locally at the same time)

- **`brewery-board` timing:** the section under the Runs table.
- **`rockcut-ui/tests/COVERAGE.md`:** "D67: Planned need", §15 by scenario with the Playwright and ExUnit tests,
  plus the stop items outside §15.
- **`rockcut-ui/tests/RUNNING.md`:** the setup's `cleanup` names `[TEST-TEMP]` brands with recipes and stock
  locations; D67's full-run times; `@smoke` 44 → 45; the `production`, `ingredients` and `recipes` rows (D67
  specs, the `[SEED]` brands' need flags, Ready to use in `d67-locations`); `pickBrand`. `pnpm typecheck`
  and the setup stages were already there (Stops 0 and 5).
- **`docs/process/three_environment_workflow.md`:** unchanged. No gate step changed in D67: the local gate's
  `tsc --noEmit -p tsconfig.app.json` checks the app (it would have caught Stop 3's errors); only the stop
  checks used the root `pnpm tsc --noEmit`. Swapping the gate line for `pnpm typecheck` is in Follow-Up Items.

## Local QA fixes

The independent local QA pass (2026-12-10, `~/src/rockcut-d67-qa/results/d67_qa_report.md`): fail, 4 must-fix,
3 should-fix, 4 minor. Matt's calls: lead decisions 1 items 6 and 7. Brief: `prompts/d67_builder_brief_qa_fix.md`.

| Gap | Cause | Fix | Test | Commit |
|---|---|---|---|---|
| 5 (must) + item 7: the Move fix doesn't clear the not-ready flag | Stop 3's draw order took "the most on hand first within a lot": the lot's 17 lb Warehouse share was drawn before the 2 lb moved On-site | One order, `Locations.draw_order/5`: a line's lot preference first (any location), then every piece (lot × location) ready to use before any that isn't, then the oldest lot (hops: use order), then the smallest share (ties: position). Used by `Planning.Need` (so the not-ready flag, built from need's draws), `Inventory.allocate/4` (Oldest first; `{:prefer, lot}` for D66) and Record movement's default location (UI `firstDrawLocationId`, label "Ready to use first (…)"). `NeedInput` always loads Ready to use (16 queries, was 14). Incoming movements keep "where most of the lot is" (not a draw) | ExUnit `need_test` "draw order" (QA repro, 50/10, older Warehouse lot passed over, three locations, ties, hops' use order, preference, `draw_order/5`); `need_flags_test` "QA gap 5" (flag clears, need agrees); `d67_locations_test` (allocate: the order and `{:prefer, …}`); vitest `d67LocalQa`; Playwright `d67-locations` RF4 | `c4480d4`, `e162cd6` |
| 3 (must): a pencilled batch's Need preview hides a shortage | Each pencilled entry was worked out against the same stock, so its own earlier lines never reduced what its later lines saw | A pencilled batch (its split tree) draws in its place in the order from the stock the counted batches leave, less its own earlier entries; nothing is kept for anyone else | ExUnit `need_test` "a pencilled batch's preview" (QA's 33 / 25 / 9 lb: Short 1, the same as scheduled; lines short match; two pencilled batches independent); Playwright `d67-planned-need` "QA gap 3" | `c4480d4`, `404ce32` |
| 2 (must): the older Batches list is empty | **Older than D67:** D47 (`cadef89`, 2026-10-21, lead decisions 2) left batches with tanks (schedule batches) out of `list_batches`; every batch is one now. Same code on `develop` and `main` (prod) | `list_batches` lists every batch; `GET /api/batches` sends each one's label (#40, P3, X1, #40.1), shown in Batch # on `/batches` and the Dashboard; Dashboard cards have test ids | ExUnit `d67_qa_batches_list_test` (owner and brewer1: planned, pencilled, completed, counts), `undo_cips_test` updated; Playwright `d67-edit-batch` "gap 2" (owner and brewer1: Dashboard → Active Batches → the batch → Edit) | `cbf1c73` |
| 8 (must): a stale batch-dialog save overwrites | The batch PATCH carried no version | Migration `batches.lock_version` (additive, default 1; committed alone, the lead migrated the dev DB). **Take the version** (409 "Someone changed this batch since you opened it. Its current values are shown; make your change again."; the dialog reads the schedule again): the batch dialog's brand, template, number, volume and recipe saves, the old Edit Batch (`PUT /api/batches/:id`), Set volume (the flag's `fix.lock_version`). **Don't take it but bump it:** drags, moves, check-offs, the substitute fix (every write through `Undo.track/4` bumps the batches it changed), Undo (bumps after it restores; `lock_version` isn't in Undo's rows, so a bump alone never makes an Undo stale), Publish → Move batches. Plan batch makes a batch (version 1) | ExUnit `d67_batch_recipe_test` "QA gap 8" ×2 (QA's two-person repro: 409, 1.1 kept, one History line; the current version saves; Edit Batch 409 and bump; a volume write bumps; a bump alone doesn't stale an Undo; Undo bumps; no change, no bump; a bad version 422), Move batches bumps, `need_flags_test` (the volume fix's version); Playwright `d67-batch-recipe` "QA gap 8" (brewer1 and brewer2) | `2c214fb` (migration), `9a263c1` |
| 1 (should) + item 6: brand change | The Undo was there (D47 `Undo.track`), but the snackbar read "P3 is now P3."; `BatchRecipe.history` skipped turns to or from none | The snackbar says what it took ("P3 is now Brand B: Recipe B 1.0, 2 turns." / "…: no recipe."), its Undo restores brand, recipe, turns and day split together; History writes "Turns 3 → none" / "Turns none → 2" | ExUnit `d67_batch_recipe_test` "QA gap 1" (token, both lines, Undo restores all four, History emptied), `batch_recipe_test` updated; Playwright `d67-batch-recipe` "QA gap 1" | `6fafeab` |
| 10 (should): a batch on a retired recipe | The picker lists in-use recipes only, so the saved version had no option | The batch JSON says `recipe_retired`; `RecipeFields` offers the saved version as the current value only ("Recipe B 1.2 (retired)", with its yield for the turns arithmetic), on the Gantt and the old Edit Batch. `GET /api/recipes/:id` lists `planned_batches`; Retire's question names them ("Used by P7, P8, and X3: they keep this recipe until you change them.") | ExUnit `d67_batch_recipe_test` "QA gap 10"; vitest `d67LocalQa`; Playwright `d67-batch-recipe` "QA gap 10" | `f3cab73` |
| 9 (minor): slow network | Save recipe stayed enabled during the PATCH; History showed its empty text before loading | Save recipe disabled while saving (one PATCH); History "Loading…" until loaded (an error says so) | Playwright `d67-batch-recipe` "QA gap 9" (held PATCH and History routes) | `6fafeab` |
| 4 (minor): Add to an order without a price | Save waited on the price with only "No current price" under it | "No current price: enter a price for this line" (or "Enter a price for this line") until a price is typed. The dialog's start lines move to `purchasing.startLines`. **The empty price on reopening:** not reproduced. By the code and the API (an ExUnit probe: the reopened order's line has the same offer and `price_per_pack` "100"), a second Add to an order on the same offer adds packs to the saved line and keeps its price; an empty box appears only for a **new** line on another offer with no current price (the total then still shows the saved line's $100, as QA saw). The start-line code is D67's (Stop 5), shared with D61's Edit order. **Settled by the Playwright run:** a test whose product kept a [SEED] BSG offer reopened another (earlier) open BSG order: line 0 that order's own line at $100, the new line on another offer empty. So QA's "empty price" was the new line, not a lost price; nothing older to file | vitest `d67LocalQa` (same offer keeps $100; another offer adds an empty line; the helper text); Playwright `d67-fixes` "QA gap 4" | `95a0af2`, `538b714` |
| D68 delete 500s (found in the QA-fix full run; lead: ships with D67) | `recipe_lines.product_id`, `.ingredient_id` and `recipe_salts.ingredient_id` are `ON DELETE RESTRICT` (D68 `9748523`), and `Products.delete/1` and `delete_ingredient/1` didn't check them, so the delete raised `Ecto.ConstraintError` (500; `d67-fixes:194`'s ECONNRESET followed it). Discard draft didn't check `brew_turns.recipe_version_id` either | `Recipes.used_in/2` (the recipes whose lines or salts use a product or ingredient, any version, retired too) and `used_in_sentence/1`: a product refuses with "Used in recipe Enos Pils 1.0: remove it from the recipe first" (several: "Used in recipes A 1.0, B Draft 1, and C 1.0: remove it from the recipes first"), shown in the product page's alert; an ingredient the same, through its `delete_blocked` (the Delete button's reason). Discard draft refuses "Used by #41: change their recipe to discard it". Checked and already sentences: a lot a recipe prefers (D68 A6), Delete version (`used_by`: batches and brew turns), a batch's substitute product (Stop 5). Stock locations have no delete (deactivate only); movements → locations and lots cascade or are refused by `Locations.update/2` | ExUnit `d67_qa_delete_refusals_test` (product: one recipe, then a retired one and a draft; deletes once off them; hop line; salt; preferred lot; draft with a brew turn); Playwright: the `ingredients` project, `d67-planned-need`, `d67-fixes`, `recipes/stop7` (the specs that clean up products) | `73d4019` |
| Selector log | 12 D67 rows unmarked | Marked intentional (rows picked by a data attribute; native selects and inputs in test-id'd fields; the newest note); no app test id needed. `--check` clean | `node scripts/selector-log.mjs --check` | `0c8e6d9` |
| 12 (should; QA recheck 1, 2026-12-15): a stale **Set volume to …** shows no sentence | The 409 was caught and its sentence kept in the flag row's own state, but `flows.write` refreshes the schedule on a 409 first: the flag changes (or, when the other person's change cleared the mismatch, goes), so the row holding the sentence remounted or unmounted and it was lost. The other fix buttons checked: Set volume is the only flag fix that sends the batch's version. Use a substitute and Move the batch take no version (they bump it), Add to an order is `OrderDialog`'s own 409 (D61), a lot's Move is `MoveDialog`'s; Mark OK and Remove sign-off answer no 409 | `FlagErrorContext` (`flagFixContext.ts`): a flag row's refusal (the fix buttons and Mark OK) goes to the dialog around it, the batch dialog's alert (`batch-dialog-error`, the same sentence its own stale saves show) or a new one at the top of the Flags list (`flags-dialog-error`); a row outside both keeps its own | Playwright `d67-batch-recipe` "QA gap 12" (batch dialog: the other person's Turns 2 clears the flag, the stale Set volume to 21 says "Someone changed this batch…", Turns 2 shown, volume kept; Flags list: Turns 1 meanwhile, the stale 21 refused, the row offers 7, then it saves and the sentence goes); seen failing with the fix taken out | `c69fdec` |
| 13 (minor; QA recheck 1): Dashboard → Active Batches and Completed open the same unfiltered list | Both cards linked `/batches`; the list's Status filter was local state with no "active" choice | The filter is in the URL (`/batches?status=active`, `?status=completed`, or any status), with an "active (not completed or dumped)" choice; `lib/batchFilter.ts` is the one rule for the cards' counts and the list (the list now filters all batches in the page, one `['batches']` query shared with the Dashboard); **Show all batches** (and the filter's All) goes back | Vitest `d67LocalQa` "gap 13"; Playwright `d67-edit-batch` "gap 13" (own planned batch under Active, not under Completed, every Completed row completed, Show all lists it again) and "gap 2" (now lands on `?status=active`) | `11e3c5b` |
| Cleanup (QA recheck 1): QA's active `[TEST-TEMP] QA Loc` holding 8 lb of a `[TEST-TEMP]` hop | Not a gap: `cleanup_temp_rows` (setup's first stage) deletes the tagged variety's products and lots (their movements cascade) before it deletes tagged locations no movement names, so the location goes. Checked against the dev DB read-only: lot 12961's 7 movements are its only ones, and nothing restricts the product (no substitutes, batch substitutions or recipe lines). The code comment said a held location stays "deactivated"; it stays as it is (corrected) | No code change | ExUnit `d67_locations_test` "a [TEST-TEMP] location holding only [TEST-TEMP] lots goes with them" (the QA shape: tagged variety, a nameless hop product, 8 lb moved into an active tagged location; a seeded lot elsewhere untouched) | `e5a71d0` |
| 6, 7, 11 | Accepted, not fixed (Matt, 2026-12-10) | Deviations from Spec | — | — |

**Gap 2's change reverses D47 lead decisions 2** ("those pages are on their way out"): the brief asked for the
list to show its batches, and 6285's Edit Batch is reached from it.


## Local gate (2026-12-15)

- **Runs:** full `pnpm e2e` 1,223 passed, 0 failed, 0 flaky, 3 skipped (62.9 min); `mix test` ×3, 3,544 passed;
  `pnpm typecheck` clean; lint the 3 known errors (D70's `react-hooks`); `selector-log --check` up to date. Rows
  in the Runs table.
- **`pnpm exec vite build` failed:** `assets/index-*.js is 2.14 MB, and won't be precached`. The PWA plugin's
  `injectManifest` limit is 2 MiB by default, and over it the build errors. D67's code pushed the main bundle
  (2,141,697 bytes) past it. The UI's Dockerfile runs the same `pnpm exec vite build` (builder stage), so the
  Fly UI deploy would have failed the same way: this blocked DEV.
- **Fix:** `rockcut-ui/vite.config.ts` sets `injectManifest.maximumFileSizeToCacheInBytes` to 3 MiB
  (`3 * 1024 * 1024`). The tablets keep precaching the whole app, as before; no code splitting in D67. After
  it: `pnpm typecheck` clean, `vite build` passes (precache 19 entries, 2,323.69 KiB), `pnpm lint` the 3 known
  errors, and `dist/sw.js` (the plugin's output; `sw.mjs` is its intermediate build) lists
  `assets/index-Do8T6WrW.js` in its precache manifest.

## DEV gate (2026-12-15)

- **Playwright:** `E2E_TARGET=dev pnpm e2e --workers=2` on `b287b87` (API shared-cpu-2x / 2 GB): 1,222 passed,
  0 failed, 2 flaky, 2 skipped, 0 not run, 58.0 min. Flaky: `d63-stop-2:394` (known, DEV load) and
  `d48-fix-cycle-4:29` X2 (new: the second `dragToLane` after a refused drop never showed `gantt-drag-hint`;
  3 of 3 alone on DEV). X2 filed on 5911 and added to `KNOWN_FLAKES` (`timing`). Rows in the Runs table.
- **Read timings:** see "Schedule read timings". DEV is about 3× local on every read; D67's share (≈24%) is the
  same as locally. **Matt accepted the DEV timing** (2026-12-15).
- **DEV QA** (independent agent, `~/src/rockcut-d67-devqa/results/d67_dev_qa_report.md`): **pass with gaps**,
  D1–D10, all 12 personas (D8: 216 checks, UI and API agree), no 500s, no console errors; the diff against the
  D1 snapshot shows only the agent's own `[TEST-TEMP]` rows; settings put back. Staff code: the agent's own
  `[TEST-TEMP] QA Brew Staff` (7339, deactivated after D8), as in local QA.
  - Gap 1 (should-fix): two saves in one batch dialog on a slow network conflict with each other (same
    `lock_version`). **Carried to D66 Stop 0, must-fix (Matt): 6895.**
  - Gap 2 (should-fix): after a stale recipe save (409) the Recipe picker keeps the rejected choice; a second
    Save would overwrite the other person's change. **D66 Stop 0, must-fix: 6896.**
  - Gap 4 (should-fix): Batches Active/Completed is 621 px wide at 360 px; the Status Filter and Show all
    batches (D67, local QA gap 13) are off-screen. **D66 Stop 0, must-fix: 6897.**
  - Gap 3 (minor): the taproom device's typed brewery URLs show the "Not available on a shared device" page
    instead of going Home (no data loaded, API 403). Not placed yet (D66 or backlog: Matt).
  - Gap 5 (minor): Record movement's Location help says "Takes from the location with the most first"; the
    real draw (smallest share first) is right. Not placed yet (D66 or backlog: Matt).
  - Observations: an inactive product a recipe names (the inactive `[SEED]` salts too) still counts in Need,
    flags and To order; Add lot has no location (opening amounts go to Warehouse); 0.001 bbl accepted;
    "1000 lb" without a separator in the substitutes list; To order blank instead of 0. Not tested: the "New
    version available" prompt live, long-press drag on a real phone, a batch moved across a receipt.

---

## Implementation Details

Per stop, with commits: [Stop 0](#stop-0) (6285, read timing, reseed stages, `impact.ts`), [Stop 1](#stop-1-recipe-additions)
(First Wort, version names, delete a version), [Stop 2](#stop-2-a-recipe-on-the-batch) (a recipe on the batch, batch
History, Publish → Move batches, `[SEED]` recipes), [Stop 3](#stop-3-locations) (the editor's product list,
stock locations, Move, Ready to use settings), [Stop 4](#stop-4-planned-need-and-to-order) (`Planning.Need`, the Need
section, To order and Totals), [Stop 5](#stop-5-flags-fix-buttons-and-grain-substitutes) (the three flags, fix
buttons, grain substitutes). Migrations: First Wort and version names (Stop 1), batch recipe and `batch_history`
(Stop 2), stock locations (Stop 3), `product_substitutes` and `batch_substitutions` (Stop 5), and the user-reference
indexes (Stop 0, task 6710). Read timings: "Schedule read timings" above.

---

## Testing

- **ExUnit** 3,522 at Stop 5 (3,320 at D71's end): each stop's "Tests and checks" names the new files.
- **Playwright:** the Runs table. New specs: `production/d67-edit-batch`, `d67-batch-recipe`, `d67-move-batches`,
  `d67-planned-need`, `d67-fixes`; `ingredients/d67-locations`, `d67-planned-need`; `recipes/d67-additions`,
  `d67-product-fetches` (`@smoke`). The full local run at 15:30 was green (1,212 passed).
- **§15 coverage:** `rockcut-ui/tests/COVERAGE.md` "D67: Planned need" maps every scenario to its spec and
  ExUnit test, with the ExUnit-only and not-covered rows and why.
- **Checks:** `pnpm typecheck` (from Stop 5; see "Deviations from Spec"), lint at the 3 known errors, vitest 672.

---

## Deviations from Spec

- Stop 0 item 3 adds a migration (six indexes) besides the stages: the stages alone keep each transaction
  short, but most of the time was one statement.
- Stop 1: the brief's "no column change" for First Wort holds, but the CHECKs needed a table rebuild (above).
  A published version drops a default "Draft n" name (confirmed by Matt, 2026-12-09).
- Stop 2: a second migration (`batch_history`, lead decisions 1 item 3); the spec assumed a batch History
  existed. "Untick over two days" is in Plan only (an existing batch's two-day setting can't change).
- Stop 4: the batch dialog's **Need** is a collapsible section (like History), not a tab: the dialog has no
  tabs. "Totals and Copy (TSV) include the column" is read as the Totals page (Inventory, both views) and its
  Copy, with today's planned need; To order has the column but no Copy (it never had one).

- Stop 5: Move the batch's date is the latest day before the brew day that the stock covers (later never
  frees stock); fix buttons aren't shown on muted or signed-off flags; a substitution's amount is per turn;
  the three new flags write "P3 Enos Pils" (§6.1), the older ones keep "Enos Pils P3".
- **Local QA, accepted (Matt, 2026-12-10):** gap 6, Brewery members see the Locations list read-only: spec
  §11's row gave members "–"; the table is changed to "See the Locations list: view" for members and a
  separate "Change" row (managers and owners), since the names show in Move and Count anyway. Gap 7, the
  brewhouse device has no route to the Locations list: it sees the locations on Ready to use. Gap 11, a
  0.004 lb shortage rounds to none: L16's rounding, by design.
- **Local QA, spec §8.2:** Record movement's default is where the one draw order starts (lead decisions 1
  item 7), not "the most on hand"; the spec line is changed.
- **Local QA gap 2** lists schedule batches on the old Batches page and the Dashboard, reversing D47 lead
  decisions 2.
- **Typecheck (Stops 0–4):** those stops reported "tsc clean" from `pnpm tsc --noEmit`, which checks no file
  (the root `tsconfig.json` has `"files": []` and only references). `tsc -b` had 3 errors from D67: Stop 3's
  `MoveDialog.tsx:73` and `MovementDialog.tsx:168` (`3067ff4`) and Stop 4's `gantt.test.ts:91` (the
  `SchedBatch` fixture without the recipe fields). Fixed in Stop 5's follow-up: Move's `to` typed `number |
  ''` with `toOptions.at(0)`, the Movement Location `Select<number | ''>`, the fixture's recipe fields. Both
  `=== ''` checks did run at runtime (`undefined ?? ''` and MUI's `''`); TypeScript only typed the empty case
  out. The check is now `pnpm typecheck` (`tests/RUNNING.md`).
---

## Follow-Up Items

- **6711:** the `ingredients` stage at 4 workers (backlog, lead decisions 1 item 4). It is the longest stage
  (24.7 min at 15:30, one worker).
- **6712:** the Brew Log's three sequential requests; Scale saving line by line (backlog, same item).
- **Code splitting the main bundle (backlog):** `assets/index-*.js` is 2.14 MB (2,141,697 bytes) after D67, past
  the PWA plugin's 2 MiB precache default; the local gate raised `maximumFileSizeToCacheInBytes` to 3 MiB so the
  build passes. Every route is in one bundle, so every device downloads and precaches the whole app; route-level
  `lazy()` imports (recipes, ingredients, production) would shrink it. At about 1 MB more (3 MiB is 3,145,728 bytes) the limit fails
  the build again; D66 and D69 add to it.
- **D68 bug, found in the QA-fix full run (fixed in the QA fixes, lead 2026-12-11; see "Local QA fixes"):** `DELETE /api/ingredient_products/:id`
  on a product a recipe line uses raises `Ecto.ConstraintError` (`recipe_lines.product_id` is `ON DELETE
  RESTRICT`, D68 `9748523`; `Products.delete/1` checks offers, lots and contract lines only) and answers 500.
  On `develop`, not on prod. Every spec that retires its recipes and then runs `cleanupIngredients` hits it
  (the helper then deactivates the product); after the 500 the dev server closes the connection, and when
  Playwright reuses that socket the next request gets ECONNRESET (`d67-fixes:194` at 01:01; Stop 5's "socket
  hang up" likely the same). Fix: a 422 sentence ("Used in a recipe") like the other in-use checks.
- **Brand picks by plain click** in `batches:35`, `d49-pencilled:48`, `d48-fix-cycle-3:97`,
  `d50-brewhouse-device:133`, `pre-brew:95` can miss as the Brand menu grows between reseeds (as
  `d48:181` did); `pickBrand` in `production/schedule.ts` is the shared fix.
- **Need's queries 14 → 16** (QA gap 5: `NeedInput` always reads Ready to use for the draw order; the
  `need_input_test` bound is 16). The schedule read's budget is re-measured at the DEV gate (lead).
- **Budget watch** (Stops 4, 5): planned need grows with planned batches × lines (about 6 ms at 22 batches on
  the heavier copy); headroom on copy B is 0.5 ms first. If D66 or D69 add to the schedule read, the next step
  is `Locations.readiness/0` in one query. DEV numbers for the read, the board reads and the reseed stages are
  the lead's (blank rows above).
- **`brewery-board` timing:** the three measurements in "`brewery-board` timing" (restart and rerun,
  `board_read`, one worker against four). Not D67's code by the record; the lead decides with Matt.
- **The selector log** (12 unmarked D67 rows): marked in the local QA fixes (`0c8e6d9`).
- **`pickBrand`** lives in `production/d67-batch-recipe.spec.ts`; move it to a shared helper when a second spec
  picks a brand (`tests/RUNNING.md`, "Writing a test for a copying project").
- **Old briefs name `pnpm tsc --noEmit`:** `prompts/d67_builder_brief_stop0.md` through `_stop5.md`, and the
  Stops 0–4 "Checks" lines here. That command checks no file; the check is `pnpm typecheck`. Left as written
  (they are the record); `pnpm typecheck` from here on (`tests/RUNNING.md`). `three_environment_workflow.md`'s local gate runs
  `tsc --noEmit -p tsconfig.app.json` and the e2e config, which would have caught Stop 3's errors; swapping it
  for `pnpm typecheck` (adds `tsconfig.node.json`) is the lead's call.
- **`[TEST-TEMP]` brands with recipes** stay until the next setup (a brand with a recipe can't be deleted), so
  the Brand menu grows between reseeds, on DEV too. `pickBrand` handles it; a delete path for test brands would
  remove the cause.
- **Carried from earlier D67 records:** the Stop 5 "For Stop 6" local QA items (Flags list at 360 px with fix
  buttons; a substitute and a recipe change at once; slow network on Add to an order); watch any test that
  counts all open flags (the `[SEED]` brands now carry need flags).
- **D66 carry-ins** (CLAUDE.md, Stop 0): task 6507, D63's, D70's lint errors and maker search, D68's, and
  D67's DEV QA gaps 1, 2 and 4 (6895, 6896, 6897, must-fix; D66 QA rechecks gap 1 on a slow network on the
  brewhouse device).
- **DEV QA gaps 3 and 5** (minor) and the observations: see "DEV gate"; placement is Matt's.
- **X2's real fix** (5911): wait for the Gantt to settle before the second drag; with the test sweep after D66.

---

## Notes

_Stub._
