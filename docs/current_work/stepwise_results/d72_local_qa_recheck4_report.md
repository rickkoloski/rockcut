# D72 turn screen redesign: local QA recheck 4

- **Date:** 2026-12-23, about 11:03 to 12:05 America/Denver, against http://localhost:5174. No `*.fly.dev` host was touched. Local was reseeded and `auth/` re-minted at 11:03.
- **Brief:** BRIEF5.md (T1–T7, N = 7) under the rules of BRIEF.md. Recheck 3: results/d72_qa_recheck3_report.md. Gap 30 is backlogged and was not retested.
- **Verdict:** **fail.**
  - All five fixed gaps (26, 27, 28, 29, 31) are fixed as described.
  - The sweep is clean, and the baseline diff is clean.
  - The pass found one new **must-fix** gap:
    - **32:** while a turn is open, its actual IBU and the Brew Log's grist "% extract" don't follow the grist lot drawn. They jump when the turn is finished, with no new data. So an open turn and a finished turn with the same draws disagree (14.3 against 14.7 IBU).
  - It also found one new minor gap:
    - **33:** the Brew Log's salt table shows the planned oz, not the amount checked.

## Personas used

| Persona | Used for |
|---|---|
| owner | T1 and T7 baselines (read only) |
| breweryMgr | hop varieties (UI); products and lots (API); staff users and codes (UI); cleanup Undo starts (API); deactivating users (UI) |
| brewer1 | brand, recipe copy, hop swaps, salts, publish, Plan batch ×8 (UI); all desktop work in T2–T7 |
| brewer2 | phone 360×780: T2 Whirlfloc Change, T6 typing, gap 9 runs, stale sentence, Undo start (c), 360 px and phone Back; the "other person" API Changes of Dextrose during T6's live refresh |
| breweryDevice | T2 Changes with code 1, T4 salt display, T6 typing, gap 9 runs, SG as typed, app bar, Undo start (d) with codes 1 and 2 |
| all 12 personas | `/api/me` read in both baselines |

I read staff codes from results/code1.txt and code2.txt straight into the code field. They were never printed, logged or put in a screenshot: every request log masks `staff_code`. I read no token, cookie or password.

## Summary

| T | Recheck | Result |
|---|---|---|
| T1 | Setup and baseline | PASS |
| T2 | Gap 26: Change on Whirlfloc (auto) | PASS: **fixed** |
| T3 | Gap 29: Recipe expected and Brew Log header after Finish | PASS: **fixed**. New gap 32 (must-fix) |
| T4 | Gap 27: salts in oz | PASS: **fixed**. New gap 33 (minor) |
| T5 | Gap 28: the Correct dialog's Lot field | PASS: **fixed** |
| T6 | Gap 31: search in the Hop / Product field | PASS: **fixed** |
| T7 | Regression sweep, diff, cleanup | PASS: sweep clean, diff clean |

## Recheck 3 gaps, one by one

| Gap | Size in recheck 3 | Now | Evidence |
|---|---|---|---|
| 26: a Change on the Whirlfloc line saves, but nothing changes | must-fix | **fixed** | Each line below is a Change on the Whirlfloc line. The Change dialog has a Lot field reading "Use order". **Desktop A1**, This turn, no lot pick, 16 → 18: the line reads "planned 18 each", also after a reload. The Turn log, History and batch Log read "Changed … Whirlfloc Tablet · None: 16 → 18 each (this turn)". Check posted 18 and drew 18 from WF1. A2 stays 16. **Phone B1** (brewer2), Change lot → WF2, then All remaining turns, 16 → 20: Check posted `amount 20, lot_id WF2` and drew 20 from WF2; B2 reads planned 20. **Device B2** (code 1), This turn, 20 → 22: logged "on Brewhouse tablet", 22 after a reload, and drew 22 from WF2. **Device G1**, lot WF1 picked, All remaining turns, 16 → 15: drew 15 from WF1; G2 planned 15. **Desktop C1**, All remaining turns, 16 → 19: C2 planned 19, and C2's later check drew 19. **Stock:** WF1 1,200 → 1,167 and WF2 1,200 → 1,158 matched every check. **Batch page:** A 34 planned / 18 used, B 42 / 42. **Brew Log:** "Whirlfloc tablets 18" and "✓ 18 each". **Another kind (sugar):** C1 Dextrose, This turn, 20 → 23, held after a reload and drew 23 from DX1; C2 stayed 20. |
| 29: finishing a turn moves its Recipe expected IBU onto the lots drawn | must-fix | **fixed** | Recipe expected reads 10.6 °P (1.042) / ABV — / IBU 24.7 / SRM 3.3. The Brew Log header reads "Target OG & Effective OG 10.6 °P • 10.6 °P", "24.7 calc on 40.0 brand target" and "3.3 calc on 5.0". These stay the same in every case below. **C1**, Hop A 1 lb from HA2 (15%): before Finish, after Finish, and after a finished-turn Correct to 1.2 lb (actual 14.3 → 17.1). In recheck 3 this went to 27.6. **D1**, split HA1 0.3 + HA2 0.7 (14.1% blend), open and finished: actual 13.4. **H1 and D2**, Malt 390 lb from a second malt lot M2 (76% extract, 6 °L; the recipe's figures are 81.5% and 2 °L) plus Hop A from HA2, open and finished. **E1**, open, the same draws. **Actual figures follow the lots:** Current turn reads "→ 9.9 °P (1.040), 0.7 under recipe" and IBU "→ 27.6". **An Edit of the batch's own recipe** (H, batch page → RECIPE, Hop B 10 → 20 min) moves Recipe expected and the Brew Log calc to 25.4; batch E stays 24.7. The Brew Log header has no ABV row (no FG recorded). **But see gap 32.** |
| 27: a salt in oz reads as lb | minor | **fixed** | The recipe has gypsum 2 oz (mash) and calcium chloride **1.35 oz** (kettle). The turn screen reads "Calcium Sulfate (Gypsum) · Mash · planned 2 oz" and "… · Kettle · planned 1.35 oz", with oz fields, on desktop, phone (brewer2) and device. **Checks** post in oz: 2, a typed 1.37, and a typed 2.5 (B1). The Turn log and History read "Checked Calcium Chloride (Anhydrous) (Kettle): 1.37 oz (1.37 from … CC1)". The batch page reads "4 oz / 2 oz" and "2.7 oz / 1.37 oz". **Stock in lb:** no salt lots exist in the seed, so I made `[TEST-TEMP]` lots GY1 and CC1 (10 lb each). They moved 10 → 9.875 (2 oz), 9.875 → 9.71875 (2.5 oz) and 10 → 9.914375 (1.37 oz = 0.085625 lb), exactly. Un-checking put back 10 and 10. **But see gap 33** (the Brew Log's salt table). |
| 28: the split-check Correct dialog's Lot field shows empty | minor | **fixed** | **D1, split Hop A 0.3 HA1 + 0.7 HA2:** the Correct dialog opens with the Lot field showing "Same lots, scaled", and the sentence "Draws … HA1 0.3 lb + … HA2 0.7 lb: the same split, scaled.". Switching to HA2 shows that lot and drops the sentence. Switching back to "Same lots, scaled" restores both. Typing 1.1 shows "HA1 0.33 lb + HA2 0.77 lb". Save sends `{"amount":"1.1"}` only and stores 0.33 + 0.77. **Each-unit split** (E1 Whirlfloc 7 WF1 + 9 WF2), corrected to 20: the same steps, stored 9 + 11. **One lot:** picking HA2 at 1.2 sends `lots:[HA2 1.2]` and moves the whole check onto HA2, as in recheck 3. Change… shows "Use order" (T2). Shot: results/shots/v_correct_D1_open.png. |
| 31: the Hop / Product field can't be searched | minor | **fixed** | Tested in Change amount or time… and in + ADD ADDITION → "Add a line": desktop (G1), phone (B1, B2 Add line) and device (B2, G1 Add line). A tap opens all 37 hops. Clearing gives all 37. Typing "QA72v" key by key gives Hop A and Hop B. Select-all + "Casc" gives the two Cascades. Select-all + Backspace gives all 37. "zzqq" gives "No options". The Product field (Dextrose) gives 27 on a tap and "QA72v" → 1. **Live refresh:** while the field held "QA72v Ho", brewer2 changed Dextrose on the same turn. In 16 s one turn refresh arrived, and the text, the focus and the filtered list stayed (G1 Change, B2 on the device, G1 Add line). **Picks saved:** G1 and B1 Hop B → "now … Hop A (this turn)"; G1 "Added … Hop B: 0.5 lb". **Recipe editors** (H's own recipe): Hop "QA72v" → 2, Malt "QA72v" → 1, Ingredient "Dextr" → 3, and Escape keeps the value. The published recipe has no editable pickers, as before. |

## New gaps (32 on)

### Gap 32: must-fix (T3). An open turn's actual IBU and % extract ignore the grist lot drawn until Finish
- **Path:** a turn → Mash → ⋮ Malt → Change lot… → a lot with a different extract (M2, 76%, against the recipe's 81.5%) → Check. Boil → Hop A → Check. Then read the Targets, the batch page and the Brew Log, Finish, and read them again.
- **Expected:** the actual figures follow the lots drawn, the same way on an open and a finished turn ("Actual figures still follow the lots"). Two turns with the same draws read the same, and Finish alone doesn't change any number.
- **Observed** (the same draws each time: Malt 390 lb from M2, Hop A 1 lb from HA2):

  | | Open (E1, and D2 before Finish) | Finished (H1, and D2 after Finish) |
  |---|---|---|
  | Current turn OG | → 9.9 °P (1.040), 0.7 under | → 9.9 °P (1.040), 0.7 under |
  | Current turn IBU | 14.3 added so far → 27.6, 2.9 over | **14.7** added so far → **28.3**, 3.6 over |
  | Brew Log "IBU" | 14.3 actual · 24.7 calc | **14.7** actual · 24.7 calc |
  | Brew Log grist row | … QA72v M2 · 390.0 · **81.5%** | … QA72v M2 · 390.0 · **76.0%** |
  | API turn `og` / `ibu` | 9.887 / **14.28** | 9.887 / **14.65** |

  - So an open turn already uses M2 for its OG, but its IBU still uses the recipe's gravity. 14.28 is exactly C1's IBU for 1 lb of HA2 with the M1 malt (OG 10.57).
  - On an open turn, the Brew Log row names lot M2 but shows the recipe's 81.5% extract.
  - Two turns of one recipe with the same draws (E1 and H1) disagree, and D2's numbers changed at Finish with nothing new recorded.
- **Repro:** H1 (open, then finished); then from scratch on D2 (open: 14.3 / 27.6 / 81.5%; Finish; 14.7 / 28.3 / 76.0%). E1 stayed open as the control.
- **Note:** recheck 3 had only one malt lot, so I can't tell whether this is new with the gap-29 change. It's 0.4 IBU here; I size it must-fix by the brief's rule (a calculation that differs between screens).

### Gap 33: minor (T4). The Brew Log's Salts (oz) table shows the planned amount, not the one checked
- **Path:** a turn → Mash or Lauter → a salt → type an amount other than the plan → Check → batch page → SHOW BREW LOG.
- **Expected:** the Brew Log is "filled in from what was recorded on this turn", as grist and hops are (e.g. "1.2 (plan 1.0)").
- **Observed:**
  - A1: calcium chloride checked at 1.37 oz; the Brew Log reads "Calcium Chloride (Anhydrous) … 1.35".
  - B1: gypsum checked at 2.5 oz; the Brew Log reads "2.0".
  - The turn screen, Turn log, History and batch page say 1.37 oz and 2.5 oz.
  - The checked salt amount appears nowhere on the Brew Log; the Water (ppm) block also follows the plan.
- **Repro:** A1 (1.37) and B1 (2.5), from scratch.

## T7 regression sweep (no change unless noted)

- **Gap 9, live refresh** (device code 1 and brewer2's phone on E2; seen = the line's `turn-line-<id>-check` button leaving the phone, or the phone's field showing the device's reading):
  - a focused Strike pH while the device checks Malt: seen in **7.7 s**;
  - a held "Saving…" on First gravity while the device sets Mash temp 153: **5.5 s**;
  - a "Not saved: Network Error · RETRY" on Preboil gravity while the device sets Mash temp 154: **4.2 s**.

  The typed text, the Saving line and the Not saved line were kept each time. Afterwards, Saving became "Riley Wort · Saved" and Retry saved. **Runs I discarded:** two runs with the phone's Boil closed (the check buttons weren't on screen, so "seen" was meaningless) and two reruns that retyped values already stored (no write, so no Saving line). Their device checks and phone readings were real writes; they show in E2's history and were un-checked in cleanup.
- **Gap 21:** G1 Malt 390 → 1,250, This turn: "Changed Rahr … Malt: 390 → 1,250 lb (this turn)"; Check drew 1,250 from M1.
- **Gap 22:** fields follow a Change (all of T2: 18, 20, 22, 15, 23 drawn as changed).
- **Gap 23:** the G1 Brew Log row reads "1,250.0" and Total grist "1,250.0".
- **Gap 24:** E1 (Hop A 1 lb from HA2): "Make a draft with the bittering hop at 1.85 lb (now 1 lb)?" → YES → Draft 9772: Hop A 1.85 lb, `preferred_lot` HA2, 26.42 + 13.30 = **39.72 IBU, "within"**.
- **Gap 25:** split corrections scale (T5).
- **Gap 20:** device app bar: portrait "Open navigation" 48×48 and SIGN OUT 73×48; landscape SIGN OUT 73×48. Sign out was never pressed.
- **SG as typed** (device, E2 End-of-boil gravity): 1.0577 then 1.0580. The log reads "1.0577 (14.2 °P) → 1.0580 (14.3 °P)" with `typed_unit sg, decimals 4`. The field shows 1.058 after the save, as noted in recheck 2.
- **Late-brew title** (F, brew day 12/20): Finish → Check off now reads "**Brew day done 3 days late**". Apply leaves F fermenting.
- **Undo start (gap 13), A turn 2:**
  - (a) brewer1 started → brewer1 undid it ("Turn 2's start is undone.").
  - (b) brewer1 started → breweryMgr undid it.
  - (c) brewer1 started → brewer2: the menu shows only HISTORY; the API gives 403 "Only Jake Brewer, who is brewing this turn, or a Brewery manager can undo its start."
  - (d) the device started it with code 1 → brewer1: only HISTORY, and the API gives 403 naming QA Brew Staff. The device with code 2 gets that sentence on screen. With code 1 it gets 200.
- **7092 swap** (G1): Hop B → Change… → typed "QA72v Ho" → Hop A → This turn → Check. History reads "now … Hop A (this turn)" and "Checked … Hop A: 2 lb (2 from … HA1)". The batch page and Brew Log say Hop A. HA1 40 → 38; HB1 unchanged.
- **Stale sentence** (C2 Dextrose): brewer1 saved 23 first. brewer2's 24 got 409 and "Jake Brewer changed this line at 11:57. It shows what it is now." Stored 23. My first try used 21, which was already stored (a no-change Save writes nothing), so it proved nothing; I redid it.
- **Slow network** (C2): a Whirlfloc check delayed 5 s refused the second tap, made one POST and drew WF1 −19 once. An offline Knockout pH gave "Not saved: Network Error · RETRY". Retry, tapped twice, left one history entry "Knockout pH: 5.05".
- **360 px** (brewer2, E2 and C1): the batch page and the turn screen with every stage open have no sideways scroll (scrollWidth 360). Phone Back closes the turn menu sheet, History (296 px), the line dialog (296 px) and Planned source, and keeps the URL.

## Notes, not gaps

- **"Effective OG"** in the Brew Log header stays 10.6 °P (the recipe's figure, per the gap-29 rule), even when the grist came from M2 and the turn reads 9.9 °P expected. The label "Effective" may read as "what this turn will make". This is wording for the lead to decide.
- **"Changed this turn"** shows on every turn's line after an **All remaining turns** Change (B1, B2, G1, C1), and on a This turn Change. The amounts and logs are right.
- **Under an open dialog**, the page doesn't show another person's Change until the dialog closes: G1's Dextrose read 21 behind the dialog after a refresh had brought 22, and read 22 after closing. Nothing typed was lost.
- In my gap 9 runs and SG run, the device's first write after opening a new session sent `hand_over {join: true}` with code 1, the same person. That's the Join step, not a hand over to someone else.

## Baseline diff (T1 → T7)

- **Brewery settings:** all 34 keys identical. I never wrote them.
- **Bells and °P/SG:** all 12 personas identical (`turn_alarm` off for persons, alarm_wake for both devices; `board_settings` `{}`). I toggled no bell or person unit.
- **12 seeded batches:** pages and list rows identical, ignoring the shared `recipe.turn_options` list, which now includes my recipe (as in recheck 3). The P labels were renumbered while A, B and G were planned. Deleting them put back Altruism P1 and Enos P2.
- **Brinks:** YB1–YB4 identical. I made no brink record.
- **49 seeded lots:** on_hand, status and lock_version identical. All 13 of my lots are back to their starting amounts.

## Ids made, and cleanup

| Id | What | End state |
|---|---|---|
| 18015, 18016 | hop varieties "[TEST-TEMP] QA72v Hop A", "… Hop B" (UI) | left |
| 18017–18020 | ingredients Malt, Dextrose, Whirlfloc, yeast "QA72v Ale" (API) | left |
| 29639–29645 | products Hop A, Hop B, Malt (Rahr 2-Row features copied), Dextrose, Whirlfloc, QA72v-D bricks, QA72v-L pitchables (API) | left |
| 29646, 29647 | products "[TEST-TEMP] QA72v Gypsum" and "… CaCl2" under the reference salt ingredients 1000 and 1004 (API, for T4) | left |
| 23637 HA1, 23638 HA2, 23639 HA3, 23640 HB1, 23641 M1, 23642 DX1, 23643 WF1, 23644 WF2, 23645 YD1, 23646 YL1, 23647 M2 (76%, 6 °L), 23648 GY1, 23649 CC1 | lots (API) | left; all back to their starting amounts (40, 40, 1, 60, 12,000, 400, 1,200, 1,200, 10, 6, 2,000, 10, 10) |
| 28530 | brand "[TEST-TEMP] QA72 Brand", IBU 40 (UI) | left (a brand with a recipe can't be deleted) |
| 8466 / 9771 | recipe "[TEST-TEMP] QA72 Recipe", a copy of [SEED] Sample Bramble IPA 1.0 (UI). Hops swapped in the UI, other lines by API, gypsum 2 oz and calcium chloride 1.35 oz (UI), published 1.0 (UI) | left |
| 9772 "Draft 1" | draft made by the bittering Yes on E1 | left (its name doesn't start with [TEST-TEMP]) |
| 34623 C #47, 34624 D #48, 34625 E #49, 34626 F #51, 34628 H #50 | batches (UI Plan batch) | left. All checks un-checked. E1's start undone. C2 and E2 refuse Undo start (422, they have readings). C1, D, F and H have finished turns. H's own recipe has Hop B at 20 min. |
| 34621 A #44, 34622 B #45, 34627 G #46 | batches | every check un-checked, Undo start (200), then **deleted** (200, GET 404) |
| 8291, 8292 | users "[TEST-TEMP] QA Brew Staff" and "… Staff 2" (UI) | **deactivated** by exact id after reading them back (active false) |

25 checks were un-checked by exact check id (200 each), 3 of them salt checks, each after reading back that its line or every lot drawn is `[TEST-TEMP]`. Readings, Turn log and History lines stay with their batches.

## UI against API

- **UI:**
  - hop varieties, users and codes, brand, recipe copy, hop swaps, salts, publish, Plan batch ×8;
  - all turn-screen work: Start (desktop, phone, device), Change (Whirlfloc, Dextrose, Malt, hop swaps), Change lot and split lots, checks (lines and salts), Add a line, the Hop / Product typing, Finish, Not now / Check off now / the late Apply, Edit and the corrections, the bittering Yes, the SG reading, Undo start (a, b, d);
  - the batch's own recipe edit;
  - the gap 9, slow network and stale-sentence runs;
  - deactivating users.
- **API only:**
  - ingredients, products and lots, the Malt features, recipe line edits;
  - brewer2's Dextrose Changes during T6's live refresh;
  - the Undo start refusals (case c, case d for brewer1) and the cleanup Undo starts;
  - the 25 un-checks and 3 batch deletes;
  - all reading back (lines, history, lots, drafts, turn `og`/`ibu`).

## Could not test, or only by instrument

- No sound, vibration or wake-lock checks this pass (not in BRIEF5). The on-screen keyboard and long-press are simulated (focus and taps only).
- A salt row has no ⋮ menu, so a salt's plan or lot can't be changed on the turn screen; I checked salts only as planned or typed.
- The ABV figures in the Brew Log header: no FG was recorded, so the header shows no ABV row and the Targets show ABV "—".
- Gap 32's origin: whether open turns ignored the grist lot before the gap-29 change (recheck 3 had one malt lot).

## Process notes

- **Scripts:** written and edited with the Write/Edit tools. Two shell commands had stray no-op redirections (`python3 - <<'X'` with an empty body, and `cat > /dev/null < /dev/null`). Neither wrote a file or ran anything. I removed no file.
- **A locator fix:** my first phone run matched the wrong box for a line card (no Check found, and the lot pick didn't take). I changed `lineRow` in scripts/reading.js to the line's own `data-testid="turn-line-<id>"` box and redid that step. The lot pick then took ("Used when you check the line off": it's held on screen until Check, with no write).
- **Where things are:** new scripts are scripts/v_*.js. These recheck-3 scripts were updated to this pass's ids and names: qa.js IDS, u_turn.js (QA72v, `correct2`), u_sweep.js (env names), u_draft.js, u_diff.js, cleanup_checks.js (+ salt checks), delbatch.js. Baselines are results/baseline_v1*.json and baseline_v7*.json, ids are in results/ids_v1.md, Brew Log reads are in results/bl_*.txt, and shots are in results/shots/v_*.png.
