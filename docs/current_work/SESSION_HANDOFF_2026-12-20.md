# Session handoff, 2026-12-20 (written ~22:40)

Replaces `SESSION_HANDOFF_2026-12-17b.md`. Short Sunday-evening session: Matt asked for the D66 DEV Playwright
run **only, no DEV QA**. Not committed (see "Working tree").

## D66 (brew day): DEV Playwright done, DEV QA not started
- **DEV now at `8108706e09baa5ca71834258f0fa17df70bbb9f5`** (redeployed ~23:00, API v124 / UI v129; `/api/health`,
  the UI bundle and `check-bundle-versions.mjs` confirmed). Snapshot before it: `vs_K3PpVV1PY5DSzDMOgekD`; before
  that (12-17): `vs_jbYByyMYe0JSlnJVXo9n`. The full run below was on `0215ea5` (API v123 / UI v128). **DEV is still claimed** (conv 80).
- **Scaled up** to shared-cpu-2x / 2 GB for the run, then **scaled back down** to shared-cpu-1x / 512 MB
  (22:3x, healthy after). Scale up again before any further gate run.
- **Reseeded** (`seed_synthetic()`, 21:12, 32 personas) before the run. `synthetic_status` was all healthy.
- **Full run** `E2E_TARGET=dev pnpm e2e --workers=2`, started 21:13: **1280 passed, 2 failed, 2 flaky,
  2 skipped, 0 not run, 73.9 min** (stage 1 production 16.5 m, stage 3 16.1 m, stage 4 ingredients 19.9 m).
  Log `/tmp/claude-501/pwlogs/d66-dev-e2e-20261220-2112.log`; results `rockcut-ui/e2e-results/20261220-211338/`.
  (`pnpm e2e` refuses `--reporter`; the runner sets it per stage.)
  - **Failed (box-only, test bug):** both tests in `tests/regression/app/d66-lazy-chunk.spec.ts`. The spec
    routed the dev-server path `/src/pages/brands/BrandsList.tsx`; DEV serves `/assets/BrandsList-<hash>.js`,
    so nothing was aborted and `waitForEvent('load')` timed out. **Fixed** (regex matches both paths) and
    **rerun on DEV alone: 2/2 passed** (log `d66-dev-lazychunk-20261220-2228.log`); passes locally too.
    No redeploy needed (spec-only), but the commit moves the branch past the deployed SHA: say so in the verdict.
  - **Flaky:** `owners/owner.spec.ts:287` O13 (known flake, DEV load). `ingredients/hops-edges.spec.ts:128`
    **E2 (not a known flake): real app race, FIXED, not committed.** After a 409, `OrderDialog` and
    `ContractDialog` only *fired* the invalidation; a quick reopen opened the form on the old cached order
    (packs 4, old `lock_version`, so a second 409). Now they `await` the refetch, as `ProductDialog` has since
    D62 (decision 4), so Save and Cancel stay busy until fresh data lands. E2 now delays B's order GETs by 2 s
    (`page.route`), making the race deterministic: **without the fix it fails exactly as on DEV (6 vs 4), with
    it passes.** `pnpm typecheck` clean; lint 0 errors; the 8 order/contract/409 ingredient specs pass locally
    (56/56). **Needs a UI redeploy to DEV** before E2 can be confirmed there. `KNOWN_FLAKES` unchanged (fixed,
    not filed).
### Full DEV run 2 on `8108706` (2026-12-21 00:02, scaled up + reseeded after midnight)
- **1280 passed, 2 failed, 2 flaky, 2 skipped, 0 not run, 74.2 min**, `--workers=2`. Log
  `/tmp/claude-501/pwlogs/d66-dev-e2e-8108706-20261221-0002.log`; results `rockcut-ui/e2e-results/20261221-000226/`.
  **E2 and both lazy-chunk tests passed** (the fixes hold on DEV).
- All three problems were **test races, not app bugs**; fixed in commit **`26cafe2`** (spec-only, local, not pushed):
  - `tasks/task-board-linked.spec.ts:239` P99/P100 failed twice: the 30 s test limit ran out at the last poll
    (every write 200, data right). → `test.slow()`.
  - `ingredients/d63-stop-2.spec.ts:394` Hide used-up lots failed twice: the reload, 70 ms after the click,
    cancelled the setting's PUT (status -1 in the trace), so the page came back hiding. → wait for the PUT first.
  - `production/followups-4650.spec.ts:251` item 10 (flaky): another worker retired the tank above (14446)
    between the save and the reload; `indexOf` -1 gave -14. → check the saved order for the tanks still listed.
  - O13 (known flake) unchanged.
- **The three spec files: 44/44 on DEV (`8108706`, 1.9 min) and 44/44 locally.** (A DEV run's setup overwrites
  `tests/.playwright-auth` with DEV tokens: run `npx playwright test --project=setup` before a local run.)
- **Matt (2026-12-21 ~01:50): count the DEV Playwright gate as DONE** (run 2 + the 44/44 rerun of the fixed specs). DEV **scaled back down** to 1x / 512 MB (~02:00 12-21), still claimed; scale up + reseed before the QA.
- The gate 6 Playwright test (one unexplained local failure) **passed** on DEV.
- **Left, each with Matt's OK:** push `8108706` + `26cafe2`; shorter DEV QA (**not before 10:00 Mon 12-21**: Matt at 98% of the token limit until then; D67's DEV QA took ~1.5 h, D1–D10, a full agent session) (two-pane tab, scale up
  first, reseed); verdict in the PR; merge `--no-ff`; redeploy `develop` to DEV; release the claim.
### 2026-12-21 evening: pushed, DEV QA done (fail)
- `8108706` + `26cafe2` **pushed** to `origin/d66-brew-day` (no PR yet).
- DEV reseeded 20:13, scaled up for the QA, **scaled back down** to 1x / 512 MB at ~22:35; still claimed.
- DEV QA (agent `devqa66`, tab `w1:t68`, folder `~/src/rockcut-d66-devqa/`, brief `BRIEF.md`): **DONE fail**,
  2 must-fix (gap 2 swapped hop keeps old name/used; gap 6 turn screen + Brew Log pitch 36.6 lb vs Pitch form
  from the brink count), 3 should-fix (1 bittering prompt repeats; 5 Make a draft scaling: DECIDED no scaling, spec §4.2 + L14 updated;
  8 Link a source replaces the pitch), 5 minor (3, 4, 7, 9, 10). 16 of 17 local fixes hold.
  Report: `stepwise_results/d66_dev_qa_report.md`. **Waiting on Matt:** which gaps go into the fix cycle.
  Then builder fix cycle → DEV redeploy (scale up) → changed specs → QA recheck.
- DEV auth files overwrote `tests/.playwright-auth`: run `npx playwright test --project=setup` before a local run.
- At merge, close: 3856, 4084, 4986, 4987, 4989, 5203, 5910, 6302, 6303, 6503, 6507, 6711, 6712,
  6895–6899.

## Commits `8108706` and `26cafe2` on `d66-brew-day` (local, NOT pushed)
- Committed: `rockcut-ui/tests/regression/app/d66-lazy-chunk.spec.ts`, `src/pages/ingredients/OrderDialog.tsx`,
  `src/pages/ingredients/ContractDialog.tsx`, `tests/regression/ingredients/hops-edges.spec.ts` (fixes above).
- Also committed: the handoffs 12-02 … 12-20 and CLAUDE.md's series line (D66 → D72 → D69) and "Next new ID: D73".
  Edits to this file after the commit are uncommitted.

## D72 (brew turn screen redesign): unchanged, scoping in progress
- Everything in `SESSION_HANDOFF_2026-12-17b.md` § D72 still stands (mock
  https://claude.ai/artifact/RgzenYwwuL2Z6okLNtXV4K, decisions so far). Spec only when Matt says scoping is done.

## Herdr
- Lead `w1:t1` (`w1:p1`), API `w1:p2`, Vite `w1:p3` (local servers up). Builder `w1:t62` (`w1:p9D`; clear
  before new work). E2E tab `w1:t66` "D66 order/contract specs" (run `w1:p9K`, pwwatch `w1:p9M`), finished;
  close it when no longer needed. Older E2E `w1:t63` and QA `w1:t64` tabs are finished.

## Series
D66 (DEV QA left) → D72 → D69; all release together with D67 and D68 after D69 (prod still `v2026.11.25`).
Next new ID **D73**.
