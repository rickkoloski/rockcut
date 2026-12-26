# D69 QA fix 4 (local QA recheck 3: DONE pass)

Recheck 3 (`stepwise_results/d69_local_qa_recheck3_report.md`) passed. Gaps 22–26, the Undo split Log, and a regression
of gaps 1, 19, and 20 are confirmed. Two small items are left before DEV. The rules are as in QA fix 3, with a "QA fix
4" section in the record. There's no QA recheck after this: the DEV QA covers it, so each fix needs a test that
fails before and passes after.

1. **GAP 27 (minor):** with no knockout start typed, the Readings knockout row (and `knockouts[].date`) is dated
   when the OG was typed, not on the brew day. Date it the way day 0 is dated (gap 25's function): the brew date,
   with the knockout start time if typed. If there's no time, show the date only. Check the chart puts it at day 0.
   Test: ExUnit for the payload, and Playwright or vitest for the row.
2. **Split past an overdue step (QA observation):** #51 was split after its PDH use day. The parent kept the overdue
   PDH step with no lines, and the parts' copies of its lines had `step_id: null` ("Not on the Gantt"). Undo split put
   them back. Find out:
   - whether recipe lines and + Add addition lines both do this;
   - whether it came from D69 (gap 19's copy) or from develop's split code (D48/D67);
   - what a brewer then sees: can the parts' lines still be checked, does the parent's empty step ever check itself
     off, and are the board and Gantt right?

   If D69 caused it, or it leaves a line that can't be checked or a step that can't finish, fix it so the parts'
   lines link to the parts' copies of the step (or whatever the split code does for steps that aren't overdue), and
   test it. If it's pre-existing and harmless, write it up in the record as pre-existing, with no change.

Not gaps: the device retry asking for the code again (it's reasonable), and the HTML 404 on
`GET /api/batches/<deleted id>` (the dev debug page; prod renders JSON. Confirm in one line from config).

When done: mix test, vitest, typecheck, lint, the targeted d69-* and d72-* specs twice, then a reseed and
`pnpm e2e --changed`. Report and stop.
