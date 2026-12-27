# D69 lead decisions: Stop 3, round 3

2026-12-25 · lead → builder. The Stop 3 full local run (08:37, `e2e-results/20261225-083725/`): 1,367 passed, **1
failed**, `tests/regression/production/steps.spec.ts:98` P34. It checks off "Set temp - 58°", the step that starts
the Crash phase, on a batch with no FG; Stop 3's Crash reminder (spec §6.3, `steps.ex:893`) now asks "Set FG… /
Check off anyway", so `step-dialog` stays open. The app is right; the test predates the reminder. Fails alone every
time (the lead reran it).

1. **Fix the test:** assert the reminder appears ("No FG yet"), pick **Check off anyway**, then the existing
   assertions (snack, tank status). Don't set FG in the test.
2. **Find the others:** search every spec (and ExUnit) that checks off a Crash-phase step on a batch with no FG,
   from the Gantt, the board, or the device, and update each the same way. List them in the report.
3. **`impact.ts`:** this was a **Miss** (your fix-loop runs didn't select `steps.spec.ts`). Add couplings so a change
   to the check-off flow (`flows.checkOff`, the step dialog's check-off) or to the Crash rule selects the specs that
   check off steps (`steps`, the board's linked-task check-off, the device's). Note the why in the entry.
4. **Runs:** the updated specs in their own herdr tab with `tee -i` and a pwwatch split, twice, green; then
   `pnpm e2e --changed` once in the same way (not 23:00–midnight). Commit, add the Runs rows, report briefly.
