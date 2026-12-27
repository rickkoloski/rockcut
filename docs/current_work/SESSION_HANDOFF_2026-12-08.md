# Session handoff, 2026-12-08

Replaces `SESSION_HANDOFF_2026-12-03.md` (D70 and D71 Stops 1–4 history is there and in the D71 record).

## Where things stand

- **Prod:** `v2026.11.25` (D63), unchanged. **DEV:** `develop` (D70, `ee41456`), free; not touched by D71 yet.
- **D71 (per-worker test users): Stops 1–6 done; Stop 7 (gates) has started.**
  - **Branch:** `d71-per-worker-users`, local only, **not pushed** (push needs Matt's OK; the PR comes at the
    DEV gate). Head `dcd2268` (Stop 6). Working tree clean except the untracked handoffs.
  - **Spec:** `docs/current_work/specs/d71_per_worker_test_users_spec.md` (approved `d8e8e4e`; U4 changed
    `71e440b`; transaction-fix note `f21e3e2`).
  - **Plan:** `docs/current_work/planning/d71_per_worker_test_users_plan.md` (Stop 7 = gates).
  - **Record:** `docs/current_work/stepwise_results/d71_per_worker_users_COMPLETE.md` (Runs table, Stop 3/5
    audit tables, layout decision, "Found, not fixed": Gantt 27 px travel rule).
  - **Briefs:** `docs/current_work/prompts/d71_builder_brief*.md` (Stop 1 … `_stop6.md`).
- **Series:** D71 → D67 → D66 → D69. **Next new ID: D72.**

## Late 2026-12-08 update (Stop 7 steps 2–3)

- **Local QA: PASS WITH GAPS** (`~/src/rockcut-d71-qa/d71_local_qa_report.md`). Matt: copies **stay visible** in
  the Gantt and Idea Board pickers (docs fixed, no product change). Builder fixed GAPs 9, 10, 5, and 8
  (`b0f2425`..`4b5299f`); minors 1, 3, 4, 6, and 7 are in the COMPLETE doc. The QA agent `qa` is idle in tab "D71 QA".
- **DEV gate started:** snapshot `vs_mbKwZZ3KAOkS2GzNVnx`; DEV **claimed** in conv 80 (msg 120956, still held);
  branch pushed; **PR #104**; DEV on `4b5299f` (API + UI v122); reseeded (U2 met: 12 copies).
- **DEV run 1** (`~/src/rockcut-d71-runs/dev-gate-20261208-2224.log`, 2 workers, 2x/2 GB): 1165 passed,
  **1 failed**, 1 flaky (S123, known DEV load), 2 skipped, 0 not run, 54.8 min. Failed: **S138**
  (`task-board-follow-ups.spec.ts:499`, owner on `/tasks/all`): the board kept Today + 14 days instead of
  the 7-day Monday settings, on both attempts. **Passes alone 3 of 3** (`dev-s138-alone-*b.log`), so another
  test collides with it: probably another owner test on the All board in `brewery-board` resetting the owner's
  board settings (owner has no copies). Candidates: `task-board-departments`, `brewery/task-board-hide-shifts`,
  `task-board-tablets`. **Box-only finding → fix cycle 1** (builder: find the collider, lock or move to
  `brewery-solo`, record in the Runs table with both runs).
- A mis-filtered rerun (no `--no-deps`) ran 69 `production` tests on DEV before I stopped it: reseed before the next run.
- DEV API **scaled back down** for the night. Next: fix → redeploy → scale up → reseed → full DEV run → S73 5/5
  (U7) → one 4-worker `production` measurement → scale down, DEV free, §2.5 line to Rick, PR verdict.

## 2026-12-09 01:30 update: DEV gate PASSED

- Fix cycle 1 (S138: slow range fetch on DEV, not a collision) in `a53f726`..`1afd373`; `d44f635` fixes the S123
  `KNOWN_FLAKES` line it moved. DEV on `d44f635` (UI v124).
- **DEV run 3** (`dev-gate3-20261209-0015.log`): 1167 / 0 / 0 flaky / 2 skipped / 0 not run, 55.4 min (U10). S73 5/5
  retries off (`dev-s73x5-*.log`, U7). A1 measurement `production` at 4 on DEV (`dev-prod4w-20261209-0112.log`):
  207 / 4 failed / 6 flaky, 15.6 min: DEV stays at 2 workers. Verdict posted on PR #104.
- DEV API scaled back to 1x / 512 MB. **Still to do:** builder adds these runs (and the 00:03 self-check refusal) to
  the COMPLETE doc's Runs table; conv 80 "DEV free" + the §2.5 line to Rick; merge PR #104 to `develop` (`--no-ff`),
  redeploy `develop` to DEV; CLAUDE.md "Next deliverable" lines (D71 done, next D67); COMPLETE doc close-out.

## 2026-12-09 ~02:00: D71 COMPLETE

- Close-out docs `ac0d690`, `6c6a33d`, `bb125a7` (COMPLETE doc, RUNNING `--workers=2` on DEV, CLAUDE.md + D70/D71 rows).
- **PR #104 merged** to `develop` (`c89ad64`); local checkout is now on `develop`. `develop` redeployed to DEV at 1x / 512 MB;
  conv 80 "DEV free" + the §2.5 line to Rick posted.
- **Next: D67 planned need** (scoping first; memory `scope-before-spec`). Next new ID D72. The builder's dim input text
  ("Read d67_builder_brief_stop0.md") is a suggestion; there is no D67 brief yet.

## What D71 shipped (short)

- 12 non-schedulable copies (brewer1, brewer2, breweryMgr × W1–W4, e.g. `brewer1.w1@rockcut-test.com`,
  "Jake Brewer W1"); no owner or device copies; Option B (no app flag; copies get channel notices — **Rick
  still needs the §2.5 line**). `authFile()` picks the copy from `TEST_PARALLEL_INDEX` for
  `COPYING_PROJECTS` (`production`, `brewery-board`); everything else uses the originals.
- `production` and `brewery-board` run at 4 workers; the runner refuses a child with >4 workers that runs a
  copying project (`checkIndexRule`). Solo projects: `production-solo` (P13), `brewery-solo` (S20, S23h, S23i).
- **Default layout c** (`9e8f441`): stage 1 `production` alone at 4, then the rest. Measured 2026-12-08:
  a 61.9 min (1 failed), b 61.2 (14 failed, 7-browser overload), c 60.0 (green). `E2E_LAYOUT=a|b` for
  measurement only.
- **U6 met:** two green full runs on `7122faa`, 57.3 and 58.4 min, 0 not run (before D71: 72.5).
  `ingredients` (23 min) is now the longest stage.
- One product change: `Schedule.load/3` reads in a `Repo.transaction` (`cb6f741`; the concurrent-delete 500).
- Seed restores the 4 default Brewery Daily items (`834387e`); Vite ignores `**/e2e-results/**` (`6e8c4de`).
- Tooltip sweep (`8e485b5`): `clearTooltips(page)` in `production/schedule.ts` after a dialog closes over
  the Gantt (a foreign bar's interactive tooltip covered Close: P41–P44 in layout a).

## Stop 7 (gates), in order

1. **Final local gate: DONE, green (`bb7f97a`):** e2e 1166/0/0/3/0 in 57.6 min; vitest 664; tsc both clean; build OK; lint 3 known errors; selector-log clean; ExUnit 3320 passed twice. Originally: full `pnpm e2e` started **20:30 on 2026-12-08**, on `dcd2268` after a
   reseed, in the "D71 full" tab. Log: `~/src/rockcut-d71-runs/gate-local-20261208-2030.log` (path also in
   `~/src/rockcut-d71-runs/current`). **After it ends** (not alongside — CPU): vitest, `tsc -b` and
   `tsc -p tsconfig.e2e.json`, `pnpm build`, lint (3 known `react-hooks` errors only),
   `node scripts/selector-log.mjs --check` (there's no pnpm script), ExUnit twice (last count 3,319).
   Record everything in the Runs table (the builder adds rows).
2. **Independent local QA:** fresh agent in its own tab with a qawatch split (memory: QA runs get two panes):
   the copies (U1–U4, U8, U9), the layouts/U6 numbers, and a single-worker lane behaving as before.
3. **DEV gate (Matt's OK for each outward step):** **fresh DEV snapshot first** (the Stop 0 one,
   `vs_Z7YonnZYMlkiX85GDbK`, has expired by now); claim DEV in conv 80; push the branch + PR; deploy; scale
   `rockcut-api-dev` up (shared-cpu-2x / 2 GB); reseed (`seed_synthetic()`; U2: 12 copies on DEV);
   `E2E_TARGET=dev pnpm e2e --workers=2` (U10); S73 5 of 5 (U7; run by title `-g "S73:"`); **one** 4-worker
   `production` run on DEV as a measurement only (A1, goes in the Runs table, doesn't decide the gate).
   Then scale down to 1x / 512 MB, post DEV free, and the **§2.5 line to Rick** (copies receive channel
   notices, a departure from #6722).
4. Close-out: CLAUDE.md "Next deliverable" lines, COMPLETE doc, merge per workflow.

## Herdr and how runs go

- Tabs: lead w1:p1 (+ `api` w1:p2, `ui` w1:p3 local servers); **builder** w1:p8X (cleared before Stop 6;
  idle after Stop 6); **"D71 full"** run pane w1:p8Y + pwwatch w1:p8Z.
- Start a run: write the log path to `~/src/rockcut-d71-runs/current`, then
  `herdr pane send-text w1:p8Y "clear; caffeinate -ims <script> 2>&1 | tee -i $L\n"` and
  `pwwatch.sh $L` in w1:p8Z. Lead scripts live in the old session's scratchpad (may be gone): `u6.sh` is just
  `mix rockcut.synthetic.setup` (in `rockcut_api`), then `pnpm e2e` (in `rockcut-ui`). Recreate if needed.
- Rules: reseed before every full run; full runs start before 23:00 Denver; `caffeinate -ims` always (the Mac
  sleeps on battery); never two Playwright runs at once; `tee -i`, never `> log`; filter Bearer/Authorization
  from anything printed; builder never pushes/merges/checks out.
- **Clear-or-continue:** clear the builder at each stop boundary unless its context is small (memory
  `clear-builder-per-stop`). The builder's dim input-line text ("push the branch", "Read … and start Stop 6")
  is a suggestion, not Matt.
- Builder gotcha: `herdr agent prompt` sometimes doesn't print a `completion_seq`; get it from
  `herdr agent list` (`state_change_seq`) and pass it to `watch_agent.sh builder <seq>`.
