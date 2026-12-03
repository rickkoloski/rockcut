# D70: QA gate, Phase 1 — Complete

**Spec:** `specs/d70_qa_gate_phase1_spec.md`
**Plan:** `planning/d70_qa_gate_phase1_plan.md`
**Completed:** (in progress: Stop 1 done 2026-12-02; Stop 1 follow-up 2026-12-03)

---

## Summary

(Stub: filled at the end of D70.)

---

## Runs

Every gate run, full or partial, local and DEV (spec §3.11). Filled from the runner's summary
(`rockcut-ui/e2e-results/<ts>/summary.md`; Stop 1's runs wrote `test-results/e2e-<ts>/`). **Misses** = a test a fix loop's selection didn't
run that a later run failed (spec §3.12; from Stop 2 on).

| When (Denver) | Where | SHA | Workers | Projects | Passed | Failed | Flaky | Not run | Min | Reruns | Misses | Notes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 2026-12-02 20:53 | local | 03a5c6c + runner (uncommitted) | default | all stages, filter that matched nothing | 1 | 0 | 0 | 0 | 0.1 | 0 | — | Stop 1, accidental: zsh passed the file list as one argument. Stages 1–4 shown as skipped, exit 0. |
| 2026-12-02 20:53 | local | 03a5c6c + runner (uncommitted) | default | stages 0–4, one or two small specs per project (not `board-replace`) | 21 | 1 | 0 | 0 | 1.2 | 0 | — | Stop 1 **G1**: deliberate failure in `production` `d48-fix-cycle-7.spec.ts:32` (local edit, reverted, never committed). Stages 2–4 ran; exit 1. Total 22 = `--list --no-deps` 21 + setup 1. |
| 2026-12-02 20:55 | local | 03a5c6c + runner (uncommitted) | default | stages 0, 1, 2, 4 (3 empty) | 6 | 0 | 0 | 0 | 0.7 | 0 | — | Stop 1 **empty stage**: no `ingredients` test matched; stage 3 skipped; exit 0. `--list --no-deps` 5 + setup 1. |
| 2026-12-02 20:56 | local | 03a5c6c + runner (uncommitted) | default | stages 0, 1 (scratch spec) | 1 | 0 | 1 | 0 | 0.1 | 0 | — | Stop 1 **flaky**: scratch spec failing on attempt 0 and passing on retry, `--retries=1` passed through: counted flaky (JSON `status: "flaky"`, results `0:failed,1:passed`), exit 0. Spec deleted. |
| 2026-12-02 20:57 | local | f208387 | 1 (projects' own) | `npx playwright test --project=brewery-board tests/regression/tasks/task-board-d56.spec.ts` (the old way) | 221 | 0 | 0 | 0 | 18.7 | 0 | — | Stop 1 **G3**: `dependencies` still apply: setup (1), then all 218 `production` tests (#2–219), then the 2 board tests (#220–221); exit 0. `--list` 1169 before and after the config edit. |
| 2026-12-02 21:17 | local | c3e2c7f | 4 | all (stages 0–4) | 1,167 | 1 | 0 | 0 | 76.6 | 0 | 0 | Lead's **G2** after a fresh reseed (1 skipped). S73 known flake (phone drag). +8.3 % against 70.7: `production` started ~5½ min late in stage 1 (first test at step 227 of 552); stage minutes 25.2 / 19.0 / 23.3 / 8.9. Only `stage-4.json` and `summary.md` left: each stage's run cleared `test-results/`. Both fixed in the follow-up. |
| 2026-12-03 09:00 | local | c3e2c7f + follow-up (uncommitted) | 4 | stages 0–4, 13 small specs (3 `production` files, a few per other project) | 27 | 0 | 0 | 0 | 1.6 | 0 | — | Follow-up **lanes**: stage-1 lane a (`production`) workers 1 and lane b workers 3; both JSON `stats.startTime` 16:00:13 UTC (lane a 0.7 min, b 0.5). All 12 stage/lane/list files and `summary.md` left in `e2e-results/20261203-090008/`. Total 27 = `--list --no-deps` 26 + setup 1; exit 0. |
| 2026-12-03 09:02 | local | c3e2c7f + follow-up (uncommitted) | default (4) | same filter, no `--workers` | 26 | 1 | 0 | 0 | 1.4 | 0 | — | Follow-up **lane failure**: deliberate failure in `production` `d48-fix-cycle-7.spec.ts:32` (local edit, reverted, never committed). Lane b and stages 2–4 ran, 0 not run, exit 1. Lanes got workers 1 / 3 (config default 50 % of 8). |
| 2026-12-03 09:04 | local | c3e2c7f + follow-up (uncommitted) | default (4) | same filter, SIGINT to the run's process group ~12 s into stage 1 | 5 | 0 | 0 | 22 | 0.3 | 0 | — | Follow-up **Ctrl-C**: 24 Playwright processes mid-stage-1, none after (`pgrep -fl playwright`, MCP server excluded). Tests cut off count as not run (an earlier try, 09:03, showed them as skipped; fixed). Exit 1, "Interrupted". |
| 2026-12-03 10:12 | local | 2ddb31c + per-stage output (uncommitted) | 4 | stages 0–4, the same 13-file filter | 26 | 1 | 0 | 0 | 1.4 | 0 | — | **Per-stage `--output`**: deliberate failure in stage-1 `production` `d48-fix-cycle-7.spec.ts:32` (local edit, reverted, `git diff` empty). Its `trace.zip` and `error-context.md` (written 10:12:52) still in `e2e-results/20261203-101232/stage-1a/…` after stage 4 ended (10:13:58); every stage has its own `stage-<n>[<lane>]/`. Exit 1, 0 not run. |
| 2026-12-03 10:15 | local | 6330921 | 4 (lanes 1 + 3 in stage 1) | all stages, unfiltered (**G2 rerun**) | 1167 | 1 | 0 | 0 | 74.1 | 0 | — | After a fresh reseed. **+4.8 %** against 70.7, inside the 5 % target. Stages: 1 22.9 (lane a `production` 22.8, lane b 11.9), 2 18.8, 3 23.4, 4 8.9. `production` ran 3 min slower than in G2 (22.8 against 19.8) while sharing the machine with lane b. Failure: `timeoff` `manager.spec.ts:128` M5, `ECONNRESET` on `GET /api/notifications` (a dropped connection to the API, not an assertion). Every stage folder and JSON file was kept in `e2e-results/20261203-101527/`. |

---

## Implementation Details

### What Was Built

- **Stop 1:** `pnpm e2e` (`rockcut-ui/scripts/e2e.mjs`), the stage runner (spec §3.1); config comments
  pointing at its stage list; this Runs table.
- **Stop 1 follow-up:** stage 1 runs as two lanes at the same time (`production` alone with 1 worker;
  the rest with the run's workers minus 1, min 1); every stage and each stage-1 lane gets its own
  `--output=e2e-results/<ts>/stage-<n>[<lane>]/` (a runner `--output <dir>` becomes the parent:
  `<dir>/stage-<n>[<lane>]/`), so no stage's start clears another's traces and screenshots. The run's
  files go to `rockcut-ui/e2e-results/<ts>/` (gitignored), which Playwright never clears. Tests cut off
  by Ctrl-C count as not run.

### Files Created

| File | Purpose |
|------|---------|
| `rockcut-ui/scripts/e2e.mjs` | The stage runner |

### Files Modified

| File | Changes |
|------|---------|
| `rockcut-ui/package.json` | `"e2e": "node scripts/e2e.mjs"` |
| `rockcut-ui/playwright.config.ts` | Comments only: each project names its runner stage; the D37 comment moved to `board-replace` |
| `rockcut-ui/.gitignore` | `e2e-results/` (follow-up) |

---

## Testing

(Stub.)

---

## Deviations from Spec

- **Stop 1:** stage 0 (`setup`) runs unfiltered (it keeps only `--config`/`--tsconfig`): a file or grep
  filter would otherwise skip the token mint. This matches today, where Playwright runs a dependency in
  full whatever the filter.
- **Stop 1:** no `.gitignore` line added: `rockcut-ui/.gitignore` already ignores `test-results/`
  (checked with `git check-ignore`). Superseded by the follow-up.
- **Stop 1 follow-up:** results in `rockcut-ui/e2e-results/<ts>/`, not the spec's
  `test-results/e2e-<timestamp>/` (each Playwright run clears `test-results/`); `e2e-results/` added
  to `.gitignore`.

---

## Follow-Up Items

- [ ] `pwwatch.sh` (local, `~/.config/herdr/`) updated by the lead for the runner's markers (Stop 1, G7).

---

## Notes

(Stub.)
