# D66: Brew Day — Complete

**Spec:** `docs/current_work/specs/d66_brew_day_spec.md`
**Plan:** `docs/current_work/planning/d66_brew_day_plan.md`
**Completed:** 2026-12-21 (DEV gate; Stops 0–5 done 2026-12-16, Stop 6 and the local QA fixes 2026-12-17). DEV QA gaps carried to D72 (Matt). Ships with D67, D68, D72 and D69.

**Commit → ready:** gate build `8108706e` (DEV Playwright run 2, 2026-12-21 00:02) → `26cafe21` (spec-only race fixes, 44/44 on DEV) → merge approved by Matt 2026-12-21 after the DEV QA, with its 10 gaps carried to D72.

**Fallback point:** tag `pre-d66-2026-12-15` → `e6c6afe` (`develop` before D66). DEV snapshots: `vs_jbYByyMYe0JSlnJVXo9n` (12-17, before the first D66 deploy), `vs_K3PpVV1PY5DSzDMOgekD` (12-20, before `8108706`).

---

## Summary

Brew day on `d66-brew-day`, Stops 0–5 done; the gate (Stop 6) is next. Stop 0: the carry-ins (§3), code
splitting, 6711, `pickBrand`, setup cleanup, `impact.ts`. Stop 1: the batch's own recipe, a recipe per turn,
the batch recipe editor, 6503. Stop 2: the turn screen, check-off and un-check movements, corrections,
holding the turn on the brewhouse device, No brew record, Undo start. Stop 3: readings, °P / SG (4987), the
gravity ledger, IBU per lot, the hop swap, the sugar calculator, Add line. Stop 4: the pitch, Yeast source
needed, Link a source, Add yeast with backdating. Stop 5: the batch page from one read, the log timeline in
Denver time (4986), the filled-in Brew Log (6712), the old brew-turn and log-entry dialogs and routes
removed, lint 0 errors (4084).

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
| 2026-12-15 ~20:4x | ExUnit | Stop 1 work tree | — | full `mix test` | 3,481 | 77 | 0 | 0 (1 excluded) | 3.8 | 1 | — | Stop 1, first full run. 74 were "Database busy": I ran my new test file against the test DB while it ran (my mistake, not code). Real: the out-of-range sweep had no value for the new `:number` path key (2) and NeedInput's query-count test (18 > 16: turn picks and copy lines; the overrides then joined into the copy-lines query, the limit set to 18 and a copies case added at ≤ 19). |
| 2026-12-15 ~21:4x | ExUnit | `1f438c7` + turn-number guard | — | full `mix test` (alone) | 3,596 | 0 | 0 | 0 (1 excluded) | 3.8 | 0 | — | Clean. |
| 2026-12-15 21:57 | local | `9c495a3` (work tree) | 1 (`recipes`) | `recipes`: d67-additions | 7 | 0 | 0 | 0 | 1.1 | 0 | 0 | Lead answer 5: the spec puts the version on the batch (its turn rows follow), no old brew turn. |
| 2026-12-15 22:07 | local | `93af76a` (work tree) | 4 | `production`: d66-own-recipe (first run) | 3 | 2 | 0 | 0 | 0.3 | 0 | 0 | Two expectations of mine: a published version shows its name ("1.1 · More hop"), and weights read "2.0 lb". Spec fixed. |
| 2026-12-15 22:0x | local | same | 4 | `production`: d66-own-recipe, two runs | 5, 5 | 0, 0 | 0 | 0 | 0.3, 0.3 | 0 | 0 | |
| 2026-12-15 22:1x | local | same | 4 | `production`: d66-unsaved, two runs | 3, 3 | 0, 0 | 0 | 0 | 0.4, 0.4 | 0 | 0 | 6503. |
| 2026-12-15 22:10 | local | same | 4 | `recipes` (all) + `production`: d66-batch-dialog, d66-batch-form, d67-batch-recipe, d67-edit-batch, d66-deleted-batch | 106 | 0 | 0 | 0 | 10.9 | 0 | 0 | The recipe editor now runs on the shared `useRecipeWrites`/`RecipeBody` and the data router: every recipes spec, and the batch dialogs. |
| 2026-12-15 22:2x | local | `cd60c7d` (work tree) | 4 | `recipes`: editor, stop7, stop8, slow-network, two-people; `production`: d66-own-recipe, d66-unsaved | 50 | 0 | 0 | 0 | 6.2 | 0 | 0 | After the lint fixes (refs set in a layout effect). |
| 2026-12-15 22:31 | local | `cd60c7d` + 13a fix | 4, `--repeat-each=5` | `production`: all six d66-* files | 76 | 0 | 0 | 0 | 2.4 | 0 | 0 | 13a: d66-deleted-batch 5 of 5 with the fix (below). |
| 2026-12-15 22:34 | local | same | 4 | `production` (all 267) | 266 | 1 | 0 | 0 | 11.1 | 1 | 0 | templates :157 P15 (a ramp's phase label read "" at 5 s; the template editor isn't touched by Stop 1); 16 of 16 at `--repeat-each=3` next. d67-edit-batch and batches ran together here and passed (13). |
| 2026-12-15 22:4x | local | same | 4 | `ingredients`: d64-scenarios, d64-local-qa | 24 | 0 | 0 | 0 | 0.8 | 0 | 0 | 13b: kept batches un-pitched and deleted. |
| 2026-12-15 22:4x | ExUnit | `d2b969c` | — | full `mix test` | 3,598 | 0 | 0 | 0 (1 excluded) | 11.0 | 0 | — | Slow: the `production` run above was in the browser beside it (dev DB, not the test DB). |
| 2026-12-15 22:49 | local | `d2b969c` + 13b | 4 | `ingredients`: d64-scenarios, d64-local-qa, d64 | 30 | 1 | 0 | 0 | 1.0 | 0 | 0 | d64 :113: `ECONNRESET` on a GET: the dev API reloaded as `mix format` rewrote two of my files. Not the test. |
| 2026-12-15 22:5x | local | `f48883a` (work tree) | 4 | `ingredients`: d64-scenarios, d64 | 18 | 0 | 0 | 0 | 0.6 | 0 | 0 | No new kept batch (dev DB checked read-only). |
| 2026-12-15 ~23:2x | ExUnit | Stop 2 work tree | — | full `mix test` (alone) | 3,633 | 3 | 0 | 0 (1 excluded) | 4.0 | 1 | — | Stop 2, first full run. All three mine: the Authz boundary scan read the count rule in `brew_day.ex` as a role read (marked a data invariant), `Movement`'s two new belongs_to weren't in `validate_parents` (missing-parent sweep), and the board's linked-task JSON gained `brew_turns`. The D67/D68 brew-day check-offs passed: No brew record asks only batches with turn rows. |
| 2026-12-15 ~23:5x | ExUnit | `cdf3b6f` | — | full `mix test` (alone) | 3,640 | 0 | 0 | 0 (1 excluded) | 4.0 | 0 | — | Clean. |
| 2026-12-16 | local | `ccc99fc` | 4 | `production`: d66-brew-turn (first run, after the dev DB migrations) | 0 | 5 | 0 | 0 | 7.5 | 0 | 0 | All 5 at Start: the turn screen called `/production/…` without `/api` (fixed in `d5dbeaf`). The 5 planned batches left were deleted by id (each checked `planned` and `[TEST-TEMP] D66 …` first); the spec now deletes a never-started batch itself. |
| 2026-12-16 | local | `ccc99fc` + `/api` fix | 4 | `production`: d66-brew-turn | 0 | 5 | 0 | 0 | 1.6 | 0 | 0 | Two causes. Every check was 422 "client id: is invalid": `ParamIds` took the UUID `client_id` for a row id (exempted, `7b09603`; an ExUnit test posts a UUID through the route). Four workers started turn 1 at once with the same suggested batch number; the losers' refusal showed behind the Start dialog. The dialog now shows it and suggests the next number again; the spec leaves the number blank, so the API takes the next one inside its write. |
| 2026-12-16 | local | `d5dbeaf`…`4158f4b` (work tree) | 4 | `production`: d66-brew-turn, two runs | 5, 5 | 0, 0 | 0 | 0 | 0.3, 0.3 | 0 | 0 | Stop 2's new spec, twice green at 4 workers. |
| 2026-12-16 | local | same | 4 | `production`: batches, d47-qa-fixes, d48-fix-cycle-5/6/7, d49-pencilled, d49-undo-retry, d50-brewhouse-device, d50-brewhouse-touch, d64-harvest, d64-harvest-touch, d66-own-recipe, d66-unsaved, pre-brew, steps, test-results, d67-batch-recipe | 112 | 2 | 0 | 0 | 4.9 | 0 | 0 | The existing specs on the screens Stop 2 changed (Gantt check-off, step dialog, batch page Turns). d67-batch-recipe :455 and :514 check a brew day off through the API on a batch with a recipe and no turn: 422 `needs_no_record_approval`. Made.checkOff now sends `no_brew_record: true` (ignored where not asked); :455 expects the brewed parent's reason `no_record` (was `brewed`). |
| 2026-12-16 | local | same + spec fixes | 4, `--repeat-each=2` | `production`: d67-batch-recipe | 30 | 0 | 0 | 0 | 1.5 | 0 | 0 | |
| 2026-12-16 | local | same | 4 | `ingredients`: d64-stop3, d64-local-qa, d64-scenarios, d64, d64-stop2, d67-planned-need, lots | 42 | 1 | 0 | 0 | 1.9 | 1 | 0 | d64 :298 `ECONNRESET` on a GET: the dev API reloaded as I edited `param_ids.ex`. d64 7 of 7 on the rerun. |
| 2026-12-16 | local | same | 4 | `production`: d48-batch-changes, d48-fix-cycle-2, d48-split-select, d49-task-list, flags-cips, batches, steps; `brewery-board`: task-board-linked | 65 | 1 | 0 | 0 | 2.8 | 1 | 0 | The rest of `Made.checkOff`'s callers. d48-batch-changes :211 (drag auto-scroll in a short window) failed once, then 16 of 16 at `--repeat-each=2`. Possibly the Unassigned lane: 13 Brewing turn-spec batches with no tank sit there (below). |
| 2026-12-16 | ExUnit | `4158f4b` | — | `d66_brew_day_test`, `param_ids_test` | 34 | 0 | 0 | 0 | — | 0 | — | The route check with a UUID client id. |
| 2026-12-16 | ExUnit | LEAD 2 work tree | — | full `mix test` (alone) | 3,417 | 224 | 0 | 0 (1 excluded) | 4.0 | 15 | — | LEAD 2: every batch with no turn started is asked, so every older test that checks off a brew day got 422 `needs_no_record_approval`. Each now sends `"no_brew_record" => true` (two passes over the calls). |
| 2026-12-16 | ExUnit | LEAD 2 + LEAD 4 work tree | — | full `mix test` (alone) | 3,635 | 13 | 0 | 0 (1 excluded) | 10.0 | 10 | — | 12 check-offs the first pass missed (lambdas, an `attrs` variable, the board's task route) and the Authz boundary scan on Undo start's two event/entry reads (marked data invariants). Slow: Playwright ran beside it on the dev DB. |
| 2026-12-16 | ExUnit | same + fixes | — | the 9 files above; then full `mix test` (alone) | 214; 3,648 | 3; 0 | 0 | 0 (1 excluded) | 9.5 | 0 | — | The last 3 built `attrs` in a variable; fixed, 80 of 80. Full run clean: 3,648 (6 Undo start tests, 1 parity test). |
| 2026-12-16 | local | `4158f4b` + LEAD 4 (work tree) | 4 | `production`: d66-brew-turn (first run with Undo start) | 5 | 1 | 0 | 0 | 0.4 | 0 | 0 | The new Undo start test expected an empty batch number; a planned batch reads its P-number again. Expectation fixed. |
| 2026-12-16 | local | same | 4 | `production`: d66-brew-turn, two runs | 6, 6 | 0, 0 | 0 | 0 | 0.4, 0.4 | 0 | 0 | Cleanup un-checks, undoes each start as `breweryMgr` and deletes each batch; nothing left (dev DB checked read only: 0 turn-spec batches). |
| 2026-12-16 | local | same | 4 | `production` (all 271) | 268 | 3 | 0 | 0 | 11.2 | 0 | 0 | d48-fix-cycle-4 :29: a bar drag overlapped another worker's batch in the same tank; 6 of 6 alone. gantt :46 and :64: "58° change late" where the seed's Set temp is due today: the dev seed is a day old (not D66; fails alone too). LEAD: a reseed. |
| 2026-12-16 | local | same | 4 | `brewery-board`, `brewery-solo` (`tasks/`, `brewery/`) and `ingredients`: d64-stop3, d63-stop-0, d64-local-qa, d64-scenarios | 282 | 3 | 0 | 0 | 10.9 | 0 | 0 | The other check-off users. d64-scenarios :231 (`page.goto` aborted) and :182, and brewery-solo unfinished-and-future :55 (a task another worker deleted: the solo project ran beside the others). All 13 pass alone at 1 worker. |
| 2026-12-16 ~03:1x | local | `ec2ef14` | 1 | `production`: gantt :46, :64 (alone, after the lead's reseed at 03:10) | 2 | 0 | 0 | 0 | 0.2 | 0 | 0 | The two seed-date failures above: the day-old seed, not D66. |
| 2026-12-16 07:29 | local (lead) | `ec2ef14` | runner | full local Playwright after Stop 2 (reseeded first), `e2e-results/20261216-072939/` | 1,251 | 2 | 0 | — | 46.9 | 0 | 0 | One regression at 1366 px and 360 px: ingredients d63-fix-1 :70 (batch), "not found" drawn between the Delete and the list (D63/6302). Stop 1's 13a (`4f74d07e`) drew "not found" as soon as the delete marked the row, before the page left. Fixed below. 4 of 4 alone before the fix. |
| 2026-12-16 | local | `ec2ef14` + fix (work tree) | 4 | `ingredients`: d63-fix-1, two runs | 12, 12 | 0, 0 | 0 | 0 | 0.3, 0.3 | 0 | 0 | The batch page keeps drawing the batch until it has left for the list; a Back after that shows "not found" even if the page never unmounted (13a). |
| 2026-12-16 | local | same | 4 | `production`: d66-brew-turn, d66-deleted-batch | 8 | 0 | 0 | 0 | 0.3 | 0 | 0 | d66-deleted-batch is 13a's own spec. Vitest 698, typecheck clean. |
| 2026-12-16 | ExUnit | Stop 3 work tree | — | `d66_readings_test` (new), first runs | 25; 30; 33 | 8; 3; 0 | 0 | 0 | — | 2 | — | Mostly my expectations (a float aim, the made-up recipe weaker than §15's so the pre-boil reading moved to 4 °P in ExUnit, the grain lot changed on the lot drawn, not the expected one). One real: Add line on a recipe-less turn failed the line changeset's `version_id` required check; the checks now run on a stand-in version id (never saved). |
| 2026-12-16 | ExUnit | Stop 3 work tree | — | the D66 files, `planning/`, `recipes/`, the Brew Log, missing-parent, ParamIds, wrong-type and out-of-range sweeps | 388 | 0 | 0 | 0 (1 excluded) | 0.7 | 0 | — | |
| 2026-12-16 09:57 | ExUnit | Stop 3 work tree | — | full `mix test` (alone) | 3,681 | 0 | 0 | 0 (1 excluded) | 4.0 | 0 | — | +33 (`d66_readings_test`). |
| 2026-12-16 10:04 | local | `04e588f` | 4 | `production`: d66-readings, d66-brew-turn (first run, after the lead's dev DB migrations at 10:03) | 10 | 1 | 0 | 0 | 0.5 | 0 | 0 | d66-readings :177 (turn 2 Aim for): the spec waited for the batch number field on turn 2's Start dialog, which only turn 1 has. Its `startTurn` takes `numbering`. |
| 2026-12-16 10:05 | local | `04e588f` + spec fix | 4 | `production`: d66-readings, d66-brew-turn, three runs | 11, 11, 11 | 0, 0, 0 | 0 | 0 | 0.5 each | 0 | 0 | Stop 3's spec (5) and Stop 2's (6), green at 4 workers. |
| 2026-12-16 10:06–10:37 | local | same | 4 | the `impact.ts` couplings of Stop 3's UI files: `production` (276), `production-solo` (1), `ingredients` (249), `ingredients-solo` (33), `recipes` (79), one project at a time | 636 | 2 | 0 | 0 | 31.2 | 1 | 0 | `TurnPage`/`TurnReadings` select brew-day-on-the-schedule and area-brands-and-batches (production, ingredients, recipes, with their solo projects); `lib/brewDay.ts`, `lib/brewingUnits.ts`, `lib/gravity.ts`, `GravityField` and `useGravityUnit` are SHARED (the full suite, not run; the whole production project covers the Gantt's use of `brewDay.ts`, and ingredients covers the account settings in `brewingUnits.ts`). Failed: ingredients d63-fix-1 :70 (360 px, Back after deleting a brand) and d64 :298 (360 px, no sideways scroll; it hit `ECONNRESET` in Stop 2 too); both pass alone at 1 worker. Neither page is touched by Stop 3. |
| 2026-12-16 10:39 | local | same | 1 | `ingredients`: d63-fix-1 :70, d64 :298 (alone) | 11 | 0 | 0 | 0 | 0.8 | 0 | 0 | The two above (the line filters also picked up neighbouring tests). |
| 2026-12-16 10:4x | ExUnit | Matt's decision 1 (work tree) | — | `d66_readings_test`, `d66_brew_day_test` | 67; 68 | 1; 0 | 0 | 0 | — | 1 | — | The new 1.0 °P reading added a fourth event to the History test's list; it now reads the `og` events only. |
| 2026-12-16 10:4x | local | same | 4 | `production`: d66-readings, d66-brew-turn, two runs | 11, 11 | 0, 0 | 0 | 0 | 0.5, 0.5 | 0 | 0 | 1.059 typed in °P refused, switched to SG, saved. The spec puts brewer1's `gravity_unit` back to °P before and after each test (the switch saves it on the account); the device's reading is 14.7 °P. Vitest 719. |
| 2026-12-16 | ExUnit | Matt: two decimals in °P (work tree) | — | `d66_readings_test`, `d66_brew_day_test` | 68 | 0 | 0 | 0 | — | 0 | — | 14.25 and 1.05 °P saved as their SG; 1.050 and 14.255 refused. |
| 2026-12-16 | local | same | 4 | `production`: d66-readings, d66-brew-turn, two runs | 11, 11 | 0, 0 | 0 | 0 | 0.5, 0.5 | 0 | 0 | The phone test enters OG 14.25 °P (stored 1.0579 SG). Vitest 719. |
| 2026-12-16 | ExUnit | Stop 4 work tree | — | `backdating_test` | 9 | 0 | 0 | 0 | — | 0 | — | The backdating rule, one test per branch, before any UI (committed `1646fe5`). |
| 2026-12-16 ~11:0x | ExUnit | Stop 4 work tree | — | `d66_yeast_test` + the route suites (`authz_parity/brew_turn`, `device_route_matrix`, wrong-type, missing-parent, `param_ids`, `authz_boundary`) | 78 | 0 | 0 | 0 | — | 2 | — | First runs: the screen's strain read the turn's lines without the yeast line (it takes `BatchCopy`'s lines now); Change made a new pitch id (it updates the row now, `lock_version` + 1); the boundary scan flagged two `kind ==` filters (written as `in`). |
| 2026-12-16 11:1x | ExUnit | `7af5455` (work tree) | — | full `mix test`, alone | 3,721 | 1 | 0 | 0 (1 excluded) | 4.0 | 1 | — | The one: `d64_local_qa` "every row that points at a batch" lists `yeast_harvests.source_batch_id` now (Add yeast "from a batch"); `batches_with_yeast/1` counts it so the delete refuses with D64's sentence, and the test names it. That file, `d66_yeast_test` and D64's five controller files pass after (201 + 33). |
| 2026-12-16 11:3x | vitest | `683c6ff` | — | all | 722 | 0 | 0 | 0 | — | 0 | — | 719 + 3 (`d66StopFour.test.ts`: the brink line, pitch words, History lines). |
| 2026-12-16 | local | — | — | `production/d66-yeast.spec.ts` | — | — | — | 6 | — | — | — | **Not run:** migration `20261216140001` isn't on the dev DB, so the dev API answers 503 (`PendingMigrationError`) for every request. Waiting on the lead. An accidental `pnpm e2e --help` started the setup stage; it stopped at the first token check (503), no spec ran. |
| 2026-12-16 11:37 | — | — | — | — | — | — | — | — | — | — | — | The lead ran migration `20261216140001` on the dev DB and restarted the API. |
| 2026-12-16 ~13:0x | ExUnit | work tree (LEAD 2, 3) | — | `d66_yeast_test`, `backdating_test`, D64's five controller files, `authz_boundary` | 48 + 231 | 0 | 0 | 0 | — | 1 | — | By-date checks and Add yeast's Remove. One first-run miss in my test (a dirty brink needed `dirty_ok`). |
| 2026-12-16 ~13:1x | local | `bdc1d8c` | 4 | `production`: d66-yeast, first run | 5 | 1 | 0 | 0 | 0.4 | 0 | 0 | The pitch test started turn 2 as if it numbered the batch (only turn 1 does). Spec fix. |
| 2026-12-16 ~13:1x | local | same | 4 | `production`: d66-yeast, two runs | 5, 5 | 1, 1 | 0 | 0 | 0.4, 0.4 | 0 | 0 | Cleanup: turn 2's Undo start was refused by turn 1's pitch (Stop 2's batch-wide "yeast was pitched" check). Product fix `032e8bd`: a turn's own pitches count only for that turn; a pitch outside the turns still blocks. The two runs left batches 26845 and 26849 (with pitches) and brinks 3466 and 3472; removed by exact id through the API with a throwaway spec (deleted after), and recipes 4033 and 4037 retired. |
| 2026-12-16 13:17 | local | `032e8bd` | 4 | `production`: d66-yeast, two runs | 6, 6 | 0, 0 | 0 | 0 | 0.4, 0.4 | 0 | 0 | Green twice. |
| 2026-12-16 13:19 | local | same | 4 | `production`: d66-*, d64-harvest* (coupled) | 44 | 0 | 0 | 0 | 1.9 | 0 | 0 | Once. |
| 2026-12-16 13:21 | local | same | 4 | `ingredients`: lots, d64* (Yeast pages, History, RemovePitchDialog, scenarios), d67-planned-need, d63-stop-0 (coupled) | 54 | 1 | 0 | 0 | 2.2 | 1 | 0 | d64 :201 (strain types) failed on `apiRequestContext.get: read ECONNRESET` (a request dropped, not an assertion); passed alone at once. Not touched by Stop 4. |
| 2026-12-16 13:23 | local | same | 4 | `brewery-board`: task-board-d64-harvest (coupled) | 4 | 0 | 0 | 0 | 0.2 | 0 | 0 | Once. |
| 2026-12-16 13:24 | ExUnit | `032e8bd` | — | full `mix test`, alone | 3,732 | 0 | 0 | 0 (1 excluded) | 4.0 | 0 | — | After LEAD 2 and 3. |
| 2026-12-16 ~14:5x | ExUnit | Stop 5 work tree | — | `d66_batch_page_test` (new) | 15 | 4 | 0 | 0 | — | 4 | — | First run: the 4-turn case (turns are 1–3; now 2 vs 3), a recipe-less brand that already had a recipe, the drift guard's Need entries (per batch with `turn_numbers`, now compared by section and lb), a turn's IBU `false` not `nil` (product fix). Then 15/15. |
| 2026-12-16 ~15:0x | ExUnit | Stop 5 work tree | — | full `mix test`, alone (to find what the removals broke) | 3,708 | 39 | 0 | 0 (1 excluded) | 4.0 | 39 | — | The old `/recipe_versions/:id/brew_log` route (recipes, stop7, d67-additions, parity), the device route matrix, ranges (BrewTurn's old columns), missing-parent (`/api/brew_turns`), three D66 tests that wrote the dropped columns. All moved to the new routes or readings; none skipped. |
| 2026-12-16 ~15:1x | ExUnit | same | — | those 12 files + `wrong_type_ids_sweep` + new `authz_parity/batch_page` | 269 | 0 | 0 | 0 | — | 0 | — | Green. |
| 2026-12-16 ~15:4x | local | `6deeabb` + spec | 4 | `production`: d66-batch-page (new), first runs | 5 | 4, 2, 1 | 0 | 0 | 0.2 | 0 | 0 | Spec fixes (a yeast product needs a maker; checks answer 200; a field's text includes its label) and one product fix: the sections' shared hook read the page again on mount (two `/page` reads), fixed in `33d9f2d` (`refetchOnMount: false`). |
| 2026-12-16 ~15:5x | local | `33d9f2d` + spec | 4 | `production`: d66-batch-page, two runs | 5, 5 | 0, 0 | 0 | 0 | 0.2, 0.2 | 0 | 0 | Green twice. |
| 2026-12-16 ~15:5x | local | same | 4 | `production`: d66-batch-form, -brew-turn, -deleted-batch, -own-recipe, -unsaved, -readings, -yeast, d67-batch-recipe, -edit-batch, -planned-need, d48-fix-cycle-3 (read BatchDetail) | 58 | 0 | 0 | 0 | 2.6 | 0 | 0 | Once. |
| 2026-12-16 ~16:0x | local | same | 4 | `ingredients` (the three below), **without `--no-deps`** | — | — | — | — | ~10 | — | — | My mistake: `--project=ingredients` ran its dependency `production` too (546 tests). Stopped at 279/546; no runner left. The interrupted tests' afterEach didn't run, so a few `[TEST-TEMP]` rows may be left on the local dev DB (setup's clean-up takes them). |
| 2026-12-16 ~16:1x | local | same | 4 | `ingredients --no-deps`: d63-stop-0, d64-local-qa, d64-stop3 (open the batch page) | 29 | 0 | 0 | 0 | 1.3 | 0 | 0 | Once. |
| 2026-12-16 ~16:2x | local | same | 1 | `recipes --no-deps`: brew-log, editor, stop7, versions, carry-ins, brands-settings, refusals | 59 | 1 | 0 | 0 | 7.2 | 1 | 0 | stop7 :305 (Scale) failed the old per-part `/salts` write; Scale is one `/scale` write now, so the spec fails that one. Then green twice (the changed test). |
| 2026-12-16 ~16:3x | ExUnit | `b1814b2` | — | full `mix test`, alone | 3,757 | 0 | 0 | 0 (1 excluded) | 4.0 | 0 | — | After `--warnings-as-errors --force` clean. |
| 2026-12-16 16:11 | local (lead) | `be30d53`, reseeded | 4 | **full** Playwright (`pnpm e2e`) | 1,265 | 3 | 0 | 0 | 50.7 | 0 | 2 | `e2e-results/20261216-161147/`. All 3 are stale test expectations, not app bugs: `ingredients` d63-fix-1 :70 "Back after deleting (batch)" at 1366 and 360 px (it counted `/api/batches/:id` reads; the page reads `/api/production/batches/:id/page` now) and d68-stop-0 :242 (the device's brink menu has Add yeast since Stop 4, §11). **Misses 2:** neither spec was in a coupling that Stops 4 and 5 changed; added (`batch-page-and-brew-log` takes d63-fix-1, `brew-day-yeast` d68-stop-0). |
| 2026-12-16 ~17:xx | ExUnit | Stop 5 fixes work tree | — | `d66_batch_page_test` with the recipe-less Brew Log test | 16 | 2, 1 | 0 | 0 | — | 0 | — | First runs: `recipe_less` is on the answer's `turn`; a fixture product's `name` is nil (the screen names it by maker). Then 16/16. |
| 2026-12-16 ~17:xx | local | same | 4 | `production`: d66-batch-page (with the recipe-less test), first run | 5 | 1 | 0 | 0 | 1.5 | 0 | 0 | The batch page hid Show Brew Log for a turn with no recipe; shown now (product fix). |
| 2026-12-16 ~17:xx | local | same | 4 | `production` + `ingredients --no-deps`: d66-batch-page, d63-fix-1, d68-stop-0, two runs | 29, 29 | 0, 0 | 0 | 0 | 0.7, 0.7 | 0 | 0 | Green twice; d63-fix-1's Back still makes exactly one page read. |
| 2026-12-16 ~17:xx | ExUnit | same | — | the Brew Log and route files: d66 batch page, readings, brew day, yeast; recipes API, stop7, d67 additions; parity recipes and batch page; device matrix; synthetic seeds | 327 | 0 | 0 | 0 | 0.6 | 0 | — | After `--warnings-as-errors` clean. Not a full run (the lead's ask). |
| 2026-12-16 18:06 | local (lead) | `b25933c` (`5f150c2` + docs), reseeded | 4 | **full** Playwright (`pnpm e2e`), the local gate | 1,261 | 8 | 0 | 0 (3 skipped) | 51.6 | 0 | 0 | `e2e-results/20261216-180603/`, log `e2e-d66-gate.log`. production d48-fix-cycle-4 :106 X5; ingredients d63-fix-1 :70 (360 px), d63-fix-2 :58 (1366 and 360 px), :68, :76 (known flake: DEV load), d64-local-qa :323, d64-scenarios :231. `ingredients` took 11.2 min (9.2 at 16:11): load. All 8 pass alone (next row). |
| 2026-12-16 ~19:0x | local (lead) | same | 1 | the 8 failures alone (`e2e-d66-gate-rerun1.log`) | 21 | 0 | 0 | 0 | — | 1 | 0 | d48-fix-cycle-4 X5 1/1; d63-fix-1 :70, d63-fix-2 (whole file), d64-local-qa :323, d64-scenarios :231: 20/20. Load, not regressions. |
| 2026-12-16 ~19:05 | ExUnit | Stop 6 gate work tree | — | `d66_brew_queue_test` (new), `device_route_matrix_test`, `authz_boundary_test` | 19; 40 | 1; 0 | 0 | 0 | — | 1 | — | The recipe-less case planned on a brand with a recipe in use (D67 picks it); its own brand now. |
| 2026-12-16 ~19:05 | vitest | same | — | `d66Gate.test.ts`; then all | 4; 736 | 0 | 0 | 0 | — | 0 | — | |
| 2026-12-16 ~19:07 | local | same | 4 | `production`: d66-brew-entry (new) + d66-brew-turn, first run | 12 | 1 | 0 | 0 | 1.5 | 0 | 0 | Batches nav: my helper clicked the Brewery heading shut on `/brewery` before the drawer had drawn. It now reads the nav from the Gantt (the heading open). |
| 2026-12-16 ~19:09 | local | same + spec fix | 4 | `production`: d66-brew-entry + d66-brew-turn, two runs | 13, 13 | 0, 0 | 0 | 0 | 0.5, 0.5 | 0 | 0 | Green twice. |
| 2026-12-16 19:11 | local | same | 4 | coupled, once: `production` (all) | 288 | 6 | 0 | 0 | 13.2 | 1 | 0 | tanks :202 (stale: "no Batches entry", D47's rule, which Matt reversed; now expects Batches). access :15 (×2) and :35 (×2) and d48-batch-changes P67: my `mix compile --force` rebuilt the dev API mid-run (~19:20); all pass alone (below). |
| 2026-12-16 19:24–19:45 | local | same | 4 / 1 | coupled, once: `brewery-board` (all, TaskCard); `chromium` smoke, app, devices, ui, brewery (the nav); `timeoff` dev-fixes, negatives; `ingredients` d64-scenarios, d68-stop-0, refusals; `ingredients-solo` d63-stop-3; `recipes` brands-settings, brew-log, carry-ins, list, refusals, stop7 | 230 + 140 + 9 + 24 + 19 + 47 | 0 | 0 | 0 (3 skipped) | 9.0 + 3.1 + 0.5 + 1.0 + 0.9 + 5.6 | 0 | 0 | The specs that read the nav, the Dashboard, the board card or the batch dialog. |
| 2026-12-16 ~19:5x | local | `2fe5368` + tanks fix | 4 | `production`: access, d48-batch-changes :67, tanks :202, two runs | 7, 7 | 0, 0 | 0 | 0 | 0.3, 0.3 | 0 | 0 | The six above. |
| 2026-12-16 ~19:2x | ExUnit | same | — | full `mix test` (beside Playwright) | 3,777 | 1 | 0 | 0 (1 excluded) | 13.2 | 1 | — | Under load; passed alone with `--failed` (name not kept: my `tail`). |
| 2026-12-16 ~20:0x | ExUnit | same | — | full `mix test`, alone | 3,778 | 0 | 0 | 0 (1 excluded) | 4.1 | 0 | — | Clean (+21: `d66_brew_queue_test` 20, the matrix). `--warnings-as-errors --force` clean. |
| 2026-12-16 19:51 | local (lead) | `28d02f9` (gate run 2), reseeded | 4 | **full** Playwright (`pnpm e2e`), the local gate | 1,274 | 2 | 0 | 0 | 51.7 | 0 | 0 | Log `e2e-d66-gate2.log`. `ingredients` d63-fix-1 :70 (brand, 360 px) and d64-local-qa :323, both of which failed in gate run 1 as well; they pass alone (next row). The local gate is green. |
| 2026-12-16 ~20:4x | local (lead) | same | 1 | gate run 2's 2 failures alone, `--repeat-each=2` | 22 | 0 | 0 | 0 | — | 1 | 0 | Load, not regressions. |
| 2026-12-16 23:2x | ExUnit | gap 20 work tree | — | `d66_cleanup_test` (the gap 20 test, first run); then `test/rockcut_api/seeds/` | 2; 101 | 1; 0 | 0 | 0 | —; 0.8 | 0 | — | Before the fix, the new test failed at setup with QA's `FOREIGN KEY constraint failed` on `DELETE FROM batch_recipe_lines`. A dry run of `cleanup_temp/0` on the local dev DB, rolled back: 4 `[TEST-TEMP]` batches → 0, no foreign key error. |
| 2026-12-16 23:3x–23:58 | ExUnit / vitest | per fix | — | each fix's new test, first against the code before the fix, then after; with its file (`d66_batch_page_test`, `d66_readings_test`, `d66_brew_day_test`, `d66_yeast_test`, `d66_stop0_test`, the D64 delete tests; vitest `gravity.test.ts`, `d66StopTwo.test.ts`) | all | 0 after each fix | 0 | 0 | — | 0 | — | Each new test failed before its fix (the record's Local QA fixes rows say how). The production, planning and recipes test folders ran after gaps 1–12: one query-count failure (123 against 124 when gap 12 first read kept specs per turn), fixed with one read for all turns (122/122). |
| 2026-12-17 00:01 | ExUnit | `b3e5bb3` | — | full `mix test`, alone | 3,788 | 2 | 0 | 0 (1 excluded) | 4.1 | 1 | — | (1) `authz_boundary_test`: the gap 6 and 12 queries filtered TurnEvents with `e.kind ==`, which the D31 pattern reads as an account-kind check; now `e.kind in [...]` (`45ded66`), and the boundary test passes. (2) `d66_batch_page_test` "Add note on the brewhouse device…" posts a note at 08:15 today, refused as in the future when the run is between midnight and 08:15 Denver (this one finished at 00:01). This is a clock-dependent test from Stop 5, not a regression from the fixes; see the report. |
| 2026-12-17 00:03 | local | `45ded66` | 4 | own specs, `--no-deps`: d66-readings, d66-brew-turn, d66-brew-entry, d66-batch-page, d66-batch-dialog (`production`); devices/d66-taproom-brewery-urls (`chromium`) | 37 | 1 | 0 | 0 | 1.3 | 1 | 0 | d66-brew-turn "two people change the same line…" (new, gap 6): it reopened Change… before the 409's refetch landed, and the dialog keeps the amount it opened with (2, not 1.5). The test now waits for the line to show 1.5 lb (`f2a46a2`). Repeats: 3, 3, 8 and 12. One of the first 3 failed on a `toBeVisible` I couldn't pin down (its context was overwritten). The 23 since then all passed, at 3 and 4 workers. |
| 2026-12-17 00:07 | local | `f2a46a2` | 4 | the same 6 files | 38 | 0 | 0 | 0 | 1.2 | 0 | 0 | Green. `pnpm e2e --changed 1a7dbe81~1...HEAD --dry-run` selects the **full suite** (shared: `App.tsx`, `GravityField.tsx`, `brewDay.ts`, `gravity.ts`, `synthetic.ex`), so the full run is left for the lead. |
| 2026-12-17 00:09 | local (lead) | `087b487` (gate run 3) | 4 | **full** Playwright (`pnpm e2e`), the local gate (`e2e-results/20261217-000919/`) | 1,279 | 4 | 0 | 0 | 47.5 | 1 | 1 | gantt :46 and :64: the seed's dates went stale past midnight. d64-scenarios :231: `ERR_ABORTED`. ingredients/d63-fix-2 :128 (6303) still expected `{ingredient_id: ['does not exist']}`, but gap 18 now answers with a sentence on `base`. That one is a **miss**: `products.ex` maps to it through `area-ingredients`, but I ran only my own specs because `--changed` selected the full suite. Fixed in `5075c89`. |
| 2026-12-17 ~00:5x | local (lead) | `5075c89`, reseeded | 4 | gantt :46, :64; d64-scenarios :231, `--repeat-each=2` | 6 | 0 | 0 | 0 | — | 0 | 0 | 6 of 6 after the reseed. Stale seed dates and load, not regressions. |
| 2026-12-17 01:00 | local | `5075c89` | 1 | `ingredients` `--no-deps`: d63-fix-2, twice | 8, 8 | 0, 0 | 0 | 0 | 0.1, 0.1 | 0 | 0 | The 6303 test expects the gap 18 sentence. |

---

## Bundle

Main chunk = `dist/assets/index-*.js` from `pnpm exec vite build`; precache = the PWA plugin's total (every
chunk is in `dist/sw.js`'s manifest; `maximumFileSizeToCacheInBytes` stays 3 MiB).

| Stop | SHA | Main chunk (bytes) | JS chunks | Precache |
|---|---|---|---|---|
| Before Stop 0 | `e452d3f` | 2,143,594 (gzip 644 kB) | 2 | 19 entries, 2,325.54 KiB |
| Stop 0 (route-level `lazy`) | `55d659b` | 776,578 (gzip 248 kB) | 116 | 133 entries, 2,380.50 KiB |
| End of Stop 0 | `af39fc4` | 776,578 (gzip 248 kB) | 116 | 133 entries, 2,380.69 KiB |
| End of Stop 1 | `4f74d07` (built from `cd60c7d` + that fix) | 833,521 (gzip 266 kB) | 119 | 136 entries, 2,453.73 KiB |
| End of Stop 2 | `4158f4b` | 833,969 (gzip 266 kB) | 122 | 139 entries, 2,488.21 KiB |
| End of Stop 3 | Stop 3 work tree | 834,104 (gzip 266 kB) | 122 | 139 entries, 2,507.84 KiB |
| End of Stop 4 | `fe08da3` | 834,194 (gzip 266 kB) | 123 | 140 entries, 2,529.95 KiB |
| End of Stop 5 | `6deeabb` | 834,468 (gzip 266 kB) | 125 | 142 entries, 2,539.03 KiB (3 MiB cap) |

Stop 1: +56,943 bytes in the main chunk are the data router (`createBrowserRouter`, for 6503's
`useBlocker`): the same tree built with `BrowserRouter` gives 777,560 (gzip 248 kB). The recipe editor's
shared sections are a lazy chunk of their own (with `useUnsavedWarning`); `BatchRecipeEditorPage` is 3.5 kB. Stop 2: the turn screen is a
lazy chunk (`TurnPage`, 29.3 kB, gzip 9.3 kB); the main chunk grew 448 bytes (the Gantt's No brew record
question and `turnsForStep`). Stop 3: `TurnPage` 46.9 kB (the readings, targets and prompts are in its chunk,
`TurnReadings.tsx`); the main chunk grew 135 bytes (`gravity_unit` in `brewingUnits.ts`). Stop 4: `TurnPage`
58.6 kB (gzip 17.6 kB; the Pitch section, Link a source and Notes, `TurnPitch.tsx`); `AddYeastDialog` is a
chunk of its own (7.3 kB), shared by Brinks and the turn screen; the main chunk grew 90 bytes (the Gantt
bar's Yeast source needed words).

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

## Stop 1

Commits `1f438c7`…`f48883a` on `d66-brew-day`. Migrations `20261215120001` (copy tables) and
`20261215120002` (`brew_turns` rebuilt, rows made for existing batches) are run on the dev DB (lead).

1. **Tables (A1):** `batch_recipe_lines`, `batch_recipe_salts`, `batch_recipe_steps` (one copy set per
   batch and version) and `batch_turn_overrides` (a turn's own values for one line). `brew_turns` rebuilt:
   status (not_started, in_progress, finished), started/finished at and by, holder, knockout volume, notes,
   `lock_version`, the old dialog's actuals, and `recipe_version_id` (null = the batch's). The column stays
   `turn_number` (lead: OK). A row per turn is made with the batch's turns and kept in step
   (`Production.BrewTurns.sync!/1`); dropping a started turn is refused with "Turn N has started, so this
   batch can't have fewer than N turns."
2. **`Production.BatchCopy` (A2–A3):** `ensure_copy!/2` (idempotent; the batch's D67 substitutes go into
   the copy, then their rows go), `lines_for_turn/2` the one reader (the pure `turn_lines/4` is shared
   with planned need), `change_line/4` with scopes `:batch`, `:turn`, `:remaining` (the remaining
   unstarted turns on the same version), skip, split, replace, add, remove (a recipe line is skipped, an
   added one deleted), order and salts. Every write is `BEGIN IMMEDIATE` on the batch's `lock_version`
   (409 with the batch as it is). The first line change makes the copy (turn 1's start is Stop 2). A
   packaged batch and a split part are refused with a sentence; a batch with its own recipe refuses a D67
   substitute ("replace the line there", lead: OK).
3. **A recipe per turn (A4, L16):** `BrewTurns.set_recipe/5` sets or clears a turn's pick (a published
   version of a recipe in use) until the turn has started; its History line names both versions.
4. **The batch's recipe changed (A5):** with a copy, the API answers 422 `replace_own_recipe` ("Replace
   this batch's own recipe? Its changes are lost.") unless `replace_copy: true`; then the copy goes, turns
   not started without a pick follow, started ones keep the old version. The Gantt's batch dialog and Edit
   Batch ask and resend.
5. **Publish → Move batches (A6, §4.1a):** a batch is listed when it has no copy of its version and any
   unstarted turn follows it; moving changes `batches.recipe_version_id` only; a batch with its own
   recipe is refused by name.
6. **Planned need per turn (A7):** each turn counts its own set (version, copy, or copy with its own
   values) in D67's order and two-day split; copy lines get no substitute fix. Queries: the turn picks and
   the copy lines with their turn values; the copies' salts only when a batch has a copy.
   **Query counts (dev DB, seeded data, no copies yet):** a schedule read 53 → 55, `NeedInput.build`
   16 → 18. ExUnit pins it flat from 2 to 12 batches: 18 without copies, ≤ 19 with them.
7. **The batch recipe editor (B8):** batch page → Recipe opens `/batches/:id/recipe` in the recipe
   editor's layout (`RecipeBody`, `source` version or batch; saves through the shared `useRecipeWrites`),
   titled with the batch. Each change saves as you go to the copy only. ✕ on a recipe line skips it (kept,
   dimmed, Put back); ✕ on an added line removes it with Undo; each line's ⋮ has Split line…; the product
   cell replaces. The recipe's values and mash steps are read only here until Stop 5 (lead: OK).
8. **6503 (B9):** a data router (`createBrowserRouter` with one splat route; App's `<Routes>` unchanged)
   so `useUnsavedWarning` can block in-app navigation with "Not saved" (Stay / Leave anyway) while a save
   is waiting or failed, plus `beforeunload` for reload and close. On the recipe editor and the batch
   editor.
9. **Batch page (B10):** a Recipe section (the recipe or "Own recipe · from <recipe> <version>",
   "Mixed recipes: turn 1 …, turn 2 …", Recipe, ⋮ → Make a draft recipe from this batch) and a Turns list
   (status, a Recipe pick on each unstarted turn: the batch's, the brand's recipes in use with their
   versions, then Other recipes…; a turn's row opens the old turn dialog). "Add Turn" is gone (rows come
   with the turns). Make a draft picks a turn (the last by default) and opens the draft. The device has no
   batch page, so none of this.
10. **12, [SEED] cleanup:** setup's recipe delete takes the seeded brands' recipes and the "[SEED] <brand>"
    recipe on each seeded batch's brand by exact name; a real brand's "[SEED] … 1.0" copy stays (ExUnit,
    both).
11. **13, the unsettled run:** not seen. d67-edit-batch and batches passed together in the 22:34
    `production` run and in the 22:10 run.
12. **13a, d66-deleted-batch :66:** the trace shows the first Back 85 ms after the list's URL: the list
    page was still loading, so the batch page stayed mounted, its row was never dropped and nothing
    refetched to 404 it; the page showed the deleted batch. An app race: the batch page now trusts the
    tab's deleted mark over its cache (`4f74d07`). 5 of 5 at 4 workers with the d66 specs, and in the full
    `production` run.
13. **13b, kept no-tank batches:** a purchased pitch can be taken back (`DELETE /api/yeast/pitches/:id`,
    D64 gap 5). The yeast helper's `keep` batches and d64's pitch batch are now un-pitched and deleted in
    clean-up. Only d64-local-qa "gap 5" keeps its batch (it counts the product after the pitch on
    purpose, so the pitch can't be taken back): 1 per `ingredients` run, down from about 3. DEV gate:
    reseed before the run.
14. **Authz (D14):** `Authz` `:batch_recipe` (`:read`, `:write`, `:pick_turn_recipe`, `:make_draft`):
    Brewery members and owners; `Authz.Device`: the brewhouse device reads, nothing else. The writes are
    people-only routes. Parity (`authz_parity/batch_recipe_test.exs`), the device route matrix, the
    wrong-type and out-of-range sweeps (the `:number` key; a turn number that isn't a whole number from
    1 is 404) and the missing-parent sweep (built from the schemas: the new ones are in it).
15. **ExUnit (D15):** `d66_batch_copy_test.exs` (turn rows, copy, scopes, skip/split/replace, per-turn
    picks, planned need per turn and the drift guard, Publish, the replace refusal, Make a draft and its
    scaling, stale writes), `d66_batch_recipe_api_test.exs`, the parity file, NeedInput's copies count,
    the cleanup case.
16. **Playwright (D16):** `d66-own-recipe.spec.ts` (§15's batch's own recipe: the hop change, Need,
    Publish; the replace question on Edit Batch; skip, put back, split; turn 2 on 1.1 and Make a draft)
    and `d66-unsaved.spec.ts` (6503 on a recipe draft and on a batch's own recipe; close's
    `beforeunload`). `impact.ts`: recipes code runs both (the batch editor uses the recipe editor's
    sections). The d67-additions spec puts its version on the batch (lead answer 5).
17. **Checks:** full `mix test` 3,598 (Stop 0: 3,558), `--warnings-as-errors` clean, `pnpm typecheck`,
    `vite build`, `pnpm lint` (2 known errors: `BatchLogEntryDialog.tsx:32`, `BrewTurnDialog.tsx:28`),
    vitest 687.

**Notes for Stop 2:**
- The turn screen's Change dialog calls `BatchCopy.change_line/4` with `scope: :turn` or `:remaining`
  (built and tested; the batch editor uses `:batch` only).
- `BrewTurns.fixed?/1` and `BatchCopy.make_draft/4` have `# Stop 2:` notes: a turn's first check-off
  fixes its recipe, and Make a draft takes used amounts where checked (planned lines now; the default turn
  becomes the last finished).
- Turn 1's start makes the copy (A3); Start turn's dialog offers the previous turn's pick.
- A checked-off brew-day line stops counting in planned need (spec §4.3).
- The old `/api/brew_turns` routes and `BrewTurnDialog` stay for now (Stop 5 removes them); the old
  POST still accepts a `recipe_version_id`.
- For Stop 5: the batch editor's version values and mash steps are read only (lead answer 4).

---

## Stop 2

Commits `4773fba`…`cdf3b6f` on `d66-brew-day`. Migrations `20261216120001` (`brew_turn_checks`;
`inventory_movements.brew_turn_check_id` and `entered_on_device_id`), `20261216120002` (`turn_events`) and
`20261216120003` (No brew record on `production_steps`) are run on the dev DB (lead, 2026-12-16). Fixes after
the first Playwright runs: `d5dbeaf` (the `/api` prefix; Start's refused number), `7b09603` (`ParamIds` and
`client_id`), `4158f4b` (specs).

1. **Tables (A1):** a check is one row per copy line, or per salt and part (mash, lauter, kettle; a column
   check keeps exactly one), with amount, unit, Source needed, kettle salt timing, who, device, when, the
   client id (unique per turn) and `lock_version`. A check always names a copy line: Start makes the copy,
   so no version-line column. Movements name their check and the device they were entered on.
2. **`Production.BrewDay` (A2):** `start_turn/4`, `check/4`, `uncheck/3`, `correct/4`, `finish_turn/4`,
   `hand_over/4`, `no_record!/2`, all `BEGIN IMMEDIATE`. Start asks the turn's version (default the
   previous turn's pick, turn 1 the batch's), and on turn 1 the brew date (today, Denver; future refused)
   and the batch number (`with_renumbering` + `next_batch_number`); the batch is Brewing; the copy is made
   (L5). A batch with no recipe starts turn 1 with no lines (L8; its turn row is made then, the batch keeps
   `turns` null as `batches_turns` requires). A check draws through `Locations.draw_order`: the turn's own
   lot, else the lot the previous turn ended on, else the line's; hops in use order and spill ("Switched to
   lot H-14 for 0.6 lb"), grain oldest first; the brewer's `lot_id` (start here, then spill) or `lots`
   (exact amounts, refused when a lot lacks it). Short: checked, Source needed, nothing drawn for that part.
   Grain takes sacks + loose (pack size from the lot). Staleness is per line (a check's own `lock_version`,
   and "already checked" naming who), so two people check different lines at once; Start, Finish and Hand
   over check the turn's `lock_version` (lead: OK, LEAD 3). Movements: `used`, the batch, location, check, who,
   device, the turn's brew date. The same client id answers the first check (one set of movements).
   Un-check and correct delete and rewrite the movements, refused when a count of the product came after
   ("… was counted on 12/14/2026, after this check, so it can't be un-checked."). Every write adds a
   `turn_events` row (old and new on corrections, L18). Finish lists unchecked lines and empty OG and
   knockout volume and doesn't block; after the day's last turn the answer names the brew-day step.
3. **The brew-day step (A3):** no renumbering when turn 1 numbered the batch (L15); checked with turns
   brewing, the batch goes Fermenting. With no turn started it's 422 `needs_no_record_approval` ("No brew
   record for this batch. Check off anyway?") unless `no_brew_record: true`, which stores who and when; the
   screen shows "No brew record". Mark not done clears it, and a batch with started turns goes back to
   Brewing ("… is brewing again."). Every batch with no turn started is asked, recipe or not (Matt, LEAD
   2; spec §6.1, L4); a split's part never is. Older tests send the approval, as `Made.checkOff` does.
4. **Planned need (A4):** a checked line stops counting ("checked off on brew day"); a finished turn's
   lines all stop; a No brew record batch counts no brew-day lines ("not counted (No brew record)"). Salts
   stop when every part with an amount is checked, so need runs slightly high during the brew (lead: OK,
   LEAD 6). One query (`NeedInput.turns_done/2`), only when a batch
   is Brewing.
5. **Make a draft (A5):** defaults to the last finished turn; checked lines take the used amount (in the
   line's unit) and the first lot drawn.
6. **Authz (A6):** `{:brew_turn, _}` for `:read`, `:start`, `:check`, `:uncheck`, `:correct`, `:finish`,
   `:hand_over`, `:change_line`, `:no_record`: any Brewery member (L6); the Brewery-home device the same,
   with a staff code (`StaffCodeActing` now checks the code's person against the write's own action).
   Parity file `authz_parity/brew_turn_test.exs` (13); the device route matrix lists the GET as
   `@brewery_device_ok` and the 7 writes as `@brewery_device_with_code`. The controller asks the staff
   code before reading the batch, as the schedule's writes do. Body ids are parsed with `Ids.parse`
   (garbage is a 404); `ParamIds` and `missing_parent_sweep` cover the movement's two new belongs_to.
7. **Getting there (B7):** batch page → Turns: Brew (not started) or Open, and Brew turn 1 on a batch with
   no recipe; the Gantt's Brew day step dialog: Brew turn N per turn of that day (two-day brews by
   `turns_by_day`); the board's linked Brew day task menu (the API sends `brew_turns`, the device's board
   too). Route `/batches/:id/turns/:n`, lazy, for people and the brewhouse device.
8. **Layout (B8):** header (batch, brand, recipe and "Own recipe", turn N of M, brew date, Brewing: name,
   Start / Join / Hand over / Finish turn / Edit, History and the other turns in ⋮); a targets placeholder;
   Salts, Grist (total), Mash and lauter and Kettle fill placeholders in the first column; Boil (First Wort
   first, then by minutes), Flame out, Whirlpool and hop stand, Knockout, Pitch and Notes placeholders,
   then "Later (D69)" greyed in the second. One column below `md`, two from `md` up.
9. **A line (B9):** planned amount and lot filled in (grain as sacks + loose with "= N lb"), the lot by
   use order or picked, Split lots (an amount per lot), Check; then "✓ 2 lb · H-12 · 14:32 · Ana" (· on
   the device, weighted % AA across lots, kettle salt timing), Source needed, Change and Un-check. Per line
   Saving / Saved / Not saved + Retry (Retry sends the same client id); refusals show the sentence and
   reload; `useUnsavedWarning` blocks leaving with a line waiting or failed; dialogs close on phone Back.
10. **Change (B10):** amount, lot, minutes (boil and whirlpool), This turn / All remaining turns (not on
    the last turn) through `change_line` `:turn` / `:remaining`; refused on a checked line ("This line is
    checked off. Change the check instead.").
11. **Start, Finish, check-off (B11):** Start turn (recipe and version, brew date, batch number on turn
    1); Finish turn (missing lines and readings, Finish anyway); "Check off Brew day?" after the day's last
    turn opens the schedule on the step. The Gantt's check-off asks No brew record: inside the batch-number
    prompt when one opens (Check off keeps its test id), else "Check off anyway".
12. **Holding on the device (B12):** Start, Join (a hand over to oneself) and Hand over ask a staff code;
    "Brewing: Ana"; the code lives in memory (`useTurnHold`, per turn), sent with each write until Finish,
    Hand over or 30 idle minutes (`acting.ts` sessions carry `idleMs`; the boards keep 5). "Not Ana? Enter
    your code" asks once for the next write. People act as themselves.
13. **Finished turns (B13):** Edit until packaged (check, un-check, correct); History with who, when and
    device.
14. **ExUnit (C14):** `d66_brew_day_test.exs` (29): each function, draw order and spill, continuing the
    lot, a picked start lot, Source needed, explicit lots, idempotent client id, stale check, un-check
    refused by a count, forced rollback, numbering, recipe-less start and preview,
    `needs_no_record_approval`, Need after a check and after No brew record, Make a draft, `step_turns`,
    the device with and without a code, the drift guard (the screen's lines are `lines_for_turn/2`'s).
    NeedInput: a brewing-with-checks case, flat 2 → 12.
15. **Playwright (C15):** `production/d66-brew-turn.spec.ts` (5 tests): desktop (batch page → Brew,
    grain and hop spill, Change, Un-check, Finish anyway, History), double tap on a 1.5 s network = one
    check, 360 px phone, the brewhouse device (Start code, held code, "Not Ana?", Hand over), 30 idle
    minutes by a fast-forwarded clock. Worker-safe: its own products, lots, brands, recipes and batches; it
    un-checks every check by id, undoes each start as `breweryMgr` (LEAD 4) and deletes each batch by id.
    A sixth test: the holder's Undo start from the menu, then refused once a line is checked. `impact.ts`: `brew-turn-screen`. Twice green at 4 workers (Runs).
    `Made.checkOff` approves No brew record; d67-batch-recipe's brewed parent reads `no_record`.
16. **Checks:** full `mix test` 3,648 after LEAD 2 and 4 (Stop 1: 3,598), `--warnings-as-errors` clean, `pnpm typecheck`,
    `vite build`, `pnpm lint` (the 2 known errors), vitest 698, `pnpm e2e --changed --dry-run` (self-check
    clean). After the fixes: `d66_brew_day_test` 29, `param_ids_test`, build, lint and vitest the same.

**Query counts:** ExUnit: `NeedInput.build` 18 with no batch brewing (unchanged), 19 with copies, 20 with
brewing batches and check-offs, flat from 2 to 12 batches. **Dev DB** (2026-12-16, 27 batches in the default
range, 13 Brewing): `Schedule.load` **57** (Stop 1: 55), `NeedInput.build` **20**. The +2 over Stop 1's 55 is
the copies' salts query (Stop 1's, run only when a batch has its own copy; started batches now do) and the
turns-and-checks query (`turns_done/2`, only while a batch is Brewing). With no batch Brewing and no copy, it
is 55 as before. Measured read only (`mix run --no-start`, the repo alone, a telemetry count).

**Undo start (Matt, LEAD 4):** `BrewDay.undo_start/4`, POST `…/turns/:number/undo_start`. A started turn
with nothing recorded (no check-offs; no OG, volume, efficiency, knockout volume or notes; no pitch into the
batch, purchased or from a brink) goes back to Not started. Its holder or a Brewery manager (`Authz`
`:undo_start` on the turn; owners above); the brewhouse device with that person's staff code. Undoing the
batch's last started turn makes it Planned and puts back the number it had before the start (the start's
event now records `numbered`, `previous_number`, `copy_made` and `row_made`), so it can be deleted; the copy
the start made goes unless another started turn brews that version; a recipe-less batch's turn row made by
the start is removed. Refusals: "Turn 1 has lines checked off, so its start can't be undone. Un-check them
first.", "… has readings …", "Yeast was pitched into this batch …". History on the turn ("Undid the start")
and the batch. The turn screen's ⋮ offers Undo start while nothing is checked, after a confirm. ExUnit: 6
in `d66_brew_day_test` (35 now), 1 parity test (14), the device route matrix.

**Left on the dev DB:** nothing. The 13 Brewing `[TEST-TEMP] D66 …` batches (ids 25301, 25302 and
25305–25315) were each checked first (brand `[TEST-TEMP] D66 …`, no check on any turn), then their starts
undone as `breweryMgr` and the batches deleted by exact id through a one-off spec, not committed. A read-only
check after: 0 turn-spec batches; the Unassigned lane holds 4 batches (was 17).

**Notes for Stop 3:**
- The readings (mash, kettle fill, boil, flame out, knockout, OG, knockout volume) go in the placeholders
  (`turn-section-*`); `finish_turn` already reads `actual_og` and `knockout_volume_bbl` for its list.
- The targets bar is a placeholder (`turn-targets`); IBU needs the checks' weighted alpha
  (`weightedAlpha` in `lib/brewDay.ts` does it for one line).
- Pitch is a placeholder; Add line on a recipe-less turn isn't built.
- **Add line** on a recipe-less turn (L8): Stop 3 (Matt, LEAD 5). (Corrected by the lead: an earlier note
  here said "line moves", a misreading of LEAD 5.)
- The old `/api/brew_turns` routes and `BrewTurnDialog` remain (Stop 5).

---

## Stop 3: readings, gravity, IBU

Tasks 4986, 4987, 5203 (and LEAD 5's Add line). Brief: `prompts/d66_builder_brief_stop3.md`.

**Migrations (run on the dev DB by the lead, 10:03; DEV and prod with the release):**
- `20261216130001_d66_brew_turn_readings`: `brew_turn_readings`, one current row per turn and key
  (value or time, unit, who, device, client id, `lock_version`); unique (turn, key). The change history is
  the turn's events (`reading`, `reading_cleared`), as the check-offs'.
- `20261216130002_d66_brew_day_lines`: rebuilds `batch_recipe_lines` (FKs off, row count checked, 6
  indexes) with `recipe_version_id` nullable (a recipe-less turn's added lines) and `brew_turn_number`
  (a line added on brew day belongs to that turn only). `down` removes the recipe-less lines first.

**A. The readings API**
1. **One key list (L11):** `Recipes.BrewLog` gives each printed row its keys (`mash_in`, `strike_temp`,
   `rest_2_ph`, `first_gravity`, `preboil_volume`, `og`, `knockout_end`, …) plus D66's `flame_out_gravity`
   (End-of-boil gravity), `post_boil_ph`, `knockout_volume` and the kettle fill keys
   `fill_<bbl>_{grant_ph,grant_gravity,kettle_ph,kettle_gravity}` from the 3rd barrel to ceil(pre-boil).
   `reading_spec/1` says what a key is (time, gravity in SG, °F, pH, bbl); `reading_rows/3` is the screen's
   rows with the sheet's targets (a recipe-less turn: the rows, no targets, fill to 9 bbl).
2. **Finish and Undo start read the readings table:** Finish's "No reading yet" is OG and Knockout volume
   from it; Undo start's "has readings" is any reading row (or notes), and it takes the turn's unchecked
   added lines with it. **Kept for the old `BrewTurnDialog` until Stop 5:** `brew_turns.actual_og`,
   `actual_volume`, `actual_efficiency` and `knockout_volume_bbl` (in the schema; nothing in D66 reads
   them; the turn screen's JSON dropped `actual_og` and `knockout_volume_bbl`).
3. **`BrewDay.set_reading/4` and `clear_reading/5`:** one `BEGIN IMMEDIATE` each; the holder, staff-code
   and device rules of a check (`Authz` `{:brew_turn, _}` gains `:reading`, `:add_line` and
   `:bittering_draft`; `Authz.Device` `:reading` and `:add_line`, with a code); a repeated `client_id` saves
   once; staleness per reading (LEAD 3): the screen sends the reading's `lock_version`, or none when it had
   none; someone else's value or a clear since is 409 `stale_reading` "Ana changed this reading at 06:41.
   It shows what it is now." A clear without a `lock_version` isn't checked. Time rows take "now" or the
   Denver wall clock on the brew date ("06:30", L2). Values through the ranges: SG 0.950–1.200, or with `unit:
   "plato"` °P from −13.5 to 43.9 with up to two decimals as typed (the same range; stored as SG by `Calc.sg/1`, 4 places;
   the unit is what's sent, never guessed, Matt's decision 1 below), 0–250 °F (1 dp), pH 0–14 (2 dp), 0–100 bbl
   (2 dp). Routes: `POST …/turns/:number/readings`, `DELETE …/readings/:key`, `POST …/lines`,
   `DELETE …/lines/:line_id` (the device scope), `POST /api/batches/:id/turns/:number/bittering_draft`
   (people only). Parity (`brew_turn_test`: the new actions, the device refused the draft), the device
   route matrix (4 routes with a code, the draft denied), ParamIds, the wrong-type, out-of-range and
   missing-parent sweeps: green.
4. **Add line (L8, LEAD 5):** `BrewDay.add_line/4` and `remove_added_line/4`. Grist, sugar, brew-day
   hops, process aids and spices, uses up to whirlpool (nothing after brew day). The line goes through the
   recipe line changeset and into `batch_recipe_lines` marked `added_on_brew_day` with its turn number
   (the batch copy's own lines; no second store); a recipe-less turn's line has no version.
   `BatchCopy.lines_for_turn/2` shows it on its turn only; it's checked, drawn and un-checked like any
   line. An unchecked added line can be removed ("Un-check it first" otherwise).

**B. The math (pure)**
5. **`lib/gravity.ts`:** the workbook cubic (`plato`) and Newton for `sg`, as `Calc.plato/1` and `sg/1`;
   `parseGravity` reads the text in the field's unit only (Matt's decision 1). One table, `rockcut_api/test/fixtures/d66/gravity_table.json` (SG
   1.000–1.120), read by ExUnit and vitest (1.059 SG = 14.5 °P).
6. **`Recipes.Ledger`:** pre-boil, end of boil and knockout, each with volume, extract and °P; a
   measurement overrides from that point on (gravity sets the extract, a volume keeps it); the measured OG
   wins; FG and ABV from the expected OG; `blend/1` for the batch (extract and volume, L13).
7. **IBU per lot:** `Production.TurnCalc` brews each checked line at its drawn lots' weighted features
   (alpha, extract, moisture; the expected lot's for unchecked lines) through `Calc.line_ibu/4` →
   `hop_line_ibu/7`; the turn's total so far, with every hop in, and the batch average by volume. The
   spill fixture (`fixtures/d66/weighted_alpha.json`, 12.6) is tested on both sides.
8. **`Recipes.HopSwap`:** decision 19's branches (no target, within, over before the bittering at the
   amount that hits it or 0 plus the line that took it over, under before it, over after it with skip /
   keep / a portion of the next addition, every hop in, never negative) and decision 20's aim on turn 2+
   (target × (k + 1) − average × k). One ExUnit test per branch.
9. **Bittering default:** offered (people only) when the checked hops' alpha differs from the recipe's
   expected lots; Yes calls `Recipes.bittering_draft/3`, a new draft with the bittering hop's amount, never
   the published version.
10. **Sugar:** offered when the expected OG is more than 0.5 °P under the target and the OG isn't in;
    every active sugar with an extract value, dextrose first, 0.5 lb steps. Accepting adds a kettle sugar
    line through Add line.

**C. The screen**
11. The readings in Brew Log order in their sections (Mash and lauter, Kettle fill readings a block per
    barrel, Boil, Flame out, Whirlpool and hop stand, Knockout) with the sheet's targets at the right; each
    saves on Enter or leaving the field (time rows: Now or a typed time), Saving / Saved / Not saved +
    Retry, in the same save map as the lines, so the leave guard and phone Back cover them. Pitch and Notes
    stay placeholders (Stop 4).
12. **`GravityField`:** °P or SG with the other beside it, a unit button (`board_settings.ingredients.
    gravity_unit`, default °P; the device keeps its own in local storage), stores SG. Every number is read in
    the unit the button shows (Matt's decision 1); switching converts a value that reads, and keeps a refused
    one as typed (1.059 refused in °P reads as SG after the switch).
13. **Targets bar** (`turn-targets`): target and expected (or measured) OG in °P and SG, IBU target /
    this turn / batch, with every hop in, SRM, into fermenter, expected FG and ABV; recomputed in every
    reply.
14. Swap prompt with "Aim for: Recipe target / Bring the batch average back" on turn 2+ (`?aim=`, the
    writes carry it so replies match); its amounts fill the hop's check field ("Swap: 1.40 lb"). The sugar
    offer's buttons add the line. The bittering default's Yes links to the draft.
15. Add line on a recipe-less turn (dialog: section, product or hop from the library, amount as text,
    use, minutes). 360 px: one column, no sideways scroll (asserted in the spec).

**D. Tests**
16. **ExUnit:** `d66_readings_test.exs` (33): the key list and rows; set as SG or °P, change, clear with
    History; ranges and places; HH:MM in Denver; staleness both ways; client id; not started; Finish's
    list from the readings table; the device with and without a code; the ledger (plan = recipe, each
    override, volume keeps extract, blend, a lot's extract moves expected OG not lb); IBU per lot with the
    spill; every HopSwap branch and the turn 2 aims; the sugar threshold, rounding and order, and §15's
    flow (offer → add → check → movement → no offer once OG is in; turn 2 doesn't list it); Add line
    recipe-less through check, un-check and remove; refusals; Undo start takes added lines; the
    bittering draft (published unchanged); the shared °P table; the screen's JSON and a 409.
    `d66_brew_day_test`: Undo start counts a reading, not the old column.
17. **Vitest** 719 (Stop 2: 698): `gravity.test.ts` (the shared table, 14.5 °P, parsing in each unit:
    1.0, 1.05 and 14.25 °P accepted, 1.059, 1.050 and 14.255 refused in °P, 14.5 refused in SG, both
    sentences) and
    `weightedAlpha` on the shared fixture.
18. **Playwright:** `production/d66-readings.spec.ts` (5 tests: §15 pre-boil 13.2 °P at 8.3 bbl → sugar
    offer → accept → check → expected OG up; 1.059 typed in °P refused with "switch to SG", then switched to SG → 14.5 °P beside it
    and saved; turn 2 Aim for; Add line recipe-less;
    360 px; the device's reading with the held code). Its own `[TEST-TEMP]` products, lots, brands and
    batches; cleanup clears every reading, un-checks, undoes each start as `breweryMgr` and deletes by id.
    `impact.ts`: `brew-turn-screen` runs it, with `turn_calc.ex`, `brew_turn_reading.ex`, `ledger.ex` and
    `hop_swap.ex`; `--changed --dry-run` self-check clean. Three runs green at 4 workers with d66-brew-turn
    after one spec fix (Runs); the coupled projects once.

**Query counts:** ExUnit `NeedInput.build` **18** with no batch brewing, **19** with copies, **20** with
brewing batches, check-offs and three readings each: unchanged from Stop 2 and flat from 2 to 12 batches
(NeedInput doesn't read readings). The readings are read only by the turn screen (one query per turn).
**Dev DB** (2026-12-16 10:40, after the runs; 13 batches in the default range, none Brewing): `Schedule.load`
**55**, `NeedInput.build` **18**, the same as Stop 2 with no batch Brewing (Stop 2's 57 and 20 had 13 Brewing).
Measured read only (`mix run --no-start`, the repo alone, a telemetry count). **Left on the dev DB:** nothing
(read only: 0 batches on a `D66` brand, 0 readings, 0 added lines).

**Checks:** full `mix test` 3,681 (alone), `--warnings-as-errors` clean, `pnpm typecheck`, `vite build`,
`pnpm lint` (the 2 known errors), vitest 717 (719 after Matt's decision 1).

**Lead answers:** the bittering draft stays people-only (spec §11: Make a draft is no-device).

**Matt's decisions (2026-12-16, through the lead):**
1. **°P or SG: the toggle only.** In °P every number is °P, so 1.0 °P can be typed; one that isn't a °P
   value is refused with a sentence that says to switch to SG ("Enter °P from −13.5 to 43.9 with up to
   two decimals. For an SG like 1.059, switch to SG."). In SG every number is SG ("Enter SG from 0.950 to 1.200.
   For °P like 14.5, switch to °P."). `lib/gravity.ts`, `GravityField` and the API's `unit: "plato"` parse
   follow it; nothing guesses the unit.
   **Decimals (Matt, 2026-12-16, replacing my one-decimal reading):** a °P value takes **up to two
   decimals** as typed: 1.0, 1.05 and 14.25 are saved as °P; three or more (1.059, and 1.050 as typed) are
   refused with the switch-to-SG sentence. Client: the typed decimals; API: the Decimal's exponent.
2. **HopSwap, before the bittering, over target:** lower the bittering only as far as needed; reduce the
   other line only when 0 bittering isn't enough (as built).
3. **HopSwap, under target before the bittering:** keep "raise the bittering" (as built).

**Notes for Stop 4:**
- Pitch (`turn-section-pitch`) and Notes are placeholders; `reading_rows/3` already gives the pitch
  section's rows (pitch time, heat exchanger, fermentation and set temps), which the screen leaves out.
- `brew_turns.actual_*` and `knockout_volume_bbl` are still in the schema for `BrewTurnDialog` (Stop 5);
  the turn screen and Finish read `brew_turn_readings`.
- The swap only fills the hop's check field; nothing is saved until the brewer checks the line.
- Gravity fields follow the toggle only (Matt's decision 1); a °P value takes up to two decimals.

---

## Stop 4: the pitch, Add yeast, Yeast source needed

Commits: `1646fe5` (backdating, pure, a test per branch), `7af5455` (API), `683c6ff` (UI), `fe08da3`
(Playwright spec, `impact.ts`, selector log), `3e07692` (record), then after the lead's answers `bdc1d8c`
(by-date checks, Add yeast's Remove, the source sentence), `032e8bd` (Undo start per turn), `903bd96`
(spec cleanup) and this update.

**Migration to run on the dev DB (lead): `20261216140001_d66_brew_turn_pitches`.** Until it runs the dev
API answers 503 to everything (`Phoenix.Ecto.CheckRepoStatus`). Reversible (`down` drops the table and
the columns).
- `brew_turn_pitches`: `brew_turn_id` (cascade), `source` (`brink | lot | none`, a CHECK), `product_id`
  (the strain), `lb`, `quantity` (whole bricks or pitchables), `yeast_brink_id`, `yeast_entry_id` (the
  D64 `pitched` entry it wrote; nilify), `lot_id`, `cells_billions` (the cells it gave, for "what is still
  needed"), `pitched_on` (not null), `pitched_by_id`, `device_id`, `note`, `client_id` (unique per turn when
  set), `lock_version`, timestamps; an index on `source` for the flag.
- `inventory_movements.brew_turn_pitch_id` (nilify): a lot pitch's `used` movements name the pitch (one
  lot can draw from two locations, so the pitch holds no single movement id).
- `yeast_harvests`: `source_kind` (`lab | brewery | starter | batch`; nil for a harvest step's record),
  `source_batch_id`, `source_name`, `source_lot_id`, `source_note`, `replaced_by_id` (the record a
  backdated one closed for).

**What changed**
1. **Pitch** (`TurnPitches`, `BrewDay.pitch/4`): one `BEGIN IMMEDIATE` write with the check rules (a
   started turn, the holder/staff code/device, `client_id` answers the first, `lock_version` per pitch).
   Brink: through `Harvests.pitch/3` (D64's on-hand, backdating and dirty refusals stand), the entry named
   on the pitch, cells from the count in effect. Lot: through `Inventory.pitch/4` (whole numbers; the
   movement carries `brew_turn_pitch_id`). None: strain and lb or count, **Yeast source needed**, nothing
   drawn. No pitch day in the future. Events `pitched`, `pitch_corrected`, `pitch_removed`,
   `source_linked`.
2. **Pitch size** (`Ledger.pitch_needed/2`, pure): each turn's own recipe OG (`Calc`) × its knockout
   volume reading, else the planned volume into the fermenter, at the recipe's pitch rate; less the cells
   pitched on any turn; ÷ the brink's latest count on or before the pitch day × the slurry density setting;
   rounded to 0.5 lb. No count by then: blank with "No count for YB2 yet". Editable; a later pitch offers
   what is left.
3. **Remove and Change** go through D64's `remove_entry` and `LotPitches` rules (a later count or pitch
   refuses with D64's sentence); a `none` pitch is just deleted. Change keeps the pitch row (undraw, then
   draw again in the same write). D64's History and the batch page's Remove refuse a turn's pitch ("This
   pitch was recorded on the turn screen. Remove it there.").
4. **Link a source**: a `none` pitch drawn from a brink or a lot dated the pitch day through the same
   functions; D64's checks apply; the flag clears.
5. **Undo start** refuses while the turn has any pitch (all three sources).
6. **Backdating** (`Yeast.Backdating.place/2`, pure, 9 tests): `:new`, `{:replaced_by, next, closes_on}`,
   `{:ask_replace, record}` or `{:refuse, record, event}` with its sentence.
7. **Add yeast** (`Harvests.add/2`, POST `/api/production/yeast/add`): sources lab (with an optional lot),
   another brewery (named), a starter, a batch; strains, generation and Mother default from the batch
   (gen + 1), else 0 for lab yeast. Before a record: closed the day before it, "Replaced by the M/D
   record" (that close can't be removed). Inside the open record with nothing after: asks "dumped and
   replaced?" and the answer dumps it. A later count or pitch: refused with a sentence. A dirty brink asks
   first (D64's question). Draw-down: Yes writes a `used` movement of the count typed, No none; no lot, no
   question (L19). A batch named as a source can't be deleted (D64's sentence).
8. **Authz:** `{:brew_turn, _}` `:pitch`, `:remove_pitch`, `:link_source`, `:notes` for any Brewery
   member; `:add_yeast` on `:yeast_brinks` for any Brewery member; `Authz.Device` allows all five on a
   Brewery-home device with a staff code. Parity rows in `authz_parity/brew_turn_test.exs`; the six routes
   in `device_route_matrix_test.exs`; wrong-type, missing-parent and `ParamIds` pass unchanged.
9. **Screens:** the Pitch section (strain preselected; brinks with that strain as "YB2 · 1,410 M/mL ·
   counted 12/12 · 38 lb on hand", lots, No record; the weight editable; the batch's need line; pitches on
   the other turns listed; Change, Remove, Link a source with Add yeast first; the pitch reading rows;
   Saving / Saved / Not saved + Retry and the leave guard). Notes, saved on blur like a reading, History.
   Yeast source needed on the batch page (summary chip; the Yeast section lists turn pitches by turn with a
   link) and the Gantt bar (label, tooltip, `data-yeast-source-needed`; no notification, L3). Add yeast
   from Yeast → Brinks (toolbar) and a brink's menu, the device with a code. Every new dialog is
   `FormDialog phone` / `ConfirmDialog` (phone Back closes).
10. **Brew Log rows:** HeatX, ferm and set temps moved from the knockout section to the pitch section.
11. **`[TEST-TEMP]` clean-up** (`Seeds.Synthetic`): pitches naming a tagged brink, product or lot go;
    Add yeast's `source_lot_id` and `source_batch_id` are cleared before their lot or batch goes.

**Query counts** (ExUnit, `d66_yeast_test`, batches flagged Yeast source needed): `Planning.need`
**17** with 2 and with 6 flagged batches (unchanged: NeedInput doesn't read pitches); `Schedule.batches`
**12** with 2 and with 6 (one grouped query for the flag, `TurnPitches.source_needed_ids/1`, so +1 over
Stop 3 and flat). **Dev DB** (2026-12-16 13:3x, default range, read only with `mix run --no-start`, the
repo alone, a telemetry count): with one `[TEST-TEMP]` batch Brewing and flagged (15 batches)
`Schedule.load` **57**, `NeedInput.build` **19**; with it removed (14 batches, none Brewing) **56** and
**18**. Stop 3 was 55 and 18 with none Brewing: the flag is +1 query, always, never per batch; the rest
with a Brewing batch is Stop 2's turns-and-checks query. The batch was made and removed through the API by
exact id (a throwaway spec, deleted); nothing left (0 pitches, the batch and its brand gone).

**Checks:** full `mix test` 3,732 (alone, after LEAD 2 and 3; the first run was 3,721 / 1, fixed above),
`--warnings-as-errors` clean, `pnpm typecheck`, `vite build`, `pnpm lint` (the 2 known errors), vitest
722, `pnpm e2e --changed --dry-run` (the new `brew-day-yeast` coupling selects `d66-yeast`). Playwright:
`d66-yeast` green twice at 4 workers, the coupled specs once (Runs).

**Lead answers (2026-12-16):**
1. Migration run on the dev DB (11:37).
2. A batch that is a yeast source can't be deleted, with a sentence naming the record ("#73 is where
   the yeast added to YB2 on 12/16 came from. Remove that record from YB2's History first.";
   `{:batch_yeast_source, …}`, the same `batch_has_yeast` 422). Add yeast's record is removed from its
   harvest entry under D64's Remove rules (History's Remove; `DELETE /api/yeast/entries/:id`): only while
   nothing but its harvest (and, as history, its "Replaced by" close) is on it and no count; the record
   goes whole; an open one's Count task goes and a dirty mark it cleared comes back. The draw-down
   movement stays (stock already moved; a count corrects it). The spec removes its records, then deletes
   its batches by id; `Yeast.cleanup` (shared with D64's specs) tries entries newest by date first.
3. D64's later-entry, counted-since and filled-again checks (Remove and History's `removable`), the
   harvest un-check lock and a lot pitch's counted-since go by date: an entry by `occurred_on`, a count by
   `counted_on`, a record by its first harvest's date; the same date by id (a count against an entry by
   when it was entered, the same second counting as since, as D64 had it). `Backdating.later?/2` and
   `record_start/2`, with pure tests. ExUnit: a record added with an earlier date doesn't block Remove of
   the dump on a later one; a later-dated record still does; an earlier-dated draw written later (Link a
   source) doesn't block the later-dated pitch, and is itself blocked by it.

**Undo start (found by the spec's cleanup, `032e8bd`):** Stop 2's batch-wide "Yeast was pitched into this
batch" refused turn 2's Undo start while turn 1 had a pitch. A turn's own pitches now count only for that
turn; yeast pitched into the batch outside the turn screen (D64's pitch from a brink or a lot) still
blocks every turn's Undo start. ExUnit covers both.

**Deviations (for the lead):**
- A lot pitch's movements point at the pitch (`brew_turn_pitch_id`), not the pitch at one movement.
- Extra columns: `cells_billions`, `source_note`, `replaced_by_id`.
- Remove is open to any Brewery member (decision 15, L6), not D64's maker-or-manager rule, for a
  turn's pitch.
- Generation defaults: a brewery or starter source is 0 when left blank, as lab yeast.
- Add yeast into a dirty brink asks D64's dirty question.
- D64's "newer" checks go by id, so a backdated record can make Remove stricter than by date.
- Add yeast's draw-down movement doesn't record the device.
- The brinks route (`GET /api/yeast/brinks`) also returns `can_add`, `strains` and `lots` for Add yeast
  (no new read route).

**Notes for Stop 5:**
- `BrewTurnDialog` still reads `brew_turns.actual_*`; the turn screen reads readings.
- Specs that use recipes leave their `[TEST-TEMP]` products, parties and brands (inactive) for `setup`, as
  D67's and Stop 3's do: a product on a retired recipe can't be deleted. Stop 4 adds yeast products to that.
- The `ingredients` project's one ECONNRESET (d64 :201) is worth watching if it repeats.

---

## Stop 5: the batch page, the Brew Log, old dialogs out

**Commits:** `8191c2c` (API), `3c41cfc` (ExUnit), `6deeabb` (UI), `33d9f2d` (one-read fix), `b1814b2`
(Playwright, impact). **Migration:** `20261216150001_d66_stop5_turns_and_log` (run on the dev DB by the
lead, 15:09): drops `brew_turns.actual_og`, `actual_volume`, `actual_efficiency`, `knockout_volume_bbl`;
adds `batch_log_entries.entered_by_id`, `device_id` and an index on `(batch_id, timestamp)`.

**A. Batch page (§9, decision 25)**
1. `BatchDetail.tsx` in sections from one read: Summary (number, brand, status, tanks, brew dates, recipe
   or own recipe, turns brewed, blended OG and volume of the finished turns by `Recipes.Ledger.blend` (L13),
   IBU volume-weighted over turns with a boil hop checked, FG, ABV, flags Source needed / Yeast source
   needed / No brew record); Recipe (the summary and ⋮ Make a draft, then each line planned against used,
   turn by turn on expand with lots, skipped and added marked); Turns (status, recipe pick, date, brewer,
   OG, volume, IBU, Brew/Open, Show Brew Log); Yeast (D64's section with Stop 4's pitches, from the same
   read); Log; Need (D67's list, read only). Edit Batch's OG and FG are `GravityField`s.
2. `GET /api/production/batches/:id/page`; `RockcutApi.ReadMemo` (a per-request memo) plus grouped
   prefetches (turn picks, checks, readings, drawn lots) keep it flat with turns.
3. Log: notes and the turns' `turn_events` merged in time order; Add note (`POST …/log_entries`; the
   brewhouse device with a staff code). 4986: the time is typed and shown as Denver wall clock and stored as
   UTC. **No rows fixed:** prod and the local dev DB had 0 log entries (the old dialog was the only writer).
4. The batch copy's mash steps are editable (`/api/batches/:id/recipe/steps`: add, change, order, remove;
   the first write makes the copy, as lines do). **Read only, on purpose:** the version values that aren't
   in the copy (targets, yield, losses, efficiency, boil and rest minutes); the editor says so.
5. 360 px: no sideways scroll (spec); Add note is a `FormDialog phone`, so phone Back closes it (spec).

**B. Brew Log (§10, 6712)**
6. `GET /api/brew_log?version_id=&turn=` or `?batch_id=&turn=`: the sheet, the recipe (version) or the
   batch (turns), the turn and the settings; the page makes one request. The old
   `/api/recipe_versions/:id/brew_log` is gone.
7. A batch turn's sheet (`Production.TurnBrewLog`, Layout B): Batch #, Date, Brewer; grist and hop lots
   (hops with alpha), lb used (the plan beside when different), IBU per hop and the total, additions used,
   times (Denver) and readings in their boxes, kettle fill readings, end-of-boil gravity / pH, knockout
   volume, a Pitched row (strain, brink or lot, lb; "Yeast source needed"), the turn's notes. Unrecorded
   boxes blank; a turn not started prints the blank sheet; `brewLogFit` decides 2 pages as before
   (the spec's turn fits one).
   **A turn with no recipe** (Matt, LEAD 3): the same one-page sheet (`BrewLog.recipe_less/1`: one
   rest, a vorlauf, a lauter, a hop stand, kettle fill to 9 bbl, the stand-in the turn screen's readings
   already use), titled "No recipe · Turn N", every target blank; its added lines are the grist, hop
   and addition rows and its readings, times and pitch fill in as for any turn. No message. The batch
   page's Show Brew Log is on every turn.
8. Scale is one write: `POST /api/recipe_versions/:id/scale {ratio, lock_version}`.

**C. Old dialogs and routes out (§16)**
9. `BrewTurnDialog.tsx`, `BatchLogEntryDialog.tsx`, the `BrewTurn`/`BatchLogEntry` UI types,
   `resources "/brew_turns"` and `resources "/batch_log_entries"` with their controllers and `Brewing`
   CRUD are removed. The timeline needs no old route (the page read lists it; Add note is new).
10. `pnpm lint`: 0 errors, and no warnings in `src/` (4084 closes; the 655 left are the Playwright plugin's
   warnings in `tests/`).
11. Route suites: device matrix (page ok, Add note with a code, `/api/brew_log` ok, Scale and batch steps
   denied), `authz_parity/batch_page_test.exs` (new), missing-parent, ranges, recipes parity.

**D. Tests:** `d66_batch_page_test.exs` (15: page sections, flat query count 2 vs 3 turns, Source needed,
who may read; timeline order and Denver times winter and summer, refusals, Add note on the device; Brew Log
from a version and from a turn, recorded values and blanks; the drift guard, screen = Brew Log = Need per
turn including a turn's own amount; Scale in one write; batch mash steps; removed routes 404);
vitest `d66Stop5.test.ts` (9); Playwright `production/d66-batch-page.spec.ts` (5); `stop7` Scale updated.
`impact.ts`: coupling `batch-page-and-brew-log`; removed controllers dropped from `area-brands-and-batches`.

**Query counts.** Batch page, ExUnit (all turns brewed): **121** with 2 turns and **121** with 3; the four
reads the old page made (batch, recipe, yeast, need; the log grid's fifth is gone) **123**. Most of it is
Planning.need (whole-plant need, as the schedule's). Dev DB (read only, `mix run --no-start`, repo only):
`BatchPage.build` **10** for a 3-turn batch, none started; `Schedule.load` **56**, `NeedInput.build`
**18** (Stop 4: 56 and 18 with none Brewing).

**After the lead's full run (2026-12-16 16:11):** d63-fix-1 now counts the page read
(`/api/production/batches/:id/page`), d68-stop-0 expects History and Add yeast on the device's brink
menu (title updated); both joined couplings (above). Lint: 0 errors, no warnings in `src/` (657 in
`tests/`, +2 from the new test).

**Lead answers (2026-12-16):**
1. Removing `/api/batch_log_entries` entirely: OK.
2. Log entries keep their gravity, temperature and pH fields; D69 puts fermentation readings on the
   log and decides.
3. (Matt) A recipe-less turn's Show Brew Log prints the same one-page sheet, filled in, targets blank,
   no message. Done (item 7).

**Notes for Stop 6 (what QA should tap through):**
- A recipe-less batch: Brew turn 1, add a grain and a hop, record times, Show Brew Log, print.
- A batch through turn 1: the page's Recipe planned/used and expand, Turns' OG/volume/IBU, Summary's
  blended OG after Finish, Show Brew Log, print preview (one page).
- Add note at a past time and just after midnight Denver; it shows the typed time.
- The brewhouse device: the batch page view only, Add note asks for a code, Show Brew Log.
- The batch recipe editor: change, add, reorder and remove a mash step; the recipe's own steps unchanged.
- Recipe Scale after a yield change: one save, Retry after a failure.
- Edit Batch OG / FG in °P and SG.

---

## Stop 6: added at the gate (spec §5.1, Matt, 2026-12-16)

The lead's go after the 18:06 local gate (LEAD 1–3 answers, then spec §5.1 "Added at the gate"). No
migration.

1. **`Production.BrewQueue`:** `next_turn/1` (the lowest turn not finished; a recipe-less batch has one;
   nil when all are finished), `in_window?/2` (a brew-day step's day ± 1, `window_days/0`; a two-day brew
   from the day before day 1 to the day after day 2) and `list/1`, the Dashboard's Brew card: `today`
   (in the window) and `others` (every other planned or brewing batch with a turn left, by brew day);
   never pencilled, a split's part, No brew record, or every brew-day step done. Four queries whatever the
   number of batches (the batches, their brew-day steps, their turns, the P-numbers).
2. **Routes** (production scope, device allowed; `Authz` `{:brew_turn, :any}` `:read`):
   `GET /api/production/brew_queue`, `GET /api/production/batches/:id/next_turn`. **`GET /api/batches`**
   moved from the people-only scope to the device scope with `Authz` `:batches` `:read` (any Brewery
   member, as the `:brewery` plug had it; owners above; `Authz.Device`: the Brewery-home device). Its
   writes and `GET /api/batches/:id` stay people-only.
3. **Nav:** Brewery → **Batches** after Production (`BREWERY_PAGES`); `DEVICE_PAGES` gains `/brewery` and
   `/batches`, with their device routes (`BreweryDashboard`, `BatchesList`). The device's Dashboard leaves
   out the Brands count (no Brands page there).
4. **Links:** the turn screen's batch number (`turn-batch-link`) and the Gantt batch dialog's **Open batch
   page** (`batch-dialog-open-page`) go to the batch page, for people and the device. 4989's last item.
5. **Brew buttons:** the Gantt batch dialog (`batch-dialog-brew`) and the board's brew-day card
   (`task-brew-<key>`, a press that doesn't drag or open the menu) when `brewOffered` (`lib/brewDay.ts`:
   the brew-day step not done, the batch planned or brewing, not pencilled or a part, Denver today within a
   day of the step's day). Tapping asks `next_turn` (`hooks/useOpenBrew.ts`) and opens it; a turn not
   started opens with **Start** open (router state `start`, cleared when Start closes so Back or a reload
   don't reopen it); none left: the batch page. The ⋮ menu's and the step dialog's Brew turn N stay.
6. **Dashboard Brew card** (`pages/brewery/BrewCard.tsx`): a **Brew** button per batch in today's window
   (more than one when more brew), "Nothing scheduled to brew today." otherwise; beneath, "Other batches
   with turns left", each opening its next turn the same way. On the device too (Start asks a code when
   saved).
7. **`@smoke`** (LEAD 2): `d66-brew-turn` phone test; RUNNING.md and the D70 record's list say 46.
8. **Tests:** ExUnit `d66_brew_queue_test.exs` (20: the pure rules, the list's filters and order, a
   recipe-less batch, the query count 2 vs 6, every persona on the three reads, the answers, the device
   and the Taproom tablet); `device_route_matrix_test` (the three GETs in `@brewery_device_ok`); vitest
   `d66Gate.test.ts` (4); Playwright `production/d66-brew-entry.spec.ts` (7: Batches nav, the Gantt dialog
   Brew and both links, ± 1 day, the board card, the Dashboard card, the device, the Taproom tablet) and
   the batch-number link in `d66-brew-turn`'s desktop and device tests. `impact.ts`: `brew-entry-points`.
   `SELECTOR_LOG.md`: the new drawer locator and Stop 5's two unmarked rows marked.
9. **Checks:** `mix compile --warnings-as-errors --force` clean, `pnpm typecheck`, vitest 736, `pnpm lint`
   0 errors (658 warnings, `tests/`), `selector-log --check` up to date, `pnpm e2e --changed --dry-run`
   self-check clean. Runs: the Runs table.

**Deviation:** the Brew card's top section takes the whole ± 1 day window, not only batches due today, so
the card and the Brew buttons agree (spec: "the batch scheduled today").

---

## Local QA fixes

From `d66_local_qa_report.md` (fail: 7 must-fix, 9 should-fix, 3 minor) and the lead's gap 20. One line per gap:
gap, cause, fix, test, commit.

| Gap | Cause | Fix | Test | Commit |
|---|---|---|---|---|
| 20 (lead: the reseed fails) | Setup's cleanup deleted `[TEST-TEMP]` products' batch copy lines (`delete_tagged/1`) before anything else, but `brew_turn_checks.batch_recipe_line_id` / `batch_recipe_salt_id` are `ON DELETE RESTRICT`. The D66 tables with a RESTRICT foreign key are checks (copy line, copy salt), pitches (product, brink, lot), `yeast_harvests` (source batch, source lot), copy lines/salts/turn values (product, ingredient, recipe version) and `brew_turns.recipe_version_id`. The pitch, harvest and copy-row ones were already handled. | Cleanup starts with `delete_temp_brew_days/0`: for every `[TEST-TEMP]` batch (by brand or notes, and its split parts) it deletes the movements its checks and pitches made (test stock; the lots get it back), then its turns (checks, readings, pitches and turn events cascade). `delete_tagged/1` deletes any check (with its movements) on a `[TEST-TEMP]` product's or ingredient's copy line or salt before the lines go, and `clear_batch_recipes/1` does the same for a removed recipe version's copy lines and salts. | `d66_cleanup_test` "a [TEST-TEMP] batch's brew day and a check on a [TEST-TEMP] product's line go with setup; the stock comes back": a `[TEST-TEMP]` batch with 2 checks, a reading, a pitch and turn events, plus a real batch with a check on a `[TEST-TEMP]` product's line. It failed with QA's error before the fix. | `1a7dbe81` |
| 1 (process aids plan 0) | `BrewDay.turn_lines/2` planned a line at its stored amount, which is 0 for an auto process aid. Need (`NeedInput`'s auto amounts) and the Brew Log (`BrewLog` additions) take `Recipes.Calc`'s `auto_amount`. The batch page's Recipe section and the turn screen read `turn_lines`. | `BrewDay.auto_amounts/3`: `Calc` on the turn's recipe (`BatchCopy.view/2` → `CalcInput`, without lines added on brew day), memoized per page read. `turn_lines` plans an auto line at that amount, so the batch page, the turn screen, the Brew Log and Need all take `Calc`'s `auto_amount`. Need works it out from the version's lines; that's the same input unless the copy changes the turn's gravity or volume. | `d66_batch_page_test` "auto process aids (local QA gap 1)": with 2 turns, the page's planned tablets = 2 × the Brew Log's = Need's, both before the copy and after turn 1 starts. It failed before the fix ("page 0.0, Brew Log 16.0 a turn"). | `4b3e54d8` |
| 4 (two-decimal °P doesn't round-trip) | A °P reading was stored as SG rounded to 4 places (API `check_range!/2`, UI `parseGravity`, both callers' `toFixed(4)`). 0.01 °P is about 0.00004 SG, so 14.22 and 14.23 both stored 1.0578. The field showed °P to 1 decimal. | **Choice:** more precision, no migration. SG is kept to 6 places (`brew_turn_readings.value` and the batch's actual OG/FG are `decimal`), and `Calc.sg/1` solves the same cubic `plato/1` uses, so `plato(stored)` to 2 decimals is what was typed. The UI's `parseGravity` rounds to 6 and callers send `sgToSend` (6 places). `GravityField` shows °P to at most 2 decimals (`platoEntry`) and SG to 3–4 (`sgEntry`). Other read-only displays keep §15's 1 decimal (`gravityText`: "1.059 SG shows as 14.5 °P"). | ExUnit `d66_readings_test` "°P typed to two decimals comes back the same…": 14.21–14.25, 1.05, −13.5 and 43.9 each come back as typed, with distinct stored SGs. At 4 places it failed ("14.21 °P came back 14.2 (SG 1.0577)"). Vitest `gravity.test.ts`: the same round trip through `sgToSend`, and SG entries. Playwright `d66-readings` "readings in one column…": 14.22 typed, stored, and the field shows 14.22 after a reload. | `7fd80f36` |
| 5 and 15 (accepted brew-day sugar counted as raising the target) | The turn screen's targets left out the lines added on brew day, but the pitch need (`TurnPitches.turn_need/2`) and the Brew Log (`BrewLog.build/2` from `BatchCopy.view/2`) ran `Calc` on the whole turn. The sugar calculator's dextrose is one of those added lines, so it raised their OG, cells and pitch weight. | One rule, `TurnCalc.added_ids/1` and `TurnCalc.target_input/2` (the view's Calc input without lines added on brew day): the pitch need uses it, and `BrewLog.build/3` takes `target_exclude:` for the header's OG, IBU, SRM and ABV, the water, the kettle fill and the steps' targets and pitch. The sugar is still listed with its amount. | ExUnit `d66_readings_test` "an accepted brew-day sugar doesn't raise the target": pre-boil gravity under target, then accept the offer. Pitch cells, the Brew Log's Target OG and its pitch weight are unchanged, and the Log's OG equals the screen's. Without the fix: cells 24,617 → 31,101, Brew Log 9.3 → 14.2 °P, pitch 28.6 → 43.7 lb. | `86afc3fb` |
| 6 (a stale Change… overwrites) | Change… sent only the new values. The API had no way to tell that the line had changed since the screen read it (checks and readings carry a `lock_version`; copy lines and turn values don't). | No migration: the screen sends `previous`, the line as it showed it (`lineShown`: amount text, lot, minutes, product, ingredient, form, Use). `BatchCopy.change_line/4` compares that with the turn's values inside the write (`check_previous!/3`) and refuses a mismatch as `{:stale_line, id}`. That is a 409 `stale_line`: "<name> changed this line at HH:MM. It shows what it is now." (from the line's newest `changed` event). The dialog closes, the banner shows the sentence, and the turn reloads, as a stale correction does. | ExUnit `d66_brew_day_test` "a stale Change… gets the stale sentence; the first change stays": 1.5 stays, the sentence names brewer1, and a change from the reloaded screen goes through. Without the check it got 200. Playwright `d66-brew-turn` "two people change the same line…": two browser contexts, QA's repro (its wait for the reload: `f2a46a2b`). | `46566061`, `45ded661` (the boundary test's `e.kind in`) |
| 3 (Change… can't swap product or Use) | The API's Change already took `product_id`, `ingredient_id`/`form` and `use`; the dialog only offered amount, lot and minutes. | The dialog has the section's product (or hop) picker, from the recipe editor's catalog, and its Use list (`LINE_SECTIONS`, now shared with Add line in `lib/brewDay.ts`). A new product clears the lot choice, back to use order. Minutes are shown for a hop that isn't First Wort. | ExUnit `d66_brew_day_test` "Change… changes a hop's Use and a grain line's product for this turn" (turn 2 keeps the recipe's). Playwright `d66-brew-turn` "Change… swaps a hop to Whirlpool and the grain to another product for this turn". | `46566061` |
| 9 (Add batch on the brewhouse device) | `BatchesList` showed Add Batch to everyone; the API refuses `POST /api/batches` from a device (403). | No Add Batch, and no New Batch dialog, for a shared device (`user.kind === 'device'`). The device's batch page already had no Edit or Delete, and the list has no other write. | Playwright `d66-brew-entry` "the brewhouse device … Batches lists": no `batches-add-button`. ExUnit `device_route_matrix_test` (breweryDevice, "every denied route … 403") already covers `POST /api/batches`. | `a0a2a698` |
| 12 (a finished turn's targets drift) | A turn's targets came from `CalcInput`'s expected lot: the oldest lot with stock today, or by use order for hops. When the lot a finished turn used ran out, its target OG, the hop utilization (so the turn's and the batch's IBU), the Brew Log and the pitch moved to the next lot's specs. | No migration. `TurnCalc.with_recorded/2`, for a **finished** turn only: a checked line takes the extract, moisture, color, Brix or alpha of the lots it drew, weighted by what each gave. An unchecked line takes the specs it had at Finish, which `finish_turn` now keeps on the `finished` event (`specs`). Amounts never change. It is applied to the turn screen and batch page (`build/5`), the pitch need and the Brew Log (`BrewLog.build/3` `input:`). The batch page reads every turn's kept specs at once (122 queries for 2 or 3 turns). **While a turn is brewing, decision 8 holds:** a check from another lot moves the expected OG, never the target. Turns finished before this fix have no kept specs, so their unchecked lines still follow today's lots. | ExUnit `d66_readings_test` "finish turn 1 (checked) and turn 2 (nothing checked), empty the lot: the figures stay": each turn's target OG, IBU so far and projected IBU, Brew Log OG, the batch IBU and the pitch cells are unchanged after G-1 empties. Without the fix: 9.16 → 8.05 °P, IBU 37.0 → 38.5, cells 24,180 → 21,250. | `fb7169ef`, `45ded661` |
| 8 (no bittering-default prompt) | `TurnCalc.bittering_default` compared a checked hop's drawn alpha with the **turn's** expected lot. A lot picked with Change… is the turn's preferred lot, so it is also the turn's expected lot: the alphas matched and the question never came (QA: QAH-3 at 20 %). A spill into the next lot did ask. | It compares with the recipe **version's** expected lots (`CalcInput.build/1` of the version, by source line). Any brew-day hop drawn at another alpha (a spill, the brewer's own lots, or the lot from Change…) asks "Change the recipe's bittering default to X lb…"; Yes still makes a draft. The version is read only when a brew-day hop is checked. | ExUnit `d66_readings_test` "after Change… to another hop lot and a check: the question comes": the bittering hop moved to H-14 (14 %) and checked; offered, with less than the recipe's 2 lb. It failed before the fix ("no bittering-default question"). | `f8e91ccd` |
| 10 (History shows the UTC date) | The turn History showed `e.at.slice(0, 10)`, the UTC date, beside the API's Denver `time`. After 17:00 Denver that is the next day. | The API's turn events carry `date`, the Denver date of `at`, and History shows it as "Dec 16" (`dayText`), as the batch Log does. Checked every other D66 date display: the batch Log (server-made Denver text), readings (Denver HH:MM), pitches (`pitched_on`, a date) and the Brew Log (`brew_date`, a date) were right. The turn screen's "Brewed 2026-12-16" now reads "Brewed Dec 16" (QA's smaller observation). | ExUnit `d66_brew_day_test` "History: the Denver date beside the Denver time": an event at 05:04 UTC on Dec 17 reads `2026-12-16` and `22:04`. | `9c9ec7ef, c3b3e2d8` |
| 13 (Add yeast "A batch": blank Strain refused) | The dialog sends a blank Strain as `product_ids: []`. `Harvests.add/2`'s `blank_list/1` treated only `nil` and `""` as blank, so `[]` reached `strains/1` and was refused ("product ids: Pick the strain") instead of taking the batch's strains. | `blank_list/1` treats `[]` and `[""]` as blank too, so blank takes `Generations.defaults/1` (the batch's pitches, as the help says). A batch with nothing recorded as pitched gets a sentence on `base`: "No yeast is recorded as pitched into that batch, so pick the strain." | ExUnit `d66_yeast_test` "from a batch with Strain blank ([] or [\"\"])": `[]`, `[""]` and `""` each take the brink pitch's US-05, and a bare batch gets the sentence. It failed before the fix (`[]` was refused). | `40a5a58c` |
| 16 (phone Back on "Make a draft recipe from this batch") | `MakeDraftDialog` had no `usePhoneBackCloses`, so Back left the batch page as well as closing the dialog. | `usePhoneBackCloses(true, onClose)`. Opening the editor after Make waits for the dialog's Back entry to come off (`afterBackCloses`, as `BatchDetail`'s delete does), so the editor isn't popped. Every other new D66 dialog on the batch page and turn screen already had the hook. | Playwright `d66-batch-page` (360 px) "no sideways scroll; phone Back closes Add note and Make a draft": ⋮ → Make a draft → Back closes it, still on `/batches/:id`. | `75ebd442` |
| 17 (duplicate batch number shows a raw error) | Edit Batch (`PUT /api/batches/:id`) returned the changeset's unique-constraint error, which the dialog showed as "batch number: has already been taken". | `BatchController.update` turns that error into a sentence on `base`: "Batch #N is already another batch's number. Pick another number." | ExUnit `d66_stop0_test` "Edit Batch with another batch's number…": the sentence, no `batch_number` key, and a free number saves. It failed before the fix ("has already been taken"). | `59560eac` |
| 18 (6303: `ingredient_id does not exist`) | `Products.create/update` refused a missing ingredient as `{"ingredient_id": ["does not exist"]}`, which reads as a raw field name. | The same refusal on `base`: "That ingredient doesn't exist any more. Pick the ingredient again." D55's missing-parent contract (`missing_parent_test`) for other parents is unchanged. | ExUnit `d66_stop0_test` 6303 "Add" and "Edit": the sentence, no `ingredient_id` key, nothing saved. Playwright `ingredients/d63-fix-2` 6303 now expects the sentence too; gate run 3 caught the old expectation. | `59560eac`, `5075c89b` |
| 19 (delete refused with the yeast sentence when lines are checked) | `Generations.batches_with_yeast/1` counted every stock movement naming the batch as yeast. Brew-day check-offs write `used` movements with `batch_id`, so a batch with checked grain was refused with "… has yeast pitched into it or harvested from it." | `batches_with_yeast/1` counts only yeast lots' movements. `Batches.yeast_blocked/1` then looks at the batch's other movements: check-offs give `{:batch_has_checks, label}`, "<label> has ingredients checked off on brew day. Un-check them on its turns first."; anything else gives `{:batch_has_stock, label}`. Both the Batches page and the Gantt delete use it (`ProductionErrors` handles the new tuples). | ExUnit `d66_brew_day_test` "a batch with a checked line: the delete says so, not yeast; un-checked, it goes". It failed before the fix (`{:batch_has_yeast, _}`). The D64 Stop 4 and local QA delete tests still pass. | `4dd30c9e` |
| 7 (Add line amount hint vs the parser) | The hint "As in the recipe: 2 sacks, 12 lb, 8 oz" read as one amount, and "sacks" isn't a unit in D68's amount parser (`Recipes.Amount`, which `amountExpr.ts` must match). The turn screen also showed the refusal with its raw field name ("amount text: …"). | Changed the hint rather than the shared parser: "In the line's unit, as in the recipe: 55, 55 x 1.5, or 8 oz". The turn screen words field refusals with `recipeError` (as the recipe screens do), so it shows "Use numbers with + − x / ( ), such as 55 x 1.5". | Playwright `d66-readings` "Add line on a recipe-less turn…": the hint, "2 sacks, 12 lb" refused with the sentence, then "55 x 2" saves 110 lb. | `8bfdcb01` |
| 11 (6898: the Taproom device's typed batch URLs) | Stop 0's fix sent a non-Brewery device's typed `/brewery` and `/ingredients` URLs Home (`TabletFallback`'s `BREWERY_AREA`), but `/batches` (added to the brewhouse device in D66) wasn't in that list, so the Taproom device got "Not available on a shared device". The API already refused (403). | `BREWERY_AREA` includes `/batches`, so `/batches`, a batch, its turns and its Brew Log go Home on a device whose home isn't the Brewery. | Playwright `devices/d66-taproom-brewery-urls` gains `/batches`, `/batches/1`, `/batches/1/turns/1` and `/batches/1/turns/1/brew-log`: each goes Home, with no "Not available" or "Page not found". | `986c0a25` |
| 14 (the batch Log's reading keys; "Changed a line") | `eventText`'s `READING_WORDS` named 12 keys and fell back to the raw key, so the Log showed "strike_ph", "rest_1" and "fill_6_grant_gravity". The "changed" event stored only `line_id` and the raw params, so the Log said "Changed a line (this turn)". | `readingName(key)` (brewDay.ts) names every key the sheet has, in the turn screen's words, plus "Rest N", "Rest N temp", "Rest N pH" and "N bbl · Grant pH" for the patterns. The "changed" event payload gains `line` (`BrewDay.line_name`, as the turn showed the line) and `text` (`BrewDay.change_text/2`: "2 → 3 lb", "now Cascade T90", "Whirlpool", "60 → 20 min", "skipped" or "back in"). History and the batch Log read "Changed Cascade T90: Whirlpool, 60 → 20 min (this turn)". Events from before the fix still read "Changed a line". | vitest `d66StopTwo` "names every reading key and the changed line" (failed before: "strike_ph: 5.4"). ExUnit `d66_brew_day_test` gap 3 test: the hop's and the grain's "changed" payloads carry the line and the words. | `541a57b8` |
| LEAD 3 (deferred: the Gantt batch dialog's "Replace this batch's own recipe?") | Stop 1 had covered the ask from Edit Batch only (`d66-own-recipe`). | Test only; no code change. | Playwright `d66-batch-dialog` "the Gantt batch dialog: Save recipe on a batch with its own recipe asks first; Cancel keeps it, Replace saves". `tests/COVERAGE.md` gains a "Local QA fixes" table. Every path the fixes changed maps to an `impact.ts` entry, or is shared (full suite), so there's no new coupling. | `b3e5bb3c` |
| 2 (P-numbers renumber) | Not a gap: by design, D46 spec line 229 ("computed, never stored"). | No change. | — | — |

---

## Implementation Details

Per stop, in the stop sections above (each lists its migrations, modules, routes, screens, Authz rows and
query counts): Stop 0 (carry-ins, Bundle, 6711), Stop 1 (`Production.BatchCopy`, `BrewTurns`), Stop 2
(`Production.BrewDay`, the turn screen `TurnPage`), Stop 3 (`BrewDay.set_reading/4`, `Recipes.Ledger`,
`Production.TurnCalc`, `Recipes.HopSwap`, `GravityField`), Stop 4 (`TurnPitches`, `Yeast.Backdating`,
`Harvests.add/2`), Stop 5 (`GET /api/production/batches/:id/page`, `RockcutApi.ReadMemo`,
`Production.TurnBrewLog`, `GET /api/brew_log`).

**Migrations (in order, all run on the local dev DB by the lead; DEV and prod with the release):**
`20261215120001`, `20261215120002` (Stop 1), `20261216120001`–`20261216120003` (Stop 2), `20261216130001`,
`20261216130002` (Stop 3), `20261216140001` (Stop 4), `20261216150001` (Stop 5). Prod has 0 brew turns and
0 log entries, so none needs a data step (spec §13).

**Stop 6 part 1 (docs):** `rockcut-ui/tests/COVERAGE.md` "D66: Brew day" (every §15 scenario and §3
carry-in with its spec and test, and the GAPs for QA); `rockcut-ui/tests/RUNNING.md` (D66's times, the
index rule and worker copies with `ingredients`, `--no-deps`, "Brew-day specs (D66)": cleanup through Undo
start and Add yeast's Remove, per-test brinks, the gravity unit reset, the device's own coded people, the
dev DB migrations); this record. `docs/process/three_environment_workflow.md` unchanged: no gate step
changed in D66.

---

## Testing

Every run is in the Runs table; each stop section has its ExUnit, vitest and Playwright list. At the end of
Stop 5: full `mix test` 3,757 (alone, `--warnings-as-errors` clean), vitest (Stop 5's `d66Stop5.test.ts` 9
on top of Stop 4's 722), `pnpm typecheck`, `vite build`, `pnpm lint` 0 errors; the lead's full local run
2026-12-16 16:11 (`e2e-results/20261216-161147/`): 1,265 passed, 3 failed (stale expectations, fixed in
`5f150c2c`). New Playwright specs: `production/d66-{own-recipe,unsaved,batch-dialog,batches-list,
deleted-batch,batch-form,brew-turn,readings,yeast,batch-page}`, `recipes/d66-carry-ins`, `app/d66-lazy-chunk`,
`devices/d66-taproom-brewery-urls`. Scenario coverage and the GAPs: `rockcut-ui/tests/COVERAGE.md` "D66:
Brew day".

---

## Deviations from Spec

- 6711 moved `d67-locations` to `ingredients-solo` as well as `d63-stop-3` (the brief named only
  `d63-stop-3`): it changes the one Ready to use set, and `fullyParallel` spreads its tests across workers.
- `ingredients-solo` is a stage of its own (stage 5), so the later stages renumber.

---

## Follow-Up Items

- [ ] **D69 (fermentation):** dry hop and fermenter additions, their check-off and drawdown (until then
  they are drawn with Record movement, D67 L5 / L1 here; the turn screen shows them as "Later (D69)");
  fermentation readings; the old log entry gravity / temperature / pH fields (kept on `batch_log_entries`,
  Stop 5 lead answer 2: D69 decides); retroactive OG; FG checks.
- [ ] **Playwright selector warnings:** 657 `eslint-plugin-playwright` warnings in `tests/` (the stand-ins in
  `tests/SELECTOR_LOG.md`): spec §12's test sweep after D66, with 5911's real fixes. `src/` has none.
- [ ] **Watch: `ingredients` d64 :201 and :298 `ECONNRESET`** (a GET dropped while the dev API reloaded on an
  edit; Stops 2 and 4). Not in `KNOWN_FLAKES`: each was a reload under a builder's edit. If one fails on a
  run with no edits (the gate, DEV), record it there or as a 5911 line.
- [ ] **Watch on DEV: the batch page's read** is 121 queries (ExUnit, flat with turns; most of it is the
  whole plant's planned need, as the schedule's). Check its time on DEV; if it is slow, scope the Need
  section to the batch.
- [ ] **Watch:** d48-fix-cycle-4 X2 fails only when `--repeat-each` runs its two copies at once (the same
  Q1SE lane name); d48-batch-changes :211 (drag auto-scroll) failed once (Runs, 2026-12-16). Neither in a
  full run since.
- [ ] **Test gaps the QA agent checks by hand** (COVERAGE "D66: Brew day", GAPs): Other recipes… on Start
  turn 2, the day's last Finish → "Check off Brew day?", a turn screen Not saved line on phone Back and
  offline, two people on one turn, a manager's correction on a finished turn, No brew record from the
  Gantt, a Taproom device typing a turn URL. Any QA confirms that should stay checked goes to a spec in the
  sweep.
- [x] ~~No `@smoke` test for brew day~~: `d66-brew-turn`'s phone test is tagged (LEAD 2, Stop 6).
- [x] ~~Setup deletes any recipe named `[SEED]…` on any brand~~: done in Stop 1 (item 10): only the seeded
  brands' recipes and the "[SEED] <brand>" recipe on a seeded batch's brand, by exact name; a real brand's
  "[SEED] … 1.0" copy stays (`seeds/d66_cleanup_test`).
- [ ] `RockcutApi.Repo.Health` (3856) is a new supervised child: the local API has restarted since Stop 0
  (11:37 and 15:09 for migrations). Check its log line on DEV after the deploy (`REPO_HEALTH_INTERVAL_MS`).
- [ ] Specs that use recipes leave `[TEST-TEMP]` products, parties, brands and yeast products inactive for
  `setup` (a product on a retired recipe can't be deleted), as D67's do. DEV gate: reseed before the run.

---

## Tasks to close at merge

| Task | What D66 did | Where |
|---|---|---|
| 3856 | Repo telemetry and SQLite health: `RockcutApi.Repo.Health` (query percentiles, busy counts, DB and WAL size, `busy_timeout`, passive checkpoint), logged every `REPO_HEALTH_INTERVAL_MS`, off in test | Stop 0 item 11 |
| 4084 | Lint: `pnpm lint` 0 errors and no warnings in `src/` (the last two errors went with `BatchLogEntryDialog` and `BrewTurnDialog`). The 657 warnings left are the Playwright plugin's in `tests/` (the sweep) | Stop 0 item 12, Stop 5 item 10 |
| 4986 | Log time: typed and shown as Denver wall clock, stored UTC; no rows to fix (0 log entries on prod and the dev DB) | Stop 5 item 3 |
| 4987 | °Plato: `GravityField` (°P or SG by its unit button, per person; the device its own), the API's `unit: "plato"`, one shared table | Stop 3 items 5, 12; Matt's decision 1 |
| 4989 | See below | |
| 5203 | See below | |
| 5910 | A finished step's planned day doesn't refuse a brewed batch's drag (API and `gantt.ts`) | Stop 0 item 9 |
| 6302 | Phone Forward after Back from a delete: "This batch was deleted" | Stop 0 item 8 |
| 6303 | A product naming a missing ingredient: 422 "does not exist" | Stop 0 item 7 |
| 6503 | "Not saved" when leaving with a save waiting or failed (data router + `useUnsavedWarning`) | Stop 1 item 8 |
| 6507 | The bittering hop's Use and its mark in one write | Stop 0 item 1 |
| 6711 | `ingredients` at 4 workers; `ingredients-solo` | "`ingredients` at 4 workers" |
| 6712 | The batch turn's Brew Log filled in; a recipe-less turn's too | Stop 5 item 7 |
| 6895 | The batch dialog's saves queue on one `lock_version` | Stop 0 item 2 (QA rechecks on the device, slow network) |
| 6896 | A stale recipe save shows the stored recipe | Stop 0 item 2 (QA rechecks with two people) |
| 6897 | Batches list at 360 px | Stop 0 item 3 |
| 6898 | A non-Brewery shared device's typed Brewery URLs go Home | Stop 0 item 4 |
| 6899 | Record movement's Location help says the draw order | Stop 0 item 5 |

**4989 (form checks).** D66 did the batch half: `/batches/new` (any non-number id) is the not-found page,
the batch form's error alert renders once, Rating refuses 0 and 2.5 in the browser, range sentences instead
of "is invalid" (Stop 0 item 10). Already gone before D66: the batch form's "more than 0" fields and "Edit
Batch number" (D67, 6285). The recipe half went with D68's rebuilt recipe pages (D68 spec §10: the Water
tab check, `min=0` fields, unstarred mash fields, "is invalid", `vv1.0`), and the brew-turn dialog's items
went with `BrewTurnDialog` (Stop 5). **Outside the batch screens, nothing left that these docs list;** the
lead checks the task's own list in PortableMind before closing it. **Its last item, "`/batches` isn't in
the nav", is done at the gate** (Stop 6: Brewery → Batches, and the batch-page links).

**5203 (labelled selects).** The nine selects D55 listed (`prompts/d55_builder_status.md`): D66 labelled
`BatchFormDialog`'s Brand, Status and Package Type and `BatchesList`'s Status Filter (Stop 0);
`BatchLogEntryDialog`'s Event Type and `BrewTurnDialog`'s Recipe are gone (Stop 5); the three ingredient
ones (`IngredientLotDialog` Status, `IngredientsList` Category, `IngredientFormDialog` Category) carry
`labelId` today (D60's plan took them). **Nothing of the nine remains.** Selects outside that list weren't
audited here.

---

## QA tap-through list (local QA, then DEV QA)

Every screen D66 added or changed, reached by tapping from Home. Personas: `brewer1`, `brewer2`,
`breweryMgr` (people), `breweryDevice` (the brewhouse device, staff codes of `[TEST-TEMP]` people the QA
brief gives), `taproomDevice`. Destructive steps only on the QA agent's own `[TEST-TEMP]` rows, by exact id.
The GAPs in `rockcut-ui/tests/COVERAGE.md` "D66: Brew day" come first.

| Screen | How to reach it (taps from Home) | Who | Check |
|---|---|---|---|
| Batches list (6897) | Brewery → Batches (nav); or Brewery → Dashboard → Active Batches (or Completed) card | brewer1, 360 px; breweryDevice (view only) | no sideways scroll; Status Filter labelled (5203) |
| Dashboard Brew card (§5.1, gate) | Brewery → Dashboard | brewer1; breweryDevice | today's Brew (Start opens at once), the list of other batches each opening its next turn, "Nothing scheduled to brew today." |
| Brew buttons (§5.1, gate) | Brewery → Production → a batch's bar → Brew; Tasks → Brewery board → the brew-day card's Brew | brewer1; breweryDevice | on the brew day and the day before or after only; the next unfinished turn, Start open when not started; tapping the card or bar unchanged |
| Batch page (§9) | Batches list → a row; the turn screen's batch number (or Back); the Gantt batch dialog's Open batch page | brewer1, 1366 and 360 px; breweryDevice (view only, Add note with a code) | Summary, Recipe planned / used (expand), Turns, Yeast, Log, Need; flags (Source needed, Yeast source needed, No brew record) |
| Edit Batch (4989, 5203, 6895, 6896) | Batch page → Edit Batch | brewer1, brewer2 together; slow network | OG / FG as °P or SG; Rating 0 refused; two saves; stale recipe save; "Replace this batch's own recipe?" |
| Batch recipe editor (§4.2, 6503) | Batch page → Recipe section → Recipe | brewer1 | change / skip / split / replace a line; mash steps add, change, reorder, remove (the recipe's own unchanged); Not saved on Back; ⋮ Make a draft recipe from this batch |
| Turns list recipe pick (§4.1a) | Batch page → Turns → a not-started turn's Recipe pick | brewer1 | "Mixed recipes"; Other recipes… |
| Turn screen (§5, §6) | Batch page → Turns → Brew / Open; or Brewery → Production → a batch's Brew day step → Brew turn N; or Tasks → Brewery board → a linked Brew day task's menu → Brew turn N | brewer1 (desktop), brewer2 (phone) | Start (number, date, version), check / Split lots / Change / Un-check / correct, Source needed, Finish (and "Check off Brew day?" after the day's last turn), History, ⋮ Undo start, Not saved / Retry offline, phone Back with a Not saved line |
| Readings, targets, prompts (§5.4–5.7) | Turn screen sections | brewer1 | °P / SG unit button (1.059 in °P refused); the targets bar; the sugar offer; the swap prompt and "Aim for" on turn 2; Add line on a recipe-less batch |
| Pitch section (§7.1) | Turn screen → Pitch | brewer1 | a brink (weight from its count), a lot, No record → Yeast source needed; Change, Remove, Link a source |
| Add yeast (§7.2) | Brewery → Ingredient Library → Yeast → Brinks tab → Add yeast (toolbar) or a brink's ⋮; or the turn screen's Link a source | brewer1; breweryDevice with a code | sources, backdating ("replaced by", refused inside a counted record), draw-down Yes / No, phone Back |
| Gantt bar and step (§6.1, §7.1) | Brewery → Production | brewer1 | Yeast source needed on the bar; check off a no-turn batch's Brew day → "No brew record… Check off anyway?"; then Brew turn 1 from the batch page |
| Brew Log (§10, 6712) | Batch page → Turns → Show Brew Log | brewer1 | recorded lots, lb, IBU, readings, pitch; a recipe-less turn's sheet; print preview one page |
| Log and Add note (4986) | Batch page → Log → Add note | brewer1; breweryDevice with a code | a past time and just after midnight Denver show as typed |
| Deleted batch (D63, 6302) | Production → a batch → delete, then Back (and Forward on a phone); batch page → Delete Batch | brewer1, 360 px | "This batch was deleted" with the list |
| Recipe Scale and Publish (§4.1a) | Brewery → Recipes → a recipe → draft → Scale; Publish → Move batches | brewer1 | one save, Retry after a failure; a batch with its own recipe not listed |
| Brewhouse device on the turn screen (§6.2) | Brewery → Production → a batch's Brew day step → Brew turn N | breweryDevice | Start asks a code, "Brewing: …", "Not …? Enter your code", Hand over, 30 idle minutes |
| Record movement help (6899) | Brewery → Ingredient Library → a hop or grain product → Record movement | brewer1 | the help names the draw order |
| Add product maker search (D70) | Brewery → Ingredient Library → Grains → Add → "Other maltster…" | breweryMgr | every typed key kept |
| Taproom device URLs (6898) | typed on purpose: `/brewery/production`, `/ingredients`, `/batches/<id>/turns/1` | taproomDevice | Home, no block page (the turn URL is a COVERAGE GAP) |

Every screen above is reachable by tapping since Stop 6 (the device reaches the batch page from Batches,
the turn screen's batch number and the Gantt batch dialog).

## DEV gate (2026-12-20 – 12-21)

- **Playwright** (`E2E_TARGET=dev pnpm e2e --workers=2`, API shared-cpu-2x / 2 GB, reseeded):
  - Run 1 on `0215ea5` (2026-12-20 21:13): 1,280 passed, 2 failed, 2 flaky, 2 skipped, 73.9 min. Failed: both
    `d66-lazy-chunk` tests (the spec routed the dev-server path; built chunks are `/assets/…-<hash>.js`), fixed
    and 2/2 on DEV. Flaky: O13 (known) and `hops-edges:128` E2, a real race: after a 409 `OrderDialog` and
    `ContractDialog` reopened on the cached order; they now await the refetch (`8108706`).
  - Run 2 on `8108706` (2026-12-21 00:02): 1,280 passed, 2 failed, 2 flaky, 2 skipped, 74.2 min. E2 and the
    lazy-chunk tests pass. Three test races fixed in `26cafe2` (spec-only): `task-board-linked:239` P99/P100
    (`test.slow()`), `d63-stop-2:394` (wait for the setting's PUT before the reload), `followups-4650:251`
    item 10 (another worker's tank). The three files: 44/44 on DEV and locally. **Matt counted the DEV
    Playwright gate as done** (2026-12-21 ~01:50).
- **DEV QA** (independent agent `devqa66`, brief `~/src/rockcut-d66-devqa/BRIEF.md`, report
  `stepwise_results/d66_dev_qa_report.md`), 2026-12-21 20:15–22:29 on `8108706`, reseeded: **fail**, 2
  must-fix, 3 should-fix, 5 minor. D1–D10, all 12 personas (§11 matrix: UI and API agree), no 500s, no console
  errors, pages 0.6–1.0 s; 16 of the 17 local QA fixes hold (local gap 6 holds, its wording is DEV gap 10);
  the order 409 fix holds (contracts not tested). Diff against D1: no seeded or real row changed, settings
  back, °P back; YB4's `has_history` flag is now set (can't be undone). Its two `[TEST-TEMP]` staff users
  (7540, 7541) are deactivated.
- **All ten gaps carried to D72 Stop 0 (Matt, 2026-12-21)**, since D66 ships only with D72 and D69; gaps 2
  and 6 stay must-fix and block the release:

  | Gap | Size | Task | What |
  |---|---|---|---|
  | 2 | must-fix | 7092 | A hop swapped with Change… keeps the old hop's name; used counted as the old hop; the name leaks into other batches' Need and flags. Do first (data). |
  | 6 | must-fix | 7093 | The turn screen's Pitch yeast row and the Brew Log (36.6 lb, a nominal count) disagree with the Pitch form (from the brink's count). |
  | 1 | should-fix | 7094 | The bittering-default prompt stays after Yes; each Yes makes another draft. |
  | 5 | should-fix | 7095 | Make a draft scales the amounts. **Decision (Matt): no scaling**; spec §4.2 and L14 updated. |
  | 8 | should-fix | 7096 | Link a source to a lot in another unit replaces a No record pitch's amount without saying so. |
  | 3 | minor | 7097 | A lot-only change is logged as "1.5 → 1.5 lb". |
  | 4 | minor | 7098 | Two-decimal °P shows as one decimal in the Brew Log, History and Log. |
  | 7 | minor | 7099 | The brewhouse device's batch page shows a Recipe button it can't use. |
  | 9 | minor | 7100 | Phone Back with Edit Batch open leaves the batch page. |
  | 10 | minor | 7101 | The stale-change sentence gives the check time, not the change time. |

- QA's observations (not gaps) are in its report, for D72 scoping: the Gantt dialog's "the real number is set
  when brew day is checked off" (D66 numbers at Start turn 1), "No brew record" kept in the turn header after
  a turn, "Check off Brew day?" offering Open the schedule, the clipped "Show Brew Log" at 1366 px, Change… on
  the device before Start, and others.

