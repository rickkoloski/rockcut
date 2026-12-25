# D69 lead decisions: Stop 5, round 2

2026-12-25 · lead → builder. Answers to the Stop 5 report's `LEAD:` notes. Round 1 (`5_1.md`) #1, the phone ledger,
was already fixed in `9923431a`; the `--changed` run (13:57, full suite, 1,375 passed, 0 failed) is Stop 5's full
local check. Items 1, 2 and 4 are **Stop 6 carry-ins**.

1. **A finished turn with no knockout gravity:** OG and eOG "—" from its knockout on is right. Stop 6 moves the batch
   page Summary to the ledger, so it shows the same "—", with the reason under it ("Turn 2 has no knockout
   gravity"), on both screens; no expected-OG stand-in.
2. **Stored FG ABV vs the readings table:** keep the stored ABV (it changes only when FG is set again). When the FG's
   reading now shows a different ABV, the FG box adds one line: "ABV now 6.8 % · Change… to update". (Held for Matt,
   item 4.)
3. **The eOG Log line** ("eOG 15.2 → 15.6 °P"): Stop 6, item 5 (already in its brief).
4. **A split part's eOG:** a part's beer holds what was added to the parent before the split. The part's eOG starts
   from the parent's eOG at the split, then its own additions. Fix in Stop 6 with an ExUnit case.
5. **Additions in gal add no extract:** OK, same as the recipe math.
6. **`d69-og` skips 00:00–00:30 Denver:** OK; note it in `KNOWN_FLAKES`' neighbour (the clock-window list) if there
   is one, else in RUNNING.md's clock notes.
