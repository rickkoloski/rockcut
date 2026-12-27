# D66 builder brief: Stop 6, part 1 (COVERAGE, run docs, record)

2026-12-16 · lead → builder.

## Stop 5, from the lead's side

Accepted and pushed (`d66-brew-day` at `be1d4290`). The full local run after Stop 5 (16:11, 50.7 min,
`e2e-results/20261216-161147/`) had 3 stale tests, which you fixed. **The lead now runs the full local gate
again** on the same tree while you do this stop.

**Don't change app code, seeds, migrations or specs**, and don't restart, reseed or run Playwright: the
lead's run uses the dev DB and the dev servers. This stop is docs and reading only. If you find a real gap
in a spec while writing COVERAGE, list it in the report; the lead decides.

## Read first

- Spec `docs/current_work/specs/d66_brew_day_spec.md` §15 (persona scenarios, every group including Stop 0)
  and §3 (the carry-ins, each with its task).
- Record `docs/current_work/stepwise_results/d66_brew_day_COMPLETE.md`: every stop's section and its notes
  for QA.
- `rockcut-ui/tests/COVERAGE.md`, `rockcut-ui/tests/RUNNING.md`, `rockcut-ui/tests/impact.ts`.

## Do

1. **`rockcut-ui/tests/COVERAGE.md`:** add D66's scenarios (every bullet of §15, and each §3 carry-in by
   task number) and which spec file and test covers each. Mark any scenario covered only by ExUnit, or not
   at all, and say why. The QA agent works from the uncovered ones first.
2. **`rockcut-ui/tests/RUNNING.md`:** audit what D66 changed (new specs, `SHARED_STATE` rows, couplings,
   the yeast spec's cleanup through Add yeast's Remove, Undo start cleanup, the per-worker brinks, the
   person's °P setting the readings spec resets, `--no-deps` when running one project, the lead running
   migrations). Fix anything stale.
3. **`docs/process/three_environment_workflow.md`:** only if a gate step changed. Say if none did.
4. **COMPLETE record:**
   - a **"Commit → ready"** line placeholder at the top for the lead to fill at the gate;
   - fill the "Implementation Details" and "Testing" stubs (short: point to the stop sections);
   - **"Follow-Up Items":** what D66 leaves for later, each with where it goes: D69 (dry hop and fermenter
     check-off, fermentation readings, the old log entry gravity / temp / pH fields, retroactive OG), the
     653+ Playwright selector warnings (spec §12's test sweep after D66), the `d64` :201 and :298 ECONNRESET
     watch, the batch page's 121-query read (mostly plant-wide Need; watch on DEV), and anything else the
     stop sections left open;
   - **"Tasks to close at merge":** 3856, 4084 (lint 0 errors), 4986, 4987, 4989, 5203, 5910, 6302, 6303,
     6503, 6507, 6711, 6712, 6895–6899. For 4989 and 5203, say what of each task D66 did and whether
     anything outside the batch screens remains (the handoff asks the lead to check the non-batch halves
     before closing them).
   - a **QA tap-through list** for the local QA agent: every screen D66 added or changed, how to reach it
     by tapping from Home (no typed URLs), and which persona or device.
5. Don't touch CLAUDE.md (close-out only).

## Checks

Every path, function, spec and test name the docs mention exists (grep each). One or two commits, docs only.

## Report

The commits; per doc, two lines on what changed; the uncovered scenarios; 4989's and 5203's remaining
halves; anything stale you left alone and why.
