# D74 builder brief: Stop 6 fixes (four races from the local gate)

2026-12-29 · lead → builder.

## Why

The lead's full local run (Stop 6, G10) on a fresh reseed: **1,430 passed, 4 failed, 0 flaky, 64.1 min** at
`2dca2fdc` (`e2e-results/20261229-174423/`, log `rockcut-ui/e2e-results/d74-s6-local.log`). All four passed when
rerun alone at 4 workers (4/4, 20.6 s, `e2e-results/d74-s6-local-rerun4.log`), so they're races under full-run
load. G10 needs 0 failures.

## Read first

- This brief, then the Stop 5 brief's "Where and how" (`prompts/d74_builder_brief_stop5.md`): the same rules apply
  (branch `d74-qa-gate-flakes`, small commits staged by name with the Co-Authored-By line, no push / merge / rebase
  / stash, I own the servers, no `fly` and no DEV, `mix format` on changed files only, no token output,
  `pnpm typecheck`; each Playwright run in its own herdr tab with `2>&1 | tee -i <log>` and a `pwwatch.sh` split;
  no run starts 23:00–midnight).
- **Fix in the test unless the race is in the app.** If the fix would change app behavior, stop and ask (`LEAD:`).
  Don't weaken a test: no longer timeouts without a reason, no deleted assertions; a wait waits for the thing the
  test needs.
- The record: `docs/current_work/stepwise_results/d74_qa_gate_flakes_COMPLETE.md` (Stop 5 section, Runs table).

## The four

Each has a trace and `error-context.md` under `e2e-results/20261229-174423/stage-N/…`.

1. `production/d69-yeast.spec.ts:122` PITCH (stage 1): 90 s timeout clicking `ferm-pitch-none` in
   `ferm-pitch-dialog`, because the strain select's menu (`ferm-pitch-strain-option-*`, `MuiMenu`) was still open
   and took the pointer. Find why the menu stayed open (the option pick didn't land, or a re-render reopened it)
   and wait for the closed menu / the picked value.
2. `production/d69-yeast.spec.ts:166` PLUG DUMPS AND HARVESTS (stage 1): `harvest-dialog` still visible 5 s after
   the step at line 200. Find what the dialog waits on (the save response, a refetch) and wait for that.
3. `recipes/carry-ins.spec.ts:122` breweryMgr e (stage 6): expected `/brewery/settings`, got `/` after the
   navigation at line ~128. Something sent the page Home: find out whether it's the test (a navigation racing a
   redirect) or the app (a route guard deciding before the user or the departments have loaded). **If it's the
   app, stop and report with `LEAD:` before changing it.**
4. `ingredients/d64-local-qa.spec.ts:323` gap 25 (stage 4): 30 s test timeout. This is its **third** full-run
   failure (local runs 1 and 2 on 2026-12-28, now this one; flaky on DEV in Stop 3), though 10/10 + 10/10
   repeats passed in Stop 5. Stop 5's "no change" no longer holds: read the trace for the step that hung and fix
   the race.

5. **Added after the brief (Matt, 2026-12-29): narrow the `brewer1` lock.** Stop 5 changed
   `task-board-tasks.spec.ts:32` to `resetBoardSettingsAroundEach([], ['brewer1'])`. The original `brewer1` is
   shared by every worker, so all 13 tests in that file now take one shared lock and run one at a time: the file
   went from 143 s (run 3) to 303 s in this run, which is most of brewery-board's +2.0 min. Take the original's
   lock and reset only in the test(s) that change the original `brewer1`'s settings (S7, the View → My tasks that
   leaked into d58 S15), for example with a second `describe` that passes `['brewer1']`, and keep the rest of the
   file on the plain `resetBoardSettingsAroundEach()`. The leak must stay fixed: prove it by running
   `task-board-tasks.spec.ts` and `d58/sweep.spec.ts` (S15) together at 4 workers, `--repeat-each=5`. Give the
   file's time before and after. If S7 isn't the only test touching the original's settings, list which ones are.

**Reproduce first.** For each, try `--repeat-each=10 --workers=4` alone; if that stays green, run it under load
(for example together with the rest of its spec file or its stage's project at 4 workers) until it fails or you
can name the cause from the trace. Prove each fix with the repeat run that showed it (or 20 repeats if none did).

## Checks

- UI: `pnpm typecheck`, `pnpm lint` (0 errors), `vitest`.
- ExUnit: only if you change the API (then the full `mix test` twice, with seeds). Note: I'm running `mix test`
  twice right now (tab "D74 S6 mix test"); don't run ExUnit until I say it's done.
- Playwright: the repeat runs, then one run of each changed spec file at 4 workers, in one tab. The full local
  rerun is mine.

## Record

COMPLETE doc: a **Stop 6 fixes** subsection under Stop 6 (cause, fix, repeat run per test) and a Runs row for each
run, including my full run above (2026-12-29 17:44, local, `2dca2fdc`, 4 workers, 1,430 / 4 / 0 / 3 skipped,
64.1 min, the four failures) and the 4/4 rerun.

## Report

Commits (SHA and subject); a table per test (cause, fix, repeat result); anything you couldn't fix and why.
Mark questions with `LEAD:`. Keep it short.
