# D74 builder brief: Stop 2 (part C: small fixes and `KNOWN_FLAKES` upkeep)

2026-12-28 · lead → builder.

## Read first

- **Spec (approved):** `docs/current_work/specs/d74_qa_gate_flakes_spec.md`: **§3.5, §3.6**, §3.8, §4 (G4, G7, G8).
- **Plan:** `docs/current_work/planning/d74_qa_gate_flakes_plan.md`: "Where things are", "Stops".
- **Record:** `docs/current_work/stepwise_results/d74_qa_gate_flakes_COMPLETE.md` (Stop 1 is in it; add a Stop 2
  section).
- **The flake lists:** PortableMind tasks **5911** and **7268** hold the history; the parts you need are below.

Stop after Stop 2 and report. After it I run the local gate, then the measuring run on DEV (Stop 3).

## Where and how

The same rules as Stop 1 (`prompts/d74_builder_brief_stop1.md`, "Where and how"); the fallback tag
`pre-d74-2026-12-28` stays. No product behavior changes. Don't start Stop 3 or any part B race fix.

## Do

### A. Task 7251: the D39 seed test's date window (spec §3.5)

1. `rockcut_api/test/rockcut_api/seeds/synthetic_test.exs:879` ("seeds three recurring tasks … (D39)") checks for
   an occurrence of "[SEED] Glycol check" (last Friday of the month, starting today) inside the board window
   today −3 to +27, so it fails Dec 26 – Jan 1 and in any month the window misses the next last Friday. Make it
   pass on every date: check the series (its rule and start) and that its first occurrence is the next last
   Friday on or after today, or freeze the date the seed and the test use. Don't change what the seed creates.
2. Prove it (G7): the test passes today (Dec 28, inside the failing range), and with the date set to a few others
   (e.g. Jan 2, Jan 30, Feb 28, Mar 1 and Dec 31 of a later year). Say how you set the date. Then the full
   `mix test` twice; both runs should now be fully green.

### B. The ExUnit seed in every gate (spec §3.5, §3.8; G8)

3. `docs/process/three_environment_workflow.md` §3 "Local gate" (`mix test` line ~76) and §4 (the DEV gate's
   ExUnit, if it names one): each `mix test` run records **the seed** (`Running ExUnit with seed: N`) and the
   **failing test names** in the deliverable's Runs table, and a first-run failure is replayed with `mix test
   --seed N` before it's called a flake. One or two sentences; keep the doc's style.
4. Optional, your call: a tiny wrapper (`rockcut_api/scripts/test_summary.sh` or a mix alias that doesn't change
   `mix test` itself) that prints the seed and the failing names at the end. If you add it, the doc names it.
   Say which you chose.
5. `docs/templates/cc_prompt_template.md` (the builder-brief template), if it has a checks section: the same
   rule in one line.

### C. `KNOWN_FLAKES` entries (spec §3.6; G4)

6. In `rockcut-ui/tests/impact.ts` `KNOWN_FLAKES`, add the hotfix gate's 14 (task 7268), `dependsOn: 'DEV load'`
   (they match on DEV runs only, like the existing "DEV load" entries; check how the runner applies that),
   `source: '7268 (v2026.12.27-2 DEV gate, c1701d82)'`, and a one-line `note` each:
   - Failed: `production/d66-yeast.spec.ts:316`, `production/d69-ferm-screen.spec.ts:324`,
     `production/d72-finished.spec.ts:216` and `:253`, `production/d72-lines.spec.ts:153` and `:179`,
     `production/d72-shell.spec.ts:426`, `:447`, `:498` and `:529`.
   - Flaky: `production/d69-ferm-screen.spec.ts:378`, `production/d72-carry-ins.spec.ts:157`,
     `tasks/task-board-follow-ups.spec.ts:332`, `ingredients/d64.spec.ts:80`.
   The line numbers are the test lines in the hotfix gate's log (`/tmp/claude-501/pwlogs/hotfix-20261227-dev-e2e.log`,
   "Failed (18)" and "Flaky (6)" near the end; filter `Authorization` and `Bearer` lines if you read it). Check each
   still points at the same test on this branch; if a line moved, use the current one and say so.
7. Add P123, `production/d49-clean-not-sanitized.spec.ts:99`, `dependsOn: 'shared data'`, both targets, `source:
   '5911, 7268 (hotfix local run)'`, note: the CIP tank pick highlights but doesn't select while another worker
   changes the tank list; leftover `[TEST-TEMP]` tanks make the list long. (Its fix is part B, Stop 5.)
8. Show it works: `pnpm e2e --dry-run` (or the runner's own check) accepts the file, and the summary code marks one
   of the new entries as known (a vitest or the D-check, whichever the runner already uses for `KNOWN_FLAKES`).

### D. Record

9. COMPLETE doc: a **Stop 2** section (what changed, commits), the 7251 dates tried, the two `mix test` runs with
   their seeds in the Runs table, and the entry count of `KNOWN_FLAKES` before and after (48 before Stop 2, plus
   whatever Stop 1 changed).

## Checks

- ExUnit: the seed test, then the full `mix test` twice (report counts and both seeds; both green).
  `mix compile --warnings-as-errors`.
- UI: `pnpm typecheck`, `pnpm lint` (0 errors), `vitest`.
- No Playwright run is needed for this stop beyond step 8's check. The full local run after it is mine.

## Report

Commits (SHA and subject); test counts and seeds; per section (A–D) a few lines; how you set the date for 7251;
the wrapper choice; the `KNOWN_FLAKES` count before and after; any line that moved. Mark questions with `LEAD:`.
Keep it short.
