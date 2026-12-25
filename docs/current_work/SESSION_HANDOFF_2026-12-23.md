# Session handoff, 2026-12-23 (written ~08:00 by the lead; builder draft ~00:40)

Replaces `SESSION_HANDOFF_2026-12-22.md`. **D72 Stop 6b is done, the full local run is green apart from the Gantt
rollover, and QA recheck 2 FAILED with new gaps 20–25** (3 must-fix). Next: **Stop 6c** (fix round 3), waiting
on Matt's answer about gap 20 (see "Waiting on Matt").

## Waiting on Matt
The lead recommended Stop 6c for gaps 21, 22, 23, 24 and 25, then a short recheck 3 on just those. It also
recommended fixing gap 20 in the same round, with the backlog as the alternative. Matt hadn't answered when this
was written. Ask: **"Brief the builder on 21–25, and include gap 20 or backlog it?"**

## D72 (brew turn screen redesign): where it stands
- **Spec** `specs/d72_turn_screen_redesign_spec.md`. **Plan** `planning/d72_turn_screen_redesign_plan.md`.
  **Record** `stepwise_results/d72_turn_screen_COMPLETE.md`: its "Stop 6a: local QA fixes" and "Stop 6b: local QA
  fixes, round 2" sections each have a fixes table (cause, fix, test, commit) and the Runs rows.
- **Branch `d72-turn-screen`**, local only, **nothing pushed**. Head is `19f3790d`, plus this handoff.
- **Stop 6 so far:**
  1. Local QA (`prompts/d72_local_qa_brief.md`) found gaps 1–13 (`stepwise_results/d72_local_qa_report.md`).
  2. **Stop 6a** (`prompts/d72_builder_brief_qa_fix.md`, lead decisions `prompts/d72_lead_decisions_6a_1.md`)
     fixed all 13 (`1a9e2e61`…`551068c4`).
  3. QA recheck 1 (`stepwise_results/d72_local_qa_recheck1_report.md`) found gap 9 still failing at times, gap 12
     only half done (SG), and new gaps 14–19.
  4. **Stop 6b** (`prompts/d72_builder_brief_qa_fix_2.md`; Matt: fix everything left, and "Recipe expected
     stays at the recipe") fixed gaps 9, 12 and 14–19.
  5. **Lead's full local run** on `19f3790d`, 00:33–01:27, `e2e-results/20261223-003301/`:
     **1,332 passed, 2 failed, 0 flaky** (3 skipped). The 2 failures were Gantt P49–P51 and P46: the
     after-midnight rollover (seeded 21:50, run after 00:00), already in task 5911. Both passed after a reseed
     at ~01:28. **Not yet in the COMPLETE doc's Runs table**: the builder should add both rows in Stop 6c.
  6. **QA recheck 2** (`~/src/rockcut-d72-qa/BRIEF3.md`, T1–T10, 01:29–02:56;
     report `stepwise_results/d72_local_qa_recheck2_report.md`): **FAIL**. Gaps 9, 12 and 14–19 are all
     fixed, and the regression sweep is clean, but it found gaps 20–25 (below).
  The lead committed those prompt and report files with this handoff.

## QA recheck 2: new gaps (full detail in the report)
| Gap | Size | What |
|---|---|---|
| 20 | minor | The brewhouse tablet's app bar: Open navigation 40×40 (portrait) and SIGN OUT 73×31 (both sizes). It's the global bar, outside the turn screen. |
| 21 | must-fix | A Change to 1,000 or more is logged as "390 → 1 lb" in the Turn log, History and batch Log. The payload has `after.amount "1,250"`, so the gap 17 grouping comma cuts the logged text. The plan itself saves as 1250. |
| 22 | must-fix | After Change amount on an open turn, the check field keeps the old amount through live refreshes until a reload, so Check draws the old amount from stock (1.5 instead of 1.7, 20 instead of 25, 390 instead of 1,250). |
| 23 | minor | Brew Log "Total grist 1,250.0" sums the plan while the Malt row reads "390.0 (plan 1,250.0)". |
| 24 | should-fix | Bittering Yes after a near-even split (HA1 0.49 + HA2 0.51): 2.05 lb is sized for the blend, but the draft carries HA2 (15%), so it reads 42.6 against 40 ± 2 and suggests 1.87 lb straight away (drafts 9068, 9069). A 0.3/0.7 split lands within (41.9). |
| 25 | must-fix | Finished-turn Edit → Correct amount, lot, or time added… on a split-lot check, changing only the amount: the Lot field is blank, the PATCH sends only `amount`, and the whole amount moves onto the first lot (0.3 HA1 + 0.7 HA2 → 1.1 HA1). Checks 1318, 1319. |

QA cleanup: 30 checks un-checked, the pitch removed, batches H and I deleted, YB1 dumped, and temp users 8199 and
8200 deactivated. Diff against the baseline is clean.

## Stop 6b: what changed (commits)
| Gap | Commit | In short |
|---|---|---|
| 19 | `7298c518` | Finish → Check off now titles the question with the step's name ("Brew day done 3 days late", not "null") |
| 9 | `81d68b21` | The stage that was Now stays open when another person's change moves Now (`keptOnMove`, `stages.ts`) |
| 17 | `461628d1` | Numbers grouped ("2,610 lb") on the turn screen, batch page, Brew Log and Turn log; fields stay ungrouped (`numEntry`); API `RockcutApi.NumberText.group/1` |
| 15 | `b188dbf9` | Tablet title link and the alarm banner's Turn on / Dismiss are 48 px; `d72-shell`'s `smallTargets` measures every control, no exception list |
| 16 | `2710b488` | Brew Log Pitch row names the planned (or pitched) strain and its source ("2 pitchables from … lot YL1") |
| 18 | `ae4b0092` | The bittering Yes draft prefers the lot its weight was sized for (`TurnCalc.bittering_lots/2`, `Recipes.bittering_draft/4`) |
| 14 | `ae2fef29` | Recipe expected and the Brew Log header figures ignore a this-turn / remaining-turns Change; an edit to the batch's own recipe moves them |
| 12 | `f45a2920` (migration, alone), `d6cb0caf` | A reading typed in SG shows as typed: "1.0577 (14.2 °P)" in the Turn log, History and batch Log; "1.0577 SG" on the Brew Log |
| docs | `cd4b29f8`, `19f3790d` | COMPLETE doc Stop 6b section and Runs; `tests/COVERAGE.md` Stop 6b rows |

- **Gap 9 cause:** the refresh did apply: instrumented, the other person's check was in the data and on screen on
  the first poll after it, while typing, Saving and Not saved. The failure I could reproduce: Now is the last stage
  where anything was recorded, so another person's change in a later stage moved Now, and a stage open only
  because it was Now (never tapped) closed under the viewer and hid their next change. **Not reproduced:** QA's
  "the check appeared only when my own held save returned". If recheck 2 still sees that, it's a different cause.
- **Gap 14 answers:** Recipe expected is the batch's recipe, meaning the turn's lines without the turn's own
  overrides (`BatchCopy.view(…, overrides: false)`). Change… "This turn" / "Remaining turns" writes an override,
  which is ignored. Edit on the batch recipe writes the batch's copy (scope `:batch`), which is that batch's recipe,
  so it is followed. The Brew Log's "36.4 calc on 40.0 brand target" (and its OG, SRM, ABV) shows the same figure.
  Lots as recorded still feed it, as since D66.
- **Gap 12 rule:** SG typed keeps `typed_unit = "sg"` and its digits. A reading sent with no unit (an API caller),
  and every reading saved before the migration, shows in °P as before.

## Checks (all on `d6cb0caf`)
- Full `mix test`: **3,886 passed**, 1 excluded. vitest **851**. `pnpm typecheck` clean; lint 0 errors (682 warnings,
  unchanged).
- Playwright, run twice from 00:00 to 00:32: every `d66-*` / `d72-*` spec and `d47-qa-fixes` (`production`, 4
  workers) **108 + 108 passed**; `recipes` **79 + 79 passed**. No retries, no flakes.
- Gap 9 tests at `--repeat-each=10`: **40 / 40**.
- **Lead's full local run:** see Stop 6, item 5 (1,332 / 2 Gantt rollover / 0 flaky).

## Migrations
- **New:** `20261222230001` (`brew_turn_readings.typed_unit`, nullable). **Run on the local dev DB by the lead.**
- DEV needs it at the DEV deploy, with the five from Stops 2–4 (`20261222120001`, `140001`, `140002`, `160001`,
  `160002`).
- **Lesson:** a committed migration that hasn't been run makes Phoenix's `CheckRepoStatus` refuse every request on
  the dev server. One run of mine failed in that minute (23:38, recorded in Runs). Next time: write the migration,
  stop, and let the lead run it before the file lands in the tree the server reads.

## Clean-up done in this session
- After that failed run: batches 33426–33429 (`[TEST-TEMP] D72 Shell live` / `now moves`) were un-checked, their
  readings cleared, the starts undone as breweryMgr, and the batches deleted. Temp staff 7984, 7987 and 8005–8007
  were deactivated. All by exact id, through a one-off spec that was deleted, not committed.
- **Slip:** a temporary `[TEST-TEMP]` person's staff code showed in a printed Playwright trace step title. That person
  is deactivated. Never print trace step params.

## Next steps, in order
1. **Stop 6c** once Matt answers: write `prompts/d72_builder_brief_qa_fix_3.md` for gaps 21–25 (+20 if Matt
   says so), and have the builder add the Stop 6b full run and Gantt rerun to the Runs table. **`/clear` the
   builder first** (its context is near full). The builder may run short Playwright runs only if they end before
   midnight; no full run starts 23:00–00:00.
2. **QA recheck 3** of just the Stop 6c gaps (`BRIEF4.md` in `~/src/rockcut-d72-qa/`, new gaps from 26). Rotate
   `results/progress.log` to `progress_pass3.log`, reseed, re-mint auth into `auth/`, restart qawatch, and `/clear`
   the QA agent. Then a full local run if Stop 6c touched shared code.
3. **Matt on the Android tablet:** sound, vibration and the wake lock (unchanged from Stop 6's list).
4. **DEV, with Matt's OK for each outward step** (as in the 2026-12-22 handoff):
   1. claim DEV in conv 80;
   2. deploy with the SHA build args;
   3. scale up;
   4. migrate and reseed;
   5. the 7092 repair as a dry run, then for real;
   6. `pnpm e2e --workers=2`;
   7. DEV QA;
   8. scale down and release the claim.
5. The PR to `develop`, then **D69 fermentation**. D66, D67, D68, D72 and D69 go to prod together.

## Herdr state
- Tab "D72 QA recheck 2": agent `d72-qa` (pane `w1:pA1`, done) + qawatch (`w1:pA2`).
- Tab "D72 S6b full run" (`w1:pA3`) + pwwatch (`w1:pA4`); old run tabs "D72 S0 full run" and "D72 S0 rerun 3"
  are still open. Close old tabs only with Matt's OK.
- The builder (`w1:p9R`) is idle after writing the first draft of this handoff.

## Carried notes (unchanged)
- **Overlapping turns:** Matt said no change and not backlogged. Don't raise it.
- `mix test` prints a migration-order notice about `20261111100001` (not D72, not looked at).
- **Stray file:** the untracked, empty `rockcut_api_dev.db` at the repo root. Left alone.
- **Side project:** the glycol/temperature panel retrofit is parked in PortableMind task 7127.
