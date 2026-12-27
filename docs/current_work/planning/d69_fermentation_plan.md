# D69: Fermentation — Plan

2026-12-24 · lead. **Spec:** `specs/d69_fermentation_spec.md` (approved by Matt 2026-12-24; decisions 1–42, L1–L20,
L14 as amended by decision 41). **Record of scoping:** `planning/d69_fermentation_scoping_notes.md`. **Branch:**
`d69-fermentation`, from `develop` @ `384aa71d`. The builder works in `~/src/rockcut`. Never push, merge or check
out; the lead lands each stop.

**Mock** (read-only reference; open in a browser; never copy its sample data into seeds):
`docs/current_work/reference/d69_fermentation_screen_mock.html` (local only, git-excluded). Views: Desktop 1440,
Brewhouse tablet 800 × 1154, Phone 360, Dialogs 1–11, Task board, Batch page. Two things in the mock are
**superseded by the spec**: Dialogs panel 2 (Gravity check) has no FG check beside it (decision 41), and the Log
stage has no + Add note (decision 42).

## Where things are (as of `384aa71d`)

- **Turn screen (D72's blocks to reuse):** `rockcut-ui/src/pages/batches/turn/`: `TurnScreen.tsx` (1,034; data,
  refresh, layout pick), `TurnHeader.tsx`, `TargetsTable.tsx` + `targetsText.ts`, `stages.ts` (pure, Vitest),
  `TurnLines.tsx` (the line row and ⋮ menu), `TurnLog.tsx`, `Readings.tsx`, `TurnPitch.tsx`, `CodeDialog.tsx`,
  `CorrectDialog.tsx`, `ChangeDialog.tsx`, `livePins.ts`, `touchTheme.ts`, `lineText.ts` (`hopDetail`: Stop 0
  option B), `BitteringPrompt.tsx` (Stop 0 gap 13). Shared Stage / live refresh hooks as D72 Stop 1 placed them
  (the builder finds them from `TurnScreen.tsx`'s imports).
- **Staff codes:** `rockcut-ui/src/lib/acting.ts` (`ACTING_IDLE_MS` 5 min; the turn screen passes 30 min),
  `hooks/useActing.ts`, `components/ActingCode.tsx`, `lib/codedApi.ts`. Server: `StaffCodeActing` on each write.
- **Brew-day API:** `rockcut_api/lib/rockcut_api/production/brew_day.ex` (2,882; `group/1` ~124: `hop_dry` and
  `fermenter` → `:later`), `batch_copy.ex` (the one reader `lines_for_turn/2` ~122; copy sets per version, turn
  overrides; `ensure_copy!/2` at turn 1's start; writes refused on a split part, ~1379), `brew_turn_check.ex`,
  `brew_turn_pitch.ex` (belongs to a turn), `turn_pitches.ex` (1,094), `turn_calc.ex`, `turn_sentences.ex`
  (674), `turn_event.ex` (turn only; no batch id), `turn_presence.ex`.
- **Stock movements:** `ingredients/movement.ex` (`brew_turn_check_id`, `brew_turn_pitch_id` ~62–84).
- **Planned need:** `planning/need.ex` (699; `@later_uses` ~129, the L5 interim rule ~190, `kind/1` ~403).
  **Flags:** `production/flags.ex` (848; `ingredient_short` ~552, `not_ready_to_use` ~621).
- **Steps:** `production/step_type.ex` (`@behaviors` ~11; `has_result` cast ~35), `production/steps.ex` (1,769;
  `complete/4` ~657 with `complete_fields` ~611 and `:result_required` ~630, `uncomplete/2` ~843,
  `change_result/3` ~1042, `has_result?/1` ~1200, `retest_allowed?/1` ~1208, `pre_brew_kind?/1` ~393,
  `move/3` ~573), `batch_changes.ex` (`add_step/2` ~61; `behavior_of(type) in [nil, "plain"]` ~777),
  `tank_status.ex` (`phase_on/3` ~123), `task_link.ex` (`sync!` after every schedule write).
  **Code that tests `behavior == "plain"`:** `steps.ex` ~70, ~393, ~1208; `batch_changes.ex` ~777; and the UI
  (grep `'plain'` under `rockcut-ui/src/pages/production/`).
- **Gantt UI:** `pages/production/Gantt/StepDialog.tsx` (438), `flows.tsx` (1,019; check-off, move prompts),
  `EntryDialogs.tsx` (Pass / Fail ~267), `HarvestDialog.tsx` (252, D64, unchanged), `ListsPage.tsx` (step type
  dialog, `has_result` ~157–168, the "Has a result" label ~398).
- **Batch page:** `pages/batches/BatchDetail.tsx`, `BatchPageSections.tsx`, `BatchYeastSection.tsx`,
  `BatchFormDialog.tsx` (Edit Batch: the seven fields). API `production/batch_page.ex`, `batch_log.ex`
  (`timeline/1` ~28, `add_note/3` ~63), `brewing/batch.ex` (`actual_og` … `ferm_temp` ~12–20),
  `brewing/batch_log_entry.ex` (old D1 types incl. `gravity_reading`).
- **Calc:** `recipes/calc.ex` (`abv/2` ~250, eOG in `grav.eog`); `recipes/brew_log.ex` (reading keys ~428–433:
  `og`, `knockout_volume`, `ferm_temp`).
- **Task boards:** `tasks.ex` (`board/5` ~95 returns `days[].cards`, `daily`, `unfinished`; `Placement` decides a
  card's day), UI `pages/tasks/TaskBoard.tsx` (785).
- **Route suites that fail the build when a route is missing:** `authz_parity/`, `device_route_matrix_test.exs`,
  the `wrong_type_ids` sweep, `missing_parent_sweep_test.exs`, `param_ids.ex`.
- **Tests:** `rockcut-ui/tests/impact.ts`; D66/D72 Playwright under `tests/production/d66-*`, `d72-*`;
  `pnpm typecheck` only (not `pnpm tsc --noEmit`). Don't run repo-wide `mix format`.

## Shape

### New module and screen
- API: `RockcutApi.Fermentation` (context) with `fermentation/` modules: `links.ex` (line ↔ step), `checks.ex`
  (additions and stock), `readings.ex`, `fg.ex`, `og.ex` (pure: OG / eOG ledger, ABV and attenuation per
  reading), `yeast.ex` (Add to pitch, plug dumps, + steps), `screen.ex` (the payload), `warnings.ex` (board
  cards). Controller `fermentation_controller.ex`; routes under `/api/batches/:id/fermentation…`.
- UI: `pages/batches/fermentation/` with `FermentationScreen.tsx` (data, refresh, layout), `FermHeader.tsx`
  (title row, today box, NEXT box; Targets via D72's `TargetsTable`), `fermStages.ts` (pure, Vitest: which day
  stages exist, groups, open rules, red names, summaries), `AdditionGroup.tsx` (group check, reusing D72's line
  row), `ReadingsStage.tsx` (table, chart, FG box), `ReadingDialog.tsx` (Add reading; FG check's Pass / Fail mode),
  `SetFgDialog.tsx`, `YeastStage.tsx`, `FermLog.tsx` (+ Add note). Route `/brewery/batches/:id/fermentation`.
- The chart: a small SVG component (`FermChart.tsx`), no new chart library. Read the `dataviz` skill before
  writing it.

### Step behaviors (spec §6.4, §12, L3, L14)
- `StepType` `@behaviors` gains `addition`, `gravity_check`, `fg_check`, `plug_dump`.
- **These behave as `plain` everywhere `plain` is tested today** (pre-brew, retest allowed, naming, add step): add
  `Steps.plain_like?/1` (`plain` + the four) and replace each `== "plain"` / `in [nil, "plain"]` in the API and UI
  listed above. ExUnit: a template with PDH and Gravity check before and after the migration schedules the same.
- `has_result` lock: `StepType.changeset/2` ignores `has_result` for `gravity_check` (always false) and `fg_check`
  (always true) and returns a sentence if one is sent; `ListsPage` shows the box disabled with its helper text.
- `Steps.complete/4`: `gravity_check` needs a reading (`reading` attrs, written in the same transaction);
  `fg_check` needs `result` as today and takes an optional `reading`. A step with `addition` checks off as today
  plus the lines answer (below).
- The "N failed …" flag (`flags.ex` ~498) counts only types with `has_result` (Gravity check drops out by itself
  once it's false; old results stay on their steps).

### Line ↔ step link (spec §5.1, L4–L7)
- Migration: `fermentation_links` (batch_id, `recipe_day` int, `kind` `dry_hop | other`, production_step_id;
  unique on batch + recipe_day + kind; step FK `on_delete: :delete_all`).
- A batch's dry hop / fermenter line has a **recipe day** (`day` on the version line, copy line or override).
  Its **effective day** is its link's step's due day (days from the first brew day) when linked, else the recipe
  day. Links are by (day, kind), so they cover every turn, version set and override at once, and need no copy for
  a planned batch.
- `Links.sync!(batch_id)`: for each (recipe_day, kind) with lines and no link, link the matching addition step
  (L4 order) whose due day = first brew day + recipe_day. Called where `TaskLink.sync!` runs (after schedule
  writes), after a batch's recipe or version changes, and after a split. Moving a step never re-links: the link
  follows the step (decision 3). A deleted step drops its links; the lines then fall back to their recipe day.
- **Split parts:** parts have their own steps and their own links; their lines are the parent's at the part's
  share (D67's need already does this) — `Links.sync!` runs per part.
- **Need** (`need.ex`): date a later line on its effective day (`first brew day + effective day`, or the step's
  `due_on`); drop L5's "until its day passes" rule; a checked line stops counting; after Brew day is checked off,
  count brewed turns only (decision 7, L9). ExUnit: D67's need tests still pass for planned batches.
- **Gantt check-off of an addition step** (`flows.tsx`): when the step has open lines, the dialog offers Check all
  N as planned / Open the Fermentation screen / Check off the step only (spec §5.1, panel 3). "Check all" posts
  the lines' checks and the step's check-off in one request (`Fermentation.check_step/3`, one transaction).
- **Auto check-off** (L7): `Checks` checks off the step in the same transaction when its last line is checked;
  un-checking a line un-completes it (`Steps.uncomplete/2`), with Undo rules as on the Gantt.

### Additions and stock (spec §5.2–5.3)
- Migration: `fermentation_checks` (batch_id, ingredient_id, product_id, `recipe_day`, kind, amount, unit,
  `source_needed`, `added_at`, `checked_at`, checked_by_id, device_id, `client_id`, `lock_version`, `group_key`);
  one row per summed line (item + day, across turns). `ingredient_movements.fermentation_check_id` (nullable FK).
- Extract D66's lot draw (use order, spill to the next lot, Source needed) from `brew_day.ex` into a shared
  `Production.Draw` used by both; no change to brew-day behavior (ExUnit on D66's draw cases before and after).
- Group check = one request with the ticked lines' amounts and lots and one `added_at`; one transaction; one
  `batch_events` row per line plus a group sentence. Correct / un-check per line, as D66 §6.3, until packaged
  (L8).
- Summed lines: `Fermentation.Screen` sums the brewed turns' lines per (item, effective day) from
  `lines_for_turn/2`, keeping per-turn amounts for "2 turns × 2 lb" / "2 + 2.5 lb".

### Readings, FG and OG (spec §6, §7)
- Migration: `fermentation_readings` (batch_id, `at`, `gravity_plato` decimal, `typed_unit`, `typed_text`,
  `temp_f`, `ph`, `note`, production_step_id nullable, by_id, device_id, `client_id`, `lock_version`). Check: a
  gravity or a temperature (L11). Bounds per L10. Old `batch_log_entries` gravity rows are left as they are and
  shown in the batch Log as before; they are not readings.
- `Og` (pure): the ledger from each brewed turn's `og` and `knockout_volume` readings and knockout time, plus
  checked fermentable additions (D68 Calc's extract for sugar and fruit) at their `added_at`; returns OG, the eOG
  timeline, and per-reading ABV (`Calc.abv/2`) and attenuation. ExUnit on #57 (dextrose day 6) and #61 (turn 3
  next day) from the mock's numbers.
- Migration: `batches.fg_plato`, `fg_abv`, `fg_reading_id`, `fg_set_at`, `fg_set_by_id`, `fg_device_id`,
  `fg_note`; every set / change writes a `batch_events` row (the history). Set FG refused once packaged.
- Crash reminder: the check-off of a step whose type starts the Crash phase returns `fg_missing: true`; the UI
  asks (Set FG… / Check off anyway); never refused.
- FG check: on Pass the UI offers Set FG… with the check's reading, else the latest (decision 41); the reading is
  optional on FG check.

### Yeast (spec §8)
- Migration: `brew_turn_pitches.brew_turn_id` nullable + `batch_id` (not null, backfilled from the turn's batch).
  A brew-day pitch has both; an Add to pitch has the batch only. `TurnPitches` keeps reading brew-day pitches by turn; Add to pitch writes with
  no turn. The Pitch form is reused with `amount` empty.
- Plug dump: a `plug_dump` step's check-off (who, when). + Plug dump / + Yeast harvest: `BatchChanges.add_step/2`
  dated today, then complete (plug dump) or open the Harvest dialog (harvest) in the same flow; Undo as D48.

### Log, History, notes (spec §4.3, decision 42)
- Migration: `batch_events` (batch_id, kind, payload map, at, by_id, device_id) for fermentation events (turn
  events stay on `turn_events`). `TurnSentences` gains the fermentation kinds; the Log stage, History and the
  batch page's Log (`batch_log.ex timeline/1`) read both tables through it.
- + Add note calls `BatchLog.add_note/3` (D66), so the note is the same entry on both screens. A new device
  route for it from the Fermentation screen only if the batch page's route doesn't already allow the device with
  a code (it does: D66 §11; reuse it).

### Batch page and Edit Batch (spec §9)
- `batch_page.ex` adds phase (`TankStatus.phase_on/3`), eOG, attenuation, next step, FG / ABV from `fg.ex`
  (latest reading's, marked latest, until set) and the Fermentation section payload.
- `Batch` changeset stops casting the seven fields (`actual_og`, `actual_fg`, `actual_abv`, `actual_volume`,
  `ferm_start_date`, `ferm_end_date`, `ferm_temp`); a request with any of them → 422 with a sentence. Columns
  stay; values show read-only "typed before D69" (L16). `BatchFormDialog.tsx` drops the fields.

### Task board warnings (spec §10)
- `Warnings.for_board(dept, from, to, today)`: from `Flags.compute/2`'s `ingredient_short` and `not_ready_to_use`
  for Brewery only; each card's day = use day − 1, moved to today when that's passed (never shown twice; L17).
  `tasks.ex board/5` adds `warnings: [%{day, batch_id, kind, short_text, note, fixes, since}]` for the Brewery
  board only; `TaskBoard.tsx` renders them as amber cards (not `TaskCard`; not draggable). Fix buttons open the
  Gantt flag's own fix dialogs (reuse from `flows.tsx`).

### Permissions (spec §11)
- `Authz.can?(user, action, :fermentation)` = Brewery member (owners above), parity rows per route.
  `Authz.Device`: each fermentation route its own entry, Brewery-home device only, every write with
  `StaffCodeActing`; `device_route_matrix_test` rows. The UI uses the default `ACTING_IDLE_MS` (5 min), not the turn
  screen's 30.

## Stops

0. **Carry-ins** (spec §3): gap 13 (`BitteringPrompt.tsx` / the Yes reply's version label) and option B
   (`lineText.ts` `hopDetail`), each with a Vitest / Playwright case. Short Playwright on `d72-*`.
1. **Data and the Gantt link:** the four behaviors + `plain_like?/1` (and every `plain` test replaced), the
   migration that sets them (by lowercase name, logging what it found) and seeds **FG check**; the `has_result`
   lock (changeset + `ListsPage`); `fermentation_links` + `Links.sync!`; `need.ex` dates and rules; the Gantt
   check-off dialog (panel 3) and the move (panel 5); `fermentation_checks`, `Production.Draw` extraction,
   `batch_events`. **Full local Playwright at the end** (shared step and need code).
2. **The screen and the groups:** the route and screen in three layouts, header (phase, today, NEXT), Targets,
   stages and `fermStages.ts`, red names, live refresh, group checks, process aids, corrections, summed lines,
   Not on the Gantt + Add to the Gantt, auto check-off, staff codes (5 min). Playwright at three sizes.
3. **Readings, FG and the chart:** `fermentation_readings`, Add reading, the table, `FermChart`, Set FG and its
   history, the Crash reminder, Gravity check (reading) and FG check (Pass / Fail, reading optional, Set FG
   offer).
4. **Yeast:** pitches without a turn, Add to pitch, plug dumps, harvest rows, + Plug dump / + Yeast harvest.
5. **OG and eOG:** `Og` ledger, per-reading ABV and attenuation, a turn added later, Targets "This batch".
6. **Batch page and Edit Batch;** + Add note on the Log stage; History everywhere through `TurnSentences`.
7. **Task board warnings.** (The first piece to move to D73 if the stops run long; nothing else depends on it.)
8. **Reseed and close-out:** the spec §12 reseed (fermenting batches, a double brew, an unattached line, FG set
   and not, warning cards, FG check in the synthetic templates), `[TEST-TEMP]` cleanup for the new tables,
   `impact.ts` couplings, COVERAGE.
9. **Gate:** full local gate → local QA (360 px; the tablet in portrait at 800 × 1154; slow network on the
   brewhouse device; two people on one batch incl. refresh not overwriting typing; staff code window; every
   screen by tapping through; destructive steps by exact id on own `[TEST-TEMP]` rows) → DEV (claim in conv 80,
   deploy with the SHA build args, scale up, migrate and reseed, `pnpm e2e --workers=2`, DEV QA, **Matt's Samsung
   check of the turn screen**, scale down, release the claim).

Each stop ends with a report to the lead and gets its own brief; clear the builder between stops. `--changed`
between full runs. Every brief with a run: its own herdr tab, `tee -i` log, the pwwatch / qawatch split, never a
hidden background task; no full run starts 23:00–midnight.

## Risks

| Risk | Guard |
|---|---|
| New behaviors change scheduling for steps that were `plain` | `plain_like?/1` everywhere `plain` is tested; grep API and UI; ExUnit schedules a template the same before and after; full Playwright at Stop 1 |
| The migration misses a renamed step type on prod | It matches by lowercase name and logs what it set; the lead checks prod's step type names on a snapshot copy before the release (Matt's OK) and adjusts by id if needed |
| Links drift when steps move, split or are deleted | Links follow the step; `sync!` only fills gaps; FK delete; ExUnit for move, split, delete, re-add |
| D66's brew-day draw changes when extracted | D66 draw ExUnit before and after; D66/D72 Playwright at Stop 1 |
| Need double-counts or drops lines after brew day | ExUnit: 3-turn plan with 2 brewed counts 2; checked lines stop; D67's tests unchanged for planned batches |
| OG / eOG math off with turns or sugar added later | Pure `Og` with ExUnit on the mock's #57 and #61 numbers; ABV per reading frozen at its time |
| Pitches without a turn break D66/D72 pitch screens | Backfill `batch_id`; `TurnPitches` reads by turn unchanged; D66/D72 pitch Playwright |
| Edit Batch callers still send the seven fields | Grep the UI and seeds; 422 ExUnit; the Gantt batch dialog checked |
| Warning cards show twice or on the wrong board | Pure day rule with ExUnit (day before, moved, past); Brewery only; Playwright on the week view |
| Device writes widen | Each new device write its own route and `Authz.Device` entry; `device_route_matrix_test` rows |
| Live refresh overwrites typing | D72's edit guard reused; Playwright types during a forced refetch |

## Release
D69 ships with D66, D67, D68 and D72 (one release from a tag on `main`, on Matt's go). Its additions to the release
plan:
- The migrations above. Prod has no brew turns, so no fermentation data moves; prod's step types get their
  behaviors, Gravity check's `has_result` goes off, and FG check is added. **Before the release** the lead checks
  prod's step type names on a snapshot copy (Matt's OK) so the migration matches them.
- **Matt, on prod after the deploy:** in Brewery → Production → Templates, change the last Gravity check in each
  template to FG check. The release brief lists the templates that have a Gravity check.
- Matt's checks on prod: the Brewery device opens a Fermentation screen in the tablet layout and asks for a staff
  code once per 5 minutes; Production → Lists shows Gravity check's and FG check's "Has a result" locked.
- Rollback = the pre-release snapshot, then the previous images.
