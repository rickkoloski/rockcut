# D67 builder brief: after the QA-fix full run

2026-12-11 · lead → builder.

The lead's full local run on `2de639a`, after restarting both servers and a reseed: **1,218 passed, 3 failed,
0 flaky, 3 skipped** (61.7 min, 01:01, log `/tmp/claude-501/pwlogs/d67_qafix_full_0101.log`, results
`rockcut-ui/e2e-results/20261211-010103/`). Add it to the Runs table. `brewery-board` was 8.5 min after the
restart (10.3 at 15:30 yesterday), which supports your reading that long-running servers caused the
slowdown: record that under your timing table.

## The three failures

1. `production/d48-batch-changes.spec.ts:181` (P83–P84): it expects the old brand-change snackbar
   (`… P3 is now … P3.`); `538b714` changed it to `… P3 is now [brand]: no recipe.`. Update the expectation
   (keep it loose on P-numbers, as the spec already is). Grep every other spec for the old snackbar wording.
2. `production/d67-fixes.spec.ts:194`: `apiRequestContext.get: read ECONNRESET`. Stop 5 had a "socket hang
   up" from the dev API in a cleanup step too. Find what the API was doing then (the test's trace in the
   results folder, the request it made) and whether the connection reset is the dev server (Bandit,
   keep-alive, a slow request) or the test. Report what you find; fix the test if it's the test's.
3. `brewery/task-board-d52.spec.ts:52` (brewer1 › notes hover → Edit with Notes focused): a click timed out
   at 30 s. D67 didn't touch the task boards. Check the trace and whether it's an existing flake
   (`KNOWN_FLAKES`, 5910, 5911, earlier Runs rows). Don't add a `KNOWN_FLAKES` entry without telling me.

Then run all three files with `--repeat-each=3` (their projects' worker counts) and report. Commit any spec
change. Same "Where and how" rules; `pnpm typecheck` for type checks.
