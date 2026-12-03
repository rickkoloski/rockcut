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
