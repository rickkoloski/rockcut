# D69 lead decisions: Stop 5, round 1

2026-12-25 · lead → builder. From the lead's look at the Stop 5 screenshots (`d69s5-shots/`). The ledger's numbers
and each reading's ABV on the eOG in force then are right (1.2 % before turn 2's knockout, 0.9 % after it, 2.1 %
after the dextrose).

1. **Phone (360): the OG ledger note is wider than the screen** (`og-targets-phone.png` is 617 px wide: the page
   scrolls sideways). At phone width, fit it to the viewport: wrap the item name ("Turn 1 knockout", an addition's
   short name), and drop the When column's date or the Extract column if it still doesn't fit; or open it as a
   bottom sheet. Add a Playwright check at 360 × 780 that opening the note leaves no sideways scroll.
2. **Your `--changed` run (the full suite, on `e379b4d6`) counts as Stop 5's full local check** if it's green; the
   lead won't run a second full suite. After the fix: `d69-og` and `d69-readings` twice in their own herdr tab with
   a pwwatch split; no new full run for a one-component fix.

Commit, add the Runs rows, save the new phone shot to `d69s5-shots/`, report briefly.
