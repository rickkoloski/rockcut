# D73 builder brief: Stop 0 (carry-ins)

2026-12-31 · lead → builder.

## Read first

- **Spec (approved):** `docs/current_work/specs/d73_turn_times_listed_abv_spec.md`: **§3** (this stop) and §9. Skim the
  rest for context.
- **Plan:** `docs/current_work/planning/d73_turn_times_listed_abv_plan.md`: "Where things are" and "Stops".
- **D66 QA's observations** (where 7110 and 7111 come from):
  `docs/current_work/stepwise_results/d66_dev_qa_report.md`, "Observations".

Do Stop 0 only, then stop and report. Turn times (Stop 1) gets its own brief.

## Where and how

- Work in `~/src/rockcut` on branch **`d73-turn-times-listed-abv`**. It's checked out. Don't switch branches.
- **Commits:** small (`fix: D73 …` / `test: D73 …` / `docs: D73 …`), paths staged by name. Don't push, merge, rebase, or
  stash. End each message with: `Co-Authored-By: Claude Code <noreply@anthropic.com>`
- **Servers:** the lead owns them (API :4002, UI :5174). If you need the API restarted, ask; don't kill them.
- **Local only:** no DEV, no `fly`, no PR, no PortableMind.
- **Format:** `mix format` on the files you changed only. Never repo-wide.
- **Type check:** `pnpm typecheck` (never `pnpm tsc --noEmit`).
- **Tokens:** never print a synthetic token. Filter `Authorization`, `Bearer`, and `token` from anything you print. Don't
  read `.playwright-auth` files from a script. Never print Playwright trace step params.
- **Searching:** never `find /` or `find ~`; known folders only. Don't edit anything outside the repo.
- **Test data:** change or delete only your own `[TEST-TEMP]` rows, by exact id.
- **Every Playwright or full `mix test` run goes in its own new herdr tab**, piped `2>&1 | tee -i <log>` (logs in
  `/tmp/claude-501/pwlogs/`). Playwright also gets a `~/.config/herdr/scripts/pwwatch.sh <log>` split: launch it by path
  and read the pane once (its second line must be "Failures so far"). Never a hidden background task, and never `> log`
  alone. No full run starts between 23:00 and midnight (Denver).
- Oxford commas in all copy, comments, and docs.

## Do

### 1. 7110: two IBU mismatches (first)

D66's DEV QA saw both. D72 then changed IBU to use each boil hop's actual minutes, so either may be settled.

- **(a)** Brew Log, batch A turn 1: "28.6 actual · 29.6 calc" before any lot change.
- **(b)** Turn 2's "IBU with every hop in 28.6" assumed lot HA1, while the check drew HA2.

For each, write an ExUnit test that sets up that case with **every hop checked**, and see what it gives:
- For (a), the hops go in as planned, from the lots the plan uses, at the planned minutes. Actual should equal calc.
  Then change one thing at a time (minutes, lot alpha, amount) and show that only that explains a difference. A difference
  with a real cause isn't a bug: say which it is.
- For (b), the check draws a lot with a different alpha than the planned one. "IBU with every hop in" should use the lot
  that was drawn for a checked hop, and the expected lot for an unchecked one.

Start from `production/turn_calc.ex` and `recipes/brew_log.ex`.

- **It holds:** keep the tests and record the numbers.
- **It fails, and the fix is small and local:** fix it, and say what changes on screen.
- **It fails, and the fix is bigger** (it changes how IBU is computed, reaches the recipe editor, or changes the numbers on
  turns already brewed): **don't fix it. Stop and ask with `LEAD:`**, giving the cause, an example with numbers, and the
  options. Matt decides. Carry on with items 2 and 3 meanwhile.

Leave the bittering suggestion and the Bittering tick alone (Matt, 2026-12-31).

### 2. 7111: salts on an unbrewed batch's page

The task: an unbrewed batch's page lists no water salts under planned/used, though the recipe has them. The code
suggests this is already fixed: `production/batch_page.ex` `recipe_rows/1` adds `salt_part` rows.

- Add an ExUnit test: a planned batch, not started, whose recipe has mash and kettle salts, lists each with its planned
  amount summed over the turns and nothing used.
- Check that the page shows them too, and add an assertion to an existing batch-page spec if none covers it.
- If the API or the page is wrong, fix it.

### 3. 7248: the Readings chart's hover

`rockcut-ui/src/pages/batches/fermentation/FermChart.tsx`, `pick`: it compares only the horizontal position, so dots on
one day can't be told apart. QA also found that a tap shows no tooltip on a phone (360 px, touch); find out why.

- **Nearest dot:** compare the distance to each drawn dot, across and up, in screen pixels. A reading with both gravity
  and temperature has two dots; either one picks it. Put the pick in a pure function (`fermReadings.ts` holds the chart's
  others) with Vitest cases.
- **Reach:** keep about the reach it has now (28), so a dot is easy to hit with a finger. Outside it, no tooltip.
- **Two dots in the same place:** pick the same one every time (the later reading), so it doesn't flicker.
- **The tooltip** shows the reading's day and **time**, its gravity in the viewer's unit, its temperature, and its ABV. A
  missing value is left out. Mark which dot is picked, since the vertical line alone can't tell two dots on one day apart.
  Use the theme's colors and check dark mode.
- **Touch:** a tap on or near a dot shows it, a tap on another dot moves it, and a tap elsewhere (on the chart or off it)
  closes it. Scrolling the page with a finger on the chart must still work.
- The tooltip stays inside the chart at 360 px.
- **Playwright**, in `production/d69-readings.spec.ts` or a new `d73-` spec: a batch with three readings on one day at
  different temperatures; hover each dot and see its own values; at 360 px with touch, tap one, tap another, tap away.

If you add a spec file, add its `impact.ts` entry and its COVERAGE row.

### 4. The record

Create `docs/current_work/stepwise_results/d73_turn_times_listed_abv_COMPLETE.md` in the usual layout (status "in
progress", a section per stop, a Runs table). Fill in Stop 0: per task, what you found, the evidence, and the fix. Don't
edit the spec or plan; if something in them is wrong, tell me.

## Checks

- API: the tests you added, then the full `mix test` once, with its seed.
- UI: `pnpm typecheck`, `pnpm lint` (0 errors), `vitest`.
- Playwright: `production/d69-readings.spec.ts`, `production/d66-batch-page.spec.ts`, and any spec you added or changed.
  `pnpm e2e --dry-run` exits 0. No full Playwright run in this stop.

## Report

- per task: held or fixed, with the evidence in a line or two (7110 with its numbers);
- commits (SHA and subject);
- checks and runs, with results;
- anything that looks different to a user, and anything you couldn't settle.

Mark questions with `LEAD:`. Keep it short.
