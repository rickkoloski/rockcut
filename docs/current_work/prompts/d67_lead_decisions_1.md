# D67 lead decisions 1

2026-12-09 · lead, with Matt.

1. **Schedule-read budget:** DEV is measured at the Stop 6 gate (Matt). Until then Stop 4 uses +20 % on
   Stop 0's local figures (first load 7.4 ms median, changed range 6.9 ms).
2. **Version names:** on publish a default "Draft n" name is dropped; typed names are kept (Matt).
3. **Batch History:** a new `batch_history` table and a read-only History list in the Gantt batch dialog
   (Stop 2; the spec assumed a batch History existed).
4. **From Rick's check-in** (conv 80, msg 122156), agreed with Matt:
   - **Stop 3 carry-in:** the recipe editor fetched the ingredient product list **634 times in one
     7-minute DEV run** (D70 timeout report). Find the refetch or re-render loop and fix it; add a check
     that the editor fetches the product list a bounded number of times (one on load, one per relevant
     write). Goes at the top of the Stop 3 brief.
   - **Commit → ready** line at the top of each COMPLETE doc (D70 and D71 filled in `3cbe76f`; D67's at
     the gate).
   - **Backlog:** 6711 (the `ingredients` stage at 4 workers, after Stop 3), 6712 (Brew Log's three
     sequential requests; Scale saving line by line). The maker search bug is already a D66 carry-in.
5. **Flag wording** (Matt, 2026-12-10): the D67 flags keep the spec's order, "P3 Enos Pils: …" (§6.1, §4.2,
   §8.3), even though the older flags read "Enos Pils P3". Not a QA gap.
6. **Brand change in the batch dialog** (QA gap 1, Matt, 2026-12-10): keep applying the new brand's default
   recipe and turns at once, but show an **Undo** snackbar and write a History line for the turns reset too.
7. **Draw order inside the stock** (QA gap 5, Matt, 2026-12-10). Replaces the Stop 3 reading "most stock
   first within a lot". One order everywhere: planned need, the not-ready flag, the real draw at check-off
   (`allocate`, D66 brew day, Record movement's "Oldest first"), and Record movement's default location.
   Each piece of stock (a lot in a location) is drawn in this order:
   1. **Available first:** pieces in locations available for that ingredient type (Ready to use) before any
      piece in a location that isn't. This comes before lot age.
   2. **Then oldest lot** (for **hops, the use order** replaces oldest).
   3. **Then the smallest share** within a lot, to use up small portions. Ties: the location listed first.
   The same order applies when the available stock runs out and the rest spills into locations that aren't
   available (and is flagged). A line's lot preference still goes first when it has stock.
