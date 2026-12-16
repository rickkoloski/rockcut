# D66: Brew Day — Plan

2026-12-15 · lead. **Spec:** `specs/d66_brew_day_spec.md` (approved by Matt 2026-12-15; L1–L20 reviewed, L9,
L10 and L16 changed). **Branch:** `d66-brew-day`, from `develop` @ `e6c6afe`. The builder works in
`~/src/rockcut`. Never push, merge or check out; the lead lands each stop.

**Local-only references (git-excluded, never commit, never paste recipe data into briefs or commits):**
`docs/current_work/reference/d68_recipes_import.json`, `Recipes Current.xlsx` (its Brew Log tab is the
reading list's source). Tests use made-up `[SEED]` / `[TEST-TEMP]` recipes, lots and brinks only.

## Where things are (as of `e6c6afe`)

- **Batches:** `brewing/batch.ex` (statuses `planned brewing fermenting conditioning completed dumped`;
  `recipe_version_id`, `turns`, `day_one_turns`, `lock_version` from D67); `production/batches.ex`
  (`with_renumbering/1` ~124, `next_batch_number/0` ~158), `batch_recipe.ex` (D67: `turns_by_day/3`, history),
  `batch_substitution.ex` / `substitutions.ex` (D67 per-batch substitutes), `batch_history.ex`, `undo.ex`.
- **Brew-day step check-off:** `production/steps.ex` (~649–760): `numbering?` gives the batch its number
  and sets `fermenting` on the `brew` behavior's check-off; `record_yeast!` for `yeast_harvest`. UI:
  `pages/production/Gantt/StepDialog.tsx`, `flows.tsx`; the board's linked tasks `pages/tasks/TaskBoard.tsx`;
  the device uses the same Gantt (D50).
- **Old brewing tables and UI:** `brewing/brew_turn.ex` (date, actual OG / volume / efficiency, notes,
  `recipe_version_id` kept by D68 for D66), `brewing/batch_log_entry.ex` (`timestamp`, `event_type`, gravity,
  temp, pH); routes `resources "/brew_turns"`, `"/batch_log_entries"` (router ~303); UI
  `pages/batches/BatchDetail.tsx`, `BrewTurnDialog.tsx`, `BatchLogEntryDialog.tsx`, `BatchFormDialog.tsx`,
  `BatchYeastSection.tsx`, `BatchesList.tsx`. Prod: 0 turns, 0 log entries (checked 2026-12-15).
- **Recipes (D68):** `recipes/line.ex` (sections, `@uses`, `day`, `preferred_lot_id`, `bittering`, `auto`),
  `salt.ex` (mash / lauter / kettle oz), `step.ex` (mash steps + kept boil / whirlpool / hop_stand),
  `calc.ex` (pure; `plato/1`, `sg/1`, `plato_of/2`, `hop_line_ibu/7`, `abv/2`), `calc_input.ex`,
  `brew_log.ex` (the sheet's rows: `time/2`, `reading/3`, ~223–280), `recipes.ex` (`publish/4` ~507 and
  Move batches). UI `pages/recipes/RecipeEditorPage.tsx`, `BrewLogPage.tsx` (+ `lib/brewLogFit`).
- **Planned need (D67):** `planning/need.ex` (`counts/4` ~189, the L5 interim rule D66 replaces;
  `batch_entries/4` per turn by day), `need_input.ex` (fixed queries), the Gantt's `BatchNeedSection.tsx`.
- **Stock:** `ingredients/inventory.ex` (`allocate/4` ~210, `create_movement/3` ~334, `pitch/3` ~405,
  `count/3` ~517), `locations.ex` (`draw_order/5` ~337), `use_order.ex`, `movement.ex` (kinds incl. `used`,
  `moved`; `batch_id`, `location_id`, `entered_by_id`).
- **Yeast (D64):** `yeast/harvests.ex` (`harvest/2` ~118, `pitch/3` ~274, `before_harvest/3`, `covering/2`,
  `remove_entry/2`, `default_brink_id/1`), `entry.ex` (kinds `harvested pitched dumped adjusted`),
  `counts.ex`, `generations.ex`, `lot_pitches.ex` (the un-pitch count rule); UI `HarvestDialog.tsx`,
  `components/RemovePitchDialog.tsx`, the Yeast pages.
- **Staff codes:** `StaffCodeActing` (code in the body on each write), UI `lib/acting.ts`
  (`ACTING_IDLE_MS` 5 min, `touchActing`). Device allowlist `authz/device.ex` (`:production` read/write,
  `:ingredients` read, `:recipes` read for a Brewery home).
- **Route suites that fail the build when a route is missing:** `authz_parity/`,
  `device_route_matrix_test.exs`, the `wrong_type_ids` sweep, `missing_parent_sweep_test.exs`, `param_ids.ex`.
- **Tests:** `rockcut-ui/tests/impact.ts` (couplings, `KNOWN_FLAKES`, `SHARED_STATE`, `COPYING_PROJECTS`);
  `production/d67-batch-recipe.spec.ts` holds `pickBrand`. `pnpm typecheck` only.

## Shape

### One copy model: the batch's lines, per-turn overrides, per-turn recipes
- New tables (Stop 1): `batch_recipe_lines` (batch, **recipe_version_id** it was copied from, source line,
  the line's fields, `skipped`, `added_on_brew_day`, position), `batch_recipe_salts`, `batch_recipe_steps`,
  and `batch_turn_overrides` (batch line, turn number, the overridden fields). A **copy set** = the lines of
  one batch for one version; a batch has the set for its own version and one per other version a turn picks
  (spec §4.1a).
- `Production.BatchCopy` (new): `ensure_copy!/2` (copy a version into the batch, applying D67
  substitutions; idempotent), `lines_for_turn/2` (the set for the turn's version with that turn's
  overrides applied: the one function every reader uses), `change_line/4` (scope `:turn | :remaining |
  :batch`), `make_draft/3`. Writes in `BEGIN IMMEDIATE` with the batch's `lock_version`.
- **Readers switch to `lines_for_turn/2`:** `Planning.NeedInput` (per turn, not batch × turns), the
  Brew Log from a batch turn, the turn screen, the batch page. A batch with no copy keeps D67's path
  (version lines × turns) so planned batches cost nothing extra.
- **Publish → Move batches** (`recipes.ex`): list batches whose **unstarted turns without their own pick**
  follow the recipe and that have **no copy set** for it; moving updates `batches.recipe_version_id` only.

### Turns and check-offs
- Rebuild `brew_turns` (Stop 2; prod has no rows, DEV reseeds): batch, number, `recipe_version_id` (nil =
  the batch's), status `not_started | in_progress | finished`, brew_date, started_at/by, finished_at/by,
  holder user id, knockout_volume_bbl, notes, `lock_version`. Rows are created for every turn when the
  batch's `turns` is set (and kept in step when turns changes, refusing to drop a started turn).
- `brew_turn_checks` (turn, batch line or version line, amount, unit, by, device, at; `source_needed`
  amount); `inventory_movements.brew_turn_check_id` (nullable). A check = one transaction: allocate through
  `Locations.draw_order/5` from the hop use list or oldest grain lot (or the brewer's lots), write `used`
  movements with batch, location, check id; any shortfall recorded on the check as Source needed.
  Un-check / correction = delete that check's movements and rewrite (refused by the `LotPitches` count
  rule; the sentence names the count).
- `Production.BrewDay` (new context): `start_turn/3` (turn 1 assigns the number via
  `Batches.with_renumbering` + `next_batch_number`, status `brewing`), `check/3`, `uncheck/2`,
  `correct/3`, `finish_turn/2`, `hand_over/3`, `no_record!/2`. `steps.ex`'s brew check-off: when turn 1
  set the number, it doesn't assign one again (L15); with no started turn, the client must send
  `no_brew_record: true` (else 422 `needs_no_record_approval`), which is stored on the step with who/when.
- `turn_events` (turn, kind, payload, by, device, at): the History for corrections, hand-overs and reading
  changes; the batch log timeline reads it with `batch_log_entries`.
- Need's `counts/4`: a brew-day entry for a turn is not counted when its check exists (amount drawn is gone
  from stock already); a batch with an approved No brew record counts no brew-day entries (L4). The rest of
  L5's interim rule (dry hop / fermenter) stays for D69.

### Readings, gravity, IBU
- `brew_turn_readings` (turn, key, value as SG / °F / bbl / pH / time, at, by, device); keys from one list
  in `Recipes.BrewLog` (the sheet's rows plus the spec's additions: `flame_out_gravity`, `post_boil_ph`,
  `knockout_volume`, kettle-salt timing), so the screen, the sheet and validation share it. Kettle fill keys
  `fill_<bbl>_{grant_ph, grant_gravity, kettle_ph, kettle_gravity}`.
- **°P / SG:** stored as SG; `Brewing.Ranges` unchanged; the UI field (`GravityField`, new, shared with the
  batch page) shows °P with SG beside it, toggles per person (`board_settings`), converts with the same cubic
  (expose `Recipes.Calc.plato/1`, `sg/1` to the client as `lib/gravity.ts`, ExUnit + vitest on the same
  table).
- `Recipes.Ledger` (pure, new): turn → expected volume and extract at each point from the checked lines'
  lots (extract, moisture), overridden by readings; batch → blend of finished turns by extract and knockout
  volume (L13). `Recipes.Calc` stays the recipe calculator; the ledger calls it for the parts it shares.
- **IBU per lot:** `hop_line_ibu/7` with the drawn lots' weighted alpha; the turn total and batch average.
  **Swap suggestions** in a pure `Recipes.HopSwap` (input: turn lines with state, target, tolerance, the
  batch average; output: the suggestion set of decision 19), ExUnit per branch; the UI shows and applies
  only what the brewer picks.
- **Sugar calculator:** pure function in the ledger (target OG − expected > 0.5 °P → lb of the chosen
  product to close it, rounded to 0.5 lb).

### Yeast
- `brew_turn_pitches` (turn, strain / product ids, lb or count, source `brink | lot | none`, harvest entry
  id or movement id, note). `brink` → `Harvests.pitch/3` with batch and turn; `lot` → `Inventory.pitch/3`;
  `none` → Yeast source needed. **Link a source** later writes the draw dated the pitch day through the same
  functions (their backdating checks apply).
- Pitch size: `Recipes.Ledger.pitch_needed/2` = Σ over turns (target OG of the turn's recipe × its planned
  or recorded volume) at the pitch rate, less pitched; ÷ the brink's latest count on or before the day ×
  slurry density.
- **Add yeast by hand:** `Harvests.add/2` (new) creating a record in a brink with a source (`yeast_harvests`
  gets `source_kind`, `source_batch_id`, `source_name`, `source_lot_id`); backdating per spec decision 24(b)
  in one function with ExUnit per branch (before an existing record → close the day before the next;
  inside a span with no later entries → "dumped and replaced" question; with later entries → refusal naming
  the entry). Purchased → optional `used` movement on the lot.

### Device and staff code holding
- `Authz` gains `{:brew_turn, _}` and `:batch_page` decisions; `Authz.Device` allows them for a Brewery-home
  device with a staff code on every write (`StaffCodeActing` unchanged).
- UI: `lib/acting.ts` gets an `idleMs` per session; the turn screen holds its session with 30 minutes
  (L7), in memory only; Hand over replaces it; a "Not <name>? Enter your code" action-level override uses a
  one-shot session.

### Turn screen, batch page, Brew Log
- `pages/batches/turn/TurnPage.tsx` (route `/batches/:id/turns/:n`, lazy) with section components in Brew
  Log order; one `useTurn(batchId, n)` read (turn + lines for the turn + readings + checks + pitches + IBU
  and ledger results) and per-action mutations with **per-line save state** (Saving / Saved / Not saved +
  Retry), `useBlocker` on leave when any is Not saved, phone Back via `useBackCloses`.
- `BatchDetail.tsx` rebuilt as sections (Summary, Recipe, Turns, Yeast, Log, Need); the batch's recipe
  editor reuses `RecipeEditorPage`'s sections over the batch copy API (a `source` prop: version or batch).
- `GET /api/brew_log?version_id|batch_id&turn` (6712.1, one read); the sheet fills blanks from the turn's
  readings and checks. Recipe Scale → `POST /api/recipe_versions/:id/scale` (6712.2, one write).

## Stops

0. **Carry-ins** (spec §3): 6507, 6895, 6896, 6897, 6898, 6899, D70 lint (fix where the dialog stays;
   otherwise Stop 5 removes it), maker search, 4986, 5203, 4084 / 4989 batch halves, Edit Batch number,
   D63 Back + 6302, 6303, 5910, 3856; **code splitting** (before/after bundle sizes); **6711** (before/after
   full-run time); `pickBrand` helper; `[TEST-TEMP]` brand delete path; `impact.ts` couplings. No new D66
   tables. Full local Playwright at the end (shared code: lazy routes).
1. **The batch's own recipe** (§4, §4.1a): copy tables, `BatchCopy`, the batch recipe editor, per-turn
   overrides and per-turn versions, Make a draft, Publish → Move batches rules, `NeedInput` per turn, 6503.
2. **Turns and check-offs** (§5.1–5.3, §6): `brew_turns` rebuild, `BrewDay`, checks and movements,
   un-check, corrections and `turn_events`, start / finish / numbering, No brew record on the step, the turn
   screen shell with grist / salts / hops / sugars / aids / spices, holding and hand-over, device
   allowlist, Need `counts/4`. Full local Playwright.
3. **Readings, gravity, IBU** (§5.4–5.7, §8): readings, `GravityField` and °P, `Ledger`, IBU per lot,
   `HopSwap`, the sugar calculator.
4. **Yeast** (§7): pitches, Yeast source needed and Link a source, Add yeast with backdating, the flag on
   the batch and the bar.
5. **Batch page and Brew Log** (§9, §10): the rebuilt page and log timeline, old dialogs and routes removed
   (their specs replaced), the filled Brew Log, 6712. Full local Playwright.
6. **COVERAGE, then the gate:** full local gate → local QA (360 px; slow network **on the brewhouse device**
   incl. 6895's recheck; two people on one turn incl. 6896's recheck; every screen by tapping through;
   destructive steps by exact id on own `[TEST-TEMP]` rows; its own `[TEST-TEMP] QA Brew Staff` user for
   codes, deactivated by id after) → DEV (scale up, reseed, `pnpm e2e --workers=2`, DEV QA).

Each stop ends with a report to the lead and gets its own brief; clear the builder between stops (memory:
clearing ≈ 50k once). `--changed` between full runs.

## Risks

| Risk | Guard |
|---|---|
| Two line sources (version lines vs batch copy) drift | Every reader goes through `BatchCopy.lines_for_turn/2`; ExUnit asserts the Brew Log, Need and the turn screen list the same lines for each turn |
| A check-off's movements and the check disagree (partial write) | One `BEGIN IMMEDIATE` transaction per check / un-check / correction; ExUnit kills mid-way via a forced rollback and asserts no movement left |
| Un-check doubles stock after a count | `LotPitches` count rule reused; ExUnit for count-before and count-after |
| Schedule read grows (copies + checks in Need) | No copy → D67 path; `NeedInput` adds two grouped queries (copies, checks), never per batch; re-measure against D67's DEV numbers; `Locations.readiness/0` in one query if it grows |
| Bundle passes 3 MiB mid-deliverable | Code splitting in Stop 0; each stop's report lists the main bundle size |
| Staff code kept too long on a shared device | In memory only, 30-minute idle, cleared on Finish / Hand over / leaving the screen; Playwright for idle expiry with a short test idle |
| Slow network double-writes a check | Each check carries a client id (idempotency key) the server dedups per turn; ExUnit + a throttled Playwright test |
| Per-turn versions confuse D67's Move batches | ExUnit for each case in spec §4.1a; Publish lists only following turns |
| Backdating rules misfire | Pure function + ExUnit per branch of decision 24(b) before any UI |
| Real recipe data in git or a brief | Fixtures made up; lead checks `git diff` for workbook names before each landing |
| 4-worker runs collide on stock and brinks | Per-worker `[TEST-TEMP]` products, lots and brinks; shared seeds in `SHARED_STATE` |
| A run crossing midnight | Don't start a full run between 23:00 and midnight Denver (after midnight is fine) |

## Release
D66 ships with D67 and D68 (spec decision, D67 §18). The train's release plan carries: the pre-release
snapshot; read-only checks (no brew turns or log entries; recipe tables empty); D67's recipe import and
`Release.attach_recipes(dry_run: false)`; Matt's checks (a planned batch's Need, To order, and the turn screen
opening on the Brewery device; any prod write test is decided with Matt at release). Rollback = the snapshot, then the previous
images.
