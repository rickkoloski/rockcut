# D69 builder brief: Stop 7 (task board warnings)

2026-12-25 · lead → builder.

## Read first

- **Spec (approved):** `docs/current_work/specs/d69_fermentation_spec.md`: §2 (decisions 31, 32), **§10**, §11 (the
  warning cards row), §14 ("Task board"), §15 (L17, L18). Skim the rest; **this brief covers Stop 7 only**.
- **Plan:** `docs/current_work/planning/d69_fermentation_plan.md`: "Shape" (Task board warnings), "Stops" (Stop 7),
  "Risks".
- **Earlier stops:** the COMPLETE doc and `prompts/d69_lead_decisions_2_1.md` #4 (the board task's "Open Fermentation"
  Playwright moved here).
- **Mock:** `docs/current_work/reference/d69_fermentation_screen_mock.html`: the **Task board** view. Copy its layout
  and words, never its sample data.

Stop after Stop 7 and report. Stop 8 comes as its own brief.

## Where and how

The same rules as Stops 0–6 (`prompts/d69_builder_brief_stop0.md`, "Where and how"; migrations: write them, stop, and
ask me to run them; none is expected). Plus:
- **Reuse, don't recompute:** the cards come from D67's `Flags.compute/2` (`ingredient_short`, `not_ready_to_use`) as
  the Gantt shows them, signed-off flags excluded; the fix buttons open the Gantt flag's own fix dialogs (from
  `flows.tsx`). No new flag logic.
- **Board load cost:** the board loads often (and on every tablet). Compute warnings for the board's visible range in
  a fixed number of queries; add an ExUnit query-count cap like D67's `need_input_test`.
- **Not in Stop 7:** reseed and close-out (Stop 8).
- **Playwright:** your new specs in their own herdr tab with `tee -i` and a pwwatch split, twice, green, **then `pnpm
  e2e --changed` once** the same way. The full local run is mine at the end; tell me when you're ready. No run
  starts 23:00–midnight.

## Do

1. **`Warnings.for_board/4`** (Brewery only): one card per flag per use day (brew days, dry hop and fermenter days);
   its day = use day − 1; on the use day it moves there ("Showing since Tue 12/22"); a past use day still flagged
   stays on today (L17); never twice. Pencilled batches have no flags, so no cards; the board's planned-batch
   setting applies. `board/5` adds `warnings` for the Brewery board only.
2. **The cards** on `TaskBoard.tsx`: amber, not `TaskCard`; two short lines ("⚠ #57 dry hop today" / "Mosaic not
   On-site") and the flag's fix button(s) (**Move…**; **Order…** **Substitute…**); the full sentence as a hover note
   (a tap on the tablet); tapping the card opens the batch. Not tickable, draggable, or archivable; no
   notification. Hide shifts and the board settings don't hide them. Phone width (one day and the vertical
   all-days view) and the tablet.
3. **Clearing:** a card goes when its Gantt flag clears or is signed off, on the board's next refresh. After a fix
   from the card, refresh the board at once.
4. **The device:** the brewhouse device sees the cards; fix buttons ask for a staff code (5-minute window; L18). A
   Taproom tablet and the other boards: none.
5. **Carried from Stop 2:** a Playwright check that the linked board task's **Open Fermentation** opens the screen.

## Checks

- ExUnit: card days (day before, moved to the use day with "since", past and still flagged on today, never twice),
  both kinds, a signed-off flag (no card), a pencilled batch (none), other boards (none), the query-count cap, and the
  device rows.
- Vitest for the card text; Playwright per §14 "Task board" (time set with the harness's clock helpers as other
  board specs do) at 1440, 800 × 1154 (the brewhouse device with a staff code), and 360 × 780, plus item 5.
  `[TEST-TEMP]` data and cleanup; `impact.ts` couplings (Flags, `tasks.ex` board, `TaskBoard.tsx` → the board specs
  and D67's flag specs).
- Full `mix test` once after your last fix (not 00:00–00:10 Denver), `mix compile --warnings-as-errors`, `pnpm
  typecheck`, `pnpm lint` (0 errors), `vitest`.

## Report

Commits; test counts; per item (1–5) a line or two; screenshots of the board with cards at the three sizes saved to
`/private/tmp/claude-501/s/940121117052/scratchpad/d69s7-shots/` (not committed). `LEAD:` for questions. Keep it
short.
