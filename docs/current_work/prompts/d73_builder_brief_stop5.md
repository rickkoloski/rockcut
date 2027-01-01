# D73 builder brief: Stop 5 (Remove from this batch, on a split part)

2026-12-31 · lead → builder.

## Read first

- **Spec:** `specs/d73_turn_times_listed_abv_spec.md` **§6**, §7, §11 "Split parts", and §12 L9.
- **Plan:** `planning/d73_turn_times_listed_abv_plan.md`: "Removal on a split part" and "Risks". This brief wins where they
  differ: one table now covers unsplit batches too.
- **Record:** fill in the Stop 5 section of `stepwise_results/d73_turn_times_listed_abv_COMPLETE.md` and add Runs rows.

Do Stop 5 only, then stop and report. The working rules are Stop 0's ("Where and how").

## Do

### 1. The table

`fermentation_removed_lines`: batch (cascade), the line's key as `fermentation_checks` stores it (`kind`, `recipe_day`,
`product_id`, or `ingredient_id` + `form`), who, device, when, the step the removal checked off (nil if none), and for an
unsplit batch the copy lines it skipped. Unique per batch and key. Additive and reversible. Nothing is filled in.

Write it, then ask with `LEAD:` before migrating the dev DB, as in Stop 3.

### 2. Removing

- **On a part:** an unchecked dry hop or fermenter line gets a row. Nothing on the parent, its recipe, or the other parts
  changes. `part_sentence` no longer refuses this; it still refuses the recipe edits it guards elsewhere.
- **On an unsplit batch:** the same skip as today, plus a row that names the copy lines it skipped.
- A line with an added part still loses only that part first, as now, with no row and no Undo.
- A checked line is refused, as today. Brew-day lines aren't offered. If it was the last open line, the step checks itself off,
  as today, and the row keeps that step.

### 3. Every reader agrees

- `Lines.own_lines/1` drops a **part's** removed keys **before** `merge_added`. An addition made later with the same item, day,
  and kind is its own line and must show and count.
- `Need.own/9` skips them beside `ferm_checked?`, and `NeedInput` loads them in bulk. `added_entries` ignores them.
- An unsplit batch's need goes by the skip alone. A row there is only for showing the line and for Undo, so a line someone
  un-skipped in the batch recipe editor counts, and isn't shown as removed.
- Check each of these, and name them in the report: the Gantt step's lines and its "Check all as planned", Short and Not ready
  on the Gantt and the Brewery board, To order, the batch page's Recipe, Need, and Fermentation sections, the eOG ledger,
  `stay_checked`, and `Links`.
- ExUnit compares `Lines` with `Need` for a part, its sibling, and the parent.

### 4. Undo

- `Lines.removed/1` gives the struck-through rows, each with its amount, day, step, who, and when.
  - For a part: its own rows only. A line removed from the whole batch before the split isn't listed on the parts.
  - A row whose line no longer exists isn't listed.
  - Lines removed before D73 have no row, so they have no Undo. Say so in the record.
- `Checks.put_back/3`, `POST …/fermentation/lines/:key/put_back`, action `:remove`, for people and the brewhouse device with a
  code. One transaction:
  - delete the row, and on an unsplit batch un-skip exactly the copy lines it names;
  - if the removal checked off the step and it's still checked, un-check it through `Steps`. If the step rules refuse, refuse
    the whole Undo with their sentence. If someone has un-checked it since, leave it alone;
  - write an event, and answer as `remove` does.
- Allowed until the batch or part is packaged or dumped. A second Undo of the same line changes nothing and isn't an error.
- Test that a turn's own amount and lot come back after Remove and Undo on an unsplit batch. Also test Remove on a line that is
  skipped on the batch but used on some turns (`split_line` in scope `:turn`). If today's Remove leaves it in place, report it
  with `LEAD:`.

### 5. Around it

- The event names the part: "Removed Citra T90 2 lb from this part (day 7)" and "Put back Citra T90 2 lb (day 7)".
- The table joins `Undo`'s `@order` and scope, the batch delete, and `cleanup_temp`. Undo split drops the parts' rows, and the
  parent's lines come back whole; the events join the parent's Log, as others do.
- A step that moves to another day keeps its removals (they're keyed by `recipe_day`).

### 6. The screen

- ⋮ says "Remove from this part" on a part, and "Remove from this batch" otherwise. The confirm on a part: "It comes off this
  part only. The other parts and the recipe don't change."
- A removed line stays in its day stage, after the open and checked ones, struck through, with its amount: "Removed from this
  part · **Undo**" (or "this batch"), and who and when. The words and the button aren't struck through. Contrast is at least
  4.5:1 in both themes.
- It isn't counted in the group's counts or "Check all", and a stage whose only lines were removed still shows.
- Undo needs no confirm. On the device it asks for a staff code. It shows Saving, then Not saved with Retry, as other writes
  do. Undo is 48 px on the tablet. Read-only screens show the line without Undo.
- Two people: a removal and an Undo both show on the other screen with the live refresh. Checking a line someone just removed is
  refused with a sentence.

### Not in this stop

Seeds, moving the removed share to other parts, or brew-day lines on a part.

## Tests

- **ExUnit:** everything above, plus permissions (parity rows, the device route matrix), the schedule's Undo, and query counts
  that don't grow with the number of batches.
- **Vitest:** the labels, the removed row's words, and the counts.
- **Playwright,** `production/d73-part-removal.spec.ts`: §11 "Split parts" at 1440 × 900, 800 × 1154 (the brewhouse device with
  a staff code), and 360 × 780 (nothing wider than the screen); an unsplit batch's Undo; and two people. Check need through the
  API and on one screen. Add `impact.ts` and COVERAGE rows.
- Screenshots of a removed line at the three sizes and in dark mode. Say where they are.

## Checks

- The full `mix test` with its seed, run alone; `pnpm typecheck`; `pnpm lint` (0 errors); `vitest`; `pnpm e2e --dry-run` exits 0.
- Playwright, named files with `--no-deps` where it applies: the new spec, the `d69-*` screen specs, `d66-batch-page`,
  `d48-split-select`, `d48-fix-cycle-1` to `-7`, and the specs that cover planned need, To order, and the board's Short and Not
  ready cards.
- **Don't run `pnpm e2e --changed`.** The new route and Stop 6's sample data both force the full suite, and the local gate runs
  that right after Stop 6. Say so in the record.

## Report

Commits; screenshots; each reader you checked; existing tests you changed, and why; checks and runs; and anything you couldn't
settle. Mark questions with `LEAD:`. Keep it short.
