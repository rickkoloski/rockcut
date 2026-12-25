# D69: Fermentation — Complete (in progress)

**Spec:** `docs/current_work/specs/d69_fermentation_spec.md`
**Plan:** `docs/current_work/planning/d69_fermentation_plan.md`
**Branch:** `d69-fermentation` (from `develop`)
**Fallback point:** local tag `pre-d69-2026-12-24` on `ed939fc3` (the plan commit).
**Completed:** —

---

## Summary

In progress. Stop 0 (the D72 carry-ins) is done: gap 13 ("Draft Draft 1 made") and option B (the "(plan …)"
figure on every checked boil hop). Stop 1 (data and the Gantt link) is done locally, waiting for the lead's full
local Playwright run: step behaviors, line ↔ step links, fermentation checks with stock, routes and events.

---

## Runs

Every gate run, full or partial, local and DEV: one row per run. **Misses** = specs a later run failed that the
fix loop's `--changed` didn't select. **Notes:** what the run was for, every failure, and every flaky or possibly
non-deterministic test.

| When (Denver) | Where | SHA | Workers | Projects | Passed | Failed | Flaky | Not run | Min | Reruns | Misses | Notes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 2026-12-24 22:19 | local | work tree = `6df2c031` | 4 | `production`, `d72-lines` + `d72-carry-ins` (`--no-deps`) | 17 | 0 | 0 | 0 | 1.0 | 0 | — | Stop 0 run 1: the two changed specs (15 before + the gap 13 and option B tests). |
| 2026-12-24 22:20 | local | the same | 4 | the same | 17 | 0 | 0 | 0 | 1.0 | 0 | — | Stop 0 run 2. |
| 2026-12-24 22:2x | ExUnit | the same | — | `mix test` (all) | 3,920 | 0 | 0 | 0 (1 excluded) | 4.5 | 0 | — | Same count as D72's last (3,920): one existing test extended, none added. `mix compile --warnings-as-errors` clean. vitest 872 / 872 (90 files; 868 + 4); `pnpm typecheck` clean; lint 0 errors (692 warnings, unchanged). |
| 2026-12-24 22:28 | local (lead) | `8cbbd5ff` | 4 | `pnpm e2e --changed` (full suite: `src/lib/brewDay.ts` is SHARED; a stray empty `rockcut_api_dev.db` at the repo root, no entry, was the second reason; deleted and ignored in `1fb924a8`) | 1,351 | 1 | 0 | 0 (3 skipped) | 59.9 | 0 | 0 | Results `rockcut-ui/e2e-results/20261224-222815/`. The 1: `ingredients/d63-fix-1:70` 360 px Back after deleting (batch), the known 4-worker flake (D72 Runs, 2026-12-22 21:33; task 5911). No D69 code in that page. |
| 2026-12-24 23:30 | local (lead) | the same | default | `ingredients` (`--no-deps`): `d63-fix-1.spec.ts:70` alone (5 pages × 2 widths) | 10 | 0 | 0 | 0 | 0.3 | 0 | 0 | All passed. Stop 0's local check is green. |
| 2026-12-24 23:5x | ExUnit | work tree = `9b0116b4` + the move preview | — | production, planning, fermentation, authz_parity, web controllers, `device_route_matrix_test` | 2,620 | 0 | 0 | 0 | 2.0 | 0 | — | Stop 1: the touched suites before the commits. |
| 2026-12-25 00:01 | local | work tree = `985f6a50` | 4 | `production` (`--no-deps`): `lists.spec.ts` | 4 | 0 | 0 | 0 | 0.2 | 0 | — | Stop 1 run 1: the changed spec (3 + the D69 has_result lock case). |
| 2026-12-25 00:01 | local | the same | 4 | the same | 4 | 0 | 0 | 0 | 0.1 | 0 | — | Stop 1 run 2. |
| 2026-12-25 00:01 | ExUnit | the same | — | `mix test` (all) | 3,952 | 2 | 0 | 0 (1 excluded) | 4.7 | 0 | — | 3,954 = 3,920 + 34 (Stop 1's new and changed tests). The 2: `authz_boundary_test` (a `&1.kind ==` in `fermentation/checks.ex`, fixed in `7f612bf4`; rerun green), and `d72_added_at_test` "HH:MM is the turn's day…", **clock-dependent**: it fails 00:00–00:10 Denver (10 minutes ago as HH:MM is read as today, in the future); the run reached it at 00:05. Not D69 code; rerun after 00:10 below. `mix compile --warnings-as-errors` clean (test and dev). vitest 874 / 874 (91 files; 872 + 2); `pnpm typecheck` clean; lint 0 errors (692 warnings, unchanged). |
| 2026-12-25 00:10 | ExUnit | `7f612bf4` | — | `authz_boundary_test` + `d72_added_at_test` | 22 | 0 | 0 | 0 | 0.1 | 1 | — | The two above, green (00:08 still failed the clock test, as expected inside the window). Full count with both: 3,954 / 3,954. |
| 2026-12-25 00:13 | ExUnit | work tree = `b9f9a0a9` + lead decisions 1.1 | — | the touched suites (production, planning, fermentation, authz_parity, authz_boundary, web controllers, device matrix) | 2,626 | 0 | 0 | 0 | 1.9 | 0 | — | Lead decisions 1.1 (`prompts/d69_lead_decisions_1_1.md`). |
| 2026-12-25 00:16 | ExUnit | the same | — | `mix test` (all) | 3,958 | 0 | 0 | 0 (1 excluded) | 4.6 | 0 | — | 3,954 + 4 (decisions 2 and 3). `mix compile --warnings-as-errors` clean; vitest 874 / 874; `pnpm typecheck` clean; lint 0 errors (692 warnings). |
| 2026-12-25 00:22 | local (lead) | `e25f04c9` (Stop 1 + lead decisions 1_1), reseeded | 4 | **full** Playwright (`pnpm e2e`) | 1,353 | 0 | 0 | 0 (3 skipped) | 54.2 | 0 | 0 | Results `rockcut-ui/e2e-results/20261225-002233/`. Stop 1's local check is green. |

---

## Carry-ins (Stop 0)

| Item | Cause | What changed | Tests | Commit |
|---|---|---|---|---|
| D72 gap 13 (minor): after Yes on the bittering prompt the line read "Draft Draft 1 made · Open" | `BitteringPrompt.tsx` put "Draft " in front of the draft's label, and a draft's label is already its name ("Draft 1"). Decision 25's "Draft v1.3" can't be shown: a draft has no number until it's published, and minor or major is chosen then (`Recipes.publish/4`) | The line names the draft by its own label: **"Draft 1 made · Open"** (matches the Turn log's "made Draft 1"). A renamed draft gets "Draft" in front ("Draft Citra short made"); one published since reads "Draft published as v1.3". `bittering_drafts` on the turn screen carries the version's `status` (`BitteringAnswers.drafts/1`); the words are `bitteringMadeText` in `turn/turnText.ts` | vitest `turnText.test` "bitteringMadeText" (3); ExUnit `d72_carry_ins_test` "Yes twice at once…" (label "Draft n", status "draft", after a reload); Playwright `d72-carry-ins` "D72 gap 13…" (Yes, then a reload) | `d5b45401` |
| Option B: a checked boil hop showed "(plan …)" only once the boil had a start time | `hopDetail` (`turn/lineText.ts`) showed the plan only in the full form (with `minutes_actual`) | A checked Boil, Kettle or First Wort hop with no boil times yet: **"Boil · 60 min · 21 IBU (plan 16.8)"** on the recipe's minutes; with times, the full form unchanged. The API already sent `planned_ibu` before the boil starts (`TurnCalc.hop_ibus/4`, the recipe's minutes): **no API change**. Whirlpool and hop stand lines are unchanged ("Whirlpool · 20 min · planned 1 lb · 17.8 IBU") | vitest `lineText.test` "D69 Stop 0 (option B)…"; Playwright `d72-lines` "option B…" (checked before the boil, then the boil a minute back and a reload) | `6df2c031` |

`tests/COVERAGE.md`: a new D69 section with both rows. `tests/impact.ts`: no new coupling (`pages/batches/turn/**`
already selects `d72-carry-ins` and `d72-lines`; `production/**` selects the production specs). The test helper
`regression/production/need.ts` takes an optional `bittering` on a brew-day hop line.

---

## Stop 1: data and the Gantt link

Commits: `fcad0ffe` (step behaviors), `c2fd98dd` (the draw moves to `Production.Draw`), `2bfb881b` (links,
tables, need), `9b0116b4` (checks, routes, events), `985f6a50` (the Gantt prompt), and the tests/docs commit
below. Migrations (the lead ran all four on the dev DB, 2026-12-24):
`20261225100001_d69_step_type_behaviors`, `20261225100002_d69_fermentation_links`,
`20261225100003_d69_batch_events`, `20261225100004_d69_fermentation_checks` (also adds
`inventory_movements.fermentation_check_id`).

### Step behaviors (spec §6.4, §12, L3, L14)

- New behaviors `addition`, `gravity_check`, `fg_check` and `plug_dump`, **all built in** (lead accepted). The
  migration matches by lower-case name on not-retired `plain` types: PDH, FDH, Dry hop, Addition, Amylo and
  Fining → `addition`; Gravity check → `gravity_check` with `has_result` off; Plug dump → `plug_dump`; FG check
  added (`fg_check`, Pass / Fail, on the task list) after Gravity check (a plain "FG check" would be taken over).
  It logs every name it doesn't find. `down` puts them back (FG check is deleted only if nothing uses it).
- `StepType.plain_like?/1` (plain and the four) replaces every test of `plain`. **Call sites changed:** API
  `steps.ex` `name/1`, `pre_brew_kind?/1` and `retest_allowed?/1`; `production.ex` `pre_brew!` (~1029);
  `batch_changes.ex` (~777); `flags.ex` `failed_tests` (a step type that no longer has a result stops counting).
  UI `lib/gantt.ts` `preBrewKind`, `EntryDialogs.tsx` `notBeforeBrew`, `Gantt/BatchChangeDialogs.tsx`.
  **Kept as `plain`:** `production.ex` ~236 (a new step type's default behavior).
- The `has_result` lock: the changeset refuses a change on Gravity check / FG check with a sentence ("Gravity
  check takes a reading, not Pass / Fail; that can't be changed."); `ListsPage` shows the box disabled with
  "Takes a reading" / "Takes a reading and Pass / Fail" and doesn't send it.
- Gravity check loses Pass / Fail (an old Fail no longer flags; `change_result` is `:result_not_here`); FG check
  uses D56 Pass / Fail and retest.

### Line ↔ step link (spec §5.1, L4–L7)

- `fermentation_links` (batch, recipe day, kind `dry_hop` / `other`, step; unique per batch, day and kind).
  `Fermentation.Lines` sums a batch's later lines per day, kind and item over its counted turns (the planned
  turns until Brew day is checked off, then the turns brewed), × a part's share; a parent with parts has none.
- `Fermentation.Links.sync!/1` **fills gaps only** (L4: the addition step due on first brew day + day; with
  several, the name that matches the kind, then the first by time). It runs in `Undo.track/4` (so after every
  schedule write, splits included, per part), in Undo's restore, after `BatchCopy.write/3` (the batch's recipe)
  and in `BrewDay.sync_tasks!`, and once in the synthetic seed. Moving never re-links; a deleted step's links go
  (the foreign key).
- Need (`NeedInput` 3 more queries, `Need`): a linked line is on its step's due day, else first brew day + day; it
  counts until checked (reason `"checked"`; the old "used" date rule, L5, is gone); after Brew day only the
  brewed turns count. Entries carry `recipe_day`, `ferm_kind` and `step_id`.
- Gantt (`flows.tsx`, used by `StepDialog` and the board): checking off an addition step with open lines asks
  **Check all N as planned** / **Check off the step only** (`FermLinesPrompt`: each line with its lots and
  locations, Source needed, a not-ready warning; Check all is disabled when a line has no planned amount).
  "Open the Fermentation screen" is a `TODO(D69 Stop 2)`. The move prompt and the snackbar say "FDH's 3 hops move
  to day 9" (`lines_moving` in the move preview).

### Additions and stock (spec §5.2–5.3)

- `Production.Draw`: the D66 lot draw out of `BrewDay`, no behavior change (BrewDay keeps `first_lot` and
  `continued_lot` and wraps the rest). D66 / D72 draw ExUnit (21 files): **304 passed before and after**.
- `Fermentation.Checks`: `check/3` (one line or a group, amounts, lots, one Added at, `client_id` for a repeat,
  one `BEGIN IMMEDIATE` transaction; Source needed never blocks); `correct/3` and `uncheck/3` per line
  (`lock_version`, 409 `stale_ferm_check`; refused once packaged or counted since); the step checks itself off
  when its last line is checked (`Steps.complete` today, `move_only`) and re-opens when one is un-checked (L7);
  `step_lines!/2` for the Gantt's Check all, inside `Steps.complete/4` (`lines: "all"`;
  `Fermentation.check_step/3`).
- `batch_events` with `TurnSentences`: "Checked FDH: Citra T90 Pellet 6 lb (CT-24-01 3 + CT-24-02 3), …",
  "Changed Citra T90 Pellet: 6 → 6.5 lb …", "Un-checked …"; the batch page's Log reads them (`BatchLog.timeline/1`,
  `source: "batch"`).
- Routes: `GET /api/production/batches/:id/fermentation/lines`, `POST …/fermentation/checks`,
  `PATCH` / `DELETE /api/production/fermentation_checks/:id`.

### Permissions (spec §11)

- `Authz` `:fermentation` (`:read`, `:check`, `:correct`, `:uncheck`): Brewery members of any role; owners above.
  `Authz.Device`: the Brewery-home device, every write through `StaffCodeActing` (422 without a code). Parity
  `authz_parity/fermentation_test` (13); 4 rows in `device_route_matrix_test`.

### Tests and records

- ExUnit added: `d69_step_behaviors_test` (8), `migrations/d69_step_types_test` (3), `fermentation/d69_checks_test`
  (8), `authz_parity/fermentation_test` (13), `fermentation_controller_test` (1); `need_test` (L5's test → D69's,
  plus links and brewed turns), `need_input_test` query ceilings +2. vitest `lib/fermentation.test.ts` (2).
  Playwright `production/lists` "D69: Gravity check and FG check show Takes a result locked…".
- `tests/impact.ts`: `fermentation-links-and-checks` (`fermentation.ex`, `fermentation/**`,
  `fermentation_controller.ex` → `production`, `brewery-board` and `ingredients/d67-planned-need`). For a change in
  `fermentation/links.ex` alone the selector gives: that entry, then `production-steps-are-board-tasks`,
  `d58-shares-the-brewery-board`, `brewery-solo-with-brewery-board` and `production-solo-with-production`:
  projects `brewery-board`, `brewery-solo`, `d58`, `production` and `production-solo`, plus spec
  `ingredients/d67-planned-need` (not the full suite).
- `tests/COVERAGE.md`: the Stop 1 rows; the **GAPs** (the links on screen, the Gantt prompt and the move line in
  Playwright) wait for Stop 2's screen and spec.

---

## Deviations from Spec

- Gap 13's wording: "Draft 1 made · Open", not decision 25's "Draft v1.3 made · Open" (see Carry-ins). For the lead.
- Stop 1: one `batch_events` row per group check (its lines in the payload), not one per line; correct and
  un-check are one row each. **Kept** (lead decisions 1.1 #1).
- Stop 1: un-checking an addition step on the Gantt leaves its line checks as they are (the stock stays drawn);
  only un-checking a line re-opens the step. **Kept** (lead decisions 1.1 #2), and the Gantt's un-check and the
  Undo of a check-off say so: "FDH's 3 checked lines stay checked; un-check them from the batch."
  (`Checks.stay_checked/1`; `TODO(D69 Stop 2)`: "…on the Fermentation screen"). Checking the step off again with
  every line checked asks nothing.
- Stop 1: the brief's `ingredient_movements` is the existing `inventory_movements` table.

---

## Follow-Up Items

- [ ] D69 Stop 0 carry-in still open: Matt's Samsung tablet check (alarm sound, vibration, wake lock) on DEV during
  D69's gate.
- [ ] `d72_added_at_test` "HH:MM is the turn's day…" fails 00:00–00:10 Denver (clock-dependent, D72's test): pin
  its times off midnight. Found in D69 Stop 1's full run.
- [ ] Stop 2: Playwright for the links on screen, the Gantt's lines prompt and the move line (COVERAGE GAPs).

---

## Notes

- Stop 1: a step's own check-off from its last line uses `move_only` (a step done early or late moves alone).
  Lead decisions 1.1 #3 (Matt: what was done is always saved): it runs in its own transaction **after** the lines
  are saved, so a refusal (the order rules) leaves the lines checked, the stock drawn and the event written; the
  step stays open and the reply's `held` carries `{step_id, name, message}` (the refusal's own sentence,
  `ProductionErrors.sentence/1`) for Stop 2's "Checked. FDH stays open: <sentence>".
- Stop 2 onwards: to come.
