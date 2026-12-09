# D71 independent local QA brief (Stop 7, step 2)

2026-12-08 · lead → QA agent (fresh session).

You are an **independent QA agent**. You didn't build D71, so check it as a newcomer would.

D71 gives the Playwright suite hidden per-worker copies of three test users (brewer1, brewer2, breweryMgr ×
W1–W4), so `production` and `brewery-board` can run at 4 workers. **Your scope:** the copies in the seed and
in the app, the test helper that picks a copy, the runner's worker rules and layouts, the recorded timings,
the one product change, and the docs.

## Read first

- **Spec:** `docs/current_work/specs/d71_per_worker_test_users_spec.md`, all of it. It's what D71 promised.
  U4 was changed on 2026-12-06 (the note is in the U table).
- **The docs a newcomer would read:** `rockcut-ui/tests/RUNNING.md` ("Worker copies (D71)", "Writing a test
  for a copying project (D71)", "Projects", "`pnpm e2e`"), `docs/process/test-credentials-policy.md`, and
  `rockcut-ui/tests/COVERAGE.md`.
- **The record:** `docs/current_work/stepwise_results/d71_per_worker_users_COMPLETE.md` (Runs table,
  Stop 3/5 audit tables, layout decision, "Found, not fixed").
- **Run logs:** `~/src/rockcut-d71-runs/` (the lead's full runs, `tee`'d).

Branch `d71-per-worker-users` is checked out in `~/src/rockcut`. **Don't switch branches.** The API (:4002)
and UI (:5174) are up; the lead owns them. Ask the lead (in your reply, then stop) for a reseed or a restart.
The local DB was seeded before the 20:30 gate run, so it holds that run's leftovers; reseed requests are fine.

## Rules

- **Read-only on the repo,** except temporary local edits a scenario needs (scratch specs, a one-line
  tweak). Never commit; revert each edit, and show `git status` clean (apart from the untracked
  `SESSION_HANDOFF_*.md` files, which aren't yours) after it.
- No push, branch, checkout, or stash.
- Never print a synthetic token. Filter `Authorization` and `Bearer` from any output you read, and don't
  read `.playwright-auth` files (use them only through Playwright `storageState`, or mint with
  `mix rockcut.synthetic.token <persona>` into a shell variable you never echo).
- **Destructive actions** (revoke, delete, deactivate) only through the API, by exact id, on your own
  `[TEST-TEMP]` rows that you created and read back. Never through a locator that could match more than
  one row. Never deactivate, edit or delete a copy or an original persona.
- No disk-wide `find` (`find /`, `find ~`). Look only in known folders (`~/src/rockcut`,
  `~/src/rockcut-d71-qa`, `~/src/rockcut-d71-runs`).
- **Test runs:** filtered runs (a few tests, one file, `-g`), smoke, and `--dry-run` only. No full suite and
  no whole-project runs. Only one Playwright run at a time. Prefix any run longer than a minute with
  `caffeinate -ims`. Use `2>&1 | tee -i <log>` for logs, never `> log`. Keep your logs in
  `~/src/rockcut-d71-qa/`.
- Put long commands in a script in `~/src/rockcut-d71-qa/`, not inline zsh arrays (the Bash tool runs
  zsh).

## Progress log (the lead watches it live)

Append lines to `~/src/rockcut-d71-qa/progress.log`:
- `[n/N] Qk START <title>` before each scenario;
- `[n/N] Qk PASS|FAIL|PARTIAL <one-line note>` after it;
- `GAP <k> <must-fix|should-fix|minor> Qk <summary>` for each gap, as you find it;
- `DONE <verdict>` at the very end.

## Scenarios (N = 10)

- **Q1, the copies in the seed (U1):** run `RockcutApi.Release.synthetic_status()` locally (read-only; find
  how in `release.ex` and `mix rockcut.synthetic`). Check against spec §3.1:
  - exactly 12 copies, named and emailed as the spec says, all active and not schedulable;
  - each copy is in its original's departments with its original's role;
  - no `[SEED]` tasks (or other seeded rows) belong to or are assigned to a copy;
  - no owner or device copies.
  Then query the DB (read-only SQL against the dev SQLite file) to confirm what `synthetic_status`
  reports.
- **Q2, invisible in the schedule (U3):** as **owner**, open View Schedule and the Scheduler for this week
  and next (a browser through Playwright with the owner's `storageState`, or the API the pages call).
  No copy appears in the roster, the grid, the open-shift pickers, or the employee order. Note any other
  people list where a copy shows (Users & Roles, channel members, task-board settings), and say whether the
  spec allows it.
- **Q3, the assignee picker (U4):** as **breweryMgr**, open the Brewery task board, the task dialog's
  assignee picker, and a Boards card's people picker. No copy appears. Do the same on the Production
  Gantt wherever a person is chosen.
- **Q4, a copying test gets its copy (U8):** write a scratch spec in a `production` file pattern (see
  `COPYING_PROJECTS` in `tests/config/test-env.ts`) with 4+ tests that each use `authFile('brewer1')` and
  record the signed-in user from `/api/me` (email only). Run it with `--project production --workers 4`.
  Check that each worker gets its own copy (W1–W4 by `TEST_PARALLEL_INDEX`) without naming it, and that
  `brewer2`, `breweryMgr` and `owner` behave as RUNNING.md says. Delete the scratch spec.
- **Q5, everything else uses the originals (U9):** the same idea in a `chromium` spec, in a single-worker
  lane (`production-solo` or `brewery-solo`), and in `brewery-board` at 1 worker: `authFile('brewer1')`
  gives the **original** brewer1 where RUNNING.md says it should. Delete the scratch specs.
- **Q6, the guard rails:** the runner refuses a child with more than 4 workers that runs a copying project
  (`checkIndexRule`). Try `pnpm e2e --project production --workers 5` (and the other spellings RUNNING.md
  allows) with a filter, and a direct `npx playwright test` if RUNNING.md says that's guarded too. Check
  the message is clear and nothing runs. Also check that an index of 4 or more in `authFile` throws the
  message `test-env.ts` promises.
- **Q7, layouts and the numbers (U5, U6):** `pnpm e2e --dry-run` shows layout c by default (stage 1
  `production` alone at 4, then the rest), and `E2E_LAYOUT=a` / `b` show their shapes. An unknown
  `E2E_LAYOUT` value fails clearly. Then check the Runs table and the "U6 met" claim against the logs in
  `~/src/rockcut-d71-runs/`: times, pass/fail/flaky/not-run counts, SHAs, and the final local gate
  (`gate-local-20261208-2030.log`: 1166/0/0/3/0, 57.6 min). Report every number that doesn't match.
- **Q8, the product change:** `Schedule.load/3` reads in a `Repo.transaction` (`cb6f741`, the
  concurrent-delete 500). Read the diff. Is there an ExUnit test for it, and does it pass
  (`mix test <that file>` in `rockcut_api`)? Does anything else in `Schedule` read outside the
  transaction in a way that could give the same 500? Report what you find; don't change product code.
- **Q9, the small changes:** the seed restores the 4 default Brewery Daily items (`834387e`): check the
  seed code and the current DB. Vite ignores `**/e2e-results/**` (`6e8c4de`): check the config. The
  tooltip sweep (`8e485b5`): `clearTooltips(page)` is called after every dialog that closes over the
  Gantt in `tests/regression/production/schedule.ts`; list any such dialog close that doesn't call it.
- **Q10, the docs as a newcomer:** using only RUNNING.md, the credentials policy and COVERAGE.md, could
  you:
  - write a new `production` test as brewer1 and know it gets a copy;
  - write a test that must see the real brewer1 (and know where it goes: a solo project);
  - add a test that counts people, and know copies won't show;
  - run `production` at 4 workers, and know what the runner refuses;
  - choose or measure a layout;
  - add a copy for a new persona, if the docs say how?

  Report every place that's wrong, unclear, out of date, or contradicts another doc, the spec, or the
  code. Every command and path a doc names must exist and work.

## Gaps

Report each gap as: **path → expected → observed → repro**, with a severity:
- **must-fix:** D71 doesn't do what the spec promised, a copy shows up where a person would see it and the
  spec says it shouldn't, or a doc is wrong in a way that misleads;
- **should-fix:** it works, but it's confusing or fragile;
- **minor.**

## Report

Write `~/src/rockcut-d71-qa/d71_local_qa_report.md`:
- the scenario table (Q1–Q10, verdict, evidence);
- the gaps;
- every temporary edit and scratch spec, and how it was reverted or deleted;
- every `[TEST-TEMP]` row you created, and whether it's still there;
- `git status` at the end.

Then append `DONE <PASS | PASS WITH GAPS | FAIL>` to the log, and reply with the verdict and the gap list.
