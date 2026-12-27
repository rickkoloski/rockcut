# D73: scoping notes (on hold)

Split from D69 during its scoping (2026-12-23, `d69_fermentation_scoping_notes.md` decision 2 and §6) as "brite
additions", after the release of D66, D67, D68, D72 and D69. **On hold (Matt, 2026-12-25): wait until D69 wraps, then
decide whether D73 is dropped or narrowed.**

## What we know (2026-12-25)

- **No brite tanks at Rockcut.** They sometimes transfer from the original fermenter to another and use it as a brite.
- **A post-transfer addition already works in D69:** an addition belongs to the batch and a day (the Gantt knows the
  tank on each day), so a Fermenter line on a day after the transfer attaches to that day's addition step, checks off,
  draws stock and counts in need like any other.

## Candidate items

1. **Additions relative to the transfer** ("N days after the transfer"): a day-based recipe line doesn't follow a
   transfer moved on the Gantt unless an addition step carries it (a linked line moves with its step). Little value if
   the brewers always put an addition step on the Gantt for those additions.
2. **"Skip on this part" for recipe lines on a split part** (Matt, 2026-12-25). Today each part takes its share of every
   recipe line by volume (D67, D69 L3/L13). On a part, Change amount or lot… works before Check, and + Add addition adds
   an item to that part only; but a recipe line can't be removed from one part ("This is a part of a split batch: it
   brews its parent's recipe. Change it on the parent."), and removing it on the parent removes it from every part. An
   unchecked line left on the other part stays to do and counts as planned need until packaged (can raise a Short card).
   Wanted: skip a recipe line on one part only (need, the screen, and the Log follow; the other parts unchanged; Undo).
   Workaround until then: leave the item out of the recipe and use + Add addition on the part that gets it.
3. (Original scope) a **Brite use** on recipe lines and the beer's tank after a transfer: likely not needed (above).
