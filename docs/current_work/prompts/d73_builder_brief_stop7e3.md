# D73 builder brief: Stop 7e, part 3 (a refused check-off)

2027-01-01 · lead → builder. Matt's answer to your question: yes, check-off lines get fault A's fix. Continue from Stop 7e; same rules. Keep it small.

**Seen (yours):** checking off 2,000,000 lb is refused, "That amount is too large." shows only in the top banner, and the line says nothing. A future
Added at does the same (from the code only; confirm it).

- **Required:** the line says "Not saved" with the API's reason, scrolled into view as in gap 16, and not repeated in the top banner. What was typed
  (amount, sacks, lot, Added at) stays. Check stays there to try again, and there's no Retry.
- The reason goes when the person changes what's in the line, or checks again. Leaving the page asks first while a refused check-off is there.
  Putting the line back to what it was clears both, and sends nothing.
- A refusal that isn't about the values (the turn was un-started, or the batch is packaged) keeps its banner, as for the readings.
- Someone else's check, a lost save and its Retry, and a cancelled staff code stay as they are. So do the Check off and Correct dialogs, which
  already show their own reason.
- **All check-off lines:** ingredients, salts, and lines added on brew day.
- **Where (lead):** `save` in `turn/TurnScreen.tsx` drops the line's state and calls `refused(err)`. The pitch and un-check use `save` too: if the pitch has
  the same fault, tell me before changing it.
- **Not in this fix:** 7366 (a check-off changed after a lost reply).

**Tests,** seen failing first, in `d73-stop7e.spec.ts`: an amount too large, then a good one; a future Added at; a salt; put back; leaving asks; the
turn un-started. Desktop, the tablet with a staff code, and in view at 1440 and 360. Read back what's stored, and count the Log lines.

**Checks:** typecheck, lint, vitest, build, the selector log check, the dry run, and Playwright with `--no-deps` in its own tab: every `d73-*`, `d72-*`, and
`d66-*` spec in `production`. No `--changed` and no full suite: I start that right after my check. Close your tab when the runs end.

Update the Stop 7e section and Runs, commit, and report briefly **after your runs have finished**.
