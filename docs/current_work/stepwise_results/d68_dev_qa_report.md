# D68 — independent QA pass on DEV

- **Date:** 2026-12-01/02 (America/Denver evening into next day)
- **Build:** `DEV · a0b5c69` on every page checked (ribbon read on Home, Recipes, editor, Brew Log, settings, library)
- **Target:** https://rockcut-ui-dev.fly.dev / https://rockcut-api-dev.fly.dev only
- **Personas used:** owner, owner2, breweryMgr, brewer1, brewer2, floater, splitRole, barMgr, bartender1, office1, taproomDevice, breweryDevice (all 12 in the table)
- **Verdict:** pass with gaps — 1 must-fix, 1 should-fix, 1 minor. No 500s, no crashes, no lost saves or silent overwrites, no seeded row changed.

## Summary

| # | Scenario | Result | Notes |
|---|---|---|---|
| D1 | Baseline (owner) | PASS | Ribbon `a0b5c69`; recipes A (50: 1.0 = v62, Draft 1 = v63) and B (51: 1.0 = v64), brands 1191/1192, Ale 68 / Lager 53, all settings saved to `results/d1_*.json` |
| D2 | Stop 0 + main path (brewer1) | FAIL | Gap 1 (must-fix), gap 2 (should-fix); everything else worked |
| D3 | Real network (brewer1) | PASS | Fast Tab, `slow()`, double-click Publish, blocked save + Retry |
| D4 | Two people (brewer1 + brewer2) | PASS | Stale sentence + current draft; concurrent publishes 1.1 / 1.2; discard while typing |
| D5 | Brew Log (brewer1, breweryDevice) | PASS | A 1.0 turns 1–3 and B 1.0: 1 page; 46-line recipe: exactly 2 pages |
| D6 | Brands and settings (breweryMgr) | PASS | Follows through to editor and Brew Log; limits in UI and API; all put back |
| D7 | Who, full matrix (12 personas) | PASS | UI and API agree for every persona |
| D8 | 360 px touch (brewer1) | PASS | No sideways page scroll; every bar reachable |
| D9 | Release-build extras (owner) | PASS | Gap 3 (minor); no "New version available" prompt appeared |
| D10 | Seeded diff + cleanup (owner) | PASS | All seeded rows identical to D1; settings / Ale / Lager values back |

## Gaps

### Gap 1 — must-fix — A second Bittering checkbox is offered, but the API refuses it, and "Not saved · Retry" sticks

- **Path:** Brewery → Recipes → (a `[TEST-TEMP]` draft) → Hops, brew day → tick **Bittering** on one Boil line, then tick it on another Boil line.
- **Expected:** One Boil hop line can be bittering. Either the UI moves the mark to the new line, or it doesn't offer the second checkbox. No action the UI offers should be refused by the API.
- **Observed:** The second checkbox is enabled. Ticking it sends `PATCH /api/recipe_versions/67/lines/471 {"bittering":true}`, which gets **422** `{"bittering":["Only one hop can be the bittering hop"]}`. The page shows "Only one hop can be the bittering hop" and **Not saved. RETRY**:
  - Retry sends the same request and gets 422 again.
  - The "Not saved. RETRY" indicator stays up after later, unrelated saves that succeed (a Minutes edit returned 200, and it still read "Not saved.").
  - The checkbox stays unticked, so no wrong data is stored.
  - The banner wrongly tells the user that later edits didn't save.
- **Repro (from scratch):**
  1. New recipe → copy of `[SEED] Sample Trail Pale` 1.0 as `[TEST-TEMP] D68DEV Repro` (recipe 54, draft 67).
  2. Tick Bittering on Cascade (472) → saved.
  3. Tick Bittering on Columbus (471) → 422 and the stuck banner.
  4. First seen on recipe 53 / draft 66 (lines 462 and 463), the same way.
- **Evidence:** `results/shots/gap_bittering.png`, `scripts/repro_bitter.js`.

### Gap 2 — should-fix — An emptied Minutes or Day cell is saved as blank, with no red sentence

- **Path:** Editor → Hops, brew day → Min cell → clear it → Enter. Also Hops, dry hop → Day cell → clear → Enter.
- **Expected:** The brief's change list says: "empty, bad Minutes or Day values are red with a sentence and not sent."
- **Observed:**
  - Nothing turns red and no sentence appears (`aria-invalid` stays false).
  - The client sends `{"minutes":null}` (and `{"day":null}`) and gets 200, so the line is stored with no minutes or day.
  - The IBU changes (for example 9.7 → 8.9).
  - The Brew Log then shows the hop with a blank "When".
  - By contrast, `abc` gives "Use a number, such as 12 or 12.5." and `-5` gives "Minutes run from 0 to 600.", and neither is sent.
- **Repro (from scratch):**
  1. On recipe 54 / draft 67, line 472: clear Min → Enter → `PATCH … {"minutes":null}` 200.
  2. On recipe 53 / draft 66, line 475 (a dry hop): set Day 3, then clear it → `PATCH … {"day":null}` 200.
- **Evidence:** `results/shots/gap_emptymin.png`, `scripts/repro_empty.js`.

### Gap 3 — minor — After the other tab publishes, a second tab still shows the draft as editable, and its edit sticks at "Not saved · Retry"

- **Path:** As owner, open a `[TEST-TEMP]` draft in two tabs. Tab 1 publishes (Minor). Tab 2 edits a cell.
- **Expected:** Like a stale save, tab 2 gets a sentence and the current state, which here is the published, read-only version (or a link to it).
- **Observed:**
  - Tab 2 keeps the draft title bar (Rename / Discard draft / Publish).
  - Its edit gets 422 and the sentence "Version 1.2 is published. Make a new draft to change it." It also gets a persistent **Not saved. RETRY**, and Retry can never succeed.
  - Tab 2's Publish bar shows "Minor 1.2" **disabled**, so there's no double publish, and no data is lost or overwritten.
  - The user has to reload to see the real state.
- **Repro:** Reproduced twice: recipe 52 drafts "block" and "d9 44166", which became 1.1 and 1.2 (`scripts/d9.js`).

## What passed (highlights)

- **Stop 0:**
  - The hop product page's **USE ORDER** opens `/ingredients/1346#use-order`.
  - The ingredient-name link opens the ingredient.
  - `breweryDevice` sees the library, products, lots and Use order. It has no Add / Edit / Record movement / Count / Add lot / Set / reorder / drag handles, and its writes are 403.
  - `taproomDevice` gets 403 on library reads.
  - A deleted `[TEST-TEMP]` product (1855) shows "Product not found", for brewer1 and for breweryDevice.
- **Recipes:**
  - Blank and copy-of-A-1.0 recipes were made through the UI. The copy's default name is "[SEED] Sample Trail Pale 1.0", and the draft reads `based on "[SEED] Sample Trail Pale" 1.0`.
  - A never-published recipe offers Retire, not Discard.
- **Cells:**
  - `55 x 1.5` → 82.5, and the cell shows "55 x 1.5" again when re-entered.
  - `8 oz` → 0.5 lb.
  - These give red sentences and aren't sent: `5 x`, `-3`, `3,5`, `10001` ("at most 10,000 lb"), `0.00001` ("smallest 0.0001 lb"), and a salt at 161 oz ("at most 160 oz").
  - Entering a cell selects its text. Esc puts the old value back. Everything survived a reload.
- **Lines:**
  - The empty line's type-to-filter + ↓ + Enter adds a line, which shows at once while saving, and a new empty line follows.
  - Esc in the pull-down keeps the old pick.
  - ▲, Alt+↑ and a mouse drag on the handle all reorder the lines, and the API matches.
  - Two ✕ inside 10 s share one "Removed 2 lines" bar, and Undo restores both in order with their amounts. After 11.5 s Undo is gone and the removal stands.
  - Every fold chevron (the top bar plus 8 sections) shows its one-line summary.
- **Bittering:**
  - Off target, the row reads "IBU is off the 40 target: 1.64 lb brings it there. USE 1.64 LB". The button set 1.64, giving IBU 39.9 (no longer gold).
  - Within target it reads "IBU is within 2 of the 40 target."
- **Gold:**
  - ABV and SRM off target are gold (rgb 184,134,11).
  - IBU 41.7 vs 40 (inside ±2) is not gold; IBU 45.3 under Tinseth is.
- **Yield:**
  - Changing it to 14 with **Keep amounts** left the amounts as they were and recalculated (OG 3.3 → 1.7).
  - Changing it back to 7 offered **SCALE INGREDIENTS (×0.524)**, which scaled every line and the salts (mash 3.5 → 1.834, kettle 1 → 0.524).
- **eOG:** Moving sugar to the Fermenter adds an "Effective OG" tile.
- **Versions:**
  - The Publish bar reads "Minor 1.0 / Major 1.0" on first publish, then "Minor 1.1 / Major 2.0", then "Minor 1.2 / Major 2.0". 1.0 → 1.1 → 2.0 were made correctly.
  - 1.0 was byte-identical after later publishes. A PATCH on published 1.0 gives 422 "Version 1.0 is published…".
  - Rename: Esc cancels and Enter saves. A duplicate draft name gives "This recipe already has a draft with that name".
  - "Based on 1.0; 1.1 has been published since" shows.
  - A draft of a draft reads `based on "[TEST-TEMP] D68DEV dW" (from 2.0)`. After discarding dW, dV reads "based on 2.0".
  - Retire leaves the list, **Show retired** brings it back marked Retired, it opens read-only with **PUT BACK IN USE**, and API writes are 422. Put back works.
- **D3 (real network):**
  - 11 top-bar cells typed with no pause between Tabs all stored (0 diffs), with and without `slow()`. Grid amounts and minutes were also fast-Tabbed: everything stored.
  - Out-of-range values went red and weren't sent.
  - Double-clicking Minor sent exactly 1 publish POST, both normally and under `slow()`.
  - With saves blocked by a route abort, the cell kept "77 + 1" with "Not saved yet." and RETRY. After unblocking, Retry stored 78 / "77 + 1".
- **D4 (two people):**
  - On the same cell or different cells, the stale user got "Someone else changed this draft. Here is the current one." with a 409. Nothing was overwritten, and the next edit saved.
  - Two Minors at once (both bars read "MINOR 1.1") gave 1.1 and 1.2, no duplicate.
  - A discard while the other person typed gave "This draft was discarded by someone else. Back to the recipe".
- **D5 (Brew Log):**
  - A 1.0 turns 1–3, and B 1.0, each print 1 Letter page (`page.pdf`), with nothing wrapped or clipped.
  - The `[TEST-TEMP] D68DEV Long` draft (46 lines) shows "This recipe doesn't fit one page even at the smallest rows, so it prints on 2 pages. Nothing is cut off." It prints exactly 2 pages. "Hops (continued)" repeats its title and header, and Notes isn't split.
  - The same results hold as breweryDevice.
  - Header numbers match the editor (A: 11.9 / 30.6 / 5.1; Long: 14.1 • 14.0 / 51.6 / 39.2).
  - The draft name and "based on" print. Ferm temp follows the recipe, then the brand, then Ale / Lager.
- **D6 (settings and brands):**
  - The UI and the API both reject: Vorlauf 601, Mash rest −1, Lauter 600.5, cell count 10.1 / 0.05 / 10.5, density 7.9 / 10.01 / 10.1, and the equation "bogus". All were 422 with sentences, and nothing was stored.
  - IBU equation → Tinseth: the editor note and the Brew Log say "Tinseth 45.3".
  - Ale 70 → Ferm 70; brand override 62 → 62; Lager → 53; attenuation 80 → FG recalculates. Attenuation high 102 was accepted.
  - All put back: settings values equal D1 (lock_version 57 → 59) and Ale 68 / Lager 53.
- **D7 (matrix, UI vs API):**

  | Persona(s) | Recipes nav and URL | Editor controls | Recipe / line writes | Settings Edit + knockout | Settings / knockout API | Brand recipe fields |
  |---|---|---|---|---|---|---|
  | owner, owner2, breweryMgr | yes | all | 200 | shown | 200 | 200 |
  | brewer1, brewer2, floater, splitRole | yes | all (incl. Retire) | 200 | hidden (settings read-only) | 403 | 200 |
  | breweryDevice | yes | only Show Brew Log | 403 | hidden | 403 | 403 (no Brands nav) |
  | barMgr, bartender1, office1, taproomDevice | no; typed `/recipes` and `/recipes/53` go Home | — | 403 | — | 403 | 403 |

  Every GET for the last row is 403 too. barMgr, bartender1 and office1 typing `/brewery/settings` also go Home.
- **D8 (360 px):** The list, New recipe, the editor and every bar have no sideways page scroll, and every button is inside 0–360: Publish (Minor / Major / Cancel), New draft, Rename input, Retire, Scale / Keep, Undo. Tap-editing a cell (`10 + 2` → 12) works, ▲/▼ by tap works, and the Brew Log 2-page notice shows at 360.
- **D9:**
  - A hard reload of the editor and of the Brew Log tab comes back to the same draft and turn.
  - The console sweep of the list, both seeded editors, Draft 1, a brand page, settings, a `[TEST-TEMP]` editor and the Brew Log found **no console errors** other than the expected 422 in gap 3.
  - No "New version available" prompt appeared during the pass, so I can't say what it does.

## Observations (not gaps)

- `scripts/lib.js` `api()` fetches a relative path, which on DEV returns the UI's `index.html`. I added `scripts/qa.js` `apiX()`, which prefixes `https://rockcut-api-dev.fly.dev`. lib.js is unchanged.
- **Zero 5xx** responses in the whole pass (every script logged them).
- Scale factor for 14 → 7 bbl was ×0.524, not ×0.5. It appears to scale on end-of-boil volume, with the fixed losses included. Flagging in case ×0.5 was intended.
- The bittering suggestion's **USE x LB** button is green (rgb 47,90,32). The brief says the suggestion is "gold when off target"; I couldn't find gold on that row (the IBU tile itself was gold).
- Both concurrent Publish bars read "Minor 1.1". The second to land became 1.2 with no notice, which is consistent with "takes the next number at that moment".
- A draft discarded by someone else still shows a **SHOW BREW LOG** link to the deleted version, which returns 404.
- `taproomDevice` typing `/brewery/settings`, `/brands` or `/ingredients/…` gets the existing "Not available on a shared device · Go to Home" page, not a redirect. No data or API calls were made. Recipe URLs do go Home.
- Brewery employees (brewer1, brewer2, floater, splitRole) and breweryDevice can open Brewery settings read-only, with no Edit or knockout Save.
- Seeded salts on recipe A show an "inactive" mark. This was already so at D1 and isn't something I changed.
- On the 2-page Brew Log, page 2 carries only the left column's continuation, because the right column fit on page 1.

## Seeded data

At D10, `/api/recipes/50`, `/api/recipes/51`, `/api/recipe_versions/62`, `/63` and `/64`, `/api/brands/1191` and `/1192`, and `/api/brand_categories` were **byte-identical** to D1. `/api/brewery_settings` has the same values (only `lock_version` and `updated_at` moved). I never edited, published, discarded, retired or reordered a seeded row; seeded recipes were only opened, version-picked and printed.

## Ids made, and cleanup

| Kind | Id | Name | Made by | Final state |
|---|---|---|---|---|
| Brand | 1193 | [TEST-TEMP] D68DEV Brand A | brewer1, UI | **Left active**: the API refused `status: inactive` (422) and I didn't guess other values. Recipe fields set back to Ale / 74-78-102 / no override |
| Recipe | 52 | [TEST-TEMP] D68DEV Blank | brewer1, UI (blank) | Retired (published 65 = 1.0, 73 = 1.1, 80 = 1.2) |
| Recipe | 53 | [TEST-TEMP] D68DEV Copy A | brewer1, UI (copy of A 1.0) | Retired (66 = 1.0, 68 = 1.1, 69 = 2.0; draft 71 left; draft 70 discarded in the UI) |
| Recipe | 54 | [TEST-TEMP] D68DEV Repro | brewer1, UI (copy of A 1.0) | Retired (67 = 1.0, 77 = 1.1, 76 = 1.2; drafts 72, 74, 75 left; draft 78 discarded in the UI) |
| Recipe | 55 | [TEST-TEMP] D68DEV Long | brewer1, UI (copy of B 1.0) | Retired (never published; draft 79) |
| Ingredient | 1359 | [TEST-TEMP] D68DEV Spice | brewer1, UI | Deleted (API by id, 204) |
| Product | 1855 | [TEST-TEMP] D68DEV Spice product | brewer1, UI | Deleted in the UI (product page → Delete product) |

Leftover drafts on retired recipes: `DELETE /api/recipe_versions/<id>` (my guess at the route) returned 422, so I left them. Retiring the recipe removes them from the lists. The shared Brewery settings row and the Ale / Lager defaults are back to their D1 values.

## UI vs API

- **Driven through the UI:** everything in D2–D6, D8 and D9. That covers making the brand, recipes, drafts, ingredient and product; all cell, line, reorder, Undo, bittering, scale, rename, publish, discard and retire actions; and all settings, knockout and brand-field changes.
- **API only:**
  - The D1 / D10 reads.
  - D7's no-op writes (current values sent back, on my own rows).
  - The out-of-range settings writes.
  - The PATCH on a published or retired version.
  - The final cleanup: retiring recipes 52–55 and deleting ingredient 1359.
- **A few navigations used typed URLs:** the D7 typed-URL checks, and reopening a deleted product or my own ingredient.

## Couldn't test / not tested

- **Long-press drag on a real phone:** skipped (Matt's check). On desktop, the handle was dragged with a simulated mouse. On the phone, ▲/▼ was tapped.
- **"New version available":** it never appeared, so I couldn't see what it does.
- **An Undo across a server restart, and an inactive-product line marked inactive:** not tested. I didn't deactivate any product.
- **A medium recipe close to the one-page limit:** not built. I checked that the fit-on-one recipes print on one page and the 46-line one on exactly two.
- **Shared DEV, one tester:** the pass ran on shared DEV with no other testers that I noticed. There were no load 500s, so nothing needed repeating.
