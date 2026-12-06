# D70: QA gate, Phase 1 — Spec

**Status:** APPROVED (Matt, 2026-12-02). Scoping was done in conv 80 with Rick on 2026-12-02; A1–A4
answered the same day (§9).
**Sources:** the agreed decisions, PortableMind file **#6722** (conv 80 msg 115794), and the selector-sweep
answer (msg 115796). Where they differ, they win over the plan **#6262**, the recommendations **#6719**,
and the pre-flight **#6434**. Step numbers (1.1, 2.5, …) are #6262's.
**Series:** D68 recipes (merged to `develop`) → **D70** → D71 hidden per-worker test users → D67 → D66 →
D69. Next new ID: **D72**.
**Branch:** `d70-qa-gate`, from `develop` @ `29facb7`.
**Concept:** 03_deployment (with D30, the test harness).
**Builder:** Matt's builder, through the usual flow. Rick's lane reviews only when Matt asks in conv 80.

## 1. Why

The QA gate takes about **6 hours** from the last code commit to "ready for deploy". The hours don't go
to slow tests. They go to repeating the full suite and to rerunning what a failure skipped:
- **A failure skips everything after it.** The one-at-a-time projects are chained by `dependencies`
  (`production` → `brewery-board` → `ingredients` → `recipes`, `d58`). D68's final local run: 786
  passed, 1 failed, **381 not run**. D68 on DEV: 553 passed, 2 failed, **614 not run**, with load
  timeouts and no clean run. D63 on DEV: 537 not run.
- **The full suite reruns after every fix loop.** D60–D65 had 5–10 rounds each. A full local run on
  Matt's Mac (4 workers) is about 71 minutes.
- **DEV flakes are rerun by hand.** `retries` is 0, so a load timeout on DEV's 1 shared CPU means a
  "rested rerun" round.
- **Some tests are fragile by construction:** 34 fixed waits (`waitForTimeout`), 4 hard-coded pixel
  positions, and hundreds of CSS, text, and `.nth()` selectors standing in for a `data-testid`.

D70 removes the skips, cuts the number of full runs, absorbs DEV load flakes visibly, and stops the
fragile patterns from growing. It changes **no product behavior**. The only app changes are
`data-testid` attributes where a fixed test needs one.

## 2. Decisions (Rick and Matt, 2026-12-02)

1. **D70 now**, before D67. It covers 1.1, 1.4, 1.6, 2.5, and 3.1, the wording for 0.2, 1.3, and 1.7,
   and the test-smell work in decision 3.
2. **Full suite once per stage (1.3).** Fix loops run the affected tests plus smoke. The full suite runs
   at the final local gate and once per DEV deploy. A change to shared code (shared `src/lib` files
   (area files are listed under their areas in `impact.ts`), components, auth, routing, migrations, or
   the seed) still gets the full suite. Overnight full runs come later. *Changed 2026-12-03 (Matt): `src/lib`
   was shared as a whole; a file only one area's code imports is now that area's, found by an import
   scan and kept as data in `impact.ts`, with a self-check (D70 Stop 2 follow-up). The same rule splits
   components and hooks.*
   **Matt's proviso:** watch for flakes and for **any test that may not be deterministic**: one that
   passes and fails on the same code, or depends on order, timing, the clock or the date, shared state,
   or data left by other tests. Each one is listed in the run's record and **fixed or filed (5911), not
   just rerun**.
3. **One retry on DEV only (1.4)**, after checking the specs that restore shared state in `afterAll`.
   Every flaky test is listed in the verdict and fixed or filed (5911).
   **Test smells (Matt, with Rick's clarification and msg 115796):**
   - **Fine:** selectors by role and label; drag positions measured from an element found by
     `data-testid` (its bounding box).
   - **Smells:** fixed waits; hard-coded pixel positions or positions counted from the page; CSS, text,
     or `.nth()`/`.first()`/`.last()` selectors that stand in for a missing `data-testid`.
   - **In D70:** fix all 34 fixed waits and the 4 pixel cases; comment or replace the drag-helper pauses
     (each kept only if it imitates a real gesture the app needs, with a one-line reason); write the
     **full log** of stand-in selectors.
   - **Later:** a flaky test's selectors first; any spec a deliverable touches for another reason gets
     its logged selectors fixed in that change; a dedicated sweep after D66 for the rest.
   - **Stop new ones:** `eslint-plugin-playwright` rules, warnings first, errors once the log is clear.
   - **Exception:** a smell that becomes too flaky to be of value and holds up the deliverable in
     progress: pause, fix only that flake, log it in the Runs table, and continue. Don't widen it.
4. **D70's DEV gate runs at `--workers=2`** as a free measurement. DEV is scaled up for the run window
   only if timeouts persist with retries on. A **timeout report** goes to conv 80 afterwards (§3.10).
5. **D71** (hidden per-worker test users) comes right after D70, not in it.
6. **Runs table** in every COMPLETE doc, starting with D70. D68's isn't reconstructed.
7. **The D44 gate-order wording** that "waits on Rick" (CLAUDE.md) is folded into D70's workflow-doc edit,
   so the doc changes once.
8. **Recorded test knowledge (Matt, 2026-12-02, A2).** What we learn about how the suite and the app
   interact (couplings, side effects, and non-deterministic tests) is written down once, in a file the
   runner uses. It isn't re-derived by judgment on every run. It replaces #6262's area map (1.2).
   See §3.12.

## 3. Scope

Each item lands as its own commit and leaves `npx playwright test` green, so the work can stop after any
of them.

### 3.1 The runner that keeps going (1.1)

A script, `rockcut-ui/scripts/e2e.mjs`, run as `pnpm e2e`. It runs the projects in stages, each stage one
`npx playwright test --no-deps` invocation, so a failure in one stage never stops the next.

| Stage | Projects | Why this order (today's `dependencies`) |
|---|---|---|
| 0 | `setup` | Mints tokens once; every later stage reuses the auth files. |
| 1 | `chromium`, `production`, `idea-boards`, `owners`, `timeoff` | All depend only on `setup` today and already run side by side. |
| 2 | `brewery-board`, `board-replace` | After `production` (D49) and after `chromium` (D37). |
| 3 | `ingredients` | After `brewery-board` (D64). |
| 4 | `recipes`, `d58` | After `ingredients` (D68, D58). |
| (5) | `pwa-update` | Only with `PWA_UPDATE=1`, as today. |

Requirements:
- **Same guarantees:** no project runs beside one it is kept apart from today. The stage list lives in the
  script with a comment per stage, and the config's comments point to it.
- **`npx playwright test` still works exactly as before**, `dependencies` included.
- **Arguments pass through:** `E2E_TARGET`, `--workers`, `--grep` (for smoke), and a file or folder
  filter. A stage with nothing to run is skipped and shown as such.
- **One summary table at the end:** stage, project, passed, failed, flaky, skipped, not run, minutes,
  plus totals and the wall clock. Below it, every failed and flaky test (file:line, title). The run's
  JSON results are kept (`test-results/e2e-<timestamp>/`, gitignored) for the Runs table and the
  timeout report.
- **Exit code** non-zero if any test failed or did not run.
- **Watchable:** the output goes to stdout in the line reporter's format, so `2>&1 | tee -i log` (`-i`: Ctrl-C leaves `tee` to log the summary) and a status
  split keep working. Each stage prints a header, and the end prints an unmistakable summary marker.
  `pwwatch.sh` (local only, `~/.config/herdr/`) is updated to read across stages and to stop on that
  marker instead of on the first stage's summary.
- **Midnight warning (Matt, A3):** a full run started after 23:00 Denver time prints a warning that it
  may cross midnight (5911: date-dependent tests). It warns only; it doesn't refuse.
- **Wall clock no worse than today:** a green full run through the runner takes no more than about 5 %
  longer than D68's baseline on the same machine (70.7 min at 4 workers). If staging costs more than
  that, the plan says why and proposes a fix before going further.

### 3.2 A `@smoke` tag (1.6)

- About 40–60 tests tagged `@smoke` (Playwright's `tag` option), at least one happy path per area:
  sign-in and roles (`tests/smoke/`), Scheduler, time off, Taproom beer board, tablet pairing and a
  staff-code action, Brewery task board, production Gantt, ingredients (a lot and a count), the recipe
  editor and the Brew Log (D68), messaging, Idea Boards, Owners, and the non-PWA part of the update
  prompt.
- `pnpm e2e --grep @smoke` takes **6 minutes or less** locally, green, and passes on DEV.
- Smoke tests are existing tests, tagged, not new copies.

### 3.3 One retry on DEV (1.4)

- `retries: 1` when `E2E_TARGET=dev`, 0 locally.
- **First, the `afterAll` check:** list every spec that changes shared state and restores it only in
  `afterAll` (known: the `recipes` specs put back the IBU equation, Ale's knockout, and the `[SEED]`
  brands' targets; `ingredients`' `d63-stop-3` changes Brewery settings; `owners` O2 moves `office1`).
  For each, either make the restore per test (`afterEach`, or a `try/finally` in the test), or turn
  retries off for that file with a one-line reason. The plan lists each spec and the choice.
- The runner's summary and the DEV verdict list **every flaky test**. Each one is fixed in D70 if it is a
  test smell (decision 3's exception), or filed under 5911.

### 3.4 Fixed waits, pixel positions, and drag-helper pauses (decision 3)

- **All 34 `waitForTimeout` calls** (19 files; the plan lists each with file:line) are replaced with a
  web-first assertion, `expect.poll`, `waitForResponse`, or `page.clock`. That includes the
  `pwa-update` waits: if the service worker can't be driven by `page.clock`, poll for the real signal
  (the bar, `<html data-build>`), not a sleep.
- **The 4 hard-coded pixel positions** (`regression/settingsMenu.ts:44`, `regression/ui/theme.spec.ts:148`,
  `regression/brewery/task-board-d52.spec.ts:70`, `regression/brewery/task-board-phone.spec.ts:343`)
  are replaced with a position on a found element, or an action that doesn't need one (for example
  `Escape`, or a click on a named backdrop).
- **Drag-helper pauses** (`dragBy`, `followToLane` in `regression/production/schedule.ts`, the helpers in
  `regression/production/device.ts`, long-press holds): each is logged. It stays only if it imitates a
  real gesture the app needs (for example the long-press threshold), with a one-line comment saying
  why; otherwise it's replaced.
- After D70, `grep -rn waitForTimeout rockcut-ui/tests` finds nothing, and the lint rule (§3.8) is
  clean for these patterns.

### 3.5 `page.clock` for long waits (3.1)

- The 7 s snackbar waits (`production/d56-gantt.spec.ts:102`, `production/d49-undo-retry.spec.ts:70`) and
  the `devices/stray_401.spec.ts` T1/T2 waits use `page.clock`. Nine spec files already use it.
- `followToLane` (`schedule.ts:284`, 40 ms × up to 200 steps) waits for the lane to change instead of a
  fixed step delay, or its delay is justified under §3.4.
- Expected saving: 1–2 minutes per full run.

### 3.6 No literal batch numbers (2.5)

- P- and X-numbers are numbered across all batches, so a batch made by another test shifts them. The
  assertions that expect a literal number (the probe's list in #6262 Part E: `batches.spec.ts` P21, P32,
  P36–P39, P60; `d48-batch-changes` P65, P70, P72, P83; `d48-fix-cycle-1/2/4/5`; `d47-qa-fixes` N7; and
  any the plan's own grep finds) read the expected number from the API for that batch, or derive it
  from the test's own batches.
- `seedState()` (`schedule.ts:100`) ignores X-numbers the same way it already ignores P-numbers.
- **Check:** a probe run of `production` alone at 4 workers, with a temporary untracked config that
  only removes its `workers: 1` and `dependencies` (as Rick's probe did; deleted afterwards), shows no
  literal-number or seed-guard failures. Other collisions there (tank order, view state) are D71's or
  later, and are only listed.

### 3.7 The stand-in selector log (decision 3)

- A checked-in log, `rockcut-ui/tests/SELECTOR_LOG.md`: every CSS, text, or `.nth()`/`.first()`/`.last()`
  selector that stands in for a `data-testid`, with file:line, the selector, the `data-testid` it
  needs and the component that would carry it, and a mark: **stand-in**, or **intentional, because…**
  (for example picking the newest snackbar).
- Counts at the top, by kind and by project, so the later sweep can be sized.
- D70 fixes only what decision 3's exception requires. Every later fix strikes its line in the log.
- RUNNING.md says how the log is used (flaky first, touched specs in the same change, a sweep after D66).

### 3.8 Lint rules that stop new smells

- `eslint-plugin-playwright` added as a dev dependency, applied to `tests/**` only.
- Rules as **warnings**: no fixed waits, no `.nth()`/`.first()`/`.last()`, no raw `locator()` calls. The
  rule names are checked against the plugin's current docs (likely `no-wait-for-timeout`,
  `no-nth-methods`, `no-raw-locators`).
- After §3.4 the fixed-wait rule has no hits, so it becomes an **error** in D70. The other two stay
  warnings until the log is clear.
- `pnpm lint` reports no new errors. Today it fails on `develop` with 3 pre-existing
  `react-hooks/set-state-in-effect` errors: `BatchFormDialog.tsx:45`, `BatchLogEntryDialog.tsx:32`, and
  `BrewTurnDialog.tsx:28`. **D70 logs and leaves them (Matt, A1):** they go into D70's COMPLETE doc as
  a D66 carry-in, since D66 rebuilds those dialogs.

### 3.9 Process wording (0.2, 1.3, 1.7, decisions 2–3 and 7)

Edits, in one pass each:
- **`docs/process/three_environment_workflow.md`:**
  - §3 Local gate: fix loops run `pnpm e2e --changed` (the recorded test knowledge's selection plus
    smoke), and a miss at a later run adds an entry (§3.12); the **final** local gate runs the full
    suite once through `pnpm e2e`; the shared-code list that always gets the full suite; ExUnit once
    per loop and **twice only at the final gate** (1.7).
  - §3: the D44 gate order (local gate → independent local QA: 360 px, slow network, two people on one
    record → DEV Playwright + a shorter DEV QA).
  - §4 step 5: the full suite once per DEV deploy through `pnpm e2e`, one retry on DEV; after a DEV fix,
    `pnpm e2e --changed` unless it touched shared code.
  - §4 step 7, the verdict: duration, workers, not-run count, and **every flaky and possibly
    non-deterministic test**, each fixed or filed (5911).
  - §6: the selector rules point to `SELECTOR_LOG.md` and the lint rules; a test smell that holds up a
    deliverable gets only that flake fixed and logged.
- **`rockcut-ui/tests/RUNNING.md`:** `pnpm e2e` first, the stage table, smoke, DEV retries, and the
  "rerun with `--no-deps`" notes updated.
- **`docs/templates/stepwise_result_template.md`:** a **Runs** table: when, where, SHA, workers,
  projects, passed, failed, flaky, not run, minutes, reruns, and a "non-deterministic" note column.
- **`CLAUDE.md`:** the gate-order line no longer "waits on Rick"; the next ID; the series order.

### 3.10 D70's DEV gate and the timeout report (decision 4)

- D70's DEV gate runs `pnpm e2e` with `E2E_TARGET=dev --workers=2` and retries on.
- Afterwards a **timeout report** goes to conv 80. For each timeout:
  - the test (file:line, scenario ID) and **what it was checking**;
  - project and worker count;
  - where it timed out: the step or assertion, and the request it was waiting on, with its duration;
  - whether it passed on retry or alone;
  - a **hypothesis with evidence**: **load** (parallel requests against DEV), **machine limits** (1
    shared CPU, 512 MB, one DB connection), or a **code hotspot** (slow query, N+1, heavy endpoint or
    render).
- Evidence: the retained trace (network timing), `fly logs -a rockcut-api-dev` for the same window, and
  the request timed with the test run alone. A summary says whether timeouts cluster in `chromium` or
  the single-worker groups. **Hotspots are flagged for Rick and Matt as possible product issues.**

### 3.11 Runs table from D70 on (decision 6)

D70's COMPLETE doc has the Runs table, filled from the runner's summaries: every full or partial gate
run, local and DEV. It includes a **misses** column (§3.12).

### 3.12 Recorded test knowledge (decision 8)

**The problem:** what we know about how tests and the app interact is scattered: the
`playwright.config.ts` comments (D37, D46, D49, D58, D64, D68), RUNNING.md's projects table, task 5911,
handoffs, and agent memory. The runner can't use it, and a fresh builder sees only what it happens to
read, so each fix loop re-derives it.

**The file:** `rockcut-ui/tests/impact.ts`, checked in and read by the runner. Each entry has:
- **what changes:** source paths, or a kind of shared data (Brewery settings, board tasks, P- and
  X-numbers, per-account board settings, tank order, …);
- **what it affects:** the projects, folders, or specs to run;
- **why:** one line (for example "production steps are Brewery board tasks");
- **where it was learned:** a deliverable, a run, or a task (for example "D49", "D68 DEV run 2",
  "5911").

**How the runner uses it:**
- `pnpm e2e --changed <git range>` runs the specs the entries select, plus `@smoke`, and prints which
  entries it applied and why.
- **Fail-safe:** a changed path no entry covers, or any shared code (§2 decision 2's list), selects the
  full suite. A gap in the file costs time, never coverage.

**How it learns:**
- **A miss is a discovery.** When the final full run or the DEV run fails a spec the fix loop didn't
  select, the builder adds or fixes the entry that would have selected it, on the same branch, before
  the gate passes. The Runs table's **misses** column records it.
- **Every possibly non-deterministic test** found under decision 2 gets an entry, or a 5911 line, saying
  what it depends on (order, the clock or date, shared data, data left by other tests).
- A deliverable that adds a coupling (D67: recipes ↔ production) adds its entry in the same PR.

**Starting content:** every coupling in the config comments and RUNNING.md, plus the D49, D64, and D68
couplings, each with its reason and source. The config's comments then point to the file instead of
repeating it.

**Known flakes:** `KNOWN_FLAKES` in `impact.ts` records each test that has failed and passed on the
same code: the spec (`file:line` or its title), what it depends on (timing, touch drag, DEV load, shared
data, the clock or date, or order), its source (deliverable, run, or 5911), and a short note. In the
runner's summary a failed or flaky test that matches one ends with `known flake: <depends on>`; it
still counts as failed and the exit code doesn't change. In the D63–D68 check, a failed spec that's
recorded there counts as "recorded (flake)", not a miss; one that's neither selected nor recorded is
still a miss. *Changed 2026-12-03 (Matt): added (D70 Stop 2 follow-up).*

**Check:** for D63, D64, D65, and D68, the file's selection from each deliverable's diff includes every
spec that failed during that deliverable's gates (from their COMPLETE and QA records). A miss is fixed
in the file before the file is used.

**Not in D70:** deriving entries from code coverage. Most of our couplings are shared data, which
coverage can't see; coverage could add code-side entries later.

## 4. Scenarios

D70's "personas" are the people and agents who run the gate. Each scenario names who, the entry point,
the mode, and the state.

| # | Who, entry, mode, state | Expected |
|---|---|---|
| G1 | The lead, `pnpm e2e` locally, full run, one `production` test made to fail on purpose (temporary, never committed) | Stages 2–4 still run. The summary shows the failure, **0 not run**, every project's counts and minutes, and the exit code is non-zero. |
| G2 | The lead, `pnpm e2e` locally, full run, green | The total equals `npx playwright test --list`'s count. The wall clock is within about 5 % of 70.7 min. |
| G3 | The lead, `npx playwright test`, unchanged habit | Behaves as before D70, dependencies and all. |
| G4 | The builder, `pnpm e2e --grep @smoke`, local | 40–60 tests, 6 min or less, green. |
| G5 | The lead, `E2E_TARGET=dev pnpm e2e --workers=2`, after a fresh reseed | A test that fails once and passes on retry is shown as **flaky** in the summary, not as passed. A test that fails twice is failed. Nothing is "not run". |
| G6 | The lead, DEV, a spec from the `afterAll` list fails mid-test | Its retry starts from restored state (or the file has retries off with a reason). |
| G7 | The lead, Matt's tee'd herdr tab with the `pwwatch.sh` split | The split shows progress across all stages and stops only at the final summary. |
| G8 | The builder, writes a new test with `waitForTimeout` | `pnpm lint` fails on it (error). With `.nth()` or a raw `locator()`, it warns. |
| G9 | The builder, a fix loop that touches one area's page | The workflow doc tells them to run that area's specs plus smoke; a change to `src/lib` tells them to run the full suite. |
| G10 | The lead, the `production` probe at 4 workers | No literal batch-number or seed-guard failures. |
| G11 | Rick or Matt, conv 80, after D70's DEV gate | The timeout report, in the §3.10 format, with hotspots flagged. |
| G12 | The builder, `pnpm e2e --changed develop...HEAD`, a change to a production page | Runs `production`, `brewery-board` (D49), and smoke, and prints the entries it applied and why. |
| G13 | The builder, `--changed` on a diff touching a path no entry covers, or `src/lib` | Runs the full suite and says why. |
| G14 | The lead, the final full run fails a spec the fix loop didn't select | The builder adds the entry, the Runs table shows the miss, and a rerun of `--changed` now selects it. |

## 5. Success measures

| Measure | Before (D68) | After D70 |
|---|---|---|
| "Not run" in any gate run | 381 local, 614 DEV | **0** |
| Full local runs per deliverable | about 5 or more | 2 or fewer, plus 1 per DEV deploy |
| `waitForTimeout` in tests | 34 | 0 |
| Hard-coded pixel positions | 4 | 0 |
| Smoke run | none | 6 min or less |
| DEV "rested rerun" rounds | 1–3 per gate | 0 (retries, listed as flaky) |
| Full local run time | 70.7 min | about the same (Phase 2 and D71 shorten it) |
| Couplings the runner can use | 0 (in comments only) | all known, each with a reason and a source |
| Misses (a final or DEV run catching what a loop didn't select) | not tracked | recorded per run; each one adds an entry |

## 6. Out of scope

- **Scaling DEV (1.5)** unless D70's timeout report shows it's needed; that's a separate decision.
- **Hidden per-worker test users (2.1):** D71.
- **Splitting the one-at-a-time groups (2.2–2.4).**
- **Fixing the selector log** beyond decision 3's exception.
- **Folding fix-cycle spec files (3.2):** after D66. **The "new tests go into the feature spec" rule
  (3.3).** **The fast SQLite reset (3.5):** dropped.
- **Overnight or CI runs.**
- **D68's Runs table:** not reconstructed, and no note added to D68's record (Matt, A4).
- **The 3 `react-hooks` lint errors in the batch dialogs:** logged, carried to D66 (Matt, A1).

## 7. Risks

- **Staging costs time.** Stage 2 waits for the slowest project in stage 1 instead of for its own
  dependency. G2 measures it; the 5 % limit stops the work if it's worse.
- **A retry hides a real bug.** Mitigated by the flaky list in every summary and verdict, and the
  fix-or-file rule.
- **Removing a fixed wait can expose a real race.** That's a finding, not a regression: fix the test's
  wait, or file the app bug.
- **New `data-testid`s touch product files.** Attributes only, no behavior; ExUnit, vitest, tsc, and the
  build stay green.
- **`pwwatch.sh` is local only.** Its update isn't in the PR; the plan notes it, and the COMPLETE doc
  records it.
- **The knowledge file starts incomplete.** The fail-safe (unknown path → full suite) and the D63–D68
  check limit it; each miss is recorded and fixed, so the file improves with use.
- **Long runs near midnight** (5911): start the full runs before 23:00 Denver, as now; the runner warns.

## 8. Suggested stops (the plan decides)

1. The runner and the Runs table (3.1, 3.11), with G1–G3 and G7.
2. Recorded test knowledge and `--changed` (3.12), with G12–G14 and the D63–D68 check.
3. DEV retries and the `afterAll` check (3.3).
4. Fixed waits, pixel positions, drag pauses, and `page.clock` (3.4, 3.5).
5. Batch numbers and `seedState()` (3.6), with the probe (G10).
6. Smoke (3.2).
7. The selector log and the lint rules (3.7, 3.8).
8. Process wording (3.9).
9. The final local gate (one full `pnpm e2e`, ExUnit twice), independent local QA scoped to the runner
   and smoke, then the DEV gate at 2 workers and the timeout report (3.10).

## 9. Open questions

- **A1. The 3 lint errors on `develop`.** ANSWERED (Matt, 2026-12-02): log them and leave them for D66
  (§3.8).
- **A2. How fix loops choose tests.** ANSWERED (Matt, 2026-12-02): not by judgment each run. What we
  learn is recorded once and used by the runner (decision 8, §3.12).
- **A3. A midnight warning in the runner.** ANSWERED (Matt, 2026-12-02): add it as a warning (§3.1).
- **A4. A note in D68's record.** ANSWERED (Matt, 2026-12-02): no record required.
