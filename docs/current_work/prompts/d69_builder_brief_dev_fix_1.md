# D69 DEV fix 1 (DEV gate, Playwright)

The DEV gate ran on `e6989929` (API v129 / UI v134, reseeded, API shared-cpu-2x / 2 GB): `E2E_TARGET=dev pnpm e2e
--workers=2`, 2026-12-26 11:37–13:57, 139.3 min. 1,409 tests: 1,390 passed, 12 failed, 5 flaky, 2 skipped. Results
`rockcut-ui/e2e-results/20261226-113732/`, log `/tmp/claude-501/pwlogs/d69-dev-e2e.log`. The lead reran the 12
failures and 5 flakes alone (`--workers=1 --retries=0`, log `/tmp/claude-501/pwlogs/d69-dev-rerun.log`): 17 of 18
passed (DEV timing under 2-worker load, as in D72's gate). **One failed again: a real DEV finding.**

**DEV QA is running on DEV now. Don't touch DEV:** no `fly`, no `E2E_TARGET=dev`, no deploy. Local only. The lead
redeploys.

## The finding

`tests/regression/production/d56-gantt.spec.ts:118` (DEV gap 1 from D56): with the Undo snackbar up, the batch
dialog's Add step → Step menu must end above the snackbar, and its last option ("Something else") must be clickable.
On DEV, at 1366 × 768: `opt.y + opt.height` = 708, `bar.y` = 696, so it ends 12 px into the snackbar. It failed in the
full run, on its retry and alone.

Why DEV and not local: DEV's Step menu has 19 options. "Zahm" and "Dial Carb" are in DEV's data only, not in our seed
or migrations. D69's "FG check" adds one more. Locally the list is shorter and fits. Prod will have its own extra step
types, so this is a product bug, not a DEV-only test problem.

## What to do

1. **Fix:** the Step menu stays clear of the snackbar (it fits above it and scrolls inside) for any number of step
   types, at 1366 × 768 and at the tablet sizes. The last option stays clickable and the Undo stays usable. Check
   whether other menus in the batch dialog (or the Gantt's dialogs) use the same placement and have the same problem;
   fix those the same way if so, or list them.
2. **Test that fails before and passes after,** locally: make the list long enough to reach the snackbar. A smaller
   viewport height is the safer way (no shared data). If you add step types instead, they're shared rows: make them
   `[TEST-TEMP]`, remove them by exact id, and keep the test worker-safe (`SHARED_STATE` in `tests/impact.ts`).
   Show it failing on the current code first.
3. **Record:** a "DEV fix 1" section in `stepwise_results/d69_fermentation_COMPLETE.md`, and Runs rows for the DEV
   run and the lead's rerun above (facts as given here). List the 5 flakes and the 11 failures that passed alone as
   DEV timing, and file any not already in `KNOWN_FLAKES` on task 5911 or name it there.
4. **Checks:** vitest, typecheck (`pnpm typecheck`), lint, the d56-gantt spec and the other Gantt batch-dialog specs
   twice, then `pnpm e2e --changed` locally. If it's UI only, no mix test is needed; say so.

Long runs (Playwright, the `--changed` run) go in their own herdr tab with a status split
(`~/.config/herdr/scripts/pwwatch.sh <log>`); use `2>&1 | tee <log>`, never `> log` in the tab. No disk-wide `find`.

Commit on `d69-fermentation` (`fix: D69 DEV fix 1: …`), don't push. Report and stop.
