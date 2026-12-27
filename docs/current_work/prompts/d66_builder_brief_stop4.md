# D66 builder brief: Stop 4 (yeast)

2026-12-16 · lead → builder.

## Read first

- **Spec (approved):** `docs/current_work/specs/d66_brew_day_spec.md`: §2 decisions 22, 23, 24 (a, b, c),
  **§7.1, §7.2**, §5.2 items 10–12, §9 (the Yeast section and flags only), §11 (the yeast rows), §15
  "Yeast", §16, §17 L3, L10, L19. Skim the rest; **this brief covers Stop 4 only**.
- **Plan:** `docs/current_work/planning/d66_brew_day_plan.md`: "Shape" → "Yeast", "Stops" (Stop 4),
  "Risks" (backdating).
- **Record:** `docs/current_work/stepwise_results/d66_brew_day_COMPLETE.md`: Stop 3's section, its
  "Notes for Stop 4" and Matt's Stop 3 decisions.

Stop after Stop 4 and report. Stop 5 (batch page and Brew Log) comes as its own brief.

## Where and how

Same rules as Stop 0's brief ("Where and how" in `d66_builder_brief_stop0.md`), plus: a commit's task
number is the task it is for, or just "D66"; **one `mix test` at a time**; never paste recipe data from
`reference/` into code, tests, commits or the record (made-up `[SEED]` / `[TEST-TEMP]` strains, brinks and
lots only).

**No full-suite Playwright runs.** Run the specs you add or change, and once, the specs `impact.ts` couples
to each UI file you touch. The Yeast pages, `HarvestDialog`, `RemovePitchDialog` and the batch page's
`BatchYeastSection` have D64 specs: run them. If a file is marked shared and selects the full suite, run
the projects that really read it and say which. The lead runs the full suite after Stop 5.

## Do

### A. Pitches (API)

1. **Migrations:** `brew_turn_pitches` (turn, strain / product ids, lb or count, source `brink | lot |
   none`, the D64 harvest entry id or movement id it wrote, pitched on, by, device, note, `lock_version`,
   `client_id`) and the `yeast_harvests` source fields (`source_kind` lab / brewery / starter / batch,
   `source_batch_id`, `source_name`, `source_lot_id`, note). List them for the lead in the report.
2. **`BrewDay.pitch/4`** (one `BEGIN IMMEDIATE` transaction, the holder / staff code / device rules of a
   check, `client_id` and per-pitch staleness as in Stops 2–3):
   - **brink:** through D64's `Harvests.pitch/3` with the batch and turn (its checks, generations and
     co-ferment rules apply as they are);
   - **lot:** bricks / pitchables through `Inventory.pitch/3`, a count from the product's pitch size;
   - **none:** saved with strain and amount, marked **Yeast source needed**; nothing drawn (decision 23).
3. **Pitch size** (`Recipes.Ledger.pitch_needed/2`, pure; decision 22, L10): cells for the **batch's total**
   target OG and volume (each turn's own recipe target OG × its planned or recorded volume when turns
   differ) at the recipe's pitch rate, less what is already pitched on any turn; ÷ the brink's **latest count
   on or before the pitch day** × slurry density (Brewery setting); rounded to 0.5 lb. No count by then:
   blank, with "No count for YB2 yet". The dialog's figure is editable.
4. **Remove or correct a pitch** (decision 15): through D64's `remove_entry/2` and `LotPitches` rules (the
   refusal names the later count or harvest); a `none` pitch is just deleted. Each change goes in
   `turn_events`.
5. **Link a source** (§7.1): on a Yeast source needed pitch, pick a brink record or a lot; it writes the draw
   **dated the pitch day** through the same functions, so D64's backdating checks apply, and the flag
   clears. A refusal is a sentence.
6. **Undo start** counts a turn's pitches (all three sources, `none` included) as "anything recorded".

### B. Add yeast by hand (API; decision 24)

7. **Backdating first, pure:** one function for decision 24(b) with an ExUnit test per branch **before** any
   UI: dated before an existing record → it closes the day before the next known record ("replaced by"), no
   question, in any entry order; dated inside a record's span with no entries after the date → the
   "dumped and replaced" question; with a later entry → refused with a sentence naming it ("YB2 has a count
   on 12/10 after this date").
8. **`Harvests.add/2`:** brink, date, strain(s) / products, lb, source (Lab or purchase with an optional lot;
   Another brewery with a name; Starter; A batch, packaged ones included). Generation, strains and Mother
   default from a source batch (24a), else generation 0 for a lab pitch; all editable. **Purchased** with a
   lot: the client asks "Draw down lot Y-3 by 2 bricks?"; Yes writes the `used` movement, No writes none
   (24c); no lot: no movement (L19).
9. **Authz** per §11: Add yeast and Link a source for any Brewery member; `Authz.Device` allows pitch, remove,
   Link a source and Add yeast on a **Brewery-home device with a staff code**. Parity rows and every route
   suite (`authz_parity/`, `device_route_matrix_test.exs`, `wrong_type_ids`, `missing_parent_sweep_test.exs`,
   `param_ids.ex`).

### C. Screens

10. **Pitch section** on the turn screen (`turn-section-pitch`): Strain (the turn's recipe's yeast line
    preselected; any strain), then Source: the brinks with that strain ("YB2 · 1,410 M/mL · counted 12/12 ·
    38 lb on hand"), purchased lots, or No record. Weight from item 3, editable; a later pitch offers what is
    still needed. The section's reading rows (pitch time, HeatX, fermentation and set temps) that Stop 3's
    `reading_rows/3` already gives. Saving / Saved / Not saved + Retry and the leave guard, as other lines.
11. **Notes** for the turn (the Stop 2 placeholder), saved like a reading, with History.
12. **Yeast source needed** on the batch page (summary flags and the D64 Yeast section, which lists pitches
    by turn) and on the Gantt bar (L3: no notification). The bar's flag must come from the schedule read's
    existing queries or one grouped query, never per batch; measure.
13. **Add yeast** from Yeast → Brinks and a brink's menu (dialog per §7.2, with the "dumped and replaced"
    question and the draw-down question), and **Link a source** on a pitch (with Add yeast first as an
    option).
14. 360 px: no sideways scroll; phone Back closes each new dialog.

### D. Tests

15. **ExUnit:** pitch per source, pitch size (both turns, mixed recipes, already pitched, no count by the
    day), remove refused by a later count, Link a source dated the pitch day and refused by D64's rules,
    every backdating branch, Add yeast defaults from a source batch, the draw-down yes / no / no lot, Undo
    start with a `none` pitch, idempotent `client_id`, device with a code only, parity rows.
16. **Playwright:** `tests/regression/production/d66-yeast.spec.ts` (or the yeast project if its brinks are
    there) for §15 "Yeast": pitch from a brink with the weight shown, change it, save, the brink's on hand
    drops; No record → the flag on the batch page and the bar → Add yeast to a brink from "A batch" → Link a
    source clears it; Add yeast before a record ("replaced by") and inside one with a later count (refused);
    purchased bricks draw-down yes and no; the brewhouse device pitching with a held code; 360 px.
    Per-worker `[TEST-TEMP]` brinks and lots (brinks are shared state: follow D71's worker rules), cleaned up
    by exact id. Update `impact.ts`.

### E. Record

17. Stop 4 in the COMPLETE record: what changed, Runs rows, the Bundle row, the schedule read and NeedInput
    query counts with a batch flagged Yeast source needed, notes for Stop 5.

## Checks

- `mix test` for touched files, then the full `mix test` once, alone.
- `mix compile --warnings-as-errors`; `pnpm typecheck`, `pnpm exec vite build`, `pnpm lint` (2 known errors,
  both in dialogs Stop 5 removes), `vitest` (Stop 3: 719).
- Your new or changed Playwright specs: twice, green, at `--workers=4` where their project copies; the
  coupled specs once.
- If the migrations must run before your specs can, stop and ask the lead (`LEAD:`); don't run them on the
  dev DB yourself.

## Report

Commits; counts; the migrations to run; the query counts; the bundle row; per item one line; anything Stop 5
should know. Questions for me as `LEAD:`. Keep it short.
