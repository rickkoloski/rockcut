# D69 fermentation: scoping notes (the full record)

**Who and when:** `d69-scope` (scoping and mockup partner) with Matt, in chat, 2026-12-23. Brief:
`d69_scoping_brief.md`. **Status:** Matt says scoping is done for now (2026-12-23). No spec drafted; the lead writes
the D69 spec after D72 merges to `develop`, from this file and the mock.

**How to read this:** §1 is what Rockcut does today (checked in the code, so the spec doesn't restate guesses). §2 is
every decision, with Matt's words and the date. §3 lists what is still open, each with a recommendation. §4 lists
smaller things I chose while mocking, which went unchallenged; the spec should list them as assumptions for Matt to
approve. §5 describes the mock. §6 covers the split and the size.

Words Matt asked for (use them in the spec and the UI): **FG** (never "final FG"), **Yeast** (the stage),
**Add to pitch** (never "top-up"), **Plug dump**, **Yeast harvest**, **eOG** (effective OG).

---

## 1. How it works today (checked in code, 2026-12-23)

- **Recipe lines** (`recipes/line.ex`): the section `hop_dry` (no Use), and `use: "fermenter"` on sugar, process aid
  and spice lines. Each has a `day` (0–365, days after brew day) and a note. **There is no Brite use** (D68
  decision 23 left brite additions to D69).
- **Turn screen:** `BrewDay.group/1` puts `hop_dry` and `fermenter` lines in `:later`; they show greyed under
  "Later (D69)", not checkable (D66 L1).
- **Planned need** (`planning/need.ex` §5.2): per-turn amount × the turns, dated the batch's **first brew day + the
  line's day**. Lines of the same item and day from several turns are one entry. On a split, the dry hop and
  fermenter lines are the **parts'** (each its share). **Interim D67 L5:** these lines stop counting once their day
  passes, and they are drawn by hand with Record movement. D69 replaces this.
- **Gantt step types** (D46 seed): PDH (Primary Dry Hop), FDH (Final Dry Hop), Dry hop, Addition, Fining, Rouse,
  Amylo, Diacetyl test, Gravity check, Set temp, Plug dump, Yeast harvest, among others. All are `plain` except
  brew, set_temp, transfer, split, cip, package and yeast_harvest. **Diacetyl test and Gravity check have
  `has_result`** (Pass / Fail with retests; D56 migration `20261112120001_add_test_results`). **Recipe line days and
  Gantt steps are not linked today.**
- **Phases:** Brew day, Lag, Fermentation, Diacetyl rest, Crash, Lagering, Conditioning, Carbonating, Packaging. A
  phase starts with a done step whose type starts it, or with a phase marker whose day has come.
  `TankStatus.phase_on/3` gives the phase in force on a day.
- **Batch status:** planned → brewing (Start turn 1) → fermenting (Brew day check-off) → completed (Package).
  `conditioning` is a valid value, but nothing sets it.
- **Batch fields typed by hand in Edit Batch** (old D1 fields): `actual_og`, `actual_fg`, `actual_abv`,
  `actual_volume`, `ferm_start_date`, `ferm_end_date`, `ferm_temp`. The batch page Summary shows FG and ABV from
  them.
- **Batch log** (`batch_log_entries`): event types gravity_reading, temp_reading, dry_hop, transfer, note,
  ph_reading and other, with gravity, temperature, pH and notes. D66 writes notes only (its moduledoc: "D69 adds
  readings").
- **Pitches** (`brew_turn_pitches`): each belongs to a **turn**. A pitch after brew day has no turn today.
- **Yeast harvest** (D64): the Harvest dialog (`pages/production/HarvestDialog.tsx`) records the outcome (Harvest
  yeast / Yeast dumped), brink, weight (lb), strain(s), generation (filled in from what was pitched), and a note,
  and asks about a dirty brink or yeast already in the brink. It saves a `harvested` entry (`yeast_entries`, with
  batch, production step, lb, date, generation, strains, who and device) on the brink's yeast record
  (`yeast_harvests`) and checks off the step. Cell counts live on the brink (`yeast_counts`, the Count board task).
- **Ingredient warnings** (D67, `production/flags.ex`): `not_ready_to_use` (per batch, ingredient type and use day;
  shown from the use day − the type's lead time, seeded 1, while the stock is in a location not ready for that type)
  and `ingredient_short` (any time). Both are **Gantt flags only**; no notification exists.
- **Gravity unit** (`hooks/useGravityUnit.ts`, D66 §8): a person's unit is on their account
  (`board_settings.ingredients.gravity_unit`); the brewhouse device keeps its own on the device; the default is °P.
  **No Brewery-wide setting.**
- **ABV formula:** `Recipes.Calc.abv/2` (from eOG and FG in °P; the workbook's Calcs tab).
- **Tanks:** kinds unitank, fermenter, serving. No "brite" kind.
- **D72 building blocks** (D72 spec §12): the Stage, the line row (`components/LineRow.tsx`), live refresh, Timer and
  Alarm, and the event sentence writer (`Production.TurnSentences`).

## 2. Decisions

### Already decided before this session (Matt, 2026-12-21; D72 scoping)
- One pitch per batch (not per turn); the pitch weight is the whole batch's.
- One pitch can draw from several brinks.
- A slow start may get another pitch the next day, from the same or a new brink: D69, reusing the Pitch form.
- A pitch source can be a brink or a Mother lot (a purchased bricks/pitchables lot, gen 0).
- D66 stores several pitch records per batch; D72 adds one planned source per batch.

### This session (all Matt, 2026-12-23)

**Shape and split**
1. **One Fermentation screen per batch**, built from D72's pieces (sticky header, Targets, collapsible stages, line
   rows), opened from the batch page, the Gantt step, the board task and the brewhouse device. Matt: "agreed".
2. **Split** as recommended: D69 now; brite additions to D73 (see §6). Matt: "I'm ok splitting and as you
   recommend". The same answer accepted **no several planned pitch sources** (the Add to pitch form picks any
   source).

**Additions and the Gantt**
3. **Recipe line days tie to the Gantt step.** A dry hop or fermenter line attaches to the batch's PDH, FDH, Dry hop
   or Addition step on that day; moving the step on the Gantt moves the line's day and its planned need; checking
   off the step asks about its lines (Dialogs panels 3 and 5). Matt: "yes".
4. **A dry hop is one group with one Check.** Matt asked: "one primary dry hop on day 3 would add 3 lbs of citra, 2
   lbs of el dorado and 1.5 lbs of cascade. How can we best show that in a single check?" The answer: the day's dry
   hops as one block ("Primary dry hop · 3 hops · 6.5 lb"); each hop pre-ticked with its lot and amount and its own ⋮
   (change amount or lot first); one Added at; one button "Check all 3 · 6.5 lb". Unticking a hop leaves it to do
   (it still counts as need) and the button counts down ("Check 2 · 8 lb"). Done: "✓ All 3 added 12/18 09:10 ·
   Staff 2", a ✓ by each hop; each still draws from its own lot and can be corrected alone. Matt: "This works for
   me".
5. **An unticked hop keeps the step open.** The Gantt's dry hop step stays open until every hop is in or the
   leftover is removed. Matt: "yes to the unchecked hop leaving the DH open".
6. **Groups for other additions.** Matt: "a group check like a dry hop sounds good (for fermentables only - each
   brewing aid [Amylo] gets its own checkoff)" and "spices can go in as a group together, but not included with
   fermentables or hops". So a day has up to **three groups, each with one Check: dry hops, fermentables (sugar,
   fruit), spices**, and **each process aid** (Amylo, finings) has its own check.
7. **Several-turn batches.** Matt asked whether 2 turns × 2 lb Citra on day 6 shows as 4 lb. Yes; D67 already counts
   it that way. The screen shows **one summed line** per item and day ("Citra T90 · 4 lb · 2 turns × 2 lb"; different
   recipes per turn: "2 + 2.5 lb"), and **counts only the turns actually brewed**. Matt: "yes to both, one summed
   line and brewed turns only". Consequence for the spec: after brew day, these lines' planned need (To order,
   shortage flags) follows the brewed turns, not the planned ones.

**Readings, FG, ABV**
8. **FG is the brewer's call.** Matt: "FG isn't determined till the last reading before a crash. It can be checked
   against an expected value, but isn't determined till a brewer notes it as final. If the last couple of readings
   vary the brewer can name their determination of the FG."
9. **Set FG.** A **Set FG…** button on the Readings stage opens a dialog listing the last readings (and noting when
   they differ); it fills in the latest reading; the brewer may type their own; an optional note; it shows the ABV it
   will save. It sets the batch's FG and ABV. Matt: "yes to all three" to: (a) it can be **changed until the batch
   is packaged**, every change kept in History and the Log; (b) checking off the **Crash** step says "No FG yet · Set
   it", a **reminder that never blocks**; (c) the Readings stage has a **small chart** of gravity and temperature by
   day, with the expected FG as a dashed line.
10. **No Pass / Fail on a gravity reading.** Matt: "there is no pass or fail on a gravity reading. It just is the
    reading it states." The Gravity check step takes a reading (the Add reading form) and is checked off with it;
    its `has_result` Pass / Fail and retests go away. Diacetyl test keeps Pass / Fail. The expected FG shows for
    reference only and never judges a reading. Matt later caught the mock still showing the old version ("the gravity
    check dialog still shows a pass/fail option"), and it was removed. Existing Pass / Fail results stay in History
    (how they show is for the spec).
11. **ABV per reading, on the eOG in force when it was taken.** Matt: "add a calculated ABV for each gravity (based
    on the effective OG at the time that reading was taken). show that abv on the graph as well." The chart has an ABV
    line on the left grid. An addition changes the eOG from that moment on; earlier readings keep their ABV (shown in
    the mock's notes; Matt didn't object).
12. **The ABV column shows the ABV only.** Matt: "remove the 'on xxx' gravity in the abv col, just show the abv".
13. **% attenuation column** = 1 − current gravity ÷ the eOG in force then, as a whole %. Matt: "add a % attenuation
    column it is (1 - current Grav/eff grav)". The turns' knockout rows show "—" for ABV and attenuation.
14. **Say "FG".** Matt: "remove 'final' from 'final FG not set'. FG already means Final Gravity." And: "Add in the
    ABV and % attenuation from the latest reading" in the Readings summary, which reads "7 readings + 2 knockouts ·
    latest 3.0 °P, 6.9 % ABV, 81 % attenuation, 70°F, yesterday 08:12 · FG not set".
15. **No explanatory line in the FG box.** Matt: "remove the explanation to set the FG when readings have
    stabilized".
16. **ABV is stated, not approximate.** Matt: "why aren't we just stating this as the current calculated value?" So
    "6.9 % on latest", with no "≈".
17. **Gravity in the viewer's unit only.** Matt: "show the gravity only in the brewhouse default form Plato or SG, not
    both", then: "keep using the viewer's gravity unit then, and do not a brewery default. for this graph use only the
    viewer's gravity unit, not both." This applies everywhere (Targets, chart, readings, dialogs, Log), with no
    Brewery-wide default.
18. **Add reading dialog** (Dialogs panel 10): gravity in the viewer's unit, temperature, pH (optional), time, note,
    with a live "ABV · attenuation" line. The Gravity check step uses the same form. Matt: "yes".
19. **Each turn on its own row.** Matt, on the retroactive OG panel: "list each turn's stats separately even if on the
    same day… show all three individually". The same goes for the main screen's readings (Turn 1 knockout, Turn 2
    knockout, each "from the turns").
20. **Retroactive OG with a turn added during fermentation** (Matt asked for the mock: "a mock sounds good"; Dialogs
    panel 9). OG = each turn's measured knockout gravity and volume, blended by extract, as if nothing had fermented;
    a gravity measured in the tank afterwards never replaces it; the readings keep each ABV on the eOG in force then
    (the ABV dips after fresh wort goes in, as in reality). Matt's only change was decision 19.

**Yeast**
21. **The stage is "Yeast"; a later pitch is "Add to pitch".** Matt: "Change the Pitch section to Yeast. Instead of
    'top up' use the term 'add to pitch'".
22. **Plug dumps and yeast harvests are in the Yeast stage.** Matt: "Add an in the Yeast section for 'Plug Dump' and
    for 'Yeast Harvest'". Each row is one of the batch's Gantt steps.
23. **There can be several of each.** Matt: "note there could be multiple dumps or harvests".
24. **A plug dump is never weighed.** Matt: "we never weigh a plug dump, just record it as completed." It is the
    same check-off as the Gantt step (who, when), and nothing else.
25. **Yeast stage only.** Matt: "yeast section only". Plug dumps and harvests never appear in a day stage; a day with
    only these steps gets no day stage.
26. **The Harvest dialog stays as D64 built it.** Matt: "leave the harvest dialog as is, no cell count". The harvest
    row then shows the result ("Day 10 · Yeast harvest · YB3 · 38 lb · US-05 gen 4 · ✓ Harvested 12/25 09:20 ·
    Ana").

**Screen behavior**
27. **A red stage name when something is due.** Matt: "if something is needed that day in a section, make the
    section header text red", and "overdue turns red too. keep other text on that line as is". Only the name turns
    red; the summary and chips stay as they are.
28. **A fixed header, like the brew day.** Matt: "keep the top info through the targets always as a header and allow
    scrolling below that. Allow the targets to be minimized as well." Title, the two black boxes and Targets stay at
    the top, and the stages scroll under them. Targets opens and closes (open by default on desktop; minimized on the
    tablet and phone, as on D72's turn screen, remembered for the session).
29. **The Gantt's phase is shown.** Matt asked: "does the process on the gant define stages like feremnting, d-rest,
    conditioning, carbing etc?" Yes (§1, phases). Matt: "agreed - show the Gantt's phase". The Fermentation screen
    ("DAY 8 · DIACETYL REST · 70°F SET") and the batch page show it; the batch `status` field stays as it is.
30. **The Fermentation screen mock is approved on all devices.** Matt: "the mock looks good on all devices"
    (desktop, tablet 800 × 1154, phone 360).

**Task board warnings**
31. **D67's ingredient warnings appear on the Brewery task board.** Matt: "can we have them appear on the task board
    as well. They don't show until the day before required, and would show in that days task list and if still there
    on the day required, then they show on the active day." They are amber warning cards, not tasks (they can't be
    ticked off); they clear themselves when the Gantt flag clears or is signed off; each has the flag's own fix
    button(s). Matt: "yes to all 4" to: **every use day** (brew days too, not just dry hops), both kinds (Not ready
    and Short); **always the day before** (the Gantt keeps its own lead time); on the use day the card **moves to
    today** ("Showing since Tue 12/22"), never shown twice; the **Brewery board only**.
32. **Short words, detail on hover.** Matt: "These are really wordy. Is there a way to make the wording shorter with a
    note that explains the detail. The note would then show if hovered over". The card shows two lines ("⚠ #57 dry
    hop today" / "Mosaic not On-site") and the fix button; the full sentence is in a hover note (a tap on the
    tablet); tapping the card opens the batch. No push notification the day before (offered, not wanted).

**Batch page and Edit Batch**
33. **Batch page.** A Fermentation section with an **Open Fermentation** button; the Summary's FG and ABV come from
    Set FG. Matt: "yes". The mock's batch page view (Summary gains Phase, eOG, Attenuation and Next; the
    Fermentation section after Turns) drew no comment from Matt (see §3).
34. **Edit Batch loses seven fields.** Actual OG, FG, ABV and Volume (now from the turns and Set FG), plus Ferm Start
    Date, Ferm End Date and Ferm Temp (now from the Gantt). On existing prod batches, the values already typed stay,
    shown read-only. Matt: "yes".

## 3. Open questions (each with a recommendation; all answered 2026-12-24, decisions 35–38 and 40)

1. **"Fermentation timers."** Matt: "no idea what a fermentation timer is. Where have we used that phrase?" It came
   only from the lead's D72 spec draft (`aa01802c`, §13 "Not in D72"), not from any decision of Matt's.
   **Recommend:** drop it from D69, along with server push. Matt didn't answer this directly; he accepted the split
   that parks it.
2. **The batch page view in the mock** (decision 33). Matt gave no comment and then said "I have nothing further".
   **Recommend:** treat it as accepted, and confirm with him at the spec review.
3. **"+ Plug dump" and "+ Yeast harvest" for unplanned ones** (the Yeast stage). **Recommend:** each adds the step to
   the batch on the Gantt (D48's add step), dated today and editable, then records it, so the Gantt, the board and
   the screen agree. This was mocked and not discussed.
4. **How existing Gravity check Pass / Fail results show** (decision 10). **Recommend:** they stay in History and the
   Log as they were recorded; the step shows "checked" with no result; migrate nothing on prod beyond removing
   `has_result` from Gravity check.
5. **Fermentation additions on the brewhouse tablet and staff codes.** **Recommend:** every write (check, reading,
   Set FG, Add to pitch, plug dump) asks for a staff code, as the Gantt's writes do (D50). Nobody "holds" a fermenting
   batch the way D66 holds a turn.

### Answers to §3 (Matt, 2026-12-24, to the lead)

35. **Fermentation timers are dropped** (§3 Q1). Matt: "drop the fermentation timers". Server push goes with them.
36. **The batch page view is accepted** (§3 Q2). Matt: "it looks right".
37. **"+ Plug dump" and "+ Yeast harvest" add the step to the Gantt** (§3 Q3). Matt: "yes, include in gantt". The
    step is added to the batch (D48's add step), dated today and editable, and then recorded.
38. **Pass / Fail comes off Gravity check** (§3 Q4). Matt: "remove pass/fail from gravity checks". The step stops
    offering Pass / Fail and retests; it takes a reading (decision 10). Results already saved stay in History and
    the Log as they were recorded.
39. **"Set FG…" keeps its ellipsis.** Matt asked why it has one during scoping, and on 2026-12-24 said: "leave it".

40. **Staff codes on the brewhouse tablet use the 5-minute window** (§3 Q5). Matt: "use the 5-minute window". As on
    the task boards and the Gantt (`lib/acting.ts`, `ACTING_IDLE_MS`): the first write on the Fermentation screen
    asks for a code, the tablet keeps it ("Acting as …") for every write after, and forgets it after 5 idle minutes
    or Done. Nobody holds a fermenting batch (no D66 turn-style 30-minute hold). Covers checks, readings, Set FG,
    Add to pitch, plug dumps and harvests.

All five §3 questions are answered; nothing is open.

### Spec review (Matt, 2026-12-24, to the lead)

41. **Two step types: Gravity check and "FG check".** Reviewing L14, Matt learned that D56 put Pass / Fail on
    Gravity check (a result is required at every check-off, a Fail offers a retest). Matt: "I see why we had
    pass/fail on gravity checks now am ok keeping them. But I'm really only looking for it on the last check and we
    do many over the course of a ferment." Lead's option B, Matt: "two step types, call the new one 'FG check'".
    - **Gravity check** takes a reading only, never Pass / Fail (its "Has a result" off and locked).
    - **FG check** (new) takes a reading **and** Pass / Fail with D56's retest on a Fail, like Diacetyl test (its
      "Has a result" on and locked). A Pass offers **Set FG…** with that reading filled in; it never sets FG on its
      own (decision 8).
    - Templates use FG check for the last check before Crash; prod's templates are changed by hand at the release.
    - **The reading is optional on FG check** (Matt: "can it be noted as pass without taking a reading. If prior
      readings had already shown terminal can a brewer pass the check but skip the reading?"; "yes, add it to
      decision 41"). Pass or Fail with no new reading: the dialog shows the latest reading as context; the Log and
      History say "FG check · Pass · no new reading (latest 2.5 °P, 12/21)"; Set FG… on a Pass fills in the latest
      reading (empty when the batch has none). A Fail may skip the reading too; the retest is still offered.
      Gravity check still requires a reading.
    - Decision 38 still holds for Gravity check (old Pass / Fail results stay in History and the Log).
    - Matt approved the spec's other assumptions (L1–L13, L15–L20) as written: "good with everything except L14".
42. **+ Add note on the Fermentation screen.** Matt: "We previously used the grav check table on our ferm log to add
    other notes about a ferment but didn't always record a reading. Is there any other way to insert a comment or log
    something about a beer without taking a reading?" D66's batch-page Add note already does this; the lead proposed
    the same button on the Fermentation screen's Log stage (same batch Log, never a reading). Matt: "yes, add the
    note button to the spec".
43. **+ Add addition in each day stage.** The approved mock shows it; the spec didn't. The lead asked (2026-12-25)
    whether to include it, as D72's turn-screen "+ Add addition": an unplanned line on this batch only (an extra dry
    hop on day 9), checked off and drawn from stock like any other. Matt: "yes, put add addition in each stage".

## 4. Smaller choices I made while mocking (unchallenged; list them as assumptions in the spec)

- **A day stage** appears for every day that has a Gantt step or recipe additions (Day 9 · Rouse, step only, too),
  except plug dumps and harvests (decision 25). Each shows its Gantt step ("PDH · FV3 · ✓ Checked off 12/18").
- **"Day N"** counts from the first brew day, as recipe lines and D67's need do.
- **The header's two black boxes:** today ("DAY 8 · DIACETYL REST · 70°F SET / FDH due today / Citra 6 · Mosaic 4
  · El Dorado 2 lb") and NEXT ("Crash · Sat 12/26 / day 11 · set 34°F · in 4 days"). There are no countdown timers.
  The primary button is **+ Add reading**.
- **Targets rows:** Brand target, Recipe expected, This batch; columns OG, eOG, FG, ABV, IBU, volume in FV ("This
  batch" OG "measured", eOG "+ dextrose day 6", FG "latest · FG not set").
- **Open by default:** the Readings stage and today's stage (green "Now" chip and border, as on D72).
- **Stage order:** Log, Readings, Yeast, then the day stages in order.
- **A dry hop step checks itself off** on the Gantt when the group's last hop is checked (with decision 5).
- **Knockout readings** come from the turns ("from the turns"); they aren't edited on this screen.
- **Corrections:** un-checking or correcting a fermentation addition adjusts its stock movement as on brew day (D66
  §6.3), until the batch is packaged.
- **Split batches:** each part has its own Fermentation screen, with its share of the lines (as D67's need already
  splits them) and its own readings.
- **Planned need:** a dry hop or fermenter line stops counting when it's checked off; this replaces D67 L5.
- **Add to pitch** is saved on the batch, not on a turn (today every pitch needs a turn; the plan decides the data
  shape), with no amount filled in.
- **Live refresh** (D72's 12 s) and **one sentence writer** for the Log, History and the batch page's Log.
- **The Readings stage chart** marks the Gantt steps (PDH, D-rest, FDH, Crash) and shades today.
- **In the mock, the Log** shows readings, check-offs (with lots and Added at), Add to pitch, plug dumps, and the eOG
  change from a fermenter sugar ("eOG 15.2 → 15.6 °P").

## 5. The mock

**One file:** `docs/current_work/reference/d69_fermentation_screen_mock.html` (local only, git-excluded; open it in a browser; no server
needed). During the session, a copy was served from a scratch folder at `http://localhost:8799/` for Matt; that copy
is temporary, so the reference file is the one to keep. The top bar switches views; **Fit to window** scales the frame
to the window (or Actual size); in the screen views, click a stage's name to open or close it, click "Targets" to
minimize it, and scroll inside the frame (the header stays put). The example batch is **#57 Crusher** in FV3, two
turns brewed Tue 12/15, on **day 8** (Wed 12/23), in Diacetyl rest. All views are **proposed** unless marked "Now".

- **Desktop 1440** (left nav left out to save space; the app keeps it). Sticky header (title, phase line, the two
  boxes, the Fermenting chip, + Add reading) and Targets (open). Stages:
  - **Log** (newest first).
  - **Readings** (Now): the chart (gravity, ABV, temperature, expected FG, step marks, today shaded); the FG box (Not
    set · expected 2.4 °P · Set FG…; ABV on latest); + Add reading; the table (Day, When, Gravity, ABV, Atten., Temp,
    pH, By, Note), with the turns' knockouts as rows.
  - **Yeast:** PITCH (the brew-day pitch, the Add to pitch row, + Add to pitch) and PLUG DUMPS AND HARVESTS (two plug
    dumps done, harvests due day 10 and day 14 with Harvest…, + Plug dump, + Yeast harvest).
  - **Day 3 · PDH** (done): Matt's example group (Citra 3, El Dorado 2, Cascade 1.5 lb), each "2 turns × …".
  - **Day 6 · Diacetyl rest** (done): Dextrose 40 lb in the fermenter (eOG 15.2 → 15.6).
  - **Day 8 · FDH** (Now, name in red): an open group of three hops, one in the Warehouse (⚠), with tickable boxes
    that change the Check button.
  - **Day 9 · Rouse** (step only).
  - **Day 11 · Crash**, tagged "No FG yet · Set it".
- **Brewhouse tablet 800 × 1154** (portrait): D72's two-row header with 48 px targets; Targets minimized to one line;
  the lot under each line's name; check-offs ask for a staff code.
- **Phone 360:** stacked header with the two boxes side by side; the Targets line beside the chip and + Reading
  (opens as a sideways table); lines and readings as cards.
- **Dialogs** (desktop size):
  1. Set FG, and the FG box after it's set (Change…, History).
  2. Gravity check (the reading form only).
  3. Checking off FDH from the Gantt (Check all 3 as planned / Open the Fermentation screen / Check off the step
     only).
  4. Crash check-off with the "No FG yet" reminder.
  5. Moving FDH on the Gantt (its dry hop and need move).
  6. Add to pitch.
  7. Check off Plug dump (a plain confirmation).
  8. Yeast harvest: D64's dialog as it is, and the harvest row after it.
  9. Retroactive OG with turn 3 added the next day (#61: Targets before and after, the ledger per turn, the
     readings per turn).
  10. Add reading, and the tablet's staff-code note.
  11. Edit Batch, **Now** beside **Proposed** (the seven fields struck through, with where they come from).
- **Task board:** the Brewery board, week of Mon 12/21 (Mon and Tue past, Wed today). A Not ready card on Wed (#57 dry
  hop today, Mosaic not On-site, Move…, "Showing since Tue 12/22" in its hover note) and a Short card on Thu (#58 brews
  tomorrow, Citra short 4 lb, Order…, Substitute…). Hover a card for its note.
- **Batch page:** proposed changes marked (Phase, eOG, Attenuation and Next marked NEW; FG and ABV marked FROM
  FERMENTATION); the Fermentation section (dashed gold) after Turns; Recipe, Yeast and Log as placeholders saying what
  changes in them.

## 6. Split and size

**Decided (decision 2):**
- **D69, which holds the prod release** (D66, D67, D68, D72 and D69 go to prod together):
  - the Fermentation screen;
  - dry hop, fermentable, spice and process-aid additions (check-off, drawdown by lot, tied to Gantt steps, groups);
  - readings with ABV and attenuation, Set FG, and Gravity check without Pass / Fail;
  - retroactive OG / eOG;
  - Add to pitch, plug dumps and harvests in the Yeast stage;
  - the Gantt's phase;
  - the batch page Fermentation section and the Edit Batch change;
  - task board warnings.
- **D73, after the release:** brite additions (a new recipe Use and the beer's tank after a transfer, which nothing
  models today). Fermentation timers and server push only if Matt asks for them later.

**My view on size:** D69 grew during scoping. It now also covers the task board warnings (decisions 31–32), the
Gravity check change (decision 10), the batch page and Edit Batch (decisions 33–34), and the per-turn and brewed-turn
rules (decisions 7 and 19). I still think it is **one deliverable**: every piece serves the fermentation record, and
most reuse D72's building blocks. If the plan comes out too large, the **task board warnings are the first piece to
move to D73**: they touch the board, not the batch, and nothing in D69 depends on them. A sensible stage order for the
plan:
1. The data (fermentation checks, readings, FG, pitch without a turn) and the Gantt link.
2. The screen and the groups.
3. Readings, FG and the chart.
4. Yeast.
5. Retroactive OG.
6. The batch page and Edit Batch.
7. The task board warnings.

## 7. Stop 0 carry-ins from D72 (Matt, 2026-12-24)

- D72 DEV QA recheck gap 13 (minor): after Yes on the bittering prompt the line reads "Draft Draft 1 made · Open";
  decision 25 says "Draft v1.3 made · Open".
- Option B: a checked boil hop shows "(plan …)" whenever it's checked. Before the boil time is known: "Boil · 60 min ·
  21 IBU (plan 16.8)" on the scheduled minutes; then the full form. (`turn/lineText.ts` `hopDetail`.)
- Details: `stepwise_results/d72_turn_screen_COMPLETE.md`, "DEV QA recheck 1".
- Matt's check on the Samsung tablet (carried from D72): the alarm sound, the vibration and the screen wake lock on the
  turn screen, on DEV during D69's gate.
