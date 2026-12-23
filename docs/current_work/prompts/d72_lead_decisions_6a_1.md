# D72 Stop 6a: lead note 1 (2026-12-22 ~21:45)

Full local gate on `8bb8b4aa` (20:28, `e2e-results/20261222-202827/`, log
`/tmp/claude-501/pwlogs/d72-stop6a-full-local-2028.log`): **1,324 passed, 6 failed, 0 flaky** (3 skipped).

- `brewery/task-board-multi-assignee.spec.ts` :149 and :204 (board-grid not visible in 20 s): passed alone.
- `ingredients/d64-local-qa.spec.ts:323` (timeout): passed alone. Failed in the D66 gate too.
- `ingredients/d63-fix-1.spec.ts:70` **360 px** "Back after deleting" (batch, product, brand): passed alone at
  1 worker, but `--workers=4 --repeat-each=3` failed 2 of 30, **both 360 px**:
  - (batch) `expect(reads).toHaveLength(1)`: received 0 (line 102);
  - (brand) `brand-not-found` not visible in 5 s.

**Suspect:** `5a1cce4e` (gap 6) changed the shared `hooks/useUnsavedWarning.tsx`, which handles phone Back.

**Do:**
1. Find out whether gap 6's change causes the 360 px Back failures. Compare with the hook as it was before
   `5a1cce4e` (a local revert you put back afterwards, not a commit), using
   `npx playwright test tests/regression/ingredients/d63-fix-1.spec.ts:70 --project ingredients --no-deps --workers=4 --repeat-each=5`.
2. If it's ours, fix it so that gap 6 and d63-fix-1 both pass. Then run that repeat (0 failures), plus the
   d72-shell gap 6 test, plus every spec that uses `useUnsavedWarning` pages at 360 px.
3. If it isn't ours (it fails the same without the change), say so, with the numbers.
4. Also run multi-assignee :149 and :204 at `--workers=4 --repeat-each=3`, and say whether they're flaky.
5. Record this in the COMPLETE doc's Runs table. Reply when done.
