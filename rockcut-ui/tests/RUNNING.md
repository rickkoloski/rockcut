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

Local seed password (only needed to seed, or for login-form specs): put
`SEED_PASSWORD=<value from the PortableMind file>` in `rockcut_api/.env.synthetic`
and `rockcut-ui/.env.test.local`. Both are gitignored.

Optional, D37 (D40 adds `brewer1`): `SYNTHETIC_STAFF_CODES=bartender1:<code>,bartender2:<code>,barMgr:<code>,brewer1:<code>`
in `rockcut_api/.env.synthetic` gives those personas their staff codes on
`mix rockcut.synthetic.setup` (values from the same PortableMind file; never in
git or chat). No spec needs it.

## Run

### `pnpm e2e` (D70)

```bash
cd rockcut-ui
pnpm e2e                               # the whole suite, local (default), through the stages below
E2E_TARGET=dev pnpm e2e --workers=2    # DEV (needs `fly` logged in)
pnpm e2e tests/regression/recipes      # a file or folder filter, or --grep, passes through
```

`pnpm e2e` (`scripts/e2e.mjs`) runs the Playwright projects in stages. Every stage after 0 runs with
`--no-deps`, so a failure in one stage never skips the next; the stage order keeps every guarantee the
config's `dependencies` give (why each project is kept apart: `tests/impact.ts`). `E2E_TARGET`,
`--workers`, `--grep`, and a file or folder filter pass through to every stage; `--output <dir>` sets the
folder the stages' outputs go under.

| Stage | Projects | Why it waits for the stage before |
|---|---|---|
| 0 | `setup` | Mints the persona tokens once; runs unfiltered. |
| 1 | lane a: `production` (1 worker); lane b: `chromium`, `idea-boards`, `owners`, `timeoff` (the run's workers minus 1, at least 1) | The two lanes run at the same time, so `production`, the longest single-worker project, starts at once. |
| 2 | `brewery-board`, `board-replace` | After `production` (D49: production steps are Brewery board tasks) and after `chromium` (D37: Replace clears the whole beer board). |
| 3 | `ingredients` | After `brewery-board` (D64: its specs brew batches and make board tasks). |
| 4 | `recipes`, `d58` | After `ingredients` (D68: Brewery settings; D58, D64: the same personas' board settings and the Brewery board). |
| 5 | `pwa-update` | Only with `PWA_UPDATE=1`; last and alone. |

Output: each stage under `=== E2E stage <n>/<N>: … ===` (stage 1 adds a `--- E2E stage 1 lane <id>: … ---`
line per lane), then `=== E2E SUMMARY ===` (per project: passed, failed, flaky, skipped, not run,
minutes) and `=== E2E RESULT: PASS|FAIL (exit <n>) ===`. Exit 1 if any test failed or didn't run. The
run's files (each stage's JSON, `summary.md`, and each stage's or lane's traces and screenshots in
`stage-<n>[<lane>]/`) go to `e2e-results/<ts>/` (gitignored), which no later run clears. Ctrl-C stops
every stage; the tests it cut off count as not run.

### What a change needs: `pnpm e2e --changed` (D70)

```bash
pnpm e2e --changed --dry-run                 # develop...HEAD: what it would run, runs nothing
pnpm e2e --changed                           # run it, through the same stages as a full run
pnpm e2e --changed main...HEAD --workers=4   # another range
```

The selection comes from `tests/impact.ts`, the recorded test knowledge: which
specs each part of the app needs, and the couplings between projects (each with
its why and where it was learned). The runner prints every changed path with what
it selected, then `=== E2E SELECTION: … ===` and each entry it applied. A changed
spec runs itself; a changed helper runs the specs that import it. A path in
`SHARED` (`src/lib`, components, hooks, auth, routing, migrations, seeds, the
harness) or a path no entry covers ("no entry: add one") runs the **full
suite**: a gap costs time, never coverage. `--changed` takes no file filter or
`--grep`.

`src/lib`, `src/components` and `src/hooks` are shared, except the **area files** an entry lists
by name (a file only one area's code imports); the runner stops if an area file is imported from
another area.

**When a run finds a miss** (the final full run or the DEV run fails a spec the
fix loop's `--changed` didn't select): add or fix the entry in `tests/impact.ts`
that would have selected it, with a one-line `why` and its `source` (the
deliverable, run or task), on the same branch; record the miss in the Runs
table's **misses** column; and show that `pnpm e2e --changed <the loop's range>
--dry-run` now selects it. A glob that matches no file stops the runner, so
remove or fix entries for files that move.

### Smoke: `@smoke` (D70)

44 existing tests tagged `@smoke` (Playwright's `tag` option, not the title): the fastest stable
happy path of each area (sign-in and roles, Scheduler, time off, the beer board, tablet pairing and a
staff code, the Brewery board, the production Gantt, ingredients, recipes and the Brew Log, messaging,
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
  change that finds it; `pnpm e2e --changed --dry-run` checks that each points at a real spec (and a flake at a test line).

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

| Project | Runs | Notes |
|---|---|---|
| `setup` | `auth.setup.ts` | Mints persona tokens; every other project depends on it. |
| `chromium` | every spec except Replace | Parallel. |
| `production` | `regression/production/*.spec.ts` (D46–D49) | One worker, beside `chromium`. Tanks, step types and templates are shared lists, and a reorder names every active row. |
| `brewery-board` | `task-board-*.spec.ts` (D38–D43) | One worker, beside `chromium`, **after `production`** (D49: the schedule's steps are tasks on the Brewery board, so a production spec's batches would change the board under a board spec). "Move all to today" moves every open past task on the one shared board, so these specs mustn't overlap. Drag specs use a tall viewport so no drag has to scroll. Their clean-up leaves linked tasks alone; those go with their batches. If a `production` test fails, Playwright doesn't run this project: rerun it with `--no-deps`. |
| `owners` | `regression/owners/*.spec.ts` (D59 O1–O13) | One worker, beside `chromium`. O2 puts `office1` in Owners for a while (restored in `afterEach`, D70 Stop 3), which the other files assert against, and the Owners boards are shared. |
| `d58` | `regression/d58/*.spec.ts` (D58 S1–S27) | One worker, beside `chromium`, **after `ingredients`** (so after `brewery-board`): board settings are per account on the server (D58), and these specs change the same personas' boards and add a repeat task on the Brewery board. Run alone with `--no-deps`. |
| `ingredients` | `regression/ingredients/*.spec.ts` (D60) | One worker, beside `chromium`. **After `brewery-board`** (D64: its specs brew batches and make Brewery board tasks, so it can't run beside the schedule or board specs). Run alone with `--no-deps`. The packs/total toggle is per account on the server and the specs set brewer1's, brewer2's and breweryMgr's. Each spec makes its own `[TEST-TEMP]` products and lots; a product whose lots have movements can't be deleted through the API, so it's left inactive for the next `mix rockcut.synthetic.setup`. D62: the hop reference seed puts 27 hop products and 28 real lots (Matt's cooler) on every environment; specs make their own `[TEST-TEMP]` hops and only read the seeded ones. |
| `board-replace` | `regression/taproom/beer-board-replace.spec.ts` (D37 S25, S28) | Import → Replace clears the **whole shared board**. One worker, and it starts only after `chromium` has finished. Each test snapshots the board and restores it after. |
| `pwa-update` | `pwa-update/*.spec.ts` (D45 S170–S177, S189) | **Only with `PWA_UPDATE=1`**, so not in the default run. One worker. Builds the app twice and serves it with `vite preview` on :4173. See below. |

**Running one project with `npx playwright test`.** The config keeps its `dependencies`, so a plain
`npx playwright test` still runs the old chained way:

```bash
npx playwright test                    # local (default)
E2E_TARGET=dev npx playwright test     # DEV (needs `fly` logged in)
npx playwright test tests/smoke/roles.spec.ts
```

**Playwright runs a dependency project in full, whatever path you filter
on.** Because `board-replace` depends on `chromium`, `npx playwright test
tests/regression/taproom` runs the whole `chromium` suite first. To run part of
the suite:

```bash
npx playwright test tests/regression/taproom --project=chromium   # the folder, without Replace
npx playwright test --project=board-replace --no-deps              # Replace only (auth files must exist)
npx playwright test --project=brewery-board --no-deps              # the board specs without production first
```

Never run `beer-board-replace.spec.ts` alongside other specs: anything they
put on the board while a Replace runs is deleted.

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
PWA_UPDATE=1 pnpm e2e tests/pwa-update                    # setup, then stage 5; about 2 minutes
PWA_UPDATE=1 npx playwright test --project=pwa-update   # the same, without the runner
```

It uses Playwright's clock for the shared tablets' 10 s / 30 s waits (`src/lib/updatePrompt.ts`,
D70 Stop 4) and for the once-a-day check. The S177 "Acting as" test adds
one `[TEST-TEMP]` task to the Brewery board and removes it, so don't run it
beside the `brewery-board` project.

`tests/auth.setup.ts` mints a token for every active persona in one call and
writes `tests/.playwright-auth/<persona>.json`.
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

## Reset

- Local: `cd rockcut_api && mix rockcut.synthetic.reset`
- DEV: `fly ssh console -a rockcut-api-dev -C "/app/bin/rockcut_api eval 'RockcutApi.Release.reset_synthetic()'"`

`setup` also heals: it restores every persona and deletes `[TEST-TEMP]` rows.

**After a full run (with the `board-replace` project):** a Replace run marks the
`[SEED]` board entries as imported, so re-run `mix rockcut.synthetic.setup`
(locally) or `RockcutApi.Release.reset_synthetic()` (DEV) afterwards. The specs
don't depend on it.
