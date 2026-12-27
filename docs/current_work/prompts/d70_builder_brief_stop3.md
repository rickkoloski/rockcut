# D70 builder brief: Stop 3 (one retry on DEV, and the order-dependence check)

2026-12-03 · lead → builder.

## Read first

- **Spec:** `docs/current_work/specs/d70_qa_gate_phase1_spec.md` §3.3, decision 3's exception (a test
  smell may be fixed in D70), and §4 G5 and G6.
- **Plan:** `docs/current_work/planning/d70_qa_gate_phase1_plan.md`, **"Stop 3"**.
- **Your own work:** `tests/impact.ts` (`KNOWN_FLAKES`, and the rule that every possibly
  non-deterministic test gets an entry, spec §3.12) and the runner's flaky counting from Stop 1.

## Where and how

The same rules as Stops 1 and 2:
- Branch `d70-qa-gate`. Small commits, with paths staged by name, ending with
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. No push, merge, rebase, or stash.
- No product code changes.
- Never print a synthetic token.
- Don't edit anything outside the repo. No disk-wide `find`.
- Put long commands in a scratchpad script.

**Tests:** filtered runs only. Each run must be one file or a few tests, under about 5 min. No project
or full runs. **DEV is mine:** don't set `E2E_TARGET=dev`. G5 and G6 on DEV happen in my DEV gate at
Stop 9. Your checks are the local versions below. If you need a reseed or a server restart, ask me.

**Data:** tests never edit or delete seeded reference rows. A spec you change must still restore
everything it changes.

## Do

1. **Confirm Playwright's retry behavior** with a throwaway spec that's never committed. Check the
   installed version, then show:
   - when a test fails, the file's `afterAll` runs before its worker is thrown away;
   - the retry starts in a fresh worker, with `beforeAll` run again;
   - what happens in `mode: 'serial'`: does the whole group rerun?

   Record the results, with the version, in the COMPLETE doc. If any of this doesn't hold, stop and tell
   me before going on, because the plan assumes it.
2. **`playwright.config.ts`:** `retries: 1` when the profile is DEV, otherwise `0`, with a one-line
   comment pointing at spec §3.3. An env override for local checks only (for example
   `E2E_RETRIES=1`) is fine if you document it in RUNNING.md. Plain local runs stay at `retries: 0`.
   `--list` still gives 1,169.
3. **The `afterAll` and order check.** Cover every file with an `afterAll` (the plan says about 82)
   and every `mode: 'serial'` file (about 5). Count them yourself with `grep`. For each file, decide:
   - **(a) Independent:** each test sets up what it needs, and a retry of any one test alone is safe.
     Most files should be this.
   - **(b) Restore per test:** move the restore into `afterEach`, or into a `try/finally` in the test,
     so a failed attempt leaves nothing behind.
   - **(c) Serial:** `test.describe.configure({ mode: 'serial' })`, when later tests really build on
     earlier ones. Use it only if step 1 shows a serial group reruns as a group.
   - **(d) Retries off for the file**, with a one-line reason in the file.

   Start with the known ones:
   - `recipes`: the IBU equation, Ale's knockout, and the `[SEED]` brand targets;
   - `ingredients/d63-stop-3`: Brewery settings;
   - `owners` O2: `office1` in Owners.

   - **Reading the code decides it.** A short run of one test alone (`--grep` on its title) confirms a
     suspected dependence; it doesn't replace reading.
   - Prefer (a) or (b) over (c) or (d).
   - Every file you mark (b), (c), or (d) gets an `impact.ts` record of what it depends on, as spec
     §3.12 says. Use `KNOWN_FLAKES` with depends-on `order` or `shared data`, or a new list if that fits
     better. Say which.
   - **The table** goes in the COMPLETE doc: file, `afterAll` or `serial`, what's shared, outcome
     (a/b/c/d), and the change made. Every file gets a row.
4. **The runner:** check that a test which fails and then passes on retry is **flaky**, never passed,
   in both the table and the Flaky list. A known flake that's retried and passes gets its `known flake:`
   mark there too. A test that fails both attempts is **failed**.
5. **RUNNING.md:** a short section on retries: DEV only; flaky means "look at it"; and how to add a flaky
   test to `KNOWN_FLAKES` or fix it.

## Checks (local)

- **G5, local version:** with retries forced to 1 by your override, run a scratch spec (never
  committed) through `pnpm e2e` with a file filter. The spec has one test that fails on attempt 0 and
  passes on attempt 1 (`testInfo.retry`), and one that fails both times. Show the first is flaky and the
  second is failed, with exit 1 and 0 not run. Delete the spec afterwards.
- **G6, local version:** pick one file you changed to (b), and one more if you can. Make one of its
  tests fail partway, after the shared change and before the restore, with a local edit that's never
  committed. Run that file with the retry override. Show the retry starts from restored state, and that
  after the run the shared state matches the seed. Read it through the API as a seeded persona, never by
  printing tokens. Revert the edit.
- `pnpm lint` shows only the 3 known errors, and both typechecks are clean. The `impact.ts`
  self-checks pass. `--list` gives 1,169.

## Reply with

- Your commits.
- Step 1's results, with the Playwright version.
- Counts of the (a)/(b)/(c)/(d) outcomes, and the files that aren't (a).
- Each check with its evidence.
- `LEAD:` notes: anything that needs a full or DEV run to prove, any spec you couldn't fix inside the
  rules, and anything in the plan that didn't fit.

Then stop.
