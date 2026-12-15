# D67 builder brief: local gate, build over the precache limit

2026-12-15 · lead → builder.

The lead's local gate on `b68ed8a9`, after restarting both servers and a reseed:

- Full run: **1,223 passed, 0 failed, 0 flaky, 3 skipped** (62.9 min, 07:17, log
  `/tmp/claude-501/pwlogs/d67_localgate_full_0717.log`, results `rockcut-ui/e2e-results/20261215-071722/`).
  `brewery-board` 8.5 min. Add it to the Runs table.
- `mix test` ×3: 3,544 passed, 1 excluded. `pnpm typecheck` clean, lint 3 known errors, `selector-log --check`
  up to date.
- **`pnpm exec vite build` fails:** `assets/index-*.js is 2.14 MB, and won't be precached` (the PWA plugin's
  `injectManifest` default limit is 2 MiB, and the build errors). D67's code pushed the main bundle over it.
  The Fly UI deploy builds the same way, so this blocks DEV.

## The fix

1. In `rockcut-ui/vite.config.ts`, set `injectManifest.maximumFileSizeToCacheInBytes` to 3 MiB
   (`3 * 1024 * 1024`) with a one-line comment (D67: main bundle passed 2 MiB; code splitting is backlog).
   The tablets keep precaching the whole app, as today. Don't code-split in D67.
2. Check the UI's Dockerfile or deploy build runs the same `vite build`, and say so in your report.
3. `pnpm typecheck && pnpm exec vite build && pnpm lint` (3 known); confirm `dist/sw.mjs` lists the main
   bundle in its precache manifest.
4. Add a gate note in the COMPLETE doc (the run above, the build failure, the fix) and a backlog line for
   code splitting the main bundle (size now, the 3 MiB limit, why). Commit; report.

Same "Where and how" rules.
