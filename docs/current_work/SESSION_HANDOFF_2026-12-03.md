# Session handoff, 2026-12-03

## Where things stand

- **Prod:** `v2026.11.25` (D63), unchanged. **DEV:** `develop` `29facb7`, free. Neither was touched this
  session.
- **D70 (QA gate Phase 1) is in progress:** Stops 1–8 of 9 are done; Stop 9 (gates) has started.
  - **Branch:** `d70-qa-gate`, at `e177e76`, pushed, **PR #103**. The working tree is clean, except for the
    handoffs.
  - **Spec:** `docs/current_work/specs/d70_qa_gate_phase1_spec.md`, approved 2026-12-02, with two
    changes Matt made on 2026-12-03.
  - **Plan:** `docs/current_work/planning/d70_qa_gate_phase1_plan.md`.
  - **Record:** `docs/current_work/stepwise_results/d70_qa_gate_COMPLETE.md`, with the Runs table.
  - **Briefs:** `docs/current_work/prompts/d70_builder_brief*.md`.
- **Series:** D70 → D71 (per-worker test users) → D67 → D66 → D69. **Next new ID: D72.**
- **PortableMind:** spec #6896 and plan #6898 are in conv 80. Rick has status updates up to the G2
  rerun (msgs 116211 and 116304), but nothing on Stops 2–4 yet.

## Done in D70

- **Stop 1, the runner `pnpm e2e`** (`rockcut-ui/scripts/e2e.mjs`):
  - Stages replace the `dependencies` chain, so a failure no longer skips later stages.
  - In stage 1, `production` runs in its own lane from the start (1 worker), next to the other stage-1
    projects (3 workers).
  - Each run's results are kept in `rockcut-ui/e2e-results/<ts>/` (gitignored), and every stage gets its
    own `--output`. The summary table is printed and also written to `summary.md`.
  - Plain `npx playwright test` is unchanged.
  - **G2 rerun:** 74.1 min against 70.7 for the old chained run (+4.8 %, inside the 5 % target), 0 not run.
- **Stop 2, recorded test knowledge** (`rockcut-ui/tests/impact.ts`) with `pnpm e2e --changed [range]`
  and `--dry-run`:
  - Entries: 15 areas, 8 couplings (each with its source), the SHARED and NO_TESTS lists,
    `KNOWN_FLAKES` (18 entries), and self-checks.
  - **Matt's decisions (2026-12-03):**
    - A. Split `src/lib`, `components`, and `hooks`. Files used by only one area are listed under that
      area; the rest stays SHARED.
    - B. Record known flakes. The summary marks them, and they still count as failed.
  - **D63–D68 check:** 0 misses. 15 of 23 past ranges still select the full suite (20 before the split).
- **Stop 3, retries:**
  - `retries` is 1 on DEV and 0 locally; `E2E_RETRIES` overrides it.
  - Playwright 1.63.0 behaves as the plan assumed: `afterAll` runs before a retry, and a serial group
    reruns as a group.
  - The builder checked 82 files for tests that depend on an earlier one and found none. Only O2 needed a
    change (`afterEach`).
  - The 11 files that change shared data are listed in `SHARED_STATE`.
- **`pwwatch.sh`** (local, `~/.config/herdr/scripts/`) follows runner mode: stages and stage-1 lanes. The
  backups are `.bak-2026-12-02` and `.bak-2026-12-03`.

## Stops 4 and 5 (done 2026-12-03 evening)

- **Stop 4, waits:** `waitForTimeout` went from 34 to 0, including the long-press holds, which now wait
  for the app's armed-drag signal. The 4 pixel positions are gone.
  - The only app change is two backdrop test ids. No app races were found.
  - `pwa-update` passed 30/30 run three times over, in 2.1 min instead of about 3½.
  - **Full run after Stop 4:** 1,168 passed, 0 failed, 0 flaky, 0 not run, in **72.8 min**. That's 1.3
    min faster than the 74.1 rerun, and +3.0 % against the old chained run's 70.7.
- **Stop 5, batch numbers:** 59 checks across 18 spec files no longer expect a fixed P- or X-number, and
  `seedState()` ignores X-numbers.
  - The builder's collision check shifted every number: the old specs failed 10 tests and the new specs
    failed none, apart from P131's flag total, which is recorded as a "reads" entry in `SHARED_STATE`.
  - **G10 probe** (`production` alone at 4 workers): 214 of 218 passed, with no batch-number or
    seed-schedule failures. Rick's probe had 27 failures. The 4 left are for D71: `tanks` P2 (the tank
    list order), `d48-toolbar` P119 and P121, and `d56-gantt` S16 (Tanks view state on a shared
    persona).
  - Reseeded after the probe, and the temporary probe config is deleted.
- **Stop 6, smoke:** 44 existing tests are tagged `@smoke`, at least one per area. `pnpm e2e --grep @smoke` passed twice, in 1.9 min each. `--changed` adds every smoke test as `file:line`, never twice. A docs-only change still runs nothing, smoke included (the builder asked; it isn't decided).
- **Stop 7, selectors and lint:** `tests/SELECTOR_LOG.md` (from `scripts/selector-log.mjs`; marks are kept across refreshes; `--check` fails on unmarked rows) has 648 items: 144 stand-in, 504 intentional, 0 unmarked. The top component is `App.tsx` (68; one nav-drawer test id would cover 44). `eslint-plugin-playwright` on `tests/**`: `no-wait-for-timeout` error (0 hits), `no-nth-methods` warn (195), `no-raw-locators` warn (428). The other recommended rules are listed for later. The 3 `react-hooks` errors are written up as a D66 carry-in.
- **Stop 8, process wording:** the workflow (§3 local gate, §4 DEV, §6 selectors, and §10), RUNNING.md as one document, the Runs table in the template, and CLAUDE.md (series, D72, the gate order). **Matt reads the workflow diff (`afb8839`) before the final gate.** The builder left five stale workflow points that are outside the spec: the §6 Layout list, `tests/smoke/` "every run", the §4 "green" checkbox against flaky tests, the gate typecheck missing `tsconfig.e2e.json`, and §2's "problem today".
- Rick has updates up to Stop 4 (conv 80, msg 116464). **Stops 5–8 and G10 aren't posted yet.**

## Stop 9 so far (2026-12-03 late)

- `3120558`: the builder fixed workflow points 1–3 (what `tests/smoke/` holds and the `@smoke` tag, DEV
  green means 0 failed and 0 not run, the e2e typecheck). Points 4–5 (§6 Layout list, §2 "problem
  today") are still open.
- `bd03f7b`: the independent local QA brief, `docs/current_work/prompts/d70_local_qa_brief.md` (Q1–Q12;
  log `~/src/rockcut-d70-qa/progress.log`, report `~/src/rockcut-d70-qa/d70_local_qa_report.md`).
  **Not launched yet.** Start it after a fresh reseed, and never across midnight (seed dates go late).
- **Final local full run** (22:27, after a reseed): 1,168 passed, 0 failed, 0 flaky, 0 not run,
  **73.8 min** (+4.4 % against 70.7). Runs row in `c3c17de`.
- **Local gate checks, all green:** vitest 664, both type checks, build, lint (only the 3 known errors;
  428 + 195 Playwright warnings), `selector-log --check` (648, 0 unmarked), and ExUnit 3,310 passed.
  - ExUnit first failed at `production_batch_changes_controller_test.exs:590` (AA1): its Enos batch is
    planned at today − 30 next to setup's fixed 2026-11-02 Galactic batch, so it became P2 from
    2026-12-03. **develop fails this too.** Fixed test-only in `db371db`: the test reads the P-number
    from `Batches.p_numbers/2`. A grep found no other ExUnit test with the same problem.
- **Independent local QA (2026-12-04 00:13, agent `qa70`, tab "D70 local QA"):** first pass FAIL with 15
  gaps (1 must-fix: a spec that fails to load passed the run). Matt chose to fix all 15: brief
  `d70_builder_brief_stop9_fix.md` (`409816f`), fixes `e0303e5`..`2abdcae`. **Recheck (reseeded 00:46):
  PASS WITH GAPS**: G1–G15 all pass, regression Q1/Q2/Q4/Q6/Q8 pass. New GAP 16 minor: `--prune 0`
  can delete a run folder another terminal is still writing. Nit: one selector-log notes cell (G9).
  Report `~/src/rockcut-d70-qa/d70_local_qa_report.md` (§ Recheck); first pass saved as `*-pass1.*`.
- The watch form is now `2>&1 | tee -i <log>` (repo docs and `~/.config/herdr/rockcut-workflow.md`).
- GAP 16 fixed (`cfa43ba`, Matt's call): `--prune` keeps any run folder written in the last 24 hours
  and the newest. The G9 nit carries.
- **DEV gate (DEV claimed 2026-12-04, msg 116773; DEV runs `ee049a1`, scaled to shared-cpu-2x 2 GB):**
  run 1 (1 CPU/512 MB) 6 failed, 83.2 min; run 2 (2 CPU/2 GB) 1 failed, 49.7 min; fix cycle 1 (d52 and
  brands-settings races fixed; d65-fix-3 maker search bug carried to D66 with a retry in the test;
  DEV-load flakes in KNOWN_FLAKES); run 3 (`ee049a1`, Sun 12-06) 1 failed: S73, accepted by Matt as the
  one exception and carried to D71 (`e177e76`). Matt: scale DEV up for gate runs only (workflow §4).
  Timeout report draft: `~/src/rockcut-d70-runs/timeout_report_draft.md`. **Matt said wait before
  posting:** nothing posted since the claim.
- **Done 2026-12-06 (Matt: continue):** timeout report posted (conv 80, msg 117869); task 5911 updated
  (S73, DEV load, d64, the D66 app bug); branch pushed; **PR #103** to develop opened (verdict in it);
  DEV redeployed to develop `29facb7`, back at 1 CPU / 512 MB, reseeded; "DEV: free" posted (msg
  117870). **Next: Matt reviews and merges PR #103** (`--no-ff`); after the merge: `git checkout develop && git pull`
  locally, claim DEV, deploy the new develop HEAD to DEV (no scale-up needed, it's not a gate run), reseed,
  and post DEV free. Then D71 (its Stop 0: the
  `pre-d71-YYYY-MM-DD` tag and a DEV snapshot; S73 carry-in).
- **Merged 2026-12-06 (Matt: merge):** PR #103 → develop as `ee41456` (merge commit); local `develop`
  pulled. DEV claimed (msg 117871), `ee41456` deployed (API v116 machine, health + UI bundle SHA
  checked, 1 CPU / 512 MB), reseeded (20 personas), "DEV: free" posted.
- **D71 Stop 0 (2026-12-06):** tag `pre-d71-2026-12-06` (annotated, on `ee41456`) pushed; DEV snapshot
  `vs_Z7YonnZYMlkiX85GDbK` (5-day retention: take a fresh one right before D71's first DEV deploy). D71 scoping
  in progress in chat (no spec yet): 4 copies per worker; fix the global collisions; S73 fixes 3 + 2.
- **D71 started (2026-12-06):** spec approved and committed (`d8e8e4e`), plan `49fab86`, Stop 1 brief
  `245f461`, on branch `d71-per-worker-users` (not pushed). Posted to conv 80: spec #7365, plan #7366,
  msg 117875 (option B departure explained). Fresh builder (`fc2451b3…`) in the new "build" tab (w1:p8X)
  on Stop 1 (the seed); watcher on seq 2318. The lead runs setup/status (U1) and the roster check (U3).
- **D71 progress (2026-12-06 evening):** Stops 1–3 done (branch not pushed). Stop 2: copies via `authFile`,
  picker tests pick the originals (Matt, A; spec U4 changed). Full local run after Stop 2: 1,166/0/0/0,
  72.5 min. Stop 3: 14 probes of `production` alone at 4 workers (~8.5 min vs 22 at 1); last two at
  `--repeat-each=2` were 434/434. One app fix (Matt OK): `Schedule.load/3` in one transaction (`cb6f741`,
  a 500 when a batch was deleted mid-read). P13 moved to a `production-solo` project in stage 4. Gantt
  travel-rule edge kept as a note (Matt). Run tab "D71 full" (w1:p8Y run, w1:p8Z pwwatch); probe script
  `probes.sh <a> <b> [args]` in the lead's scratchpad. **Next: Stop 4 (S73), brief `ac81e0f`.**
- **2026-12-07:** Stop 4 done (`dc7ee62`): S73 6/6 locally over two reseeds; `touchDrag` aims at layout
  slots and picks the target by where the lifted card already is; `dropSpot` reads DOM order. Found: the
  Mac sleeps on battery between runs (wrap runs in `caffeinate -ims`); Vite reloads every open page when a
  trace lands in `e2e-results/` (not in Vite's default ignore). **Next: Stop 5, brief `6bb0e43`, not yet
  sent to the builder** (Vite ignore, Brewery-board audit, workers off `1`, the index rule, three layouts,
  then U6 twice). Full runs start before 23:00 Denver.
- **Stop 5 code done 2026-12-07 22:33** (`6e8c4de`..`1ca8c43`): Vite ignores `e2e-results/`; Brewery-board
  audit + a Daily-card lock (`workerLock.ts`); S20/S23h/S23i in `brewery-solo` (stage 5, alone);
  `workers: 1` gone from both lanes; `E2E_LAYOUT=a|b|c` (default a for now); the runner refuses any child
  over 4 workers that runs a copying project. **Morning, in the "D71 full" tab, reseed before each:**
  `brewery-board` probe at `--workers=4` until green twice (2nd at `--repeat-each=2`), then one full
  `pnpm e2e` per layout (`E2E_LAYOUT=a|b|c caffeinate -ims pnpm e2e 2>&1 | tee -i …`), then U6 twice with
  the chosen default. pwwatch: stage numbering shifts in layout c; lane lines now on stage 2 too.
- **Brewery-board probes, 2026-12-07 night** (lead's `bbprobe.sh <n> [args]` in the scratchpad; reseed
  first): probe 1 82 failed (`cleanupTasks` deleted every worker's temp tasks; the Daily lock/restore
  cascade); probe 2 33 failed (the Daily card left retired; setup now restores the 4 default Daily items,
  `834387e`); probe 3 **229/1**, 8.2 min (S9g read the shared History's newest entry; fixed `71aec7c`, not
  run yet). Tablet tests take a `BREWERY_DEVICE` lock. **Morning: probe 4 `--repeat-each=2`, then a 5th
  for twice green, then the three layouts, then U6 twice.**
- Earlier list: the DEV gate (**needs Matt's OK**; reseed DEV, never
  across midnight), the timeout report to conv 80, and the PR to develop.

## Next

Stop 9 follows the plan:
- **9:** gates: independent QA, which covers the midnight warning, a crashed stage, and Ctrl-C; then the
  DEV gate at `--workers=2` with G5 and G6 on DEV, and the timeout report to conv 80.

Things to keep an eye on:
- **New flake:** `timeoff` M5 `ECONNRESET` (G2 rerun). It's in `KNOWN_FLAKES`; watch for it again.
- **Color mode:** `position-menu` sets the owner's color mode and can run beside `theme` and
  `task-board-ui`. A full run would show any clash.
- **Lint:** `pnpm lint` has 3 known `react-hooks` errors on develop. They carry to D66 (spec A1).

## Herdr

- **2026-12-06:** only the lead tab is left (w1:t1: lead Claude w1:p1, `api` w1:p2, `ui` w1:p3, the
  local servers). The build, ops, run, QA, and deploy tabs were closed (their Claude instances were out
  of date). Open new tabs as needed: a fresh `builder` for D71, and a new run tab plus watch split for
  each full run.
- The builder pane's input line often shows a dim prompt suggestion such as "Stop 4: read …". That's
  not a prompt.
- The builder hits permission prompts on inline zsh array syntax. The briefs tell it to use scratchpad
  scripts.
