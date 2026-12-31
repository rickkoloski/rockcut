# Running the E2E tests (D30)

Policy first: `docs/process/test-credentials-policy.md`. Synthetic personas
only, allowlisted hosts only, tokens instead of passwords.

## Pre-flight

| Check | Local | DEV |
|-------|-------|-----|
| API up | `curl -s localhost:4002/api/health` | `curl -s https://rockcut-api-dev.fly.dev/api/health` |
| Deployed SHA == tested SHA (D51, task 4669) | n/a (`"sha":"unknown"` locally) | `curl -s https://rockcut-api-dev.fly.dev/api/health` → `"sha"` == the SHA under test; the DEV ribbon shows its first 7 |
| UI up | `curl -sI localhost:5174` | `curl -sI https://rockcut-ui-dev.fly.dev` |
| Personas seeded | `cd rockcut_api && mix rockcut.synthetic.status` | `fly ssh console -a rockcut-api-dev -C "/app/bin/rockcut_api eval 'RockcutApi.Release.synthetic_status()'"` |

Local servers: `cd rockcut_api && mix phx.server` and `cd rockcut-ui && pnpm dev --port 5174`.

**Typecheck:** `cd rockcut-ui && pnpm typecheck` (`tsc -b`, the app and node configs as `pnpm build` checks
them, then `tsc -p tsconfig.e2e.json --noEmit` for the specs). Not `pnpm tsc --noEmit`: the root
`tsconfig.json` has `"files": []` and only references, so that command checks no file and always passes
(D67 Stop 5 found 3 errors it had hidden since Stop 3).

Local seed password (only needed to seed, or for login-form specs): put
`SEED_PASSWORD=<value from the PortableMind file>` in `rockcut_api/.env.synthetic`
and `rockcut-ui/.env.test.local`. Both are gitignored.

Optional, D37 (D40 adds `brewer1`): `SYNTHETIC_STAFF_CODES=bartender1:<code>,bartender2:<code>,barMgr:<code>,brewer1:<code>`
in `rockcut_api/.env.synthetic` gives those personas their staff codes on
`mix rockcut.synthetic.setup` (values from the same PortableMind file; never in
git or chat). No spec needs it.

### Reseeding: the setup stages (D67, task 6710)

`mix rockcut.synthetic.setup` (DEV: `RockcutApi.Release.seed_synthetic()`) runs in stages, each in its own
transaction, so none reaches DEV's 15 s limit after a full DEV run: `cleanup` (`[TEST-TEMP]` rows: brands
with recipes and their recipes, which the specs can't delete, and `[TEST-TEMP]` stock locations no movement
names; one still named by a movement stays, deactivated; D66: brew-turn pitches naming a tagged brink,
product or lot, and Add yeast's source lot and batch references),
`temp_people` (throwaway people specs made), `people` (personas and devices), `access` (staff codes, device
tokens, board settings), then the scenario in `scenario_people` (clears every `[SEED]` row, then shifts,
time off, messages, the beer board), `scenario_boards`, `scenario_production`, `scenario_inventory` and
`scenario_recipes`. Each logs `Synthetic setup stage <name>: <n> ms`.

If a stage fails, the log says `Synthetic setup stage <name> failed after <n> ms; rerun the setup` and the
error follows. The stages before it stay committed and the DB is usable, but the scenario is incomplete:
**run the setup again** (it is idempotent). If the same stage fails again, it's a bug: keep the log and tell
the lead. Local times after many runs: about 0.5 s in all (`scenario_production` the longest, ~0.15 s);
the throwaway people took ~1 s before the D67 user-reference indexes.

## Run

### `pnpm e2e` (D70)

```bash
cd rockcut-ui
pnpm e2e                               # the whole suite, local (default), through the stages below
E2E_TARGET=dev pnpm e2e --workers=2    # DEV (needs `fly` logged in)
pnpm e2e tests/regression/recipes      # a file or folder filter, or --grep, passes through
pnpm e2e 2>&1 | tee -i e2e.log         # to watch and keep a log: tee -i, so Ctrl-C leaves tee running
```

`pnpm e2e` (`scripts/e2e.mjs`) runs the Playwright projects in stages. Every stage after 0 runs with
`--no-deps`, so a failure in one stage never skips the next; the stage order keeps every guarantee the
config's `dependencies` give (why each project is kept apart: `tests/impact.ts`). `E2E_TARGET`,
`--workers`, `--grep`, and a file or folder filter pass through to every stage; `--output <dir>` sets the
folder the stages' outputs go under.

**DEV runs use `--workers=2`** (D71 A1). `production` alone at 4 workers on DEV (2x / 2 GB) took 15.6 min
with 4 failed and 6 flaky (2026-12-09), against 7.7 min green at 2 in the same gate's full run: DEV's one
API machine is the limit, not the browsers. 4 workers is for local runs. D74's trial at 3 (2026-12-31, G11): 7 failed and 8 flaky, the database queue at 61 % of
request time (44 % at 2), so DEV stays at 2.

| Stage | Projects | Why it waits for the stage before |
|---|---|---|
| 0 | `setup` | Mints the persona tokens once; runs unfiltered. |
| 1 | `production` (4 workers), alone | The longest project, so it starts first. D71: alone, so nothing else's browsers slow it (layout c, below). |
| 2 | `chromium`, `idea-boards`, `owners`, `timeoff` | They depend only on `setup`; they wait for `production` only to stay off its browsers (layout c). |
| 3 | lane a: `brewery-board` (4 workers); lane b: `board-replace` | After `production` (D49: production steps are Brewery board tasks) and after `chromium` (D37: Replace clears the whole beer board). D71: `brewery-board` in a lane of its own, so its child's workers are its own (the index rule). |
| 4 | `ingredients` (4 workers) | After `brewery-board` (D64: its specs brew batches and make board tasks). D66 Stop 0 (6711): parallel, each worker as its own copies, in a lane of its own (the index rule). |
| 5 | `ingredients-solo` | Alone, after `ingredients` (6711): `d63-stop-3` changes the one Brewery settings row (recipes changes it too) and `d67-locations` the one Ready to use set (the production flags read it; its batches put tasks on the Brewery board). |
| 6 | `recipes`, `d58`, `production-solo` | After `ingredients-solo` (D68: Brewery settings; D58, D64: the same personas' board settings and the Brewery board; D71: P13 renames the shared built-in Transfer step type, so never beside `production`, `brewery-board` or `ingredients`). |
| 7 | `brewery-solo` | Alone, after stage 6 (D71): S20/S21, S23h and S23i act on a whole shared Brewery board list (every overdue or Future task); not beside `d58`, which reads the Brewery board and the same personas. |
| 8 | `pwa-update` | Only with `PWA_UPDATE=1`; last and alone. |

**Stage 1's layout (D71), `E2E_LAYOUT=a|b|c`** (default `c`, the table above):

| Layout | Stage 1 |
|---|---|
| `c` (default) | `production` alone at 4; the other `setup`-only projects are stage 2 |
| `a` | lane a `production` 2 workers; lane b `chromium`, `idea-boards`, `owners`, `timeoff` at the run's total minus 2 (at least 1); every later stage one lower |
| `b` | as `a`, with lane a at 4 and lane b at 3 (7 browsers at once) |

Why `c` (D71 Stop 5, full runs after a reseed each, 2026-12-08): `c` took 60.0 min and was green; `a`
took 61.9 min with 1 failure and `b` 61.2 min with 14, nearly all timeouts from 7 browsers at once. `c`
is the fastest, the only green one, and has no lane beside `production`. Details: the D71 COMPLETE doc.
`E2E_LAYOUT=a` or `b` is for measuring only; leave the default for gates.

**Times now (layout c, 4 workers, after a reseed):** 57.3 and 58.4 min for the whole suite (D71 U6,
2026-12-08, 1166 passed each), against 72.5 min before D71 (`production` and `brewery-board` at one
worker) and D70's 73.8. Per stage, about: 1 `production` 8, 2 the `setup`-only projects 9, 3
`brewery-board` 8.5, 4 `ingredients` 23, 5 `recipes`/`d58`/`production-solo` 8.7, 6 `brewery-solo`
0.2 (D71's stage numbers, before 6711 added `ingredients-solo`). `ingredients`, at one worker, was then the
longest stage. The Runs table in the D71 COMPLETE doc has every run.

**D67 (2026-12-10, after a reseed each):** 59.4, 63.8 and 65.6 min (1,181 + 2 failed, 1,194 and 1,212
passed). Per stage in the last: 1 `production` 9.8, 2 9.9, 3 `brewery-board` 10.3, 4 `ingredients` 24.7,
5 10.4, 6 0.2 (the same old numbering). `production`, `ingredients` and `recipes` grew partly from D67's new tests; `brewery-board`
(8.8 → 9.5 → 10.3 with no new tests) is read in the D67 COMPLETE doc ("brewery-board timing"): spread
across most of its tests, not D67's code. A test's time in the JSON includes its wait for a
`workerLock` (`BREWERY_DAILY`, `BREWERY_DEVICE`), so compare per-test times on the files without one.

**D66 (2026-12-16 16:11, after a reseed, `e2e-results/20261216-161147/`):** 50.7 min, 1,265 passed, 3
failed (stale expectations, fixed). Per stage: 1 `production` 11.1, 2 9.1, 3 `brewery-board` 9.2, 4
`ingredients` 9.2 (4 workers since 6711; was 24.7 at one), 5 `ingredients-solo` 1.6, 6 `recipes`/`d58`/
`production-solo` 10.0, 7 `brewery-solo` 0.2. `production` grew with D66's ten specs (286 tests).

**The index rule (D71):** `production`, `brewery-board` and (D66, 6711) `ingredients` sign each worker in as its own copies of
brewer1, brewer2 and breweryMgr, picked by `TEST_PARALLEL_INDEX`, which Playwright numbers across one
`npx playwright test` child. So a child that runs any of them has at most 4 workers in all (`WORKER_COUNT`,
`tests/config/test-env.ts`). Their lanes have fixed workers (capped by a smaller `--workers`), and the
runner checks every child before anything runs, `--dry-run` included: a layout or `--workers` that
would break it stops the run with the lanes over it, exit 2. `--dry-run` shows each lane's workers.
A smaller `--workers` caps those lanes (the DEV gate's `--workers=2` runs `production`,
`brewery-board` and `ingredients` at 2). The copies themselves: [Worker copies](#worker-copies-d71).

The source is `stagesFor()` in `scripts/e2e.mjs`, whose comments carry the full why; this table is a copy to
read, and `playwright.config.ts` points there too. Change them together. Which files each project holds:
[Projects](#projects).

**Before stage 0**, every run checks `tests/impact.ts` (a glob that matches no file, an area file
imported from another area, or a known flake that points at no test stops the runner with one line per
problem, exit 2), then lists the whole run once (`--list --no-deps` with its filters). A file filter or
`--grep` that matches no test stops there: `e2e: no tests match <filter>`, exit 1.

**Output:**
- `=== E2E WARNING: started 23:… ===` before stage 0: an unfiltered run started at 23:00 Denver or later
  may cross midnight, and date-dependent tests may fail (5911). It's a warning; the run goes on.
  Two D69 specs skip themselves 00:00–00:30 Denver: `d69-og` and `d69-batch-page` brew a batch with
  knockouts and readings 25 minutes back, which must fall on today (`needs 30 minutes of today in Denver`).
  The other D69 specs date their batches from today (`d69-ferm-screen` "Day 7", `d69-readings` and
  `d69-yeast` read the `day-0` stage, "Taken at today HH:MM" and "Pitched on today", `task-board-d69-warnings`
  reads the cards' days from the server's today): they fail only if midnight falls inside the test (a
  minute or so), which the 23:00 warning covers. ExUnit: `d72_added_at_test` "HH:MM is the turn's day…"
  is pinned off midnight (D69 Stop 8; it failed 00:00–00:10 before).
- Each stage under `=== E2E stage <n>/<N>: … ===`; a stage with lanes (stage 1 in layouts a and b, and
  the `brewery-board` stage) adds a `--- E2E stage <n> lane <id>: … · workers <w> ---` line per lane, and
  the lanes' lines interleave. Lines in parentheses are the runner's own:
  `(skipped: no tests match)`, `(not run: interrupted)`, `(stage <n>: --list failed, exit <n>: <error>; …
  not run)` and `(stage <n>: Playwright exit <n>, crashed: <error>)`.
- `=== E2E SUMMARY ===`: one row per project (passed, failed, flaky, skipped, not run, minutes, note), a
  TOTAL row, then Totals, the wall clock per stage, the args, the results folder, **Failed** and
  **Flaky** (`file:line  title  [project]`, with `known flake: …` for a test in `KNOWN_FLAKES`), and
  **Problems** when there are any: a list that failed (each load error with its `file:line`), a child that
  crashed or exited non-zero with no failed test, an error outside any test, a `--changed` stage whose
  `--list` found more or fewer tests than the selection meant, or "no tests match".
- The **note** column: empty when the project ran; `no tests` (its lane ran, it had none); `lane skipped,
  no tests` / `stage skipped, no tests` (nothing listed, nothing started); `interrupted` (Ctrl-C; its tests
  count as not run, `, count unknown` when the up-front list failed); `list failed, exit <n>` (a spec
  didn't load: all its projects' tests count as not run, recounted without the broken file plus that
  file's own `test(` calls); `crashed, exit <n>` (the child died while running: what it hadn't run counts
  as not run).
- `=== E2E RESULT: PASS|FAIL (exit <n>) ===` last. **PASS** = 0 failed, 0 not run, no Problems, not
  interrupted. A flaky test doesn't fail the run (it's listed: see Retries).

The run's files go to `e2e-results/<ts>/` (gitignored): `list-all.json` (the up-front list), each lane's
`list-<n>[<lane>].json` and `stage-<n>[<lane>].json`, `selection.json` (`--changed`), `summary.md`, and
each stage's or lane's traces and screenshots in `stage-<n>[<lane>]/`. No run clears another's.

**Ctrl-C** stops every stage; the tests it cut off and every later stage count as not run (later
stages aren't listed again: their counts come from the up-front list), and the summary comes at once.
`summary.md` is written before the summary is printed. Under `| tee`, Ctrl-C also stops a plain `tee`,
so the log loses the summary: use `tee -i`.

**Pruning `e2e-results/`:** each run leaves a folder there (a full run about 4 MB with no failures,
more with traces; D70's builds left 223 folders, 327 MB, in two days). Prune when a deliverable is
merged, and not before: its COMPLETE doc's Runs table cites run folders until then.

```bash
pnpm e2e --prune 14    # deletes run folders last written over 14 days ago; never the newest; runs nothing
```

Whatever the number of days (even `--prune 0`), it never deletes the newest-named run folder, nor any
folder with a file written in the last 24 hours: a run still going in another terminal keeps its folder.
Its output names each folder kept for either reason.

### What a change needs: `pnpm e2e --changed` (D70, narrower since D73)

```bash
pnpm e2e --changed --dry-run                 # what it would run since the last passed run; runs nothing
pnpm e2e --changed                           # run it, through the same stages as a full run
pnpm e2e --changed --from-develop            # the whole branch, whatever has passed since
pnpm e2e --changed main...HEAD --workers=4   # exactly that range (commits only)
pnpm e2e --mark-passed "<reason>"            # record HEAD as passed by hand; runs nothing (the lead's call)
```

**The base.** With no range, `--changed` starts from the **last passed run** and adds the working tree
(uncommitted changes, and untracked files that aren't ignored), so a fix loop needn't commit first. With no
such run, or with `--from-develop`, it starts from the merge base with `origin/develop` (it doesn't fetch;
with no `origin/develop`, the local `develop`, with a warning). A range you name is exactly that range. The
first line says which: `=== E2E BASE: 1a2b3c4d (2026-12-31) · last passed run: … ===`. A path where the range
goes (`--changed tests/regression/recipes`) is refused: `--changed` takes no file filter and no `--grep`.

**The last passed run** is `e2e-results/last-passed.json` (this machine only; `--prune` keeps it). A run
records its commit when all of these hold, and its summary says "Recorded" or why not:

- it's a full run, or `--changed` with no range (never named files, a named range, `--shard`, or DEV);
- 0 failed and 0 not run. A known flake that failed is still a failure: rerun it alone, and the lead may then
  use `--mark-passed`;
- the working tree was clean at the start and at the end, on the same commit;
- if `pwa-update` was needed, it ran (`PWA_UPDATE=1`).

A record whose commit isn't an ancestor of HEAD (another branch, a rebase), or is older than the merge base,
is ignored, and the first line says so. A DEV run never uses it.

**The selection** comes from `tests/impact.ts`, the recorded test knowledge: which specs each part of the app
needs, and the couplings between projects (each with its why and where it was learned). The runner prints
every changed path with what it selected, then `=== E2E SELECTION: … ===` and each entry it applied. Every
`@smoke` test is added. A changed spec runs itself; a changed helper runs the specs that import it.

- **Full suite:** a path in `SHARED` (the app shell, sign-in, the API client, theme, routing, seeds, the
  harness), and a path no entry covers ("no entry: add one"). A gap costs time, never coverage.
- **`src/lib`, `src/components`, `src/hooks`:** followed by who imports them at run time (`import type`
  doesn't count), up to the first files an entry covers: ``turnTimes.ts → used by 8 files → turn-screen-shell, …``.
  Full when that reaches shared code or a file no entry covers, reaches more than `MAX_TRAIL_AREAS` areas, or
  can't be followed (a CSS file, an import by a computed name). An entry that lists the file by name wins.
  A change to types or comments only (the file compiles to the same JavaScript) runs nothing: `pnpm typecheck` covers it.
- **Migrations:** a new one that only adds (`create table`, `create index`, `alter … add` of a column that is
  nullable or has a default) runs the entries of its tables' schemas. Anything else is full: `execute`, `modify`,
  `remove`, `rename`, a loop, a statement it doesn't know, or an existing migration edited.
- **Brew day and fermentation** (`BREW_DAY_CODE`) are their own area: the turn, the batch page, and the
  Fermentation screen run their own specs. A file that also writes or reads the schedule stays in
  `PRODUCTION_CODE`, which runs all of `production`, the Brewery board, and ingredients.

The SELECTION counts, here and in a plain `--dry-run`, are what the stages would run (listed `--no-deps`, as
the stages are) and leave out `setup`, which always runs as stage 0. The rules' unit tests are
`scripts/e2e-*.test.mjs` (Vitest).

**Narrow runs (Matt's trial: D73 and the next two deliverables).** The deliverable's COMPLETE doc has a
"Narrow runs" table, one row per `pnpm e2e` run of the suite: date, SHA, base, narrow or full, tests selected,
minutes, failures. For a full run, also list every real failure in a spec that the narrow runs since the last
full run didn't select: that's a miss. Matt gets a summary at the end of each deliverable.

**When a run finds a miss** (the final full run or the DEV run fails a spec the
fix loop's `--changed` didn't select): add or fix the entry in `tests/impact.ts`
that would have selected it, with a one-line `why` and its `source` (the
deliverable, run or task), on the same branch; record the miss in the Runs
table's **misses** column; and show that `pnpm e2e --changed <the loop's range>
--dry-run` now selects it. A glob that matches no file stops every `pnpm e2e` (the self-check runs
first, `<entry>: <glob> matches no file`), so remove or fix entries for files that move.

### Smoke: `@smoke` (D70)

46 tests tagged `@smoke` (D70's 44, D67's `recipes/d67-product-fetches` and D66's `production/d66-brew-turn` phone test) (Playwright's `tag` option, not the title): the fastest stable
happy path of each area (sign-in and roles, Scheduler, time off, the beer board, tablet pairing and a
staff code, the Brewery board, the production Gantt, brew day, ingredients, recipes and the Brew Log, messaging,
Idea Boards, Owners, View Schedule's 7-day default). The list, with why each was picked, is in
`docs/current_work/stepwise_results/d70_qa_gate_COMPLETE.md` (Stop 6).

```bash
pnpm e2e --grep @smoke                              # through the stages; about 2 min locally
npx playwright test --list --grep @smoke --no-deps  # the set (without --no-deps, dependency projects list in full)
```

`pnpm e2e --changed` adds every `@smoke` test to its selection (as `file:line`, unless the whole file is
selected already; a full-suite selection has them all); `--dry-run` prints the smoke count.

**Adding or removing one:** add `{ tag: '@smoke' }` as the test's second argument
(`test('…', { tag: '@smoke' }, async …)`), or take it out. Pick a fast, stable happy path: not in
`impact.ts` `KNOWN_FLAKES` or `SHARED_STATE`, no heavy `[TEST-TEMP]` setup, never a new copy of a test.
Every area keeps at least one; replace a removed one in the same commit, and update the list in the
COMPLETE doc. Keep `pnpm e2e --grep @smoke` under 6 minutes.

### Retries (D70)

- **DEV only:** `E2E_TARGET=dev` runs with one retry (`playwright.config.ts`, spec §3.3); local runs
  have none. `E2E_RETRIES=1` forces it locally, only to check the retry path itself.
- **Flaky means "look at it":** a test that fails and then passes on its retry is counted **flaky** in
  `pnpm e2e`'s summary, never passed, and listed under Flaky. It is a finding: fix it, or record it in
  `KNOWN_FLAKES` (below) or as a 5911 line. A test that fails both attempts is failed.

### Known flakes and shared state: `KNOWN_FLAKES`, `SHARED_STATE` (D70)

- **`KNOWN_FLAKES`** in `tests/impact.ts` lists known flaky tests (spec, `line` or `title`, what it
  depends on, the source, a note). The summary marks a matching failed or flaky test
  `known flake: <depends on>`; it still counts as failed (or flaky), and a failure still fails the run.
- **`SHARED_STATE`** lists the specs that change or read shared state. A spec that changes shared state
  (not `[TEST-TEMP]`) puts it back per test (`afterEach` or `try/finally`) or runs as a serial group, so
  a retry starts from the restored state. A failed attempt's worker runs its `afterAll` before the retry
  starts in a fresh worker (Playwright 1.63, checked in D70 Stop 3).
- A new flaky or possibly non-deterministic test gets an entry in one of them (or a 5911 line) in the
  change that finds it; every `pnpm e2e` checks first that each points at a real spec (and a flake at a test line).

### Stand-in selectors: `SELECTOR_LOG.md` (D70)

`tests/SELECTOR_LOG.md` lists every raw `locator()` with a CSS, text or XPath selector and every
`.nth()` / `.first()` / `.last()` under `tests/`, each marked **stand-in** (with the `data-testid` it
needs and the component that would carry it) or **intentional: because…**. Role, label and text
queries and test ids aren't listed.

- **How it's used:** stand-ins are fixed in this order: a flaky test's first (its `KNOWN_FLAKES` cause),
  then any spec a deliverable touches, in that same change (add the test id in the component, use it
  in the spec), then a sweep after D66 for what's left. Intentional lines stay.
- **Refresh:** `node scripts/selector-log.mjs` rewrites the counts and the list from the code and keeps
  each row's testid, component, mark and notes by its id (file, kind, expression and occurrence, not the
  line), so moved code keeps its mark. It prints what's new (unmarked until someone reads and marks
  it), what's gone, and what moved. `node scripts/selector-log.mjs --check` changes nothing and exits 1
  if the log is stale or has unmarked rows.
- **A fix strikes its line:** replacing a stand-in removes it from the code, so the next refresh drops
  the row and names it; refresh in the same commit as the fix. A new raw locator or `.nth()` comes in
  unmarked: mark it in the log (edit its cells) before merging.
- **Lint** (`eslint-plugin-playwright`, `tests/**` only): `playwright/no-wait-for-timeout` is an
  error; `playwright/no-nth-methods` and `playwright/no-raw-locators` are warnings until the log is
  cleared.

### Projects

Which files each project holds (`testMatch` in `playwright.config.ts`) and where it runs under `pnpm
e2e` (the stage list above, from `STAGES` in `scripts/e2e.mjs`). The last column is plain `npx
playwright test`, which keeps the config's `dependencies`.

| Project | Files | `pnpm e2e` | Notes | `npx playwright test` depends on |
|---|---|---|---|---|
| `setup` | `auth.setup.ts` | stage 0 | Mints persona tokens once. | (none) |
| `chromium` | every `*.spec.ts` no other project owns (its `testIgnore` lists theirs: `task-board-*`, `beer-board-replace`, `pwa-update/`, and `regression/` `production`, `production-solo`, `brewery-solo`, `ideas`, `owners`, `d58`, `timeoff`, `ingredients`, `recipes`) | stage 2 (layouts a, b: stage 1, lane b) | Parallel, up to the stage's workers (the run's total in layout c; lane b's share in a and b). Original personas. | `setup` |
| `production` | `regression/production/` (D46–D50, D56, D64, D66, D67) | stage 1, alone (layouts a, b: stage 1, lane a) | Parallel since D71 (2 or 4 workers by layout, at most 4): each worker as its own copies; tests read their own rows or what the page drew; the tank order takes turns (`withTankOrderLock`); P13 is in `production-solo`. First and alone, so it starts at once with no other browsers. D67: the `[SEED]` brands have recipes, so their planned batches carry need flags (short, volume mismatch); specs plan on their own `[TEST-TEMP]` brands and filter flags by batch, never count all open flags. D66: the brew-day specs (`d66-*`); what they leave and put back: [Brew-day specs](#brew-day-specs-d66). | `setup` |
| `idea-boards` | `regression/ideas/` (D53) | stage 2 | One worker: the Idea Boards are shared. | `setup` |
| `owners` | `regression/owners/` (D59 O1–O13) | stage 2 | One worker. O2 puts `office1` in Owners for a while (restored in `afterEach`, D70 Stop 3), which the other files assert against, and the Owners boards are shared. | `setup` |
| `timeoff` | `regression/timeoff/` (D44) | stage 2 | One worker: badge counts are every pending request. | `setup` |
| `brewery-board` | `task-board-*.spec.ts` (D38–D43) | stage 3, lane a | Parallel since D71 (4 workers, or a smaller `--workers`; its own lane): each worker as its own copies; tests check their own tasks against what was there before, or what the page drew; the Daily card takes turns (`BREWERY_DAILY`, `tests/regression/workerLock.ts`); the whole-list tests (Move all to today, S23h, S23i) are in `brewery-solo`. After `production` (D49: the schedule's steps are tasks on the Brewery board). Drag specs use a tall viewport so no list ends near the screen's bottom. | `setup`, `production` |
| `board-replace` | `regression/taproom/beer-board-replace.spec.ts` (D37 S25, S28) | stage 3, lane b | One worker. After `chromium`: Import → Replace clears the **whole shared board**. Each test snapshots the board and restores it after. | `setup`, `chromium` |
| `ingredients` | `regression/ingredients/` (D60–D65, D67) | stage 4 | D66 Stop 0 (6711): 4 workers, each as its own copies (`COPYING_PROJECTS`; the D71 rules above). After `brewery-board` (D64: its specs brew batches and make Brewery board tasks). The packs/total toggle is per account on the server and the specs set brewer1's, brewer2's and breweryMgr's. Each spec makes its own `[TEST-TEMP]` products and lots; a product whose lots have movements can't be deleted through the API, so it's left inactive for the next `mix rockcut.synthetic.setup`. D62: the hop reference seed puts 27 hop products and 28 real lots (Matt's cooler) on every environment; specs make their own `[TEST-TEMP]` hops and only read the seeded ones. `d63-stop-3` and `d67-locations` moved to `ingredients-solo` (6711). | `setup`, `brewery-board` |
| `ingredients-solo` | `regression/ingredients-solo/` (6711: `d63-stop-3` and `d67-locations`, from `ingredients/`) | stage 5 | One worker, alone, original personas. `d63-stop-3` changes the one Brewery settings row and `d67-locations` the Ready to use settings (one set for the brewery); each puts them back per test (`impact.ts` `SHARED_STATE`). Not beside `recipes` (it changes Brewery settings too), `production` (its flags read Ready to use) or `brewery-solo` (`d67-locations`' batches put tasks on the Brewery board). | `setup`, `ingredients` |
| `production-solo` | `regression/production-solo/` (D71: P13, from `production/lists.spec`) | stage 6 | One worker, original personas. After `ingredients-solo`: P13 renames the built-in Transfer step type, which template steps show live and batch steps copy when planned. | `setup`, `ingredients` |
| `brewery-solo` | `regression/brewery-solo/` (D71: S20/S21 from `task-board-range`, S23h and S23i from `task-board-future`) | stage 7 | One worker, alone, after stage 6: they move every overdue task or empty the Future list on the shared Brewery board. Original personas. | `setup`, `recipes`, `d58`, `production-solo` |
| `recipes` | `regression/recipes/` (D68, D67) | stage 6 | One worker. After `ingredients-solo`: it changes the Brewery settings that d63-stop-3 reads. | `setup`, `ingredients-solo` |
| `d58` | `regression/d58/` (D58 S1–S27) | stage 6 | One worker. After `ingredients-solo` (so after `brewery-board`): board settings are per account on the server (D58), and these specs change the same personas' boards and add a repeat task on the Brewery board. | `setup`, `ingredients-solo` |
| `pwa-update` | `pwa-update/` (D45 S170–S177, S189) | stage 8 | **Only with `PWA_UPDATE=1`**, so not in the default run. One worker, last and alone. Builds the app twice and serves it with `vite preview` on :4173. See below. | `setup` |

### Worker copies (D71)

`production`, `brewery-board` and (D66, 6711) `ingredients` run at up to 4 workers. Each worker signs in as **its own copies** of
the three people those specs change per-person settings for (Gantt view and Show planned batches, board
settings, the packs/total toggle, and so on), so two workers never share them:

- **The 12 copies:** `brewer1`, `brewer2` and `breweryMgr` × W1–W4: keys `brewer1W1` … `breweryMgrW4`,
  email `<local>.w<n>@rockcut-test.com` (`brewer1.w1@rockcut-test.com`), name `<name> W<n>` ("Jake
  Brewer W1"), the original's memberships, **not schedulable**, no staff codes. The seed makes them
  (`worker_copies/0` in `rockcut_api/lib/rockcut_api/seeds/synthetic.ex`) and `setup` mints their tokens
  with everyone else's; `tests/config/test-env.ts` mirrors the list (`WORKER_COPY_OF`, `WORKER_COUNT`) and
  `auth.setup.ts` checks the mint returned exactly the suite's active personas.
- **Who copies:** a spec copies when its file matches `COPYING_PROJECTS` in `test-env.ts` (the same
  patterns as those projects' `testMatch`; `ingredients` since 6711, not `ingredients-solo`). Every other project, `production-solo` and
  `brewery-solo` included, uses the originals, as does anything outside a spec.
- **Which copy:** `authFile(key)` (and so `test.use({ storageState: authFile('brewer1') })` and every
  `apiAs`) goes through `resolvePersona()`: in a copying spec `brewer1`, `brewer2` and `breweryMgr`
  become `<key>W<TEST_PARALLEL_INDEX + 1>`; other keys stay. An index of 4 or more throws (the index
  rule above). Specs always pass the original's key and never name a W key.
- **Where they don't show:** anything built from `/api/roster` (`Accounts.list_roster`, which keeps
  `schedulable` people only): the roster, View Schedule, the Scheduler (rows and Add shift's Assignee),
  the task boards' assignee picker, and the time off, availability and Send pickers. Like `hidden`.
- **Where they do show** (ordinary users, spec §2.5; Matt kept it so, 2026-12-08): every list built from
  department membership or active users. Users & Roles; the Gantt step dialog's "Assigned to" and
  "Assign to…" (`Production.Schedule.brewers/0`, the Brewery's active people); the Idea Board people
  pickers (`IdeaBoards.People.pickable/1`, Company and department boards); channel members and notice
  recipients (`Messaging.recipients/1`: All-staff and the Brewery channel); and, the `breweryMgr` copies
  only, the Managers audience (`Authz.managers_audience_query/0`) and the time-off reviewers for Brewery
  members (`Authz.time_off_reviewers_query/1`). They are in the database whoever signs in, so this holds
  in every project, the solo ones and `chromium` included.
- **The rule for tests:** a test that counts or lists people in one of those lists must expect the
  copies: filter them with `isWorkerCopy()` before counting, or count them in. Moving it to a solo
  project doesn't help (it changes who signs in, not who exists). The production specs depend on this:
  P41–P44 pick `personaName('brewer2')` (a copy) in "Assigned to".

Helpers (`tests/config/test-env.ts` unless named), and when to use which:

| Helper | Gives | Use it for |
|---|---|---|
| `personaName(key)`, `personaInitials(key)`, `personaEmail(key)` | the person the spec acts as: "Jake Brewer W1", `JW` in a copying spec; "Jake Brewer", `JB` elsewhere | anything the page shows about the signed-in person or someone the spec acted as (headers, chips, History, sign-offs, menus) |
| `originalName(key)`, `originalInitials(key)`; `originalId(key)` (`regression/brewery/taskBoardHelpers.ts`) | always the original | the task boards' assignee picker (it lists the roster, which leaves the copies out; Matt's choice A), and the seed's own rows (`production/gantt.spec.ts`'s `· JB` step) |
| `apiAs(key)` / `apiAsOriginal(key)` (`regression/scheduler/helpers.ts`) | an API context as the copy / as the original | `apiAsOriginal` to put back what the seed's own person did, or to act as the person a test picked from the roster |
| `authFile(key)` / `authFileOf(key)` | the resolved / the exact storageState | `authFileOf` only when a page must be the original's (S7's My tasks) |
| `isWorkerCopy(nameOrEmail)` | whether a name or email is a copy's | filtering copies out of people lists; a bare `" W"` would also match "Riley Wort" |

Text matches on a name use `exact: true`: "Riley Wort" is a prefix of "Riley Wort W1".

#### Adding a copy / changing the worker count (D71)

**Copying another persona** (say `brewer3`):

1. Add its key to `@worker_copy_of` in `rockcut_api/lib/rockcut_api/seeds/synthetic.ex` **and** to
   `WORKER_COPY_OF` in `tests/config/test-env.ts`, in the same commit: `auth.setup.ts` fails the run if
   the minted personas and `test-env.ts`'s list differ.
2. Add the copies to rule 1 of `docs/process/test-credentials-policy.md` (an agent acts only as a listed
   persona), and update the copy counts in `test/rockcut_api/seeds/synthetic_test.exs`.
3. Reseed (`cd rockcut_api && mix rockcut.synthetic.setup`; DEV: `RockcutApi.Release.seed_synthetic()`,
   ask the lead), then a fresh mint: run `setup` again (`pnpm e2e` stage 0 does), so
   `tests/.playwright-auth/` has the new copies' files.
4. Check the new copies against "Where they do show" above: a spec that counts people there must expect
   them.

**Changing the worker count** (`WORKER_COUNT`, now 4): all of the above (every copied persona gains or
loses copies), plus, together:

- `@worker_count` in `seeds/synthetic.ex` and `WORKER_COUNT` in `test-env.ts`;
- `isWorkerCopy()`'s patterns (`/ W[1-4]$/`, `/\.w[1-4]@…/`) and `WorkerCopyKey`'s `1 | 2 | 3 | 4` in
  `test-env.ts`;
- the runner's fixed lanes in `scripts/e2e.mjs` (`stagesFor()`: `production` `workers: 4` in layouts b
  and c, `brewery-board` `workers: 4` in stage 3, `ingredients` `workers: 4` in stage 4). The runner's check (`checkIndexRule`) reads
  `WORKER_COUNT`, so it follows on its own;
- the "4 workers" in this file, COVERAGE.md and the copies' count in the credentials policy.

### Writing a test for a copying project (D71)

Other workers' tests run beside yours on the same tanks, batches, templates, step types and Brewery
board. What D71 Stops 3 and 5 settled (the cases: the D71 COMPLETE doc):

- **Own rows or own tags.** Make what you check (`[TEST-TEMP]`, `tempTag()`, `Made` in
  `production/schedule.ts`) and find it by id, or by the response of the call that made it (Duplicate,
  Add CIP); never "the first row not in a set read before". Clean up by id or by your own tags
  (`cleanupTasks` deletes only this worker's `tempTag`s), never every `[TEST-TEMP]` row.
- **A setting that changes the board's range** (span, first day, Next): the board keeps drawing the range
  it has until the new one's tasks arrive, which took 6.5–7 s on DEV (D71 DEV fix 1, S138). Wait for the
  page to have that range (`boardRanges(page).loaded(board, from, days)` in
  `tasks/task-board-follow-ups.spec.ts`) before checking days, not an expect's 5 s.
- **Compare with what the page drew**, not a later API read another worker can change in between:
  `pageSchedules(page).latest()` (`production/schedule.ts`) and `pageBoards(page).latest()`
  (`brewery/taskBoardHelpers.ts`), set up before the page loads.
- **Positions over a shared list** are relative: "after every row that was there before" (a new tank, a
  Future card), or next to its neighbours at the time, never `last()`, an index or a count of the whole
  list.
- **P- and X-numbers are loose** in labels and linked-task titles (`labelSource`, `looseTitle`,
  `looseTitleIn`): another worker's planned batch renumbers them. The brand, the letter, a part's `.n`
  and a brewed `#40` stay exact.
- **Take a lock** (`tests/regression/workerLock.ts`) only for something a test must check or change
  whole and can't own: the tank order (`withTankOrderLock`, `production/helpers.ts`), the Brewery Daily
  card (`BREWERY_DAILY`), the brewhouse tablet's staff-code window and limiter (`BREWERY_DEVICE`). Per
  test `lockBeforeEach` / `unlockAfterEach` (registered after the restores), a serial group
  `lockBeforeAll` / `unlockAfterAll`, one block `withWorkerLock`. Waiting doesn't count against the
  test's timeout. Add the spec to `SHARED_STATE` in `tests/impact.ts` as `lock`.
- **Picking a brand** in Plan or the batch dialog: the Brand menu grows between reseeds (`[TEST-TEMP]`
  brands with recipes can't be deleted; 55 with 47 throwaway ones in D67 Stop 4), and a click on an option
  that had to be scrolled to can select nothing. Use `pickBrand` (`production/schedule.ts`: focus the
  option, Enter, the menu closes and the select shows the brand, retried in `toPass`; shared since D67's
  QA fixes, when `d48-batch-changes` P83–P84 missed a scrolled-to option; D66 Stop 0 moved the last five specs that
  clicked a brand onto it).
- **After a dialog closes over the Gantt**, call `clearTooltips(page)` (`production/schedule.ts`) before
  the next chart click or dialog button: the pointer is left over the chart, and another worker's bar
  tooltip sits above dialogs.
- **Per-person settings the test changes** are the copy's: put them back (`resetBoardSettingsAroundEach()`,
  `regression/boardSettings.ts`; `resetGanttViewAfter`, `production/d56.ts`), as the next test in this
  worker starts from them.
- **Whole-list tests go to a solo project:** a test that must act on or count a whole shared list (Move
  all to today, an empty Future list, renaming a built-in step type) goes to `regression/brewery-solo/`
  or `regression/production-solo/` (one worker, originals, a stage of its own), not behind a lock.
- **No retries or waits as fixes:** find the cause in the trace. To check a change, run the project at 4
  workers after a reseed (`npx playwright test --project=<name> --no-deps --workers=4`, a few
  times with `--repeat-each=2`).

**Running one project with `npx playwright test`.** The config keeps its `dependencies`, so a plain
`npx playwright test` still runs the old chained way. Anything that runs `production`,
`brewery-board` or `ingredients` takes `--workers=4` (or fewer): plain `npx` isn't checked like `pnpm e2e`, its default is
half the cores, and a worker index of 4 or more has no copy, so its tests fail at load (D71):

```bash
npx playwright test --workers=4                    # local (default)
E2E_TARGET=dev npx playwright test --workers=2     # DEV (needs `fly` logged in); 2 on DEV, see above
npx playwright test tests/smoke/roles.spec.ts
```

**Playwright runs a dependency project in full, whatever path you filter
on.** Because `board-replace` depends on `chromium`, `npx playwright test
tests/regression/taproom` runs the whole `chromium` suite first. To run part of
the suite:

```bash
npx playwright test tests/regression/taproom --project=chromium   # the folder, without Replace
npx playwright test --project=board-replace --no-deps              # Replace only (auth files must exist)
npx playwright test --project=brewery-board --no-deps --workers=4  # the board specs without production first
npx playwright test --project=ingredients --no-deps --workers=4 tests/regression/ingredients/d64.spec.ts
```

**Always `--no-deps` with `--project=` for one project's specs.** Without it the project's
`dependencies` run first and in full: `--project=ingredients` alone ran `production` too (546 tests, D66
Stop 5). A run stopped part-way skips the stopped tests' `afterEach`, so it can leave `[TEST-TEMP]` rows
(the next `setup` takes them) and, for brew-day specs, started turns (below).

Never run `beer-board-replace.spec.ts` alongside other specs: anything they
put on the board while a Replace runs is deleted.

### Brew-day specs (D66)

`production/d66-*.spec.ts` (and `recipes/d66-carry-ins`, `app/d66-lazy-chunk`,
`devices/d66-taproom-brewery-urls`). The turn-screen specs (`d66-brew-turn`, `d66-readings`, `d66-yeast`,
`d66-batch-page`) start real turns, so stock moves and batches get numbers. What each puts back:

- **Own rows only.** Each test makes its own `[TEST-TEMP]` products, lots, brands, recipes (`NeedRecipes`,
  `production/need.ts`) and batches, and `d66-yeast` its own brinks per test (`Yeast` in
  `production/yeast.ts`, `lean`); the seeded YB1–YB4 are only read. So §15's YB2 or H-14 is the test's own.
- **Cleanup order, by exact id (`afterEach`):** clear readings, un-check every check (stock goes back),
  remove pitches, **undo each start as `breweryMgr`** (`POST …/turns/:n/undo_start`; the batch is Planned
  again with its old number), then delete the batch. A started turn can't be deleted any other way, so a
  run stopped part-way can leave a Brewing `[TEST-TEMP] D66 …` batch with no tank in the Gantt's Unassigned
  lane: undo and delete it by id (check its brand and that nothing is checked first), or reseed. A tall
  Unassigned lane breaks drag specs (D66 Stop 0, Runs).
- **Add yeast records** go through D64's Remove (`Yeast.cleanup`: entries newest by date first), then the
  batch named as their source can be deleted. A lot with a draw-down movement can't be deleted: its
  product is left inactive for `setup`.
- **brewer1's gravity unit:** `d66-readings` sets `board_settings.ingredients.gravity_unit` to °P before and
  after each test (switching to SG saves it on the account). It is the worker's own copy, so it isn't
  `SHARED_STATE`.
- **The brewhouse device:** the device tests give staff codes to their own `[TEST-TEMP]` people
  (`staffWithCode`, `production/device.ts`) and never type a wrong code, and the turn's held code lives in
  the page (`useTurnHold`), so they take no `BREWERY_DEVICE` lock.
- **`d66-brew-entry`** (the ways in added at the gate: Batches in the nav, the Brew buttons, the
  Dashboard's Brew card) plans recipe-less batches on its own brands and tanks and cancels every Start
  dialog it opens, so no turn starts and `Made.cleanup` deletes them. The Dashboard's Brew card lists
  every worker's batches: a test finds its own by id, never counts the list.
- **No `SHARED_STATE` rows:** no D66 spec changes shared state; couplings are in `tests/impact.ts`
  (`brew-day-uses-stock`, `brew-day-pitches-yeast`, `brew-day-on-the-schedule`, `brew-turn-screen`,
  `brew-day-yeast`, `batch-page-and-brew-log`, `brew-entry-points`).
- **New migrations:** until a migration runs on the dev DB, the dev API answers 503
  (`PendingMigrationError`) to every request, so every spec fails at setup. While the lead's gate run uses
  the dev DB and dev servers, the lead runs migrations and restarts; a builder asks.

### The update prompt (`pwa-update`, D45)

The "New version available · Reload" bar needs the service worker, which
`pnpm dev` (:5174) doesn't run. The spec builds the app twice (`VITE_BUILD_ID=A`
and `B` into `tests/.pwa-update/`, gitignored), serves A with `vite preview` on
:4173 (`/api` proxied to the local API on :4002), and "deploys" B by swapping
the served files. `<html data-build>` says which build a page runs. S189 (first
rollout) also builds the last release before D45 (`OLD_RELEASE` in
`tests/pwa-update/helpers.ts`) from a temporary git worktree, once; delete
`tests/.pwa-update/OLD` to rebuild it. The spec
starts and stops the preview server itself; :4173 must be free.

```bash
PWA_UPDATE=1 pnpm e2e tests/pwa-update                    # setup, then stage 8; about 2 minutes
PWA_UPDATE=1 npx playwright test --project=pwa-update   # the same, without the runner
```

It uses Playwright's clock for the shared tablets' 10 s / 30 s waits (`src/lib/updatePrompt.ts`,
D70 Stop 4) and for the once-a-day check. The S177 "Acting as" test adds
one `[TEST-TEMP]` task to the Brewery board and removes it, so don't run it
beside the `brewery-board` project.

`tests/auth.setup.ts` mints a token for every active persona in one call (the
12 worker copies included) and writes `tests/.playwright-auth/<persona>.json`.
The mint also clears every synthetic account's task board settings (D58:
they're on the server, so they'd carry over from the last run); a spec that
changes them calls `resetBoardSettingsAroundEach()` (`regression/boardSettings.ts`). Specs switch user with
`test.use({ storageState: authFile('barMgr') })`. No UI login.

No `mix`/`fly` access (for example a browser agent)? Have a human mint tokens
and pass them in: `E2E_TOKENS_JSON='{"owner":{"email":"…","token":"…"},…}'`.

## Acting as a persona in a browser (Claude in Chrome, manual)

1. Mint a token:
   - Local: `cd rockcut_api && mix rockcut.synthetic.token barMgr`
   - DEV: `fly ssh console -a rockcut-api-dev -C "/app/bin/rockcut_api eval 'RockcutApi.Release.mint_token(\"barMgr\")'"`
2. On the UI origin (`http://localhost:5174` or `https://rockcut-ui-dev.fly.dev`),
   run in the console: `localStorage.setItem('rockcut_token', '<token>')`, then reload.
3. Switch persona = repeat with another key. Tokens last 8 hours.

Persona keys and what each one tests: `tests/config/test-env.ts` and the D30 spec.
Act as a named persona only: the D71 worker copies (`brewer1W1` …) are for the Playwright harness
(`docs/process/test-credentials-policy.md`).

## Reset

- Local: `cd rockcut_api && mix rockcut.synthetic.reset`
- DEV: `fly ssh console -a rockcut-api-dev -C "/app/bin/rockcut_api eval 'RockcutApi.Release.reset_synthetic()'"`

`setup` also heals: it restores every persona and deletes `[TEST-TEMP]` rows.

**After a full run (with the `board-replace` project):** a Replace run marks the
`[SEED]` board entries as imported, so re-run `mix rockcut.synthetic.setup`
(locally) or `RockcutApi.Release.reset_synthetic()` (DEV) afterwards. The specs
don't depend on it.
