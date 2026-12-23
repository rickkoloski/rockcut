# D72 turn screen redesign: independent local QA report

- **Date:** 2026-12-22 (America/Denver, about 17:30 to 19:10 local time), against http://localhost:5174. No `*.fly.dev` host was touched.
- **Brief:** BRIEF.md, Q1–Q14 (N = 14). Spec: docs/d72_turn_screen_redesign_spec.md (§1–§11, §15), with D66 §11 as the permissions base.
- **Verdict:** **fail**. Three gaps are must-fix (1, 10, 13).

## Personas used

| Persona | Used for |
|---|---|
| owner | Q1 baseline (read only) |
| breweryMgr | Q1 baseline; Q2 setup (lots, users, staff codes, YB1 record and count); Q10 Edit; Q14 Undo start check, YB1 dump and clean, deactivating users |
| brewer1 | main desktop flows: Q3, Q6–Q10, Q12, Q13, Q14 |
| brewer2 | phone (360 px): Q5; two people: Q11 |
| breweryDevice | tablet and laptop: Q4, Q7, Q8, Q10, Q11, with the two QA users' staff codes only |
| taproomDevice, bartender1, barMgr, office1 | Q4 and Q13 "can't reach" and permission checks |
| all 12 personas | `/api/me` read in the Q1 and Q14 baselines (bell settings) |

Staff codes: only those of the two QA users (7833, 7834). They were read from results/code1.txt and code2.txt into the dialog, and were never shown on screen, printed or logged (logWrites masks `code` and `staff_code`). No token, cookie or password was read or printed.

## Summary

| Q | Area | Result |
|---|---|---|
| Q1 | Baseline (read only) | PASS |
| Q2 | Own data: ingredients, lots, users, brand, recipe, batches A–D, YB1 record | PASS |
| Q3 | Desktop layout, stages, Change, Start | PARTIAL: gaps 1, 2 |
| Q4 | Tablet as breweryDevice: staff codes, Hand over, Join | PARTIAL: gap 4 |
| Q5 | Phone, 360 px | PARTIAL: gaps 5, 6 |
| Q6 | Added at and IBU | PASS (gap 3 found here) |
| Q7 | Timers, alarm, bell, wake lock | PASS (tone, vibration and wake lock by instrument only) |
| Q8 | Planned pitch source, weight, Link a source | PARTIAL: gaps 7, 8 |
| Q9 | Check off Brew day, Not now, late brew, No brew record | PASS |
| Q10 | Finished turn and Edit (brewer1, breweryMgr, device) | PASS |
| Q11 | Two people on one turn | PARTIAL: gap 9 |
| Q12 | Slow network, double tap, offline Retry, leaving asks | PASS |
| Q13 | Carry-ins 7092–7100, Who, §11 permissions | PARTIAL: gaps 10, 11, 12 |
| Q14 | Hunt, baseline diff, restore, cleanup | PARTIAL: gap 13 |

Gaps: **3 must-fix** (1, 10, 13), **6 should-fix** (3, 4, 5, 7, 9, 12), **4 minor** (2, 6, 8, 11).

## Gaps

Each gap is written as path → expected → observed → repro.

### Gap 1: must-fix (Q3). Targets "under recipe" is measured against the brand target
- **Path:** brewer1 → Brewery → Batches → A → turn 1 → Targets (desktop, and on the phone).
- **Expected:** "N under recipe" compares the projected IBU with the recipe's expected IBU (§ Targets).
- **Observed:** "5.5 under recipe" when the projected IBU (34.5) equals the recipe (34.5), and "7.9 under" with projected 32.1 against recipe 34.1. The gap is always the distance to the **brand** target of 40. The label and the row disagree, which is a calculation that differs between screens.
- **Repro:** seen on two turns with different numbers, on desktop and on the phone (Q3, Q5).

### Gap 2: minor (Q3). Stage chips say "Done" while lines and readings are left
- **Path:** any turn → Mash / Lauter stage headers.
- **Expected:** the chip says Done only when the stage's lines and readings are in.
- **Observed:** "Mash … Done" and "Lauter kettle fill 0 of 28 readings · 10 readings not recorded · Done". Also the wording "all 1 lines in".
- **Repro:** seen on A, C and D in separate sessions (Q3, Q13, Q14).

### Gap 3: should-fix (Q6). After flame out, NEXT and line countdowns keep running
- **Path:** A turn 1 → record Flame out 18:09 → Boil stage and header.
- **Expected:** after flame out, boil additions no longer count down. NEXT moves on to post-boil.
- **Observed:** NEXT and the line countdowns keep counting to boil additions ("in 35:48").
- **Repro:** seen once in the Q6 run and not separately reproduced.

### Gap 4: should-fix (Q4). Tablet controls are under 48 px
- **Path:** breweryDevice, 800×1154 touch → turn screen.
- **Expected:** touch targets of 48 px or more on the tablet layout.
- **Observed:** Back 40, bell 44, Targets 32, turn menu items 36, dialog buttons 36, inputs 40, lot link 32 (px, measured bounding boxes).
- **Repro:** this is a measurement, so it is deterministic.

### Gap 5: should-fix (Q5). Phone Back with the turn menu open leaves the turn screen
- **Path:** brewer2, 360 px → turn screen → ⋮ turn menu → browser Back.
- **Expected:** Back closes the menu dialog and the turn screen stays (Back closes dialogs, as it does for Change, lot picker, History and Link a source).
- **Observed:** Back navigates to the batch page.
- **Repro:** reproduced twice.

### Gap 6: minor (Q5). After Back → Stay, the address bar shows the batch page URL
- **Path:** phone → type a reading so it isn't saved → Back → "Not saved … STAY".
- **Expected:** the turn screen stays at its own URL.
- **Observed:** the value is kept (5.2), but the URL stays /batches/32624. A reload would leave the turn. The "Not saved: Network Error" wording was also noted.
- **Repro:** seen once in Q5 and not separately reproduced. On desktop (Q12, Q14) Stay kept the turn URL.

### Gap 7: should-fix (Q8). The Pitch form doesn't open on a planned lot picked from "Other strains"
- **Path:** batch page or Post Boil → planned source → Other strains… → a lot (YL1) → Pitch.
- **Expected:** the Pitch form opens on the planned source, as it does for the recipe strain's lot (YD1 is preselected).
- **Observed:** with an Other-strains lot planned, the Pitch form doesn't preselect it.
- **Repro:** seen once in Q8 and not separately reproduced.

### Gap 8: minor (Q8). "9095 billion" without a thousands comma
- **Path:** a planned brink with a count → pitch line.
- **Expected:** "9,095 billion", matching the grouped numbers next to it.
- **Observed:** "9095 billion".
- **Repro:** seen once in Q8.

### Gap 9: should-fix (Q11). While a reading field has focus, the screen applies no live refresh
- **Path:** breweryDevice (code 1) and brewer2 (phone) on D turn 1. brewer2 focuses Strike temp and types part of a value. The device checks a line.
- **Expected:** §9 and L11 protect only the field being typed in. §15: "within 15 s the phone shows it checked without a reload; brewer2's half-typed reading isn't overwritten."
- **Observed:** the phone keeps polling (3 GETs) but shows **no** update for more than 40 s while the field has focus. The check appears about 1 s after the field loses focus. Without a focused field it appeared in 7 s. The half-typed value is kept, which is correct.
- **Repro:** reproduced in two separate runs (q11a, q11c).

### Gap 10: must-fix (Q13). The bittering prompt's weight counts the turn's one-off swap
- **Path:** D turn 1: Hop B (10 min) changed to Hop A for this turn only (7092), then Hop A 60-minute lot changed HA1 (12%) → HA2 (15%) → prompt under the line → Yes.
- **Expected:** D66 decision 20: the recipe's bittering default changes "to match the brand IBU". The same recipe and the same lot change should give the same weight.
- **Observed:** D and C suggest **0.7 lb**, and B suggests **1.2 lb** for the same recipe and lot change. The suggestion subtracts that turn's own other hops, including the one-off Hop A swap (20.2 IBU in place of 13.5). Draft 7863 keeps Hop B at 10 min, 2 lb, with bittering at 0.7 lb. Brewed as written it comes to about 33 IBU, not the brand's 40 or the recipe's 34.5. B's 1.2 lb comes to about 40.
- **Repro:** reproduced from scratch on C (swap, check, lot change): 0.7 lb again.

### Gap 11: minor (Q13). The Make a draft dialog says "scaled"
- **Path:** batch A → Recipe section ⋮ "Recipe menu" → Make a draft recipe from this batch.
- **Expected:** 7095: no scaling, and the copy should match.
- **Observed:** the dialog says "…scaled to the recipe's yield." The draft itself is unscaled and correct: malt 370, Hop B 3 lb, Whirlfloc 16 whole.
- **Repro:** the text is fixed.

### Gap 12: should-fix (Q13). 7098 isn't fixed: °P isn't shown as typed in the logs
- **Path:** D turn 1 → Post Boil → OG 14.22, then 14.2.
- **Expected:** decision 28 and L10: 14.22 stays 14.22 and 14.2 stays 14.2 in the Turn log, History, batch Log and Brew Log.
- **Observed:** the reading is stored as SG 1.05777 with `decimals: null`. All four places show "OG: 14.2 °P (1.058)" for the 14.22 entry, and the change line reads "14.2 → 14.2". The input field itself shows 14.22 after a reload.
- **Repro:** reproduced from scratch on C (Edit, OG 14.22): same result.

### Gap 13: must-fix (Q14). Undo start is offered, but the API refuses with a bare "Forbidden"
- **Path:** D turn 1 started by breweryDevice with a staff code. brewer1 → turn menu → Undo start → UNDO START.
- **Expected:** the UI offers only what the person may do (UI/API parity, D72 §11 "All through Authz with parity rows").
- **Observed:** the menu offers Undo start, but `POST …/turns/1/undo_start` returns **403**, and the screen shows only "Forbidden". breweryMgr on the same turn gets past the permission check and gets the business rule (422 "Turn 1 has readings, so its start can't be undone. Clear them first."). In Q9, brewer1 could Undo start a turn that brewer1 had started.
- **Repro:** seen three times (two UI runs and one with the network log).

## Scenarios passed (highlights)

- **Q3:** before Start, Check is disabled with the tooltip. ⋮ Change for this turn saves, is kept after a reload and is logged. Start dialog and numbering work. The Now chip moves. Open stages stay as set through live refreshes and a reload. The turn menu has History, Undo start and Turn n. No sideways scroll at 1440.
- **Q4:** device code dialog. Start "who's brewing?" stays visible when the keyboard shrinks the viewport. Hand over to code 2, and the next check is attributed to Staff 2. After 31 idle minutes, Join appears and the next write asks for a code. A landscape tablet gets the tablet layout; 1440 gets the desktop layout. taproomDevice's typed URLs all go to Home.
- **Q5:** stacked header, cards, kettle grid scrolls inside its box, page scrollWidth 360. Dialogs fit on screen and Back closes them (except the turn menu, gap 5). Not saved → Stay / Leave anyway.
- **Q6:** Added at, with correct IBU by actual minutes. Correcting the time logs "added at: 18:01 → 18:06". Future, before-start and malformed times are refused with the spec's sentences, in the UI and the API. Flame out recalculates IBU, and the IBU agrees on Targets, the batch page and the Brew Log.
- **Q7:** bell cycle off → alarm → alarm + wake lock, saved per person. Alarm one minute early with tones every 2 s and vibration. Dismiss rings once only, including after a reload. Boil done and the over-time amber. The wake lock is re-requested on visibility, and its refusal is explained. The device bell works when the held person's bell is off.
- **Q8:** Count needed, then 27.5 lb in all five places (batch page, header, Post Boil, Pitch form, Brew Log), matching my calculation. Clearing gives "Selection needed" everywhere. The device changes the planned source with a code. No-record pitch by code 1 and link by code 2 are attributed and logged. 7096: Link asks "How many (bricks)" with nothing filled in, and the record isn't replaced. The Gantt dialog is stable while sources load.
- **Q9:** Finish the last turn → "Check off Brew day?" → Check off now (A). Not now leaves "Brew day not checked off · Check off" in the header and on the batch page, and Check off from the batch page works (B). A late brew asks the "done 3 days late" move question first (C). No brew record from the Gantt → Start clears the marks, History keeps "approved by … later brewed turn 1", Undo start restores them (D).
- **Q10:** finished turn shows "Brewed …", no timers, collapsed stages and "N readings not recorded". Edit is a green contained button, pressed. ⋮ Correct… saves and logs. Edit off removes the menus. On the device each correction asks for a code. Screenshot: results/shots/q10_edit_pressed_brewer1.png.
- **Q11:** "also here" shows on both screens. The Saving… line survives refreshes. The stale reading gets "… changed this reading at 18:33. It shows what it is now." 7101: a stale Change gets "… changed this line at 18:41. It shows what it is now." An open dialog and its typed value survive refreshes in Edit on a finished turn. A finished turn with Edit off doesn't poll.
- **Q12:** a slow check hides the Check button while saving, so a second tap is impossible: one POST and stock down once (13.5 → 12.0). A slow dialog Save double-tapped gives one PATCH and stock down 0.1 once. Offline → "Not saved: Network Error · RETRY" → leaving asks → Stay → Retry saves once (one history entry).
- **Q13:** 7092 swap: Hop A on the line, in History, on the batch page and in the Brew Log. HB1 is unchanged and HA1 drops 2 lb. Six other batches' Need, flags and IBU are unchanged. 7094: Yes twice gives one draft (two more API Yes calls return `repeat: true` with the same draft), "Draft 1 made · Open" stays after a reload, and the Turn log has one line. No: "Bittering default: kept 1 lb" and the prompt stays gone after a reload. 7095 amounts are unscaled. 7097: lot-only change "Changed … lot: HA1 → HA2 (1 lb)", and a save with no change writes no line. 7099: the device has no Recipe link, Recipe menu, Edit Batch or Delete Batch. 7100: at 360 px Edit Batch → Back closes it and stays on the batch page. "Show Brew Log" is reachable at 1366. §11: see below.
- **Q14:** Back during a slow save asks, and the save completes once. Collapsing a stage while Saving completes the save. A second tab of the same person shows the change in about 9 s. The baseline diff is clean (below).

### §11 permission table: UI and API

| Action | brewer1 / brewer2 / breweryMgr | breweryDevice | bartender1 / barMgr / office1 | taproomDevice |
|---|---|---|---|---|
| See batch page and turn | ✓ UI and API | ✓ | 403 API; typed URL goes to Home | 403; Home |
| Set planned source | ✓ (Q8) | ✓ with code (UI); 422 `staff_code_required` without one | 403 | 403 |
| Check off Brew day from the turn screen | ✓ (Q9) | 422 `staff_code_required` without a code (preview call). **Not tested with a code** | 403 | 403 |
| Own alarm setting | ✓ | ✓, no code (200) | ✓ (200, same value) | 403 |
| Bittering answer | ✓ | 403 "Not available on a shared device"; no prompt on screen | 403 | 403 |
| Make a draft from a batch | ✓ | 403; no Recipe menu | n/a | n/a |

The probes could not change anything: a stale lock_version, a preview-only call, or the current alarm value written back.

## Baseline diff (Q1 → Q14)

- Brewery settings are unchanged (lock_version 1337, IBU tolerance 2, pitch rate 1.5, slurry 1 B/mL, density 8.8).
- `turn_alarm`: every person is `off` and both devices are `alarm_wake`, as at the start. brewer1 was changed in Q7 and put back to `off`.
- °P/SG isn't in `/api/me` (`gravity: {}` before and after), so there was nothing to change.
- Seeded batches: no change except `turn_options`, which now also lists our recipe "[TEST-TEMP] QA72 Recipe" (13 batches; nothing removed or changed).
- Seeded lots and brinks are unchanged. YB1 (the brink we used) is empty and clean again; `has_history` changed false → true.

## Ids made, and cleanup

| Id | What | End state |
|---|---|---|
| 16372, 16373, 16374, 16375, 16376, 16377 | ingredients (Hop A, Hop B, Malt, Dextrose, Whirlfloc, yeast "QA72 Ale") | **left**: products, lots and the recipe use them |
| 26846–26852 | products (Hop A, Hop B, Malt, Dextrose, Whirlfloc, QA72-D bricks, QA72-L pitchables) | **left** |
| 21088 HA1, 21090 HB1, 21091 M1, 21092 DX1, 21093 WF1 | lots | **left**: "A recipe prefers this lot, so it can't be deleted". All back to their starting amounts (20, 20, 3000, 200, 200) after the un-checks |
| 21089 HA2, 21094 YD1, 21095 YL1 | lots | **left** (not delete-blocked, but kept because the batches still reference them). HA2 20 lb, YD1 10, YL1 6 |
| 26630 | brand "[TEST-TEMP] QA72 Brand" | **left**: a brand with a recipe can't be deleted |
| 6770 | recipe "[TEST-TEMP] QA72 Recipe"; version 7862 (published 1.0) | **left** |
| 7863 | draft "Draft 1" on recipe 6770, made by the bittering Yes | **left**: its name doesn't start with [TEST-TEMP], so I didn't delete it under the brief's rule |
| 7864 | draft "[TEST-TEMP] QA72 draft 7095" | **deleted** (204, then GET 404) |
| 32624 A #8790622, 32625 B #8790623, 32626 C #8790625, 32627 D #8790624 | batches | **left**: every check was un-checked by id (22 checks; stock is back). Delete answers 422 "Only a planned batch can be changed that way". Finished turns offer no Undo start. D turn 1 stays in progress, held by user 7833 on the Brewhouse tablet: Undo start was refused (gap 13 for brewer1; 422 "has readings" for breweryMgr) |
| pitches 243 (B, linked to YB1 20 lb) and 244 (A turn 1, No record 20 lb) | pitch records | **left** with their batches |
| YB1 (brink id 1) record 4798, count 1302 | yeast record | **dumped**, then **marked clean**. The app made and ticked a "Clean YB1" task on the Brewery board |
| 7833, 7834 | users "[TEST-TEMP] QA Brew Staff" and "… Staff 2" | **deactivated** by exact id after reading them back (active false) |

Turn checks, readings, history and Turn log lines on A–D stay with their batches.

**Incident (no change):** while looking for the Make a draft control, a read-only hunt script clicked every batch-page button whose label matched "batch". That opened the **Edit Batch** and **Delete Batch** dialogs on A, which it closed with Escape. Nothing was saved. Afterwards A returned 200, fermenting, #8790622, with its log unchanged. A delete would have been refused anyway (A wasn't planned). The script was then limited to the "Recipe menu" button.

## Not tested, or checked only by instrument

- **By instrument only:** alarm tones (OscillatorNode.start counts), vibration (navigator.vibrate pattern) and the screen wake lock (request and release counts, plus a forced refusal). No real audio or device was used.
- **Not tested:**
  - Q14 hunts "Gantt move while a turn is open", "bell changed in another tab while ringing" and "midnight in Denver during a boil". By then no boil addition was left unchecked on our turns to make an alarm ring, and setting one up again needed a new batch.
  - Check off Brew day by the device **with** a code (all our brew days were already checked off; only the no-code refusal was checked).
  - The Owner column of §11 (owner was used read-only).
  - 24 h after Start for Added at: this can't be reached without the time being in the future.
- Reproduction: gaps 3, 6, 7 and 8 were seen once each and not reproduced from scratch before this report. That falls short of the brief. Gaps 4 and 11 are deterministic (a measurement and fixed text).

## UI against API

- **Through the UI:**
  - setup of the Hop A product and lot HA1, users and codes, brand, recipe copy and publish, batches A–D (Plan batch), and YB1 record and count;
  - all turn-screen work: Start, Change, checks, corrections, readings, Added at, Flame out, bell, alarm, Finish, Check off now / Not now, the late question, Hand over, Join, staff codes, planned source, Pitch and Link;
  - the No brew record check-off on the Gantt, Make a draft, the 7092 swap, the bittering Yes and No, Undo start;
  - Dump brink and Mark clean, and deactivating users.
- **Only through the API:**
  - the other ingredients, products and lots (HA2, Hop B, malt, dextrose, Whirlfloc, yeast);
  - recipe line amounts, through `amount_text`, because the line PATCH ignored `amount`;
  - the repeated bittering Yes (to check that a second Yes returns the first draft);
  - the §11 permission probes and the device no-code probes;
  - in cleanup: the un-checks, the delete attempt on A, and deleting draft 7864.

Screenshots are in results/shots/. The scripts are in scripts/ (q3*–q14*, cleanup_checks.js, delbatch.js, brink_empty.js).
