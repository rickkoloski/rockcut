# D69 Fermentation screen: QA recheck 3 report

**Date:** 2026-12-26 (app clock, America/Denver), local build (UI :5174, API behind it), reseeded, `auth/` minted 06:28.
**Against:** `RECHECK3.md` (R0–R6), the rules of `BRIEF.md` and `RECHECK2.md`, the builder's answers in `docs/d69_qa_fix_3_answers.md`.
**Verdict:** **pass.** Every QA fix 3 answer checks out in the browser: gaps 22, 23, 24, 25 and 26, and the Undo split Log. The R5 regression of gaps 1, 19 and 20 still holds. I found one new gap, a minor one (27): a knockout row dated when the OG was typed. Nothing seeded or shared changed.

## Personas used

- **owner:** baseline and diff.
- **breweryMgr:** data setup through the API, the staff users, lot moves, cleanup and deactivation.
- **brewer1:** most scenarios.
- **breweryDevice:** used with my staff code 1.

brewer2 wasn't used, and its unit was never changed. I didn't make a Taproom user, because no R3 scenario needs one. No seeded persona, device or staff code was changed, signed out or revoked.

## Builder's answers, gap by gap

| Gap | Builder's answer | Recheck 3 result |
|---|---|---|
| 25 (must) | List, Dashboard and screen all read the roots' first Brew day | **Fixed.** New minor gap 27 for the knockout row's date. |
| 22 (should) | The staff-code dialog isn't a focus hold; a Check's error clears once a line shows ✓ | **Fixed**, 3 of 3 on the device, plus a 3-line group and a desktop single line |
| 24 (should) | A split parent's checked lines go on its page and, read-only, on its screen | **Fixed** |
| 6 (Undo split Log) | The parts' entries come back to the parent | **Fixed** |
| 26 (should) | A later line still to do keeps its flag and today's card past its use day | **Fixed**, for an added line and for recipe lines |
| 23 (minor) | Every fermentation number field is checked; non-numbers get 422 | **Fixed**: 17 probes |

## Summary

| # | Scenario | Result | Gaps |
|---|---|---|---|
| R0 | Baseline | PASS | |
| R1 | Gap 25: Ferm Start | PASS | 27 (found here) |
| R2 | Gap 22: device lost answer | PASS | |
| R3 | Gap 24 and Undo split Log | PASS | |
| R4 | Gaps 26 and 23 | PASS | |
| R5 | Quick regression, 360 and 1440 px | PASS | |
| R6 | Diff and cleanup | PASS | |

New gaps: minor 27.

## New gaps

### GAP 27: minor: with no knockout times, the knockout row is dated when the OG was typed, not on its brew day
- **Path:** As brewer1 on the turn screen, Start turn 1 with Brew date 12/19. In Post Boil, type OG 15.0 °P and Knockout volume 7.2 bbl, and leave Knockout start and Knockout end empty. Finish, then check off Brew day as 12/19 (API backdate). Then Brewery → Batches → the batch → Open Fermentation → Readings.
- **Expected:** gap 25's fix makes day 0 the brew day (12/19), and the header counts "Day 7" from it. The knockout row, the day-0 point of the Readings table and chart, should be on that day, or at least not after it.
- **Observed:** The Readings row reads "12/26 06:32 · 15.0 °P · … · Turn 1 knockout from the turns". The payload has `knockouts: [{date: "2026-12-26", time: "06:32", brew_date: "2026-12-19", …}]`. So the knockout is dated 7 days after the day 0 that the header, the Batches list and the Dashboard (Ferm Start 2026-12-19) all show.
  - With a Knockout start typed (13:00), the row reads 12/19 13:00, as it should.
  - The Ferm Start columns are right in both cases.
- **Why minor:** it is a date shown on one row, and OG, eOG and Ferm Start are unaffected. I didn't check whether the chart plots the knockout at day 7.
- **Repro:** seen on #47 (46225, brewed 12/19), and again from scratch on #50 (46228, brewed 12/22, `knockouts[0].date` 2026-12-26 06:35). `NOKO=1 node scripts/run.js scripts/r2_brew.js <id> 1 <date> 15.0 7.2`, `node scripts/run.js scripts/q2_checkbrew.js <id> <date>`, `node scripts/apiget.js brewer1 /api/production/batches/<id>/fermentation`. Both batches have since been deleted.

## Scenarios (details)

- **R0:**
  - The seeded #44 (46222), #45 (46223) and #46 (46224) were recorded:

    | Batch | Day | eOG | Readings | Log | Steps |
    |---|---|---|---|---|---|
    | #44 | 11 | 15.98 | 10 | 19 | 11 |
    | #45 | 16 | 16.28 | 15 | 26 | 11 |
    | #46 | 3 | 15.00 | 2 | 4 | 11 |

    #45 has its FG 2.5 °P.
  - Also recorded: 4 brinks (YB2 holds its seeded record), 50 lots, 6 board cards (12/21–1/03), step types, settings and readiness.
  - Every persona's board_settings was `{}`. Files: `results/r3_baseline.json`, `results/r3_units.txt`.
- **R1:**
  - **#47** (46225) was brewed 12/19 through the turn screen with Knockout start and end left empty. **#48** (46226) was brewed 12/19 with Knockout start 13:00 typed and no end.
  - Both screens: "brewed Sat 12/19 · Day 7".
  - Batches list and Dashboard: Ferm Start 2026-12-19 for both.
  - #49 (12/19), #50 (12/22, also no knockout times) and #51 (12/20) agree on all three screens too.
  - Gap 27 was found here.
- **R2:** breweryDevice at 800 × 1154, touch, with my code. The first answer was dropped with `slow()` plus an aborted response, and the retry was tapped about 9 s later. A third send of the same request followed each run.

  | Case | Batch | End state, without a reload |
  |---|---|---|
  | Device single line 1, Day 3 dextrose 5 lb | #47 | "Not saved · Retry" → retry (the code was asked again) → **Saved**; check 769 once; R3DX-1 −5 lb once |
  | Device single line 2, Day 5 + Add addition dextrose 4 lb | #48 | "Not saved · Retry" → the live refresh showed ✓ before the retry, and the retry tap found nothing to send. **No "Not saved"**; check 772 once; −4 lb once |
  | Device single line 3, Day 3 dextrose 5 lb | #49 | "Not saved · Retry" → retry → **Saved**; check 771 once; −5 lb once |
  | Device 3-line FDH group | #49 | "Not saved · Retry" → the refresh showed "✓ All 3 added … QA Ferm Staff R3 on Brewhouse tablet" and the step checked off; **no "Not saved"**; 776–778 once each; each lot drew once |
  | Desktop single line, brewer1, Day 5 dextrose 4 lb | #49 | "Not saved · Retry" → **Saved**; check 779 once |

  - Every retry and third send answered 200 JSON, and no HTML was seen.
  - An earlier device run on #48 Day 3 stored once (check 770), but my script failed after the save. The button went away when the refresh showed ✓. So I redid that run on #48 Day 5 (row 2).
  - The same happened once with a group on #47, which stored once (773–775). That run is also replaced, by the #49 group run.
- **R3:** #50 (46228), a fresh batch brewed 12/22:
  1. **Before the split:**
     - Day 9 + Add addition: Fining Aid 50 mL. I checked only that line with its CHECK (R3FA-1 1000 → 950).
     - Day 5 + Add addition: Hop C 6 lb, left unchecked.
  2. **Split 50/50** into FV-R3F (parts 46230, 46231):
     - **Batch page Recipe:** "…QA Fining Aid R3 Liquid · Added · 50 mL · 50 mL" and "Hop C · Added · 6 lb · —".
     - **Fermentation screen:** Day 9 · Additions "1 process aid, checked · Done" shows the aid: "Added to this batch · R3FA-1 · 50 mL · ✓ Added 12/26 06:44 · Jake Brewer · Not on the Gantt". The stage has **no ⋮** and no + Add to the Gantt button, and the API says `read_only: true`.
  3. **A line on part 1, then Undo split:**
     - On part 1 (#50.1) I added Coriander 1 oz on Day 9 and the note "[TEST-TEMP] QA R3 note on part 1".
     - Gantt → UNDO SPLIT → confirm.
     - The parent's Log (screen and batch page), newest first: the note, "Added … Coriander R3 Whole … 1 oz to this batch (day 9, Amylo)", then the parent's own 3 entries. The parent's Coriander line is 3 oz (2 + 1), and the 50 mL check is still there.
- **R4, gap 26:**
  - **Added line:** on #51 (46229, brewed 12/20, PDH day 5 = 12/25, overdue), I added Hop W 3 lb with + Add addition on Day 5. Its only lot, R3HW-1, is in the Warehouse (`draws ready: false`).
    - **Board:** "⚠ #51 dry hop was Fri 12/25 · [TEST-TEMP] QA Hop W R3 T90 Pellet not On-site · Showing since Thu 12/24 · MOVE…".
    - **Move…** came prefilled with 3 lb from R3HW-1, Warehouse → On-site.
    - **Gantt:** the badge "1 flag on … #51" → Flags: "dry hop day Dec 25 — 3 lb … in the Warehouse, not ready to use (lot R3HW-1) · MOVE 3 LB (LOT [TEST-TEMP] R3HW-1) · MARK OK".
    - Moving it from the card (3 lb, UI) cleared the card after a reload.
  - **Recipe lines:** I moved both Hop B lots (R3HB-1 38 lb, R3HB-2 20 lb, mine) to the Warehouse through the API.
    - Cards on today for #47, #48 and #49 (since 12/23) and #51 (since 12/24): "… Hop B … not On-site".
    - #50, whose use day is tomorrow, got its day-before card (no "since").
    - The Gantt flag on #49: "MOVE 1 LB (LOT [TEST-TEMP] R3HB-1)".
    - The lots were moved back On-site, and every R3 card was gone after that.
    - First I tried ⋮ → Change amount or lot… → a Warehouse lot on the recipe line. That choice is only used at Check, and it reverts on reload, which is as the dialog says. That is why I moved the lots instead.
- **R4, gap 23:** `node scripts/run.js scripts/r3_probe.js 46225 769` (as brewer1, on my check 769 and a probe reading I made through the API). Each of the 17 probes got **422 JSON with a sentence**, and the before and after snapshots were identical.

  | Field | Values sent | Answer |
  |---|---|---|
  | Check correction, `amount` | "lots" with the current lock_version, "lots" one behind (QA's 500), "2..5", `[1]`, `true` | "Enter the amount as a number." |
  | Check correction, `lots[].amount` | "lots" | "Enter the amount as a number." |
  | Check correction, `lock_version` | a map | "Reload and try again: the version sent isn't a number." |
  | Reading change | `temp_f` "warm", `ph` "acid", `gravity` {} | "Enter the temperature / pH / gravity as a number." |
  | Reading change, `lock_version` | a map | "Reload and try again: the version sent isn't a number." |
  | Reading add | `temp_f` "warm", `ph` [4] | "Enter the temperature / pH as a number." |
  | Set FG, `gravity` | "low" | "Enter the gravity as a number." |
  | + Add addition, `amount` | "lots" | "Enter the amount as a number." |
  | + Add addition, `day` | "nine" | "Enter the day as a number." |
  | Add to pitch, `quantity` | "lots" | "Enter how many as a number." |
- **R5:** as brewer1 on #48 (46226), except the split (#51) and the tabs check (#48 Day 15).

  | Check | 360 px (touch) | 1440 px |
  |---|---|---|
  | Reading | 6.2 °P saved once; dialog 296 px wide, no sideways scroll | 5.9 °P saved once |
  | Set FG | Set FG 3.0 | Change… to 2.9: History 2 entries |
  | Note | saved once | saved once |
  | + Add addition and its check | Coriander 1 oz on Day 9 summed with the 2 oz recipe line → CHECK 1 · 3 OZ → R3CO-1 −3 once, "Saved" | Dextrose 3 lb on Day 11 → CHECK 1 · 3 LB → −3 once, "Saved" |

  - **Gap 1:** desktop, a lost answer on CHECK 1 · 1 LB (#48 Day 15 Hop C). "Not saved · Retry" → **Saved**, check 783 stored once and drawn once, and the third send answered 200 JSON.
  - **Gap 19:** I split #51 (it had the added Hop W 3 lb) 50/50 into parts 46232 and 46233.
    - Each part has Hop W 1.5 lb, Hop A 1 lb and Hop B 0.5 lb on Day 5.
    - On part 1 I added Mango 2 lb on Day 9 (it summed to 7 lb).
    - After Undo split, the parent has Hop W 3 lb and Mango 12 lb (10 + 2).
  - **Gap 20:** two brewer1 tabs on Correct… of #48 Day 15 Hop C (1 lb).
    - Tab 1 saved 2 lb.
    - Tab 2's 1.5 lb got 409 "Jake Brewer changed this line to 2 lb at 06:56. It shows what it is now.", and its "Checked:" line refreshed to 2 lb. The Amount box kept what tab 2 had typed, as in recheck 2.
    - The stored amount is 2 lb (lock 2), R3HC-1 moved −1 lb once, and the Log has one "Changed … 1 → 2 lb".
- **R6:**
  - `node scripts/r8_diff.js results/r3_baseline.json results/r3_final.json` shows ferm, brinks, stepTypes, warnings, settings and readiness **unchanged**.
  - No batch was added, removed or changed, and 0 of the 50 seeded lots changed. The only lots added are my three undeletable ones (below).
  - `results/r3_units_final.txt` is the same as R0's: every persona still `{}`. There was nothing to put back for brewer2.

## Observations (not gaps)

- **Device retry and the staff code:** after a lost answer, the retry asks for the staff code again. The lost answer never opened the acting window. That seems reasonable, but it is a second code entry for one action.
- **Split past an overdue step:** when #51 was split after its PDH day, the parent kept the overdue PDH step with no lines on it. The parts' copies of its lines had no step (`step_id null`, so "Not on the Gantt"). Undo split put them back on the step. I didn't explore whether the parent's step can ever check itself off while it's split.
- **HTML 404 outside D69:** `GET /api/batches/<deleted id>` (the part deleted by Undo split) answers with the Phoenix HTML debug page (`Ecto.NoResultsError`), not JSON. The fermentation routes were not affected.
- **Builder's "for the lead" notes:** not tested further. These are D67's flag window change for later lines (L17), and the `inDialog(relatedTarget)` pattern on the TurnScreen.

## Couldn't test

- I didn't check whether the chart plots gap 27's knockout at day 7.
- Keyboard and long-press were simulated (touch emulation). Local only: no push or service worker.

## Driven through the UI vs the API

- **UI:**
  - Navigation by tapping (Batches → batch → Open Fermentation; Production → Gantt bar, step and flag badge; Tasks → board).
  - Recipe copy, the seeded salts blanked, publish.
  - Plan batch; Start turn, knockout and Finish.
  - Every Check, + Add addition, Correct…, reading, Set FG / Change…, note.
  - Split… and Undo split; the board card's Move… for Hop W (3 lb).
  - The staff users and codes, and deactivating them.
- **API only:**
  - The brand, ingredients, products, lots and tanks (as breweryMgr), and recipe line swaps (as brewer1).
  - Backdating Brew day (12/19, 12/20, 12/22).
  - The R2 third sends; the gap 23 probes and their probe reading (reading 989).
  - The Hop B lot moves to the Warehouse and back (breweryMgr).
  - Cleanup: Fermentation checks, readings and turn checks deleted; Brew day un-checked; starts undone (breweryMgr); batches, lots, tanks, products and ingredients deleted.

## Ids made and cleanup

| What | Ids | End state |
|---|---|---|
| Staff users | 11196 ([TEST-TEMP] QA Ferm Staff R3), 11197 (Staff 2 R3) | **deactivated** by id after reading them back. The codes are in results/r3code1–2.txt and no longer work. |
| Batches | 46225 #47, 46226 #48, 46227 #49, 46228 #50, 46229 #51; parts 46230/46231 (#50.x), 46232/46233 (#51.x) | All **deleted**. The parts went with Undo split. Before the deletes, by id: 23 Fermentation checks, readings and turn checks removed, Brew day un-checked, starts undone. |
| Tanks | 34756–34763 ([TEST-TEMP] FV-R3A … H) | **deleted** |
| Lots | 37174–37189 (16) | 13 **deleted**. On hand was back to the received amount on all 16. **Left:** 37176 R3HB-1 and 37177 R3HB-2 (40 and 20 lb, On-site), and 37188 R3HW-1 (30 lb: 3 On-site, 27 Warehouse). They are blocked: "This lot has movements after its first". |
| Products | 44344, 44346, 44347, 44352 **deleted**; 44345, 44348–44351, 44353–44355 **left** | Left: "Used in recipe …" or "has other lots / movements" |
| Ingredients | 27599 **deleted**; 27591–27598, 27600–27602 **left** | Used in a recipe or has products |
| Brand / recipe | 38987 / 15441 (v17640, 1.0) | **left**: a brand with a recipe can't be deleted |
| °P/SG | not changed | all personas `{}` as at R0 |
| Brinks | none used | all four unchanged |

## Process notes

- **Rule slip, said plainly:** once I appended three lines to `results/progress.log` with a shell `cat >> … <<'EOF'` heredoc, instead of one `echo >>` per line. It wrote only those log lines, no script. Every other append used `echo >>`.
- **Within the rules:**
  - No python heredoc, no `sed -i`, no `perl`. Every script was written with the Write tool or edited with Edit.
  - Nothing in `auth/` was opened. No password was printed: the user script logs only method, URL and status. No staff code was printed. No search went outside this folder.
- **Script changes:**
  - `scripts/cfg.js` now defaults to SFX R3 (env `SFX=R2` reads recheck 2's files).
  - `r2_brew.js` gained `NOKO=1` (no knockout times) and `KO_START=` (start only).
  - `r2_check.js` gained `UNTICK`, `r2_cards.js` gained `DO_MOVE` (my lot only), and `r2_retry.js` survives a retry button that went away.
  - New: `r3_fstart.js`, `r3_lines.js`, `r3_parent.js`, `r3_note.js`, `r3_gflag.js`, `r3_lotw.js`, `r3_lot.js`, `r3_probe.js`.
- **Progress log:** RECHECK3 asks for `[n/6]` across seven scenarios (R0–R6), so R5 and R6 both carry `[6/6]`.
