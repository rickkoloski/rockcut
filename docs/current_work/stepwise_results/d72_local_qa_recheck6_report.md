# D72 turn screen redesign: local QA recheck 6

- **Date:** 2026-12-23, about 17:36 to 18:10 America/Denver, against http://localhost:5174. No `*.fly.dev` host was touched. Local was reseeded and `auth/` re-minted before this pass.
- **Brief:** BRIEF7.md (T1–T4, N = 4) under the rules of BRIEF.md. Recheck 5: results/d72_qa_recheck5_report.md. Gaps 30, 35 and 36 were not retested as gaps, per Matt's decisions. I did check gap 35's rule as pinned.
- **Verdict:** **fail.**
  - Gap 34 is **fixed**.
  - Gap 37 is **fixed**.
  - The sweep is clean and the baseline diff is clean.
  - New gaps:
    - **38 (must-fix):** the gap-34 pattern again, on the batch's **yeast need**. While a turn is open, the cells to pitch ignore the grist lot drawn (16,774 billion). Right after Finish, with no new data, they read 16,228.
    - **39 (minor):** after Undo start frees a batch number, the Brewery task list keeps showing the old number.

## Personas used

| Persona | Used for |
|---|---|
| owner | T1 and T4 baselines (read only) |
| breweryMgr | hop varieties (UI); products and lots (API); staff users and codes (UI); gap 37 menus, API refusals, Mark not done on Production and on the Tasks list, Undo start (UI); cleanup Undo starts (API); deactivating users (UI) |
| brewer1 | brand, recipe copy, publish, Plan batch ×5 (UI); recipe lines (API); all desktop turn work in T2–T4; No brew record check-off (UI) |
| brewer2 | phone 360×780: gap 9 runs, the stale sentence, Undo start case (c), 360 px and phone Back |
| breweryDevice | tablet 800×1154: gap 37 menus, gap 9 writes (code 1), Undo start case (d) with codes 2 and 1, app bar |
| all 12 personas | `/api/me` read in both baselines |

I read staff codes from results/code1.txt and code2.txt straight into the code field. They were never printed, logged or put in a screenshot, and every request log masks `code` and `staff_code`. I read no token, cookie or password. No Playwright trace was recorded.

## Summary

| T | Recheck | Result |
|---|---|---|
| T1 | Setup and baseline | PASS |
| T2 | Gap 34, and gap 35's rule | PASS: gap 34 **fixed**. New gap 38 (must-fix) |
| T3 | Gap 37 | PASS: gap 37 **fixed**. New gap 39 (minor) |
| T4 | Regression sweep, diff, cleanup | PASS: sweep clean, diff clean |

## Gap 34: fixed

**Setup:** A1 (turn 1 of 2) at 1440. The lines:
- Malt 360 lb from **M2** (76%, 6 °L; the recipe expects M1, 81.5%, 2 °L).
- Hop A 1 lb from **HA2** (15%; the recipe expects HA1, 12%).
- Hop B 1.5 lb from HB1, and Whirlfloc 16.
- Readings: boil start 17:00, preboil gravity 8.5 °P, end-of-boil 9.0 °P.

I read the turn screen, the turn API and the Brew Log at each step: s0 at Start, s1 after the malt, s2 after Hop A and the readings, s3 with everything checked, and s4 right after Finish.

| Figure | Start (s0) | Malt from M2 (s1) | + Hop A from HA2, readings (s2) | All checked, open (s3) | Finished (s4) |
|---|---|---|---|---|---|
| Current turn OG | → 9.8 °P on recipe | → 9.2 °P, 0.6 under | → 8.8 °P, 1 under (from the end-of-boil reading) | → 8.8 | → 8.8 |
| Current turn IBU | 0 added · → 22 | → 22.6 | 14.8 added · → 25.4 | 26.7 added · → 26.7 | 26.7 · → 26.7 |
| Current turn SRM | → 3.1 | **→ 6.6** (recheck 5: 3.3 here) | → 6.6 | → 6.6 | → 6.6 |
| Current turn ABV | → — | → — | → — | → — | → — |
| Hop A line | – | – | 46.7 min to flame out · 14.8 IBU (plan 11.8) | same | same |
| Hop B line | – | – | – | 45.9 min · 11.8 IBU (plan 10.3) | same |
| Reading targets | preboil 9.3, end-of-boil 10.0, OG 9.8 °P | same | same | same | same |
| Sugar offer | – | – | "Expected OG 8.8 °P is 1 °P under the target 9.8 °P. Add sugar to the kettle?" (24 lb) | same | not shown (finished turn) |
| Brew Log header | 9.8 • 11.8; 22.0 calc; Color 3.1 | 9.2 • 11.1; 22.6 calc; 6.6 | 9.2 • 11.1; 14.8 actual · 25.6 calc; 6.6 | 9.2 • 11.1; 26.7 actual · 25.6 calc; 6.6 | **identical text to s3** |
| Recipe expected | 9.8 °P / — / 22 / 3.1 | same | same | same | same |

- **Finish changes no number on these:** I compared s3 with s4. The Targets block, both hop lines with their "(plan …)", every reading target and the API `targets` object are identical. The Brew Log text is identical too (diffed).
- **The two screens agree:**
  - SRM: 6.6 on both.
  - IBU actual: 26.7 on both. The turn's "→ projected" before the last hop (25.4) is actual-so-far plus Calc for the unchecked line (14.83 + 10.53). The Brew Log's 25.6 is Calc for every line.
  - OG: before any gravity reading, the turn screen's 9.2 equals Calc OG. Once the end-of-boil reading is in, the turn screen projects from it (9.0 °P → 8.8) while the Brew Log keeps the Calc (9.2). That is the "recorded → projected" design, so I don't count it as a gap.
- **The sugar offer** targets the recipe's Calc OG (9.8), open, as recheck 5 noted. It is gone once the turn is finished.
- **But see gap 38:** the pitch need still moves at Finish.

**Gap 35's rule as pinned (E1):**
- An unsaved lot pick (Change lot or split lots… → HA2 → Done) sent no request. The Brew Log stayed at "HA1 · 12.0% … 11.8", header 22.0 calc.
- A saved **Change amount or time…** with lot HA2 (This turn) sent `PATCH … {"preferred_lot_id":24940}`. With the line still unchecked, Calc then read "HA2 · 15.0% … 14.7" and the header 25.0 calc. That matches the rule.

## Gap 37: fixed

| Check | Result |
|---|---|
| B (1 turn) → Finish → header "Brew day not checked off · Check off" → checked off | Turn menu shows only **HISTORY** for breweryMgr and brewer1 at 1440, both at 360 px, and breweryDevice at 800 px |
| C (2 turns) → Finish turn 2 → "Check off Brew day?" → CHECK OFF NOW | Turn menu shows only **HISTORY** on C1 and C2 for breweryMgr, brewer1 and breweryDevice, and for breweryMgr at 360 px |
| API `undo_start` as breweryMgr | **422** "Brew day is checked off, so turn 1's start can't be undone. Mark Brew day not done on Brewery → Production first." (B1, C1). The same with "turn 2's" on C2 |
| API `undo_start` as brewer1 (who brewed B1) | 403 "Only the person brewing this turn or a Brewery manager can undo its start." On a finished turn it is the manager's, as in recheck 5 |
| **Mark not done, Production** (B: the Brew day step → MARK NOT DONE) | `POST /steps/464410/uncomplete` 200, "#47 is brewing again". Status brewing. UNDO START is back for the manager (not for brewer1). The UI Undo start returned 200, and B was planned again (P1, number freed) |
| **Mark not done, Brewery task list** (Home → Tasks → the "#45 · Brew day" task → menu → Mark not done) | `POST /steps/464423/uncomplete` 200, "#45 is brewing again". Status brewing. UNDO START is offered on C2, the latest turn, and returned 200 in the UI |
| Undo start before the check-off (D: Finish → NOT NOW → breweryMgr UNDO START) | 200; "planned again and its batch number is freed" |
| The kept exception (D: Production → Brew day → CHECK OFF with no turn → "No brew record for this batch. Check off anyway?" → CHECK OFF; then Start turn 1) | Brew day stays checked (`brew_day_step.checked` true). brewer1's menu still offers UNDO START. Undo returned 200 "Undid the start; No brew record marks restored", and the turn reads "No brew record" again |

## New gaps (38 on)

### Gap 38: must-fix (T2). The batch's yeast need ignores an open turn's grist lot and moves at Finish
- **Path:** a 2-turn batch → turn 1 → Mash → ⋮ Malt → Change lot or split lots… → M2 (76%; the recipe expects 81.5%) → Check. Read Post Boil → PITCH "To pitch: Selection needed: Needs … billion cells", or the batch page's Yeast. Then Finish turn and read them again.
- **Expected:** "the turn screen's Current turn figures use the lots drawn on checked lines whether the turn is open or finished … Finish changes no number."
- **Observed:**
  - Before any draw, and while open with Malt 360 lb from M2: "Needs **16,774** billion cells" on the turn screen and the batch page. The API `yeast.need.needed` is 16,773.8 (batch volume 14.6 bbl).
  - Right after Finish, with nothing new recorded: "Needs **16,228** billion cells" on both, API 16,227.7. It is still 16,228 after a reload.
  - 16,228 / 16,774 = 0.9674 = (9.15 / 9.79 + 1) / 2. So turn 1's gravity counts at the recipe OG (9.79) while the turn is open, and at the drawn-lot Calc OG (9.15) once it is finished; turn 2 stays at the recipe's.
  - The rest of the turn screen already uses 9.15 while open.
- **Repro:** A1 (results/x_snap_A1_s3.txt vs x_snap_A1_s4.txt, the PITCH line), then from scratch on C1 with scripts/x_need.js. C1 read 16,774 at not started, 16,774 open after the M2 draw (with `targets.expected_og` already 9.15), and 16,228 finished.
- **Size:** must-fix by the brief's rule (a figure that changes at Finish with no new data, the gap-34 pattern). The pitch weight and count follow the cells, so I'd expect them to move too. I didn't plan a source to check, because this recipe's yeast has no brink.

### Gap 39: minor (T3). After Undo start frees a batch number, the Brewery task list keeps the old label
- **Path:** a started batch, e.g. #46 → Turn menu → UNDO START → "Turn 1's start is undone. The batch is planned again." Then Home → Tasks.
- **Expected:** the task reads the batch's label now (P2), like Production and the batch page.
- **Observed:**
  - E: the API and Production read "P2 · 7 bbl, planned". Tasks reads "No tank · [TEST-TEMP] QA72x Brand **#46** · Brew day | Planned batch" for both breweryMgr and brewer1.
  - It is still #46 after 45 s more and a fresh load.
  - First seen on B (#47 on Tasks, P1 in the API) and D (P1 on Tasks, P2 in the API). Those caught up only after another batch's Brew day step was checked off.
- **Why it matters:** the next batch started gets the freed number, so for a while two tasks can read the same "#46".
- **Repro:** B and D, then from scratch on E.

## T4 regression sweep (no change unless noted)

- **Brew Log redesign (A1, finished):**
  - Header: "Calc OG & Effective OG (°P) 9.2 • 11.1 on 10.8 brand target", "IBU Modified Tinseth 26.7 actual · 25.6 calc on 40.0 brand target", "Calc Color (SRM) 6.6 on 5.0 brand target".
  - Hops: Calc / Act, "HA2 · 15.0% ¦ Hop A T90 ¦ ✓ 1.0 ¦ 60 min ¦ 15.1 ¦ 14.8", Totals 2.5 / 25.6 / 26.7. ✓ on the drawn grist, hops and Whirlfloc.
  - When: "Ferm • day 5" and "Kettle". Steps: Temp / pH split rows and no addition rows. Kettle fill: bbl, G-grav, G-pH, K-grav, K-pH.
  - "Fits one Letter page (rows 23 px)".
  - At 360 px (brewer2, E1): page scrollWidth 360, and the sheet scrolls in its own 312 px box.
- **Gap 9 (A2, device code 1 + brewer2 phone):**
  - A focused Strike pH while the device checks Malt: seen in **7.7 s**.
  - A held "Saving…" on First gravity while the device sets Mash temp 153: **5.9 s**.
  - A "Not saved: Network Error · RETRY" on Preboil gravity while the device sets Mash temp 154: **4.3 s**.
  - The typed text, focus, the Saving line and the Not saved line were kept each time. Afterwards Saving became "Riley Wort · Saved" and Retry saved.
- **Gap 20:** device app bar in portrait: "Open navigation" 48×48, SIGN OUT 73×48. Sign out was never pressed.
- **Gaps 21–23 (E1):** Malt 360 → 1,250, This turn. History logs "Changed Rahr … Malt: 360 → 1,250 lb (this turn)", the field reads 1250, and Check posted 1250 (1,250 from M1).
- **Gap 24 (E1):** after a split Hop A check (HA1 0.3 + HA2 0.7), "Make a draft with the bittering hop at 2 lb (now 1 lb)?" → YES. It made Draft 10885: Hop A 2 lb, `preferred_lot` HA2, bittering "within". The Turn log reads "Bittering default: made Draft 1 (… 2 lb, was 1 lb)" and the line "Draft 1 made · Open".
- **Gaps 25 and 28 (E1, finished, EDIT):** Correct opens on "Same lots, scaled" with "Draws HA1 0.3 lb + HA2 0.7 lb: the same split, scaled.". Switching to HA2 and back restores it, and typing 1.1 shows 0.33 + 0.77. Save sent `{"amount":"1.1"}` only and stored HA1 0.33 + HA2 0.77.
- **Gap 26 (E1):** Whirlfloc 16 → 18 (the stale run), then the check drew 18 from WF1 once.
- **Gap 29:** Recipe expected never moved (T2). **Gap 32:** the Brew Log is identical open and finished (T2).
- **Gap 31 (Change on A2's Hop B, cancelled):** a tap lists 37. Typing "QA72x" key by key gives 2. Select-all + "Casc" gives 2. Select-all + Backspace gives 37. "zzqq" gives "No options".
- **Gaps 27 and 33** (salts) were not retested: this pass's recipe has no salt lines.
- **Undo start (gap 13), A turn 2:**
  - (a) brewer1 started → brewer1 undid it (200).
  - (b) brewer1 started → breweryMgr undid it (200).
  - (c) brewer1 started → brewer2 at 360 px sees only HISTORY; the API gives 403 "Only Jake Brewer, who is brewing this turn, or a Brewery manager can undo its start."
  - (d) the device started it with code 1 → brewer1 sees only HISTORY and gets 403 naming "[TEST-TEMP] QA Brew Staff". The device with code 2 gets that sentence on screen. A2 then had readings, so I ran the code-1 undo on B instead: the device started it with code 1 and undid it with code 1 (200, "The batch is planned again").
- **7092 swap (E1):** Hop B → Change… → Hop A (This turn) → Check.
  - History reads "Changed … Hop B …: now … Hop A (this turn)" and "Checked … Hop A: 1.5 lb (1.5 from … HA1)".
  - HA1 went 40 → 38.5; HB1 was unchanged.
- **Stale sentence (E1 Whirlfloc):** brewer1 saved 18 first. brewer2's 19 got 409 and "Jake Brewer changed this line at 18:03. It shows what it is now." Stored 18.
- **Slow network (E1):**
  - A Whirlfloc check delayed 5 s refused the second tap ("Saving…") and made one POST. WF1 went 1,184 → 1,166 (−18 once).
  - An offline Knockout pH gave "Not saved: Network Error · RETRY". Retry, tapped twice, left one history entry ("Knockout pH: 5.05").
- **360 px and phone Back (brewer2, A2):**
  - The batch page and the turn screen with every stage open have no sideways scroll (scrollWidth 360).
  - Phone Back closes the turn menu sheet, History (296 × 716), the line dialog (296 × 479) and Planned source, and keeps the URL. No page errors.

## Notes, not gaps

- **The brewer who brewed a finished turn can't undo it** (403, "Only the person brewing this turn…"). Only a manager can. This is as in recheck 5, so the gap-37 sentence is only ever seen by managers.
- **The Brew Log's End-of-boil row has no target**, while the turn screen shows "10.0 °P". Same in recheck 5.
- **The sugar offer lists seeded sugars too.** I didn't take one.
- **Undo start is refused on a turn with readings** ("Turn 1 has readings, so its start can't be undone. Clear them first."). So A and E are left; see cleanup.

## Baseline diff (T1 → T4)

- **Brewery settings:** all 34 keys identical. I never wrote them.
- **Bells and °P/SG:** all 12 personas identical (`turn_alarm` off for persons, alarm_wake for both devices; `board_settings` `{}`). I toggled no bell or person unit.
- **12 seeded batches:** pages and list rows identical, ignoring the shared `recipe.turn_options` list, which now includes my recipe (as in rechecks 4 and 5). The P labels were renumbered while my batches were planned. Deleting B, C and D put back Altruism P1 and Enos P2.
- **Brinks:** YB1–YB4 identical. I made no brink record.
- **49 seeded lots:** on_hand, status and lock_version identical. All 8 of my lots are back to their starting amounts.
- **Seeded rows used read only:** the [SEED] Sample Bramble IPA 1.0 version was copied, nothing else.

## Ids made, and cleanup

| Id | What | End state |
|---|---|---|
| 18786, 18787 | hop varieties "[TEST-TEMP] QA72x Hop A", "… Hop B" (UI) | left |
| 18788–18791 | ingredients Malt, Dextrose, Whirlfloc, yeast "QA72x Ale" (API) | left |
| 30994–30999 | products: Hop A T90, Hop B T90, Malt (81.5%, 2 °L), Dextrose (91.3%), Whirlfloc, QA72x-D bricks (API) | left |
| 24939 HA1 12%, 24940 HA2 15%, 24941 HB1 8%, 24942 M1, 24943 M2 (76%, 6 °L), 24944 DX1, 24945 WF1, 24946 YD1 | lots (API) | left; all back to their starting amounts |
| 29264 | brand "[TEST-TEMP] QA72x Brand", ABV 5.5, IBU 40, SRM 5, Effective OG 10.8 (UI) | left (a brand with a recipe can't be deleted) |
| 9430 / 10884 | recipe "[TEST-TEMP] QA72x Recipe", a copy of [SEED] Sample Bramble IPA 1.0 (UI). Lines by API, published 1.0 (UI) | left |
| 10885 "Draft 1" | draft made by the bittering Yes on E1 | left (its name doesn't start with [TEST-TEMP]; it sits under my recipe) |
| 35395 A #44 | batch, 2 turns (UI Plan batch) | left: turn 1 finished, turn 2 in progress (device, code 1), all checks un-checked. Undo start refused (422, readings) |
| 35399 E #48 | batch, 1 turn | left: turn 1 finished, Brew day not checked off, checks un-checked. Undo start refused (readings) |
| 35396 B, 35397 C, 35398 D | batches | **deleted** by exact id (200, GET 404). C1 un-checked → Undo start (200). D: Mark Brew day not done (planned, P3) |
| 8405, 8406 | users "[TEST-TEMP] QA Brew Staff" and "… Staff 2" (UI) | **deactivated** by exact id after reading them back (active false) |

10 checks were un-checked in cleanup by exact check id (200 each), after reading back that each line and every lot drawn is `[TEST-TEMP]`. Readings, the Turn log and History lines stay with batches A and E.

## UI against API

- **UI:**
  - hop varieties, users and codes, the brand, the recipe copy, publish, Plan batch ×5;
  - all turn-screen work: Start (desktop and device), lot picks and splits, Change (amounts, lots, the hop swap), checks, Finish, Check off now / Not now, the header's Check off, EDIT and Correct, the bittering Yes, readings;
  - Turn menus and UNDO START;
  - Mark not done on Production and on the Tasks list, and the No brew record check-off on Production;
  - the gap 9, stale-sentence, slow-network, 360 px and phone Back runs;
  - the Brew Logs, the Tasks list;
  - deactivating users.
- **API only:**
  - ingredients, products and lots;
  - recipe line swaps and deletes;
  - the Undo start refusals (gap 37, case c, case d for brewer1) and the cleanup Undo starts;
  - the 10 un-checks and the batch deletes;
  - all reading back (turn `targets`, `hops`, `yeast.need`, lines, history, lots, drafts, labels).

## Could not test, or only by instrument

- **Gaps 27 and 33** (salts): no salt lines in this pass's recipe.
- **Gap 38's effect on a planned source's weight/count:** not checked; no brink or lot was planned.
- No sound, vibration or wake-lock checks this pass (not in BRIEF7). The on-screen keyboard and long-press are simulated (focus and taps only).

## Process notes

- **Scripts:**
  - New scripts: x_setup.js, x_snap.js, x_need.js, x_notdone.js, x_board.js.
  - Edited with the Edit tool, QA72w → QA72x and the new ids: qa.js, w_recipe_new.js, w_plan_batch.js, w_publish.js, delbatch.js, cleanup_checks.js, u_turn.js, u_sweep.js, v_hopfield.js. r12a.js got a `PHONE=1` view.
- **Rule slips, owned:**
  - My first gap-13 command used `$R` as a command in zsh, which doesn't split it, so none of those runs happened. I redid them with a shell function. Nothing was written by the failed line.
  - I once ran `node scripts/r12a.js` directly instead of through run.js. It only defines a module, so it did nothing.
  - I used `sleep 45` once, to see whether the gap-39 label catches up. That's wall time, not the app's clock.
  - I removed no file and used no sed or heredoc to write a file.
- **Where things are:**
  - baselines: results/baseline_x1*.json and baseline_x4*.json;
  - ids: results/ids_x1.md, ids_x1.json;
  - T2 snapshots: results/x_snap_A1_s0…s4.txt and x_A1_s3.out / x_A1_s4.out;
  - Brew Log reads: results/w_bl_E1_g35a.txt and g35b.txt.
