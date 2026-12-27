# D69 builder brief: Stop 2 (the Fermentation screen and the groups)

2026-12-25 · lead → builder.

## Read first

- **Spec (approved):** `docs/current_work/specs/d69_fermentation_spec.md`: §2 (decisions 1, 4–7, 27–30, 40), **§4**,
  **§5**, §11, §14 ("The screen", "Additions", "Staff codes", "Two people"), §15 (L1, L2, L5, L7, L8, L13, L19).
  Skim the rest; **this brief covers Stop 2 only**.
- **Plan:** `docs/current_work/planning/d69_fermentation_plan.md`: "Where things are", "Shape" (New module and screen,
  Line ↔ step link, Additions and stock, Permissions), "Stops" (Stop 2), "Risks".
- **Stop 1:** the COMPLETE doc's Stop 1 section and `prompts/d69_lead_decisions_1_1.md` (what you built:
  `Fermentation.Checks.lines/1`, the routes, `batch_events`, the `TODO(D69 Stop 2)` notes).
- **Mock:** `docs/current_work/reference/d69_fermentation_screen_mock.html`: the Desktop 1440, Brewhouse tablet 800 ×
  1154 and Phone 360 views (Matt approved them on all devices), Dialogs panels 3 and 5. Copy its layout and words,
  never its sample data.

Stop after Stop 2 and report. Stop 3 comes as its own brief.

## Where and how

The same rules as Stops 0 and 1 (`prompts/d69_builder_brief_stop0.md`, "Where and how"; migrations: write, stop, ask
me to run them). Plus:
- **Reuse D72's blocks**, don't copy them: the Stage, the line row and its ⋮ menu, `TargetsTable`, live refresh and its
  edit guard, `useLayout`, `touchTheme`, the sentence writer. If one needs a small change to serve both screens,
  make it in place and keep D66/D72's tests green.
- **Not in Stop 2:** readings, the chart, Set FG, Gravity check / FG check forms (Stop 3); Add to pitch, plug dumps,
  harvests (Stop 4); the OG / eOG ledger (Stop 5; Targets "This batch" shows what exists today, OG from the turns'
  knockouts, with eOG / FG / ABV as "—" until then); the batch page's Fermentation section, Edit Batch, and + Add
  note (Stop 6); the task board cards (Stop 7). The **Readings** and **Yeast** stages appear in their place in the
  order with a one-line summary of what exists (the turns' knockout rows; the brew-day pitch) and nothing to add yet.
- **Playwright:** your new specs in their own herdr tab with `tee -i` and a pwwatch split, twice, green. The full local
  run is mine at the end; tell me when you're ready. No run starts 23:00–midnight.

## Do

1. **Payload:** `Fermentation.Screen` (one GET, `/api/batches/:id/fermentation`): the batch (number, brand, tank,
   status, first brew day, split part), Day N (L2), the Gantt's phase (`TankStatus.phase_on/3`), the latest Set temp
   done, the today box and NEXT (the next undone step, its day and set temp), Targets rows (Brand target, Recipe
   expected, This batch as far as Stop 2 can), and the stages: Log, Readings and Yeast summaries, and one day stage
   per day with a Gantt step or additions (not plug dumps or harvests), each with its step(s), its groups (dry hops,
   fermentables, spices) and process-aid lines from `Checks.lines/1`, summed over the brewed turns with per-turn
   parts ("2 turns × 2 lb", "2 + 2.5 lb"), each line's lots and state, "Not on the Gantt" lines, and what's due or
   overdue (decision 27). Available once Brew day is checked off; read-only once packaged (L1). Authz + device rows.
2. **The screen:** `/brewery/batches/:id/fermentation`, `pages/batches/fermentation/` per the plan: the fixed header
   (title row with phase and the Fermenting chip; **+ Add reading** is left out until Stop 3), the two black boxes, Targets (open on desktop, minimized
   on tablet and phone, remembered for the session), the stages in order with D72's open rules (Readings and today's
   stage open; green Now chip and border), red stage names (only the name), and live refresh (12 s, D72's guard).
   Three layouts as mocked: desktop, tablet (D72's two-row header, 48 px targets, lot under the name), phone (stacked
   header, the two boxes side by side, Targets as a sideways table, lines as cards).
3. **Groups and checks** (spec §5.2): a group block ("Primary dry hop · 3 hops · 6.5 lb"), each line pre-ticked with
   its lot and amount and its own ⋮ (Change amount or lot…, Remove from this batch, and Correct amount, lot, or time
   added… once checked); one Added at; "Check all 3 · 6.5 lb" counting down as lines are unticked; the done line ("✓
   All 3 added 12/18 09:10 · Staff 2 on Brewhouse") with a ✓ by each line. Process aids one row with their own Check.
   The reply's held sentence (lead decision 1_1 #3) shows under the group: "Checked. FDH stays open: …".
4. **Not on the Gantt:** the line shows in its day stage with that tag and **+ Add to the Gantt** (adds a Dry hop or
   Addition step that day with D48's add step, then `Links.sync!`); it can be checked either way (L5).
5. **The ways in:** the Gantt step dialog's **Open the Fermentation screen** (panel 3; replace the `TODO(D69 Stop 2)`s,
   and make the un-check note say "on the Fermentation screen"), the linked board task, and a plain **Open
   Fermentation** button on the batch page (the full section is Stop 6). The brewhouse device reaches it the same way.
6. **Staff codes** (decision 40): the default `ACTING_IDLE_MS` (5 min) session, not the turn screen's 30 min hold.
   Every write asks once per window; "Acting as … · Done" as on the boards.
7. **Split parts** (L13): a part has its own screen with its share; the parent of a split shows its parts' links.

## Checks

- ExUnit for the payload (stages, groups, summed lines with brewed turns only, due / overdue, Not on the Gantt, a
  split part, read-only once packaged, device and non-Brewery refusals); Vitest for `fermStages.ts` (stage order,
  open rules, red names, summaries, the countdown text); Playwright per §14's "The screen", "Additions" (group check,
  untick, ⋮ change, correct, Not on the Gantt, the Gantt's Check all and Open the Fermentation screen, a moved FDH),
  "Staff codes" and "Two people", at 1440, 800 × 1154 and 360 × 780. `[TEST-TEMP]` data and cleanup; `impact.ts`
  couplings for the new specs.
- Full `mix test` once (not 00:00–00:10 Denver), `mix compile --warnings-as-errors`, `pnpm typecheck`, `pnpm lint`
  (0 errors), `vitest`.

## Report

Commits; test counts; per item (1–7) a line or two; which D72 blocks you reused and anything you changed in them;
screenshots' paths at the three sizes (from your Playwright runs; under `rockcut-ui/test-results/` or a scratch
folder, not committed); anything Stop 3 should know. `LEAD:` for questions. Keep it short.
