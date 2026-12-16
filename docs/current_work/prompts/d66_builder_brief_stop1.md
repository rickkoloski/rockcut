# D66 builder brief: Stop 1 (the batch's own recipe, a recipe per turn)

2026-12-15 · lead → builder.

## Read first

- **Spec (approved):** `docs/current_work/specs/d66_brew_day_spec.md`: §2 decisions 2–5a, **§4 (4.1, 4.1a,
  4.2, 4.3)**, §11 (the "Change the batch's own recipe" and "Make a draft" rows), §15 "The batch's own
  recipe", §17 L5, L14 and L16. Skim the rest; **this brief covers Stop 1 only**.
- **Plan:** `docs/current_work/planning/d66_brew_day_plan.md`: "Where things are", "Shape" → "One copy
  model" and the first two bullets of "Turns and check-offs", "Stops" (Stop 1), "Risks".
- **Record so far:** `docs/current_work/stepwise_results/d66_brew_day_COMPLETE.md` (Stop 0).

Stop after Stop 1 and report. Stop 2 comes as its own brief.

## Where and how

Same rules as Stop 0's brief ("Where and how" in `d66_builder_brief_stop0.md`): branch `d66-brew-day`,
small commits with paths by name and the trailer, no push / merge / rebase / stash / branch switching, the
lead owns the servers (ask for an API restart, a dev-DB migration, or a reseed), no `fly`, `mix format` on
your files only, never recipe data in git or chat, no tokens printed, no disk-wide `find`, `pnpm typecheck`
only, Oxford comma. **No full-suite Playwright runs**: run the specs you add or change; the lead runs the
full suite after Stop 2.

## Lead decisions for this stop

1. **`brew_turns` is rebuilt in Stop 1, not Stop 2.** The per-turn recipe pick needs one row per turn.
   Do the plan's table now: batch, number, `recipe_version_id` (nil = the batch's), status
   `not_started | in_progress | finished` (all `not_started` this stop), brew_date, started_at/by,
   finished_at/by, holder user id, knockout_volume_bbl, notes, `lock_version`. Prod has 0 rows; DEV
   reseeds. **Keep the old dialog's columns** (actual OG, volume, efficiency) for now so
   `BrewTurnDialog` still works; Stop 5 drops them with the dialog. Rows are created for every turn when a
   batch's `turns` is set and kept in step when it changes. Refuse to drop a turn that has started (no turn
   can start yet, but write and test the rule).
2. **Make a draft** uses planned lines this stop (the turn's copy with its overrides). Stop 2 switches it to
   used lines where checked. Leave a one-line `# Stop 2:` note where that happens.
3. **The turn screen's Change dialog is Stop 2.** This stop builds `BatchCopy.change_line/4` with all three
   scopes (`:turn`, `:remaining`, `:batch`), tested in ExUnit; the UI this stop is the batch recipe editor
   (batch scope) and the Turns list pick.
4. **Batch page:** add what this stop needs to the current `BatchDetail.tsx` (the Recipe entry, the "Own
   recipe · from …" label, "Mixed recipes", a Turns list with each unstarted turn's Recipe pick, the
   Make a draft menu item). Stop 5 rebuilds the page; keep these as section components it can reuse.

## Do

### A. Data and the copy model

1. **Migrations:** `batch_recipe_lines` (batch, `recipe_version_id` it was copied from, source line id, the
   line's fields, `skipped`, `added_on_brew_day`, position), `batch_recipe_salts`, `batch_recipe_steps`,
   `batch_turn_overrides` (batch line, turn number, overridden fields), and the `brew_turns` rebuild
   (decision 1). Indexes for the reads below. Say in the report which migrations the lead must run on the
   dev DB.
2. **`Production.BatchCopy`:** `ensure_copy!/2` (copy a version into the batch with D67's substitutions
   applied; idempotent; one copy set per batch per version), `lines_for_turn/2` (the set for the turn's
   version with that turn's overrides: **the one reader**), `change_line/4` (scopes `:turn`, `:remaining`
   = remaining turns **on the same recipe and version**, `:batch`), skip, split and replace, and
   `make_draft/3` (decision 2 above; scaled to the recipe's target yield; opens as a draft). Writes in
   `BEGIN IMMEDIATE` with the batch's `lock_version`. A batch with no copy keeps D67's path.
3. **When the copy is made** (L5): at the first line change on the batch. (Turn 1's start is Stop 2: leave
   the call site ready.)
4. **Per-turn recipe** (§4.1a): set and clear a turn's `recipe_version_id` while the turn has no check-off
   (none can have one yet; write the rule against `status`/checks so Stop 2 only adds checks). A turn on
   another version gets its own copy set when it is first changed or needs one.
5. **Batch recipe change** on the batch dialog: when the batch has its own copy, ask "Replace this batch's
   own recipe? Its changes are lost." (API: refuse without a `replace_copy: true`, 422 with a code the
   dialog reads). Only unstarted turns without their own pick follow (L16).
6. **Publish → Move batches** (`recipes.ex`): list a batch when any unstarted turn follows the published
   recipe and the batch has **no copy set for it**; moving updates `batches.recipe_version_id` only, so
   turns with their own pick stay. ExUnit for each §4.1a case.
7. **Planned need:** `Planning.NeedInput` reads per turn through `lines_for_turn/2` (copy or version), in
   D67's order and two-day split. No per-batch queries: at most two grouped queries for copies and
   overrides. Report the schedule read's query count before and after on the seeded data.

### B. UI

8. **Batch recipe editor:** batch page → **Recipe** opens the batch copy in `RecipeEditorPage`'s layout
   (reuse its sections with a `source` prop: version or batch), titled with the batch; Save writes the copy
   only. Skip, split, and replace are reachable there.
9. **6503:** the recipe editor's "Not saved" warning on reload, close, and in-app navigation, on recipes
   and on the batch editor (`useBlocker` + `beforeunload`).
10. **Batch page bits** (decision 4): "Own recipe · from <recipe> <version>"; "Mixed recipes" with each
    turn's recipe; Turns list with a Recipe pick per unstarted turn (the brand's recipes in use first with
    their versions, then **Other recipes…**); **Make a draft recipe from this batch** (pick a turn, default
    the last; opens the new draft in the editor). Permissions per §11: the device gets none of these this
    stop.
11. **Batch dialog** (Gantt and Batches): the replace question from item 5.

### C. Carry-ins from Stop 0

12. **[SEED] recipe cleanup** (your Stop 0 LEAD 2): limit setup's "[SEED]…" recipe delete to the seeded
    brands. A real brand's recipe copied from a `[SEED]` recipe stays. ExUnit for both.
13. **The unsettled run:** the combined `d67-edit-batch` + `batches` failure (3 tests, early). If you see it
    again while running your specs, find the cause; if not, leave it noted in the record.
13a. **`d66-deleted-batch.spec.ts:66`** (phone, 6302) failed in the lead's 4-worker `production` run after
    the reseed (`e2e-results/20261215-202128/`, trace there): at line 78, the second Back found no
    `batch-not-found` heading within 5 s. It passes 3 of 3 alone. Read the trace and decide whether the app
    races (the deleted mark or the 404 arriving late under load) or the test needs to wait on something.
    Fix the app if it races. Then run it `--repeat-each=5` at 4 workers alongside the production specs.
13b. **Kept no-tank batches** pile up in the Unassigned lane between reseeds (about 3 per `ingredients`
    run; Stop 0's fix commit `77a93d5`). Note it in the record. If the specs that pitch purchased yeast can
    delete their own batch by exact id once the pitch is checked, do that; otherwise leave a note for the
    DEV gate (reseed before the run).

### D. Authz, routes, and tests

14. `Authz` rows for the new actions (batch copy read and write, turn recipe pick, make draft), parity rows,
    and the route suites that fail on a missing route (`authz_parity/`, `device_route_matrix_test.exs`,
    `wrong_type_ids`, `missing_parent_sweep_test.exs`, `param_ids.ex`). Brewery-home device: read only.
15. **ExUnit:** `BatchCopy` (copy idempotent, substitutions applied, each scope, skip/split/replace,
    per-turn sets, make draft scaling), the drift guard from the plan's Risks (Need and the batch page list
    the same lines per turn as `lines_for_turn/2`), the Publish cases, the replace refusal, turn rows kept
    in step, `lock_version` conflicts.
16. **Playwright:** `tests/regression/production/d66-*.spec.ts` for the §15 "batch's own recipe"
    scenarios (made-up `[TEST-TEMP]` recipes and brands only, per-worker data so they copy at 4 workers),
    6503, and the replace question. Update `impact.ts` if a new coupling shows up.

### E. Record

17. Add Stop 1 to the COMPLETE record: what changed, Runs rows, the Bundle row (main chunk, precache), and
    the Need query counts.

## Checks

- `mix test` for touched files, then the full `mix test` once (Stop 0 ended at 3,558).
- `mix compile --warnings-as-errors`; `pnpm typecheck`, `pnpm exec vite build`, `pnpm lint` (2 known
  errors), `vitest`.
- Your new or changed Playwright specs: twice, green, at `--workers=4` where their project copies.

## Report

Commits; counts; the migrations to run; the Need query counts; the bundle row; per item one line; anything
Stop 2 should know. Questions for me as `LEAD:`. Keep it short.
