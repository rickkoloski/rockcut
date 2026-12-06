# D71 builder brief — Stop 2 (the copies in the suite)

2026-12-06 · lead → builder.

## Stop 1, from the lead's side

- Local `mix rockcut.synthetic.setup`: 32 personas. `status`: all 12 copies exist, active, authenticate (U1).
- `/api/roster` as owner: 16 people, no copy (U3).
- Accepted: `base_personas/0` for the parity fixtures, the welcome-notification skip, no staff codes.
- `status/0`'s 12 extra Argon2 checks: fine; nothing to do now.

## Read first

- **Spec:** §2 (decisions 1, 5, 8), §3.2, §4 (U4, U8, U9), §7.
- **Plan:** "Where things are" (the `authFile` choke point, `TEST_PARALLEL_INDEX`, names in assertions,
  people lists) and "Stop 2".
- `rockcut-ui/tests/config/test-env.ts`, `tests/auth.setup.ts`, `playwright.config.ts`, the 9 `apiAs`
  definitions (grep `export function apiAs` / `export async function apiAs`), `tests/RUNNING.md`.

Same "Where and how" rules as the Stop 1 brief (branch, commits, servers, no tokens printed, scratchpad
scripts, no full-suite runs, nothing outside the repo). **Stop after Stop 2 and report.**

## Do

1. **The copies in `test-env.ts`.** Mirror `worker_copies/0`: generate the 12 entries from the three
   originals (not hand-written), add their keys to `PersonaKey` (a template-literal type is fine), and
   keep `personaKeys` / `activePersonaKeys` covering them so `auth.setup.ts` mints and writes them.
   Add a self-check (a vitest or a setup-time assertion) that the TS list matches the API's (for example
   setup asserts the mint returned every copy key).
2. **The switch.** One place says a project uses copies. It must work for both `npx playwright test` and
   `pnpm e2e` (which runs projects with `--no-deps` in separate children). Suggested: a custom project
   `use` option is not readable at file load, so prefer something the worker process can read when the
   spec file loads, for example the project setting an env var through the runner and the config, or
   `process.env.TEST_PARALLEL_INDEX` plus the spec file's path (`regression/production/`, the
   `task-board-*` files). Choose the simplest that is correct, and say why in a comment.
   - **Turn it on for `production` and `brewery-board` now, while they're still `workers: 1`.** At one
     worker, `TEST_PARALLEL_INDEX` is 0, so every test uses the W1 copies. That isolates the effect of
     the copies from the effect of parallelism (Stop 5).
3. **`authFile(key)`:** with the switch on, `brewer1` / `brewer2` / `breweryMgr` resolve to the worker's
   copy (`TEST_PARALLEL_INDEX` 0–3 → W1–W4; fail loudly on an index ≥ 4). Everything else unchanged.
   Since every `apiAs` and every `storageState: authFile(...)` goes through it, check that no spec in
   the two projects reads a persona's token or email some other way (grep for `personas.brewer1`,
   `personas['brewer1']`, `.email`, and literal emails); route those through the same resolution.
4. **Names and emails in assertions:** add `personaName(key)` (and `personaEmail(key)` if needed) that
   follow the same resolution. Switch every literal "Jake Brewer", "Riley Wort", "Morgan Mash" (and their
   emails) in `production` and `brewery-board` specs to them. A spec never names a `W` key.
5. **The marker.** Copies are recognised by a name ending in ` W1`–` W4` (regex `/ W[1-4]$/`) or an
   email matching `/\.w[1-4]@rockcut-test\.com$/`. **Careful:** a plain `" W"` test also matches
   "Riley Wort". Export one `isWorkerCopy(nameOrEmail)` helper and use only that.
6. **Find the people lists and counts (U4).** With the switch on (still 1 worker), after a reseed run:
   - `npx playwright test --project=production --no-deps` and `--project=brewery-board --no-deps`, each
     tee'd to a log in your scratchpad;
   - then, because the copies now exist for everyone, the `chromium` specs that list people across
     departments: assignee pickers, Users & Roles, messaging channels and members, notifications,
     time-off reviewers, the managers audience. Find them with grep (`assignee`, `Users & Roles`,
     `recipients`, `members`, `toHaveCount`, `.length).toBe`) and run just those files.
   Every failure from the copies is a name, a list, or a count: fix it with the helpers or by ignoring
   `isWorkerCopy` entries. Don't change what a test checks, only how it gets the expected value.
   Anything that fails for another reason: report it, don't fix it. Ask me for a reseed between runs if
   the data looks left over.
7. **Record** each fixed spec (file:line, what it counted, the fix) in the COMPLETE doc under a "Stop 2:
   people lists" heading, and a Runs row for each run.

## Checks

- **U8:** a throwaway check (not committed) that `authFile('brewer1')` in a `production` spec gives the
  W1 file, and **U9:** in a `chromium` spec it gives `brewer1.json`. Show the two resolved paths.
- Both projects green at `workers: 1` with copies on.
- The `chromium` people specs you found, green.
- `pnpm lint` (only the 3 known errors), `pnpm exec tsc -p tsconfig.e2e.json` (or the repo's e2e
  typecheck), and vitest if you added one.
- **No full-suite run.** I run it after your report (shared test code changed).

## Report

Commits; how the switch works and why; the resolved paths (U8, U9); the run counts; the list of specs
you changed for names or counts; anything that failed for another reason; anything surprising.
