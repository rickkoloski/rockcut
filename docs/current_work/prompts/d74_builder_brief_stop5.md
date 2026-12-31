# D74 builder brief: Stop 5 (part B: known races)

2026-12-29 · lead → builder.

## Read first

- **Spec (approved):** `docs/current_work/specs/d74_qa_gate_flakes_spec.md`: **§3.4** (the races table), §3.6,
  §4 G6, §6.
- **Plan:** `docs/current_work/planning/d74_qa_gate_flakes_plan.md`: "Where things are", "Stops".
- **Record:** `docs/current_work/stepwise_results/d74_qa_gate_flakes_COMPLETE.md`: the Runs table (local runs 1–3
  of 2026-12-28 and the DEV run of 2026-12-29 name the failures below). Add a Stop 5 section.
- **Flake lists:** `rockcut-ui/tests/impact.ts` `KNOWN_FLAKES` (63 entries); PortableMind tasks 5911 and 7268 hold
  the history.

Stop after Stop 5 and report. After it, I run the gates (Stop 6).

## Where and how

The same rules as Stop 1 (`prompts/d74_builder_brief_stop1.md`, "Where and how"), and the Stop 4 additions:
- branch `d74-qa-gate-flakes`;
- small commits staged by name, with the Co-Authored-By line; no push, merge, rebase, or stash;
- I own the servers; no `fly` and no DEV;
- `mix format` on changed files only;
- no token output;
- `pnpm typecheck`.

**Playwright:** each run goes in its own herdr tab, `2>&1 | tee -i <log>`, with a `pwwatch.sh` split. No run starts
between 23:00 and midnight. Use `--no-deps` and named files. For a repeat check, use `--repeat-each` at the
worker count the test failed under (4 locally unless noted), 10 repeats unless the test is slow.

**Fix in the test,** unless the race is in the app. If the fix would change app behavior, stop and ask (`LEAD:`).
Don't weaken a test to make it pass: no longer timeouts without a reason, and no deleted assertions. A wait must
wait for the thing the test needs (a response, a closed menu, a settled list).

## Do

### A. The spec's races (§3.4)

For each: find the cause, fix it, and prove it with the repeat run. If it was in `KNOWN_FLAKES`, take it out.

1. `ingredients/d63-fix-1.spec.ts:70`: Back after a delete, 360 px and 1366 px, all five pages. It failed in local
   runs 1 and 2 (1366 px brand; 360 px ingredient).
2. `production/d48-fix-cycle-4.spec.ts:29` X2: `dragToLane` (`tests/regression/production/schedule.ts:398`).
3. `production/d49-clean-not-sanitized.spec.ts:99` P123: the CIP tank pick. It failed in all three local runs.
4. `d58/sweep.spec.ts:85` and `brewery/task-board-tasks.spec.ts:345` S16: open the target week by URL.
5. `tasks/task-board-follow-ups.spec.ts:153` S123 ("Set a new password"). It fails on DEV, so the local repeat may
   not show it. Fix what the code shows (wait for the save), and say that it's proven on DEV only in Stop 6.
6. `brewery/task-board-phone.spec.ts:615` S74: long-press drag onto Future. Local run 2 failed with "target at
   1151, still scrolling".
7. `ui/d52.spec.ts:195` 4232: Publish week asks first.
8. `ui/schedule.spec.ts:121` S160: Move mode.

### B. Found in this deliverable's runs (add them to the record)

9. `timeoff/dev-fixes.spec.ts:214` D7 ("next year's dates carry the year"). It fails Dec 28 – Jan 3 every year,
   because it expects this week's Scheduler label to carry no year, but this week spans two years ("Dec 28, 2026 –
   Jan 3, 2027"). That's a test bug. Make the test right on every date, including a week that spans the new year;
   prove it with the clock frozen at a few dates (e.g. Dec 27, Dec 29, Jan 2, Jan 5, Jun 15). Don't change the app's
   label rule.
10. `ingredients/d64-scenarios.spec.ts:231` (US-05 gen 4 onto gen 2): `page.goto: net::ERR_ABORTED` at
    `/ingredients/brinks` in local runs 1 and 3. Something navigated away during the `goto`: find what. It might be
    the previous step's redirect, a service-worker reload, or the app's own route change.
11. `ingredients/hops.spec.ts:51` H1 (timed out waiting for the Manufacturer combobox) and
    `ingredients/d64-local-qa.spec.ts:323` gap 25 (timed out on the History dialog's Remove). Both failed in local
    runs 1 and 2. Those runs were slowed by a sleeping Mac and a low battery, and both passed in run 3. Run each at
    `--repeat-each=10 --workers=4`. If they pass, record that and change nothing. If either fails, find the race.

### C. Out of scope

- The DEV failures from Stop 3 (the turn-screen specs: `d66-brew-turn`, `d72-carry-ins`, `d72-finished`,
  `d72-pitch-flow`, `d72-shell`, `d72-lines`, `d72-brew-log`, `d66-readings`). Stop 4 removed their cause, and the
  Stop 6 DEV gates will show whether they're gone. Don't change them now.
- The selector sweep (part D).

### D. `KNOWN_FLAKES` and the record

12. Take out each entry whose race is fixed and proven. For one you can't fix in reasonable time, keep its entry
    and update its `note` with what you learned (spec §3.4's last paragraph). Give the count before and after.
13. COMPLETE doc, **Stop 5** section: per test, give the cause, the fix, the repeat run (workers, repeats, and the
    result), and whether it left `KNOWN_FLAKES`. Add a Runs row for each repeat run.

## Checks

- UI: `pnpm typecheck`, `pnpm lint` (0 errors), `vitest`.
- ExUnit: only if you change the API (then the full `mix test` twice, with seeds).
- Playwright: the repeat runs above. Then one run of every spec file you changed, at 4 workers, in one tab.
  The full local run after it is mine.

## Report

- commits (SHA and subject);
- a table with one row per test: the cause, the fix, the repeat result, and whether it's still in `KNOWN_FLAKES`;
- the `KNOWN_FLAKES` count before and after;
- anything you couldn't fix, and why.

Mark questions with `LEAD:`. Keep it short.
