# D68 Recipes: recheck 4 of the Stop 7d fixes (local)

- **Date:** 2026-12-01 (America/Denver), against the local copy at http://localhost:5174, after the reseed.
- **Tester:** independent QA (Claude). No app source was read, and no file search went outside this folder. BRIEF.md and RECHECK.md–RECHECK4.md were followed.
- **Personas used:** owner (baseline and diff), brewer1.
- **Verdict:** **pass with gaps.**
  - All 3 rechecked gaps (29, 30, 31) are **fixed**; 30 has a new minor problem (32).
  - **2 new gaps:** 32 and 33, both minor. Nothing is must-fix or should-fix.

## The 3 gaps

| Gap | Was | Step | Result | Evidence |
|---|---|---|---|---|
| 30 | should-fix | U2 | **fixed, new minor problem (32)** | **Slow network:** the box and its accessible name show the pick ("[SEED] Sample Crystal 40") at once while it says Saving…. **Save blocked:** the box and name show "Pilsner", the line says **"Not saved yet."**, and the indicator says Not saved. Retry; Retry stores Pilsner. **Refused** (a 422 I stubbed on the line PATCH): the box is marked invalid, the API message shows on the line, and **Esc** puts the stored product back ("Pilsner"; the indicator returns to Saved). A reload always matches what's stored. `scripts/u2pick.js`, `results/u2_block.png`, `results/u2_refuse.png` |
| 29 | minor | U3 | **fixed** | Recheck 3's path (draft 1173, line 8698) now works: a refused restore into **Boil** (422) is followed by the right restore (**200**), and a second restore is refused (422). Then, from scratch, I sent refused attempts before the right restore: another draft, a negative amount ("Amounts can't be negative."), `restore: true` and a plain add, then Boil again. After all of them, the right restore still got 200, once. Recheck 3's combined path (`t3api.js`) behaves as specified: a changed amount is accepted once; a second restore, a restore of a line that still exists, and a restore after 65 s are refused. The editor's own Undo of an inactive line still works (line 8696). `scripts/t3seq.js`, `scripts/t3api.js` |
| 31 | minor | U4 | **fixed** | Removing the inactive QA Hop line and Dextrose shows one bar, **"Removed 2 lines"**, and one Undo brings both back in their old order, with the inactive mark kept. `scripts/t5undo.js` |

## New gaps

### GAP 32 (minor): During a pending or failed pick, the rest of the row still shows the old product
- **Path:** editor, on a draft → Grist → an existing line ("[SEED] Sample Crystal 40") → pick "Pilsner" with the save blocked, or on a slow network.
- **Expected:** the gap-30 fix shows the pick on the line, so the line should read as one product.
- **Observed:**
  - The box says **Pilsner** with "Not saved yet." under it.
  - The same row's Maltster ("[SEED] Sample Maltster"), Extract % (75), °L (40) and **Lot** ("[SEED] Sample Crysta…") are still Crystal 40's.
  - The Grist summary still says "2 lines: [SEED] Sample Crystal 40, …".
  - On the slow network the row details catch up when the save lands (about 2.5 s). After a failure they stay mixed until Retry.
  - No data is wrong: what's stored is still Crystal 40. But a brewer reading across the row sees a Pilsner line with a Crystal lot.
- **Repro:** twice. A slow pick (2-Row → Crystal 40: the summary read "2-Row" while the box said Crystal 40) and a blocked pick (Crystal 40 → Pilsner). Desktop. Evidence: `results/u2_block.png`.

### GAP 33 (minor): Typing into a pull-down whose pick is still saving is silently dropped
- **Path:** slow network (`slow(page)`) → an existing grist line → type `Pilsner`, ↓, Enter. Within about 0.3 s, while it says Saving…, click the same box and type `Vienna`.
- **Expected:** a second search, as on any pull-down, or a box that says it is busy.
- **Observed:**
  - The box is focused, not read-only and not disabled, but it keeps showing "Pilsner" (or "2-Row"). Every key of `Vienna` is dropped, and the list still shows the first search's matches.
  - With **Enter**, nothing more is sent.
  - With **↓ Enter**, the next item of the *old* list is picked and saved: "Pilsner Weyermann" (product 32) after Pilsner Root Shoot. Both show as "Pilsner" in the box, so the change is hard to see.
  - Both saves land in order, and the stored value matches the box.
- **Repro:** 3 runs (`node scripts/u2pick.js double …`): 2-Row then Vienna (↓ Enter), Pilsner then Vienna (↓ Enter), 2-Row then Vienna (Enter only). Desktop.

## U5: around the fixes
- **Three removals in a row, across sections** (Dextrose in Sugar, the inactive QA Hop in Dry hop, Columbus in Boil): the bar went "Removed … Dextrose" → "Removed 2 lines" → "Removed 3 lines". One Undo restored all 3 in their old order, and a reload agreed.
- **Undo after one removal expired:** Dextrose was removed, then 7 s later the other two. At 11.6 s the bar dropped from 3 to **"Removed 2 lines"**. Undo restored those 2, and Dextrose stayed removed, as specified.
- **Pending pick, then Esc:** the pick (Crystal 40) is already committed. Esc doesn't cancel it, and it saves (200). I took that as intended.
- **Pending pick, then leaving the page** (Recipes in the nav): the PATCH still lands (200), there is no prompt, and the pick is stored.
- **Two quick picks on one line:** gap 33. Both PATCHes land in order.

## U6: quick regression (passed)
- **Cells (draft 1173):**
  - Entering a cell selects all of it. Typing 21 then Tab stores 21 and moves to Add malt.
  - `55 x 1.5` then Enter stores 82.5; re-entering shows `55 x 1.5`. Typing 99 then Esc puts back 82.5 and sends nothing.
  - A reload still shows 82.5.
- **Undo of a single line:** an active line (Columbus) and an inactive one (QA Hop) both come back exactly.
- **Rename:** Enter saves (200). Esc sends nothing.
- **Publish numbers (911):**
  - Draft 1 (1173) published as **1.0**; the bar offered 1.0 / 1.0.
  - "[TEST-TEMP] D two b" (1174) published as **1.1**; the bar offered 1.1 / 2.0.
  - A new draft from 1.1 (1175) published as major **2.0**; the bar offered 1.2 / 2.0.
- **Brew Log:**
  - A 1.0 (1170) and B 1.0 (1172) print 1 page on turns 1–3.
  - The 42-line draft 1176 (copy of B, filled in the UI) prints **2 pages** on turns 1–3, with nothing missing or clipped.

## U7: seeded diff and cleanup
- **Seeded diff** (`results/baseline_u1.json` vs `results/final_u7.json`): **no differences**. It covers recipes 909/910, versions 1170/1171/1172, every non-test brand, all ingredients and products in 14 categories, and every setting. The settings lock_version stayed 488 and Ale/Lager stayed 68/53; I changed neither.
- **Ids made (all [TEST-TEMP]) and their state:**
  - **Brand** 7681 "[TEST-TEMP] QA Brand": made in the UI, **retired** by id.
  - **Recipes, both retired by id after reading back:**
    - 911 "QA Pale Copy": copy of A 1.0. Its published 1173 (1.0), 1174 (1.1) and 1175 (2.0) can't be removed.
    - 912 "QA Long": copy of B 1.0, filled in the UI. Its last draft, 1176, stays (never published).
  - **Library:** ingredient 6446 "[TEST-TEMP] QA Hop" and product 10733 "[TEST-TEMP] QA Hop Pellet", made in the UI. The product is **inactive**; its line stays in the published 1173.
  - No draft needed discarding: every draft I made was published, apart from 1176.

## Driven through the UI vs the API
- **UI:**
  - the brand, both recipes, the hop and product, and turning it off and on
  - adding lines, ✕ and Undo, every pick check (slow, blocked, refused, Esc, leave, double)
  - new draft, publishes, rename, cells, the Brew Logs
- **API:**
  - draft 1174 (made from 1173)
  - every restore body in U3, with the removals they used
  - re-adding the QA Hop line while the product was briefly active (line 8712)
  - the cleanup retires
- **Simulated:** the refused pick was a 422 I returned with `page.route`. I had no real pick the API refuses.

## Deviations from the brief (my process)
- None that I know of. Every script is in `scripts/`, written with Write and edited with Edit. There were no heredocs, no inline `node -e`, no `rm` and no `sed -i`, and every progress line was appended singly with `echo >>`.
- I logged U6 PASS before reading the 42-line run's missing/clipped columns. I re-ran it right after: nothing missing or clipped on any turn.

## What I couldn't test
- **Not tested at all:**
  - A restore across an API restart (I can't restart the API).
  - A real API refusal of a pick (stubbed instead).
  - Undo by a second person.
  - Drag by long-press on touch, and a real printer.
- **Not checked:** 360 px; nothing in these fixes changed layout, and recheck 2 covered it.
- **Out of scope (local only):** email, push and the service worker.
