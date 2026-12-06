# D70 builder brief: Stop 8 (process wording)

2026-12-03 · lead → builder.

## Read first

- **Spec:** `docs/current_work/specs/d70_qa_gate_phase1_spec.md` §2 (decisions 2, 3, 7, and 8, with
  the 2026-12-03 changes), §3.9, §3.10, and §3.12.
- **Plan:** `docs/current_work/planning/d70_qa_gate_phase1_plan.md`, **"Stop 8"**.
- **The files you edit:** `docs/process/three_environment_workflow.md` (read it whole first),
  `rockcut-ui/tests/RUNNING.md`, `docs/templates/stepwise_result_template.md`, and `CLAUDE.md`.

## Where and how

The same rules as before:
- Branch `d70-qa-gate`. Small commits, one per file, with paths staged by name, ending with
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. No push, merge, rebase, or stash.
- Docs only: no code or spec changes, and no test runs.
- Don't edit anything outside the repo. No disk-wide `find`.

**Style:** match each doc's voice and structure. Short, plain sentences, the Oxford comma, and no new
headings where an existing section fits. **Change only what D70 changes.** Don't rewrite sections that
are still right. Matt reads this diff before the final gate; it's his process.

## Do

1. **Workflow §3, the local gate:**
   - fix loops run `pnpm e2e --changed` (the selection from `tests/impact.ts` plus `@smoke`);
   - a spec that fails at a later run but wasn't selected is a **miss**: add or fix the entry on the
     same branch before the gate passes, and count it in the Runs table's misses column;
   - the **final** local gate is one full `pnpm e2e`;
   - shared code always runs the full suite; point to `SHARED` in `impact.ts` rather than copying the
     list;
   - ExUnit runs once per loop and **twice only at the final gate**;
   - the D44 gate order: local gate → independent local QA (360 px, slow network, and two people on one
     record) → DEV Playwright plus a shorter DEV QA;
   - `node scripts/selector-log.mjs --check` and `pnpm lint` are part of the local gate: no unmarked
     selector rows, and no new lint errors.
2. **Workflow §4, DEV:**
   - **step 5:** the full suite once per DEV deploy through `pnpm e2e`, with one retry on DEV; after a
     DEV fix, `pnpm e2e --changed` unless the fix touched shared code;
   - **step 7, the verdict:** duration, workers, not-run count, and **every flaky and possibly
     non-deterministic test**, each fixed or filed (5911), with `KNOWN_FLAKES` and `SHARED_STATE`
     updated to match. A known flake still counts as a failure.
3. **Workflow §6, selectors:**
   - point to `tests/SELECTOR_LOG.md` and the lint rules;
   - the order: flaky first, then any spec a deliverable touches is fixed in that change (its log line
     struck), then a sweep after D66;
   - the exception: a smell that holds up a deliverable gets only that flake fixed, logged in the Runs
     table.
4. **RUNNING.md:** make it read as one document, in this order:
   - `pnpm e2e` first;
   - the stage table (with stage 1's lanes);
   - `--changed` and `--dry-run`;
   - smoke;
   - retries on DEV only, with `E2E_RETRIES` for local checks;
   - `KNOWN_FLAKES` and `SHARED_STATE`;
   - the selector log;
   - the `--no-deps` notes kept for running single projects.

   You've written parts of this across Stops 1–7. Tidy the order and remove repeats; don't drop facts.
5. **The template:** a **Runs** table in `stepwise_result_template.md`, with the same columns as D70's
   COMPLETE doc (when, where, SHA, workers, projects, passed, failed, flaky, not run, minutes, reruns,
   misses, and notes, including non-deterministic notes), plus a short line on how to fill it.
6. **`CLAUDE.md`:**
   - the gate-order line no longer "waits on Rick";
   - the series D70 → D71 → D67 → D66 → D69;
   - the next ID D72;
   - D70 shown as **in progress**, not completed. I'll mark it complete at the end.
   - Read CLAUDE.md for every place these appear, and change only those.

## Check

- `git diff develop...HEAD --stat -- docs/process CLAUDE.md docs/templates rockcut-ui/tests/RUNNING.md`
- Every path, script name, flag, and list name you mention exists. Grep each against the tree, and list
  them in your reply.

## Reply with

- Your commits.
- For the workflow doc only: a short summary of each change, by section, for Matt to read.
- The path and flag check.
- `LEAD:` notes: anything in the workflow that now contradicts D70, and that you left alone because it's
  outside the spec.

Then stop.
