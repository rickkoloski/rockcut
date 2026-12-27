# D69 builder brief: Stop 6 (batch page, Edit Batch, + Add note, one Log)

2026-12-25 · lead → builder.

## Read first

- **Spec (approved):** `docs/current_work/specs/d69_fermentation_spec.md`: §2 (decisions 33, 34, 36, 42), **§4.3** (the
  Log bullet and + Add note), **§9**, §11 (the Add note row), §14 ("Batch page and Edit Batch", "Notes"), §15 (L16,
  L19). Skim the rest; **this brief covers Stop 6 only**.
- **Plan:** `docs/current_work/planning/d69_fermentation_plan.md`: "Shape" (Log, History, notes; Batch page and Edit
  Batch), "Stops" (Stop 6), "Risks".
- **Stops 3–5:** the COMPLETE doc (Stop 5's "what Stop 6 needs to render the ledger") and the lead decisions in
  `prompts/d69_lead_decisions_*`.
- **Mock:** `docs/current_work/reference/d69_fermentation_screen_mock.html`: the **Batch page** view, the Log stage
  (+ Add note), and Dialogs panel 9's ledger. Copy its layout and words, never its sample data.

Stop after Stop 6 and report. Stop 7 comes as its own brief.

**Carry-ins from Stop 5:** `prompts/d69_lead_decisions_5_2.md` items 1 (Summary from the ledger, "—" with the reason), 2
(the FG box's "ABV now …" line), and 4 (a split part's eOG from the parent's at the split). Do them first.

## Where and how

The same rules as Stops 0–5 (`prompts/d69_builder_brief_stop0.md`, "Where and how"; migrations: write them, stop, and
ask me to run them; none is expected, the seven columns stay). Plus:
- **Reuse:** D66's batch page sections and `BatchLog.add_note/3` and its device route (D66 §11; no new route), D72's
  sentence writer (`Production.TurnSentences`), Stop 5's ledger payload.
- **Who still sends the seven fields:** before refusing them, find every writer of `actual_og`, `actual_fg`,
  `actual_abv`, `actual_volume`, `ferm_start_date`, `ferm_end_date`, `ferm_temp` (UI dialogs, seeds, the synthetic
  seed, `import_recipes`, tests, any CSV import) and move each off them. An **old cached UI** may still send them
  on save until it reloads (D45's prompt): refuse only a value that **differs** from what's stored, so an unchanged
  echo (or null over null) passes; a real change gets the 422 sentence. Say what you found.
- **Not in Stop 6:** the task board cards (Stop 7); reseed and close-out (Stop 8).
- **Playwright:** your new specs in their own herdr tab with `tee -i` and a pwwatch split, twice, green, **then `pnpm
  e2e --changed` once** the same way. The full local run is mine at the end; tell me when you're ready. No run
  starts 23:00–midnight.

## Do

1. **Summary** gains Phase (from the Gantt), eOG, Attenuation (latest), and Next (the next step); FG and ABV from Set
   FG, else the latest reading's marked "latest". The OG cell opens the ledger (Stop 5's payload).
2. **The Fermentation section** after Turns: the phase ("Diacetyl rest · day 8 of 21"), the latest reading, FG, what's
   due (red when due), and **Open Fermentation** (replacing Stop 2's plain button). Before Brew day is checked off:
   say nothing is fermenting yet; once packaged: read-only summary.
3. **Edit Batch** loses the seven fields; the API refuses a changed value with a sentence (422; see "Who still sends
   the seven fields"). A batch with typed values shows them read-only on the batch page, "typed before D69" (L16);
   batches without them show nothing.
4. **+ Add note** (decision 42) at the top of the Fermentation screen's Log stage on every layout: D66's Add note, the
   same batch Log entry on both screens, never a reading; staff code on the brewhouse device (5-minute window).
5. **One Log:** the Log stage, History, and the batch page's Log say the same sentences (L19) for every fermentation
   kind: readings, check-offs (with lots and Added at), corrections, Add to pitch, plug dumps, harvests, Set FG and
   its changes, **eOG changes** ("eOG 15.2 → 15.6 °P", if Stop 5 didn't add them), FG check results, notes. Fix
   any sentence that differs between screens.

## Checks

- ExUnit: the batch page payload (phase, eOG, attenuation, next, FG / latest, the section before brew day and once
  packaged), the seven fields (a changed value 422s with the sentence; an unchanged echo and null over null pass; the
  seeds and imports no longer send them), "typed before D69" values in the payload, Add note from the device with a
  code, and one sentence per kind across the three Logs.
- Vitest for the section's text; Playwright per §14 "Batch page and Edit Batch" and "Notes" at 1440, 800 × 1154 and
  360 × 780. `[TEST-TEMP]` data and cleanup; `impact.ts` couplings (batch page, Edit Batch, BatchLog → D66's batch
  page specs and D69's).
- Full `mix test` once after your last fix (not 00:00–00:10 Denver), `mix compile --warnings-as-errors`, `pnpm
  typecheck`, `pnpm lint` (0 errors), `vitest`.

## Report

Commits; test counts; per item (1–5) a line or two; who sent the seven fields and what you changed; screenshots of
the batch page (Summary, Fermentation section) and the Log stage with + Add note at the three sizes, saved to
`/private/tmp/claude-501/s/940121117052/scratchpad/d69s6-shots/` (not committed). `LEAD:` for questions. Keep it
short.
