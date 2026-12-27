# D71 builder brief: Stop 7 close-out (docs only)

2026-12-09 01:35 · lead → builder (continue).

The DEV gate passed. Verdict: PR #104 comment (https://github.com/rickkoloski/rockcut/pull/104#issuecomment-7545095267).
Docs only; no test or product code. Same git rules (no push, merge, checkout, switch, stash).

1. **COMPLETE doc Runs table** (`stepwise_results/d71_per_worker_users_COMPLETE.md`), rows for, with logs in `~/src/rockcut-d71-runs/`:
   - DEV run 2, 00:03 on `1afd373` (`dev-gate2-20261209-0003.log`): refused by the runner's `impact.ts` self-check before any test
     (`KNOWN_FLAKES` S123 still at line 127 after `a53f726` moved it); fixed by the lead in `d44f635`, redeployed.
   - DEV run 3, 00:15 on `d44f635` (`dev-gate3-20261209-0015.log`): 1167 / 0 / 0 / 2 / 0, 55.4 min, 2 workers, 2x / 2 GB. **U10 met.**
   - S73 ×5, retries off (`dev-s73x5-*.log`): 5/5. **U7 met.**
   - A1: `production` alone at 4 workers on DEV (`dev-prod4w-20261209-0112.log`): 207 passed, 4 failed, 6 flaky, 15.6 min, no
     reseed after the full run. Conclusion: DEV gate runs stay at `--workers=2`.
   Read each log for the exact numbers; don't copy mine without checking. Add a lesson to fix cycle 1: a moved test line needs
   `pnpm e2e --dry-run` (the self-check), which `npx playwright test` skips.
2. **COMPLETE doc close-out:** status COMPLETE, U1–U10 each with its evidence, the DEV gate section, Matt's decisions (copies
   visible in Gantt/Idea Board pickers; S123 stays a known flake; S138 `test.slow()` and the Taproom Daily lock not added,
   watch-only; the 7 s changed-range fetch on DEV not investigated, "Found, not fixed").
3. **`CLAUDE.md`:** the "Next deliverable" series line: D70 and D71 done (D71 merged to `develop`, not on prod); series now
   D67 → D66 → D69; next new ID D72. Add a D71 row to the Completed Deliverables table in the house style (one line, concept
   folder as D70's). If D70 has no row yet, add one too from its COMPLETE doc.
4. If RUNNING says anything about DEV runs at 4 workers, make it say DEV gate runs use `--workers=2` and why (A1).

Commit (`docs: …`), and reply with the commits.
