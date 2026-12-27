# D69 lead decisions: Stop 4, round 1

2026-12-25 · lead → builder. Answers to the Stop 4 report's `LEAD:` questions. Matt is away; 2 and 3 are lead
defaults he'll confirm or change (`planning/d69_held_for_matt.md`).

1. **Reseed before the full run:** done (12:3x, `mix rockcut.synthetic.setup`; 926 `[TEST-TEMP]` products → 0).
   **The leak:** D72's specs (`d72-6e…`, `d72-stop7b…`) leave about 27 `[TEST-TEMP]` water salts per full run, and
   `recipes/stop7:698` then fails. Fix their cleanup in **Stop 8** (close-out), with a check that a full run leaves
   no `[TEST-TEMP]` products behind. Keep it in the follow-ups.
2. **Add to pitch takes a day, not a time: OK** (D66's pitches are dated the same way, `pitched_on`). The row shows
   the save time only when saved that day, as you built.
3. **Add to pitch doesn't lower the turn screen's "more needed": right.** That's the brew-day pitch against its
   target; a later Add to pitch is extra yeast after a slow start, not part of brew day's pitch.
