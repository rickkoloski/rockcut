# D68 Recipes: recheck 3 of the Stop 7c fixes (local)

- **Date:** 2026-12-01 (America/Denver), against the local copy at http://localhost:5174, after the reseed.
- **Tester:** independent QA (Claude). No app source was read, and no file search went outside this folder. BRIEF.md and RECHECK.md–RECHECK3.md were followed, with the deviations listed at the end.
- **Personas used:** owner (baseline and diff), brewer1.
- **Verdict:** **pass with gaps.**
  - All 3 rechecked gaps (26, 27, 28) are **fixed**.
  - **3 new gaps:** 30 is **should-fix**; 29 and 31 are minor. None is must-fix.

## The 3 gaps

| Gap | Was | Step | Result | Evidence |
|---|---|---|---|---|
| 26 | minor | T2 | **fixed** | Esc on an existing line's pull-down puts the name back in the box at once: Grist "[SEED] Sample 2-Row" after typing `Crystal`, and a Boil hop line after typing `Mos`. The list closes and focus stays. The next key starts fresh (`z` gives "z"; `C` gives "C" and a list of C-matches). A second Esc changes nothing, and ↓ reopens the full list. Nothing is sent, and a reload is unchanged. In T5, ↓↓ then Esc gives the same result. `scripts/s4esc.js`, `results/s4_row_esc_1.png` |
| 27 | minor | T3 | **fixed, new minor problem (29)** | The editor's own Undo still brings an inactive line back. It sends `restore_of: <removed line id>`, and the same amount, position and inactive mark return (line 5685 → 5687). Every attack body is refused with 422 "No active hop product has that variety and form": my recheck-2 body with `restore: true` (before and right after a removal), a plain add, `restore_of` into another draft, into another section, a second time, for a line that still exists, and after **70 s**. A restore at **40 s** is accepted. A restore with a changed amount (999) is accepted and stores 999, which is no more than the editor allows on an inactive line. See gap 29. `scripts/t3api.js`, `scripts/t3seq.js` |
| 28 | minor | T4 | **fixed** | The copied recipe's Draft 1 reads `based on "[SEED] Sample Trail Pale" 1.0` in the title, the picker and the Brew Log. After a sibling draft was published as this recipe's 1.0, the note reads **"Copied from [SEED] Sample Trail Pale 1.0; this recipe's 1.0 has been published since"**. After 1.1, it says "this recipe's 1.1 has been published since". The API gives `based_on.recipe` {id 566, name}. `scripts/t4look.js` |

## New gaps

### GAP 29 (minor): A refused wrong-section restore uses up the line's undo
- **Path (API only):**
  1. On my draft, remove the inactive-product line (`DELETE …/lines/<id>`).
  2. Send `POST …/lines` with `restore_of: <id>` but `section: "hop_brew_day"`. That is refused (422), as it should be.
  3. Send the correct restore (`restore_of: <id>`, `section: "hop_dry"`) within the 60 s window.
- **Expected:** step 3 is the one restore the server remembers, so it should get 200, as it does when step 2 is skipped.
- **Observed:**
  - Step 3 gets **422**, and the line is lost.
  - These refused attempts do **not** use up the restore: another draft, `restore: true`, and a plain add. Each was followed by a correct restore that got 200.
  - The editor never sends a wrong section, so a user can't hit this through the UI. But a refused request shouldn't change what the server remembers.
- **Repro:** twice, from scratch. The first time was on draft 752, line 5687, inside the combined run (`scripts/t3api.js 752 753`). The second was on draft 753, line 5699 (`scripts/t3seq.js 753 752 del boil ok`).

### GAP 30 (should-fix): A pull-down pick that hasn't saved shows the line's old product
- **Path:** editor, on a draft → Grist → an existing line's pull-down → type `Crystal 40` → ↓ → Enter, either on a slow network (`slow(page)`) or with the line save blocked (route abort on `PATCH …/lines/<id>`).
- **Expected:** RECHECK: "A pending or failed save keeps what you typed." The cells do this (pass-1 gap 13): the cell keeps 29 and says "Not saved yet."
- **Observed:**
  - **Slow:** for about 2.5 s while the indicator says "Saving…", the box (and its label) still shows the old product. It switches only when the save lands.
  - **Blocked:** the box keeps showing the old product indefinitely. There is no message on the line, and only the page indicator says "Not saved. Retry". Retry stores the pick (here Crystal 40, and Pilsner in the second run), so the pick was held but never shown.
  - A user sees their choice vanish, with nothing on the row to say a different product is waiting to be saved. Leaving the page loses it.
- **Repro:** 3 times, desktop: slow (2-Row), blocked (Crystal 40), blocked (Pilsner). Evidence: `scripts/t5watch.js`, `results/t5_pick_blocked.png` (the row shows "[SEED] Sample Crystal 40" while Pilsner is pending).

### GAP 31 (minor): Removing two lines in a row leaves only one Undo
- **Path:** editor, on a draft → ✕ on one line → ✕ on another line about 1 s later → **Undo**.
- **Expected:** BRIEF: "✕ removes a line, with Undo for 10 s". Both removals are within their 10 s.
- **Observed:**
  - Only one Undo is shown, "Removed <second line>". It brings back the second line only.
  - The first line is gone, with no way to undo it.
- **Repro:** twice on draft 752. First with the inactive QA Hop line and Dextrose (the hop line was lost). Then with two active lines, Citra (dry hop) and Dextrose (Citra was lost). Evidence: `scripts/t5undo.js`.

## T5: around the fixes
- **Esc after ↓↓ on an existing line:** the old name comes back at once, and nothing is sent.
- **Esc right after a pick whose save is pending:** the pick still saves, and Esc doesn't cancel it. That's fine, except for the display problem in gap 30.
- **Undo of a normal (active) line:** Dextrose comes back with the same fields and position.
- **Two removals in a row:** gap 31.
- **Copies:**

| Case | Recipe and draft | What it reads | Where |
|---|---|---|---|
| Copy of a copy | 570, from 569's 1.0 (755) | `based on "[TEST-TEMP] QA Copy2" 1.0` | title, picker, Brew Log |
| Copy of B | 571, from 751 | `based on "[SEED] Sample Bramble IPA" 1.0` | title, picker, Brew Log |
| Draft from the copied recipe's own 1.0 | 758 on 569 | "based on 1.0", with no recipe name and no "Copied from" note | title, picker, Brew Log |

- **Restore window:** 40 s is accepted and 70 s is refused. A changed amount is accepted (see the gap 27 row).

## T6: quick regression (passed)
- **Cells (draft 754):**
  - Entering a cell selects all of it. Typing 21 then Tab stores 21 and moves to "Add malt".
  - `55 x 1.5` then Enter stores 82.5; re-entering shows `55 x 1.5`. Typing 99 then Esc restores 82.5 and sends nothing.
  - A reload still shows 82.5.
- **Undo of a line:** T5.
- **Rename:** Enter saves (PATCH 200). Esc sends nothing.
- **Publish numbers (569):**
  - 755 was published as 1.0, and 758 as minor **1.1**. The bar then offered Minor 1.2 · Major 2.0, and 754 was published as major **2.0**.
  - 1.0 is unchanged (`updated_at` = `published_at`).
- **Brew Log:**
  - A 1.0 (749) and B 1.0 (751) print 1 page on turns 1–3, at 24 px and 19 px rows.
  - The 42-line draft 757 (571, filled in the UI) prints **2 pages** on turns 1–3. Every step through Set temp is there, and the Notes box is whole. `results/t6_42_t1_p1.png`, `…_p2.png`

## T7: seeded diff and cleanup
- **Seeded diff** (`results/baseline_t1.json` vs `results/final_t7.json`): **no differences**. It covers recipes 566/567, versions 749/750/751, every non-test brand, all ingredients and products in 14 categories, and every setting. The settings lock_version stayed 453 and Ale/Lager stayed 68/53; I changed neither.
- **Ids made (all [TEST-TEMP]) and their state:**
  - **Brand** 7439 "[TEST-TEMP] QA Brand": made in the UI, **retired** by id.
  - **Recipes (all retired by id):**
    - 568 "QA Pale Copy": copy of A 1.0. Its last draft, 752, stays (never published).
    - 569 "QA Copy2": copy of A 1.0. Its published 755 (1.0), 758 (1.1) and 754 (2.0) can't be removed.
    - 570 "QA Copy3": copy of 569's 1.0. Its draft 756 stays.
    - 571 "QA Long": copy of B 1.0, filled in the UI. Its draft 757 stays.
  - **Drafts:** 753 "[TEST-TEMP] D two b" was discarded by id.
  - **Library:**
    - Ingredient 6255 "[TEST-TEMP] QA Hop" and product 10431 "[TEST-TEMP] QA Hop Pellet", made in the UI. The product is **inactive**.
    - No line uses it now. Lines 5687, 5699, 5702 and 5715 ended up removed, partly through gaps 29 and 31 and partly through the window test.

## Driven through the UI vs the API
- **UI:**
  - the brand, recipes 568–571, the hop and product, and turning it off and on
  - adding lines, ✕ and Undo, every Esc check, the slow and blocked picks
  - the new draft and publishes, rename, cells, the Brew Logs
- **API:**
  - draft 753
  - every restore body in T3 and the removals those used
  - re-adding the QA Hop line while the product was briefly active (lines 5700 and 5715)
  - the cleanup retires and discard

## Deviations from the brief (my process)
- None this time that I know of. Every script is in `scripts/`, written with Write and edited with Edit. There were no heredocs, no inline `node -e`, no `rm` and no `sed -i`, and every progress line was appended singly with `echo >>`. Version picks used anchored regexes or test ids.
- I retired the recipes through the API by id, after reading each one back, rather than from the editor.
- The screenshots `results/s2_undo.png` and `results/s4_row_esc_1.png` were overwritten with this pass's runs (recheck 2's copies are in `results/pass3/`).

## What I couldn't test
- **Restores and Undo:**
  - "A restore across an API restart counts as a plain add": I can't restart the API from here.
  - Undo of a line by a second person. Undo on a slow network.
- **Not tested at all:**
  - Drag by long-press on touch (not simulated).
  - A real printer (I used Chromium's `page.pdf` Letter).
  - Numbers against an independent formula.
- **Not checked:** 360 px this pass. Nothing in these fixes changed layout; recheck 2 covered it.
- **Out of scope (local only):** email, push and the service worker.
