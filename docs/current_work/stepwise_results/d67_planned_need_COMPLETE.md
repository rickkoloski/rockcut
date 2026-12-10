# D67: Planned Need — Complete

**Spec:** `docs/current_work/specs/d67_planned_need_spec.md`
**Plan:** `docs/current_work/planning/d67_planned_need_plan.md`
**Completed:** in progress (Stops 0, 1 and 2 done 2026-12-09)

**Fallback point:** tag `pre-d67-2026-12-09` → `c89ad642a9e186f25030638bb5e87a094c0a84b7`.
**DEV snapshot:** _(added before the first DEV deploy)_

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
| DEV | first | total | | | _(lead)_ |
| DEV | changed | total | | | _(lead)_ |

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
| DEV | board reads | | | | _(lead)_ |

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
  "Where most of the lot is (…)" in).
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
  location first within a lot), and `allocate/4` takes a `location_id` to restrict. Ready to use is
  `Locations.readiness/0` (`types: [%{key, lead_days, available}]`; a type with no row for a location is
  unavailable). The type key of a product: its Catalog key, except Other Consumables' children
  (`water_salts`, `process_aids`) by child name.
- `[TEST-TEMP]` locations accumulate until the next setup (deactivated by the spec).

---

## Implementation Details

_Stub: filled per stop._

---

## Testing

_Stub._

---

## Deviations from Spec

- Stop 0 item 3 adds a migration (six indexes) besides the stages: the stages alone keep each transaction
  short, but most of the time was one statement.
- Stop 1: the brief's "no column change" for First Wort holds, but the CHECKs needed a table rebuild (above).
  A published version drops a default "Draft n" name (confirmed by Matt, 2026-12-09).
- Stop 2: a second migration (`batch_history`, lead decisions 1 item 3); the spec assumed a batch History
  existed. "Untick over two days" is in Plan only (an existing batch's two-day setting can't change).

---

## Follow-Up Items

_Stub._

---

## Notes

_Stub._
