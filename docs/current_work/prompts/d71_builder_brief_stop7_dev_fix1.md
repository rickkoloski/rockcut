# D71 builder brief: Stop 7 DEV fix cycle 1 (S138)

2026-12-08, late · lead → builder (continue; your context is small).

## What failed

DEV run 1 on `4b5299f` (`~/src/rockcut-d71-runs/dev-gate-20261208-2224.log`, `E2E_TARGET=dev pnpm e2e --workers=2`):
1165 passed, **1 failed**, 1 flaky (S123, known DEV load), 0 not run.

- **S138** `tests/regression/tasks/task-board-follow-ups.spec.ts:499` (as owner, `brewery-board`): after
  `pickSetting(... 'board-span', 7)` and `'board-first-day', 'monday'`, `day-2026-12-07` never appears. The board
  stays on Today (Tue 12/8) + 14 days. Same on the retry. Artifacts:
  `rockcut-ui/e2e-results/20261208-222432/stage-3a/*05ab9*` (error-context.md, trace.zip).
- **Alone on DEV it passes 3 of 3** (`dev-s138-alone-*b.log`, `--no-deps --workers=1 --repeat-each=3`). It passed
  in every local full run.

The lead's guess: another test signed in as **owner** (owner has no worker copies) changes or resets the owner's
board settings for the All departments board while S138 runs (`resetBoardSettingsAroundEach`, or a test that sets
first day or span itself). Candidates on `/tasks/all` as owner: `task-board-departments.spec.ts`,
`brewery/task-board-hide-shifts.spec.ts`, `task-board-tablets.spec.ts`, and others in `task-board-follow-ups.spec.ts`
itself (S136, S137, S140). Confirm from the trace (the settings PUTs and what the board loaded) and the code; don't
take the guess as given.

## Fix

The workflow's box-only rule: fix it on this branch, with a test (or a run) that would have caught it.
- Prefer the smallest fix that makes the collision impossible, not less likely: for example, the existing shared
  lock pattern (`SHARED_STATE 'lock'`, `lockBeforeAll`, or what RUNNING says for per-person settings) around every
  test that writes the owner's All-board settings, or moving those tests to `brewery-solo`. Say which and why.
- Update `KNOWN_FLAKES` / `SHARED_STATE` in `tests/impact.ts` and RUNNING if the rule is new, so the next test
  that writes owner settings knows.
- No product code changes.

## Prove it (locally; no full or whole-project run tonight: it's past 23:00)

- Run S138 together with the colliding file(s) at `--workers=4`, `--repeat-each` enough to show the collision
  **before** your fix (revert-and-rerun) and none after. Use `npx playwright test <files> --project=brewery-board
  --no-deps --workers=4 ...` (**`--no-deps`**, or it runs `production` too). If it won't reproduce locally,
  say so and explain why the fix still closes it.
- Each run: `caffeinate -ims`, `2>&1 | tee -i ~/src/rockcut-d71-runs/dev-fix1-<what>-<HHMM>.log`. Write the log path
  to `~/src/rockcut-d71-runs/current` before you start, so the lead can watch it.
- Then `tsc -p tsconfig.e2e.json`, lint (3 known errors only), and `node scripts/selector-log.mjs --check`.

## Record

COMPLETE doc: Runs table rows for DEV run 1, the 3-of-3 solo run, the mis-filtered stopped rerun (69 passed, 149
not run, stopped by the lead: no `--no-deps`), and your proof runs; a "DEV fix cycle 1" section (cause, fix,
evidence). Commit (`test: …` / `docs: …`). Same git rules: no push, merge, rebase, checkout, switch, or stash.

Reply with the cause, the fix, the commits, and the proof runs.
