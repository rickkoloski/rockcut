# D67 builder brief: Stop 5 (flags, fix buttons, and grain substitutes)

2026-12-10 · lead → builder.

## Stop 4, from the lead's side

Accepted (`6b2276d`..`b95cdb9`). The budget was met (7.6 / 6.9 and 7.8 / 7.0 ms against 8.9 / 8.3). The
choices are all accepted: the Need endpoint, the collapsible Need section, the Totals reading, the rounding
boundary, L5 in `Need.counts/4`, the split rule, and measuring on reseeded copies. So is `pickBrand`, after
`:163` passed on a reseeded DB. Your "For Stop 5" notes are the starting point.

## Read first

- **Spec:** **§6** (all), **§4.2** (the volume mismatch flag paragraph), **§8.3** (the flag, its text,
  lead time, the Move fix), §2 decisions 7–8 and 12, §11 (the flag, substitute, "Add to an order", and
  "Edit a product's substitutes" rows), §12, §15 **"Shortages and fix buttons"**, **"Ready to use"**, the
  flag lines in **"Recipe on the batch"** (Turns 3 on 14 bbl, Set volume, sign off and reopen) and
  **"Planned need"** ("short" and "no flag"), §17 **L2, L7, L8, L10, L12, L13**.
- **Plan:** "Flags and fix buttons", "Data (migrations)" item 4, the Risks rows on flags reopening and on
  the schedule read.
- **COMPLETE doc:** "For Stop 5" (what the flags read from `sched.need`, the budget watch).
- **Code:** `production/flags.ex` (flag functions, `mute/2`, `with_signoff/2`, `signature/1`),
  `FlagsDialog.tsx`, `flows.tsx`, `BatchDialog.tsx`, `OrderDialog` (D61), the lot Move dialog (Stop 3),
  `ProductPage`, D47's move prompt and Undo (`undo.ex`).

Same "Where and how" rules as Stop 0 (`d67_builder_brief_stop0.md`). **Migrations:** commit the migration
on its own first and stop; I back up the dev DB, migrate, and restart the API before anything relies on
it. **Playwright:** your own new specs and `pnpm e2e --changed` only. No full suite (the lead runs it after
this stop), and start no run after 23:00 Denver.

## Do

### 1. Data (migration, committed alone)

- `product_substitutes` (product_id, substitute_product_id, position): grain products only, no self, no
  duplicates, one-way.
- `batch_substitutions` (batch_id, recipe_line_id, product_id, amount): one per batch and line; the amount
  in the line's unit (the same pounds as the line unless changed, L10).
- Reversible; a migration test. Deleting a product or batch that's referenced: a 422 sentence, or cascade
  where that's clearly right (a batch's substitutions go with the batch). Say which.

### 2. The three flags (in `flags.ex`, reading `world`, no queries in `Flags`)

- **`ingredient_short`** (§6.1): one per batch and product (hops: per variety + form), from the need
  entries with `counted` and `short > 0`. Text: "#41 Enos Pils: Galaxy T90 short 0.75 lb on Mar 3 (2 packs
  on order)"; the "on order" part only when some is on order (L7: on order never clears it). Signature:
  product (or variety + form), the short amount at display places, the day. A grain with no lots but stock
  through standard specs isn't flagged; a grain with no stock is.
- **`not_ready_to_use`** (§8.3): one per batch, ingredient type, and use day, shown from **use day − the
  type's lead time** through the use day, while any stock that day's lines would draw is in a location not
  available for that type. Text: "#41 Enos Pils: dry hop day Mar 10 — 4 lb Citra T90 in the Warehouse, not
  ready to use (lot 2025-14)". Signature: type, day, lots and amounts not ready.
- **`volume_mismatch`** (§4.2, L2): volume ≠ turns × the version's target yield at 2 places. Text: "#41
  Enos Pils: batch is 15 bbl, 2 turns × 7 bbl = 14 bbl". Signature: volume, turns, yield.
- **All three:** pencilled batches get them **muted** (the existing `mute/2`); sign-off as D47 (a change in
  the signature reopens); on the Gantt and in the Flags list; signatures from stable values only (ids,
  rounded amounts, dates). ExUnit reads the schedule twice and checks the flags and signatures are the
  same. The brewhouse device sees them.
- **Today:** use Colorado "today" the way the schedule already does, for the lead-time window.

### 3. Fix buttons (client flows in `flows.tsx`, opening existing dialogs with values filled)

- **Add to an order** (§6.2 item 1, L8): the supplier's single open order for the product's offer (D61's
  picked offer, else the latest order's, else the first active), or a new one when none or more than one is
  open, with a line for the shortage in whole packs (§7 rounding). Saving doesn't clear the flag; the flag
  then says "on order"; receiving does clear it. Any Brewery member; **not the device** (the button isn't
  offered there, and the API refuses).
- **Use a substitute** (grain only): lists the product's substitutes with their stock (in all locations);
  choosing one records a batch substitution (the same pounds unless changed). Need moves to the substitute
  (`Planning.Need` reads `batch_substitutions`, in `NeedInput`'s fixed queries). The batch dialog's Need
  shows "Pilsner → Pilsner-Barke (substitute)". **Undo** removes it (D47 Undo, or a Remove in the Need
  section; say which). The device may do it with a staff code (L13). A History line on the batch.
- **Pick another recipe or version:** opens the batch's Recipe picker (Stop 2).
- **Move the batch:** opens the batch's move (D47's drag rules and the move-all / move-only question) with
  the **first date the stock covers it**, if on hand plus later releases ever do; otherwise the move with no
  date. Say how you work out that date (on hand doesn't change from planning, so "later releases" are the
  earlier batches' needs moving away, plus nothing on order: on order doesn't count, L7).
- **Not ready to use → Move:** opens the lot's Move (Stop 3) to the first available location, the amount
  filled in.
- **Volume mismatch → Change turns / Set volume to 14 bbl:** the batch's dialog with Turns focused, and a
  one-tap volume set (with Undo, like other batch edits).

### 4. Grain substitutes on the product page (§6.3)

A **Substitutes** section on a grain product page: an ordered list of other grain products. Owners and
Brewery managers add, remove, and reorder; anyone in Brewery sees it; the device views. Not offered on
other categories.

### 5. Budget

Re-measure the schedule read with Stop 0's method on a reseeded copy and on the 19-recipe copy (copies
only; counts and timings only, never recipe contents; delete the copies). The limit stays **8.9 / 8.3 ms**
medians. If the readiness reads and the flag passes push it over: a per-request memo or cheaper passes
first; stop and tell me before any cache. Add Stop 5 rows to the timing table.

### 6. `impact.ts`

Couplings for the flags (production ↔ ingredients, settings), substitutes, and register the new specs.

## Tests

- **ExUnit:** each flag's rule, text, and signature; reopen after a change and stay signed off after a
  re-read; pencilled muted; the lead-time window (before the window, inside, on the use day, after); grain
  available from the Warehouse vs hops not; a new location unticked; stock split across two locations with
  only part not ready; on order in the text but not clearing; volume mismatch compared at 2 places (equal at
  2 places: no flag); substitutions moving need and Undo restoring it; the device's rights (substitute with a
  staff code, no Add to an order); `NeedInput`'s query count still flat; the route suites for new routes.
- **Playwright:** §15 "Shortages and fix buttons" (all four fixes), "Ready to use" (all three bullets), the
  volume mismatch lines in "Recipe on the batch", and turn every Stop 2–4 `fixme` that names Stop 5 into a
  real test. `production` worker-safe at 4 workers (`[TEST-TEMP]` products, lots, locations, recipes,
  batches, and orders of its own; D71 copies; `pickBrand` for brand picks). Location and Ready to use
  changes are shared state: restore them in the spec, and add `SHARED_STATE` rows (or run those tests in a
  solo project) so parallel workers don't see another worker's settings. Say which.

## Checks

- Full `mix test` once (Stop 4 ended at 3,497); `mix compile --warnings-as-errors`.
- `pnpm tsc --noEmit`, `tsc -p tsconfig.e2e.json`, lint (only the 3 known errors), vitest.
- Your new specs green with `--repeat-each=2`; `pnpm e2e --changed --dry-run` output in the report.
- No `fixme` left that names Stop 5.
- COMPLETE doc: a Stop 5 section, the timing rows, and Runs-table rows for what you ran.

## Report

Commits; the migration (cascade or refuse choices); ExUnit count; the timing table; how "Move the batch"
finds its date; where Undo of a substitution lives; how the shared Ready to use state is kept apart in
Playwright; the specs written and run, with results; the dry-run selection; anything Stop 6 (COVERAGE,
the gate, local QA) should know.
