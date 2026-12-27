# D69 Stop 6: lead decisions 6_1 (fix round before Stop 7)

Do these, then report. Run the new or changed tests on their own (twice for new Playwright). No full run: Stop 7's
`--changed` run is the full check. Long runs go in their own herdr tab with a pwwatch split.

1. **Batches list and Brewery Dashboard columns: switch to the ledger values** (Matt, 2026-12-25).
   - OG = the ledger's blended OG (as on Summary). FG and ABV = Set FG's values, blank until set.
     Ferm start = the batch's day 0 (first knockout).
   - Batches with no ledger or Set FG value (before D69) fall back to their typed `actual_og`, `actual_fg`,
     `actual_abv`, and `ferm_start_date`.
   - Work the values out in one query per page, not one ledger per row (no N+1). The dashboard is a hot screen,
     so add an ExUnit test that counts the queries for a page of batches.
   - Keep the column names. Unit display follows the viewer's setting (°P / SG), as the batch page does.
   - Tests: ExUnit for the fallback and the query count; update the existing list and dashboard Playwright checks.
2. **Tablet Turns table overflow:** at 800 × 1154 the actions column ("Open" / "Show brew log") is cut off at the
   right (`batch-page-tablet.png`). Make it fit: wrap or stack the actions, or drop a column at that width. No
   page-level side scroll. Add a scrollWidth check at 800 to `d69-batch-page`. Fix it even if it predates D69.
3. **"Dry · None" in Log lines** ("Checked … dextrose … Dry · None: 40 lb", "Added … Dry · None 40 lb"): find
   where "None" comes from. If it's a null or blank use being printed, print the stage alone ("Dry") or the right
   label. Check the same sentence on the Log stage and FG History.
4. **"History" (your LEAD item 2):** yes, the Readings stage's FG History. Fermentation entries belong to the batch,
   not a turn, so the turn's History doesn't change.
5. Matt confirmed the held items 1–4 in `planning/d69_held_for_matt.md`. Nothing to do.

Commit locally, add Runs rows to the COMPLETE doc, take new screenshots of the list, the dashboard, and the tablet
batch page into `d69s6-shots/`, and report.
