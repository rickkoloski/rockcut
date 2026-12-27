# D72 DEV QA report: brew turn screen redesign

- **Date:** 2026-12-24 (America/Denver), run between about 01:40 and 04:00 local.
- **Build:** `3bc56e5`. The ribbon "DEV · 3bc56e5 — fictional test data only" was on every page.
- **Hosts:** UI https://rockcut-ui-dev.fly.dev, API https://rockcut-api-dev.fly.dev. Prod and localhost were never touched.
- **Result:** **fail**. Three must-fix gaps, all against the calc rule (item 9 of the brief).
- **Status:** D1 to D10 all ran. Progress is in `results/progress.log`.

## Personas used

| Persona | Used in |
|---|---|
| `owner` | D1, D6, D9 |
| `owner2` | D9 |
| `breweryMgr` | D1, D2, D4, D8, D9, D10 |
| `brewer1` | D2, D3, D4, D6 (as the 1440 reference), D8, D9 |
| `brewer2` | D6 phone, D7, D9 |
| `splitRole`, `floater`, `office1`, `barMgr`, `bartender1` | D9 |
| `breweryDevice` | D5, D7, D8, D9 |
| `taproomDevice` | D5, D9 |

Two staff users of my own carried the codes:
- 7665 `[TEST-TEMP] DEV QA Brew Staff` (code 1)
- 7666 `[TEST-TEMP] DEV QA Brew Staff 2` (code 2)

The codes are only in `results/code1.txt` and `results/code2.txt`. They were never printed, logged or screenshotted. Every request log masks `staff_code`.

## Ids made and how they were cleaned up

| Kind | Ids | End state |
|---|---|---|
| Users | 7665, 7666 | **Deactivated** by exact id after read-back (`deactuser.js`). |
| Brand | 4329 `[TEST-TEMP] DQ Pale Brand` (target EOG 12.5; set to 13.0, 12.8 and blank in D4, then put back to 12.5) | Kept: a brand with a recipe can't be deleted. |
| Recipe | 1060 `[TEST-TEMP] DQ Pale`, published version 1273 (1.0) | **Retired**. |
| Recipe draft | 1274 `[TEST-TEMP] DQ draft` | **Discarded**. |
| Batches | A 15584 (#44, 2 turns), B 15585 (#45), C 15586 (#47), D 15587 (#46), E 15588 (#48) | Mark Brew day not done → pitches removed → every check un-checked → readings cleared → Undo start on each turn → **deleted** (204), each by exact id after read-back. |
| Ingredients | 3477, 3478, 3479, 3480, 3481, 3482, 3483 | Kept (listed). |
| Products | 5107–5114 | Kept (listed). Stock is back to the opening amounts after the un-checks. |
| Lots | 4276 DQM-A, 4277 DQM-B, 4278 DQB-1, 4279 DQB-2, 4280 DQA-1, 4281 DQW-1, 4282 DQD-1, 4283 DQY-BR1, 4284 DQY-PT1, 4285 DQG-1 | Kept (listed). |
| Brink | **YB4** (id 4): harvest/entry 1462 (record 893), count 236 | Both removed. YB4 is empty and clean, with has_history, the same as D1. |

The pitches were 21, 22, 23, 24, 25 and 26. Removing them put the stock and YB4's weight back before the YB4 entries were removed.

## Summary

| # | Scenario | Result | Gaps |
|---|---|---|---|
| D1 | Baseline | PASS | – |
| D2 | Own data | PASS | – |
| D3 | Main path, brewer1, 1440 | **FAIL** | 1, 2, 3 (must-fix), 4 |
| D4 | Brew Log | PARTIAL | 5, 6 (and the targets from gap 2) |
| D5 | Brewhouse device and staff codes | PASS | 7, 8, 9 (minor) |
| D6 | Phone and release-build extras | PASS | 10 (minor) |
| D7 | Two people, real network | PASS | 11 |
| D8 | Flow and the board (gaps 37, 39) | PASS | – |
| D9 | Permissions and carry-ins | PARTIAL | 12 |
| D10 | Own hunt, diff, cleanup | PASS | – |

**Gaps by size:** 3 must-fix, 4 should-fix, 5 minor.

## Gaps

Each gap is written as path → expected → observed → repro. "Reproduced" says how it was confirmed from scratch.

### GAP 1: must-fix (D3). A checked hop's "(plan …)" IBU uses the recipe lot, not the lot drawn
- **Path:** Batch → BREW → Boil → the bitter hop line. Pick lot DQB-2 (15 % AA; the recipe's use order would give DQB-1, 12 %), then Check.
- **Expected:** by the calc rule, the line's "(plan …)" IBU equals the Brew Log's **Calc** for that hop (the lots drawn on a checked line).
- **Observed:**
  - A turn 1: the line says "22.8 IBU (plan 17.9)" (later "18.6 … (plan 17.9)"). The Brew Log Calc is **22.4** (22.8 earlier).
  - A turn 2 (from scratch): "21.3 IBU (plan 16.8)". The Brew Log Calc is **21.4**.
  - The aroma hop says "(plan 10.2)" while the Calc is 10.1 on turn 1 and 10.4 on turn 2.
- **Reproduced:** yes, on A turn 2 from scratch (Start, grain DQM-B, salts, boil, hop from DQB-2, Check). `scripts/calc_compare.js 15584 2` prints both sides.

### GAP 2: must-fix (D3, also on D4's sheet). Reading targets and the sugar offer use the recipe OG, not the turn as planned
- **Path:** A turn 2 → grain checked from DQM-B (76 % extract, versus the 80 % lot the recipe expects) → Lauter and Boil reading rows; Boil sugar offer.
- **Expected:** reading targets and the sugar offer follow the turn as planned. Here the Current turn and Calc OG are 11.4 °P, with a lower preboil target to match.
- **Observed:**
  - The End-of-boil and OG targets stay at **11.9 °P (1.048)** and Preboil gravity at **10.3 °P**.
  - On turn 1 the sugar offer said "Expected OG 11.0 °P is 0.8 °P under the target 11.9 °P". The planned OG was 11.4.
  - The Brew Log prints the same 11.9 and 10.3 targets in its step table.
- **Reproduced:** yes, A turn 1 and again on turn 2 (`calc_compare.js` "SCREEN readings targets").

### GAP 3: must-fix (D3). Current turn figures differ from the Brew Log Calc
- **Path:** A turn 1/2, the Targets → Current turn row, compared with the Brew Log header and hops Calc.
- **Expected:** "every Current turn figure … equals the Brew Log's Calc, before and after each check, open and after Finish".
- **Observed:**
  - Before any reading the two matched (11.9/11.9, then 11.4/11.4 after the grain).
  - After the preboil gravity reading, Current turn OG was **11.0** and Calc **11.4**. After the sugar top-up, 11.9 against 12.2.
  - Projected IBU was 32.4 against Calc 32.5 on turn 1, and **31.7 against 31.8** on turn 2. The screen uses actual minutes for checked hops.
  - On the finished turn 1: Current turn IBU "27.9 added so far → 27.9" against the Brew Log's "27.9 actual · **32.5 calc**".
  - The screen follows measurements and Act. The rule says Calc.
- **Reproduced:** yes on turn 2 (31.7 vs 31.8).
- **Possibly by design:** this may be an intended difference (the Current turn showing the measured value). If so, the rule and the screen need reconciling. By the brief's rule it is must-fix.
- **Finish changes no number:** confirmed. `calc_compare` before and after Finish was identical apart from the pitch form's hidden row, and Recipe expected stayed 11.9 / 27 / 3.2 / 7.5 bbl.

### GAP 4: should-fix (D3). A not-started turn shows no salt lines until a Change or Start
- **Path:** Batch → BREW on a turn that isn't started and has no saved Change (B 15585, E 15588) → Mash and Lauter.
- **Expected:** the recipe's salts (DQ Gypsum mash 4 oz, lauter 1 oz, kettle 1 oz) show as lines, as on A after its Change.
- **Observed:** no salt lines, also after a reload. `GET …/turns/1` returns `salts: []`. They appear after Start (B on the device, then E).
- **Reproduced:** on B and on E.

### GAP 5: should-fix (D4). The Brew Log's split gravity box cuts off two-decimal °P so it reads as °F
- **Path:** Batch → SHOW BREW LOG (A turn 1 and turn 2), on screen and in print media.
- **Expected:** "16.25 °P" readable in the First gravity / pH box.
- **Observed:** the gravity half of the box is 44 px and the text needs 46 px. "16.25 °P" and "12.15 °P" show the P cut in half, so they read as "°F" (screenshot measured; `scripts/d4_split.js`).
- **Reproduced:** both turns; turn 2's OG 11.40 clips the same way.

### GAP 6: minor (D4). Brew Log hop names print at 6 px and are cut off
- **Path:** Brew Log → Hops table, print media.
- **Observed:** "[TEST-TEMP] DQ Bitter Hop T90" and "… Aroma Hop Leaf" are 6 px and overflow their 91 px cell, so the T90 / Leaf form is cut off. The pitch row is 6.5 px. It still fits one Letter page.
- **Reproduced:** both turns. My long `[TEST-TEMP]` names make it worse, but real names over about 25 characters would hit it too.

### GAP 7: minor (D5). Link a source by the person who pitched stores no "linked by"
- **Path:** device, B turn 1 → Post Boil → No record pitch (1 lb, code 2) → LINK A SOURCE → DQY-PT1 → code 2.
- **Expected:** `linked_by` and `linked_at` recorded, and the row shows "linked by …".
- **Observed:** the API pitch 25 has `linked_by: null`, `linked_at: null` and `linked_device: null`, and the row shows no linked-by line. The Turn log does say "Linked a source …".
- **Contrast:** with a different person (pitch with code 1, link with code 2) it works: "linked by [TEST-TEMP] DEV QA Brew Staff 2 · 12/24 02:57 · on Brewhouse tablet".
- **Reproduced:** seen once (pitch 25), with the API state confirmed. Not repeated before cleanup.

### GAP 8: minor (D5). A reload on the device drops the held staff code
- **Path:** device turn screen → a write → code 1 → reload the same tab → another write.
- **Expected (per the dialog's own words):** "Kept for this turn until Finish, Hand over, or 30 minutes without a change."
- **Observed:** the next write asks for the code again, though the header still says "Brewing: … on Brewhouse tablet". Arguably the safer behaviour, but it isn't what the dialog says.
- **Reproduced:** same tab (`d5_act.js … reload`) and in every fresh context.

### GAP 9: minor (D5). "1 pitchables"
- **Observed:** pitch rows and the pitched summary say "1 pitchables TTDQ-2 from …".
- **Reproduced:** several times.

### GAP 10: minor (D6). On a phone the turn title loses "#45 · Turn 1 of 1"
- **Path:** brewer2, 360×780, turn screen.
- **Observed:** the title ellipsizes to "[TEST-TEMP] DQ Pale …". The batch number and turn are hidden, while the brand appears again on the line below.
- **Reproduced:** screenshot `phone_turn.png`, and again on later phone loads.

### GAP 11: should-fix (D7). After the 30-minute hold, a new code on the device doesn't update the turn's holder
- **Path:** device on B (holder Staff 2 after Hand over) → 30 idle minutes, or a fresh load → a write → code 1.
- **Expected:** "Records who is brewing": every screen shows the same brewer.
- **Observed:**
  - The device header says "Brewing: [TEST-TEMP] DEV QA Brew Staff on Brewhouse tablet", and its writes are recorded as Staff (code 1).
  - The API `turn.holder` stays **Staff 2**, and brewer2's phone header still says "Brewing: … Staff 2" 50 s later (several refreshes).
  - No "joined" line is logged.
- **Reproduced:** two D7 runs (and seen in D5).

### GAP 12: should-fix (D9). The bittering prompt (carry-in 7094) never appears
- **Path:** the batch's own recipe (batch page → RECIPE) → tick **Bittering** on the bitter hop. This saved only on the batch: `PATCH /api/batches/:id/recipe/lines/9274`; the recipe and other batches stayed false.
- **Then:**
  - On E: Start → Boil → ⋮ Change lot or split lots… → DQB-2 (15 %) → Done → Check.
  - On D: ⋮ Change amount or time… → Lot DQB-2 → Save ("Changed this turn") → Start → Check.
- **Expected (decisions 20 and 25):** a prompt under the line, "Change the recipe's bittering default to X lb…" with Yes / No.
- **Observed:** no prompt, no Yes / No buttons, `bittering_default: null`, `bittering_drafts: []`. So "Yes twice → one draft" and "No stays gone" couldn't be checked.
- **Reproduced:** on E and on D.
- **Unknown:** I may be missing a condition the prompt needs (for example the boil started, or an expected lot on the recipe line). The spec doesn't name one.

## What passed

### D1
- Ribbon `3bc56e5`.
- Baseline saved to `results/baseline_d1.json`: settings (lock 299), seeded batches, brinks, recipes, brands, products, users, and each persona's alarm (people off, devices alarm_wake).

### D2
All the data the brief lists, made through the UI as breweryMgr and brewer1:
- a malt with two lots of different extract and colour, two hops (two lots of the bitter one), Whirlfloc, dextrose, a bricks lot and a pitchables lot;
- a lab yeast record with a count in empty YB4;
- a brand with a target EOG, and a recipe published;
- batches A–E, with E making the P-numbers move.

### D3
- Brew from A's board card.
- Before Start: Change amount… worked; Check is disabled with a sentence; the stage open rules and ⋮ menus work.
- Start as #44. Grain checked from the other lot (DQM-B), salts, Whirlfloc, and hops with Added at (one from the other lot).
- IBU by actual minutes. Correcting Added at moved the minutes and IBU and logged "added at: 02:20 → 02:22".
- A future Added at is refused with "Added at can't be in the future. It's 02:26 now."
- Readings with Now. °P two decimals round-trip (16.25, 12.15). A trailing zero isn't kept in the field (9.50 shows as 9.5) but is kept in the logs.
- Sugar offer accepted (18.5 lb brew-day line).
- Pitch from YB4, pre-filled with 47.5 lb.
- Finish turn 1 and turn 2 → Check off Brew day? → Check off from the header note → Fermenting.
- Stock moved exactly by the amounts per lot. The batch page agrees (planned / used, Turns, Yeast, Log).

### D3 timers and alarm (page.clock plus instruments)
- Step and NEXT timers; the bell cycle off → alarm → alarm and screen on → off, with the PATCH `turn_alarm` each time.
- The wake lock is requested and released.
- One minute before an addition: a banner, a repeating tone (oscillator starts 6 → 9) and vibrate `[400,150,400,150,400]`. Dismiss stops it, and it doesn't come back after a reload.
- After a reload: "Tap to turn on alarms / TURN ON".
- "Boil done", then the overtime in amber.
- The bell was put back to off.

### D4
- Header with and without the brand target. Blank shows ", no brand target".
- The ±1.0 °P flag: 13.0 flags the 11.9 OG in amber, 12.8 doesn't.
- Hops Calc / Act and Totals; ✓ on drawn lines; When; Temp / pH per rest, including the first rest's pH from the turn screen; T90 / Leaf with no AA.
- **One Letter page** in a Chromium PDF (both turns).
- The draft version's Brew Log works.
- The batch page agrees.
- Fonts: the release build declares no `@font-face`. It uses installed fonts (Inter → Roboto → Helvetica), so there is no web font to fail. That's the same stack as local, so it's not a release-build difference.

### D5
At 800×1154 and 1154×800, touch:
- Two header rows. Every button is at least 48 px: Open navigation 48×48, Sign out 73×48 (never pressed), back, ⋮ and the bell 48×48, Hand over 104×48, Finish 106×48. Text inputs have a 48 px outlined box.
- No sideways scroll.
- The code field is masked (`-webkit-text-security: disc`, numeric keypad).

A code is asked for, and the write goes out only with it, for:
- Start (code 1), Hand over (code 2), checks;
- every write after 31 idle minutes (no prompt at 20);
- corrections, the planned-source change (Post Boil, to DQY-PT1), Pitch (code 1) and Link a source (code 2).

Other checks:
- The API refuses the device with 422 `staff_code_required` on a reading, a correction, Hand over and Undo start.
- The device's own bell rings, vibrates and stops on Dismiss after TURN ON.
- `taproomDevice`: typed turn, batch, Brew Log and batch-list URLs all go Home, and the API returns 403 (including PATCH `/api/me` for its alarm).

### D6
Phone (brewer2, 360×780):
- Stacked header; lines as cards (290 px wide).
- Five dialogs fit (Correct, Finish, the turn menu, the planned source full screen, Add a line). Phone Back closes each and stays on the page.
- Back with a "Not saved: Network Error" line asks: "Not saved … If you leave now, they're lost. STAY / LEAVE ANYWAY".
- On the batch page, Edit Batch opens full screen and Back closes it and stays.

Owner (release build):
- Cold Home 0.9 s, batches 1.4 s, batch page 0.3 s, turn screen 0.8 s, Brew Log 0.9 s.
- Hard reloads with the cache disabled: turn screen 1.4 s, batch page 1.4 s, Brew Log 1.2 s. The URL is kept.
- No console errors and no 4xx/5xx on any page. No request over 2 s.
- 205 lazy chunks loaded on a cold cache, all 200.

### D7
Device (code 1) and brewer2's phone on B:
- "also here" shows on both.
- The device's changes appeared on the phone after **3.1, 4.5, 10.5, 10.5 and under 5 s**, all within 15 s. The phone polls every 12 s.
- Half-typed "12.0" was kept, and stayed focused, through a refresh.
- A Saving… line (a 25 s held request) was kept through a refresh, then turned to Saved.
- A Not saved line with RETRY was kept through a refresh.
- Both opened Change… on the aroma line. The second save got a 409 and "[TEST-TEMP] DEV QA Brew Staff changed this line at 03:17. It shows what it is now."
- `slow(page)` plus a double tap: one check POST, and Saving… then Saved in order. One DQA-1 movement.
- Offline: Not saved, with no automatic retry on reconnect. RETRY saved once. Two POSTs share one `client_id`, and the log has one "Knockout volume: 7.3 bbl".

### D8
- **B:** Finish → Not now → "Brew day not checked off · Check off" on the header and the batch page. Check off on the batch page → Fermenting.
- **C (brew day 12/23):** the late-brew question "Brew day done 1 day late — Move all following steps 1 day later / Move only Brew day" came at check-off (from the batch page). APPLY moved everything.
- **D:** No brew record (board checkbox → "No brew record for this batch. Check off anyway?" → #46). Start cleared it ("No brew record approved by Morgan Mash on 12/24/2026, later brewed turn 1"). Undo start put it back.
- **Gap 37 holds:**
  - Once Brew day is checked off, the turn menu shows only HISTORY for breweryMgr, brewer1 and the device.
  - The API says "Brew day is checked off, so turn 1's start can't be undone. Mark Brew day not done on Brewery → Production first."
  - Mark not done on Production → Task list → MARK NOT DONE, and on the board task checkbox, brings UNDO START back for the manager.
  - Undo start also needs no checks and no readings. Each has its own sentence.
  - brewer1 gets 403 "Only the person brewing this turn or a Brewery manager…" once the turn is finished.
- **Gap 39 holds:** after Undo start (C, breweryMgr through the UI) and after Start on the device (C, code 1), every `[TEST-TEMP]` task label on Tasks matched Production and the API for breweryMgr at once (SPA navigation), and for brewer1, breweryMgr and the device after a reload.

### D9
- **API:** owner, owner2, breweryMgr, brewer1, brewer2, splitRole and floater can each read the turn and batch, write a reading, set the planned source and set their own alarm (200).
- **Others:** office1, barMgr and bartender1 have no Brewery in the nav. A typed turn URL goes Home, and every call is 403.
- **Devices:** breweryDevice reads the turn (200), gets 422 without a code on writes, and gets 403 on `/api/batches/:id` ("Not available on a shared device"). taproomDevice gets 403 on everything.
- **People-only actions:** brewer1's batch page has Recipe and "Make a draft recipe from this batch". The device's batch page has neither (**7099 ok**) and no planned-source Change.
- **7092 ok:** aroma line → Change… → Hop: DQ Bitter Hop, Whirlpool 20 min → Check. The line, batch page planned / used and Brew Log all say DQ Bitter Hop. Bitter stock −2 lb from DQB-1; aroma stock unchanged.
- **7097 ok:** Save with no change sends nothing.
- **7098 ok:** the log says "First gravity: 14.22 °P (1.058) → 14.2 °P (1.058)".
- **7094:** see gap 12.

### D10
See the hunt and the diff below.

## D10: own hunt (release build vs local)

- **Service worker** (Workbox, prompt flow):
  - Registers on the first load and is installing after the first reload.
  - Activated after about 7 s, and controls the page after the next reload: precache 139 entries plus an empty `rockcut-sw-prompt-v1` cache.
  - `/`, `/index.html`, `/sw.js` and `/manifest.webmanifest` are `no-cache`. Hashed assets are `max-age=31536000, immutable`. An old page after a deploy should come from the SW prompt flow, not from HTTP caching.
  - The **"New version available"** prompt couldn't be triggered: there was no deploy during the run.
- **CORS:**
  - The DEV UI origin gets `Access-Control-Allow-Origin: https://rockcut-ui-dev.fly.dev` (methods GET/POST/PUT/PATCH/DELETE/OPTIONS, headers Authorization, Content-Type, Accept, X-Rockcut-Device, max-age 20 days).
  - A foreign origin and the **prod** UI origin get no ACAO.
  - `Vary: Origin` is sent only on allowed responses (not a problem without a shared cache).
- **Latency:** API health GET about 65 ms. Turn GETs (the live-refresh polls) 170–250 ms. That's well inside the 15 s live refresh.
- **HTTPS-only APIs, no stubs (instrument only):**
  - The page is a secure context and `navigator.wakeLock` exists.
  - The app *requests* the wake lock on the device (alarm_wake) on load. Headless Chromium denies it (`NotAllowedError: Wake Lock permission request denied`), and the app doesn't try again after TURN ON.
  - "Tap to turn on alarms / TURN ON" behaves as on local: the AudioContext is created and `running` after the tap.
  - Vibration wasn't called before an alarm was due. Earlier, through the stub, it was called with the right pattern.
  - So whether the real wake lock holds on a tablet over HTTPS can't be settled in headless Chromium.

## Diff against D1 (after cleanup)

`scripts/d10_diff.js`, keyed by id, with my own rows left out.
- **No seeded or real row changed:** batches, brinks, recipes, brands, products, ingredients and users.
- **Brewery settings:** unchanged. They were never edited.
- **Bells:** every person's `turn_alarm` is off as in D1, and the devices are `alarm_wake`. brewer1's bell was turned on in D3 and put back to off.
- **°P / SG:** never toggled. No stored value was found in `/api/me` or localStorage. The turn screen's "Gravity in °P; switch" button was not pressed.
- **localStorage:** only `rockcut_color_mode` differs. It appears or disappears per throwaway browser context from run to run. That's client-side and nothing is saved back to the persona files.
- **YB4:** while my batches existed it was dirty (emptied by the pitches). After removing the pitches and my entries it is empty, clean and has_history, the same as D1.

**Side effect to note:** recording count 236 on YB4 auto-completed a seeded board task, "Count YB4 ✓ Morgan" (D2). Deleting the count said "'Count YB4' is due again". The task no longer shows on the board with YB4 empty. The baseline didn't capture board tasks, so I can't fully confirm it is back to its D1 state.

## What couldn't be tested, or only by instrument

- **Only by instrument:** sound (counted AudioContext and oscillator starts), vibration (a stub recording patterns), and the wake lock (a stub; the real API was denied in headless Chromium).
- **"New version available":** no deploy during the run.
- **The code dialog with an on-screen keyboard:** measured only. The dialog is centred: in portrait its CONTINUE ends at 696 px of 1154, and in landscape at 519 px of 800. The viewport meta has no `interactive-widget=resizes-content`, so in landscape a real keyboard would probably cover CONTINUE. Not confirmed on a device.
- **The late-brew question from the turn screen's Check off now:** not tested. I saw it from the batch page's Check off. C's turn-screen dialog said "Check off Brew day as done today?" and I didn't press Check off now there.
- **7094 (bittering Yes twice / No):** the prompt never appeared (gap 12).
- **Other open boards:** brewer1's and the device's Tasks don't update without a reload (≥ 20 s). The brief's "at once" was met in the acting session and after reloads.

## UI vs API only

- **Through the UI (tapping from Home):**
  - All of D2's data;
  - all of D3, D4, D5, D6 and D7;
  - D8's flow, Mark not done on Production and the board, Undo start and the gap 39 labels;
  - D9's carry-ins and the device's batch page;
  - the YB4 count and entry removal, the recipe draft discard and retire, and the user deactivation (`deactuser.js` reads back by API, then uses the UI).
- **API only:**
  - D9's permission matrix (reads and writes for each persona on my batch E) and the device's refusals;
  - a few lot and product fixes in D2 (the `[TEST-TEMP]` prefix on lot numbers 4276 and 4277, product 5111 extract, 5113 pitch size, 3483 ions);
  - the D10 batch cleanup (Mark not done, pitch removal, un-checks, clearing readings, Undo start, delete), all by exact id after read-back;
  - the D10 CORS check from Node.
- **Typed URLs:** only to check that taproomDevice, office1, barMgr and bartender1 can't reach turn, batch and Brew Log pages. All went Home.

## My own mistakes during the run (all on my own rows)

- A label-based reading step in my script typed 152 into A turn 1's **Strike temp** instead of Rest temp. I put it back to 165 at once; the Turn log shows both changes.
- An early exploration opened a seeded batch's (Enos) dialog read-only and cancelled. Nothing was saved.
- After P-numbers renumbered, one screen-only lot pick ran on the wrong row. Nothing was written. From then on every batch was opened by exact id.
- One harmless no-op shell heredoc was run during exploration. All scripts were written with the Write tool.
