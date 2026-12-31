# D74: QA gate speed and flaky tests — Spec

**Status:** APPROVED (Matt, 2026-12-28). Scoping done 2026-12-28 (Matt); decisions in §2, from
`planning/d74_scoping_notes.md`.
**Sources:** backlog task **5911** (flaky tests on DEV and in full local runs) and its subtask **7268** (the
v2026.12.27-2 hotfix gates); task **7251** (the D39 seed test's date window).
**Series:** prod is `v2026.12.27-2`. D73 (brite additions) is on hold. Next new ID after D74: **D75**.
**Branch:** `d74-qa-gate-flakes`, from `develop` @ `4a45aaf7`.
**Concept:** 03_deployment (with D30, D70 and D71, the test harness).

## 1. Why

The gates got slower and noisier with each deliverable:

| Run | Local full | DEV gate (2 CPU / 2 GB, `--workers=2`) | DEV production stage | DEV failed / flaky, all passing alone |
|---|---|---|---|---|
| D72 (2026-12-24) | 57.5 min | 110.8 min | 56.8 min | 7 / 9 |
| D69 (2026-12-26) | 62 min (`--changed`) | 139.3 min | 78.8 min | 12 / 5 |
| Hotfix (2026-12-27) | — | 147.8 min | 83.3 min | 18 / 6 |

- **Every DEV gate ends with 15–25 tests that fail or are flaky and pass alone.** Each gate then needs a
  rerun and a sort into "known" and "new", which costs about an hour and the lead's attention.
- **Most are 5 s waits for a write to show:** a turn Start, a line check, a pitch, a reading, a Fermentation
  check, on the brewhouse device and the phone. 10 of the hotfix's 24 were already in `KNOWN_FLAKES` as "DEV
  load"; 14 weren't (7268).
- **The cause was never measured.** The theory since D60: writes queue on the API's single SQLite
  connection (`POOL_SIZE` default 1, `busy_timeout` 10 s; one connection by design since D32, G1) when two
  workers write at once. DEV keeps about 100 log lines, so each time the evidence was gone.
- **A handful of local races recur:** `d63-fix-1.spec.ts:70` fails in nearly every full local run; P123's
  CIP dropdown, X2's second drag and a few others come back every few runs (5911).

D74 measures the DEV slowness first, fixes what the measurement shows, fixes the known races, and leaves
a gate that runs clean twice in a row. It changes **no product behavior**, except possibly a performance fix
in part A (§3.3), which Matt decides on.

## 2. Decisions (Matt, 2026-12-28)

1. **Part A, DEV timing: measure first.** A look at why DEV writes are slow (server timings, logs kept, the
   single-connection theory tested). Fix the app if the slowness is real; otherwise DEV-only longer waits
   through one helper.
2. **Scope: parts A, B and C.** Part D, the selector sweep (146 stand-ins, 695 lint warnings), is out, for a
   later sweep.
3. **Done when:** two DEV gates in a row with no failures outside `KNOWN_FLAKES`, and a full local run with
   none; gate times recorded against today's (about 58 min local, about 148 min DEV).
4. **Process:** spec → stops → local gate → DEV gate, **without** the independent local and DEV QA passes
   (nothing to tap through), unless part A's fix changes what a person sees or does.
5. **Time box for part A: one DEV gate run** with the timing log. If that run doesn't give the answer, Matt
   and the lead discuss further options; there's no automatic fallback.
6. **DEV-only request timing, kept** for future gates: each API call's duration and its database wait,
   written to a file on DEV's volume, off on prod.
7. **More speed after clean:** after the two clean gates at 2 workers, one trial at 3–4 workers on the same
   DEV size (D71's per-worker users allow 4). Keep it if it stays clean. No bigger DEV machine.

## 3. Scope

### 3.1 Request timing on DEV (part A, decision 6)

A DEV-only record of every API request, built like D67's `Production.ReadTiming` (the schedule read's
`Server-Timing`, on in dev and DEV through config, off in prod and test).

- **On when** `config :rockcut_api, :request_timing` is true: dev and DEV (`ROCKCUT_ENV=dev`); off in prod
  and test. An env var overrides it in a release, as `SCHEDULE_TIMING` does.
- **One line per request**, appended to a file on DEV's volume (e.g. `/data/request_timing.log`):
  - time (UTC, ms), method, the **route pattern** (`/api/batches/:id/turns/:n/checks`, not the path), status;
  - total ms; time in the database (sum of Ecto `query_time`); **time waiting for the connection** (sum of
    Ecto `queue_time`, the single-connection theory's number); query count; the slowest query's source
    (table or schema name only);
  - errors that point at the connection: `database is locked`, `dropped from queue`,
    `DBConnection.ConnectionError`;
  - the test that sent it, when the request carries the e2e header (below).
- **Nothing private:** no params, bodies, query strings, tokens, headers other than the test header, or user
  data. An ExUnit test checks the line for a request with params and a token.
- **Size:** the file rotates at a fixed size (e.g. 50 MB, two files kept), so a gate run fits and DEV's
  volume doesn't fill.
- **The test header:** Playwright sends `x-e2e-test: <spec>:<line>` on API calls (a fixture or
  `extraHTTPHeaders` per test), on DEV and local runs. The API logs it only when timing is on, and only if
  it matches a `spec:line` shape.
- **A report script** reads the log (copied off DEV with `fly ssh sftp get`) and prints, per route: count,
  p50, p95, max total ms and max queue ms; the slowest 20 requests with their tests; and, for each failed or
  flaky test in a run's results folder, the requests it sent around the failure. Output goes into the run's
  `e2e-results/<ts>/` folder.
- Local dev gets the same log (useful for local races); the path is configurable.

### 3.2 The measuring run (part A, decision 5)

- After §3.1 and part C's `KNOWN_FLAKES` upkeep (§3.6) are in, deploy the branch to DEV (claim DEV in conv
  80; scale to shared-cpu-2x / 2 GB for the run, as for any gate), reseed, and run **one full DEV gate at
  `--workers=2`**, with nothing else changed, so it's comparable with the hotfix's 147.8 min.
- The lead writes a **timing report** from the script's output, for Matt and conv 80:
  - which requests the failing tests were waiting on, and how long each took;
  - whether the time was in the connection queue, in the queries, or outside the database (CPU, JSON,
    the app's own work);
  - the routes that are slow even without load (p50), as against slow only under load (p95 and max);
  - a recommendation: an app fix (§3.3 a), a configuration question (§3.3 b), or the wait helper (§3.3 c).
- **If the report doesn't explain the slowness, stop and discuss with Matt** (decision 5).

### 3.3 Acting on the report (part A, decision 1)

What happens depends on the report; Matt picks before any of it is built:
- **a. A slow route** (a write doing more work than it needs, a missing index, a read the screen repeats):
  fix it in the API or the screen. Performance only, so no behavior change and no QA pass; if a fix would
  change what a person sees or does, it gets the usual local QA for that change (decision 4).
- **b. The single connection itself:** any change to `POOL_SIZE`, `queue_target`/`queue_interval`, or
  `busy_timeout` applies to prod too and revisits D32's G1. D74 doesn't make it on its own: the report gives
  the numbers, and Matt decides (it may become its own deliverable, or go with task 3855).
- **c. DEV's machine under two workers, nothing to fix in the app:** one wait helper for waits after a
  write, with a longer timeout on DEV only (from the target profile; local unchanged). The specs in
  `KNOWN_FLAKES` as "DEV load" and 7268's list move to it, and their "DEV load" entries come out once two
  DEV gates pass without them.

**Matt's pick (2026-12-29), after Stop 3:** option **a**, the turn page (`BrewDayController.screen/4` and the
~20 writes that return it): load once and in bulk, the other turns' totals without rebuilding their pages, used-up
(`depleted`) lots out of a line's lot list (except lots the turn uses or points to), on hand added up without
loading every movement (exactly), a local large data set (about 2,000 batches), and a query-budget test. The JSON
stays the same (a saved-output check). Brief: `prompts/d74_builder_brief_stop4.md`. **Used-up lots (Matt, 2026-12-29: drop them):** during a brew the turn screen's lot lists (Change… lot, Split lots) show lots with stock plus any used-up lot the turn or batch already uses; the recipe editor keeps every lot; draws and corrections still accept a used-up lot; the fermentation screen's lists are unchanged for now. That is a visible change, so it gets a short local QA of the picker (decision 4). A separate Retire status for lots was considered and dropped (same savings from the status already there). Out: the fermentation page,
the task boards, the Gantt's step scan, and paging the batch list (that goes with the brew-history import).

### 3.4 Known races (part B)

Each gets its cause found and fixed in the test (or the app, if it's an app race), then is checked with a
repeat run (`--repeat-each`) at the worker count it failed under, and comes out of `KNOWN_FLAKES` if it was
there:

| Test | What's known (5911) | Direction |
|---|---|---|
| `ingredients/d63-fix-1.spec.ts:70` (Back after a delete, 360 px, all five pages) | Fails in nearly every full local run; 49 of 50 alone. `:99` not-found page not visible, or `:102` 0 reads recorded. Predates D72. | Wait for Back's GET before counting reads, or count from the not-found page's own request; check the `useBackCloses` history race (D61). |
| `production/d48-fix-cycle-4.spec.ts:29` X2 (the lock on a split) | The second `dragToLane` never starts a drag; the lane re-renders after the refused drop's refetch. Same shape as D71's P55–P57. | `dragToLane` (`tests/regression/production/schedule.ts:398`) re-reads the bar's box and retries the press when no hint appears, or waits for the refetch first. |
| `production/d49-clean-not-sanitized.spec.ts:99` P123 | The CIP tank pick highlights but doesn't select; the list is long with leftover `[TEST-TEMP] Serving 1 …` tanks, and another worker's new tank re-renders it. | Wait for the menu to close (or retry the pick); tests remove the tanks they make; the DEV reseed removes leftover `[TEST-TEMP]` tanks. |
| `d58/sweep.spec.ts:85` and `brewery/task-board-tasks.spec.ts:345` S16 | `openScheduler` steps week by week since D63; still failed on DEV in D72. | Open the target week by URL. |
| `tasks/task-board-follow-ups.spec.ts:153` S123 ("Set a new password") | Fails on DEV in most gates (DEV load). | Wait for the password save before asserting; part A may explain it. |
| `brewery/task-board-phone.spec.ts:615` S74 (long-press drag onto Future) | Failed in two full local runs, 2 of 2 alone. | Find the cause (touch drag timing or the target's position); fix or keep as "touch drag". |
| `ui/d52.spec.ts:195` 4232 (Publish week asks first) | Likely the Scheduler event specs publish barMgr's same week in parallel. | Its own week, or serial with those specs. |
| `ui/schedule.spec.ts:121` S160 (Move mode) | Collided with the theme spec's parallel `[TEST-TEMP]` person. | Its own person or a lock (`SHARED_STATE`). |

**Two app fixes added in Stop 5 (Matt, 2026-12-29):** the Scheduler opens a week from the URL (`?week=`, replace on week changes), so S16 can open its week directly; and Back after a delete never shows the deleted row from cache (fixed where the five pages share it). Both change what a person sees, so each gets a short local QA (decision 4).

A race whose cause can't be found in reasonable time stays in `KNOWN_FLAKES` with what was learned, and the
COMPLETE record says so.

### 3.5 Small fixes (part C)

- **Task 7251:** the D39 seed test (`rockcut_api/test/rockcut_api/seeds/synthetic_test.exs:879`) checks a fixed board
  window, so it fails every year Dec 26 – Jan 1 (and in any month the window misses the next last Friday).
  Freeze the date in the test, or check the series instead of an occurrence in the window.
- **ExUnit first-run failures:** every gate's `mix test` records the seed (`Running ExUnit with seed: N`) and
  the failing test names in the Runs table, so a first-run failure can be replayed with `mix test --seed N`.
  The gate checklist (`docs/process/three_environment_workflow.md`) and the builder brief say so; a small
  wrapper may print both at the end.

### 3.6 `KNOWN_FLAKES` upkeep (part C)

- Before the measuring run: add 7268's 14 tests (and P123 as `shared data`), so the run's summary tells
  known from new.
- At the end: every entry fixed by D74 comes out; every one left has a current note (cause or what was
  ruled out) and `source` 5911 or D74.

### 3.7 The worker trial (decision 7)

After the two clean gates at 2 workers: one DEV gate at 3 workers, and at 4 if 3 is clean, same DEV size.
Keep the higher count if it's clean by the §5 measure; record its time either way. The workflow doc and the
DEV-scale note give the count to use from then on. (The local run already uses 4.)

### 3.8 Runs table

The COMPLETE record's Runs table (D70 decision 6) lists every gate run: time, counts, failed and flaky with
their `KNOWN_FLAKES` status, and the ExUnit seed.

## 4. Scenarios

| # | Who, entry, mode, state | Expected |
|---|---|---|
| G1 | The lead, DEV with timing on, a full gate at 2 workers | `/data/request_timing.log` has one line per API request with route pattern, status, total, query and queue ms, and the test header; no params, tokens or bodies. |
| G2 | The lead, the report script on G1's log and results folder | Per-route p50/p95/max, the slowest requests with their tests, and each failed or flaky test's requests around the failure, in `e2e-results/<ts>/`. |
| G3 | Prod, after D74 ships | No timing log is written; prod's health and requests are as before. An ExUnit test proves the flag is off in prod and test config. |
| G4 | The lead, the measuring run's summary | Every failure is marked known or new; 7268's 14 show as known. |
| G5 | Matt, the timing report in conv 80 | Says where the time went and recommends §3.3 a, b or c, or says it's unexplained. |
| G6 | The builder, each part B test at `--repeat-each` under the worker count it failed at | Passes every repeat. |
| G7 | The builder, `mix test` twice, including with a date frozen at Dec 27 | The D39 seed test passes. |
| G8 | The lead, a gate's `mix test` with a failure | The Runs table has the seed and the failing names. |
| G9 | The lead, two DEV gates in a row at 2 workers after the fixes | No failures outside `KNOWN_FLAKES`; flaky ones listed. |
| G10 | The lead, a full local run | 0 failures. |
| G11 | The lead, the worker trial at 3 (then 4) | Clean by the same measure, with its time recorded; or the count stays at 2 with the reason. |

## 5. Success measures

| Measure | Before (hotfix gate, 2026-12-27) | After D74 |
|---|---|---|
| DEV gate failures outside `KNOWN_FLAKES` | 10 failed + 4 flaky (of 24) | **0** failed, two gates in a row |
| Full local run failures | 2 (P123, `d63-fix-1:70`) | **0** |
| DEV gate wall clock | 147.8 min (production stage 83.3) | recorded; lower expected from fewer retries and the worker trial |
| Full local run | about 58 min | recorded (about the same) |
| Rerun-and-sort rounds after a DEV gate | 1 every gate | 0 |
| `KNOWN_FLAKES` entries | 48 | fewer; each left has a current note |
| DEV slowness evidence | lost (100-line log) | a log and a report for every gate |

## 6. Out of scope

- **The selector sweep (part D):** 146 stand-in selectors and turning the 695 lint warnings into errors.
- **A bigger DEV machine**, and any change to the DEV scale used for gates.
- **Changing the connection settings** (`POOL_SIZE`, `queue_target`/`queue_interval`, `busy_timeout`) on its
  own; it goes to Matt (§3.3 b).
- **CI or overnight runs.** **Task 7252** (text fields with no length cap). **D73.**
- New product behavior of any kind.

## 7. Risks

- **The timing log adds work to every DEV request.** It's one telemetry handler and one appended line; the
  measuring run's time is compared with the hotfix's to see it, and the log can be turned off by env var.
- **Private data in the log.** Route patterns only, no params, tokens or bodies, with an ExUnit test; off in
  prod by config, proven by G3.
- **The log fills DEV's volume.** Rotation at a fixed size.
- **One run may not explain it** (decision 5): then D74 pauses for a discussion, not a guess.
- **A longer DEV wait hides real slowness.** Only after the report says it's DEV's machine (§3.3 c), and the
  timing log stays to show it.
- **Fixing a race in a test can hide an app race.** Each fix names whether the race was in the test or the
  app; an app race is fixed in the app.
- **Runs near midnight:** full runs start before 23:00 Denver (the runner warns).

## 8. Suggested stops (the plan decides)

1. The request timing (§3.1): the API side, the test header, the report script, and the ExUnit checks (G1–G3
   locally).
2. Part C (§3.5, §3.6): 7251, the ExUnit seed in the gate checklist and brief, and the `KNOWN_FLAKES` entries.
3. The measuring run on DEV and the timing report (§3.2). **Matt decides §3.3 a, b or c.**
4. The part A fix Matt picked (§3.3).
5. The known races (§3.4).
6. The local gate (one full `pnpm e2e`, `mix test` twice), then two DEV gates in a row at 2 workers (G9, G10).
7. The worker trial (§3.7).
8. `KNOWN_FLAKES` clean-up, the workflow doc, and the COMPLETE record with the Runs table.

## 9. Open questions

None at approval. The measuring run's report (§3.2) brings the next decision (§3.3).
