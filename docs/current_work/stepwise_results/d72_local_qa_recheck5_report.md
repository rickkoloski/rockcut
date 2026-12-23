# D72 turn screen redesign: local QA recheck 5

- **Date:** 2026-12-23, about 15:35 to 16:40 America/Denver, against http://localhost:5174. No `*.fly.dev` host was touched. Local was reseeded and `auth/` re-minted before this pass.
- **Brief:** BRIEF6.md (T1–T9, N = 9) under the rules of BRIEF.md. Recheck 4: results/d72_qa_recheck4_report.md. Gap 30 is backlogged and was not retested.
- **Verdict:** **fail.**
  - Gaps 32 and 33 are fixed on the Brew Log.
  - Every change in "What changed" is built, apart from the two calc-rule points below.
  - The sweep is clean, and the baseline diff is clean.
  - New gaps:
    - **34 (must-fix):** the gap-32 pattern again, on the turn screen's SRM. While a turn is open, its Current turn SRM ignores the grist lot drawn (→ 3.3). Right after Finish, with no new data, it reads → 7, which the Brew Log said all along.
    - **35 (should-fix, needs Matt's call):** a lot picked in **Change amount or time…** counts in the Brew Log Calc before the line is checked. The rule says an unchecked line uses the recipe's expected lot.
    - **36 (minor):** Brew Log text too long even at the 6 px floor is clipped with no ellipsis. A lot loses its alpha. Realistic names fit.
    - **37 (should-fix):** a Brewery manager can Undo start on the day's last turn after Brew day was checked off. The batch is left "fermenting" with a turn Not started.

## Personas used

| Persona | Used for |
|---|---|
| owner | T1 and T9 baselines (read only) |
| breweryMgr | hop varieties (UI); products and lots (API); staff users and codes (UI); Undo start for case (b), gap 37 and cleanup (UI and API); deactivating users (UI) |
| brewer1 | brand (UI), recipe copy (UI), recipe lines (API), salts and publish (UI), Plan batch ×8 (UI); all desktop turn work in T2–T9; brand target edits (UI); draft discard (UI) |
| brewer2 | phone 360×780: gap 9 runs, the stale sentence, Undo start case (c), 360 px and phone Back, Brew Log at 360 px |
| breweryDevice | tablet 800×1154: E1 start and gap 9 writes (code 1), SG as typed, app bar, Undo start case (d) with codes 1 and 2 |
| all 12 personas | `/api/me` read in both baselines |

I read staff codes from results/code1.txt and code2.txt straight into the code field. They were never printed, logged or put in a screenshot: every request log masks `staff_code`. I read no token, cookie or password.

## Summary

| T | Recheck | Result |
|---|---|---|
| T1 | Setup and baseline | PASS |
| T2 | Calc rule and gap 32 | PASS: gap 32 **fixed** on the Brew Log. New gaps 34 (must-fix) and 35 (should-fix) |
| T3 | Brew Log header and the brand Effective OG target | PASS: **built** |
| T4 | Hops table | PASS: **built**. New gap 36 (minor) |
| T5 | ✓ and amounts, and gap 33 | PASS: gap 33 **fixed**, ✓ **built** |
| T6 | Additions' When | PASS: **built** |
| T7 | Steps column | PASS: **built** |
| T8 | Fit and print | PASS: **built** |
| T9 | Regression sweep, diff, cleanup | PASS: sweep clean, diff clean. New gap 37 (should-fix) |

## Gaps 32 and 33, and each change

| Item | Now | Evidence |
|---|---|---|
| **Gap 32:** an open turn's figures ignore the grist lot until Finish | **fixed on the Brew Log**; same pattern still on the turn screen's SRM (gap 34) | **Draws (A1):** Malt 390 lb from M2 (76%, 6 °L); Hop A Changed 1 → 1.2 lb with lot HA2, then checked at 1.5 lb from HA2; a sugar top-up of 38.5 lb accepted. **While open,** the Brew Log grist row reads "M2 ✓ 390.0 76.0%". In recheck 4 the open turn showed 81.5% here. **Full-page diff:** I diffed the Brew Log text open (snapshot s4) against after Finish (s5). It is **empty**: header, grist, hops Calc/Act and totals are all the same. API `targets.ibu_turn` stays 19.81 through Finish. The batch page IBU reads 19.8, the same as the header's actual. |
| **Gap 33:** the salt table shows the plan | **fixed** | **D1:** gypsum checked at 2.5 oz reads "Mash ✓ 2.5 (plan 2.0)". Calcium chloride checked at 1.4 oz reads "Kettle ✓ 1.4 (plan 1.35)". **Un-check:** after the gypsum is un-checked, it reads plain "2.0". |
| **Calc rule** | **built**, with gap 35 | Each row below is the Brew Log on A1 at one step. **Start, nothing checked:** Calc OG & Effective OG 11.4 • 12.2, IBU 33.2 calc, Color 3.3. **Lot pick on the line (M2), not checked:** no request was sent and nothing moved. **Malt checked from M2:** Calc OG 10.7 • 11.5, Color 7.0, Hop calcs re-figured for the lower gravity (Hop A 16.5). **Hop A checked at 1.5 lb:** Calc 16.5 (the Changed 1.2 lb at the drawn 15%) and Act 19.2. Header "19.2 actual · 39.6 calc". **Sugar top-up accepted** (unchecked brew-day line): Calc OG 10.7 → **12.3**, expected per Matt. Calc IBU 39.6 → 37.6 and actual 20.7 → 19.8 (higher gravity). **Recipe expected** on the turn screen read 11.4 °P / — / 33.2 / 3.3 at every step and after Finish. **But see gaps 34 and 35.** |
| **Hand-check of one Calc and one Act IBU** | match | **Calc:** the recipe line is 10.75 IBU for 1 lb at 12% at 1.046. Scaling gives 10.75 × 1.2 × 15/12 = 16.12, which is the line's own plan figure. Correcting for the lower gravity with Tinseth's bigness factor (0.000125^(1.0430 − 1.0459) = 1.0264) gives **16.55**. Shown: 16.5 (API 16.54). **Act:** I set boil start 15:18 so the 15:48 addition is 59.8 min from flame out. Act should then be Calc × 1.5/1.2 = **20.68**. Shown: 20.7 (line "59.8 min to flame out · 20.7 IBU"). The modified-Tinseth equation itself isn't in the docs, so this checks the scaling, not the curve. |
| **Brew Log header** | **built** | "Calc OG & Effective OG (°P) 11.4 • 12.2 on 10.8 brand target" (no °P after the numbers). With the target cleared: "11.4 • 12.2, no brand target". With 0: "on 0.0 brand target". "IBU *Modified Tinseth*" reads "19.8 actual · 37.6 calc on 40.0 brand target", and "33.2 calc on 40.0 brand target" before any hop is checked. "Calc Color (SRM) 3.3 on 5.0 brand target". Seeded sheets without targets read "11.9 • 11.9, no brand target" and "30.6 calc, no …". |
| **Brand Effective OG target** | **built** | **Field:** "Target Effective OG (°P)" is on the Add Brand dialog, the Edit Brand dialog and the brand page. **Saves:** 10.8 (create), then 40, 0, cleared ("—") and 10.8 again, all through the UI. **Refused:** 41, 40.01 and −1 are blocked by the field's own validation ("Value must be less than or equal to 40." / "greater than or equal to 0."). That is the browser's bubble; there is no on-page helper text. The API gives 422 "must be between 0 and 40" for 41 and −0.5. **Recipe editor** (my recipe, Effective OG 12.2 with the fermenter sugar): the target shows in the Brand column on the **Effective OG** row. Targets 11.1 and 13.3 (1.1 off) colour 12.2 amber, like IBU and SRM; 11.3 (0.9 off) doesn't. **In a draft without the fermenter sugar,** the Effective OG row is gone and the target sits on the **OG** row: 12.5 flags 11.4 (1.1 off), 12.3 doesn't. Target 0 shows "0" and flags. (Read from each cell's colour; my screenshot of this summary failed, so there is no shot.) |
| **Hops table** | **built**, with gap 36 | **Header:** "IBU" is centred over "Calc" and "Act" in small type, two header rows in one row's height (results/shots/w_C1_hops.png). **Widths** (colgroup): 26 / 23 / 20 / 15 / 8 / 8 %. **Calc and Act:** Calc is filled from the start. Act is blank until a hop is checked (A1 before its check), then filled: C1 Act 11.3, 11.7, 2.1 and 15.0. **Dry hop:** blank in both. **Totals:** "16.5 / 33.2 / 40.0", the same as the header's "40.0 actual · 33.2 calc". Lb is used where checked and plan where not (A1: 17.0 with Hop A used 1.5). **Form short:** "Hop A T90", "Hallertau Mittelfrüh Cryo", "Leaf Leaf" (my variety is named "Leaf"), "Hallertau Mittelfrüh T90", "Citra Cryo". **Lot:** "HA1 · 12.0%", "OHZT-25-0057 · 3.1%", with no "AA". **Long realistic names fit:** the seeded "Hallertau Mittelfrüh T90" shrinks to 8 px and "PC1-JUCIT2206 · 26.9%" to 8.5 px, both whole (results/shots/w_draft_hops.png). |
| **✓ and amounts** | **built** | **Placement:** on D1 every ✓ sits 5 px from the cell's left edge and every number 5 px from the right. Measured on grist "✓ 390.0", salts by step, additions "✓ 22.0 (plan 20.0)", "✓ 16" and "✓ 1.2 (plan 1)", and hops "✓ 1.0". **Before a check** there is no ✓, and there is none on Total grist or Totals. **Un-check** of the kettle Dextrose (UI) brings back plain "20.0"; the gypsum (API by check id) brings back "2.0". Shot: results/shots/w_D1_page.png. |
| **Additions' When** | **built** | "Kettle • 15 min" (Dextrose), "Ferm • day 6" (Dextrose), "Kettle" (Whirlfloc, Coriander with no minutes, and the brew-day sugar top-up), "Ferm" (Clarity, no day), "Flame out", "Whirlpool", "Mash" (Coriander). Spices with minutes read "Kettle • 1 min" … "Kettle • 12 min". |
| **Steps column** | **built** | **Turn screen:** all three rests show Temp then Rest pH, the first included. **Readings (D1):** Strike 165 / 5.6, rests 122.5 / 5.45, 148.2 / 5.35 and 161.8 / 5.30. They saved as `rest_1_temp`, `rest_1_ph` … `rest_3_ph`, held after a reload, and were logged ("Rest 1 pH: 5.45"). **Brew Log:** no addition rows in the steps. Each rest is one split row "Temp / pH ¦ 122.5 °F ¦ 5.45 ¦ 122 °F", and "Strike temp / pH ¦ 165 °F ¦ 5.60". **Kettle fill:** the Brew Log reads bbl, G-grav, G-pH, K-grav, K-pH, with row 3 "16.2 ¦ 5.31 ¦ 14.1 ¦ 5.42" under the right headers. The turn screen reads "3 bbl Grant pH, Grant gravity, Kettle pH, Kettle gravity" (pH first, as Matt decided). |
| **Fit and print** | **built** | **Recipe sheets:** [SEED] Altruism, Enos, Oktoberfest, Sample Bramble IPA, Sample Trail Pale and mine fit one Letter page at turns 1 and 3 ("Fits one Letter page (rows 23–24 px)"). The print-media PDF is 1 page for each, and no seeded cell is cut. **Long sheet:** a 38-line draft reads "Rows at 14 px, on 2 pages." and its PDF is 2 pages. **Print vs screen:** the print render carries the same rows and values as the screen (results/shots/w_fit_1_t1.png). |

## New gaps (34 on)

### Gap 34: must-fix (T2). The turn screen's Current turn SRM ignores the grist lot drawn until Finish
- **Path:** a turn → Mash → ⋮ Malt → Change lot or split lots… → M2 (6 °L; the recipe's malt is 2 °L) → Check. Read Targets → Current turn → SRM. Finish turn and read it again.
- **Expected:** "Gap 32: open and finished turns with the same draws read the same; Finish changes no number." The turn screen's actual figures follow the lots drawn, as its OG already does (→ 10.7 °P, 0.7 under).
- **Observed:**
  - Open: "With every line → 3.3" (API `targets.srm` 3.27). At the same time the Brew Log's Calc Color reads **7.0**.
  - Right after Finish, with nothing new recorded: "→ 7" (API `targets.srm` 6.95), also after a reload. "7" also drops the decimal that "3.3" has.
  - The Brew Log is fine: it reads 7.0 both open and finished.
- **Repro:** A1, then from scratch on B1 (results/shots/u_w_B1_srm_open.png, u_w_B1_srm_finished.png).
- **Size:** must-fix by the brief's rule (a figure that differs between screens, and changes at Finish).

### Gap 35: should-fix, needs Matt's call (T2). A lot picked in Change amount or time… counts in the Calc before the line is checked
- **Path:** a turn → Boil → ⋮ Hop A → Change amount or time… → Lot: HA2 (15%; the recipe's expected lot is HA1, 12%) → This turn → Save. Don't check the line. Open the Brew Log.
- **Expected:** "lots = the recipe's expected lot on an unchecked line, the lots drawn on a checked line. A lot picked but not yet checked doesn't count." So Hop A Calc stays at HA1: 10.7, header 33.2.
- **Observed:**
  - **B1 (lot only, 1 lb):** the Brew Log reads "HA2 · 15.0% … 1.0 … Calc **13.4**", header "**35.9** calc".
  - **A1 (1.2 lb + HA2):** "HA2 · 15.0% … 1.2 … **16.1**", header 38.6. By the rule it should be 1.2 lb at HA1 (12.9, header 35.4).
  - The turn screen's projection agrees with the Brew Log (35.9 and 38.6), so the two screens match each other.
  - The lot-pick dialog's pick (Change lot or split lots…) sends nothing and moves nothing, as the rule says.
- **Why a call is needed:** a Change's lot is saved on the turn, so it may count as "the turn as planned". But the rule's wording takes lots on unchecked lines from the recipe.
- **Repro:** A1, then from scratch on B1.

### Gap 36: minor (T4). Brew Log text that doesn't fit even at 6 px is clipped with no ellipsis
- **Path:** a hop or lot whose text is over about 28 characters → the Brew Log's Hops table.
- **Expected:** "Text that doesn't fit its cell shrinks (down to 6 px); nothing should be cut off."
- **Observed:**
  - At the 6 px floor, "[TEST-TEMP] HMF26-CRYO-00417 · 22.0%" shows as "[TEST-TEMP] HMF26-CRYO-00417". The alpha is gone.
  - "[TEST-TEMP] QA72w Hallertau Mittelfrüh Cryo" shows as "[TEST-TEMP] QA72w Hallertau".
  - The cells overflow hidden (scrollWidth 126 vs 103 and 133 vs 91), with no wrap and no ellipsis.
  - Realistic names fit: "Hallertau Mittelfrüh T90" at 8 px, "PC1-JUCIT2206 · 26.9%" at 8.5 px. The test-data rule makes every name of mine start with an 18-character "[TEST-TEMP] QA72w " prefix, so a real 16-character lot plus alpha (24 characters) should still fit.
- **Repro:** C1, D1, our recipe sheet and the draft sheet (results/shots/w_C1_hops.png).

### Gap 37: should-fix (T9). Undo start on the day's last turn after Brew day was checked off leaves a fermenting batch with a turn not started
- **Path:** batch B (2 turns) → brew and Finish both turns → "Check off Brew day?" → CHECK OFF NOW (status Fermenting). Then, as `breweryMgr` → turn 2 → Turn menu → UNDO START → UNDO START.
- **Expected:** either the menu doesn't offer Undo start once the turn is finished and Brew day is checked, or undoing it also takes the batch back (Brew day unchecked, Brewing).
- **Observed:**
  - The breweryMgr's menu offers "HISTORY, UNDO START" on the finished turn. The undo returns 200 and says "Turn 2's start is undone."
  - The batch stays "fermenting" #52 with turn 1 finished and turn 2 Not started, and `brew_day_step` is still checked.
  - The same through the API on F (1 turn, late brew day applied): the batch page reads "Status fermenting · Turns 0 of 1 brewed".
  - These batches can't be deleted afterwards (422 "Only a planned batch can be changed that way.").
  - The person who brewed the turn sees only HISTORY and gets 403. Undo start on a finished turn *before* the check-off (G1) is also allowed and returns the batch to planned, which is fine.
- **Repro:** F (API, during cleanup), then from scratch on B (UI).

## T9 regression sweep (no change unless noted)

- **Gap 9, live refresh:** the device (code 1) and brewer2's phone on E1. "Seen" means the line's check button leaving the phone, or the phone's field showing the device's reading.
  - A focused Strike pH while the device checks Malt: seen in **7.4 s**.
  - A held "Saving…" on First gravity while the device sets Mash temp 153: **5.8 s**.
  - A "Not saved: Network Error · RETRY" on Preboil gravity while the device sets Mash temp 154: **4.8 s**.
  - The typed text, focus, the Saving line and the Not saved line were kept each time. Afterwards, Saving became "Riley Wort · Saved" and Retry saved.
- **Gap 20:** device app bar: portrait "Open navigation" 48×48 and SIGN OUT 73×48; landscape SIGN OUT 73×48. Collapse navigation is 30×30, which is gap 30 (backlogged). Sign out was never pressed.
- **Gaps 21–23 (G1):**
  - Malt 390 → 1,250, This turn, logs "Changed Rahr … Malt: 390 → 1,250 lb (this turn)". The field reads 1250 and Check posted 1250.
  - The Brew Log reads "✓ 1,250.0" and Total grist 1,250.0.
- **Gap 24 (G1):** after a split Hop A check, "Make a draft with the bittering hop at 1.3 lb (now 1 lb)?" → YES → Draft 10514: Hop A 1.3 lb, `preferred_lot` HA2, **39.95 IBU "within"**. The Turn log reads "Bittering default: made Draft 1 (… 1.3 lb, was 1 lb)".
- **Gaps 25 and 28 (G1, finished, EDIT):** Correct opens on "Same lots, scaled" with "Draws … HA1 0.3 lb + … HA2 0.7 lb: the same split, scaled.". Switching to HA2 and back restores it. Typing 1.1 shows 0.33 + 0.77. Save sends `{"amount":"1.1"}` only and stores HA1 0.33 + HA2 0.77.
- **Gap 26 (G1):** Whirlfloc 16 → 18, This turn: "planned 18 each". Check posted 18 from WF1.
- **Gap 27 (D1):** calcium chloride 1.4 oz drew 0.0875 lb from CC1, so CC1 went 10 → 9.9125.
- **Gap 29:** Recipe expected never moved (T2).
- **Gap 31 (H1, Change on Hop B):** a tap lists 39. Typing "QA72w" key by key gives 4. Select-all + "Casc" gives 2. Select-all + Backspace gives 39. "zzqq" gives "No options".
- **SG as typed** (device, E1 End-of-boil gravity): 1.0577 then 1.0580. The log reads "1.0577 (14.2 °P) → 1.0580 (14.3 °P)" with `typed_unit sg, decimals 4`. The field shows 1.058 after the save, as noted before.
- **Late-brew title** (F, brew day 12/20): Finish → Check off now reads "**Brew day done 3 days late**". The header then offers "Brew day not checked off · Check off". Apply (move all) left F fermenting.
- **Undo start (gap 13), A turn 2:**
  - (a) brewer1 started → brewer1 undid it.
  - (b) brewer1 started → breweryMgr undid it.
  - (c) brewer1 started → brewer2: the menu shows only HISTORY; the API gives 403 "Only Jake Brewer, who is brewing this turn, or a Brewery manager can undo its start."
  - (d) the device started it with code 1 → brewer1: only HISTORY, and the API gives 403 naming QA Brew Staff. The device with code 2 gets that sentence on screen. With code 1 it gets 200.
  - My first try at (d) failed in my script before the device started. The brewer1 API call in that run undid brewer1's own case-(c) start. That is allowed, and I redid (d) from a clean state.
- **7092 swap (H1):** Hop B → Change… → typed "QA72w Ho" → Hop A → This turn → Check. History reads "Changed … Hop B …: now … Hop A (this turn)" and "Checked … Hop A: 2 lb (2 from … HA1)". The Brew Log says Hop A. HA1 went 37.67 → 35.67; HB1 unchanged.
- **Stale sentence (H1 Dextrose):** brewer1 saved 23 first. brewer2's 24 got 409 and "Jake Brewer changed this line at 16:26. It shows what it is now." Stored 23.
- **Slow network (H1):** a Whirlfloc check delayed 5 s refused the second tap, made one POST and drew WF1 −16 once. An offline Knockout pH gave "Not saved: Network Error · RETRY". Retry, tapped twice, left one history entry "Knockout pH: 5.05".
- **360 px (brewer2, H1):** the batch page and the turn screen with every stage open have no sideways scroll (scrollWidth 360). The **redesigned Brew Log** has none either: the Letter sheet scrolls inside its own 312 px box. Phone Back closes the turn menu sheet, History (296 px), the line dialog (296 px) and Planned source, and keeps the URL.

## Notes, not gaps

- **Correct on a one-lot check shows "Use order"** in its Lot field (A1, drawn from HA2). Saving a time-only correction sent `{"amount":"1.5"}` and kept HA2, so nothing moved, but the field doesn't say which lot it holds. A Save with no change also sent a PATCH (lock_version 1 → 2).
- **Act IBU follows the projected gravity:** A1's actual went 20.7 → 19.8 when an unchecked sugar line was added. The turn screen agrees ("19.8 added so far").
- **The sugar offer's target** is the recipe's Calc OG ("… under the target 11.4 °P"). It lists every sugar with extract, seeded ones too. I took my own.
- **pH as typed:** Rest 3 pH typed "5.30" is logged "5.30" but shows "5.3" in the field after a reload. Strike pH typed "5.6" shows "5.60" on the Brew Log.
- **Calc ABV:** the Brew Log header shows no ABV row without an FG reading, even after I gave my brand attenuation 77/80/83. The recipe editor then showed ABV 5.2. I put the attenuation back to empty.
- **The seeded [SEED] Sample Trail Pale has a "Draft 1"** (10507). It was made by Morgan Mash at the reseed (22:33:54), not by me.

## Baseline diff (T1 → T9)

- **Brewery settings:** all 34 keys identical. I never wrote them.
- **Bells and °P/SG:** all 12 personas identical (`turn_alarm` off for persons, alarm_wake for both devices; `board_settings` `{}`). I toggled no bell or person unit.
- **12 seeded batches:** pages and list rows identical, ignoring the shared `recipe.turn_options` list, which now includes my recipe (as in recheck 4). The P labels were renumbered while my batches were planned. Deleting G put back Altruism P1 and Enos P2.
- **Brinks:** YB1–YB4 identical. I made no brink record.
- **49 seeded lots:** on_hand, status and lock_version identical. All 18 of my lots are back to their starting amounts.
- **Seeded rows used read only:** I opened the seeded recipes' Brew Logs. My draft referenced the seeded Hallertau Mittelfrüh and Citra Cryo varieties for the fit test; it was never checked, so nothing was drawn, and it was discarded.

## Ids made, and cleanup

| Id | What | End state |
|---|---|---|
| 18528–18531 | hop varieties "[TEST-TEMP] QA72w Hop A", "… Hop B", "… Hallertau Mittelfrüh", "… Leaf" (UI) | left |
| 18532–18537 | ingredients Malt, Dextrose, Whirlfloc, Clarity, Coriander, yeast "QA72w Ale" (API) | left |
| 30532–30544 | products: Hop A T90, Hop B T90, Hallertau Mittelfrüh Cryo, Leaf Whole leaf, Malt (81.5%, 2 °L), Dextrose (91.3% extract, added by API before testing), Whirlfloc, Clarity mL, Coriander oz, Gypsum (under 1000), CaCl2 (under 1004), QA72w-D bricks, QA72w-L pitchables (API) | left |
| 24503 HA1 12%, 24504 HA2 15%, 24505 HB1 8%, 24506 "[TEST-TEMP] HMF26-CRYO-00417" 22%, 24507 HC2 18%, 24508 HD1 6%, 24509 HD2 9%, 24510 M1, 24511 M2 (76%, 6 °L), 24512 DX1, 24513 WF1, 24514 WF2, 24515 CL1, 24516 CO1, 24517 GY1, 24518 CC1, 24519 YD1, 24520 YL1 | lots (API) | left; all back to their starting amounts |
| 29014 | brand "[TEST-TEMP] QA72w Brand", ABV 5.5, IBU 40, SRM 5, Effective OG 10.8 (UI) | left (a brand with a recipe can't be deleted); **Effective OG target cleared** (UI), attenuation back to empty |
| 9105 / 10512 | recipe "[TEST-TEMP] QA72w Recipe", a copy of [SEED] Sample Bramble IPA 1.0 (UI). Lines by API, salts gypsum mash 2 oz and CaCl2 kettle 1.35 oz (UI), published 1.0 (UI) | left |
| 10513 | draft "[TEST-TEMP] QA72w no ferm" (UI NEW DRAFT; lines by API) | **discarded** by exact id (UI, 204, then 404) |
| 10514 "Draft 1" | draft made by the bittering Yes on G1 | left (its name doesn't start with [TEST-TEMP]) |
| 35133 G | batch (UI Plan batch) | all checks un-checked, Undo start (200), then **deleted** (200, GET 404) |
| 35128 A #44, 35130 C #46, 35131 D #47, 35132 E #48, 35134 H #50 | batches | left. All checks un-checked. Undo start refused (422, the turns have readings) |
| 35129 B #52, 35135 F #51 | batches | left, **fermenting with no brewed last turn** (gap 37). Delete refused (422 not planned) |
| 8364, 8365 | users "[TEST-TEMP] QA Brew Staff" and "… Staff 2" (UI) | **deactivated** by exact id after reading them back (active false) |

18 checks were un-checked in cleanup by exact check id (200 each), after reading back that each line and every lot drawn is `[TEST-TEMP]`. One was a salt check; the gypsum on D1 had already been un-checked in T5. Readings, the Turn log and History lines stay with their batches.

## UI against API

- **UI:**
  - hop varieties, users and codes, the brand and every target edit, the recipe copy, salts, publish, NEW DRAFT, the draft discard, Plan batch ×8;
  - all turn-screen work: Start (desktop and device), lot picks and splits, Change (amounts, lots, the hop swap with typing), checks, un-check, correct (time, split), Finish, Check off now / Apply, EDIT, the sugar offer, the bittering Yes, readings (rests, kettle fill, SG), Undo start (a, b, d and gap 37 on B);
  - the gap 9, stale-sentence and slow-network runs;
  - the Brew Logs (batch page and recipe page), print media;
  - deactivating users.
- **API only:**
  - ingredients, products and lots, the Dextrose extract;
  - recipe line swaps and additions (my recipe and my draft);
  - the brand range refusals (41, −0.5) and attenuation on/off;
  - the gypsum un-check in T5;
  - the Undo start refusals (case c, case d for brewer1) and the cleanup Undo starts (including F, gap 37);
  - the 18 un-checks and the batch deletes;
  - all reading back (turn `targets`, hops, lines, history, lots, drafts).

## Could not test, or only by instrument

- **Calc ABV** on the Brew Log header: no FG reading is possible on brew day, and the header shows no ABV row without one (see Notes).
- **The 16-character lot test** couldn't use a realistic name: every lot of mine must start with "[TEST-TEMP]". Seeded lots (12–13 characters) were used for the realistic check, read only.
- **The modified-Tinseth curve** isn't in the docs. My IBU hand-check confirms the scaling (amount, alpha, gravity, 60 min), not the time curve.
- **Print preview:** checked with Chromium's print media and PDF page count, not a real printer dialog.
- No sound, vibration or wake-lock checks this pass (not in BRIEF6). The on-screen keyboard and long-press are simulated (focus and taps only).

## Process notes

- **Scripts:** new ones are scripts/w_*.js. These recheck-4 scripts were updated to this pass's ids and names with the Edit tool: qa.js (IDS, QA72w Brand), u_turn.js (QA72w split labels, plus new verbs `change` with a lot, `settime`/`setval`, `correcttime`, `uncheck`), v_hopfield.js (QA72w), u_sweep.js (lot filter), cleanup_checks.js, delbatch.js.
- **Rule slips, owned:**
  - I edited one script line with `sed -i` instead of the Edit tool: w_blmeasure.js, `const p` → `let p`.
  - I ran three stray no-op shell commands: an empty `python3 - <<'X'` heredoc, `cat > /dev/null < /dev/null`, and a `sed … > /dev/null` that printed to nowhere. None wrote a file or ran code. I removed no file.
- **Trace hygiene:** no Playwright trace was recorded. Request logs mask `staff_code` and `code`.
- **Where things are:**
  - baselines: results/baseline_w1*.json and baseline_w9*.json;
  - ids: results/ids_w1.md;
  - Brew Log reads: results/w_bl_*.txt;
  - shots: results/shots/w_*.png and u_w_B1_*.png.
