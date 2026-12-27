# D69 builder brief: Stop 5 (OG and eOG)

2026-12-25 · lead → builder.

## Read first

- **Spec (approved):** `docs/current_work/specs/d69_fermentation_spec.md`: §2 (decisions 12, 13, 16, 19, 20, 34), **§6.2**
  (ABV and attenuation per reading), §6.3 (L12: Set FG's ABV), **§7**, §14 ("OG and eOG"), §15 (L12). Skim the
  rest; **this brief covers Stop 5 only**.
- **Plan:** `docs/current_work/planning/d69_fermentation_plan.md`: "Shape" (Readings, FG and OG: the `Og` bullet),
  "Stops" (Stop 5), "Risks".
- **Stops 3 and 4:** the COMPLETE doc, especially "**eOG before Stop 5**" (`Fermentation.Og.ledger/2` and
  `Og.eog_at/2`, `TODO(D69 Stop 5)`), and `prompts/d69_lead_decisions_4_1.md`.
- **Mock:** `docs/current_work/reference/d69_fermentation_screen_mock.html`: Dialogs panel 9 (Retroactive OG: the
  Targets "This batch" row before and after turn 3, the ledger, readings on the eOG in force then), and the Targets
  table in the three views. Copy its layout and words, never its sample data.

Stop after Stop 5 and report. Stop 6 comes as its own brief.

## Where and how

The same rules as Stops 0–4 (`prompts/d69_builder_brief_stop0.md`, "Where and how"; migrations: write them, stop, and
ask me to run them; none is expected). Plus:
- **`Og` is pure:** inputs in, ledger out, no Repo calls inside; one loader gathers the inputs. Reuse D68's
  `Recipes.Calc` (extract for sugar and fruit, `abv/2`) and D72's knockout readings; don't re-derive their math.
- **One swap:** replace `Og.ledger/2` and `Og.eog_at/2` behind the names Stop 3 made; every caller (per-reading ABV and
  attenuation, Set FG's ABV, the screen's `eog`, Targets) follows without its own math. Remove the `TODO(D69 Stop 5)`s.
- **Not in Stop 5:** the batch page's ledger section and Edit Batch (Stop 6; build the ledger's payload so Stop 6
  only renders it); the board cards (Stop 7).
- **Playwright:** your new specs in their own herdr tab with `tee -i` and a pwwatch split, twice, green, **then `pnpm
  e2e --changed` once** the same way. The full local run is mine at the end; tell me when you're ready. No run
  starts 23:00–midnight.

## Do

1. **`Og` (pure):** from each brewed turn's knockout gravity, volume, and time, blended by extract ("as if nothing had
   fermented"; a later tank gravity never replaces it), plus checked fermentable additions (sugar, fruit; D68 Calc's
   extract) at their `added_at`, and + Add addition lines the same way. Returns the batch's OG, volume, the eOG
   timeline (each change with its time and cause), and the ledger rows (each turn's knockout, each addition, the
   blend: gravity, volume, extract), in °P internally.
2. **`eog_at/2`:** the eOG in force at a time. Per-reading ABV (`Calc.abv/2`) and attenuation (1 − gravity ÷ eOG, whole
   %) use the eOG in force **when the reading was taken**: earlier readings keep their ABV after a later addition; a
   turn added during fermentation lowers the ABV of readings after it. Set FG's ABV per L12 (the eOG at the FG's
   reading; the latest eOG when typed); a stored FG's ABV is **not** rewritten by a later change unless FG is set
   again (say what you did if the code suggests otherwise).
3. **Targets "This batch":** OG ("measured", or "turns 1–3" when more than one), eOG ("+ dextrose day 6" when it differs),
   FG (Stop 3's), ABV (on the FG if set, else "on latest"), Volume in FV from the ledger. The ledger as the OG cell's
   hover / tap note (as the mock says), in the viewer's unit. Three sizes.
4. **Corrections ripple:** a corrected knockout, a corrected or un-checked addition, or a turn added later recomputes
   the eOG timeline and every reading's ABV and attenuation on the next load (nothing stored per reading). Say if
   anything stored needs a recompute.

## Checks

- ExUnit for `Og` from the mock's numbers: #57 (two turns, dextrose 40 lb on day 6: eOG 15.2 → 15.6 °P from day 6,
  readings before day 6 keep their ABV) and #61 (turn 3 the next day: OG 15.2 → 15.0 °P, volume 29.6 → 44.6 bbl, the
  ledger's extract column, the ABV dip after turn 3); a single turn; no knockout reading yet (OG "—", no ABV); an
  un-checked addition; + Add addition sugar; SG-typed knockouts. Plus the screen payload and Set FG's ABV.
- Vitest for the Targets row's text; Playwright per §14 "OG and eOG" at 1440, 800 × 1154 and 360 × 780 (a double
  batch with a sugar addition). `[TEST-TEMP]` data and cleanup; `impact.ts` couplings (the `Og` module and Calc →
  the D69 specs and D68's recipe math specs).
- Full `mix test` once after your last fix (not 00:00–00:10 Denver), `mix compile --warnings-as-errors`, `pnpm
  typecheck`, `pnpm lint` (0 errors), `vitest`.

## Report

Commits; test counts; per item (1–4) a line or two; screenshots of Targets and the Readings table at the three sizes
saved to `/private/tmp/claude-501/s/940121117052/scratchpad/d69s5-shots/` (not committed); what Stop 6 needs to
render the ledger. `LEAD:` for questions. Keep it short.
