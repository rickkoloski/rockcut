# D71 builder brief — Stop 5 (two lanes at 4 workers)

2026-12-07 · lead → builder.

## Stop 4, from the lead's side

Accepted. S73 locally: 6 of 6 over two sets after a fresh reseed each (14:50, 21:58). The phone spec 110/110
over 5 repeats; the other drag specs green (the 14:05 failures were the Mac asleep, rerun 10/10). DEV 5 of 5
(U7) is at the gate.

## Read first

- **Spec:** §2 decisions 8–9, §3.5, §4 U6, §5, §7.
- **Plan:** "Stop 5".
- **COMPLETE doc:** "Stop 5 notes" (the run-wide `TEST_PARALLEL_INDEX`, and the four Brewery-board tests
  found in Stop 3: `task-board-future.spec.ts:54`, `:128`, `:129`; `task-board-daily.spec.ts:125` S26).
- `rockcut-ui/playwright.config.ts`, `scripts/e2e.mjs` (`STAGES`, lanes, worker split), `tests/impact.ts`
  (`SHARED_STATE`, couplings), `tests/RUNNING.md`.

Same "Where and how" rules as before, plus: **wrap any multi-run script in one `caffeinate -ims`**, and
**never run two Playwright runs at once** against the local servers. **Stop after Stop 5 and report.**

## Do

1. **Vite must not watch the runner's results (found 2026-12-07).** Vite ignores `**/test-results/**` by
   default, but D70's runner writes to `e2e-results/`. When a failure's trace (`.html` resources) lands
   there, Vite does a full **page reload** of every open page, which can fail tests in other workers
   (seen in the UI server log at 13:03 from an `--output=e2e-results/...` run). Add
   `server.watch.ignored` for `**/e2e-results/**` in `rockcut-ui/vite.config.ts` (dev server only; keep
   Vite's defaults). Also check whether edits under `tests/` trigger `hmr update /src/index.css`
   (Tailwind v4 source scanning); if they do and a one-line `@source not` in `index.css` stops it without
   changing the app's generated CSS (compare the built CSS before and after), do that too; otherwise
   leave it and say so.
2. **The four Brewery-board tests** from the Stop 5 notes, and any others like them in `brewery-board`'s
   specs: a new or moved task expected **last** on a shared list (Future, a day), `slice(-n)` of a day's
   cards, or counting/ticking "every item but the last" on the shared Daily card. Fix with the test's own
   rows (its unique tag or ids): order relative to its own tasks, or "after every task that was there
   before". Do the same audit you did for `production` in Stop 3 (first/last/nth/index/count/length over
   shared lists) for every `brewery-board` spec and helper, and record the table.
3. **`playwright.config.ts`:** drop `workers: 1` from `production` and `brewery-board`; update their
   comments (why they're safe now: D71 copies, the Stop 3/5 fixes, the tank-order lock, `production-solo`).
4. **`scripts/e2e.mjs`:** stage 1's `production` lane and stage 2.
   - **The index rule:** `TEST_PARALLEL_INDEX` is numbered across one `npx playwright test` child. Any
     child that runs `production` or `brewery-board` must have **4 workers or fewer in total**, counting
     the projects beside them in that child. Enforce it in the runner (fail fast with a clear message if
     a layout or `--workers` would break it), not only in a comment.
   - Stage 2 (`brewery-board` beside `board-replace`): one child at 4 workers, or `brewery-board` in its
     own lane at 4. Pick what keeps the index rule simplest.
   - **Stage 1 layouts to measure** (the plan's three): (a) `production` lane 2 workers + lane b the rest;
     (b) `production` lane 4 + lane b 3 (7 browsers); (c) `production` in its own stage at 4, before
     today's stage 1 projects. Make the layout easy to switch for the measurement (an env var is fine), and
     settle on one default in the committed version.
5. **`impact.ts`:** update `SHARED_STATE` and the coupling comments for `production` / `brewery-board`
   (source "D71 Stop 5"); `--changed` still selects them as before.
6. Tell me if the runner's lane/stage header lines change format (I keep `pwwatch.sh`).

## Checks

- **First, `brewery-board` alone at 4 workers** (the new config), after a reseed: I run it in my tab, as
  with the production probes. Ask me for it when items 1–3 are done; fix what it finds the Stop 3 way,
  and I'll repeat it until it's green twice (the second at `--repeat-each=2`).
- **Then the layout measurement:** I run one full `pnpm e2e` per layout (a, b, c), each after a reseed, in
  my tab. Tell me the exact command for each. Full runs must **start before 23:00 Denver**.
- **Then U6:** two full `pnpm e2e` runs with the chosen default, each after a reseed, green, 0 not run.
- `tsc -p tsconfig.e2e.json`, lint (3 known errors only), `selector-log --check`, and the runner's own
  self-checks (`pnpm e2e --dry-run`).
- Runs rows for every run (I'll give you counts and minutes for the ones I run).

## Report

Commits; the Vite change (and the Tailwind finding); the Brewery-board audit table; how the runner enforces
the index rule; the commands for the three layouts. After the measurements: the times, the chosen default,
and why.
