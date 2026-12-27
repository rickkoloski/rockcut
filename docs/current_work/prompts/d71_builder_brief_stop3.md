# D71 builder brief — Stop 3 (the global-data collisions)

2026-12-06 · lead → builder.

## Stop 2, from the lead's side

Accepted. Full local `pnpm e2e` after a reseed at `1f0f293`: **1,166 passed, 0 failed, 0 flaky, 0 not run,
72.5 min** (D70: 73.8). Runs row `8684a28`.

## Read first

- **Spec:** §1 (the collisions), §2 decision 6, §3.3, §4 U5.
- **Plan:** "Stop 3".
- **D70 record** (`stepwise_results/d70_qa_gate_COMPLETE.md`): the G10 probe row and the Stop 5 section
  (batch numbers, P131), for what already failed and why.
- `rockcut-ui/tests/impact.ts` `SHARED_STATE` (~704).

Same "Where and how" rules as before. **Stop after Stop 3 and report.**

## Do

1. **P2** (`production/tanks.spec.ts:107`): other workers add and retire `[TEST-TEMP]` tanks, so the
   test's tank isn't reliably last, and "index `before.length - 2`" isn't stable. Make it check its own
   tank's position **relative to its neighbours at the time** (for example: after Up, it's directly above
   the row that was above it; after the drag, it's above the row that was first when the drag started),
   or create two tanks of its own and assert their relative order. Keep the persistence check ("the
   order persists for brewer2 too") on the test's own tanks.
2. **P131** (`production/d49-pencilled.spec.ts:82`): compare the Flags chip with the schedule response
   the page rendered from (`page.waitForResponse` on the schedule fetch that drew it, then count from its
   body the way the chip does), not a later API read.
3. **P36–P39** (`production/batches.spec.ts:296`, and the helper near :57): take `next_batch_number` from
   the response the page used for the suggestion.
4. **`d49-task-list`** (`:82`) and **P119, P121, S16**: they should now be fixed by the copies. Confirm in
   the runs below; if not, say why.
5. **`SHARED_STATE`:** remove or mark the entries these fixes and the copies resolve (`d49-task-list`,
   P36–P39 `batches.spec.ts`, P131 `d49-pencilled.spec.ts`, the per-person board-settings note where it's
   now per worker). Source "D71 Stop 3". Leave the ones outside `production`/`brewery-board` alone.
6. **Anything else** the 4-worker runs turn up: fix the same way (the test's own data, or the response
   the page used). Don't weaken what a test checks. If a test truly can't be made worker-safe, put it in
   a serial group with a one-line reason and an `impact.ts` entry, and tell me.

## Checks

- **U5, the probe:** `npx playwright test --project=production --no-deps --workers=4`, with the
  config's `workers: 1` overridden **for the probe only** (a temporary config or an env-guarded override,
  not committed). Ask me for a reseed before each probe. **Twice, green.** Note: `TEST_PARALLEL_INDEX` is
  run-wide; alone at 4 workers it's 0–3, which is what we want.
- Each probe in the Runs table (workers 4, `production` alone, the probe config).
- `tsc -p tsconfig.e2e.json` clean; lint only the 3 known errors.
- Delete the temporary probe config afterwards and show `git status` clean for it.

## Report

Commits; what each collision fix compares against now; both probe results (counts, minutes, any
failures and their causes); the `SHARED_STATE` changes; anything you had to make serial; surprises.
