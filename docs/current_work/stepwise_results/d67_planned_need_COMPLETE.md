# D67: Planned Need — Complete

**Spec:** `docs/current_work/specs/d67_planned_need_spec.md`
**Plan:** `docs/current_work/planning/d67_planned_need_plan.md`
**Completed:** in progress (Stop 0 done 2026-12-09)

**Fallback point:** tag `pre-d67-2026-12-09` → `c89ad642a9e186f25030638bb5e87a094c0a84b7`.
**DEV snapshot:** _(added before the first DEV deploy)_

---

## Summary

_Stub: written at close-out._

---

## Runs

Every gate run, full or partial, local and DEV: one row per `pnpm e2e` run, filled from its summary
(`rockcut-ui/e2e-results/<ts>/summary.md`). **Misses** = specs a later run failed that the fix loop's
`--changed` didn't select. **Notes:** what the run was for, every failure, and every flaky or possibly
non-deterministic test (what it depends on, and fixed or filed as 5911).

| When (Denver) | Where | SHA | Workers | Projects | Passed | Failed | Flaky | Not run | Min | Reruns | Misses | Notes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 2026-12-09 20:2x | local | `f297836` (uncommitted then) | 4, `--repeat-each=2` | `production` `--no-deps`: `d67-edit-batch.spec.ts` | 0 | 2 | 0 | 0 | 0.2 | 0 | — | Stop 0 (6285). 401 in `Made.cleanup`: the auth files were stale. `setup` run, then again. |
| 2026-12-09 20:2x | local | same | 4, `--repeat-each=2` | same | 0 | 2 | 0 | 0 | 0.2 | 0 | — | The spec's `getByLabel('Notes')` matched Tasting Notes too; `exact: true`. |
| 2026-12-09 20:2x | local | same | 4, `--repeat-each=4` | same | 4 | 0 | 0 | 0 | 0.2 | 0 | — | Four copies at once (D71 worker copies). |
| 2026-12-09 20:36 | local | `db267cf` | 4 | same | 1 | 0 | 0 | 0 | 0.2 | 0 | — | Stop 0 check, run 1. |
| 2026-12-09 20:36 | local | `db267cf` | 4 | same | 1 | 0 | 0 | 0 | 0.1 | 0 | — | Stop 0 check, run 2. |
| 2026-12-09 20:36 | local | `db267cf` | ExUnit | full `mix test` | 3,328 | 0 | 0 | 0 (1 excluded, `:workbook`) | 3.6 | 0 | — | Stop 0. D71: 3,320; +8 new (3 + 2 + 3). Ecto printed its out-of-order notice for `20261106120001` (a migration test re-runs it after the new `20261209120001`); no failure. |

---

## Schedule read timings (Stop 0 sets the Stop 4 budget)

`ReadTiming` (`2fe8ae6`): per request one `:info` line and a `Server-Timing` header, on in dev and DEV
(`:schedule_timing`, `SCHEDULE_TIMING=1|0`), off in prod and test. Parts: `load` (the whole
`Schedule.load/3`, its queries grouped and named by part: `in_range`, `going`, `p_numbers`, `batches`,
`cips`, `tanks`, `phases`, `step_types`, `parts`, `marks`, `signoffs`, `statuses`, `flags`, `sanitize`,
`next_number`, `brewers`), `db` (all queries), `json` (building the map), `encode` (Jason).

Local numbers were taken **in-process** (the controller's calls, no HTTP; scratchpad script) on the local
dev DB as the lead left it (14 batches, 182 steps), not after a reseed. First = today − 7 … + 35; changed
= today + 28 … + 70. 5 runs each; the worst of "first" is the cold first call. ms.

| Where | Case | Part | Median | Worst | SHA |
|---|---|---|---|---|---|
| local | first | total | 7.4 | 38.4 | `2fe8ae6` |
| local | first | load | 6.3 | 34.2 | `2fe8ae6` |
| local | first | db (35 queries) | 3.2 | 3.8 | `2fe8ae6` |
| local | first | `batches` part (14 queries) | 3.3 | 14.4 | `2fe8ae6` |
| local | first | `tanks` part | 1.5 | 6.2 | `2fe8ae6` |
| local | first | `Flags.compute` | 0.1 | 2.9 | `2fe8ae6` |
| local | first | json | 0.3 | 1.5 | `2fe8ae6` |
| local | first | encode (139 KB) | 0.9 | 2.8 | `2fe8ae6` |
| local | changed | total | 6.9 | 7.4 | `2fe8ae6` |
| local | changed | load | 6.6 | 6.9 | `2fe8ae6` |
| local | changed | db (35 queries) | 3.3 | 3.6 | `2fe8ae6` |
| local | changed | `batches` part | 3.4 | 3.9 | `2fe8ae6` |
| local | changed | `Flags.compute` | 0.1 | 0.1 | `2fe8ae6` |
| local | changed | json | 0.1 | 0.1 | `2fe8ae6` |
| local | changed | encode (38 KB) | 0.3 | 0.4 | `2fe8ae6` |
| DEV | first | total | | | _(lead)_ |
| DEV | changed | total | | | _(lead)_ |

**Before / after:** no change to the read: nothing dominates locally (35 queries a request whatever the
range, none per batch or per step; `Flags.compute` 0.1 ms). The only change is the timing itself.

**The D71 case was the task board, not the Gantt.** D71's 6.5–7 s "changed-range fetch" was the board's
tasks GET (S138, All departments; D71 COMPLETE "DEV's changed-range board fetch"). The same timing is on
`GET /api/boards/:dept/tasks` and `/api/boards/all/tasks` (`board_read` lines). Local, in-process, 3 runs:

| Where | Case | Part | Median | Worst | SHA |
|---|---|---|---|---|---|
| local | Brewery board, this week | load (20 queries) | 14.5 | 54.7 | `2fe8ae6` |
| local | Brewery board, next week | load (19 queries) | 13.1 | 13.3 | `2fe8ae6` |
| local | All departments, this week | load (49 queries) | 60.0 | 62.8 | `2fe8ae6` |
| local | All departments, next week | load (42 queries) | 58.4 | 58.6 | `2fe8ae6` |
| DEV | board reads | | | | _(lead)_ |

---

## Reseed stages (task 6710)

`Synthetic.setup/1` in nine stages, each its own transaction, logged as `Synthetic setup stage <name>: <n> ms`
(`ffbb9cf`). Measured on **copies** of the local dev DB (a DB after many runs: 9,288 sessions, 56k
`task_events`, 30k `audit_log`, 17k `idea_events`, 108 `[TEST-TEMP]` throwaway people), in-process. Run 1
cleans the leftovers; run 2 is a setup straight after. Argon2 hashing (before the stages) not included. ms.

| Stage | Run 1, no indexes | Run 2, no indexes | Run 1, with the indexes | Run 2, with the indexes |
|---|---|---|---|---|
| cleanup (`[TEST-TEMP]` rows, Daily items) | 90 | 21 | 90 | 33 |
| temp_people (throwaway people) | **1,023** | 0 | **21** | 1 |
| people (personas, devices) | 8 | 5 | 8 | 6 |
| access (staff codes, device tokens, board settings) | 2 | 0 | 1 | 1 |
| scenario_people (clears `[SEED]`; shifts, time off, messages, beer board) | 18 | 13 | 18 | 13 |
| scenario_boards | 36 | 29 | 36 | 29 |
| scenario_production | 144 | 117 | 143 | 118 |
| scenario_inventory | 30 | 18 | 29 | 18 |
| scenario_recipes (and the welcome notifications) | 62 | 45 | 61 | 43 |
| **whole setup** | **1,474** | 275 | **467** | 289 |

The cost was SQLite checking every table that references `users` for each deleted person; six of them had
no index on the column and grow every run. Migration `20261209120001_d67_user_reference_indexes` indexes
`task_events.actor_id`, `task_events.device_id`, `audit_log.target_id`, `idea_events.actor_id`,
`beer_board_events.actor_id` and `beer_board_events.device_id`. DEV: _(lead's numbers after the deploy)_.

---

## Stop 0

- **6285** (`f297836`): the old Edit Batch shows a planned batch's P- or X-number, or a split part's label,
  read-only where the number was; the number is needed once a batch is brewed. `Batch.changeset`: a part
  never needs one; any other batch not planned gets "A brewed batch needs a batch number." (422). Batch JSON
  carries `split_parent_id`. ExUnit `batch_edit_number_test.exs` (3); Playwright `d67-edit-batch.spec.ts`.
- **Read timing** (`2fe8ae6`): above. `ReadTiming`, `ReadTimingReply`; `Schedule.read/3` names its parts
  (same queries, same transaction, `Signoffs.list/0` read before the flags instead of inside the map). ExUnit
  `read_timing_test.exs` (2).
- **Reseed** (`ffbb9cf`, task 6710): above. ExUnit `d67_setup_stages_test.exs` (3): the stage order, setup
  twice gives the same rows, an injected failure in `scenario_boards` leaves the earlier stages and a rerun
  finishes. `RUNNING.md` "Reseeding: the setup stages".
- **`impact.ts`** (`db267cf`): `recipes-on-batches`, `batches-in-recipes`, `planned-need-reads-stock`,
  `stock-shows-planned-need` (source D67), path-based on `PRODUCTION_CODE`, `INGREDIENTS_CODE`,
  `RECIPES_CODE` (the areas' lists, now shared).

---

## Implementation Details

_Stub: filled per stop._

---

## Testing

_Stub._

---

## Deviations from Spec

- Stop 0 item 3 adds a migration (six indexes) besides the stages: the stages alone keep each transaction
  short, but most of the time was one statement.

---

## Follow-Up Items

_Stub._

---

## Notes

_Stub._
