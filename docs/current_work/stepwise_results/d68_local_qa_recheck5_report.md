# D68 Recipes: recheck 5 of the Stop 8 fixes (local)

- **Date:** 2026-12-02 (America/Denver), against the local copy at http://localhost:5174, after the reseed.
- **Tester:** independent QA (Claude). No app source was read, and no file search went outside this folder. BRIEF.md and RECHECK.md–RECHECK5.md were followed.
- **Personas used:** owner (baseline and diff), brewer1 (everything else, including two tabs of one session for DEV 3).
- **Verdict:** **pass with gaps.**
  - All 4 rechecked items (DEV 1, DEV 3, 32, 33) are **fixed**.
  - **2 new gaps:** 34 and 35, both should-fix. Nothing is must-fix.

## The 4 items

| Gap | Step | Result | Evidence |
|---|---|---|---|
| DEV 1 | V2 | **fixed** | Ticking Bittering on a second Boil hop **moves** the mark (Columbus → Cascade → Columbus; each write `move_bittering`, 200). A reload agrees. The suggestion row moves under the new bittering hop, and its weight changes with it (2.17 lb under Columbus, 3.96 lb under Cascade). A Whirlpool or Hop stand hop's Bittering box is **disabled**. The editor's move write on that line gets 422 "Only a Boil hop can be the bittering hop". A plain second `bittering: true` PATCH still gets 422 "Only one hop can be the bittering hop". Changing the bittering hop's own Use to Whirlpool is refused with that sentence and "Not saved: see why in red.", with no Retry. `scripts/v2bitter.js` |
| DEV 3 | V3 | **fixed** | **Published from another tab:** tab B published Draft 1 (1314) as 1.0. Tab A, still on the draft, typed 23 + Tab. That edit got 422, A showed "Version 1.0 is published. Make a new draft to change it." and switched to read-only **Version 1.0**: no editable cells, only Retire recipe and New draft. 1.0 was unchanged. **Retired from another tab** (recipe 1028): A's edit showed "This recipe is retired. Put it back in use to change it." with the **Retired** mark, and no editable cells or buttons. A reload agrees both times. `scripts/v3tabs.js publish`, `retire` |
| 32 | V4 | **fixed** | Recheck 4's paths, on draft 1316. **Blocked:** the box shows "Pilsner", and the row shows its maker (Root Shoot) and "…" for extract, °L, °Lintner and lot. The Grist summary reads "2 lines: Pilsner, …", the line says "Not saved yet." and Retry stores it. **Slow:** the row reads Weyermann "…" while Saving…, then fills in when the save lands. **Refused** (a stubbed 422): the red sentence shows, with "Not saved: see why in red." and no Retry; the row reads as the pick. **Esc** after a blocked or a refused pick puts the stored product back (Vienna Malt, Weyermann 79 3.25). `scripts/u2pick.js block / slow / refuse`, `ESC=1 … block` |
| 33 | V5 | **fixed** | During a pending pick (Saving…), I selected the box's text and typed a new search. The new matches showed ("Vienna Malt Root Shoot, Vienna Malt Weyermann"). ↓ Enter picked from the **new** list, and so did Enter alone. Holding the new search for 4 s, past the first save landing, still worked. Both PATCHes land in order, and a reload agrees. 3 runs. `scripts/u2pick.js double` with `SELALL=1` (`TYPEWAIT=4000`, `KEYS2=Enter`) |

**A note on gap 33's path:**
- Clicking again into a box that still has focus puts the caret at the end; it doesn't select all. So typing without selecting appends ("2-RowPilsner", no matches).
- That happens the same way after the save has landed (control run with a 6 s gap), so it isn't tied to a pending pick. I don't report it.

## New gaps

### GAP 34 (should-fix): Undo of a removed bittering hop is refused once another hop was marked
- **Path:** a draft with two Boil hops → mark Cascade bittering → ✕ Cascade → tick Bittering on Columbus (the mark moves) → **Undo** within 10 s.
- **Expected:** Cascade comes back, without the mark or by moving it back, like any other Undo.
- **Observed:**
  - The restore POST (`restore_of`) gets **422 "Only one hop can be the bittering hop"**. The sentence shows, but Cascade stays removed.
  - The Undo bar is gone, so it can't be tried again.
  - The save line reads **"Saved"**, not "Not saved: see why in red."
  - The user asked for the line back and lost it; they have to add it again by hand, re-entering its amount and lot.
- **Without moving the mark, Undo works:** ✕ on the bittering line then Undo brings it back still marked.
- **Repro:** twice (Cascade 9738, then a re-added Cascade 9742, on draft 1314). Desktop. `node scripts/v2bitter.js "tick:Bittering, Cascade" "remove:Cascade T90 Pellet" "tick:Columbus" undo`

### GAP 35 (should-fix): The hop Use pull-down shows the old Use while the new one is saving or queued
- **Path:** editor → Hops, brew day → a Boil hop that isn't bittering (Columbus) → Use: Whirlpool (or Hop stand), on a slow network (`slow(page)`), or right after another save failed (Not saved · Retry).
- **Expected:** what gap 30 fixed for products: the control shows the Use just chosen while it saves or waits.
- **Observed:**
  - **Slow network:** 300 ms after choosing Whirlpool, the pull-down shows **Boil** while the save line says Saving…. Choosing again sends a **second PATCH**: 2 writes for one change, in both runs.
  - **Queued behind a failed save** (Cascade's amount blocked): choosing Whirlpool or Hop stand leaves the pull-down on **Boil**, with no message and no request sent. Retry then sends the amount **and** the queued Use. The Use changes to Whirlpool, though the screen had shown Boil all along. A user who saw Boil and gave up gets a Use they thought didn't take.
  - Stored data always ends up matching what was last chosen, and a reload agrees.
- **Repro:** slow, 2 runs (Whirlpool, Hop stand); queued, 2 runs (Hop stand, then Whirlpool twice). Draft 1316, desktop. `node scripts/v2bitter.js slow "quickuse:Columbus:Whirlpool" …`, `block "amt:Cascade T90 Pellet:2.2" unblock "quickuse:Columbus:Whirlpool" … retry`

## V6: around the fixes (partial: gaps 34 and 35)
- **Bittering back and forth:** Columbus ↔ Cascade 3 times. Each is one write; a reload agrees, and the suggestion follows.
- **Undo after removing the bittering line:**
  - with no other mark set: it comes back marked
  - after another hop was marked: gap 34
- **A refused value, then a good one in another cell:**
  - The bittering hop's Use set to Whirlpool is refused (red sentence, "Not saved: see why in red.", no Retry), and the pull-down returns to Boil.
  - Columbus's amount 1.7 then saves, and the line reads **Saved**; the sentence clears. Reload: 1.7, Cascade still Boil and bittering.
- **A blocked save (Retry offered), then a refusal:**
  - Columbus's amount 1.8 was blocked: "Not saved." + Retry.
  - Choosing Whirlpool for the bittering Cascade sent nothing while blocked (gap 35).
  - Retry sent 1.8 (200), then the Use (422). The line went to "Not saved: see why in red." with no Retry. Stored: 1.8, Cascade on Boil and bittering.
- **Publish from one tab while the other has a pending pick:**
  - **A's PATCH reached the server first** (throttled response): B's publish got **409**, and B showed "Someone else changed this draft. Here is the current one." I ran this twice.
  - **B's publish reached the server first** (A's PATCH held 3 s in the browser): B published **1.1**. A's pick then got 422 "Version 1.1 is published…", and A switched to read-only 1.1. 1.1 is unchanged: it doesn't have A's pick.
  - A's pick is lost, but A is told.
- **Three quick searches** on one pull-down, slow network (2-Row, Vienna, Pilsner, each 300 ms after the last pick): the box and row followed each pick. 3 PATCHes landed in order, and the stored product is Pilsner Root Shoot.

## V7: quick regression (passed)
- **Cells (draft 1317):**
  - Entering selects all. 21 + Tab stores 21 and moves to Add malt.
  - `55 x 1.5` + Enter stores 82.5, and re-entering shows `55 x 1.5`.
  - 99 + Esc puts back 82.5 and sends nothing. A reload still shows 82.5.
- **Undo:** one removal (Dextrose), and three across sections (Dextrose, Columbus, Crystal 40: "Removed 3 lines"). Each comes back in its old order, and a reload agrees.
- **Rename:** Enter saves (200); Esc sends nothing.
- **Publish numbers (recipe 1027):**
  - 1314 → **1.0**.
  - 1316 → **1.1**; the bar offered 1.1 / 2.0.
  - 1317 → major **2.0**; the bar offered 1.2 / 2.0.
- **Brew Log:**
  - A 1.0 (1311) and B 1.0 (1313) print 1 page on turns 1–3.
  - The 42-line draft 1318 (a copy of B, filled in the UI) prints **2 pages** on turns 1–3, with the on-screen note "prints on 2 pages. Nothing is cut off."
  - I looked at the rendered pages (`results/v7_B_t2_p1.png`, `results/v7_long_t1_p*.png`): nothing wraps or is cut off; long names shrink. The script's "wrapped" flags come from on-screen controls, not the print.

## V8: seeded diff and cleanup
- **Seeded diff** (`results/baseline_v1.json` vs `results/final_v8.json`): **no differences**.
  - It covers recipes 1025/1026, versions 1311/1312/1313, every non-test brand, all ingredients and products in 14 categories, and every setting.
  - Settings lock_version stayed 513, and Ale/Lager stayed 68/53. I changed neither.
- **Ids made (all [TEST-TEMP]) and their state:**
  - **Brand** 7913 "[TEST-TEMP] QA Brand": made in the UI, **retired** by id.
  - **Recipe 1027** "QA Pale Copy" (copy of A 1.0): **retired**. Its published 1314 (1.0), 1316 (1.1) and 1317 (2.0) can't be removed.
  - **Recipe 1028** "QA Retire" (copy of A 1.0): **retired** from tab B in the DEV 3 test. Its Draft 1 (1315) stays: discarding it is refused while the recipe is retired.
  - **Recipe 1029** "QA Long" (copy of B 1.0): **retired**. Its Draft 1 (1318) stays: discarding is refused ("no published version yet. Retire the recipe instead.").
  - **Lines** added on my drafts only: Cascade 9741 (removed), 9742 (removed) and 9754.
  - No library rows were made this time.

## Driven through the UI vs the API
- **UI:**
  - setup: the brand, the three recipes, new drafts, filling QA Long
  - pull-downs: every pick, ✕ and Undo, the Bittering ticks, the Use changes
  - versions: both tabs' publish and retire, rename, publishes
  - cells and the Brew Logs
- **API:**
  - the plain second-bittering PATCH and the Whirlpool / Hop stand move writes (V2)
  - the cleanup retires and the refused discards
- **Simulated:**
  - the refused pick: a 422 I returned with `page.route`
  - the blocked saves (route abort)
  - the held PATCH (route delay)

## Deviations from the brief (my process)
- I ran one inline `node -p` near the start, to read two fields of my own baseline file. It's a read of a local results file, but BRIEF asks for no inline node, so I'm noting it.
- Everything else used scripts in `scripts/`, written with Write and edited with Edit. Every progress line was appended singly with `echo >>`.

## What I couldn't test
- A real API refusal of a pick (stubbed instead).
- Two different people (brewer1 + brewer2) for DEV 3. I used two tabs of one session, as the DEV gap describes.
- Undo by a second person; drag by long-press on touch; a real printer.
- 360 px: not checked. Nothing in these fixes changed layout, and recheck 2 covered it.
- Out of scope (local only): email, push and the service worker.
