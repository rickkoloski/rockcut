# D73: scoping notes (scoping done 2026-12-31)

Split from D69 during its scoping (2026-12-23, `d69_fermentation_scoping_notes.md` decision 2 and §6) as "brite
additions", after the release of D66, D67, D68, D72 and D69. **On hold (Matt, 2026-12-25): wait until D69 wraps, then
decide whether D73 is dropped or narrowed.**

## Decisions

1. **(Matt, 2026-12-30)** D73 drops candidate items 1 (additions relative to the transfer) and 3 (Brite use); it
   keeps 2 (Skip on this part), 4 (On schedule), 5 (day selector, past-midnight turns) and 6 (recorded ABV for
   blended beers). Still "a possible D73": Matt is asking what else fits (backlog 7110, 7111, 7248, 7165, Brew Log
   Water (ppm), Bittering on a batch copy, °Plato).
2. **(Matt, 2026-12-31)** Scoping is done and the mock is approved. The decisions are in §2 of
   `specs/d73_turn_times_listed_abv_spec.md`: candidate items 2, 4, 5, and 6 below, a listed ABV per batch with a tolerance
   setting, batches entered on a later day, and 7110, 7111, and 7248. Left out: Bittering on a batch copy (stays as is),
   7165 (D76), and Brew Log Water (ppm).

## What we know (2026-12-25)

- **No brite tanks at Rockcut.** They sometimes transfer from the original fermenter to another and use it as a brite.
- **A post-transfer addition already works in D69:** an addition belongs to the batch and a day (the Gantt knows the
  tank on each day), so a Fermenter line on a day after the transfer attaches to that day's addition step, checks off,
  draws stock and counts in need like any other.

## Candidate items

1. **Additions relative to the transfer** ("N days after the transfer"): a day-based recipe line doesn't follow a
   transfer moved on the Gantt unless an addition step carries it (a linked line moves with its step). Little value if
   the brewers always put an addition step on the Gantt for those additions.
2. **"Skip on this part" for recipe lines on a split part** (Matt, 2026-12-25). Today each part takes its share of every
   recipe line by volume (D67, D69 L3/L13). On a part, Change amount or lot… works before Check, and + Add addition adds
   an item to that part only; but a recipe line can't be removed from one part ("This is a part of a split batch: it
   brews its parent's recipe. Change it on the parent."), and removing it on the parent removes it from every part. An
   unchecked line left on the other part stays to do and counts as planned need until packaged (can raise a Short card).
   Wanted: skip a recipe line on one part only (need, the screen, and the Log follow; the other parts unchanged; Undo).
   Workaround until then: leave the item out of the recipe and use + Add addition on the part that gets it.
3. (Original scope) a **Brite use** on recipe lines and the beer's tank after a transfer: likely not needed (above).
4. **"On schedule" on time readings** (Matt, 2026-12-28; an idea, not scoped). A time reading on the turn screen is a
   typed time or **Now** (`turn/Readings.tsx`). Add a third button, **On schedule**, that enters the time the thing was
   supposed to happen. Raw material: the turn screen's timers (`lib/timers.ts`) already know each step's planned end,
   which is the next step's planned start (e.g. Vorlauf at Mash in + the mash rest minutes; Flame out at Boil + the boil
   minutes). Open questions for scoping: what "scheduled" means for the first step (Mash in) and for readings with no
   timed predecessor; whether it should show the time it would enter before you press it.
5. **A day selector on typed times; past-midnight turns** (Matt, 2026-12-28; an idea, not scoped). Times are typed as
   HH:MM only, with no day. How it works today (checked in `production/brew_day.ex`, 2026-12-28):
   - **Readings** (Mash in, Boil, Flame out and the other time rows; `time!/2`): a typed HH:MM always lands on the turn's
     **brew date** (Denver). There's no next-day roll and no check against the turn's start or now. So on a turn
     started 22:00 that runs past midnight, typing 00:30 stores 00:30 on the brew date, about a day early, and the
     timers and the Brew Log follow it. **Now** stores the real instant, so it's right past midnight.
   - **Added at on a check** (`added_at!/3`): a typed HH:MM lands on the brew date, or **the day after** when that's
     before the turn's start (the past-midnight case). It must be after the start, not in the future (2 min of grace),
     and at most 24 h after the start. So a check forgotten until the next morning works if it's within 24 h of the
     start; past that it's refused, with no way to pick a day.
   - The API already takes a full ISO time for both; only the screen lacks a day.
   Wanted: a way to set the day (e.g. a day selector next to the time, defaulting to the brew date, or to the
   next day when the time is before the start), the same rule for readings and checks, and an answer for a turn
   that runs past midnight (does it stay on the brew date, or move to the new day?). Both readings and checks need
   to come out right.
6. **A recorded ABV for blended beers** (Matt, 2026-12-28; an idea, not scoped). Canyon Crusher is blended after
   fermentation, with water and with another beer that has alcohol, so its OG and FG no longer describe what's in the
   tank: its FG reads about 0.2 °P, so the formula gives 7–8%, while the true ABV is about 4% (brew history 2026
   batches 2611 and 2631). Today a batch's actual ABV is worked out only from its eOG and FG (D69 §6.3;
   `Recipes.Calc.abv/2`, the workbook's Calcs-tab formula, which matched Matt's own 14.1% on batch 2508), and a
   typed `actual_abv` is refused (`Brewing.Batch` `refuse_typed`). Wanted: a way to record a measured or blended ABV that
   overrides the calculated one, shown as such wherever ABV appears, for brewing from now on and for the brew-history
   import. Open questions for scoping: does the blend itself get recorded (what was added, how much), or only the
   resulting ABV; and whether the same override covers a lab-measured ABV.
