# D71: Per-worker test users — Plan

2026-12-06 · lead. **Spec:** `specs/d71_per_worker_test_users_spec.md` (approved by Matt 2026-12-06; A1
answered). **Branch:** `d71-per-worker-users`, from `develop` @ `ee41456` (spec commit `d8e8e4e`). The
builder works in `~/src/rockcut`.

**Fallback point (#6722 §5):** tag `pre-d71-2026-12-06` → `ee4145697ce8eb414787ec2b5e186f5a77c0e669`
(annotated, pushed 2026-12-06). DEV snapshot `vs_Z7YonnZYMlkiX85GDbK` (2026-12-06, 5-day retention); the
lead takes a fresh one right before the first D71 DEV deploy and records it here and in the COMPLETE doc.

**Ground rules for every stop:**
- Each stop is one or more commits that leave `pnpm e2e` green for what it touched. We can stop after any
  of them.
- **No product behavior changes.** App edits only for a `data-testid` a fixed test needs. The seed
  (`seeds/synthetic.ex`) is test infrastructure and may change.
- Long runs go in their own herdr tab with `2>&1 | tee -i <log>` and a status split; never `> log`.
  Start full runs before 23:00 Denver, after a fresh reseed.
- Fix loops: the affected specs plus smoke (`pnpm e2e --changed`); the full suite at the end of a stop
  only if it touched shared code, the seed, the auth setup, or the runner.
- Every run goes in the Runs table (`stepwise_results/d71_per_worker_users_COMPLETE.md`, started in
  Stop 1); every flaky or possibly non-deterministic test with its cause, a fix, or a 5911 line.
- Never run repo-wide `mix format` in `rockcut_api`; format only the files you changed.

## Where things are (as of `ee41456`)

- **Seed:** `rockcut_api/lib/rockcut_api/seeds/synthetic.ex`. `@personas` (line ~160) is
  `{key, email local part, name, memberships, flags}`; the existing `hidden` persona is the model for
  `schedulable: false`. `setup/1`, `reset_board_settings/0` (~412), `status/0` (~436), `mint_tokens/0`
  (~513, also 40 `bartender2` spares) all walk `personas()`. Release entry points in
  `lib/rockcut_api/release.ex` (`seed_synthetic`, `synthetic_status`, `mint_tokens_json`);
  `mix rockcut.synthetic.token --all` locally. Behind `Guard.guard!()`.
- **Suite personas:** `rockcut-ui/tests/config/test-env.ts`: `PersonaKey`, `personas`, `activePersonaKeys`,
  `authFile(key)` → `tests/.playwright-auth/<key>.json`. `tests/auth.setup.ts` mints all and writes one
  storageState per active persona.
- **`apiAs` is defined 9 times** (`scheduler/helpers.ts`, `production/helpers.ts`, `production/d56.ts`,
  `brewery/taskBoardHelpers.ts`, and the owners, ideas, timeoff, recipes, ingredients helpers). Each
  reads `authFile(persona)` and caches one client per persona per worker. So **`authFile` is the one
  choke point**: if it returns the worker's copy, every `apiAs` and every `test.use({ storageState })`
  follows. `production` and `brewery-board` call `apiAs` ~294 times and `storageState: authFile` ~103.
- **Worker identity at load time:** `test.use({ storageState: authFile('brewer1') })` runs when the
  worker loads the file, before `test.info()` exists. Playwright sets `TEST_PARALLEL_INDEX` in each
  worker process's environment; use that (0–3 → W1–W4). Which project the worker serves isn't in the
  environment; the plan's suggestion is a project-level `use` option or a per-project env var
  (for example `E2E_WORKER_COPIES=1` set through the project's `use`/the runner lane) — the builder
  picks the simplest one that works for both `npx playwright test` and `pnpm e2e`, and documents it.
- **Names in assertions:** 14 spec files assert persona names in the UI ("Jake Brewer", "Riley Wort",
  "Morgan Mash"). In a copying project these must come from the same helper (the copy's name is
  `Jake Brewer W1`), never a literal.
- **People lists and counts:** about 120 spec files mention assignees, recipients, or `toHaveCount`
  alongside brewer1/breweryMgr; most won't be counting people. Stop 2 narrows it with a run, not by
  reading all of them (see Stop 2).
- **Staff codes:** `production/device.ts` `staffWithCode()` makes a `[TEST-TEMP]` person with a code, so
  production device specs don't need the copies to have codes. Check the brewery-board device specs.
- **Config:** `rockcut-ui/playwright.config.ts`: `production` (`workers: 1`), `brewery-board`
  (`workers: 1`, after `production`). **Runner:** `scripts/e2e.mjs` `STAGES`: stage 1 lane a =
  `production` (workers 1), lane b = `chromium`, `idea-boards`, `owners`, `timeoff` (total − 1); stage 2 =
  `brewery-board`, `board-replace`.
- **Collisions:** `production/tanks.spec.ts:107` P2; `production/d49-pencilled.spec.ts:82` P131;
  `production/batches.spec.ts:296` P36–P39 (and the helper at :57); `production/d49-task-list.spec.ts:82`
  (Show planned batches); `d48-toolbar` P119, P121; `d56-gantt` S16. `SHARED_STATE` in `tests/impact.ts`
  (~704) records them.
- **S73:** `brewery/task-board-phone.spec.ts:546`; `touchDrag` at `brewery/taskBoardHelpers.ts:277`,
  `dropSpot` at :174. Findings and the four fixes: D70 COMPLETE, "S73".

## Stops

### Stop 1: the copies in the seed (spec 3.1)

**Files:** `seeds/synthetic.ex`, `release.ex` if needed, the synthetic ExUnit tests,
`stepwise_results/d71_per_worker_users_COMPLETE.md` (new, from the template, with the Runs table).
- Generate the 12 copies from the three originals (one function, not 12 hand-written rows): key
  `<key>W<n>`, email `<local>.w<n>@rockcut-test.com`, name `<name> W<n>`, same memberships and roles,
  `schedulable: false`, otherwise the default flags.
- `setup/1` creates or heals them; `reset_board_settings/0`, `status/0`, and `mint_tokens/0` include them.
- No `[SEED]` scenario rows reference them.
- ExUnit: the copies exist after setup, aren't on the roster (`Accounts.list_roster/1`), have the
  original's memberships; `mint_tokens` returns them; the guard still refuses on prod.
**Check (U1, U3):** `mix rockcut.synthetic.setup`, `mix rockcut.synthetic.status` (12 more rows), owner's
View Schedule and Scheduler show no copy. ExUnit for the synthetic module green.

### Stop 2: the copies in the suite (spec 3.2)

**Files:** `tests/config/test-env.ts`, `tests/auth.setup.ts`, `playwright.config.ts` (the copying
switch for `production` and `brewery-board`), and the specs that need names or counts fixed.
- Add the copies to `personas` (generated from the originals, same marker) and `PersonaKey`.
- `authFile(key)`: in a copying project, for `brewer1`, `brewer2`, `breweryMgr`, return the worker's
  copy file. Add `personaName(key)` (or similar) for UI assertions, and switch the 14 name-asserting
  files in `production` and `brewery` to it. A spec never names a `W` key.
- **Finding people lists and counts (U4):** run `production` and `brewery-board` with copying on, still
  at `workers: 1` (so only the copies are new, not the parallelism). Every failure there is a name, a
  list, or a count; fix it to use the helper or ignore names with the ` W<n>` marker. Then run the
  `chromium` specs that list people across departments (assignee pickers, Users & Roles, messaging
  channel members, notifications) once, since the copies now exist for them too, and fix the same way.
  Record each fixed spec in the COMPLETE doc.
**Check (U8, U9):** both projects green at `workers: 1` with copies; a `chromium` brewer1 test still
uses the original (log the resolved file once in a throwaway check, not committed); full `pnpm e2e`
green (shared code changed).

### Stop 3: the global-data collisions (spec 3.3)

- P2: assert the test's own tanks relative to each other (or to the order the page's save sent), not
  `names(page).last()` / an index in the whole list.
- P131: wait for the schedule response the page rendered from (`waitForResponse`) and compare the chip
  with that body.
- P36–P39: take `next_batch_number` from the response the page used for the suggestion.
- `d49-task-list`: confirm it now changes only its worker's copy; drop its `SHARED_STATE` entry.
- P119, P121, S16: confirm the copies resolve them.
**Check (U5):** `pnpm e2e --project production --workers 4` (with the config's `workers: 1` overridden
for the probe only, not committed), after a reseed, **twice**, green. Anything new: fix as above, or a
serial group with a reason in `impact.ts`.

### Stop 4: S73 (spec 3.4)

- Fix 3: S73 runs as its worker's brewer1 copy and turns that copy's Show planned batches off around
  the test (restore in `afterEach`); assert first that no planned-batch card is in either list.
- Fix 2: `touchDrag` keeps the target card mid-screen and aims at it, instead of resting until the
  list's bottom is on screen; `dropSpot` reads order from the DOM (`compareDocumentPosition` or the
  list's children order), not `getBoundingClientRect().top` mid-drag.
**Check:** every `touchDrag` user in `brewery` green locally, 3 runs of S73 after a reseed. (DEV 5 of 5
is U7 at the gate.)

### Stop 5: two lanes at 4 workers (spec 3.5)

- `playwright.config.ts`: drop `workers: 1` from `production` and `brewery-board`; update their comments.
- `scripts/e2e.mjs`: stage 1 runs `production` beside lane b. **Measure before settling:** try (a)
  production lane 2 workers + lane b the rest, (b) production lane 4 + lane b 3 (7 browsers), (c)
  production in its own stage at 4. Pick the fastest that's green; record all three in the Runs table.
  Stage 2's `brewery-board` gets the run's workers.
- `impact.ts`: update `SHARED_STATE` and the coupling comments (source "D71").
- Tell the lead if the lane lines change format, so `pwwatch.sh` (local) is updated.
**Check (U6):** two full `pnpm e2e` runs, each after a reseed, green, 0 not run. Time against D70's 73.8.

### Stop 6: process wording (spec 3.6)

`tests/RUNNING.md` (the copies, the helper, which projects copy, the new worker counts),
`docs/process/test-credentials-policy.md` (the copies listed), `tests/COVERAGE.md` if it lists personas,
CLAUDE.md's Next deliverable lines only at close-out.

### Stop 7: gates (lead)

1. Final local gate: one full `pnpm e2e`, vitest, both type checks, build, lint (3 known errors),
   `selector-log --check`, ExUnit twice.
2. Independent local QA (fresh agent, qawatch split): the copies (U1–U4, U8–U9), the lanes (U6 numbers),
   and that a single-worker lane still behaves as before.
3. DEV gate: **fresh DEV snapshot first**, claim, deploy, scale up (workflow §4), reseed, then
   `E2E_TARGET=dev pnpm e2e --workers=2` (U10), S73 5 of 5 (U7), and **one** 4-worker `production` run on
   DEV as a measurement only (spec A1). Scale down, post DEV free, and the §2.5 line to Rick.

## Risks and how the plan handles them

- **The copying switch leaks into other projects.** Stop 2's U9 check, and the switch lives in one place.
- **Counting specs hide in `chromium`.** Stop 2 runs the cross-department people specs once with the
  copies present; the final full run catches the rest.
- **7 browsers at once slow the Mac.** Stop 5 measures three layouts and picks by time.
- **A collision fix weakens a check.** Each fix still asserts the same rule (order moved, chip equals the
  count, suggestion equals the API's value); only the source of the expected value changes.

## Effort

About 1½–2 days: Stop 1 and 2 most of a day (the people-count fixes are the unknown), Stops 3–6 half a
day, gates the rest.
