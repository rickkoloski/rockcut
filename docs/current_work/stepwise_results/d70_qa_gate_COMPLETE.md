# D70: QA gate, Phase 1 — Complete

**Spec:** `specs/d70_qa_gate_phase1_spec.md`
**Plan:** `planning/d70_qa_gate_phase1_plan.md`
**Completed:** (in progress: Stop 1 done 2026-12-02)

---

## Summary

(Stub: filled at the end of D70.)

---

## Runs

Every gate run, full or partial, local and DEV (spec §3.11). Filled from the runner's summary
(`rockcut-ui/test-results/e2e-<ts>/summary.md`). **Misses** = a test a fix loop's selection didn't
run that a later run failed (spec §3.12; from Stop 2 on).

| When (Denver) | Where | SHA | Workers | Projects | Passed | Failed | Flaky | Not run | Min | Reruns | Misses | Notes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 2026-12-02 20:53 | local | 03a5c6c + runner (uncommitted) | default | all stages, filter that matched nothing | 1 | 0 | 0 | 0 | 0.1 | 0 | — | Stop 1, accidental: zsh passed the file list as one argument. Stages 1–4 shown as skipped, exit 0. |
| 2026-12-02 20:53 | local | 03a5c6c + runner (uncommitted) | default | stages 0–4, one or two small specs per project (not `board-replace`) | 21 | 1 | 0 | 0 | 1.2 | 0 | — | Stop 1 **G1**: deliberate failure in `production` `d48-fix-cycle-7.spec.ts:32` (local edit, reverted, never committed). Stages 2–4 ran; exit 1. Total 22 = `--list --no-deps` 21 + setup 1. |
| 2026-12-02 20:55 | local | 03a5c6c + runner (uncommitted) | default | stages 0, 1, 2, 4 (3 empty) | 6 | 0 | 0 | 0 | 0.7 | 0 | — | Stop 1 **empty stage**: no `ingredients` test matched; stage 3 skipped; exit 0. `--list --no-deps` 5 + setup 1. |
| 2026-12-02 20:56 | local | 03a5c6c + runner (uncommitted) | default | stages 0, 1 (scratch spec) | 1 | 0 | 1 | 0 | 0.1 | 0 | — | Stop 1 **flaky**: scratch spec failing on attempt 0 and passing on retry, `--retries=1` passed through: counted flaky (JSON `status: "flaky"`, results `0:failed,1:passed`), exit 0. Spec deleted. |
| 2026-12-02 20:57 | local | f208387 | 1 (projects' own) | `npx playwright test --project=brewery-board tests/regression/tasks/task-board-d56.spec.ts` (the old way) | 221 | 0 | 0 | 0 | 18.7 | 0 | — | Stop 1 **G3**: `dependencies` still apply: setup (1), then all 218 `production` tests (#2–219), then the 2 board tests (#220–221); exit 0. `--list` 1169 before and after the config edit. |

---

## Implementation Details

### What Was Built

- **Stop 1:** `pnpm e2e` (`rockcut-ui/scripts/e2e.mjs`), the stage runner (spec §3.1); config comments
  pointing at its stage list; this Runs table.

### Files Created

| File | Purpose |
|------|---------|
| `rockcut-ui/scripts/e2e.mjs` | The stage runner |

### Files Modified

| File | Changes |
|------|---------|
| `rockcut-ui/package.json` | `"e2e": "node scripts/e2e.mjs"` |
| `rockcut-ui/playwright.config.ts` | Comments only: each project names its runner stage; the D37 comment moved to `board-replace` |

---

## Testing

(Stub.)

---

## Deviations from Spec

- **Stop 1:** stage 0 (`setup`) runs unfiltered (it keeps only `--config`/`--tsconfig`): a file or grep
  filter would otherwise skip the token mint. This matches today, where Playwright runs a dependency in
  full whatever the filter.
- **Stop 1:** no `.gitignore` line added: `rockcut-ui/.gitignore` already ignores `test-results/`
  (checked with `git check-ignore`).

---

## Follow-Up Items

- [ ] `pwwatch.sh` (local, `~/.config/herdr/`) updated by the lead for the runner's markers (Stop 1, G7).

---

## Notes

(Stub.)
