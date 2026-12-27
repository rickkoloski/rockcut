# D69 builder brief: Stop 1 (data and the Gantt link)

2026-12-24 · lead → builder.

## Read first

- **Spec (approved):** `docs/current_work/specs/d69_fermentation_spec.md`: §2 (decisions 3–7, 10, 38, 41), **§5**, §6.4,
  §11, §12, §15 (L3–L9, L14). Skim the rest; **this brief covers Stop 1 only**.
- **Plan:** `docs/current_work/planning/d69_fermentation_plan.md`: "Where things are", **"Shape"** (Step behaviors,
  Line ↔ step link, Additions and stock, Log, History, notes: the `batch_events` part), "Stops" (Stop 1), "Risks".
- **Record:** `docs/current_work/stepwise_results/d69_fermentation_COMPLETE.md` (Stop 0 is in it; add a Stop 1
  section).
- **Mock** (reference only): `docs/current_work/reference/d69_fermentation_screen_mock.html`, Dialogs panels 3 (checking
  off FDH from the Gantt) and 5 (moving FDH).

Stop after Stop 1 and report. Stop 2 comes as its own brief.

## Where and how

The same rules as Stop 0 (`prompts/d69_builder_brief_stop0.md`, "Where and how"), plus:
- **Migrations:** write each migration, then **stop and ask me to run it** before code that needs it lands where the
  dev server reads it (D72's lesson: an unrun migration makes `CheckRepoStatus` refuse every request). Say which
  files and what they do. I run them on the dev DB. Prefix `20261225…`, one concern per file.
- **No Fermentation screen yet** (Stop 2). Where the Gantt dialog would offer "Open the Fermentation screen", leave
  that choice out for now (a `TODO(D69 Stop 2)` comment), and say so.
- **No readings, FG, or Gravity check reading form** (Stop 3). Gravity check only loses Pass / Fail in this stop.
- **Playwright:** the specs you add or change, in their own herdr tab with `tee -i` and a pwwatch split (as in Stop
  0). The **full local run at the end of this stop is mine**; tell me when you're ready for it. No run starts 23:00–
  midnight.

## Do

### A. Step behaviors (spec §6.4, §12; plan "Step behaviors")

1. `StepType` `@behaviors` gains **`addition`**, **`gravity_check`**, **`fg_check`**, **`plug_dump`**; the UI's
   `Behavior` type (`rockcut-ui/src/lib/production.ts` ~49) and `BEHAVIOR_LABELS` (~415) too.
2. **`Steps.plain_like?/1`**: `plain` plus the four. Replace every test of `plain` with it, in the API and the UI.
   What I found (check for more): API `production.ex` ~236 (new types default `plain`, keep), ~1029; `steps.ex` ~70,
   ~393 (`pre_brew_kind?`), ~1208 (`retest_allowed?`: **`fg_check` must be allowed retests**); `batch_changes.ex`
   ~777; UI `lib/gantt.ts` ~509 (`preBrewKind`), `pages/production/EntryDialogs.tsx` ~209,
   `pages/production/Gantt/BatchChangeDialogs.tsx` ~198. List every one you changed.
   - ExUnit: a template with PDH, Dry hop, Gravity check, and Plug dump (including one before brew day where
     allowed) schedules, moves, and splits the same before and after the behaviors are set.
3. **Migration: set the behaviors and add FG check.** By lowercase name, on the seeded rows: PDH, FDH, Dry hop,
   Addition, Amylo, Fining → `addition`; Gravity check → `gravity_check` with `has_result` false; Plug dump →
   `plug_dump`. Insert **FG check** (`full_name` nil, `behavior` `fg_check`, `has_result` true, `on_task_list` true,
   placed after Gravity check in `position`, no phase). The migration logs each name it matched and each it didn't
   find (prod may have renamed one; I check prod's names before the release). Look at the D46 seed migration
   (`20261020120003_create_production_step_types.exs`) and D56's (`20261112120001_add_test_results.exs`) for the
   patterns. Also seed FG check wherever fresh databases get step types (the seeds, the synthetic setup).
   - **`built_in`:** decide whether the four new behaviors' types become `built_in` (can be renamed, never retired;
     `ListsPage` says so). My view: yes for Gravity check, FG check, and Plug dump (the screen depends on them); the
     addition types too if retiring one would orphan lines. `LEAD:` with your choice and why.
4. **The `has_result` lock** (L14 as amended): `StepType.changeset/2` keeps `has_result` false for `gravity_check` and
   true for `fg_check`; a request that tries to change it gets a 422 with a sentence. `ListsPage.tsx` (~157–168,
   ~398) shows the box disabled with "Takes a reading" / "Takes a reading and Pass / Fail". Diacetyl test and every
   other type: unchanged. ExUnit and one Playwright case (in the Lists spec that covers step types).
5. **Gravity check without Pass / Fail:** with `has_result` false it checks off as a plain step today (the reading
   form is Stop 3). Old results stay on their steps; History and the batch Log still show them as recorded. The "N
   failed …" flag (`flags.ex` ~498) stops counting Gravity check. FG check uses D56's Pass / Fail and retest as
   Diacetyl test does (its reading is Stop 3). ExUnit: an old Gravity check with a Pass and a Fail chain still reads
   right; a new FG check Fail adds a retest FG check.

### B. Line ↔ step link (spec §5.1; plan "Line ↔ step link")

6. **Migration** `fermentation_links` (batch_id, `recipe_day`, `kind` `dry_hop | other`, production_step_id; unique
   batch + recipe_day + kind; step FK `on_delete: :delete_all`).
7. **`RockcutApi.Fermentation.Links`**: `sync!/1` per plan (fill gaps only, L4 order; a moved step keeps its links);
   `effective_day/…` for a line. Call `sync!` where `TaskLink.sync!` runs, after a batch's recipe or version changes,
   and per part after a split. Split parts: their own steps and links; their lines are the parent's at the part's
   share.
8. **Need** (`planning/need.ex`): date a later line on its effective day; replace L5's "counts until its day passes"
   with "counts until checked" (checks arrive in C below); after Brew day is checked off, count brewed turns only
   (decision 7, L9). D67's need tests stay green for planned batches; new ExUnit for a moved step (need moves), a
   3-turn plan with 2 brewed (counts 2), and an unlinked line (its recipe day).
9. **The Gantt** (`flows.tsx`, `StepDialog.tsx`): checking off an addition step with open lines asks **Check all N as
   planned** / **Check off the step only** (panel 3; "Open the Fermentation screen" waits for Stop 2). A step with no
   lines checks off as today. Moving a linked step: its lines and need move with it; the move hint or prompt says so
   in one line ("FDH's 3 hops move to day 9"), panel 5.

### C. Additions and stock (spec §5.2–5.3; plan "Additions and stock")

10. **Migration** `fermentation_checks` (per plan) and `ingredient_movements.fermentation_check_id`.
11. **Extract D66's lot draw** from `brew_day.ex` into `Production.Draw` (use order, spill to the next lot, Source
    needed) with **no change to brew-day behavior**: run D66's draw ExUnit before and after and say so.
12. **`Fermentation.Checks`**: check one line or a group (ticked lines, amounts, lots, one `added_at`) in one
    transaction; correct and un-check per line until packaged (L8); the step checks itself off when its last line is
    checked and re-opens when one is un-checked (L7). `Fermentation.check_step/3` for the Gantt's "Check all N as
    planned". API routes only in this stop (the screen is Stop 2), with `Authz` (`:fermentation`, Brewery members;
    owners above) and `Authz.Device` (Brewery-home device, every write with `StaffCodeActing`), parity rows, and
    `device_route_matrix_test` rows.
13. **Migration** `batch_events` (batch_id, kind, payload, at, by_id, device_id); checks and corrections write
    events; `TurnSentences` gets their sentences ("Checked FDH: Citra T90 6 lb (CT-24-02), Mosaic 4 lb …", "Changed
    Citra T90: 6 → 6.5 lb (CT-24-02)"); the batch page's Log and History read them (`batch_log.ex timeline/1`).

### D. Record

14. COMPLETE doc: a **Stop 1** section (what changed, by plan heading, with commits), Runs rows, every `plain`
    call site you changed, and the migration names. `tests/COVERAGE.md` rows; `tests/impact.ts` couplings for the new
    modules (`fermentation/` ↔ the production, ingredients need, and brewery board specs), `source: 'D69'`, a one-line
    `why`; show `pnpm e2e --changed --dry-run` for a change in `fermentation/links.ex`.

## Checks

- ExUnit for what you touched, then the full `mix test` once (report the count; Stop 0's was 3,920);
  `mix compile --warnings-as-errors`.
- UI: `pnpm typecheck`, `pnpm lint` (0 errors), `vitest`.
- The Playwright specs you added or changed: twice, green; then tell me you're ready for the full local run.

## Report

Commits (SHA and subject); test counts; per section (A–D) a few lines on what changed; every `plain` call site
changed; the migrations (and that I ran them); the `built_in` choice; D66's draw tests before and after; anything that
surprised you or that Stop 2 should know. Mark questions with `LEAD:`. Keep it short.
