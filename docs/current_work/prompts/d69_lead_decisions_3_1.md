# D69 lead decisions: Stop 3, round 1

2026-12-25 · lead → builder. Answers to the `LEAD:` in the Stop 3 migration stop. Both migrations ran on the dev DB
(07:27; health 200).

1. **`fermentation_added_lines`, its own table: yes.** The recipe and copy sets stay untouched; the row is the
   batch's total as typed; it links through `fermentation_links`; planned need reads it. `fg_typed_unit` and
   `fg_typed_text` on batches: yes.
2. **Same item on the same day as a recipe line:** summed into that line **while it's unchecked**, and the line says
   so ("4 lb · 2 turns × 1.5 lb + 1 lb added"); Remove from this batch on the added part takes only the added
   amount away. **If that line is already checked**, refuse with a sentence that points to the fix: "Citra T90 is
   already checked on day 9. To record more, use its ⋮ → Correct amount, lot, or time added…". ExUnit for both.
3. **A parent batch with split parts:** refuse + Add addition with "Add it on a part (#57.1 or #57.2)"; hide the
   button on the parent's screen. OK.

Go on with item 0, then 1–7.
