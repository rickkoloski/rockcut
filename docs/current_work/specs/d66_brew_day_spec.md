# D66: Brew Day — Spec

**Status:** APPROVED (Matt, 2026-12-15). Scoping was done in chat on 2026-12-15 ("scoping is done, write the
spec"). Section 2 records Matt's decisions (2026-11-24 to 2026-12-15); section 17 records the lead's
assumptions L1–L20 as reviewed (L9, L10 and L16 changed by Matt; the rest approved as written).
**Series:** D67 planned need, D68 recipes, D70 QA gate and D71 per-worker test users are complete on
`develop` → **D66 brew day** → D69 fermentation. **D66, D67 and D68 go to prod together.** Next new ID: **D72**.
**Branch:** `d66-brew-day`, cut from `develop` @ `e6c6afe`.
**Concepts:** 11_production, 12_ingredients, 13_recipes.

## 1. Why

D68 put the recipes in the app and D67 put a recipe on every planned batch, but nothing records what
happens on brew day. Today a brew is the Brew Log printed from the recipe and filled in by hand, the
brew-day step ticked on the Gantt, and the stock taken off with Record movement. D66 makes brew day a record:
- each batch gets its **own copy of the recipe**, changeable line by line, per turn, until it is packaged;
- a **brew-day screen per turn** on the brewhouse device, a phone or a desktop, where each addition is
  **checked as it goes in** and its stock leaves inventory then, from the lot recorded;
- the **readings** of the Brew Log (kettle fill, mash, lauter, boil, flame out, knockout) and a running
  gravity that the readings correct;
- the **yeast pitch** from a brink by cell count, or from a purchased lot, or marked "Yeast source needed";
  **Add yeast** to a brink by hand;
- the **hop swap** prompt when a lot's alpha moves the IBU, and a **sugar calculator** when the OG will be low;
- the **printed Brew Log filled in** from the record, and a rebuilt **batch page**.

The Len Silverston UDM concepts stay (spec D68 §4.7): the batch's own recipe is a **Work Effort**'s copy of
the Product's routing and bill (an Engineering Change that applies to one batch); a check-off is an
**Inventory Item Variance** of kind used, on the lot (Inventory Item) and location (Facility) recorded; a turn
is a Work Effort of the batch with its readings as **Work Effort** fixed-asset measurements.

## 2. Decisions (Matt)

**Scope (2026-12-15)**
1. **One deliverable** (no separate yeast deliverable).

**The batch's own recipe (2026-11-24)**
2. A batch has its **own copy** of the recipe. Any line can be **added, replaced, split, changed or skipped**
   at any time until the batch is packaged. **Planned and used** are both kept.
3. A change made on turn 1 asks **"just this turn / all remaining turns"**.
4. Changing the copy **before brew day** is allowed, and the batch then **stops following new versions**
   (D67's Publish → Move batches no longer lists it).
5. **"Make a draft recipe from this batch."**
5a. **Each turn can pick its own recipe or version** (Matt, 2026-12-15). The batch's recipe (D67) is the
    default for every turn; a turn may use another version of it or another recipe.

**Lots and stock (2026-11-24, 2026-12-09)**
6. Stock leaves inventory **only when a use is checked off**, by the amount and lot recorded then (D67
   decision 4). D66 checks off the **brew-day** uses (mash, kettle / boil, First Wort, flame out, whirlpool,
   hop stand); dry hops and fermenter lines are D69's.
7. **Hops** follow the variety's use order and **spill** into the next lot with a weighted alpha; "Source
   needed" when there is not enough. The brewer is told any time a line switches lots. **Grain:** the maker's
   product, oldest lot received first, the brewer can override; entered as **sacks + loose lb**. **Later turns
   continue the lot.**
8. Grain with a different lot extract shows the **new OG**; the lb are never changed for the brewer.
9. **"Source needed"** for short hops or grain: the brew is still saved.

**The brew-day screen (2026-12-15)**
10. **One brew-day screen per turn**, used everywhere: on the brewhouse device with a staff code, and from
    the batch page on a phone or desktop. It opens from the batch page and from the brew-day step on the
    Gantt and the board.
11. Each line is **checked as it goes in**, with the planned lot and amount filled in and editable; stock
    leaves then. **Un-checking** puts it back.
12. **Readings:** everything on the Brew Log (kettle fill readings; the brew-step times and readings; pre-boil
    and end-of-boil gravity and volume; knockout temperature), plus (round 2): **end-of-boil gravity and
    post-boil pH at flame out** (OG and knockout pH stay at knockout); each hop line's **actual IBU** and the
    turn's total; **kettle salt timing at flame out** (D68 carry); **knockout volume (bbl)** per turn.
13. The **printed Brew Log** after brewing is the same one-page sheet, **filled in from the record**.
14. **Starting turn 1** gives the batch its batch number and sets it to **Brewing**. Finishing the last turn
    offers to **check off the brew-day step**; the batch is then **Fermenting**. Checking off the step with no
    brew record needs the brewer to **approve "No brew record"**.
15. **Corrections:** any Brewery member, and the brewhouse device with a staff code, can correct a turn until
    the batch is packaged. Changing a checked line's amount or lot adjusts its movement; every change keeps
    who and when.
16. **Staff code on the device:** entered once to **start or join** a turn; the turn screen stays that
    person's until they finish, hand over or leave it **idle for 30 minutes**. A check-off by someone else asks
    for their code.
17. **No offline mode.** Each check-off shows Saving, then Saved; a failed save stays on screen as **"Not
    saved" with Retry**, and leaving the screen asks first.
18. **Sugar calculator:** once pre-boil or end-of-boil gravity is entered and the OG will be low, the screen
    offers **"Add N lb dextrose (or DME)"**; accepting adds a kettle line, checked off and drawn like any other.
    (2026-11-24: a dextrose / DME calculator in D66.)

**IBU and hops (2026-11-24)**
19. **Over-target hop lot swap.** Before the bittering is in: if another line takes the turn over target,
    warn and suggest bittering 0 **and** reducing that line to hit the target; the brewer chooses each part.
    After the bittering: warn and suggest the amount for the current addition; the brewer may skip, keep the
    original or use a portion. **Never negative, never applied by itself.** No suggestion within the
    **IBU tolerance** (Brewery setting, ±2). On turn 2 (and later), offer **the recipe target** (default) or
    **bring the batch average back**.
20. A brew-day change of a hop's lot adjusts **that brew only**, and asks whether to change the recipe's
    default bittering weight to match the brand IBU.

**Gravity (2026-11-24)**
21. A **running ledger** of volume and extract per turn, then per batch; the expected °P comes from it.
    **Measurements override** the ledger (gravity and volume, usually together at end of boil). Unfermentables
    follow the brand's attenuation. Retroactive OG for sugar or turns added in fermentation is D69's.

**Yeast (2026-11-25, 2026-12-09)**
22. **Pitch:** prompt for the **strain**, then the **brink**; take that brink's **latest measured cell count
    (on or before the use day)** and give the **weight to pitch** (cells needed ÷ count × slurry density
    8.8 lb/gal, Brewery setting).
23. **A brew is always saved.** A pitch with no matching yeast record is marked **"Yeast source needed"**.
24. **"Add yeast" to a brink by hand**, with no harvest step, from any source: a lab or purchase, another
    brewery, a starter, or a fermenter, including a late record of yeast taken from a batch already packaged.
    (a) A known source batch defaults the generation, strains and Mother from it; all can be changed.
    (b) **Backdating is history that never takes over recorded entries:** a record dated before an existing
    one closes the day before the next known record starts ("replaced by"), with no question, in any entry
    order. Dated inside an existing record's span: ask "dumped and replaced" only if that record has no entries
    after the date; otherwise refuse with a sentence naming the later entry.
    (c) **Purchased yeast:** ask the brewer whether to draw down the inventory lot.

**Batch page (2026-12-15)**
25. The batch page shows a **summary**, the batch's **own recipe** (planned against used), **each turn's brew
    record** with Show Brew Log, **yeast**, the **log timeline**, and its **planned need and shortages** (D67).

**Old tables and backlog (2026-12-15)**
26. **Rebuild `brew_turns`**; keep `batch_log_entries` as the batch's **log timeline** (brew-day events,
    notes, and D69's readings later). The old Brew Turn and Log Entry dialogs are replaced. Prod has **0
    brew turns and 0 log entries** (checked 2026-12-15; 11 batches).
27. **Taken into D66:** 6712 (Brew Log in one read; Scale in one write), 4987 (**°Plato** for brew-day
    gravity, SG still accepted), 6503 (the recipe editor's "Not saved" warning), 6302 and D63's
    Gantt-deleted batch from Back, 6303, **code splitting** and **6711** in Stop 0, the shared `pickBrand`
    helper and a delete path for `[TEST-TEMP]` brands with recipes, 5910, 3856.

## 3. Stop 0: carry-ins

**Must-fix**
1. **6507** (D68 gap 4): changing the bittering hop's Use leaves the screen and the stored data out of step.
2. **6895**: two saves in one batch dialog block each other on a slow network (recheck on the brewhouse
   device on a slow network).
3. **6896**: after a stale recipe save, the batch dialog's Recipe picker keeps the rejected choice (recheck
   with two people).
4. **6897**: the Batches Active / Completed list scrolls sideways at 360 px and hides its controls.

**Minor**
5. **6898**: the taproom device's typed brewery URLs show a block page; go Home instead.
6. **6899**: Record movement's Location help describes the wrong draw order; say what `Locations.draw_order`
   does.
7. **D70's 3 `react-hooks/set-state-in-effect` errors** (`BatchFormDialog.tsx`, `BatchLogEntryDialog.tsx`,
   `BrewTurnDialog.tsx`): gone with the rebuilt dialogs, or fixed where a dialog stays. `pnpm lint` clean.
8. **The maker search loses typing after the first key** on Add (`ProductDialog.tsx`, "Other maltster…");
   take out `d65-fix-3`'s retry with it.
9. **Batch dialogs:** 4986 (log time saved as UTC: enter and show Denver wall-clock time), 5203 (selects tied
   to their labels), the batch halves of 4084 (lint) and 4989 (form checks), Edit Batch number.
10. **D63's carry-in and 6302:** a batch deleted on the Gantt still shows from Back; on a phone, Forward after
    Back from a delete returns to the deleted page. Both say "This batch was deleted" (or the row's own
    word) and offer the list.
11. **6303:** saving a yeast product with an ingredient that doesn't exist gives a sentence that says so.
12. **5910:** a brewed batch's bar drag is refused by a finished step's planned day; a finished step doesn't
    block the drag.
13. **3856:** repo telemetry and SQLite PRAGMA health logging (the task's scope).

**Build and test**
14. **Code splitting:** route-level `lazy()` for recipes, ingredients, production and batches. The main
    bundle well under 2 MiB; the shared devices still precache every chunk (L17). Record before/after.
15. **6711:** `ingredients` at 4 workers (move `d63-stop-3` to a solo project, fix the two count assertions,
    add it to `COPYING_PROJECTS`). Record the full-run time before/after.
16. **`pickBrand`** to a shared helper and used by the 5 specs that pick a brand by plain click
    (`batches:35`, `d49-pencilled:48`, `d48-fix-cycle-3:97`, `d50-brewhouse-device:133`, `pre-brew:95`); a
    delete path for `[TEST-TEMP]` brands with recipes in setup cleanup.
17. **`tests/impact.ts`:** add brew day ↔ ingredients, brew day ↔ yeast, brew day ↔ production couplings.

## 4. The batch's own recipe

### 4.1 Data
- A batch's recipe becomes **its own copy** (batch recipe lines, salts and steps, copied from the version
  with D67's substitutions applied) when the first of these happens: a line is changed on the batch, or
  turn 1 starts (L5). Until then the batch follows its version as in D67.
- Each copied line keeps its **source line** (for "planned") and has its own amount, unit, use, minutes, day,
  product / ingredient and preferred lot. A line can be **skipped** (kept, amount 0, marked skipped), **split**
  (two lines from one, e.g. two lots or two products) or **replaced** (another product).
- **Per turn:** a change made from a turn screen applies to **this turn** or **all remaining turns** (decision
  3); a turn's own value overrides the batch line for that turn only.
- The batch shows **"Own recipe · from <recipe> <version>"** once copied. D67's Publish → Move batches skips
  it (decision 4). Changing its recipe or version on the batch dialog asks first ("Replace this batch's own
  recipe? Its changes are lost.") and changes only the turns that **haven't started** (L16).

### 4.1a A recipe per turn (decision 5a)
- Each turn has its **recipe version** (`brew_turns.recipe_version_id`, kept by D68 for this). A turn with
  none set follows the batch's recipe; a turn set on its own keeps its choice when the batch's recipe changes.
- **Where it's chosen:** the batch page's Turns list (a Recipe pick on each turn not yet started) and the
  **Start turn** dialog (default: the previous turn's recipe and version; turn 1: the batch's). The pick lists
  the brand's recipes in use first (each with its versions), then **Other recipes…** (any published recipe).
- A turn on a recipe other than the batch's gets **its own copy** of that version's lines (same rules as
  §4.1); "All remaining turns" changes apply to the remaining turns **on the same recipe and version**.
- A turn's recipe can change until its **first check-off**; after that it is fixed (Change on its lines
  still works).
- The turn screen, its targets (OG, IBU, SRM, yield), the swap prompt and its Brew Log use **the turn's**
  recipe. The batch shows "Mixed recipes" in its summary when turns differ, listing each turn's.
- **D67 Publish → Move batches** lists a batch when any of its unstarted turns follow that recipe; moving it
  moves only the turns that follow the batch's recipe (turns set on their own stay).

### 4.2 Editing it
- On the batch page, **Recipe** opens the batch's recipe in the recipe editor's layout (sections, units,
  math in cells, reorder), titled with the batch; Save writes the batch's copy only. The editor's "Not saved"
  warning on reload or close (6503) applies here and on recipes.
- From a turn screen, a line's **Change** opens a small dialog (amount, lot, product, Use / minutes) with
  "This turn / All remaining turns".
- **Make a draft recipe from this batch** (batch page menu): the brewer picks a turn (default: the last
  finished); a new draft on **that turn's** recipe with its **used** lines (planned where not checked),
  **not scaled** (Matt, 2026-12-21, DEV QA gap 5): the amounts as used, the recipe's yield and settings
  unchanged, auto process aids still auto; it opens in the editor.

### 4.3 Planned need (D67)
- Each **turn** counts its own recipe's lines (its copy when it has one), in D67's order and rules; the
  two-day split (D67 `day_one_turns`) puts each turn's lines on its day.
- A brew-day line **stops counting when it is checked off** (replaces the brew-day half of D67's L5
  interim); on hand drops by what was recorded. A turn not yet brewed keeps counting.
- With "No brew record" approved (decision 14), the batch's brew-day lines stop counting and nothing leaves
  inventory (L4).

## 5. The brew-day screen (turn screen)

### 5.1 Getting there
- **Batch page → Turns → Turn N → Brew** (or Open, once started).
- The **brew-day step** on the Gantt, the Brewery board and the brewhouse device: its menu gets **Brew
  turn N** for each turn of that day (two-day brews use D67's `day_one_turns`).
- URL `/batches/:id/turns/:n`; phone Back leaves it (asks first when something is Not saved).
- **Added at the gate (Matt, 2026-12-16):**
  - **Brew button:** a visible **Brew** button on the brew-day task card (Brewery board) and in the Gantt's
    batch dialog, offered **on the brew day only** (and the day before or after, for an early or late
    brew). It opens the batch's next unfinished turn; on a turn not started, the **Start** dialog opens at
    once. Tapping the card or the bar still does what it did. The ⋮ menu's and the step dialog's **Brew turn
    N** stay.
  - **Brewery → Dashboard Brew card:** **Brew** defaults to the batch scheduled today (the next unfinished
    turn, Start open as above); beneath it, a list of every other planned or brewing batch with turns left,
    each opening its next turn. The **brewhouse device** gets the Dashboard (view only) with this card; Start
    still asks for a staff code.
  - **Batches in the Brewery nav** after Production (people and the brewhouse device, view only for the
    device); the turn screen's batch number and the Gantt batch dialog link to the batch page (closes
    4989's last item).

### 5.2 Layout
In Brew Log order, one column on a phone, two on a tablet in landscape and wider:
1. **Header:** batch number, brand, recipe and version ("Own recipe" when copied), turn N of M, brew date,
   brewer (who holds the screen), Hand over, Finish turn.
2. **Targets bar:** target and expected OG (°P, SG beside it), IBU (recipe target, this turn's actual so far,
   the batch's average), SRM, volume into the fermenter.
3. **Salts** (oz): Mash, Lauter, Kettle; each a check-off; Kettle salts record **when** (kettle fill or flame
   out, decision 12).
4. **Grist:** each grain line: product, lot (oldest first, changeable), planned lb, **sacks + loose** entry
   (pack size from the product), check. Total grist.
5. **Mash / lauter steps** (times and readings, §5.4).
6. **Kettle fill readings:** from the 3rd bbl to ceil(pre-boil volume), every bbl: Grant pH, Grant gravity,
   Kettle pH, Kettle gravity.
7. **Boil:** pre-boil volume, gravity, pH; **First Wort, boil hops, kettle sugars, process aids, spices** in
   time order with minutes; each a check-off.
8. **Flame out:** kettle volume, **end-of-boil gravity, post-boil pH**; flame-out lines.
9. **Hop stand / whirlpool:** times, hop stand temp; whirlpool and hop stand hops.
10. **Knockout:** start, OG, knockout pH, end, **knockout volume (bbl)**, HeatX temp, ferm temp, set temp.
11. **Pitch** (§7).
12. **Notes** for the turn.
- Dry hop and fermenter lines show greyed under "Later (D69)" with their day, not checkable (L1).

### 5.3 Checking a line off (decisions 6, 7, 11)
- Each brew-day line has its **planned** amount and lot filled in; the brewer may change the amount and lot
  (or split across lots) and **checks it**. The check writes a `used` movement per lot drawn, with the batch,
  the turn, the location (D67 draw order within the lot), who and the device; the line shows "✓ 2.0 lb ·
  H-12 · 14:32 · Ana".
- **Hops:** lots from the variety's use order; when the first lot can't cover the amount, the rest **spills
  into the next lot** and the alpha shown is the weighted one; the screen says "Switched to lot H-14 for
  0.6 lb". Not enough in all lots: the check is still saved, the shortfall is marked **Source needed** and
  nothing is drawn for that part (decision 9).
- **Grain:** sacks + loose → lb; oldest lot first; a different lot's extract recalculates expected OG (no lb
  change, decision 8). Short: Source needed, as hops.
- **Later turns continue the lot** the previous turn ended on.
- **Un-check** returns the stock (the movements are removed, D64's `LotPitches` rule: refused when a count
  of the product after it would double the stock; the sentence says which count).
- A check needs a holder (§6) on the brewhouse device; any Brewery member elsewhere.
- **Saving:** each check shows Saving → Saved; a failure leaves the line **Not saved** with **Retry**; leaving
  with any Not saved asks first (decision 17). A stale write (someone else changed the line) is refused with a
  sentence and the line reloads.

### 5.4 Readings
- **Time rows** (Mash-in, rests, Vorlauf, Lauter start / end, Boil, Flame out, Hop stand, Whirlpool, Whirl
  rest, Knockout start / end, Pitch): a **Now** button and an editable time (Denver).
- **Reading rows:** strike temp / pH, rest temps and pH, mash temp, first and last gravity / pH, max temp,
  kettle temp, the kettle fill readings, pre-boil volume / gravity / pH, kettle volume and end-of-boil
  gravity / post-boil pH at flame out, hop stand temp, OG / knockout pH, knockout volume, HeatX, ferm and set
  temps.
- The **target** shows at the right (from the brew log calc), as on the printed sheet. All readings are
  optional (L12).
- **Gravity** in **°P** with SG accepted (4987, §8); temps in °F; volumes in bbl.

### 5.5 Running gravity (decision 21)
- The turn's **expected °P** at each point comes from the extract drawn (checked grain and sugars at their
  lots' extract and moisture) and the volume; a measured gravity or volume **overrides** it from that point
  on.
- The **batch** blends its turns by extract and knockout volume; the batch page shows the blended OG and
  volume. D69 adds fermentation additions to the same ledger.

### 5.6 IBU and the hop swap (decisions 19, 20)
- Each hop line shows its **IBU** at the lot's alpha (Brewery setting equation, as the printed sheet); the
  turn's total and the batch's average are in the targets bar.
- When a lot change or spill takes the turn's IBU outside the target ± tolerance, the **swap prompt**
  follows decision 19; nothing changes until the brewer chooses. Turn 2+: "Aim for: Recipe target / Bring
  the batch average back".
- After a brew-day hop lot change: "Change the recipe's bittering default to X lb to hit the brand IBU?"
  (decision 20; Yes makes a draft on the recipe, never edits a published version).

### 5.7 Sugar calculator (decision 18)
- After a pre-boil or end-of-boil gravity, when the expected OG is below target by more than 0.5 °P (L9):
  "OG will be 13.9 °P (target 14.6). Add 42 lb dextrose to the kettle?" with a product choice among the
  Sugars that have extract (dextrose 91.3%, DME 96%), rounded to 0.5 lb. Accepting adds a **kettle sugar
  line** to this turn (marked "added on brew day"), ready to check off.

### 5.8 Finishing
- **Finish turn:** lists unchecked brew-day lines and empty key readings (OG, knockout volume) and asks; the
  turn is **Finished** (correctable, §6.3).
- After the **last turn** of the day: "Check off Brew day?" (decision 14) → the step is checked as today
  (batch number already set at turn 1; status Fermenting).
- A **two-day** brew: the step for each day is offered after that day's last turn.

## 6. Who and when

### 6.1 Starting, numbering, status (decision 14)
- **Start turn N:** asks the turn's **recipe and version** (§4.1a) and, on turn 1, the brew date (default
  today) and the batch number (the next number,
  as the Gantt gives it today); the batch is **Brewing**. A planned batch with no recipe can still be brewed:
  the screen has no lines, readings only, plus **Add line**.
- The brew-day step's check-off with **no turns started** asks "No brew record for this batch. Check off
  anyway?"; Yes records the approval (who, when) and the batch shows **"No brew record"**. A record can still
  be added afterwards (L4).

### 6.2 Holding the screen on the brewhouse device (decision 16)
- **Start** or **Join** asks for a staff code; the screen shows "Brewing: Ana". The code is kept for this turn
  screen and sent with each write until **Finish**, **Hand over** (asks the next person's code) or **30
  minutes idle**, after which the next action asks again.
- A check-off by someone else: **"Not Ana? Enter your code"** on that action only.
- Signed-in people (phone, desktop) act as themselves; the turn shows each check's person.

### 6.3 Corrections (decision 15)
- Until the batch is packaged, a finished turn opens in the same screen with **Edit** (any Brewery member;
  the device with a code). Changing a checked line's amount or lot **adjusts its movements** (delete and
  write, as one transaction); changing a reading keeps the old value in the history.
- **History** on the turn: every change, who, when, on which device.

## 7. Yeast

### 7.1 Pitch on the turn screen (decisions 22, 23; L10)
- **Pitch** asks **Strain** (the turn's recipe's yeast line preselected; any strain), then **Source**:
  - **A brink** with that strain: shows each brink's latest count on or before today ("YB2 · 1,410 M/mL ·
    counted 12/12 · 38 lb on hand"); the weight to pitch = cells needed for the **batch's total target OG and
    volume** (all turns; each turn's own recipe target OG × its volume when turns differ) at the recipe's pitch rate ÷ count × slurry density, less what is already pitched,
    rounded to 0.5 lb; editable. Saves through D64's
    `Harvests.pitch` with the turn.
  - **A purchased lot** (bricks / pitchables): count to pitch from the product's pitch size; draws down the
    lot through D64's `Inventory.pitch`.
  - **No record:** the pitch is saved with the strain and amount and marked **Yeast source needed**; nothing
    is drawn.
- A brink with no count on or before today: the weight is blank, the brewer types it, the screen says "No
  count for YB2 yet".
- The batch page and the Gantt bar show **Yeast source needed** until it is resolved: **Link a source** on the
  pitch picks a brink record or a lot (writing the draw then, dated the pitch day, by D64's backdating
  rules) or **Add yeast** (§7.2) first.

### 7.2 Add yeast to a brink by hand (decision 24)
- **Yeast → Brinks → Add yeast** (and from a brink's menu): brink, date, strain(s) / products, lb, source:
  **Lab or purchase** (lot optional), **Another brewery** (name), **Starter**, **A batch** (any batch, packaged
  ones too). Generation and Mother default from the source batch (a), else generation 0 for a lab pitch; all
  editable.
- **Backdating** follows decision 24(b) exactly; the refusal names the later entry ("YB2 has a count on
  12/10 after this date").
- **Purchased:** "Draw down lot Y-3 by 2 bricks?" Yes writes the `used` movement (c).
- Brewhouse device: with a staff code.

## 8. °Plato (4987)
- Brew-day gravity fields (turn readings, batch OG / FG on the batch page) take **°P or SG**; a unit toggle
  per field remembers the person's last choice; stored as SG (`Brewing.Ranges` limits stay); shown in °P
  with SG beside it. The cubic conversion (`Recipes.Calc.plato/1`, `sg/1`) is the only one used.

## 9. The batch page
- **Summary:** number, brand, status, tank(s), brew dates, recipe / own recipe, turns M, blended OG and
  volume, IBU, flags (Source needed, Yeast source needed, No brew record).
- **Recipe:** planned against used per line (turn by turn on expand), skipped and added lines marked; Edit
  (§4.2), Make a draft recipe.
- **Turns:** a row per turn (status, date, brewer, OG, volume, IBU) → Open; **Show Brew Log** per turn.
- **Yeast:** D64's section, plus pitches by turn and Yeast source needed.
- **Log:** the timeline (brew-day events from the turns, notes, later D69 readings); **Add note**.
- **Need:** D67's Need tab for the batch.
- At 360 px no sideways page scroll (6897 rules); phone Back closes its dialogs.

## 10. The Brew Log
- **One read** for the Brew Log (6712.1): version or batch, turn, and settings together.
- **From a batch turn:** the same one-page sheet (D68 Layout B) with the recorded values in the blanks:
  lots and alpha, used lb, actual IBU per hop line and total (decision 12), times, readings, kettle fill
  readings, flame-out gravity and pH, knockout volume, pitch (strain, brink or lot, lb). Unrecorded blanks
  stay blank. "Show Brew Log" before brewing still prints the blank sheet (D68).
- **Recipe Scale** saves its scaled lines **in one write** (6712.2).

## 11. Permissions

| Action | Brewery member | Brewery manager | Owner | Others | Brewhouse device | Other devices |
|---|---|---|---|---|---|---|
| See batch pages, turns, Brew Log | ✓ | ✓ | ✓ | – | ✓ | – |
| Start / join / hand over a turn; check off; readings; pitch | ✓ | ✓ | ✓ | – | ✓ with a staff code | – |
| Correct a finished turn (until packaged) | ✓ | ✓ | ✓ | – | ✓ with a staff code | – |
| Change the batch's own recipe | ✓ | ✓ | ✓ | – | ✓ with a staff code (turn screen Change only) | – |
| Make a draft recipe from a batch | ✓ | ✓ | ✓ | – | – | – |
| Approve "No brew record" | ✓ | ✓ | ✓ | – | ✓ with a staff code | – |
| Add yeast to a brink; link a yeast source | ✓ | ✓ | ✓ | – | ✓ with a staff code | – |
| Add a log note | ✓ | ✓ | ✓ | – | ✓ with a staff code | – |

All through `Authz` (`can?/3`), with parity rows; `Authz.Device` gains the batch page reads and the turn
writes above for a Brewery-home device only. A valid code from someone not allowed says "can't do this here"
and isn't counted (D50).

## 12. Not in D66
- Dry hop and fermenter additions, their check-off and drawdown; fermentation readings; retroactive OG; FG
  checks (D69). Until D69, dry hop and fermenter lines are drawn with Record movement (D67 L5, L1 here).
- An offline mode (decision 17).
- New notifications (L3).
- Holding lots for a batch (D67 decision 4).
- The test sweep (selector stand-ins, 5911's real fixes) after D66.

## 13. Data and release
- **Migrations (outline; the plan fixes names):** rebuild `brew_turns` (batch, number, day, recipe version
  (nil = the batch's), status
  not_started / in_progress / finished, brew date, started / finished at and by, holder, knockout volume,
  notes, `lock_version`); turn readings (turn, key, value, unit, at, by, device; history kept); batch recipe
  lines / salts / steps (copy, source line, skipped, added-on-brew-day, per-turn overrides); line check-offs
  (turn, batch line, amount, by, device, at; movements reference it); `inventory_movements.brew_turn_id`;
  yeast pitch on a turn (strain, lb / count, source kind, source id or none = Yeast source needed);
  `yeast_harvests` source fields (kind, batch, partner name, note); the "No brew record" approval on the
  brew-day step; `batch_log_entries` kept (Denver time fix). Prod has 0 brew turns and 0 log entries, so the
  rebuild needs no data step.
- **Reseed:** synthetic batches get turns, check-offs and pitches for brewed batches; `[TEST-TEMP]` cleanup
  covers the new tables.
- **Prod (with D67 and D68):** the release plan covers D67's import and its one-time recipe step (D67 L15);
  D66 adds none. Rollback = the pre-release snapshot, then the previous images.
- **Tests:** ExUnit for check-off and un-check movements, spill, Source needed, the draw order by location,
  corrections, the batch copy and per-turn overrides, the gravity ledger, IBU per lot, the swap suggestions
  (each branch of decision 19), the sugar calculator, pitch weight, backdating (every branch of decision
  24b), °P ↔ SG, permissions parity rows; Playwright per scenario group (§15); `[TEST-TEMP]` names and
  cleanup; new specs in `tests/impact.ts`.

## 14. Building it: stages
0. **Stop 0** (§3): carry-ins, code splitting, 6711, `pickBrand`, `impact.ts`.
1. **The batch's own recipe** (§4): data, copy, editor on the batch, per-turn overrides, draft from batch,
   D67 need and Publish rules, 6503.
2. **Turns and check-off** (§5.1–5.3, §6): rebuilt `brew_turns`, the turn screen, check-off / un-check
   movements, holder and staff code, corrections, history, start / finish, No brew record.
3. **Readings, gravity, IBU** (§5.4–5.7, §8): readings, °P, the ledger, IBU per lot, the swap prompt, the
   sugar calculator.
4. **Yeast** (§7): pitch on the turn, Yeast source needed and linking, Add yeast by hand with backdating.
5. **Batch page and Brew Log** (§9, §10): the rebuilt page, the log timeline, the filled-in Brew Log, 6712.
6. COVERAGE, then the gate: local gate → local QA (360 px, slow network on the brewhouse device, two people
   on one turn) → DEV Playwright + DEV QA. QA briefs reach every screen by tapping through the app; every
   destructive step by exact id on its own `[TEST-TEMP]` rows.

## 15. Persona scenarios

**The batch's own recipe**
- As `brewer1`: planned batch #P on `[SEED]` recipe A 1.0, 2 turns. Batch page → Recipe → change the boil hop
  from 2.0 to 2.5 lb, Save: "Own recipe · from A 1.0"; Need shows 5.0 lb for the batch. Publish A 1.1:
  the Move batches list doesn't include #P.
- Change the batch's recipe to B on the batch dialog: asked "Replace this batch's own recipe?"; No keeps it.
- Skip the Whirlfloc line, split the base malt across two products, replace a hop with another variety:
  Need follows; planned against used shows each.
- Batch on A 1.0, 2 turns: set turn 2 to **A 1.1** on the Turns list: Need counts turn 1 on 1.0 and turn 2
  on 1.1; the summary says "Mixed recipes". Start turn 2: the dialog offers A 1.1 (the previous pick); change
  it to recipe B (Other recipes…): the turn screen's targets and Brew Log are B's. After turn 2's first
  check-off its recipe can't be changed. Change the batch's recipe to C: only turns not started without their
  own pick follow.

**Brewing a turn (desktop and phone)**
- As `brewer1`: Start turn 1 on #P: batch number assigned, status Brewing. Check the mash salts and each
  grain line (sacks + loose: 6 sacks + 15 lb = 315 lb); the lot's on hand drops by what was recorded; Need no
  longer counts turn 1's grain; turn 2's still counts.
- A boil hop whose first lot has 1.4 lb for a 2.0 lb line: "Switched to lot H-14 for 0.6 lb", weighted alpha,
  IBU updates. A hop with 0.5 lb in all lots for 2.0 lb: checked, **Source needed** 1.5 lb, 0.5 lb drawn.
- Un-check a hop: stock back. Un-check one after a count of that product: refused with the count's date.
- Readings: pre-boil 13.2 °P at 8.3 bbl → the sugar calculator offers dextrose; accept 20 lb; check it off;
  expected OG updates. Type end-of-boil 1.059 SG: shown 14.5 °P.
- Finish turn 1 with OG blank: asked, finish anyway. Turn 2: lots continue from turn 1; "Aim for: Recipe
  target / Bring the batch average back" when its hop lot's alpha differs.
- Finish turn 2: "Check off Brew day?" Yes: status Fermenting; the Gantt's step shows done.
- At 360 px the turn screen has no sideways scroll; phone Back from the turn screen with a Not saved line asks.

**Brewhouse device**
- As `breweryDevice`: open the brew-day step on the device → Brew turn 1 → code for `brewer2` → "Brewing:
  brewer2". Checks go through without asking again for 30 minutes; after 30 idle minutes the next check asks.
- A check by someone else: "Not brewer2? Enter your code" → `brewer1`'s code: the line shows brewer1.
- Hand over to `brewer1`: the header changes; History shows both.
- A taproom device can't open `/batches/:id/turns/1` (Home).

**Slow network and two people**
- On a slow network (devtools throttling) on the device: check three lines quickly: each shows Saving →
  Saved in order; drop the network: the line shows Not saved and Retry; Retry after reconnect saves once.
  Leave the screen with a Not saved line: asked. (6895 recheck.)
- `brewer1` (desktop) and `brewer2` (phone) on the same turn: both check different lines; both see both.
  Both change the same line's amount: the second gets the stale sentence and reloads.

**Corrections**
- As `breweryMgr`: on a finished turn, Edit a grain line from 315 to 300 lb: the lot's on hand goes up 15 lb;
  History shows the old value, who and when. After the batch is packaged: Edit is gone.

**No brew record**
- As `brewer1`: check off the brew-day step of a batch with no turns: "No brew record for this batch. Check
  off anyway?" → Yes: the batch shows "No brew record"; nothing left inventory; Need stops counting its
  brew-day lines. Then start turn 1 from the batch page: allowed; checks draw stock.

**Yeast**
- As `brewer1` on turn 1: Pitch → strain from the recipe → YB2 (count 1,410 M/mL on 12/12): "Pitch 63.0
  lb" (both turns); change to 30; Save: YB2 on hand drops 30 lb; the batch page Yeast section shows it under turn 1.
- Pitch with no brink or lot of that strain: **Yeast source needed** on the batch page and the bar. Yeast →
  Add yeast to YB3 from "A batch" (a packaged batch): generation and Mother default from it; Save; back on the
  pitch, **Link a source** → YB3: the flag clears; YB3's draw is dated the pitch day.
- Add yeast dated before YB1's current record: it closes the day before ("replaced by"); dated inside a record
  with a later count: refused naming the count.
- Purchased bricks: "Draw down lot Y-3 by 2 bricks?" → Yes: lot drops; No: nothing drawn.

**Batch page and Brew Log**
- As `brewer1`: the batch page shows the summary, Recipe planned against used, Turns, Yeast, Log, Need.
  Show Brew Log for turn 1: one Letter page with the recorded lots, lb, IBU per hop line and total, readings
  and the pitch. Print preview: one page.
- Delete a batch on the Gantt, press Back: "This batch was deleted" (D63 carry-in); on a phone, Forward
  again: the same sentence (6302).

**Stop 0**
- Each must-fix and minor carry-in in §3 has its own scenario from its task (QA rechecks 6895 on the device
  on a slow network and 6896 with two people).

## 16. Watch-outs for the plan
- **Bundle size:** 2.14 MB against the 3 MiB precache limit; code splitting is Stop 0, before the turn
  screen adds to it.
- **Schedule read budget:** D66 adds the batch copy and check-offs to planned need; if the read grows,
  `Locations.readiness/0` in one query first (D67 Follow-Up).
- **Movements and counts:** un-check and corrections follow D64's `LotPitches` count rule; a check-off and its
  movements are one `BEGIN IMMEDIATE` transaction with the draw order.
- **Staff code holding:** the code lives in the turn screen's memory only (never storage), as `acting.ts`
  does with a 30-minute idle (L7).
- **Old dialogs:** BrewTurnDialog and BatchLogEntryDialog go; their specs are replaced, not left skipped.
- **The device's allowlist** (`Authz.Device`) widens only for Brewery-home devices; parity rows for every new
  action.
- `pnpm typecheck`, never `pnpm tsc --noEmit`.

## 17. Lead's assumptions (for Matt's review)
- **L1** Dry hop and fermenter lines show on the turn screen and the Brew Log but can't be checked there;
  until D69 they're drawn with Record movement (D67 L5).
- **L2** Readings in °F, bbl and °P (SG accepted); times are Denver wall-clock (fixes 4986).
- **L3** No new notifications: Source needed, Yeast source needed and No brew record show on the batch and
  the Gantt only.
- **L4** "No brew record" approved: the batch's brew-day lines stop counting as need and nothing leaves
  inventory; a record can still be added later, and its checks draw stock then.
- **L5** The batch's own copy is made at its first change or when turn 1 starts, whichever comes first; D67's
  substitutions go into it.
- **L6** Un-checking, like corrections, is open to any Brewery member (and the device with a code), with
  History; not limited to the person who checked.
- **L7** The 30-minute idle hold is per turn screen; closing the screen or the app ends it.
- **L8** A recipe-less planned batch can be brewed (readings and Add line only).
- **L9** The sugar calculator triggers when the expected OG is more than **0.5 °P** below target (Matt,
  2026-12-15); rounds to 0.5 lb; offers Sugars with an extract value, dextrose first.
- **L10** The pitch is calculated from the batch's **total target gravity and volume** (all turns; Matt,
  2026-12-15). It is recorded on whichever turn it happens; a later pitch offers what is still needed, and
  the batch page shows pitched against needed for the batch.
- **L11** Kettle fill readings rows from the 3rd bbl to ceil(pre-boil volume), as the D68 sheet.
- **L12** Every reading is optional; Finish turn lists missing OG and knockout volume but doesn't block.
- **L13** The batch's blended OG is by extract and knockout volume of its finished turns; fermentation
  changes are D69's.
- **L14** Make a draft recipe uses one turn's used lines (default the last finished) as used, not scaled
  (Matt, 2026-12-21); auto process aids stay auto.
- **L15** Starting turn 1 takes the next batch number the Gantt would give at check-off today, and the
  brew-day step's check-off no longer assigns one when a turn has.
- **L16** (Matt, 2026-12-15: each turn picks its own recipe or version.) A turn's recipe can change until
  its first check-off; the batch's recipe can change any time and applies to the turns not started that
  don't have their own pick. Line changes stay open until packaged.
- **L17** Code splitting keeps the shared devices precaching every chunk (they work as before); phones and
  desktops load chunks on demand.
- **L18** Corrections keep each old reading value in History; movements changed by a correction are deleted
  and rewritten (the History keeps what they were).
- **L19** "Add yeast" with a purchased lot left blank (lab pitch with no inventory) writes no movement.
- **L20** 3856's telemetry logs only (no dashboard), per the task's scope.
