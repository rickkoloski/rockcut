# Session handoff: 2026-12-31 (third), D73 Stops 0–6 done, the local gate running overnight

Replaces `SESSION_HANDOFF_2026-12-31b.md`.

## Where things stand

**D73 is built** on branch `d73-turn-times-listed-abv` (from `b7f0f33b`). **Nothing is pushed.** DEV and prod are untouched.

- Spec `specs/d73_turn_times_listed_abv_spec.md`; plan `planning/d73_turn_times_listed_abv_plan.md`; record
  `stepwise_results/d73_turn_times_listed_abv_COMPLETE.md` (stops 0–6 filled in, every run logged).
- Stops 0–6 are done and the lead has reviewed them. **Stop 7, the gate, has started.**

## The local gate (started 23:02 on 2026-12-31)

Matt approved it for overnight. A script runs it in the herdr tab **`d73-local-gate`** and doesn't need an agent:

1. Before midnight: `mix test` twice, typecheck, build, lint, Vitest, and the selector log check.
2. After 00:03: a DB backup, the sample data reload, then one full `pnpm e2e`, about 75 minutes. Expected end: about 01:30.

- **Results:** `/tmp/claude-501/pwlogs/d73-gate-summary.log` has one line per step with its exit code. It ends with `GATE FINISHED`,
  or `STOPPED:` and the reason. Each step's log is `d73-gate-<step>.log` in the same folder; the suite's is `d73-gate-pw.log`.
- **Don't edit or commit anything in the repo while the full suite runs.** It would stop the run from being recorded as passed, and a
  hot reload can break it.

## Next steps

1. **Read the summary,** then add the gate's runs to the record: Runs (with both `mix test` seeds) and Narrow runs (this is a full
   run, so look for misses).
2. **If something failed:** rerun those tests alone once, and look for the cause. Matt was told that no app code changes overnight. Bring
   him the finding. Two to know about:
   - `d69-batch-page.spec.ts:442` failed once in Stop 2, cause not found. If it fails again, treat it as a real bug.
   - A Gantt spec that drags to the bottom edge may be task 7348 (below).
3. **Independent local QA** by a fresh agent (360 px, tablet portrait, slow network, two people on one record), with two panes and a
   `qawatch.sh` split. Reload the sample data first if it's a later day. By hand, since no browser test covers them: the recipe editor is
   unchanged when the tolerance changes, and "Not set" on Cellar Pale #47. The sample batches are listed in the record, Stop 6.
4. **Ask Matt about DEV** once the gate, local QA, and any fix run are green. Not before.

## Matt's decisions this session

- **A finished entered-later turn** reads "Brewed Tue 12/29 · entered Thu 12/31".
- **Splitting a batch** copies a recorded ABV to both parts, and each can then change on its own.
- **The ABV box** sits under the FG box on the desktop.
- **A line only some turns use** can't be removed from the whole batch; the screen says so.
- **Undo of a removal** leaves a step checked off if another line's check is what finished it.
- **The Production chart's drag bug (7348)** is fixed in D76, not D73. D73 only made the window taller in three test files.
- **Stops 5 and 6** ran named test files only, since the gate's full run covers them.

## Open items

- **Narrow-runs trial** (D73, D75, D76): give Matt a summary when D73 ends. So far there has been one real narrow run (434 tests, 36
  minutes, against 75 for the full suite). Its 4 failures came from a slow machine, which Matt agreed isn't a mark against narrow
  runs. The `area-brew-day` rule is too wide; tighten it after the trial.
- **For Matt at the DEV pass:** tap a few dots on the fermentation chart on the Samsung tablet (7248).
- **Tasks:** 7347 (new, low) and 7348 (new, D76) are open. Close 7110, 7111, and 7248 when D73 merges, and take 7248 off CLAUDE.md's
  backlog line.
- **Offered to Matt, no answer:** a darker orange for the ABV flag (about 3.8:1 now).

## Local setup

- API on :4002 (`MIX_ENV=dev mix phx.server`) and UI on :5174, in the lead tab's right panes. All of D73's migrations are in.
- DB backups from before each change are in `/tmp/claude-501/`.
- The builder is idle. `/clear` it before its next brief.
- Tabs: lead, build, brew review (Matt's brew history project; leave it), and d73-local-gate.
- Waiting on the builder: `watch_agent.sh` fires early when it pauses for a test run. Also wait until no `playwright test`, `mix test`,
  or `e2e.mjs` process is left.
