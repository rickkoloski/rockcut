# D68 Recipes: recheck 2 of the Stop 7b fixes (local)

- **Date:** 2026-12-01 (America/Denver), against the local copy at http://localhost:5174, after the reseed.
- **Tester:** independent QA (Claude). No app source was read, and no file search went outside this folder. BRIEF.md, RECHECK.md and RECHECK2.md were followed, with the deviations listed at the end.
- **Personas used:** owner (baseline and diff), brewer1, breweryDevice.
- **Verdict:** **pass with gaps.**
  - All 5 rechecked gaps (6, 22, 23, 24, 25) are **fixed**.
  - **3 new minor gaps:** 26, 27 and 28. None is must-fix or should-fix.

## The 5 gaps

| Gap | Was | Step | Result | Evidence |
|---|---|---|---|---|
| 24 | must-fix | S2 | **fixed** | Removing an inactive-product dry-hop line and pressing **Undo** brings it back. The amount (50), position, and **inactive** mark all come back; every field except the id matches. I checked it alone (line 5037) and as the first of 3 lines (5038). Undo sends `POST …/lines` with `restore: true` (200), then `PUT …/lines/order` (200). The indicator says Saved, and a reload shows the line. A **new** line with the inactive product is still refused (422 "No active hop product has that variety and form"), and the pull-down doesn't list it. `results/s2_undo.png` |
| 23 | should-fix | S3 | **fixed** | Every shape prints on **2 pages** on turns 1–3: 42 lines with 11 steps, 40 lines with 8 steps, and 60 lines. The 37-line draft prints on **1 page** on all 3 turns. Both columns are used. In the 60-line draft, Hops runs onto page 2 as **"Hops (continued)"** with its header row repeated, and all 24 dry-hop rows are there. The header, the salts and the **Notes** box are never split. Every step through **Set temp** prints. `results/s3_42_t1_p1/p2.png`, `s3_40_t1_p1/p2.png`, `s3_60_t1_p1/p2.png`; the PDFs are `results/r15__TEST_TEMP_QA_Long_68{3,4,5,6}_s3_t{1,2,3}.pdf`. |
| 6 | minor | S4 | **fixed** | I made 70 filter checks on the pull-downs for Grist (malt), Sugar and fruit, Boil hops and Dry hops. Each query was typed one key at a time (checking the list after every key), entered all at once, and then widened with Backspace. Every row shown contains the typed text. "Crystal" now shows only the 4 Crystal malts, "Dextrose" only the 2 dextrose products, and "Rasp" only the 2 raspberry products. Esc on an **Add** pull-down clears it. One check was flagged by my script: "El " (with the space) lists the Pellet products. That's correct, because the query is trimmed to "El", which "Pellet" contains. `results/s4_filter_crystal.png`. See gap 26 for Esc on an existing line. |
| 22 | minor | S5 | **fixed** | **Rename** opens the bar with the cursor in the name box and the whole name selected; typing replaces it. **Enter** saves (PATCH 200). **Esc** cancels and sends nothing, and reopening shows the stored name. Enter on an empty box sends nothing. A duplicate entered with Enter, in a different case, gets 422 and "This recipe already has a draft with that name"; the bar stays open with the typed text, and Esc then closes it. A double Enter sends one PATCH. It works the same at 360 px. `results/s5_dup_enter_err.png`, `results/s7_phone_rename.png` |
| 25 | minor | S6 | **fixed** | On retired recipe 518, `PATCH /api/recipes/518 {name}` gets **422** "This recipe is retired. Put it back in use to change it.", including a change of case only. **Put back in use** from the UI works (PATCH status in_use, 200), and a rename then works (200; I put the name back). A single call with `{name, status: "in_use"}` puts the recipe back and renames it (200). I don't count that as a gap, because the same person may do both. |

## New gaps

### GAP 26 (minor): Esc on an existing line's pull-down leaves the typed text in the box
- **Path:** editor, on a draft → Grist → the pull-down of an existing line ("[SEED] Sample 2-Row") → type `Crystal` → **Esc**.
- **Expected:** BRIEF: "Esc keeps the old one". The fixed Add pull-down clears on Esc.
- **Observed:**
  - Esc closes the list, but the box still shows **"Crystal"** and keeps focus. A second Esc changes nothing.
  - Typing again **appends** to it ("Crystalz"), and ↓ reopens the Crystal list.
  - The old name comes back only when you leave the cell (Tab).
  - Nothing is sent, and the stored line and a reload are unchanged, so no data is lost. The same happens on a hop line ("Mos" stays).
  - This is pass 1's gap-6 Esc behaviour, now fixed on the Add pull-down but still present on an existing line's pull-down.
- **Repro:** 5 runs, desktop 1366×768: Esc once, Esc twice, Esc then `z`, Esc then ↓, and a hop line. Evidence: `scripts/s4esc.js`, `results/s4_row_esc_1.png`, `results/s4_row_esc_2.png`.

### GAP 27 (minor): The Undo "restore" call lets the API add a new line for an inactive product
- **Path (API only):** `POST /api/recipe_versions/<draft>/lines`, with the body the editor's Undo sends: `restore: true`, `section`, `ingredient_id`, `form` and `amount_text`.
- **Expected (RECHECK2):** "Adding a **new** line with an inactive product is still refused."
- **Observed:**
  - The same body without `restore` gets 422 "No active hop product has that variety and form".
  - With `restore: true` it gets **200**, and a new inactive line is added. That happened on draft 682 (dry hop, line 5238, after its line had been removed and the Undo window had passed) and on draft 687 (in **Boil**, a section that never held the line, line 5239).
  - The server doesn't check that a matching line was just removed.
  - The UI never offers this, so it is API-only, the same kind of gap as 25 was. If the brief's "or the reverse" is read strictly, the team may want to size it higher.
- **Repro:** twice, `scripts/s7replay.js 682` and `scripts/s7replay.js 687 hop_brew_day 3`. Both drafts are mine.

### GAP 28 (minor): "Based on 1.0; 1.0 has been published since" on a copied recipe
- **Path:**
  1. Recipes → New recipe → a copy of A 1.0, named "[TEST-TEMP] QA Copy2" (519; its "Draft 1" is 689).
  2. New draft from Draft 1, "[TEST-TEMP] second" (690) → Publish → 690 becomes this recipe's **1.0**.
  3. Open Draft 1.
- **Expected:** the base note should tell the source recipe's 1.0 from this recipe's 1.0, as the Q8 path's "Based on 1.0; 1.1 has been published since" does.
- **Observed:**
  - The title says "Draft 1 · based on 1.0", and the note under the title bar says **"Based on 1.0; 1.0 has been published since"**.
  - The first 1.0 is [SEED] Sample Trail Pale 1.0 (679), and the second is this recipe's own 1.0. The recipe name isn't given, so the sentence reads as nonsense.
  - The data is right: the publish bar offers 1.1 or 2.0.
- **Repro:** twice. First on 516: draft 682 (copied from A 1.0) after 687 was published as 1.0. Then from scratch on 519 as above. Desktop.

## S7: around the fixes
- **Undo:**
  - Clicking Undo twice restores the line once.
  - After a reload, Undo is gone and the removal stands.
  - After 11 s, Undo is gone.
  - These match "Undo for 10 s".
- **Rename:** Enter on a duplicate is refused, as in the gap 22 row. Esc after typing cancels. A double Enter sends one save. It works at 360 px.
- **2-page Brew Log as breweryDevice and at 360 px:**
  - The 60-line draft as breweryDevice on desktop, and the 40-line draft as breweryDevice at 360 px, print 2 pages on turns 1–3. So does the 42-line draft as brewer1 at 360 px.
  - The screen says "…so it prints on 2 pages. Nothing is cut off."
  - There is no sideways scroll, and Turn and Print sit within 0–360 px.
  - The device sees no edit buttons. Its only 2 inputs are MUI's hidden select inputs (aria-hidden, tabindex −1).
- **Undo replay:** gap 27.

## S8: quick regression (passed except gap 28)
- **Cells (draft 689):**
  - Clicking a cell selects all of it.
  - Typing 21 then Tab stores 21 and moves to the next cell ("Add malt").
  - `55 x 1.5` then Enter stores 82.5; re-entering shows `55 x 1.5`.
  - Typing 99 then Esc puts back 82.5 and sends nothing.
  - After a reload it still shows 82.5.
- **Q8 numbers:** a never-published recipe's first publish is **1.0** (687). The next draft's bar offers **Minor 1.1 · Major 2.0**, and publishing as minor gives **1.1** (682). On 519, the first publish is 1.0 again (690).
- **Brew Log:**
  - A 1.0 (679) prints 1 page on turns 1–3, at 24 px rows. B 1.0 (681) prints 1 page on turns 1–3, at 19 px rows.
  - The header numbers match the editor: A has OG 11.9, IBU 30.6 and SRM 5.1; B has OG 10.5, IBU 29.4 and SRM 3.5.

## S9: seeded diff and cleanup
- **Seeded diff** (`results/baseline_s1.json` vs `results/final_s9.json`, `scripts/r25diff.js`): **no differences**.
  - It covers recipes A (514) and B (515), versions 679/680/681, every non-test brand, all ingredients and products in 14 categories, and every Brewery setting.
  - I changed no shared setting (lock_version stayed 451) and didn't touch Ale/Lager (68/53).
- **Ids made (all [TEST-TEMP]) and their state:**
  - **Brand** 7434 "[TEST-TEMP] QA Brand": made in the UI, **retired** by id.
  - **Recipes (all retired by id through the API after reading back):**
    - 516 "QA Pale Copy": made in the UI as a copy of A 1.0. Its published 687 (1.0) and 682 (1.1) can't be removed.
    - 517 "QA Long": a copy of B 1.0, filled in the UI. Its draft 683 is left, since a never-published recipe's last draft can't be discarded.
    - 518 "QA Blank": made in the UI. Its draft 688 is left, for the same reason.
    - 519 "QA Copy2": made in the UI. Its published 690 (1.0) can't be removed.
  - **Drafts discarded by id:** 684 l40, 685 l37, 686 h60 and 689 Draft 1.
  - **Library:**
    - Ingredient 6229 "[TEST-TEMP] QA Hop" and product 10399 "[TEST-TEMP] QA Hop Pellet", made in the UI.
    - The product was made inactive in the UI and stays **inactive**.
    - Its lines were removed in tests (5037, 5038, 5237, 5238), apart from 5232 and 5239 on 687 (published, retired recipe).

## Driven through the UI vs the API
- **UI:**
  - the brand, recipes 516–519, the hop and product
  - filling the long recipe, the line add, remove and Undo, deactivating the product
  - every pull-down and Esc check, the rename bar
  - retire and Put back in use for 518, the Brew Log in its own tab at both sizes
  - publishing 687, 682 and 690, the new draft 690, the cells
- **API:**
  - the trimmed and extra-line Brew Log drafts (684–686 from 683; lines and steps by id)
  - draft 687 (from 682)
  - the gap 25 and gap 27 writes
  - the cleanup retires and discards

## Deviations from the brief (my process)
- I made draft 687 with one inline `node -e` command instead of a script written to `scripts/`. Every other script is in `scripts/`, written with Write and edited with Edit. There was no heredoc, no `sed -i` and no `rm`, and every progress line was appended singly with `echo >>`.
- An unanchored version regex (`D one`) picked "[TEST-TEMP] D two · based on "[TEST-TEMP] D one"", so I published 687 instead of 682 as 516's 1.0. It was my own recipe; I then published 682 as 1.1 with an anchored regex. This is the same slip as in recheck 1.
- I retired recipes 516–519 through the API by id, not from the editor as in recheck 1. 518 was also retired and put back through the editor in S6.
- As in earlier passes, I used `scripts/pdfpng.swift` to draw the Brew Log PDFs.
- My API-added dry-hop lines in 686 went in without amounts: POST create ignores `amount`, and the UI sets amounts with a second save. The Brew Log shows them blank, as it should.

## What I couldn't test
- **Not tested at all:**
  - Drag by long-press on touch (not simulated).
  - A real printer (I used Chromium's `page.pdf` Letter).
  - Numbers against an independent formula. I checked only that the editor and the Brew Log agree.
- **Not checked:**
  - Undo of an inactive line by a second person, or Undo while the network is slow.
  - A table other than Hops continuing onto page 2. Only Hops grew enough in my shapes.
  - In the 40-line shape, page 2 holds only the Notes box (the right column is empty), because everything else fits page 1. I took that as intended, not as a gap.
- **Out of scope (local only):** email, push and the service worker.
