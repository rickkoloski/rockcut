# D69 Fermentation screen: QA recheck 2 report

**Date:** 2026-12-26 (app clock, America/Denver), local build (UI :5174, API behind it), reseeded, `auth/` minted 03:42.
**Against:** `RECHECK2.md` (R0–R7), the rules of `BRIEF.md`, `docs/d69_fermentation_spec.md`.
**Verdict:** **fail.** The builder's fixes for gaps 1, 17, 18, 19 and 20, the ABV format and the eOG Log names all check out. R5's bittering "Draft 1 made · Open" now appears. Five new gaps were found. One is must-fix (25): Ferm Start differs between the Batches list and the Fermentation screen when a turn has no knockout time.

## Personas used

owner (baseline and diff), breweryMgr (data setup, users, cleanup), brewer1 (most scenarios), brewer2 (SG viewer, R4), barMgr (only to make and deactivate the Taproom user), breweryDevice with my staff code 1. No seeded persona, device or staff code was changed, signed out or revoked.

## Builder's answers, gap by gap

| Gap | Builder's answer | Recheck 2 result |
|---|---|---|
| 1, 17 | A retried Check answers as the first save did; no HTML 500 | **Fixed** for what is stored and answered: every case stored once, every retry and third send got 200 JSON, and no HTML was seen. On the device, a retried single-line Check still shows "Not saved · Retry" (new gap 22). One API-only 500 (new gap 23). |
| 19 | A split copies + Add addition lines by share; checked lines stay on the parent; Undo split adds the parts back | **Fixed.** The batch page of a split parent drops the checked added line (new gap 24). |
| 20 | The 409 names the latest change; the dialog refreshes | **Fixed**, twice. |
| 18 | The Summary's FG is rounded to 3 dp | **Fixed.** |
| ABV | "6.0 %" everywhere | **Fixed.** |
| eOG Log | A group Check names every fermentable | **Fixed.** |
| 21 | Not a gap | Not retested. |

## Summary

| # | Scenario | Result | Gaps |
|---|---|---|---|
| R0 | Baseline | PASS | |
| R1 | Gaps 1 and 17: lost responses | PARTIAL | 22, 23 |
| R2 | Gap 19: split with added lines | PARTIAL | 24 |
| R3 | Gap 20: two tabs correcting one line | PASS | |
| R4 | Gap 18, ABV format, eOG Log names | PASS | 25 (found here) |
| R5 | Bittering "Draft 1 made · Open" | PASS | |
| R6 | Quick regression at 360 and 1440 px | PASS | 26 (found here) |
| R7 | Diff and cleanup | PASS | |

New gaps: must-fix 25 · should-fix 22, 24, 26 · minor 23.

## New gaps

Each gap is given as path → expected → observed → repro, with its size.

### GAP 22: should-fix: on the device, a retried single-line Check still says "Not saved · Retry" after it saved
- **Path:** breweryDevice (800 × 1154, touch) → Brewery → Batches → a fermenting batch → Open Fermentation → Day 3 stage → CHECK 1 · 5 LB → staff code. The response is lost (`slow()` plus a dropped response). The screen shows "Not saved · Retry", and the user taps CHECK 1 · 5 LB again.
- **Expected (RECHECK2 R1):** it ends showing saved, as the desktop does.
- **Observed:** The retry (same client_id, with the staff code) gets 200 JSON. The line shows "✓ Added 12/26 04:00 · [TEST-TEMP] QA Ferm Staff R2 on Brewhouse tablet". But "Not saved · Retry" stays under it, still there 20 s later, past the 12 s live refresh. Only a reload clears it. Stock moved once (R2DX-1 −5 lb) and one check was stored.
  - On the desktop (brewer1) the same flow ends with "Saved".
  - On the device, the 3-line group ends without the stale line.
- **Repro:** Seen three times, on #48, #50 and #49 (fresh batches, day 3 dextrose). `WAIT=20000 WHO=breweryDevice VP=tp CODE=1 ID=<batch> MODE=check DAY=3 node scripts/run.js scripts/r2_retry.js`.

### GAP 23: minor: a check correction with a non-number amount returns a 500
- **Path:** `PATCH /api/production/fermentation_checks/:id` with `{"amount":"lots","lock_version":1}` (brewer1, my check on #47).
- **Expected (builder, gaps 1/17):** a sentence (422), as every other malformed fermentation request gets.
- **Observed:** **500** application/json: "Something went wrong on the server. Reload to see what is saved." It isn't HTML, and nothing changed.
  - The Correct… dialog keeps Save disabled for "abc" and "2..5", so only the API can send this.
  - 14 other malformed requests (bad keys, bad JSON, a bad gravity, unit or time, missing FG, a bad pitch source or lot, unknown ids) each got a 4xx JSON sentence.
- **Repro:** `node scripts/run.js scripts/r2_probe.js <batchId> <checkId>`. I ran it once; the batch has since been cleaned up.

### GAP 24: should-fix: a split parent's batch page drops a checked + Add addition line
- **Path:** On #51, Day 11 + Add addition: Fining Aid 50 mL. CHECK it (R2FA-1 1000 → 950). Then Production → #51's bar → Split… 50/50 → batch page → Recipe.
- **Expected (builder, gap 19):** lines already checked stay on the parent. The parent's record should show the 50 mL as used, as an unsplit batch does ("Added 40 mL · 40 mL" on #50).
- **Observed:**
  - The Recipe table lists the other added lines: Hop C "Added 9 lb · 4.5 lb" and Hop W "Added 6 lb · 3 lb".
  - The 50 mL Fining Aid has no row, planned or used. It is on neither part, which is correct.
  - It survives only in the parent's Log ("Checked … Fining Aid … 50 mL (R2FA-1)").
  - The parent's Fermentation screen shows only the Split stage.
  - After Undo split the line comes back as "✓ 50 mL" on Day 11. After the re-split it is gone from the Recipe table again.
- **Repro:** Seen after the first split and again after the re-split of #51. `ID=45421 KEYS=RECIPE node scripts/run.js scripts/r2_board.js`.

### GAP 25: must-fix: with no knockout start time, Ferm Start is today on the Batches list and Dashboard, while the screen counts day 0 from the brew date
- **Path:** As brewer1, the turn screen:
  - Start the turn with Brew date 12/16.
  - In Post Boil, type the knockout OG (15.0 °P) and Knockout volume (7.2 bbl) and Finish; Knockout start and Knockout end are left empty.
  - Brew day was checked off as 12/16 (API backdate).
  - Then look at Brewery → Batches and Brewery → Dashboard.
- **Expected (brief §8, spec §9):** the list and the Dashboard show day 0 as Ferm Start, the same day the Fermentation screen counts from.
- **Observed:**
  - #48 (brewed 12/16; the screen says "DAY 10") shows **Ferm Start 2026-12-26** on the Batches list and the Dashboard.
  - #49, #50 and #51 (brewed 12/22, "DAY 4") also show 2026-12-26.
  - #47 and #53, whose knockout start was typed, agree: 2026-12-16 with Day 10, and 2026-12-20 with Day 6.
- **Why must-fix:** under the brief, a value that differs between screens is must-fix. The trigger is a turn without a knockout start time.
- **Repro:** Four batches, each brewed separately: `node scripts/run.js scripts/r2_list.js` (my early r2_brew runs typed 13:00/13:40 into Whirlpool / Whirl rest instead of the knockout times, leaving those empty).

### GAP 26: should-fix: an overdue addition whose lot isn't On-site gets no Gantt flag and no board card
- **Path:** On a fermenting batch with an overdue PDH (use day 12/21 or 12/25), add a dry hop on that Day 5 stage with + Add addition: [TEST-TEMP] QA Hop W R2, whose only lot (R2HW-1) is in the Warehouse. Then open the Brewery board and the batch's Gantt dialog.
- **Expected (spec §10, L17):** "A card for a past use day still flagged stays on today", with Move….
- **Observed:**
  - The fermentation payload has `draws: [R2HW-1, 1 lb, ready: false]`.
  - The Gantt dialog has no Flags section, and the board has no card for the batch.
  - The same hop added for tomorrow on #51.2 gets both: "⚠ #51.2 dry hop tomorrow · … not On-site · MOVE…" (3 lb), and the Gantt shows "MOVE 3 LB (LOT R2HW-1)".
- **Repro:** Seen on #53 (day 5, 12/25) and on #48 (day 5, 12/21). `node scripts/run.js scripts/state.js <id>`, `FROM=2026-12-20 TO=2027-01-03 node scripts/run.js scripts/r2_board.js`, `MAX=5000 ID=<id> node scripts/run.js scripts/r2_undosplit.js` (read-only without `do`).

## Scenarios (details)

- **R0:**
  - The seeded #44 (45414), #45 (45415) and #46 (45416) were recorded:

    | Batch | Day | eOG | Readings | Log | Steps |
    |---|---|---|---|---|---|
    | #44 | 11 | 15.98 | 10 | 19 | 11 |
    | #45 | 16 | 16.28 | 15 | 26 | 11 |
    | #46 | 3 | 15.00 | 2 | 4 | 11 |

    #45 has its FG 2.5 °P.
  - Also recorded: 4 brinks (YB2 holds its seeded record), 50 lots, 6 board cards (12/21–1/03), step types, settings and readiness.
  - Every persona's board_settings was `{}`. Files: `results/r2_baseline.json`, `results/r2_units.txt`.
- **R1:** Each case had its first response dropped under `slow()`, then a UI retry, then a third send of the same request.

  | Case | Who, where | Result |
  |---|---|---|
  | Single-line Check, day 3 dextrose | brewer1, #47 | "Not saved · Retry" → Saved; check 619 once; R2DX-1 −5 lb once |
  | 3-line group, FDH | brewer1, #50 | ✓ All 3 added; 3 checks; each lot drew once; step checked off |
  | Single-line Check, day 3 dextrose | device with code 1, #48 | stored once (see gap 22) |
  | 3-line group, FDH | device with code 1, #48 | stored once; "… QA Ferm Staff R2 on Brewhouse tablet" |
  | Correction, 1 → 2 lb | brewer1, #47 | R2HB-1 −1 lb once |
  | Reading | brewer1, #47 | +1 row |
  | Note | brewer1, #47 | +1 note |
  | Set FG 3.1 °P | brewer1, #47 | one History entry |
  | Add to pitch, 1 brick from R2Y-1 | brewer1, #47 | 20 → 19 once |

  Every retry and third send answered 200 or 201 JSON, and no HTML was seen. An earlier 3-line group on #47 stored once too, but my script lost the stage after the step moved to day 10, so I reran it on #50.
- **R2:** #51, a fresh batch (45421), went through four steps:
  1. **Before the split:**
     - Day 5 + Add addition: Hop C 9 lb (dry hop).
     - Day 11: Fining Aid 50 mL (process aid), checked.
  2. **Split 50/50:**
     - #51.1 and #51.2 each have Hop C "Added to this batch · 4.5 lb" on Day 5, and their planned need lists 4.5 lb.
     - The other recipe lines halved.
     - The checked aid is on neither part. It is in the parent's Log (gap 24 for its batch page).
     - The board's task cards carry no amounts.
  3. **A line on part 1, then Undo split:**
     - On part 1 I added Coriander 1 oz on Day 9; it summed with the part's 1 oz recipe line to 2 oz. I also added Fining Aid 20 mL.
     - After Undo split (Gantt → UNDO SPLIT → confirm), the parent has Hop C 9 lb, Coriander 3 oz (2 recipe + 1), Fining Aid 20 mL on Day 9, and the checked 50 mL back on Day 11.
  4. **Re-split with a card, then check one part:**
     - Before re-splitting I added Hop W 6 lb (Warehouse only) on Day 5. Card: "#51 … not On-site".
     - After the re-split there were two cards, #51.1 and #51.2, each with 3 lb to move.
     - CHECK ALL 4 on #51.1 drew 1 + 0.5 + 4.5 + 3 lb once. #51.1's card cleared, and #51.2's card and lines stayed.
- **R3:** Two tabs (brewer1) on #47 Day 10 Hop A, both on Correct…:
  - Round 1: tab 1 saved 3 lb; tab 2 got 409 "Jake Brewer changed this line to 3 lb at 04:15. It shows what it is now.", and its "Checked: ✓" line refreshed to 3 lb.
  - Round 2: 2.5 lb vs 1.5 lb, the same.
  - The stored amount was tab 1's each time, and the lot moved once per save.
- **R4:**
  - **Gap 18:** brewer2 switched to SG (Add reading's unit button, cancelled) and set FG 1.0115 on #48.
    - The FG box shows "1.0115 SG".
    - The Summary, Targets, the Set FG preview and the Batches list show 1.012 SG.
    - brewer1 sees 2.9 °P everywhere.
  - **ABV format:** "6.6 %" in the FG box, the Log ("Set FG … · 6.6 % ABV"), Targets, the Summary and the Batches list. A Readings row reads "6.5 %".
  - **eOG Log:** a group Check of dextrose 20 lb + mango 10 lb on #50 logged "eOG 15.2 → 15.9 °P · [TEST-TEMP] QA Dextrose R2 day 4, [TEST-TEMP] QA Mango R2 day 4".
- **R5:** I followed the steps on a computer (1440 px) as brewer1.
  1. A hop with lots R2BH-12 (12 % AA) and R2BH-20 (20 %), and a grain with 1000 lb, made through the API as brewer1.
  2. A blank recipe on the new brand [TEST-TEMP] QA Bitter Brand R2, in the recipe editor UI: grain 300 lb, hop 1.5 lb, Boil, 60 min, **Bittering** ticked, lot R2BH-12 at 12 %. IBU 18.6. Published 1.0.
  3. Target IBU 19, through the API (see below).
  4. Plan batch, brewed today, 2 turns.
  5. Turn 1 → START TURN.
  6. Boil → hop ⋮ → **"Change lot or split lots…"** → R2BH-20 · 20 % AA → DONE → CHECK (1.5 lb from R2BH-20).
  7. The Boil stage read "30.9 IBU (plan 18.6) … The hops checked off have a different alpha than … 1.0 expects. Make a draft with the bittering hop at 0.9 lb (now 1.5 lb)? The published version doesn't change. | YES | NO". **YES**.
  - **Result:** "Draft 1 made · Open" appeared, and it was still there after a reload. Open went to `/recipes/14931/versions/17079` (Draft 1, hop 0.9 lb, Bittering ticked).
  - **Only divergence:** the turn screen's ⋮ offers "Change amount or time…" and "Change lot or split lots…". There is no "Change amount or lot…" (that wording is the Fermentation screen's).
- **R6:** On a fresh batch #53 (45427, day 6) as brewer1:

  | Check | 360 px (touch) | 1440 px |
  |---|---|---|
  | Reading | saved once; dialog 296 px wide | saved once |
  | Set FG | Change… to 2.9 kept History | 3.0 saved |
  | Note | saved once | saved once |
  | + Add addition and its check | Coriander 1 oz, then CHECK 1 · 1 oz: drew once, "Saved" | Mango 5 lb, drew once; Dextrose 10 lb: "eOG 15.0 → 15.4 °P · … day 6" |
  | + Plug dump | "Add a plug dump … checked off now" → ADD AND CHECK OFF; step 597785 done 12/26 | step 597784 done 12/26 |
  | Board cards and Move… | no sideways scroll; Move… fits (360 px) | Move… prefill 3 lb from R2HW-1 |

  - **ABV now:** after the eOG rise, the FG box reads "ABV now 6.8 % · Change… to update", and the Summary reads "ABV now 6.8 %".
  - **Gap 8:** `ready: false` ↔ a card for tomorrow (#51.2), and none for #51.1 after its check. The past use day is the exception (gap 26).
  - **Gap 9:** the card, Move… and the Gantt all say 3 lb.
  - **Gap 16:** PATCH 3 vs lots 1, PATCH 1 vs lots 2, and POST 5 vs lots 2 each got 422, e.g. "3 oz doesn't match the lots: 1 oz from [TEST-TEMP] R2CO-1.". Nothing moved.
- **R7:** `node scripts/r8_diff.js results/r2_baseline.json results/r2_final.json` shows ferm, brinks, stepTypes, warnings, settings and readiness unchanged. No batch was added, removed or changed, and 0 of 50 lots changed.

## Observations (not gaps)

- **Correct… after a 409:** the Amount box keeps what that tab typed (4, then 1.5), while the Checked line shows the stored value. A second Save would be a deliberate overwrite.
- **Undo split:** the merged parent's Log doesn't show part 1's own entries ("Added … Coriander 1 oz", "Added … Fining Aid 20 mL"), though their lines came back.
- **Not ready cards and lead time:** they follow the Gantt's flag lead time. A Warehouse-only line three days out (#53 Day 9, `ready: false`) has no card yet. Short cards show for use days a week out.
- **undo_start as brewer1:** cleanup's `undo_start` as brewer1 was refused, "Only the person brewing this turn or a Brewery manager can undo its start.", on turns brewer1 had started. breweryMgr could do it. This is D66 territory and was not explored.
- **Brand page:** the general section's edit button has no accessible name. Only the Brewing section's EDIT is labelled, so I set Target IBU through the API.
- **Board card outside R0's window:** the Brewery board shows a "[SEED] Sample Raspberry Purée … short 150 lb" card. It is outside R0's 12/21–1/03 window and wasn't touched.
- **Day 3 dextrose eOG line:** checked on day 10, its eOG line names "day 10", the day it went in.

## Couldn't test

- Gap 23 was probed once; the batch was then cleaned up.
- Keyboard and long-press were simulated (touch emulation). Local only: no push or service worker.

## Driven through the UI vs the API

- **UI:**
  - Navigation by tapping (Batches → batch → Open Fermentation; Production → Gantt bar; Tasks → board).
  - Recipe copy and publish; the bitter recipe's lines, Bittering box and publish.
  - Plan batch; Start turn, knockout and Finish; every Check, Correct…, reading, note, Set FG / Change…, Add to pitch and + Add addition.
  - Split…, Undo split, + Plug dump, board cards and Move… (opened, cancelled).
  - The R5 lot change, CHECK and YES; the users and staff codes; deactivating them.
- **API only:**
  - Brands, ingredients, products, lots and tanks (R5's as brewer1, the rest as breweryMgr), and Target IBU 19.
  - Backdating Brew day (12/16, 12/20, 12/22).
  - The R1 third sends and gap 23 probes; the gap 16 probes.
  - brewer2's unit back to °P.
  - Cleanup: Fermentation checks, readings, the pitch (194), turn checks, un-checking steps, undo_start, batch deletes, discarding draft 17079, and lot, tank, product and ingredient deletes.

## Ids made and cleanup

| What | Ids | End state |
|---|---|---|
| Staff users | 11002 (Staff R2), 11003 (Staff 2 R2), 11004 (Taproom R2, made by barMgr) | **deactivated** by id after reading back (11004 as barMgr). Codes are in results/r2code1–3.txt and no longer work. |
| Batches | 45417 #47, 45418 #48, 45419 #49, 45420 #50, 45421 #51, 45427 #53, 45426 #52 (bitter, 2 turns); parts 45422/45423, then 45424/45425 | All **deleted**. Parts went with Undo split. Removed by id first: all Fermentation checks, readings, pitch 194 and turn checks; Brew day, Plug dumps and steps un-checked; starts undone. The seeded planned labels went back to P1/P2. |
| Tanks | 34398–34405 ([TEST-TEMP] FV-R2A … H) | **deleted** |
| Lots | 36115–36132 (18) | **deleted**. Before deleting, each was back to its received amount. |
| Products | 43214–43217, 43222, 43225, 43226 deleted; 43218–43221, 43223, 43224, 43227 **left** | Left ones: "Used in recipe …: remove it from the recipe first" |
| Ingredients | 26800, 26803 deleted; 26792–26799, 26801, 26802, 26804, 26805 **left** | Used in a recipe or has products |
| Brands / recipes | 38273 / 14930 (v17077, 1.0); 38274 / 14931 (v17078, 1.0) | **left**: a brand with a recipe can't be deleted. Draft 17079 discarded by id. |
| °P/SG | brewer2 set to SG for R4 | put back with `PUT /api/me/board_settings/ingredients {"gravity_unit":"plato"}`. It is now an explicit `plato` where R0 had `{}` (no way to unset it). Every other persona is still `{}` (`results/r2_units_final.txt`). |
| Brinks | none used (the pitch came from my lot R2Y-1) | all four unchanged |

## Process notes

- **Rule breaks and slips, said plainly:**
  - **Temporary passwords:** when my user script echoed the Add User dialog, the temporary passwords of my three [TEST-TEMP] users went to my console output. They were written to no file and no log, and the users are deactivated. I removed the echo at once.
  - **Heredoc:** once I typed an empty no-op heredoc (`cat > /dev/null <<'EOF' … EOF`) in a shell command. It wrote nothing.
  - `sed` was used only as an output filter, never `-i`. No python heredoc and no `perl`. All scripts were written with the Write tool or edited with Edit. Nothing in `auth/` was opened. No search went outside this folder.
- **Knockout fields:** my r2_brew script first typed the knockout times into Whirlpool / Whirl rest on #48–#51, so they had no knockout start (this is what surfaced gap 25). I fixed it to find the fields by label for #53.
- **Unplanned clicks on #50:** a CHECK meant for #50's process aid hit the dextrose + mango group instead. I used it for R4's eOG Log check. The grist line on several turns was checked by the brew script, all on my own lots.
- **Progress log:** RECHECK2 asks for `[n/7]` across eight scenarios (R0–R7), so R6 and R7 both carry `[7/7]`.
