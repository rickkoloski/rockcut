# D68: Recipes (COMPLETE)

**Spec:** `docs/current_work/specs/d68_recipes_spec.md`. **Plan:** `planning/d68_recipes_plan.md`. **Brief:** `prompts/d68_builder_brief.md` (Stops 0–9).
**Branch:** `d68-recipes` (PR #PR_NUMBER). **Tested on DEV:** `7305bcf`. **On prod:** not yet. Recipes aren't in use before D66, D67, and D69 (Matt, 2026-12-02).

## What changed

| Area | Change |
|---|---|
| Carry-ins (Stop 0, 0b) | The hop page links to its Use order; the brewhouse device reads the Ingredient Library; the D63 carry-ins listed in the brief |
| Data and calculations (Stop 1) | New recipe tables (recipes, versions, lines, steps, salts), brand categories (Ale, Lager) and brand recipe fields (target IBU, attenuation low / typical / high, knockout, template), Brewery settings values in use; `Recipes.Calc` for OG, eOG, FG, ABV, IBU (Tinseth and the default), SRM (Morey), and the bittering suggestion. The old recipe code is retired; brew turns point at a recipe version |
| API (Stop 2) | Recipes, versions (draft, publish minor / major, discard, rename, retire, put back), lines with math and units in amounts, reorder, Undo of a removed line (`restore_of`, held in memory for 60 s), `move_bittering` |
| Editor (Stop 3) | One page per recipe version: top bar values, grist, sugar and fruit, hops (brew day and dry), process aids, spices, yeast, water and salts, steps; summary bar with gold off-target values; yield Keep or Scale; folds; 360 px; who may edit per the matrix |
| Brew Log (Stop 4) | One Letter page with 3 turns; a recipe that can't fit continues onto exactly 2 pages, with "(continued)" headers; opens in its own tab, also from the brewhouse device |
| Import (Stop 5) | `mix rockcut.import_recipes PATH [--replace] [--dry-run]` and `Release` eval. Not run on DEV or prod |
| QA fixes (Stops 7–9) | Cells select on entry, keep typed text on a failed save, refuse empty or out-of-range values with a sentence; limits (10,000 lb a line, 160 oz a salt); rename, retire; a draft discarded or published elsewhere; refusals aren't offered for Retry; picks and choosers show the new choice at once while saving; the bittering mark moves |

**Migrations:** `20261126120001`–`03`, `20261126130001`. The first rebuilds the recipe tables (the old ones held no real data). Rollback needs a pre-release snapshot.

## Checks

- **Local:** ExUnit 3,309, vitest 664 at Stop 9. Final full Playwright: 786 passed and 1 failed (S73, phone board drag; passed alone), 381 not run; then ingredients 264 and recipes with d58 117 passed.
- **Real recipes:** the 19 workbook recipes (57 Brew Logs) fit one page each, checked by the lead after Stops 7 and 7b on a scratch copy.
- **Local QA:** first pass fail (21 gaps, all fixed in Stop 7), then rechecks 1–6 (pass with gaps each time; gaps 22–35 fixed in Stops 7b–9). Recheck 6: gap 36 (minor), backlogged.
- **DEV Playwright (`a0b5c69`, then `7305bcf`):** no clean single run; DEV load timeouts each time. At `7305bcf`: full run 553 passed, 2 failed (R2, O13; both passed alone), 614 not run; reruns production 218, brewery-board 232 + S123 alone, ingredients 264, recipes with d58 116 + the manager test alone, board-replace 2.
- **DEV QA:** first pass (`a0b5c69`) pass with gaps (1 must-fix, 1 should-fix, 1 minor; gap 2 is by design). Recheck (`7305bcf`) pass with gaps: gaps 1 and 3 fixed, new gap 4 (must-fix), carried.
- **Phone (Matt, DEV):** the long-press drag was not checked.

## Carried (Matt)

- **D66 Stop 0:** gap 4, changing the bittering hop's Use leaves the screen and stored data out of step (Task 6507).
- **Backlog (PortableMind):** a "Not saved" change dropped on reload or close with no warning (Task 6503).
- **Not filed yet:** the S160 Scheduler Move-mode flake; the DEV reseed times out after a full DEV run (one transaction over DEV's 15 s limit; worked around with a longer timeout in the eval).
- **Brew day (D66):** kettle salt flame-out timing can't be stored.
- **Open:** importing the 19 real recipes into DEV (not approved; Matt's Galactic test recipe on DEV is to be deleted first).
