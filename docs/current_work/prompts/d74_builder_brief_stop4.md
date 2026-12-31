# D74 builder brief: Stop 4 (part A fix: the turn page's queries)

2026-12-29 · lead → builder.

## Read first

- **Spec (approved):** `docs/current_work/specs/d74_qa_gate_flakes_spec.md`: **§3.3** (with Matt's pick, below),
  §2 decision 4, §4, §5.
- **Plan:** `docs/current_work/planning/d74_qa_gate_flakes_plan.md`: "Where things are", "Stops".
- **Record:** `docs/current_work/stepwise_results/d74_qa_gate_flakes_COMPLETE.md`: **Stop 3** (the DEV measuring
  run) is the why. Add a Stop 4 section.
- **The DEV report:** `rockcut-ui/e2e-results/20261229-000138/request-timing.md` (and `dev-request_timing.log`
  beside it, if you want the raw lines).

Stop after Stop 4 and report. After it, I run the gates.

## Why (from Stop 3 and my own count)

On DEV, the `/turns/:number` routes and `turn_checks` are 3.6% of requests but 33% of request time and 36% of
database time. The connection queue is 47% of all request time, because with one connection everything waits
behind them. Every write on the turn screen (check, correct, uncheck, reading, clear reading, start, finish, undo
start, pitch, add line, hand over, notes, …: about 20 actions through `reply/5`) rebuilds the same page as `GET`
(`BrewDayController.screen/4`, `rockcut_api/lib/rockcut_api_web/controllers/brew_day_controller.ex:469`).

My count of one `GET …/turns/:number` against the freshly reseeded local dev DB (telemetry on
`[:rockcut_api, :repo, :query]`, attributed to the helper the controller called; script at
`/private/tmp/claude-501/s/048477618550/scratchpad/turn_queries.exs`, run as `mix run <script> <batch_id> <turn>`):

| Batch | Queries | Biggest helpers |
|---|---:|---|
| 14, turn 1 (1 turn) | 1,063 | `TurnPitches.screen/3` 512, `TurnCalc.with_recipe/6` 416 |
| 13, turn 1 (2 turns) | 2,324 | `TurnPitches.screen` 992, `TurnCalc.turn_summaries/2` 621, `with_recipe` 576 |
| 15, turn 2 (3 turns) | 3,905 | `turn_summaries` 1,562, `TurnPitches.screen` 1,472, `with_recipe` 736 |

By table, it's lookups one at a time per line and per lot: `inventory_movements`, `ingredients`, `recipe_lines`,
`ingredient_products`, `ingredient_lots`, `stock_locations`, `lot_feature_values`, `feature_types`. They're
loaded once for `TurnPitches.screen` and again for `with_recipe`. `turn_summaries/2`
(`production/turn_calc.ex:778`) runs a whole `build/5` for every other turn to read three numbers from each
(`ibu_turn`, `volume_expected`, `knockout_extract`).

It also grows with history. `Draw.item_lots/1` (`production/draw.ex:154`) returns every lot of a product that isn't
`expired`, so `depleted` lots stay in the list forever. `Inventory.on_hand_by_lot/1`
(`ingredients/inventory.ex:75`) loads every movement row of those lots and sums them in Elixir. Every delivery adds
a lot that every turn page then loads.

## Matt's decision (2026-12-29)

**§3.3 option a**, widened by two things:
1. **Make the turn page cheap and keep it cheap:** load once, in bulk; no per-line or per-lot queries.
2. **Keep history from growing it:** used-up lots out of a line's lot list (see the rule below), and on hand
   added up without loading every movement.
3. **Prove it at size:** a local "years of history" data set (about 2,000 batches), and a query-budget test.

Performance only: **the turn page's JSON must not change** (decision 4: no QA pass unless what a person sees
changes). If you find a case where it must change, stop and ask (`LEAD:`).

## Where and how

The same rules as Stop 1 (`prompts/d74_builder_brief_stop1.md`, "Where and how"): branch `d74-qa-gate-flakes`,
fallback tag `pre-d74-2026-12-28`, small commits staged by name, no push, merge, rebase, or stash, the Co-Authored-By
line, I own the servers, no `fly`, `mix format` on changed files only, no token output, no disk-wide `find`,
`pnpm typecheck`, and Playwright only in its own herdr tab with a `pwwatch.sh` split (no start 23:00–midnight).

- **Never write to `rockcut_api/rockcut_api_dev.db`** except through the normal app (your checks may read it). The
  large data set goes in its own database file (below).
- Don't start Stop 5 (races) or any other route (fermentation, task boards, Gantt, batch list: out of scope here).

## Do

### A. Freeze the output first (the safety net)

1. **Before changing any code:** save the full JSON of `GET /api/production/batches/:id/turns/:number` for every
   turn in the seeded data. Cover at least: not started, started (with checks, corrections, readings, a Change…
   "this turn", an added line, a spill, Source needed), finished (frozen targets, `finish_specs`), 1, 2, and 3
   turns, a split part, a recipe-less turn, a pitched turn (brink, lot, and No record), the brewhouse device as the
   viewer, and `?aim=` if the screen takes it. If the seed lacks a state, build it in a test or a script against a
   copy of the DB, not the dev DB. Save the files under `rockcut_api/tmp/d74_turn_golden/` (git-ignored) and say
   how many turns and which states.
2. A check (ExUnit or a script; your call, say which) that rebuilds each saved turn and diffs it against the
   saved file. It must pass before your first change, and after every commit. Volatile fields (timestamps that
   move on every call, if any) are the only ones it may skip; list them.

### B. Load once, in bulk (the turn page and every turn write)

3. Build what the page needs about its lines and lots once per request, with bulk queries (`where: x.id in ^ids`,
   one query per table, or preloads), and hand the same data to `TurnPitches.screen/3`, `TurnCalc.with_recipe/6`,
   `TurnCalc.build/5`, `Draw.item_lots/1`, and the controller's `item_lots/continued`. Find the per-line and per-lot
   lookups by counting (the script above, or your own telemetry), not by guessing. `CalcInput.build/1`
   (`recipes/calc_input.ex:36`) is also used by the recipe editor; if you change it, its callers must get the same
   results (the recipe tests show it).
4. `turn_summaries/2`: the other turns' three numbers without rebuilding their whole pages, from the shared data.
   Same values.
5. The writes through `reply/5` get it for free; check that a check-off and a reading save come down by the same
   factor.

### C. History doesn't grow it

6. **Used-up lots:** a line's lot list leaves out `depleted` lots, except a lot this turn already uses or points
   to: drawn by a check or correction on any of the batch's turns, a line's expected or preferred lot, the recipe's
   lot (`with_recipe_lots/2`), and anything the frozen `finish_specs` names. The Change… lot picker and Draw's
   allocation must behave as before (a depleted lot has nothing to draw). If leaving them out changes the JSON for
   any saved turn, that's a sign the exception list is short. Find out why before going on.
7. **On hand without loading every movement:** add it up in the database, but **only if it stays exact**.
   `quantity` is `:decimal`, and SQLite's `SUM` over decimal text can come back as a float. Show that the result
   equals today's `Decimal` sum to the last digit (e.g. a test with values like 0.1 + 0.2 and 3-decimal hop
   amounts). If it can't be made exact, keep the Elixir sum but only for the lots still in the list (step 6), and
   say so.

### D. Prove it at size

8. **A large local data set:** a mix task (e.g. `mix rockcut.history_load`; dev only, refuses `ROCKCUT_ENV` dev/prod
   on Fly, the same guard style as the synthetic seed) that builds, in **its own SQLite file** (e.g.
   `rockcut_api/tmp/history_load.db`; add a `DATABASE_PATH`-style override to `config/dev.exs` if there isn't one,
   default unchanged), about **2,000 batches** over about 8 years: 1–3 turns each, recipe lines, checks that draw
   stock, readings, and about 50 deliveries a year of the common grains and hops (so a base malt has hundreds of
   lots, most `depleted`), with their movements. Realistic, not exact. Say how long it takes to build and how big
   the file is.
9. On that file: the queries and database ms for a turn page (1-turn and 3-turn, started and finished) and for a
   check-off, before your changes and after. For "before", run the code from before your first Stop 4
   commit in a separate worktree (`git worktree add`, outside `~/src/rockcut`), never a stash. The after numbers should be about the same as on the small seed: that's
   the point.
10. **Query budget test** (ExUnit, normal `mix test`, small data): a turn page for a 1-turn and a 3-turn batch, and a
    check-off, each under a ceiling. Set each ceiling from your after numbers plus a margin (about 25%), and write
    the measured number beside it in a comment. My guess is under about 50 queries for a 1-turn page and under
    about 100 for a 3-turn page. Your numbers decide.

### E. Record

11. COMPLETE doc, **Stop 4** section:
    - a before and after table: queries and DB ms per page, small seed and large set;
    - the golden check (turns, states, skipped fields);
    - the exception list for depleted lots;
    - the on-hand decision;
    - how to build the large set;
    - the budgets.

## Checks

- The golden check passes (step 2) on the final commit.
- ExUnit: full `mix test` twice (counts and seeds, as Stop 2 set up; both green). `mix compile --warnings-as-errors`.
- UI: no UI change expected. If you touch the UI, run `pnpm typecheck`, `pnpm lint` (0 errors), and `vitest`.
- Playwright, in its own herdr tab: the turn-screen specs (`production/d66-brew-turn`, `d66-readings`,
  `d66-yeast`, `d72-*`, `d69-ferm-screen`) at 4 workers, once. The full local run after it is mine.

## Report

Commits (SHA and subject); the before and after table; the golden check's coverage; the depleted-lot exceptions; the
on-hand choice (exact or not, and why); the large set's build time and size; the budgets; test counts and seeds; and
anything you left out. Mark questions with `LEAD:`. Keep it short.
