# D69 lead decisions: Stop 2, round 1

2026-12-25 · lead → builder. Answers to the `LEAD:` questions in the Stop 2 report. Do 2 at the start of Stop 3.

1. **The read at `/api/production/batches/:id/fermentation`:** OK, next to Stop 1's routes. The spec and plan say
   `/api/batches/…`; the COMPLETE doc notes the real path.
2. **Gantt step check-offs in the Log stage: yes.** Spec §4.3 lists check-offs; the mock's Log shows them. Read-side
   only: the Log stage merges the batch's fermentation-period step check-offs and un-checks (who, device, when, from
   the step and its existing History, no new events) with notes and `batch_events`, newest first, in
   `TurnSentences`' words ("Checked off Crash · Staff 2 on Brewhouse"). Brew day and steps before it stay out. ExUnit
   and one Playwright assertion.
3. **"+ Add addition" (in the mock, not in the spec):** waiting on Matt. Don't build it until the Stop 3 brief says.
4. **The board task's "Open Fermentation" in Playwright:** Stop 7, as you proposed.
