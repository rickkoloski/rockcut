# D73: Turn times, listed ABV, and split-part removals — Spec

**Status:** APPROVED (Matt, 2026-12-31), with the mock and the lead's assumptions L1–L10 (§12). §2 has Matt's decisions.
**Series:** prod is `v2026.12.27-2`. D74 (QA gate) is in PR #113 to `develop`. D75 and D76 have scoping notes only. Next
new ID: **D77**.
**Branch:** `d73-turn-times-listed-abv`, cut from `develop` after PR #113 merges.
**Concepts:** 11_production, 13_recipes.
**Record of scoping:** `planning/d73_scoping_notes.md`. **Plan:** `planning/d73_turn_times_listed_abv_plan.md`.
**Mock (approved):** "D73 mock: turn times and listed ABV", https://claude.ai/artifact/5EURRR1ixAVbQ43M1Mndvu (private
to Matt). Screens: 1 same-day turn, 2 past midnight (tablet), 3 past midnight (phone), 4 entered two days later, 5 ABV
box, 6 ABV dialogs, 7 Brewery settings. Its numbers are examples.

Words to use in the UI: **On schedule**, **Actual ABV**, **Listed ABV**, **Calculated**, **Recorded**, **Suggested**,
**Overridden by**, **Entered later**.

## 1. Why

- **Times after midnight are saved a day early.** A typed reading always lands on the brew date, so 00:30 on a turn that
  started at 22:00 is stored almost a day before it happened. The timers and the Brew Log follow it.
- **A batch entered later can't be entered correctly.** Start always records the present moment. "Added at" then refuses
  the real time ("before the turn started"), and left blank it saves today's time, which hop IBU uses.
- **A step that ran on schedule still has to be typed.** The screen already knows the planned time.
- **ABV can be wrong with no way to fix it.** A beer blended after fermentation (Canyon Crusher) calculates at 7–8 % when
  it is about 4 %. A typed ABV is refused.
- **Customers should see a steady ABV.** Brewers need the actual number; the listed one shouldn't move with every batch.
- **A recipe line can't be removed from one part of a split batch.** It stays to do and counts as need.

## 2. Decisions (Matt, 2026-12-30 and 2026-12-31)

| # | Decision | Spec |
|---|---|---|
| 1 | Remove from this batch works on one split part, for dry hops and fermenter additions only, with Undo; the other parts don't change | §6 |
| 2 | One day rule for readings and Added at: the app guesses the day and shows a day picker once the turn has run past midnight | §4.1–4.2 |
| 3 | A turn that runs past midnight stays on its brew date (Gantt, stock, Brew Log) | §4.1 |
| 4 | **On schedule** shows the time it will enter; no button when there is no planned time | §4.3 |
| 5 | A batch entered on a later day: the picker from the start, the guess from the step before, Added at from the brew date on, Now hidden when today isn't one of the two days, planned times filled in, no timers | §4.4 |
| 6 | A recorded actual ABV with a note; no record of the blend | §5.1 |
| 7 | It can be recorded or changed after packaging and without an FG, replaces the calculated ABV wherever the batch's ABV shows, and clearing it brings the calculated one back. Same people and devices as Set FG. Each split part has its own | §5.1 |
| 8 | A **listed ABV** saved per batch, beside the actual | §5.2 |
| 9 | The suggested listed ABV uses the brand's existing Target ABV: the target when it is within the tolerance of the actual, otherwise moved toward the target by the tolerance (target 5.0, actual 5.5, listed 5.2) | §5.2 |
| 10 | The math uses the one-decimal ABV shown on screen | §5.2 |
| 11 | A brewer can override it, outside the tolerance too (flagged). Recorded at packaging, but not locked | §5.2–5.3 |
| 12 | After packaging, a changed actual or brand target never changes the listed ABV | §5.2 |
| 13 | Batches packaged before D73: listed is "Not set" until someone enters it | §5.2 |
| 14 | The tolerance is a Brewery setting, 0.3 by default. The recipe editor's own ±0.3 check stays separate | §5.4 |
| 15 | The brand target sits beside the ABV title, bold, in the app's warning color, in the box and both dialogs | §5.3 |
| 16 | Included: 7110, 7111, and 7248 | §3 |
| 17 | Bittering on a batch's own recipe stays as it is | §10 |

## 3. Stop 0: carry-ins

| Task | What D73 does |
|---|---|
| **7110** | Recheck, on a batch with every hop checked: (a) the Brew Log's actual IBU against its calc before any lot change, and (b) a turn's "IBU with every hop in" when the check drew a different lot than the plan. Fix what is still wrong; if it holds, record the evidence and close it. If the cause is bigger than a small fix, stop and ask Matt. |
| **7111** | Recheck that an unbrewed batch's page lists its salts with planned amounts. `BatchPage` already adds salts to the recipe rows, so this may be fixed. Add the missing test either way. |
| **7248** | The Readings chart's hover shows the reading under the pointer: its time, gravity, temperature, and ABV. Today `FermChart.pick` compares only the horizontal position, so dots on one day can't be told apart. A tap does the same on touch, and a tap elsewhere closes it. |

## 4. Turn times

Applies to every time row on the turn screen and to Added at on the turn screen's lines. The Fermentation screen already
takes a full date and is unchanged.

### 4.1 The day rule
- A turn's times fall on one of two days: its **brew date** or **the day after**. The turn's own brew date never changes.
- A typed HH:MM goes to whichever of the two days is **closest to the step before it**:
  - *The step before* is the latest earlier step, in the turn's order, that has a time. For Added at it is the start of
    the line's own stage (the Boil for boil additions), or else the latest earlier step.
  - With no earlier step recorded: the time Start was pressed, if that was on the brew date; otherwise the brew date.
  - A day that would put the time in the future is never picked. A tie goes to the brew date.
- The person's pick in the day picker always wins over the guess, and later edits to other rows never move a saved time.
- A time more than 2 minutes in the future is refused, for readings as well as Added at.
- Added at may be before Start was pressed. It must be on one of the two days. This replaces "not before the turn
  started" and "not more than 24 hours after".
- The rule lives in the API. The screen shows the same guess as the person types; one shared set of cases tests both.
- A request with HH:MM and no day (an old cached page) gets the same guess.

### 4.2 The day picker
- Two buttons beside the time, "Thu 1/7 | Fri 1/8", on every time row and in the Added at fields.
- **Shown** once today (Colorado) is later than the turn's brew date, and on any later visit to that turn. Hidden on a
  same-day turn, which looks as it does today plus On schedule.
- Changing the day of a saved time saves at once, as changing the time does, and goes in History with both days.
- Wherever a turn's time is shown and it falls on the day after, the day shows too: the turn screen, the Turn log,
  History, and the batch Log. The Brew Log sheet marks it "+1" so the column still fits.
- 48 px targets on the tablet. On the phone, the time and picker are one line, and Now and On schedule the next.

### 4.3 On schedule
- A third button, **On schedule 10:40**, after Now. It enters exactly the time it shows.
- **Planned time** = the actual time of the step before + that step's planned minutes, as the timers use them
  (`clock.minutes`: the turn's recipe, else the Brewery settings):

| Row | Planned time |
|---|---|
| Mash in | none |
| Vorlauf | Mash in + mash rest |
| Lauter start | Vorlauf + vorlauf |
| Lauter end | Lauter start + lauter |
| Boil | Lauter end |
| Flame out | Boil + boil |
| Whirlpool | Flame out |
| Whirl rest | Whirlpool + whirl |
| Knockout start | Whirl rest + rest |
| Knockout end | none |

- Other time rows a recipe adds (mash steps, hop stand) follow the same pattern when the step before and its minutes are
  known; otherwise they have no button. The plan lists every key.
- **No button** when there is no planned time. **Greyed out** until the planned time arrives.
- It stays after a time is entered, as Now does, so a wrong entry is easy to fix.
- The reading is marked: "Jake Brewer · on schedule", in History and the Turn log too. Editing the time clears the mark.
- If the step before changed since the screen loaded, the API refuses with the new planned time and the button updates.
  It never enters a time the person didn't see.

### 4.4 Entered later
A turn is **entered later** when Start is pressed on a day after its brew date.
- The header shows "Entered later: no timers" in place of the timer boxes. No step timer, NEXT, countdowns, alarm, or
  wake lock.
- The day picker shows from the start.
- **Now** is hidden when today isn't one of the turn's two days. Entered one day late, Now stays.
- **Boil and flame out additions** open a small Check off dialog with Added at filled in with the line's planned time on
  the right day (Boil + boil minutes − the line's minutes; flame out lines at Flame out), and a line saying so. With no
  planned time the field is empty and asks for one. It may be left empty: IBU then uses the recipe's minutes.
- **Other lines** check off without the dialog and show the brew date with no time.
- An entered-later check never saves today's time as Added at.
- Stock movements are dated on the brew date, as today.
- Once finished, the header says "Brewed Tue 12/29 · entered Thu 12/31", not the times Start and Finish were pressed (Matt,
  2026-12-31; built in Stop 4).

## 5. Actual and listed ABV

### 5.1 Actual ABV
- **Actual ABV** = the recorded ABV if there is one, otherwise the calculated one (Set FG's, or a typed ABV from before
  D69, as the batch list does now). Marked **Recorded** or **Calculated**.
- **Record actual…** opens the dialog: Actual ABV (0–100, one decimal), a note (optional, 2,000 characters), the
  calculated ABV for reference, and "Use the calculated ABV instead", which clears the recorded one.
- Allowed from Brew day's check-off on, with or without an FG, and after packaging. Not on a dumped batch.
- It shows in place of the calculated ABV on the Fermentation screen (the ABV box and the Targets table's This batch
  row), the batch page's Summary, and the Batches list. The Fermentation screen also shows "Calculated: 7.4%" in small
  text, and the note with who and when.
- **At Split** (Matt, 2026-12-31), each part starts with a copy of the batch's recorded ABV: the number, note, who, when,
  and device. Each copy is its own from then on; the batch keeps its own, which counts again after Undo split. A
  calculated ABV and the listed ABV aren't copied. Each part's History and Log say "Actual ABV 4.2 % carried over from
  the batch at the split".
- Unchanged: FG, attenuation, each reading's own ABV, the chart, the recipe's ABV, and Set FG's rules, including its lock
  at packaging. `actual_abv` stays refused on Edit Batch, with a sentence that points to Record actual.

### 5.2 Listed ABV
**Suggested listed ABV** = the number closest to the brand's Target ABV that is within the tolerance of the actual ABV.
All numbers are rounded to one decimal first, and exactly the tolerance counts as within.

| Target | Actual | Suggested | Flag |
|---|---|---|---|
| 5.0 | 5.2 | 5.0 | none |
| 5.0 | 5.3 | 5.0 | none |
| 5.0 | 5.5 | 5.2 | "Actual is 0.5 over target. Listed at 5.2%." |
| 5.0 | 4.4 | 4.7 | "Actual is 0.6 under target. Listed at 4.7%." |
| none | 5.5 | 5.5 | none |
| 5.0 | none | — | "Not set until the ABV is known" |

- **Before packaging** the listed ABV is the suggestion and follows the actual, the target, and the tolerance, unless a
  brewer has set it.
- **At packaging** (the step that marks the batch packaged) the listed ABV is saved on the batch. Un-checking that step
  makes it follow the suggestion again, unless a brewer had set it.
- **After packaging** nothing changes it but a person. If the actual changes and the two are then further apart than the
  tolerance, the flag shows: "Listed is 0.6 from the actual."
- **An override:** any number from 0 to 100, one decimal. The box shows "Overridden by Jake Brewer, 1/12". If it is outside
  the tolerance, the dialog warns before saving, and the box then says who chose it instead of showing an open flag. If
  the actual changes after that and is still outside the tolerance, the flag opens again.
- "Use the suggested 5.2%" removes the override.
- **Packaged with no listed ABV** (before D73, or packaged with no ABV known): "Not set". The dialog offers the
  suggestion when it can be worked out, but nothing fills it in.
- A dumped batch has no listed ABV. A split batch's parts each have their own; the parent has none.

### 5.3 Where it shows
- **Fermentation screen:** an **ABV** box under the FG box. On the desktop the two are one column to the right of the chart,
  both the same width (about 350 px), so the chart keeps its width (Matt's decision, 2026-12-31). Actual and Listed side by
  side, the flag, the note, **Record actual…**, **Change listed…**, and **History**. "Target 5.0%" beside the title and
  both dialogs' titles: 13 px, bold, `warning.dark` (a readable warning shade in dark mode).
- **After packaging** the rest of the Fermentation screen stays read-only; these two buttons still work.
- **Batch page Summary:** Actual ABV (with Calculated or Recorded) and Listed ABV (with the flag's words).
- **Batches list:** the ABV column becomes Actual ABV, and Listed ABV is added after it.
- **History and the batch Log:** every record, change, and clear of either number, the number saved at packaging, with the
  old and new values, the note, who, when, and the device.

### 5.4 Brewery settings
- A new **ABV** group with **Listed ABV tolerance**, 0.3 % ABV, from 0 to 5, one decimal. Help text: "How far a listed ABV
  can be from the actual before it is flagged."
- Edited by Brewery managers and owners, as the other settings are.
- A change moves suggestions on unpackaged batches and flags everywhere. It never changes a saved or overridden number.

## 6. Remove from this batch, on a split part

- On a part's Fermentation screen, ⋮ → **Remove from this batch** works on an unchecked dry hop or fermenter line. Today it
  is refused ("This is a part of a split batch…").
- It removes the line from **that part only**. The parent's recipe, the other parts, and their amounts don't change; the
  removed share is not moved to them.
- The part's need, Short and Not ready flags, To order, the Gantt step's lines, and the amounts still to do follow. Need
  splits parts on its own (`Planning.Need`), so both it and `Fermentation.Lines` must read the removal.
- The line stays in its day stage, struck through: "Removed from this part · **Undo**". Undo puts it back, at any time
  until the part is packaged, and need returns.
- If it was the last open line, the step checks itself off, as today. Undo re-opens that step.
- A removed line stays removed when its step moves to another day.
- Undo is offered for a line removed from an unsplit batch too.
- Both are in the Log. A checked line must be un-checked first, as today. Brew-day lines can't be removed on a part.

## 7. Permissions

| Action | Brewery member | Brewery manager | Owner | Others | Brewhouse device |
|---|---|---|---|---|---|
| Day picker, On schedule, entered-later check-offs | as the turn's writes today | same | same | – | ✓ while it holds the turn |
| Record actual ABV; Change listed ABV | ✓ | ✓ | ✓ | – | ✓ with a staff code |
| Remove from a part; Undo | ✓ | ✓ | ✓ | – | ✓ with a staff code |
| Listed ABV tolerance | view | ✓ | ✓ | – | view |

All through `Authz`, with parity rows. The two ABV writes use Set FG's rule, minus its packaged lock.

## 8. Data

The plan fixes names and shapes.
- **Batches:** the recorded ABV with its note, who, when, and device; the listed ABV with where it came from (packaging or
  a brewer), the actual it was accepted against, a note, who, when, and device.
- **Brewery settings:** `listed_abv_tolerance`, not null, default 0.3.
- **Turn readings:** a mark for On schedule. `at` already holds a full time.
- **Split-part removals:** the part and the recipe line it removes, tied to the line, not its day.
- **Existing data is not changed.** Readings already saved a day early can't be told apart safely; the day picker lets a
  brewer correct them. No listed ABV is filled in for old batches.
- All migrations are additive and reversible.
- **Reseed:** a turn past midnight, a turn entered two days later, a blended batch with a recorded ABV, batches inside and
  outside the tolerance, a packaged batch with an override, one with "Not set", and a split batch with a removed line.

## 9. Tests and stops

**Tests:** ExUnit for the day rule (both sides of midnight, no earlier step, a correction, future times, the March and
November clock changes), every planned time, a stale On schedule, entered-later checks and their IBU, the suggested ABV
table, packaging and un-packaging, overrides, the tolerance setting, part removal with need and Undo, and permissions.
Vitest for the screen's guess on the shared cases and the ABV sentences. Playwright for §11 at 1440 desktop, 800 × 1154
tablet, and 360 × 780 phone, with `[TEST-TEMP]` names and cleanup; new specs go in `tests/impact.ts`. Midnight tests use a
controlled clock, never the real one.

1. **Stop 0:** §3.
2. **Stop 1:** the day rule, the day picker, and On schedule (§4.1–4.3).
3. **Stop 2:** entered later (§4.4).
4. **Stop 3:** ABV data, rules, setting, and packaging (§5, API).
5. **Stop 4:** ABV screens (§5.3–5.4).
6. **Stop 5:** removal on a split part (§6).
7. **Stop 6:** the gate: local gate → local QA (360 px, tablet portrait, slow network, two people on one record) → DEV,
   once Matt says go.

## 10. Not in D73

- A record of what was blended in, or moving volume between batches.
- A customer-facing beer list, menu, or label that shows the listed ABV.
- The recipe editor's ±0.3 ABV check, and any change to Target ABV on brands.
- Additions relative to the transfer, and a Brite use on recipe lines.
- Bittering on a batch's own recipe, and Brew Log Water (ppm).
- 7165 (touch targets), which is in D76.
- Moving a removed line's share to the other parts.
- Repairing times already saved on the wrong day.
- The brew-history import. It can use the recorded ABV later.

## 11. Persona scenarios

**Times**
- As `brewer1`, a same-day turn: Mash in 08:05; Vorlauf shows On schedule with Mash in + the mash rest; press it → that time
  is saved, "on schedule". No day picker. Mash in has no On schedule button.
- Lauter start recorded, its planned end 5 minutes away: Lauter end's On schedule is greyed out, then works once it arrives.
- As `breweryDevice` at 800 × 1154, a turn started 20:10, now 00:55: every row has the picker; Boil 23:50 shows the brew
  date; type Flame out 00:50 → the next day is picked; the timers and the Brew Log ("+1") agree; the turn stays on its date.
- The same turn: correct a hop's Added at to 00:20 → the next day; its IBU uses the right minutes.
- Pick the other day on a saved time: History shows both.
- As `brewer2` at 360 × 780: nothing is wider than the screen.
- Two people: one changes Mash in while the other presses an old On schedule → refused with the new time; press again → saved.

**Entered later**
- As `brewer1`, start a turn with a brew date two days ago: "Entered later: no timers", the picker on every row, no Now, no
  alarm. Enter the times; check a 30 min hop → the dialog has its planned time; Check off → IBU matches the plan.
- Check grain: no dialog; it shows the brew date with no time.
- Check a boil hop before Boil has a time: the field is empty; leave it empty → saved, with IBU on the recipe's minutes.
- The same with yesterday's brew date: Now is there.

**ABV**
- Target 5.0, calculated 5.2: listed 5.0, no flag. Calculated 5.5: listed 5.2, flagged. Change listed to 5.0: the warning,
  save, "Overridden by".
- A blended batch, calculated 7.4: Record actual 4.2 with a note → 4.2 Recorded on the Fermentation screen, the batch page,
  and the list; attenuation and the readings don't change. Use the calculated ABV instead → 7.4 Calculated.
- Package at listed 5.0, then record an actual of 5.6: listed stays 5.0, flagged. Another brewer changes it to 5.3; History
  has both. Change the brand's target: it stays 5.3.
- A batch packaged before D73: "Not set"; enter 4.8 → saved.
- As `breweryMgr`, set the tolerance to 0.2: an unpackaged 5.5 batch suggests 5.3; packaged ones keep their number; the recipe
  editor is unchanged. As `brewer1`: no Edit.
- As `breweryDevice`: Record actual asks for a staff code. As `bartender1`: refused.

**Split parts**
- A batch split in two, with a Citra dry hop: on part 1, Remove from this batch → struck through with Undo; part 1's need
  drops; part 2 and the parent's recipe are unchanged. Undo → back, with its need.
- It was the last open line on its step: the step checks off; Undo re-opens it.

**Carry-ins**
- Three readings on one day: hovering each dot shows its own time and values; at 360 px a tap does.

## 12. Lead's assumptions (approved by Matt, 2026-12-31)

- **L1** A turn has only two possible days. One that runs past a second midnight isn't supported.
- **L2** Typed readings in the future are refused, as Added at already is. Today they are accepted.
- **L3** A turn started just after midnight with yesterday's brew date counts as entered later, so it has no timers.
- **L4** A boil hop on an entered-later turn can be checked with no time; IBU then uses the recipe's minutes.
- **L5** On the Brew Log sheet, a time on the day after is marked "+1".
- **L6** Un-checking the packaging step makes the listed ABV follow the suggestion again, unless a brewer set it.
- **L7** A batch packaged with no ABV known stays "Not set", even if an actual is recorded later. The dialog offers the
  suggestion.
- **L8** An override outside the tolerance is flagged again if the actual changes afterward.
- **L9** Undo for removed lines covers unsplit batches too, since it is the same menu item.
- **L10** The tolerance can be set from 0 to 5.
