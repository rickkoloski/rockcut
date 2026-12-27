# D71 builder brief — Stop 4 (S73)

2026-12-06 · lead → builder.

## Stop 3, from the lead's side

Accepted. `production` alone at 4 workers, `--repeat-each=2`, after a reseed each: probes 13 and 14 both
434/434 (17.7 and 18.0 min). The schedule-load transaction fix (`cb6f741`) is in; P13 is in
`production-solo`.

## Read first

- **Spec:** §1 (S73), §2 decision 7, §3.4, §4 U7.
- **Plan:** "Stop 4".
- **D70 record** (`stepwise_results/d70_qa_gate_COMPLETE.md`), "S73: the DEV gate's one exception": the
  trace findings and the four fixes.
- `rockcut-ui/tests/regression/brewery/task-board-phone.spec.ts` (S73 at ~546) and
  `brewery/taskBoardHelpers.ts` (`touchDrag` ~277, `dropSpot` ~174, `frame`).

Same "Where and how" rules as before. **Stop after Stop 4 and report.**

## Do

1. **Fix 3 (per-worker user, its own settings).** `brewery-board` already signs S73 in as its worker's
   brewer1 copy. Around S73, turn **that copy's** Show planned batches off (`PUT /api/me/show_planned_batches`
   as the copy) and restore it in `afterEach` (or the spec's existing settings reset, if it covers it).
   First assert that no planned-batch card is in the Unfinished card or today's list, so the test proves
   the setting took before the drag.
2. **Fix 2 (a sturdier `touchDrag`).**
   - Keep the **target card** (the `before` card, or the list's end when there's none) mid-screen and aim
     at it, instead of first resting until the list's bottom is on screen. Re-read its box on each step;
     the list can scroll while the item is lifted.
   - `dropSpot` reads the order from the DOM (the list's sortable children in document order, or
     `compareDocumentPosition`), not by sorting on `getBoundingClientRect().top` mid-drag.
   - Keep the gesture a real touch drag (CDP touch events), and keep any pause only where the app needs
     it (long-press threshold), with its one-line reason.
3. **Every other `touchDrag` user** in `brewery/` and `tasks/` must stay green. List them in the report.

## Checks

- S73 alone, after a reseed, 3 runs: `npx playwright test --project=brewery-board --no-deps
  regression/brewery/task-board-phone.spec.ts:546 --repeat-each=3`. Ask me for the reseed.
- Every spec that uses `touchDrag` at `--workers=1` (the config's setting for now) once, and the phone
  spec at `--repeat-each=3`.
- `tsc -p tsconfig.e2e.json`, lint (3 known errors only), `selector-log --check`.
- Runs rows for each. (DEV 5 of 5, U7, is at the gate.)

## Report

Commits; how `touchDrag` aims now and how `dropSpot` reads order; S73's runs; the other `touchDrag` specs
and their results; anything surprising.
