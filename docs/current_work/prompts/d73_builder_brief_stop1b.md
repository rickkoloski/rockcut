# D73 builder brief: Stop 1b (narrower `--changed` runs)

2026-12-31 · lead → builder. Matt approved this as a small job between Stop 1 and Stop 2. It's test tooling only: no app
code and no app behavior changes.

## Why

`pnpm e2e --changed` almost always picks the full suite (about 1,450 tests, an hour). Four causes:
1. The range is the whole branch since `develop`, so once a stop touches shared code, every later run is full.
2. The base is the local `develop`, which was stale today: 156 paths instead of 46.
3. Any file in `src/lib`, `src/components`, or `src/hooks` is SHARED unless an entry names it, and so is any migration.
4. `PRODUCTION_CODE` covers all of `production/**`, so a brew-day change runs `production`, `ingredients`,
   `brewery-board`, and what they pull in.

**Target:** a turn-screen or fermentation change selects about 250 tests (those specs, their real couplings, and
`@smoke`). A change to code that's used everywhere still runs everything.

## Read first

`rockcut-ui/scripts/e2e-select.mjs`, `rockcut-ui/scripts/e2e.mjs` (the `--changed` parts), `rockcut-ui/tests/impact.ts`
(its header is the rule book), and `tests/RUNNING.md` ~188. The working rules are Stop 0's.

## Do

### 1. The base

- With no range, use the merge base with **`origin/develop`** (else local `develop`, with a warning). Don't fetch. Print the
  base's SHA and date.
- **Last passed run.** When a local run passes with a clean working tree, record its SHA (in `e2e-results/`, which git
  ignores). The next `--changed` with no range starts from there, plus the working tree.
  - Record only a run that covered everything changed since its own base: a full run, or a no-range `--changed` run. Never a
    run of named files, one that was stopped, or a DEV run.
  - "Passed" means 0 failed. A known flake that failed is still a failure.
  - `pnpm e2e --mark-passed "<reason>"` records HEAD by hand, for a run whose failures passed alone. It needs a clean
    tree and prints what it recorded. Only the lead uses it.
  - Ignore the record if its SHA isn't an ancestor of HEAD, and say so.
  - `--changed --from-develop` skips the record.
  - The first lines of a run say which base it used and why.

### 2. Shared UI files, by who imports them

- For a changed file in `src/lib`, `src/components`, or `src/hooks`, follow its importers up to the files that an entry
  covers, and apply those entries. Ignore `import type` and type-only specifiers, since they're gone at run time.
- It's still a full run when the trail reaches the app shell (`App.tsx`, `main.tsx`, the theme, the layout and nav), auth, or
  the API client; when it reaches a file no entry covers; or when it reaches more areas than a limit you set as a named
  constant and justify from the data.
- Keep an explicit list of files that are always full (`useAuth`, `api.ts`, `queryClient`, `parseApiError`, the theme, and
  others like them).
- A CSS or dynamic-import case that you can't trace is a full run. When in doubt, run more.
- Print the trail: "`turnTimes.ts` → used by 8 files → turn-screen-shell".

### 3. Brew day and fermentation as their own area

- Split those files out of `PRODUCTION_CODE` (API and UI): the turn, its readings, checks, pitches, and Brew Log, the batch
  page, and `fermentation/**`. They run `production/{d66,d67,d69,d72,d73}-*` and the specs they really affect elsewhere
  (`recipes/brew-log`, `d67-planned-need`, the lots and yeast specs, and the board's linked-task specs), not whole projects.
- **Check each coupling in the code before dropping it.** A brew-day write moves stock, checks off schedule steps, and
  changes board tasks. Name specific specs for each, with the `why`.
- Files that both sides use (`steps.ex`, `task_link.ex`, `undo.ex`, `batch.ex`, and the like) stay in `PRODUCTION_CODE`.

### 4. Migrations

- A migration that only adds (a table, an index, or a column that's nullable or has a default) runs the entries for the
  tables it touches. Anything else (`execute`, `modify`, `remove`, `rename`, `drop`, data changes, or a table no entry names)
  is a full run. Look at `change`/`up` only. If the file can't be read with certainty, it's a full run.

### 5. Prove it

- Unit tests (Vitest, or `node --test` if that fits better) for the base, the trail, and the migration check. Then move
  `e2e-select.mjs` from SHARED to NO_TESTS, since they cover it. `e2e.mjs` stays SHARED.
- **Replay history.** For D69, D72, and D74, take each full or `--changed` run in their COMPLETE docs that failed on a real
  bug or a test that the change broke (not a flake). For each, would the new selection, run on that change, have picked the
  failing spec? Give a table: the run, the failing spec, the change, picked or missed. **For every miss, fix the entry or
  widen the rule.** If a run's change can't be worked out, say so; don't guess.
- A second table: about 10 real commits from D72–D74 of different kinds, with the tests selected before and after.
- `impact.ts`'s header and RUNNING.md describe the new rules. Add a row to the record's Runs table and a "Stop 1b" section.

### 6. The trial's log

Matt is trying this on D73 and the next two deliverables, and wants a summary at the end of each. Add a "Narrow runs" table
to the record, one row per run from here on: date, SHA, base, narrow or full, tests selected, minutes, failures, and, for a
full run, **every real failure in a spec that the narrow runs since the last full run hadn't selected** (a miss). Add the
rule to RUNNING.md. Start it with Stop 1's full run and this stop's proving run.

### 7. A leftover test row

Stop 1's full run left one extra `[TEST-TEMP]` water salt (3 → 4). Find the spec that made it and fix its cleanup. If it
takes more than half an hour, record what you ruled out and move on.

## Checks

- `pnpm e2e --dry-run` exits 0; `pnpm typecheck`; `pnpm lint` (0 errors); `vitest`.
- One real run to prove the runner: `pnpm e2e --changed b95556ef..HEAD~<n>`, with a range that selects the turn-screen group.
  Its own tab, `tee -i`, and the `pwwatch.sh` split. Report its test count and minutes. **Not a full run.**

## Report

Commits; the two tables; what a Stop 1-like change selects now; every miss and what you did; and anything you left as a
full run on purpose. Mark questions with `LEAD:`. Keep it short.
