# Session handoff: 2026-12-31

## Where things stand

**Prod is `v2026.12.27-2`** (unchanged): the security hotfix, API v49 / UI v44; rollback = API v48 / UI v43 images.
The mint 1.12.1 advisory goes in the next hotfix (Matt).

**D74: QA gate speed and flaky tests is done on its branch, and [PR #113](https://github.com/rickkoloski/rockcut/pull/113)
to `develop` is open** (branch `d74-qa-gate-flakes`, HEAD `bd40c5a3`, pushed 2026-12-31). Not merged. Record:
`stepwise_results/d74_qa_gate_flakes_COMPLETE.md` (the top section has G1–G11 and §5; the Runs table has every run).
- **G10 (local):** run 4 on 2026-12-29 (`83d2d32a`) 1,436 / 0 / 0. After the app fixes, the full `--changed` run on
  2026-12-30 19:49 (`68c8080d`) 1,437 / 0 / 0.
- **G9 (DEV, 2 workers):**
  - Gate 1 (`83d2d32a`) 1,424 / 0 / 3 flaky, 120.0 min.
  - Gate 2 failed, which led to Stops 6c–6e:
    - the task-board-range drag;
    - the route-unroute, S62, gap 15, and D69 cleanups;
    - one logged retry on dropped connections (`API retries: N`);
    - the recipe line name box keeping typed text;
    - the board-settings save queue (P119; `src/lib/boardSaveQueue.ts`).
  - Gate 3 (`162eaa24`) 1,435 / 0 / 3 flaky, 128.5 min, 0 retries.
  - Matt: gate 1 plus one clean rerun after the fixes is the pair.
- **G11 (worker trial):** 3 workers on 2026-12-31 00:02 failed 7 (2 outside `KNOWN_FLAKES`) with 8 flaky, in 115.0 min.
  The DB-connection queue rose from 44 % to 61 % of request time. **The DEV gate stays at `--workers=2`**
  (`three_environment_workflow.md` §3, `RUNNING.md`). 4 workers wasn't run.
- **Stop 8:** `KNOWN_FLAKES` 56 → 35 (48 at D74's start); the selector log refreshed (`--check` passes).
- **DEV** runs `162eaa24`, scaled to 1x / 512 MB, released in conv 80 (2026-12-31). The worktree `~/src/rockcut-d74-dev`
  is removed.

## Next

1. **When PR #113 merges:** close tasks 5911, 7268, and 7251 in PortableMind. Update `CLAUDE.md`:
   - the D74 row in Completed Deliverables;
   - "Next new ID" becomes **D77**, since D75 and D76 are taken by scoping notes.
2. **Matt's calls left from Stop 8** (in the record):
   - (a) the 23 turn-screen "DEV load" entries came out because Stop 4 fixed their cause; the lead recommends
     keeping them out;
   - (b) 26 older entries weren't seen in any D74 DEV run but have no fix; they stay until 5911's next round,
     unless Matt says "not seen" is enough.
3. **Small follow-ups, now backlog tasks** (created 2026-12-31: 7342 `pitch_sources`, 7343 `d63-stop-1`):
   - `d63-stop-1:116` is a test bug, not load: Playwright trims `' lb'`, and the generated `[TEST-TEMP]` name can
     contain "lb". It sits in `KNOWN_FLAKES` for now.
   - `GET …/pitch_sources`: 100–250 queries a request, up to 12.9 s on DEV (almost all queue). It's the slowest
     route at both 2 and 3 workers. It could go with 7105 in D76.
4. **Next deliverable:** Matt hasn't picked the order of D73, D75, and D76. Offer a mockup before speccing D75 or D76.

## Future deliverables (not scoped; no spec until Matt says scoping is done)

- **D73** (`planning/d73_scoping_notes.md`, on hold):
  - **Kept:** Skip on this part, On schedule, the day selector and past-midnight turns, and a recorded ABV for
    blended beers.
  - **Dropped:** additions relative to the transfer, and Brite use.
  - **Open:** whether to add 7110, 7111, 7248, 7165, Brew Log Water (ppm), and Bittering on a batch copy.
  - °Plato is already done (D66); the `gravity.ts` comment was corrected 2026-12-30.
- **D75** (`planning/d75_scoping_notes.md`): clickable links, images and files in messages, tasks, and boards;
  7252 (text caps); 4990 (delete messages).
- **D76** (`planning/d76_scoping_notes.md`): 4238 (Scheduler `@dnd-kit`), 6107, a 4670 subset, 7108, 7165, and
  optional 7105.

## Backlog (PortableMind Product Backlog, project 254)

- Closed 2026-12-30: 7092–7101 and 7113 (done in D72, on prod).
- Left open:
  - 7110 (not rechecked) and 7111 (probably done, not seen): look on a DEV pass;
  - 7109 (the code is unchanged, and the symptom hasn't shown lately);
  - 7108 (D76).
- 32 open tasks (2026-12-31, incl. 7342 and 7343); 29 after D74's three closes.

## Builder

Pane "builder" (w1:p9R, tab "build"). Its context is Stop 8 only (cleared before it); idle. `/clear` it before new work.
Watch with `~/.config/herdr/scripts/watch_agent.sh builder <seq>` in the background.

## Other open items

- Brew history (`~/src/brewsheets`): Matt's review in the "brew review" tab; latest handoff
  `~/src/brewsheets/SESSION_HANDOFF_2026-12-28.md`.
- Local dev DB has [TEST-TEMP] rows from the 19:49 run (not reseeded since 2026-12-30 13:15); reseed before the next
  full local run.
- Timing reports: gate 3 `rockcut-ui/e2e-results/20261230-205423/request-timing.md`, the trial
  `rockcut-ui/e2e-results/20261231-000247/request-timing.md`.
