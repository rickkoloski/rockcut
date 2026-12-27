# DNN: Feature Name — Complete

**Spec:** `dNN_feature_name_spec.md`
**Completed:** YYYY-MM-DD

---

## Summary

[One paragraph summary of what was implemented]

---

## Runs

Every gate run, full or partial, local and DEV: one row per `pnpm e2e` run, filled from its summary
(`rockcut-ui/e2e-results/<ts>/summary.md`). **Misses** = specs a later run failed that the fix loop's
`--changed` didn't select. **Notes:** what the run was for, every failure, and every flaky or possibly
non-deterministic test (what it depends on, and fixed or filed as 5911).

| When (Denver) | Where | SHA | Workers | Projects | Passed | Failed | Flaky | Not run | Min | Reruns | Misses | Notes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| YYYY-MM-DD HH:MM | local / DEV | `abc1234` | 4 | all stages / the `--changed` selection | | | | | | 0 | 0 | |

---

## Implementation Details

### What Was Built

- [Component/feature 1]
- [Component/feature 2]

### Files Created

| File | Purpose |
|------|---------|
| `path/to/new/file.ext` | [What it does] |

### Files Modified

| File | Changes |
|------|---------|
| `path/to/existing/file.ext` | [What changed] |

---

## Testing

### Tests Run
- [x] Unit tests: [result]
- [x] Integration tests: [result]
- [x] Manual testing: [result]

### Test Coverage
[Any notes on coverage]

---

## Deviations from Spec

[Any differences from the original specification and why]

- None

OR

- [Deviation 1]: [Reason]

---

## Follow-Up Items

[Any future work identified during implementation]

- None

OR

- [ ] [Follow-up item 1]

---

## Notes

[Any additional context for future reference]
