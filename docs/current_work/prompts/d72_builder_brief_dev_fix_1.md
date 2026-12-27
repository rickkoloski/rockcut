# D72 builder brief: DEV Playwright fix 1 (Stop 7a)

2026-12-24 · lead → builder.

## Where things are

Local QA passed (recheck 7) and the full local run is green. The DEV gate's Playwright run is in the COMPLETE doc's
Runs table (two DEV rows, 2026-12-23 22:51 and 2026-12-24 00:01). Every test passed on DEV, or passed alone, except
**one, which failed twice the same way, including alone with 1 worker and no retries:**

`tests/regression/production/d66-batch-form.spec.ts:18` "5203: the batch form and the list filter: each select is
named by its label": `Error: page.goto: net::ERR_ABORTED at https://rockcut-ui-dev.fly.dev/batches`, the
`page.goto('/batches')` right after Edit Batch's **Cancel** (line 28). It passes locally. It passed in D66's DEV runs
(2026-12-20/21), so something since then (D72?) changed what happens on Cancel or on leaving the batch page.
Results: `rockcut-ui/e2e-results/20261223-225111/` and `rockcut-ui/e2e-results/20261224-dev-part2/stage1-alone/`
(traces; never print trace step params).

## Do

1. **Find the cause before fixing.** Is it the test (a goto racing a client-side navigation or the dialog closing) or
   the app (Cancel, the batch page, `useUnsavedWarning`, the service worker or the "New version" reload on the real
   build, something that navigates or reloads on its own)? A built app behaves like DEV: try `pnpm build` +
   `vite preview` (:4173) locally if the dev server won't reproduce it. Say which it is and why.
2. **Fix it** with a test that fails before (or, for a test-only race, show it failing on DEV before and passing
   after). If the cause is in the app, fix the app, not the test.
3. **Run it on DEV** (DEV is deployed at `3bc56e52` and scaled down to 1x / 512 MB; one spec is fine at that size):
   `E2E_TARGET=dev npx playwright test --project=setup`, then
   `E2E_TARGET=dev npx playwright test --project=production --no-deps --workers=1 --retries=0 --repeat-each=5
   tests/regression/production/d66-batch-form.spec.ts`. **A test-only fix runs on DEV as is. An app fix needs a
   deploy: stop and tell me** (you can't deploy). Afterwards re-mint local logins
   (`npx playwright test --project=setup`) before any local run.
4. Locally: the spec file and its `tests/impact.ts` couplings, twice; `pnpm typecheck`, lint 0 errors; vitest if you
   touch `src/`; ExUnit only if you touch the API.

Same rules as Stops 6a–6g. Leave `CLAUDE.md` alone. No Playwright run starting 23:00–midnight.

## Before you stop

- A "Stop 7a" section in the COMPLETE doc, Runs rows, COVERAGE if a test changed.
- Reply with: the cause (test or app) and the evidence; the commits; the DEV result; whether I need to deploy.
