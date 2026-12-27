# D72 DEV QA recheck 1: brew turn screen redesign

- **Date:** 2026-12-24 (America/Denver), run between about 15:52 and 17:10 local.
- **Build:** `5c78703`. The ribbon "DEV · 5c78703 — fictional test data only" was checked first.
- **Hosts:** UI https://rockcut-ui-dev.fly.dev, API https://rockcut-api-dev.fly.dev. Prod and localhost were never touched.
- **Result:** **pass with gaps**.
  - Pass 1's gaps 4–12 are all **fixed**.
  - One new gap, 13 (minor, wording).
  - Nothing seeded, real or shared was left changed. The one per-person setting I touched is back to the same value but now stored explicitly (see the diff).

## Personas used

| Persona | Used for |
|---|---|
| `owner` | Baseline and final snapshots, ribbon |
| `breweryMgr` | Ingredients, lots, brand, YB4 record and count, users and codes, Undo start (manager), Mark Brew day not done, No brew record, cleanup |
| `brewer1` | Recipe and versions, batches, the turns (A, C, D, E, F), Brew Log print, calc rule, 7092, Undo start (brewer) |
| `brewer2` | Phone 360 × 780 (title, dialogs, Back, Not saved), holder seen on B |
| `breweryDevice` | 800 × 1154: salts, staff codes, reload / new tab / Hand over / 30 min / Finish, pitch and Link, bittering prompt not offered, Undo start menu, title |

The other personas were only read by the snapshot (their `/api/me`).

**Staff users:**
- 7793 `[TEST-TEMP] DEV QA Brew Staff` (`test-temp-devqa-d72-r1@rockcut-test.com`, code 1)
- 7794 `[TEST-TEMP] DEV QA Brew Staff 2` (`test-temp-devqa-d72-r1b@rockcut-test.com`, code 2)

Both were made in Users & Roles with a Suggested code. The codes are only in `results/code1.txt` and `code2.txt`. They were never printed, logged or screenshotted: the request log masks `staff_code`, and the storage check reports only whether a stored value holds a code.

## Per gap: 4–12

| Gap | Verdict | Evidence |
|---|---|---|
| 4 Salts on a turn not started (no saved Change) | **Fixed** | A, B and C before Start show Gypsum Mash 4 oz, Lauter 1 oz and Kettle 1 oz as lines. Checked at 1440 (brewer1), 360 (brewer1) and 800 × 1154 (device), and again after a reload. `GET /api/production/batches/<id>/turns/1` (status `not_started`) lists the three salts (`salt:…:mash/lauter/kettle`). |
| 5 Brew Log split gravity box | **Fixed** | In print media every value is whole (`scrollWidth = clientWidth`): 16.25 °P, 12.15 °P, 9.80 °P, and **1.0577 SG** (a reading entered in SG). The gravity half is 63 px. Screenshot: "First gravity / pH 16.25 °P 5.25". One Letter page. |
| 6 Brew Log hop cells | **Fixed** | Both hop names are 7 px with `text-overflow: ellipsis`. "[TEST-TEMP] DQ Bitter Hop" is cut to "[TEST-TEMP] DQ B…" and a 57-character name to "[TEST-TEMP] DQ …". The form ("T90", "Leaf") is 7 px and whole. The PDF is one Letter page. |
| 7 Link a source by the person who pitched | **Fixed** | Device, B: a No record 1 lb pitch with code 2, then Link a source → YB4 with code 2. Pitch 38 has `linked_by` Staff 2, `linked_at` 23:36:44Z and `linked_device` "Brewhouse tablet". The row reads "linked by [TEST-TEMP] DEV QA Brew Staff 2 · 12/24 16:36 · on Brewhouse tablet". The Turn log says "Linked a source: 1 lb TTDQ-1 from YB4". |
| 8 Reload keeps the held code | **Fixed** (three ways to forget not tried) | Start with code 1 → a write → reload the same tab → a write. No question, and the API records Staff (7793) on the Brewhouse tablet. The hold is in **sessionStorage** (`rockcut:turn-holds`); localStorage holds no code. It is gone in each of these cases: a **new tab** (asks again; header shows JOIN), **Hand over** (after a reload the next write is Staff 2, not Staff), **31 idle minutes** (`page.clock`: no question at 20 minutes, asks at 31), and **Finish** (the sessionStorage key is gone). Forget, a refused code and unpairing weren't tried (see below). |
| 9 Singular counts | **Fixed** | "1 pitchable" and "1 brick" in: To pitch (header, Post Boil), Planned source, the pitch row ("1 pitchable TTDQ-2 from … DQY-PT1", "1 brick TTDQ-1 from … DQY-BR2"), the pitched summary, the Turn log, the batch page Yeast and Log, and the Brew Log Pitch and Pitched rows. The pickers say "1 brick left", "1 pitchable left" and "1 pitchable on hand". Plurals are still right ("5 pitchables", "10 bricks"). |
| 10 Phone title | **Fixed** | Brand renamed to 70 characters. At 360 px (brewer2) "#8927416" and "· Turn 1 of 1" are whole and inside the screen (left 102–282 px, not clipped), and only the brand shortens (24 px, ellipsis). The same at 800 × 1154 on the device. No sideways scroll. |
| 11 Holder after the 30-minute hold | **Fixed** | Device, B, holder Staff 2: 31 idle minutes → a write asks → code 1. The API `turn.holder` is Staff (7793), the device header says "Brewing: … Staff on Brewhouse tablet", and brewer2's phone says the same. The Turn log has "Took over from [TEST-TEMP] DEV QA Brew Staff 2 on Brewhouse tablet". The same works in a new tab with code 2. The holder's own code again logs nothing. |
| 12 Bittering prompt | **Fixed** (it works under decision 26) | **A** (on 1.0, Bittering ticked on the recipe): the bitter hop checked from DQB-2 (15 % against the expected 12 %) shows "…Make a draft with the bittering hop at 2.15 lb (now 1.5 lb)? YES / NO". **Yes tapped twice** sent one POST and made one draft (1534, the bitter hop at 2.15 lb, Bittering kept). The Turn log says "Bittering default: made Draft 1 (… 2.15 lb, was 1.5 lb)". **D** (1.0): No → the prompt stays gone after a reload, and the log says "Bittering default: kept 1.5 lb". **C** (on 1.1, which has Bittering unticked; ticked only on C's own recipe, PATCH `…/batches/16066/recipe/lines/11153`, and 1.1 itself stayed unticked): the same check shows no prompt, and `bittering_drafts` is []. **Device** (B, 1.0, same check): no prompt. brewer1 on B sees it. |

## New gaps

### GAP 13: minor (R2). The bittering answer reads "Draft Draft 1 made · Open"
- **Path:** A → Boil → the bitter hop checked from DQB-2 → YES → reload.
- **Expected:** decision 25 says "Draft v1.3 made · Open".
- **Observed:** "Draft Draft 1 made · Open". The new draft's own label is "Draft 1", and the line puts "Draft" in front of it. (The Turn log reads correctly: "made Draft 1".)
- **Reproduced:** on the reload and again from scratch in a new browser context (`r5_hoprows.js`).

## Regression sweep (R5)

**The calc rule's four kinds, on A** (one lot change: bitter hop from DQB-2; one reading: preboil 9.80 °P against a 10.3 target).

1. **Calc** (Brew Log): OG 11.9, IBU "31.2 calc" (the bitter hop's Calc is **21.0** at the drawn 15 % lot; the aroma hop's is 10.2), Color 3.2. The reading didn't move them.
2. **Targets:** the bitter line shows "(plan 16.8)", the plan at the expected 12 % lot. The reading targets stay at Preboil 10.3, End of boil 11.9 and OG 11.9. The sugar offer says "Expected OG 11.4 °P is 0.5 °P under the target 11.9 °P".
3. **Current turn:** OG went from → 11.9 to **→ 11.4** after the preboil reading. IBU "21 added so far → 31.2", later "32.3" with the aroma hop at its actual 33.5 minutes (11.3 against plan 10.2). SRM 3.2 follows the Calc.
4. **Recipe expected:** stayed 11.9 °P / 27 / 3.2 / 7.5 bbl throughout. **Act:** 21.0 and 11.3, total 32.3.

**Finish changes no number:** `calc_compare` before and after Finish is identical, except that the sugar offer goes away on the finished turn.

**Undo start** (read as pass 1's gap 37; "gap 13's four cases" in the brief matched no gap 13 in the docs):
1. **Before check-off:** E started (#8927420), brewer1's turn menu offers UNDO START, and E is back to **P5**, Not started.
2. **After check-off:** A (finished, Check off now). The turn menu has only HISTORY for breweryMgr, brewer1 and the device. The API gives breweryMgr 422 "Brew day is checked off, so turn 1's start can't be undone. Mark Brew day not done on Brewery → Production first." and brewer1 403 "Only the person brewing this turn or a Brewery manager…".
3. **Mark Brew day not done:** from A's board card ("… is brewing again"). The check-off refusal is gone. A still has checks, so the API now says "Turn 1 has lines checked off… Un-check them first", and the menu doesn't offer it. That is consistent.
4. **No brew record:** F's board card → "No brew record for this batch. Check off anyway?" → #8927420 fermenting with No brew record. Start clears it (`no_brew_record: false`). UNDO START is still offered, and it puts No brew record back (`true`).

**7092:** C's aroma line → Change… → DQ Bitter Hop, Whirlpool 20 min → Check.
- The line, the batch page (planned 2 lb / used 2 lb) and the Brew Log ("DQB-1 · 12.0% · DQ Bitter Hop · Whirlpool · 17.7") all name the bitter hop.
- Stock: DQB-1 went from 44 to 42 lb. The aroma lot didn't move.

**Phone Back** (brewer2, 360 × 780, D):
- Five dialogs fit (296 px, or full screen for the pitch Change) and phone Back closes each, staying on the URL: Change (Correct), Finish, the turn menu, Change the pitch, Add a line.
- Back with a "Not saved: Network Error" line asks "Not saved … STAY / LEAVE ANYWAY". The offline value was never stored.

## Observations (not numbered gaps)

- **"(plan …)" only once the boil has a start time.** Before the boil time is recorded, a checked hop line reads "Boil · 60 min · planned 1.5 lb · 21 IBU", with no target. After it, the line reads "Added 16:21 · 58.7 min to flame out · 21 IBU (plan 16.8)", as in spec §5.2. A brewer who checks a different lot before starting the boil doesn't see the target until then. For Matt to decide.
- **"Took over from …", not "joined".** COVERAGE gap 11 says "joined" in the Turn log. The build writes "Took over from <previous> on Brewhouse tablet". It is clear, just worded differently. The line is logged just after the write that carried the code.
- **An extra `hand_over` call.** Entering a code on a fresh tab sends POST `…/hand_over` even when that person already holds the turn. It writes nothing to the log.
- **°P / SG is stored on the server now.** It lives in `board_settings.ingredients.gravity_unit` (PUT `/api/me/board_settings/ingredients`). Pass 1 found no stored value. The Brew Log shows each reading in the unit it was entered in, not the viewer's unit.
- **Brew Log Pitch row:** "1 pitchable from TTDQ-2 lot [TEST-TEMP] DQY-PT1" overflows its 66 px cell at 6 px. This is the accepted lot-cell clipping; my `[TEST-TEMP]` lot names make it long.
- **The sugar offer lists every sugar in stock,** seeded and real products included ("ADD 12.5 LB DEXTROSE (CORN SUGAR)…"). I didn't press any of them.
- **Brinks list:** after Add yeast with "Lab or purchased" (the default), the YB4 row read "From a batch (gen 0)". Seen once and not reproduced, so not raised.
- **Checker names:** check lines show the first word of the checker's name ("✓ Added 16:38 · [TEST-TEMP] · on Brewhouse tablet"), which for my test users is "[TEST-TEMP]". This is an artifact of test names.

## What I couldn't test, or only by instrument

- **Gap 8: Forget, a refused code, unpairing.**
  - I found no Forget control on the device: the header has HAND OVER, Turn menu (HISTORY, UNDO START), the bell and FINISH TURN.
  - A refused code would mean typing a wrong code, which the brief forbids (codes are rate-limited per device).
  - Unpairing the seeded device is forbidden.
- **The real wake lock, sound and vibration:** not exercised this pass. The init-script instruments were loaded, but no alarm was due.
- **"New version available":** no deploy during the run.

## Ids made and how they were cleaned up

| Kind | Ids | End state |
|---|---|---|
| Users | 7793, 7794 | **Deactivated** by exact id after read-back (`deactuser.js`, UI). |
| Brand | 4747 `[TEST-TEMP] DQ Pale Brand` (target IBU 40, EOG 12.5; renamed long for gap 10, then back) | Kept: a brand with a recipe can't be deleted. |
| Recipe | 1287 `[TEST-TEMP] DQ Pale`: 1532 = 1.0 (Bittering ticked), 1533 = 1.1 "[TEST-TEMP] DQ no bittering" | **Retired** (UI). |
| Recipe draft | 1534 "Draft 1" (made by the bittering Yes) | **Discarded** (UI, 204). |
| Batches | A 16064 (#8927416), B 16065 (#8927419), C 16066 (#8927418), D 16067 (#8927417), E 16068 (P5), F 16069 (#8927420, No brew record) | Brew day uncompleted, pitches 36/37/38 removed, checks 219–224 un-checked, readings cleared, Undo start, then **deleted** (204). All by exact id after read-back (`d10_cleanup.js`, API). |
| Ingredients | 3805 malt, 3806 bitter hop, 3807 aroma hop (renamed long for gap 6, then back), 3808 gypsum, 3809 dextrose, 3810 Whirlfloc, 3811 yeast | Kept (listed). |
| Products | 5647–5654 | Kept (listed). |
| Lots | 4758 DQM-A, 4759 DQM-B, 4760 DQB-1, 4761 DQB-2, 4762 DQA-1, 4763 DQG-1, 4764 DQD-1, 4765 DQW-1, 4766 DQY-BR1, 4767 DQY-BR2, 4768 DQY-PT1, 4769 DQY-PT2 | Kept (listed). **Every on-hand is back to its opening amount.** |
| Brink | **YB4** (id 4): entry 1570 (harvest 961, 40 lb TTDQ-1), count 258 | Both removed (UI). YB4 is empty, clean and has_history, as in the baseline. |

## Diff against the R1 baseline

`results/baseline_r1.json` (taken before any data of mine) against `results/final_r1.json`, using `scripts/r5_diff.js`.

- **No seeded or real row changed:** batches, batch details, brinks, recipes, brands, products, ingredients and users.
- **Brewery settings:** unchanged (never edited).
- **Bells:** every person still off, both devices still `alarm_wake`.
- **°P / SG:** brewer1's switch went to SG for the gap 5 check and back to °P through the same button. Its `board_settings` now reads `{"ingredients":{"gravity_unit":"plato"}}`, where the baseline was `{}`. It's the same unit (°P is the default), stored explicitly. I didn't try an undocumented call to empty it.
- **Other differences:** only `rockcut_color_mode` in throwaway browser contexts (client-side, varies run to run).
- **Possible side effect:** recording and deleting YB4's count may have completed and re-opened a seeded "Count YB4" board task, as in pass 1. The baseline doesn't capture board tasks.

## UI vs API only

- **Through the UI (tapping from Home):**
  - All ingredients, products and lots; the brand; the recipe (copy, swaps, salts, Bittering tick, 1.1 draft, publish).
  - Batches and planned sources; the YB4 record and count; users and codes.
  - Every turn-screen action: Start, checks, lot changes, readings, pitches, Link, Hand over, Finish, Check off, the bittering Yes / No, the own-recipe Bittering tick, Undo start, Mark not done and No brew record on the board.
  - The Brew Log and print; phone and tablet; the YB4 entry removal; the draft discard; the recipe retire; the user deactivation.
- **API only:**
  - Lot-number `[TEST-TEMP]` prefixes on 4758 and 4759.
  - Product 5651's extract (100 %), the gypsum ions, and the pitchables pitch size (10 bbl, product and lots, so that 7.5 bbl needs exactly 1).
  - The brand and aroma-hop renames for gaps 6 and 10, and back.
  - Every read-back, and the batch cleanup by exact id.
- **Typed URLs:** none.

## My own mistakes during the run (all harmless)

- One shell command contained a no-op heredoc (`cat > /dev/null`). That's against the script rule; it wrote nothing. Every script was written with the Write / Edit tools.
- A device run typed an unchanged value, so no write and no code prompt happened. It was re-run with a new value.
- A phone run first targeted an unchecked line's Correct item, which left a menu open. It was re-run on a checked line. Nothing was written either time.
