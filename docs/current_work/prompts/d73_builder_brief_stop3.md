# D73 builder brief: Stop 3 (ABV: data, rules, setting, and packaging; API only)

2026-12-31 · lead → builder.

## Read first

- **Spec:** `specs/d73_turn_times_listed_abv_spec.md` **§5** (all of it), §7, §8, §11 "ABV", and §12 L6–L8 and L10.
- **Plan:** `planning/d73_turn_times_listed_abv_plan.md`: "ABV: `Fermentation.Abv` (new)" (names and shapes) and "Risks".
- **Record:** `stepwise_results/d73_turn_times_listed_abv_COMPLETE.md`. Fill in the Stop 3 section and add Runs rows.

Do Stop 3 only, then stop and report. The working rules are Stop 0's ("Where and how"). The screens are Stop 4.

**Stop 2 passed review.** The lead marked `7170d059` as passed. Leave the pitch and "Brewed 14:02–14:20" as they are for now.

## Do

### 1. Two migrations

The columns are in the plan. Both are additive and reversible, and fill in nothing on old batches. Write them, then ask with
`LEAD:` before you migrate the dev DB: the lead stops the API, you migrate, the lead starts it. The test DB is yours.

### 2. The rules: `Fermentation.Abv`, pure

- **Calculated** = `fg_abv`, else the old typed `actual_abv`. **Actual** = `recorded_abv`, else the calculated one.
- Round each number to tenths first (half up), then use integer tenths throughout. Exactly the tolerance is within it.
- **Listed,** in this order:

| Batch | Listed | Flag |
|---|---|---|
| Dumped, or the parent of a split | none | none |
| Set by a brewer | the saved number | see below |
| Packaged, number saved at packaging | the saved number | outside the tolerance now: "Listed is 0.6 from the actual." |
| Packaged, nothing saved | "Not set", plus the suggestion when there is one | none |
| Open | the suggestion | target missed by more than the tolerance: "Actual is 0.5 over target. Listed at 5.2%." |
| Open, no actual | "Not set until the ABV is known" | none |

- **Set by a brewer:** `listed_abv_actual` is the actual it was saved against. Outside the tolerance with that same actual: no
  open flag, and the answer says it was accepted (the screen names who). Outside it with a different actual: the flag. Saved
  with no actual known, and one arrives later: treat it as different.
- A changed tolerance or target moves suggestions and flags, never a saved number.
- `ListValues`, `Screen`, `BatchSection`, and the batch page all call this. None does its own math. The batch list must not
  run a query per batch.

### 3. The writes

`PUT /api/batches/:id/fermentation/recorded_abv` and `…/listed_abv`, through `StaffCodeActing`, `FermNumbers`, and new `Authz`
actions `:record_abv` and `:list_abv` (people and the brewhouse device, as `:set_fg`).

- **Record:** a number from 0 to 100 with one decimal (more is refused with a sentence), and an optional note (2,000
  characters); or "use the calculated", which clears the number, note, who, when, and device. Allowed from Brew day's
  check-off on, with or without an FG, and after packaging. Refused on a planned, brewing, or dumped batch.
- **List:** a number and note, the same limits; or "use the suggested".
  - Open batch: that clears the override, so the number follows the suggestion again.
  - Packaged batch: it saves the suggestion as the packaged number (source `packaged`), under the person's name. Refused when
    there is no suggestion.
  - Same statuses as Record.
- **The parent of a split** is refused for both: "This batch was split. Set it on each part."
- **At Split and its undo:** do for these columns what Set FG's columns do today, and say in the report what that is. If a
  part would lose a recorded ABV or an override the parent had, ask with `LEAD:`.
- **`lock_version`** through `Batches.check_version/2` inside the transaction (409 when stale), and bump it on a real change. A
  repeat that changes nothing writes nothing, and that holds when a retry sends the old version.
- **An outside-tolerance override** is saved. The warning is the screen's job, from the numbers the payload already has.
- **Events:** the five kinds in the plan, with old and new values, the note, who, when, and device, worded in
  `TurnSentences`. Both numbers' History comes back with the payload, newest first, as Set FG's does.
- `actual_abv` stays refused on Edit Batch; its sentence now points to Record actual.
- **Set FG doesn't change,** including its lock at packaging. A recorded ABV never changes FG, attenuation, or any reading.

### 4. Packaging

- `Abv.packaged!/2` runs only where a full Package step completes the batch (`steps.ex` ~799). Package - Partial and Split
  don't call it. It saves the suggestion and the actual it came from. It leaves a brewer's number alone. With no suggestion
  it saves nothing and writes no event.
- `Abv.unpackaged!/2` runs in the matching un-check branch (~997). It clears a `packaged` number, with an event, and leaves a
  brewer's.
- The schedule's Undo must restore every new column, in both directions, and remove the event. If the ABV changed after
  packaging, Undo is refused as it is after Set FG today, and un-checking the step still works. ExUnit pins both.

### 5. The setting

`listed_abv_tolerance` in `@numbers`: "Listed ABV tolerance", 0 to 5, % ABV, 1 decimal, default 0.3. The recipe editor's own
0.3 (`calc.ex` ~695) stays as it is.

### 6. The payloads

- **Batch list:** `abv` stays the actual; new `abv_source` (`recorded` / `calculated`), `listed_abv`, and its flag's words.
- **Fermentation screen:** a new `abv` block with the actual, its source, the calculated number, the note with who, when, and
  device, the listed number with the same, the suggestion, flag, accepted, target, tolerance, what the person may do, and both
  histories. `fg.abv` stays the calculated one.
- **Targets' This batch ABV and the batch page's Summary:** the actual. With no recorded ABV and no FG, both keep showing the
  latest reading's, as now. Add a source of `recorded`, `calculated`, or `latest`, because `fg_latest` is about the FG only.
- New fields only; today's UI must keep working. Where a recorded ABV would read wrongly on today's screens until Stop 4
  ("ABV now", "on latest"), list it in the report.

### Not in this stop

Any UI, seeds, split-part removals, or the recipe editor.

## Tests

- **Pure:** the spec's table; every tenth from 3.0 to 9.0 against a 5.0 target at tolerances 0, 0.2, 0.3, and 5; a result is
  always within the tolerance of the actual and never further from the target than the actual is; rounding (5.25, 5.349); each
  row of the table in §2.
- **Writes:** every allowed and refused status; the split parent and its parts; stale and repeated saves; each event's
  sentence; clearing.
- **Packaging:** full, partial, Split, no ABV known, an override first, un-check, Undo of each, and an ABV change in between.
- **Unchanged:** FG, attenuation, readings, and the chart with a recorded ABV; the list's `abv` for batches with neither new
  number, before and after.
- **Permissions:** parity rows, the device route matrix, a Taproom person, and the tolerance as a member and a manager.

## Checks

- The full `mix test` with its seed. `pnpm e2e --dry-run` exits 0 (`impact.ts` rows for the new files).
- Playwright, named files only: `d69-readings`, `d69-og`, `d69-batch-page`, `d69-ferm-screen`, `d66-batch-page`, and the specs
  that cover Brewery settings, the Batches list, and checking off Package.
- **Don't run `pnpm e2e --changed`.** `authz.ex` and `router.ex` make it the full suite. One full run after Stop 4 covers both
  stops and is the midway run of the narrow-runs trial. Say so in the record.

## Report

Commits; what Split does with the new columns; what reads wrongly on today's screens until Stop 4; existing tests you changed,
and why; checks and runs; and anything you couldn't settle. Mark questions with `LEAD:`. Keep it short.
