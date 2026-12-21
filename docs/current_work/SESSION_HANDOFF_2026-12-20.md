# Session handoff, 2026-12-20 (written ~22:40)

Replaces `SESSION_HANDOFF_2026-12-17b.md`. Short Sunday-evening session: Matt asked for the D66 DEV Playwright
run **only, no DEV QA**. Not committed (see "Working tree").

## D66 (brew day): DEV Playwright done, DEV QA not started
- **DEV still at `0215ea568f07c33462f2789701499ecdc142f597`** (API v123, UI v128; `/api/health` confirmed).
  Rollback snapshot from 12-17: `vs_jbYByyMYe0JSlnJVXo9n`. **DEV is still claimed** (conv 80).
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
- The gate 6 Playwright test (one unexplained local failure) **passed** on DEV.
- **Left, each with Matt's OK:** commit (spec fix + E2 fix); redeploy the UI to DEV and rerun E2 + lazy-chunk there (or the full suite: the fix touched app code); shorter DEV QA (two-pane tab, scale up
  first, reseed); verdict in the PR; merge `--no-ff`; redeploy `develop` to DEV; release the claim.
- At merge, close: 3856, 4084, 4986, 4987, 4989, 5203, 5910, 6302, 6303, 6503, 6507, 6711, 6712,
  6895–6899.

## Working tree (`d66-brew-day`, not committed)
- `M rockcut-ui/tests/regression/app/d66-lazy-chunk.spec.ts`, `src/pages/ingredients/OrderDialog.tsx`,
  `src/pages/ingredients/ContractDialog.tsx`, `tests/regression/ingredients/hops-edges.spec.ts` (fixes above).
- This handoff and older untracked handoffs (12-02 … 12-17b). Commit with the next real commit, together
  with CLAUDE.md's series line (D66 → D72 → D69) and "Next new ID: D73".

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
