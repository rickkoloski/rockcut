# D68 Recipes: independent QA pass (local)

- **Date:** 2026-11-30 (America/Denver), against the local copy at http://localhost:5174
- **Tester:** independent QA (Claude). No app source was read; nothing outside this folder was searched.
- **Personas used:** owner, breweryMgr, brewer1, brewer2, floater, splitRole, barMgr, bartender1, office1, breweryDevice, taproomDevice (owner2 not needed)
- **Verdict:** **fail**. 21 gaps: **4 must-fix**, 10 should-fix, 7 minor.

## Summary

| # | Scenario | Result | Gaps |
|---|---|---|---|
| Q1 | Baseline (owner) | PASS | |
| Q2 | Stop 0 links, desktop + phone + keyboard | PASS | |
| Q3 | Brewhouse device / taproom device | PARTIAL | 1, 2 |
| Q4 | New recipe | PASS | |
| Q5 | Cells | PARTIAL | 3, 4, 5 |
| Q6 | Lines | PASS | 6 (minor) |
| Q7 | Numbers | **FAIL** | **7**, 8 |
| Q8 | Versions | **FAIL** | 9, **10** |
| Q9 | Two people on one draft | PARTIAL | 11 |
| Q10 | Slow network | PARTIAL | 12, 13 |
| Q11 | Brew Log | **FAIL** | **14**, 15 |
| Q12 | Brands and settings (breweryMgr) | PASS | |
| Q13 | Who | PASS | (2) |
| Q14 | 360 px | PASS | |
| Q15 | Own hunt | PARTIAL | 16, 17, 18, 19, 20 |
| Q16 | Seeded diff + cleanup | PASS (seeded data unchanged) | **21** (found during cleanup) |

### Must-fix

| Gap | Where | One line |
|---|---|---|
| 7 | Editor → yield change → Scale ingredients | Water salts aren't scaled: their save fails 422 "Use at most 3 decimals" while the lines scale and the indicator says **Saved** |
| 10 | Versions → Discard draft | Discarding a draft wipes the base of every draft copied from it (`based_on` and `based_on_published` become null) |
| 14 | Brew Log, long recipe | Prints one page but the steps column is cut off after Whirlpool: knockout, OG/knockout pH, pitch, ferm temp and set temp are missing |
| 21 | Editor of a never-published recipe | The UI offers **Discard draft** (with a confirm), but the API refuses it: 422 "Retire the recipe instead" |

## Gaps

Each gap was reproduced at least once from scratch before it was logged.

### GAP 7 (must-fix): Scale ingredients leaves the water salts unscaled and says Saved
- **Path:** Recipes → [TEST-TEMP] QA Pale Copy → a draft → Volumes → Target yield 7 → 3.5 (or 3.5 → 7) → bar → **Scale ingredients (×0.546)**.
- **Expected:** every amount scales, salts included (or the bar says salts are left alone), and the draft saves.
- **Observed:** each line gets its own PATCH (200, amounts sent with 4 decimals, e.g. `207.4968`). Then `PUT /api/recipe_versions/399/salts` → **422** `{"mash_oz":["Use at most 3 decimals"]}` (sent `7.3254`, `3.6627`). The salts stay at 4.0 / 2.0 oz, so the ppm row is now wrong for the new yield. The save indicator says **Saved**, and the only sign of trouble is a toast reading "Use at most 3 decimals". The lines and the salts are now out of step.
- **Repro:** reproduced on draft 399 twice (7 → 3.5 → Scale, then 3.5 → 7 → Scale). Evidence: `scripts/q7d.js`, `results/q7_scale_salts.png`.

### GAP 10 (must-fix): Discarding a draft erases the base of drafts copied from it
- **Path:** published 2.0 → New draft "D-a" → (on D-a) New draft "D-b" (it says "based on [TEST-TEMP] D-a", `based_on_published` 2.0) → open D-a → Discard draft → Discard.
- **Expected:** D-b keeps a base, at least "based on 2.0", so its stale-base notice keeps working.
- **Observed:** D-b's `based_on` **and** `based_on_published` both become `null`. Its title and picker show only the draft name, with no "based on" at all, so the stale-base sentence can never appear for it. The draft's lineage changes silently.
- **Repro:** UI (D-a 402 / D-b 403), then again from scratch through the API (D-c 404 → D-d 405 → discard 404 → D-d's bases are null).

### GAP 14 (must-fix): Long recipe's Brew Log is cut off
- **Path:** Recipes → [TEST-TEMP] QA Long (copy of B 1.0, then 42 lines: grist 8, sugar/fruit 5, brew-day hops 11 with whirlpool and hop stand, dry hop 6, process aids 6, spices 4, yeast 2; 11 steps including a 5-step mash; all 6 salts in 3 columns) → Show Brew Log, turns 1–3.
- **Expected:** one Letter page; text shrinks; nothing cut off.
- **Observed:** the screen says "This recipe doesn't fit one page even at the smallest rows." The PDF is one page, but the right column stops at **Whirlpool 20 min**. Whirl rest, Knockout start/end, OG / Knockout pH, Pitch yeast, HeatX, **Ferm temp** and **Set temp** are all missing, and the Notes box is cut too. Printing still goes ahead. A 24-line version with a 3-step mash, hop stand and whirlpool fits completely (`results/q11__TEST_TEMP_QA_Long_414_t1.pdf`).
- **Repro:** turns 1, 2 and 3 all cut. Evidence: `results/q11_long_brewlog_cut.png`, `results/q11__TEST_TEMP_QA_Long_413_t1.pdf`.

### GAP 21 (must-fix): Discard draft is offered on a never-published recipe, and the API refuses it
- **Path:** Recipes → New recipe (blank, [TEST-TEMP] QA Discard check) → editor → **Discard draft** → bar "Discard Draft 1? Its changes go; published versions stay." → **Discard**.
- **Expected:** either the button isn't shown, or it works.
- **Observed:** `DELETE /api/recipe_versions/422` → **422** "This recipe has no published version yet. Retire the recipe instead." That sentence appears as a toast, but the UI has no Retire control anywhere (gap 16), so a user can't get rid of an unwanted new recipe.
- **Repro:** cleanup (drafts 397, 413, 416, 418, 420), then again from scratch through the UI on recipe 318. `results/q16_discard_refused.png`.

### GAP 1 (should-fix): Show Brew Log opens in the same tab
- **Path:** Recipes → any recipe → Show Brew Log (also the list's "Brew Log" link).
- **Expected:** the Brew Log opens in its own tab.
- **Observed:** the link has no `target`. The editor tab navigates to `/recipes/…/brew-log?turn=1` and no new page event fires. Same for brewer1 and breweryDevice.

### GAP 3 (should-fix): An empty amount is accepted and saved
- **Path:** editor → Grist → `lb, [SEED] Sample Crystal 40` → clear the cell → Tab.
- **Expected (brief Q5):** empty turns the cell red with a sentence, and nothing is saved.
- **Observed:** PATCH `{"amount_text":""}` → 200. The amount becomes null, OG drops (3.78 → 3.26), and the cell isn't marked red.

### GAP 4 (should-fix): Minutes and Day cells don't validate; bad values bounce off the server
- **Path:** Hops, brew day → `Min, …Columbus…` → `-5` or `abc` → Tab. Dry hop → `Day, …` → `-1`, `x` or `2.5` → Tab.
- **Expected:** red cell with a sentence, nothing sent (like the amount cells: "Use numbers with + − x / ( ), such as 55 x 1.5").
- **Observed:** the value goes to the API (422). The cell snaps straight back to the old value with no red, and a raw toast appears: "minutes: must be between 0 and 600", "day: is invalid". What the user typed is gone.

### GAP 9 (should-fix): Drafts can't be renamed in the UI
- **Expected:** a draft is renameable.
- **Observed:** there's no rename control in the title bar, version picker or anywhere else. Clicking or double-clicking the draft label does nothing. The API supports it: `PATCH /api/recipe_versions/403 {name}` → 200, a duplicate → 422 "This recipe already has a draft with that name", and a published version → 422.

### GAP 11 (should-fix): A draft discarded by someone else while you type
- **Path:** brewer1 and brewer2 on draft G. brewer1 types in a cell; brewer2 discards G; brewer1 presses Tab.
- **Expected:** a sentence saying the draft was discarded, and a way back to the recipe.
- **Observed:** PATCH → 404 and a toast reading just "Not found". The save indicator keeps saying **Saved**, the dead draft stays on screen and editable, and every further edit 404s.

### GAP 12 (should-fix): Entering a cell appends to the old value
- **Path:** click a cell (or Tab into it) → type a number → Tab.
- **Expected (spreadsheet-like):** typing replaces the cell, or entering selects its content.
- **Observed:** the caret lands after the old value (selection [2,2] on "20"). Typing "25" saves **2025** lb. Under a slow network, one fast-typing run saved `401380` and `380402` lb in the 2-Row cell. All values land correctly with select-all-then-type (see Q10).

### GAP 13 (should-fix): A failed or pending save shows the old value in the cell
- **Path:** block saves (route abort) → Crystal 20 → type 29 → Tab.
- **Expected:** "a failed save says so and keeps the cell".
- **Observed:** the indicator says "Not saved. RETRY" (good), but the cell shows **20.0** at once, and re-entering it shows "20". On a slow network the cell also shows the old value for the whole time it's "Saving…". Retry does send and store 29.

### GAP 16 (should-fix): Recipes can't be retired in the UI
- **Expected:** members can retire recipes (brief §7).
- **Observed:** there's no Retire control on the recipe list, the editor or the brand page. `PATCH /api/recipes/:id {status:"retired"}` works. The API's own error message (gap 21) tells users to retire.

### GAP 18 (should-fix): A line whose product went inactive can't be edited
- **Path:** dry-hop line "[TEST-TEMP] QA Hop T90 Pellet" 50 lb → product 10085 Edit → Active off → back to the editor → change lb to 45.
- **Expected:** the line is kept and marked inactive (the water salts show "inactive"), and it can still be edited or removed.
- **Observed:** the line is kept and the pull-down no longer offers the hop (correct). But the line has no inactive mark, and every amount edit → 422 "No active hop product has that variety and form". The Brew Log still prints it. A new draft copies it.

### GAP 20 (should-fix): Line amounts are silently rounded
- **Observed:** `0.00001` is stored as amount **0** (text "0.00001" kept, cell shows 0.0). `123456.789012` is stored as 123456.789. No message either time. Salts refuse more than 3 decimals instead (gap 7). This technically meets the must-fix wording "a stored value that differs from what was entered", but only below 0.001 lb, so I've sized it should-fix. The team may want to raise it.

### Minor
- **GAP 2:** taproomDevice typing `/recipes`, `/recipes/313` or a Brew Log URL stays on that URL and shows "Not available on a shared device … GO TO HOME". People (bartender1, barMgr, office1) are sent Home as the brief says. No data is shown either way.
- **GAP 5:** in grist and hop rows, Tab stops on the non-editable Lot text (`<p tabindex=0>`) between the amount and the next line.
- **GAP 6:** the pull-down filter is loose. "Munich" lists 2-Row Rahr, Pilsner, Rye and Vienna; "Dextrose" lists Lemon and Lime Purée. Esc on the empty line leaves the typed text there, and the next search appends to it ("Munichzzzq").
- **GAP 8:** Effective OG always shows in the summary bar, even with no fermenter sugar or fruit (brief: "eOG when there is fermenter sugar or fruit").
- **GAP 15:** a draft copied from a draft says "based on <draft name>" in the editor and the Brew Log, not "based on x.y".
- **GAP 17:** a retired recipe opens with no "retired" mark and can still be edited and published. [TEST-TEMP] QA Pale was published as 1.0 after it was retired.
- **GAP 19:** amounts have no upper limit. 999999999 lb and `100000 x 100000` (10 billion lb) save, and OG shows 7,352,248 °P.

## What passed (highlights)
- **Q2:** Use order (tap, click, Tab+Enter) opens `/ingredients/5999#use-order` with Use order in view. The ingredient name links on hop, grain, yeast, fruit and sugar products. 360 px is fine.
- **Q3:** breweryDevice reads the library, products, lots and Use order, and sees no Add / Edit / Delete / Record movement / Count / Add lot / Set / Add offer / reorder controls. Every library write (ingredient, product, count, lot, movement, use-order reorder, offers, purchase orders, settings) → 403 "Not available on a shared device". In Recipes it sees 1.0 and Draft 1 read-only (no editable cell, only Show Brew Log), the Brew Log renders on one page, and every recipe write → 403. taproomDevice gets 403 on every library and recipe read.
- **Q4:** blank recipe and copy of A 1.0 (default name "[SEED] Sample Trail Pale 1.0"). Duplicate names are refused in a brand, case-insensitively and on rename. Drafts badge and brand page list both work.
- **Q5:** `55 x 1.5` → 82.5 and keeps its text after a reload; `8 oz` → 0.5; `2 kg` → 4.4092; `(1+2)*3` → 9. `5 x`, `-3`, `1,5`, `abc`, `1e3`, `10 / 0` turn red with the sentence and aren't saved. Enter keeps the value, Esc restores it.
- **Q6:** add from the empty line in 7 sections plus the mash; ▲/▼, Alt+↑/↓ and drag (pointer) all save; order holds after a reload. ✕ + Undo restores all fields (the line gets a new id). ✕ left alone is gone for good after about 10 s, with no confirm. Fold summaries read correctly.
- **Q7:** bittering suggestion "IBU is off the 40 target: 1.22 lb brings it there" in gold → **Use 1.22 lb** → "within 2 of the 40 target", not gold. A second Boil hop → "Only one hop can be the bittering hop". Whirlpool: checkbox disabled, API 422. The IBU pull-down changes the shown IBU only (no writes; API default unchanged). Keep raised OG 11.9 → 21.0; Scale brought it back to 11.9. 50 lb lime purée (8 °Bx) in the fermenter → eOG 11.8 below OG 11.9 and ABV follows eOG. Gold on IBU, ABV (±0.3) and SRM (±1) works.
- **Q8:** first publish = 1.0; short → 1.1 (minor); "Based on 1.0; 1.1 has been published since"; 152 → 2.0 (major). Draft-from-draft lines are identical. Duplicate draft names refused (also case-insensitively). Discard leaves 1.0, 1.1 and 2.0 unchanged. 1.0 opens read-only (only New draft), prints on 1 page, and an API edit → 422.
- **Q9:** stale saves → 409 with "Someone else changed this draft. Here is the current one." and the current draft; nothing overwritten silently. Two drafts published at once → 2.1 and 2.2. One draft published twice at once → 2.3 plus one refusal. No duplicate numbers.
- **Q10:** 7 fast edits on a slow network (select-all then type) all stored, in order. Double-clicking Publish on a slow network → one version (2.4). Leaving the page or closing the tab mid-save still saved.
- **Q11:** A 1.0 turns 1–3, A Draft 1 ("Draft 1 · based on 1.0"), B 1.0, an empty recipe and a 24-line recipe each fit one Letter page. Header OG, IBU (with equation name and brand target) and SRM match the editor. Ferm temp = knockout (Ale 68 for A; B's recipe 64).
- **Q12:** typical attenuation 82 changes FG 2.67 → 2.18; low ≤ typical ≤ high is enforced; values over 100 are accepted. Knockout: brand 66 → Ferm temp 66; recipe 64 → 64; Ale 70 → 70, then put back to 68. IBU equation Tinseth: calc default, suggestion (1.82 lb) and gold comparison all follow, and the Brew Log says "Tinseth 28.6". Settings limits at, inside and outside, through UI and API: mash / vorlauf / lauter 0–600 (integers), cell count 0.1–10, density 8.0–10.0.
- **Q13:** bartender1, barMgr, office1 and taproomDevice have no Brewery/Recipes nav and get 403 on recipes, versions, lines, drafts, publish, brew_log, brands, settings and categories. The three people go Home on a typed URL. brewer1, floater and splitRole edit cells and brand recipe fields in the UI, see no Ale/Lager inputs or settings Edit, and get 403 on both through the API.
- **Q14:** the list, new-recipe form, editor (9 grids scroll inside their own box), pull-down, Undo, scale bar, publish and new-draft bars, brand page, settings dialog and Brew Log all have no sideways page scroll at 360 px. ▼ by tap reorders.
- **Q16:** no seeded or reference row changed: recipes A and B, versions 394/395/396, all non-test brands, ingredients and products in all 14 categories, Ale/Lager 68/53, and every Brewery setting value. Only `updated_at` and `lock_version` moved.

## Driven through the UI vs the API
- **Through the UI:** all navigation, Stop 0, device views, brand creation and brand recipe fields, New recipe, every cell, line, reorder, undo and fold action, bittering, the IBU view, yield Keep/Scale, fruit, Publish and New draft, draft discard (D-a, G, 318), two-person and two-tab editing, slow network, Brew Logs, Ale/Lager and settings (including limits), the 360 px checks, run-out and deactivation of the test hop, and retiring the test brand.
- **API only:** the 403 matrix for devices and roles (each write aimed only at [TEST-TEMP] rows, or sending the current value back); settings limits (also done in the UI); draft rename (no UI exists); retire recipe (no UI exists); some setup drafts (D-c/D-d repro, E/F/G/slow drafts, the trimmed "medium" draft); the rename of recipe 313; cleanup.

## Ids made (all [TEST-TEMP]) and cleanup
- **Brand** 7192 "[TEST-TEMP] QA Brand": status set to **Retired**.
- **Recipes**, all **retired**: 311 QA Blank, 312 QA Pale, 313 QA Pale Copy, 314 QA Long, 315 who brewer1, 316 who floater, 317 who splitRole, 318 QA Discard check.
- **Published versions** (can't be removed): 398 (312 v1.0); 399 1.0, 400 1.1, 401 2.0, 406 2.1, 403 2.2, 407 2.3, 412 2.4 (recipe 313).
- **Drafts discarded:** 402, 404, 405, 408, 409, 410, 411, 414, 415, 417, 419, 421.
- **Drafts left inside retired, never-published recipes** (discard refused, see gap 21): 397, 413, 416, 418, 420, 422.
- **Library:** ingredient 6012 "[TEST-TEMP] QA Hop" (can't be deleted while it has a product); product 10085 "[TEST-TEMP] QA Hop Pellet", now **inactive** with 0 on hand; lots 7061 and 7062 (empty); movements 9236 (used), 9237 (count), 9238 (opening) and the "[TEST-TEMP] use it all" movement.
- **Shared rows changed and put back:** Brewery settings (IBU equation, vorlauf, cell count, density and each limit tested) back to their Q1 values; Ale knockout 68 → 70 → 68.

## Deviations from the brief (my process)
- When checking the copy's default name I kept it, so recipe 313 was briefly called "[SEED] Sample Trail Pale 1.0" (under my [TEST-TEMP] brand). I renamed it to "[TEST-TEMP] QA Pale Copy" by API about a minute later.
- In the Q2 keyboard test I reloaded the hop product page (reached by tapping) with a direct `goto` between Tab runs. I also reached a few later pages through `goto` of a page I had first opened by tapping.
- I edited some of my own scripts with `sed -i` rather than the Write tool. One command contained an empty, no-op `cat > /dev/null` heredoc. No `rm` was used.

## What I couldn't test
- **Drag by long-press on touch** (not simulated; reorder on the phone was checked with ▼ only) and real printer output (Chromium's `page.pdf` Letter was used).
- **IBU, OG, SRM and ABV against an independent reference calculation.** I checked consistency (editor = API = Brew Log) and the direction of changes only.
- **Not exercised:** the Lager path for a brand; brand whirlpool / hop stand minute overrides; the default process template; the device's Receive and offer flows in the UI (only their API 403s); the Brew Log's per-turn differences, beyond checking that each turn renders on one page.
- **Out of scope:** email, push and service worker (local only).
