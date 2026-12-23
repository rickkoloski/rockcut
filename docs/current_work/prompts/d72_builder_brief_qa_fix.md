# D72 builder brief: local QA fixes (Stop 6a)

2026-12-22 · lead → builder.

## Where things are

Stops 0–5 are done and the local gate was green (1,324 / 0 / 0 on `501a8bff`). The independent local QA
pass finished **fail: 3 must-fix, 6 should-fix, and 4 minor** gaps. The report is
`docs/current_work/stepwise_results/d72_local_qa_report.md`. Read it in full: each gap gives path, expected,
observed, and repro. **Matt's decision: fix all 13.**

The lead reseeded local before this brief, so QA's `[TEST-TEMP]` batches are gone (if the reseed failed, I'll
say so in the prompt). Branch `d72-turn-screen`; same "Where and how" rules as Stops 0–5.

- **Migrations:** commit alone, then stop for me (I migrate and restart).
- **Playwright:** your own specs and `pnpm e2e --changed` only, never the full suite (I run it after this).
  Don't start a run between 23:00 and midnight Denver. Don't `mix compile --force` while Playwright runs.
- **Checks:** `pnpm typecheck` (not `pnpm tsc --noEmit`). Don't run repo-wide `mix format`.
- **Not a gap, don't touch:** two turns running at once; timers and the alarm follow the turn on screen.

## Fix

Each fix gets a test that fails before it and passes after (ExUnit, vitest and/or Playwright), and a line
in the COMPLETE doc's new "Local QA fixes" section: gap, cause, fix, test, commit. Update
`tests/COVERAGE.md` "D72" where a GAP row gets a test.

### Must-fix

1. **Gap 1: Targets "under recipe" measures against the brand target.** "N under recipe" must compare the
   projected IBU with the recipe's expected IBU. If the row is meant to show the brand gap too, label it
   so (say which you chose). Check every place this figure shows (desktop, tablet, phone Targets; batch
   page; Brew Log) uses one calculation.
10. **Gap 10: the bittering prompt's weight counts the turn's one-off changes.** The suggested default is a
    change to the **recipe**, so it must come from the recipe's lines (with the new lot's alpha on the
    bittering hop), not from this turn's swaps or "this turn only" Changes. Same recipe + same lot change
    → the same weight on every batch (QA: 0.7 lb on C and D vs 1.2 lb on B; the 1.2 is right). Test: QA's
    repro (a this-turn-only hop swap, then the lot change) suggests the same weight as a turn with no swap.
13. **Gap 13: Undo start offered, refused with a bare "Forbidden".** brewer1 sees Undo start on a turn the
    brewhouse device started (a staff code held), and the API answers 403. Decide from the spec and D66
    §11 who may undo a start (and say which): either the API allows it for any Brewery member (then the
    422 business rules apply as for breweryMgr), or the UI hides it for whoever the API refuses. Either
    way, no screen may show a raw "Forbidden": a refused action gets a sentence. Add parity rows.

### Should-fix

3. **Gap 3: after flame out, NEXT and the line countdowns keep counting** to boil additions. Once flame out
   is recorded, boil additions stop counting down and NEXT moves on to post-boil (or "—").
4. **Gap 4: tablet controls under 48 px** (decision 37 / §4.1): Back 40, bell 44, Targets 32, turn menu
   items 36, dialog buttons 36, inputs 40, lot link 32. Every touch target on the tablet layout ≥ 48 px,
   including dialogs opened from the turn screen. Extend the `d72-shell` tablet test to measure them.
5. **Gap 5: phone Back with the turn menu (⋮) open leaves the turn screen.** Back closes the menu and stays,
   like Change, History, and Link a source.
7. **Gap 7: the Pitch form doesn't open on a planned lot picked from "Other strains…".** It must preselect
   the planned source whatever list it came from (brink, recipe strain's lot, other strain's lot).
9. **Gap 9: while a reading field has focus, no live refresh is applied at all** (40 s+ in QA). §9 / L11
   protect only the field being typed in (and Saving / Not saved lines): apply everything else on each
   refresh, so another person's check shows within 15 s while the typed value is kept. Extend the
   `d72-shell` two-context test to keep the field focused while the other context checks.
12. **Gap 12: 7098 isn't fixed.** OG typed 14.22 is stored with `decimals: null` and shows "14.2" in the
    Turn log, History, batch Log and Brew Log (and "14.2 → 14.2" for a change to 14.2). °P must show as
    typed (14.22 stays 14.22, 14.2 stays 14.2) everywhere, for every gravity reading and correction path
    (the reading input, Edit on a finished turn, the device). Find why `decimals` isn't set on this path;
    the Stop 0 test evidently covers a different one.

### Minor

2. **Gap 2: Mash and Lauter chips say "Done"** with lines and readings left ("0 of 28 readings · 10 readings
   not recorded · Done"). Done only when the stage's lines and readings are in. Also "all 1 lines in" →
   singular.
6. **Gap 6: phone, Back → "Not saved" → Stay leaves the batch page's URL** in the address bar. Stay keeps the
   turn's URL (as on desktop).
8. **Gap 8: "9095 billion"** → "9,095 billion"; check the other cell and weight figures use grouping.
11. **Gap 11: the Make a draft dialog says "scaled to the recipe's yield"** but the draft is (correctly)
    unscaled. Fix the copy.

## Before you stop

- ExUnit and vitest all green; `pnpm typecheck` and lint clean; your D72 specs plus `pnpm e2e --changed`
  green twice.
- The COMPLETE doc: the "Local QA fixes" table and the Runs table.
- Reply with the commits, what you chose for gaps 1 and 13, anything you couldn't fix, and anything I need to
  migrate or restart. Then I run the full local gate and a QA recheck.
