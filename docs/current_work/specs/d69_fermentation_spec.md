# D69: Fermentation — Spec

**Status:** APPROVED (Matt, 2026-12-24). Scoping was done in chat with `d69-scope` on 2026-12-23; the five open
questions were answered on 2026-12-24, and the spec review added decision 41 (FG check). Section 2 points to Matt's
decisions (1–43, recorded with his words in the scoping notes); section 15 lists the lead's assumptions L1–L20,
approved (L14 as amended by decision 41).
**Series:** D66 brew day, D67 planned need, D68 recipes, D70 QA gate, D71 per-worker test users and D72 turn screen
redesign are complete on `develop` → **D69 fermentation**. **D66, D67, D68, D72 and D69 go to prod together, after
D69** (from a tag on `main`, on Matt's go). D73 = brite additions (after the release). Next new ID: **D74**.
**Branch:** `d69-fermentation`, cut from `develop` @ `384aa71d` (the notes commit `b19a867e` is on it).
**Concepts:** 11_production, 13_recipes, 10_brewery_tasks.
**Record of scoping:** `planning/d69_fermentation_scoping_notes.md` (decisions 1–40 with Matt's words; §1 is what the
code does today, checked 2026-12-23).
**Mock (Matt approved on all devices, decision 30):** `reference/d69_fermentation_screen_mock.html` (local only,
git-excluded; open it in a browser). Views: Desktop 1440, Brewhouse tablet 800 × 1154, Phone 360, Dialogs 1–11,
Task board, Batch page. The example batch is #57 Crusher in FV3, two turns brewed Tue 12/15, on day 8.

Words to use in the UI and the code's user-facing text (Matt): **FG** (never "final FG"), **Yeast** (the stage),
**Add to pitch** (never "top-up"), **Plug dump**, **Yeast harvest**, **eOG**.

## 1. Why

After brew day the record goes quiet. Dry hops and fermenter additions are greyed out on the turn screen ("Later
(D69)") and drawn by hand with Record movement (D67 L5); readings, FG and ABV are typed into Edit Batch; the
Gravity check step asks Pass / Fail of a number that is just a number; and D67's ingredient warnings show only on
the Gantt.

D69 gives each batch **one Fermentation screen**, built from D72's blocks, where the cellar work is recorded the
way brew day is: additions checked off from their lots and tied to the Gantt's steps, readings with ABV and
attenuation, the brewer's FG, the eOG when a turn or sugar goes in later, and the yeast work (Add to pitch, plug
dumps, harvests). The batch page and Edit Batch then read from that record, and the Brewery task board warns the
day before an ingredient isn't ready or is short.

D69 finishes the series, so it also carries D72's last gaps (§3) and holds the prod release.

## 2. Decisions (Matt)

All in `planning/d69_fermentation_scoping_notes.md` §2, numbered there; this spec cites them by number.

| # | In short | Spec |
|---|---|---|
| 1 | One Fermentation screen per batch, D72's pieces, opened from the batch page, Gantt step, board task and brewhouse device | §4 |
| 2 | Brite additions → D73; no several planned pitch sources | §13 |
| 3 | Recipe line days tie to the Gantt step; moving the step moves the line and its need; check-off asks about its lines | §5.1 |
| 4–5 | A dry hop is one group with one Check; an unticked hop stays to do and keeps the step open | §5.2 |
| 6 | Up to three groups a day (dry hops, fermentables, spices); each process aid its own check | §5.2 |
| 7 | One summed line per item and day across turns; brewed turns only | §5.3 |
| 8–9 | FG is the brewer's call: Set FG…, changeable until packaged, Crash reminder never blocks, a small chart | §6.3 |
| 10, 38, 41 | Gravity check takes a reading, no Pass / Fail; the new **FG check** takes a reading and Pass / Fail (the last check before Crash). Diacetyl test keeps Pass / Fail | §6.4 |
| 11–16 | ABV per reading on the eOG in force then; ABV column ABV only; % attenuation; "FG"; no FG explainer; ABV stated, no "≈" | §6.1–6.2 |
| 17 | Gravity in the viewer's unit only, everywhere; no Brewery default | §6.1 |
| 18 | Add reading dialog (gravity, temperature, pH, time, note, live ABV · attenuation) | §6.1 |
| 19–20 | Each turn on its own row; retroactive OG blends each turn's knockout by extract | §7 |
| 21–26, 37 | The Yeast stage: Add to pitch, plug dumps (never weighed), harvests (D64's dialog unchanged), several of each, Yeast stage only; "+ Plug dump" / "+ Yeast harvest" add the step to the Gantt | §8 |
| 27–28 | A red stage name when due or overdue; a fixed header through Targets, Targets minimizable | §4 |
| 29 | Show the Gantt's phase; `status` stays as it is | §4.2 |
| 30 | The mock is approved on all devices | §4 |
| 31–32 | D67's warnings as amber cards on the Brewery board the day before, moving to the use day; short words, detail on hover | §10 |
| 33, 36 | Batch page: Fermentation section, Summary FG and ABV from Set FG, the mock's batch page view | §9 |
| 34 | Edit Batch loses seven typed fields; existing values stay read-only | §9 |
| 35 | Fermentation timers and server push are dropped | §13 |
| 39 | "Set FG…" keeps its ellipsis | §6.3 |
| 40 | Staff codes on the brewhouse tablet use the 5-minute acting window | §11 |
| 41 | Two step types: Gravity check (reading only) and FG check (Pass / Fail, reading optional; a Pass offers Set FG…) | §6.4 |
| 42 | **+ Add note** on the Fermentation screen's Log stage: a note with no reading | §4.3 |
| 43 | **+ Add addition** in each day stage: an unplanned line on this batch only | §5.2 |

Already decided before scoping (Matt, 2026-12-21): one pitch per batch; one pitch from several brinks; another
pitch after a slow start (Add to pitch); a source is a brink or a Mother lot; one planned source per batch (D72).

## 3. Stop 0: carry-ins

From `stepwise_results/d72_turn_screen_COMPLETE.md`, "DEV QA recheck 1", and the notes §7.

| # | Size | What D69 does |
|---|---|---|
| 1 | minor (gap 13) | After Yes on the bittering prompt the line reads "Draft Draft 1 made · Open". **Matt, 2026-12-24 (replaces D72 decision 25's "Draft v1.3"):** the draft's own label, "Draft 1 made · Open" ("that wording is fine, keep Draft 1"); a renamed draft "Draft Citra short made · Open"; one published since "Draft published as v1.3 · Open". A draft has no version number until it is published. |
| 2 | minor (option B) | A checked boil hop always shows its plan figure in brackets. Before the boil time is known: "Boil · 60 min · 21 IBU (plan 16.8)" on the scheduled minutes; after, the full form (`turn/lineText.ts` `hopDetail`). |
| 3 | check | Matt, on a Samsung tablet on DEV during D69's gate: the turn screen's alarm sound, vibration and screen wake lock. Result recorded in the COMPLETE doc. |

## 4. The Fermentation screen (decisions 1, 27–30)

One screen per batch (a split part has its own, L13), at `/brewery/batches/:id/fermentation`. It opens from:
- the batch page's **Open Fermentation** button (§9);
- a fermentation step on the Gantt (its dialog gains **Open the Fermentation screen**; Dialogs panel 3);
- the step's task on the Brewery board (the same link);
- the brewhouse device (the batch page and the Gantt, as above).

It is available once Brew day is checked off (the batch is Fermenting) and stays open, read and correct, until the
batch is packaged; after that it is read-only (L1).

### 4.1 Layouts
The same three widths as the turn screen (D72 decision 16; breakpoint 1300 px): desktop, tablet (the brewhouse
tablet portrait 800 × 1154 is the reference), phone (360 px). As mocked: the tablet uses D72's two-row header and
48 px targets, with each line's lot under its name; the phone stacks the header with the two boxes side by side,
opens Targets as a sideways table, and shows lines and readings as cards.

### 4.2 Header (fixed, decision 28)
Title, the two black boxes and Targets stay at the top; the stages scroll under them.
- **Title row:** batch number and brand, tank, "Day N" (from the first brew day, L2), the **Gantt's phase**
  (decision 29, from `TankStatus.phase_on/3`), the Fermenting chip, and **+ Add reading** (the primary button; "+
  Reading" on the phone).
- **Today box:** "DAY 8 · DIACETYL REST · 70°F SET", then what is due today ("FDH due today", "Citra 6 · Mosaic 4 ·
  El Dorado 2 lb") or "Nothing due today". The set temperature is the latest Set temp step done.
- **NEXT box:** the next undone Gantt step and when ("Crash · Sat 12/26 / day 11 · set 34°F · in 4 days"). No
  countdown timers (decision 35).
- **Targets** (D72's targets table): rows **Brand target**, **Recipe expected**, **This batch**; columns OG, eOG,
  FG, ABV, IBU, volume in the tank. "This batch": OG "measured" (§7), eOG with what raised it ("+ dextrose day 6"),
  FG "latest · FG not set" until Set FG, ABV "6.9 % on latest" (decision 16). Open by default on desktop,
  minimized to one line on the tablet and phone; remembered for the session (D72 L2).

### 4.3 Stages
D72's Stage (caret, summary, chip, open state). Order: **Log**, **Readings**, **Yeast**, then one **day stage**
per day with a Gantt step or recipe additions, in day order (plug dumps and harvests only in Yeast, decision 25).
- **Open by default:** Readings and today's stage (green "Now" chip and border, as on D72); others closed; as set
  by the person after that (D72 L2).
- **A red stage name** when something in it is due today or overdue and not done (decision 27). Only the name turns
  red.
- **A day stage's summary** shows its Gantt step and state: "Day 3 · PDH · FV3 · ✓ Checked off 12/18", "Day 11 ·
  Crash" with "No FG yet · Set it" when FG isn't set (decision 9b), "Day 9 · Rouse" for a step with no lines.
- **Log** (newest first): readings, check-offs (with lots and Added at), corrections, Add to pitch, plug dumps,
  harvests, Set FG and its changes, eOG changes ("eOG 15.2 → 15.6 °P"), notes; written by D72's sentence writer
  (`Production.TurnSentences`), the same sentences in History and the batch page's Log.
  - **+ Add note** (decision 42) at the top of the Log stage, on every layout: a note about the beer with no
    reading (what the old ferm log's gravity check rows were often used for). It's D66's batch-page Add note: the
    same batch Log entry, so it shows on both screens; never in the Readings table or chart. On the brewhouse
    device it asks for a staff code (5-minute window).

### 4.4 Live refresh
D72's 12 s refresh with its rules (never over a field being typed, an open dialog, or a Saving / Not saved line;
D72 L11).

## 5. Additions (decisions 3–7)

### 5.1 Tied to the Gantt step (decision 3)
- A batch's **dry hop** lines (section `hop_dry`) and **fermenter** lines (`use: "fermenter"` sugar, fruit, spice
  and process aid lines) attach to the batch's **addition step** on the line's day. An addition step is any step
  whose type has the new `addition` behavior; the seeded PDH, FDH, Dry hop, Addition, Amylo and Fining types get it
  (§12, L3).
- **Which step:** the batch's addition step on that day; with more than one, the one whose name matches the kind
  (a dry hop line to PDH / FDH / Dry hop, any other to Addition, Amylo or Fining), then the first by time (L4). A
  line with no addition step on its day shows in its day stage marked **"Not on the Gantt"** with **+ Add to the
  Gantt** (adds an Addition or Dry hop step that day, D48's add step); it can be checked off either way (L5).
- **Moving the step moves its lines:** a drag (or move prompt) on the Gantt moves each attached line's day and its
  planned need with it (Dialogs panel 5). The recipe is unchanged; the batch's lines carry the new day (L6).
- **Checking off the step from the Gantt or the board** asks about its lines (Dialogs panel 3): **Check all N as
  planned**, **Open the Fermentation screen**, or **Check off the step only** (the lines stay to do). A step with
  no lines checks off as today.
- **The step checks itself off** when the last of its lines is checked on the screen (L7), and stays open while any
  line is to do (decision 5) or until the leftover line is removed (⋮ → Remove from this batch).

### 5.2 Groups and checks (decisions 4–6)
On a day, up to three **groups**, each with one Check, plus one check per **process aid**:
- **Dry hops** ("Primary dry hop · 3 hops · 6.5 lb"), **fermentables** (sugar and fruit), **spices**.
- Each line in a group is **pre-ticked**, with its lot (D63's use order, as on brew day) and amount and its own ⋮
  (Change amount or lot…, Remove from this batch). One **Added at** for the group and one button **"Check all 3 ·
  6.5 lb"**; unticking a line leaves it to do (it still counts as need) and the button counts down ("Check 2 ·
  5 lb").
- Done: "✓ All 3 added 12/18 09:10 · Staff 2 on Brewhouse", a ✓ by each line. Each line draws from its own lot(s)
  and can be corrected alone (⋮ → Correct amount, lot, or time added…), as on brew day (D66 §6.3), until the
  batch is packaged (L8).
- **A process aid** (Amylo, finings) is one line row with its own Check.
- Stock: each checked line draws from its lot(s) in one transaction, with D66's spill to the next lot and **Source
  needed** when stock runs out; never blocks the check (D66 rule: the record is always saved).
- **+ Add addition** (decision 43) at the bottom of each day stage, as on the turn screen (D72 decision 11): D66's
  Add line dialog, preset to that day and to Dry hop (a hop) or the fermenter use (anything else). The amount is
  the batch's total. It adds a line to this batch only (the recipe is unchanged), joins its group on that day,
  attaches to the day's addition step (or shows "Not on the Gantt"), counts as planned need until checked, and is
  checked, corrected and removed like any other line. Not once packaged (L1).

### 5.3 Several turns (decision 7)
- One **summed line** per item and day across the batch's turns: "Citra T90 · 4 lb · 2 turns × 2 lb"; turns with
  different recipes: "2 + 2.5 lb".
- Only the turns **actually brewed** count. Once Brew day is checked off, these lines' planned need (D67: To order,
  shortage flags) follows the brewed turns, not the planned ones (L9).
- **Planned need:** a line stops counting when checked off (replaces D67 L5's "stops when its day passes"); an
  unchecked line past its day still counts.

## 6. Readings and FG (decisions 8–18)

### 6.1 Add reading (decision 18; Dialogs panel 10)
Gravity in the **viewer's unit** (decision 17: the person's `gravity_unit`, the device's own on the brewhouse
device; never both, no Brewery default), temperature (°F), pH (optional), time (default now; L10 bounds), note. A
live line: "ABV 7.1 % · attenuation 83 %". At least a gravity or a temperature (L11). The reading keeps the unit and
digits typed (D72 gap 12 rule).

### 6.2 The Readings stage
- **Summary:** "7 readings + 2 knockouts · latest 3.0 °P, 6.9 % ABV, 81 % attenuation, 70°F, yesterday 08:12 · FG
  not set" (decision 14).
- **Chart** (decisions 9c, 11): gravity and temperature by day, ABV on the left grid, the expected FG as a dashed
  line, the Gantt's steps marked (PDH, D-rest, FDH, Crash), today shaded. Gravity in the viewer's unit only.
- **Table:** Day, When, Gravity, ABV, Atten., Temp, pH, By, Note. Each turn's **knockout** is its own row ("Turn 1
  knockout · from the turns", decision 19), not editable here, with "—" for ABV and attenuation.
- **ABV per reading** = `Recipes.Calc.abv/2` from the **eOG in force when the reading was taken** (§7) and the
  reading's gravity. The column shows the ABV only (decision 12), stated, no "≈" (decision 16).
- **% attenuation** = 1 − gravity ÷ eOG in force then (in °P), as a whole % (decision 13).
- A reading is changed or removed from its ⋮ (logged), until packaged.

### 6.3 Set FG… (decisions 8, 9, 39)
- **Set FG…** (with its ellipsis) on the Readings stage opens a dialog (Dialogs panel 1): the last readings (noting
  when they differ), the latest filled in, the brewer may type their own, an optional note, and the ABV it will
  save.
- It sets the batch's **FG** and **ABV** (ABV from the eOG in force at the FG's reading, or the latest eOG when typed;
  L12). The FG box then reads "FG 2.5 °P · 6.9 % ABV · Ana 12/21" with **Change…** and **History**.
- **Changeable until packaged**; every change in History and the Log (decision 9a).
- **Crash reminder** (decision 9b): checking off the step that starts the Crash phase says "No FG yet · Set it"
  with **Set FG…** and **Check off anyway**; it never blocks (Dialogs panel 4). The Crash day stage shows the same
  tag.
- The expected FG (recipe, from the brand's attenuation) shows for reference only; it never judges a reading.
- Nothing is explained in the FG box (decision 15): "FG not set · expected 2.4 °P · Set FG…".

### 6.4 Gravity check and FG check (decisions 10, 38, 41)
Two step types. Many Gravity checks happen over a ferment; Pass / Fail matters only on the last one.
- **Gravity check** **takes a reading**: its check-off (Gantt, board, screen) opens the Add reading form, and
  saving the reading checks the step off (Dialogs panel 2). It no longer has Pass / Fail or retests. A new
  `gravity_check` behavior on the seeded type; its "Has a result" is **off and locked** in Production setup (§12,
  L14).
- **FG check** (new seeded type, short name "FG check") **takes Pass / Fail and, optionally, a reading**: the same
  Add reading form plus D56's Pass / Fail, required, with "Retest after [2] days" and the retest on a Fail, as Diacetyl test
  does. A new `fg_check` behavior; its "Has a result" is **on and locked**. On a **Pass**, the dialog offers **Set
  FG…** with that reading filled in (Set FG or Not now); it never sets FG on its own (decision 8). Its Fails count
  in D56's "N failed …" flag.
- **FG check without a new reading** (decision 41): when earlier readings already show terminal, the brewer leaves
  the reading empty and picks Pass (or Fail). The dialog shows the latest reading as context ("Latest: 2.5 °P · Tue
  12/21 08:12 · Ana"); the Log and History say "FG check · Pass · no new reading (latest 2.5 °P, 12/21)"; on a
  Pass, Set FG… fills in the latest reading (empty when the batch has no readings). Gravity check always needs a
  reading.
- Both are readings: they appear in the Readings table and chart, marked with their step ("Gravity check", "FG
  check · Pass"). Both are day stages' steps, like any other step with no lines.
- **Templates:** the synthetic seed's templates get an FG check as the last check before Crash. **Prod's
  templates** are edited by hand at the release (§12, release step): the last Gravity check in each becomes an FG
  check. Batches already scheduled keep their steps; an FG check can be added with D48's add step.
- **Diacetyl test keeps Pass / Fail** and retests (D56), unchanged.
- **Results already saved** stay in History and the batch Log as they were recorded ("Gravity check: Pass"); the
  step shows "checked" with no result. Retest steps already made stay as plain Gravity check steps. The "3 failed
  …" flag stops counting Gravity check (decision 38).

## 7. OG and eOG (decisions 19–20; Dialogs panel 9)
- **OG** = each brewed turn's measured knockout gravity and volume, blended by extract, as if nothing had fermented.
  A gravity measured in the tank later never replaces it.
- **eOG** = OG plus the extract of checked fermentable additions (sugar, fruit; D68's Calc rules), from the moment
  each was added. An addition after a reading changes the eOG from then on; earlier readings keep their ABV.
- **A turn added during fermentation** (a double brew into a tank already fermenting): it joins the blend (OG and
  volume), each turn on its own row in the ledger and the readings; readings after it use the new eOG, so the ABV
  dips as it really does.
- The batch's OG, eOG and volume shown on the batch page and in Targets come from this (decision 34's fields).

## 8. Yeast (decisions 21–26, 37)
The Yeast stage has two parts.

**PITCH**
- The brew-day pitch(es) as recorded (D66 / D72), then any **Add to pitch** rows.
- **+ Add to pitch** opens D66's Pitch form (Dialogs panel 6): source (a brink or a Mother lot, the planned source
  first), amount with **nothing filled in**, when (default now), note. It's saved on the **batch**, not a turn (L15),
  and draws from the brink or lot as brew-day pitches do. Several allowed. Generation follows D64's rules.

**PLUG DUMPS AND HARVESTS**
- One row per Plug dump or Yeast harvest step on the batch, in day order, several of each (decision 23).
- **Plug dump:** a plain confirmation (Dialogs panel 7): who and when, nothing weighed (decision 24). It checks off
  the Gantt step.
- **Yeast harvest:** **Harvest…** opens D64's Harvest dialog **as it is** (decision 26). The row then shows the
  result: "Day 10 · Yeast harvest · YB3 · 38 lb · US-05 gen 4 · ✓ Harvested 12/25 09:20 · Ana".
- **+ Plug dump** and **+ Yeast harvest** (decision 37) add the step to the batch on the Gantt (D48's add step),
  dated today and editable, then open its check-off. The Gantt, the board and the screen then agree. The Plug dump
  type gets a new `plug_dump` behavior so the screen knows it (§12).

## 9. Batch page and Edit Batch (decisions 33, 34, 36)
As in the mock's Batch page view:
- **Summary** gains **Phase** (from the Gantt), **eOG**, **Attenuation** (latest) and **Next** (the next step);
  **FG** and **ABV** come from Set FG (the latest reading's, marked "latest", until FG is set).
- A **Fermentation** section after Turns: the phase ("Diacetyl rest · day 8 of 21"), the latest reading, FG, what's
  due (red when due), and **Open Fermentation**.
- **Edit Batch** loses Actual OG, FG, ABV and Volume (from the turns and Set FG) and Ferm Start Date, Ferm End Date
  and Ferm Temp (from the Gantt). A batch that has typed values (prod's older batches) shows them **read-only** on
  the batch page, labelled "typed before D69" (L16). The API stops accepting those seven fields (422 with a
  sentence).

## 10. Task board warnings (decisions 31–32)
- D67's two flags, **Not ready to use** and **Short**, appear as **amber warning cards** on the **Brewery board
  only**, for **every use day** (brew days, dry hop and fermenter days).
- A card shows on the **day before** the use day (always; the Gantt keeps its own lead time), in that day's list.
  If still there on the use day it **moves to the use day** ("Showing since Tue 12/22" in its note); never shown
  twice. A card for a past use day still flagged stays on today (L17).
- Two short lines and the flag's own fix button(s): "⚠ #57 dry hop today" / "Mosaic not On-site" / **Move…**;
  "⚠ #58 brews tomorrow" / "Rahr 2-Row short 90 lb" / **Order…** **Substitute…** (Substitute… for a grain only, D67 decision 8; other items get Order…). On the brewhouse device a card with no fix it may do there says "Fix it on a computer". The full sentence is a hover note (a
  tap on the tablet). Tapping the card opens the batch.
- Cards aren't tasks: they can't be ticked, dragged or archived; they clear when the Gantt flag clears or is
  signed off. No notification (offered, not wanted).
- They follow the board's planned-batch setting: a pencilled batch has no flags (D67), so no cards.
- The board's Hide shifts / settings don't hide them; the brewhouse device sees them and its fix buttons ask for a
  staff code (L18).

## 11. Permissions
Fermentation writes follow D66 §11's turn writes:

| Action | Brewery member | Brewery manager | Owner | Others | Brewhouse device | Other devices |
|---|---|---|---|---|---|---|
| See the Fermentation screen | ✓ | ✓ | ✓ | – | ✓ | – |
| Check off and correct additions; Add reading; change a reading; Add note | ✓ | ✓ | ✓ | – | ✓ with a staff code | – |
| Set FG / change it | ✓ | ✓ | ✓ | – | ✓ with a staff code | – |
| Add to pitch; Plug dump; Yeast harvest; + Plug dump / + Yeast harvest | ✓ | ✓ | ✓ | – | ✓ with a staff code | – |
| + Add to the Gantt (an unattached line); + Add addition | ✓ | ✓ | ✓ | – | ✓ with a staff code | – |
| See warning cards; their fix buttons | ✓ (fix as the fix's own rule) | ✓ | ✓ | – | ✓ with a staff code | – |

- **Staff codes** (decision 40): the 5-minute acting window (`lib/acting.ts`, `ACTING_IDLE_MS`), as on the boards and
  the Gantt. The first write asks for a code; "Acting as Ana · Done" stays while she works; 5 idle minutes or Done
  forgets it. No turn-style hold.
- All through `Authz` with parity rows; `Authz.Device` gains the fermentation reads and writes for a Brewery-home
  device only. A valid code from someone not allowed says "can't do this here" and isn't counted (D50).

## 12. Data and release
**Migrations (outline; the plan fixes names and shapes):**
- Step type behaviors: add `addition`, `gravity_check`, `plug_dump` to `StepType` behaviors; set them on the seeded
  PDH, FDH, Dry hop, Addition, Amylo, Fining (addition), Gravity check (gravity_check, `has_result` false), Plug dump
  (plug_dump); add `fg_check` and seed the **FG check** type (`has_result` true, built in, the Fermentation phase's
  step list order after Gravity check). `gravity_check` and `fg_check` lock `has_result` (the changeset refuses a
  change, the Lists dialog shows the checkbox disabled with "Takes a reading" / "Takes a reading and Pass / Fail"). By the seeded rows' ids, not names, where prod has renamed none (the plan checks prod's names on a
  snapshot first).
- The line ↔ step link and the line's moved day for a batch (on the batch's lines or a link table).
- Fermentation checks: a check not on a turn (batch, line, lot movements, added at, who, device).
- Readings: `batch_log_entries`' gravity readings, or their own table (the plan decides), with unit as typed and the
  eOG in force.
- FG: the batch's FG, ABV, who, when, note, with history.
- Pitches without a turn (`brew_turn_pitches.turn_id` nullable plus a batch id, or a batch pitch table).
- Edit Batch's seven fields stay as columns (read-only); nothing is dropped.
- Prod: no brew turns exist, so no fermentation data to move; the only prod data changes are the step type
  behaviors, Gravity check's `has_result`, and the new FG check type.
- **Release step (Matt, on prod after the deploy):** in Brewery → Production → Templates, change the last Gravity
  check in each template to FG check. The release brief lists the templates that have a Gravity check.

**Reseed:** synthetic batches in fermentation with readings, a dry hop group done and one due today, a process aid,
a sugar addition (eOG change), an Add to pitch, plug dumps, a harvest due, one double-brew batch (turn added the
next day), one unattached line, one set FG and one not; warning cards on the Brewery board (a Not ready and a Short).

**Tests:** ExUnit for the line ↔ step tie and moves, group checks and corrections (stock), brewed-turns-only need,
OG/eOG blends and ABV/attenuation per reading, Set FG and its history, the Crash reminder, Gravity check readings
and old results, FG check results and retests, the locked `has_result`, Add to pitch without a turn, + Plug dump / + Yeast harvest, the warning card days, the seven Edit
Batch fields refused, permissions parity rows (device with codes); vitest for the screen's derivations; Playwright
per scenario group (§14) at desktop 1440, tablet 800 × 1154 and phone 360 × 780; `[TEST-TEMP]` names and cleanup;
new specs in `tests/impact.ts`.

### Stages
0. **Stop 0** (§3): gap 13 and option B.
1. **Data and the Gantt link:** behaviors, line ↔ step tie, moves, fermentation checks, readings, FG, batch
   pitches; the Gantt's check-off dialog (panel 3) and move (panel 5).
2. **The screen and the groups:** layouts, header, Targets, stages, Log, live refresh, group checks, process aids,
   corrections, summed lines, need.
3. **Readings, FG and the chart:** Add reading, the table, the chart, Set FG, the Crash reminder, Gravity check and FG check.
4. **Yeast:** Add to pitch, plug dumps, harvests, + Plug dump / + Yeast harvest.
5. **OG and eOG:** the blend, turns added later, ABV per reading.
6. **The batch page and Edit Batch.**
7. **Task board warnings** (the first piece to move to D73 if the plan comes out too large; notes §6).
8. **Gate:** local gate → local QA (360 px, the tablet in portrait, slow network, two people on one batch) → DEV
   Playwright + DEV QA, with Matt's Samsung check (§3 item 3). QA briefs reach every screen by tapping through the
   app; every destructive step by exact id on its own `[TEST-TEMP]` rows. Then the release of D66, D67, D68, D72
   and D69.

## 13. Not in D69
- Brite additions: a Brite use on recipe lines and the beer's tank after a transfer (D73, after the release).
- Fermentation timers and server push (dropped, decision 35).
- Several planned pitch sources (decision 2).
- Cell counts in the Harvest dialog (decision 26).
- A push or email for the warning cards (decision 32).
- A Brewery-wide gravity unit (decision 17).
- Changes to the turn screen beyond §3.

## 14. Persona scenarios

**Stop 0**
- As `brewer1`, on a turn whose bittering hop misses the target: Yes → "Draft v1.3 made · Open" (not "Draft Draft 1").
- Check a 60 min boil hop before flame out: "Boil · 60 min · 21 IBU (plan 16.8)"; record flame out: the full form.

**The screen**
- As `brewer1` at 1440 px on #57 (day 8, D-rest): header "DAY 8 · DIACETYL REST · 70°F SET", NEXT "Crash · Sat
  12/26"; Readings and Day 8 · FDH open, "Day 8 · FDH" in red; scroll: the header and Targets stay; minimize Targets.
- As `breweryDevice` at 800 × 1154: Targets on one line, 48 px controls, each lot under its line's name.
- As `brewer2` at 360 × 780: the two boxes side by side, "+ Reading", Targets as a sideways table, nothing wider
  than the screen.
- As `bartender1`: the batch page and the Fermentation URL are refused ("Not available").

**Additions**
- Day 8 FDH group (Citra 6, Mosaic 4, El Dorado 2 lb): untick Mosaic → "Check 2 · 8 lb" → Check: two ✓, Mosaic to
  do; the Gantt's FDH stays open; Citra and El Dorado draw from their lots; Mosaic still counts as need. Check
  Mosaic: the FDH step checks itself off.
- ⋮ on Citra → Change amount or lot… → 6.5 lb from lot CT-24-02, then Check: the Log names the lot and amount.
  Correct it after: the stock movement adjusts; the Log says what changed.
- Drag FDH on the Gantt from day 8 to day 9: the Fermentation screen's FDH stage is Day 9; D67's need moves to day 9.
- Check off PDH from the Gantt on a batch whose PDH has lines: "Check all 3 as planned" checks the lines and the
  step; "Check off the step only" leaves the lines to do.
- A day with dextrose, fruit puree, coriander and Amylo: three groups (fermentables, spices) and Amylo alone.
- A 2-turn batch with Citra 2 lb per turn on day 6: one line "4 lb · 2 turns × 2 lb"; a 3-turn plan with 2 brewed:
  "4 lb", and To order counts 4, not 6.
- A line on a day with no addition step: "Not on the Gantt", + Add to the Gantt → an Addition step that day.

**Readings and FG**
- As `brewer1` (°P): + Add reading 3.0 °P, 70°F, pH 4.4 → the row shows ABV and attenuation; the chart gets a
  point. As `brewer2` (SG): the same reading shows as SG only, everywhere.
- Set FG… with the last two readings 2.6 and 2.4: the dialog notes they differ; type 2.5, note; FG box "FG 2.5 °P ·
  6.9 % ABV"; batch Summary shows the same. Change… to 2.4: History and the Log keep both.
- Check off Crash with no FG: "No FG yet · Set it"; Check off anyway works.
- Check off a Gravity check from the Gantt: the reading form, no Pass / Fail; saving checks the step. An old
  Gravity check with "Pass" still shows it in History.
- Check off an FG check: the reading form plus Pass / Fail (required). Fail with Retest after 2 days: a retest FG
  check 2 days later. Pass: "Set FG…" offered with the reading filled in; Not now leaves FG not set.
- FG check with the reading left empty → Pass: the dialog showed "Latest: 2.5 °P · 12/21"; the Log says "no new
  reading (latest 2.5 °P, 12/21)"; Set FG… offers 2.5 °P. On a batch with no readings, Set FG… opens empty.
- Production → Lists: Gravity check's and FG check's "Has a result" boxes are disabled; Diacetyl test's still
  toggles.
- Diacetyl test still asks Pass / Fail.

**OG and eOG**
- #57 with dextrose 40 lb on day 6: eOG 15.2 → 15.6 °P from day 6; readings before day 6 keep their ABV.
- #61 double brew, turn 3 the next day: OG 15.2 → 15.0 °P, volume 29.6 → 44.6 bbl; each turn its own knockout row;
  the ABV dips after turn 3.

**Yeast**
- + Add to pitch from YB2 on day 2, as `breweryDevice` with Staff 2's code: amount empty until typed; the row and the
  Log; YB2's record draws it.
- Day 4 plug dump: "Check off Plug dump?" → Yes; no weight asked. + Plug dump on day 5: a Plug dump step appears on
  the Gantt on day 5, checked.
- Harvest… on day 10: D64's dialog as it is; the row "YB3 · 38 lb · US-05 gen 4 · ✓ Harvested". + Yeast harvest adds
  a step today and opens the dialog.

**Staff codes**
- As `breweryDevice`: Staff 1's code on the first check; then a reading and Set FG without asking again; 5 idle
  minutes; the next write asks again. A Taproom person's valid code: "can't do this here", not counted.

**Batch page and Edit Batch**
- #57's batch page: Phase, eOG, Attenuation, Next, the Fermentation section, Open Fermentation.
- Edit Batch: the seven fields are gone; an older batch with a typed FG shows it read-only ("typed before D69").
  A PATCH with `actual_fg`: 422 with a sentence.

**Task board**
- As `brewer1`, Brewery board, week with Wed today: Tue's list had "⚠ #57 dry hop today / Mosaic not On-site"
  (hover: the full sentence); on Wed it shows on Wed, "Showing since Tue 12/22", not on Tue. Move… the lot
  On-site: the card goes.
- Thu: "⚠ #58 brews tomorrow / Rahr 2-Row short 90 lb" with Order… and Substitute… (a hop short: Order… only); tap the card: the batch opens.
- The Taproom board has no cards.

**Notes**
- As `breweryDevice` with Staff 1's code: Fermentation screen → Log → + Add note "Krausen fell, smells clean" → it
  shows in the Log stage and on the batch page's Log; the Readings table and chart are unchanged.

**Two people**
- `breweryDevice` and `brewer2` (phone) on #57: the device checks the FDH group; within 15 s the phone shows it
  checked; brewer2's half-typed reading isn't overwritten.

## 15. Lead's assumptions (for Matt to approve)
From the notes §4 (the scoping agent's mock choices, unchallenged) and the spec.
- **L1** The Fermentation screen opens from Brew day check-off until packaging; after packaging it's read-only. A
  batch not yet fermenting has no Open Fermentation.
- **L2** "Day N" counts from the first brew day (as recipe lines and D67 do); day 0 is brew day.
- **L3** The seeded PDH, FDH, Dry hop, Addition, **Amylo and Fining** types all take addition lines (decision 3 named
  the first four; Amylo and Fining are the process-aid steps). A step type a brewer adds later can be given the
  addition behavior in Production setup.
- **L4** Two addition steps on one day: a dry hop line goes to PDH / FDH / Dry hop, others to Addition / Amylo /
  Fining, then the earlier by time.
- **L5** A line with no addition step on its day shows "Not on the Gantt" with + Add to the Gantt, and can be
  checked anyway; its need stays on the line's day.
- **L6** Moving a step changes the batch's lines' day (their copy), never the recipe.
- **L7** The step checks itself off when its last line is checked; un-checking a line re-opens it.
- **L8** Corrections and un-checks adjust stock as brew day does (D66 §6.3), until packaged.
- **L9** After Brew day, planned need for dry hop and fermenter lines follows the brewed turns; a planned turn that
  wasn't brewed stops counting.
- **L10** A reading's time: not in the future (2 minutes' grace) and not before the first brew day; any earlier
  time after that is fine (a reading written down and typed in later).
- **L11** A reading needs a gravity or a temperature; pH alone isn't a reading. Anything else is a note (+ Add
  note, decision 42).
- **L12** Set FG's ABV uses the latest eOG, whether the FG is typed or from a reading (amended 2026-12-25, QA gap 6: a sugar checked after the FG reading counts; "ABV now … · Change… to update" shows when the stored ABV differs).
- **L13** A split part has its own Fermentation screen, its share of the lines (D67 already splits them) and its
  own readings, FG and pitches.
- **L14** (amended by decision 41) Gravity check's "Has a result" is off and locked, and FG check's is on and
  locked; no one can change either in Production setup. Diacetyl test and every other type keep the checkbox as
  today (any Brewery member can change it).
- **L15** Add to pitch is saved on the batch, not a turn.
- **L16** Edit Batch's old typed values on a batch show read-only on the batch page, "typed before D69"; batches
  made after D69 never have them.
- **L17** A warning card whose use day has passed and is still flagged stays on today.
- **L18** The brewhouse device sees the cards; their fix buttons ask for a staff code (5-minute window).
- **L19** Live refresh and one sentence writer as on D72 (12 s; Log, History and the batch page's Log say the same).
- **L20** The Readings chart and table show at most every reading (no paging); a batch has tens, not hundreds.
