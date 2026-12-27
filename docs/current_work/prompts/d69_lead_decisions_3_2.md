# D69 lead decisions: Stop 3, round 2

2026-12-25 · lead → builder. Answers to the Stop 3 report's `LEAD:` questions, and two fixes from the lead's look at
the screenshots (`d69-readings` rerun 08:24, 7/7; shots in the lead's scratchpad).

## Fix

1. **Tablet (800 × 1154): the Readings table is cut off on the right.** The Note column shows "Turn 2 kr" and "from
   the" and stops at the stage's edge; By wraps to five lines ("… on Brewhouse tablet"). Fit the table to the width
   with no sideways scroll: by priority, shorter By ("Staff 2 · Brewhouse" or the first name), the knockout note on
   one line ("Turn 2 knockout" with the chip under it or dropped at this width), and narrower pH / Atten. Add a
   Playwright assertion at 800 × 1154 that the table's right edge is inside the stage (as the phone's "no sideways
   scroll" test does).
2. **Phone (360): the chart's step labels overlap** ("FDHSet temp - 48°" at the top right). Stagger or skip labels
   that would collide (keep the dashed marks); the same rule at every width.

## Answers

3. **Un-checks in the Log: leave them out.** No new event rows; an un-checked step simply has no check-off entry. Note
   it in the COMPLETE doc's follow-ups.
4. **Un-checking a Gravity check keeps its reading: yes.** What was measured stays (Matt's "always saved" rule); the
   reading keeps its step tag. Checking the step off again asks for a reading as usual.
5. **The three browser-test GAPs** (an SG viewer, Set FG's "differ" note with Change… history, FG check Fail →
   retest): carry them to Stop 8's close-out; keep them marked GAP in COVERAGE.md with "Stop 8".

## Checks

`d69-readings` and `d69-ferm-screen` in their own herdr tab with `tee -i` and a pwwatch split, twice, green; Vitest
for the label rule; then **one full `mix test`** (the Stop 3 report's 3,978 rests on a targeted rerun), `pnpm
typecheck`, `pnpm lint`. Save the three readings screenshots to
`/private/tmp/claude-501/s/940121117052/scratchpad/d69s3-shots/` (test-results is wiped by later runs). Commit,
add the Runs rows, and report briefly.
