# Session handoff, 2026-12-22 (written ~16:45)

Replaces `SESSION_HANDOFF_2026-12-21.md`. **D72 Stops 0–5 are done**, and the local gate is green. Next is
**Stop 6, the gate**: write the local QA brief, but only after Matt's OK (he was asked and hasn't answered yet).

## D72 (brew turn screen redesign): Stops 0–5 done
- **Spec** `specs/d72_turn_screen_redesign_spec.md` (approved 2026-12-22, decisions 1–37, L1–L16). **Plan**
  `planning/d72_turn_screen_redesign_plan.md`. **Record** `stepwise_results/d72_turn_screen_COMPLETE.md`,
  titled "ready for the gate". **Briefs** `prompts/d72_builder_brief_stop0.md`–`stop5.md`.
- **Branch `d72-turn-screen`**, local only, **nothing pushed**. Head is `8fbcf08d`, plus this handoff.
- **Decision 37:** the Samsung tablets run mostly in portrait at 800×1154. The desktop/tablet breakpoint stays
  at 1300 px. The tablet header has two rows.
- **Stops:**
  - **0:** carry-ins 7092–7101.
  - **1:** the shell (three layouts).
  - **2:** lines.
  - **3:** timers and the alarm.
  - **4:** pitch and flow: planned pitch source, one pitch weight, linked by, Check off now, and the No brew
    record mark cleared at Start.
  - **5:** finished turn and Edit, plus the work below.
    - Undo start restores the No brew record marks (lead decision 3).
    - The Gantt batch dialog's planned source keeps its height while loading (lead decision 4, which fixed
      d47 M1).
    - The `?w=1` readout is gone.
    - Reseed: Altruism P1 plans YB2, Enos plans the SL-1 lot, and Oktoberfest X1 plans none.
    - `cleanup_temp` covers the new tables.
    - `impact.ts` entries.
    - A "D72" section in `tests/COVERAGE.md`, with the GAPs for QA.
- **Checks at the end of Stop 5:**
  - ExUnit 3,876; vitest 824.
  - The 148-test d66/d72/Gantt set, twice, green on a fresh seed.
  - **Lead's full local run** at 15:41 on `501a8bff`: **1,324 passed, 0 failed, 0 flaky** (3 skipped),
    57.1 min, `e2e-results/20261222-154152/`.
  - (The Stop 4 full run had 2 failures: a d48 X2 flake, and d47 M1, which was real and fixed in Stop 5.)
- **Migrations on the local dev DB** (all run by the lead):
  - `20261222120001` (`added_at`), `140001` (brew-day salts), and `140002` (`turn_alarm`);
  - `160001` (`batches.planned_yeast_brink_id`/`planned_yeast_lot_id`, which may not both be set);
  - `160002` (`brew_turn_pitches.linked_by_*`).

  DEV needs all of them at the DEV deploy. Local was reseeded after Stop 5.
- **Lead notes (Stop 5) in the record:**
  1. **Overlapping turns: Matt said no change and NOT backlogged.** Turn 2 can start while turn 1 runs. The
     timers, NEXT, and the alarm follow only the turn on screen. Matt will judge it from operations after the
     release. Don't raise it again or add it to the backlog. Stop 6 QA treats it as expected behavior.
  2. **QA checks the pressed Edit button.** It is `contained` (filled green). One screenshot showed it pale,
     most likely mid-transition.
- **The builder noted for Stop 6:**
  - Undo start now sets any "brewing" batch with no other started turn back to Planned.
  - `mix test` prints a migration-order notice about `20261111100001` on the test DB. It isn't from D72 and
    hasn't been looked at.
- **Stray file:** an untracked, empty `rockcut_api_dev.db` at the repo root. Left alone; Matt knows about it.

## Stop 6 (gate): next steps, in order
1. **Local QA brief** (from the COVERAGE "D72" GAPs) and a QA agent in its own tab, with `qawatch.sh` in a
   split. The brief covers:
   - 360 px;
   - the tablet at 800×1154 and 1154×800;
   - a slow network on the device;
   - two people on one turn, where a refresh doesn't overwrite typing;
   - alarms with sound on;
   - the pressed Edit button;
   - every screen, reached by tapping through;
   - destructive steps only by exact id on the agent's own `[TEST-TEMP]` rows.

   The overlapping-turn alarm is expected behavior.
2. **Matt on the Android tablet:** sound, vibration, and the wake lock.
3. **DEV, with Matt's OK for each outward step:**
   1. claim DEV in conv 80;
   2. deploy with the SHA build args;
   3. scale up to shared-cpu-2x/2 GB;
   4. reseed;
   5. run the **7092 repair as a dry run, then for real** (`Release.repair_line_names/1`);
   6. `pnpm e2e --workers=2`;
   7. DEV QA;
   8. scale down, and release the claim.
4. Then the PR to `develop`. **D69 fermentation** comes next. D66, D67, D68, D72, and D69 go to prod together.

## Side project (not D72)
The glycol/temperature panel retrofit is parked in PortableMind **task 7127**, along with the artifact
"Cellar and brewhouse temperatures in the app: two plans". It's waiting on Dwyer's answers about the TS485.
Keep it out of D72 docs.

## Herdr
- **Lead** `w1:t1` (`w1:p1`, API `w1:p2`, Vite `w1:p3`). The local servers are up on `d72-turn-screen`.
- **Builder** `w1:p9R` (tab `w1:t69`): idle, context nearly full. **`/clear` it before new work.**
- The run tabs are closed.

## Series
D72 → D69. Prod is still `v2026.11.25`. DEV runs `develop` `431ed43`, unclaimed. Next new ID: **D73**.
