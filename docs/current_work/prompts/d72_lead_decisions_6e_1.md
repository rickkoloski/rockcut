# D72 Stop 6e: lead decisions 1 (2026-12-23, Matt)

The new hop widths (Lot / AA 26%, Hop 23%) clip long names even at 6 px ("Hallertau Mittelfrüh T90 Pellet" by 9 px).
Matt's decisions:

1. **Keep the widths.** Lot / AA 26%, Hop 23%, Lb 20%, When 15%, Calc 8%, Act 8%.
2. **Brew Log only: show the hop form short.** "T90 Pellet" → **"T90"** (T90 always means pellet), "Cryo" stays
   "Cryo", "Whole leaf" → **"Leaf"**. The hop row reads "Hallertau Mittelfrüh T90". The form stays "T90 Pellet"
   everywhere else (products, ordering, inventory, the turn screen): no data change, no migration.
   Apply it wherever the Brew Log prints a hop's form (the hop table; check the steps and notes too).
3. **Drop "AA" from the lot text** on the Brew Log: "HA2 · 15.0% AA" → "HA2 · 15.0%" (the header says "Lot / AA").
4. Then the brew-log fit tests: nothing cut off at 6 px with the seeded names, at the new widths. Report the smallest
   font any hop or lot cell needs (the `[SEED] Sample` test names included), and whether every seeded recipe still fits
   one page.

Still open with Matt (don't change yet): the brand field label ("Target Effective OG (°P)" kept for now), the turn
screen's kettle fill order, the sugar top-up effect on Calc OG, and Water (ppm) following the salts checked.

## Settled later the same day (Matt)

- Brand field label stays **"Target Effective OG (°P)"**.
- The turn screen's kettle fill order stays as it is (pH first); only the Brew Log is gravity first.
- Calc OG rising after an accepted sugar top-up is fine (it follows the calc rule).
- Water (ppm) wasn't answered; it stays on the plan for now.
