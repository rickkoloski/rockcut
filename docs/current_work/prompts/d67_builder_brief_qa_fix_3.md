# D67 builder brief: QA recheck 1 gaps

2026-12-15 · lead → builder.

QA recheck 1 (`~/src/rockcut-d67-qa/results/d67_qa_recheck1_report.md`, read gaps 12 and 13): **pass with
gaps**. R1–R10 pass; no new gaps beyond these. The R10 case "discard a draft a brew turn names" couldn't be
set up (a turn can't name a draft: the picker offers published only, the API 422s), so it's not a live path.

1. **Gap 12 (should-fix):** a stale **Set volume to …** fix (the volume-mismatch flag's button) gets the 409
   but shows no sentence; the dialog just refreshes. Show the same sentence the batch dialog shows for a
   stale save, then refresh. Check every fix button that writes a batch with the version (and any other
   409-capable write the flag fixes make) for the same gap. Test: the two-session repro
   (`~/src/rockcut-d67-qa/scripts/q13b.js setvolume <batchId>` shows the shape).
2. **Gap 13 (minor):** Brewery → Dashboard → **Active Batches** and **Completed** both open the same
   unfiltered Batches list. Each opens the list filtered to its own batches (the counts match the rows), with
   a way back to all.
3. **Cleanup:** QA left an active `[TEST-TEMP] QA Loc` stock location holding 8 lb of a `[TEST-TEMP]` hop.
   Check that `mix rockcut.synthetic.setup` removes (or deactivates and empties) a `[TEST-TEMP]` location
   that still holds stock of `[TEST-TEMP]` lots; if it doesn't, extend the cleanup stage and test it. Don't
   touch the row by hand; I reseed before the full run.

Tests for each; run the touched specs with `--repeat-each=2`; `pnpm typecheck`, lint (3 known), vitest,
`selector-log --check`; a "Local QA fixes" row per gap in the COMPLETE doc; commit; report. Same "Where and
how" rules.
