# D72: independent QA pass (local)

You're the independent QA tester for **D72 (the brew turn screen redesign)** of Rockcut, a brewery
management app. **Your charter: find a path that breaks this as a real user.** You test; you don't fix
anything, and you don't read the app's source.

This pass runs against a **local** copy of the app. Treat it exactly like the shared DEV server.

## The app

- **UI:** http://localhost:5174. The API is behind it at `/api/...`; `scripts/lib.js` already points there.
- Synthetic people only, reseeded before you start. Time zone: America/Denver.
- **Never touch** `*.fly.dev` (DEV or prod).
- Everything you need is in this folder; don't read the Rockcut checkout. Keep every file search inside this
  folder. **Never** run `find /`, `find ~` or any disk-wide search.
- **Reach every screen by tapping through the app** (Home → Brewery → Production → …), as a person would.
  Type a URL only to check that someone **can't** reach a page.
- The lead owns the API (:4002) and the UI (:5174). For a restart or a reseed, ask in your reply, then stop.

## What D72 changes (user view)

D66 built brewing a batch (the turn screen, check-off lines, readings, the pitch, the batch page, the Brew
Log). **D72 redesigns the turn screen** and adds timers and an alarm, a planned pitch source, Added at times
with IBU by actual boil time, and the flow at the end of a brew day.

Read `docs/d72_turn_screen_redesign_spec.md`: §1–§11 and §15 are the promise you test against (§11 adds to
D66's permissions; `docs/d66_brew_day_spec.md` §11 is the base). `docs/COVERAGE_D72.md` maps each §15
scenario to its automated tests and ends with the **GAPs for this QA brief: start with those.**
`docs/d66_tap_through.md` says how to reach the turn screen, the batch page and the rest from Home; D72
didn't move them.

In short:
1. **Three layouts by width:** desktop (≥ 1300 px), tablet (two header rows, 48 px controls; the brewhouse
   tablets run mostly **portrait 800 × 1154**), phone (stacked header, lines as cards).
2. **Stages** (Mash, Lauter, Boil, Post Boil, …) that open by rule and stay as you set them through refreshes;
   lines with ⋮ menus; **Change amount or time…** before Start.
3. **Added at** on checks, IBU from the actual minutes to flame out; corrections logged.
4. **Timers** (the step, NEXT) and **the alarm** (banner + tone + vibration, the bell's settings, the
   wake lock), per person or per device.
5. **The pitch:** a planned source on the batch (brink → weight, lot → count, none → Selection needed), one
   pitch weight everywhere, Link a source with "linked by".
6. **Flow:** Finish the last turn → Check off Brew day? (Check off now / Not now); No brew record cleared at
   Start, and put back by Undo start.
7. **Finished turn:** "Brewed …", stages collapsed, missing items tagged; Edit to correct.
8. **Live refresh:** two people on one turn see each other ("also here") and each other's changes within
   15 s, and a refresh never overwrites what you're typing or a Saving / Not saved line.
9. **Carry-ins** 7092–7101 (spec §3).

**Expected, not a gap:** two turns can run at once (turn 2 started while turn 1 runs). The timers, NEXT and
the alarm follow only the turn on screen. Don't report that.

## Personas, tokens, data

- `auth/<persona>.json` are Playwright `storageState` files (8 hours, minted 17:26). **Don't open or print
  them.** Pass the persona name: `open(browser, 'brewer1')`.
- **Tokens:** never read, print, log or screenshot one. `lib.js` `api(page, method, url, data)` calls the API
  from inside the page.
- **No passwords.** **Never sign out, revoke, deactivate or change a seeded persona or device**, or a seeded
  person's staff code.
- **Staff codes:** make **two** users of your own as `breweryMgr` (Admin → Users & Roles): `[TEST-TEMP] QA
  Brew Staff` (`test-temp-qa-d72@rockcut-test.com`) and `[TEST-TEMP] QA Brew Staff 2`
  (`test-temp-qa-d72b@rockcut-test.com`), Brewery employees, not on the schedule, each with a **Suggested**
  staff code (`scripts/adduser.js`, `adduser2.js`, `setcode.js`, `setcode2.js` do this; the code goes to a
  file in `results/`, never to the screen). Use only these two codes on the device. **Never guess a code**
  (they're rate-limited per device). At the end deactivate both, by exact id, after reading them back
  (`scripts/deactuser.js <id>`).
- **Make your own data.** Everything you create starts with **`[TEST-TEMP]`**: brands, recipes, products,
  lots, brink yeast records, batches and notes. Products, lots and brink records as `breweryMgr`; recipes and
  batches as `brewer1` (New recipe → copy of a `[SEED]` version under a `[TEST-TEMP]` name, then swap in your
  products). You need, at least: a hop with two lots of different alpha (bittering prompt, lot-only change),
  a second hop (the 7092 swap), Whirlfloc in the recipe, a dextrose-type sugar, a bricks yeast lot and a
  pitchables lot, and a yeast record with a count in an **empty** brink.
- **Seeded rows are read only:** every `[SEED]` and reference row, the seeded batches (Altruism P1, Enos,
  Oktoberfest X1 and the rest), lots, brinks and their records. Open, read, open a dialog and cancel. **Never
  edit, check off, start a turn on, pitch from, count, plan against or delete them.** Brinks are shared: use
  one with no current record, say which, and leave it empty at the end (dump or remove your record by id).
- **Shared rows you may change, then put back:** the Brewery settings (IBU tolerance, pitch rate, slurry
  density), as `breweryMgr`. Write the values down first (Q1) and put each back right after.
- **Per-person settings:** the °P / SG toggle and the **alarm bell** are saved on the person, and the device
  has its own bell. Write each down in Q1 and put back every persona's and the device's at the end.
- **Destructive actions** (delete, deactivate, remove, un-check, undo) **only by exact id** on rows you
  created. Read the row back first and check its name starts with `[TEST-TEMP]`. **Never click Delete,
  Deactivate, Remove or Undo through a locator that could match more than one row**; use the API by id when
  in doubt.
- **At the end:** clean up what the app allows (Undo start after un-checking, then delete the batch; remove
  your yeast records; a brand with a recipe can't be deleted: list it), and list every id.
- **Scripts:** write them with the Write tool (no shell heredocs, no `rm`), in `scripts/`, and run them from
  this folder (`node scripts/run.js scripts/x.js`). `scripts/apiget.js <persona> <path>` reads an API path;
  `scripts/apicall.js <persona> <METHOD> <path> '<json>'` writes one. `lib.js` has `DESKTOP` (1366 × 768),
  `LAPTOP` (1440 × 900), `TABLET_PORTRAIT` (800 × 1154), `TABLET_LANDSCAPE` (1154 × 800), `PHONE`
  (360 × 780), `open(..., { viewport, touch: true })`, `slow(page)` and `noSidewaysScroll(page)`.
- **Time:** for timers, the alarm and the 30-minute hold, use Playwright's `page.clock` (install before the
  page loads, then fast-forward). If that doesn't work, say so rather than wait.
- **Sound, vibration, wake lock:** headless Chromium plays nothing. Instrument instead, with an init script
  before the page loads: wrap `AudioContext` / `OscillatorNode.start` to count tones, stub
  `navigator.vibrate` and `navigator.wakeLock.request` to record calls (and once make `wakeLock.request`
  reject, to see the tooltip). Matt checks the real sound, vibration and wake lock on the tablet afterward;
  say what you could only check by instrument.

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

Desktop is **1440 × 900** unless a scenario says otherwise. The brewhouse device is a **touch tablet,
800 × 1154 portrait first**, then 1154 × 800. Check **every new or changed screen at 360 px** (touch): no
sideways page scroll (the kettle-fill grid and the Targets table may scroll inside their own box), everything
reachable, phone Back closes each dialog.

## Scenarios

| # | Persona | Expected |
|---|---|---|
| Q1 | `owner`, `breweryMgr` | **Baseline, read only:** Brewery settings; the seeded batches (status, number, turns, planned source: Altruism P1 → YB2, Enos → the SL-1 lot, Oktoberfest X1 → none); the brinks (record, latest count, on hand); on hand for a few seeded lots; the °P/SG and bell settings of each persona you'll use and of `breweryDevice`. Diff it all at the end (Q14). |
| Q2 | `breweryMgr`, `brewer1` | **Your data** (see "Make your own data"): your products, lots, brink record with a count, two staff users with codes; a `[TEST-TEMP]` recipe, published; batches: A (2 turns, brew day today), B (1 turn, today), C (1 turn, a past brew day, for the late-brew question), D (1 turn, for No brew record). List the ids. |
| Q3 | `brewer1` | **Desktop layout and stages** (§4): A turn 1 at 1440: header and Targets open, the open-stage rules, the Now chip; collapse Boil, open Mash, wait through refreshes: kept. Before Start: ⋮ Change amount or time… saves; Check disabled with its reason. Start; every stage and line; ⋮ menus. |
| Q4 | `breweryDevice` + your codes | **Tablet** at 800 × 1154 then 1154 × 800, touch: two header rows, Targets one line, 48 px targets (measure), ⋮ "Asks for a staff code", the code dialog with the on-screen keyboard space (does it hide the field?). Start/Join with code 1; Hand over to code 2; 30 idle minutes (clock) → the next write asks. Then **the device on a 1440 window**: the desktop layout with Hand over and staff codes (GAP). As `taproomDevice`: no turn screen (typed URL → Home). |
| Q5 | `brewer2` | **Phone** 360 × 780, touch: stacked header, timers side by side, Targets sideways table, lines as cards, the kettle-fill grid scrolls inside Lauter, nothing wider than the screen; every dialog (Change, Pitch, Link a source, Check off Brew day?, History, the code dialog) fits and phone Back closes it; Back from the turn with a Not saved line asks. |
| Q6 | `brewer1` | **Added at and IBU** (§5): Boil started (backdate it), check a bittering hop with Added at a few minutes after: minutes to flame out and IBU on the line; Correct Added at later: IBU drops, Turn log says "Changed … added at: … → …"; record flame out: minutes and IBU update; Added at 30 min in the future, before the start, and 24 h after: refused with sentences. Targets bar, batch page and Brew Log IBU agree. |
| Q7 | `brewer1`, `breweryDevice` | **Timers and alarm** (§6), clock + instruments: "BOIL · 60 MIN / … left", NEXT; bell on → banner and tone 1 min before an addition, repeating until Dismiss; not again on reload; "Boil done"; "… over" in amber. `brewer1`'s bell cycle (slashed → outline → filled → off), saved, the same in a second browser; filled requests the wake lock, re-requests after the page is hidden and shown, tooltip when refused. The device's filled bell while a code is held whose person's bell is off: still rings and asks for the wake lock. "Tap to turn on alarms" before any gesture. |
| Q8 | `brewer1`, `breweryDevice` | **The pitch** (§7, 7093, 7096): batch page Yeast → Planned source → your brink: the weight in the header targets, Post Boil, the Pitch form and the Brew Log all agree; a brink with no count: "Count needed"; cleared: "Selection needed" in all three. On the device (code) change it on Post Boil to your pitchables lot: the count; Pitch opens on it. Code 1: Pitch → No record 20 lb; code 2: Link a source → your brink: pitched by 1, linked by 2; History line. Link to a bricks lot: asks how many, nothing filled in, the 20 lb record not replaced without it. The recipe editor's Yeast "Est. slurry lb" tooltip. The Gantt batch dialog: nothing moves while the planned source loads (also on `slow`). |
| Q9 | `brewer1` | **Flow** (§10): finish A's turn 2 (the day's last) → "Check off Brew day?" → Check off now: checked today, Fermenting. B: Not now → "Brew day not checked off · Check off" on header and batch page; Check off works from there. C (past brew day): Check off now asks the late-brew question first (GAP). D: check off its brew-day step with no turn → No brew record; Start turn 1 clears the marks, History keeps the approval; Undo start puts them back. |
| Q10 | `brewer1`, `breweryMgr`, device | **Finished turn** (§4.5): A turn 1: no timers, "Brewed …–…", stages collapsed, "N reading(s) not recorded"; Edit → ⋮ menus; a correction saves and logs; Edit off. **The pressed Edit button is filled green** (`contained`), not pale: screenshot it after the transition settles. On the device each correction asks a code. |
| Q11 | `brewer1`, `brewer2` + device | **Two people** (§9, 7101): device (code 1) and `brewer2` on a phone on one turn: "also here" on each; a check on the device shows on the phone within 15 s without reload; brewer2's half-typed reading kept through the refresh; a Saving / Not saved line never overwritten. Both open Change on the same checked line: the second save gets "… changed this line at HH:MM. It shows what it is now." One person in Edit on a finished turn while the other's screen refreshes. |
| Q12 | device (or `brewer1`), `slow` | **Slow network:** Saving / Not saved / Retry on a check, a reading and a correction; a double tap writes once (check the lot's movements); offline → Not saved; Retry after reconnect saves once; leaving with Not saved asks. |
| Q13 | as each needs | **Carry-ins and screen steps with no spec:** 7092 (Hop B → Change… → Hop A → Check: line, History, batch page, Brew Log say Hop A; Hop A used +, Hop B unchanged; another batch's Need and flags unchanged), 7094 (bittering prompt Yes **tapped twice quickly**: one draft, "Draft … made · Open", one Turn log line; No on another turn stays gone after reload, "kept"), 7095 (Make a draft from a batch/turn: used amounts unscaled, Whirlfloc whole), 7097 (lot-only change sentence; Save with no change writes nothing), 7098 (14.22 and 14.2 °P as typed in Turn log, History, batch Log, Brew Log), 7099 (device: no Recipe button), 7100 (360 px Edit Batch → Back closes it), "Show Brew Log" at 1366. **Who** (§11 table): every ✓ in UI and API, every – absent in UI and 403 in API (`bartender1`, `barMgr`, `office1`, `taproomDevice`); the bittering answer and Make a draft are people only. |
| Q14 | `owner` | **Your own hunt, then the diff.** Hunt: Back during a save; two tabs on one turn; the batch moved on the Gantt while a turn is open; a stage collapsed while its line is Saving; the bell changed in one tab while the other rings; the clock across midnight Denver during a boil. Then diff against Q1: nothing seeded changed; settings, °P/SG and bells back; list every id, clean up, deactivate your two users by id. |

## ⚠ LIMITATIONS: look hard here

- **Numbers:** the pitch weight, IBU by Added at, expected OG that disagree between the turn screen, the
  Targets bar, the batch page and the Brew Log.
- **Saving:** a value that isn't what's stored after a reload; a lost save or a silent overwrite (live
  refresh especially); Saved shown for a write that failed.
- **Stock:** a check, un-check, correction, swap or pitch that moves the wrong amount, the wrong lot, twice,
  or never.
- **Who:** a button shown to someone the API refuses, or the reverse; the device acting without a code or as
  the wrong person.
- **Seeded data:** any change to a `[SEED]` or reference row, a seeded brink, or a shared setting left
  changed.
- **Layouts:** anything wider than the screen, a target under 48 px on the tablet, a dialog hidden by the
  on-screen keyboard. Long-press and the keyboard are simulated here: say so.
- Local only: no email, push or service worker; no real speaker, vibration motor or screen sleep.

## Progress log (keep it current)

A live panel reads `results/progress.log`. Append one line at a time (`>>`), in exactly these forms and
nothing else:

```
[3/14] Q3 START desktop layout and stages as brewer1
GAP 2 should-fix Q3 Boil reopens after a refresh
[3/14] Q3 PASS 11 checks
[4/14] Q4 FAIL see gap 3
DONE pass | pass with gaps | fail
```

Write `START`, then `PASS`, `FAIL` or `PARTIAL`, for each. Write a `GAP` line as soon as you find one,
numbered as in your report, with `must-fix`, `should-fix` or `minor`. `DONE` is last, after the report. No
tokens, codes, cookies or personal data.

## Report

`results/d72_qa_report.md`: the date, personas used, ids made and cleaned up; a summary table; each gap as
path → expected → observed → repro with its size; scenarios passed; what you couldn't test (and what only by
instrument). Reproduce a gap once from scratch before you report it. Say what you drove through the UI and
what only through the API.

**Must-fix** means any of: a 500, crash or hang; a stored value that differs from what was entered; a lost
save or a silent overwrite; stock moved wrong, twice, lost or below zero; a calculation wrong by the spec's
rules or different between screens; an action the UI offers but the API refuses (or the reverse), or
anything visible or doable by someone who shouldn't; the device writing without a code; data lost or changed
silently, **including any seeded row** or a shared setting; a main path not working.
