# D71: Per-worker test users — Spec

**Status:** APPROVED (Matt, 2026-12-06). Scoped with Matt in chat the same day (§2); A1 answered (§9).
**Sources:** the agreed QA gate decisions, PortableMind file **#6722** §5 (conv 80 msg 115794), and the D70
record's carry-ins (`stepwise_results/d70_qa_gate_COMPLETE.md`: "S73" and the G10 probe row). Where this
spec differs from #6722, §2 says so and why.
**Series:** D70 QA gate (merged to `develop`, `ee41456`) → **D71** → D67 → D66 → D69. Next new ID: **D72**.
**Fallback point (#6722 §5):** tag `pre-d71-2026-12-06` (annotated, on `develop` `ee41456`, pushed
2026-12-06). DEV volume snapshot `vs_Z7YonnZYMlkiX85GDbK` (2026-12-06). DEV snapshots are kept 5 days, so
a fresh one is taken right before D71's first DEV deploy; the plan and the COMPLETE doc record both.
**Branch:** `d71-per-worker-users`, from `develop` @ `ee41456`.
**Concept:** 03_deployment (with D30 and D70, the test harness).
**Builder:** Matt's builder, through the usual flow. Rick's lane reviews only when Matt asks in conv 80.

## 1. Why

D70 removed the skips and the fixed waits, but the two longest one-at-a-time lanes are still one at a time:
`production` (about 20 minutes of a 74-minute local run) and `brewery-board`, which waits for it. They run
alone because their tests share people and data:

- **Per-person state.** View state lives on the account (`users.board_settings`: board settings, the
  Gantt's expanded tanks and "Label by", the Tanks setting; `show_planned_batches`; the packs/total
  toggle). Two workers signed in as brewer1 change each other's screen. The D70 G10 probe (`production`
  alone at 4 workers, 214 of 218 passed) failed `d48-toolbar` P119 and P121 and `d56-gantt` S16 this way,
  and `d49-task-list` turns brewer1's Show planned batches off while other brewer1 tests run.
- **Global data a test reads whole.** `tanks` P2 (the tank list's order), P131 (the Flags chip against
  every un-muted flag), and P36–P39 (`next_batch_number` over every batch). Another worker's batch or
  tank changes the answer between the page's read and the test's.
- **S73** (`task-board-phone.spec.ts:546`), the D70 DEV gate's one exception: on DEV the planned-batch
  cards make today's list long, and the touch drag chases its target up the screen and drops it in the
  wrong card.

D71 gives each worker its own copy of the people whose settings tests change, makes the global-data tests
read only what's theirs, and then runs `production` and `brewery-board` at 4 workers. It changes **no
product behavior**. App changes, if any, are `data-testid` attributes a fixed test needs.

*One product change (Matt, 2026-12-06, Stop 3):* `Schedule.load/3` reads in one transaction. A probe at 4 workers
caught a 500 on `GET /api/production/schedule` when another request deleted a planned batch between the load's
reads (a batch in a tank with no steps, so a part with no start; `Flags.overlaps/2` crashed). A real user could
hit it rarely (a Gantt refetch during someone else's delete or undo). Recorded in the COMPLETE doc.

## 2. Decisions (Matt, 2026-12-06)

1. **Four copies per copied persona**, one per worker (Playwright `parallelIndex` 0–3).
2. **Copied personas: brewer1, brewer2, and breweryMgr.** They're the people the parallel areas use most
   (mentions in production / brewery / ingredients specs: brewer1 128 / 166 / 199, brewer2 20 / 113 / 43,
   breweryMgr 25 / 65 / 59), and every per-person collision above is on their settings.
3. **No owner copies.** The owner flag puts a person in the Managers audience, the time-off reviewers,
   every Owners-channel notice (`Authz.owners_audience_query`), and the Owners boards' pickers
   (`Tasks.Assignees.pickable_owners`). Four more owners would change all of those and every spec that
   counts them. The specs that change the owner's settings (`theme`, `position-menu`, `d58`) keep their
   serial lanes.
4. **No device copies.** The device-setting specs (`d58`, `theme`, `task-board-hide-shifts`) already run
   alone, and copies would show in Admin → Shared devices.
5. **Option B, no app flag.** The copies are ordinary users, not a new kind:
   - same departments and roles as the original, `schedulable: false` (so they're off the roster and the
     Scheduler, like the existing `hidden` persona);
   - a marker in the name and email: `Jake Brewer W1` / `brewer1.w1@rockcut-test.com`, through `W4`;
   - listed in the test-user list (`tests/config/test-env.ts`, `seeds/synthetic.ex`, and the credentials
     policy), so they stay inside the credentials policy;
   - every spec that counts or lists people filters them out by the marker (#6722: "every spec that
     counts or lists people is checked").

   **This departs from #6722's "in no channels".** Channels and their recipients come from department
   membership (`Messaging.recipients`), so a copy is in its department's channel and All-staff, and a
   breweryMgr copy also in Managers and the time-off reviewers. Keeping them out would need a `hidden`
   filter in a dozen or more product queries for rows prod never has. On DEV and locally, mail is a
   no-op and nobody reads the copies' notices. Rick is told in conv 80 when this spec is posted.

   *Note 2026-12-08 (Matt, after the Stop 7 local QA, GAP 2/9):* "off the roster and the Scheduler"
   means everything built from `/api/roster` (View Schedule, the Scheduler, the task boards' assignee
   picker, U4). Lists built from department membership are not filtered: the Gantt's "Assigned to" and
   "Assign to…" and the Idea Board people pickers list the copies too, and they **stay visible** (no
   product change). The full list is in `rockcut-ui/tests/RUNNING.md`, "Worker copies".
6. **The global-data collisions are fixed in D71** (P2, P131, P36–P39, and `d49-task-list`'s toggle).
7. **S73 gets fixes 3 and 2** from the D70 record: per-worker users (3), and a sturdier `touchDrag` (2).
8. **`production` and `brewery-board` come off `workers: 1`.** The other single-worker lanes (`idea-boards`,
   `owners`, `d58`, `timeoff`, `ingredients`, `recipes`, `board-replace`, `pwa-update`) stay as they are.
9. **Done when** the full local suite is green **twice** with `production` and `brewery-board` at 4 workers
   (#6722 §5: "green twice at 4+ workers").

## 3. Scope

Each item lands as its own commit and leaves `pnpm e2e` green, so the work can stop after any of them.

### 3.1 The copies in the seed

- `seeds/synthetic.ex`: 12 more persona rows, `brewer1W1`…`brewer1W4`, `brewer2W1`…, `breweryMgrW1`…
  (key spelling is the plan's), built from the original's memberships with `schedulable: false`.
  `setup/1` heals them like any persona; `reset_board_settings/0` and `mint_tokens/0` cover them;
  `status/0` lists them.
- **Staff codes:** a copy gets one only if a spec acting on a device as that person needs it (the plan
  checks; brewer1's code is used on the brewhouse tablet since D40).
- **No `[SEED]` data is assigned to the copies.** A copy starts each run with an empty board of its own
  tasks and default settings.
- The seed stays behind `Guard.guard!()` (DEV and local only). Prod gets no new rows.

### 3.2 The copies in the suite

- `tests/config/test-env.ts`: the copies in `personas` (with the marker), minted and written to
  `.playwright-auth/` by `auth.setup.ts` like any persona.
- **One way to ask for "my worker's brewer1".** A helper (for example `persona('brewer1')`) returns the
  worker's copy in a multi-worker project and the original elsewhere. `authFile()` and `apiAs()` in the
  `production` and `brewery-board` specs go through it. A spec never names a `W` key directly.
- A single place says which projects use copies, so `chromium` and the single-worker lanes keep the
  originals and nothing else changes for them.
- **People lists and counts:** every spec that asserts on a list or count of people (assignee pickers,
  Users & Roles, channel members, recipients, the managers audience, notification counts) is found and
  made to ignore the marked copies. The plan lists them; the COMPLETE doc records each.

### 3.3 The global-data collisions

Each test reads only what's its own, or compares against the very response the page used:
- **`tanks` P2 (order):** assert the test's own tanks' order relative to each other (or the response the
  page saved), not their index in the whole list, since other workers add and retire `[TEST-TEMP]` tanks.
- **P131 (Flags chip):** compare the chip with the schedule response the page rendered from
  (`waitForResponse`), not a later API read of every flag.
- **P36–P39 (`next_batch_number`):** the suggestion is checked against the value in the response the page
  used, not one read before or after.
- **`d49-task-list`'s Show planned batches toggle:** fixed by the copies (it changes its own worker's
  brewer1).
- Anything else the 4-worker runs turn up is fixed the same way or added to `SHARED_STATE` with a reason.
  A test that can't be made worker-safe moves to a serial group with a one-line reason, recorded in
  `impact.ts`.

### 3.4 S73

- **Fix 3:** S73 signs in as its worker's brewer1 copy and turns that copy's Show planned batches off for
  the test (safe now: no other test uses the copy at the same time). The planned-batch cards leave both
  lists, which the test checks first.
- **Fix 2:** `touchDrag` (`brewery/taskBoardHelpers.ts`) aims at the target card itself, kept mid-screen,
  instead of first bringing the list's bottom on screen; `dropSpot` reads the cards' order from the DOM
  rather than by their tops mid-drag. The other touch-drag tests stay green.
- S73 passes on DEV after a fresh reseed, 5 runs of 5, alone and in the full run.

### 3.5 Two lanes at 4 workers

- `playwright.config.ts`: `production` and `brewery-board` lose `workers: 1`; their comments and
  `impact.ts` entries say why they're now safe.
- `scripts/e2e.mjs`: stage 1's `production` lane and the stage-2 layout get worker counts that fit Matt's
  Mac (the plan proposes them and measures; total workers stay at the run's setting). `--changed` still
  selects them as before.
- `SHARED_STATE` in `impact.ts` is updated: entries the copies or §3.3 resolve are removed or marked, and
  their source says D71.
- `pwwatch.sh` (local) is checked against any change to the lane lines.

### 3.6 Process wording

- `rockcut-ui/tests/RUNNING.md`: the copies, the helper, and which projects use them.
- `docs/process/test-credentials-policy.md`: the copies listed beside the personas.
- `three_environment_workflow.md` only if a gate step changes.

## 4. Scenarios

| # | Who, entry, mode, state | Expected |
|---|---|---|
| U1 | The lead, `mix rockcut.synthetic.setup` locally, then `synthetic_status` | 12 copies, active, not schedulable, each in its original's departments with its role; no `[SEED]` tasks on them. |
| U2 | The lead, `seed_synthetic()` on DEV, then `synthetic_status` | Same as U1 on DEV. Prod is untouched (the guard). |
| U3 | owner, View Schedule and the Scheduler, local | No copy appears in the roster or the grid. |
| U4 | breweryMgr, the Brewery task board's assignee picker, local | *Changed 2026-12-06 (Matt, Stop 2):* the picker is built from the roster, so copies (not schedulable) never appear, like `hidden`. Tests that pick an assignee pick the **original** brewer1/brewer2; every spec that lists or counts people passes. |
| U5 | The lead, `pnpm e2e --project production --workers 4` after a reseed, twice | Green both times, including P2, P119, P121, P131, P36–P39, S16, and `d49-task-list`. |
| U6 | The lead, `pnpm e2e` full local run, twice, after a reseed each | Green both times with `production` and `brewery-board` at 4 workers; 0 not run; time recorded in the Runs table. |
| U7 | The lead, S73 on DEV after a fresh reseed | Passes 5 of 5 alone and in the full DEV run. |
| U8 | The builder, a new `production` test that calls `authFile('brewer1')` | Gets its worker's copy without naming it. |
| U9 | The lead, a `chromium` or single-worker-lane test as brewer1 | Uses the original brewer1, as before D71. |
| U10 | The lead, `E2E_TARGET=dev pnpm e2e` at the DEV gate | Green (flaky listed), 0 not run; the copies are minted on DEV with the rest. |

## 5. Success measures

| Measure | Before (D70) | After D71 |
|---|---|---|
| `production` workers | 1 | 4 |
| `brewery-board` workers | 1 | 4 |
| G10-style probe at 4 workers | 214 / 218 | 218 / 218, twice |
| Full local run | 73.8 min | measured and recorded; no slower than 73.8 |
| S73 on DEV | 0 of 5 | 5 of 5 |
| `SHARED_STATE` entries for per-person settings | brewer1/breweryMgr entries | resolved or marked D71 |

## 6. Out of scope

- **Owner and device copies** (§2.3–2.4).
- **A `hidden` app flag** or any change to who's in a channel (§2.5).
- **The other single-worker lanes** (§2.8): a later deliverable if the Runs table shows they're worth it.
- **Scaling DEV permanently.** The workflow's scale-up for gate runs stays as it is.
- **The selector-log sweep**, except stand-ins in specs D71 touches (D70 rule: a touched spec gets its
  logged selectors fixed in that change).
- **D66's carry-ins** (the maker search, the 3 `react-hooks` errors, 6507).

## 7. Risks

- **A spec that counts people misses the filter.** It fails the first 4-worker run, which is the point:
  each one found is fixed and listed in the COMPLETE doc.
- **More parallel work on the Mac.** Stage 1 already runs `production` beside 3 other workers. The plan
  measures before it settles the lanes; the success measure is "no slower".
- **The copies get channel notices** (option B). Harmless on DEV and locally; a spec that counts a
  channel's members or a notification's recipients filters them (§3.2).
- **The DEV mint gets 12 more tokens.** Tokens, not passwords (no Argon2), so the setup stays fast; the
  DEV gate measures it.
- **A test can't be made worker-safe.** It goes to a serial group with a reason in `impact.ts` rather than
  holding the lane at one worker.
- **Long runs near midnight** (5911): start the full runs before 23:00 Denver; the runner warns.

## 8. Suggested stops (the plan decides)

0. Done 2026-12-06: the `pre-d71-2026-12-06` tag and a DEV snapshot. Retake the snapshot before the first
   DEV deploy.
1. The copies in the seed (3.1), with U1–U3.
2. The copies in the suite and the helper (3.2), with U8–U9; the people-count specs found and fixed (U4).
3. The global-data collisions (3.3), with U5.
4. S73 (3.4), locally.
5. Two lanes at 4 workers (3.5), with U6 (twice).
6. Process wording (3.6).
7. The gates: the final local gate, independent local QA scoped to the copies and the lanes, then the DEV
   gate (fresh snapshot first) with U7 and U10, and a line to Rick in conv 80 about §2.5.

## 9. Open questions

- **A1. Workers on DEV.** ANSWERED (Matt, 2026-12-06): as suggested. The DEV gate runs at `--workers=2`
  (DEV scaled up, workflow §4), plus one 4-worker `production` run on DEV as a measurement only ("let's see
  what happens"): its result goes in the Runs table and doesn't decide the gate.
