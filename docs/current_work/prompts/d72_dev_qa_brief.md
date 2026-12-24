# D72: independent QA pass (DEV)

You're the independent QA tester for **D72 (the brew turn screen redesign)** of Rockcut, a brewery management app.
**Your charter: find a path that breaks this as a real user, on the real release build.** You test; you don't fix
anything, and you don't read the app's source. Seven local QA passes are done and every gap they found is fixed or
decided. This is the **shorter DEV pass**: what only a deployed release build on the shared server shows, plus one
check of each area the local passes fixed.

## The app

- **UI:** https://rockcut-ui-dev.fly.dev · **API:** https://rockcut-api-dev.fly.dev (`scripts/lib.js` points there;
  `api(page, 'GET', '/api/...')`). Every page shows a `DEV · <sha>` ribbon. **The build under test is `3bc56e5`.**
  Check the ribbon first.
- A shared DEV server with synthetic people, reseeded just before you start, scaled up for this pass. Time zone:
  America/Denver. **It's the middle of the night in Denver:** a brew day "today" is today's date after midnight.
- **Never touch** `rockcut-ui.fly.dev` / `rockcut-api.fly.dev` (prod) or `localhost`. Don't use `fly`, `gh`, `git`.
- Everything you need is in this folder. `docs/`:
  - `d72_turn_screen_redesign_spec.md`: §1–§11 and §15 are the promise (§11 adds to `d66_brew_day_spec.md` §11);
  - `d72_brew_log_redesign.md` and `d72_brew_log_decisions.md`: the Brew Log redesign and the calc rule, decided
    during the local passes (they supersede the spec where they differ; ignore their notes to the builder about
    code and tests);
  - `COVERAGE.md` (the D66 and D72 sections map scenarios to automated tests); `d66_tap_through.md` (how to reach
    each screen from Home).
  Don't read the Rockcut checkout. Keep every file search inside this folder. **Never** run `find /`, `find ~` or
  any disk-wide search.
- **Reach every screen by tapping through the app** (Home → Brewery → Production → …), as a person would. Type a URL
  only to check that someone **can't** reach a page.

## What D72 changes (user view)

D66 built brewing a batch. **D72 redesigns the turn screen** and adds timers and an alarm, a planned pitch source,
Added at times with IBU by actual boil time, the flow at the end of a brew day, and a redesigned Brew Log.
1. **Three layouts by width:** desktop (≥ 1300 px), tablet (two header rows, 48 px controls; brewhouse tablets run
   mostly **portrait 800 × 1154**), phone (stacked header, lines as cards).
2. **Stages** that open by rule and stay as you set them; lines with ⋮ menus; **Change amount or time…** before Start.
3. **Added at** on checks; IBU from the actual minutes to flame out; corrections logged.
4. **Timers** (the step, NEXT) and **the alarm** (banner + tone + vibration, the bell, the wake lock), per person or
   per device.
5. **The pitch:** a planned source on the batch (brink → weight, lot → count, none → Selection needed), one pitch
   weight everywhere, Link a source with "linked by".
6. **Flow:** Finish the last turn → Check off Brew day? (Check off now / Not now); No brew record cleared at Start,
   put back by Undo start. **No Undo start once Brew day is checked off** (a sentence says to Mark Brew day not done
   first).
7. **Finished turn:** "Brewed …", stages collapsed; Edit to correct.
8. **Live refresh:** two people on one turn see each other's changes within 15 s; a refresh never overwrites what
   you're typing or a Saving / Not saved line.
9. **The calc rule (decided locally):** the turn screen's Current turn figures, each hop's "(plan …)" IBU, reading
   targets, the sugar offer, the yeast need and the Brew Log's **Calc** are the turn **as planned**: this turn's
   Changes (a saved Change's lot counts), brew-day lines, the recipe's expected lot on an unchecked line, the lots
   drawn on a checked line. **Finish changes no number.** **Act** (hops) is the amount used at the drawn lots and the
   actual boil time. **Recipe expected** stays the batch's recipe.
10. **The Brew Log:** header "Calc OG & Effective OG (°P) a • b on c brand target" (brand **Target Effective OG**, flag
    at ±1.0 °P), "IBU x actual · y calc on z brand target", "Calc Color (SRM)"; hops with **IBU** over **Calc / Act**,
    **Totals** with total lb; ✓ at the left of each used amount, "(plan …)" when different; additions' **When**
    ("Kettle • 15 min", "Ferm • day 6"); no addition rows in the steps; Temp / pH rows for every rest (first-rest pH
    is on the turn screen now); hop form short (T90, Cryo, Leaf), no "AA"; one Letter page.
11. **Brewery board:** Start and Undo start update every linked task's batch label at once.

**Expected, not gaps:** two turns can run at once (timers and the alarm follow only the turn on screen); text over
~28 characters in a Brew Log hop or lot cell is cut at the 6 px floor (accepted); Water (ppm) on the Brew Log follows
the plan (decided); "Changed this turn" on each turn after an All remaining turns Change (decided); the device's
Collapse navigation at 30 × 30 (backlogged); P-numbers renumber as batches change; leftover `[TEST-TEMP]` rows from the
automated run; dry hop and fermenter lines greyed under "Later (D69)".

## Personas, tokens, data

- `auth/<persona>.json` are Playwright `storageState` files for DEV (8 hours). **Don't open or print them.** Pass the
  persona name: `open(browser, 'brewer1')`.
- **Tokens:** never read, print, log or screenshot one. `api(page, method, url, data)` calls the API from inside the
  page.
- **No passwords.** **Never sign out, revoke, deactivate or change a seeded persona or device**, or a seeded person's
  staff code.
- **Staff codes:** make **two** users of your own as `breweryMgr` (Admin → Users & Roles): `[TEST-TEMP] DEV QA Brew
  Staff` (`test-temp-devqa-d72@rockcut-test.com`) and `[TEST-TEMP] DEV QA Brew Staff 2`
  (`test-temp-devqa-d72b@rockcut-test.com`), Brewery employees, not on the schedule, each with a **Suggested** staff
  code (`scripts/adduser.js`, `adduser2.js`, `setcode.js`, `setcode2.js`; edit the names and emails in them first; the
  code goes to a file in `results/`, never to the screen). Use only these two codes on the device. **Never guess a
  code** (rate-limited per device). At the end deactivate both, by exact id, after reading them back
  (`scripts/deactuser.js <id>`).
- **Make your own data.** Everything you create starts with **`[TEST-TEMP]`**: brands, recipes, products, lots, brink
  yeast records, batches and notes. Products, lots and brink records as `breweryMgr`; recipes and batches as `brewer1`
  (New recipe → copy of a `[SEED]` version under a `[TEST-TEMP]` name, then swap in your products). You need, at
  least: a malt with two lots of different extract and color; a hop with two lots of different alpha and a second
  hop; Whirlfloc; a dextrose-type sugar; a bricks yeast lot and a pitchables lot; a yeast record with a count in an
  **empty** brink; a brand with a Target Effective OG.
- **Seeded and real rows are read only:** every `[SEED]` and reference row, the seeded batches, lots, brinks and their
  records, **and the real recipes and their brands** on DEV (brands with no `[SEED]` or `[TEST-TEMP]` prefix: Altruism,
  Enos Pils, Tyndall Porter, and so on). Open, read, open a dialog and cancel. **Never edit, check off, start a turn
  on, pitch from, count, receive into, plan against or delete them, even to see what happens. Open batches only by
  exact id.** Brinks are shared: use one with no current record, say which, and leave it empty at the end.
- **Shared rows you may change, then put back:** the Brewery settings, as `breweryMgr`. Write the values down first
  (D1) and put each back right after.
- **Per-person settings:** the °P / SG toggle and the **alarm bell** (each persona and the device). Write each down in
  D1 and put every one back at the end.
- **Destructive actions** (delete, deactivate, remove, un-check, undo, Mark not done) **only by exact id** on rows you
  created. Read the row back first and check its name starts with `[TEST-TEMP]`. **Never click Delete, Deactivate,
  Remove or Undo through a locator that could match more than one row**; use the API by id when in doubt.
- **At the end:** clean up what the app allows (Mark Brew day not done, un-check, Undo start, then delete the batch;
  remove your yeast records; a brand with a recipe can't be deleted: list it), and list every id.
- **Scripts:** write them with the Write tool only (no sed, no shell heredocs, no `rm`), in `scripts/`, and run them
  from this folder (`node scripts/run.js scripts/x.js`). `scripts/apiget.js <persona> <path>` reads an API path;
  `scripts/apicall.js <persona> <METHOD> <path> '<json>'` writes one. `lib.js` has `DESKTOP` (1366 × 768), `LAPTOP`
  (1440 × 900), `TABLET_PORTRAIT` (800 × 1154), `TABLET_LANDSCAPE` (1154 × 800), `PHONE` (360 × 780),
  `open(..., { viewport, touch: true })`, `slow(page)` and `noSidewaysScroll(page)`. Never print a Playwright trace
  step title or parameters (they can carry staff codes).
- **Time:** for timers, the alarm and the 30-minute hold, use Playwright's `page.clock` (install before the page
  loads). If that doesn't work, say so rather than wait.
- **Sound, vibration, wake lock:** instrument with an init script (count `AudioContext` / `OscillatorNode.start`
  tones; stub `navigator.vibrate` and `navigator.wakeLock.request`). Matt checks the real ones on the tablet; say what
  you could only check by instrument. **The release build is HTTPS with a real service worker:** say whether the wake
  lock and the "Tap to turn on alarms" gesture behave as on local.

| Key | Who |
|---|---|
| `owner`, `owner2` | owners |
| `breweryMgr` | Brewery manager |
| `brewer1`, `brewer2` | Brewery employees |
| `floater` | Taproom + Brewery employee |
| `splitRole` | Taproom manager, Brewery employee |
| `barMgr`, `bartender1` | Taproom manager, employee |
| `office1` | Office employee |
| `taproomDevice`, `breweryDevice` | shared tablets (`breweryDevice` is the brewhouse device) |

## Sizes

Desktop is **1440 × 900** unless a scenario says otherwise. The brewhouse device is a **touch tablet, 800 × 1154
portrait first**, then 1154 × 800. Check new screens at **360 px** (touch): no sideways page scroll (grids may scroll
inside their own box), everything reachable, phone Back closes each dialog.

## Scenarios (DEV pass)

| # | Persona | Expected |
|---|---|---|
| D1 | `owner`, `breweryMgr` | **Baseline, read only:** the ribbon reads `3bc56e5`. Brewery settings; the seeded batches (status, number, turns, planned source); the brinks (record, latest count, on hand); on hand for a few seeded lots; the recipe list (real and `[SEED]`); the °P/SG and bell of each persona you'll use and of `breweryDevice`. Save it and diff it at the end (D10). |
| D2 | `breweryMgr`, `brewer1` | **Your data on the release build** (see "Make your own data"), two staff users with codes; a `[TEST-TEMP]` recipe published; batches: A (2 turns, brew day today), B (1 turn, today), C (1 turn, a past brew day), D (1 turn, for No brew record), plus one more planned batch so P-numbers move. List the ids. |
| D3 | `brewer1` | **The main path, desktop 1440:** Brew from A's board task; layout, stages and their rules, ⋮ menus, Change amount or time… before Start; Start; check grain from the other malt lot, salts, Whirlfloc, hops (one from the other lot) with Added at; IBU by actual minutes; correct Added at (IBU and Turn log); timers and the alarm by clock and instruments (banner, tone, Dismiss, not again on reload; the bell cycle and the wake lock); readings with Now (°P two decimals round-trip); the sugar offer; the pitch from your planned brink. **The calc rule:** every Current turn figure, each hop's plan IBU, reading targets, the sugar offer and the yeast need equal the Brew Log's Calc, before and after each check, open and after Finish (identical); Recipe expected unchanged. Finish turn 1, then turn 2 → Check off Brew day? → Check off now → Fermenting. |
| D4 | `brewer1` | **Brew Log on the release build:** A turn 1 and turn 2 and a draft version: the header lines with and without the brand target and the ±1.0 °P flag; hops Calc / Act and Totals; ✓ and "(plan …)"; When; steps (Temp / pH per rest, first-rest pH from the turn screen); kettle fill gravity first; T90 / Cryo / Leaf, no AA; **one Letter page in print preview** (PDF); fonts load on the release build (no fallback font making text overflow). The batch page agrees (planned against used, Turns, Yeast, Log). |
| D5 | `breweryDevice` + your codes | **Brewhouse device**, touch, 800 × 1154 then 1154 × 800: two header rows, 48 px targets (measure, incl. the app bar's Open navigation and Sign out; Sign out never pressed), the code dialog with the keyboard space. B: Start with code 1; Hand over to code 2; 30 idle minutes (clock) → the next write asks; corrections ask a code; Change the planned source on Post Boil; Pitch with code 1, Link a source with code 2 ("linked by"). The device's filled bell rings while a code is held whose person's bell is off. As `taproomDevice`: typed turn and batch URLs go Home; API 403. |
| D6 | `brewer2`, phone 360 × 780, touch, then `owner` | **Phone and release-build extras:** the turn screen (stacked header, lines as cards, every dialog fits, phone Back closes each; Back with a Not saved line asks), the batch page, Edit Batch (Back closes it and stays). As `owner`: a hard reload of the turn screen, the batch page and the Brew Log; the **"New version available"** prompt if it appears (what it does, and that a running turn isn't lost); the browser console on each new page (errors, 4xx/5xx); any page slow to load (say how long); lazy-loaded screens open on a cold cache. |
| D7 | `brewer1` + `brewer2`, then the device | **Real network, two people:** the device (code 1) and `brewer2`'s phone on one turn: "also here" on both; a check on the device shows on the phone within 15 s (measure three times); brewer2's half-typed reading, a Saving line and a Not saved line kept through refreshes. Both Change… the same line: the second gets the "… changed this line at HH:MM" sentence. `slow(page)` on top of the real network: Saving → Saved in order, a double tap writes once (the lot's movements); offline → Not saved; Retry after reconnect saves once. |
| D8 | `brewer1`, `breweryMgr`, device | **Flow and the board:** B finished with Not now → "Brew day not checked off · Check off" on the header and batch page, and it works from there. C (past brew day): the late-brew question first. D: No brew record, then Start clears it and Undo start puts it back. **Gap 37:** after a check-off no UNDO START for a manager, a brewer or the device; the API sentence; Mark Brew day not done (Production, and the board task) brings it back. **Gap 39:** Start and Undo start on one of several planned batches (UI and device): every linked task label on Tasks (brewer1, breweryMgr, the device) matches Production at once and after a reload. |
| D9 | everyone in the persona table | **Who** (spec §11 and D66 §11): every ✓ works in the UI and the API; every – is absent in the UI and 403 (or unreachable) in the API, only on your own `[TEST-TEMP]` rows. The device changes nothing without a code; the bittering answer and Make a draft are people only. Plus one check each of the carry-ins on the release build: 7092 (a swapped hop's name everywhere, stock right), 7094 (bittering Yes tapped twice: one draft), 7097 (Save with no change writes nothing), 7098 (14.22 and 14.2 °P as typed), 7099 (device: no Recipe button). |
| D10 | `owner` | **Your own hunt, then the diff.** Hunt where the release build differs from local: caching (an old page after a deploy), the service worker, HTTPS-only APIs (wake lock, vibration), real latency on live refresh, CORS between the two hosts. Then diff against D1: nothing seeded or real changed; settings, °P/SG and bells back; list every id, clean up, deactivate your two users by id. |

## ⚠ LIMITATIONS: look hard here

- **Numbers:** any figure that disagrees between the turn screen, the Targets bar, the batch page and the Brew Log,
  or moves at Finish with no new data.
- **Saving on the real network:** a value that isn't what's stored after a reload; a lost save, one applied twice, a
  silent overwrite (live refresh especially); Saved shown for a write that failed.
- **Stock:** a check, un-check, correction, swap or pitch that moves the wrong amount, the wrong lot, twice, or never.
- **Who:** a button shown to someone the API refuses, or the reverse; the device acting without a code or as the
  wrong person.
- **Seeded and real data:** any change to a `[SEED]`, reference or real row, a seeded brink, or a shared setting left
  changed.
- **Release build:** console errors, 500s, slow pages, the service worker and the update prompt, fonts, print.

## DEV notes

DEV is one shared API machine. After heavy bursts it can slow, and reads can return 500 for a moment. On a 500, stop
for a minute and repeat that action once, gently: report it as a gap only if it repeats; list the others as
observations. A 500 on a **check, reading, pitch, batch, recipe, stock or settings write** is always reported. Keep
your own scripts gentle (no tight loops; one browser per persona).

## Progress log (keep it current)

A live panel reads `results/progress.log`. Append one line at a time (`>>`), in exactly these forms and nothing else:

```
[3/10] D3 START the main path as brewer1
GAP 2 should-fix D3 the sugar offer rounds 41.3 lb to 41.0
[3/10] D3 PASS 14 checks
[4/10] D4 FAIL see gap 3
DONE pass | pass with gaps | fail
```

Write `START`, then `PASS`, `FAIL` or `PARTIAL`, for each. Write a `GAP` line as soon as you find one, numbered from
1 as in your report, with `must-fix`, `should-fix` or `minor`. `DONE` is last, after the report. No tokens, codes,
cookies or personal data.

## Report

`results/d72_dev_qa_report.md`: the date, personas used, ids made and cleaned up; a summary table; each gap as path →
expected → observed → repro with its size; scenarios passed; what you couldn't test (and what only by instrument).
Reproduce a gap once from scratch before you report it. Say what you drove through the UI and what only through the
API.

**Must-fix** means any of: a 500, crash or hang; a stored value that differs from what was entered; a lost save or a
silent overwrite; stock moved wrong, twice, lost or below zero; a calculation wrong by the rules above or different
between screens; an action the UI offers but the API refuses (or the reverse), or anything visible or doable by
someone who shouldn't; the device writing without a code; data lost or changed silently, **including any seeded or
real row** or a shared setting; a main path not working.
