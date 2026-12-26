# D69 QA fix 3 (local QA recheck 2)

Recheck 2 (`stepwise_results/d69_local_qa_recheck2_report.md`) confirmed these fixed: gaps 1, 17, 18, 19, and 20, the
ABV format, the eOG Log names, and "Draft 1 made · Open". It found gaps 22–26. The rules, tests, and record are as
in QA fix 2: one commit per gap, a test that fails before and passes after, and a "QA fix 3" section with Runs rows.
No push, merge, rebase, stash, or checkout. Ask the lead for any migration. Every Playwright run goes in its own herdr
tab. Reseed before a full run.

## Must-fix

1. **GAP 25: Ferm Start on the Batches list and Dashboard is today when the turn has no knockout start time.** The
   screen counts day 0 from the brew date then. Matt's decision: Ferm Start = the screen's day 0. Make the list's and
   Dashboard's Ferm Start come from the same function as the screen's day 0 (keeping the list's query count). Test:
   a batch with no knockout start, both from the API and in Playwright (list and Dashboard match the screen's day).
   Add a Miss row: why 6_1's column test didn't catch it.

## Should-fix

2. **GAP 22: on the device, a retried single-line Check that saved still shows "Not saved · Retry"** until a reload.
   The desktop clears it, and so does the device's 3-line group. Find the device-only path (the staff-code wrapper
   on a single line?) and clear the state on a 200 replay. Playwright: on the device, a lost answer on a single line
   ends showing no "Not saved".
3. **GAP 24: a split parent's batch page Recipe table drops a + Add addition line checked before the split.** It
   should list it as an unsplit batch does ("Added 50 mL · 50 mL"). Check the parent's Fermentation screen too: a
   checked line on the parent should still show somewhere on the parent (its day stage, read-only). Say what you
   chose. Test: ExUnit for the batch recipe payload, and Playwright for the parent's Recipe table.
4. **GAP 26: an overdue + Add addition whose lot isn't On-site gets no Gantt flag and no board card.** L17: a past use
   day still flagged stays on today, with Move…. Recipe lines do this (check), but added lines don't. Use the same
   rule. Test: ExUnit (overdue added line, Warehouse-only lot → flag and card on today), and the board spec.

## Minor (fix)

5. **GAP 23:** `PATCH /api/production/fermentation_checks/:id` with a non-number amount → 500. Return a 422 with a
   sentence, as the other malformed requests do. While there, send every number field on the fermentation routes
   through the same check.
6. **Undo split Log:** the merged parent's Log doesn't show the parts' own entries (part 1's "Added … Coriander 1 oz").
   Show them on the parent after Undo split, or add one Log line on Undo split that names what came back. Pick the
   simpler.

## Not gaps or no change

- The Correct… dialog's Amount keeping what that tab typed after a 409 (the Checked line shows the stored value):
  OK.
- Not-ready cards following the Gantt flag lead time: OK.
- `undo_start` refused as brewer1 on turns brewer1 started: D66 territory. Check quickly why (who started those turns
  in QA's script?) and write one line in the record. Don't change it unless it's a D69 regression.
- The brand page's general edit button has no accessible name: note it as a carry item and don't fix.

## When done

mix test, vitest, typecheck, lint, the targeted d69-* and d72-* specs twice, then a reseed and `pnpm e2e --changed`.
Report per gap and stop.
