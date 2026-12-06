# D70 builder brief: Stop 9 fix cycle (local QA gaps 1–15)

2026-12-04 · lead → builder. Matt's decision: **fix all 15.**

The independent local QA report is `~/src/rockcut-d70-qa/d70_local_qa_report.md`, and its log is
`~/src/rockcut-d70-qa/progress.log`. Read both (filter `Authorization` and `Bearer`). Each gap has its
repro there. The same rules as earlier stops apply: branch `d70-qa-gate`, small commits staged by name,
no push, no full-suite runs (filters, smoke, and `--dry-run` only), scratchpad scripts instead of inline
zsh arrays, and no app code.

## Gaps

**Must-fix**
1. **A spec that fails to load passes the run.** A stage's `--list` with a load error (syntax error,
   bad import) exits non-zero and/or writes `errors[]` in its JSON with 0 tests; `e2e.mjs` takes that as
   "skipped, no tests" and the run ends PASS, exit 0. Treat a non-zero `--list` exit or a non-empty
   `errors[]` as "list failed": that lane's projects show "not run" (count them from the whole-suite
   list if the lane's own list has none, so the number isn't 0), the error is printed under Problems,
   the later stages still run, and the run exits 1.

**Should-fix**
3. **Ctrl-C on the documented `pnpm e2e … 2>&1 | tee log` form** loses the summary: `tee` dies with
   the SIGINT and the runner dies on the closed pipe. Write `summary.md` *before* printing it, and don't
   let an `EPIPE` on stdout kill the runner (ignore it after an interrupt). Also change the documented
   watch form to `tee -i` (RUNNING.md, the workflow doc, and anywhere else it's written), so the log gets
   the summary too. Check both forms.
5. **`--changed` ignores uncommitted and untracked changes.** Default `--changed` (no range) should
   select from `develop...HEAD` **plus** the working tree (`git diff --name-only HEAD` and
   `git ls-files --others --exclude-standard`). A named range stays exactly that range. Print which it
   used on the SELECTION line, and update RUNNING.md.
10. **`pnpm e2e <filter> --dry-run` without `--changed` counts dependency projects** (`listAll` lists
    without `--no-deps`): `tests/regression/recipes --dry-run` says 785, a real run is 70. Make the
    dry-run count match what the staged run would run.
12. **A filter that matches no test reports PASS, exit 0.** When a file or grep filter was given and no
    stage after setup has any test, exit 1 with one clear line ("no tests match <filter>"), as plain
    Playwright does. A `--changed` selection that rightly selects nothing (docs only) still exits 0, as
    now.
13. **RUNNING.md's Projects table is out of date beside the runner.** Add `idea-boards`, `timeoff`, and
    `recipes`; fix `chromium`'s "every spec except Replace" (list what it leaves out, or say "the specs no
    other project owns"); and say where each project runs under `pnpm e2e` (stage and lane), keeping
    plain-Playwright `dependencies` as a second note. One source of truth if you can: point at the
    stage list in `e2e.mjs` rather than repeat it.

**Minor**
2. A run-time crash row: put `crashed, exit n` in the row's note, and print the child's exit code on
   the stage's own line, not only under Problems.
4. After Ctrl-C, skip the later stages' `--list` calls (mark them interrupted from the whole-suite list,
   or with the count unknown), so the summary comes straight away.
6. Add `rockcut-ui/scripts/selector-log.mjs` (and any other tooling script under `scripts/` that no entry
   covers) to `NO_TESTS`. Make sure a scan of every tracked path finds none left uncovered.
7. The self-check's bad-glob line names the fault: "matches no file".
8. Run the self-checks on every `pnpm e2e` (they're fast), or change RUNNING.md to say they run only with
   `--changed` and `--dry-run`. Prefer running them every time.
9. Fix the two selector-log rows QA names (`task-board-history.spec.ts:128` and
   `task-board-multi-assignee.spec.ts:464`), and check the other rows marked with the same reasons for
   the same mix-up.
11. `--changed <path>` (a path, not a range) gets the runner's own refusal, not git's "ambiguous
    argument".
14. RUNNING.md's Output paragraph covers the Problems block, every note-column value, the
    `=== E2E WARNING` line, and that SELECTION counts leave out setup.
15. Say in RUNNING.md when to prune `rockcut-ui/e2e-results/`, and add a `--prune <days>` option (or a
    `pnpm e2e:prune` script) that deletes run folders older than that. Never delete the newest run.

## Checks

For each gap, rerun QA's repro (or the nearest filtered one) and show it now behaves as described.
Revert every temporary edit and show `git status`. Then: both type checks, `pnpm lint` (only the 3 known
errors), `selector-log --check`, and a smoke run (`pnpm e2e --grep @smoke`). Add Runs rows for the
runs you make.

## Reply with

Your commits, each gap with its evidence, and `LEAD:` notes. Then stop: the QA agent rechecks next.
