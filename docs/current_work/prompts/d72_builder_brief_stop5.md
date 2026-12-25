# D72 builder brief: Stop 5 (the finished turn, Edit, and the wrap-up)

2026-12-22 · lead → builder. Stop 4 is done (`d72_turn_screen_COMPLETE.md`, through `b6b74c22`). The lead's full
local run and lead decisions 3 and 4 for Stop 4 are in the record (`a28d6a44`, `ddeceaa5`).

## Read first

- **Spec (approved):** `docs/current_work/specs/d72_turn_screen_redesign_spec.md`:
  - decision 15; **§4.5** (Finished turn); §11 (the correction rows); **§14** (Reseed, Tests);
  - §15 "Finished turn", and every §15 group for COVERAGE;
  - §16 assumptions as they touch the finished turn.
- **Plan:** `docs/current_work/planning/d72_turn_screen_redesign_plan.md`, "Stops" (Stop 5).
- **The record:** `stepwise_results/d72_turn_screen_COMPLETE.md`:
  - **Lead decisions (Stop 4)** 3 and 4 (your carry-ins);
  - the full-run row of 2026-12-22 13:28 (why `d47-qa-fixes:32` fails);
  - your own notes: `linesEditable` in `TurnScreen.tsx` is the hook for Edit; `WidthReadout.tsx` is mounted once
    in `main.tsx`.
- **The D66 model for COVERAGE:** `rockcut-ui/tests/COVERAGE.md`, section "D66: Brew day" (scenario → spec and test,
  plus GAPs the QA agent checks by hand).

Stop after Stop 5 and report. Stop 6 (the gate) is run by the lead.

## Where and how

The rules are the same as in Stop 4's brief (`d72_builder_brief_stop4.md`, "Where and how"). In short:
- Branch `d72-turn-screen` in `~/src/rockcut`; don't switch branches.
- Make small commits, stage paths by name, and end each message with the Co-Authored-By line.
- Don't push, merge, rebase, or stash.
- **The lead owns** the servers, migrations on the dev DB, API restarts, and **reseeds**: ask with `LEAD:`.
- No `fly`.
- Run `mix format` on changed files only.
- Never print tokens.
- Use `pnpm typecheck`, not `pnpm tsc --noEmit`.
- Use the Oxford comma in UI copy and docs.
- **No full-suite Playwright runs:**
  - run your specs plus every `d66-*` and `d72-*` spec, and the specs your changes select (`impact.ts`);
  - the lead runs the full local run after your report.
- **Don't run full `mix test` alongside a Playwright run**, and don't recompile during one.
- **A spec that fails on its first run after a new MUI icon import:** rerun it once before debugging.
- **Scratch files** go in a fresh folder named by its absolute path.
- Don't revert files with `git checkout` (it's blocked): copy a file aside first and copy it back.
- **QA-style destructive actions** (delete, revoke, deactivate) only by exact id on rows your own test made
  with `[TEST-TEMP]`.
- **Not in Stop 5:** top-up pitches and planning several sources (D69), DEV, and the 7092 repair on DEV (Stop 6, the
  lead).

## Do

### A. Carry-ins (Stop 4 lead decisions 3 and 4)

1. **Undo start restores No brew record (decision 3):** Undo start undoes everything its Start did. When that
   Start cleared a No brew record approval's marks (E12), Undo start puts them back, and the batch returns to the
   state the approval left it in.
   - Store what Start cleared so Undo can restore exactly that (say where: the Undo token's payload or the
     `no_record_cleared` event).
   - History: "Turn 1 start undone; No brew record marks restored" (or similar, through `TurnSentences`).
   - The stuck path (start, un-check Brew day, Undo start → "brewing", can't be deleted) can't happen.
   - ExUnit:
     - that path ends deletable;
     - the marks return;
     - a second Start clears them again.
   - Update `d72_flow_test.exs`'s "Undo start not restoring it" case, and the Stop 4 clean-up order note in
     `d72-pitch-flow` if it's no longer needed (keep it if it's still the safer order).
2. **Nothing moves when the planned source loads (decision 4):** the Gantt batch dialog's "Planned pitch source"
   field must take the same height while loading as once loaded. Either:
   - reserve both lines (a skeleton or an invisible two-line placeholder); or
   - carry the planned source in the batch payload the dialog already has, so it renders with the dialog.

   Say which you chose. Check the batch page's Yeast section and Edit Batch's picker line the same way.
   - `tests/regression/production/d47-qa-fixes.spec.ts:32` (M1) must pass **unchanged**. It fails today because
     the step dates move 22 px after the dialog opens.
   - Add a Playwright check in `d72-pitch-flow`: open the dialog and read a step date's box. Wait for the
     planned source line, then read the box again: same `y`.

### B. The finished turn and Edit (spec §4.5; decision 15)

3. **The finished turn's view:**
   - no timers;
   - the header reads "Brewed 07:02–11:52" (the turn's start and finish, local time), with **Edit**, and with
     **Turn 2 →**, or **Batch page** on the batch's last turn;
   - stages collapsed on open (L2's per-session memory still applies once the brewer opens one);
   - inputs read-only;
   - a stage tag where something is missing: "1 reading not recorded", "2 readings not recorded" (count only the
     readings that stage asks for). Say what else counts as missing, if anything.

   Do it in all three layouts: desktop, tablet 800 × 1154 (and 1154 × 800 for the header), and phone 360 × 780.
4. **Edit:**
   - **Edit** turns on the ⋮ menus, "+ Add addition", and the readings (the D66 corrections, D66 spec §6.3) via
     `linesEditable`;
   - **Edit** again (the button shows its pressed state while on) turns them off;
   - Edit is per screen and per session: it is not saved and not shared with others on the turn;
   - every correction writes its Turn log and History line as now (decision 30).

   **The brewhouse device** needs a staff code for each correction, as now (the hold code doesn't carry into
   Edit; say if the existing flow already does that). People per §11. Other devices can't Edit: no button, and
   the server refuses as now.
   - Edit is offered only on a finished turn. A turn in progress keeps its normal controls.
   - **Two people:** while one person is in Edit, the other's screen keeps refreshing. The edit guard
     (Stop 1) protects a half-typed correction the same way it protects a half-typed reading.
5. **ExUnit:** a correction on a finished turn, by a person, by the device with a code, and by the device without
   a code (422 `staff_code_required`). Add rows to the parity and route matrices only if any route changed.

### C. Remove the `?w=1` readout

6. Delete `components/WidthReadout.tsx`, its mount in `main.tsx`, and any test or note that names it (the record
   keeps its history). `?w=1` on any page then shows nothing extra.

### D. Reseed (spec §14)

7. **`Seeds.Synthetic`:**
   - synthetic batches get planned sources: at least one brink (with a count), one yeast lot (bricks or
     pitchables), and one none;
   - brewed turns get `added_at` on their checks (from `checked_at`, as the migration filled them);
   - the brew-day salts, `turn_alarm` defaults, linked-by, and the bittering answers seed only where a §15
     scenario needs a starting row (say which, if any).

   Keep `setup/0` idempotent. Then ask me (`LEAD:`) to reseed local, and run your specs on the fresh seed.
8. **`[TEST-TEMP]` cleanup** (`Seeds.Synthetic.cleanup_temp/0`): every table D72 added or fills must be cleaned
   with its `[TEST-TEMP]` parent, in a delete order the foreign keys allow:
   - brew-day salts (`batch_recipe_salts` rows from a turn);
   - `brew_turn_bittering_answers`;
   - `brew_turn_pitches` linked-by;
   - the planned source columns (a `[TEST-TEMP]` brink or lot named by a non-temp batch: nilify, don't delete
     the batch).

   ExUnit: a `[TEST-TEMP]` batch with one of each is fully gone after `cleanup_temp/0`, and a `[SEED]` batch that
   planned a `[TEST-TEMP]` brink keeps its row with the source cleared.

### E. Tests, impact, COVERAGE, and the record

9. **Playwright:** add the finished-turn tests to a new `tests/regression/production/d72-finished.spec.ts` (or
   extend an existing `d72-*` spec; say which):
   - open a finished turn: no timers, "Brewed …", stages collapsed, "1 reading not recorded" on Post Boil;
   - Edit → a ⋮ correction saves and logs → Edit off: read-only again;
   - the device with a code at tablet width;
   - the phone header;
   - **Turn 2 →** and **Batch page** go where they say;
   - the A.2 box check from item 2.

   Run it twice, green, at `--workers=4`. Then every `d66-*` and `d72-*` spec, `d47-qa-fixes`, and the Gantt
   check-off specs (`steps`, `batches`, `d49-undo-retry`, `d50-brewhouse-device`, `pre-brew`), twice.
10. **`tests/impact.ts`:** add couplings for the finished-turn view and Edit, the reseed (`synthetic.ex`), and
    `cleanup_temp`. Make sure the Stop 4 `planned-pitch-source` entry selects `d47-qa-fixes`, since the batch
    dialog's layout is what broke it. Use `source: 'D72'` with a one-line `why`. Self-checks green. Show the
    selection for a change in `BatchDialog.tsx` and in `TurnHeader.tsx`.
11. **`rockcut-ui/tests/COVERAGE.md`:** a "D72: Brew turn screen" section like D66's:
    - every §15 scenario, mapped to its spec and test (or ExUnit file);
    - then **GAPs**: what only a person can check (sound and vibration, the wake lock on a real Android, slow
      network, two real devices), for the Stop 6 QA brief.
12. **`d72_turn_screen_COMPLETE.md`:**
    - a Runs row per run;
    - a "Stop 5" section (what changed, tests, commits);
    - the reseed and cleanup notes;
    - the Summary and the "Completed" line updated;
    - the "in progress" title changed to "ready for the gate".

## Checks

- `mix test` for the files you touched, then the full `mix test` once, on its own (Stop 4: 3,869).
- `mix compile --warnings-as-errors`.
- UI: `pnpm typecheck`, `pnpm exec vite build`, `pnpm lint`, `vitest` (Stop 4: 823).
- The Playwright specs above, twice, green, on the fresh seed.

## Report

Keep it short:
- commits (SHA and subject);
- ExUnit, vitest, and Playwright counts;
- one line per item;
- how decision 4 was fixed, and the d47 M1 result;
- what Undo start stores and restores;
- the seed changes and the reseed result;
- the tables `cleanup_temp` now covers;
- screenshots (paths only):
  - the finished turn at desktop, tablet, and phone;
  - Edit on;
  - the device's code prompt on a correction;
  - the Gantt batch dialog after load;
- the `impact.ts` entries and the selections;
- the COVERAGE section's GAPs;
- anything Stop 6 should know.

Mark questions for me with `LEAD:`.
