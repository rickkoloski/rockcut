# D72 turn screen redesign: local QA recheck 3

- **Date:** 2026-12-23, about 08:55 to 09:50 America/Denver, against http://localhost:5174. No `*.fly.dev` host was touched. Local was reseeded and `auth/` re-minted at about 08:53.
- **Brief:** BRIEF4.md (T1–T8, N = 8) under the rules of BRIEF.md. Recheck 2: results/d72_qa_recheck2_report.md.
- **Verdict:** **fail.** All six recheck-2 gaps (20–25) are fixed as described, with two small follow-ons (28 and 30). But the pass found two new **must-fix** gaps:
  - **26:** a Change of amount on the Whirlfloc (auto) line is stored, but nothing changes. The line still reads 16, nothing is logged, and Check draws 16.
  - **29:** finishing a turn moves its Recipe expected IBU onto the lots drawn. So two turns of one recipe disagree, and the turn screen disagrees with the recipe.

  There are also four new minor gaps (27, 28, 30, 31).

## Personas used

| Persona | Used for |
|---|---|
| owner | T1 and T8 baselines (read only) |
| breweryMgr | setup: hop varieties (UI), products and lots (API), users and codes (UI); Undo start case (b); cleanup Undo starts on D1 (API); deactivating users (UI) |
| brewer1 | brand, recipe, publish, Plan batch ×8 (UI); every desktop flow in T2–T6 and T8 |
| brewer2 | T3 phone Change (360 px); gap 9 phone runs; stale sentence; Undo start case (c); 360 px and phone Back |
| breweryDevice | T3 Changes with code 1; T7 measuring at 800×1154 and 1154×800; gap 9 device runs; SG as typed; Undo start case (d) with codes 1 and 2 |
| all 12 personas | `/api/me` read in both baselines (bells and `board_settings`) |

I read staff codes from results/code1.txt and code2.txt straight into the code field. They were never printed, logged or put in a screenshot: every request log masks `staff_code`. I read no token, cookie or password.

## Summary

| T | Recheck | Result |
|---|---|---|
| T1 | Setup and baseline | PASS |
| T2 | Gap 21: Change sentences of 1,000 or more | PASS: fixed |
| T3 | Gap 22: the check field follows a Change | PASS: fixed. New gaps 26 (must-fix) and 27 (minor) |
| T4 | Gap 25: split-lot corrections scale | PASS: fixed. New minor gap 28 |
| T5 | Gap 24: bittering Yes on split checks | PASS: fixed |
| T6 | Gap 23: Brew Log Total grist | PASS: fixed. New gap 29 (must-fix) |
| T7 | Gap 20: device app bar 48 px | PASS: fixed. New minor gap 30 |
| T8 | Regression sweep, diff, cleanup | PASS: sweep clean, diff clean. New minor gap 31 |

## Recheck 2 gaps, one by one

| Gap | Size in recheck 2 | Now | Evidence |
|---|---|---|---|
| 21: Change to 1,000+ logged as "390 → 1 lb" | must-fix | **fixed** | A1 Malt, This turn: 390 → 1,250, 1,250 → 1,500, then 9,500 → 1,500. All remaining turns: 1,500 → 9,500. Dextrose 20 → 25 (under 1,000). The Turn log, History and batch page Log read exactly that, e.g. "Changed Rahr [TEST-TEMP] QA72u Malt: 1,500 → 9,500 lb (all remaining turns)". The stored payloads are plain: `after.amount "1500"`, `"9500"`, `changes.amount_text "9500"`. The line reads "planned 9,500 lb". Turn 2 has planned 9500. The batch page shows 19,000 lb. The Brew Log row and Total grist read 9,500.0, with no "(plan …)" on the unchanged line. A Save with no change (Dextrose 25 → 25) wrote nothing. Not tested: events stored with "1,250" before the fix (the reseed has none). |
| 22: Check draws the old amount after a Change | must-fix | **fixed** | **Own Change, no reload** (B1): Hop B 2 → 1.7; the field showed 1.7 and Check posted 1.7, HB1 −1.7. Dextrose 20 → 22 drew 22. H1: Hop A 1 → 1.1 drew 1.1. **Others' Changes by refresh** (D1): brewer2's phone changed Hop B → 1.6. The device (code 1) changed Dextrose → 23, and Hop A → 1.3 with lot HA2 picked in the Change dialog. brewer1's open screen showed all three fields and the HA2 lot **9.4 s** later, with no reload. Its checks posted 1.6, 23 and 1.3 with `lot_id` HA2. The phone also showed the device's Hop A change. **Typed text kept:** B1 Hop A typed 0.9, then Changed to 1.2. The field kept "0.9" through 12 s of refreshes and the check drew 0.9 (the builder's rule). In D1, brewer1 had typed 395 in Malt; it stayed, still focused. **Hand-picked lot kept** (E1): Change lot → HA2, then Change amount 1 → 1.4; the line stayed on HA2 and the check drew 1.4 from HA2. **Stock:** HB1 56.7, DX1 355, HA1 38, HA2 37.3 and WF2 1,184 matched every check exactly. **Not testable:** salt rows have no ⋮ menu, so their plan can't be Changed on the turn screen. Sacks + loose isn't offered for my malt (no pack size, and I found no API to add a supplier offer). **But see gap 26:** a Change on the Whirlfloc line doesn't take at all. |
| 25: amount-only correction of a split check moves it onto one lot | must-fix | **fixed** | Finished turns → EDIT → ⋮ → Correct…, amount only. The PATCH sends `{"amount":…}` only, every time. **C1** 0.3 HA1 + 0.7 HA2, 1 → 1.1: before Save the dialog read "Draws … HA1 0.33 lb + … HA2 0.77 lb: the same split, scaled." Stored 0.33 + 0.77. The Turn log reads "1 lb … HA1 + … HA2 → 1.1 lb … HA1 + … HA2". **C2** 0.49 + 0.51 → 1.2: 0.59 + 0.61. **D2**, three lots 0.4 + 0.4 + 0.2 (HA3) → 1.5: 0.6 + 0.6 + 0.3. **Each-unit split** C1 Whirlfloc 7 WF1 + 9 WF2 → 20: 9 + 11 (whole, sum 20). **Short lot**, D2 → 6: "Lot [TEST-TEMP] QA72u HA3 has 1 lb, less than its share of the new amount (1.2 lb). Pick the lot to draw from." Save stayed disabled. The list offered "Same lots, scaled", HA1, HA2 and HA3; I picked HA2 and 6 lb came from HA2 (the 1 lb includes the 0.3 put back). **One lot**, H1 1.1 → 1: "1.1 → 1 lb (… HA1)", as before. **Stock:** HA1 37.18, HA2 29.92, HA3 1, WF1 1,191 and WF2 1,173 matched by hand. **After a correction:** the C1 Brew Log reads Hop A "1.1 (plan 1.0)" with lots "HA1, HA2 · 14.1% AA" (the weighted blend) and 14.8 IBU. That matches the batch page's turn row (14.8) and its average (15.1 = mean of 14.8 and C2's 15.5). The bittering answer doesn't re-ask. **Minor:** the Lot field shows empty instead of "Same lots, scaled" (gap 28). |
| 24: near-even split makes an off-target draft | should-fix | **fixed** | **0.49/0.51** (C2): "Make a draft with the bittering hop at 1.85 lb (now 1 lb)?" → Yes → Draft 2 (9421): Hop A 1.85 lb, `preferred_lot` HA2, 26.42 + 13.30 = **39.7 IBU, "within", `suggested_lb` null**. **0.3/0.7** (C1): Draft 1 (9420), the same. **One lot HA2** (E1, 1.4 lb): Draft 3 (9422), the same. The prompt's weight equals the draft's each time. **0.7 HA1 + 0.3 HA2** (G1, mostly the recipe's lot): no question, also after a reload. One-lot HA1 checks (B1, H1) asked nothing. **Note:** a three-way 0.4 HA1 + 0.4 HA2 + 0.2 HA3 split (D2, a tie for "drawn most") asked nothing, though its blend is 13.5% against the recipe's 12%. That fits a rule that picks the recipe's lot on a tie. |
| 23: Brew Log Total grist sums the plan | minor | **fixed** | **Changed, then checked** (A1, 9,500): row "9,500.0", Total grist 9,500.0. **Checked off-plan** (B1, typed 400 against 390): "400.0 (plan 390.0)", total 400.0. **Unchecked** (G1, D1): 390.0, total 390.0. **Total IBU** also follows its rows: unchecked hops show no IBU and aren't summed (G1 12.3 = Hop A only; D1 29.2 = 18.6 + 10.6; A1 blank). |
| 20: device app bar under 48 px | minor | **fixed** (but see gap 30) | Device at 800×1154: "Open navigation" 48×48, SIGN OUT 73×48. At 1154×800: SIGN OUT 73×48; with the side nav collapsed, "Expand navigation" 48×48. The same on the turn screen, Production and the task board. t5.js measured **1,078 controls** on the turn screen, its menus and its dialogs: 695 on B1 and 383 on E1 at both sizes (plus E2 portrait up to Start). None is under 48 px. Personal sign-ins look as before: brewer1 at 1440 has Notifications 40×40 and Account 34×34; brewer2 at 360 has Open navigation 40×40. SIGN OUT was only measured, never pressed. |

## New gaps (26 on)

### Gap 26: must-fix (T3). A Change on the Whirlfloc line saves, but nothing changes
- **Path:** an open turn → Boil → ⋮ on "[TEST-TEMP] QA72u Whirlfloc Tablet" (an auto line, 16 each) → Change amount or time… → 18 (or 20) → Save.
- **Expected:** the line reads "planned 18 each", a "Changed … 16 → 18 each" line is logged, and Check draws 18. Or, if auto lines can't be changed, the menu doesn't offer it.
- **Observed:**
  - The PATCH (`amount_text "18"`, `previous.amount_text null`) returns 200, and the dialog closes as if saved.
  - The stored line has `amount_text "18"`, `line_amount "18"` and `overridden ["amount","amount_text"]`. But `planned` stays "16.0000".
  - The screen and the field read 16, also after a reload. No History or Turn log entry is written.
  - On H1 (changed to 20), Check posted 16 and drew 16 from WF2.

  So what the person entered is stored but not used, Saved is shown, and the stock moves the old amount.
- **Repro:** twice, from scratch:
  - H1 (after a lot pick WF2) → 20: drew 16.
  - G1 (no lot pick) → 18: still 16 after a reload, with `amount_text` 18 stored.

### Gap 27: minor (T3). A salt entered in oz reads as lb on the turn screen and batch page
- **Path:** a recipe with gypsum, Mash, 2 oz (recipe editor, oz field) → Plan batch → Start → Mash.
- **Expected:** "planned 2 oz", as the recipe and the Brew Log show. D66 §5.2: "Salts (oz)".
- **Observed:**
  - The turn screen reads "Calcium Sulfate (Gypsum) · Mash · planned 0.13 lb" (the field holds 0.125).
  - The batch page reads "Calcium Sulfate (Gypsum) (Mash) 0.125 lb" (0.25 lb for 2 turns).
  - The Brew Log reads "Salts (oz) … Gypsum 2.0".

  It's the same amount in three units, and the turn screen rounds it to 0.13 lb.
- **Repro:** A1, B1, G1 (all three turns read the same).

### Gap 28: minor (T4). The split-check Correct dialog's Lot field shows empty, not "Same lots, scaled"
- **Path:** a finished turn with a split check → EDIT → ⋮ → Correct amount, lot, or time added….
- **Expected:** the Lot field reads "Same lots, scaled" (the builder's note on gap 25).
- **Observed:** the Lot field shows only its "Lot" label (value empty). "Same lots, scaled" is the first option in its list, but it isn't shown as chosen. The "Draws … the same split, scaled." sentence under it is right, and Save keeps the split.
- **Repro:** C1 Hop A, C1 Whirlfloc, C2 and D2. Shot: results/shots/u_correct_C1_typed.png.

### Gap 29: must-fix (T6). Finishing a turn moves its Recipe expected IBU onto the lots drawn
- **Path:** a turn whose bittering hop was drawn from a lot of different alpha → Finish turn → Targets "Recipe expected" and the Brew Log's "… calc on 40.0 brand target".
- **Expected:** Recipe expected stays the recipe's 24.7 until the batch's own recipe is edited. That was recheck 2's gap-14 decision, and it is what open turns show.
- **Observed:**
  - **E1** (Hop A 1.4 lb from HA2, no correction): the Brew Log read "20.0 actual · **24.7 calc**" before Finish and "20.0 actual · **27.6 calc**" after. Its Targets Recipe expected reads **27.6**. Meanwhile open D1, with the same HA2 draw and the same recipe, reads 24.7.
  - Other finished turns: C1 26.7 (14.1% blend), C2 26.2 (13.5% blend), D2 27.6 (HA2). E2 and the recipe page read 24.7. H1 (HA1, the recipe's lot) stays 24.7.

  The numbers fit "the recipe's amounts at the drawn lots' alpha" (e.g. 11.43 × 15/12 + 13.30 = 27.6). So one recipe shows four different "Recipe expected" values across turns and screens.
- **Repro:** E1 before/after Finish, from scratch. Also C1, C2 and D2.

### Gap 30: minor (T7). The device's side navigation and its other pages are under 48 px
- **Path:** breweryDevice, touch, at 1154×800 (the side nav is open there) and 800×1154.
- **Observed:**
  - **Side nav:** "Collapse navigation" is 30×30. Collapsed, the items are 55×40 ("View Schedule" 48×32).
  - **Task board** (the device's home): checkboxes 28×28, TODAY and BREW 31 px tall, Previous/Next 40×40.
  - **Production:** Gantt markers 11×11, tank toggles 24×24, TODAY and ADD PROCESS 31–37 px tall.

  All D72 screens are 48 px or more. These are app-wide pages, so this is probably outside D72's scope. I list it because BRIEF4 asked for one other page.
- **Repro:** u_nav.js and u_pagesmall.js (bounding boxes, deterministic).

### Gap 31: minor (T8). The Hop / Product field in Change amount or time can't be searched
- **Path:** ⋮ on an unchecked line → Change amount or time… → tap the Hop (or Product) field and type.
- **Expected:** typing filters the list (the field is a combobox with `aria-autocomplete="list"`).
- **Observed:** a tap opens the full list (37 hops; Hop A is there). But typing, clearing or select-all-and-type snaps the field straight back to the current product ("…Hop B T90 Pellet"), and the list narrows to that one item. A person who types "Hop A" or "Cascade" sees only Hop B. The swap works only by scrolling the full list.
- **Repro:** G1 Hop B (Hop field) and G1 Dextrose (Product field), with fill, key-by-key typing and select-all + typing.

## T8 regression sweep (no change unless noted)

- **Gap 9, live refresh:** device (code 1) and brewer2's phone on E2. The device checks a line while the phone holds one of three states:
  - a focused Strike pH: seen on the phone in **7.4 s**;
  - a held Saving Rest pH: **5.7 s**;
  - a Not saved Strike temp: **4.6 s**.

  The typed text, the Saving line and the Not saved line were kept each time. Seen is measured by the line's check button (`data-testid turn-line-<id>-check`) leaving the phone's screen.
  - **Detector fixes:** my first four runs (G1 and A1) used text detectors that were wrong for non-hop lines or for the phone's card layout. One said "not seen in 30 s" for a Dextrose check the phone showed afterwards; three said "seen" before the device acted. I discarded those four runs and fixed the detector.
- **SG as typed** (device, E2 End-of-boil gravity in SG): 1.0577 then 1.0580. The log reads "1.0577 (14.2 °P) → 1.0580 (14.3 °P)", attributed to QA Brew Staff on the Brewhouse tablet, with `typed_unit sg, decimals 4`. The Brew Log reads "1.0580 SG". The toggle made no person-setting write. The field shows 1.058 after the save, as noted in recheck 2.
- **Recipe expected after a Change** (A2, Hop B 2 → 1.5, This turn): stays 24.7 on the open turn. But see gap 29 for finished turns.
- **Grouping:** "12,000 lb on hand", "1,191 each on hand" and "19,000 lb" on the batch page; Brew Log "9,500.0".
- **Late-brew title** (F, brew day 12/20): Finish → Check off now reads "**Brew day done 3 days late**". The header path (Brew day not checked off · Check off) gives the same title. Apply leaves F fermenting.
- **Finished-turn Edit** (C1): outlined, then after 1.5 s `MuiButton-contained`, background rgb(31,63,20), white text, aria-pressed true (results/shots/u_edit_pressed_C1.png). Edit off goes back to outlined. Corrections: T4.
- **Undo start (gap 13), A turn 2:**
  - (a) brewer1 started → brewer1 undid it (200).
  - (b) brewer1 started → breweryMgr undid it (200).
  - (c) brewer1 started → brewer2: the menu shows only HISTORY; the API gives 403 "Only Jake Brewer, who is brewing this turn, or a Brewery manager can undo its start."
  - (d) the device started it with code 1 → brewer1: only HISTORY, and the API gives 403 naming QA Brew Staff. The device with code 2 gets the 403 with the sentence on screen. With code 1 it gets 200, "Undid the start" on the Brewhouse tablet.
- **7092 swap** (G1): Hop B → Change… → Hop A (picked from the list), This turn → Check. History reads "Changed … Hop B: now … Hop A (this turn)" and "Checked … Hop A: 2 lb (2 from … HA1)". The batch page and Brew Log say Hop A. HA1 −2; HB1 unchanged.
- **Stale sentence** (E2 Malt): brewer1 saved 21 first. brewer2's save of 22 got 409 and "Jake Brewer changed this line at 09:44. It shows what it is now." Stored 21.
- **Slow network** (E2): a Whirlfloc check delayed 5 s refused the second tap, made one POST, and WF1 went −16 once. An offline Knockout pH gave "Not saved: Network Error · RETRY"; Retry, tapped twice, left one history entry "Knockout pH: 5.05".
- **360 px** (brewer2, E2 and C1): the batch page and the turn screen with every stage open have no sideways scroll (scrollWidth 360). Phone Back closes the turn menu sheet, History (296 px), the line dialog (296 px) and Planned source, and keeps the URL.
- **Expected, not a gap:** finishing D2 while D1 was still open didn't ask "Check off Brew day?" (D2 wasn't the day's last turn). Presence lines ("also here: …") linger for a short while after people leave.

## Baseline diff (T1 → T8)

- **Brewery settings:** all 34 keys identical. I never wrote them.
- **Bells and °P/SG:** all 12 personas identical (`turn_alarm` off for persons, alarm_wake for both devices; `board_settings` `{}` for all). I toggled no person's bell or unit. The device's SG toggle is per browser session.
- **12 seeded batches:** pages and list rows identical, including status, numbers, turns, planned sources and P labels. While B was planned, the seeded P labels were renumbered; deleting B put them back to Altruism P1 and Enos P2. The only difference was the shared `recipe.turn_options` list, which now includes my recipe; it is ignored, as in recheck 2.
- **Brinks:** YB1–YB4 identical. I made no brink record this pass.
- **49 seeded lots:** on_hand, status and lock_version identical.

## Ids made, and cleanup

| Id | What | End state |
|---|---|---|
| 17781, 17782 | hop varieties "[TEST-TEMP] QA72u Hop A", "… Hop B" (UI) | left (products and recipe use them) |
| 17783–17786 | ingredients Malt, Dextrose, Whirlfloc, yeast "QA72u Ale" (API) | left |
| 29212–29218 | products Hop A (11–16%), Hop B (7–9%), Malt (Rahr 2-Row features copied by API), Dextrose, Whirlfloc, QA72u-D bricks, QA72u-L pitchables (API) | left |
| 23208 HA1, 23209 HA2, 23210 HA3, 23211 HB1, 23212 M1, 23213 DX1, 23214 WF1, 23215 WF2, 23216 YD1, 23217 YL1 | lots (API) | left; all back to their starting amounts (40, 40, 1, 60, 12,000, 400, 1,200, 1,200, 10, 6) |
| 28295 | brand "[TEST-TEMP] QA72 Brand", IBU 40 (UI) | left (a brand with a recipe can't be deleted) |
| 8156 / 9419 | recipe "[TEST-TEMP] QA72 Recipe", a copy of [SEED] Sample Bramble IPA 1.0 (UI). Hops swapped in the UI, other lines by API, gypsum 2 oz (UI), published 1.0 (UI) | left |
| 9420 "Draft 1", 9421 "Draft 2", 9422 "Draft 3" | drafts made by the bittering Yes on C1, C2, E1 | left (their names don't start with [TEST-TEMP]) |
| 34369 A #44, 34371 C #50, 34372 D #48, 34373 E #49, 34374 F #51, 34375 G #47, 34376 H #46 | batches (UI Plan batch) | left. All 26 checks un-checked by exact check id (200 each). D1's start undone (breweryMgr). A1, E2 and G1 refuse Undo start (422, they have readings). C, D2, E1, F and H have finished turns. A batch can be deleted only while planned. |
| 34370 B #45 | batch | Undo start (200), then **deleted** (200, GET 404) |
| 8255, 8256 | users "[TEST-TEMP] QA Brew Staff" and "… Staff 2" (UI) | **deactivated** by exact id after reading them back (active false) |

Readings, Turn log and History lines stay with their batches. F's late move shifted F's own later steps by 3 days.

## UI against API

- **UI:**
  - hop varieties, users and codes, brand, recipe copy, hop swaps, gypsum and publish, Plan batch ×8;
  - all turn-screen work: Start, Join with a code, Change (desktop, phone, device), Change lot and split lots, checks, typed fields, bittering Yes, Finish, Not now, Check off now, the late Apply, Edit and every correction, the SG toggle and readings, the 7092 swap, Undo start (a, b, d);
  - deactivating users.
- **API only:**
  - ingredients, products and lots, the Malt features, recipe line edits;
  - the Undo start refusal (case c, case d for brewer1) and the cleanup Undo starts;
  - the 26 un-checks and the batch delete;
  - all reading back (lines, history, lots, drafts).

## Could not test, or only by instrument

- No sound, vibration or wake-lock checks this pass (not in BRIEF4). The on-screen keyboard is simulated by focus only.
- Change sentences stored with "1,250" before the gap-21 fix: the reseed has no such events.
- Sacks + loose: my malt has no pack size, and I found no API route to add a supplier offer, so the sacks field wasn't offered.
- A salt row's plan can't be changed on the turn screen (no ⋮), so "salt rows too" (gap 22) was checked only as far as the salt row's own field (0.125, unchanged).

## Process notes

- **A test mistake, put right:** in T3 my locator for the gypsum salt row matched the whole Mash card, because the salt row has no ⋮. So my Change of "0.2" went to B1's **Malt** line (390 → 0.2 lb, unchecked). I changed it back to 390 at once; the Turn log keeps both Change lines.
- **An extra run:** my first T2 command failed in a shell `sed` after the script had already run its three Changes. The next run repeated two of them (9,500 → 1,500, 1,500 → 9,500), so A1's log has six Change lines. Each one matches a write.
- **Data I didn't plan:** three A1 lines (Hop A, Hop B, Dextrose) were checked by the device during the discarded gap-9 runs; they were un-checked in cleanup.
- **Scripts and edits:** I wrote and edited scripts with Write/Edit only. Two shell commands contained an empty heredoc (`<<'X' X`, no-ops; no script was written that way). Progress lines were appended one `>>` per line, sometimes several in one shell call. I removed no file.
- **Where things are:** scripts are in scripts/ (u_*.js, plus t2run.js with a new `TESTID` detector, t5.js, r12a.js, t10e.js, t_brewlog.js, cleanup_checks.js and delbatch.js updated to this pass's ids). Run outputs are results/u*.txt and results/bl_*.txt. Baselines are results/baseline_u1*.json and baseline_u8*.json; ids are in results/ids_u1.json and ids_u1.md. Shots are results/shots/u_*.png and u7_*.png.
