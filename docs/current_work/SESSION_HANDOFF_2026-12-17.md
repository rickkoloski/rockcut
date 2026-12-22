# Session handoff, 2026-12-17 (written 01:05)

Replaces `SESSION_HANDOFF_2026-12-16.md`.

## D66 (brew day): all stops landed, local gate and local QA done; next is the DEV gate (needs Matt's OK)

- **Spec** `specs/d66_brew_day_spec.md` (§5.1 has an "Added at the gate (Matt, 2026-12-16)" block: Brew
  buttons on the brew-day task card and the Gantt batch dialog within ±1 day, the Brewery Dashboard Brew
  card (also on the brewhouse device, Start needs a staff code), Batches in the Brewery nav, batch-page
  links). Plan `planning/d66_brew_day_plan.md`. Briefs `prompts/d66_builder_brief_stop0.md` … `_stop6.md`,
  `_qa_fix.md`. Record `stepwise_results/d66_brew_day_COMPLETE.md` (Runs, per-stop notes, "Local QA fixes").
- **Branch `d66-brew-day` pushed at `c2cab6c3`** (Matt's standing OK: push after a stop lands; no PR yet).

### Gate so far
- Local gate run 2 (12-16 19:51): 1,274 / 1,276 + 2 load failures, 22/22 alone.
- **Independent local QA** (`~/src/rockcut-d66-qa`, report copied to
  `stepwise_results/d66_local_qa_report.md`, `6d098567`): **fail, 7 must-fix, 9 should-fix, 3 minor**.
  Gap 2 (P-numbers renumber) is not a gap (D46 spec line 229). QA's incident: it started turn 1 on seeded
  batch 28458 via a shifted P-label and undid it; cleared by the reseed.
- **Gap 20 (lead):** the reseed failed (`brew_turn_checks` RESTRICT on `[TEST-TEMP]` lines). Fixed in
  `1a7dbe81`; the DEV reseed depends on it.
- **All gaps fixed** (`4b3e54d8` … `5075c89b`, one commit per gap, no migrations), plus the deferred LEAD 3
  Playwright test (Gantt "Replace this batch's own recipe?"). Lead decision: gap 12, a finished turn's
  targets come from the lots it recorded.
- `mix test` 3,790 (the "08:15" note test was clock-dependent; fixed `087b487a`).
- **Local gate run 3** (12-17 00:09, 47.5 min, `e2e-results/20261217-000919/`): 1,279 passed, 4 failed:
  gantt :46/:64 (seed dates stale after midnight) and d64-scenarios :231 (ERR_ABORTED) passed 6/6 after a
  reseed; d63-fix-2 :128 was stale after gap 18, fixed `5075c89b`, 8/8 twice. **Local gate green.**
- Lesson: a reseed late in the evening makes "today" seed data stale after midnight; reseed after midnight
  before a run that crosses it.
- One unexplained single failure in the builder's new gap 6 Playwright test (toBeVisible), 23 clean runs
  since; watch it on DEV.

### Next steps
1. **DEV gate, only with Matt's OK** (`docs/process/three_environment_workflow.md` §3): claim DEV in
   PortableMind discussion 80; deploy `d66-brew-day` API and UI with GIT_SHA; run migrations on DEV;
   scale `rockcut-api-dev` to shared-cpu-2x / 2 GB; reseed; `pnpm e2e --workers=2` against DEV in its own
   tab with pwwatch; then a shorter DEV QA pass (rotate progress.log, two-pane tab); scale back and release
   the claim.
2. At merge, close: 3856, 4084, 4986, 4987, 4989, 5203, 5910, 6302, 6303, 6503, 6507, 6711, 6712,
   6895–6899.

## Herdr
- Lead `w1:t1` (`w1:p1`), API `w1:p2`, Vite `w1:p3`. Builder tab `w1:t62`, pane `w1:p9D` (context from the
  QA-fix stop; clear before new work). E2E tab `w1:t63` (`w1:p9E` + pwwatch `w1:p9F`). QA tab `w1:t64`
  (`w1:p9G` + qawatch `w1:p9H`, finished).
- `/clear` through `herdr agent prompt builder "/clear"`, not `pane send-keys`.

## Series
D66 (DEV gate left) → D69 fermentation. D66, D67 and D68 go to prod together (prod still `v2026.11.25`).
Next new ID D72.
