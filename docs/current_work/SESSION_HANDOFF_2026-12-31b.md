# Session handoff: 2026-12-31 (second), D73 Stop 1 done, Stop 1b next

Replaces `SESSION_HANDOFF_2026-12-31.md`, which was written before D74 merged.

## Where things stand

- **D74: closed.** PR #113 merged to `develop` (`b7f0f33b`), not on prod. Tasks 5911, 7268, and 7251 are completed.
  `KNOWN_FLAKES` has 35 entries, and no open task tracks them.
- **D73: building**, on branch `d73-turn-times-listed-abv` (from `b7f0f33b`). **Nothing is pushed.** DEV and prod are
  untouched.
  - Spec: `specs/d73_turn_times_listed_abv_spec.md` (approved by Matt 2026-12-31).
  - Plan: `planning/d73_turn_times_listed_abv_plan.md` (stops 0–7).
  - Record: `stepwise_results/d73_turn_times_listed_abv_COMPLETE.md`.
  - Mock: `reference/d73_mock/` (local only) and https://claude.ai/artifact/5EURRR1ixAVbQ43M1Mndvu (private to Matt).

| Stop | State |
|---|---|
| 0 Carry-ins | **Done, reviewed** (`c728eb68`). 7110 and 7111 hold, with tests; 7248 fixed |
| 1 Turn times | **Done, reviewed** (`a21a0d37`). Day picker, On schedule, one day rule |
| **1b Narrower `--changed`** | **Next.** Brief written: `prompts/d73_builder_brief_stop1b.md`. Not sent |
| 2 Entered later | Brief to write (see below) |
| 3–4 ABV API, ABV screens | To do |
| 5 Removal on a split part | To do |
| 6 Reseed and close-out | To do |
| 7 Gate | Local gate, local QA, then **ask Matt** before DEV |

**Stop 1's checks:** `mix test` 4,203 passed; Vitest 1,030; the full Playwright run (10:23, 65.1 min) 1,447 passed,
2 failed, 3 skipped. The two failures (`gantt.spec.ts:46` and `:64`) came from sample data loaded the day before. After a
reseed, the lead reran `gantt.spec.ts`: 9 of 9 passed. That rerun isn't in the record's Runs table yet.

## Next steps

1. **Send Stop 1b.** `/clear` the builder first. It's on Opus 5.6 (Matt); check its pane says so. Prompt it, then start
   `~/.config/herdr/scripts/watch_agent.sh builder <seq>` in the background. The builder can compact itself while idle,
   which trips the watcher: if its pane shows no report, start the watcher again. Ask it to add the Gantt rerun to the Runs
   table.
2. **Review 1b's replay tables** and show Matt the result before Stop 2 uses the narrower runs.
3. **Record the passed base.** Once 1b is in, Stop 1's full run plus the Gantt rerun is the evidence for
   `--mark-passed`. 1b also changes `e2e.mjs`, so check what the record should point at.
4. **Write the Stop 2 brief** (spec §4.4; plan "Entered later"). Add one fix found in the Stop 1 review: picking a day for
   Added at and leaving the time blank ignores the day and saves the current time. It should ask for the time. On an
   entered-later turn, Added at's hint must not say "Now".

## Matt's decisions this session

- **Narrower runs are a trial** over D73 and the next two deliverables (planned: D75, D76). One full run midway through each
  (after Stop 3 or 4 here), besides the local gate and DEV. If the midway run catches nothing the narrow runs would have
  missed, drop it. **Give Matt a summary at the end of each deliverable.** Log each run in the record's "Narrow runs" table.
- The builder runs on Opus 5.6.
- He asked about a demo copy of the app for another brewery and said not to track it.

## Open items

- **For Matt at the DEV pass:** tap a few dots on the fermentation chart on the Samsung tablet. D69's QA said a tap did
  nothing on a phone, and the builder couldn't reproduce it (7248).
- **Tasks to close when D73 merges:** 7110, 7111, and 7248. CLAUDE.md's backlog line still lists 7248.
- **Not proven by a test:** two Stop 1 fixes found by reading the code (a saved reading pinned against the refresh, and Now
  saving twice).
- **Estimate given to Matt:** ready to merge about January 2 or 3.

## Local setup

- API on :4002 and UI on :5174, in the lead tab's right panes. The API runs with D73's migration (`20261231120000`).
- **The sample data was reloaded 2026-12-31 about 11:30.** Reload it (`mix rockcut.synthetic.setup`) before any full run on a
  later day, or the Gantt "today" tests fail.
- Local `develop` is at `b7f0f33b`. Fast-forward it after every merge.
- Tabs: lead, build, and brew review (Matt's brew history project; leave it).
