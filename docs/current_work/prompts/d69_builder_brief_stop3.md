# D69 builder brief: Stop 3 (readings, FG, the chart, Gravity check and FG check; + Add addition)

2026-12-25 · lead → builder.

## Read first

- **Spec (approved):** `docs/current_work/specs/d69_fermentation_spec.md`: §2 (decisions 8–18, 38, 39, 41, **43**),
  **§5.2** (the new + Add addition bullet), **§6**, §11, §14 ("Readings and FG", and the Additions lines that touch
  + Add addition), §15 (L1, L10, L11, L12, L14). Skim the rest; **this brief covers Stop 3 only**.
- **Plan:** `docs/current_work/planning/d69_fermentation_plan.md`: "Shape" (Readings, FG and OG; Step behaviors),
  "Stops" (Stop 3), "Risks".
- **Stop 2:** the COMPLETE doc's Stop 2 section and `prompts/d69_lead_decisions_2_1.md`.
- **Mock:** `docs/current_work/reference/d69_fermentation_screen_mock.html`: the Readings stage at the three sizes,
  the header's **+ Add reading**, the "+ Add addition" buttons in the day stages, and Dialogs panels 1 (Set FG…),
  2 (Gravity check / FG check), 4 (the Crash reminder) and 10 (Add reading). Copy its layout and words, never its
  sample data.

Stop after Stop 3 and report. Stop 4 comes as its own brief.

## Where and how

The same rules as Stops 0–2 (`prompts/d69_builder_brief_stop0.md`, "Where and how"; **migrations: write them, stop,
and ask me to run them**; don't leave one in `priv/repo/migrations/` unrun while the server is up). Plus:
- **Reuse:** D72's gravity input and unit handling (the viewer's `gravity_unit`, the device's own on the brewhouse
  device; the typed unit and digits kept, D72 gap 12), `Recipes.Calc.abv/2`, D56's Pass / Fail and retest for FG
  check, D66's Add line dialog (`pages/batches/turn/AddLineDialog.tsx`, its `preset`) for + Add addition.
- **eOG before Stop 5:** per-reading ABV and attenuation use the batch's OG from the brewed turns' knockouts (what
  Targets "This batch" shows today) behind one function that Stop 5's `Og` ledger will replace. Name it so the swap
  is one place; mark it `TODO(D69 Stop 5)`.
- **Not in Stop 3:** the `Og` ledger and eOG timeline (Stop 5); Add to pitch, plug dumps, harvests (Stop 4); the
  batch page section, Edit Batch, + Add note (Stop 6); the board cards (Stop 7).
- **Playwright:** your new specs in their own herdr tab with `tee -i` and a pwwatch split, twice, green. The full local
  run is mine at the end; tell me when you're ready. No run starts 23:00–midnight.

## Do

0. **Lead decision 2_1 #2 first:** the Log stage shows the batch's fermentation-period Gantt step check-offs and
   un-checks (read-side only, from the steps and their History; Brew day and earlier left out), merged with
   `batch_events`, newest first, in `TurnSentences`' words. ExUnit and one Playwright assertion.
1. **Readings data:** the `fermentation_readings` migration per the plan (stop for me to run it); the batch's FG
   fields (`fg_plato`, `fg_abv`, `fg_reading_id`, `fg_set_at`, `fg_set_by_id`, `fg_device_id`, `fg_note`; same
   migration or a second one). Context functions for add, change, and remove a reading (L10 bounds, L11 rule,
   `client_id` idempotency, `lock_version`), Set FG / change it (each a `batch_events` row), all refused once
   packaged (L1). Authz + device rows and parity.
2. **+ Add reading** in the header and on the Readings stage (Dialogs panel 10): gravity in the viewer's unit,
   temperature, pH, time (default now), note, and the live "ABV 7.1 % · attenuation 83 %" line.
3. **The Readings stage:** the summary line (spec §6.2), the table (knockout rows from the turns, not editable; each
   reading's ⋮ change / remove, logged), and **`FermChart`**: gravity and temperature by day, ABV on the left grid,
   the expected FG dashed, the Gantt's steps marked, today shaded; gravity in the viewer's unit only. Three sizes.
4. **Set FG…** (panel 1) and the FG box ("FG not set · expected 2.4 °P · Set FG…"; once set "FG 2.5 °P · 6.9 % ABV
   · Ana 12/21" with **Change…** and **History**). ABV per L12.
5. **The Crash reminder** (panel 4): checking off the step that starts the Crash phase (from the Gantt, the board, or
   the screen) returns `fg_missing: true`; the UI asks **Set FG…** / **Check off anyway**; never refused. The Crash
   day stage shows the tag.
6. **Gravity check** (panel 2): its check-off, from any of the three places, opens Add reading; saving checks it
   off. A reading is required. **FG check:** the same form plus Pass / Fail (required) with retest on Fail (D56);
   the reading is optional, the latest shown as context; "FG check · Pass · no new reading (latest 2.5 °P, 12/21)"
   in the Log and History; a Pass offers **Set FG…** (that reading, else the latest; empty with none) or **Not
   now**. Both show in the table and chart with their step.
7. **+ Add addition** (decision 43, spec §5.2) at the bottom of each **day stage**: the Add line dialog preset to
   that day and to Dry hop (a hop) or the fermenter use (anything else); the amount is the **batch's total**. The
   line is on this batch only (the recipe unchanged), joins its group on that day, attaches through `Links.sync!`
   (or shows "Not on the Gantt"), counts as planned need until checked, and is checked, corrected, and removed like
   any other line. Not once packaged; staff code on the brewhouse device. **Where it's stored is yours to choose**
   given the per-version copy sets (a line on one copy set would sum as "2 turns × …"); the screen must show the
   total the brewer typed. If the copy model makes that awkward, `LEAD:` with your option before building it.

## Checks

- ExUnit: readings (bounds, the gravity-or-temperature rule, the typed unit kept, idempotency, stale `lock_version`,
  refused once packaged, device and non-Brewery refusals), Set FG and its history, ABV per L12, `fg_missing` on the
  Crash step, Gravity check needs a reading, FG check with and without one (Pass, Fail and the retest), + Add
  addition (a single-turn and a double batch, its link, its need, packaged refused), and the Log merge (item 0).
- Vitest for the chart's data shaping and the unit conversion; Playwright per §14 "Readings and FG" and + Add addition
  at 1440, 800 × 1154 and 360 × 780. `[TEST-TEMP]` data and cleanup; `impact.ts` couplings.
- Full `mix test` once (not 00:00–00:10 Denver), `mix compile --warnings-as-errors`, `pnpm typecheck`, `pnpm lint`
  (0 errors), `vitest`.

## Report

Commits; test counts; per item (0–7) a line or two; screenshots' paths at the three sizes (not committed); what Stop 5
needs to replace for eOG; anything Stop 4 should know. `LEAD:` for questions. Keep it short.
