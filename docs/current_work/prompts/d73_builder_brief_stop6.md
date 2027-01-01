# D73 builder brief: Stop 6 (sample data and close-out)

2026-12-31 · lead → builder.

## Read first

- **Spec:** `specs/d73_turn_times_listed_abv_spec.md` **§8 "Reseed"** and §11 (what QA will act out on this data).
- **Plan:** `planning/d73_turn_times_listed_abv_plan.md`: "Stops" 6 and "Testing midnight without waiting for it".
- **Code:** `seeds/synthetic.ex`, `seeds/synthetic_d69.ex` (the pattern to follow), and `seeds/d73_seeds_test.exs`.
- **Record:** fill in the Stop 6 section of `stepwise_results/d73_turn_times_listed_abv_COMPLETE.md` and add Runs rows.

Do Stop 6 only, then stop and report. The working rules are Stop 0's ("Where and how"). Don't change app code. If the sample
data shows a bug, ask with `LEAD:`.

## Do

### 1. The sample data

Add a D73 stage in its own module, as D69 did: fail-closed, `[SEED]` batches, dated from the day it runs, and made through the
app's own functions (turns, checks, Set FG, Package, Split, Remove), then dated back. Write a column directly only where no
function can set a past time, and say where.

| # | Batch | Shows |
|---|---|---|
| 1 | A turn that started at 20:10 and ran past midnight, finished | Each time on its right day, "+1" on the Brew Log, the turn on its brew date |
| 2 | A turn entered two days after its brew date, finished, with times typed in, one hop with a planned time, and one with none | "Entered later", no alarms, IBU on the recipe's minutes where a time is missing |
| 3 | Fermenting, FG set, calculated ABV **inside** the tolerance of its target | Suggested listed ABV, no flag |
| 4 | The same, **outside** the tolerance | Suggested listed ABV, flagged |
| 5 | A blended batch, calculated about 7.4, with a recorded ABV of 4.2 and a note | Recorded, not calculated |
| 6 | Packaged, with a listed ABV a brewer changed | "Overridden by", and both numbers in History |
| 7 | Packaged before D73 | "Not set" |
| 8 | A batch split in two with a dry hop: on part 1 the hop is removed; part 2 still has it | The struck-through line with Undo; need on part 2 only |

- One batch may cover two rows if each is still easy to find. Give each one a note that says what it shows.
- QA uses these by hand, so list them in the record: number, tank, row, and which persona opens it.
- Running the setup twice leaves one set, and it works whatever day or hour it runs, including just after midnight and
  across a clock change. Nothing is ever dated in the future.

**Don't disturb what other tests read.** Many specs name seeded batches, tanks, and today's Gantt and board rows. Before choosing
dates and tanks, grep the specs and seed tests for what they count. Prefer past dates and free tanks. If an existing test must
change, change only its count or name, and list it with the reason.

### 2. Cleanup

- The setup's cleanup and `[TEST-TEMP]` cleanup cover everything D73 added: removed lines, the ABV columns' events, readings with
  On schedule, and the tolerance, which goes back to 0.3.
- Batch **4127** (`[TEST-TEMP]`, made 17:18 on 2026-12-31) is still in the dev DB. Find out which test made it and why it stayed.
  If it's one of D73's own, delete it by that exact id and fix the test's cleanup. If not, leave it and tell me.

### 3. Close-out

- **`impact.ts`:** every D73 module and spec is covered, and `pnpm e2e --dry-run` exits 0. Leave the `area-brew-day` rule alone.
- **COVERAGE.md:** a row for each scenario in spec §11. List any scenario with no automated test, so local QA does it by hand.
- **The record:** stops 0–6 complete, every run logged, and the Narrow runs table up to date with its findings.

## Tests

- **ExUnit,** `d73_seeds_test`: each row above gives what its "Shows" column says; the setup run twice; the setup on another day,
  and just after midnight. Its present check, that no seeded turn was entered later, becomes: none but row 2, whose IBU is as
  described. Every other seeded turn's IBU is as before D73.
- Playwright needs no new spec unless a §11 scenario has no test and is cheap to add.

## Checks

- The full `mix test` with its seed, run alone; `pnpm typecheck`; `pnpm lint` (0 errors); `vitest`; `pnpm e2e --dry-run` exits 0.
- **Reload the dev DB's sample data** with the setup task, after a backup. The API can stay up if that's how the earlier stops did
  it. If it needs a restart, ask with `LEAD:`.
- Then Playwright, named files with `--no-deps`: the `d73-*` specs, `gantt`, `batches`, `d66-batches-list`, `d66-batch-page`,
  the `d69-*` specs, `task-board-d69-warnings`, `d67-planned-need`, and every spec your grep found that counts seeded rows.
- **Don't run `pnpm e2e --changed`.** Stop 7's full local gate is next and covers this.
- **The clock:** no run over about 20 minutes starts between 23:00 and midnight. The sample data is for the day it's loaded, so if
  midnight passes before Playwright runs, reload it first.

## Report

Commits; the list of new batches; existing tests you changed, and why; what you found about 4127; §11 scenarios with no automated
test; checks and runs; and anything you couldn't settle. Mark questions with `LEAD:`. Keep it short.
