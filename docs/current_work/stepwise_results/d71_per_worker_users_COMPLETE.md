# D71: Per-worker test users — Complete

**Spec:** `specs/d71_per_worker_test_users_spec.md` · **Plan:** `planning/d71_per_worker_test_users_plan.md`
**Branch:** `d71-per-worker-users`, from `develop` @ `ee41456`
**Completed:** in progress (Stop 1 done 2026-12-06)

**Fallback point (#6722 §5):** tag `pre-d71-2026-12-06` → `ee4145697ce8eb414787ec2b5e186f5a77c0e669`.
DEV snapshot `vs_Z7YonnZYMlkiX85GDbK` (2026-12-06, 5-day retention); a fresh one is taken right before
the first D71 DEV deploy and recorded here.

---

## Summary

Stub: filled at close-out.

---

## Runs

Every gate run, full or partial, local and DEV: one row per run, filled from its summary
(`rockcut-ui/e2e-results/<ts>/summary.md` for `pnpm e2e`). **Misses** = a test a fix loop's selection
didn't run that a later run failed. **Notes:** what the run was for, every failure, and every flaky or
possibly non-deterministic test (what it depends on, and fixed or filed as 5911).

| When (Denver) | Where | SHA | Workers | Projects | Passed | Failed | Flaky | Not run | Min | Reruns | Misses | Notes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 2026-12-06 12:37 | local | `245f461` + Stop 1 (committed as `945d703`, `d06f4ed`) | ExUnit (max_cases 16) | `mix test` (full ExUnit, not Playwright) | 3,317 | 0 | 0 | 0 (1 excluded, `:workbook`) | 3.5 | 0 | — | Stop 1. D70 ended at 3,310; +7 in `d71_worker_copies_test.exs`. Seed tests alone (`test/rockcut_api/seeds/`): 92 passed. `mix compile --warnings-as-errors` clean. |

---

## Stop 1: the copies in the seed (spec 3.1)

- `seeds/synthetic.ex`: `worker_copies/0` builds the 12 copies from `@personas` (`@worker_copy_of`
  `brewer1`, `brewer2`, `breweryMgr` × W1–W4): key `<key>W<n>`, email `<local>.w<n>@rockcut-test.com`,
  name `<name> W<n>`, the original's memberships, default flags with `schedulable: false`; each map also
  carries `original` and `worker` for Stop 2's TypeScript mirror. `personas/0` = `base_personas/0` (the
  named ones) ++ the copies, so `setup/1`, `reset_board_settings/0`, `status/0` and `mint_tokens/0`
  cover them without changes. `worker_copy?/1`.
- **Scenario builders:** one loop walks every persona, the `seed.welcome` notification; it now skips the
  copies. Everything else is keyed to named personas. `sync_staff_codes/1` clears every persona's code
  (copies included) before restoring `SYNTHETIC_STAFF_CODES`, so copies have none.
- `test/support/persona_fixtures.ex`: `personas(:all)` uses `base_personas/0`, so the D31 parity suite's
  people are unchanged; copies only by key.
- **Staff codes (for Stop 2):** no brewery-board device spec (`regression/brewery/`, `regression/tasks/`)
  acts with brewer1's, brewer2's or breweryMgr's own code. They make `[TEST-TEMP]` people with codes
  (`staffWithCode` in `production/device.ts` and `task-board-tablets.spec.ts`; `createTempPerson` +
  `apiAs('breweryMgr')` in `task-board-multi-assignee.spec.ts` S222). breweryMgr only *sets* those codes
  through the API, which a copy (a Brewery manager) can do too. Copies get no codes.

**Checks pending (lead):** U1 (`mix rockcut.synthetic.setup` + status locally), U3 (owner's View Schedule
and Scheduler show no copy).

---

## Implementation Details

### Files Created

| File | Purpose |
|------|---------|
| `rockcut_api/test/rockcut_api/seeds/d71_worker_copies_test.exs` | Stop 1 ExUnit |

### Files Modified

| File | Changes |
|------|---------|
| `rockcut_api/lib/rockcut_api/seeds/synthetic.ex` | Stop 1 copies |
| `rockcut_api/test/support/persona_fixtures.ex` | `:all` = named personas only |
| `rockcut_api/test/rockcut_api/seeds/synthetic_test.exs` | counts 20 → 32 |

---

## Testing

Stub: per stop, in Runs.

---

## People lists and counts fixed (spec 3.2, Stop 2)

Stub.

---

## Deviations from Spec

- None so far.

---

## Follow-Up Items

Stub.

---

## Notes

Stub.
