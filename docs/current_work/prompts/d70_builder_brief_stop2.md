# D70 builder brief: Stop 2 (recorded test knowledge and `--changed`)

2026-12-03 · lead → builder.

## Read first

- **Spec:** `docs/current_work/specs/d70_qa_gate_phase1_spec.md`: §2 decisions 2 and 8, §3.12, and §4
  G12–G14.
- **Plan:** `docs/current_work/planning/d70_qa_gate_phase1_plan.md`: "Ground rules", "Where things are",
  and **"Stop 2"**. The plan has the entry shape, the selection steps, the starting entries, and the
  `SHARED` list.
- **The sources of today's knowledge:** the `playwright.config.ts` comments, `tests/RUNNING.md`, task
  5911 (as written up in RUNNING.md or the handoffs; don't go looking on disk outside the repo), and the
  `stepwise_results/d6x_*_COMPLETE.md` docs.
- **Your runner:** `rockcut-ui/scripts/e2e.mjs` as it is now: stages, lanes, `e2e-results/<ts>/`, and
  per-stage `--output`.

**Matt's principle (decision 8):** what we learn while building is written down once in `impact.ts`
and used by the runner, not worked out again by judgment on each run. Every entry needs a `why` and a
`source`. If you can't find a source for a coupling, say so in a `LEAD:` note; don't make one up.

## Where and how

The same rules as Stop 1:
- Branch `d70-qa-gate`.
- Small commits, with paths staged by name, ending with
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. No push, merge, rebase, or stash.
- No product code changes.
- Never print a synthetic token.
- Don't edit anything outside the repo.
- No disk-wide `find`.

**Tests: dry runs only.** `--dry-run` prints the selection and runs nothing. Every check below works as a
dry run. At most **one** short real run, to show a selection really goes through the stages: pick a
range or a made-up change that selects one or two small specs, under 3 min. No full or project-sized
runs. I run those.

**Shell:** keep long commands in a script file in your scratchpad, and run that, rather than inline
zsh array syntax (`${(@f)…}`). The inline form triggers permission prompts that stall you.

## Do

1. **`rockcut-ui/tests/impact.ts`:** `Entry`, `SHARED`, `NO_TESTS`, and `ENTRIES`, as in the plan.
   - **Starting entries:** one per coupling in the config comments and RUNNING.md, plus the D49, D64,
     and D68 couplings, plus one `when.paths` entry per app area.
   - **Check every path glob against the tree** (`git ls-files`), not from memory. Each glob must match
     at least one file. Add a self-check that fails loudly on a glob that matches nothing.
2. **The runner:** `--changed [range]` (default `develop...HEAD`) and `--dry-run`, following the plan's
   selection steps 1–7.
   - Fail-safe: any `SHARED` path, or any path with no entry and not in `NO_TESTS`, selects the full
     suite. Print the reason, and for each unmapped path, "no entry: add one".
   - Print each applied entry with its `why` and `source`.
   - The selection then runs through the same stages and lanes. A stage left with no specs is
     skipped, as now.
   - `@smoke` doesn't exist until Stop 6. For now, leave a clearly marked hook for it.
   - `--changed` together with a file filter or `--grep`: refuse it, or define it. Say which.
3. **`playwright.config.ts`:** the coupling comments now point to `impact.ts` instead of repeating it.
   Keep one short line per project. **Keep every `dependencies` entry.** `--list` must still give
   1,169.
4. **`tests/RUNNING.md`:** a short section covering `pnpm e2e --changed`, `--dry-run`, and how to add an
   entry when a run finds a miss (spec §3.12, "How it learns").
5. **The D63–D68 check** (plan Stop 2): for D63, D64, D65, and D68, run `--changed <range> --dry-run`
   on each deliverable's merge range and on each of its fix-cycle commits or ranges. List the specs
   that failed during its gates, from its COMPLETE doc and QA reports. Every failed spec must be
   selected, or the diff must have gone to the full suite. Fix entries until that holds.
   - Put the table in `d70_qa_gate_COMPLETE.md`: deliverable or range, selection size or "full (why)",
     failed specs, all covered?
   - Note which failures were flakes (S73 and the like). A flake still has to be covered.
6. **Runs table:** a row for the real run, and one row covering the dry-run checks.

## Checks (dry runs)

- **G12:** a range or made-up change under `rockcut-ui/src/pages/production/` (or the production API
  area) selects `production`, `brewery-board` (D49), and whatever else the entries say. Each applied
  entry is printed with its `why`.
- **G13:** a change under `rockcut-ui/src/lib/` selects the full suite and says why. So does a path no
  entry covers, with "no entry: add one".
- **G14:** remove one entry the D-check relies on, show the D-check now misses a spec, then put the
  entry back and show it's covered again.
- **Self-check:** a glob that matches nothing fails the runner with a clear message. Show this with a
  temporary bad glob, then revert it.
- `--list` still gives 1,169. `pnpm lint` shows only the 3 known errors, and `tsc` is clean (make sure
  it covers `impact.ts`).

## Reply with

- Your commits.
- The number of entries, by kind: coupling, area, and shared.
- The D63–D68 table.
- Each check with its evidence.
- The exact new output lines for `--changed` and `--dry-run`, so I can update `pwwatch.sh`.
- `LEAD:` notes: couplings you couldn't source, any place the plan didn't fit, and anything that
  surprised you in the D-check (for example, how many diffs went to the full suite).

Then stop. Stop 3 comes as its own brief.

---

# Stop 2 follow-up: Matt's decisions (2026-12-03, lead → builder)

The same rules as Stop 2: dry runs only, and at most one real run under 3 min.

## Decision A: split `src/lib` (this changes spec §2 decision 2)

- `rockcut-ui/src/lib/**/*.test.ts` and other unit-test files go in `NO_TESTS`. They're vitest, and no
  e2e test uses them.
- **Area files** go under their area's entry in `impact.ts`, listed by name, not by wildcard. Examples:
  `lib/production.ts`, `lib/purchasing.ts`, `lib/recipes.ts`, and `lib/harvest.ts`.
  - A file is an area file when only that area's pages and components import it. Use an import scan to
    decide the starting list, then record the result as data in the file.
- **Everything else** in `src/lib` stays in `SHARED`, for example `api.ts`, `codedApi.ts`,
  `datetime.ts`, and `colors.ts`. If you're unsure about a file, it's shared.
- **Self-check:** the runner fails, as it does for a bad glob, if a `lib` file listed under one area is
  imported from another area's code. The message says to move the file to `SHARED` or to that area too.
  Show this with a temporary import, then revert it.
- Do the same for `src/components/**` and `src/hooks/**` only if the split is just as clear. Otherwise
  leave them shared and say why.

## Decision B: record known flakes

- Add `KNOWN_FLAKES` to `impact.ts`. For each entry, record:
  - the spec, with `file:line` or its title;
  - what it depends on: timing, touch drag, DEV load, shared data, the clock or date, or order;
  - its source (deliverable, run, or 5911);
  - a short note.
- Start with the flakes found in the D63–D68 check (S73, R2, O13, S123, d58 managers and S16, S160,
  T9, d63-fix-2), the DEV-load timeouts, and the 5911 lines in RUNNING.md and the handoffs. Also add
  today's `timeoff` M5 `ECONNRESET` from my G2 rerun, with source "D70 G2 rerun".
  - **D64's S73 was a real regression, not a flake.** Keep that clear in the note: the flake entry is
    for S73's touch-drag timing.
- **Runner:** in the summary, a failed or flaky test that matches `KNOWN_FLAKES` gets `known flake:
  <depends on>` on its line. It still counts as failed, and the exit code doesn't change.
- **D-check:** a failed spec that's in `KNOWN_FLAKES` counts as "recorded (flake)", not a miss. A failed
  spec that's neither selected nor recorded is still a miss.

## The D64 ingredients → production coupling

Keep it as it is, with the full `production` project. Narrowing it to the `seedState()` specs would be
judgment without a record. Note the cost in its `why`.

## Then

1. Rerun the D63–D68 check and update the table: deliverable or range, selection size or "full (why)",
   failed specs, covered / recorded (flake) / miss. Add a line: the number of ranges that go to the full
   suite, before and after the split.
2. Rerun G12, G13, and G14, and both self-checks, as dry runs. G13 now uses a **shared** `lib` file, for
   example `api.ts`.
3. **Spec:** in `docs/current_work/specs/d70_qa_gate_phase1_spec.md`:
   - change decision 2's shared-code list so it reads "shared `src/lib` files (area files are listed
     under their areas in `impact.ts`)";
   - add `KNOWN_FLAKES` to §3.12;
   - mark both with "Changed 2026-12-03 (Matt): …".
4. RUNNING.md: one line each on the `lib` split and on `KNOWN_FLAKES`.
5. Commit, don't push. Reply with your commits, the new table, the check evidence, and any changes to the
   output lines. Then stop.
