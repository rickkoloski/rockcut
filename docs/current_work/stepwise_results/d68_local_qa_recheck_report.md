# D68 Recipes: recheck of the Stop 7 fixes (local)

- **Date:** 2026-12-01 (America/Denver), against the local copy at http://localhost:5174, after the reseed.
- **Tester:** independent QA (Claude). No app source was read; no file search went outside this folder. BRIEF.md and RECHECK.md were followed, with the deviations listed at the end.
- **Personas used:** owner, brewer1, brewer2, floater, splitRole, breweryDevice, bartender1, barMgr, office1, taproomDevice.
- **Verdict:** **fail**.
  - Gaps 1–21: **20 fixed** (2 of them with a new problem), and **1 not fixed** (gap 6, minor).
  - **4 new gaps:** 24 is **must-fix**, 23 is should-fix, and 22 and 25 are minor.

## Gaps 1–21

| Gap | Was | Recheck | Result | Evidence |
|---|---|---|---|---|
| 1 | should-fix | R2 | **fixed** | The Brew Log link has `target=_blank`. A new tab opens from the list and from the editor, for brewer1 and breweryDevice, and the first tab doesn't move. |
| 2 | minor | R3 | **fixed** | taproomDevice typing `/recipes`, `/recipes/465`, a Brew Log URL or `/recipes/467` lands on Home. So do bartender1 and office1. |
| 3 | should-fix | R4 | **fixed** | Emptying the Crystal 40 cell turns it red with "Enter an amount. To remove the line, use ✕." Nothing is sent, and Esc puts 22.0 back. `results/r4_empty_amount.png` |
| 4 | should-fix | R5 | **fixed** | Each bad value turns red with a sentence, sends nothing, and keeps what was typed. Min −5 or 700 says "Minutes run from 0 to 600.", and abc says "Use a number, such as 12 or 12.5." Day −1 or 999 says "Day runs from 0 to 365.", and 2.5 says "Use a whole number." Sugar "Min or day" works the same way. `results/r5_day_red.png` |
| 5 | minor | R6 | **fixed** | Tab goes from the 2-Row amount to the next line's Malt pull-down, then its amount. There is no stop on Lot. |
| 6 | minor | R7 | **not fixed** | Esc now clears the text, and the next search starts fresh. But the filter still lists items that don't match (see below). |
| 7 | **must-fix** | R8 | **fixed** | Scaling 7 → 3.5 → 7 → 2.3 scales the salts with the lines (4 / 2 oz → 2.184 / 1.092 → 4 / 2). `PUT …/salts` returns 200 and the indicator says Saved. With the salts save blocked, the indicator says **Not saved. Retry**, and Retry stores the salts. |
| 8 | minor | R9 | **fixed** | With dextrose in the Kettle there is no eOG. Set to Fermenter, "Effective OG 11.9" appears beside OG 11.1 (the API says 11.87). Back in the Kettle, it goes away. |
| 9 | should-fix | R10 | **fixed, new minor problem (22)** | **Rename** in the title bar opens a "Draft name" bar. Renaming saves (200). These are refused with a sentence: a duplicate in any case ("This recipe already has a draft with that name"), more than 60 characters ("Name should be at most 60 character(s)."), and empty or blank (the button is disabled). A published version has no Rename. |
| 10 | **must-fix** | R11 | **fixed** | I discarded D-a (615) through the UI. D-b (616) moved onto 1.0: `based_on` and `based_on_published` are both 613, and the title and Brew Log read "based on 1.0". In a 3-deep chain through the API, discarding E (617) moved F (618) onto 616. |
| 11 | should-fix | R12 | **fixed** | brewer2 discarded draft G (619) while brewer1 was typing. brewer1's save got a 404, and the page now says "This draft was discarded by someone else. **Back to the recipe**", linking to /recipes/467. The cells and line buttons go away, and nothing more is sent. `results/r12_discarded_while_typing.png` |
| 12 | should-fix | R13 | **fixed** | Clicking or tabbing into a cell selects all of it. Typing 21, then 22, stored 21 and then 22. |
| 13 | should-fix | R14 | **fixed** | With the save blocked, the cell keeps 29 and says "Not saved yet.", the indicator offers Retry, and Retry stores 29. On a slow network, 334 and 24 stay in their cells while it says Saving…, and both land in order. |
| 14 | **must-fix** | R15 | **fixed, new problem (23)** | Nothing is cut off. Knockout, OG / Knockout pH, Pitch, HeatX, Ferm temp and Set temp all print, and the screen says how many pages it prints on. But it prints on **3** pages (see gap 23). |
| 15 | minor | R16 | **fixed** | A draft copied from a draft reads `based on "[TEST-TEMP] D-a" (from 1.0)` in the title, the picker and the Brew Log header. |
| 16 | should-fix | R17 | **fixed** | **Retire recipe** in the editor, with a confirm bar, sends `PATCH status retired` (200). The recipe leaves the list and the brand page. **Show retired** brings it back on both, and **Put back in use** restores it. |
| 17 | minor | R18 | **fixed** | A retired recipe shows a **Retired** mark, only Show Brew Log and Put back in use, and no editable cell. Its Brew Log prints on 1 page. The API refuses line edits, publish, new drafts, draft renames and yield changes with 422 "This recipe is retired. Put it back in use to change it." (See gap 25 for the recipe name.) |
| 18 | should-fix | R19 | **fixed, new problem (24)** | The line is marked **inactive**. 50 → 45 saves (200), and ✕ removes it. Undo of that removal fails (gap 24). |
| 19 | minor | R20 | **fixed** | These save: 10000 lb, 9999.9999, 4535.9 kg, 160000 oz, `100 x 100`. These turn red with "Use at most 10,000 lb on one line." and send nothing: 10000.0001, 10001, 4536 kg, 160001 oz, `100 x 100.01`, 999999999. For a salt, 160 and 159.999 oz save, while 160.001 and 161 say "Use at most 160 oz (10 lb) of a salt in one place." |
| 20 | should-fix | R21 | **fixed** | 1.23456789 is stored and shown as 1.2346, and 0.00005 is stored and shown as 0.0001. 0.00001 and 0.00004 turn red with "The smallest amount is 0.0001 lb." Salts with more than 3 decimals are refused with a sentence. |
| 21 | **must-fix** | R22 | **fixed** | A never-published recipe (468) shows **Retire recipe**, not Discard draft. Retiring it from the editor works, and the retired draft opens read only and prints. |

## New and remaining gaps

### GAP 24 (must-fix): Undo can't restore a removed line whose product is inactive
- **Path:**
  1. Recipes → [TEST-TEMP] QA Pale Copy → draft D-b (616) → Hops, dry hop: add "[TEST-TEMP] QA Hop T90 Pellet", 50 lb.
  2. Ingredient Library → Hops → [TEST-TEMP] QA Hop → the product (10368) → Edit → Active off → Save.
  3. Back in the editor, the line shows "inactive". Press **✕** on it, then **Undo**.
- **Expected:** Undo brings the line back, since the brief says ✕ removes a line with Undo for 10 s.
- **Observed:**
  - The removal sends `DELETE` (200). Undo sends `POST` → **422** `{"form":["No active hop product has that variety and form"]}`.
  - The line is gone. Two messages say "No active hop product has that variety and form", and the indicator stays at **Not saved. Retry**; a retry can only send the same refused POST.
  - The UI offers Undo, but the API refuses it, and the user loses the line. That meets the brief's must-fix wording.
- **Repro:** twice. The first time was on line 4556. Then I made it again from scratch (product made active, line 4557 added, product made inactive again) with the same result. Desktop 1366×768. Evidence: `scripts/r19.js`, `results/r19_undo_inactive.png`.

### GAP 23 (should-fix): A Brew Log that doesn't fit one page jumps to 3 pages
- **Path:** Recipes → [TEST-TEMP] QA Long (469, a copy of B 1.0 filled through the UI) → Show Brew Log, turns 1–3. I printed trimmed drafts of it too.
- **Expected (RECHECK):** a recipe that can't fit one Letter page even at the smallest rows continues onto a **second** page.
- **Observed:**
  - These fit **one page**, with both columns: 24 lines / 8 steps (16 px rows), 32 lines (15 px) and 37 lines (14 px).
  - At **40 lines / 8 steps**, and at 42 lines / 11 steps, the layout switches to a single column and prints on **3 pages** on every turn. The screen says "…so it prints on 3 pages. Nothing is cut off. Rows at 14 px, on 3 pages."
  - Page 3 holds only the last ~17 step rows and is about three-quarters empty. The **Notes box is split** between the bottom of page 1 and the top of page 2.
  - Nothing is lost. The two-column layout that just failed at 37 lines would plainly fit on 2 pages.
- **Repro:** drafts 620 (42 lines) and 624 (40 lines, made fresh), each on all 3 turns. Evidence: `results/r15_long_t1_p1.png`, `…_p2.png`, `…_p3.png`, `results/r15_mid_t1_p1.png`, and `results/r15__TEST_TEMP_QA_Long_*_t*.pdf`. Page counts come from `page.pdf({format:'Letter'})`, and the pages were drawn with `scripts/pdfpng.swift`.

### GAP 6 (minor, not fixed): The pull-down filter still lists items that don't match
- **Path:** editor → Grist → Add malt → type `Crystal`, or `Munich`. Sugar and fruit → Add ingredient → type `Dextrose`.
- **Observed:**
  - `Crystal` lists the 3 Simpsons Crystal malts and [SEED] Crystal 40, **plus 2-Row (Rahr), Pilsner (Rahr, Root Shoot), Rye Malt, Vienna Malt and Wheat, White**.
  - `Munich` lists the same extras.
  - `Dextrose` lists the two dextrose products **plus Lemon Purée and Lime Purée**, and `Rasp` lists Lemon and Lime too.
  - None of the extra products contains the typed word anywhere in its library data. Hop filtering (`Citra`) is exact.
  - The Esc part is fixed: the box clears and the next search starts fresh.
- **Repro:** two separate runs (`scripts/rcells.js`, `scripts/rmsg.js`). `results/r7_filter_crystal.png`

### GAP 22 (minor): The Rename bar ignores Enter and doesn't take focus
- **Path:** draft → **Rename** → type a new name → **Enter**.
- **Observed:**
  - Nothing is sent and the bar stays open; only a click on the bar's RENAME button saves.
  - Opening the bar leaves focus on the title-bar Rename button, not on the Draft name box.
  - The editor's cells commit on Enter, so this is inconsistent for keyboard users.
- **Repro:** twice (`scripts/r10.js` without `SUBMIT=click`). Desktop.

### GAP 25 (minor): A retired recipe can still be renamed through the API
- **Observed:** `PATCH /api/recipes/468 {"name":"[TEST-TEMP] QA Blank renamed"}` → 200 while 468 was retired. Every version write on it is refused with "This recipe is retired", and the retire confirm says a retired recipe "can't be changed". The UI offers no way to do this, so it's API-only. I put the name back (200).
- **Repro:** `scripts/r23a.js`.

## R23: around the fixes
- **Rename:**
  - Empty, blank, a 312-character name, and a duplicate in different case are all refused, as listed under gap 9.
  - Two people at once: brewer1 renamed to "D-b one" (200). brewer2's rename sent the stale lock and got **409**, with "Someone else changed this draft. Here is the current one." and the current name. Nothing was overwritten.
- **Retire and put back, who may:**
  - breweryDevice: no Retire button, and the API returns 403 "Not available on a shared device".
  - floater and splitRole see Retire recipe, and API retire / put back return 200 / 200 on my recipe.
  - bartender1, office1 and taproomDevice get 403.
- **Retired recipe through the API:** gap 17 row, and gap 25.
- **Brew Log at both sizes, all 3 turns:** A 1.0, A Draft 1, B 1.0 (as breweryDevice) and the 24/32/37-line drafts are 1 page on every turn. The 40/42-line drafts are 3 pages on every turn (gap 23). Nothing was cut off or wrapped (checked on the rendered pages).
- **Limits** at, just inside and just outside, in lb, kg, oz and math, plus salts: gaps 19 and 20 rows.
- **Slow network** (`slow(page)`): typed values stay in their cells while saving and land in order (gap 13 row).
- **360 px, touch** (no sideways scroll; every control within 0–360 px): the Rename bar, the Retire confirm bar, the list with Show retired, a retired recipe with Put back in use, and the long Brew Log's "3 pages" notice.

## R24: quick regression (passed)
- **Q4:** a duplicate recipe name in the brand (different case) gets 422 and "This brand already has a recipe with that name". Blank and copy creation both worked (468, 467, 469).
- **Q8:** "[TEST-TEMP] short" from 1.0 published as minor → **1.1**. D-b one says "Based on 1.0; 1.1 has been published since". Published as major → **2.0**. 1.0 (613) is unchanged (`updated_at` = `published_at`).
- **Q11:** A 1.0 turns 1–3, A Draft 1 ("Draft 1 · based on 1.0") and B 1.0 each print on one Letter page.
- **Q13:**
  - bartender1, barMgr, office1 and taproomDevice: no Recipes nav, and 403 on recipes, version, brew_log, brands, settings, new draft and publish. office1's typed URLs go Home.
  - brewer1, floater and splitRole get 403 on settings and Ale writes. I sent only the current values.

## R25: seeded diff and cleanup
- **Seeded diff** (`results/baseline_r1.json` vs `results/final_r25.json`, `scripts/r25diff.js`): **no differences**. This covers recipes A (465) and B (466), versions 610/611/612, every non-test brand, all ingredients and products in 14 categories, Ale/Lager 68/53, and every Brewery setting. I didn't change any shared setting or the Ale/Lager defaults in this recheck (settings lock_version is still 449).
- **Ids made, all [TEST-TEMP], and their state:**
  - **Brand** 7429 "[TEST-TEMP] QA Brand": made through the UI, **retired** through the API after reading it back.
  - **Recipes, all retired from the editor:**
    - 467 "QA Pale Copy". Its published 613 (1.0), 625 (1.1) and 616 (2.0) can't be removed.
    - 468 "QA Blank". Its draft 614 is left: a never-published recipe's last draft can't be discarded, by design.
    - 469 "QA Long". Its draft 620 is left, for the same reason.
  - **Drafts discarded:**
    - 615 D-a (UI)
    - 617 chain E (API)
    - 619 G (brewer2, UI)
    - 618 chain F, 621 medium, 622 l32, 623 l37 and 624 l40 (API, by id)
  - **Library:** ingredient 6203 "[TEST-TEMP] QA Hop", and product 10368 "[TEST-TEMP] QA Hop Pellet", which is now **inactive** with 0 on hand. Its recipe lines 4556 and 4557 were removed.

## Driven through the UI vs the API
- **UI:**
  - navigation and the brand
  - recipes 467–469, filling the long recipe, every cell, limit and rounding check
  - pull-downs, scale, eOG, publish, new draft, rename
  - discarding D-a and G, retire and put back, Show retired
  - the Brew Log in its own tab, deactivating the product, 360 px
- **API:**
  - the 403 checks
  - the 3-deep chain (617/618), the G setup draft, and the trimmed Brew Log drafts (621–624, lines and steps deleted by id)
  - API-side retire checks for floater, splitRole and the device
  - writes on a retired recipe (gap 25), putting 468's name back
  - retiring the brand, discarding the cleanup drafts

## Deviations from the brief (my process)
- I appended the R4–R7 progress lines with one shell heredoc (`cat >> … <<EOF`), seven lines at once. The brief asks for no heredocs and one line at a time. Every other line was appended singly with `echo >>`.
- To draw the Brew Log PDFs I wrote `scripts/pdfpng.swift`, with the Write tool, and ran it. Every other script is a `.js` in `scripts/`, written with Write and edited with Edit; there was no `sed -i` and no `rm`.
- I changed the long recipe through the API (deleting lines and mash steps by id) to make the trimmed Brew Log sizes, as in pass 1.
- The R25 progress line says "6 drafts discarded". The cleanup step itself discarded 5 (618, 621–624); 8 drafts were discarded over the whole recheck, as listed above. I left the log line as written, because the log is append-only.
- I took 468's name away from "[TEST-TEMP] QA Blank" for about a minute to prove gap 25. It kept the [TEST-TEMP] prefix, and I put it back.

## What I couldn't test
- **Not tested at all:**
  - Drag by long-press on touch (not simulated).
  - A real printer (I used Chromium's `page.pdf` Letter).
  - IBU, OG, SRM and ABV against an independent formula. I checked that the editor, API and Brew Log agree, and the direction of changes.
- **Not checked:**
  - Whether a never-published recipe that has *several* drafts offers Discard on the extra ones in the UI. The API allowed discarding them (204).
  - The Lager path, and brand whirlpool / hop-stand overrides.
- **Out of scope (local only):** email, push and the service worker.
