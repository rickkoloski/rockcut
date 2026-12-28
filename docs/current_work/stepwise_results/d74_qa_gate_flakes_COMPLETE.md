# D74: QA gate speed and flaky tests — Complete

**Spec:** `docs/current_work/specs/d74_qa_gate_flakes_spec.md`
**Plan:** `docs/current_work/planning/d74_qa_gate_flakes_plan.md`
**Branch:** `d74-qa-gate-flakes` (from `develop` @ `4a45aaf7`)
**Fallback point:** local tag `pre-d74-2026-12-28` on `c1767761` (the plan and Stop 1 brief commit).
**Status:** in progress. Stop 1 built 2026-12-28.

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

## Runs

Every gate run, full or partial, local and DEV: one row per run. **Misses** = specs a later run failed that the
fix loop's `--changed` didn't select. **Notes:** what the run was for, every failure, and every flaky or possibly
non-deterministic test. **ExUnit seed:** the `mix test` seed (`Running ExUnit with seed: N`), so a first-run
failure can be replayed with `mix test --seed N`.

| When (Denver) | Where | SHA | Workers | Projects | Passed | Failed | Flaky | Not run | Min | Reruns | Misses | ExUnit seed | Notes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
