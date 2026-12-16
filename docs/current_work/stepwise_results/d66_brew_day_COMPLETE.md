# D66: Brew Day — Complete

**Spec:** `docs/current_work/specs/d66_brew_day_spec.md`
**Plan:** `docs/current_work/planning/d66_brew_day_plan.md`
**Completed:** in progress (Stop 0 done 2026-12-15)

**Fallback point:** tag `pre-d66-2026-12-15` → `e6c6afe` (`develop` before D66). DEV snapshot: taken at the DEV gate (later).

---

## Summary

In progress. Stop 0 (carry-ins, code splitting, 6711, `pickBrand`, setup cleanup, `impact.ts`) is done on
`d66-brew-day`; Stops 1 onward follow the plan.

---

## Runs

Every gate run, full or partial, local and DEV: one row per run. **Misses** = specs a later run failed that the
fix loop's `--changed` didn't select. **Notes:** what the run was for, every failure, and every flaky or possibly
non-deterministic test.

| When (Denver) | Where | SHA | Workers | Projects | Passed | Failed | Flaky | Not run | Min | Reruns | Misses | Notes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 2026-12-15 17:0x–17:25 | local | `acb1cb8`…`e452d3f` (per fix) | 4 (production), 1 (ingredients, recipes) | each fix's new or changed specs, `--no-deps` (first run each) | 116 | 0 | 0 | 0 | — | 1 | 0 | Stop 0 first runs: d66-carry-ins 2, d66-batch-dialog 2, d67-batch-recipe + d48-batch-changes 23, d66-taproom-brewery-urls + unknown_url 15, d50 P107 1, d66-batches-list 2, d65-fix-3 8, d63-fix-2 8, d66-deleted-batch 2, d63-fix-1 12, d66-batch-form 3, d67-edit-batch + batches 20, then batches `--repeat-each=2` 32 (counted in the total). The first 6507 run stopped at the login page (stale persona tokens; `--project=setup` re-minted them). One combined d67-edit-batch + batches run failed 3 (minor 4, P36–P39, P40), which passed alone, on the rerun and at `--repeat-each=2`; likely the dev server reloading after an edit, not settled. |
| 2026-12-15 17:26 | local | `55d659b` | 4 | `@smoke` (`--grep @smoke --no-deps`) | 42 | 0 | 0 | 0 | 1.4 | 0 | 0 | After code splitting. |
| 2026-12-15 17:27 | local | `55d659b` | 1 | `chromium`: `app/d66-lazy-chunk` | 2 | 0 | 0 | 0 | 0.1 | 0 | 0 | The failed-chunk reload and the error boundary. |
| 2026-12-15 17:27 | local | `40dadd5` + work tree | 1 | `ingredients` `--no-deps` (baseline, stopped) | — | — | — | — | — | 0 | 0 | Stopped at 113/282: I moved d63-stop-3 and changed the config mid-run, so workers loaded files that had moved. Not a baseline. It did find one real failure first: d63-stop-2 :302 (the Location help said "oldest" for a hop in use order, my 6899 text); fixed in `9615340`. |
| 2026-12-15 17:38 | local | `9615340` | 4 | `ingredients`: `d63-stop-2` | 18 | 0 | 0 | 0 | 0.7 | 0 | 0 | The 6899 help fix. |
| 2026-12-15 17:40 | ExUnit | `9615340` | — | full `mix test` | 3,558 | 0 | 0 | 0 (1 excluded, `:workbook`) | 9.9 | 0 | — | Slow because `ingredients` ran in the browser beside it (D67's count: 3,544; +14 D66). |
| 2026-12-15 17:40 | local | `9615340` + 6711 work tree | 4 | `ingredients` `--no-deps` (6711, run a) | 247 | 2 | 0 | 0 | 10.2 | 0 | 0 | owner O2 (Grains' children counted O3's `[TEST-TEMP]` child from another worker: fixed) and slow S4 (4 reads still open at 5 s while the full `mix test` ran beside it; 3 of 3 alone, and green in runs d and e). |
| 2026-12-15 17:5x | local | same + O2 fix | 4, `--repeat-each=3` | `ingredients`: `owner`, `slow` | 21 | 0 | 0 | 0 | 0.7 | 0 | 0 | |
| 2026-12-15 17:5x | local | same | 4 | `ingredients` `--no-deps` (runs b, c) | 248, 248 | 1, 1 | 0 | 0 | 8.4, 8.6 | 0 | 0 | Both runs: d64 :164 (the brick pitch named "the first open batch", another worker's `[TEST-TEMP]` batch that was deleted meanwhile; the test now makes its own). |
| 2026-12-15 18:0x | local | same + d64 fix | 4, `--repeat-each=2` | `ingredients`: `d64` | 14 | 0 | 0 | 0 | 0.5 | 0 | 0 | |
| 2026-12-15 18:07 | local | `ac66ba4` | 4 | `ingredients` `--no-deps` (runs d, e) | 249, 249 | 0, 0 | 0 | 0 | 8.7, 9.6 | 0 | 0 | 6711: two clean runs at 4. |
| 2026-12-15 18:25 | local | `ac66ba4` | 1 | `ingredients` `--no-deps` | 249 | 0 | 0 | 0 | 23.0 | 0 | 0 | Timing comparison: the same 249 tests at 1 worker. |
| 2026-12-15 18:48 | local | `ac66ba4` | 1 | `ingredients-solo` `--no-deps` | 33 | 0 | 0 | 0 | 1.6 | 0 | 0 | d63-stop-3 and d67-locations in their new project. |
| 2026-12-15 18:51 | local | `af39fc4` | 4, `--repeat-each=2` | `production`: d66-batch-dialog, d66-batches-list, d66-deleted-batch, d66-batch-form, d50-brewhouse-device, batches, d49-pencilled, d48-fix-cycle-3, pre-brew, d67-batch-recipe, d48-batch-changes, d67-edit-batch | 168 | 0 | 0 | 0 | 6.4 | 0 | 0 | Stop 0's second and third runs of the changed production specs (`pickBrand` included). |
| 2026-12-15 18:57 | local | `af39fc4` | 4, `--repeat-each=2` | `chromium`: d66-taproom-brewery-urls, unknown_url, d66-lazy-chunk; `recipes`: d66-carry-ins | 38 | 0 | 0 | 0 | 1.1 | 0 | 0 | Same, for the other projects (`recipes` runs at its config's 1 worker). ingredients' changed specs (d65-fix-3, d63-fix-1, d63-fix-2) were in runs d and e. |
| 2026-12-15 19:00 | local (lead) | `2c3f363` | 4 | full `pnpm e2e` (`e2e-results/20261215-190047/`) | — | 4 | 0 | 0 | — | 1 | 0 | Lead's run. 4 production failures: d48-fix-cycle-1 :164, d50-brewhouse-touch :32, flags-cips :49 (every time, alone at 1 worker too) and d48-fix-cycle-4 :29 (passed on rerun). Cause: test data, not Stop 0 code (next rows). |
| 2026-12-15 19:5x | local | `2c3f363` + probes | 1 | `production`: the three, one at a time | 0 | 3 | 0 | 0 | — | 3 | 0 | The cause: 24 kept `[TEST-TEMP]` batches (D64 Stop 4: purchased yeast pitched, left with no tank for `mix rockcut.synthetic.setup`), about 3 per `ingredients` run since this morning's reseed, made the Unassigned lane 972 px tall. flags-cips: its no-tank batch is the grid's last row, under the snackbar. d48 phone: "the grid's end less 150 px" put the bar 197 px above the grid. d50: the dot scrolls to the middle, under Continue; the mouse click un-hushes the long-pressed dot's tooltip (open 1.5 s), which takes the click. Fixed in the tests (`77a93d5`): they assumed a short Unassigned lane. |
| 2026-12-15 20:1x | local | `77a93d5` (work tree) | 4, `--repeat-each=2` | `production`: d48-fix-cycle-1 :164, d50-brewhouse-touch, flags-cips, d48-fix-cycle-4 | 20 | 2 | 0 | 0 | 1.0 | 0 | 0 | The three pass both times. d48-fix-cycle-4 X2 fails only when its two repeat copies run at once (each drags onto the other's same-named Q1SE lane); 3 of 3 alone at 1 worker. |
| 2026-12-15 20:1x | local | `77a93d5` (work tree) | 4 | `production`: the four named tests (:164, :32, :49, X2 :29), two runs | 4, 4 | 0, 0 | 0 | 0 | 0.2, 0.2 | 0 | 0 | The lead's ask: the four, twice. |
| 2026-12-15 20:2x | local | `77a93d5` | 4 | `production` `--no-deps` (all 259; the drag specs were asked for) | 257 | 2 | 0 | 0 | 10.0 | 1 | 0 | d49-pencilled P131 dropped its pencilled bar (dragged up from the tall Unassigned lane) on another worker's FV lane; d49-task-list's cleanup then couldn't retire that tank (the X1 batch was in it). Both files 8 of 8 on rerun. Worker overlap, made likelier by the long drag. |

---

## Bundle

Main chunk = `dist/assets/index-*.js` from `pnpm exec vite build`; precache = the PWA plugin's total (every
chunk is in `dist/sw.js`'s manifest; `maximumFileSizeToCacheInBytes` stays 3 MiB).

| Stop | SHA | Main chunk (bytes) | JS chunks | Precache |
|---|---|---|---|---|
| Before Stop 0 | `e452d3f` | 2,143,594 (gzip 644 kB) | 2 | 19 entries, 2,325.54 KiB |
| Stop 0 (route-level `lazy`) | `55d659b` | 776,578 (gzip 248 kB) | 116 | 133 entries, 2,380.50 KiB |
| End of Stop 0 | `af39fc4` | 776,578 (gzip 248 kB) | 116 | 133 entries, 2,380.69 KiB |

Every route page but Home, sign-in, the forced reset and the not-found pages loads as its own chunk
(`src/lib/lazyPage.ts`, one `Suspense` around the routes with a page spinner). The largest other chunks:
the data grid 405,818, the Gantt 118,908, the task boards 67,721. A chunk that fails to load (a tab left open
across a deploy, whose build's chunks are gone) reloads the page once onto the new build; a second failure
within 30 s shows the error boundary with Reload, never a blank page (`tests/regression/app/d66-lazy-chunk.spec.ts`).

---

## `ingredients` at 4 workers (6711)

`ingredients` joins `COPYING_PROJECTS` (each worker as its own `brewer1`, `brewer2` and `breweryMgr` copies) and
runs at 4 in a lane of its own. `d63-stop-3` (the one Brewery settings row) and `d67-locations` (the one
Ready to use set; `fullyParallel` would spread its R1 and RF1–RF3 across workers) moved to a new project,
`ingredients-solo`: one worker, alone, runner stage 5, original personas. It can't share a stage with
`recipes` (which changes Brewery settings too), with `production` (whose flags read Ready to use) or with
`brewery-solo` (d67-locations' batches put tasks on the Brewery board). `recipes`, `d58` and `production-solo`
move to stage 6 and `brewery-solo` to stage 7. The two tests that assumed one worker: owner O2 (Grains'
children, with O3's `[TEST-TEMP]` child from another worker) and d64's brick pitch (it named the first open
batch, another worker's, which could be deleted meanwhile).

| Layout | Tests | Workers | Minutes | Source |
|---|---|---|---|---|
| Before (one project) | 280 | 1 | 24.7 | D67 Stop 5 full run, 2026-12-10 15:30 |
| After: `ingredients` | 249 | 1 | 23.0 | 2026-12-15 18:25, `ac66ba4` |
| After: `ingredients` | 249 | 4 | 8.7, 9.6 | 2026-12-15 18:07, two runs, `ac66ba4` |
| After: `ingredients-solo` | 33 | 1 | 1.6 | 2026-12-15 18:48 |

Stages 4 + 5 together: about 10.3–11.2 min, down from 24.7 (one-project numbers from the lead's full run;
the lead's next full run gives the stage times in place).

---

## Stop 0

Commits `acb1cb8`…`af39fc4` on `d66-brew-day`.

1. **6507 (bittering hop Use):** a Use other than Boil or First Wort clears the bittering mark in the same
   write (`Recipes.update_line`); a refused Use cell shows the stored Use once another save on its row works.
2. **6895, 6896 (batch dialog):** the dialog's saves queue on one `lock_version` (`useBatchSave`); a
   stale recipe save shows the stored recipe; the volume field follows the stored value unless edited.
3. **6897 (Batches list at 360 px)** and 5203's Status filter label.
4. **6898:** a non-Brewery shared device typing a Brewery or ingredients URL goes Home.
5. **6899:** Record movement names every location it will draw from and says the draw order; after
   d63-stop-2 caught the hop case, it names the lot order in use (oldest, use order, or the picked lot).
6. **Maker search (D70):** "Other maltster…" keeps every typed key on Add; d65-fix-3's retry removed.
7. **6303:** a product naming a missing ingredient is a 422 "does not exist", not a 500.
8. **D63 Back carry-in, 6302:** a batch deleted on the Gantt or its page says "This batch was deleted" from
   Back and Forward (`deletedRows.ts`); detail pages delete through `afterBackCloses`.
9. **5910:** a brewed batch's drag isn't refused by a finished step (API and `gantt.ts`).
10. **Edit Batch (D70 lint, 5203, 4989):** the form keyed on the batch and its `lock_version`, no
    setState-in-effect; labelled selects; range sentences instead of cast errors; `/batches/new`. 4989
    items already gone: the "more than 0" fields (the batch form never had them; they went with D68 and
    the brew-turn dialog), the doubled error alert (renders once) and "Edit Batch number" (D67 6285).
    4986 stays for Stop 5.
11. **3856:** `RockcutApi.Repo.Health` (query telemetry percentiles, slow and busy counts, SQLite size, WAL
    size, `busy_timeout`, passive checkpoint), logged every `REPO_HEALTH_INTERVAL_MS`; off in test.
12. **D70 lint:** 3 → 2 errors (`BatchLogEntryDialog.tsx:32`, `BrewTurnDialog.tsx:28` left, as the brief says).
13. **Code splitting:** see Bundle.
14. **6711:** see above.
15. **`pickBrand`** in `batches`, `d49-pencilled`, `d48-fix-cycle-3`, `d50-brewhouse-device` and `pre-brew`.
16. **`[TEST-TEMP]` brands with recipes:** setup's cleanup already deleted them with their recipes,
    versions, lines, batches and substitutes; `d66_cleanup_test.exs` pins it (a `[SEED]` recipe rebuilt, a
    real brand's recipe kept).
17. **`impact.ts`:** `brew-day-uses-stock`, `brew-day-pitches-yeast`, `brew-day-on-the-schedule`. D66's specs
    live in `tests/regression/production/d66-*.spec.ts`. Self-checks green.
18. This document.

---

## Implementation Details

Stops 1 onward.

---

## Testing

Per stop, in the Runs table.

---

## Deviations from Spec

- 6711 moved `d67-locations` to `ingredients-solo` as well as `d63-stop-3` (the brief named only
  `d63-stop-3`): it changes the one Ready to use set, and `fullyParallel` spreads its tests across workers.
- `ingredients-solo` is a stage of its own (stage 5), so the later stages renumber.

---

## Follow-Up Items

- [ ] Setup deletes any recipe named `[SEED]…` on any brand (D67 Stop 2). A recipe copied from a `[SEED]`
  recipe keeps the default name "[SEED] … 1.0", so a real brand's copy would go at the next reseed (DEV
  and local only). Lead's call.
- [ ] The local API needs a restart for `RockcutApi.Repo.Health` to run (a new supervised child).
