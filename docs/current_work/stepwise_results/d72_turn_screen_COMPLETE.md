# D72: Brew turn screen redesign — Complete (in progress: Stop 0)

**Fallback point:** tag `pre-d72-2026-12-22` → `b2c3edca` (before any D72 code).
**Spec:** `d72_turn_screen_spec.md`
**Branch:** `d72-turn-screen` (from `develop`)
**Completed:** — (Stop 0 done 2026-12-22; Stops 1+ to come)

---

## Summary

Stop 0 fixed D66's DEV QA carry-ins: tasks 7092 and 7093 (must-fix, block the release) and 7094–7101, plus the
Gantt's numbering sentence and "Show Brew Log" clipped at 1366 px. Every turn event's sentence now comes from one
writer (`Production.TurnSentences`). The redesign itself (layout, stages, timers, alarms) starts at Stop 1.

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

The repair dry run on the local dev DB (lead, 2026-12-22): "Dry run: would change 0 History line(s)." (`[]`). The real run wasn't needed.

---

## Lead decisions (Stop 0)

1. A recipe's own Brew Log, with no batch, prints "Selection needed" in the pitch row (spec decision 22: there is no nominal weight to pitch).
2. The recipe editor's "Slurry lb" figure is unchanged: it's out of D72 scope (decision 22 covers the turn screen, Post Boil and the Brew Log), and it was raised to Matt.
3. The turn screen's target row follows the yeast already pitched; the planned source comes in Stop 4.
4. In the bittering sentence, a draft is named "Draft 2", not a version number.
