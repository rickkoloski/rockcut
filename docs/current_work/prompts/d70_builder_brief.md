# D70 builder brief — Stop 1 (the runner)

2026-12-02 · lead → builder.

## Read first

- **Spec (approved):** `docs/current_work/specs/d70_qa_gate_phase1_spec.md`: §1, §2, §3.1, §3.11, §4
  (G1–G3, G7), §7. Skim the rest so you know where D70 goes; **this brief covers Stop 1 only**.
- **Plan:** `docs/current_work/planning/d70_qa_gate_phase1_plan.md`: "Ground rules", "Where things are",
  and "Stop 1".
- **Today's harness:** `rockcut-ui/playwright.config.ts` (projects, `dependencies`, the comments that
  say why), `rockcut-ui/tests/RUNNING.md`.

D70 changes the test harness only. **No product code changes in this stop.**

Stop after Stop 1 and report. Stop 2 (recorded test knowledge) comes as its own brief.

## Where and how

- Work in `~/src/rockcut` on branch **`d70-qa-gate`**. It's checked out. Don't switch branches.
- **Commits:** small (`feat: D70 …` / `test: D70 …` / `docs: D70 …`), paths staged by name. Don't push,
  merge, rebase, or stash. End each message with:
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`
- **Servers:** the lead owns them (API :4002, UI :5174); both are up. Ask if you need a restart or a
  reseed.
- **Data:** tests never edit or delete seeded reference rows.
- Never print a synthetic token. When reading Playwright output or JSON, filter `Authorization` and
  `Bearer`. Don't read `.playwright-auth` files from a script.
- Don't edit anything outside the repo. `~/.config/herdr/scripts/pwwatch.sh` is the lead's; tell me
  the exact marker and header lines your runner prints, and I'll update it.
- **No full-suite runs from you.** I run the full suite (G2) in its own tab. Your checks use filters.

## Do

1. **`rockcut-ui/scripts/e2e.mjs`** (plain Node ESM, no new dependencies) and
   `"e2e": "node scripts/e2e.mjs"` in `rockcut-ui/package.json`.
   - **Stages** exactly as in spec §3.1, defined at the top of the script, one comment per stage
     naming the `dependencies` it replaces and why (D37, D49, D64, D68, D58). Stage 0 runs
     `--project=setup`. Every later stage runs its projects with `--no-deps`. `pwa-update` only when
     `PWA_UPDATE=1`.
   - **One `npx playwright test` child per stage,** with `--reporter=line,json` and
     `PLAYWRIGHT_JSON_OUTPUT_NAME=test-results/e2e-<ts>/stage-<n>.json`. Stream its stdout and stderr
     straight through (the line reporter's format must reach the terminal and a `tee`'d log
     unchanged). Before each stage print one header line:
     `=== E2E stage <n>/<N>: <projects> ===`.
   - **Pass-through:** anything the runner doesn't own (`--workers`, `--grep`, `--grep-invert`, file or
     folder filters, `--repeat-each`) goes to every stage. `E2E_TARGET` and `PWA_UPDATE` pass through
     the environment. Reserve `--changed` and `--dry-run` for Stop 2 (accept and reject them for now
     with "Stop 2").
   - **Empty stages:** before each stage, `--list` with the same filters. If a stage has no tests, skip
     it and show it as skipped; don't let "No tests found" fail the run.
   - **Counts per project** from the JSON: passed, failed, flaky, skipped. **Not run** = the stage's
     `--list` count minus the tests with results. Check against Playwright's own JSON fields; don't
     guess how it marks flaky (a test that failed, then passed on retry, must count as flaky, not
     passed).
   - **Summary:** after the last stage print `=== E2E SUMMARY ===` on its own line, then a table (stage,
     project, passed, failed, flaky, skipped, not run, minutes), totals, the wall clock, and every failed
     and flaky test as `file:line  title`. Write the same text to
     `test-results/e2e-<ts>/summary.md`. Exit 1 if anything failed or didn't run, else 0.
   - **Midnight warning:** at the start, if the time in `America/Denver` is 23:00 or later and no file
     or grep filter was given, print one warning line (5911: date-dependent tests) and carry on.
   - **A child crash** (the stage process exits with no JSON, for example a config error) is reported as
     that stage's projects "not run" with the exit code, and the runner continues to the next stage.
2. **`.gitignore`:** `rockcut-ui/test-results/e2e-*` (check what's already ignored under
   `test-results/` first).
3. **`playwright.config.ts`:** comments only. Keep every `dependencies` entry, so
   `npx playwright test` behaves exactly as before. Add one line to each project's comment pointing at
   the runner's stage list.
4. **`docs/current_work/stepwise_results/d70_qa_gate_COMPLETE.md`:** start it from
   `docs/templates/stepwise_result_template.md`, with a **Runs** table (when, where, SHA, workers,
   projects, passed, failed, flaky, not run, minutes, reruns, misses, notes). Add a row for each of your
   checks below. Leave the other sections as stubs.

## Checks (use filters, not full runs)

- **G1, a failure doesn't skip later stages.** Temporarily make one `production` test fail (a local
  edit, **never committed**). Run the runner with a filter that picks a few tests in every stage (for
  example `--grep` on specific titles, or file filters, one or two quick specs per project). Show: stages
  2–4 ran, the summary lists the failure with file:line, **0 not run**, exit code 1. Revert the edit and
  show `git status` clean for that file.
- **Counts:** for the same filter, the runner's total equals the sum of `npx playwright test --list`
  for those projects. Show both numbers.
- **Empty stage:** a filter that matches nothing in stage 3 shows stage 3 as skipped, and the run still
  exits 0 when the rest pass.
- **G3:** `npx playwright test --list` gives the same count before and after your config edit (show
  both). Run one dependent project the old way with a filter, for example
  `npx playwright test --project=brewery-board <one spec>`, and show it still runs `production` first.
- **Flaky:** prove a retried-then-passed test counts as flaky: a scratch spec (never committed) that
  fails on its first attempt and passes on retry (use `testInfo.retry`), run through the runner with
  `--retries=1` passed through. Delete the scratch spec after.
- `pnpm lint` shows only the 3 known `react-hooks` errors (spec A1). `npx tsc --noEmit -p tsconfig.app.json`
  is clean.

## Done when

- The checks above pass, each recorded in the Runs table.
- **Reply with:** your commits; the exact header and summary lines the runner prints (for
  `pwwatch.sh`); each check with its evidence (commands, counts, exit codes); and `LEAD:` notes for
  anything open, anything in the plan that didn't fit, or anything that suggests staging will be
  slower than today's chained run.

Then **I** update `pwwatch.sh` and run G2 (one full `pnpm e2e` at 4 workers, watched) and G7 in their
own tab.
