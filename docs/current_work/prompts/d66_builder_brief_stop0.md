# D66 builder brief: Stop 0 (carry-ins, code splitting, test speed)

2026-12-15 · lead → builder.

## Read first

- **Spec (approved):** `docs/current_work/specs/d66_brew_day_spec.md`: §1, §2 decision 27, **§3**, §16.
  Skim the rest so you know where D66 is going; **this brief covers Stop 0 only**.
- **Plan:** `docs/current_work/planning/d66_brew_day_plan.md`: "Where things are", "Stops" (Stop 0), "Risks".
- **PortableMind task text** is quoted below where it matters; the QA reports named there are local files you
  may read (`~/src/rockcut-d67-devqa/results/d67_dev_qa_report.md`, its `scripts/`).
- **D70 record** (`stepwise_results/d70_qa_gate_COMPLETE.md`): "D66 carry-in: the 3 `react-hooks` errors"
  and "D66 Stop 0 carry-in: the maker search loses typing" (steps, fix idea, the stricter test).

Stop after Stop 0 and report. Stop 1 comes as its own brief.

## Where and how

- Work in `~/src/rockcut` on branch **`d66-brew-day`**. It's checked out. Don't switch branches.
- **Fallback point:** local tag `pre-d66-2026-12-15` → `e6c6afe`.
- **Commits:** small (`fix: D66 …` / `feat: D66 …` / `test: D66 …` / `docs: D66 …`), paths staged by name,
  the PortableMind task number in the subject or body. Don't push, merge, rebase, or stash. End each message
  with: `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`
- **Servers:** the lead owns them (API :4002, UI :5174). If you need the API restarted, a migration run on
  the dev DB, or a reseed, ask; don't kill the servers.
- **DEV:** you don't touch DEV (no `fly` commands).
- **Format:** `mix format` on the files you changed only. Never repo-wide.
- **Data:** never edit or delete seeded reference rows. Never commit or paste recipe data; the import file
  and the workbook in `docs/current_work/reference/` stay git-excluded. Tests use made-up `[SEED]` /
  `[TEST-TEMP]` data only.
- Never print a synthetic token. Filter `Authorization`, `Bearer`, and `token` from anything you print.
  Don't read `.playwright-auth` files from a script.
- Use scratchpad scripts instead of inline zsh arrays. Never `find /` or `find ~`; search known folders
  only. Don't edit anything outside the repo.
- **Type check:** `pnpm typecheck` (never `pnpm tsc --noEmit`, which checks no file).
- **No full-suite Playwright runs.** Run only the specs you add or change (`--no-deps`, named files); the
  lead runs `--changed` and the full run at the end of this stop.
- Oxford comma in any UI copy and docs.

## Do

### A. Must-fix carry-ins

1. **6507: the bittering hop's Use.** Recipe editor → Hops brew day → the Bittering line → Use = Whirlpool
   (or Hop stand). Today the API refuses (422 "Only a Boil hop can be the bittering hop"); unticking
   Bittering then sends only `{"bittering": false}`, the row still shows Whirlpool with the stale sentence
   while Boil is stored. **Fix:** setting the bittering hop's Use to a non-bittering Use clears the mark and
   saves the new Use **in one write** (like `move_bittering`, D68 Stop 8), so nothing is refused; and once a
   refusal's cause is gone, the cell shows the stored value (or re-sends the choice), never a stale one.
   ExUnit for the one-write path; Playwright for the screen (reload shows what was stored).
2. **6895: two saves in one batch dialog on a slow network.** Gantt → batch bar → change Volume → Save, then
   change Turns → Save recipe before the first reply: both PATCHes carry the same `lock_version`, the second
   gets the 409. **Fix:** the dialog's saves are queued, each taking the `lock_version` from the previous
   reply (or the other save is disabled while one is in flight; queueing preferred, so both changes land).
   Playwright with a delayed first PATCH (`page.route` adding ~3 s; see `d6_selfconflict.js`): both stored,
   no 409.
3. **6896: the Recipe picker after a stale save.** Two people on one batch dialog; B saves volume / turns;
   A changes Recipe → Save recipe → 409 "Its current values are shown". Volume and turns refresh, but the
   picker keeps A's rejected choice, and a second tap overwrites B. **Fix:** after a 409 the picker shows the
   stored recipe version (and "Undo changes" goes away). Playwright with two contexts (`brewer1`, `brewer2`
   worker copies).
4. **6897: Batches list at 360 px.** `pages/batches/BatchesList.tsx`: the page is 621 px wide; the Status
   filter and Show all batches are off-screen. **Fix:** the toolbar wraps on narrow screens; no sideways
   page scroll (`document.documentElement.scrollWidth <= 360`). Playwright at 360 px for Active and
   Completed.

### B. Minor carry-ins

5. **6898:** the taproom device typing `/brewery/production`, `/brewery`, `/brewery/settings`,
   `/ingredients`, `/ingredients/to-order` or `/ingredients/products/:id` shows the "Not available on a
   shared device" page. **Fix:** a non-Brewery device goes Home on these, as `/recipes` already does and as
   the other non-brewery personas do. Playwright with `taproomDevice` for each URL.
6. **6899:** Record movement → "Used in brewing" → the Location help says "Takes from the location with the
   most first". **Fix:** describe `Locations.draw_order/5`: ready-to-use locations first, then the oldest
   lot, then the smaller share within a lot. Also the default label "Ready to use first (Warehouse)" when
   grains are ready in both: name both or neither. Write the sentence once (a shared string) so the brew-day
   draw in Stop 2 reuses it.
7. **Maker search (D70):** `ProductDialog.tsx`, Add → "Other maltster…": typing loses focus after the first
   key (the first option takes focus after the list narrows). Fix it and **take out `d65-fix-3`'s retry**
   (the D70 record has the steps and the stricter test).
8. **6303:** saving a yeast product with an ingredient that doesn't exist returns a misleading 422. **Fix:**
   the 422 says the ingredient doesn't exist. Start from `tests/regression/ingredients/d63-fix-2.spec.ts`
   (its last test); ExUnit too.
9. **D63 carry-in + 6302:** a batch deleted on the Gantt still shows from Back; on a phone, Forward after
   Back from a delete returns to the deleted page. **Fix:** a page whose row was deleted says "This batch was
   deleted" (the row's own word on other detail pages that already have D63's sentence) and offers the list,
   from Back and from Forward. Check how D63 did it for products and lots and reuse it. Playwright at 360 px
   (Back, then Forward).
10. **5910:** on a brewed batch, dragging the bar earlier is refused by a **finished** step's planned day
    ("A Set temp can't be before brew day."). **Fix:** the brewed `Batches.shift` check ignores finished
    steps' planned days (decision 28 keeps done days), so only unfinished steps can refuse. ExUnit for both
    repros in the task (single day; two-day brew); the drag hint follows.
11. **Batch dialogs (kept ones only):** the old `BrewTurnDialog` and `BatchLogEntryDialog` are replaced in
    Stop 5, so **don't polish them**. In what stays:
    - **D70 lint:** the `react-hooks/set-state-in-effect` error in `BatchFormDialog.tsx` (remount with a `key`
      and initialize from props, the D37 `EntryDialog` pattern). The other two stay until Stop 5; lint ends
      this stop at **2** known errors.
    - **5203:** `labelId` / `id` on `BatchFormDialog`'s Brand, Status, Package Type and `BatchesList`'s Status
      filter selects (as in D55's `RecipeIngredientDialog.tsx`).
    - **4989 (batch half):** `/batches/new` (any non-numeric id) is a blank page → the not-found page;
      error alerts render once; "more than 0" fields refuse 0 in the browser; range messages instead of "is
      invalid" on the batch form. (The recipe-dialog and Brew turn items are gone with D68 / Stop 5; say
      which you found already gone.)
    - **4986** (log time without Denver conversion) moves to Stop 5 with the log timeline: leave it.
    - "Edit Batch number" was D67's 6285 (done): nothing to do; confirm in the report.
12. **3856: repo telemetry and SQLite health.** A `:telemetry` handler on `[:rockcut_api, :repo, :query]`
    keeping `queue_time` and `total_time` (p95 / p99 over a rolling window, by source and command); a count of
    `SQLITE_BUSY` / "database is locked"; a periodic `:info` log line (every 15 minutes, configurable, off in
    test) with DB size (`page_count × page_size`), the `-wal` size, `PRAGMA busy_timeout`, and the query
    stats. **No** `wal_checkpoint(TRUNCATE)` from the periodic job (it takes a write lock; log the passive
    checkpoint result instead). No admin view. No params or user data in the line. ExUnit for the stats
    window and the log line's shape.

### C. Build and test speed

13. **Code splitting.** Route-level `React.lazy` + `Suspense` (with the app's existing loading look) for the
    recipes, ingredients, production (Gantt), and batches pages, and any other page group you find heavy
    (`vite build`'s chunk report). Shared code stays in the main chunk.
    - Record **before / after**: the main `assets/index-*.js` bytes and the precache total from `pnpm exec
      vite build`. Target: the main chunk well under 2 MiB.
    - The PWA still **precaches every chunk** (the shared devices work as before, spec L17): check
      `dist/sw.js`'s manifest lists the new chunks. Keep `maximumFileSizeToCacheInBytes` at 3 MiB.
    - A failed chunk load after a deploy (old tab, new build) shows the existing "New version available ·
      Reload" or reloads once; don't leave a blank page. Say how you handled it.
14. **6711: `ingredients` at 4 workers.** Move `d63-stop-3` (Brewery settings) to a solo project, fix the
    two count assertions that assume one worker, and add `ingredients` to `COPYING_PROJECTS` with the D71
    per-worker rules (`tests/RUNNING.md`, "Writing a test for a copying project"). Run the `ingredients`
    project at `--workers=4` **twice**, green, and tell me; I run the full suite.
15. **`pickBrand`:** move it from `production/d67-batch-recipe.spec.ts` to a shared helper
    (`tests/helpers/` or `production/schedule.ts`, whichever fits the folder rules) and use it in
    `batches:35`, `d49-pencilled:48`, `d48-fix-cycle-3:97`, `d50-brewhouse-device:133`, `pre-brew:95`.
16. **`[TEST-TEMP]` brands with recipes:** setup cleanup (`seeds/synthetic.ex`, the cleanup stage) deletes
    `[TEST-TEMP]` brands **with** their recipes, versions and lines (and their batches' copies later) in the
    right order; never a `[SEED]` or real brand. ExUnit: a `[TEST-TEMP]` brand with a recipe is gone after
    setup; a `[SEED]` brand's recipe stays.
17. **`tests/impact.ts`:** add brew day ↔ ingredients, brew day ↔ yeast, and brew day ↔ production
    couplings (`source: 'D66'`, a one-line `why`), pointing at the folders D66 specs will use
    (`tests/regression/batches/` or a new `brew-day` folder: pick one and say which). Self-checks green;
    show `pnpm e2e --changed --dry-run` for a change in `inventory.ex` and in `harvests.ex`.

### D. Record

18. **`stepwise_results/d66_brew_day_COMPLETE.md`:** start it from `docs/templates/stepwise_result_template.md`
    with the Runs table in D70's format (when, where, SHA, workers, projects, passed, failed, flaky, not run,
    minutes, reruns, misses, notes). Fallback point at the top (tag `pre-d66-2026-12-15` → `e6c6afe`; the DEV
    snapshot goes in before the first DEV deploy). Add a **Bundle** table (stop, main chunk bytes, precache
    total) and an **`ingredients` timing** row (one worker vs four). Other sections as stubs.

## Checks

- `cd rockcut_api && mix test` for the files you touched, then the full `mix test` once (report the count;
  D67's is 3,544).
- `mix compile --warnings-as-errors`.
- UI: `pnpm typecheck`, `pnpm exec vite build`, `pnpm lint` (2 known errors left, item 11), `vitest`.
- The Playwright specs you added or changed: twice, green, at `--workers=4` where their project copies.
- Rows in the Runs table for each run.

## Report

Commits (SHA and subject); ExUnit, vitest and Playwright counts; per item what you changed (one line each;
say which 4989 items were already gone); the bundle before/after; the `ingredients` 1 vs 4 worker times; the
`impact.ts` entries and dry-run output; anything that surprised you or that Stop 1 should know. Mark
questions for me with `LEAD:`. Keep it short.
