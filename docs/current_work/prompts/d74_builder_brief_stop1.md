# D74 builder brief: Stop 1 (request timing)

2026-12-28 · lead → builder.

## Read first

- **Spec (approved):** `docs/current_work/specs/d74_qa_gate_flakes_spec.md`: §1, §2 (decisions 1, 5, 6), **§3.1**,
  §4 (G1–G3), §7. Skim the rest; **this brief covers Stop 1 only**.
- **Plan:** `docs/current_work/planning/d74_qa_gate_flakes_plan.md`: "Where things are", **"Shape → Request
  timing"**, "Stops", "Risks".
- **The model:** `rockcut_api/lib/rockcut_api/production/read_timing.ex` and how `application.ex` and
  `config/runtime.exs` turn it on.

Stop after Stop 1 and report. Stop 2 comes as its own brief.

## Where and how

- Work in `~/src/rockcut` on branch **`d74-qa-gate-flakes`**. It's checked out. Don't switch branches.
- **Fallback point:** make a local tag `pre-d74-2026-12-28` on the current HEAD before your first commit.
- **Commits:** small (`feat: D74 …` / `test: D74 …` / `docs: D74 …`), paths staged by name. Don't push, merge,
  rebase, or stash. End each message with: `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`
- **Servers:** the lead owns them (API :4002, UI :5174). If you need the API restarted, ask; don't kill them.
- **DEV:** you don't touch DEV (no `fly` commands). The measuring run on DEV is mine (Stop 3).
- **Format:** `mix format` on the files you changed only. Never repo-wide.
- Never print a synthetic token. Filter `Authorization`, `Bearer`, and `token` from anything you print. Don't read
  `.playwright-auth` files from a script. Never print Playwright trace step params.
- Use scratchpad scripts instead of inline zsh arrays. Never `find /` or `find ~`; search known folders only. Don't
  edit anything outside the repo.
- **Type check:** `pnpm typecheck` (never `pnpm tsc --noEmit`).
- **Playwright:** only the specs you need (`--no-deps`, named files). **Every Playwright run goes in its own herdr
  tab**, piped `2>&1 | tee -i <log>`, with a `~/.config/herdr/scripts/pwwatch.sh <log>` split (launch it by path
  and read the pane once: its second line must be "Failures so far"). Never a hidden background task, and never
  `> log` alone. **No Playwright run starts 23:00–midnight** (Denver).
- **No product behavior changes.** Don't start Stop 2 (7251, `KNOWN_FLAKES`, the checklist).
- Oxford comma in docs.

## Do

### A. The API side (spec §3.1; plan "Request timing")

1. **The flag:** `config :rockcut_api, :request_timing` in `config/runtime.exs` next to `:schedule_timing`:
   `REQUEST_TIMING=1|0` overrides, else `deploy_env == "dev"`. Off in `config/test.exs` (tests turn it on
   per test). Path from `REQUEST_TIMING_PATH`; default `/data/request_timing.log` when `deploy_env == "dev"` and the
   release runs on Fly, else `tmp/request_timing.log` under the API folder (make sure `tmp/` is gitignored).
2. **The module** (name and place your choice; say which): handlers attached once at start-up when on (no-op when
   off), on `[:phoenix, :router_dispatch, :stop]` (route pattern, status, duration) and `[:rockcut_api, :repo,
   :query]` (sum `query_time` and `queue_time`, count, the slowest query's `source`), accumulated in the request
   process as ReadTiming does. Note connection errors on the line (`DBConnection.ConnectionError`, `database is
   locked`, `dropped from queue`); requests that raise still get a line with their status.
   - **ReadTiming's handler stays** and keeps working; the two must not double-count or fight over the process
     dictionary.
3. **One JSON line per request**, fields exactly: `at` (UTC ISO, ms), `method`, `route` (pattern), `status`,
   `ms`, `db_ms`, `queue_ms`, `queries`, `slowest` (source or null), `error` (short kind or null), `test` (the
   tag or null), `request_id` (from `Plug.RequestId`). Nothing else: no path, params, query string, body, headers,
   user, or token.
4. **The writer:** one process owns the file; requests `cast` to it and never wait. Rotate at 50 MB keeping 2
   (`request_timing.log`, `.1`). If the file can't be written, drop the line and log one warning a minute at most.
   The app must boot and serve with the path unwritable.

### B. The test tag (plan "Shape → The test tag")

5. **APIRequestContext:** `apiAs` / `apiAsOriginal` (`tests/regression/scheduler/helpers.ts`) and any other helper
   that makes a request context send `x-e2e-test: <spec path from rockcut-ui/tests>:<line>` for the test that made
   it (`test.info()`). The API logs it only if it matches `^[\w./-]+:\d+$`, else null.
6. **Browser requests:** check what the header costs. It needs `x-e2e-test` in `CORSPlug`'s `headers:`
   (`endpoint.ex` ~49) and a preflight per origin; set `max_age` so preflights are cached. Measure on one spec file
   with and without (request count from the log). **`LEAD:` your recommendation, with the numbers.** Build the one
   I'd pick by default: header on both with `max_age` 7200, unless your numbers say otherwise; then header on
   APIRequestContext only and the report uses time windows (part C).
   - The header must never be sent to prod: only when the target profile is `local` or `dev`.

### C. The report script (spec §3.1)

7. `rockcut-ui/scripts/request-timing-report.mjs <log> <results dir>`: reads the log (and its `.1`), and the run's
   Playwright JSON results under `<results dir>`; writes `<results dir>/request-timing.md`:
   - per route: count, p50, p95, max `ms`, max `queue_ms`, errors;
   - the slowest 20 requests with route, `ms`, `db_ms`, `queue_ms`, test;
   - per failed or flaky test: its requests from 10 s before to 2 s after the failure (by tag, else by the test's
     time window and worker), slowest first;
   - a one-paragraph header: run window, total requests, and the share of time in queue, in queries, and outside
     the database.
   Node only, no new dependency. A `--help`.

### D. Checks and record

8. **ExUnit:** off in test config (no file written); turned on in a test: a request with params, a bearer token, a
   JSON body, and a tag writes one line with only the allowed fields and the tag; a bad tag logs null; an unwritable
   path doesn't fail the request; rotation at a small size limit (make the limit configurable for the test).
9. **Local proof (G1–G2):** restart request (ask me), then one short Playwright run (one production spec file and
   one brewery-board file, `--no-deps`), then the report on its results folder. Paste the report's header and top
   five routes in your report.
10. **`impact.ts`:** the new API module counts as shared API code (full suite is fine); the report script →
    NO_TESTS. `pnpm e2e --changed --dry-run` for a change in each.
11. **Record:** create `docs/current_work/stepwise_results/d74_qa_gate_flakes_COMPLETE.md` with a Stop 1 section
    (what changed, commits) and an empty Runs table (columns as in `d69_fermentation_COMPLETE.md`, plus an ExUnit
    seed column).

## Checks

- ExUnit for what you touched, then the full `mix test` once (report the count and the seed);
  `mix compile --warnings-as-errors`.
- UI: `pnpm typecheck`, `pnpm lint` (0 errors), `vitest`.
- Step 9's Playwright run, green.

## Report

Commits (SHA and subject); test counts and the ExUnit seed; per section (A–D) a few lines; the module name; the
header numbers from step 6 and your `LEAD:` recommendation; the report excerpt from step 9; anything Stop 2 or the
measuring run should know. Mark questions with `LEAD:`. Keep it short.
