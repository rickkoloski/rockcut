# D74: QA gate speed and flaky tests — Complete

**Spec:** `docs/current_work/specs/d74_qa_gate_flakes_spec.md`
**Plan:** `docs/current_work/planning/d74_qa_gate_flakes_plan.md`
**Branch:** `d74-qa-gate-flakes` (from `develop` @ `4a45aaf7`)
**Fallback point:** local tag `pre-d74-2026-12-28` on `c1767761` (the plan and Stop 1 brief commit).
**Status:** in progress. Stops 1 and 2 built 2026-12-28.

---

## Stop 1: request timing (spec §3.1)

**What changed**

- **API:** `RockcutApiWeb.RequestTiming` (`lib/rockcut_api_web/request_timing.ex`) writes one JSON line per
  request: `at` (start, UTC, ms), `method`, `route` (the router's pattern, or null when nothing matched, as for
  a CORS preflight), `status`, `ms`, `db_ms`, `queue_ms`, `queries`, `slowest` (source, or `begin` / `commit` /
  `rollback`), `error`, `test`, `request_id`. It uses telemetry on `[:phoenix, :endpoint, :start | :stop]`,
  `[:phoenix, :router_dispatch, :start | :exception]`, `[:phoenix, :error_rendered]` and the repo's query event,
  and keeps its numbers under its own process-dictionary key, so `Production.ReadTiming` runs beside it
  unchanged. `error` is `database_locked`, `dropped_from_queue` or `connection_error` when a query failed that
  way, else the exception's module when the request raised. The handler never raises (`:telemetry` would
  detach it).
- **The writer:** `RockcutApiWeb.RequestTiming.Writer`, one GenServer that owns the file. Requests `cast` and
  never wait, and a line is dropped when the writer is 10,000 lines behind. It rotates at 50 MB (`.1` kept), and
  `max_bytes` can be configured. When it can't write, it drops lines, retries once a minute, and logs one
  warning a minute.
- **Config:** `:request_timing` in `runtime.exs` (`REQUEST_TIMING=1|0`, else `deploy_env == "dev"`; never set
  there in `:test`), `false` in `test.exs`. `REQUEST_TIMING_PATH`, else `/data/request_timing.log` on DEV on Fly,
  else `rockcut_api/tmp/request_timing.log` (already gitignored). The writer is a child only when on.
- **CORS:** `X-E2E-Test` is in `CORSPlug`'s `headers:`, and `max_age: 7200`.
- **Test tag:** `tests/config/e2eTag.ts`. The specs' API clients (`apiAs`, `apiAsOriginal`, `anonApi`, `apiWith`,
  the board settings client) send `x-e2e-test: <spec under tests/>:<line>`, read from `test.info()` at call time.
  Browser requests send `e2e-worker/<parallel index>:<worker index>` (`playwright.config.ts`
  `use.extraHTTPHeaders`, read when each worker loads the config), and the report ties them to the test that
  worker was running. Both go to the `local` and `dev` profiles only.
- **Report:** `rockcut-ui/scripts/request-timing-report.mjs <log> <results dir> [--all]` writes
  `request-timing.md`. It counts only log lines inside the run's window (±5 s) unless `--all`.
- **`impact.ts`:** the timing module and writer are SHARED, and the report script needs no tests.

**Preflight measurement (`production/d66-readings.spec.ts`, local, 4 workers)**

| Browser header | Requests | OPTIONS | Tied to a test |
|---|---:|---:|---:|
| none | 441 | 0 | 357 (API clients) |
| fixed probe tag | 441 | 0 | 441 |

Locally the UI proxies `/api` through Vite (same-origin), so there are no preflights at all. On DEV every
browser call already sends `Authorization`, so each one is already preflighted, and Chrome caches a preflight
per URL. Adding `X-E2E-Test` to the allowed headers adds none. The measuring run will count DEV's OPTIONS lines
(`route` null).

**Checks**

- ExUnit: `request_timing_test.exs`, 12 tests, plus `read_timing_test.exs`. Full `mix test`: 4,104 / 4,105,
  seed **369414**. The one failure is `seeds/synthetic_test.exs:879` (task 7251, which fails Dec 26 – Jan 1;
  Stop 2). `mix compile --warnings-as-errors` is clean.
- UI: `pnpm typecheck` clean, `pnpm lint` 0 errors (695 warnings, unchanged), vitest 962 / 962.
- `pnpm e2e --changed --dry-run`: the API module → full suite, the report script → nothing to run.
- Step 9 (G1–G2): `production/d66-readings.spec.ts` + `brewery/task-board-future.spec.ts`, `--no-deps`,
  10 / 10 in 38.8 s; report in `rockcut-ui/e2e-results/d74-step9/request-timing.md`. Of 606 requests, 575 were
  tied to a test (399 API, 176 browser).

**Commits:** `8fa21b32` (API), `e220a37c` (API client tag), `0719bb8b` (report, `impact.ts`), `8b428e78`
(browser worker tag).

---

## Stop 2: small fixes and `KNOWN_FLAKES` upkeep (spec §3.5, §3.6)

**What changed**

- **Task 7251:** the D39 seed test (`seeds/synthetic_test.exs`) no longer looks for a Glycol check inside the
  board window today −3 to +27. It checks the series' rule (`weekday`, last week, Friday) and that its first
  occurrence is the next last Friday on or after today (worked out in the test), then that occurrence is on the
  board on its own day. The Keg Wash checks are unchanged. The seed is unchanged.
- **Dates tried:** the date is frozen by passing it to `Synthetic.setup/1`, which takes `today` (default
  `Tasks.today()`) and uses it for every row it seeds, the series included. The test runs at today, plus eight
  frozen dates: 2026-12-27, 2026-12-31, 2027-01-02, 2027-01-30, 2027-02-28, 2027-03-01, 2027-12-31 and
  2028-02-29. All pass, and so does today (Dec 28, inside the Dec 26 – Jan 1 range the old test failed in).
- **Seeds in the gate:** `three_environment_workflow.md` §3 (the `mix test` line) says each run records its
  seed and failing names in the Runs table, and a first-run failure is replayed with `mix test --seed N`
  before it's called a flake. §4 runs no ExUnit, so it's unchanged. The same rule is one line in
  `docs/templates/cc_prompt_template.md` (Success Criteria).
- **Wrapper:** `rockcut_api/scripts/test_summary.sh [mix test args]` runs `MIX_ENV=test mix test` as usual,
  tees it to `rockcut_api/tmp/mix_test_<time>.log`, and prints the seed, the result line and each failing test
  (name, module, file:line) at the end. It exits with mix's status. Checked with a throwaway failing test (the
  failure was named with its line; exit 2). In `impact.ts` `NO_TESTS`.
- **`KNOWN_FLAKES`:** 48 → **63** (Stop 1 changed none). The hotfix DEV gate's 14 (task 7268) as `DEV load`,
  `source: '7268 (v2026.12.27-2 DEV gate, c1701d82)'`, each note giving the failure from the log: failed
  `d66-yeast:316`, `d69-ferm-screen:324`, `d72-finished:216`, `:253`, `d72-lines:153`, `:179`,
  `d72-shell:426`, `:447`, `:498`, `:529`; flaky `d69-ferm-screen:378`, `d72-carry-ins:157`,
  `task-board-follow-ups:332`, `d64:80`. Every line still points at the same test on this branch (none moved).
  `d72-shell:426` is a test in a loop (portrait and landscape), and the line covers both. P123
  (`d49-clean-not-sanitized:99`) as `shared data`, which matches on both targets.
- **Check:** `pnpm e2e --dry-run` passes the runner's self-check (each entry points at a test line in the tree).
  The runner's own `knownFlake()` (what the summary calls) gives `DEV load` for `d72-shell:498` and `d64:80`
  with target `dev` and nothing with `local`, `shared data` for P123 with both, and nothing for a line not
  listed (`d72-shell:500`). There's no vitest over `tests/impact.ts` (vitest reads `src/` only), so none was added.

**Checks**

- ExUnit: `seeds/synthetic_test.exs` 67 / 67 (8 new). Full `mix test` twice through the wrapper, both green:
  4,113 / 4,113 (1 doctest, 4,112 tests, 1 excluded), seeds **260810** (344.3 s) and **99416** (335.8 s).
  `mix compile --warnings-as-errors` clean.
- UI: `pnpm typecheck` clean, `pnpm lint` 0 errors (695 warnings, unchanged), vitest 962 / 962.
  `pnpm e2e --changed --dry-run`: the wrapper, the seed test and `impact.ts` → no tests (the branch still
  gets the full suite from Stop 1's shared files).

**Commits:** `49b15670` (7251), `1247dce2` (workflow, template, wrapper), `4cf3b0f2` (`KNOWN_FLAKES`).

---

## Stop 3: the measuring run on DEV (spec §3.2)

DEV `9b37fff2`, API scaled to shared-cpu-2x / 2 GB at 00:01 on 2026-12-29, `seed_synthetic()` after midnight (the
seed's today is the Colorado date), then `E2E_TARGET=dev pnpm e2e --workers=2` under `caffeinate` from 00:01 to
02:32. DEV scaled back to 1x / 512 MB after. Log copied to `e2e-results/20261229-000138/dev-request_timing.log`
(15.4 MB, no `.1`: it never reached 50 MB); report `e2e-results/20261229-000138/request-timing.md`.

**Where DEV's time went** (48,612 API requests, 217.8 min of request time across 2 workers):

| | Share |
|---|---:|
| waiting for the one database connection (`queue_ms`) | 47% |
| in the database (`db_ms`) | 35% |
| everything else | 18% |

**The turn routes are the load.** `/turns/:number` and `turn_checks` are 3.6% of requests but 33% of request time
and 36% of database time. Each one builds the whole turn payload, about 600 queries (up to 1,079):

| Route | Count | p50 ms | p50 queue | p50 db | p50 queries |
|---|---:|---:|---:|---:|---:|
| `GET …/turns/:number` | 762 | 2,491 | 1,207 | 941 | 597 |
| `POST …/turns/:number/readings` | 224 | 2,322 | 1,131 | 883 | 611 |
| `DELETE …/turns/:number/readings/:key` | 219 | 2,241 | 1,051 | 795 | 603 |
| `GET /api/boards/:dept/tasks` | 1,209 | 972 | 196 | 373 | 67 |

Locally the same `GET …/turns/:number` has a p50 of 159 ms. The slowest request of the run was 12.2 s (8.3 s of it
queued). While a turn request holds the connection, every other request waits, which is why routes with a p50 of
3–12 ms (`/api/me`, `/api/channels`, `/api/departments`) reach 1.4–2.6 s at their worst.

**Failures:** 7 of the 8 failures and 8 of the 9 flaky tests are turn-screen specs (d66 brew turn, d72 carry-ins,
finished, pitch flow, shell, lines, brew log, d66 readings) in the production stage, which took 84.0 of the 151
minutes. The 8th failure is timeoff/dev-fixes:214 (the year-end week, a test bug); the 9th flaky test is
d64-local-qa:323.

**Reading for §3.3:** option **a** (fix a slow route) fits: the turn payload's ~600 queries. Option b (connection
settings) would spread the same work over more connections; option c (a DEV-only wait helper) would hide it.
Matt decides.

## Runs

Every gate run, full or partial, local and DEV: one row per run. **Misses** = specs a later run failed that the
fix loop's `--changed` didn't select. **Notes:** what the run was for, every failure, and every flaky or possibly
non-deterministic test. **ExUnit seed:** the `mix test` seed (`Running ExUnit with seed: N`), so a first-run
failure can be replayed with `mix test --seed N`.

| When (Denver) | Where | SHA | Workers | Projects | Passed | Failed | Flaky | Not run | Min | Reruns | Misses | ExUnit seed | Notes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 2026-12-28 13:50 | local | 4cf3b0f2 | ExUnit | `mix test` (run 1 of 2) | 4,113 | 0 | 0 | 0 | 5.7 | 0 | 0 | 260810 | Stop 2: 7251 fixed; via `scripts/test_summary.sh` |
| 2026-12-28 13:56 | local | 4cf3b0f2 | ExUnit | `mix test` (run 2 of 2) | 4,113 | 0 | 0 | 0 | 5.6 | 0 | 0 | 99416 | Stop 2 |
| 2026-12-28 14:03 | local | ee132bbb | 4 | full `pnpm e2e` (run 1) | 1,400 | 19 | 0 | 0 | 92.6 | 0 | 0 | — | **Not a gate result:** the Mac slept 14:26–14:50 (24 min), 15:11 (30 s), and 15:25 (low-battery hibernate at 1%). 2 known (P123, d63-fix-1:70). Results `e2e-results/20261228-140320/` (timing log copied in) |
| 2026-12-28 15:36 | local | ee132bbb | 4 | full `pnpm e2e` (run 2, `caffeinate`) | 1,406 | 13 | 0 | 0 | 77.7 | 0 | 0 | — | No sleep, but battery at ~5% at the start. 3 known (P123, d63-fix-1:70 ×2). Seed dates stale: gantt:46, gantt:64 (seed "today" now "late"). Year-end week: timeoff/dev-fixes:214. Timeouts in the first 4 min while the API answered in 2–100 ms: batches:83, d48-fix-cycle-4:106, d48-toolbar:62; then tanks:122. Also hops:51 and d64-local-qa:323 (both failed in run 1 too) and task-board-phone:615 (touch drag). Leftover [TEST-TEMP] rows had grown to 1,589 products. `e2e-results/20261228-153649/` |
| 2026-12-28 21:11 | local | ee132bbb | 4 | full `pnpm e2e` (run 3, `caffeinate`, fresh `mix ecto.reset`, battery full) | 1,418 | 2 | 0 | 0 | 58.3 | 0 | 0 | — | **The local gate run of record.** 58.3 min vs D72's 57.5: the timing log costs no visible time. timeoff/dev-fixes:214 fails Dec 28 – Jan 3 (the week label must carry both years: a test bug, fix in D74). d64-scenarios:231 `page.goto: net::ERR_ABORTED` at /ingredients/brinks (also failed in run 1): a race for §3.4. Timing report `e2e-results/20261228-211109/request-timing.md` |
| 2026-12-29 00:01 | DEV | 9b37fff2 | 2 | full `E2E_TARGET=dev pnpm e2e` (Stop 3 measuring run; API 2x / 2 GB; reseeded 00:01) | 1,398 | 8 | 9 | 0 | 151.0 | 0 | 0 | — | Production stage 84.0 min. Failed: d66-brew-turn:435, d72-carry-ins:126, :157 (known DEV load), :197, d72-finished:149, d72-pitch-flow:427, d72-shell:561 (known DEV load), timeoff/dev-fixes:214 (year-end week). Flaky: d66-brew-turn:284, :363, d66-readings:262, d72-brew-log:232, d72-finished:216, d72-lines:179, d72-pitch-flow:318, d72-shell:338, d64-local-qa:323. See Stop 3 |
