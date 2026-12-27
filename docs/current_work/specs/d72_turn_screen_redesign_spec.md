# D72: Brew Turn Screen Redesign — Spec

**Status:** APPROVED (Matt, 2026-12-22). Scoping was done in chat on 2026-12-17 and 2026-12-21 ("start the
spec"). Section 2 records Matt's decisions; section 16 records the lead's assumptions L1–L16, approved as
written.
**Series:** D66 brew day, D67 planned need, D68 recipes, D70 QA gate and D71 per-worker test users are
complete on `develop` → **D72 turn screen redesign** → D69 fermentation. **D66, D67, D68, D72 and D69 go to
prod together, after D69.** Next new ID: **D73**.
**Branch:** `d72-turn-screen`, cut from `develop` @ `27246e9`.
**Concepts:** 11_production, 13_recipes.
**Mocks (Matt approved, 2026-12-21):**
- Desktop, Brewing and Finished boards: https://claude.ai/artifact/RgzenYwwuL2Z6okLNtXV4K
- Phone (360 px): https://claude.ai/artifact/49X4SMxKb2K6otcrwcZ5Ur
- Brewhouse tablet, landscape (1280 × 800): https://claude.ai/artifact/TYtshKAk283MQT8SiGuMHz (header
  across the top; its "Side rail" tweak is **not** chosen). **Its one-row header is replaced by decision 37.**
- Tablet header, portrait 800 × 1154 and landscape 1154 × 800 (decision 37): https://claude.ai/artifact/4rVFKyfHzBAVAgqLfs5MnA
  (frames A and B2 chosen; B1 not)

## 1. Why

D66 built the turn screen as one long form in Brew Log order with a targets bar. Matt mocked a redesign on
2026-12-17 that he prefers: the brew day as **stacked, collapsible stages** with a sticky header holding two
**timers**, a **targets table**, and who is on the turn. Hops record **when they actually went in**, and IBU
follows that time. The screen **refreshes itself** so two people on one turn see each other's work, and the
timers **ring**.

D72 also carries D66's ten DEV QA gaps (tasks 7092–7101; two of them block the release) and QA's flow
observations, because the new screen is where most of them land.

The pieces are written as **building blocks D69 reuses** for fermentation: the collapsible stage, the line
row with its ⋮ menu and "Added at", the live refresh, the timer and the alarm.

## 2. Decisions (Matt)

**Shape (2026-12-17)**
1. D72 is **its own deliverable** after D66 and before D69, with its own full gate (local gate → local QA →
   DEV Playwright + DEV QA). Nothing is used in prod until D69.
2. **One page**, stages **stacked in order**, each **collapsible with its own caret**; no Expand all /
   Collapse all; no phase-button bar.
3. **Stage order:** Turn log (top), **Mash** (grist and mash salts as lines), **Lauter** (lauter salts and
   kettle-fill salts as lines; the kettle-fill bbl readings under a **KETTLE FILL** subheading after the
   lauter readings: Matt, 2026-12-21, no separate Kettle fill stage), **Boil**, **Post Boil** (subheadings
   Flame out, Whirlpool and hop stand, Knockout, Pitch), **Notes**, **Later (D69)**. Salts live in the stage
   where they're added.
4. Lauter's "Kettle temp" reading is labelled **"Ending kettle temp (°F)"** (Matt, 2026-12-21; the key
   `kettle_temp` stays).
5. **Reading fields compact** (~220 px on desktop), wrapping on narrow windows.

**Header (2026-12-17)**
6. **Sticky header:** back, batch number (links to the batch page) · Turn N of M; recipe · brew date; on its
   own line **"Brewing: Ana on Brewhouse · also here: Ben (phone)"**; no "last updated" text.
7. **Two same-size black timers:** the **step timer** for any timed step (rest, vorlauf, lauter, boil,
   whirlpool, whirl rest): top line "BOIL · 60 MIN", bottom line the end time then the countdown in gold
   ("10:48 · 42:10 left"); and **NEXT**: "NEXT · ADD DEXTROSE DRY 20 LB / 10:33 · in 27:10".
8. **Small header buttons** (32 px on desktop); the status chip sits directly above the primary button
   (Finish turn / Turn 2 →); Hand over on the brewhouse device only; ⋮ turn menu.
9. **Targets table, collapsible** (caret "Targets"): rows **Brand target** (ABV, IBU, SRM only; OG and volume
   "—"), **Recipe expected**, **Current turn** (recorded so far → projected with the expected values for the
   rest of the turn, and how far from the recipe). Columns OG, ABV, IBU, SRM, volume into fermenter.
   Collapsed, it shows one line of the current turn's projections.

**Lines (2026-12-17)**
10. **Hops record the actual time added:** an editable **"Added at"** on the check (default Now). **IBU is
    computed from the actual minutes**, not the recipe's scheduled minutes.
11. Each line has a **⋮ menu** at its end. Unchecked: **Change amount or time…**, **Change lot or split
    lots…**, **Remove** (lines added on brew day only). Checked: **Correct amount, lot, or time added…**,
    **Un-check**. The lot text is a link to the lot picker. **"+ Add addition"** at the bottom of each
    stage's lines.
12. **Changes before Start are allowed** (Matt, 2026-12-21, QA observation): the ⋮ menu works on a turn not
    yet started, for people and for the brewhouse device with a staff code.

**Several people on one turn (2026-12-17)**
13. The screen **refreshes itself every 10–15 s** while a turn is in progress, silently.
14. The header shows who is on it (decision 6). D66's holder, Hand over and staff code stay a brewhouse-device
    thing; signed-in people act as themselves.

**Finished turn (2026-12-17)**
15. No timers; "Brewed 07:02–11:52"; **Edit** (toggles editing) and **Turn 2 →**; stages collapsed and
    read-only; a stage tag such as "1 reading not recorded". The ⋮ menus and "+ Add addition" show only after
    Edit.

**Layouts (2026-12-21)**
16. **Phone (360 px)** and **brewhouse tablet (landscape)** as mocked, approved as is. The tablet uses the
    **header across the top** (no side rail).
17. **Layout by window size, device rules by account.** The phone, tablet or desktop layout is chosen by the
    window's width only; a brewhouse device on a laptop gets the desktop layout. Device behavior (staff
    codes, holder, Hand over, no Make a draft, no bittering prompt) follows the account
    (`user.kind == "device"`) on any screen, as D66's `TurnPage` already does.

**Timers' alarm (2026-12-21)**
18. **In-page alarm and screen wake lock**, while the turn screen is open. No server push (that layer is
    later, possibly D69).
19. The alarm rings **at each step timer's end** and **1 minute before each addition**.
20. **One button** in the upper left of the step timer; each press cycles: **outline bell** = alarm →
    **filled bell** = alarm and keep the screen on → **bell with a diagonal slash** (dimmed) = off.
21. The setting is **per user**. **Defaults:** off for every person; alarm and keep the screen on for a
    brewhouse device. The brewhouse device **keeps its own setting** when someone holds it with a staff
    code.

**The pitch (2026-12-21; 7093)**
22. The header targets and Post Boil show the **weight to pitch from the planned source's latest count**,
    the same formula as the Pitch form (cells needed ÷ count × 8.8 lb/gal, rounded to 0.5 lb). With no
    source planned, or a brink with no count, they say clearly that **a selection or a count is needed**. The
    nominal 1,000 M/mL figure goes.
23. **One planned source per batch:** a **brink or a purchased (Mother) lot**. It is set on the batch when
    planning (batch page, Gantt batch dialog) and can be changed on the turn screen's Post Boil pitch line;
    the Pitch form opens with it chosen. For a lot, the header shows the count to pitch (the product's pitch
    size) instead of a weight.
24. **D66's pitch model stays** (several pitch records per batch, each on a turn; a later pitch offers what
    is still needed). Only the display changes. Top-up pitches and planning several sources are D69's.

**The bittering prompt (2026-12-21; 7094)**
25. **Inline under the hop's line** in the Boil stage. **Yes** makes one draft and becomes "Draft v1.3 made ·
    Open"; **No** hides it for good (kept on the server, not lost on reload).
26. Both answers write a **Turn log** line with time and person: "Bittering default: made draft v1.3 (Hop A
    2 lb, was 1.5 lb)" or "Bittering default: kept 1.5 lb". People only, as in D66 (§11).
    **When it is asked (D72 Stop 7b, gap 12):** it offers a change to the **recipe's** bittering default, so it
    needs all of these: the turn's recipe version (not the batch's own copy) has a hop ticked **Bittering**; a
    hop line from that recipe (same hop and form, not a this-turn swap) is **checked** with stock drawn from a lot
    whose alpha differs from the recipe's expected lot by more than 0.05 %; the brand has a **target IBU**; at
    the drawn lot's alpha the recipe misses that target by more than the Brewery settings' IBU tolerance; and the
    suggested weight differs from the recipe's by 0.05 lb or more. Bittering ticked only on the batch's own
    recipe asks nothing. A lot picked in Change lot or split lots… counts only once the line is checked.

**Log wording (2026-12-21; 7097, 7098, 7101)**
27. **Say only what changed:** lot only "Changed Hop A lot: HA1 + HA2 → HA2 (1.5 lb)"; amount only "Changed
    Hop A: 1.5 → 2 lb (HA2)"; both "Changed Hop A: 1.5 lb HA1 + HA2 → 2 lb HA2"; time added "Changed Hop A
    added at: 10:15 → 10:22"; a save that changes nothing writes no line.
28. **°P in logs as typed:** 14.22 stays 14.22; 14.2 stays 14.2.
29. **The stale-change sentence names the line's newest action and its time:** "Jake Brewer changed this
    line at 22:00. It shows what it is now."
30. The Turn log, the batch page's Log and the turn's History **use the same sentences**.

**Flow (2026-12-21; QA observations)**
31. After the last turn: **"Check off Brew day?" → Check off now** from the turn screen (today; it asks the
    early/late or move question only when one applies). **Not now** leaves "Brew day not checked off · Check
    off" in the header until it's done.
32. **Starting any turn clears "No brew record"** from the header, the batch page and the flags. History
    keeps the approval ("No brew record approved by …, later brewed turn 1").
33. Also in D72: the Gantt batch dialog's "the real number is set when brew day is checked off" changes to
    match D66 (set at Start turn 1); the batch page's Turns table no longer clips "Show Brew Log" at 1366 px.

**Carry-ins (2026-12-21)**
34. All ten D66 DEV QA gaps are **D72 Stop 0**: tasks 7092–7101. **7092 and 7093 are must-fix and block the
    release; 7092 first** (data). Make a draft from a batch: **no scaling** (7095).

**Added after approval (Matt, 2026-12-22)**
35. The recipe editor's Yeast **Slurry lb** stays, marked as an estimate: header "Est. slurry lb", with a
    tooltip "At 1.0 billion cells/mL (Brewery settings)" that shows the setting's current value. The weight
    to pitch on brew day comes only from decision 22.
36. **Link a source keeps the pitcher (7113):** the pitch row keeps who pitched, and adds "linked by" with
    the linker's name and time when someone else links the source (device with a staff code, or a person).
    History: "Staff 2 linked the source: YB4 (49 lb)". The same person linking adds nothing extra.

**Tablet in portrait (Matt, 2026-12-22, after Stop 1)**
37. **The tablets are used in portrait more than landscape:** Chrome measures **800 × 1154** in portrait
    (1154 × 800 turned sideways). The tablet layout is designed for 800 px. Its header has **two rows in
    portrait and landscape** (mock frames A and B2): row 1 is back · title and the "Brewing: … · also
    here: …" line · Hand over · ⋮; row 2 is the two timers, wide (label, countdown in gold, "ends 10:48" /
    "at 10:33" under it, the bell in the step timer), then the chip over Finish turn (48 px); the Targets
    line under them, collapsed. At tablet widths a line row puts the lot link under the line's name
    instead of in its own column. The desktop breakpoint stays **1300 px**, so the tablets get the tablet
    layout either way up.

## 3. Stop 0: carry-ins

D66 DEV QA report: `stepwise_results/d66_dev_qa_report.md`; record `d66_brew_day_COMPLETE.md`, "DEV gate".

| # | Task | Size | What D72 does |
|---|---|---|---|
| 1 | **7092** | must-fix, **first** | A hop swapped with Change… keeps the old hop's name (the line has the new `ingredient_id` and the old `name`), its used counts against the old hop, and the name leaks into other batches' Need and the Gantt flags. Changing a line's ingredient or product rewrites everything that names it in the same write (line name, product, the planned/used keys the batch page and Need group by). A one-time repair fixes lines already wrong on DEV (and any made locally). ExUnit: QA's repro (Hop B → Hop A, Whirlpool 20 min, check) gives Hop A everywhere, Hop B's used unchanged, other batches' Need and flags unchanged. |
| 2 | **7093** | must-fix | The pitch weight on the turn screen and the Brew Log uses the planned source's count (decision 22). Needs §7's planned source. One function computes the weight for the Pitch form, the header, Post Boil and the Brew Log. |
| 3 | 7094 | should-fix | The bittering prompt answered once: Yes makes one draft (a repeated Yes answers with the first draft), No is stored per turn and line; decisions 25–26. |
| 4 | 7095 | should-fix | Make a draft from a batch copies the turn's used amounts **unscaled** (D66 spec §4.2 and L14 already updated). Whirlfloc and other `each` lines stay whole. |
| 5 | 7096 | should-fix | Link a source on a No-record pitch never replaces the recorded amount silently (L13). |
| 6 | 7097 | minor | Decision 27. |
| 7 | 7098 | minor | Decision 28. |
| 8 | 7099 | minor | The brewhouse device's batch page doesn't show Recipe (the API already refuses). |
| 9 | 7100 | minor | Phone and browser Back with Edit Batch open closes the dialog and stays on the batch page, as the other batch-page dialogs do. |
| 10 | 7101 | minor | Decision 29. |
| 11 | obs. | minor | Decision 33 (the Gantt dialog sentence, "Show Brew Log" at 1366 px). |

## 4. Layout

### 4.1 Three layouts by width (decisions 16, 17)
| Window width | Layout | Mock |
|---|---|---|
| under 600 px | **Phone** | phone mock |
| 600 px up to the desktop breakpoint | **Tablet** | tablet mock (header across the top) |
| the desktop breakpoint and wider | **Desktop** | desktop mock |

The desktop breakpoint is set at Stop 1 from the prod tablets' real width in Chrome (L1). The layout
changes live when the window is resized; the account decides only the device rules (decision 17).

### 4.2 Header (decisions 6–9)
- **Desktop:** as the mock: title block, the two timers, Hand over (device only), status chip over the
  primary button, ⋮; the Targets row under it, **open** by default.
- **Tablet:** two rows (decision 37): back, title and "Brewing: …" line, Hand over, ⋮; then the two timers,
  wide, and the chip over Finish turn; at 48 px touch size; the Targets row **collapsed** by default to one line of projections.
- **Phone:** back · title · ⋮; the "Brewing: …" line; the two timers side by side (label, countdown in gold,
  "ends 10:48" / "at 10:33" under it); a Targets button holding one line of projections, beside the chip over
  Finish turn. Targets open turns the table sideways (rows OG, ABV, IBU, SRM, Into FV; columns Brand, Recipe,
  This turn). Collapsed by default.
- Each person's open/closed Targets state is kept for the session (L2).
- **"Brew day not checked off · Check off"** (decision 31) shows under the title when it applies.

### 4.3 Stages (decisions 2–5, 15)
- Each stage is a card: caret, name, a one-line summary ("Started 09:48 · 2 of 3 additions left · flame out
  10:48"), and a chip: **Done**, **Now** (the stage holding the running or next step, with a green border),
  **Up next**, or none. On a phone the summary sits on its own line under the name.
- **Which stages start open:** on a turn in progress, the **Now** stage; on a turn not started, Mash; on a
  finished turn, none. A stage the person opens or closes stays so while they stay on the screen (L2).
- Lines first, then readings; Lauter ends with the KETTLE FILL bbl grid (a sideways-scrolling table on a
  phone); Boil has the sugar offer; Post Boil groups its readings under its four subheadings and holds the
  Whirlfloc and pitch lines; Notes is the turn's notes field; Later (D69) lists dry hop and fermenter lines,
  not checkable (D66 L1).
- **Turn log** lists the turn's events newest first (§8), with time and who.
- Kettle salts timed **at kettle fill** show in Lauter; timed **at flame out**, in Post Boil (L3).

### 4.4 Lines (decisions 10–12)
- **Desktop and tablet:** one row: when (time due, "in 27:10", or the use: Grist, Salt, Pitch), name and
  detail, lot (a link), amount, then Check with "Added at" (Now) for an unchecked line, or "✓ Added 09:50 ·
  Ana" for a checked one, then ⋮. Tablet touch targets 48 px.
- **Phone:** a small card per line: when, name, ⋮; detail; lot link and amount; then Added at and a
  full-width Check (44 px).
- The **⋮ menu** items (decision 11) open D66's existing dialogs (Change…, the lot picker and split,
  Correct, Un-check, Remove). On the brewhouse device each asks for a staff code as D66 does; the menu says
  "Asks for a staff code".
- **"+ Add addition"** opens D66's Add line, with the stage's use preset.
- Before Start the ⋮ menu offers the unchecked items; Check is disabled until Start (decision 12).

### 4.5 Finished turn (decision 15)
- No timers; the header shows "Brewed 07:02–11:52", **Edit** and **Turn 2 →** (or **Batch page** on the
  last turn); stages collapsed; inputs read-only; tags such as "1 reading not recorded" on a stage.
- **Edit** turns on the ⋮ menus, "+ Add addition" and the readings (D66 corrections, §6.3 there); Edit again
  turns them off. The device needs a staff code for each correction, as now.

## 5. Added at and IBU by actual time (decision 10)

### 5.1 Added at
- A check-off gets **`added_at`** (when it went in), separate from `checked_at` (when it was recorded).
  Default Now; editable on the check and through Correct. Every line has it; hops use it for IBU, the others
  only show and log it.
- Bounds: not in the future (2 minutes' grace for a clock difference), not before the turn's start, not more
  than 24 hours after it (L4). Refusals are sentences.
- Existing check-offs: `added_at` = `checked_at` (migration fill-in).

### 5.2 IBU
- **Boil hops:** minutes in the boil = (flame out time, or the boil's planned end while it's still boiling)
  − `added_at`, at least 0. Unchecked boil hops use the recipe's scheduled minutes until checked.
- **First Wort:** the full boil time (boil start to flame out) × the First Wort factor (D67).
- **Whirlpool and hop stand hops:** unchanged from D66, on the recipe's minutes (L5).
- The line's detail shows it: "Added 09:50 · 58 min to flame out · 17.8 IBU (plan 18.2)". Recorded flame out
  later updates the minutes and the IBU.
- `TurnCalc.hop_ibus` takes the minutes from the check; the targets table, the swap prompt, the batch
  average and the Brew Log all use the result.
- *(Stop 6e, gap 32)* The gravity behind a turn's hop IBUs is the turn as planned with the lots drawn
  (§5.3), open or finished alike, so Finish alone changes no number.

### 5.3 The Brew Log: calc against actual (Matt, 2026-12-23, Stop 6e)
- **Calc** (the header's Calc OG and Effective OG, IBU calc, Calc Color, ABV; each hop's Calc IBU) is the
  turn **as planned**: the amounts with this turn's Changes and the lines added on brew day; the lots are
  the recipe's expected lot on an unchecked line and the lots drawn on a checked one. A lot picked on the
  screen but not yet checked doesn't count.
- **Act** (hops only, per line and the total; the header's "actual") is what went in: the amount used,
  the lots drawn, the actual boil time. Blank until checked.
- The turn screen's **Recipe expected** row is unchanged: the batch's recipe (gaps 14 and 29). Stop 6b had
  held the Brew Log header at the recipe too; this replaces that. The steps' targets, the water and the
  kettle fill stay the recipe's.
- **Header:** "Calc OG & Effective OG (°P)" `9.9 • 9.9 on 10.8 brand target` (the brand's Effective OG
  target, `brands.target_eog`; ", no brand target" without one); IBU `28.7 actual · 27.6 calc on 40.0
  brand target`; "Calc Color (SRM)" `3.1 on 5.0 brand target`.
- **Hops:** IBU over two columns, Calc and Act, in a two-row header one row tall; a Totals row (the
  weight, used where checked and the plan where not, dry hops included; the Calc and Act totals).
- **Amounts:** a ✓ at the left of each amount checked (grist, salts by step, additions, hops), with
  "used (plan x)" when they differ; the salts show the amount checked (gap 33). Additions' When reads
  where and when ("Kettle • 15 min", "Ferm • day 6").
- **Steps:** no addition rows; one Temp / pH split row per rest, the first rest included (the turn screen
  has a Rest pH reading for every rest); the kettle fill columns gravity first (G-grav, G-pH, K-grav,
  K-pH).

## 6. Timers and the alarm (decisions 7, 18–21)

### 6.1 The step timer
- The **current timed step** is the latest started step whose end hasn't passed or been recorded: mash rests
  (Mash-in / rest times and minutes), Vorlauf, Lauter (start to end), Boil (start + boil minutes), Whirlpool,
  Whirl rest. Durations come from the turn's recipe (D68 Brewery settings defaults when a step has none).
- Shows "STEP · N MIN" and "end · countdown"; past the end, "10:48 · 2:10 over" in amber until the step's
  end is recorded or the next step starts. No timed step running: "No step running" (L6).

### 6.2 NEXT
- The earliest of: the next unchecked addition's due time (boil additions: boil start + boil minutes − the
  line's minutes; flame out lines at the boil's end), or the next step's planned start. Shows the action
  and "time · in mm:ss". Nothing due: "NEXT · —".

### 6.3 The alarm
- **Rings** at the step timer's end and **1 minute before** each addition's due time (decision 19), while
  the turn screen is open: a short, loud tone generated in the browser (no audio file), repeating until
  **Dismiss**, in a banner over every stage: "Boil done 10:48" or "Add Dextrose Dry 20 lb at 10:33". On a
  phone, a vibration pattern too.
- **Once per event:** a dismissed alarm doesn't ring again on refresh, on another stage, or when the screen
  reopens within the same step (L7).
- **The bell button** (decision 20): upper left of the step timer; press cycles alarm → alarm and keep the
  screen on → off; aria label and a desktop tooltip name the state. A help line on the turn screen's ⋮ menu:
  "Filled bell: alarm, and the screen stays on."
- **Browsers need a tap before sound.** Start, Join, any check or the bell itself counts; until then a
  sound-on setting shows "Tap to turn on alarms" in the banner.
- **Keep the screen on:** with the filled bell, the screen asks the browser for a **wake lock** while the
  turn is in progress and the page is visible, and asks again when the page comes back. Where the browser
  refuses or lacks it, the bell still rings and the tooltip says the screen may sleep.

### 6.4 The setting (decision 21)
- `users.turn_alarm`: `off` | `alarm` | `alarm_wake`. Default `off` for people, `alarm_wake` for devices
  (migration: existing devices get `alarm_wake`; new devices at creation).
- Changed from the bell on the turn screen; saved at once (`PATCH /api/me`, as the color mode). The
  brewhouse device saves its own setting without a staff code (a screen setting, not a turn write, L8);
  `Authz.Device` allows that one field.
- A person's setting follows them to every device they sign in on.

## 7. The pitch (decisions 22–24)

### 7.1 The planned source
- A batch gets **one planned pitch source**: a brink or a yeast lot (bricks or pitchables), or none.
  `batches.planned_yeast_brink_id` and `planned_yeast_lot_id`, at most one set (a check constraint).
- **Set it:** the batch page's Yeast section ("Planned source: YB2 · Change") and the Gantt batch dialog /
  Edit Batch; offered only from sources with the recipe's yeast strain (others under "Other strains…",
  L9). **Change it:** the Post Boil pitch line's lot link, on the turn screen, with a staff code on the
  device.
- A planned brink that is dumped or a lot that is used up stays named and shows "YB2 is empty · Change".

### 7.2 What the screen shows
| Planned source | Header targets and Post Boil pitch line | Brew Log |
|---|---|---|
| Brink with a count on or before the pitch day | the weight: cells needed ÷ latest count × 8.8 lb/gal, rounded to 0.5 lb ("36.5 lb from YB2 · 1,410 M/mL counted 12/12") | same |
| Brink with no count | **"Count needed"**: "YB2 has no cell count. Count it to see the weight to pitch." | "Count needed" |
| Lot (bricks / pitchables) | the count to pitch from the product's pitch size ("3 bricks") | same |
| None | **"Selection needed"**: "Needs 47,045 billion cells. Pick a brink or a lab lot." | "Selection needed" |

- Once something is pitched, the line shows what was pitched and what is still needed (D66 L10): "Pitched
  24.5 lb from YB2 · 12.5 lb more needed".
- The Pitch form opens with the planned source chosen and its weight filled in.

## 8. Turn log, History and Log wording (decisions 26–30)
- One function writes the sentence for each turn event; the Turn log stage, the turn's History and the batch
  page's Log read it.
- New events: the bittering answer (decision 26); Added at changes (decision 27); the alarm setting is not
  logged.
- °P: the reading keeps the precision typed (`entered` digits stored with the reading, L10), and every log,
  History and the Brew Log show it so.
- Stale sentences (409) name the newest event on the line or reading and its time (decision 29).

## 9. Live refresh (decision 13)
- The turn screen re-reads every **12 s** while the turn is in progress and the page is visible; not when
  hidden, not on a finished turn (except while Edit is on). It does not replace what the person is typing,
  an open dialog, or a line that is Saving or Not saved (L11).
- "Also here" comes from the people and devices that read the turn in the last 60 s (L12).

## 10. Flow (decisions 31–33)
- **Check off now** (decision 31) does what the Gantt's check-off does, from the turn screen: today, with the
  early/late question and the move prompt only when they apply, and Undo as on the Gantt. Not now leaves the
  header line; it also shows on the batch page until checked off.
- **"No brew record"** (decision 32): Start on a batch with the approval clears its marks; the approval stays
  in History and the batch Log.

## 11. Permissions
Unchanged from D66 §11, plus:

| Action | Brewery member | Brewery manager | Owner | Others | Brewhouse device | Other devices |
|---|---|---|---|---|---|---|
| Set or change the planned pitch source | ✓ | ✓ | ✓ | – | ✓ with a staff code (turn screen only) | – |
| Check off Brew day from the turn screen | ✓ | ✓ | ✓ | – | ✓ with a staff code | – |
| Change own alarm setting | ✓ | ✓ | ✓ | ✓ | ✓ its own, no code | – (a Taproom tablet never brews; Stop 3 lead decision 2) |
| Answer the bittering prompt | ✓ | ✓ | ✓ | – | – | – |

All through `Authz` with parity rows; `Authz.Device` gains the planned source write (turn screen), the turn
screen's Check off now, and the device's own `turn_alarm`.

## 12. Building blocks for D69
Written as shared components with their own tests, so D69's fermentation screens reuse them:
- **Stage** (caret, summary, chip, open state).
- **Line row** with ⋮ menu, lot link, Added at and Check, in the three layouts.
- **Live refresh** (interval, visibility, never over edits).
- **Timer** (step and NEXT from times and durations) and **Alarm** (tone, banner, once-per-event, bell
  setting, wake lock).
- **Event sentence** writer (§8).

## 13. Not in D72
- Server push for timers (when the app is closed or the screen is off): later, possibly D69.
- Top-up pitches after brew day; several planned sources; fermentation timers (D69).
- An offline mode (D66 decision 17).
- Changes to the recipe editor, the Gantt beyond decision 33, or the batch page beyond the planned source,
  "No brew record" and 7099/7100.

## 14. Data and release
- **Migrations (outline; the plan fixes names):** `brew_turn_checks.added_at` (fill from `checked_at`);
  `batches.planned_yeast_brink_id`, `planned_yeast_lot_id` (check: at most one); `users.turn_alarm`
  (default `off`; devices `alarm_wake`); the bittering answer per turn and line (yes with draft id / no); the
  reading's entered precision; the 7092 repair (a data step for lines whose name doesn't match their
  ingredient). Prod has no brew turns, so only DEV and local data need the repair.
- **Reseed:** synthetic batches get planned sources (one brink, one lot, one none); brewed turns get
  `added_at`.
- **Tests:** ExUnit for 7092 (and the repair), the pitch weight for each row of §7.2, Added at bounds and IBU
  by actual minutes (boil, First Wort, flame out recorded later), the bittering answer once, unscaled drafts,
  the log sentences (decisions 27–29), Check off now, the No brew record clear, permissions parity rows;
  Playwright per scenario group (§15) at desktop, tablet (800 × 1154, plus 1154 × 800 for the header) and phone (360 × 780); the alarm with a
  fake clock; `[TEST-TEMP]` names and cleanup; new specs in `tests/impact.ts`.

### Stages
0. **Stop 0** (§3): 7092 first, then 7093's shared weight function (the display waits for Stop 4), 7094–7101
   and the observations.
1. **Shell:** the three layouts and breakpoints, header, targets table, stages with carets, open rules,
   Turn log stage, live refresh.
2. **Lines:** the line row and ⋮ menu in three layouts, "+ Add addition", changes before Start, Added at
   and IBU by actual time.
3. **Timers and alarm:** step timer, NEXT, the alarm, the bell setting, the wake lock.
4. **Pitch and flow:** the planned source (data, batch page, Gantt dialog, turn screen), §7.2's display and
   the Brew Log, Check off now, No brew record.
5. **Finished turn and Edit;** COVERAGE.
6. **Gate:** local gate → local QA (360 px, the tablet in portrait and landscape, slow network, two people on one turn,
   alarms with sound on) → DEV Playwright + DEV QA. QA briefs reach every screen by tapping through the app;
   every destructive step by exact id on its own `[TEST-TEMP]` rows.

## 15. Persona scenarios

**Stop 0 carry-ins**
- As `brewer1` on a fresh `[TEST-TEMP]` batch: turn 1 → an unchecked Hop B Whirlpool line → ⋮ → Change
  amount or time… → Hop: Hop A → Save → Check. The line, History, the batch page's planned/used and the Brew
  Log all say Hop A; Hop A used +2 lb, Hop B used unchanged; another planned batch's Need and Gantt flags
  still say what they said before (7092).
- Plan a batch with YB4 (count 1,500 M/mL) as its planned source: the header targets, Post Boil and the Brew
  Log show the same weight as the Pitch form (7093). Clear the planned source: "Selection needed" in all three.
- On a recipe whose hop is ticked Bittering (on the recipe, not the batch's own recipe), on a brand with a
  target IBU: change a hop's lot to one far enough from the recipe's lot to miss the target and check it (decision
  26's conditions): the prompt under the line; Yes twice
  quickly: one draft; the prompt becomes "Draft v… made · Open"; the Turn log has one line. On another turn,
  No: reload, the prompt stays gone; the Turn log says "kept" (7094, decision 26).
- Make a draft from a turn that hit its volume: the draft's amounts equal the turn's used amounts; Whirlfloc
  stays whole (7095).
- A No-record pitch of 20 lb → Link a source → a bricks lot: the dialog says what will be recorded and asks
  how many bricks, with no number filled in; the 20 lb record isn't replaced without that (7096).
- Lot-only change on a checked hop: the Log says "Changed Hop A lot: HA1 + HA2 → HA2 (1.5 lb)"; Save
  without changes: no line (7097). Readings 14.22 and 14.2 °P: shown so in the Turn log, History, batch Log
  and Brew Log (7098).
- As `breweryDevice`: the batch page has no Recipe button (7099). At 360 px, Edit Batch open → Back: the
  dialog closes, the batch page stays (7100).
- `brewer1` and `brewer2` open Change on the same checked line; brewer1 saves at 22:00; brewer2's save: "…
  changed this line at 22:00. It shows what it is now." (7101).

**Layouts**
- Desktop 1440 px as `brewer1` on a turn in progress: the header and Targets open, Boil open with the Now
  chip; collapse Boil, open Mash; the open stages stay as set while the screen refreshes.
- Tablet 800 × 1154 (portrait) and 1154 × 800 as `breweryDevice` with brewer1's code: the two-row header,
  Targets collapsed to one line, 48 px controls; ⋮ on a line says "Asks for a staff code".
- Phone 360 × 780 as `brewer2`: the stacked header, timers side by side, Targets opens the sideways table;
  lines as cards; the kettle-fill grid scrolls sideways inside Lauter; nothing wider than the screen.
- `breweryDevice` signed in on a 1440 px window: the desktop layout with Hand over and staff codes.

**Two people**
- `breweryDevice` (Ana's code) and `brewer2` on a phone on the same turn: each sees "also here" for the
  other; Ana checks a hop on the device; within 15 s the phone shows it checked without a reload; brewer2's
  half-typed reading isn't overwritten.

**Added at and IBU**
- Boil started 09:48 (60 min). Check Columbus with Added at 09:50: "58 min to flame out · 17.8 IBU". Correct
  Added at to 09:55: the IBU drops, the Turn log says "Changed Columbus added at: 09:50 → 09:55". Record
  flame out at 10:50: the minutes and IBU update. Added at 30 minutes in the future: refused with a sentence.

**Timers and alarm**
- Boil running: step timer "BOIL · 60 MIN / 10:48 · 42:10 left"; NEXT the next addition. With the bell on,
  1 minute before Dextrose's due time the banner and tone come; Dismiss; it doesn't ring again on refresh.
  At 10:48 "Boil done" rings. Past the end without flame out recorded: "2:10 over" in amber.
- As `brewer1` (default off): the slashed bell; press → outline bell (saved); press → filled bell: the
  screen stays on; press → off. Sign in on another device: the same setting.
- As `breweryDevice` (default filled bell): Ana holds it with her code and her own setting is off; the
  device still rings and stays awake.

**Pitch**
- Batch page Yeast → Planned source → YB2: the turn screen shows the weight; change it on the Post Boil line
  to a bricks lot (device, with a code): "3 bricks"; Pitch opens with that lot chosen.
- Device, Staff 1's code: Pitch → No record, 20 lb. Later, Staff 2's code: Link a source → YB4. The row
  says pitched by Staff 1, linked by Staff 2 at the time; History says "Staff 2 linked the source: YB4
  (20 lb)".
- Recipe editor → Yeast: the header says "Est. slurry lb"; its tooltip names the Brewery setting's count.

**Flow**
- Finish the last turn → "Check off Brew day?" → Check off now: the step is checked as today (a late brew
  asks its question first); the batch is Fermenting. Another batch: Not now → the header and batch page say
  "Brew day not checked off · Check off".
- A batch with "No brew record" approved: Start turn 1 clears the marks; History keeps the approval.
- On a turn not started: ⋮ → Change amount or time… works; Check is disabled until Start.

**Finished turn**
- Open a finished turn: no timers, "Brewed 07:02–11:52", stages collapsed, "1 reading not recorded" on Post
  Boil; Edit turns on the ⋮ menus; a correction saves and logs; Edit off.

## 16. Lead's assumptions (approved by Matt, 2026-12-22)
- **L1** The tablet/desktop breakpoint is set from the prod tablets' real Chrome width at Stop 1 (the mock is
  1280 px); a laptop window narrower than it gets the tablet layout. **Measured 2026-12-22: 800 × 1154 in
  portrait (decision 37); the breakpoint stays 1300 px.**
- **L2** Open/closed stages and Targets are remembered per person while on the screen and for the browser
  session, not saved to the server.
- **L3** Kettle salts timed at kettle fill sit in Lauter; those timed at flame out sit in Post Boil.
- **L4** Added at: not in the future (2 minutes' grace), not before the turn's start, not more than 24 hours
  after it.
- **L5** Only boil and First Wort hops use the actual time; whirlpool and hop stand hops keep the recipe's
  minutes (their IBU depends on the stand, not when they went in).
- **L6** With no timed step running, the step timer says "No step running" and the bell still works.
- **L7** Each alarm rings once per event per screen; dismissing on one screen doesn't dismiss it on another
  person's screen.
- **L8** The device changes its own alarm setting from the bell without a staff code; it's not logged.
- **L9** The planned source picker offers sources of the recipe's yeast strain first; others under "Other
  strains…".
- **L10** The reading keeps the number of decimals typed, for showing it as typed.
- **L11** Live refresh never overwrites a field being typed in, an open dialog, or a Saving / Not saved line;
  those catch up after.
- **L12** "Also here" = people and devices that read the turn in the last 60 s.
- **L13** Link a source on a No-record pitch: the dialog says what will be recorded, asks the amount in the
  source's unit with no number filled in, and keeps the recorded cells unless the brewer changes them.
- **L14** The alarm tone is generated in the browser (no audio file), loud, and repeats every 2 s until
  Dismiss; phones also vibrate.
- **L15** "Brew day not checked off" shows only after the day's last turn is finished and the step isn't
  checked.
- **L16** The Brew Log (printed) shows the pitch per §7.2 and keeps its one-page layout.
