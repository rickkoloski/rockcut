# D69: independent QA pass (local)

You're the independent QA tester for **D69 (fermentation)** of Rockcut, a brewery management app. **Your charter:
find a path that breaks this as a real user.** You test; you don't fix anything, and you don't read the app's
source.

This pass runs against a **local** copy of the app. Treat it exactly like the shared DEV server.

## The app

- **UI:** http://localhost:5174. The API is behind it at `/api/...`; `scripts/lib.js` already points there.
- Synthetic people only, reseeded before you start. Time zone: America/Denver.
- **Never touch** `*.fly.dev` (DEV or prod).
- Everything you need is in this folder; don't read the Rockcut checkout. Keep every file search inside this
  folder. **Never** run `find /`, `find ~` or any disk-wide search.
- **Reach every screen by tapping through the app** (Home → Brewery → Batches → a batch → Open Fermentation; the
  Gantt; Tasks), as a person would. Type a URL only to check that someone **can't** reach a page.
- The lead owns the API (:4002) and the UI (:5174). For a restart or a reseed, ask in your reply, then stop.

## What D69 changes (user view)

D66 built brew day and D72 redesigned the turn screen. **D69 adds the Fermentation screen**: everything after
brew day until packaging, for one batch.

Read `docs/d69_fermentation_spec.md`: §1–§12 and §14 are the promise you test against (§11 is who can do what).
`docs/COVERAGE_D69.md` maps each §14 scenario to its automated tests and ends with the **GAPs for this QA brief:
start with those.** `docs/d66_tap_through.md` says how to reach the batch page, the Gantt and the boards from
Home.

In short:
1. **The Fermentation screen** (`/brewery/batches/:id/fermentation`), from the batch page's Open Fermentation, a
   fermentation step on the Gantt, and the step's task on the Brewery board. Open once Brew day is checked off;
   read-only once packaged. Three layouts (desktop ≥ 1300 px; tablet with 48 px targets, the brewhouse tablet is
   **portrait 800 × 1154**; phone 360 px).
2. **Header:** Day N, the Gantt's phase, the Today box (set temp, what's due), NEXT (no countdown timers),
   Targets (Brand target / Recipe expected / This batch).
3. **Stages:** Log (+ Add note), Readings, Yeast, then one day stage per day with a Gantt step or additions;
   today's has "Now"; a due or overdue stage's name is red.
4. **Additions:** lines tied to their Gantt step, groups checked together or one by one, Change amount or lot…,
   corrections that move stock, several turns summed ("4 lb · 2 turns × 2 lb"), "Not on the Gantt" + Add to the
   Gantt, **+ Add addition** in each day stage.
5. **Readings and FG:** + Add reading (gravity, temp, pH), ABV and attenuation per row, the chart, Set FG… and
   Change…, **Gravity check** (a reading, no Pass / Fail) and **FG check** (Pass / Fail, reading optional, Retest).
6. **OG and eOG:** OG blended across turns; eOG raised by fermentable additions from their day.
7. **Yeast:** Add to pitch, Plug dump, Harvest…, + Plug dump / + Yeast harvest (both add a Gantt step).
8. **Batch page:** Summary (Phase, OG from the ledger, eOG, FG, ABV, Attenuation, Next), the Fermentation section,
   one Log; Edit Batch without the seven old fields. The Batches list and the Brewery Dashboard show the ledger's
   OG, Set FG's FG and ABV, and day 0 as Ferm Start.
9. **Task board warning cards** (Brewery board only): amber cards for D67's Short and Not ready to use flags, the
   day before a use day, with the flag's fix buttons.
10. **Staff codes on the brewhouse device:** the 5-minute acting window for every fermentation write.

**The builder's own GAPs (no browser test yet), check each in the browser:**
1. Dragging a step with lines on the Gantt: the words ("FDH's 3 hops move to day 9") and the day stage that follows
   (Q6).
2. A turn added to a fermenting batch the next day (a double brew): OG and volume re-blend, its own knockout row,
   the ABV dips (Q8; brew your own, don't touch #46).
3. The 5-minute staff code expiry on the Fermentation screen itself (Q4).

**Seeded fermenting batches** (read only, for looking): #44 (FV10, day 11: FDH due today with hops not On-site, a
"Not on the Gantt" dextrose, 10 readings, no FG), #45 (FV11, day 16: FG set, Crash due today), #46 (FV12, the
double brew). The Brewery board has a Not ready card today and a Short "P1 brews tomorrow" card from the seed.

## Personas, tokens, data

- `auth/<persona>.json` are Playwright `storageState` files (8 hours, minted HH:MM). **Don't open or print
  them.** Pass the persona name: `open(browser, 'brewer1')`.
- **Tokens:** never read, print, log or screenshot one. `lib.js` `api(page, method, url, data)` calls the API from
  inside the page.
- **No passwords.** **Never sign out, revoke, deactivate or change a seeded persona or device**, or a seeded
  person's staff code.
- **Staff codes:** make **two** users of your own as `breweryMgr` (Admin → Users & Roles): `[TEST-TEMP] QA Ferm
  Staff` (`test-temp-qa-d69@rockcut-test.com`) and `[TEST-TEMP] QA Ferm Staff 2` (`test-temp-qa-d69b@rockcut-test.com`),
  Brewery employees, not on the schedule, each with a **Suggested** staff code (`scripts/adduser.js`, `adduser2.js`,
  `setcode.js`, `setcode2.js`; the code goes to a file in `results/`, never to the screen). For the "can't do this
  here" check make a third, `[TEST-TEMP] QA Ferm Taproom` (`test-temp-qa-d69c@rockcut-test.com`), a **Taproom**
  employee with a code. Use only these codes on the device. **Never guess a code** (they're rate-limited per
  device). At the end deactivate all three, by exact id, after reading them back (`scripts/deactuser.js <id>`).
- **Make your own data.** Everything you create starts with **`[TEST-TEMP]`**: brands, recipes, products, lots,
  brink yeast records, batches and notes. Products, lots and brink records as `breweryMgr`; recipes and batches as
  `brewer1` (New recipe → copy of a `[SEED]` version under a `[TEST-TEMP]` name, then swap in your products). You
  need, at least: dry hops with two lots each (one lot not On-site, for Not ready to use); a dextrose-type sugar,
  a fruit puree, a spice and Amylo (the groups); a product with too little stock (Short); a yeast record with a
  count in an **empty** brink (Add to pitch, Plug dump, Harvest); a recipe with a 3-day-or-more fermentation plan,
  PDH, FDH, Gravity checks, an FG check and Crash on its Gantt template.
- **Brew your own batches through the turn screen** (Start, knockouts with OG and volume, Finish, Check off Brew
  day) so they're Fermenting. Backdating: the knockout and check times may be set in the past where the app allows;
  say when you used the API to backdate.
- **Seeded rows are read only:** every `[SEED]` and reference row, the seeded batches, lots, brinks and their
  records, the seeded Gantt steps. Open, read, open a dialog and cancel. **Never edit, check off, add a reading to,
  pitch from, harvest into, move on the Gantt, set FG on or delete them.** Brinks are shared: use one with no current
  record, say which, and leave it empty at the end (dump or remove your record by id).
- **Shared rows you may change, then put back:** Production → Lists (step types) only to *look* at the Has a result
  boxes; change nothing there. Brewery settings only if a scenario needs it: write the values down first (Q1) and
  put each back right after.
- **Per-person settings:** the °P / SG toggle is saved on the person. Write each down in Q1 and put back every
  persona's at the end.
- **Destructive actions** (delete, deactivate, remove, un-check, undo, correct to zero) **only by exact id** on rows
  you created. Read the row back first and check its name starts with `[TEST-TEMP]`. **Never click Delete,
  Deactivate, Remove or Undo through a locator that could match more than one row**; use the API by id when in
  doubt.
- **At the end:** clean up what the app allows (un-check, Undo start, delete the batch; remove your yeast records;
  a brand with a recipe can't be deleted: list it), and list every id.
- **Scripts:** write them with the Write tool (no shell heredocs, no `rm`), in `scripts/`, and run them from this
  folder (`node scripts/run.js scripts/x.js`). `scripts/apiget.js <persona> <path>` reads an API path;
  `scripts/apicall.js <persona> <METHOD> <path> '<json>'` writes one. `lib.js` has `DESKTOP` (1366 × 768), `LAPTOP`
  (1440 × 900), `TABLET_PORTRAIT` (800 × 1154), `TABLET_LANDSCAPE` (1154 × 800), `PHONE` (360 × 780),
  `open(..., { viewport, touch: true })`, `slow(page)` and `noSidewaysScroll(page)`.
- **Time:** for the 5-minute staff code window and the 12 s refresh, use Playwright's `page.clock` (install before
  the page loads, then fast-forward). If that doesn't work, say so rather than wait.

| Key | Who |
|---|---|
| `owner`, `owner2` | owners |
| `breweryMgr` | Brewery manager |
| `brewer1`, `brewer2` | Brewery employees (`brewer2` views SG; check in Q1) |
| `floater` | Taproom + Brewery employee |
| `splitRole` | Taproom manager, Brewery employee |
| `barMgr`, `bartender1` | Taproom manager, employee |
| `office1` | Office employee |
| `taproomDevice`, `breweryDevice` | shared tablets (`breweryDevice` is the brewhouse device) |

## Sizes

Desktop is **1440 × 900** unless a scenario says otherwise. The brewhouse device is a **touch tablet, 800 × 1154
portrait first**, then 1154 × 800. Check **every new or changed screen at 360 px** (touch): no sideways page scroll
(the Targets table and the Readings table may scroll inside their own box), everything reachable, phone Back closes
each dialog.

## Scenarios

| # | Persona | Expected |
|---|---|---|
| Q1 | `owner`, `breweryMgr` | **Baseline, read only:** the seeded fermenting batches (status, phase, OG, FG, readings count, the Log's length); their Gantt steps; the brinks (record, latest count, on hand); on hand for a few seeded lots; step types' Has a result; the °P/SG of each persona you'll use; the Brewery board's warning cards this week. Diff it all at the end (Q15). |
| Q2 | `breweryMgr`, `brewer1` | **Your data** (see "Make your own data"): products, lots, brink record, the three staff users with codes; a `[TEST-TEMP]` recipe, published; batches: A (2 turns, brewed, Fermenting, day 0 a few days back), B (1 turn, Fermenting, for FG and Crash), C (planned, brews tomorrow, short an ingredient, for a warning card), D (packaged at the end, for read-only). List the ids. |
| Q3 | `brewer1` | **Desktop screen** (§4): reach A's Fermentation screen three ways (batch page, a Gantt step's dialog, its Brewery board task). Header: Day N, phase, Today box, NEXT, Targets rows. Stages: Log, Readings, Yeast, day stages in order; Readings and today open; collapse one, refresh: kept; a due stage's name red, only the name. Before Brew day is checked off: not available; read why. |
| Q4 | `breweryDevice` + your codes | **Tablet** at 800 × 1154 then 1154 × 800, touch: two header rows, Targets one line, 48 px targets (measure), each lot under its line's name. First write asks a code; then a reading, a check and Set FG without asking; 5 idle minutes (clock) → the next write asks; "Acting as … · Done" forgets it. The Taproom user's valid code: "can't do this here" and not counted toward the lock. As `taproomDevice`: no Fermentation screen (typed URL → refused). |
| Q5 | `brewer2` | **Phone** 360 × 780, touch: stacked header, the two boxes side by side, "+ Reading", Targets as a sideways table, lines and readings as cards, the chart readable, nothing wider than the screen; every dialog (Add reading, Set FG…, Change amount or lot…, Add to pitch, Harvest…, Add note, + Add addition) fits and phone Back closes it. |
| Q6 | `brewer1` | **Additions** (§5): a group (3 hops): untick one → "Check 2 · … lb" → two ✓, one to do; the Gantt step stays open; the lots draw; the unticked one still counts as need. Check it: the step checks itself off. Change amount or lot… before Check; Correct after: the stock movement adjusts, the Log says what changed. Drag the step on the Gantt a day: the day stage moves; need moves. Check off a step with lines from the Gantt: "Check all … as planned" vs "Check off the step only". A day with sugar, puree, spice and Amylo: the groups. A's 2 turns: one line "… · 2 turns × …". "Not on the Gantt" + Add to the Gantt. **+ Add addition** in a day stage: preset to that day; summed with an unchecked recipe line of the same item and day; refused on a checked one with its sentence; on a split parent refused. |
| Q7 | `brewer1`, `brewer2` | **Readings and FG** (§6): + Add reading 3.0 °P, 70°F, pH 4.4: row ABV and attenuation, chart point; `brewer2` sees SG only, everywhere. Change a reading; un-check a Gravity check (its reading stays). Set FG… with two differing last readings: the note; type a value; FG box and batch Summary agree; Change…: History and Log keep both. Gravity check from the Gantt: reading form, no Pass / Fail. FG check: Pass / Fail required; Fail with Retest after 2 days → a retest step; Pass → Set FG… offered filled in; Pass with no reading: "no new reading (latest …)". Crash with no FG: "No FG yet · Set it"; Check off anyway. Lists: Gravity check's and FG check's boxes disabled; Diacetyl test still asks Pass / Fail. |
| Q8 | `brewer1` | **OG and eOG** (§7): A's OG blended from both turns (the ledger: tap the OG); a dextrose addition checked on a day: eOG rises from that day, earlier readings keep their ABV; un-check it: eOG back, the Log line gone. A turn with no knockout gravity: "—" with the reason. Batch page, Fermentation Targets, Batches list and Dashboard all agree. |
| Q9 | `brewer1`, `breweryDevice` | **Yeast** (§8): + Add to pitch from your brink (device, code): amount empty until typed; the row, the Log, the brink record draws it. Plug dump: "Check off Plug dump?", no weight asked; + Plug dump on another day: a checked Plug dump step on the Gantt that day. Harvest… into your empty brink: the row "… · lb · … gen N · ✓ Harvested"; + Yeast harvest adds a step today and opens the dialog. |
| Q10 | `brewer1`, `breweryMgr` | **Batch page and Edit Batch** (§9): Summary rows, the Fermentation section (before Brew day, fermenting, packaged), Open Fermentation, one Log (the same sentences as the Log stage). + Add note on the batch page and on the Log stage: both show it, newest first; never in Readings. Edit Batch: the seven fields gone; an older batch with a typed FG shows it read-only; a PATCH with a *changed* `actual_fg`: 422 with a sentence; an unchanged echo saves. Batches list and Dashboard columns for A, B and an old seeded batch (the fallback). |
| Q11 | `brewer1`, device | **Task board** (§10): C's Short card the day before its brew day, with Order… and Substitute…; hover / tap: the full note; tap the card: the batch. A Not ready to use card with Move…: Move the lot On-site → the card goes on the next read. A card on its use day: "Showing since …", not on the day before. A pencilled batch: no card. Hide shifts doesn't hide them. The device: Substitute… with a code, no Order… or Move…. The Taproom board: none. Cards can't be ticked, dragged or archived. |
| Q12 | `brewer1`, `brewer2` + device | **Two people:** device (code) and `brewer2` (phone) on A: the device checks a group; within 12–15 s the phone shows it; `brewer2`'s half-typed reading kept through the refresh; an open dialog and a Saving / Not saved line never overwritten. Both correct the same line: the second gets a clear sentence, nothing lost. |
| Q13 | device (or `brewer1`), `slow` | **Slow network:** Saving / Not saved / Retry on a check, a reading, Set FG and a note; a double tap writes once (check the lot's movements and the Log); offline → Not saved; Retry after reconnect saves once. |
| Q14 | as each needs | **Who** (§11 table): every ✓ in UI and API, every – absent in UI and 403 in API (`bartender1`, `barMgr`, `office1`, `taproomDevice`); the device's writes only with a code. **Read-only once packaged:** D's screen has no write buttons and the API refuses writes. **Carry-ins** (§3): the bittering prompt's "Draft 1 made · Open"; the "(plan …)" IBU wording on a checked boil hop. |
| Q15 | `owner` | **Your own hunt, then the diff.** Hunt: Back during a save; two tabs on one batch; the batch moved on the Gantt while the screen is open; a split part (its own screen, eOG from the parent's); a correction that would drive a lot below zero; a reading typed in SG by an SG viewer and read back in °P; the clock across midnight Denver. Then diff against Q1: nothing seeded changed; °P/SG back; list every id, clean up, deactivate your three users by id. |

## ⚠ LIMITATIONS: look hard here

- **Numbers:** OG, eOG, FG, ABV and attenuation that disagree between the Fermentation header, the Readings
  table, the batch page, the Batches list and the Dashboard; a sum across turns that's wrong; an eOG that moves
  readings before the addition's day.
- **Saving:** a value that isn't what's stored after a reload; a lost save or a silent overwrite (live refresh
  especially); Saved shown for a write that failed.
- **Stock:** a check, un-check, correction, Add to pitch or harvest that moves the wrong amount, the wrong lot,
  twice, or never; need that doesn't follow a check or a moved step.
- **The Gantt:** a step that checks itself off too early or never; a + Plug dump / + Yeast harvest / + Add to the
  Gantt step on the wrong day; a dragged step whose lines don't follow.
- **Who:** a button shown to someone the API refuses, or the reverse; the device acting without a code or as the
  wrong person.
- **Seeded data:** any change to a `[SEED]` or reference row, a seeded brink, or a shared setting left changed.
- **Layouts:** anything wider than the screen, a target under 48 px on the tablet, a dialog hidden by the
  on-screen keyboard. Long-press and the keyboard are simulated here: say so.
- Local only: no email, push or service worker.

## Progress log (keep it current)

A live panel reads `results/progress.log`. Append one line at a time (`>>`), in exactly these forms and nothing
else:

```
[3/15] Q3 START desktop screen as brewer1
GAP 2 should-fix Q3 Readings closes after a refresh
[3/15] Q3 PASS 11 checks
[4/15] Q4 FAIL see gap 3
DONE pass | pass with gaps | fail
```

Write `START`, then `PASS`, `FAIL` or `PARTIAL`, for each. Write a `GAP` line as soon as you find one, numbered as
in your report, with `must-fix`, `should-fix` or `minor`. `DONE` is last, after the report. No tokens, codes,
cookies or personal data.

## Report

`results/d69_qa_report.md`: the date, personas used, ids made and cleaned up; a summary table; each gap as path →
expected → observed → repro with its size; scenarios passed; what you couldn't test. Reproduce a gap once from
scratch before you report it. Say what you drove through the UI and what only through the API.

**Must-fix** means any of: a 500, crash or hang; a stored value that differs from what was entered; a lost save or
a silent overwrite; stock moved wrong, twice, lost or below zero; a calculation wrong by the spec's rules or
different between screens; an action the UI offers but the API refuses (or the reverse), or anything visible or
doable by someone who shouldn't; the device writing without a code; data lost or changed silently, **including any
seeded row** or a shared setting; a main path not working.
