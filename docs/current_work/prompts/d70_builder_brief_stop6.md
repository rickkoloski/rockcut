# D70 builder brief: Stop 6 (`@smoke`)

2026-12-03 · lead → builder.

## Read first

- **Spec:** `docs/current_work/specs/d70_qa_gate_phase1_spec.md` §3.2, §3.12 (selection plus smoke),
  and §4 G4.
- **Plan:** `docs/current_work/planning/d70_qa_gate_phase1_plan.md`, **"Stop 6"**.
- **Your own work:** `scripts/e2e-select.mjs` (`SMOKE_TAG` and the Stop 2 hook), `tests/impact.ts`
  (`KNOWN_FLAKES` and `SHARED_STATE`), and the Stop 3 table in the COMPLETE doc.

## Where and how

The same rules as before:
- Branch `d70-qa-gate`. Small commits, with paths staged by name, ending with
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. No push, merge, rebase, or stash.
- **No product code changes.**
- Never print a synthetic token.
- Don't edit anything outside the repo. No disk-wide `find`.
- Long commands go in a scratchpad script.

**Tests:** smoke runs and filtered runs only. No full or project-sized runs.

## Do

1. **Pick about 40–60 existing tests**, at least one happy path per area in spec §3.2:
   - sign-in and roles (`tests/smoke/`);
   - Scheduler;
   - time off;
   - the Taproom beer board;
   - tablet pairing and a staff-code action;
   - the Brewery task board;
   - the production Gantt;
   - ingredients (a lot and a count);
   - the recipe editor and the Brew Log (D68);
   - messaging;
   - Idea Boards;
   - Owners;
   - the non-PWA part of the update prompt. Find what that means in the specs; if nothing fits, say so.

   For each area, pick the **fastest stable** happy path. Use G2's per-test durations from the JSON in
   `e2e-results/20261203-190556/`.
   - **Not:** tests in `KNOWN_FLAKES` or `SHARED_STATE`, and tests with heavy `[TEST-TEMP]` setup.
   - **No new tests and no copies:** tag existing tests only.
2. **Tag them** with Playwright's tag option, `test('…', { tag: '@smoke' }, async …)`, or on a
   `describe`. The tag doesn't go in the title.
3. **List the set** in the COMPLETE doc: area, spec:line, title, G2 seconds, and why you picked it.
4. **Selection:** turn on the Stop 2 hook, so that `--changed` runs the selected specs **plus every
   `@smoke` test** in all projects. You refuse `--changed` with `--grep`, so build the union yourself,
   for example by adding the smoke tests' `file:line` to the selection. Make sure:
   - `--dry-run` prints the smoke count;
   - a full-suite selection doesn't add them twice.
5. **`pnpm e2e --grep @smoke`** must work through the stages. If the staged run is slower than 6
   minutes because single-worker projects run one after the other, report the per-stage minutes and
   suggest a fix. Don't change the stages on your own.
6. **RUNNING.md:** a short section on smoke: what it is, how to run it, and how to add or remove a test
   (each area keeps at least one).

## Checks (G4)

- `pnpm e2e --grep @smoke`, locally, **twice**: green both times, 6 min or less each, 0 flaky. Add a
  Runs row for each.
- `--changed` with a made-up production change, as a `--dry-run`: it shows the selection plus the smoke
  count, and a test isn't counted twice.
- `--list --grep @smoke` matches your list's count.
- Lint shows only the 3 known errors, both typechecks are clean, the `impact.ts` self-checks pass, and
  `--list` gives 1,169.

## Reply with

- Your commits.
- The smoke count by area, and the areas with no good candidate.
- Both G4 runs: minutes per stage, and the totals.
- The `--changed` dry-run evidence.
- `LEAD:` notes.

Then stop.
