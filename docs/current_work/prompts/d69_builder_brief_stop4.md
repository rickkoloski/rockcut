# D69 builder brief: Stop 4 (Yeast: Add to pitch, plug dumps, harvests)

2026-12-25 · lead → builder.

## Read first

- **Spec (approved):** `docs/current_work/specs/d69_fermentation_spec.md`: §2 (decisions 21–26, 37), **§8**, §11, §12
  (the `plug_dump` behavior, the pitches migration), §14 ("Yeast", and "Staff codes"), §15 (L1, L13, L15).
  Skim the rest; **this brief covers Stop 4 only**.
- **Plan:** `docs/current_work/planning/d69_fermentation_plan.md`: "Shape" (Yeast; Step behaviors), "Stops" (Stop 4),
  "Risks".
- **Stop 3:** the COMPLETE doc's Stop 3 section, its follow-ups, and `prompts/d69_lead_decisions_3_1.md` to `3_3.md`.
  Note from Stop 3: the Log adds a step entry for every checked step after brew day, plug dumps and harvests
  included; if Stop 4 writes its own events for those, skip their step entries the way `Screen.log` skips a
  reading's step.
- **Mock:** `docs/current_work/reference/d69_fermentation_screen_mock.html`: the Yeast stage at the three sizes, and
  Dialogs panels 6 (Add to pitch) and 7 (Plug dump). Copy its layout and words, never its sample data.

Stop after Stop 4 and report. Stop 5 comes as its own brief.

## Where and how

The same rules as Stops 0–3 (`prompts/d69_builder_brief_stop0.md`, "Where and how"; **migrations: write them, stop,
and ask me to run them**; don't leave one in `priv/repo/migrations/` unrun while the server is up). Plus:
- **Reuse, don't copy:** D66's Pitch form (with `amount` empty), D64's Harvest dialog **as it is** (decision 26), D64's
  generation rules and brink / Mother-lot draws, D48's `BatchChanges.add_step/2` and Undo, the one shared check-off
  flow (`flows.checkOff`; the Crash reminder and reading prompts must keep working).
- **D64 and D66 stay green:** run their yeast, harvest, and pitch ExUnit and Playwright before and after the pitches
  migration; brew-day pitches read by turn exactly as today.
- **Not in Stop 4:** the `Og` ledger and eOG (Stop 5); the batch page section, Edit Batch, + Add note (Stop 6); the board
  cards (Stop 7).
- **Playwright:** your new specs in their own herdr tab with `tee -i` and a pwwatch split, twice, green, **then `pnpm
  e2e --changed` once** the same way (Stop 3's Miss came from skipping it). The full local run is mine at the end;
  tell me when you're ready. No run starts 23:00–midnight.

## Do

1. **Pitches data:** the migration per the plan: `brew_turn_pitches.brew_turn_id` nullable, `batch_id` not null and
   backfilled from the turn's batch (stop for me to run it; tell me the backfill count it logged). `TurnPitches`
   keeps reading brew-day pitches by turn; Add to pitch writes with the batch only (L15). Split parts follow D64's
   "parts count the parent's pitches" (L13): say what you did.
2. **The Yeast stage, PITCH:** the brew-day pitch(es) as recorded (D66 / D72, with the planned source), then the Add to
   pitch rows, each with who, when, device, source, and amount. **+ Add to pitch** (panel 6): source (a brink or a
   Mother lot, the planned source first), amount with nothing filled in, when (default now, L10-style bounds), note.
   Draws from the brink or lot as brew-day pitches do; several allowed; generation per D64. Correct / remove per D66,
   until packaged (L1). A `batch_events` row and the Log sentence.
3. **PLUG DUMPS AND HARVESTS:** one row per Plug dump or Yeast harvest step, in day order, several of each.
   - **Plug dump** (panel 7): a plain confirmation, who and when, nothing weighed; it checks off the Gantt step. The
     `plug_dump` behavior from Stop 1 is what the screen keys on.
   - **Yeast harvest:** **Harvest…** opens D64's dialog as it is; the row then shows the result ("Day 10 · Yeast
     harvest · YB3 · 38 lb · US-05 gen 4 · ✓ Harvested 12/25 09:20 · Ana").
   - **+ Plug dump** and **+ Yeast harvest** (decision 37): add the step to the batch today with D48's add step (dated
     today, editable on the Gantt), then complete it (plug dump) or open the Harvest dialog (harvest) in the same flow.
     If the Harvest dialog is cancelled, the added step stays, unchecked (say so in the reply; don't delete it).
     Undo as D48. The Gantt, the board, and the screen agree.
4. **The Log:** Add to pitch, plug dumps, and harvests each say one sentence through `TurnSentences`, with no doubled
   step entry (the Stop 3 note above).
5. **Permissions and the device:** Authz + device rows and parity (§11's "Add to pitch; Plug dump; Yeast harvest; +
   Plug dump / + Yeast harvest" row); staff codes in the 5-minute window.

## Checks

- ExUnit: the backfill (every existing pitch gets its batch), Add to pitch (draws, generation, no turn, several,
  packaged refused, device and non-Brewery refusals, a split part), plug dump check-off, + Plug dump / + Yeast harvest
  (the step added today and checked, the harvest left unchecked on cancel), the Log sentences without doubles, and
  D64 / D66's pitch and harvest suites unchanged.
- Vitest for the Yeast stage's rows and summary; Playwright per §14 "Yeast" at 1440, 800 × 1154 and 360 × 780 (one as
  the brewhouse device with a staff code). `[TEST-TEMP]` data and cleanup; `impact.ts` couplings (pitch and harvest
  code → D64 / D66 / D69 yeast specs).
- Full `mix test` once **after your last fix** (not 00:00–00:10 Denver), `mix compile --warnings-as-errors`, `pnpm
  typecheck`, `pnpm lint` (0 errors), `vitest`.

## Report

Commits; test counts; per item (1–5) a line or two; screenshots of the Yeast stage at the three sizes saved to
`/private/tmp/claude-501/s/940121117052/scratchpad/d69s4-shots/` (not committed); anything Stop 5 should know.
`LEAD:` for questions. Keep it short.
