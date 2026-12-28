# D72: Brew turn screen redesign — Complete

**Fallback point:** tag `pre-d72-2026-12-22` → `b2c3edca` (before any D72 code).
**Spec:** `d72_turn_screen_spec.md`
**Branch:** `d72-turn-screen` (from `develop`)
**Completed:** 2026-12-24. Stops 0–5 built 2026-12-22; gate and fix Stops 6a–7b through 2026-12-24; DEV Playwright and the DEV QA recheck passed on `5c787033`; merged to `develop` (Matt: close out, 2026-12-24)

---

## Summary

Stop 0 fixed D66's DEV QA carry-ins: tasks 7092 and 7093 (must-fix, block the release) and 7094–7101, plus the
Gantt's numbering sentence and "Show Brew Log" clipped at 1366 px. Every turn event's sentence now comes from one
writer (`Production.TurnSentences`).

Stop 1 built the shell of the redesigned turn screen: the turn page split into `pages/batches/turn/`, the layout by
width (`useLayout`; phone < 600, desktop ≥ `DESKTOP_MIN` = 1300), three headers with timer placeholders, the targets
table (wide and sideways, open or closed per person for the session), the stages (Turn log, Mash, Lauter with the
kettle fill, Boil, Post Boil, Notes, Later) with chips, summaries and open rules, the Turn log, the 12 s live refresh
with its edit guard, and "also here".

Stop 2 built the lines: one shared line row (`components/LineRow.tsx`) in three forms (desktop row, tablet row with
the lot under the name, phone card), the ⋮ menu in place of the inline buttons, the lot link to the lot picker,
"+ Add addition" per stage, changes before Start, Added at on a check and in Correct (`brew_turn_checks.added_at`),
boil hop IBU by the actual minutes, the two-row tablet header (decision 37), and "Brewing: Ana on <device>".

Stop 3 built the timers and the alarm: the step timer and NEXT in all three headers (over time in amber, "No step
running", "NEXT · —"; SINCE START gone), the lines' countdowns, the alarm (a Web Audio tone every 2 s, vibration, a
banner with Dismiss, once per event per tab, "Tap to turn on alarms"), the wake lock, and the bell (`users.turn_alarm`,
saved through PATCH `/api/me`; the brewhouse device's own setting needs no staff code). Two Stop 2 carry-ins also
landed: Join writes a turn event, and Add line gets a Salt section (Lauter's "+ Add addition" adds a kettle-fill salt).
The planned pitch and Edit come in Stops 4 and 5.

Stop 4 built the planned pitch source and the flow. A batch names one brink or yeast lot to pitch from
(`batches.planned_yeast_brink_id` / `planned_yeast_lot_id`). It is picked in one picker on the batch page, Edit
Batch, the Gantt batch dialog and the Post Boil line (the brewhouse device needs a staff code there). It gives the one
pitch weight (`Ledger.pitch_for_planned/2`) on the targets, Post Boil, the batch page, the Brew Log and the Pitch
form's prefill. Link a source keeps the pitcher and adds "linked by". **Check off now** after the day's last turn runs
the Gantt's own check-off through one hook (`hooks/useCheckOff.ts`). Not now leaves "Brew day not checked off · Check
off" on the header and the batch page. Starting a turn clears a No brew record approval's marks. Carry-ins: removing
a brew-day salt, and the NEXT box's fixed width.

Stop 5 finished the screen. A finished turn has no timers: its header says "Brewed 07:02–11:52", with **Edit** (pressed
while on) and **Turn 2 →** (**Batch page** on the last turn). Its stages open collapsed, read-only, each tagged with what
it is missing ("1 reading not recorded", "2 lines not checked off"). Edit turns on the ⋮ menus, "+ Add addition" and
the readings for this screen only; the live refresh runs while it is on; the brewhouse device asks a staff code for each
correction. Carry-ins: Undo start puts back the No brew record marks its Start cleared (lead decision 3), and the Gantt
batch dialog's planned source keeps its height while loading (lead decision 4; `d47-qa-fixes` M1 passes unchanged).
The `?w=1` readout is gone. The synthetic seed plans sources on the [SEED] batches (YB2, the SL-1 lot, none) and heals
Added at; `cleanup_temp/0` covers D72's rows. `tests/impact.ts` and `COVERAGE.md` are up to date.

---

## Runs

Every gate run, full or partial, local and DEV: one row per run. **Misses** = specs a later run failed that the
fix loop's `--changed` didn't select. **Notes:** what the run was for, every failure, and every flaky or possibly
non-deterministic test.

| When (Denver) | Where | SHA | Workers | Projects | Passed | Failed | Flaky | Not run | Min | Reruns | Misses | Notes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 2026-12-22 00:3x | ExUnit | `1fe40ee5` | — | full `mix test` | 3,814 | 0 | 0 | 0 (1 excluded, `:workbook`) | 4.2 | 0 | — | D66's last count 3,757; 57 more. |
| 2026-12-22 00:3x | vitest | `1fe40ee5` | — | `vitest run` | 735 | 0 | 0 | 0 | 0.1 | 0 | — | `eventText`'s sentence cases moved to ExUnit (`d72_turn_sentences_test.exs`). |
| 2026-12-22 00:47 | local | `1fe40ee5`…`6c4256f6` | 4 | `production`: `d72-carry-ins`, `d48-fix-cycle-1` (`--no-deps`) | 0 | 11 | 0 | 0 | 0.5 | 0 | 0 | Every test 401: stale persona sign-ins; `--project=setup` re-minted them (as in D66). |
| 2026-12-22 00:48 | local | `6c4256f6` | 4 | the same | 9 | 2 | 0 | 0 | 0.4 | 0 | 0 | 7096: my spec's lot used `pouch` (lots take `brick` or `case`). 1366 px: a real miss: the Turns table still scrolled (1292 vs 1076 px), the turn's recipe pick 570 px wide (MUI's select doesn't wrap); fixed in `0e02174b`. |
| 2026-12-22 00:49, 00:50 | local | `0e02174b` + spec work tree | 4 | the same, twice | 10 + 10 | 1 + 1 | 0 | 0 | 0.4 + 0.4 | 0 | 0 | 7096 both times: the spec expected the 900 cells it sent, but the API works out a no-source pitch's cells from its weight. The L13 check (the cells are the same after linking) passed. Spec fixed in `3073994d`. |
| 2026-12-22 00:51 | local | `3073994d` | 4 | `d72-carry-ins` + `d48-fix-cycle-1`, run 1 | 11 | 0 | 0 | 0 | 0.4 | 0 | 0 | |
| 2026-12-22 00:51 | local | `3073994d` | 4 | the same, run 2 | 11 | 0 | 0 | 0 | 0.4 | 0 | 0 | |
| 2026-12-22 00:52, 00:53 | local | `3073994d` | 4 | `d66-own-recipe` + `d66-batch-page` (they use the turn's recipe pick and the Turns table), twice | 9 + 9 | 0 | 0 | 0 | 0.4 + 0.4 | 0 | 0 | |
| 2026-12-22 00:54 | local (lead) | `b578e575` | 4 | all stages | 1,284 | 4 | 0 | 0 | 51.7 | 0 | 1 | Results `rockcut-ui/e2e-results/20261222-005430/`. Mine: recipes `brew-log.spec.ts:54` expected a version's Brew Log pitch row as a weight; it is "Selection needed" now (7093, lead decision 1). The runner labelled it "known flake: DEV load" on a local run (fixed: a 'DEV load' entry only matches on a DEV run). The miss: my Stop 0 runs named their spec files directly and never ran `--changed`, which picks brew-log.spec.ts (`pitch-weight`, `batch-page-and-brew-log`). The other 3 (gantt P49–P51 and P46 "change late" after midnight; d48-fix-cycle-6 Z1 `batch_number_taken`): the lead is rerunning them after a reseed. |
| 2026-12-22 01:48, 01:49 | local | work tree on `b578e575` | 4 | `recipes`: `brew-log.spec.ts` (`--no-deps`), twice | 4 + 4 | 0 | 0 | 0 | 0.4 + 0.4 | 0 | 0 | The pitch row expects "Selection needed". |
| 2026-12-22 01:47 | local | `b578e575` (after a reseed) | 4 | `production`: `gantt.spec.ts`, `d48-fix-cycle-6.spec.ts` (lead) | 12 | 0 | 0 | 0 | 0.4 | 1 | 0 | The full run's other 3 failures: P49–P51 and P46 were the seed read after midnight ("change late"; 5911's date rollover); Z1 was a one-off `batch_number_taken` collision with a leftover `[TEST-TEMP]` batch. All green on a fresh seed; not D72 code. |
| 2026-12-22 07:42 | local | `ee2b4472` | 4 | `production` (`--no-deps`): `d66-brew-turn`, `d66-readings`, `d66-yeast`, `d66-brew-entry`, `d66-batch-page`, `d66-unsaved`, `d72-carry-ins`, run 1 | 39 | 0 | 0 | 0 | 1.8 | 0 | 0 | Stop 1 A: the pure split, before any redesign. `--project=setup` re-minted the sign-ins first. |
| 2026-12-22 07:43 | local | `ee2b4472` | 4 | the same, run 2 | 39 | 0 | 0 | 0 | 1.8 | 0 | 0 | |
| 2026-12-22 08:0x (approx.) | local | work tree on `ef0c9897` | 4 | the same | — | 7+ | 0 | 0 | ~2 | 0 | 0 | The first redesign run. Expected: lines and readings now sit in closed stages (d66-brew-turn 139, 212, 248, 277, 297, 335, 367; d66-readings 257, 286). Added `tests/regression/production/turn.ts` (`openTurnStages`) after each turn `goto` in the D66 specs and d72-carry-ins. |
| 2026-12-22 08:1x (approx.) | local | work tree on `ef0c9897` | 4 | the same | 34 | 5 | 0 | 0 | 2.6 | 0 | 0 | A real bug: the edit guard also held back the screen's own writes while a field had focus (the sugar offer, a reading's "by", the pitch link dialog's choice didn't show). Fixed: only the background refetch is held; `setQueryData` and asked-for re-reads always apply. 7092's check: the Turn log's "Changed …" names hop B (new, correct); the check now reads the line rows. d66-readings 262 (phone): see the next row. |
| 2026-12-22 08:1x (approx.) | local | work tree on `ef0c9897` | 4 | the same | 38 | 1 | 0 | 0 | 2.6 | 0 | 0 | d66-readings 262 (phone): after the reload, OG (a Post Boil reading) makes Post Boil Now and Mash closes, so `reading-mash_in-now` wasn't there; the spec opens the stages after the reload. Also fixed `useSessionState` (functional updates; read again when the key changes). Alone: 1 passed. |
| 2026-12-22 08:1x (approx.) | local | work tree | 4 | `d72-shell` (first runs) | 7, then 7 | 1, then 1 | 0 | 0 | 0.5 | 0 | 0 | Phone: the batch link runs past 360 px inside the "…" title (the check now reads the title's box and the link's start). Tablet: the title wrapped, so the header wasn't one row; the title and recipe line now end in "…" and the timers are narrower at tablet width. |
| 2026-12-22 08:1x | local | work tree | 4 | `d72-shell` | 8 | 0 | 0 | 0 | 0.5 | 0 | 0 | Screenshots at three sizes (below). |
| 2026-12-22 08:21 | local | `41e79637` | 4 | `production` (`--no-deps`): the 7 D66/D72 turn specs above + `d72-shell`, run 1 | 47 | 0 | 0 | 0 | 2.5 | 0 | 0 | Stop 1 gate run. |
| 2026-12-22 08:23 | local | `41e79637` | 4 | the same, run 2 | 47 | 0 | 0 | 0 | 2.5 | 0 | 0 | |
| 2026-12-22 08:2x | ExUnit | work tree on `41e79637` | — | full `mix test` | 3,818 | 1 | 0 | 0 (1 excluded) | 4.2 | 0 | — | `AuthzBoundaryTest`: `TurnPresence`'s `kind/1` reads `kind: "device"`, a label, not an access decision; marked `# authz-boundary: data invariant`. |
| 2026-12-22 08:3x | ExUnit | work tree on `41e79637` | — | full `mix test` | 3,818 | 1 | 0 | 0 (1 excluded) | 4.2 | 0 | — | `D72TurnPresenceTest` "the turn GET": earlier tests' reads of "turn 1 of batch N" were still in the table (batch ids come back after a sandbox rollback). The test clears the table first. |
| 2026-12-22 08:4x | ExUnit | work tree = `f646b11f` | — | full `mix test` | 3,819 | 0 | 0 | 0 (1 excluded) | 4.2 | 0 | — | 3,814 + 5 (`d72_turn_presence_test.exs`). |
| 2026-12-22 08:4x | vitest | `41e79637` | — | `vitest run` | 769 | 0 | 0 | 0 | 0.1 | 0 | — | 735 + 34: `useLayout` 3, `stages` 20, `Stage` 5, `useLiveRefresh` 6. |
| 2026-12-22 10:0x | ExUnit | work tree on `7894a10c` | — | `test/rockcut_api/production` + `test/rockcut_api_web/controllers` | 1,784 | 0 | 0 | 0 | 1.3 | 0 | — | Stop 2 API (`d72_added_at_test.exs`, 15). |
| 2026-12-22 10:1x | local | work tree on `ccaf3a29` | 4 | `production` (`--no-deps`): `d72-shell` | 9 | 0 | 0 | 0 | 0.5 | 0 | 0 | The tablet describe at 800 × 1154 and 1154 × 800 (two header rows). |
| 2026-12-22 10:1x | local | work tree on `ccaf3a29` | 4 | `production`: `d66-brew-turn`, `d66-readings`, `d66-yeast`, `d66-brew-entry`, `d66-batch-page`, `d66-unsaved`, `d72-carry-ins` | 39 | 0 | 0 | 0 | 2.1 | 0 | 0 | The D66 specs through the ⋮ menu (`lineAction` in `turn.ts`), the amount and lot in their own cells, "Brewing: … on Brewhouse tablet". |
| 2026-12-22 10:2x | local | work tree on `ccaf3a29` | 4 | `production`: `d72-lines` (first run) | 3 | 2 | 0 | 0 | 0.4 | 0 | 0 | Both the spec's: Added at 8 minutes back was before the turn's start (the L4 refusal, correct; Start can't be backdated, so the hop now goes at the first whole minute after Start); "on Brewhouse tablet" expected on a turn brewer1 started from a phone (no device holds it; the D66 device test covers the device). |
| 2026-12-22 10:2x | local | work tree on `ccaf3a29` | 4 | `production`: `d72-lines` | 5 | 0 | 0 | 0 | 0.3 | 0 | 0 | The screenshots showed a real bug: a recipe's grist line (no `use`) sat in Boil. `BrewDay.group/1` now puts grist in Mash (`1f90ae03`). |
| 2026-12-22 10:2x | ExUnit | work tree on `ccaf3a29` | — | production + controllers | 1,785 | 0 | 0 | 0 | 1.3 | 0 | — | + `d72_grist_group_test.exs`. |
| 2026-12-22 10:2x | vitest | work tree on `ccaf3a29` | — | `vitest run` | 782 | 0 | 0 | 0 | 0.1 | 0 | — | 769 + 13: `LineRow` 7, `lineText` 6. |
| 2026-12-22 10:25 | local | `6220b265` | 4 | `production` (`--no-deps`): every `d66-*` and `d72-*` spec (14 files), run 1 | 65 | 2 | 0 | 0 | 3.2 | 0 | 0 | Not counted: my `mix compile --force` (333 files) ran during it, and the dev server reloads on the next request. `d66-batch-dialog:105` (the stale error never showed) and `d66-batch-form:32` (the not-found heading never showed): neither touches the turn screen; both passed alone twice right after (6 + 6). |
| 2026-12-22 10:29 | local | `6220b265` | 4 | the same, run 2 | 67 | 0 | 0 | 0 | 3.3 | 0 | 0 | Stop 2 gate run. |
| 2026-12-22 10:33 | local | `6220b265` | 4 | the same, run 3 | 67 | 0 | 0 | 0 | 3.5 | 0 | 0 | Stop 2 gate run. |
| 2026-12-22 10:4x | ExUnit | `6220b265` | — | full `mix test` | 3,835 | 0 | 0 | 0 (1 excluded) | 4.2 | 0 | — | 3,819 + 16 (`d72_added_at_test.exs` 15, `d72_grist_group_test.exs` 1). |
| 2026-12-22 11:0x | vitest | `999514c9` | — | `vitest run` | 823 | 0 | 0 | 0 | 0.1 | 0 | — | 782 + 41: `timers` 22, `useAlarm` 7, `turnTimers` 10, `stages` 2. `lineText`'s Lauter preset now Salt. |
| 2026-12-22 11:09 | local | `864ff67a` | 4 | `production` (`--no-deps`): `d72-timers` (first run) | 2 | 3 | 0 | 0 | 0.4 | 0 | 0 | Pages stuck on "Loading" or caught mid-reload: Vite re-optimized the new MUI icon imports on the first load and reloaded the open pages. Not the code: the next run was green. |
| 2026-12-22 11:11 | local | `864ff67a` | 4 | `d72-timers` | 5 | 0 | 0 | 0 | 0.4 | 0 | 0 | |
| 2026-12-22 11:09 | ExUnit | `864ff67a` | — | full `mix test` (alongside the Playwright runs) | 3,848 | 1 | 0 | 0 (1 excluded) | 6.3 | 0 | — | One failure. My `tail` cut its name and `mix test --failed` (1 passed) overwrote the manifest, so I can't name it. Run again: next row. |
| 2026-12-22 11:13 | local | `864ff67a` | 4 | every `d66-*` and `d72-*` spec (15 files) | 69 | 3 | 0 | 0 | 5.5 | 0 | 0 | Not counted: full `mix test` ran alongside it (one test took 1.7 min). `d66-brew-turn:254` (`turn-line-null-menu` never came), `d66-yeast:160` and `:194` ("Not found" / still "Not started" after Start). All green in the next two quiet runs. |
| 2026-12-22 11:1x | ExUnit | `864ff67a` | — | full `mix test`, seed 208332 | 3,849 | 0 | 0 | 0 (1 excluded) | 6.5 | 0 | — | 3,835 + 14: `d72_add_salt_test` 4, `d72_turn_alarm_test` (controller) 5, the migration test 1, `d72_added_at_test` Join 1 + clock 2, the route-matrix device tests 1 (net). |
| 2026-12-22 11:22 | local | `864ff67a` | 4 | every `d66-*` and `d72-*` spec (15 files), run 1 | 72 | 0 | 0 | 0 | 4.3 | 0 | 0 | Stop 3 gate run. |
| 2026-12-22 11:26 | local | `864ff67a` | 4 | the same, run 2 | 72 | 0 | 0 | 0 | 4.5 | 0 | 0 | Stop 3 gate run. |
| 2026-12-22 12:2x | ExUnit | work tree on `5a36751d` | — | `test/rockcut_api/production` + `test/rockcut_api_web/controllers` | 1,815 | 0 | 0 | 0 | 1.4 | 0 | — | Stop 4 API (`d72_flow_test.exs` 5, `d72_carry_ins_test.exs` linked by 3, `d72_pitch_weight_test.exs`, `d72_add_salt_test.exs` remove 3). |
| 2026-12-22 12:35 | vitest | work tree on `5a36751d` | — | `vitest run` | 823 | 0 | 0 | 0 | 0.1 | 0 | — | No new vitest files; the UI is covered by `d72-pitch-flow`. |
| 2026-12-22 12:4x | ExUnit | `2d5eeeee` | — | full `mix test`, alone | 3,868 | 0 | 0 | 0 (1 excluded) | 4.4 | 0 | — | 3,849 + 19. |
| 2026-12-22 13:1x | local | work tree on `1511a4fd` | 4 | `production` (`--no-deps`): `d72-pitch-flow` (first run, after the lead ran the migrations) | 8 | 2 | 0 | 0 | 2.0 | 0 | 0 | Both the spec's: the phone draws the targets table only while open (the helper now presses the header's Targets button); the No brew record test's clean-up (next rows). |
| 2026-12-22 13:2x | local | work tree on `1511a4fd` | 4 | `d72-pitch-flow`, three runs | 9 + 9 + 9 | 1 + 1 + 1 | 0 | 0 | 0.6 each | 0 | 0 | The test passed; its clean-up didn't: it un-checked Brew day while turn 1 was started, so Undo start left the batch "brewing" and the delete was refused (`not_planned`). Undo start only sets Planned when its own start numbered the batch, and a No brew record batch got its number at the approval. The clean-up now undoes starts first and then un-checks (ExUnit covers that order). LEAD note below. |
| 2026-12-22 13:3x | local | `50478bf3` | 4 | `d72-pitch-flow`, twice | 10 + 10 | 0 | 0 | 0 | 0.6 + 0.6 | 0 | 0 | |
| 2026-12-22 13:4x | local | `50478bf3` | 4 | `production` (`--no-deps`): every `d66-*` and `d72-*` spec, plus the Gantt check-off specs (`steps`, `batches`, `d49-undo-retry`, `d50-brewhouse-device`, `pre-brew`), run 1 | 130 | 0 | 0 | 0 | 7.0 | 0 | 0 | Stop 4 gate run. |
| 2026-12-22 13:5x | local | `50478bf3` | 4 | the same, run 2 | 130 | 0 | 0 | 0 | 7.4 | 0 | 0 | Stop 4 gate run. |
| 2026-12-22 14:0x | local | `50478bf3` | 4 | `brewery-board`: `tasks/task-board-linked` (the board's check-off), twice | 17 + 17 | 0 | 0 | 0 | 0.8 + 0.7 | 0 | 0 | |
| 2026-12-22 14:0x | local | `50478bf3` and work trees | 4 | `recipes`: `carry-ins` + `brew-log`, six runs | 9 each | 1 each | 0 | 0 | 0.9 each | 0 | 0 | A real miss in my UI: test c's "Est. slurry lb" heading wasn't over its values (6 px off; 32 px with a wrapper). The tooltip's span sat inside the padded header cell. The tooltip now wraps the header cell itself (`HeaderCell`'s `tip`), and the column is 110 px. |
| 2026-12-22 14:2x | local | work tree = `3236a173` | 4 | `recipes`: `carry-ins` + `brew-log`, twice | 10 + 10 | 0 | 0 | 0 | 0.9 + 0.8 | 0 | 0 | |
| 2026-12-22 14:2x | local | work tree = `3236a173` | 4 | `production`: `d72-timers` (with the new NEXT box test at 1440 and 1300 px) + `d72-pitch-flow`, twice | 16 + 16 | 0 | 0 | 0 | 0.9 + 0.9 | 0 | 0 | |
| 2026-12-22 14:3x | ExUnit | `3236a173` | — | full `mix test`, alone | 3,869 | 0 | 0 | 0 (1 excluded) | 4.3 | 0 | — | 3,849 + 20 (the bricks detail case is the 20th; the fallback case replaced Stop 0's). |
| 2026-12-22 14:3x | vitest | `3236a173` | — | `vitest run` | 823 | 0 | 0 | 0 | 0.1 | 0 | — | |
| 2026-12-22 13:28 | local (lead) | `a28d6a44` | 4 | all stages | 1,317 | 2 | 0 | 0 (3 skipped) | 56.4 | 1 | 0 | Results `rockcut-ui/e2e-results/20261222-132852/`. `d48-fix-cycle-4:29` (X2, "known flake: timing") passed twice on the rerun. `d47-qa-fixes:32` (M1) is a real D72 regression: the Gantt batch dialog's new "Planned pitch source" field shows "…" (one line) and then the source and its detail (two lines), so everything below it, the step dates included, moves down 22 px when it loads (a probe measured the FDH date at y 789, then 811). The test's second click lands on the old spot and types nothing. It passed in Stop 0's full run with the same dates. Lead decision 4. |
| 2026-12-22 14:25 | local (lead) | `a28d6a44` | 2 | `production`: `d47-qa-fixes:32` + `d48-fix-cycle-4:29`, `--repeat-each=2` | 2 (d48) | 2 (d47) | 0 | 0 | 0.3 | — | — | The d47 failure is the same every time. A probe (the spec measured the date field again before its second click, not committed) passed twice. |
| 2026-12-22 14:2x | local | work tree on `8305205d` | 4 | `production`: `d72-pitch-flow` "the Gantt batch dialog…" (new) + `d47-qa-fixes` M1 | 2 | 0 | 0 | 0 | 0.1 | 0 | 0 | Lead decision 4: M1 passes unchanged. |
| 2026-12-22 14:3x | ExUnit | `cf1fa0a5`…`294e9e7d` | — | files touched: `d72_flow_test`, every file naming Undo start (157), `d72_added_at_test` | 6 + 157 + 20 | 0 | 0 | 0 | — | 0 | — | |
| 2026-12-22 14:5x | local | work tree on `9ba9b6d0` | 4 | `production`: `d72-finished` (first run) | 3 | 1 | 0 | 0 | 0.3 | 0 | 0 | The spec's: it expected no tag on Boil, but Boil's own readings weren't recorded. Fixed in the spec. The screenshots showed Lauter "38 readings not recorded" (the kettle-fill grid's 28 cells); the tag now leaves the grid out (`54e46318`). |
| 2026-12-22 14:5x | local | work tree | 4 | `d72-finished` | 4 | 0 | 0 | 0 | 0.3 | 0 | 0 | |
| 2026-12-22 15:0x | ExUnit | `d3ba6818` | — | `seeds/` (104, D72 seeds included) | 104 | 0 | 0 | 0 | 0.9 | 0 | — | |
| 2026-12-22 15:0x | ExUnit | `9d08c382` | — | full `mix test`, alone | 3,876 | 0 | 0 | 0 (1 excluded) | 4.4 | 0 | — | 3,869 + 7 (Undo start's stuck path, three finished-turn corrections, three seed tests). |
| 2026-12-22 15:0x | vitest | `9d08c382` | — | `vitest run` | 824 | 0 | 0 | 0 | 0.1 | 0 | — | + the stage tag. |
| 2026-12-22 15:0x | local | `9d08c382` | 4 | `production`: `d72-finished`, twice | 4 + 4 | 0 | 0 | 0 | 0.3 + 0.3 | 0 | 0 | Before the reseed (LEAD). |
| 2026-12-22 15:0x | local | `9d08c382` | 4 | `production` (`--no-deps`): every `d66-*` and `d72-*` spec, `d47-qa-fixes`, and the Gantt check-off specs (`steps`, `batches`, `d49-undo-retry`, `d50-brewhouse-device`, `pre-brew`), run 1 | 148 | 0 | 0 | 0 | 7.5 | 0 | 0 | Stop 5 gate run, before the reseed. |
| 2026-12-22 15:1x | local | `9d08c382` | 4 | the same, run 2 | 148 | 0 | 0 | 0 | 8.0 | 0 | 0 | Stop 5 gate run, before the reseed. |
| 2026-12-22 15:24 | local | `2069cae3` | 4 | `production`: `d72-finished`, twice, on the fresh seed (the lead reseeded: `mix rockcut.synthetic.setup`) | 4 + 4 | 0 | 0 | 0 | 0.3 + 0.3 | 0 | 0 | |
| 2026-12-22 15:25 | local | `2069cae3` | 4 | `production` (`--no-deps`): every `d66-*` and `d72-*` spec, `d47-qa-fixes`, `steps`, `batches`, `d49-undo-retry`, `d50-brewhouse-device`, `pre-brew`, run 1, fresh seed | 148 | 0 | 0 | 0 | 7.4 | 0 | 0 | Stop 5 gate run after the reseed. |
| 2026-12-22 15:32 | local | `2069cae3` | 4 | the same, run 2, fresh seed | 148 | 0 | 0 | 0 | 7.8 | 0 | 0 | Stop 5 gate run after the reseed. |
| 2026-12-22 15:41 | local (lead) | `501a8bff` (fresh seed) | 4 | all stages | 1,324 | 0 | 0 | 0 (3 skipped) | 57.1 | 0 | 0 | Stop 5 full run. Results `rockcut-ui/e2e-results/20261222-154152/`. `d47-qa-fixes:32` (M1) passes: lead decision 4 holds. Local gate ready. |
| 2026-12-22 19:3x–19:4x | local | work trees (Stop 6a) | 4 | `production`: per-gap specs (`d72-shell`, `d66-readings`, `d72-pitch-flow`, `d66-brew-turn`, `d66-batch-page`, `d66-unsaved`), each with the fix reverted and then applied | — | — | 0 | 0 | — | 0 | 0 | Stop 6a fail-before / pass-after checks: each new or changed test failed with its fix reverted and passed with it (Local QA fixes). Gap 4's first runs listed the controls still under 48 px. MUI's menu item drops its minimum height in a `min-width: 600px` media query, and its grow animation scales the menu while it opens, so the measurement polls until the menu settles. |
| 2026-12-22 19:50 | ExUnit | `17a93f49` | — | full `mix test` | 3,880 | 0 | 0 | 0 (1 excluded) | 4.4 | 0 | — | 3,876 + 4: gap 10 (2), gap 13 parity (1), gap 8 (1); `d66_brew_day_test`'s Undo start expectation is now `undo_start_not_yours`. |
| 2026-12-22 19:5x | vitest | `17a93f49` | — | `vitest run` | 846 | 0 | 0 | 0 | 0.1 | 0 | — | 824 + 22: `targetsText` 5, `turnText` 3, `gravity` 3, `timers` 1, `stages` (net) 2, `pitchStrainDefault` 3, `livePins` 5. |
| 2026-12-22 19:55 | local | `17a93f49` | 4 | `production` (every `d66-*` and `d72-*` spec, `d47-qa-fixes`) + `recipes`, run 1 | 184 | 0 | 0 | 0 | 15.7 | 0 | 0 | Stop 6a gate run. Results `rockcut-ui/e2e-results/20261222-195504/`. `--changed a2e5bcb9...HEAD` selects every stage: `components/**` and `hooks/**` are SHARED, so it is the full suite, which the brief leaves to the lead. This set is the turn screen's specs plus `recipes` (the Brew Log and the readings). |
| 2026-12-22 20:11 | local | `17a93f49` | 4 | the same, run 2 | 184 | 0 | 0 | 0 | 15.9 | 0 | 0 | Stop 6a gate run. Results `rockcut-ui/e2e-results/20261222-201106/`. |
| 2026-12-22 20:28 | local (lead) | `8bb8b4aa` | 4 | all stages | 1,324 | 6 | 0 | 0 (3 skipped) | — | 0 | 0 | Results `rockcut-ui/e2e-results/20261222-202827/`. `brewery/task-board-multi-assignee` :149 and :204 (board-grid not visible in 20 s), `ingredients/d64-local-qa:323` (timeout; it failed in the D66 gate too), `ingredients/d63-fix-1:70` 360 px Back after deleting (batch, product, brand). Each passed alone. The lead's `--workers=4 --repeat-each=3` of d63-fix-1:70 failed 2 of 30, both 360 px. Lead note 1: next rows. |
| 2026-12-22 21:33–21:43 | local | `8bb8b4aa` and local reverts (put back after) | 4 | `ingredients` (`--no-deps`): `d63-fix-1.spec.ts:70`, `--repeat-each=5` (50 tests a run), six runs | 49, 39, 50, 47, 49, 44 | 1, 11, 0, 3, 1, 6 | 0 | 0 | 1.3–2.0 | 0 | 0 | Lead note 1: is gap 6 (`5a1cce4e`, `useUnsavedWarning`) the cause? **No.** With the change: 1 and 3 failed. With the hook as it was before `5a1cce4e`: 11 and 0. With all of `rockcut-ui/src` at Stop 5 (`a2e5bcb9`, before any Stop 6a change): 1 and 6. Every failure is the same two lines in every case: `:99` the `*-not-found` page not visible in 5 s, and `:102` `reads` has length 0 (the not-found page drawn with no new GET). Nearly all are at 360 px, on all five pages. The pages it opens (batch, product, ingredient, brand, category) don't load `useUnsavedWarning`; only the two recipe editors and the turn screen do, all lazy routes. The test is flaky at 4 workers on a repeat, from before Stop 6a. Nothing was changed for it. |
| 2026-12-22 21:43 | local | `8bb8b4aa` | 4 | `brewery-board` (`--no-deps`): `task-board-multi-assignee` :149 and :204, `--repeat-each=3`, twice | 6 + 6 | 0 | 0 | 0 | 0.3 + 0.3 | 0 | 0 | Lead note 1: not reproduced in 12. The gate's failure (board-grid not visible in 20 s) was a load timeout in the full `brewery-board` stage. No Stop 6a change touches the task boards (`TaskCard` imports `lib/brewDay.ts`, which only gained the pure `pitchStrainDefault`). Flaky under full-stage load, not a D72 regression. |
| 2026-12-22 22:57–23:18 | local | work trees (Stop 6b gap 9) | 3–4 | `production` (`--no-deps`): `d72-shell` gap 9 tests (new), in steps | 4 + 3 + 2 + 6 + 12 | 3 + 1 | 0 | 0 | — | 0 | 0 | Finding gap 9. A plain repro (brewer1 checks by API, the phone types) passed 4 of 4. With the boil running it failed 3 of 3, but that was the test's: Mash, open only as Now, closed when Now moved to Boil, so the grain line was hidden. Instrumented (`data-dbg`, removed): the query and the screen had the check on the first re-read. The device version (its own browser, a staff code) passed 6 of 6 after one ordering fix (a prompt on the device after its hop check blocked its next tap). "the stage that was Now stays open" failed with the fix reverted (Boil closed) and passed with it; then 12 of 12. |
| 2026-12-22 23:2x | local | work tree on `461628d1` | 1–2 | `production`: `d72-shell` tablet "every touch target…" | 2; 1 (reverted) | 2 (bell lookup, the spec's); 1 (reverted) | 0 | 0 | 0.2 | 0 | 0 | Gap 15: with `AlarmBanner` and `TurnHeader` reverted it failed with exactly QA's two (`turn-batch-link 540x23`, `turn-alarm-tap 69x44`). |
| 2026-12-22 23:3x | ExUnit | `ae4b0092`…`ae2fef29` | — | `production/`, `recipes/`, `rockcut_api_web/`, `planning/` | 2,097 | 0 | 0 | 0 (1 excluded) | — | 0 | — | After gaps 14, 16–19; each new test failed with its fix reverted (Local QA fixes). |
| 2026-12-22 23:3x | vitest | `461628d1` | — | `vitest run` | 851 | 0 | 0 | 0 | 0.1 | 0 | — | 846 + 5: `stages` `keptOnMove` 2, `d72Stop6b` 3. |
| 2026-12-22 23:38 | local | `ae2fef29` + `f45a2920` (the migration file present) | 4 | `production`: gap 9 tests, `--repeat-each=10` | 7 | 33 | 0 | 0 | 2.2 | 0 | 0 | **Not a result:** committing the migration made Phoenix's `CheckRepoStatus` answer every request with the pending-migration page (`<!DOCTYPE html>` in 33 failures). File moved out of the tree at 23:39; the rows the failed clean-ups left were removed by exact id (below). |
| 2026-12-22 23:41 | local | `ae2fef29` (migration file out of the tree) | 4 | `production`: gap 9 tests (4), `--repeat-each=10` | 40 | 0 | 0 | 0 | 7.5 | 0 | 0 | Gap 9's runs. Then a one-off clean-up by exact id (not committed): batches 33426–33429 (`[TEST-TEMP] D72 Shell live` / `now moves`, Brewing) un-checked, readings cleared, starts undone as breweryMgr, deleted; temp staff 7984, 7987, 8005–8007 (`[TEST-TEMP] D72 Shell live Ana …`) deactivated (two from my 23:08 run, whose `finally` stopped at a failed context close). |
| 2026-12-22 23:52 | local | work tree on `cd4b29f8` (migration run) | 1 | `production`: `d66-readings` phone "readings in one column…" | 1; 1 (screen reverted) | 1 (the spec's: 1.0577 is what the field already showed, so nothing was sent); 1 (reverted) | 0 | 0 | 0.2 | 0 | 0 | Gap 12: with `gravity.ts` reverted it logged "14.2 °P (1.058) → 15.0 °P (1.061)". |
| 2026-12-22 23:54 | ExUnit | `d6cb0caf` | — | `mix test` (all) | 3,886 | 0 | 0 | 0 (1 excluded) | 4.4 | 0 | — | After gap 12. vitest 851 / 851; `pnpm typecheck` clean; lint 0 errors (682 warnings, as before). |
| 2026-12-23 00:00 | local | `d6cb0caf` | 4 | `production` (`--no-deps`): every `d66-*` and `d72-*` spec and `d47-qa-fixes`, round 1 | 108 | 0 | 0 | 0 | 5.9 | 0 | 0 | |
| 2026-12-23 00:06 | local | `d6cb0caf` | 1 | `recipes` (`--no-deps`), round 1 | 79 | 0 | 0 | 0 | 9.9 | 0 | 0 | |
| 2026-12-23 00:16 | local | `d6cb0caf` | 4 | `production`: the same specs, round 2 | 108 | 0 | 0 | 0 | 5.9 | 0 | 0 | |
| 2026-12-23 00:22 | local | `d6cb0caf` | 1 | `recipes`, round 2 | 79 | 0 | 0 | 0 | 10.1 | 0 | 0 | Stop 6b's gate: both rounds green, no retries. |
| 2026-12-23 00:33 | local (lead) | `19f3790d` | 4 | all stages | 1,332 | 2 | 0 | 0 (3 skipped) | 54 | 0 | 0 | Stop 6b full run. Results `rockcut-ui/e2e-results/20261223-003301/`. The 2 failures are Gantt P49–P51 and P46: the after-midnight rollover (seeded 21:50, run after 00:00), already in task 5911. Next row. |
| 2026-12-23 ~01:28 | local (lead) | `19f3790d` (fresh seed) | — | `production`: the two Gantt specs again, after the reseed | 2 | 0 | 0 | 0 | — | 0 | 0 | Both passed: the rollover, not a regression. |
| 2026-12-23 07:5x–08:1x | local | work trees (Stop 6c) | 1 | `production` (`--no-deps`): `d72-lines` "gap 22", "gap 25"; `d72-shell` "app bar" (2), each with its fix reverted and then applied | 1 + 1 + 2 | 1 + 1 + 2 (reverted) | 0 | 0 | — | 0 | 0 | Fail-before / pass-after (Local QA fixes). Gap 22 reverted: field "2", not "2.5". Gap 25 reverted: no "Draws …" line. Gap 20 reverted: `BUTTON 40x40`, `device-signout 73x31` (QA's). |
| 2026-12-23 08:12 | local | `3b03508d` | 4 | `devices` + `ui/layout` (`pnpm e2e`) | 69 | 2 | 0 | 0 | 1.5 | 0 | 0 | Gap 20 is shared code: the shared-device header specs. `device_header` 412 and 1280 failed on its "one line" check (Sign out ≤ 36 px tall), which gap 20 makes 48 by design. The check now expects 48 (`8a96c581`); 3 / 3 passed. Results `rockcut-ui/e2e-results/20261223-081234/`. |
| 2026-12-23 08:14 | ExUnit | `8a96c581` | — | `mix test` (all) | 3,892 | 0 | 0 | 0 (1 excluded) | 4.4 | 0 | — | 3,886 + 6. vitest 857 / 857 (851 + 6); `pnpm typecheck` clean; lint 0 errors (682 warnings, as before). |
| 2026-12-23 08:19 | local | `8a96c581` | 4 | `production` (`--no-deps`): every `d66-*` and `d72-*` spec and `d47-qa-fixes`, round 1 | 112 | 0 | 0 | 0 | 6.2 | 0 | 0 | 108 + 4 new (gap 22, gap 25, the app bar × 2). |
| 2026-12-23 08:26 | local | `8a96c581` | 1 | `recipes` (`--no-deps`), round 1 | 79 | 0 | 0 | 0 | 10.0 | 0 | 0 | |
| 2026-12-23 08:36 | local | `8a96c581` | 4 | `production`: the same specs, round 2 | 112 | 0 | 0 | 0 | 6.2 | 0 | 0 | |
| 2026-12-23 08:42 | local | `8a96c581` | 1 | `recipes`, round 2 | 79 | 0 | 0 | 0 | 10.2 | 0 | 0 | Stop 6c's gate: both rounds green, no retries. |
| 2026-12-23 10:0x–10:1x | local | work trees (Stop 6d) | 1 | ExUnit `d72_stop6d_test` (6) and `production` (`--no-deps`) `d72-lines` "gap 28", "gap 31", each with its fix reverted and then applied | 6 + 2 | 6 + 2 (reverted) | 0 | 0 | — | 0 | 0 | Fail-before / pass-after (Local QA fixes). Gap 26 reverted: planned "16"; 29: IBU 31.6 / 30.0 against 25.8; 27: unit "lb"; 28: a blank Lot field; 31: the field back to the line's hop after a live refresh (a first version typed too fast to meet a refresh and passed on the old code; it now waits for one). |
| 2026-12-23 10:14 | ExUnit | `812dd1b0` | — | `mix test` (all) | 3,898 | 0 | 0 | 0 (1 excluded) | 8.2 | 0 | — | 3,892 + 6. Slower than usual: ran beside Playwright round 1. vitest 857 / 857; `pnpm typecheck` clean; lint 0 errors (682 warnings, as before; the gap 31 spec's 2 `first()` warnings removed in `812dd1b0`). |
| 2026-12-23 10:14 | local | `812dd1b0` | 4 | `production` (`--no-deps`): every `d66-*` and `d72-*` spec and `d47-qa-fixes`, round 1 | 114 | 0 | 0 | 0 | 7.7 | 0 | 0 | 112 + 2 new (gaps 28, 31). Ran beside the full ExUnit. |
| 2026-12-23 10:36 | local | `812dd1b0` | 4 | `production`: the same specs, round 2 | 114 | 0 | 0 | 0 | 6.3 | 0 | 0 | |
| 2026-12-23 10:42 | local | `812dd1b0` | 1 | `recipes` (`--no-deps`), round 1 | 79 | 0 | 0 | 0 | 10.0 | 0 | 0 | |
| 2026-12-23 10:52 | local | `812dd1b0` | 1 | `recipes`, round 2 | 79 | 0 | 0 | 0 | 10.1 | 0 | 0 | Stop 6d's gate: both rounds green, no retries. |
| 2026-12-23 13:0x–13:2x | ExUnit / local | work trees (Stop 6e) | — / 4 | ExUnit `d72_stop6e_test` gap 32 (2) with `with_drawn/2` reverted; `production` `d72-brew-log` "a turn part-way…" against the old `BrewLogPage.tsx` and `brewLogFill.ts` | 0 + 0 | 2 + 1 (reverted) | 0 | 0 | — | 0 | 0 | Fail-before / pass-after. Gap 32: open IBU 13.78 at the recipe's lot (below a turn at the drawn lot); % extract 81.5 %. The page: "8.5  •  8.5" for the new header. |
| 2026-12-23 13:1x | ExUnit | `f5288942` | — | `mix test` (all) | 3,905 | 0 | 0 | 0 (1 excluded) | 4.7 | 0 | — | 3,898 + 7 (`d72_stop6e_test`). vitest 860 / 860; `pnpm typecheck` clean; lint 0 errors (682 warnings; the new spec has none). |
| 2026-12-23 13:24–13:25 | local | `f5288942` + work tree | 4 | `production`: `d72-brew-log` alone, three times | 1 → 2 → 3 of 3 | 1, 1, 0 | 0 | 0 | 0.3 | 0 | 0 | The new spec's own bugs: the brand field's `max` 40 refuses 41 in the browser before the API (now checks `validity.rangeOverflow`; the API's sentence is ExUnit's); the summary prints the brand's decimal as stored ("10"), compared as a number. The first try stopped at the runner's self-check: `brew-log.spec.ts`'s three `KNOWN_FLAKES` lines had moved. |
| 2026-12-23 13:26 | local | `f5288942` + work tree | 4 (`recipes` 1) | every `d66-*` and `d72-*` spec, `d47-qa-fixes`, `recipes`, `brewery/brand-ranges`, round 1 | 205 | 4 | 0 | 0 | 16.7 | 0 | 0 | `production` 116 / 116 (114 + `d72-brew-log` 2), `chromium` 13 / 13, `recipes` 75 / 79. **The 4: `recipes/brew-log` :54, :152, :162, :211, all at `printsOnePage`'s "no cell overflows":** the hops' Lot / AA (26 %) and Hop (23 %) cells clip at the 6 px floor ("[SEED] Sample Columbus T90 Pellet · 15.0% AA" 35 px over, "[SEED] Sample Columbus T90 Pellet" 16 px over). Matt's widths; for the lead (Stop 6e, "Open for the lead"). |
| 2026-12-23 13:44 | local | the same | 4 (`recipes` 1) | the same specs, round 2 | 205 | 4 | 0 | 0 | 16.9 | 0 | 0 | The same 4, the same assertion; everything else green twice, no retries, no flakes. |
| 2026-12-23 14:4x–15:0x | ExUnit / local | work trees (lead decisions 1) | — / 4 | ExUnit `d72_stop6e_test` "lead decisions 1…" (2), `recipes_api_test` (2) before the change; `production` `d66-batch-page`, `d72-brew-log` and `recipes/brew-log` against the API of `6e3329fb`; `d72-brew-log` "the longest real-style lot…" against the same | 6 + 0 | 4 + 6 + 1 | 0 | 0 | — | 0 | 0 | Fail-before / pass-after: `short_form/1` undefined, "Citra T90 Pellet", "[TEST] Sample Magnum T90 Pellet · 13.0%"; the page "… · 12.0% AA". With the form and AA fixed, before the seed change `recipes/brew-log` still failed 4 on the Lot / AA cells (the seed's lot numbers, 12–26 px over at 6 px): asked the lead. |
| 2026-12-23 14:59 | ExUnit | `8bbe13bb` work tree | — | `mix test` (all) | 3,906 | 1 | 0 | 0 (1 excluded) | 4.6 | 0 | — | `seeds/synthetic_test` "[SEED] recipes…" expected "[SEED] Sample " in the hop lots: changed to the short numbers, then 59 / 59. vitest 860 / 860; `pnpm typecheck` clean; lint 0 errors (692 warnings, the same as `80cd0976`: none in the files changed here). |
| 2026-12-23 15:00 | local | `7a81e168`, reseeded by the lead | 4 (`recipes` 1) | every `d66-*` and `d72-*` spec, `recipes`, round 1 | 187 | 0 | 0 | 0 | 16.2 | 0 | 0 | `production` 107, `recipes` 79. Annotations: `hop-font-min` 6 px on each printed sheet; `long-lot-font` 7 px (cell 103 px). |
| 2026-12-23 15:16 | local | the same | 4 (`recipes` 1) | the same specs, round 2 | 187 | 0 | 0 | 0 | 16.3 | 0 | 0 | Both rounds green, no retries, no flakes. |
| 2026-12-23 16:4x–16:5x | ExUnit / local | work trees (Stop 6f) | — / 4 | before the fixes: `d72_stop6e_test` "Stop 6f gap 34…" (2) and `d72_flow_test` "Stop 6f gap 37…" (3); `d72-pitch-flow` gap 37's two tests against the new API with the old screen | 1 + 6 / 1 | 5 / 2 | 0 | 0 | — | 0 | 0 | Each failed as expected: open SRM 3.27 (finished 6.95); the whole screen differed at Finish in `targets.srm`, two hops' `planned_ibu` and three reading rows' gravity targets (10.8 → 10.1 °P, 12.3 → 11.5 °P); no `undo_start_refused`, the API's 200; UNDO START still in the menu. The gap 35 pin passed before (as Matt's call says). |
| 2026-12-23 16:5x | local | work tree on `9bf25d5f` | 4 | `production`: `d72-pitch-flow` | 15 | 0 | 0 | 0 | 0.9 | 0 | 0 | With the gap 37 tests and the clean-up's new order (Mark not done, then Undo start). |
| 2026-12-23 16:5x | ExUnit | work tree = `9ad2572a` | — | `mix test` (all) | 3,913 | 0 | 0 | 0 (1 excluded) | 4.7 | 0 | — | 3,907 + 6 (`d72_stop6e_test` 3, `d72_flow_test` 3). vitest 860 / 860; `pnpm typecheck` clean; lint 0 errors (692 warnings; the new tests add none). |
| 2026-12-23 17:00 | local | `9ad2572a` | 4 (`recipes` 1) | every `d66-*` and `d72-*` spec, `d47-qa-fixes`, `recipes`, round 1 | 199 | 0 | 0 | 0 | 17.0 | 0 | 0 | `production` 119, `recipes` 79. Results `rockcut-ui/e2e-results/20261223-170017/`. |
| 2026-12-23 17:17 | local | the same | 4 (`recipes` 1) | the same specs, round 2 | 199 | 0 | 0 | 0 | 17.0 | 0 | 0 | Both rounds green, no retries, no flakes. Results `rockcut-ui/e2e-results/20261223-171727/`. |
| 2026-12-23 19:0x | ExUnit | work trees (Stop 6g) | — | before the fixes: `d72_stop6e_test` "Stop 6g gap 38…" (with and without its need assert), `d72_flow_test` "Stop 6g gap 39…" | 0 | 1 + 1 + 1 | 0 | 0 | — | 0 | — | Each failed as expected: the need 32,427.1 with and without the G-2 draw while open; the targets rows' Pitch weight moved at Finish; the started batch's task still "No tank · [TEST] Flow brand P1 · Brew day". |
| 2026-12-23 19:1x | ExUnit | work tree = `976a03f1` | — | `mix test` (all) | 3,915 | 0 | 0 | 0 (1 excluded) | 4.5 | 0 | — | 3,913 + 2. vitest 860 / 860; `pnpm typecheck` clean; lint 0 errors (692 warnings, unchanged; no UI change). |
| 2026-12-23 19:21 | local | `976a03f1` | 4 (`recipes` 1) | every `d66-*` and `d72-*` spec, `d47-qa-fixes`, `recipes`, `task-board-linked`, round 1 | 228 | 0 | 0 | 0 | 17.4 | 0 | 0 | `production` 120, `chromium` 12, `brewery-board` 17, `recipes` 79. Results `rockcut-ui/e2e-results/20261223-192141/`. |
| 2026-12-23 19:39 | local | the same | 4 (`recipes` 1) | the same specs, round 2 | 228 | 0 | 0 | 0 | 17.8 | 0 | 0 | Both rounds green, no retries, no flakes. Results `rockcut-ui/e2e-results/20261223-193912/`. |
| 2026-12-23 21:26 | local (lead) | `31a64649` (after QA recheck 7 passed), reseeded | 4 | **full** Playwright (`pnpm e2e`), the local gate | 1,341 | 4 | 0 | 0 (3 skipped) | 61.5 | 0 | 0 | Results `rockcut-ui/e2e-results/20261223-212638/`. All 4 in `ingredients`: `d63-fix-1:70` 360 px Back after deleting (product, batch) (`reads` length 0 / not-found page not visible; the known 4-worker flake, row of 2026-12-22 21:33), `d64-local-qa:323` (30 s timeout; failed in the D66 gate and the Stop 6a run too) and `d64-scenarios:231` (`page.goto` `net::ERR_ABORTED` on `/ingredients/brinks`). No D72 code in these pages. |
| 2026-12-23 22:28 | local (lead) | the same | default | the 4 failures alone (`ingredients`, `--no-deps`; `d63-fix-1:70` runs every page) | 12 | 0 | 0 | 0 | 0.5 | 0 | 0 | All passed. The local gate is green. |
| 2026-12-23 22:51–23:47 | DEV (lead) | `3bc56e52` (API health sha checked; UI release v131), reseeded, API shared-cpu-2x / 2 GB | 2 | full `E2E_TARGET=dev pnpm e2e --workers=2`, **stopped by the lead at 23:47 in stage 3** (Matt: no Brewery-board stages across midnight; the seed is day-relative) | 791 | 8 | 4 | 0 (2 skipped; 543 not run) | 56.6 | 0 | — | Results `rockcut-ui/e2e-results/20261223-225111/`, log `/tmp/claude-501/pwlogs/d72-devgate-full-2251.log`. Stage 1 `production` 40.7 min: failed `d66-batch-form:18` (`page.goto` `ERR_ABORTED` on `/batches`), `d72-lines` :177, :222, :425, `d72-shell:561` (×2, phone), `d72-timers` :220, :242; flaky `d72-lines` :280, :310, :377, `d72-timers:317`. All but `d66-batch-form` are 5 s waits, first DEV run of the D72 specs. Stage 2 342 / 0. Stage 3 stopped at 101 passed. 7092 repair dry run on DEV: 0 History lines, so no real run. |
| 2026-12-24 00:01–00:45 | DEV (lead) | the same, reseeded at 00:01, fresh DEV logins | 2 (last row 1, `--retries=0`) | stages 3–7 one project at a time in the runner's order (`brewery-board`, `board-replace`, `ingredients`, `ingredients-solo`, `recipes`, `d58`, `production-solo`, `brewery-solo`), then stage 1's 8 failures and 4 flakes alone | 644 + 12 | 0 + 1 | 0 | 0 | 44 | 0 | — | Script `devpart2.sh`, log `/tmp/claude-501/pwlogs/d72-devgate-part2.log`, results `rockcut-ui/e2e-results/20261224-dev-part2/`. Stages 3–7 all green (230, 2, 249, 33, 79, 47, 1, 3). Alone: every `d72-*` test passed (DEV timing under 2-worker load); **`d66-batch-form:18` failed again** (`page.goto('/batches')` right after Cancel: `ERR_ABORTED`), so it is a real DEV failure (test race or the page), for the builder. DEV API scaled back to shared-cpu-1x / 512 MB at 00:45; the DEV claim stays (DEV QA next). |
| 2026-12-24 00:5x | DEV (builder) | `3bc56e52` (as deployed), fresh DEV logins | 1, `--retries=0` | Stop 7a before: `production` `d66-batch-form:18` unchanged, `--repeat-each=5` | 0 | 5 | 0 | 0 | 0.7 | 0 | — | All 5 `page.goto: net::ERR_ABORTED at …/batches` right after Edit Batch's Cancel. Results `rockcut-ui/e2e-results/20261224-stop7a-before/`. |
| 2026-12-24 00:5x | DEV (builder) | `3bc56e52` app + `438a671e` spec | 1, `--retries=0` | Stop 7a after: `production` `d66-batch-form.spec.ts` (3 tests), `--repeat-each=5` | 15 | 0 | 0 | 0 | 0.7 | 0 | — | Test-only fix, no deploy needed. Results `rockcut-ui/e2e-results/20261224-stop7a-after/`. Local logins re-minted afterwards. |
| 2026-12-24 00:52 | local | `438a671e` | 4 (layout c) | `pnpm e2e --changed HEAD~1..HEAD` (the spec, its `impact.ts` couplings, `@smoke`), round 1 | 324 | 0 | 0 | 0 (3 skipped) | 13 | 0 | 0 | Results `rockcut-ui/e2e-results/20261224-005246/`. |
| 2026-12-24 01:05 | local | the same | 4 (layout c) | the same selection, round 2 | 324 | 0 | 0 | 0 (3 skipped) | 13 | 0 | 0 | Both rounds green, no retries, no flakes. Results `rockcut-ui/e2e-results/20261224-010546/`. `pnpm typecheck` clean; lint 0 errors (692 warnings, unchanged). No `src/` or API change, so no vitest or ExUnit. |
| 2026-12-24 08:59 | local | `1cfbcb2b` (Stop 7b), reseeded | 4 (layout c) | `pnpm e2e --changed e10ed167..HEAD`: **full** (`brewDay.ts`, `device.ts` and `recipes.ts` are SHARED), round 1 | 1,350 | 0 | 0 | 0 (3 skipped) | 54.5 | 0 | 0 | Results `rockcut-ui/e2e-results/20261224-085902/`. `recipes/brew-log`'s `hop-font-min`: 7 px on every printed sheet (gap 6's floor). |
| 2026-12-24 09:53 | local | the same | 4 (layout c) | the same selection, round 2 (herdr tab, watched) | 1,349 | 1 | 0 | 0 (3 skipped) | 57.5 | 0 | 0 | Results `rockcut-ui/e2e-results/20261224-095358/`. Failed: `chromium` `scheduler/events_manager:18` S1, a 32 s timeout waiting for `event-start-time` (the event dialog never opened; the snapshot shows the app shell). Stop 7b changed nothing in the Scheduler and S1 passed in round 1. Not in `KNOWN_FLAKES`; possibly non-deterministic, see the next row. |
| 2026-12-24 10:56 | local | the same | 4 | `scheduler/events_manager.spec.ts` alone, `--project=chromium --repeat-each=3` (Matt) | 16 | 0 | 0 | 0 | 0.6 | 0 | — | Every test in the file × 3 (15) plus setup: all passed. Round 2's S1 failure didn't come back. ExUnit (`mix test`, all) on `1cfbcb2b` twice after it: 3,920 passed (1 doctest, 3,919 tests), 0 failures, 1 excluded, both times (270 s, 268 s). vitest 868/868 (90 files) twice, `pnpm typecheck` clean, lint 0 errors (692 warnings, unchanged), on the same code before the commits. |
| 2026-12-24 12:46–14:37 | DEV (lead) | `5c787033` (API health sha and UI bundle checked; UI release v132), reseeded, API shared-cpu-2x / 2 GB | 2 | full `E2E_TARGET=dev pnpm e2e --workers=2` (Stop 7b touched SHARED files, so not `--changed`) | — | 7 | 9 | — | 110.8 | — | — | Results `rockcut-ui/e2e-results/20261224-124611/`, log `/tmp/claude-501/pwlogs/d72_7b_dev_full.log`. Failed: `d66-brew-turn:284`, `d66-readings:309`, `d72-carry-ins:155`, `d72-finished:149`, `d72-shell:188`, `d72-shell:561`, `task-board-follow-ups:188` (S123); nearly all 5 s waits. Flaky 9 (`d66-brew-turn:363`, `d72-carry-ins:124`, `d72-finished:216`, `d72-lines:177`, `d72-pitch-flow:470`, `d72-shell:529`, `d72-shell:561` not boiling, `task-board-tasks:345` S16, `d64-scenarios:193`). Stages: 1 56.8, 2 8.6, 3 16.8, 4 18.7, 5 1.4, 6 8.0, 7 0.3 min. |
| 2026-12-24 14:4x | DEV (lead) | the same | 1, `--retries=0` | the 7 failures alone: `--project=production --no-deps` (8 tests; `d72-shell:561` has two) then `--project=brewery-board --no-deps` S123 | 9 | 0 | 0 | 0 | 6.2 | 0 | — | All passed alone: DEV timing under 2-worker load, as on 2026-12-24 00:01 (same specs). Log `/tmp/claude-501/pwlogs/d72_7b_dev_rerun2.log`. (A first rerun without `--project` ran the whole suite; stopped by the lead after 12 passed.) |

---

## Carry-ins

| Task | What changed | Tests | Commit |
|---|---|---|---|
| 7092 (must-fix) | A hop swapped on a turn kept the old hop's name. Cause: `BatchTurnOverride` changes `ingredient_id` per turn, but the copy line kept the base line's joined `ingredient_name`; planned need built its names from a map keyed by line id (stale) and one item→name map across every batch (the last one won, which leaked into other batches' Need and Gantt flags); the batch page grouped by line id. Now everything is named by id: the override sets the line's name, `NeedInput.copy_need_lines` and `items/3` name by ingredient/product id, and the batch page keys a row by line + item. The only stored stale names are in turn event payloads: `Release.repair_line_names/1` (dry run by default) rewrites them. | `d72_line_names_test.exs` (QA's repro end to end; the repair dry, real and a second time); Playwright `d72-carry-ins` 7092 | `539d426a` |
| 7093 (must-fix) | One pitch weight, `Ledger.pitch_for_planned/2`, for the turn screen's target row, the Pitch section and the Brew Log (no more `slurry_lb: nil` stand-in). | `d72_pitch_weight_test.exs` (the four results, and the three places agree) | `5445b3df` |
| 7094 | The bittering default is answered once per turn and line (`brew_turn_bittering_answers`, unique), in an immediate transaction; a repeat returns the first answer; a "bittering" event; the turn screen shows "Draft … made · Open". | `d72_carry_ins_test.exs` (two at once make one draft; No; the device 403) | `8e418bb7` |
| 7095 | Make a draft copies the used amounts unscaled; `each` stays whole. | `d72_carry_ins_test.exs` (380 lb, 15 each); `d66_batch_copy_test.exs` updated | `43ffc1d1` |
| 7096 | Link a source asks how many were pitched (no default) and keeps the recorded cells unless "Count the cells from this source instead" is ticked (L13). | `d72_carry_ins_test.exs` ×2; `d66_yeast_test.exs` updated; Playwright `d72-carry-ins` 7096 | `6c9e0eb4` |
| 7097 | A correction names only what changed (lot, amount, or both); a turn screen Change… keeps each field's before and after; a save that changes nothing writes no event. Old events keep their sentence. | `d72_turn_sentences_test.exs` | `de708638` |
| 7098 | `brew_turn_readings.decimals` (nil = as stored); °P shows as typed (14.22, 14.2) in History, the batch Log and the Brew Log. | `d72_turn_sentences_test.exs` | `de708638` |
| 7101 | The stale 409 names the line's newest event of any kind and its time ("Jake Brewer changed this line at 22:00. It shows what it is now."); check events now carry their line or salt. | `d72_turn_sentences_test.exs` (after a change, a check, a correction) | `de708638` |
| 7099 | No Recipe button on the brewhouse device's batch page. | Playwright `d72-carry-ins` (`breweryDevice`) | `3af17d54` |
| 7100 | Back closes Edit Batch and stays on the batch page (FormDialog's Back handling). | Playwright `d72-carry-ins` (desktop, 360 px) | `607c388a` |
| Gantt sentence | "the real number is set when turn 1 starts"; a part "gets the parent's number when the parent's turn 1 starts" (D66 numbers at turn 1's start). | `d48-fix-cycle-1` updated | `6d440ae9` |
| Show Brew Log | The Turns table's buttons wrap, and the turn's recipe pick has a set width (240 px, the label ends in "…"), so a long recipe name can't widen the table. | Playwright `d72-carry-ins` (1366, 360) | `3af17d54`, `0e02174b` |

`tests/impact.ts` (`1fe40ee5`): `turn-sentences`, `pitch-weight`, `batch-copy-names` (`source: 'D72'`).

---

## Migrations

- `20261222100001_d72_brew_turn_bittering_answers.exs` (7094)
- `20261222100002_d72_brew_turn_reading_decimals.exs` (7098)

Both reversible.

- `20261222120001_d72_brew_turn_check_added_at.exs` (Stop 2): `brew_turn_checks.added_at`, filled from `checked_at`;
  reversible (down drops the column). The lead ran it on the local dev DB (2026-12-22).

- `20261222140001_d72_batch_recipe_salt_brew_day.exs` (Stop 3): `batch_recipe_salts.brew_turn_number` and
  `kettle_timing`; the unique index on (batch, version, salt) is now partial (`WHERE brew_turn_number IS NULL`), so a
  brew-day salt can repeat a recipe salt. Down refuses while brew-day salts exist, then restores the full index.
- `20261222140002_d72_users_turn_alarm.exs` (Stop 3): `users.turn_alarm` (`off` | `alarm` | `alarm_wake`, default
  `off`); every existing device set to `alarm_wake` (new devices get it in `device_create_changeset`). Down drops it.

The lead ran both Stop 3 migrations on the local dev DB (2026-12-22).

- `20261222160001_d72_batch_planned_pitch_source.exs` (Stop 4): `batches.planned_yeast_brink_id` (→ `yeast_brinks`)
  and `planned_yeast_lot_id` (→ `ingredient_lots`), both `ON DELETE SET NULL`, with the check
  `batches_one_planned_source` (at most one set; on the lot column's `ADD COLUMN`, as D67's checks) and an index
  each. Down drops both columns.
- `20261222160002_d72_brew_turn_pitch_linked_by.exs` (Stop 4): `brew_turn_pitches.linked_by_id`,
  `linked_by_device_id` (→ `users`, nilify) and `linked_at`. Down drops them.

Both ran, rolled back, and ran again on the test DB. The lead ran both on the local dev DB (2026-12-22).

The repair dry run on the local dev DB (lead, 2026-12-22): "Dry run: would change 0 History line(s)." (`[]`). The real run wasn't needed.

---

- `20261223140001_d72_brand_target_eog.exs` (Stop 6e §3): `brands.target_eog` (decimal, nullable; °P). The range
  (0–40 °P) is the changeset's (`Brewing.Ranges`). Down drops the column. The lead ran it on the local dev DB
  (2026-12-23).

## Lead decisions (Stop 0)

1. A recipe's own Brew Log, with no batch, prints "Selection needed" in the pitch row (spec decision 22: there is no nominal weight to pitch).
2. The recipe editor's "Slurry lb" figure is unchanged: it's out of D72 scope (decision 22 covers the turn screen, Post Boil and the Brew Log), and it was raised to Matt.
3. The turn screen's target row follows the yeast already pitched; the planned source comes in Stop 4.
4. In the bittering sentence, a draft is named "Draft 2", not a version number.

---

## Stop 1: the shell

### What changed

- **A. The split** (`ee2b4472`, a pure move): `TurnPage.tsx`, `TurnReadings.tsx` and `TurnPitch.tsx` → `pages/batches/turn/`
  (16 files). Not a pure move: `apiError` and `lb` went to `turnText.ts` (the fast-refresh lint wants non-components out
  of `.tsx`); `App.tsx`'s lazy import and `tests/impact.ts`'s paths follow the new names. D66's turn specs, twice green
  before the redesign.
- **B. Layout and header**: `hooks/useLayout.ts` (`PHONE_MAX` 600, `DESKTOP_MIN` 1300, exported); the `?w=1` width
  readout (`components/WidthReadout.tsx`, mounted once in `main.tsx`; Stop 5 removes it). `TurnHeader.tsx` in three
  layouts (spec §4.2): desktop (title block, two timer placeholders, status chip over Start / Finish / Edit, ⋮),
  tablet (one row, 48 px controls), phone (back · title · ⋮, the Brewing line, the two timers side by side, Targets
  with one-line projections beside the chip over Finish). The step timer shows the time since Start ("SINCE START");
  NEXT is empty until Stop 3. Hand over and Join on the brewhouse device only (decision 14). "Brewing: … · also here:
  …". The Check off Brew day? flow is as it was. `TargetsTable.tsx` (replaces `TargetsBar.tsx`): wide (Brand target,
  Recipe expected, Current turn) and sideways on a phone (rows OG, ABV, IBU, SRM, Into FV); closed, one line of
  projections; open or closed per person and layout in sessionStorage (L2), open by default on desktop. The API adds
  the brand's ABV, IBU and SRM targets and the recipe's ABV and SRM to the turn's `targets` (from `Recipes.Calc`, no
  new math).
- **C. Stages**: `components/Stage.tsx` (shared; nothing turn-specific; caret, name, summary, chip Done / Now with a
  green border / Up next) and `stageChip.ts`. `turn/stages.ts` (pure): the order, the Lauter readings (Kettle fill grid
  last, sideways on a phone), kettle salts in Lauter or Post Boil by timing (L3), Boil with the sugar offer, Post Boil
  with Flame out, Whirlpool and hop stand, Knockout, and Pitch, Notes, Later (not checkable); summaries; chips; the open
  rules (in progress → Now; not started → Mash; finished → none) and the person's picks for the session.
  `turn/TurnLog.tsx`: newest first, time and who, the API's sentences. Lauter's `kettle_temp` reads "Ending kettle
  temp (°F)".
- **D. Live refresh and also here**: `hooks/useLiveRefresh.ts`: 12 s while the turn is in progress and the page is
  visible; the edit guard holds back the background refetch while a field or a dialog has focus, a dialog is open, or a
  line is Saving / Not saved, and applies the newest data when released; the screen's own writes always apply. `live`
  is the hook point for Stop 5's Edit. `hooks/useSessionState.ts`. API: `Production.TurnPresence` (a supervised
  GenServer owning an ETS table; no migration): each turn GET records the reader for 60 s and answers `also_here`
  (others, name and kind, never the reader, that turn only).
- **E. Playwright**: `tests/regression/production/d72-shell.spec.ts` (8 tests at 1440 × 900, 1280 × 800 and 360 × 780)
  and `turn.ts` (`openTurnStages`, `stage`, `stageOrder`). D66's turn specs open the stages where they read the whole
  turn; 7092's check reads the line rows. `tests/impact.ts`: `turn-screen-shell` and `turn-also-here` (`source: 'D72'`).

### Tests

ExUnit 3,819 (Stop 0: 3,814; +5). vitest 769 (Stop 0: 735; +34). Playwright: the 7 D66/D72 turn specs + `d72-shell`,
47 passed, twice, at `--workers=4`. `mix compile --warnings-as-errors`, `pnpm typecheck`, `pnpm exec vite build` clean;
`pnpm lint` 0 errors.

### Commits

- `ee2b4472` refactor: D72 split TurnPage into pages/batches/turn/
- `199464c2` feat: D72 also here on the turn screen; brand and recipe targets in the turn payload
- `ef0c9897` feat: D72 useLayout (phone, tablet, desktop by width) and the ?w=1 width readout
- `51de8ac4` feat: D72 turn screen shell: three headers, targets table, stages, Turn log, live refresh
- `a0360316` test: D72 Stop 1 shell spec at three sizes; D66 turn specs open the stages; impact couplings
- `41e79637` fix: D72 impact.ts: restore brew-entry-points' header; useLayout stays SHARED
- `f646b11f` fix: D72 also here: the reader's kind is a label (authz boundary); the test clears the table first

---

## Stop 2: the lines

### What changed

- **A. Tablet header (decision 37)**: `TurnHeader.tsx`'s tablet branch has two rows in portrait and landscape. Row 1:
  back · title, recipe line and "Brewing: … · also here: …" · Hand over (device only) · ⋮. Row 2: two wide timer
  boxes (flex 1, label, big gold value, a line under it for "ends 10:48" / "at 10:33", a slot at the step timer's upper
  left for Stop 3's bell, `turn-timer-step-bell-slot`), then the chip over Finish turn (48 px). Targets after, closed.
  Desktop and phone unchanged; `DESKTOP_MIN` stays 1300.
- **B. The holder's device**: the turn payload's `holder_device` (`BrewDay.holder_device/1`: the latest Started or
  Handed over event by the holder that has a device; no migration). The header reads "Brewing: Ana on Brewhouse
  tablet · also here: Ben (phone)"; "Brewing: Ana" with no device; no "Brewing:" with no holder.
- **C. Line rows**: `components/LineRow.tsx` (generic, nothing turn-specific) replaces `LineRow`, `CheckedLine` and
  `SaltRow`: `data-form="row"` on desktop (when · name and detail · lot · amount · Added at and Check · ⋮),
  `row-lot-under` on tablet (the lot link under the name, 48 px controls), `card` on a phone (a full-width Check,
  44 px). A static `when` with a `countdown` prop for Stop 3. `turn/TurnLines.tsx` maps a turn line or salt onto it;
  `turn/lineText.ts` writes the when, the hop detail and "✓ Added 09:50 · Ana · on Brewhouse tablet". The ⋮: unchecked
  = Change amount or time…, Change lot or split lots…, Remove (brew-day lines only); checked = Correct amount, lot, or
  time added…, Un-check (red); on the device a first line "Asks for a staff code". The lot text is a link to the lot
  picker (`turn-lot-dialog`: one lot or Split lots). The inline Change… buttons are gone; phone Back closes the menu,
  then the dialog. "+ Add addition" at the end of Mash, Lauter, Boil and Post Boil opens Add line with the stage's
  preset (`turn/stages.ts` `ADD_PRESETS`):

  | Stage | Section | Use |
  |---|---|---|
  | Mash | Grist | mash |
  | Lauter | Process aid | kettle |
  | Boil | Hops | boil |
  | Post Boil | Hops | whirlpool |

  Before Start: Change, the lot picker, Add and Remove work (people; the device with a code), and every change is
  logged (`brew_day_controller` logs once a turn row exists); Check is disabled, "Start the turn to check lines off."
  in a tooltip. `linesEditable` in `TurnScreen.tsx` is the hook Stop 5 turns on for a finished turn's Edit. Grist lines
  with no `use` now go in Mash, not Boil (`BrewDay.group/1`).
- **D. Added at**: migration `brew_turn_checks.added_at` (from `checked_at`). Check and Correct take `added_at`
  (HH:MM on the brew date in Denver, or ISO; empty or "now" = now), with L4 bounds and sentence refusals: not in the
  future (2 minutes' grace), not before the turn's start, not more than 24 hours after it. A Correct that changes only
  Added at keeps the movements and logs "Changed Columbus added at: 09:50 → 09:55"; a no-op logs nothing.
  `TurnCalc.hop_ibus/4`: a checked boil hop's minutes = the boil's end (flame out, else boil start + planned minutes)
  − Added at, capped at the boil's length; First Wort = the boil's length × the factor; whirlpool and hop stand
  unchanged (L5); each hop carries `minutes_actual`. The line detail reads "Added 09:50 · 58 min to flame out · 17.8
  IBU (plan 18.2)". UI: an Added at field by Check (placeholder "Now") and in the Correct dialog.

  IBU callers checked: the turn's targets (`ibu_turn` / `ibu_projected` from the hops), the hop swap (`HopSwap` reads
  the hops' IBU and per-lb), the batch average (`turn_summaries`), the batch page (`batch_page.ex` `ibu_turn`), the
  Brew Log (`turn_brew_log.ex` reads `calc.targets.ibu_turn` and the hops' IBU). The bittering default uses the
  version's own calc (no timing), unchanged.
- **E. Playwright**: `tests/regression/production/d72-lines.spec.ts` (5 tests at 1440 × 900, 800 × 1154 as
  breweryDevice, and 360 × 780); `d72-shell`'s tablet describe at 800 × 1154 and 1154 × 800; the D66 turn specs go
  through the ⋮ (`lineAction` in `turn.ts`) and read the amount and lot cells. `tests/impact.ts`: `LineRow.tsx` and
  `d72-lines` under `turn-screen-shell`; new `added-at-and-ibu-by-minutes` (`turn_calc`, `brew_day`,
  `brew_turn_check` → `d72-lines`, `d66-brew-turn`, `d66-readings`, `d66-batch-page`, recipes `brew-log`). Self-check:
  0 problems. A change in `turn_calc.ex` selects the entries `brew-turn-screen` and `added-at-and-ibu-by-minutes`, plus
  the whole `production` area, its couplings and recipes `brew-log` / `d67-additions` (19 specs by name plus 7
  projects).

### Tests

ExUnit 3,835 (Stop 1: 3,819; +16). vitest 782 (Stop 1: 769; +13). Playwright: every `d66-*` and `d72-*` spec, 67
passed, twice, at `--workers=4`. `mix compile --warnings-as-errors`, `pnpm typecheck`, `pnpm exec vite build` clean;
`pnpm lint` 0 errors (670 warnings, the Playwright plugin's).

### Open for the lead

- With no code, a device gets 422 `staff_code_required` on Added at, not 403 as the brief said (403 is for devices not
  allowed at all, such as the Taproom tablets).
- When the holder Joins on the device, no event is written, so `holder_device` can miss that device.
- Unchecked rows keep an editable amount (sacks / loose / lb), not the mock's static amount, so the D66
  check-a-different-amount flow and its test ids still work.
- Lauter's preset is Process aid · kettle: Add line has no salt section, and a kettle line groups into Boil.
- Before Start, changes are now logged in the Turn log.

### Commits

- `ccaf3a29` feat: D72 Added at on checks, IBU by actual minutes, changes before Start, holder's device
- `1f90ae03` fix: D72 grist goes in Mash with or without a use
- `c8a29042` feat: D72 one line row in three forms, the ⋮ menu, lot picker, + Add addition, Added at
- `cf1287f0` feat: D72 two-row tablet header; Brewing: Ana on <device>
- `24709c19` test: D72 line rows at three sizes, tablet header at 800 x 1154 and 1154 x 800, D66 specs through the ⋮ menu
- `6220b265` test: D72 impact couplings for the line row, Added at and IBU by minutes

### Lead decisions (Stop 2)

1. A brewhouse device with no staff code gets **422 `staff_code_required`** on Added at, as on every other D66 device write; 403 stays for devices not allowed at all. The brief's "403" was wrong.
2. **Join writes a turn event** (as Start and Hand over do), so `holder_device` names the device after a Join and the Turn log shows who took over where. Stop 3 carry-in.
3. Unchecked rows **keep the editable amount** (D66's "check a different amount" flow and its test ids). The mock's static amount was a drawing shortcut.
4. **Lauter's "+ Add addition" must add a salt that shows in Lauter**, not a kettle process aid grouped under Boil. Add line gets a **Salt** section (water salt products; timing preset by stage: Mash → mash, Lauter → kettle fill, Post Boil → flame out; L3 places it). Stop 3 carry-in. Mash's preset stays grist; Mash's menu also offers Salt.
5. **Changes before Start show in the Turn log**, as any other change does.
6. Run 1's two failures (`d66-batch-dialog:105`, `d66-batch-form:32`) during a forced recompile are accepted as not D72's; the full local run at Stop 4 confirms.

---

## Stop 3: timers and the alarm

### What changed

- **A1 Join writes a turn event.** `BrewDay.hand_over/4` with `join: true` writes `joined` ("Joined on Brewhouse" /
  "Took over from Ana on Brewhouse"), and `holder_device` reads it. A Join by the holder on the same device writes
  nothing.
- **A2 Salt in Add line.** Water salts (`Catalog.water_salts?`) in **oz**, timing Mash / Lauter / Kettle fill / Flame
  out (presets: Mash → mash, Lauter → kettle fill, Post Boil → flame out). Each is a `batch_recipe_salts` row with
  `brew_turn_number` (that turn only, through `BatchCopy`'s `of_turn`) and `kettle_timing` (the check's
  `salt_timing` default). It reuses D66's `salt_timing!` check path, the salt line shape (`mash_oz` / `lauter_oz` /
  `kettle_oz`, the `turn-salt-<id>-<part>` rows), `Recipes.Salt.max_oz`, and the Turn log's `line_added`. Make a
  draft folds brew-day salts into the draft by ingredient. Brew-day salts have no Remove yet (Un-check works).
- **B3 `lib/timers.ts`** (pure): the running step (latest started and not ended; mash, vorlauf, lauter, boil,
  whirlpool, whirl rest) with its minutes from the turn's new `clock` (the recipe's, else Brewery settings;
  `TurnCalc.clock/3`, boil end = flame out, else start + boil min). Also NEXT: the earliest unchecked timed addition, else
  "Start <next step>", plus the alarm events with stable ids (`step:<kind>:end`, `line:<id>:due-60s`). Hop stand isn't timed.
- **B4 `hooks/useTurnTimers.ts`**: a 1 s tick while the page is visible and the turn is brewing.
- **B5 Headers.** Desktop "BOIL · 60 MIN" over "12:30 · 42:10 left". Tablet and phone: "42:10 left" big, with
  "ends 12:30" under it. NEXT is "NEXT · ADD … 1 LB" over "12:15 · in 27:10" (desktop) or "in 27:10" with "at 12:15".
  Over time is "2:10 over" in amber (`data-over`). Unchecked timed lines count down ("in 27:10", then "due 12:15")
  through `LineRow`'s `countdown`. A finished turn shows no timers.
- **C6 `hooks/useAlarm.ts`**: a Web Audio square tone (3 beeps) every 2 s and `navigator.vibrate` until Dismiss. The
  banner reads "Boil done 12:30" or "Add … at 12:15". The sessionStorage ledger is keyed per batch and turn (a reload
  doesn't ring again). "Tap to turn on alarms" (`AlarmBanner`, Turn on) shows until Start, Join, any Check, or the bell.
- **C7 `useWakeLock`** while the turn is brewing with the filled bell; asks again when the page shows again; the
  tooltip says the screen may sleep where it's missing or refused.
- **D8–D9** `users.turn_alarm`; GET `/api/me` returns it; PATCH `/api/me` takes `turn_alarm` only (422 "Only the alarm
  setting can be changed here." / "Pick an alarm setting: off, alarm, or alarm and keep the screen on."). It is open to every
  person. On a device, the brewhouse device (Brewery home) has its own `:set_turn_alarm`, needs no staff code, and isn't
  logged. **The Taproom tablet is refused (403)**, as with `color_mode`. Route matrix: `@device_own_setting`.
- **D10 `AlarmBell`** (44 px, upper left of the step timer in all three layouts): outline (alarm) → filled (alarm,
  screen on) → slashed and dimmed (off), saved at once (optimistic, reverted on error), and it unlocks sound. Its aria
  label names the state, with a tooltip on desktop. The ⋮ menu has "Filled bell: alarm, and the screen stays on."

### Tests

ExUnit 3,849 (Stop 2: 3,835; +14). vitest 823 (Stop 2: 782; +41). Playwright `d72-timers` (5 tests: desktop boil
with a fake clock, the alarm, Dismiss, reload, Boil done, 2:10 over; the bell cycle and reload; the Lauter salt; the
brewhouse device's tap line, Join and filled bell at 800 × 1154; the phone at 360 × 780). Every `d66-*` and `d72-*`
spec: 72 passed, twice, at `--workers=4`. `mix compile --warnings-as-errors`, `pnpm typecheck`, `pnpm exec vite
build` clean; `pnpm lint` 0 errors (670 warnings). The tone is a stubbed `AudioContext`, so real sound isn't
asserted.

Impact (`tests/impact.ts`): the Stop 3 blocks (`lib/{timers,alarmBell}.ts`, `hooks/{useTurnTimers,useAlarm}.ts`,
`components/{AlarmBell,AlarmBanner}.tsx`) are under `turn-screen-shell` (the self-check wants them with their only
importer, `turn/`); `d72-timers` added there and to `added-at-and-ibu-by-minutes` (`turn_calc.ex`). A `timers.ts`
change selects the 9 D66/D72 turn specs. `me_controller.ex` and `authz/**` are SHARED (a full run), so the
turn_alarm API needs no entry.

### Open for the lead

- The salt migration (`20261222140001`) wasn't in the brief: brew-day salts needed a turn and a timing.
- The Taproom tablet's own `turn_alarm` is refused (403), matching `color_mode`; spec §11 shows "Other devices ✓".
- Brew-day salts: oz only, no Remove.
- Hop stand isn't timed; NEXT after a step reads "Start whirlpool" etc.

### Commits

- `6a0cdcae` feat: D72 Join writes a turn event (holder_device, Turn log sentence)
- `cac1eb53` feat: D72 Add line's Salt section; Lauter's + Add addition adds a kettle-fill salt
- `75eb2fa7` feat: D72 users.turn_alarm, GET/PATCH /api/me, the brewhouse device's own change
- `999514c9` feat: D72 timers, the alarm, the bell and the wake lock on the turn screen
- `6689c7a5` test: D72 d72-timers spec (fake clock, three sizes), the Lauter salt; impact couplings
- `864ff67a` test: D72 Stop 3's timer and alarm blocks under turn-screen-shell (impact self-check)

### Lead decisions (Stop 3)

1. **The brew-day salt migration (`20261222140001`) is accepted.** The lead reviewed and ran it on the local dev DB.
2. **The Taproom tablet's own `turn_alarm` stays refused (403)**, matching `color_mode`. A Taproom tablet doesn't brew, so it never shows the bell. Spec §11's "Other devices ✓" is amended to "–".
3. **Brew-day salts in oz only are OK.** Remove for a brew-day salt added by mistake (unchecked only, written to the Turn log) is a Stop 4 carry-in.
4. **Hop stand stays untimed** (L5); NEXT reading "Start whirlpool" after a step is fine.
5. **For Stop 4:** clamp the NEXT box's width on desktop (long names end in "…" inside a fixed width). Rerun a spec that fails on Vite's first reload before debugging it. Never run full `mix test` alongside a Playwright gate.

---

## Stop 4: the pitch and the flow

### What changed

- **A1 Remove a brew-day salt.** The ⋮ menu's Remove on an unchecked brew-day salt (confirm) deletes that turn's
  `batch_recipe_salts` row, writes `salt_removed` ("Removed Calcium Sulfate (Gypsum) (0.5 oz, kettle fill)") and a
  batch History line. A checked salt is refused ("That salt is checked off. Un-check it first."). A recipe salt or
  another turn's is 404. Route `DELETE …/turns/:number/salts/:salt_id` (`:add_line`; the device with a code).
- **A2 NEXT box.** Desktop's timer boxes are a fixed 260 px. A long name ends in "…", with the whole name in a
  tooltip (none on the phone).
- **B3–B4 Planned source.** The migration above. `Batch.planned_source_changeset/2`: both set → "Pick a brink or a
  lot as the planned pitch source, not both."; a lot that isn't yeast → "Pick a yeast lot (bricks or pitchables) as the
  planned pitch source."; a missing parent → 422. Edit Batch (`PUT /api/batches/:id`) and the Gantt's batch update
  (`PATCH /api/production/batches/:id`, `lock_version`) take `planned_pitch_source` ("brink:ID", "lot:ID", "" for
  none). The device is refused on the Gantt route (403). Each change writes batch History ("Ana changed the planned
  pitch source: none → YB2").
- **B5 One picker** (`components/PlannedSourcePicker.tsx`, L9): the recipe's strain first, the rest under "Other
  strains…". Each brink names its latest count ("YB4 · 1,500 M/mL counted 12/20" / "· no count yet"); each lot says
  what's left ("WLP001 lot Y-7 · 4 pitchables left"). None clears it. Options come from `GET
  /api/production/batches/:id/pitch_sources` when the picker opens. It is used on the batch page's Yeast section
  ("Planned source: YB2 · Change" / "none · Pick", with the §7.2 detail under it), in Edit Batch, in the Gantt batch
  dialog (not on a split's part) and on the Post Boil line. A dumped brink or used-up lot stays named: "YB2 is empty
  · Change".
- **B6 From the turn screen:** `PUT …/turns/:number/planned_pitch_source` (`Authz` `{:brew_turn, _}` `:planned_source`;
  the brewhouse device with a staff code, others 403). It writes a turn event and batch History through
  `TurnSentences`.
- **C7–C8 One pitch weight.** `TurnPitches.planned/2` reads the planned source only (`PlannedPitch.source/2`): a
  brink's count on the pitch day, a lot's pitch size. The same answer shows on the header's targets ("To pitch: 36.5
  lb from YB2", `turn-targets-pitch`), Post Boil ("To pitch: …" plus the source line), the batch page, the Brew Log
  (one page) and the Pitch form, which opens with the planned brink or lot chosen and its weight or count filled in.
  After a pitch, Post Boil adds "Pitched 24.5 lb from YB2 · 12.5 lb more needed" (`pitched_text`). The grep found no
  `calc.yeast.slurry_lb` in any pitch figure (Ledger's `slurry_lb/3` is the count-based one).
- **C9** The recipe editor's Yeast column is "Est. slurry lb", with the tooltip "At 1.0 billion cells/mL (Brewery
  settings)" (`calc.yeast.slurry_billion_cells_per_ml`).
- **D10 Linked by.** Link a source by someone other than the pitcher stores `linked_by_id`, `linked_by_device_id` and
  `linked_at`. The pitch row (turn screen and batch page) adds "linked by Staff 2 · 12/22 14:05 · on Brewhouse". History
  says "Staff 2 linked the source: YB4 (49 lb)". The same person linking adds nothing new.
- **E11 Check off now.** `FlowsProvider` (Gantt `flows.tsx`) takes an optional `run` (the request runner; default
  `actingRun`), and `hooks/useCheckOff.ts` (`checkOff`, `checkOffNow`) wraps its `checkOff`. The Gantt's
  `StepDialog` calls `useCheckOff().checkOff`, and its behavior is unchanged: the same flow (the early or late
  question, the number prompt, No brew record, the move prompt, Undo). The turn screen wraps itself in a
  `FlowsProvider` given its own runner (the hold's code, else a code asked once and kept 2 minutes for the preview,
  the write and Undo). The finish answer's "Check off Brew day?" now offers **Check off now** (today) / **Not now**.
  The turn payload has `brew_day_step: {id, name, checked, day_finished}`. While a day is finished and its step isn't
  checked, the header shows "Brew day not checked off · Check off". The batch page shows the same line
  (`brew_day_unchecked`, `can.check_off`; the page's Summary sits in a `FlowsProvider`, and the device goes through
  the app's staff-code dialog). Check off uses the existing `POST /api/production/steps/:id/complete`, which already
  lets the brewhouse device check off with a code. No new route or `Authz.Device` entry was needed.
- **E12** `BrewDay.start_turn` clears every No brew record mark on the batch's steps in Start's transaction. It writes
  `no_record_cleared` on the turn and batch History ("No brew record approved by Ana on 12/20/2026, later brewed turn
  1"). Undo start doesn't bring the marks back.

### Tests

ExUnit 3,869 (Stop 3: 3,849; +20): `d72_flow_test.exs` (the L15 line over two turns; Check off now today plus Undo; a
late brew's `answer_required` then `move_all`; the device's 422 `staff_code_required` and its code; the No brew record
clear, History, the Log, and Undo start not restoring it), `d72_carry_ins_test.exs` (linked by: another person, the
same person, the device with a code), `d72_pitch_weight_test.exs` (the planned source: a brink everywhere, Count
needed, a pitchables lot, none, refusals, a dumped brink, the picker, the turn-screen change with and without a code,
Edit Batch), and `d72_add_salt_test.exs` (remove). There are also new rows in `device_route_matrix_test` and
`authz_parity/brew_turn_test`. vitest 823. `mix compile --warnings-as-errors`, `pnpm typecheck`, `pnpm exec vite
build` are clean, and `pnpm lint` has 0 errors.

Playwright `d72-pitch-flow.spec.ts` (10 tests: desktop 7, the device 1, tablet 1, phone 1): green twice at
`--workers=4`. Every `d66-*` and `d72-*` spec plus the Gantt check-off specs (`steps`, `batches`, `d49-undo-retry`,
`d50-brewhouse-device`, `pre-brew`): 130 passed, twice. `tasks/task-board-linked` 17 passed, twice. `recipes/carry-ins` and
`brew-log` (Est. slurry lb) 10 passed, twice. `d72-timers` adds the NEXT box at 1440 and 1300 px (fixed width, "…",
tooltip): 16 passed with `d72-pitch-flow`, twice. Screenshots (desktop Post Boil and "not checked off", tablet and
phone header and Post Boil, the NEXT box at 1440 and 1300) go to `test-results/` on each run.

Impact: `brew-day-check-off` (the hook, `flows`, `flowsContext`, `StepDialog`, `BatchPageSections`, `TurnScreen` and
`TurnHeader`, which select `d72-pitch-flow`, `steps`, `batches`, `d49-undo-retry`, `d50-brewhouse-device`, `pre-brew`,
`d66-brew-turn`, `d66-batch-page` and `tasks/task-board-linked`) and `planned-pitch-source` (the picker, its five
importers and `planned_pitch.ex`). `d72-pitch-flow` is also under `pitch-weight` and `turn-screen-shell`. The
self-checks are green. A change to `hooks/useCheckOff.ts` selects those 9 specs and no full run.

### Open for the lead

- Undo start doesn't restore a cleared No brew record (as the brief allows).
- LEAD: a No brew record batch that is later brewed. Brew day is un-checked while turn 1 is started, then turn 1's
  start is undone, and the batch stays "brewing" with Brew day not done, so it can't be deleted. Cause: Undo start sets
  Planned only when its own start gave the number, and here the approval gave it. Undoing the start first and then
  un-checking works. This predates D72 (D66's rule), and Stop 4's clear-at-Start makes the path more likely. Not
  changed.

### Lead decisions (Stop 4)

1. **Bricks:** a bricks lot with no pitch size shows "Pitch size needed". The detail says where one is set: "… has no
   pitch size. A pitch size is set on a Liquid yeast product (Ingredients → Yeast Strains); bricks have none." The
   spec counts with a Liquid lot of pitchables. No D64 change in D72.
2. **The fallback after a pitch is kept.** With nothing planned, "Selection needed" shows only until something is
   pitched. After that, the targets, the Brew Log and Post Boil follow the newest brink or lot pitch's source through
   the same weight function: the whole need at that brink's count, on the harvest the pitch drew from ("To pitch: 37.0
   lb from YB4"). Post Boil also shows "Pitched 24.5 lb from YB4 · 12.5 lb more needed". ExUnit:
   `d72_pitch_weight_test.exs` "pitched from YB4 with none planned (lead decision 2)" (`1511a4fd`).
3. **Undo start on a No brew record batch (Stop 5 carry-in):** Undo start undoes everything its Start did, so when that
   Start cleared a No brew record approval's marks, Undo start puts them back (and the batch returns to the state the
   approval left it in). The stuck path (start, un-check Brew day, Undo start → "brewing", can't be deleted) then can't
   happen. ExUnit for that path.
4. **The Gantt batch dialog doesn't move when the planned source loads (Stop 5 carry-in):** the "Planned pitch source"
   field takes the same height while loading as once loaded (or loads with the batch), so nothing below it moves under
   the brewer's finger. The fix is in the app, not the spec: `d47-qa-fixes:32` passes unchanged. The same check for the
   batch page's and Edit Batch's picker line.

**Lead notes (Stop 5)**

1. **Overlapping turns (Matt, 2026-12-22): no change, not backlogged.** Turn 2 can start while turn 1 runs (the
   records stay right; the device holds a code per turn). The timers, NEXT and the alarm follow only the turn on
   screen, so turn 1's boil alarms don't ring from turn 2's screen. Matt will judge it from operations after the
   release. Stop 6 QA: expected behavior, not a finding.
2. **Stop 6 QA looks at the pressed Edit button:** it is `contained` (filled green). `finished-desktop-edit.png`
   shows it pale, most likely mid-transition. QA confirms it reads as on, not disabled.

### Commits

- `9d938388` feat: D72 Stop 4 carry-ins: remove a brew-day salt; NEXT box keeps its width on desktop
- `11191d38` feat: D72 Stop 4 planned pitch source (migration, Batch changeset, PlannedPitch, turn-screen endpoint, picker options) and one pitch weight on it
- `5a36751d` feat: D72 Stop 4 linked-by on Link a source, brew_day_step and the L15 line, No brew record cleared at Start
- `3b017fa7` feat: D72 Stop 4 planned source picker (batch page, Gantt dialog, Edit Batch, Post Boil line), the one pitch weight in the targets, linked by, Est. slurry lb
- `2d5eeeee` feat: D72 Stop 4 Check off now: one check-off hook for the Gantt and the turn screen, Brew day not checked off on the turn header and batch page
- `22ad1fc1` test: D72 Stop 4 d72-pitch-flow spec and impact couplings (brew-day-check-off, planned-pitch-source)
- `eaf83999` test: D72 Stop 4 planned-pitch-source lists the Gantt batch dialog (impact self-check)
- `1531ffd7` docs: D72 Stop 4 record
- `1511a4fd` feat: D72 Stop 4 lead decisions: after a pitch with none planned, the pitch weight follows the pitched source; Pitch size needed names where a pitch size is set
- `50478bf3` test: D72 d72-pitch-flow: phone targets toggle, clean-up undoes starts before un-checking Brew day
- `3236a173` fix: D72 Est. slurry lb header lines up with its values (tooltip on the header cell), 1.0 in the tooltip; the NEXT box checked at 1440 and 1300 px
- `8c7f980d` test: D72 No brew record: after Undo start, un-check Brew day and delete the batch

---

## Stop 5: the finished turn, Edit, and the wrap-up

### What changed

- **A1 Undo start restores No brew record (lead decision 3).** Start's `no_record_cleared` event now keeps the step and the
  approval in its payload (`step_id`, `by_id`, `at`). Undo start reads the `no_record_cleared` events after its own
  `started` event and puts the marks back on each step that is still checked off (`restore_no_record!/2`; an approver
  deleted since leaves none). The batch goes back to the state the approval left it in (Fermenting, its number). The
  `start_undone` event has `marks_restored`. History: "Undid the start; No brew record marks restored" on the turn, and
  "Turn 1: start undone; No brew record marks restored" on the batch (`TurnSentences.batch_text/2`). If Brew day was
  un-checked after the Start, there is no approval to put back. Undo start then sets a "brewing" batch with no other
  started turn to Planned and frees the number the approval gave (as un-checking Brew day does), so the stuck path ends
  deletable. This also covers turn 2's Undo start after turn 1's (the batch used to stay "brewing" too). A second Start
  clears the marks again. `d72-pitch-flow`'s clean-up order is kept as the order a brewer takes (either order works
  now; the comment says so).
- **A2 Nothing moves when the planned source loads (lead decision 4).** I chose to **reserve the space** rather than
  add the source to the schedule payload. The schedule payload would mean a pitch-weight computation per batch on every
  Gantt read. The Gantt batch dialog's field is always two lines: while loading, "…" plus an empty caption line; once
  loaded, the source line plus its detail on one line (`noWrap`, with the whole detail in a tooltip, tap-to-show on
  touch). Edit Batch shows its heading and a "…" line while loading (it used to show nothing until loaded). The batch
  page's Yeast section renders from the page payload, so nothing loads late there. `d47-qa-fixes:32` (M1) passes
  unchanged. `d72-pitch-flow` has a new box check: it holds `pitch_sources` back, reads a step date's box while the field
  is loading, lets the request go, then reads the box again (same `y`).
- **B3 The finished turn.** No timers. The header says "Brewed 07:02–11:52" (the turn's `started_at`–`finished_at`, Denver
  24-hour, `turn-brewed`). Edit has `aria-pressed`, and its label stays "Edit" (was "Done editing" while on). **Turn N+1 →**
  (`turn-next`) shows, or **Batch page** (`turn-batch-page`) on the batch's last turn. View-only people get them too.
  Layouts: desktop puts them in the header's right group in place of the timers; tablet puts them in row 2 (with the
  chip over Edit; row 2 also shows for view-only now); phone puts them on their own row under the people line. Stages
  are collapsed on open (as since Stop 1; L2's per-session memory still applies). Inputs are read-only until Edit. **The
  stage tag** (`Stage`'s new `tag`, `turn-stage-<id>-tag`): on a finished turn, the stage's readings with nothing
  recorded, and **its lines and salts never checked off** (the one other thing counted as missing): "1 reading not
  recorded · 2 lines not checked off". The kettle-fill grid isn't counted: it has a cell per bbl filled, most never used,
  and Lauter's summary already says "kettle fill 0 of 28 readings". Turn log, Notes and Later have no tag.
- **B4 Edit.** It sits on D66's `editing` state, through `linesEditable` / `canCheck` / `readingsOn`. It is per screen:
  the turn screen's body is keyed by batch and turn, so Edit, its dialogs and prompts never carry to another turn.
  Nothing is saved or shared. While Edit is on, the live refresh runs on the finished turn (§9). The edit guard (Stop 1)
  holds a refetch for a focused field or an open Correct dialog as it does on a turn in progress. **The brewhouse
  device:** before this stop, the first correction's code became the screen's hold (finish forgets the hold, so the
  first correction asked; later ones didn't). Now on a finished turn every write is "once": each correction asks for a
  code, and nothing becomes the hold. The dialog says "Records this correction as yours. Each correction asks for a
  code." Other devices get no Edit (`editable` false) and the server refuses as before. Edit shows only on a finished
  turn.
- **B5 ExUnit:** `d72_added_at_test` "a finished turn's corrections": a person (Turn log, History and the batch Log;
  still finished), the device with a code (as that person, on the device), and the device without one (422
  `staff_code_required`, nothing changed). No route changed, so there are no parity or route-matrix rows.
- **C6** `components/WidthReadout.tsx` deleted, with its mount in `main.tsx`. `useLayout.ts`'s comment no longer names
  `?w=1`. `impact.ts` now lists `useLayout` as a turn-screen area file (only the turn screen and `LineRow` import it).
- **D7 Reseed (`Seeds.Synthetic`).** `seed_planned_sources/1`, at the end of `seed_batch_recipes/2`: the [SEED] batches
  with a recipe, in id order. Altruism P1 → YB2 (D64's harvest, counted 1,200 M/mL), Enos → the [SEED] SL-1 Liquid Ale
  lot (2 pitchables, 7 bbl pitch size), Oktoberfest X1 → none. A missing source (no D64 reference data) logs a line.
  `heal_added_at/0` (the recipes stage) gives a check with no Added at its `checked_at`. The seed has no brewed turns,
  so this only heals DEV or local rows from before the Stop 2 migration or a restored snapshot. **No other D72 starting
  rows are seeded:** no brew-day salts, `turn_alarm` beyond the defaults, linked by, or bittering answers. Every §15
  scenario's spec makes its own. `setup/0` stays idempotent (setup twice, the same sources).
- **D8 `cleanup_temp/0`.** `delete_temp_brew_days/0`, after the checks that restrict them, deletes a `[TEST-TEMP]`
  batch's **brew-day salts** (`batch_recipe_salts` with `brew_turn_number`) and its turns'
  **`brew_turn_bittering_answers`** before the turns. **Pitches with linked by** go with their turns (cascade, and
  `linked_by_id` nilifies with a temp person). **Planned sources:** before tagged brinks and tagged lots are deleted, any
  batch that planned one has the column set to nil (the row stays). A `[TEST-TEMP]` batch goes with its source anyway.

### Tests

ExUnit 3,876 (Stop 4: 3,869; +7): `d72_flow_test` (the marks back after Undo start, a second Start clears them, the
stuck path ends Planned and deletable), `d72_added_at_test` (three finished-turn corrections), and the new
`seeds/d72_seeds_test` (the planned sources and idempotence, the Added at heal, `cleanup_temp` of every D72 row and
the [SEED] batch keeping its row). vitest 824 (`stages.test.ts`: the stage tag). `mix compile --warnings-as-errors`,
`pnpm typecheck` and `pnpm exec vite build` are clean. `pnpm lint` has 0 errors (682 warnings, +5 from the new
spec's locators).

Playwright: the new `d72-finished.spec.ts` (4 tests: desktop finished view, Edit on and off, and Turn 2 →; the device
at 800 × 1154 with a code per correction; the tablet turned at 1154 × 800; the phone at 360 × 780 with Batch page). It
passed twice at `--workers=4`. The A2 box check is in `d72-pitch-flow`. Every `d66-*` and `d72-*` spec, `d47-qa-fixes`,
and the Gantt check-off specs: 148 passed, twice, before the reseed and twice again on the fresh seed. Screenshots
(`test-results/`, per run): `finished-desktop.png`, `finished-desktop-edit.png`, `finished-tablet.png`,
`finished-tablet-code.png`, `finished-tablet-landscape-header.png`, `finished-phone.png`, `gantt-batch-dialog-loaded.png`.

Impact (`9d08c382`): `finished-turn-edit` (TurnHeader, TurnScreen, `stages.ts`, `Stage.tsx`, `brew_day.ex`, the
controller → `d72-finished`, `d66-brew-turn`, `d66-readings`) and `undo-start-no-record` (`brew_day.ex`,
`turn_sentences.ex` → `d72-pitch-flow`, `d66-brew-turn`, `d50-brewhouse-device`). `planned-pitch-source` now selects
`d47-qa-fixes`. `d72-finished` is under `turn-screen-shell`. Self-checks are green. A change to `BatchDialog.tsx` selects
the `production` project (with `d47-qa-fixes`) plus `brewery-board`, `ingredients` and `d58` and their solo projects.
A change to `TurnHeader.tsx` selects the same, plus `recipes`. **The reseed and `cleanup_temp`** (`synthetic.ex`) are
in SHARED (`${API}/seeds/**`): a change runs the full suite. An entry naming the file would narrow that, so there is
none.

### Open for the lead

- The lead reseeded local (2026-12-22, `mix rockcut.synthetic.setup`). On the fresh seed: `d72-finished` 4 passed, twice;
  the 148-test set passed, twice (Runs, 15:24–15:40).
- The test DB prints a migration-order notice during `mix test` (an older migration, `20261111100001`, ran after
  `20261222160002`); it predates this stop.

### Commits

- `cf1fa0a5` feat: D72 Stop 5 Undo start restores the No brew record marks its Start cleared (lead decision 3)
- `d5e75ef1` fix: D72 Stop 5 the planned pitch source keeps its height while loading in the Gantt batch dialog and Edit Batch (lead decision 4)
- `294e9e7d` feat: D72 Stop 5 the finished turn (Brewed 07:02–11:52, Turn 2 → / Batch page, stage tags) and Edit (pressed state, refresh while on, a code per correction on the device)
- `9ba9b6d0` chore: D72 Stop 5 remove the ?w=1 width readout
- `d3ba6818` feat: D72 Stop 5 reseed (planned pitch sources: YB2, the SL-1 lot, none; Added at heal) and cleanup_temp for D72's rows
- `54e46318` test: D72 Stop 5 d72-finished spec (desktop, the device with a code per correction, tablet turned, phone); the stage tag leaves out the kettle-fill grid
- `9d08c382` test: D72 Stop 5 impact couplings (finished-turn-edit, undo-start-no-record; planned-pitch-source selects d47-qa-fixes; d72-finished under turn-screen-shell)
- `b9868a73` docs: D72 Stop 5 COVERAGE section (§15 scenarios to specs and ExUnit; GAPs for the Stop 6 QA brief)

## Stop 6a: local QA fixes

The independent local QA pass (`d72_local_qa_report.md`) found 13 gaps. All 13 are fixed. Each fix has a test that
failed with the fix reverted and passes with it. No migrations. The API changes (gaps 8, 10, 13) are code only, so the
dev server's code reload picks them up.

### Local QA fixes

| Gap | Cause | Fix | Test | Commit |
|---|---|---|---|---|
| 1 (must) Targets "N under recipe" measured from the brand's 40 | `targetsText.ts` compared `ibu_projected` with the brand's `ibu_target` | Compares with `ibu_recipe`. Within tolerance it says "N under recipe, within tolerance" in green. The brand target keeps its own row. Neither the batch page nor the Brew Log shows an "under" figure, so Targets is the one place that does this calculation. | vitest `targetsText.test.ts` (5; 4 failed before) | `1a9e2e61` |
| 2 (minor) "Done" with lines and readings left; "all 1 lines in" | `chipsFor` gave every stage before Now a Done chip | Done only when `missingText` finds nothing (the kettle-fill grid left out, as in Stop 5's tag), else no chip. Applies before Now and on a finished turn. "the 1 line in" | vitest `stages.test.ts`; `d72-shell` chips | `11bbb5de` |
| 3 (should) After flame out, NEXT and the boil additions kept counting down | `dueAt` ignored a recorded flame out | No due time for a boil addition once flame out has a time: no countdown, no alarm, not NEXT | vitest `timers.test.ts` "after flame out…" (failed before) | `d7064b11` |
| 4 (should) Tablet controls under 48 px | MUI's dense sizes; the screen sized a few controls itself; MUI drops a menu item's minimum height from 600 px up, in a media query that outranks a plain one | `touchTheme.ts`: on the tablet layout the turn screen (its dialogs and menus too) gets 48 px buttons, icon buttons, toggles, menu items (in the same media query), inputs, checkboxes, radios and button links. The Targets caret, the unit button and the line's lot link are 48 on the tablet. | `d72-shell` tablet "every touch target is 48 px or more…" at 800 × 1154 and 1154 × 800 measures every control on the turn screen, the turn menu, History, a line menu, Change, Planned pitch source and Finish. Back is now asserted at 48 (was 40). 4 of 5 tablet tests failed before. | `26e4da19` |
| 5 (should) Phone Back with the turn menu open left the turn | The turn menu had no phone back entry | `usePhoneBackCloses` on the turn menu | `d72-shell` phone "Back with the turn menu (⋮) open…" (failed before) | `11ff4492` (test in `5a1cce4e`) |
| 6 (minor) Back → Not saved → Stay left the batch page's URL | react-router undoes a blocked Back with an async `history.go(1)`. The phone ConfirmDialog pushed its own back entry first, so the undo landed on it. | `useUnsavedWarning` opens the dialog only once the address is back on the page's own URL | `d72-shell` phone "Back with a reading not saved: Not saved → Stay…" (failed before); `d66-unsaved` 3/3 | `5a1cce4e` |
| 7 (should) Pitch form didn't open on a planned lot from Other strains | The strain default was the recipe's strain, so the planned lot wasn't in the list | `pitchStrainDefault`: a planned lot or brink of another strain opens the form on that strain | vitest `pitchStrainDefault.test.ts` (3); `d72-pitch-flow` "a planned lot of another strain…" (failed before) | `29af668f` |
| 8 (minor) "9095 billion" | The No record fallback printed `need.left` raw | `PlannedPitch.thousands/1` (now public) | `d72_pitch_weight_test` "…grouped (\"31,464 billion\")" (failed before) | `0598f7e3` |
| 9 (should) No live refresh while a reading had focus | The edit guard held the whole screen while a text field had focus or any line was unsaved | `useEditGuard` takes a merge. A background refresh applies the newest screen but keeps the focused reading and any Saving or Not saved line (`livePins.ts`). Only a dialog's focus holds the whole screen. | vitest `livePins.test.ts` (5); `d72-shell` refresh test (the other reading shows while typing) and "also here" (brewer2's phone typing, brewer1 checks a grain line, it shows within 15 s, the half-typed value kept); both failed before | `1b9809e3` |
| 10 (must) The bittering weight counted the turn's one-off swap | `offered_bittering` fed every checked line's alpha into the recipe line with the same id, swapped or not | Only a checked line still on the recipe's own ingredient and form counts. A this-turn-only swap gives the same weight as no swap. | `d72_carry_ins_test` "D72 Stop 6a gap 10…" (swap vs none: 0.85 vs 1.1 lb before, equal now; a swap alone doesn't ask) | `438da300` |
| 11 (minor) Make a draft said "scaled" | Old copy | "A new draft on the turn's recipe, with the amounts that turn used (skipped lines left out), not scaled." | `d66-batch-page` asserts it | `0b56fed2` |
| 12 (should) 7098: °P 14.22 shown as 14.2 | `GravityField` converted °P to SG on the screen and sent the SG with no unit, so the API stored `decimals: null`. Stop 0's test posted `unit: plato` directly, so it never saw this. | The field passes what was typed. `gravityReadingBody` sends `{value: "14.22", unit: "plato"}` for °P (SG unchanged); ".5" → "0.5" | vitest `gravity.test.ts`; `d66-readings` phone types 14.22 then 14.2 and History reads "14.22 °P (1.058) → 14.2 °P (1.058)" (failed before) | `4218bd94`, `17a93f49` (moved `typedNumber` to `lib/gravity.ts` for the react-refresh lint) |
| 13 (must) Undo start offered, then a bare "Forbidden" | The menu offered Undo start to everyone; the API (LEAD 4) allows only the holder or a Brewery manager | **Kept Matt's LEAD 4 rule.** The screen's `viewer.can_undo_start` (Authz; the device itself true) hides Undo start from anyone else. A refusal is a 403 `undo_start_not_yours` with "Only <holder>, who is brewing this turn, or a Brewery manager can undo its start." Any bare 403 on the turn screen reads "You can't do that on this turn. Ask a Brewery manager." | `authz_parity/brew_turn_test` "undo_start parity" (brewer1 holder, breweryMgr, owner shown and 200; floater, splitRole hidden and 403 with the sentence; device true); `d66_brew_day_test`; vitest `turnText.test.ts` (3); `d66-brew-turn` "another member's turn: no Undo start…" | `294dabc1` |

**Choices.** Gap 1: the recipe only. The brand target stays in its own row, and "within tolerance" is green. Gap 13:
Matt's LEAD 4 rule stands (the holder or a Brewery manager). The UI follows the API, not the other way round. On a
turn the device holds, a person other than a Brewery manager doesn't see Undo start, which is QA's brewer1 case.

**Not changed:** the "Not saved: Network Error" wording QA noted under gap 6 (Axios's message, not a gap). Two turns
at once, and timers following the turn on screen, are untouched (the brief). `holdsGuard` in `useLiveRefresh.ts` is
no longer used by the turn screen; it stays exported for now.

## Stop 6b: local QA fixes, round 2

QA recheck 1 (`d72_local_qa_recheck1_report.md`) found gap 9 not fixed reliably and six new gaps (14–19). Matt: fix
everything left. Each fix has a test that failed with the fix reverted and passes with it. Gap 12 needed a migration
(`20261222230001`, committed alone in `f45a2920`); the lead ran it on the local dev DB before its code (`d6cb0caf`).

### Local QA fixes

| Gap | Cause | Fix | Test | Commit |
|---|---|---|---|---|
| 9 (should) another person's check didn't show on the phone (3 runs of 9) | **The refresh itself applies** (instrumented: `q.data` and the screen both had the check on the first 12 s re-read after it, with a reading focused, a held Saving POST and a Not saved line; the device's checks with a staff code show in all three boil states, 6 of 6 and 30 of 30). **The trigger I could reproduce:** Now is the last stage where anything happened, so another person's check or reading in a later stage moves it, and the stage the viewer had open only because it was Now (open by default, never tapped) closed under them, hiding that person's next change. QA's failing runs had "an auto-opened Post Boil", and QA's `openStage` doesn't tap a stage that is already open, so the old Now (Boil) was open by default only. The (b) timing QA saw (the check appeared when the phone's own save returned) wasn't reproduced. | `keptOnMove` (`stages.ts`): while the screen is open, a stage that was Now stays open when Now moves on (the person's own close still wins; a reload starts from the defaults). | `d72-shell` phone "when someone moves Now on, the stage that was Now stays open…" (failed before: Boil closed); "the device's checks show on the phone within 15 s, all stages open, not boiling / boil running / after flame out" (QA's shape: the device with a code, a focused half-typed reading, a held POST, an aborted one); vitest `stages.test.ts` "keptOnMove" (2) | `81d68b21` |
| 12 (should) SG typed 1.0577 logged as "14.2 °P (1.058)" | The screen sent an SG reading as the 6-place SG with no unit (only °P went as typed), and the API kept the digits typed for °P only | The screen sends SG as typed with `unit: "sg"`. The reading keeps `typed_unit` ("plato" / "sg") and, for SG, the digits typed; the event carries `typed_unit` / `old_typed_unit`. The Turn log, History and batch Log (all `TurnSentences`) say "1.0577 (14.2 °P)" (at least 3 places), the Brew Log "1.0577 SG" (its fill rows too). °P as before; a reading sent with no unit, and every reading before the migration, shows in °P. | `d72_turn_sentences_test` "SG typed 1.0577…" (failed before); `d66-readings` phone (switched to SG, 1.0612: failed with the screen reverted, "→ 15.0 °P (1.061)"); vitest `gravityReadingBody` | `f45a2920` (migration), `d6cb0caf` |
| 14 (minor, Matt: stays at the recipe) a this-turn Change moved Recipe expected (36.4 → 31.5) | Recipe expected and the Brew Log header were calculated from the turn's view, which applies the turn's overrides | `TurnCalc.recipe_calc/5` and the Brew Log's `recipe:` read the turn's lines **without its overrides** (`BatchCopy.view(…, overrides: false)`), the lines added on brew day left out, lots as recorded (as before). Only when the turn has an override; else the same Calc. | `d72_carry_ins_test` "D72 Stop 6b gap 14…" (Recipe expected IBU, OG, ABV/SRM and volume unchanged by a this-turn Change, the Brew Log IBU unchanged; a `:batch` edit moves both; each half failed before) | `ae2fef29` |
| 15 (should) title link 286 × 23, Turn on 69 × 44 | The link is inline text (only as tall as the font); the banner set 44 px itself | Tablet: the link is an inline-block 48 px tall (clipped with an ellipsis). The banner's Turn on and Dismiss are 48 px everywhere (a shared block). `smallTargets` now measures everything focusable, with an interactive role, or clickable (`cursor: pointer`, not inherited from a clickable parent), with no exceptions; the touch test turns the bell on so the banner is there. | `d72-shell` tablet "every touch target is 48 px or more…" (before: `turn-batch-link 540x23`, `turn-alarm-tap 69x44`, exactly QA's two) | `b188dbf9` |
| 16 (should) Brew Log "Pitch · QA72r-D · 2 pitchables" for a planned QA72r-L lot | The row's label was the recipe's yeast line; the target the amount only | The planned source (and a pitched one, with none planned) carries its strain (`PlannedPitch.sheet_name/1`, named as the recipe's yeast line is); the row reads "Pitch <that strain>" with "2 pitchables from QA72r-L lot YL1" / "28.0 lb from YB1", as the turn screen says it. The Brew Log's other yeast field, the "Pitched" row, already named the pitch's own strain; no header field names the yeast. | `d72_pitch_weight_test` (the pitchables lot of another strain than the recipe's, the brink, the pitched brink; 3 failed before) | `2710b488` |
| 17 (minor) "2610 lb on hand" | `num`/`plain` printed `String(n)` | `num` (turn screen) and `plain` (batch page) group with `toLocaleString('en-US')`; fields start from `numEntry` (ungrouped). The API's Brew Log and Turn log sentences group through `RockcutApi.NumberText.group/1`. | vitest `d72Stop6b.test.ts` (3); `number_text_test` (doctest; "Changed Pilsner: 2,600 → 2,610 lb", failed before) | `461628d1` |
| 18 (should) the Yes draft at 1.85 lb still expects HA1 12 %, suggests 2.33 lb | The draft copied the version; nothing recorded which lot the weight was sized for | `TurnCalc.bittering_lots/2`: each recipe hop line the turn checked at another alpha, with the lot its check drew most from; `Recipes.bittering_draft/4` sets those as the draft lines' preferred lots (lines are now copied in id order, which pairs them). A split check takes the lot drawn most. | `d72_carry_ins_test` "the Yes draft prefers the lot the weight was sized for; its calc has no new suggestion" (failed before) | `ae4b0092` |
| 19 (minor) "null done 3 days late" | Finish's `check_off` used the step's own `name` (nil for a template step) | `Steps.name/1`, as the header's `brew_day_step` does | `d66_brew_day_test` "finish lists what's missing…" (the name, failed before) | `7298c518` |

**Gap 14 answers.** The Recipe expected row shows the **batch's recipe**: the turn's own lines (its version, the batch's
copy of it) without the turn's overrides. The Brew Log's IBU line ("36.4 calc on 40.0 brand target") shows the same
figure, and so do its other header figures (OG, SRM, ABV). How they're told apart: a Change… with **This turn** or
**Remaining turns** writes an override for those turns (`BatchCopy.change_line` scope `:turn` / `:remaining`), which
Recipe expected ignores; **Edit on the batch recipe** writes the batch's copy itself (scope `:batch`), which is the recipe
for that batch, so Recipe expected follows it. Not changed: the lots as recorded still feed the recipe figure (as since
D66 gap 12); the brand row and the sugar offer's target are as before.

**Process note.** A committed migration not yet run makes Phoenix's `CheckRepoStatus` refuse every request on the
running dev server. I moved the file out of the working tree until the lead restored it and ran it (one of my runs
failed in that minute: Runs, 23:38).

## Stop 6c: local QA fixes, round 3

QA recheck 2 (`d72_local_qa_recheck2_report.md`) held every Stop 6b fix and found gaps 20–25. Matt: fix all six, gap 20
included (`prompts/d72_builder_brief_qa_fix_3.md`). Each fix has a test that failed with the fix reverted and passes with
it. No migration.

### Local QA fixes

| Gap | Cause | Fix | Test | Commit |
|---|---|---|---|---|
| 21 (must) a Change to 1,250 logged "390 → 1 lb" | Stop 6b's grouping reached the event: `TurnSentences.change_fields/2` stored each field through `num/2`, which now grouped, so `after.amount` was "1,250"; the sentence parses it again (`Float.parse("1,250")` = 1). Every other `NumberText.group/1` use writes display text only (the Brew Log's cells, the sentences). In the UI, the Brew Log's `usedText` compared the API's grouped words with `Number()` (NaN at 1,000 or more), so a line used as planned printed "1,250.0 (plan 1,250.0)". | The event stores plain numbers (`bare/2`, `num/2` without grouping); grouping only when the sentence is written (the before amount and minutes too). A Stop 6b event stored "1,250" still reads whole (`parse/1` drops the commas). `usedText` compares without commas. | `d72_turn_sentences_test` "D72 Stop 6c gap 21: Change… to 1,250 and 9,500…" (payload, History, batch Log) and "an event stored grouped (Stop 6b) still reads whole" (+ 12,500 g), both failed before; vitest `d72Stop6c.test.ts` `usedText` (failed before); `d72-lines` "gap 22…" checks the Turn log's "200 → 1,250 lb" | `687c6b88`, `f8cff76a` |
| 22 (must) after a Change the check field kept the old amount; Check drew it | `TurnLineRow` set its fields from the plan once (`useState`), and the row isn't remounted by a Change (its key is the line's) | The row follows the shown plan (planned amount, pack size, preferred lot): when it changes, a field the person hasn't typed in (amount; sacks + loose as one; a lot they haven't picked) takes the new value. The same for a salt row's amount. | `d72-lines` desktop "gap 22: after a Change, own or by refresh…" (own 2 → 2.5, then brewer2's 1 → 1.25 and grain → 1,250 by the live refresh with loose lb typed and kept; Check posts 2.5 and 1.25). Failed before: field "2", not "2.5" | `2e2ef240` |
| 25 (must) an amount-only correction of 0.3 HA1 + 0.7 HA2 → 1.1 all HA1 | `BrewDay.correct_draw!` with no lots given started from the lot the check drew first and drew the whole amount in use order (the dialog's Lot field is "Use order", so only `amount` was sent) | **The rule as built:** with no lots given, a check drawn from 2 or more lots keeps them: each lot's share × new / old amount, rounded to 2 places (whole for each, tablets, bricks, pitchables), the rest on the lot drawn most (the first such, by first movement); a part that was Source needed scales with it. The shares are drawn as given lots that never spill (`share: true`): a lot short of its share refuses with "Lot HA1 has 1 lb on hand, less than its share of the new amount (1.99 lb). Pick the lot to draw from." A check of one lot is as before. The dialog's Lot reads "Same lots, scaled" and shows "Draws HA1 0.33 lb + HA2 0.77 lb: the same split, scaled." before Save (`scaledSplit` in `brewDay.ts`, the API's `BrewDay.scaled_split/2`); a share over what the lot has (on hand + this check's draw) shows the same sentence and Save waits for a pick. The Turn log: "Changed Hop A: 1 lb HA1 + HA2 → 1.1 lb HA1 + HA2". | `d72_turn_sentences_test` "D72 Stop 6c gap 25: an amount-only correction of a split check…" (1.5 → 1.1 = 0.73 + 0.37, stock, the sentence, the refusal leaves the check, a picked lot) and "the scaled shares, pure" (QA's two splits, thirds, one lot in two places, pitchables, Source needed, one lot); vitest `scaledSplit` (5); `d72-lines` "gap 25…" (the dialog line, the saved split, History, the short-share warning). All failed before. | `08c84158` |
| 24 (should) 0.49 HA1 + 0.51 HA2: the Yes draft 2.05 lb reads 42.6, suggests 1.87 | The offer sized the weight at the split's blended alpha (13.5 %); Stop 6b's draft carries the lot drawn most (HA2, 15 %) | `TurnCalc.changed_hops/3` takes the alpha of the lot the check drew most (the draft's lot), the blend only when that lot has none. The prompt's N, the Yes and the draft's weight are the same number. A split drawn most from the recipe's own lot doesn't ask (its weight already fits). | `d72_carry_ins_test` "gap 24: after a split (0.49/0.51, 0.3/0.7) or one lot…" (0.735/0.765, 0.45/1.05, 1.05/0.45 and one lot: the draft's lot, its weight, no suggestion; failed before) | `68e2db30` |
| 23 (minor) "Total grist 1,250.0" under "390.0 (plan 1,250.0)" | The total was the sheet's (the turn's view: the plan) | On a recorded turn the total follows the rows: each grist row's used lb where checked, its planned lb where not (`TurnBrewLog.total_grist/3`; the sheet's own total if a row's line isn't on the turn). The Brew Log's only other total, Total IBU, is the turn's actual IBU from the checked hops (as its rows). | `d72_carry_ins_test` "D72 Stop 6c gap 23: Total grist" (380.0; 1,250.0 after a Change; 390.0 once 390 is checked; failed before) | `f8cff76a` |
| 20 (minor) device app bar: Open navigation 40 × 40, Sign out 73 × 31 | MUI's default IconButton and small Button | **On a shared device** (`user.kind === 'device'`, not a coarse pointer: a personal phone sign-in keeps its look): Open navigation, Expand navigation and Sign out (button and icon) are at least 48 × 48. The bar is `App.tsx`'s AppBar: **every signed-in page for every person and device** renders it; the change is only on shared devices (Tablet-1, Tablet-2 and Brewery Test 1, on every page they reach). | `d72-shell` tablet "on the brewhouse device the app bar's controls are 48 px or more" (portrait and landscape; before: `BUTTON 40x40`, `device-signout 73x31`, exactly QA's); `devices/device_header` now expects Sign out 48 px tall (was ≤ 36, "one line") | `3b03508d`, `8a96c581` |

**Not changed.** 12,500 lb on one line can't be saved (the 10,000 lb line limit), so the tests use 1,250 and 9,500 lb
on a line and 12,500 in a unit that allows it (g). The CorrectDialog's single-lot pick is the way to choose lots when a
share is short (no split picker in the dialog); the line's own "Change lot or split lots…" is unchanged.

---

## Stop 6d: local QA fixes, round 4

QA recheck 3 (`d72_local_qa_recheck3_report.md`) held every Stop 6c fix and found gaps 26–31. Matt: fix 26, 27, 28, 29
and 31; gap 30 (48 px targets on the brewhouse device outside the turn screen) goes to the backlog (task 7165) and is
not touched (`prompts/d72_builder_brief_qa_fix_4.md`). Each fix has a test that failed with the fix reverted and passes
with it. No migration (the gap 29 specs ride on the existing `finished` event's payload).

### Local QA fixes

| Gap | Cause | Fix | Test | Commit |
|---|---|---|---|---|
| 26 (must) a Change on Whirlfloc (auto, 16 each) saved 18 but planned, logged and drew 16 | Not a design rule: D68 §5.10 says an auto process aid "is replaced if the brewer types one". A turn's own amount is an override on the batch's copy, but `BrewDay.turn_lines/2` planned every auto line at `Calc`'s auto amount (D66 gap 1), whatever the turn set. So the shown line didn't move, `TurnSentences.change_fields/2` found nothing to log, and the field (and Check) kept 16. The batch's own recipe (scope batch) already worked: `put_amount` sets `auto` false. | `BatchCopy.apply_override/2`: a turn that sets its own amount makes the line not auto on that turn. Every reader goes through it, so the turn screen, the batch page, the Brew Log's additions and Need all take the amount typed, This turn or All remaining turns; the other turns stay calculated. **The same shape elsewhere:** every other override field (product, lot, Use, minutes) is applied as stored; I checked each line kind the dialog is offered on (grist, hops, sugar, process aid, spice) with a This-turn Change of amount: each plans what was typed. Salt rows have no Change. | `d72_stop6d_test` "gap 26…" (This turn: planned 18, turn 2 still auto, the event 16 → 18, the Brew Log 18, Need = 18 + auto, the check draws 18 from WF-1; All remaining turns; the batch's recipe; every line kind on the turn). Failed before: planned "16" | `c800da3c` |
| 29 (must) finishing a turn moved Recipe expected IBU onto the lots drawn (E1 24.7 → 27.6) | Recipe expected (`TurnCalc.recipe_calc`, the Brew Log's `tinput`) read the Calc input through `with_recorded/2`, which on a **finished** turn puts the drawn lots' specs on every checked line (D66 local QA gap 12, for the actual figures). Gap 14 only took out the turn's overrides. | Finish keeps `recipe_specs` on the `finished` event: the lot specs of the turn's lines without its own changes (`BatchCopy.view(overrides: false)`), as they stood at Finish. Recipe expected on a finished turn reads the recipe's lines at those specs (`TurnCalc.with_recipe_lots/2`): the Targets row (IBU, OG, ABV, SRM, volume) and the Brew Log header (IBU calc, OG, SRM, ABV, and the water, kettle fill and steps that come from the same targets). It never reads the draw, nor later stock. An open turn is as before. The actual figures (Turn, Projected, the Brew Log's "actual") still follow the lots. A turn finished before this fix has no `recipe_specs` and falls back to its kept `specs` (the same unless it had a Change of lot). | `d72_stop6d_test` "gap 29…": a lot of other alpha (bittering all from H-15) and a split (whirlpool 0.3 H-12 + 0.7 H-15): the same figures open and finished, the actual above the recipe, the open turn 2 the same; and a Change of lot this turn, then finished. Failed before: IBU 31.6 / 30.0 against 25.8 | `fa6c8c0e` |
| 27 (minor) Gypsum 2 oz read "planned 0.13 lb" (field 0.125) and "0.125 lb" on the batch page | A salt line took its product's unit (Water Salts products are lb only, `Catalog`), so the turn screen, its field, the check, the logs and the batch page converted the recipe's oz to lb | Salt lines are in **oz**, the recipe's unit (D66 §5.2): planned, the field, the check (`unit` oz), the Turn log and History, the batch page. Each line carries `stock_unit` (the product's, lb); the draw converts to it, so the movements stay in the lot's unit (2 oz = 0.125 lb). Everything that shows a check's lots (the check's JSON, the batch page, the corrected sentence, gap 25's scaled split) reads them in the check's unit through `BrewDay.drawn/2`. A salt check stored in lb before this fix still reads in lb, and a correction makes it oz. | `d72_stop6d_test` "gap 27…" (the screen's unit and planned 2; the check's lot amount 2; the `checked` event 2 oz; stock −0.125 lb; Correct to 3 oz, stock −0.1875; the batch page row in oz, its lot 3). Failed before: unit "lb" | `c97e86d0` |
| 28 (minor) the split check's Correct dialog: the Lot field blank | `LotSelect`'s first choice is `AUTO`, the empty string, and an MUI select shows an empty value as blank | The select shows it (`displayEmpty`, the label shrunk): "Same lots, scaled" on a split check's Correct…, "Use order" in Change… and the lot picker. `LotSelect` is the turn screen's only (Correct…, Change…, the lot picker). | `d72-lines` desktop "gap 28: the Lot field shows…" (both). Failed before: the field's text a zero-width space | `314120ad` |
| 31 (minor) typing in Change…'s Hop / Product field snapped back to the line's product | **Made in D66** (`46566061`, local QA gap 3 / 6896, Change… swaps product and Use); D72 only moved it (`ee2b4472`, the TurnPage split). `useRecipeCatalog` builds its options afresh on each render, so the Autocomplete's value is a new object whenever the turn screen re-renders (the 12 s live refresh) and MUI resets the typed text to the value's label; the list then filters to that one product. | `useOptionInput` (`pages/batches/turn/`) keeps the typed text until a pick, a close or leaving the field. Add line's product field had the same shape once a product is picked and uses it too. `useRecipeCatalog` is shared with the recipe editor and the batch recipe editor and is unchanged; nothing outside the turn screen changed. | `d72-lines` desktop "gap 31: the Hop field in Change… can be searched…" (types "gap31 Zeta", waits for a live refresh, one match, picks it, History "now … Zeta … T90 Pellet"). Failed before: the field back to the line's hop | `326b4397`, `812dd1b0` |

**Not changed.** Gap 30 (backlog 7165). The pitch weight's target OG (`TurnPitches`, `TurnCalc.target_input/3`) still
reads the recorded lots on a finished turn; it isn't part of Recipe expected and QA didn't raise it.

---

## Stop 6e: local QA fixes, round 5, and the Brew Log changes

QA recheck 4 (`d72_local_qa_recheck4_report.md`) held gaps 26–29 and 31 and found gap 32 (must-fix) and gap 33 (minor).
Matt then decided the Brew Log changes below (2026-12-23, in chat with the lead; the mock
`reference/d72_brewlog_full_page_mock.html`, "Proposed"). Brief: `prompts/d72_builder_brief_qa_fix_5.md`. Each change has
a test that fails before it (the gap 32 tests with the fix reverted: open IBU 13.78 at the recipe's lot against the
finished turn's, % extract 81.5 %; the new Playwright spec against the old page: "8.5  •  8.5"). One migration,
committed alone; the lead ran it.

### Gaps and decisions

| Item | Cause or decision | Change | Test | Commit |
|---|---|---|---|---|
| 32 (must) an open turn's actual IBU and % extract ignore the grist lot drawn until Finish | The hop IBUs (`TurnCalc.hop_ibus`) ran at `c.gravity`, from the Calc input through `with_recorded/2`, which puts the drawn lots' specs on checked lines **only once the turn is finished** (D66 gap 12, decision 8). An open turn's OG already followed the draw (`Ledger`), its IBU and the Brew Log's extract didn't. | `TurnCalc.with_drawn/2`: the lots of the turn as planned, open or finished (a checked line's drawn lots, weighted; an unchecked line's expected lot; on a finished turn, as `with_recorded/2`). The hops' IBU runs at that input's gravity (all lines, the brew-day ones included, as the Brew Log's calc), so Calc and Act agree when nothing differs; their planned IBU stays the target's. The Brew Log's input is `with_drawn/2` too (extract, header). Finish changes no number. | `d72_stop6e_test` "gap 32…" (2 tests) | `7e591b2e` |
| §1 Calc vs actual | Matt 2026-12-23: Calc = the turn as planned (its Changes, its lines added on brew day; the recipe's expected lot on an unchecked line, the lots drawn on a checked one; a lot pick not yet checked doesn't count). Act = what went in. The turn screen's Recipe expected row stays the batch's recipe. Replaces Stop 6b's choice to hold the Brew Log header at the recipe. | `BrewLog.build/3`'s header from `c` (the sheet's input), not the targets; the steps' targets, the water and the kettle fill stay the recipe's (`opts[:recipe]`, `opts[:recipe_input]`). | `d72_stop6e_test` "§1–2…"; updated: `d72_stop6d_test` gap 29 (the log figures now follow the draw, the same open and finished; Recipe expected unchanged), `d72_carry_ins_test` gap 14 (the log's calc = the turn's projection after a this-turn Change), `d66_readings_test` gap 15 (the header's Calc OG rises with the accepted sugar; the steps' OG target and the pitch don't) | `7e591b2e` |
| §2 the header | Matt 2026-12-23 | "Calc OG & Effective OG (°P)" `9.9  •  9.9 on 10.8 brand target` / ", no brand target" (`og`, `eog` without °P; `eog_target`); IBU unchanged; "Calc Color (SRM)" `3.1 on 5.0 brand target` / ", no brand target". ABV from the same calc (no ABV row on the sheet, as before). | vitest `d72Stop6e.test.ts`; `recipes_api_test` B; `d72-brew-log`, `recipes/brew-log` | `7e591b2e`, `e336fad6` |
| §3 Effective OG target | Matt 2026-12-23. **Range 0–40 °P** (40 °P = SG 1.179, past any beer; no decimals rule, as the other targets). | Migration `brands.target_eog`; `Brand` changeset; in `CalcInput`, `NeedInput` and `Calc`'s brand map; `Calc` targets `eog` and the flag `off: "eog"` beyond ± 1.0 °P of the recipe's Effective OG; brand JSON; Brand dialog and page "Target Effective OG (°P)" (the lead keeps this label for now, asking Matt); `SummaryBar`: on the Effective OG row when it shows, else on OG, gold when off. | `d72_stop6e_test` "§3…"; `d72-brew-log` "the brand's Effective OG target…" | `a3ddceee`, `7e591b2e`, `e336fad6` |
| §4 hops table | Matt 2026-12-23 | Two-row header (IBU over Calc and Act, 9 px, together one row); widths 26/23/20/15/8/8 %; `calc_ibu` per line from the sheet's calc (dry hops none); Act = `recorded.ibu`; Totals: `hop_total_lb` (used where checked, else the plan, dry hops in; places from the rows), Calc = the header's calc, Act = the header's actual. Also on a recipe's own sheet (Act blank). | `d72_stop6e_test` "§4…"; `recipes_api_test` B; `d72-brew-log`, `recipes/brew-log`, `d66-batch-page` | `7e591b2e`, `e336fad6` |
| §5 ✓ marks, additions | Matt 2026-12-23 | A ✓ at the left edge of each checked amount (grist Lb, salts by step, additions Amount, hops Lb), the number right-aligned; none on totals. A sugar's amount used formatted as its plan (`22.0 (plan 20.0)`). Additions 36/14/28/22 %. When: `Kettle • 15 min`, `Ferm • day 6`, `Kettle`, `Ferm`, `Flame out`, `Whirlpool`, `Mash` (`BrewLog.addition_when/1`, public; a recipe-less turn's added lines use it too). | `d72_stop6e_test` "§5 and gap 33…"; `recipes_api_test` B; `d72-brew-log` | `7e591b2e`, `e336fad6` |
| 33 (minor) the salts table shows the plan, not the amount checked | `TurnBrewLog.fill/3` filled grist, hops and additions but not salts | Each salt row carries `salt_id`; `fill_salt/2` puts the checked oz by step (`recorded: %{"mash" => "2.5"}`); the cell reads `2.5 (plan 2.0)` with its ✓. | `d72_stop6e_test` "§5 and gap 33…"; vitest `saltText`; `d72-brew-log` | `7e591b2e`, `e336fad6` |
| §6 steps | Matt 2026-12-23 (changes D68 §7 "Rest pH after the first") | No addition rows in the steps (`additions_at/2` removed). Each rest or mash step: one "Temp / pH" split row (`rest_<n>_temp`, `rest_<n>_ph`), the temp target at the right; the first rest has a pH. **The turn screen** needed only the row: `reading_spec/1`, the reading validation and the log words already took `rest_1_ph` (rests 1–20); `reading_rows/4` now gives Rest pH after Temp for every rest (label "Rest pH", as before for rests 2+). Kettle fill: G-grav, G-pH, K-grav, K-pH, the values moved with them. **The turn screen's fill is pH first** (Grant pH, Grant gravity, Kettle pH, Kettle gravity): not changed; the lead is asking Matt. | `d72_stop6e_test` "§6…"; `recipes_api_test` B; `d67_recipe_additions_test`; `d66_batch_page_test`; `recipes/brew-log`, `d72-brew-log` | `7e591b2e`, `e336fad6` |
| §7 fit | | See "Fit" below. | `recipes/brew-log` (A, B, the longest shape: one page), `recipes/stop7` (the 37-line and 2-page shapes), `d66-batch-page`, `d72-brew-log`, `d72-pitch-flow` (`data-fits`) | |

**Fit.** Every seeded recipe's sheet is one Letter page (measured on local, turns 1 and 3, recipe sheets): the tallest,
[SEED] Sample Bramble IPA, Enos and Oktoberfest (32 step rows, 7 kettle fill rows, 4 hops, 2 grains, 3 additions), fit at
23 px rows; Altruism and Sample Trail Pale at 24 px. The right column lost the addition rows (6 on Bramble IPA) and a
row per rest after the first (2 on a three-rest mash) and the left column gained the hops' Totals row, so no sheet that
fitted before stops fitting: the right column was the tall one. `recipes/brew-log` "the longest shape" (6 grains, 10
hops, 4 additions, three rests) still fits one page; `recipes/stop7`'s 37-line shape is one page and its longer shapes
still go onto 2 pages (Runs). Height only: the hop cells clip at their new widths (below).

**Open for the lead: the hop columns clip.** At Matt's widths (Lot / AA 26 %, Hop 23 %, was 32 % and 30 %) a long hop
line doesn't fit its cell even at the 6 px floor, so it is cut off, and `recipes/brew-log`'s "nothing overflows" check
fails on all five seeded recipes (4 tests, both rounds). Measured at 6 px: the Hop cell is 91 px and "[SEED] Sample
Columbus T90 Pellet" needs 107 (16 over; Mosaic Whole leaf 9 over); the Lot / AA cell is 103 px and "[SEED] Sample Columbus
T90 Pellet · 15.0% AA" needs 138 (the seed's lot numbers are the product names). Not only the seed's prefix: the hop
reference's "Hallertau Mittelfrüh T90 Pellet" is as long as "[SEED] Sample Mosaic Whole leaf" (31 characters, 9 px over).
I kept the widths and the check as they are. Ways out, for Matt: widen Hop and Lot / AA again from Lb (20 %: "✓1.1 (plan
1.0)" needs about 15 %) and When (15 %), e.g. 30 / 27 / 16 / 11 / 8 / 8; or let the Hop cell drop the form when it can't
fit; or accept a cut-off long name (and drop the check for those cells).

**Not changed.** The Water (ppm) block still follows the plan (QA noted it under gap 33; not in the brief). The turn
screen's kettle fill order and the brand field's label (the lead is asking Matt). The ABV shows nowhere on the sheet, as
before (the API carries it).

### Lead decisions 1: the hop columns (Matt, 2026-12-23)

`prompts/d72_lead_decisions_6e_1.md`: keep the widths; the hop form short on the Brew Log only; no "AA" in the lot
text; then the fit. Asked during the work (the Lot / AA cell still clipped with the seed's lot numbers, which were the
product names): the lead said give the synthetic seed's hop lots short numbers shaped like real ones, and add a check with
the longest real lot number on local.

| Item | Cause or decision | Change | Test | Commit |
|---|---|---|---|---|
| 1 widths | Matt 2026-12-23: Lot / AA 26 %, Hop 23 %, Lb 20 %, When 15 %, Calc 8 %, Act 8 % | None (as Stop 6e) | `recipes/brew-log` "nothing overflows" | |
| 2 the hop form short | Matt 2026-12-23: Brew Log only, "T90 Pellet" → "T90", "Whole leaf" → "Leaf", "Cryo" as it is; the form stays "T90 Pellet" everywhere else, no data change | `BrewLog.short_form/1` and `hop_name/2` (public), used by the hop table's rows (`hops/2`) and a recipe-less turn's added hop lines (`TurnBrewLog`). The steps print no hop since Stop 6e §6; the notes are the brewer's own text, untouched. "Extract" stays "Extract". The Hop cell gets the test id `brew-log-hop-<i>-hop`. | `d72_stop6e_test` "lead decisions 1…" (2, failed before: `short_form/1` undefined; "Citra T90 Pellet"); `d72_line_names_test` (the sheet's "Hop A T90"; the turn screen, History, Need and flags keep "T90 Pellet"); `recipes_api_test` B; `d72-brew-log` "a turn part-way…" (`/ T90$/`), `recipes/brew-log` (every seeded sheet: no "T90 Pellet" or "Whole leaf" in a Hop cell) | `f3da0ff4`, `fe58b6c6` |
| 3 no "AA" | Matt 2026-12-23: "HA2 · 15.0%", the header says "Lot / AA" | `BrewLog.hop_lot/1` (the expected lots) and `TurnBrewLog.fill_line/3` (the lots drawn). The turn screen's lot text keeps "% AA". | `d72_stop6e_test` "lead decisions 1…" (open "H-12 · 12.0%", checked "H-15 · 15.0%"); `d66_batch_page_test`; `recipes_api_test` B; `d66-batch-page`, `d72-brew-log`, `recipes/brew-log` (no "% AA" in a Lot / AA cell) | `f3da0ff4`, `fe58b6c6` |
| 4 the seed's hop lot numbers | The lead, 2026-12-23 (asked): the sample recipes' hop lots were named after the product ("[SEED] Sample Columbus T90 Pellet · 15.0%" needed 129 px of the 103 px cell at 6 px, 12–26 px over on 4 of 5 recipes) | `Samples` names a hop lot `SMP-<variety>-24<form>` (01 T90 Pellet, 02 Cryo, 03 Whole leaf, 04 Extract): SMP-COL-2401, SMP-CAS-2401, SMP-MAG-2401, SMP-CIT-2401, SMP-CIT-2402, SMP-MOS-2403. No tag in the number: the clean-up finds a lot by its tagged product. Grain lots keep their names (they fit). Synthetic seed only (local and DEV); the lead reseeded local at `8bbe13bb`. | `recipes_api_test` "each line's key stats…" and B (the four hop lots of B, failed before), `seeds/synthetic_test` "[SEED] recipes…" | `8bbe13bb` |
| 4 the longest real lot | The lead: "ERH.MAG.20241209 · 12.0%" (16 characters, the longest real lot number on local) | None needed: it fits its cell at **7 px** (103 px) | `d72-brew-log` "the longest real-style lot…" (failed before on "… · 12.0% AA"; annotation `long-lot-font`) | `7a81e168` |

**Fit (lead decisions 1).** Measured on local at the new widths, every seeded recipe's turn-1 sheet, before the reseed
for the Hop cells and after it for the Lot / AA cells. **The smallest font a hop or lot cell needs is 6 px**, the floor:
the Hop cells "[SEED] Sample Columbus T90", "… Cascade T90" and "… Magnum T90" just fit at 6 px (91 of 91 px); "… Mosaic
Leaf" 6.5 px; "… Citra T90" and "… Citra Cryo" 7 px. The real hop reference's "Hallertau Mittelfrüh T90" (9 px over as "… T90 Pellet")
fits the Hop cell at 8 px, the most measured (put in a seeded sheet's Hop cell; no seeded recipe uses it). The Lot / AA cells with the short seed numbers
("SMP-COL-2401 · 15.0%") and the longest real lot ("ERH.MAG.20241209 · 12.0%", 7 px) fit with room. Every seeded recipe
is still one Letter page (`data-fits` true on all 5; the row heights as in "Fit" above: the change is in widths, not
rows), and `recipes/brew-log`'s longest shape too. `recipes/brew-log` records the smallest hop or lot font of each sheet
it prints as the `hop-font-min` annotation.

**Settled by Matt later the same day** (from the lead's file, nothing to change): the brand field stays "Target
Effective OG (°P)"; the turn screen's kettle fill stays pH first (only the Brew Log is gravity first); Calc OG rising
after an accepted sugar top-up follows the calc rule; Water (ppm) unanswered, stays on the plan.

### Commits

- `a3ddceee` feat: D72 Stop 6e brands.target_eog (migration)
- `7e591b2e` fix: D72 Stop 6e gap 32, gap 33 and the Brew Log calc rule on the API
- `e336fad6` feat: D72 Stop 6e Brew Log header, hops Calc / Act, ✓ amounts, steps and the brand's Effective OG target
- `80cd0976` test: D72 Stop 6e d72-brew-log spec, brew-log and d66-batch-page to the new sheet
- `f5288942` docs: D72 Stop 6e spec text (Brew Log header, hops table, Temp / pH rows, kettle fill order)
- `f3da0ff4` fix: D72 Stop 6e lead decisions 1, the Brew Log's hop form short (T90, Cryo, Leaf) and no AA in the lot
- `fe58b6c6` test: D72 Stop 6e lead decisions 1, short hop form and lot text on the Brew Log; KNOWN_FLAKES lines moved
  (`brew-log.spec.ts` 54 → 64, 152 → 162, 162 → 172, 211 → 221)
- `8bbe13bb` fix: D72 Stop 6e lead decisions 1, the sample recipes' hop lots get short real-style numbers (SMP-COL-2401)
- `7a81e168` test: D72 Stop 6e lead decisions 1, the longest real-style lot (ERH.MAG.20241209) fits the hops' Lot / AA
- lead decisions 1's docs commit: the section above, COVERAGE rows, Runs.
- this doc's commit: the spec's fixes from its first runs, `tests/impact.ts` (the new spec in three couplings;
  `brew-log.spec.ts`'s three `KNOWN_FLAKES` lines moved 136 → 152, 146 → 162, 194 → 211 with the test edits), COVERAGE
  rows, this section and Runs.

## Stop 6f: local QA fixes, round 6

QA recheck 5 (`d72_local_qa_recheck5_report.md`) passed the Brew Log redesign, gaps 32 and 33 and the sweep, and found
gaps 34–37. Brief: `prompts/d72_builder_brief_qa_fix_6.md`. Each fix has a test that fails before it (gap 34: open
SRM 3.27 against 6.95 finished, and the reading rows' targets moving at Finish; gap 37: the API's 200 and the menu's
UNDO START, the Playwright tests run against the new API with the old screen). No migration.

### Gaps and decisions

| Item | Cause or decision | Change | Test | Commit |
|---|---|---|---|---|
| 34 (must) the turn screen's Current turn SRM ignores the grist lot drawn until Finish | `targets.srm` was `c_all.srm`, from the Calc input through `with_recorded/2`, which takes the drawn lots **only once the turn is finished** (D66 gap 12). Stop 6e moved the hop IBUs to `with_drawn/2` (gap 32) but not the SRM. The same input also made the targets side (`c`: each hop line's "(plan …)" IBU, the reading rows' targets, the sugar offer's target) take the drawn lots at Finish while an open turn used the expected lots, so those moved at Finish too. | `TurnCalc.with_expected/2`: the turn's plan at its expected lots, open (`CalcInput`'s, unchanged) or finished (every line's specs as kept at Finish, `finish_specs/1`), never the lots drawn; `with_recipe/6` starts from it instead of `with_recorded/2`. The lots drawn come in the same way open or finished: the `brewed` lines (OG, ABV, FG, volume through `Ledger`; the hop IBUs) and `with_drawn/2` (the hops' gravity; now the SRM, `cd.srm`). **Figures:** Current turn SRM (open now follows the draw, as the Brew Log's Calc Color); on a finished turn, each hop's plan IBU, the reading rows' targets and the sugar target stay at the expected lots (as open). OG, ABV, IBU so far / projected and the volume were already right (checked by the new screen-wide test). Recipe expected unchanged (`recipe_calc/6`). The screen still prints SRM as `num(v, 1)` ("7", the Brew Log "7.0"): not changed. | `d72_stop6e_test` "Stop 6f gap 34…" (2, both failed before): SRM from G-2 (6 °L) while open = the Brew Log's Color, Recipe expected unchanged; the **whole** `TurnCalc.build/5` result (rows, targets, ledger, hops, batch; not the clock) the same open and finished | `ab31bbad` |
| 35 a lot in a saved Change… counts in the Calc before the check | **Matt 2026-12-23: not a gap.** The calc rule, worded plainly: **Calc = the turn as planned.** Amounts: the recipe's, with this turn's saved Changes and the lines added on brew day. Lots: on a **checked** line the lots drawn; on an **unchecked** line the lot the turn plans, which is the lot set in a saved **Change amount or time…** when there is one, else the recipe's expected lot. A lot picked in **Change lot or split lots…** is the screen's only until the line is checked (nothing is sent), so it counts only once checked. | None | `d72_stop6e_test` "Stop 6f gap 35…" (pins it: a This-turn Change to H-15 on the unchecked 60-min hop moves its Calc by 15/12 and the header's calc, the line stays unchecked with no Act; before it the sheet is unchanged) | `ab31bbad` |
| 36 (minor) text past ~28 characters is cut off at the 6 px floor | **Matt 2026-12-23: accepted**; realistic names fit (Stop 6e lead decisions 1) | None | — | — |
| 37 (should) Undo start after Brew day is checked off leaves a fermenting batch with a turn not started | `BrewDay.undo_start/4` refused checks, readings and pitches, but not a checked-off Brew day; nothing asked about the step. | **Rule:** Undo start is refused once the turn's day's Brew day step is checked off (`BrewDay.undo_start_refused/2`, checked in the write, and `undo_start_refused` on the turn payload, which hides UNDO START in the menu on desktop, phone and the device). **Wording (422, `base`):** "Brew day is checked off, so turn 2's start can't be undone. Mark Brew day not done on Brewery → Production first." Un-checking Brew day today is **Mark not done** on the step (Brewery → Production; the Brewery board's linked task does the same); it takes the batch back to Brewing, and then Undo start works as before. **One exception, kept on purpose:** a start that cleared that Brew day's **No brew record** approval (decision 32) can still be undone, because its Undo start puts the approval back (Stop 5, lead decision 3; `d72_flow_test` "No brew record…" relies on it). Undo start on a finished turn before the check-off is unchanged. The step's name comes from the step ("Brew day"). | `d72_flow_test` "Stop 6f gap 37…" (3, all failed before): 1 turn (refused, the payload's sentence, Mark not done → allowed, Planned); 2 turns (turn 2 offered before the check-off, both turns refused after, still Fermenting, both Finished); the device with a Brewery manager's code (422, the sentence on its payload). `d72-pitch-flow` "Undo start after Brew day is checked off (breweryMgr)" (2 turns: the menu has UNDO START before, none after, the API's sentence for turns 2 and 1, back after Mark not done) and the device's "1 turn, Brew day checked off…" (both failed before against the old screen). `d72-pitch-flow`'s clean-up now marks Brew day not done before undoing starts. | `9ad2572a` |

### Commits

- `ab31bbad` fix: D72 Stop 6f gap 34, the turn screen's Current turn SRM at the lots drawn; a finished turn's plan at its expected lots
- `9ad2572a` fix: D72 Stop 6f gap 37, no Undo start once the turn's Brew day is checked off (menu and API, device too)
- this doc's commit: this section, COVERAGE rows and Runs.

## Stop 6g: local QA fixes, round 7

QA recheck 6 (`d72_local_qa_recheck6_report.md`) found gaps 34 and 37 fixed and the sweep clean, and found gaps 38
(must-fix) and 39 (minor). Brief: `prompts/d72_builder_brief_qa_fix_7.md`. **Matt 2026-12-23: fix both.** Each fix
has a test that fails before it (gap 38: the need unchanged by the G-2 draw while open, and the targets rows' Pitch
weight moving at Finish; gap 39: the started batch's task still "P1" after Start). No migration, no UI change.

### Gaps and decisions

| Item | Cause or decision | Change | Test | Commit |
|---|---|---|---|---|
| 38 (must) the batch's yeast need ignores an open turn's grist lot and moves at Finish | `TurnPitches.need/2` worked out each turn's OG through `TurnCalc.target_input/3`, which took the lot specs through `with_recorded/2`: the lots drawn **only once the turn is finished** (D66 gap 12), the same finished-only input gaps 32 and 34 had. So an open turn's need read at the recipe's lot (A1: 16,774 billion cells) and Finish switched it to the lots drawn (16,228). | `target_input/3` takes the turn as planned through `with_drawn/2` (the calc rule: the lots drawn on a checked line, else the lot the turn plans), the same open or finished; lines added on brew day stay out (local QA gap 5, unchanged). **Every figure on `TurnPitches.need/2`, all now the same open and finished:** the cells needed (turn screen's Pitch line and Post Boil "Selection needed: Needs … billion cells", the batch page's Yeast section, the API `yeast.need`, the D64 yeast record's pitched-against-needed), the Pitch form's brink weights and lot counts, the planned weight or count (`TurnPitches.planned/2`: the targets rows' Pitch, the Brew Log's Pitch row) and the planned source's §7.2 sentence (`PlannedPitch.json/2`). A purchased lot's pitchables count is volume × left ÷ needed ÷ pitch size, so before any pitch it doesn't depend on the OG; after a part pitch it now follows the draw too. **Not affected:** the D67 planned need leaves yeast out and its amounts don't depend on lots (a finished turn's need is "all used"); the turn screen's other figures were done in Stop 6f. | `d72_stop6e_test` "Stop 6g gap 38…" (failed before, both halves: the need unchanged by the draw; with that assert off, the targets rows differed at Finish): the Stop 6e recipe gets a yeast line and a planned brink with a count; G-2 (76 %) lowers the need while open; the need, the Pitch section's need, brinks and lots, the planned weight, the planned source, the targets rows and the Brew Log's pitch text are the same open and finished | `2d215fdc` |
| 39 (minor) after Undo start frees a batch number, the Brewery task list keeps the old label | **D66 code.** Every schedule write runs through `Undo.track/4`, which ends with `TaskLink.sync!/1` (D49 §3.12), but `BrewDay.start_turn/4` (D66 `998c3854`) and `BrewDay.undo_start/4` (D66 LEAD 4, `4d4ac464`) give or free a batch number and renumber the planned batches' P-numbers outside it, so the linked tasks' stored titles stayed until the next tracked write anywhere (any schedule write re-syncs every unfinished step's title: QA's "caught up only after another batch's Brew day step changed"). Start had the same miss: a started batch's task kept its P-number until some tracked write; QA saw "#46" because writes like that came between its Start and its Undo start. | Both now end with `sync_tasks!/2` in their own transaction: `TaskLink.sync!/1` over every unfinished step plus every step of this batch, the batches renumbered and their split parts (a done pre-brew step's title carries the label too). The device's Start and Undo start go through the same functions. | `d72_flow_test` "Stop 6g gap 39…" (failed before at Start: "No tank · [TEST] Flow brand P1 · Brew day"): two planned batches (P1, P2) → Start A → A's task "#N", B's "P1"; Undo start → A "P1", B "P2"; every linked task's stored title as `TaskLink.want/1` makes it after each | `976a03f1` |

### Commits

- `2d215fdc` fix: D72 Stop 6g gap 38, the batch's yeast need at the turn as planned (lots drawn), open or finished
- `976a03f1` fix: D72 Stop 6g gap 39, Start and Undo start re-sync the Brewery board's linked tasks (every batch renumbered)
- this doc's commit: this section, COVERAGE rows and Runs.

## Stop 7a: DEV Playwright fix 1

Brief: `prompts/d72_builder_brief_dev_fix_1.md`. The one DEV failure, `production/d66-batch-form:18` "5203…"
(`page.goto('/batches')` right after Edit Batch's Cancel: `net::ERR_ABORTED`), is a **test race, not an app bug**.

**Cause.** Task 7100 (`607c388a`, D72) gave Edit Batch `phone={!!batch}` on `FormDialog`, so the dialog pushes its own
history entry while open (`useBackCloses`, at every width, not phone only). Closed by Cancel, the entry comes off with
a `history.back()` one tick later (`useBackCloses` cleanup, `setTimeout`). The test's `goto` started before that
`back()` ran, and a history traversal from the page cancels a pending navigation: `ERR_ABORTED`. D66's DEV runs passed
because Edit Batch had no Back entry then. **Evidence:** the DEV trace has Cancel's click done at 2673 ms, the goto
started at 2675 ms and aborted at 2684 ms (the `/batches` document request status −1), with no other navigation and no
`beforeunload`. Unchanged, the test failed 5 of 5 on DEV. With a wait for the entry to come off, it passed 15 of 15 (the
whole file × 5). Why it passes locally is not shown: presumably the `back()` runs before the navigation starts on the
dev server, and on the release build it runs after.
A person can't hit this: the `back()` runs a tick after the close, and in-app moves right after a close already go
through `afterBackCloses` (D63). So the app is unchanged.

**Fix.** After Cancel the test calls `expectPhoneDialogClosed` (`ingredients/helpers`, D60/D63): the dialog gone and
`history.state.rockcutBackCloses` cleared, then the `goto`. No other spec does a `goto` right after closing Edit Batch.

### Commits

- `438a671e` fix: D72 Stop 7a d66-batch-form 5203 waits for Edit Batch's Back entry to come off before leaving (DEV ERR_ABORTED)
- this doc's commit: this section, Runs rows and the COVERAGE note.

## Stop 7b: DEV QA fixes

DEV QA (`d72_dev_qa_report.md`, on `3bc56e52`) failed with gaps 1–12. Brief: `prompts/d72_builder_brief_dev_fix_2.md`.
**Matt 2026-12-24:** gaps 1, 2 and 3 are not gaps (no code change; the calc rule below says why); fix 4–12. Each fix
has a test that fails before it (the ExUnit file and the new Playwright spec run against the code before this Stop:
gaps 4, 7 and 9 failed in ExUnit, all 5 of `d72-stop7b`'s tests failed on screen, the 8 vitest tests failed). Gap 12 is
not a bug: its two tests pin the condition and pass before and after. No migration.

### The calc rule (gaps 1–3, Matt 2026-12-24)

The DEV QA brief's item 9 said every figure on the turn screen equals the Brew Log's Calc. That was wrong. There are
four kinds of figure, and only the first is the Calc:

1. **The Brew Log's Calc** is the turn as planned. Amounts: the recipe's, with this turn's saved Changes and the lines
   added on brew day. Lots: on a checked line, the lots drawn; on an unchecked line, the lot the turn plans (the lot
   in a saved Change amount or time… if there is one, else the recipe's expected lot). Boil times as planned. Readings
   play no part. These figures follow the Calc: the header's Calc OG, Effective OG, Calc IBU and Calc Color, and each
   hop's Calc IBU. On the turn screen, the **Current turn SRM** also follows it (colour has no reading), and so does
   the **yeast need** (the cells needed, the brink weights and lot counts, the planned weight; Stop 6g, gap 38), except
   that the yeast need leaves out the lines added on brew day.
2. **Targets** are what the brewer aims for: the turn's plan at its **expected** lots. They don't follow the lots
   drawn, the readings, or the lines added on brew day. These are each hop line's "(plan …)" IBU, the reading rows'
   targets, and the sugar offer's target OG (Stop 6f, gap 34).
3. **The Current turn row** (except SRM) is the live estimate from what has been measured: the OG from the gravity
   readings once there are any (else from the lots drawn), the IBU added so far and projected at the actual boil minutes
   of the checked hops, and the FG, ABV and volume from those. It equals the Calc until a reading or a boil time differs
   from the plan, then it follows the measurement. It is not the Brew Log's Calc and needn't match it. (QA's
   numbers: after the preboil reading, Current turn OG 11.0 against Calc 11.4. On the finished turn, IBU "27.9 added so
   far → 27.9" against the Brew Log's "27.9 actual · 32.5 calc".)
4. **Recipe expected** is the batch's own recipe without this turn's Changes. **Act** on the Brew Log is what went in:
   the amounts used at the lots drawn and the actual boil time.

**Finish changes no number** in any of the four.

### Gaps and decisions

| Item | Cause or decision | Change | Test | Commit |
|---|---|---|---|---|
| 1, 2, 3 (must) the hop plan IBU, the reading targets and the sugar target stay at the expected lots; the Current turn row differs from the Calc | **Matt 2026-12-24: not gaps.** See the calc rule above. The DEV QA brief's item 9 was wrong. | None | — (Stop 6f's `d72_stop6e_test` "Stop 6f gap 34…" already pins kinds 1–3) | — |
| 4 (should) a turn not started, with no saved Change, shows no salt lines; `GET …/turns/1` has `salts: []` | `BatchCopy.lines_for_turn/3`: a batch gets its own copy set (lines, salts, steps) at Start or at the first saved Change. Before that the turn read the version's **lines** (`source: :version`) but gave `salts: []`. The batch page and the Brew Log read the version's salts through `BatchCopy.view/2`, so only the turn screen and its API missed them. | With no copy yet, `lines_for_turn/3` reads the version's salts (`version_salts/1`, the copy set's shape; the salt ids are the version's, like the lines' ids before Start). A check needs Start, which makes the copy, so nothing can be checked against a version salt id. `Planning.NeedInput` reads versions on its own path, so planned need is unchanged. | `d72_stop7b_test` "gap 4…" (turn 2 not started: mash 4, lauter 1, kettle 1 oz; the same after turn 1's Start); `d72-stop7b` "gap 4…" (each salt line's amount on screen) | `5d0cd166` |
| 5 (should) the Brew Log's split gravity box cuts off "16.25 °P" (the P reads as °F) | The split cell (32 % of the steps table, about 97 px) had 4 px padding each side and two equal halves (about 44 px each). "16.25 °P" needs 46 px. The SG form typed with four places, "1.0577 SG", needs about 58 px. | The split cell has no padding. The gravity (or temperature) half takes **66 %** and the pH half 34 %, and the divider moved with them. Each half has 2 px padding. "16.25 °P" and "1.0577 SG" fit at 12 px, and so do "5.25" and "5.45". The sheet is still one Letter page (row heights don't change). 62 % was tried first: "1.0577 SG" was still 2 px over. | `d72-stop7b` "gaps 5 and 6…" (both rows' halves `scrollWidth ≤ clientWidth`, screen and print media) | `b1f2fdc5` |
| 6 (minor) Brew Log hop names print at 6 px and overflow, hiding T90 / Leaf | The Hop cell was one text run that the fit shrank down to the 6 px floor and then clipped at the right edge, which is where the form is. | The API sends each hop row's short form (`hop_form`). The cell is the name plus the form, with the form never shrinking. The fit (`brewLogFit`) gets a per-cell floor and a last step: the Hop cell stops at **7 px** (`HOP_FONT_MIN`), and if it's still too wide it gets `fit-clip`, which shortens the **name** with "…". The form stays whole. Other cells are unchanged (down to 6 px). The longest real name measured, "Hallertau Mittelfrüh T90", fits at 8 px and isn't shortened. The synthetic seed's "[SEED] Sample Columbus T90", "… Cascade T90" and "… Magnum T90" needed 6 px before (Stop 6e lead decisions 1), so they now stop at 7 px (`recipes/brew-log`'s `hop-font-min` annotation: 7 px on every printed sheet, run 1 below), and a name still too wide there ends in "…" with the T90 whole. Every sheet is still one Letter page. | vitest `d72Stop7b.test.ts` "gap 6…" (shrinks first, stops at 7 px then clips, other cells to 6 px); `d72-stop7b` "gaps 5 and 6…" (a 40-character hop: the form inside the cell, the name ellipsized, 7 px); `recipes/brew-log` (the seeded sheets) | `5d0cd166`, `b1f2fdc5` |
| 7 (minor) Link a source by the person who pitched records no `linked_by` / `linked_at` / `linked_device` | Stop 4 (decision 36) recorded them only when someone else linked. | **Recorded either way** (Matt): the person, the time and the device. The row shows "linked by …" as it does for anyone else. The Turn log line is unchanged ("Linked a source: …"; someone else's link still names them). | `d72_stop7b_test` "gap 7…"; `d72_carry_ins_test` "the same person links: recorded, the Turn log line unchanged" (was "nothing extra") | `5d0cd166` |
| 8 (minor) a reload on the device drops the held code, though the dialog says it's kept for 30 minutes | `useTurnHold` kept the code in memory only. | **Kept across a reload** (the lead's recommendation), because it can be done safely: the holds go in **sessionStorage** (`rockcut:turn-holds`). That storage belongs to this tab only and goes when the tab closes. Never localStorage, and the code is never logged. Each hold is keyed by the signed-in account and the turn (`<account>:<batch>:<turn>`). Holds idle for 30 minutes are dropped when read back, and the idle clock is wall-clock time from the last write, so a reload doesn't restart it. Finish, Hand over and a refused code forget the hold as before, and unpairing (`markUnpaired`, every path, followed by a reload) clears them. The dialog's words now match what happens, so they're unchanged. | vitest `d72Stop7b.test.ts` "gap 8…" (read back after a fresh load; another account's key empty; gone after 31 minutes; Forget; unpairing; nothing in localStorage); `d72-stop7b` "gap 8…" (reload → a check with no question, recorded as the holder; no `turn-hold` key in localStorage) | `b1f2fdc5` |
| 9 (minor) "1 pitchables" | The pitch texts put the unit label after the number with no singular. | `Catalog.count_unit/2` (API) and `countUnit` (`lib/brewDay.ts`): "pitchable" / "brick" / "tablet" for exactly 1. Used in the pitch row (`pitchText`), the pitched summary and "… more needed" (`TurnPitches`), the Turn log (`TurnSentences`), the planned count (`Ledger.pitch_text/1`: the targets rows, Post Boil, the Brew Log's Pitch row), the Brew Log's pitch text, the planned source's option label ("… · 1 pitchable left"), and the Pitch and Link lot pickers ("… 1 pitchable on hand"). | `d72_stop7b_test` "gap 9…" (`count_unit/2`, `Ledger.pitch_text/1`, a 1-pitchable pitch: the summary and the Turn log); vitest `d72Stop7b.test.ts` "gap 9…" | `5d0cd166`, `b1f2fdc5` |
| 10 (minor) at 360 px a long brand name hides "#45 · Turn 1 of 1" | The title was one text run with an ellipsis at its end. | The title is a flex row: the brand part shortens with "…", and the batch number (`turn-title-number`) and "· Turn N of M" (`turn-title-turn`) never shrink. The whole label still opens the batch page, and the tablet's 48 px target is kept. Desktop and tablet are unchanged unless the name is long. | `d72-stop7b` "gap 10…" (brewer2, 360 px: number and turn inside the title box, the brand ellipsized, no sideways scroll) | `b1f2fdc5` |
| 11 (should) after the 30-minute hold a new code records writes as the new person, but `turn.holder` stays the old one and no "joined" line is logged | The device asks "Who's brewing?" when there is no hold. The code it gets becomes the device's hold, so its header and writes name that person, but nothing told the server: only Start, Hand over and Join set `turn.holder`. | When the device asks for a code because there is no hold (not a "Not Ana?" one-off, not Hand over, not on a finished turn), and the write leaves the turn in progress, the screen then sends a **Join** (`hand_over` with `join: true`) with the same code. That is D66's rule: the holder becomes that person on this device, and the Turn log gets the "joined" line naming who they took over from. When the same person already holds it on this device, the API changes nothing, so a re-entered code after 30 minutes by the same brewer writes no line. The Join is a second request after the write. If it fails, the write is still saved and the next refresh shows the holder as it is. | `d72-stop7b` "gap 11…" (Ana starts → 31 minutes → a check with Ben's code: the API's holder is Ben, one "joined" line by Ben, brewer2's phone says "Brewing: Ben on Brewhouse tablet", the next check asks nothing and joins nothing) | `b1f2fdc5` |
| 12 (should) the bittering prompt never appeared | **Not a bug: QA's path didn't meet a condition.** The prompt offers a change to the **recipe's** bittering default (it makes a draft of the turn's recipe version), so it reads the Bittering tick from that version's lines (`TurnCalc.changed_hops/3` → `CalcInput.build(Recipes.get_version/1)`). QA ticked Bittering on the **batch's own recipe** only (`PATCH /api/batches/:id/recipe/lines/9274`). The recipe's line stayed unticked, so `Calc`'s bittering is nil and nothing is asked. QA's report says so ("the recipe and other batches stayed false"). **The full condition** is now in the spec (decision 26): the turn's recipe version has a Bittering hop; one of that recipe's hop lines (same hop and form, not a this-turn swap) is checked from a lot whose alpha differs from the recipe's expected lot by more than 0.05 %; the brand has a target IBU; at the drawn alpha the recipe is outside the IBU tolerance; and the suggestion is 0.05 lb or more from the recipe's weight. **Also for the lead:** the brand DQ Pale (4329) needs a target IBU for it to ask; the report doesn't say whether it had one. | None. Spec decision 26 and the §15 scenario name the condition; COVERAGE row. | `d72_stop7b_test` "gap 12…" (QA's PATCH on the batch only, a 20 % lot: nothing asked; ticked on the recipe, the same lot: asked; both pass before and after) | `5d0cd166` |

### Matt's answers (2026-12-24)

- **Bittering ticked on a batch's own recipe** does nothing today (the prompt reads the recipe version). Open: should
  it mean something, or should the batch recipe editor hide the box? **Ask Matt the next time work touches that area**
  (the batch recipe editor or the bittering prompt). Not decided, not backlogged.
- **Hop text floor 7 px:** OK. Names that still don't fit end in "…".
- **Gap 12:** yes, the brand should have a target IBU. The DEV QA recheck sets or confirms one on DQ Pale (4329)
  before it checks the prompt.

### Commits

- `5d0cd166` fix: D72 Stop 7b gaps 4, 7, 9 and 12 on the API (salts before Start, linked by either way, 1 pitchable, the bittering condition pinned)
- `b1f2fdc5` fix: D72 Stop 7b gaps 5, 6, 8, 9, 10 and 11 on the turn screen and the Brew Log
- `1cfbcb2b` test: D72 Stop 7b d72-stop7b spec (gaps 4, 5, 6, 8, 10, 11) and its impact.ts coupling
  (`turn-hold-salts-and-brew-log-fit`; `useTurnHold.ts` and `d72-stop7b` joined the turn screen's coupling)
- this doc's commit: this section, the spec's decision 26 condition and §15 line, COVERAGE rows and Runs.

## DEV QA recheck 1 (2026-12-24 15:52–17:10)

On DEV `5c787033` (API health sha and UI bundle checked; UI v132), after the DEV Playwright gate above. Brief
`prompts/d72_dev_qa_brief2.md`, report `stepwise_results/d72_dev_qa_recheck1_report.md`. **Pass with gaps:** pass 1's
gaps 4–12 all fixed; one new minor gap (13). Regression sweep clean (the calc rule's four kinds on one turn, Undo start
after check-off, 7092, phone Back). Cleanup by id; the diff against the fresh baseline shows no seeded or shared row
changed (brewer1's °P / SG is now stored explicitly, same value). Not tried: gap 8's Forget (no control on the device),
a refused code (would mean guessing one), unpairing (the seeded device is off limits).

### Matt's decisions (2026-12-24)

| Item | Decision |
|---|---|
| Gap 13 (minor): after Yes on the bittering prompt the line reads "Draft Draft 1 made · Open" (decision 25: "Draft v1.3 made · Open") | **Carried to D69 Stop 0.** Not fixed in D72 (D72 and D69 go to prod together). |
| A checked boil hop shows "(plan …)" only once the hop's boil minutes are known (the boil has a start time); before that the line reads "Boil · 60 min · planned 1.5 lb · 21 IBU" with no target (`turn/lineText.ts` `hopDetail`) | **Change in D69 Stop 0 (option B):** show the target whenever the line is checked. Before the boil time is known: "Boil · 60 min · 21 IBU (plan 16.8)" on the scheduled minutes; then the full form ("Added 16:21 · 58.7 min to flame out · 21 IBU (plan 16.8)"). |
| The Turn log says "Took over from <name> on <device>"; COVERAGE (gap 11) said "joined" | **The app's wording is right.** COVERAGE wording only. |
| A fresh-tab code sends one `hand_over` even when the same person holds the turn (writes nothing) | Fine as is. |
| °P / SG stored per person on the server (`board_settings.ingredients.gravity_unit`) | Fine as is. |

**D69 Stop 0 carry-ins from D72:** gap 13 and the "(plan …)" change above.

**Also carried to D69 (Matt, 2026-12-24): Matt's check on the Samsung tablet** of the alarm sound, the vibration and the
screen wake lock (headless QA couldn't settle the wake lock). Do it on DEV during D69's gate, on the D72 turn screen.
**Done 2026-12-28 (passed):** on DEV at `c1701d82`: the tone played, the screen stayed on with the filled bell, and
the Samsung has no vibration motor (vibration n/a).
