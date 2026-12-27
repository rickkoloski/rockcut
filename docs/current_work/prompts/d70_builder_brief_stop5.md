# D70 builder brief: Stop 5 (no literal batch numbers)

2026-12-03 · lead → builder.

## Read first

- **Spec:** `docs/current_work/specs/d70_qa_gate_phase1_spec.md` §3.6, and §4 G10.
- **Plan:** `docs/current_work/planning/d70_qa_gate_phase1_plan.md`, **"Stop 5"**.
- **Code:** `rockcut-ui/tests/regression/production/schedule.ts`, especially `seedState()`.

## Rick's probe (PortableMind #6262 Part E, copied here; you can't read PM)

`production` run alone at 4 workers on 2026-11-29 had 27 failures. These two groups are D70's:

- **Batch numbers asserted as literals (~15):**
  - `batches.spec.ts` P21, P32, P36–P39, and P60;
  - `d48-batch-changes` P65, P70, P72, and P83;
  - `d48-fix-cycle-1`, `-2`, `-4`, and `-5`;
  - `d47-qa-fixes` N7.

  P-numbers are numbered across **all** planned batches, so another worker's batch shifts them. For
  example, the test expected "Enos P2 → P5" and got "…P1 planned. Batch numbers updated…".
  **Fix pattern:** read the expected number from the API for that batch, or compute it from the test's
  own batches, instead of a literal.
- **The seed-schedule guard (~7):** "this test changed the seed schedule". The seeded **Oktoberfest
  X-number** moved from X1 to X4 because other workers pencilled batches (`d49-pencilled`,
  `d49-clean-not-sanitized`, `d56-gantt` gap 1, and `d64-harvest-touch`). X-numbers are renumbered
  globally too. **Fix pattern:** the guard ignores renumbering. It compares the seeded batches' dates
  and states, not their X- or P-numbers.

**Not D70's, list only:** tank list order (`tanks.spec.ts` P1, P4, and the reorder test; `gantt.spec.ts`
"rows follow the Tanks list order"); per-account view state (`d48-toolbar` P119, `d56-gantt` S16); and
`d49-task-list` (another worker's batch on the same day). These are D71's or later.

The probe ran one time each, so treat the list as a starting point. Your own grep decides the full set.

## Where and how

The same rules as before:
- Branch `d70-qa-gate`. Small commits, with paths staged by name, ending with
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. No push, merge, rebase, or stash.
- **No product code changes.**
- Never print a synthetic token.
- Don't edit anything outside the repo. No disk-wide `find`.
- Long commands go in a scratchpad script.
- Tests never edit or delete seeded reference rows.

**Tests:** filtered runs through `pnpm e2e` at the project's own 1 worker, with each run under about
10 min. Run every touched spec with `--repeat-each=3`. **No 4-worker runs of `production`:** the G10
probe is mine, and I run it after you report. Ask me for a reseed when you need one.

## Do

1. **Check the format first.**
   - Read how P- and X-numbers are shown in the UI and returned by the API: the label format of planned
     and pencilled batches (D47, D49).
   - Confirm from the code (API `production` context) that numbering is global by design. If it looks
     like a bug instead, stop and tell me.
2. **`seedState()`:**
   - strip a trailing ` X\d+` the same way it strips ` P\d+`;
   - check that the guard compares only what makes the seed schedule the seed schedule (dates and
     states), not a number;
   - say exactly what it compared before and what it compares after.
3. **Find every literal-number assertion.**
   - Start from the list above, then grep the production specs (and any other spec that checks a batch
     label, for example the Brewery board or `ingredients`/`d64`) for expected text containing
     `P\d+` or `X\d+`.
   - **Don't touch scenario IDs in test titles** (`P21: …` is a scenario, not a batch), comments, or
     batch numbers inside a test's own setup that the test controls.
4. **For each assertion:** read the expected number from the API for that batch, or compute it from
   the test's own batches. A small helper in `schedule.ts` is fine, for example "this batch's current P
   label". Keep what each test checks the same: a test about renumbering must still prove the
   renumbering, as a relative change (for example "goes from n to n + 3"), not an absolute number.
5. **Log every change** in the COMPLETE doc: file:line, the assertion before and after, and what it
   still proves.
6. **`impact.ts`:** if a spec still depends on other workers' batches after your change (for example
   `d49-task-list`), record it in `SHARED_STATE` with depends-on "shared data" and source "#6262 Part E".

## Checks

- Every touched spec passes 3× (`--repeat-each=3`) through `pnpm e2e` at its normal workers: 0 failed,
  0 flaky.
- **Your own collision check:** make another batch exist before the tests run, without 4 workers. For
  example, a temporary local `beforeAll` in one touched spec that plans an extra `[TEST-TEMP]` batch
  (and removes it in `afterAll`), or a throwaway spec run first in the same project. Show that the
  changed assertions still pass when the numbers shift, and that the old literal would have failed.
  Revert, and leave no `[TEST-TEMP]` rows behind (check through the API).
- A grep for literal `P\d+` or `X\d+` in expected text across the production specs: list every hit
  that's left, each with a reason.
- Lint shows only the 3 known errors, both typechecks are clean, the `impact.ts` self-checks pass, and
  `--list` gives 1,169.

## Reply with

- Your commits.
- The format and by-design findings.
- `seedState()` before and after.
- The number of assertions changed, by file.
- The collision-check evidence.
- The grep leftovers.
- `LEAD:` notes, including anything you expect my G10 probe to still trip over.

Then stop.
