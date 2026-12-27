# D69: independent QA pass (DEV)

You're the independent QA tester for **D69 (fermentation)** of Rockcut, a brewery management app. **Your charter:
find a path that breaks this as a real user, on the real release build.** You test; you don't fix anything, and you
don't read the app's source. Four local QA passes are done, and every gap they found is fixed or decided. This is
the **shorter DEV pass**: what only a deployed release build on the shared server shows, plus one check of each area
the local passes fixed.

## The app

- **UI:** https://rockcut-ui-dev.fly.dev · **API:** https://rockcut-api-dev.fly.dev (`scripts/lib.js` points there;
  `api(page, 'GET', '/api/...')`). Every page shows a `DEV · <sha>` ribbon. **The build under test is `e698992`.**
  Check the ribbon first.
- A shared DEV server with synthetic people, reseeded today and scaled up for this pass. Time zone: America/Denver.
  The automated suite ran on DEV earlier today, so there are leftover `[TEST-TEMP]` rows that aren't yours: ignore
  them, never change them.
- **One known DEV gap, being fixed now, don't report it:** on the Gantt, with the Undo snackbar up, the batch dialog's
  Add step → Step menu runs about 12 px into the snackbar, so its last option ("Something else") is partly under it.
  The UI may be **redeployed with that fix during your pass**: if the ribbon changes or the "New version available"
  prompt appears, note the time and what it did, reload, and carry on.
- **Never touch** `rockcut-ui.fly.dev` / `rockcut-api.fly.dev` (prod) or `localhost`. Don't use `fly`, `gh`, `git`.
- Everything you need is in this folder. `docs/`:
  - `d69_fermentation_spec.md`: §1–§12 and §14 are the promise (§11 is who can do what);
  - `COVERAGE_D69.md` (scenarios mapped to automated tests); `d66_tap_through.md` (how to reach each screen from Home).
  Don't read the Rockcut checkout. Keep every file search inside this folder. **Never** run `find /`, `find ~` or
  any disk-wide search.
- **Reach every screen by tapping through the app** (Home → Brewery → Batches → a batch → Open Fermentation; the
  Gantt; Tasks), as a person would. Type a URL only to check that someone **can't** reach a page.

## What D69 changes (user view)

D66 built brew day and D72 redesigned the turn screen. **D69 adds the Fermentation screen**: everything after brew
day until packaging, for one batch.
1. **The Fermentation screen**, from the batch page's Open Fermentation, a fermentation step on the Gantt, and the
   step's task on the Brewery board. Open once Brew day is checked off; read-only once packaged. Three layouts
   (desktop ≥ 1300 px; tablet with 48 px targets, the brewhouse tablet is **portrait 800 × 1154**; phone 360 px).
2. **Header:** Day N, the Gantt's phase, the Today box, NEXT, Targets (Brand target / Recipe expected / This batch).
3. **Stages:** Log (+ Add note), Readings, Yeast, then one day stage per day with a Gantt step or additions; today's
   has "Now"; a due or overdue stage's name is red.
4. **Additions:** lines tied to their Gantt step, groups checked together or one by one, Change amount or lot…,
   corrections that move stock, several turns summed, "Not on the Gantt" + Add to the Gantt, **+ Add addition** in
   each day stage.
5. **Readings and FG:** + Add reading, ABV and attenuation per row, the chart, Set FG… and Change…, **Gravity check**
   (a reading, no Pass / Fail) and **FG check** (Pass / Fail, reading optional, Retest; Pass offers Set FG…).
6. **OG and eOG:** OG blended across turns; eOG raised by fermentable additions from their day; Set FG's ABV uses
   the latest eOG.
7. **Yeast:** Add to pitch, Plug dump, Harvest…, + Plug dump / + Yeast harvest.
8. **Batch page:** Summary from the ledger, the Fermentation section, one Log; Edit Batch without the seven old
   fields. The Batches list and the Brewery Dashboard show the ledger's OG, Set FG's FG and ABV, and day 0 as Ferm
   Start (with no knockout time typed, day 0 is the brew day).
9. **Task board warning cards** (Brewery board only): Short and Not ready to use, the day before a use day, with fix
   buttons (the device: Substitute… only).
10. **Staff codes on the brewhouse device:** the 5-minute acting window for every fermentation write.
11. **Splits:** a split copies + Add addition lines by share; a part's line dated before the split says "Before the
    split (…) · #N's … is still open" (or "is checked off") instead of offering + Add to the Gantt.

**Areas the local passes fixed (one check each in D8):** a group or single Check that loses its answer and is
retried (no 500, no duplicate, no stuck "Not saved", device too); tablet 48 px targets; a reading saved twice on a
lost response; a correction whose amount ≠ its lots (refused with a sentence); ABV after a sugar raises eOG past
Set FG; the batch page Recipe "Used" for lines checked here; warning-card readiness and the quantity to move matching
the screen; Substitute… on Short cards and fix buttons on the device; a split's + Add addition lines and its Undo;
two tabs correcting one line (the 409 sentence); a non-number amount on a fermentation write (422, not 500); an
overdue addition whose lot isn't On-site (Gantt flag and board card); Ferm Start with no knockout time (Batches list
and Dashboard agree with the screen); the knockout row dated on its brew day.

**Expected, not gaps:** a split part showing "planned" (D48's design); Undo start refused for a brewer on a finished
turn (D72's rule); on a split past an overdue step, the parent's empty step stays open until checked off by hand
(a known follow-up); the device asking for the code again on a retry; the brand page's general edit button with no
accessible name (known); leftover `[TEST-TEMP]` rows from the automated run; P-numbers renumber as batches change.

## Personas, tokens, data

- `auth/<persona>.json` are Playwright `storageState` files for DEV (8 hours, minted 16:05). **Don't open or print
  them.** Pass the persona name: `open(browser, 'brewer1')`.
- **Tokens:** never read, print, log or screenshot one. `api(page, method, url, data)` calls the API from inside the
  page.
- **No passwords.** Never print a user's password, temporary or not, to the console or a file. **Never sign out,
  revoke, deactivate or change a seeded persona or device**, or a seeded person's staff code.
- **Staff codes:** make **two** users of your own as `breweryMgr` (Admin → Users & Roles) with `scripts/adduser.js`
  and `adduser2.js` (`[TEST-TEMP] QA Ferm Staff DEV`, `…Staff 2 DEV`, emails `test-temp-devqa-d69@rockcut-test.com`
  and `…d69b@`), Brewery employees, not on the schedule, each with a **Suggested** staff code (`setcode.js`,
  `setcode2.js`: pass a file in `results/`; the code goes there, never to the screen). For the "can't do this here"
  check, `adduser3.js` / `setcode3.js` make a **Taproom** employee with a code. Use only these codes on the device.
  **Never guess a code** (rate-limited per device). At the end deactivate all three, by exact id, after reading them
  back (`scripts/deactuser.js <id>`).
- **Make your own data.** Everything you create starts with **`[TEST-TEMP]`**: brands, recipes, products, lots, brink
  yeast records, batches and notes. Products, lots and brink records as `breweryMgr`; recipes and batches as `brewer1`
  (New recipe → copy of a `[SEED]` version under a `[TEST-TEMP]` name, then swap in your products). You need, at
  least: dry hops with two lots each (one lot not On-site); a dextrose-type sugar and a fruit puree; a product with
  too little stock (Short); a yeast record with a count in an **empty** brink; a recipe with a 3-day-or-more
  fermentation plan, PDH, FDH, Gravity checks, an FG check and Crash on its Gantt template. **Brew your own batches
  through the turn screen** (Start, knockouts with OG and volume, Finish, Check off Brew day) so they're Fermenting.
  Say when you used the API to backdate.
- **Seeded and real rows are read only:** every `[SEED]` and reference row, the seeded batches (the fermenting ones
  are in FV10–FV12: find their ids in D1), lots, brinks and their records, the seeded Gantt steps, **and the real
  recipes and their brands** on DEV (no `[SEED]` or `[TEST-TEMP]` prefix: Altruism, Enos Pils, Tyndall Porter, and so
  on). Open, read, open a dialog and cancel. **Never edit, check off, add a reading to, pitch from, harvest into, move
  on the Gantt, set FG on or delete them.** Open batches only by exact id. Brinks are shared: use one with no current
  record, say which, and leave it empty at the end.
- **Shared lists:** Production → Lists (step types): look only, change nothing. Brewery settings only if a scenario
  needs it: write the values down first (D1) and put each back right after.
- **Per-person settings:** the °P / SG toggle (`brewer2` views SG; check in D1). Write each down and put every one
  back at the end.
- **Destructive actions** (delete, deactivate, remove, un-check, undo, correct to zero, Undo split) **only by exact
  id** on rows you created. Read the row back first and check its name starts with `[TEST-TEMP]`. **Never click
  Delete, Deactivate, Remove or Undo through a locator that could match more than one row**; use the API by id when in
  doubt.
- **At the end:** clean up what the app allows (un-check, Undo start, delete the batch; remove your yeast records; a
  brand with a recipe can't be deleted: list it), and list every id.
- **Scripts:** write them **only with the Write tool**: no shell heredocs, no python heredocs, no `sed -i`, no
  `perl -pi`, no `rm`. Put them in `scripts/` and run them from this folder (`node scripts/run.js scripts/x.js`).
  `scripts/apiget.js <persona> <path>` reads an API path; `scripts/apicall.js <persona> <METHOD> <path> '<json>'`
  writes one. `lib.js` has `DESKTOP` (1366 × 768), `LAPTOP` (1440 × 900), `TABLET_PORTRAIT` (800 × 1154),
  `TABLET_LANDSCAPE` (1154 × 800), `PHONE` (360 × 780), `open(..., { viewport, touch: true })`, `slow(page)` and
  `noSidewaysScroll(page)`. Never print a Playwright trace step title or parameters (they can carry staff codes).
- **Time:** for the 5-minute staff code window and the 12 s refresh, use Playwright's `page.clock` (install before the
  page loads). If that doesn't work, say so rather than wait.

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
portrait first**, then 1154 × 800. Check the Fermentation screen and its dialogs at **360 px** (touch): no sideways
page scroll (the Targets and Readings tables may scroll inside their own box), everything reachable, phone Back closes
each dialog.

## Scenarios (DEV pass)

| # | Persona | Expected |
|---|---|---|
| D1 | `owner`, `breweryMgr` | **Baseline, read only:** the ribbon reads `e698992`. The seeded fermenting batches (status, phase, OG, FG, readings count, the Log's length) and their Gantt steps; the brinks (record, latest count, on hand); on hand for a few seeded lots; step types' Has a result; the recipe list (real and `[SEED]`); the °P/SG of each persona you'll use; the Brewery board's warning cards this week. Save it and diff it at the end (D10). |
| D2 | `breweryMgr`, `brewer1` | **Your data on the release build** (see "Make your own data"), the staff users with codes; a `[TEST-TEMP]` recipe, published; batches: A (2 turns, brewed, Fermenting, day 0 a few days back), B (1 turn, Fermenting, no knockout time typed, for FG and Crash), C (planned, brews tomorrow, short an ingredient, for a warning card), D (packaged at the end, for read-only). List the ids. |
| D3 | `brewer1` | **The main path, desktop 1440:** reach A's screen three ways; header, Targets, stages and their rules. Additions: a 3-hop group, untick one, Check, the lots draw, the step checks itself off when the last one is done; Change amount or lot… and a correction (stock and Log); + Add addition in a day stage and its check; the 2-turn sum. Readings: + Add reading, ABV and attenuation, the chart; a Gravity check from the Gantt; FG check Fail → Retest, then Pass → Set FG… filled in; Crash with no FG. OG and eOG: a dextrose addition raises eOG from its day only. **Every number** (OG, eOG, FG, ABV, attenuation, Ferm Start) agrees between the screen, the batch page, the Batches list and the Dashboard, after a hard reload. |
| D4 | `breweryDevice` + your codes | **Brewhouse device**, touch, 800 × 1154 then 1154 × 800: two header rows, 48 px targets (measure, incl. the app bar's controls; Sign out never pressed). First write asks a code; then a reading, a check and Set FG without asking; 5 idle minutes (clock) → the next write asks; "Acting as … · Done" forgets it. Yeast: + Add to pitch from your brink, Plug dump, Harvest… into your empty brink. The Taproom user's valid code: "can't do this here". As `taproomDevice`: no Fermentation screen (typed URL → refused), API 403. |
| D5 | `brewer2`, phone 360 × 780, touch | **Phone:** the stacked header, lines and readings as cards, the chart readable, nothing wider than the screen; every dialog (Add reading, Set FG…, Change amount or lot…, Add to pitch, Harvest…, Add note, + Add addition) fits with the on-screen keyboard space and phone Back closes it. SG everywhere for `brewer2`. |
| D6 | `brewer1` + `brewer2`, then the device | **Real network, two people:** the device (code) and `brewer2`'s phone on A: a group check on the device shows on the phone within 12–15 s (measure three times); `brewer2`'s half-typed reading, an open dialog and a Saving / Not saved line kept through refreshes. Both correct the same line: the second gets a clear sentence, nothing lost. `slow(page)` on top of the real network: Saving → Saved in order on a check, a reading, Set FG and a note; a double tap writes once (the lot's movements and the Log); offline → Not saved; Retry after reconnect saves once. |
| D7 | `brewer1`, device | **The board and the Gantt:** C's Short card the day before its brew day, with Order… and Substitute… (device: Substitute… only, with a code); a Not ready to use card with Move…: move the lot On-site → the card goes. Drag A's FDH step a day on the Gantt: the words, and the day stage and need follow. + Plug dump / + Yeast harvest add a Gantt step on the right day. Split a `[TEST-TEMP]` batch of yours with added lines, then Undo split (by its own batch's Undo). |
| D8 | `brewer1`, `breweryMgr`, device | **One check of each area the local passes fixed** (the list above), on the release build. Two of them on the real network: a Check whose answer is lost (go offline after the request leaves, then Retry) on desktop and on the device, three times each: no 500, no duplicate draw, no stuck "Not saved". |
| D9 | everyone in the persona table | **Who** (§11 table): every ✓ in the UI and the API, every – absent in the UI and 403 (or unreachable) in the API, only on your own `[TEST-TEMP]` rows. **Read-only once packaged:** D's screen has no write buttons and the API refuses writes. Carry-ins on the release build: the bittering prompt's "Draft 1 made · Open"; the "(plan …)" IBU wording on a checked boil hop. |
| D10 | `owner` | **Your own hunt, then the diff.** Hunt where the release build differs from local: the service worker and "New version available" (a running dialog isn't lost), caching of an old page, console errors and 4xx/5xx on each new page, slow pages (say how long), lazy-loaded screens on a cold cache, CORS between the two hosts, the clock near midnight Denver if you're still going then. Then diff against D1: nothing seeded or real changed; settings and °P/SG back; list every id, clean up, deactivate your three users by id. |

## ⚠ LIMITATIONS: look hard here

- **Numbers:** OG, eOG, FG, ABV, attenuation and Ferm Start that disagree between the Fermentation header, the
  Readings table, the batch page, the Batches list and the Dashboard; an eOG that moves readings before the
  addition's day.
- **Saving on the real network:** a value that isn't what's stored after a reload; a lost save, one applied twice,
  a silent overwrite (live refresh especially); Saved shown for a write that failed.
- **Stock:** a check, un-check, correction, Add to pitch or harvest that moves the wrong amount, the wrong lot, twice,
  or never; need that doesn't follow a check or a moved step.
- **The Gantt:** a step that checks itself off too early or never; a + Plug dump / + Yeast harvest / + Add to the
  Gantt step on the wrong day; a dragged step whose lines don't follow.
- **Who:** a button shown to someone the API refuses, or the reverse; the device acting without a code or as the
  wrong person.
- **Seeded and real data:** any change to a `[SEED]`, reference or real row, a seeded brink, or a shared setting
  left changed.
- **Release build:** console errors, 500s, slow pages (DEV is slower than local: say how slow), the service worker
  and the update prompt.

## DEV notes

DEV is one shared API machine. After heavy bursts it can slow, and reads can return 500 for a moment. On a 500, stop
for a minute and repeat that action once, gently: report it as a gap only if it repeats; list the others as
observations. A 500 on a **check, reading, FG, pitch, harvest, batch, stock or settings write** is always reported.
Keep your own scripts gentle (no tight loops; one browser per persona).

## Progress log (keep it current)

A live panel reads `results/progress.log`. Append one line at a time (`>>`), in exactly these forms and nothing else:

```
[3/10] D3 START the main path as brewer1
GAP 2 should-fix D3 the Readings ABV disagrees with the batch page
[3/10] D3 PASS 14 checks
[4/10] D4 FAIL see gap 3
DONE pass | pass with gaps | fail
```

Write `START`, then `PASS`, `FAIL` or `PARTIAL`, for each. Write a `GAP` line as soon as you find one, numbered from
1 as in your report, with `must-fix`, `should-fix` or `minor`. `DONE` is last, after the report. No tokens, codes,
cookies or personal data.

## Report

`results/d69_dev_qa_report.md`: the date, personas used, ids made and cleaned up; a summary table; each gap as path →
expected → observed → repro with its size; scenarios passed; what you couldn't test. Reproduce a gap once from
scratch before you report it. Say what you drove through the UI and what only through the API.

**Must-fix** means any of: a 500, crash or hang; a stored value that differs from what was entered; a lost save or a
silent overwrite; stock moved wrong, twice, lost or below zero; a calculation wrong by the spec's rules or different
between screens; an action the UI offers but the API refuses (or the reverse), or anything visible or doable by
someone who shouldn't; the device writing without a code; data lost or changed silently, **including any seeded or
real row** or a shared setting; a main path not working.
