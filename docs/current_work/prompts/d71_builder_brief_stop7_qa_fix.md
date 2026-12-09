# D71 builder brief: Stop 7 local QA fix-up

2026-12-08 · lead → builder (fresh session).

The independent local QA finished **PASS WITH GAPS**. Its report, with a repro for each gap, is
`~/src/rockcut-d71-qa/d71_local_qa_report.md`. Read it first, then the "Worker copies" and "Writing a test
for a copying project" sections of `rockcut-ui/tests/RUNNING.md` and `docs/process/test-credentials-policy.md`.

**Matt's decision (2026-12-08):** the copies **stay visible** in the Gantt pickers ("Assigned to" and
"Assign to…") and the Idea Board people pickers. **No product code changes.** Spec §2.5 already treats the
copies as ordinary users; only the docs are wrong.

Branch `d71-per-worker-users`. Same rules as before: no push, merge, rebase, checkout, switch, stash, or
branch delete; ask the lead for servers or a reseed. Commit each item on its own (`docs: …` / `test: …`).

## Fix

1. **GAP 9 (must-fix).** Correct the credentials policy's rule 1 and RUNNING's "Worker copies": say where
   the copies **don't** appear (roster, View Schedule, Scheduler, the task-board assignee picker, anything
   built from `/api/roster`) **and where they do** (Users & Roles, the Gantt's "Assigned to" and
   "Assign to…", Idea Board people pickers, channel members and notice recipients, the Managers audience,
   time-off reviewers; check the report's list against the code). Add the rule for tests: a test that counts
   or lists people in one of those lists must expect the copies, or run in a solo project. Check
   COVERAGE.md and the spec's §2.5 wording agree; add a dated note to the spec if it's ambiguous, don't
   rewrite it.
2. **GAP 10 (should-fix).** Add a short "Adding a copy / changing the worker count" section to RUNNING:
   `@worker_copy_of` in `seeds/synthetic.ex` and `WORKER_COPY_OF` in `test-env.ts` together, the policy's
   list, reseed (`mix rockcut.synthetic.setup`) and a fresh mint; for the count, also `@worker_count`,
   `isWorkerCopy`'s range, `WorkerCopyKey`, and the runner's fixed lanes of 4. Verify each name in the code.
3. **GAP 5 (should-fix).** Add `--workers=4` (or fewer) to every RUNNING example that runs `production` or
   `brewery-board` with plain `npx playwright test`, with one line saying why (a worker index of 4 or
   more has no copy). Doc only; don't add a config check.
4. **GAP 8 (should-fix).** Add `clearTooltips(page)` after the dialog close before the chart click at
   `gantt-outages.spec.ts:55` and `d48-fix-cycle-1.spec.ts:87`; also the two lower-risk spots the report
   names (`d48-split-select.spec.ts:178`, `flags-cips.spec.ts:68`) if the same pattern applies. Then run
   just those four files: `pnpm e2e` with a filter (or `npx playwright test <files> --workers=4`), with
   `caffeinate -ims` and `2>&1 | tee -i ~/src/rockcut-d71-runs/qa-fix-gap8-<HHMM>.log`. Tell the lead the
   log path **before** you start the run.

## Carry (don't fix)

Minor gaps 1, 3, 4, 6, and 7: list them in the COMPLETE doc's "Found, not fixed" with one line each
(gap 6: just add the missing log citations and minutes to the Runs table, since that's the record itself).

## Record

In `docs/current_work/stepwise_results/d71_per_worker_users_COMPLETE.md`: a "Local QA" section (verdict,
gaps with what was done or carried, Matt's decision above, report path), and a Runs table row for the GAP 8
run. Then lint and `tsc -p tsconfig.e2e.json` (the spec edits), and `node scripts/selector-log.mjs --check`.

Reply with the commits, the run result, and anything you couldn't do.
