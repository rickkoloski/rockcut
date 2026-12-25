# D69 lead decisions: Stop 1, round 1

2026-12-25 · lead → builder. Answers to the three `LEAD:` questions in the Stop 1 report.

1. **One `batch_events` row per group check, its lines in the payload; one row per correct / un-check.** Keep it.
   The spec's done line is one sentence for the group ("✓ All 3 added 12/18 09:10 · Staff 2"); History and the Log
   name each line from the payload.

2. **Un-checking an addition step on the Gantt leaves its line checks and stock as they are.** Keep it: the hops went
   in, and the record of what was drawn stands. But say so: the Gantt's un-check (and its Undo) tells the person in
   one line, "FDH's 3 checked lines stay checked; un-check them on the Fermentation screen." (until Stop 2 the screen
   doesn't exist: "…; un-check them from the batch" is fine for now, with a `TODO(D69 Stop 2)`). While the step is
   open and every line is checked, checking the step off again works as today with no lines question. ExUnit for
   both.

3. **When the step's own check-off is refused (order rules), the line check stands; it never rolls back.** Matt's
   rule: what was done is always saved (a brew is always saved; D66). The line is checked, its stock drawn and its
   event written; the step stays open, and the reply carries the refusal sentence so the screen can say "Checked.
   FDH stays open: <the refusal's sentence>". `move_only` for the auto check-off is right. ExUnit: a line check whose
   step can't be checked off (a step before it not done, per the order rules) keeps the line checked, the stock
   drawn, and the step open with the sentence in the reply.

Then: re-run the tests you touched, the full `mix test` once (not 00:00–00:10 Denver: D72's `d72_added_at_test` reads
"10 minutes ago" as today), commit, and tell me you're ready for my full local Playwright run.
