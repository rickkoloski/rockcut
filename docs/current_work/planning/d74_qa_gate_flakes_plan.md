# D74: QA gate speed and flaky tests — Plan

2026-12-28 · lead. **Spec:** `specs/d74_qa_gate_flakes_spec.md` (approved by Matt 2026-12-28; decisions 1–7).
**Scoping:** `planning/d74_scoping_notes.md`. **Flake history:** tasks 5911 and 7268 (PortableMind).
**Branch:** `d74-qa-gate-flakes`, from `develop` @ `4a45aaf7` (spec commit `b3f868a3`). The builder works in
`~/src/rockcut`. Never push, merge or check out; the lead lands each stop.

## Where things are (as of `b3f868a3`)

- **The model to follow:** `rockcut_api/lib/rockcut_api/production/read_timing.ex` (D67 Stop 0). Config flag
  `:schedule_timing` in `config/runtime.exs` ~45 (`SCHEDULE_TIMING=1|0`, else `deploy_env == "dev"`); an Ecto
  `[:rockcut_api, :repo, :query]` handler attached once in `application.ex` ~37; per-request accumulation in the
  process dictionary; one `:info` line, no params. Also `RockcutApi.Repo.Health` (D66 Stop 0, 3856): the repo
  health line every 15 min.
- **Endpoint:** `rockcut_api/lib/rockcut_api_web/endpoint.ex`: `Plug.RequestId` ~44, `Plug.Telemetry` ~45
  (`[:phoenix, :endpoint]` start/stop events), `CORSPlug` ~49 with `headers:` (Authorization, Content-Type, Accept,
  X-Rockcut-Device), `Parsers` ~55, `Router` ~70. Phoenix's `[:phoenix, :router_dispatch, :stop]` carries the
  route pattern.
- **Database:** `config/runtime.exs` ~80 `pool_size` from `POOL_SIZE`, default 1 (D32 G1; prod and DEV have no
  `POOL_SIZE`); `config.exs` ~49 `busy_timeout: 10_000`. Ecto's query event has `queue_time` (waiting for the
  connection) and `query_time`.
- **DEV:** `rockcut_api/fly.dev.toml` (`ROCKCUT_ENV = "dev"`, `DATABASE_PATH = "/data/rockcut_api.db"`, the
  volume at `/data`). Copy a file off with `fly ssh sftp get -a rockcut-api-dev /data/<file>`.
- **Playwright:** `rockcut-ui/playwright.config.ts` (retries 1 on DEV, `E2E_RETRIES`), `tests/config/targets.ts`
  (profiles), `tests/regression/scheduler/helpers.ts` `apiAs` ~23 / `apiAsOriginal` ~31 (APIRequestContext per
  persona), `tests/impact.ts` (`Flake` type ~54, `KNOWN_FLAKES` ~1038, 48 entries), the runner `scripts/e2e.mjs`
  (results in `rockcut-ui/e2e-results/<ts>/`, per-stage `--output` folders with Playwright's JSON).
- **Race sites (part B):** `tests/regression/production/schedule.ts` `dragToLane` ~398;
  `production/d49-clean-not-sanitized.spec.ts` `addCipDone` ~54 (P123 ~99); `scheduler/helpers.ts` `openScheduler`
  ~92 (S16); `ingredients/d63-fix-1.spec.ts:70`; `production/d48-fix-cycle-4.spec.ts:29` (X2);
  `tasks/task-board-follow-ups.spec.ts:153` (S123); `brewery/task-board-phone.spec.ts:615` (S74);
  `ui/d52.spec.ts:195` (4232); `ui/schedule.spec.ts:121` (S160).
- **Part C:** `rockcut_api/test/rockcut_api/seeds/synthetic_test.exs:879` (7251); the gate checklist
  `docs/process/three_environment_workflow.md` ~76 (`mix test` lines).

## Shape

### Request timing (spec §3.1)

- **`RockcutApiWeb.RequestTiming`** (or `RockcutApi.RequestTiming`; builder's choice, say which): `enabled?/0` from
  `config :rockcut_api, :request_timing` (runtime: `REQUEST_TIMING=1|0`, else `deploy_env == "dev"`; test config
  false). A telemetry handler on `[:phoenix, :router_dispatch, :stop]` (route, status, duration) and the existing
  Ecto query event (sum `query_time`, `queue_time`, count, slowest source) accumulated per request process, as
  ReadTiming does. Exceptions and connection errors (`DBConnection.ConnectionError`, `database is locked`,
  `dropped from queue`) are noted on the line.
- **The writer:** one process owns the file (a small GenServer, or `:logger` with a file handler; builder's
  choice), appends one JSON line per request, and rotates at 50 MB keeping 2. Path from
  `REQUEST_TIMING_PATH`, default `/data/request_timing.log` on DEV and `tmp/request_timing.log` locally. Writes must
  never crash or block a request (cast, drop on overload).
- **The test tag:** requests from Playwright's `APIRequestContext` (`apiAs` and friends) don't go through CORS, so
  an `x-e2e-test: <spec>:<line>` header there is free. Browser requests are cross-origin (5174 → 4002, and on DEV
  ui-dev → api-dev), so a custom header means adding it to `CORSPlug`'s `headers:` and a preflight per origin
  (cached by `Access-Control-Max-Age`). **LEAD:** prefer the header on both, with `max_age` set so preflights stay
  rare, if the builder confirms the preflight count is small; otherwise header on APIRequestContext only, and the
  report maps browser requests to tests by time window (Playwright's JSON has each test's start and duration). Only
  a value matching `^[\w./-]+:\d+$` is logged.
- **The report:** `rockcut-ui/scripts/request-timing-report.mjs <log> <results dir>` writes
  `request-timing.md` into the results folder (spec §3.1 bullets). Node, no new dependency.
- **Checks (ExUnit):** off in test config; on → a request with params, a bearer token and a body writes a line
  with only the allowed fields; a write failure doesn't fail the request; rotation.

### The measuring run (spec §3.2) — the lead

Deploy the branch to DEV after Stop 2 (claim DEV in conv 80; scale to shared-cpu-2x / 2 GB), reseed, run the
full gate at `--workers=2`, copy the log off, run the report, and write the timing report for Matt (conv 80 and
the COMPLETE record). Then scale DEV back. Matt picks §3.3 a, b or c; Stop 4's brief follows his pick.

### Known races (spec §3.4)

One at a time, in the order of the spec's table. For each: reproduce (`--repeat-each` at the worker count it failed
at, on local unless it's DEV-only), name the cause (test or app), fix, repeat to show it's gone, remove its
`KNOWN_FLAKES` entry. The `[TEST-TEMP]` tank clean-up goes in the tests that make tanks (an `afterAll` delete by id)
and in `Release.seed_synthetic()` (leftover `[TEST-TEMP]` tanks with no batches).

## Stops

0. (Done) Spec, scoping notes, branch.
1. **Request timing:** API side, the test header, the report script, ExUnit checks; G1–G3 locally (a short local
   Playwright run produces a log the report reads).
2. **Part C:** 7251; the ExUnit seed and failing names in the gate checklist and builder-brief template;
   `KNOWN_FLAKES` entries for 7268's 14 and P123 (`shared data`). Then the lead's local gate check of 1–2 (one full
   local `pnpm e2e`, `mix test` twice).
3. **Measuring run (lead):** DEV deploy, one gate, the timing report. **Matt decides.**
4. **Part A fix** per Matt's pick (brief written after the decision).
5. **Known races** (spec §3.4).
6. **Gates:** local full run + `mix test` twice (lead), then two DEV gates in a row at 2 workers (lead).
7. **Worker trial** at 3, then 4 (lead), and the workflow doc's count.
8. **Close-out:** `KNOWN_FLAKES` notes, workflow doc, COMPLETE record with the Runs table, PR to `develop`.

## Risks (beyond the spec's)

- **The timing handler is on in local dev too.** Keep it cheap; if local full runs slow by more than about 2 %, the
  builder says so and we turn it off locally by default.
- **CORS:** a missing header in `CORSPlug` breaks every browser request with the tag. The header change and the tag
  land together, with a Playwright smoke run.
- **D70's `--changed` map:** the new module and script need `impact.ts` entries (shared API code → full suite is
  fine; the report script → NO_TESTS).
