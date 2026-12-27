# D70 builder brief: Stop 9 DEV fix cycle 1

2026-12-04 · lead → builder. **Don't run anything against DEV**; I run DEV. Local runs only, filtered.

## The two DEV runs (both `cfa43ba`, `E2E_TARGET=dev pnpm e2e --workers=2`, after a reseed)

| Run | DEV API size | Result | Min | Log · results |
|---|---|---|---|---|
| 1 (10:52) | 1 shared CPU, 512 MB | 1,154 passed, **6 failed**, 9 flaky, 0 not run | 83.2 | `~/src/rockcut-d70-runs/dev-full-20261204-1052.log` · `rockcut-ui/e2e-results/20261204-105207/` |
| 1b (12:16) | same | recipes + BB1 alone: 72/72, 0 flaky | 6.9 | `dev-rerun-recipes-20261204-1216.log` · `e2e-results/20261204-121638/` |
| 2 (16:05) | **shared-cpu-2x, 2 GB** (Matt: scale up for gate runs only; workflow §4, `e1a808a`) | 1,165 passed, **1 failed**, 3 flaky, 0 not run | **49.7** | `dev-full2-20261204-1605.log` · `e2e-results/20261204-160523/` |

Read logs filtered (`grep -v -i -E 'authorization|bearer'`). Each stage's traces and screenshots are
under its results folder (`stage-<n>/`).

## Do

1. **The failure (box-only, test-side):** `tests/regression/ingredients/d65-fix-3.spec.ts:127` "gap 2
   (desktop) … Other maltster…". It failed both attempts in run 2 and was flaky in run 1, always at
   `:82` `expect(page.getByRole('listbox')).toHaveCount(0)` after the keyboard pick. My read: the
   ArrowDown loop (at most 3 presses, no wait) races the list narrowing after `search.fill`, so Enter
   picks nothing or the wrong row on a slow box. Confirm from the traces, then fix the test so it waits
   for the narrowed list (or for focus on the maker's option) instead of counting presses. No app change
   unless the trace shows an app bug; if so, stop and tell me.
   - Prove it: slow the box locally (CPU throttling via CDP in a scratch copy, or a route delay on
     `/api/ingredient_products`) so the old test fails, and show the new one passes there, then
     `--repeat-each=5` normally. Revert the scratch.
2. **Every flaky and failed test from runs 1 and 2** (workflow §4 step 7): for each, from its trace and
   error, say *test race* (fix it the same way, with the same proof) or *DEV load only* (it passed
   on its retry or alone, and the trace shows the server slow). Add each *DEV load only* one to
   `KNOWN_FLAKES` in `tests/impact.ts` with reason "DEV load" and its run; the self-check must pass. The
   list:
   - run 2: `ui/d52.spec.ts:130`, `recipes/brands-settings.spec.ts:120`, `recipes/editor.spec.ts:139`;
   - run 1 failed: `production/d49-undo-retry.spec.ts:33` (BB1, a 422 on un-check), `recipes/brands-settings.spec.ts:86`,
     `recipes/brew-log.spec.ts:54` and `:146`, `recipes/editor.spec.ts:43` and `:139`;
   - run 1 flaky: `taproom/staff-codes.spec.ts:174`, `ingredients/d64-scenarios.spec.ts:182`,
     `d58/managers.spec.ts:165` (already a known flake), `recipes/brew-log.spec.ts:136` and `:194`,
     `recipes/carry-ins.spec.ts:17`, `recipes/editor.spec.ts:106` and `:186`.
   BB1's 422 needs a real look: a refused un-check is not a slow wait.
3. Add Runs rows for runs 1, 1b, and 2 (DEV, `cfa43ba`, 2 workers; note the size) and for your own runs.
4. Commits small, by name. Then: both type checks, lint (3 known errors), `selector-log --check`, and a
   smoke run.

## Reply with

Commits, each test's verdict with its evidence, and `LEAD:` notes, including anything the timeout report
should say (requests that were slow in the traces). Then stop; I rerun on DEV.
