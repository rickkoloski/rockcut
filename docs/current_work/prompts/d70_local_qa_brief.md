# D70 independent local QA brief (Stop 9, step 2)

2026-12-03 · lead → QA agent (fresh session).

You are an **independent QA agent**. You didn't build D70, so check it as a newcomer would.

**Your scope is the test tooling, not the app:**
- the runner `pnpm e2e` (`rockcut-ui/scripts/e2e.mjs` and `e2e-select.mjs`);
- the recorded test knowledge (`rockcut-ui/tests/impact.ts`);
- the selector log (`rockcut-ui/scripts/selector-log.mjs` and `tests/SELECTOR_LOG.md`);
- the lint rules;
- the docs that tell people how to use them.

## Read first

- **Spec:** `docs/current_work/specs/d70_qa_gate_phase1_spec.md`, all of it. It's what D70 promised.
- **The docs a newcomer would read:** `rockcut-ui/tests/RUNNING.md`, and
  `docs/process/three_environment_workflow.md` §3, §4, and §6.
- **The record:** `docs/current_work/stepwise_results/d70_qa_gate_COMPLETE.md` (Runs table,
  deviations).

Branch `d70-qa-gate` is checked out in `~/src/rockcut`. **Don't switch branches.** The API (:4002) and
UI (:5174) are up; the lead owns them. Ask the lead for a reseed or a restart.

## Rules

- **Read-only on the repo,** except temporary local edits a scenario needs. Never commit any edit;
  revert each one, and show `git status` clean after it.
- No push, branch, or stash.
- Never print a synthetic token. Filter `Authorization` and `Bearer` from any output you read, and don't
  read `.playwright-auth` files.
- **Destructive actions** (revoke, delete, deactivate) only by exact id, on your own `[TEST-TEMP]` rows.
- No disk-wide `find`. Look only in known folders.
- **Test runs:** filtered runs, smoke, and `--dry-run` only. No full or project-sized runs. The lead ran
  the final full run.
- Put long commands in a script in your scratchpad, not inline zsh arrays.

## Progress log (the lead watches it live)

Append lines to `~/src/rockcut-d70-qa/progress.log`:
- `[n/N] Qk START <title>` before each scenario;
- `[n/N] Qk PASS|FAIL|PARTIAL <one-line note>` after it;
- `GAP <k> <must-fix|should-fix|minor> Qk <summary>` for each gap, as you find it;
- `DONE <verdict>` at the very end.

## Scenarios (N = 12)

- **Q1, G1 at small scale:** temporarily make one `production` test fail. Run a filter that picks a few
  tests in every stage. Check:
  - stages 2–4 still run, with 0 not run;
  - the summary lists the failure with file:line;
  - the exit code is 1.
- **Q2, counts:** for your Q1 filter, the runner's totals equal `npx playwright test --list --no-deps`
  for the same filter, plus setup. Then check a smoke run's totals against `--list --grep @smoke
  --no-deps`.
- **Q3, a crashed stage:** make one stage's child fail to start, for example a temporary syntax error
  in one `ingredients` spec. Check:
  - that stage's projects show as "not run", with the exit code;
  - the later stages still run;
  - the overall exit code is 1.
- **Q4, Ctrl-C:** start a filtered run, and send SIGINT during stage 1. Check:
  - the summary still prints;
  - the interrupted tests count as "not run";
  - `pgrep -fl "playwright test"` finds nothing left afterwards.
- **Q5, the midnight warning:** the runner warns when an unfiltered run starts at 23:00 Denver time or
  later.
  - Test it for real if it's past 23:00: start an unfiltered `pnpm e2e`, confirm the warning line, and
  Ctrl-C it in stage 0 or 1.
  - Otherwise use a temporary local edit of the hour threshold (reverted afterwards).
  - Also check that a filtered run doesn't warn.
- **Q6, retries (G5, local version):** with `E2E_RETRIES=1`, use a scratch spec, deleted afterwards,
  with one test that fails once and passes on retry, and one that fails twice. Check that the first
  counts as flaky and the second as failed. Then check that a plain local run has no retries.
- **Q7, the watch split (G7):** run `~/.config/herdr/scripts/pwwatch.sh <log>` on one of your `tee`'d
  logs that has a stage-1 lane. Check that it shows each stage and lane, counts failures across stages,
  and stops only at the final RESULT line. **Don't edit the script.**
- **Q8, G12:** `--changed --dry-run` with a made-up change to a production page (reverted afterwards).
  Check that it selects `production` and `brewery-board` (D49), plus smoke, and prints each entry with
  its why and source.
- **Q9, G13:** check that each of these selects the full suite and says why:
  - a change in a shared `src/lib` file;
  - a path no entry covers (expect "no entry: add one").

  Also check that a lib file listed under one area doesn't send the change to the full suite.
- **Q10, G14 and the self-checks:** remove one `impact.ts` entry temporarily, and show what selection
  would miss. Then put it back. Also break each self-check once (a glob that matches nothing, and a
  known-flake line that doesn't point at a test), and confirm a clear message and exit 2. Revert, and
  `cmp` against the committed file.
- **Q11, selector log and lint (G8):**
  - `selector-log.mjs --check` exits 0, and a refresh changes nothing;
  - a scratch spec with `waitForTimeout` fails `pnpm lint`;
  - `.nth()` and a raw `locator()` only warn.

  Delete the scratch spec. Also spot-check 15 random log rows: does each mark fit the code it points at?
- **Q12, the docs as a newcomer:** using only RUNNING.md and the workflow doc, could you:
  - run the suite;
  - run a fix loop with `--changed`;
  - add an `impact.ts` entry after a miss;
  - add a known flake;
  - refresh the selector log;
  - read a summary?

  Report every place that's wrong, unclear, out of date, or contradicts another doc or the code. Every
  command and path a doc names must exist and work.

## Gaps

Report each gap as: **path → expected → observed → repro**, with a severity:
- **must-fix:** D70 doesn't do what the spec promised, or a doc is wrong in a way that misleads;
- **should-fix:** it works, but it's confusing or fragile;
- **minor.**

## Report

Write `~/src/rockcut-d70-qa/d70_local_qa_report.md`:
- the scenario table (Q1–Q12, verdict, evidence);
- the gaps;
- every temporary edit, and how it was reverted;
- `git status` at the end.

Then append `DONE <PASS | PASS WITH GAPS | FAIL>` to the log, and reply with the verdict and the gap
list.
