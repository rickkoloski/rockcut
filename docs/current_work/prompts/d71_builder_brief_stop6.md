# D71 builder brief — Stop 6 (process wording)

2026-12-08 · lead → builder. You start fresh (cleared); everything you need is in the files below.

## Stop 5, from the lead's side

Accepted. Layouts a 61.9 min (1 failed, the P41–P44 tooltip), b 61.2 (14 failed, 7-browser overload),
c 60.0 (green). c is the default (`9e8f441`). U6 met: two green full runs on `7122faa`, 57.3 and 58.4 min,
0 not run (`278b8ab`). The tooltip sweep is `8e485b5`.

## Read first

- **Spec** `docs/current_work/specs/d71_per_worker_test_users_spec.md`: §2 (decisions, incl. Option B and
  §2.5 notices), §3.1–3.6, §4 U1–U10.
- **Plan** `docs/current_work/planning/d71_per_worker_test_users_plan.md`: "Stop 6".
- **COMPLETE doc** `docs/current_work/stepwise_results/d71_per_worker_users_COMPLETE.md`: what was built and
  the Runs table (the source for any numbers you quote).
- `rockcut-ui/tests/config/test-env.ts` (the copies, `COPYING_PROJECTS`, the helpers),
  `scripts/e2e.mjs` (`stagesFor`, `checkIndexRule`, `DEFAULT_LAYOUT`), `rockcut_api/lib/rockcut_api/seeds/synthetic.ex`
  (`worker_copies/0`).

Same "Where and how" rules as before. **This stop is docs only: no Playwright, no app or test code.**
Never `find /` or `find ~`. **Stop after Stop 6 and report.**

## Do

1. **`rockcut-ui/tests/RUNNING.md`** already has D71 lines (the index rule, the lane table). Audit the whole
   file against what shipped and finish it:
   - one short section on the **worker copies**: the 12 accounts (brewer1, brewer2, breweryMgr × W1–W4,
     `brewer1.w1@rockcut-test.com`, "Jake Brewer W1"), not schedulable, minted by setup with the rest;
     `authFile()` picks the copy from `TEST_PARALLEL_INDEX`; which projects copy (`COPYING_PROJECTS`) and that
     every other project uses the originals; the helpers a test uses for names/initials
     (`personaName`, `personaInitials`, `originalName`, …) and when to use which;
   - **writing a test for a copying project**: the Stop 3/5 rules in a short list (own rows or tags, compare
     with what the page drew, "after every row that was there before", loose P-number labels, the locks in
     `workerLock.ts` and when to take one, `clearTooltips` after a dialog closes over the Gantt, the solo
     projects for whole-list tests);
   - layout c as the default, `E2E_LAYOUT=a|b` for measurement, the 4-worker index rule, and the current
     times (from the Runs table);
   - fix anything stale (stage numbers, worker counts, "workers: 1" wording for these two projects).
2. **`docs/process/test-credentials-policy.md`**: list the copies beside the personas (who they copy, not
   schedulable, local and DEV only, prod refuses them like every synthetic account), and that agents act as
   a copy only through the Playwright harness, never by hand.
3. **`rockcut-ui/tests/COVERAGE.md`**: only if it lists personas or worker counts that D71 changed; otherwise
   leave it and say so.
4. **`docs/process/three_environment_workflow.md`**: only if a gate step changed (the DEV gate's
   `--workers=2` is unchanged from D70 as far as I know: check, and say).
5. Do **not** touch CLAUDE.md (close-out only).
6. Add a "Stop 6" line to the COMPLETE doc listing the files changed.

## Checks

- `pnpm selector-log --check` (unchanged), and that every path, function and env var named in the docs exists
  (grep each one).
- One commit (docs only).

## Report

The commit; per file, a two-line summary of what changed; anything you found stale that you left alone and why.
