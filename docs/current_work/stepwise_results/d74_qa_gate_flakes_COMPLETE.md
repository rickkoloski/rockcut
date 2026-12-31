# D74: QA gate speed and flaky tests — Complete

**Spec:** `docs/current_work/specs/d74_qa_gate_flakes_spec.md`
**Plan:** `docs/current_work/planning/d74_qa_gate_flakes_plan.md`
**Branch:** `d74-qa-gate-flakes` (from `develop` @ `4a45aaf7`)
**Fallback point:** local tag `pre-d74-2026-12-28` on `c1767761` (the plan and Stop 1 brief commit).
**Status:** **COMPLETE** (2026-12-31), merged to `develop` with PR #113 on Matt's OK; not on prod. Stops 1–2 built 2026-12-28;
Stop 3 run and Stops 4–6 built 2026-12-29/30; DEV gates 1 and 3 passed (G9); Stop 7's worker trial kept the DEV gate at
2 workers; Stop 8 on 2026-12-31.

## Outcome

### Scenarios (spec §4)

| # | Result | Where |
|---|---|---|
| G1 | **Met.** One JSON line per request: route pattern, status, total, query and queue ms, the test; no params, tokens or bodies. Logged on every D74 DEV run. | Stop 1; `dev-request_timing.log` in each DEV run's folder |
| G2 | **Met.** `request-timing.md` per run: per-route p50/p95/max, the slowest 20, each failed or flaky test's requests. | Stop 1; Stop 3, gate 1, gate 3 and the trial have one |
| G3 | **Met.** Off in prod and test config; ExUnit `request_timing_test.exs` ("off in prod; on on DEV…", "the test env never turns it on…"). | Stop 1 |
| G4 | **Met.** The measuring run's summary marked every failure known or new; 7268's 14 as known. | Stops 2, 3 |
| G5 | **Met.** The turn payload's ~600 queries were the load; Matt picked option a (2026-12-29). | Stop 3, §3.3 |
| G6 | **Met.** Every part B test and every Stop 6 race passed its repeat run (×10 or ×20). | Stops 5, 6 (Runs) |
| G7 | **Met.** The D39 seed test passes today and at 8 frozen dates, Dec 27 included (7251). | Stop 2 |
| G8 | **Met.** Every `mix test` has its seed in Runs. Stop 6's run 2 failed 3 tests (seed 311102, `Database busy` under load); the replay with that seed passed. | Runs |
| G9 | **Met** (Matt: gate 1 plus one clean rerun after the fixes is the pair). Gate 1 (`83d2d32a`) 1,424 / 0 / 3 flaky; gate 3 (`162eaa24`) 1,435 / 0 / 3 flaky. Gate 2 failed, which led to Stops 6c–6e. | Stop 6, Runs |
| G10 | **Met.** Local run 4 (2026-12-29 21:39, `83d2d32a`): 1,436 / 0 / 0. After the app fixes, the 19:49 `--changed` full run on 2026-12-30: 1,437 / 0 / 0. | Runs |
| G11 | **Count stays at 2.** 3 workers: 7 failed, 8 flaky; the database queue went from 44 % to 61 % of request time. 4 wasn't run. | Stop 7 |

### Success measures (spec §5)

| Measure | Before (hotfix gate, 2026-12-27) | After D74 |
|---|---|---|
| DEV gate failures outside `KNOWN_FLAKES` | 10 failed + 4 flaky (of 24) | **0 failed** in gates 1 and 3; flaky 3 each, none listed at the time (gate 1's fixed in Stop 6c; gate 3's added in Stop 8) |
| Full local run failures | 2 (P123, `d63-fix-1:70`) | **0** (run 4; the 19:49 run after the app fixes) |
| DEV gate wall clock | 147.8 min (production stage 83.3) | 120.0 (53.1) gate 1, 120.4 (57.0) gate 2, 128.5 (58.9) gate 3; 115.0 (51.7) at 3 workers |
| Full local run | about 58 min | 58.2 (run 3), 60.7 (run 4), 61.1 (`--changed`, 19:49) |
| Rerun-and-sort rounds after a DEV gate | 1 every gate | 0 after gates 1 and 3: no failures, so no rerun; the summary marked known and new, and the timing report gave each flaky test's requests |
| `KNOWN_FLAKES` entries | 48 | **35** (Stop 8), each with a D74 note and 5911 or D74 in its source |
| DEV slowness evidence | lost (100-line log) | the timing log for every DEV run and a report for Stop 3, gates 1 and 3 and the trial |

### App changes D74 made

- **The turn page's queries (Stop 4, Matt's option a):** the turn page and the ~20 writes that answer with it load
  once and in bulk; the other turns' totals from the summary build; on hand added up in the database, exactly; an
  index on `brew_turn_checks (brew_turn_id)`. A check-off on the large set went from 1,154–2,418 to 170–176 queries.
  **Seen by people:** used-up lots are out of the turn page's lot lists, except lots the turn or batch uses (Matt; lead
  QA passed).
- **The Scheduler's week in the address (Stop 5, Matt):** `/scheduler?week=YYYY-MM-DD`, replaced on Next / Previous /
  This week; one Back leaves.
- **Back after a delete (Stop 5, Matt):** a Back pressed before the next page has loaded shows "not found", never the
  deleted row (the five pages that share `dropWhenLeft`).
- **The recipe line name box keeps typed text (Stop 6e, Matt):** text typed before the catalog arrives stays, and its
  matches show.
- **The board-settings save queue (P119, Stop 6e):** one save in flight per board; saves made meanwhile go as one with
  the latest values, so an older save can't land last.
- **DEV-only request timing (Stop 1):** on in dev and DEV, off in prod and test.

### Tasks closed at the merge

**5911** (flaky tests), **7268** (the v2026.12.27-2 hotfix gates' 14) and **7251** (the D39 seed test's date window).

### For later (not D74)

- `GET /api/production/batches/:id/pitch_sources`: the slowest route on DEV at 2 and 3 workers (Stop 7).
- `ingredients/d63-stop-1.spec.ts:116`: a test bug (a time-based `[TEST-TEMP]` name against `not.toContainText(' lb')`),
  in `KNOWN_FLAKES` as `clock or date` until the check is fixed (Stop 8).
- The tests that failed only at 3 workers (Stop 7), in case the count is tried again.
- 26 older `KNOWN_FLAKES` entries weren't seen in any D74 DEV run but have no D74 fix, so they stay; the lead decides
  when "not seen" is enough to take them out.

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

## Stop 4: the turn page's queries (spec §3.3, option a)

Brief `prompts/d74_builder_brief_stop4.md`; Matt's pick (2026-12-29) and his step 6 decision (used-up lots,
2026-12-29). Performance only, except step 6 (below), which changes the turn page's lot lists.

**What changed**

- **Load once (step 3):** `BrewDayController.screen/4` runs inside `ReadMemo.run/1`, as the batch page does, so the
  screen and the ~20 writes that answer with it (`reply/5`) read each version, turn's checks and readings once.
  `Ingredients.LotPool` (new) loads every lot the batch's recipes can name (its lines and salts, every turn's,
  and its recipe versions') in one query per table, with on hand in one `put_on_hand/1` call. The line lot lists,
  `CalcInput.product_lots` (the expected lot), `UseOrder` (hop use order) and `TurnCalc.lots_by_id` (drawn lots)
  read from it inside the memo; outside a memo each reads as before (the recipe editor, writes, Draw).
  `Catalog.product_key/1` and `ingredient_key/1` memoized; the continued lots in one query
  (`BrewDay.continued_lots/3`). `CalcInput.build/1` itself is unchanged.
- **Other turns (step 4):** `turn_summaries/2` uses the batch page's summary build (`build/5` with `summary: true`:
  no swap, sugar or bittering prompts), over the page's shared reads. Same three numbers; it still runs each
  other turn's calculation (about 7 queries a turn), rather than a second, separate calculation.
- **Writes (step 5):** a check-off on the small seed 1,761 → 257 queries; at size 1,154 / 2,418 → 170 / 176
  (1-turn / 3-turn).
- **On hand in the database, exactly (step 7):** `Inventory.exact_sums/2` (behind `on_hand_by_lot/1`,
  `Locations.on_hand/1`, and `put_on_hand/1`, which now reads the movements once and adds a lot's location sums).
  See "On hand" below.
- **Used-up lots (step 6, Matt):** see below.
- **Large set (step 8):** `mix rockcut.history_load`. See below.
- **Budgets (step 10):** `test/rockcut_api/production/d74_turn_page_test.exs`.

**Before and after** (`count.exs`, a scratch script: one request through the controller on a fresh copy of the
file, queries counted with the repo's telemetry; DB ms = query + queue time; same machine, quiet; "before" is
`dfec736e` in a separate worktree on the same file):

| Data | Request | Before: queries | Before: DB ms | After: queries | After: DB ms |
|---|---|---:|---:|---:|---:|
| small (golden copy) | 1-turn page, finished (b14 t1) | 1,059 | 51 | 124 | 11 |
| small | 3-turn page, finished (b15 t2) | 3,901 | 171 | 138 | 9 |
| small | 3-turn page, in progress (b6 t1) | 1,820 | 89 | 164 | 10 |
| small | check-off, 3-turn (b12 t1) | 1,761 | 89 | 257 | 14 |
| large (2,000 batches) | 1-turn page, in progress (b2521 t1) | 956 | 218 | 121 | 17 |
| large | 3-turn page, in progress (b2522 t1) | 2,220 | 538 | 127 | 14 |
| large | 1-turn page, finished (b14 t1) | 1,059 | 282 | 124 | 12 |
| large | 3-turn page, finished (b15 t2) | 3,901 | 947 | 138 | 16 |
| large | check-off, 1-turn (b2521 t1) | 1,154 | 296 | 170 | 21 |
| large | check-off, 3-turn (b2522 t1) | 2,418 | 565 | 176 | 24 |

The page at size: 160 KB before step 6 (every used-up lot in the lists), 27 KB after. Before step 6 the large
set's pages were identical before and after the changes (the decoded JSON compared; a check-off differs only in
its own `checked_at`/`added_at`).

**The golden check (step 2):** `rockcut_api/scripts/d74_turn_golden.sh build | save | check` (script
`d74_turn_golden.exs`). `build` copies the dev DB (`sqlite3 .backup`, read only) to
`rockcut_api/tmp/d74_turn_golden/golden.db` (git-ignored) and makes the states the seed lacks through the
controller's own actions; `save` and `check` each run on a fresh copy of that file. **27 cases** (26 turn pages
and one 404): not started (1-, 2- and 3-turn batches, turns 2 and 3 after a started turn 1, so continued lots);
in progress (b6 t1: checks, a spill over two lots, a correction, Source needed ×2, readings in SG, °P and a time,
Change… this turn, an added line, notes, a brink pitch; b7 t2 with a No record pitch; b12 t1 just started);
finished (b7 t1 with every line checked, a lot pitch and its frozen `finish_specs`; the seed's b13–b15); a
recipe-less turn (b1), a packaged one (b5), a split's parent (b9) and a split part (b10, 404); the brewhouse
device and a Brewery manager as the viewer; `?aim=batch_average` on four turn-2 pages; items with 0-on-hand
lots. Skipped fields: **none** (two runs of the same render are identical). It passed before the first change
and after every commit. Since step 6 it compares against the saved files with that step's entries removed and
lists them: 26 entries, 3 lots: `D74-USED` (never drawn) on 14 cases, `D74-OLD` (drawn only by b6) on the 8
b13–b15 cases, and `[SEED] DX-1` (drawn by b6, b13 and b14) on the 4 b15 cases.
The scripts stay in the repo as the next turn-page change's safety net. **After an intended change** to the page,
run `scripts/d74_turn_golden.sh build` (only if the states should change), then `save` to rebuild the saved files,
and `check` to confirm; drop the step 6 filter in `check` (`step6/3`) once the files are saved after it.

**Used-up lots (step 6; Matt 2026-12-29):** the turn page's lot lists (`lots` in the JSON: Change lot, Split
lots) leave out a `depleted` lot unless the batch uses or points to it. The exception list (`LotPool.kept/0`):

- lots drawn by a check (or its correction) on any of the batch's turns;
- lots of any other movement of the batch (`batch_id`: fermentation additions, pitch draws);
- a line's preferred lot: the batch's own lines (every turn's) and its recipe versions' lines;
- the batch's pitches' lots and its planned yeast lot;
- the specs kept at Finish (`finish_specs`) are values by line, not lots, so they add none.

In the JSON only: each line's `expected_lot_id`, `pack_size` and `pack_name` still read the whole list (so no
other field changes); `Draw.item_lots/1`, the draw check (`draw.ex:136`: a correction onto a lot used up since
still works, tested) and Draw's allocation are unchanged; the recipe editor's lists (`CalcInput.product_lots`
outside a turn page, `preferred_lot_id`) still have every lot. The pool adds up on hand only for the lots a page
lists; a used-up lot it doesn't list is taken as 0 (its status says it's at 0 or below, and the page reads no
more of it than "above 0 or not"), so history doesn't grow the page. If a lot's status were ever out of step with
its movements (it's set by `sync_status!` on every movement write), such a lot would be missing from the list
while Draw could still draw from it. **The fermentation screen's lot lists are unchanged**; the same rule could
apply there.

**On hand (step 7): exact, in the database.** SQLite keeps a `DECIMAL` as an INTEGER or a REAL, and Ecto reads a
REAL with `Decimal.from_float/1`, so a plain `SUM` is float arithmetic (0.1 + 0.2 = 0.30000000000000004).
`exact_sums/2` adds up whole millionths instead, but only for rows the database proves are what Ecto reads: an
INTEGER (exponent 0), or a REAL that is the nearest float to `k / 10^d` for d of 1–6 (exponent −d), under 1e9.
A group's result is that integer sum at the smallest exponent, which is what `Decimal.add/2` keeps. A group with
any other row (more decimals, 1e9 and over, TEXT) is read and added up row by row as before. (A whole-number REAL
can't be stored: the column's NUMERIC affinity keeps it as an INTEGER.) Shown by
`test/rockcut_api/ingredients/d74_on_hand_exact_test.exs` (struct equality, so coefficient and exponent too:
0.1 + 0.2, 3-decimal hop amounts, whole numbers, negatives, a 0 sum, 7 decimals, 2e9, no movements) and by a
scratch comparison over every lot of the large set (1,681 lots, 21,688 movements) and the golden copy: 0
differences by lot, by location and from `put_on_hand/1`.

**The large set (step 8):** `DATABASE_PATH=tmp/history_load.db mix rockcut.history_load [--batches 2000]
[--years 8]` (from `rockcut_api`). It copies the dev DB (read only) into `DATABASE_PATH`, which must be set and
must not be the dev DB, and refuses on Fly (`FLY_APP_NAME`), with `ROCKCUT_ENV` `dev`/`prod`, or outside
`MIX_ENV=dev`. `config/dev.exs` takes `DATABASE_PATH` (default unchanged). It adds 2,000 completed batches from
Dec 2018 to Nov 2026 (1–3 finished turns each on the seed's versions 4–7: 3,692 turns, 18,369 checks drawing
oldest lot first, 11,076 readings), with about 50 deliveries a year of each base malt, 15 of other grain, 12 of
each hop and 8 of sugar (1,584 lots: 400 for each base malt, 99% `depleted`), then plans and starts a 1-turn and a 3-turn batch
with two lines checked. **4.6 s to build; 35 MB** (17.9 MB file + 17.3 MB WAL).

**Index (Matt, 2026-12-29):** `brew_turn_checks (brew_turn_id)`, plain, migration
`20261229120000_d74_brew_turn_checks_turn_index.exs` (`down` drops it). The table's three indexes on
`brew_turn_id` are partial (a line, a salt, a client id), so SQLite scanned every check ever made for one turn's.
On the large set (18,369 checks), before → after:

| Query | Plan before | Plan after | Time before | Time after |
|---|---|---|---:|---:|
| a turn's checks (`BrewDay.checks/1`) | `SCAN brew_turn_checks` | `SEARCH … USING INDEX brew_turn_checks_brew_turn_id_index (brew_turn_id=?)` | 0.9 ms | 0.02 ms |
| a batch's earlier draws (`continued_lots/3`) | `SCAN m` (every movement) | `SEARCH c USING COVERING INDEX brew_turn_checks_brew_turn_id_index`, then `SEARCH m USING INDEX inventory_movements_brew_turn_check_id_index` | 1.5 ms | 0.03 ms |

Pages at size, DB ms without → with (two runs each, same counts): 3-turn finished 15.5 → 10.4, 3-turn in
progress 13.5 → 10.6, 1-turn in progress 16 → 13, check-off 21 → 18. `ingredient_lots (product_id, status)` was
not added: the pool reads every lot of the page's ingredients whatever its status (what it skips is their
movements), so it wouldn't be used. **D74 now has a migration.** It only adds an index (no data changes), so
rolling back needs no snapshot: `mix ecto.rollback` (or the previous release, which ignores the index) is
enough. Checked on a copy of the large set: migrate, rollback (the index is gone), migrate again.

**Budgets (step 10):** `test/rockcut_api/production/d74_turn_page_test.exs`.

**Before and after** (`count.exs`, a scratch script: one request through the controller on a fresh copy of the
file, queries counted with the repo's telemetry; DB ms = query + queue time; same machine, quiet; "before" is
`dfec736e` in a separate worktree on the same file):

| Data | Request | Before: queries | Before: DB ms | After: queries | After: DB ms |
|---|---|---:|---:|---:|---:|
| small (golden copy) | 1-turn page, finished (b14 t1) | 1,059 | 51 | 124 | 11 |
| small | 3-turn page, finished (b15 t2) | 3,901 | 171 | 138 | 9 |
| small | 3-turn page, in progress (b6 t1) | 1,820 | 89 | 164 | 10 |
| small | check-off, 3-turn (b12 t1) | 1,761 | 89 | 257 | 14 |
| large (2,000 batches) | 1-turn page, in progress (b2521 t1) | 956 | 218 | 121 | 17 |
| large | 3-turn page, in progress (b2522 t1) | 2,220 | 538 | 127 | 14 |
| large | 1-turn page, finished (b14 t1) | 1,059 | 282 | 124 | 12 |
| large | 3-turn page, finished (b15 t2) | 3,901 | 947 | 138 | 16 |
| large | check-off, 1-turn (b2521 t1) | 1,154 | 296 | 170 | 21 |
| large | check-off, 3-turn (b2522 t1) | 2,418 | 565 | 176 | 24 |

The page at size: 160 KB before step 6 (every used-up lot in the lists), 27 KB after. Before step 6 the large
set's pages were identical before and after the changes (the decoded JSON compared; a check-off differs only in
its own `checked_at`/`added_at`).

**The golden check (step 2):** `rockcut_api/scripts/d74_turn_golden.sh build | save | check` (script
`d74_turn_golden.exs`). `build` copies the dev DB (`sqlite3 .backup`, read only) to
`rockcut_api/tmp/d74_turn_golden/golden.db` (git-ignored) and makes the states the seed lacks through the
controller's own actions; `save` and `check` each run on a fresh copy of that file. **27 cases** (26 turn pages
and one 404): not started (1-, 2- and 3-turn batches, turns 2 and 3 after a started turn 1, so continued lots);
in progress (b6 t1: checks, a spill over two lots, a correction, Source needed ×2, readings in SG, °P and a time,
Change… this turn, an added line, notes, a brink pitch; b7 t2 with a No record pitch; b12 t1 just started);
finished (b7 t1 with every line checked, a lot pitch and its frozen `finish_specs`; the seed's b13–b15); a
recipe-less turn (b1), a packaged one (b5), a split's parent (b9) and a split part (b10, 404); the brewhouse
device and a Brewery manager as the viewer; `?aim=batch_average` on four turn-2 pages; items with 0-on-hand
lots. Skipped fields: **none** (two runs of the same render are identical). It passed before the first change
and after every commit. Since step 6 it compares against the saved files with that step's entries removed and
lists them: 26 entries, 3 lots: `D74-USED` (never drawn) on 14 cases, `D74-OLD` (drawn only by b6) on the 8
b13–b15 cases, and `[SEED] DX-1` (drawn by b6, b13 and b14) on the 4 b15 cases.

**Used-up lots (step 6; Matt 2026-12-29):** the turn page's lot lists (`lots` in the JSON: Change lot, Split
lots) leave out a `depleted` lot unless the batch uses or points to it. The exception list (`LotPool.kept/0`):

- lots drawn by a check (or its correction) on any of the batch's turns;
- lots of any other movement of the batch (`batch_id`: fermentation additions, pitch draws);
- a line's preferred lot: the batch's own lines (every turn's) and its recipe versions' lines;
- the batch's pitches' lots and its planned yeast lot;
- the specs kept at Finish (`finish_specs`) are values by line, not lots, so they add none.

In the JSON only: each line's `expected_lot_id`, `pack_size` and `pack_name` still read the whole list (so no
other field changes); `Draw.item_lots/1`, the draw check (`draw.ex:136`: a correction onto a lot used up since
still works, tested) and Draw's allocation are unchanged; the recipe editor's lists (`CalcInput.product_lots`
outside a turn page, `preferred_lot_id`) still have every lot. The pool adds up on hand only for the lots a page
lists; a used-up lot it doesn't list is taken as 0 (its status says it's at 0 or below, and the page reads no
more of it than "above 0 or not"), so history doesn't grow the page. If a lot's status were ever out of step with
its movements (it's set by `sync_status!` on every movement write), such a lot would be missing from the list
while Draw could still draw from it. **The fermentation screen's lot lists are unchanged**; the same rule could
apply there.

**On hand (step 7): exact, in the database.** SQLite keeps a `DECIMAL` as an INTEGER or a REAL, and Ecto reads a
REAL with `Decimal.from_float/1`, so a plain `SUM` is float arithmetic (0.1 + 0.2 = 0.30000000000000004).
`exact_sums/2` adds up whole millionths instead, but only for rows the database proves are what Ecto reads: an
INTEGER (exponent 0), or a REAL that is the nearest float to `k / 10^d` for d of 1–6 (exponent −d), under 1e9.
A group's result is that integer sum at the smallest exponent, which is what `Decimal.add/2` keeps. A group with
any other row (more decimals, 1e9 and over, TEXT) is read and added up row by row as before. (A whole-number REAL
can't be stored: the column's NUMERIC affinity keeps it as an INTEGER.) Shown by
`test/rockcut_api/ingredients/d74_on_hand_exact_test.exs` (struct equality, so coefficient and exponent too:
0.1 + 0.2, 3-decimal hop amounts, whole numbers, negatives, a 0 sum, 7 decimals, 2e9, no movements) and by a
scratch comparison over every lot of the large set (1,681 lots, 21,688 movements) and the golden copy: 0
differences by lot, by location and from `put_on_hand/1`.

**The large set (step 8):** `DATABASE_PATH=tmp/history_load.db mix rockcut.history_load [--batches 2000]
[--years 8]` (from `rockcut_api`). It copies the dev DB (read only) into `DATABASE_PATH`, which must be set and
must not be the dev DB, and refuses on Fly (`FLY_APP_NAME`), with `ROCKCUT_ENV` `dev`/`prod`, or outside
`MIX_ENV=dev`. `config/dev.exs` takes `DATABASE_PATH` (default unchanged). It adds 2,000 completed batches from
Dec 2018 to Nov 2026 (1–3 finished turns each on the seed's versions 4–7: 3,692 turns, 18,369 checks drawing
oldest lot first, 11,076 readings), with about 50 deliveries a year of each base malt, 15 of other grain, 12 of
each hop and 8 of sugar (1,584 lots: 400 for each base malt, 99% `depleted`), then plans and starts a 1-turn and a 3-turn batch
with two lines checked. **4.6 s to build; 35 MB** (17.9 MB file + 17.3 MB WAL).

**Index (optional):** not added. `ingredient_lots (product_id, status)` wouldn't help: the pool reads every lot
of the page's ingredients whatever its status (what it skips is their movements). What the counts did show:
`brew_turn_checks` has no index on `brew_turn_id` alone (its three indexes are partial), so SQLite scans the
checks table (or the movements) for a batch's checks: about 2–3 ms at 18,000 checks, and growing with history.
`CREATE INDEX … ON brew_turn_checks (brew_turn_id)` took that query under 0.1 ms in a scratch copy. A migration,
so left to the lead.

**Budgets (step 10):** in `d74_turn_page_test.exs`, counted over the whole request (auth included) on small
test data: a 1-turn page **124** (measured 99), a 3-turn page (turn 3 after two finished) **146** (117), a
check-off **175** (140). The same tests on `dfec736e`: 343, 1,337 and 416.

**Left as they were:** `TurnPitches.stock_lots/0` (the yeast lots, one bulk read of its own) and the remaining
fixed tail of about 100 small reads (users, events, the brew-day step, settings), which don't grow with lines,
turns or history. Out of scope and untouched: the fermentation page, the task boards, the Gantt, the batch list.

**Checks:** the golden check 27 / 27 on the final commit. ExUnit twice before the index and twice after it (Runs
table). `mix compile --warnings-as-errors` clean. No UI change, so no `pnpm` checks. Playwright, the turn-screen
specs (`d66-brew-turn`, `d66-readings`, `d66-yeast`, `d72-*`, `d69-ferm-screen`: 12 files) at 4 workers, once:
104 / 104 (Runs table).

**Commits:** `675f3620` (the saved output and check; `DATABASE_PATH`), `856b1449` (load once: `ReadMemo`,
`LotPool`), `b12826e7` (other turns' totals), `c1ef70b2` (on hand exactly), `e7586f1a` (step 6, used-up lots),
`43e37426` (budgets), `96d31041` (`mix rockcut.history_load`), `bfb50c48` (the index).

---

**Lead local QA of the picker (2026-12-29, decision 4):** a scratch spec (not committed) at tablet 800×1154 and
phone 360×780, as brewer1: one hop with lots L1 (2 lb), L2 (2 lb) and L3 (30 lb); batch X used up L1, batch Y used
up L2. On Y's turn screen, the whirlpool line's "Change lot or split lots…" picker listed Use order, L2 (0 lb on hand,
drawn by this batch) and L3 (30 lb), and not L1; the split list showed L2 and L3 only. The JSON matched (Y: L2 and L3;
X: L1 and L3). Screenshots looked right. **Recipe editor:** it has no lot picker; its line stats show the expected
lot, which has always been the first lot with stock (`CalcInput.read_product_lots/2` filters on hand > 0, before and
after Stop 4), so it was not affected. Result: pass.

## Stop 5: known races (spec §3.4) and two app fixes (Matt)

Built 2026-12-29 (brief `prompts/d74_builder_brief_stop5.md`). Each race: its cause from the failed runs'
traces, a fix in the test unless the race was in the app, and a repeat run (`--repeat-each`, at 4 workers unless
the project runs at one). Every run is in the Runs table. The scratch specs named below were never committed and
are deleted.

| Test | Cause | Fix | Repeat run | `KNOWN_FLAKES` |
|---|---|---|---|---|
| `ingredients/d63-fix-1.spec.ts:70` (Back after deleting, 5 pages × 2 widths) | Route pages are lazy chunks (D66 Stop 0). React Router v7 changes routes in a transition, so while the list page's chunk loads, the detail page stays mounted (hidden, not unmounted) and still watches its row; `dropWhenLeft` waits for no watchers. A Back in that time drew the deleted row from the cache, with no read (run 2's snapshots: the brand and the ingredient pages after Back; the trace: no GET after Back). Proven with a scratch spec holding the Brands list chunk back 2 s: Back at once kept the cached brand, 3 of 3. | The test waits for the detail page to be unmounted (`includeHidden: true`) before Back (`7f11b11c`, `db49e97b`), and the app no longer shows the row (app fix 2 below). | 100/100 (×10, 4 workers), twice; the whole file ×5 after app fix 2: 110/110 | out |
| `production/d48-fix-cycle-4.spec.ts:29` X2 | `dragToLane` pressed at a box read once; after the refused drop, the snackbar and the refetch's re-laid rows could take the press (the D71 P55–P57 shape). The repeats then showed a second race: another worker's new tank re-lays the rows after the pointer reaches its row, so the hint named the other worker's `Q1SE` (2 of 10). | `dragToLane` presses only where the bar is the topmost element (`topmostPoint`, shared with `dragBy`) and checks that the press lifted the bar (its transform and shadow change; a 0-day move in its own row has no hint, so the hint can't be the check). X2 reads each hint with the pointer kept on its row (`keepOnLane`, re-aimed when the row moved). | 0/10 (my first check waited for a hint), 8/10, then **10/10** | out |
| `production/d49-clean-not-sanitized.spec.ts:99` P123 | The click on the CIP tank option highlighted it but didn't choose it (the trace: the menu still open, `cip-tank-6` taking the next click); the list is long and other workers add tanks. | `pickOption` (from `pickBrand`): focus the option, Enter, then check that the menu closed and the select shows it, else try again. | 10/10 | out |
| `d58/sweep.spec.ts:85` S16 | `openScheduler` stepped 47 weeks with Next, a burst of week reads (500s on DEV in D64; failed on DEV in D72). | Matt's app fix 1 (`?week=`); `openScheduler` opens every week by address and waits for that week's shifts and events reads (`18207b9d`). S16 now takes about 3 s. | 10/10 (×10, 1 worker: the `d58` project runs at one) | out (Matt) |
| `brewery/task-board-tasks.spec.ts:307` S16 (two people move one task; the brief's `:345` was its line in D72) | Not a Scheduler test. On DEV (D72) the boards' tasks read after the reload took 4.3–4.6 s, and the card check's 5 s ran from the reload. | `reloadBoard`: reload and wait for the board's tasks read, then check. | 10/10 locally; the race is DEV's, **proven on DEV only in Stop 6** | never listed |
| `tasks/task-board-follow-ups.spec.ts:153` S123 | The password save checks the old password and hashes the new one: on DEV each hash took about 2.6 s (user create 2.6 s, sign-in 2.8 s in the trace), and the save had no answer at the 5 s check. | Wait for `POST /api/session/password` and its 200 before the check. | 10/10 locally; **proven on DEV only in Stop 6** | kept, note updated: out once the Stop 6 DEV gates pass it |
| `brewery/task-board-phone.spec.ts:615` S74 | Not stuck: the screencast shows the page still auto-scrolling toward Future (Sun 1/3 → Fri 1/8 in 8 s) when the 20 s ran out. The board was two weeks long, with every unfinished seed task (seeded days before) and warning cards. | The board opens on today only (`?from=&to=`), so Future is just below today's list. | 10/10 | never listed (S73's entry, `:573`, stays) |
| `ui/d52.spec.ts:239` 4232 | `scheduler/events_manager.spec.ts:72` S2 (`@smoke`) publishes barMgr's week 4 in parallel, and 4232 used week 4: its draft got published. | Its own week, week 2 (no spec publishes or deletes it; S1 only adds a draft there). | 4232 10/10 with S2 ×10 alongside (3 S2 copies failed on each other's week 4, a repeat-only collision) | out |
| `ui/schedule.spec.ts:121` S160 | A new person gets `schedule_order` 0 and sorts by name just below the first row; other specs make and retire schedulable `[TEST-TEMP]` people, and the test compared the whole roster. | `rowNames` leaves out `[TEST-TEMP]` rows; the personas' order is still compared in full. The moves never cross the spot where new people land. | With a scratch "churn" spec making and retiring a person every 2 s: the old spec 0/5, the new one 30/30 (S160, S161, G4 ×10; 1 worker, as the serial group's copies would reorder the same roster) | out |
| `timeoff/dev-fixes.spec.ts:214` D7 (part B) | A test bug: it expected this week's label to carry no year, but Dec 28 – Jan 3 says both years. Early in January, next year was also over the 365 days time off may be ahead. | `checkNewYearWeekLabels(page, todayKey)` (`timeoff/helpers.ts`) works out every label from the date: this week (both years when it spans New Year), each step to the week across next New Year (each label waited for), and the week after. The agenda day is Jan 5 next year, or Jan 1 when Jan 5 is too far (only Jan 1 of a leap year has neither, and skips that part with a note). The app's label rule is unchanged. | Browser clock frozen (scratch spec) at Dec 27, 28, 29, Jan 2, 3, 4, 5, Jun 15, Dec 31 2028 and Jan 1 2029: 10/10; the real test today, Dec 29: 3/3 | never listed |
| `ingredients/d64-scenarios.spec.ts:242` (gen 4 onto gen 2) and `:193` (co-ferment) | The harvest and pitch dialogs are `phone` FormDialogs (at every width): closing one takes its history entry off with `history.back()` a tick later, which aborted a `page.goto` sent in between (`net::ERR_ABORTED`, local runs 1 and 3; 3 ms after the goto in run 3's trace) and sent the tab back to the Gantt (D70 DEV run 1's `:182` note: the same race). | A `goto` that waits for the closed dialog's entry to come off, on every page change in the file. | 20/20 | `:182` out |
| `d58/sweep.spec.ts:36` S15 (found in the final run) | Not a race: shared state left behind. `task-board-tasks` S7 opens a second page as the **original** brewer1 (`authFileOf`, D71) and sets its View to My tasks; the file's `resetBoardSettingsAroundEach(['brewer1'])` resets `authFile('brewer1')`, which in `brewery-board` is the worker's copy. So the original brewer1 kept My tasks, and d58 (stage 6, as the original brewer1) drew only brewer1's own cards: S15's unassigned task was in the board's read but not on the page (a probe). It fails whenever S7 runs before it in one run. | `resetBoardSettingsAroundEach(others, originals)`: `originals` are reset as the original accounts (under the same per-token lock); S7's file passes `[], ['brewer1']`. | `task-board-tasks` then `d58/sweep` in one `pnpm e2e` run: 32/32 (before: S15 1/1 in the final run, then 5/5 in the file ×5 after it) | never listed |
| `ingredients/hops.spec.ts:51` H1 and `ingredients/d64-local-qa.spec.ts:323` gap 25 | Both failed in local runs 1 and 2 (a sleeping Mac, a low battery), passed in run 3. | No change. | 20/20 | never listed |

**App fix 1, the Scheduler's week in the address (Matt, `de24497f`):** `/scheduler?week=YYYY-MM-DD` opens the
week holding that day (Monday to Sunday, as before). Next, Previous and This week write the week's Monday to the
address with `replace`, so there's no history entry per week and one Back leaves the Scheduler. No `week`, or one
that isn't a real date, opens this week and leaves the address as it is. The week stays in the page's state (two
quick Next presses still move two weeks). `mondayOfWeekParam` in `lib/datetime.ts`, with vitest cases;
`scheduler/week_url.spec.ts` (Wednesday → its week, Next/Previous/This week and the address, reload, one Back
leaves, three kinds of bad or missing week): 20/20 (×5). **Changes what a person sees:** the address now
carries the week, and a link or reload opens that week.

**App fix 2, Back after a delete (Matt, `4ed3ac09`):** the cause is above (d63-fix-1). It was the detail page,
not a list, that showed the deleted row: lists are invalidated on delete. The fix is in `dropWhenLeft`, which all
five pages share through `useApiDelete` (and the Gantt's batch delete): when it has to wait (the page still watches
the row), it also follows the address at the history itself (the router's push and replace, and Back or Forward).
A React effect can't do it: none runs while the router's transition waits for the chunk (tried first: 0 of 30).
Leaving the page only marks the row; when the address comes back to that page, the row is reset
(`resetQueries`), so the still-mounted page is told, reads it, gets the 404 and says "not found". Leaving doesn't
drop it, since the page may draw once more on its way out and would then read it (a 404 on its way out, which
the D63 test forbids; a probe that dropped it on leaving showed exactly that read). The batch page already said
"This batch was deleted" in this case from the tab's own delete record (D66 Stop 1, 13a), without a read. Tests:
vitest (`d63Fix1.test.ts`, the address followed through a stubbed history) and a new d63-fix-1 group, "Back before the
list has loaded", for all five pages at both widths. It holds the list chunk back 2 s, with service workers
blocked so the hold works on DEV too, checks that the detail page is still mounted, and expects "not found" after
Back, with one read (none for batch). It failed 4/4 (brand and ingredient) with the address watch turned off,
and passed 110/110 for the whole file ×5 with it. **Changes what a person sees:** a Back pressed before the next
page has loaded now shows "not found" (after a short load) instead of the deleted row.

**`KNOWN_FLAKES`:** 63 → 56. Out: d63-fix-1 "Back after deleting", X2 (`d48-fix-cycle-4:29`), P123
(`d49-clean-not-sanitized:99`), 4232 (`d52:239`), S160 (`schedule:121`), `d64-scenarios:182` and d58 S16. Kept:
S123 (its note says what was found; out after Stop 6). S131's entry moved to `:336` (S123's wait added 4 lines
above it). `pnpm e2e --changed --dry-run`: the self-check passes.

**Checks:** `pnpm typecheck` clean; `pnpm lint` 0 errors (695 warnings, as before); vitest 99 files, 965 tests.
No API change, so no ExUnit. The final run of every spec file changed in Stop 5, plus every caller of
`openScheduler`, `dragToLane`, `dragBy`, `pickBrand` and `pickOption` (38 files, `pnpm e2e --workers=4`): 314 / 315, the one failure d58 S15 (above, fixed in `0b2d2c9e`; its proof run is in Runs).

**For the lead:** S123 and board S16 are DEV races: Stop 6 shows them. A process slip: one short debug probe (1 test) ran without a herdr tab; the
rest each had their own.

**Commits:** `7f11b11c`, `db49e97b` (d63-fix-1), `ae7bea48`, `15dd02e3` (X2, P123), `98d41667` (board S16),
`18ec8a45` (S123), `f2e986ea` (S74), `79e8dec7` (4232), `e5a65a45` (S160), `68f94f4b` (D7), `37b47d6f`
(d64-scenarios), `de24497f` (app fix 1), `18207b9d` (`openScheduler` by address), `4ed3ac09` (app fix 2),
`b2141674` (`KNOWN_FLAKES`), `0b2d2c9e` (S7's original brewer1).

**Lead local QA of the two app fixes (2026-12-29, decision 4):** a scratch spec (not committed) at phone 360×780
with the service worker off, run with `week_url.spec.ts` and `d63-fix-1.spec.ts` at 4 workers: 28 passed.
Scheduler: two Next presses moved "Dec 28, 2026 – Jan 3, 2027" to "Jan 11 – 17, 2027" with the address
`/scheduler?week=2027-01-11`; that link opened the same week in a fresh tab; one Back left the Scheduler.
Back after a delete: a brand deleted with the brands list held back 2.5 s, then Back at once, showed "This brand was
deleted" with no Delete button, never the brand. Screenshots looked right. Result: pass.

## Stop 6: the local gate (G10)

The lead's full local run on a fresh reseed (2026-12-29 17:44, `2dca2fdc`): 1,430 passed, 4 failed, 0 flaky,
64.1 min. The four passed alone at 4 workers (4/4, 20.6 s), so they're races under full-run load.

### Stop 6 fixes

Built 2026-12-29 (brief `prompts/d74_builder_brief_stop6.md`, items 1–5). Each cause comes from the failed run's
trace (`e2e-results/20261229-174423/stage-N/…`), so the old code wasn't rerun to reproduce it. Every fix is in the
test, with 20 repeats at 4 workers. No app change.

| Test | Cause | Fix | Repeat run |
|---|---|---|---|
| `production/d69-yeast.spec.ts:122` PITCH | The click on `ferm-pitch-strain-option-110` came while the menu's Grow transition was still running (the trace: "element is not stable", then a click at y 457 where the first pitch's had been at 534). The option moved between mousedown and mouseup, so the click went to the list: nothing was picked and the menu stayed open. The options under the next click changed (102 → 109 → 107) as the menu finished growing, and they took every click for 90 s. | `pickOption` / `menuOpened` / `transitionsDone` in `regression/settle.ts`: wait two frames, then for the popover's transitions (`getAnimations`) to finish before the option is clicked, then check that the menu closed. `addPitch` uses it. | ×20: 40/40 with PLUG DUMPS |
| `production/d69-yeast.spec.ts:166` PLUG DUMPS AND HARVESTS | The same race in the Harvest dialog's Strain select (a multiple select): the option click didn't tick the strain, Escape closed the menu, and Save was refused with "Pick the strain" (the failure snapshot), so the dialog stayed open. | `fillHarvest` (`production/yeast.ts`): the brink through `pickOption`; the strain after `menuOpened`, then `aria-selected="true"` before Escape and a closed menu after it. | ×20 (above) |
| `recipes/carry-ins.spec.ts:122` e (now `:123`) | **The test, not the app.** "Is Settings showing?" was asked at 2.32 s, before `/api/me` came back (2.33 s), so no nav had rendered yet. The test then clicked Brewery and clicked Settings 0.01 s after that click ended, while `/api/departments` and `/api/channels` had just arrived and Brewery's Collapse was still opening. The trace shows no navigation at all: the URL stayed `/`, no BrewerySettingsPage chunk loaded, and there was only one `/api/me`, so no capability re-read. A route guard couldn't send it Home anyway: the nav and the routes read the same `capabilities.modules` in one render. | Wait for `/api/departments` and the Brewery heading, ask about Settings only then, and wait for the nav's transitions (`transitionsDone`) before clicking Settings. | ×20: 20/20 |
| `ingredients/d64-local-qa.spec.ts:323` gap 25 | No step hung. The trace shows 30.6 s of steady work: three scenarios, each with two people, so six full `page.goto('/ingredients/brinks')` at about 2.3 s each under load, plus menus. The 30 s budget ran out at the last check (`brink-history-entry-82` count 0, at 268.12 s for a start at 237.56 s). Alone it fits, which is why Stop 5's repeats passed. | Split into three tests (Edit, Delete, Remove), each with its own brink, harvest and manager page, closed in `finally`. Same steps and checks; no timeout raised. About 15 s each at 4 workers. COVERAGE: LQ "gap 25" (3) → (5). | ×20: 60/60 |
| `brewery/task-board-tasks.spec.ts` (item 5, Matt) | Stop 5's file-level `resetBoardSettingsAroundEach([], ['brewer1'])` made all 13 tests take the original brewer1's shared lock. **Only S7 touches the original's settings** (`authFileOf('brewer1')`, View → My tasks). The other tests use this worker's copies (`authFile`); S6b's brewer1 is the copy. | File level back to plain `resetBoardSettingsAroundEach()`. S7 goes in a describe "the original brewer1" with the new `resetOriginalsAroundEach(['brewer1'])` (`boardSettings.ts`), which locks and resets only the originals. A second `resetBoardSettingsAroundEach` there would re-take the worker's own lock. | `task-board-tasks` + `d58/sweep` at 4 workers ×5: 155/155, S15 5/5 (no leak) |

**task-board-tasks time** (summed test durations, from the runs' JSON): 143 s in local run 3 (before Stop 5's lock),
303.3 s in the lead's 17:44 run, and **150.6 s** after (the changed-files run below, at 4 workers with 8 other files).

**Checks:** `pnpm typecheck` clean; `pnpm lint` 0 errors (695 warnings, as before); vitest 99 files, 965 tests.
No API change, so no ExUnit. The final run of every changed spec file, plus every caller of `fillHarvest` (9 files):
76/76. `node scripts/selector-log.mjs --check` was already stale before Stop 6 (41 unmarked D69/D72 rows, 1 dropped
`brew-log.spec.ts:179`). Stop 6 only moves rows in it, so the log isn't refreshed here.

**Process:** one run of the changed files was stopped with Ctrl-C after 6 tests and relaunched: zsh didn't split the
file list, so the tab had no log for pwwatch. That run isn't a result.

**Commits:** `2d6ee121` (menu picks; PITCH, PLUG DUMPS), `16757ef2` (carry-ins e), `ae4ee9cd` (gap 25 split),
`97ba86dd` (S7's lock).

**Stop 6b** (brief `prompts/d74_builder_brief_stop6b.md`). The lead's rerun at `4f63f742` failed one test:
`ingredients/d68-stop-0.spec.ts:197` (now `:193`, Stop 0b, `breweryDevice`). It's carry-ins e's race in another copy
of the same nav code. The trace shows "is Ingredient Library showing?" asked at 2.28 s, before `/api/me` came back
(2.29 s), so there was no nav yet. Brewery was clicked once the nav rendered, and Ingredient Library 0.1 s after that,
while the section was still opening. The page stayed on `/tasks/brewery`, where the device's `/` had already sent it.
**The test, not the app:** the nav and the routes render together, the redirect runs right after, and nothing
undid a click. Fix: one helper, `openNavItem(page, section, item, { from, phone, toggle })` in
`tests/regression/nav.ts`. With `from` it waits for `/api/departments` across the goto. It then waits for the
section heading, for the URL to stay the same across two paints, and for the nav's transitions. It opens the
section only if the item isn't showing (`toggle` always clicks the heading and checks the item appears), waits for the
transitions again, and clicks. Callers keep their URL checks. Thirteen sites use it: `recipes/helpers.ts`
(`openRecipes`), `carry-ins` e, `brands-settings` ×2, `refusals`, `stop7` ×2, `list`, `brew-log`, `d68-stop-0`,
`d66-deleted-batch` (on a page already loaded, no `from`), and `d50-brewhouse-device` and `d63-stop-3` (`toggle`,
from `/tasks/brewery`; they test that the heading opens its pages). The brief names `d63-stop-3:278` as inside a loop,
but it isn't (the loop below it runs API PUTs). No site is left alone. `KNOWN_FLAKES` lines moved:
`brands-settings` 86 → 83, `brew-log` 64/162/172/221 → 65/163/173/222. `pnpm e2e --dry-run` exits 0. Repeat: `:193`
×20 at 4 workers, 20/20. Every changed spec file in one tab, in the gate's grouping (production + ingredients at 4
workers, then the whole `recipes` project because every file there uses `recipes/helpers.ts`, then `d63-stop-3`;
`recipes` and `ingredients-solo` are 1-worker projects): 27 + 79 + 19 = 125/125. `pnpm typecheck` is clean, `pnpm lint`
has 0 errors (683 warnings, down from 695), and vitest passed 965. No ExUnit. Commit `6ad70ce1`.

**Stop 6c** (brief `prompts/d74_builder_brief_stop6c.md`). Two DEV gates at `83d2d32a` (2 workers, reseeded before
each): gate 1 passed (1,424 / 0 / 3 flaky, 120.0 min) and gate 2 failed (1,429 / 2 / 6 flaky, 120.4 min). Each cause
below comes from the DEV trace. Every fix is in the test; no app change.

- **1. `task-board-range:86`** (the gate 2 failure). The trace doesn't match the brief's reading. The viewport was 7,072 px
  tall and the "empty end" point (339, 5221) was on screen, inside the Unfinished column. The cause was the **slant** before it:
  from today's card (501, 3489) to the late card (339, 5017) in 20 steps. With 47 cards in Unfinished, the grid's two rows
  stretch to Unfinished's height, so that line ran down through row 2's first day column, **Wed 1/6**. The placeholder moved
  there. Over Unfinished, which isn't a list it may land in, the collision code (`SortableLists.tsx` `detect`/`landing`) keeps
  the last spot, so it stayed in Wed 1/6. Fix: go straight across from today's list into Unfinished at a height
  inside both, then down inside Unfinished to the late card and its end. Same checks. It didn't reproduce locally: with 50
  overdue (+5, +40 today) the next week's Wednesday list starts below the slant (old code 10/10 twice). Proof: 50 overdue
  `[TEST-TEMP]` + 5 today, ×10: 10/10; plain ×20 at 4 workers: 20/20. The crowd was deleted by id (`deleted 55`).
- **2. `task-board-daily-items:181` (G4).** "route.fetch: Test ended": a board read was still in flight when the test
  ended. Fix: `page.unrouteAll({ behavior: 'ignoreErrors' })` at the end of every test whose route calls `route.fetch()`:
  G4, `task-board-dashboard` S35 (in its `finally`), `d52` draft stripes, `d63-stop-3` "no Last changed", `timeoff/manager`
  M8, `qa-fixes` minor 6 (both modes), and `d69-batch-page` typed-before. Left alone: `d69-ferm-screen`'s
  `dropFirstCheckAnswer`, whose one fetch ends before the abort the test waits for. G4 ×20: 20/20.
- **3. `task-board-recurring:367` (S62).** 30 s timeout. The trace: the two 120-day `occurrences` reads after the save are
  8 board GETs at 1.1–4.6 s each on DEV (about 18 s), and the time ran out in the last one. Fix: `test.slow()`, with a
  note. ×20: 20/20.
- **4. `d64-local-qa:163` (gap 15).** **Not the race the brief suspected.** The dialog drops the row only after the DELETE
  resolves and History is read again (`BrinkDialogs.tsx` `removeCount.mutateAsync`, `useApiDelete` invalidates on success).
  The trace shows a 30 s timeout at 30.00 s, at the Delete. The afterEach then un-checked the harvest step (31.58 s) while the body
  was still running, so the `brink()` read (31.94–33.82 s) said `recount_due: false`. The time went on about 15 s of
  API setup on DEV and four History opens at 2.4–2.9 s each. Fix: `test.slow()`, with a note. ×20: 20/20.
- **5. `recipes/stop7:276` (S7c gap 26).** **The app: not changed, `LEAD:` below.** The failure snapshot's grist box
  says "[SEED] Sample 2-Rowstal": the typed "Cry" was wiped and "stal" added after. `/api/ingredient_products` came
  back mid-typing (requested about 4.8 s, typing 4.86–5.11 s). Before the catalog loads, a line's option is a placeholder
  (`key: x<line id>`, `sectionColumns.tsx` `optionFor`). With the catalog it is the product's key, so `PickerCell`'s
  `current` changes, MUI resets the input (`reason: 'reset'`), and `setTyped(null)` drops the search. Someone who
  types into a line before the catalog arrives (a slow network) loses what they typed.
- **6. D69 board-step leftovers.** The gate 2 Unfinished card held the steps of two batches: `D69 Checks #69313680`
  (`d69-readings:256`, which failed there) and `D69 Device #69313677` (`d69-ferm-screen:378`, flaky there). In both, the
  afterEach's own API calls failed (`read ETIMEDOUT`, then `ECONNRESET` on `undo_start`). It threw before
  `made.cleanup()`, and Playwright's new worker after the failure had no ids. All six `d69-*` specs share that
  afterEach shape (`d69-batch-page`, `d69-dev-fix-3`, `d69-ferm-screen`, `d69-og`, `d69-readings`, `d69-yeast`). Fix:
  the undo runs once more if it throws (it reads everything again, so a second pass is safe), and `made.cleanup()` and
  the rest run in a `finally`. Same ids, own rows only. Proof: the six files' local run (in the changed-files run below)
  and the API list of Unfinished: 12 cards and 0 `[TEST-TEMP] D69` before, 12 and 0 after. Locally the error path
  doesn't run (no dropped connections); Stop 6d's retry covers the call itself. `KNOWN_FLAKES` lines moved:
  `d69-readings` 256 → 265, `d69-ferm-screen` 324/378 → 333/387. `pnpm e2e --dry-run` exits 0.

**Checks:** `pnpm typecheck` clean; `pnpm lint` 0 errors (683 warnings, as in Stop 6b); vitest 99 files, 965 tests;
`--dry-run` exit 0. Assertion counts unchanged (item 1's moves changed, no expect removed). No raw timeouts. Every changed spec
file once at 4 workers (`--no-deps`, the files' own projects): 163/163, 7.3 min. No ExUnit.

**Commits:** `b1cb09e7` (item 1), `be37300c` (item 2; it also carries `d69-batch-page`'s afterEach change from item 6,
because that file has both), `3bc822d8` (item 3), `30397b89` (item 4), `fc60edb9` (item 6), `46868515` (`KNOWN_FLAKES` lines).

**Stop 6d** (brief `prompts/d74_builder_brief_stop6d.md`, Matt: retry once, all methods, log each). **Cause:** DEV gate 2
had 9 spec API calls fail with `read ETIMEDOUT`, in three bursts on both workers, and none of them reached the app.
These were connections dropped between the Mac and Fly on the long-lived per-worker clients.
**Retry rule** (`tests/config/e2eTag.ts` `tagRequests`, so every spec client gets it): if a call (`get`, `post`, `put`, `patch`,
`delete`, `head`, `fetch`) throws an error whose message matches `ETIMEDOUT`, `ECONNRESET` or `socket hang up`, it is
made once more with the same URL and options. An HTTP answer of any status is returned as before, and a second failure
throws the second error unchanged. **Log line**, on stdout: `[api-retry] <METHOD> <path> after <code> · <test tag>`.
The path drops its query string, and the calendar feed's `/api/calendar/<token>` shows as `/calendar/[token]`. No
headers. **Runner:** the children's stdout goes straight to the terminal (`stdio: 'inherit'`), so the runner can't read
it without changing the live line reporter. Instead `scripts/e2e.mjs` sets `E2E_API_RETRY_LOG=<results>/api-retries.log`,
each retry also appends its line there, and the summary prints `API retries: N` under Totals (0 when none). **Other
clients** (`request.newContext` and the `request` fixture): three weren't tagged, and all three now are:
`auth.setup.ts` (the token check), `scheduler/calendar_feed_rotation:97` (the feed link) and
`ideas/boards-scenarios:551` (the temp person, now `apiWith`, disposed). None is left. **Proof** (throwaway, deleted;
a node HTTP server and a spec with their own config in the scratchpad, outside the gate):
- A server that destroys the first connection: POST, `fetch` with `method: 'patch'` and a `/calendar/<token>` GET each
  got the second answer, with one line each ("after socket hang up", the token masked) in stdout and the file.
- A 500: one hit, no line.
- A server that drops both: one retry, then `apiRequestContext.call: socket hang up` thrown, 2 hits.
- 3/3 passed.

ETIMEDOUT can't be made locally; the same check matches it.

**Runs:** the changed spec files through the runner (setup, `calendar_feed_rotation`, `boards-scenarios`) at 4
workers: 42/42, `API retries: 0`. `production` at 4 workers through the runner: 421 passed, 3 failed, `API retries: 0`,
20.7 min:
- `gantt:46` and `:64` failed on the stale local seed. The seed's Set temp step was dated Dec 29 and now reads late,
  as in the 2026-12-28 run 2. The local DB wasn't reseeded today.
- `d66-brew-turn:216` read `turn-line-null` (the screen read before Start saved its lines, under load). Alone ×10 at
  4 workers it passed 10/10.

No retry ran in either run, so no call behaved differently. **Checks:** `pnpm typecheck` clean, `pnpm lint` 0 errors
(683 warnings), vitest 965, `pnpm e2e --dry-run` exit 0. **Commits:** `4fa024b9` (retry, log, runner count),
`09d97fb9` (the three clients).

**Stop 6e** (brief `prompts/d74_builder_brief_stop6e.md`, Matt: fix the app for `stop7:276`). **Cause:** before the
catalog arrives, a recipe line's name box gets a placeholder option keyed `x<line id>` (`sectionColumns.tsx` `optionFor`).
When `/api/ingredient_products` lands, the key changes to the product's, MUI Autocomplete sees a new value and resets
the input (`reason: 'reset'`), wiping what was being typed. Every section uses the one `nameColumn`, so the only
`PickerCell` uses are a line's name and the empty Add box; no other placeholder key. **Fix** (`src/pages/recipes/cells.tsx`
`PickerCell`, the decision in `pickerTyped.ts` `nextTyped`): a `reset` while the box is focused, has typed text and
wasn't caused by a pick keeps the typed text; a pick, blur, Esc and the empty Add box behave as before. **Tests:**
vitest `pickerTyped.test.ts` (6 cases; there's no DOM vitest setup, so the decision is a pure function); Playwright
`stop7.spec.ts:304` holds the first catalog request with `page.route`, types "Crystal", releases it: the text stays,
focus stays, the pull-down shows Crystal matches; Esc puts the name back and nothing is sent; `unrouteAll`
`ignoreErrors`. With the keep switched off it fails (the name comes back). `stop7:276` unchanged. **Runs:** the new test
and `:276` ×20: 40/40 (recipes runs at 1 worker, its cap). Local DB reseeded first (`mix ecto.reset`, DB backed up)
in the lead's `api` pane. `pnpm e2e --changed` (full suite from `develop...HEAD`): 1,436 passed, 1 failed, 3 skipped,
`API retries: 0`, 74.6 min; the failure is `d48-toolbar:62` (P119, Gantt Tanks carets, a 30 s timeout in the expand
`toPass`), not from this change, left as is. **Checks:** typecheck clean, lint 0 errors (687 warnings, +4 from the new
test), vitest 971, `pnpm e2e --dry-run` exit 0. **Commits:** `a1f57672` (fix + vitest), `a37f2530` (Playwright).

**Stop 6e, P119** (`d48-toolbar:62`, the `--changed` run's failure; Matt: fix it). **Causes, two:**
- **Time:** about 29 setting saves, a reload and a caret click per closed tank, one at a time, take 21–28 s at 4
  workers (about 11 s alone; 41 earlier results). It ran out the 30 s on 2026-12-28 (35.9 s) and 2026-12-30 (37.7 s,
  no step stuck). `test.slow()` with that reason.
- **The app:** with `test.slow()`, ×20 was 17/20. All 3 failed at the second "Your selection" check, after the
  reload: tank 1 reopened, tank 2 didn't. The trace shows `{"mix":["1"]}` (2.45 s) finishing after
  `{"mix":["1","2"]}` (1.3 s), so the server kept the older mix. `saveBoardSettings` sent one PUT per change and let
  them overlap, on every board (the Gantt's tanks, mix, view and Label by, the ingredient display choices, the task
  boards' views).

**Fix** (`src/lib/boardSaveQueue.ts`, used by `useAuth` `saveBoardSettings`): one save in flight per board. A save made
meanwhile waits, and saves made meanwhile go as one, each key with its latest value. The server merges a save's keys
(`Accounts.save_board_settings`), so one merged save stores what the separate ones would. Each caller's promise settles
with the save that carried its values, so the callers' Not saved and carry-over clearing work as before. The optimistic
local state and the refresh write log are unchanged. Boards don't wait for each other. **Tests:** vitest
`boardSaveQueue.test.ts` (4 cases, a fake server that applies a save when its answer comes); with the wait switched off,
the two ordering cases fail. **Runs:** P119 ×20 at 4 workers 20/20 (25–27 s each). Full `--changed` run after (Matt approved): 1,437 passed, 0 failed, 0 flaky, 3 skipped, 61.1 min, **PASS**.
**Checks:** typecheck clean, lint 0 errors (687 warnings), vitest 975, `pnpm e2e --dry-run` exit 0. **Commits:**
`cb11efff` (`test.slow()`), `445444c2` (fix + vitest).

## Stop 7: the worker trial (spec §3.7, G11)

The lead's run: DEV at `162eaa24`, the same DEV size as the gates (spec §3.7), then
`E2E_TARGET=dev pnpm e2e --workers=3` from 00:02 on 2026-12-31. **1,413 passed, 7 failed, 8 flaky, 12 skipped,
115.0 min**, API retries 0. Two failures were outside `KNOWN_FLAKES` (`d66-own-recipe:125`, `d69-readings:410`); the
other five were "DEV load" entries. The failures the lead checked were 5 s page checks that ran out while the
server queued. 3 workers wasn't clean, so 4 wasn't run. Results `e2e-results/20261231-000247/` (timing report
`request-timing.md` there), log `rockcut-ui/e2e-results/d74-s7-dev-w3.log`.

| | 2 workers (gate 3) | 3 workers |
|---|---:|---:|
| Wall clock (production stage) | 128.5 min (58.9) | 115.0 min (51.7) |
| Failed / flaky | 0 / 3 | 7 / 8 |
| Request time | 10,024 s | 15,626 s |
| Share spent waiting for the database connection | 44 % | 61 % |
| `GET …/pitch_sources`: p95 / max ms (max queue) | 5,611 / 12,324 (11,218) | 7,443 / 12,890 (11,918) |

**Result: the DEV gate count stays at 2.** 3 workers saved 13.5 minutes but failed §5's measure: the one database
connection is the limit, and a third worker only made the queue longer. `three_environment_workflow.md` §3 step 5 and
`tests/RUNNING.md` give the count (2) and the reason.

**The slowest route at both counts** is `GET /api/production/batches/:id/pitch_sources`: 100–250 queries a request,
up to 12.9 s, almost all of it queued (11.9 of 12.9 s at 3 workers), and it comes in bursts (the d67 batch-recipe and
fixes specs). It's a candidate for later, not D74 work.

**Seen only at 3 workers**, so not added to `KNOWN_FLAKES` (the gate runs at 2):

- failed: `production/d66-own-recipe.spec.ts:125`, `production/d69-readings.spec.ts:410`;
- flaky: `production/d69-ferm-screen.spec.ts:260`, `:490`, `production/d72-brew-log.spec.ts:132`,
  `production/d72-stop7b.spec.ts:133`, `brewery/task-board-tasks.spec.ts:238`, `tasks/task-board-linked.spec.ts:202`;
- entries that passed every 2-worker DEV run in D74 and failed at 3: `d66-yeast:316` (out in Stop 8 with the other
  turn-screen entries), `d69-ferm-screen:333`, `task-board-follow-ups:336`, `task-board-linked:239` (kept).

`d69-ferm-screen:205`, flaky here, also failed at 2 workers in the DEV production run (2026-12-29, as `:196`), so it
was added (Stop 8).

## Stop 8: close-out (spec §3.6, §3.7, §3.8)

Brief `prompts/d74_builder_brief_stop8.md`. No app or test code changed; `tests/impact.ts` changed only in
`KNOWN_FLAKES`.

**`KNOWN_FLAKES`: 56 → 35** (48 at D74's start, 63 after Stop 2, 56 after Stop 5). For each entry, what it did in every
full D74 run was read from the runs' JSON (matched by title, since lines moved).

- **Out (25), what D74 fixed:**
  - S123 (`task-board-follow-ups:153`): Stop 5's wait for the password save; it passed every DEV run after that.
  - M5 (`timeoff/manager:128`, an `ECONNRESET` on a spec client's `GET /api/notifications`): Stop 6d's one retry on
    a dropped connection covers that client (`apiAs`).
  - The 23 turn-screen "DEV load" entries (`d66-readings:262`, `:309`; `d66-yeast:160`, `:194`, `:316`; `d72-lines`
    ×7; `d72-shell` ×5; `d72-stop7b:257`; `d72-timers:159`, `:220`; `d72-finished:216`, `:253`; `d72-carry-ins:157`).
    Stop 3 found that the turn page's queries were the load, and Stop 4 cut them. Before Stop 4, 5 of these failed or flaked in
    the Stop 3 run; after it, none failed or flaked at 2 workers in four DEV runs (the production run and gates 1–3).
    `d66-yeast:316` failed at 3 workers only (Stop 7).
- **In (4):** each failed or flaked at 2 workers on DEV and wasn't fixed:
  - `production/d67-fixes.spec.ts:140` (gate 3, `DEV load`): the Need line wasn't there at 5 s. The first try's
    `GET …/need` took 6.2 s, 5.5 s of it queued, during the `pitch_sources` burst.
  - `production/d69-readings.spec.ts:180` (gate 3, `DEV load`): the reading dialog was still open at 5 s. Its PATCH took
    2.5 s (1.8 s queued), then the Fermentation read 5.6 s (3.7 s queued).
  - `ingredients/d63-stop-1.spec.ts:116` (gate 3, `clock or date`). **A test bug, not the app, so no `LEAD:` question.**
    `expect(movement dialog).not.toContainText(' lb')` failed, though the dialog said g throughout (all 14 checks in the
    trace). Playwright trims the expected text (`normalizeWhiteSpace`), so the check looks for "lb". The `[TEST-TEMP]`
    name's `Date.now()` base-36 suffix was `myb4lb6b…`. It can fail anywhere, so it matches on both targets. The fix (a
    check that can't match the name) is for a later test change; this stop changes no tests.
  - `production/d69-ferm-screen.spec.ts:205` (the DEV production run, `DEV load`): the Correct dialog was still open
    at 5 s on the run and its retry. That run has no timing report. It was also flaky at 3 workers.
- **Not added:**
  - gate 1's three flaky tests (fixed in Stop 6c);
  - gate 2's flaky tests, which were dropped connections (`read ETIMEDOUT`: `d69-ferm-screen:420`, `d69-readings:304`,
    `d72-brew-log:232`, `d72-carry-ins:126`, Stop 6d's retry) or `stop7:276` (fixed, Stop 6e);
  - the Stop 3 run's turn-screen failures (Stop 4);
  - the 3-worker-only tests (Stop 7).
- **Kept (31), each with a current note:**
  - `d69-readings:265`: failed at 2 workers in the DEV production run. Gate 2's failure was a dropped connection.
  - `d69-ferm-screen:387`: gate 2's flaky try was a dropped connection.
  - `d69-ferm-screen:333`, `task-board-follow-ups:336` and `task-board-linked:239` failed only at 3 workers.
  - The Fermentation page wasn't in Stop 4's fix.
  - The other 26 weren't seen in any D74 DEV run, so each note says that. None had a D74 fix, so they stay.
    - `d58/managers`: probably S123's cause (a password hash takes about 2.6 s on DEV).
    - S73: its touch drag, not seen in 9 full local and 5 full DEV runs.
  - Each source now names 5911 or D74 (`; 5911` added where neither was there).
  - The header comment above the list gives the counts and the rule.
- No `impact.ts` line moved: no test changed. `pnpm e2e --dry-run` exits 0, and its self-check finds every entry's line.

**Selector log:** refreshed by `node scripts/selector-log.mjs`; `--check` now says "up to date". 693 → 725 items: 135 stand-in,
590 intentional, 0 unmarked. 46 new rows marked: D69 and D72 specs, `production/turn.ts`, the Brew Log rows (D72 Stop
6e), `stop7`'s new test, and `nav.ts`'s drawer, a stand-in like the rest. 14 gone: the 13 nav-click stand-ins Stop 6b's
`openNavItem` replaced, and `brew-log.spec.ts:179`. 203 moved. Marking and moving only: no selector changed.

**Workflow doc:**
- `three_environment_workflow.md` §3 step 5 and the one-line flow now say `--workers=2`, with the reason (D74 G11) in one
  line.
- `tests/RUNNING.md`'s "DEV runs use `--workers=2`" gained the trial's numbers.
- The lead updates the local herdr workflow doc.

**Runs table:** added the lead's Stop 6 ExUnit runs (three, seeds 127633 and 311102 twice), local runs 3 and 4, the
`d66-brew-turn:305` and `d66-brew-turn` repeats, the DEV production run, gate 3 and the trial. The `KNOWN_FLAKES` status
of each failure and flaky test went into the Stop 6 rows' Notes. The list-only folders in `e2e-results/`
(`--dry-run`) aren't runs.

**Checks:** `pnpm typecheck` clean; `pnpm lint` 0 errors (687 warnings); `pnpm e2e --dry-run` exit 0;
`node scripts/selector-log.mjs --check` up to date. No Playwright or ExUnit run: nothing here changes app or test code.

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
| 2026-12-29 09:27 | local | 96d31041 | ExUnit | `mix test` (run 1 of 2) | 4,120 | 0 | 0 | 0 | 5.5 | 0 | 0 | 578090 | Stop 4, before the index; `scripts/test_summary.sh` |
| 2026-12-29 09:33 | local | 96d31041 | ExUnit | `mix test` (run 2 of 2) | 4,120 | 0 | 0 | 0 | 5.5 | 0 | 0 | 712640 | Stop 4, before the index |
| 2026-12-29 09:39 | local | 96d31041 | 4 | `pnpm e2e --workers=4` on the 12 turn-screen spec files (production) | 105 | 0 | 0 | 0 | 7.2 | 0 | 0 | — | Stop 4: 104 tests + setup; `e2e-results/20261229-093905/` |
| 2026-12-29 09:47 | local | bfb50c48 | ExUnit | `mix test` (run 1 of 2) | 4,120 | 0 | 0 | 0 | 5.6 | 0 | 0 | 718939 | Stop 4, after the index |
| 2026-12-29 09:52 | local | bfb50c48 | ExUnit | `mix test` (run 2 of 2) | 4,120 | 0 | 0 | 0 | 5.7 | 0 | 0 | 416251 | Stop 4, after the index |
| 2026-12-29 10:23 | local | 37b47d6f | 4 | ingredients: `d63-fix-1:70` ×10 | 100 | 0 | 0 | 0 | 2.5 | 0 | — | — | Stop 5, d63-fix-1 (role wait) |
| 2026-12-29 10:33 | local | db49e97b + scratch | 1 | ingredients: scratch proof, Brands chunk held 2 s, ×3 | 6 | 0 | 0 | 0 | 0.5 | 0 | — | — | Stop 5: Back at once keeps the cached brand; after unmount says not found |
| 2026-12-29 10:35 | local | db49e97b | 4 | ingredients: `d63-fix-1:70` ×10 | 100 | 0 | 0 | 0 | 2.5 | 0 | — | — | Stop 5, d63-fix-1 (unmount wait) |
| 2026-12-29 10:48 | local | 86e9747d + wt | 4 | production: `d48-fix-cycle-4:29` (X2) ×10 | 0 | 10 | 0 | 0 | 0.7 | 0 | — | — | Stop 5: my drag check waited for a hint (none at 0 days) |
| 2026-12-29 10:49 | local | 86e9747d + wt | 4 | production: X2 ×10 | 8 | 2 | 0 | 0 | 0.6 | 0 | — | — | Stop 5: drags start; 2 on another worker's re-laid row |
| 2026-12-29 10:52 | local | 15dd02e3 | 4 | production: X2 ×10 | 10 | 0 | 0 | 0 | 0.6 | 0 | — | — | Stop 5, X2 |
| 2026-12-29 10:53 | local | 15dd02e3 | 4 | production: `d49-clean-not-sanitized:99` (P123) ×10 | 10 | 0 | 0 | 0 | 0.6 | 0 | — | — | Stop 5, P123 |
| 2026-12-29 10:54 | local | 15dd02e3 | 4 | brewery-board: `task-board-tasks:307` (S16) ×10 | 10 | 0 | 0 | 0 | 0.8 | 0 | — | — | Stop 5; a DEV race, proven in Stop 6 |
| 2026-12-29 10:55 | local | 15dd02e3 | 4 | brewery-board: `task-board-follow-ups:153` (S123) ×10 | 10 | 0 | 0 | 0 | 0.3 | 0 | — | — | Stop 5; a DEV race, proven in Stop 6 |
| 2026-12-29 10:55 | local | 15dd02e3 | 4 | brewery-board: `task-board-phone:615` (S74) ×10 | 10 | 0 | 0 | 0 | 0.4 | 0 | — | — | Stop 5, S74 |
| 2026-12-29 10:55 | local | 15dd02e3 | 4 | chromium: `events_manager:72` (S2) ×10 (a wrong line for 4232 ran nothing else) | 7 | 3 | 0 | 0 | 0.6 | 0 | — | — | Stop 5: S2's copies publish each other's week 4 (repeat-only) |
| 2026-12-29 10:56 | local | 15dd02e3 | 4 | chromium: `d52:239` (4232) ×10 with S2 ×10 | 17 | 3 | 0 | 0 | 0.7 | 0 | — | — | Stop 5: 4232 10/10; the 3 are S2 copies on each other (repeat-only) |
| 2026-12-29 10:57 | local | 15dd02e3 + scratch | 1 | chromium: the old `schedule.spec` S160–S161 ×5, with the churn spec in another process | 0 | 5 | 0 | 10 | 1.0 | 0 | — | — | Stop 5: the race reproduced (10 not run after S160 failed in each serial group) |
| 2026-12-29 10:58 | local | 15dd02e3 + scratch | 1 | chromium: `schedule.spec` S160–S161 ×10, with churn | 30 | 0 | 0 | 0 | 2.4 | 0 | — | — | Stop 5, S160 |
| 2026-12-29 11:01 | local | 15dd02e3 + scratch | 4 | timeoff: scratch D7 labels with the clock frozen at 10 dates | 10 | 0 | 0 | 0 | 0.5 | 0 | — | — | Stop 5, D7 |
| 2026-12-29 11:01 | local | 15dd02e3 | 1 | timeoff: `dev-fixes` D7 ×3 (today Dec 29) | 3 | 0 | 0 | 0 | 0.2 | 0 | — | — | Stop 5, D7 |
| 2026-12-29 11:02 | local | 15dd02e3 | 4 | ingredients: `d64-scenarios:193`, `:242` ×10 | 20 | 0 | 0 | 0 | 2.0 | 0 | — | — | Stop 5, d64-scenarios |
| 2026-12-29 11:04 | local | 15dd02e3 | 4 | ingredients: `hops:51`, `d64-local-qa:323` ×10 | 20 | 0 | 0 | 0 | 1.9 | 0 | — | — | Stop 5: no change needed |
| 2026-12-29 11:08 | local | 15dd02e3 + wt | 4 | chromium: `scheduler/week_url.spec` (new) ×5 | 20 | 0 | 0 | 0 | 0.5 | 0 | — | — | Stop 5, app fix 1 |
| 2026-12-29 11:08 | local | 15dd02e3 + wt | 1 | d58: `sweep:85` (S16) ×10 | 10 | 0 | 0 | 0 | 0.5 | 0 | — | — | Stop 5, d58 S16 by address |
| 2026-12-29 11:11 | local | 18207b9d + wt | 4 | ingredients: d63-fix-1 "Back before the list has loaded" ×3 (first attempt) | 0 | 30 | 0 | 0 | 1.0 | 0 | — | — | Stop 5: the App effect never ran while the route transition waited |
| 2026-12-29 11:17 | local | 18207b9d + wt | 4 | ingredients: `d63-fix-1` whole file ×5 | 100 | 10 | 0 | 0 | 2.2 | 0 | — | — | Stop 5: batch gives no read (its own delete record); test corrected |
| 2026-12-29 11:19 | local | 18207b9d + wt | 4 | ingredients: `d63-fix-1` whole file ×5 | 110 | 0 | 0 | 0 | 2.3 | 0 | — | — | Stop 5, app fix 2 |
| 2026-12-29 11:22 | local | 18207b9d + wt (address watch off) | 4 | ingredients: the new group, brand and ingredient | 0 | 4 | 0 | 0 | 0.3 | 0 | — | — | Stop 5: the new test fails without the fix |
| 2026-12-29 11:24 | local | b2141674 | 4 | `pnpm e2e`: the 38 spec files Stop 5 changed or whose helpers it changed (production, chromium, owners, timeoff, brewery-board, ingredients, d58) | 314 | 1 | 0 | 0 | 12.5 | 0 | — | — | Stop 5 final run; the 1 is d58 S15 (S7's leftover View) |
| 2026-12-29 11:37 | local | b2141674 | 1 | d58: `sweep.spec` ×5 | 85 | 5 | 0 | 0 | 5.7 | 0 | — | — | Stop 5: S15 5/5, the leftover from the run before |
| 2026-12-29 11:46 | local | 0b2d2c9e | 4 | `pnpm e2e`: `task-board-tasks`, then `d58/sweep` | 32 | 0 | 0 | 0 | 2.1 | 0 | — | — | Stop 5: S15 after S7, fixed |
| 2026-12-29 17:44 | local | 2dca2fdc | 4 | full `pnpm e2e` (Stop 6, G10, fresh reseed) | 1,430 | 4 | 0 | 3 skipped | 64.1 | 0 | 0 | — | The lead's run. Failed: d69-yeast:122 PITCH, d69-yeast:166 PLUG DUMPS, carry-ins:122 e, d64-local-qa:323 gap 25 (its third full-run timeout); none listed, all fixed in Stop 6. `e2e-results/20261229-174423/`, log `rockcut-ui/e2e-results/d74-s6-local.log` |
| 2026-12-29 18:48 | local | 2dca2fdc | 4 | the four failures alone | 4 | 0 | 0 | 0 | 0.3 | 0 | — | — | The lead's rerun: races under load. `e2e-results/d74-s6-local-rerun4.log` |
| 2026-12-29 18:49 | local | df89bbf0 | ExUnit | `mix test` (Stop 6, run 1 of 2) | 4,120 | 0 | 0 | 0 | 5.5 | 0 | 0 | 127633 | The lead's; `rockcut_api/tmp/mix_test_20261229-184925.log` |
| 2026-12-29 18:54 | local | df89bbf0 | ExUnit | `mix test` (Stop 6, run 2 of 2) | 4,117 | 3 | 0 | 0 | 14.3 | 0 | 0 | 311102 | The lead's. Failed, each `Exqlite.Error` "Database busy" on a fixture insert: AuthzParity.BrewingTest "#41 sales1 reads every brewing resource → 403", Production.PencilledTest "split parts follow their parent…", TasksTest "unassign_if_ineligible/2 (S49)…". It ran while Stop 6's Playwright repeats were going (18:55–19:16). `mix_test_20261229-185458.log` |
| 2026-12-29 18:55 | local | df89bbf0 + wt | 4 | production: `d69-yeast:122`, `:166` ×20 | 40 | 0 | 0 | 0 | 3.1 | 0 | — | — | Stop 6, menu picks. `d74-s6-fix-yeast-r20.log` |
| 2026-12-29 18:59 | local | df89bbf0 + wt | 4 | recipes: `carry-ins:123` (e) ×20 | 20 | 0 | 0 | 0 | 1.1 | 0 | — | — | Stop 6, carry-ins e. `d74-s6-fix-carryins-r20.log` |
| 2026-12-29 19:00 | local | df89bbf0 + wt | 4 | ingredients: `d64-local-qa:343`, `:366`, `:385` (gap 25 split) ×20 | 60 | 0 | 0 | 0 | 3.9 | 0 | — | — | Stop 6, gap 25. `d74-s6-fix-gap25-r20.log` |
| 2026-12-29 19:04 | local | df89bbf0 + wt | 4 | brewery-board + d58: `task-board-tasks` and `d58/sweep` ×5 | 155 | 0 | 0 | 0 | 7.9 | 0 | — | — | Stop 6 item 5: S15 5/5 after S7 on the original's lock only. `d74-s6-fix-lock-r5.log` / `.json` |
| 2026-12-29 19:09 | local | df89bbf0 | ExUnit | `mix test --seed 311102` (run 2's replay) | 4,120 | 0 | 0 | 0 | 8.9 | 0 | 0 | 311102 | The lead's: passes with the same seed, so the 3 were load, not order (G8). `mix_test_20261229-190954.log` |
| 2026-12-29 19:09 | local | df89bbf0 + wt | 4 | the changed files (first try) | 6 | 0 | 0 | 70 | — | 0 | — | — | Stopped with Ctrl-C: no log (zsh didn't split the file list). Not a result |
| 2026-12-29 19:12 | local | df89bbf0 + wt | 4 | production, recipes, ingredients, brewery-board: the 4 changed spec files + the 5 `fillHarvest` callers | 76 | 0 | 0 | 0 | 4.5 | 0 | — | — | Stop 6 final run; task-board-tasks 150.6 s summed. `d74-s6-fix-files.log` / `.json` |
| 2026-12-29 19:20 | local | 4f63f742 | 4 | full `pnpm e2e` (Stop 6 fixes in) | 1,435 | 1 | 0 | 3 skipped | 58.9 | 0 | — | — | The lead's rerun; brewery-board 9.2 min. Failed: d68-stop-0:197 (Stop 0b, the nav race; not listed, fixed in Stop 6b). `e2e-results/20261229-192004/`, log `rockcut-ui/e2e-results/d74-s6-local-run2.log` |
| 2026-12-29 20:22 | local | 15a777a9 + wt | 4 | ingredients: `d68-stop-0:193` ×20 | 20 | 0 | 0 | 0 | 0.6 | 0 | — | — | Stop 6b, `openNavItem`. `d74-s6b-rep20.log` |
| 2026-12-29 20:24 | local | 15a777a9 + wt | 4 (recipes, ingredients-solo: 1) | production + ingredients (d66-deleted-batch, d50-brewhouse-device, d68-stop-0), then all of recipes, then d63-stop-3 | 125 | 0 | 0 | 0 | 12.8 | 0 | — | — | Stop 6b final run, one tab: 27 + 79 + 19. `d74-s6b-files.log` |
| 2026-12-29 20:38 | local | 45037a8e | 4 | full `pnpm e2e` (Stop 6, local run 3) | 1,435 | 1 | 0 | 3 skipped | 58.2 | 0 | 0 | — | The lead's run. Failed: d66-brew-turn:305 (Undo start: the lines read before Brewing showed, at the second start; not in `KNOWN_FLAKES`, fixed in `83d2d32a`). `e2e-results/20261229-203843/`, log `rockcut-ui/e2e-results/d74-s6-local-run3.log` |
| 2026-12-29 21:37 | local | 45037a8e + wt | 4 | production: `d66-brew-turn:305` ×10 | 10 | 0 | 0 | 0 | 0.9 | 0 | — | — | The `83d2d32a` fix. `d74-s6-brewturn305-x10.log` |
| 2026-12-29 21:39 | local | 83d2d32a | 4 | full `pnpm e2e` (Stop 6, local run 4) | 1,436 | 0 | 0 | 3 skipped | 60.7 | 0 | 0 | — | The lead's run. **PASS (G10).** `e2e-results/20261229-213903/`, log `rockcut-ui/e2e-results/d74-s6-local-run4.log` |
| 2026-12-29 22:54 | DEV | 83d2d32a | 2 | `E2E_TARGET=dev pnpm e2e --workers=2 tests/regression/production/` (production only; deployed 22:43–22:45) | 422 | 1 | 1 | 0 | 54.6 | 0 | — | — | The lead's run. Failed: d69-ferm-screen:196 (now :205; the Correct dialog still open at 5 s; not listed, added in Stop 8). Flaky: d69-readings:256 (now :265; the step still due at 5 s; known: DEV load). No timing report. `e2e-results/20261229-225430/`, log `rockcut-ui/e2e-results/d74-s6-dev-production.log` |
| 2026-12-30 00:01 | DEV | 83d2d32a | 2 | full `E2E_TARGET=dev pnpm e2e` (Stop 6 DEV gate 1; shared-cpu-2x / 2 GB; reseeded) | 1,424 | 0 | 3 | 12 skipped | 120.0 | 0 | — | — | The lead's run. **PASS.** Flaky: task-board-daily-items:181 (G4, route.fetch: Test ended), task-board-recurring:367 (S62, 30 s), d64-local-qa:163 (gap 15, 30 s); none listed, all fixed in Stop 6c. `e2e-results/20261230-000112/`, log `rockcut-ui/e2e-results/d74-s6-dev-gate1.log` |
| 2026-12-30 09:31 | DEV | 83d2d32a | 2 | full `E2E_TARGET=dev pnpm e2e` (Stop 6 DEV gate 2; reseeded) | 1,429 | 2 | 6 | 2 skipped | 120.4 | 0 | — | — | The lead's run. **FAIL.** Failed: task-board-range:86 (the slant over Wed 1/6), d69-readings:256 (read ETIMEDOUT). Flaky: d69-ferm-screen:378, :411, d69-readings:295, d72-brew-log:232, d72-carry-ins:126 (read ETIMEDOUT, Stop 6d), recipes/stop7:276 (S7c gap 26, the catalog reset). Known: d69-readings:256 and d69-ferm-screen:378 (DEV load), though both were `read ETIMEDOUT` here, as were the flaky :411, :295, d72-brew-log:232 and d72-carry-ins:126 (Stop 6d). The rest not listed: task-board-range:86 fixed in Stop 6c, stop7:276 in Stop 6e. `e2e-results/20261230-093109/`, log `rockcut-ui/e2e-results/d74-s6-dev-gate2.log` |
| 2026-12-30 11:54 | local | dd84f9c1 + wt | 4 | brewery-board: the **old** `task-board-range:86` (a scratch copy) ×10, 50 overdue `[TEST-TEMP]` tasks | 10 | 0 | 0 | 0 | 0.5 | 0 | — | — | Stop 6c item 1: didn't reproduce. `d74-s6c-item1-crowd.log` |
| 2026-12-30 11:57 | local | dd84f9c1 + wt | 4 | brewery-board: the old `:86` ×10, 50 overdue + 40 today | 10 | 0 | 0 | 0 | 0.6 | 0 | — | — | Stop 6c item 1: didn't reproduce (the next week's Wednesday list starts below the slant). Its second command found no tests (file mid-edit): not a result. `d74-s6c-item1-crowd2.log` |
| 2026-12-30 12:00 | local | dd84f9c1 + wt | 4 | brewery-board: `task-board-range:86` (fix) ×10, 50 overdue + 5 today | 10 | 0 | 0 | 0 | 0.5 | 0 | — | — | Stop 6c item 1, crowded board. `d74-s6c-item1-crowd3.log` |
| 2026-12-30 12:05 | local | 46868515 | 4 | brewery-board: `task-board-range:86` ×20 | 20 | 0 | 0 | 0 | 0.9 | 0 | — | — | Stop 6c item 1. `d74-s6c-proofs.log` (all the 12:05 rows) |
| 2026-12-30 12:06 | local | 46868515 | 4 | brewery-board: `task-board-daily-items:181` (G4) ×20 | 20 | 0 | 0 | 0 | 2.4 | 0 | — | — | Stop 6c item 2 |
| 2026-12-30 12:08 | local | 46868515 | 4 | brewery-board: `task-board-recurring:367` (S62) ×20 | 20 | 0 | 0 | 0 | 1.1 | 0 | — | — | Stop 6c item 3 |
| 2026-12-30 12:09 | local | 46868515 | 4 | ingredients: `d64-local-qa:163` (gap 15) ×20 | 20 | 0 | 0 | 0 | 1.8 | 0 | — | — | Stop 6c item 4 |
| 2026-12-30 12:11 | local | 46868515 | 4 (ingredients-solo, timeoff: their own) | the 15 changed spec files once, `--no-deps` (brewery-board, chromium, timeoff, production, ingredients, ingredients-solo) | 163 | 0 | 0 | 0 | 7.3 | 0 | — | — | Stop 6c final run. Unfinished before and after: 12 cards, 0 `[TEST-TEMP] D69` (item 6) |
| 2026-12-30 12:23 | local | 09d97fb9 | 4 | `pnpm e2e`: setup, `calendar_feed_rotation`, `boards-scenarios` | 42 | 0 | 0 | 0 | 2.5 | 0 | — | — | Stop 6d changed files; API retries: 0. `e2e-results/20261230-122356/`, log `d74-s6d-runs.log` |
| 2026-12-30 12:26 | local | 09d97fb9 | 4 | `pnpm e2e tests/regression/production/` (production) | 421 | 3 | 0 | 0 | 20.7 | 0 | — | — | Stop 6d; API retries: 0. Failed: gantt:46, gantt:64 (stale local seed: Dec 29 steps now late), d66-brew-turn:216 (`turn-line-null`, load); none listed (gantt: the seed; :216 fixed in `4aca97fa`). `e2e-results/20261230-122625/` |
| 2026-12-30 12:48 | local | 09d97fb9 | 4 | production: `d66-brew-turn:216` ×10 | 10 | 0 | 0 | 0 | 1.2 | 0 | — | — | Stop 6d: passes alone. `d74-s6d-brewturn216-r10.log` |
| 2026-12-30 12:51 | local | 3d2ae704 + wt | 4 | production: `d66-brew-turn` ×5 | 46 | 0 | 0 | 0 | 3.3 | 0 | — | — | Stop 6d: the wait for Brewing at the three other start sites (`4aca97fa`). `d74-s6d-brewturn-repeat.log` |
| 2026-12-30 13:03 | local | a37f2530 + wt (keep switched off) | 1 | recipes: `stop7:304` (new) | 0 | 1 | 0 | 0 | 0.2 | 0 | — | — | Stop 6e: the new test fails without the fix (the name comes back). `d74-s6e-nofix.log` |
| 2026-12-30 13:03 | local | a37f2530 + wt | 1 | recipes: `stop7:304`, `:276` ×20 | 40 | 0 | 0 | 0 | 5.8 | 0 | — | — | Stop 6e; source edited during the run, so rerun below. `d74-s6e-r20.log` |
| 2026-12-30 13:09 | local | a37f2530 | 1 | recipes: `stop7:304`, `:276` ×20 | 40 | 0 | 0 | 0 | 5.8 | 0 | — | — | Stop 6e, clean rerun. `d74-s6e-r20b.log` |
| 2026-12-30 13:15 | local | a37f2530 | 4 | `pnpm e2e --changed` (full suite; reseeded first) | 1,436 | 1 | 0 | 3 skipped | 74.6 | 0 | 0 | — | Stop 6e. Failed: d48-toolbar:62 (P119, 30 s in the expand `toPass`), not from this change; not listed, fixed in Stop 6e. `e2e-results/20261230-131535/`, log `rockcut-ui/e2e-results/d74-s6e-changed.log` |
| 2026-12-30 14:35 | local | f2647a47 + wt (`test.slow()`) | 4 | production: `d48-toolbar:62` (P119) ×20 | 17 | 3 | 0 | 0 | 3.7 | 0 | — | — | Stop 6e P119: all 3 at the second Your selection (the older mix save landed last). `d74-s6e-p119-r20.log` |
| 2026-12-30 17:07 | local | cb11efff + wt (the fix) | 4 | production: `d48-toolbar:62` (P119) ×20 | 20 | 0 | 0 | 0 | 2.2 | 0 | — | — | Stop 6e P119, the save queue. `d74-s6e-p119fix-r20.log` |
| 2026-12-30 19:49 | local | 68c8080d | 4 | `pnpm e2e --changed` (full suite; not reseeded, seed from 13:15) | 1,437 | 0 | 0 | 3 skipped | 61.1 | 0 | 0 | — | Stop 6e after the P119 fix (Matt approved). **PASS**; P119 passed. `e2e-results/20261230-194923/`, log `rockcut-ui/e2e-results/d74-s6e-changed2.log` |
| 2026-12-30 20:54 | DEV | 162eaa24 | 2 | full `E2E_TARGET=dev pnpm e2e --workers=2` (Stop 6 DEV gate 3) | 1,435 | 0 | 3 | 2 skipped | 128.5 | 0 | — | — | The lead's run. **PASS**; with gate 1, G9 (Matt). API retries 0. Flaky, none listed at the time, all added in Stop 8: d67-fixes:140 (the Need read 6.2 s, 5.5 s queued), d69-readings:180 (the reading dialog open at 5 s), d63-stop-1:116 (a test bug, `clock or date`). `e2e-results/20261230-205423/` (`request-timing.md`), log `rockcut-ui/e2e-results/d74-s6-dev-gate3.log` |
| 2026-12-31 00:02 | DEV | 162eaa24 | 3 | full `E2E_TARGET=dev pnpm e2e --workers=3` (Stop 7 worker trial) | 1,413 | 7 | 8 | 12 skipped | 115.0 | 0 | — | — | The lead's run. **FAIL**, count stays at 2 (Stop 7). API retries 0. Failed: d66-own-recipe:125 (new), d69-readings:410 (new), d66-yeast:316, d69-ferm-screen:387, d69-readings:265, task-board-follow-ups:336, task-board-linked:239 (known: DEV load). Flaky: d69-ferm-screen:205 (added in Stop 8), :260, :333 (known), :490, d72-brew-log:132, d72-stop7b:133, task-board-tasks:238, task-board-linked:202. `e2e-results/20261231-000247/` (`request-timing.md`), log `rockcut-ui/e2e-results/d74-s7-dev-w3.log` |
