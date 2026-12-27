# D72 builder brief: Stop 4 (the pitch and the flow)

2026-12-22 · lead → builder. Stop 3 is done (`d72_turn_screen_COMPLETE.md`, through `2d719469`; lead
decisions for Stop 3 in `a6a53d2a`).

## Read first

- **Spec (approved):** `docs/current_work/specs/d72_turn_screen_redesign_spec.md`:
  - decisions 22–24, 31, 32, 35, 36;
  - **§7** (all of it), **§10**, §11 (the planned source and Check off now rows), §14;
  - §15 "Pitch" and "Flow";
  - §16: L9, L13, L15, L16.
- **Plan:** `docs/current_work/planning/d72_turn_screen_redesign_plan.md`: "Shape" (Planned pitch source;
  Check off now and No brew record), "Stops" (Stop 4), "Risks" (one pitch weight function misses a caller;
  device writes widen).
- **The record:** `stepwise_results/d72_turn_screen_COMPLETE.md`: the 7093 row (`Ledger.pitch_for_planned/2`
  from Stop 0), Stop 0's note that the planned source arrives in Stop 4, your Stop 3 notes for Stop 4, and
  **Lead decisions (Stop 3)**.

Stop after Stop 4 and report. Stop 5 comes as its own brief.

## Where and how

The rules are the same as Stop 3's brief (`d72_builder_brief_stop3.md`, "Where and how"). In short:
- Branch `d72-turn-screen` in `~/src/rockcut`; don't switch.
- Small commits, paths staged by name, with the Co-Authored-By line. Don't push, merge, rebase, or stash.
- The lead owns the servers, migrations on the dev DB, API restarts, and reseeds: ask with `LEAD:`.
- No `fly`. `mix format` on changed files only. Never print tokens.
- `pnpm typecheck`, not `pnpm tsc --noEmit`.
- Oxford comma in UI copy and docs.
- **No full-suite Playwright runs:** run the specs you add or change, plus every `d66-*` and `d72-*` spec.
  **The lead runs the full local run** at the end of this stop, after your report.
- **Don't run full `mix test` alongside a Playwright run** (Stop 3 lost three tests to it), and don't
  recompile during one.
- **A spec that fails on its first run after a new MUI icon import:** rerun it once before debugging (Vite
  re-optimizes and reloads open pages).
- **Scratch files** go in a fresh folder named by absolute path. Don't revert files with `git checkout` (it's
  blocked): copy a file aside first and copy it back.
- **Not in Stop 4:** the finished turn's Edit mode, removing the `?w=1` readout, the reseed, and COVERAGE
  (Stop 5). Top-up pitches and planning several sources (D69).

## Do

### A. Carry-ins from Stop 3 (lead decisions 3 and 5)

1. **Remove a brew-day salt** added by mistake: in its ⋮ menu while unchecked (a checked one is un-checked
   first). It deletes that turn's `batch_recipe_salts` row and writes a Turn log line through
   `TurnSentences` ("Removed Gypsum (0.5 oz, kettle fill)"). Recipe salts can't be removed this way. ExUnit
   for both, and that a checked brew-day salt is refused with a sentence.
2. **The NEXT box keeps its width on desktop:** a long line name ends in "…" inside a fixed width; the full
   name is in a tooltip. Check it at 1440 and 1300 px.

### B. The planned pitch source (spec §7.1; decisions 22–24; L9)

3. **Migration:** `batches.planned_yeast_brink_id` and `planned_yeast_lot_id` (nullable FKs, `on_delete:
   :nilify_all`), a check constraint that at most one is set. Reversible. Ask me to run it on the dev DB.
4. **`Batch` changeset** validates the pair (a 422 sentence when both are given) and that a lot is a yeast
   lot (bricks or pitchables). The existing batch update sets it, with `lock_version`.
5. **Set it while planning:**
   - the batch page's Yeast section: "Planned source: YB2 · Change", or "Planned source: none · Pick";
   - the Gantt batch dialog and Edit Batch: a "Planned pitch source" field.
   - **The picker (L9):** brinks and yeast lots with the recipe's yeast strain first; the rest under
     "Other strains…". Each option names its latest count or what's left ("YB2 · 1,410 M/mL counted 12/12",
     "WLP001 lot 4417 · 3 pitchables left"). One shared picker component for all three places and the turn
     screen.
   - A dumped brink or used-up lot stays named: "YB2 is empty · Change".
6. **Change it on the turn screen:** the Post Boil pitch line's lot link opens the same picker.
   - It's its own small endpoint (for example `PUT /api/batches/:id/planned_pitch_source`), so
     `Authz.Device` can allow only it: **the brewhouse device with a staff code**, logged with the person
     and "on <device>". People per §11. Other devices 403.
   - Parity rows and `device_route_matrix_test` rows. A changed source writes a Log/History sentence
     through `TurnSentences` ("Ana changed the planned pitch source: YB2 → WLP001 lot 4417").

### C. One pitch weight on the planned source (spec §7.2; 7093)

7. **`Recipes.Ledger.pitch_for_planned/2`** now reads the batch's planned source (it read the Pitch form's
   chosen brink, else "selection needed", since Stop 0). Results and wording per §7.2:
   - brink with a count on or before the pitch day → the weight: cells needed ÷ latest count × 8.8 lb/gal,
     rounded to 0.5 lb ("36.5 lb from YB2 · 1,410 M/mL counted 12/12");
   - brink with no count → **"Count needed"** ("YB2 has no cell count. Count it to see the weight to
     pitch.");
   - lot → the count to pitch from the product's pitch size ("3 bricks");
   - none → **"Selection needed"** ("Needs 47,045 billion cells. Pick a brink or a lab lot.").
8. **The same answer everywhere:** the header targets, the Post Boil pitch line, the batch page's Yeast
   section, the Brew Log (L16: one page still), and the **Pitch form's prefill** (it opens with the planned
   source chosen and its weight or count filled in).
   - After a pitch, the line shows what was pitched and what's still needed: "Pitched 24.5 lb from YB2 ·
     12.5 lb more needed" (D66 L10 unchanged).
   - Grep the turn and sheet paths for any leftover `slurry_lb` use in pitch figures; there should be none.
   - Extend `d72_pitch_weight_test.exs`: each §7.2 state from a planned source, the three places agree, a
     planned source changed on the turn screen, and the Pitch form prefill.
9. **The recipe editor's Yeast column (decision 35):** header **"Est. slurry lb"**, with a tooltip "At
   1.0 billion cells/mL (Brewery settings)" that shows the setting's current value. Nothing else in the
   editor changes.

### D. Link a source keeps the pitcher (decision 36; task 7113)

10. The pitch row keeps who pitched and adds **"linked by"** with the linker's name and time when someone
    else links the source (a device with a staff code, or a person). History: "Staff 2 linked the source:
    YB4 (49 lb)". The same person linking adds nothing extra.
    - Store the linker on the pitch record (a migration if it needs columns: `linked_by_id`,
      `linked_by_device_id`, `linked_at`; say which).
    - The Turn log, the turn's History, and the batch page's Log use the same sentence (decision 30).
    - ExUnit: another person links (row and History), the same person links (no extra), a device with
      Staff 2's code links (the person and "on <device>").

### E. The flow (spec §10; decisions 31, 32; L15)

11. **Check off now:**
    - Pull the Gantt's brew-day check-off flow (the early/late question, the move prompt, Undo) out of
      `StepDialog.tsx` / `flows.tsx` into one hook that the Gantt and the turn screen both call. The Gantt's
      behavior doesn't change: its production specs prove it.
    - After the day's last turn is finished, "Check off Brew day?" offers **Check off now** (today; the
      questions only when one applies) and **Not now**.
    - **Not now** leaves "Brew day not checked off · Check off" in the turn header and on the batch page
      until it's checked (L15: only after the day's last turn is finished and the step isn't checked).
    - The turn payload carries `brew_day_step: {id, checked}` and whether the day's last turn is finished.
    - **The brewhouse device with a staff code** may do it (§11); add its `Authz.Device` entry, parity rows,
      and route-matrix rows.
12. **No brew record cleared at Start (decision 32):** `BrewDay.start` on a batch with the No brew record
    approval clears its marks (header, batch page, flags) in the same transaction and writes a History/Log
    event "No brew record approved by …, later brewed turn 1". The approval stays in History. Undo start
    doesn't bring the marks back (say if that's a problem).
13. **ExUnit:**
    - Check off now from the turn: the step checked as today; a late brew asks its question; Undo;
    - the device with a code; a device without a code (422 `staff_code_required`, as in Stop 2's decision 1);
    - the L15 line's rule;
    - No brew record cleared at Start, with the History sentence.

### F. Tests and record

14. **Playwright** (new spec `tests/regression/production/d72-pitch-flow.spec.ts`):
    - batch page Yeast → Planned source → a brink with a count: the turn screen's header and Post Boil show
      the weight; the Brew Log shows the same;
    - change it on the Post Boil line, as `breweryDevice` with a staff code, to a bricks lot: "3 bricks";
      Pitch opens with that lot chosen;
    - a brink with no count: "Count needed"; none: "Selection needed";
    - Staff 1 pitches No record; Staff 2 links a source: the row says pitched by Staff 1, linked by Staff 2;
    - recipe editor: "Est. slurry lb" with the tooltip;
    - finish the last turn → Check off now → the step is checked and the batch is Fermenting; another batch:
      Not now → the header and batch page line;
    - No brew record approved → Start turn 1 → the marks are gone, History keeps the approval;
    - remove a brew-day salt.

    Desktop, plus the Post Boil line and the header at tablet (800 × 1154) and phone (360 × 780). Twice,
    green, at `--workers=4` where its project copies. Then every `d66-*`, `d72-*`, and the Gantt specs that
    cover brew-day check-off (name them), twice.
15. **`tests/impact.ts`:** couplings for the planned source (API and picker), `pitch_for_planned`, the
    shared check-off hook (↔ the Gantt check-off specs and `d72-pitch-flow`), and Link a source. `source:
    'D72'`, a one-line `why`. Self-checks green. Show the selection for a change in the check-off hook.
16. **`d72_turn_screen_COMPLETE.md`:** a Runs row per run, a "Stop 4" section (what changed, tests,
    commits), the migrations under Migrations, and the Summary and "Completed" line updated.

## Checks

- `mix test` for the files you touched, then the full `mix test` once, on its own (Stop 3: 3,849).
- `mix compile --warnings-as-errors`.
- UI: `pnpm typecheck`, `pnpm exec vite build`, `pnpm lint`, `vitest` (Stop 3: 823).
- The Playwright specs above, twice, green.

## Report

Keep it short:
- commits (SHA and subject);
- ExUnit, vitest, and Playwright counts;
- one line per item;
- the migrations (names, what they add);
- the new endpoints and `Authz.Device` entries;
- where the check-off hook lives and what the Gantt now calls;
- screenshots (paths only): the header and Post Boil with a weight, "Count needed", "Selection needed",
  "3 bricks", the linked-by row, "Brew day not checked off", and the tablet Post Boil line;
- the `impact.ts` entries and the selection;
- anything Stop 5 should know.

Mark questions for me with `LEAD:`.
