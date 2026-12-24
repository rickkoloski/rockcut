# D72 turn screen redesign: local QA recheck 7

- **Date:** 2026-12-23, about 19:58 to 20:30 America/Denver, against http://localhost:5174. No `*.fly.dev` host was touched. Local was reseeded and `auth/` re-minted before this pass.
- **Brief:** BRIEF8.md (T1–T4, N = 4) under the rules of BRIEF.md. Recheck 6: results/d72_qa_recheck6_report.md. Gaps 30, 35 and 36 were not retested as gaps.
- **Verdict:** **pass.**
  - Gap 38 is **fixed**.
  - Gap 39 is **fixed**.
  - The sweep is clean and the baseline diff is clean.
  - No new gaps (none numbered from 40).

## Personas used

| Persona | Used for |
|---|---|
| owner | T1 and T4 baselines (read only) |
| breweryMgr | hop varieties, staff users and codes, the YB1 record, its count, dump and Mark clean (UI); products and lots (API); Undo start in case (b) and in cleanup (UI); gap 37's menu and API refusal; Mark Brew day not done on Production (UI); T3 Tasks reads; deactivating users (UI) |
| brewer1 | brand, recipe copy, publish, Plan batch ×5 (UI); recipe lines (API); planned source picks; every desktop turn step in T2–T4; Start and Undo start in T3 (UI); the 7092 swap |
| brewer2 | phone 360×780: gap 9, Undo start case (c), 360 px and phone Back |
| breweryDevice | tablet 800×1154: T3 Start and Undo start with code 1; Tasks reads; Undo start case (d) with codes 1 and 2; gap 9 checks (code 1) |
| all 12 personas | `/api/me` read in both baselines |

I read staff codes from results/code1.txt and code2.txt straight into the code field. They were never printed, logged or put in a screenshot, and every request log masks `code`. I read no token, cookie or password. No Playwright trace was recorded.

## Summary

| T | Recheck | Result |
|---|---|---|
| T1 | Setup and baseline | PASS |
| T2 | Gap 38 | PASS: **fixed** |
| T3 | Gap 39 | PASS: **fixed** |
| T4 | Regression sweep, diff, cleanup | PASS: sweep clean, diff clean |

## Gap 38: fixed

**Setup:**
- Batch A (#44): 14.6 bbl, 2 turns × 7 bbl, recipe OG 9.79 °P.
- Turn 1 draws Malt 360 lb from **M2** (76%, 6 °L). The recipe expects M1 (81.5%, 2 °L).
- Each step was read on the turn screen at 1440 (header "To pitch", Post Boil's Pitch line and form), the batch page's Yeast section, the turn API (`yeast.need`, `planned_source`, `targets.expected_og`) and the Brew Log Pitch row. All saved in results/y_need_A1.txt and y_need_A2.txt.

| Step | Need (all screens and API) | Planned YB1 (1,000 M/mL) | Planned YL1 (pitchables, 7 bbl each) | `expected_og` |
|---|---|---|---|---|
| Planned, not started (s0) | 16,774 billion | 39.0 lb everywhere | – | 9.79 |
| Started, nothing checked (s1) | 16,774 | 39.0 lb | – | 9.79 |
| Malt checked from M2 (s2) | **16,228** | **37.5 lb** | – | 9.15 |
| Everything checked, open (s3) | 16,228 | 37.5 lb | – | 9.15 |
| Planned source → YL1, still open (s3b) | 16,228 | – | 3 pitchables everywhere | 9.15 |
| **Right after Finish** (s4) | **16,228** | – | 3 pitchables | 9.15 |
| Planned source → YB1, finished (s4b) | 16,228 | 37.5 lb | – | 9.15 |
| Turn 2, not started | 16,228 | 37.5 lb | – | 9.79 (its own) |

- **The rule holds.** Turn 1 counts at the drawn-lot Calc OG and turn 2 at the recipe's: 16,773.85 × (9.153 / 9.7905 + 1) / 2 = 16,227.7. The Brew Log shows Calc OG 9.2 for turn 1.
- **Open and finished agree.** In recheck 6, the open turn read 16,774 and only Finish moved it to 16,228. Now the number moves at the check and never again.
- **Pitch weight:** 16,227.7 billion ÷ 1,000 M/mL = 16.23 L = 4.287 gal × 8.8 lb/gal = 37.7 lb. That is 37.5 rounded to 0.5 lb, as spec §7 says (39.0 before the draw). The same figure shows on:
  - the header, Post Boil, the batch page and the API `planned_source.lb`;
  - the Production Gantt batch dialog ("37.5 lb from YB1 · 1,000 M/mL counted 12/23");
  - the Brew Log Pitch row ("37.5 lb from YB1").
- **Pitchables:** "3 pitchables from QA72y-L lot [TEST-TEMP] QA72y YL1" on all the same places, open and finished. That is 14.6 bbl ÷ 7 bbl rounded up, so it doesn't depend on gravity.
- Finish changed no yeast figure.

## Gap 39: fixed

**Setup:** five QA72y batches. A was #44 (started); B–E were planned P1–P4. Each had Brew day, PDH and FDH tasks on the Brewery board, 15 in all.

**How I read it:** results from scripts/y_labels.js, each time **right away** and again **after a reload**, with no other write in between:
- Home → Tasks (tapped);
- the board API's tasks, each mapped to its own batch by `production.batch_id`;
- every production-linked task on the board, 60 including the seeded batches' tasks, against `/api/batches` labels;
- the Production bars.

| Action | Labels after (API) | Tasks: brewer1 | Tasks: breweryMgr | Tasks: breweryDevice (800 px) |
|---|---|---|---|---|
| brewer1 **Start** C (UI) | C #45; D P2; E P3 | 15/15 and 60/60 match, UI = API, now and after reload | same | same |
| brewer1 **Undo start** C (UI) | C P2; D P3; E P4 | same | same | same |
| device, code 1, **Start** D ("Brewing: [TEST-TEMP] QA Brew Staff on Brewhouse tablet") | D #45; E P3 | same | same | same |
| device, code 1, **Undo start** D | D P3; E P4 | same | same | same |
| (cleanup) breweryMgr Undo start on B1 and A1, brewer1 on C1 | A P1, B P2, C P3, D P4, E #46 | – | 15/15, 60/60 | – |

The freed #45 never shows on two tasks. The Production bars matched each time.

## T4 regression sweep (no change unless noted)

- **Gap 32 (B1):** the Brew Log text is identical open (all lines checked) and finished. I diffed results/x_snap_B1_y_open.txt against x_snap_B1_y_fin.txt.
- **Gap 34 (B1):** the Targets block and the API `targets` are identical open and finished: Current turn → 9.2 °P, 0.6 under; 22.6 IBU added; SRM 6.6.
- **Gap 37 (B, 1 turn):** I ran Finish → "Check off Brew day?" → CHECK OFF NOW.
  - breweryMgr's Turn menu then shows only HISTORY.
  - The API `undo_start` gives 422: "Brew day is checked off, so turn 1's start can't be undone. Mark Brew day not done on Brewery → Production first."
- **Brew Log redesign (quick look, B1):**
  - Header: "Calc OG & Effective OG (°P) 9.2 • 11.1 on 10.8 brand target", "22.6 actual · 22.6 calc on 40.0", "Calc Color (SRM) 6.6 on 5.0".
  - Calc / Act hop columns, and Totals 2.5 / 22.6 / 22.6.
  - When reads "Ferm • day 5" and "Kettle". Steps have Temp / pH rows. Kettle fill: bbl, G-grav, G-pH, K-grav, K-pH.
  - "Fits one Letter page (rows 23 px)".
- **Gap 9 (E1; device with code 1, brewer2 on the phone):**
  - A focused Strike temp ("15" typed) while the device checks Malt: seen in **8.6 s**, with the text and focus kept.
  - A held "Saving…" on First gravity while the device checks Hop A: seen in **9.8 s**, with the Saving line kept. It then read "Riley Wort · Saved".
  - A "Not saved: Network Error · RETRY" on Strike pH while the device checks Hop B: seen in **7.8 s**, with the line kept. Retry then saved.
  - Stored: 158 °F, 14.1 °P (1.0573 SG) and 5.2, all by Riley Wort. No page errors.
- **Undo start (gap 13), A turn 2:**
  - (a) brewer1 started → brewer1 undid it (200).
  - (b) brewer1 started → breweryMgr undid it (200).
  - (c) brewer1 started → brewer2 at 360 px sees only HISTORY; the API gives 403 "Only Jake Brewer, who is brewing this turn, or a Brewery manager can undo its start."
  - (d) the device started it with code 1 → brewer1 sees only HISTORY and gets 403 naming "[TEST-TEMP] QA Brew Staff". The device with code 2 gets 403, with the sentence on screen. The device with code 1 gets 200, "Turn 2's start is undone."
- **7092 swap (C1):** Hop B → Change amount or time… → Hop A (This turn) → Save.
  - History reads "Changed … Hop B …: now … Hop A (this turn)".
  - Check sent one POST and drew 1.5 lb from HA1 (37 → 35.5). HB1 stayed at 55.5.
  - A second Save with nothing changed wrote nothing (7097).
- **360 px and phone Back (brewer2, C1):**
  - The batch page and the turn screen with every stage open have no sideways scroll (scrollWidth 360).
  - Phone Back closes the turn menu sheet, History (296 × 542), the line dialog (296 × 345) and Planned source, and keeps the URL. No page errors.

## Notes, not gaps

- **"also here" lags a few seconds** after another session closes. For example, "also here: Jake Brewer" still showed on breweryMgr's screen just after brewer1's browser had closed. It's presence timing, not a stale write.
- **Undo start is refused on a turn with readings,** as before. So E (#46) is left (see cleanup).

## Baseline diff (T1 → T4)

- **Brewery settings:** all 34 keys identical. I never wrote them.
- **Bells and °P/SG:** all 12 personas identical (`turn_alarm` off for persons, alarm_wake for both devices; `board_settings` `{}`). I toggled no bell or person unit.
- **12 seeded batches:** pages and list rows identical, ignoring only the shared `recipe.turn_options` list, which now includes my recipe (as in rechecks 4–6; scripts/y_diff2.js). Altruism P1 and Enos P2 are back after my planned batches were deleted.
- **Brinks:** YB1–YB4 identical. YB1 is empty and clean, with `has_history` true, as at baseline.
- **49 seeded lots:** on_hand, status and lock_version identical. All 9 of my lots are back to their starting amounts.
- **Seeded rows used read only:** the [SEED] Sample Bramble IPA 1.0 version (11234) was copied, nothing else. YB1 was the brink with no current record.

## Ids made, and cleanup

| Id | What | End state |
|---|---|---|
| 19023, 19024 | hop varieties "[TEST-TEMP] QA72y Hop A", "… Hop B" (UI) | left |
| 19025–19028 | ingredients Malt, Dextrose, Whirlfloc, yeast "QA72y Ale" (API) | left |
| 31415–31421 | products: Hop A T90, Hop B T90, Malt (81.5%, 2 °L), Dextrose (91.3%), Whirlfloc, QA72y-D bricks, QA72y-L pitchables 7 bbl (API) | left |
| 25345 HA1 12%, 25346 HA2 15%, 25347 HB1 8%, 25348 M1, 25349 M2 (76%, 6 °L), 25350 DX1, 25351 WF1, 25352 YD1, 25353 YL1 | lots (API) | left; all back to their starting amounts |
| YB1 harvest 5154, count 1488 | 40 lb QA72y-D starter, 1,000 M/mL at 90% (UI) | **dumped** and **marked clean** (UI, after reading back harvest 5154). Board tasks 529862 "Count YB1" and 529863 "Clean YB1" came from it; both are done |
| 29529 | brand "[TEST-TEMP] QA72y Brand", ABV 5.5, IBU 40, SRM 5, Effective OG 10.8 (UI) | left (a brand with a recipe can't be deleted) |
| 9738 / 11238 | recipe "[TEST-TEMP] QA72y Recipe", a copy of [SEED] Sample Bramble IPA 1.0 (UI). Lines by API, published 1.0 (UI) | left |
| 35678 E #46 | batch, 1 turn | left: turn 1 in progress (device, code 1), all checks un-checked. Undo start refused (readings: Strike temp, First gravity, Strike pH) |
| 35674 A, 35675 B, 35676 C, 35677 D | batches | **deleted** by exact id (200, GET 404). B: Mark Brew day not done (Production, UI) → Undo start. A1, B1 and C1 un-checked → Undo start (UI) |
| 8447, 8448 | users "[TEST-TEMP] QA Brew Staff" and "… Staff 2" (UI) | **deactivated** by exact id after reading them back (active false) |

12 checks were un-checked in cleanup by exact check id (200 each), after reading back that each line and every lot drawn is `[TEST-TEMP]`. Readings, the Turn log and History lines stay with batch E.

## UI against API

- **UI:**
  - hop varieties, users and codes, the brand, the recipe copy, publish, Plan batch ×5;
  - the YB1 record, its count, dump and Mark clean;
  - planned source picks (Pick / Change, Other strains…);
  - all turn-screen work: Start (desktop and device), the M2 lot pick, checks, Finish, Check off now, the Hop B → Hop A Change;
  - Turn menus and UNDO START (all of T3 and the gap-13 cases), and Mark not done on Production;
  - the gap 9, 360 px and phone Back runs;
  - the Tasks list, the Production bars and the Gantt batch dialog, the Brew Logs;
  - deactivating users.
- **API only:**
  - ingredients, products and lots;
  - recipe line swaps and deletes;
  - the Undo start refusals (gap 37, cases c and d for brewer1);
  - the 12 un-checks and the batch deletes;
  - all reading back (turn `yeast`, `targets`, lines, history, readings, lots, board tasks, labels).

## Could not test, or only by instrument

- No sound, vibration or wake-lock checks this pass (not in BRIEF8). The on-screen keyboard and long-press are simulated (focus and taps only).
- Gaps 27 and 33 (salts) were not in this sweep, and this recipe has no salt lines.

## Process notes

- **Scripts:**
  - New: y_setup.js, y_lines.js, y_need.js, y_plan.js, y_gantt.js, y_labels.js, y_gap9.js (from r8c.js), y_diff2.js.
  - Edited with the Edit tool, QA72x → QA72y and the new ids: qa.js, w_recipe_new.js, w_plan_batch.js, w_publish.js, delbatch.js, cleanup_checks.js, u_turn.js, x_board.js, x_notdone.js, v_hopfield.js, brink_add.js (QA72t → QA72y), and brink_empty.js (now checks harvest 5154 and QA72y-D).
- **Rule slips, owned:**
  - Once I ran a read with a stray `cat > /dev/null <<'X'` heredoc. It wrote no file.
  - About eight times I ran a short read-only `node -e` snippet instead of a script file. One read recipe draft lines through lib.js; the rest summarised API reads I had saved in the scratchpad (batches, turn lines, readings, board tasks, lots). None wrote anything.
  - Once zsh didn't split `$a`, so that y_labels run failed to open a persona. Nothing ran and nothing was written.
  - I removed no file and used no sed to write a file. I used sed and grep only to read.
- **Where things are:**
  - baselines: results/baseline_y1*.json and baseline_y4*.json;
  - ids: results/ids_y1.md, ids_y1.json;
  - T2 reads: results/y_need_A1.txt, y_need_A2.txt;
  - T4 snapshots: results/x_snap_A1_y_s4.txt, x_snap_B1_y_open.txt, x_snap_B1_y_fin.txt.
