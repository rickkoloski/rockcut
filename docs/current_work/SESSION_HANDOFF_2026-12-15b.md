# Session handoff, 2026-12-15 (13:15)

Replaces `SESSION_HANDOFF_2026-12-15.md`.

## D67 is complete

- **DEV gate passed** on `b287b87`, and Matt approved the merge. PR #105 was merged `--no-ff` to `develop` as
  `3f6d880b`. Since then, `develop` has one docs-only commit, `42dec640`.
  - **Playwright:** `E2E_TARGET=dev pnpm e2e --workers=2` with the API on shared-cpu-2x / 2 GB. 1,222 passed,
    0 failed, 2 flaky, 2 skipped, and 0 not run, in 58.0 min.
  - **Flaky tests:**
    - `d63-stop-2:394` is a known flake (DEV load).
    - `d48-fix-cycle-4:29` (X2) is new. It passed 3 of 3 when run alone on DEV. It's filed on 5911 and has a
      `KNOWN_FLAKES` entry (`6406f654`). The real fix (wait for the Gantt to settle before the second drag)
      belongs to the test sweep after D66.
  - **Read timings on DEV:** schedule 26.4 ms (first) and 23.0 ms (changed); Brewery board week 44.8 ms. DEV
    runs about 3× slower than local, and D67's share (≈24%) is the same in both places. **Matt accepted these.**
  - **DEV QA** (`~/src/rockcut-d67-devqa/results/d67_dev_qa_report.md`): pass with 5 gaps. **All 5 are carried
    to D66** (Matt):
    - **6895** (must-fix): two saves in one batch dialog block each other on a slow network.
    - **6896** (must-fix): after a stale recipe save, the Recipe picker keeps the rejected choice.
    - **6897** (must-fix): the Batches Active/Completed list scrolls sideways at 360 px.
    - **6898** (minor): the taproom device's typed brewery URLs show a block page instead of going Home.
    - **6899** (minor): the Record movement help text describes the wrong draw order.
- **Record:** `stepwise_results/d67_planned_need_COMPLETE.md` has the Runs rows, the DEV gate section, and the
  "Last code commit → ready" line (`33f4970d` 08:38 → 13:02, 4 h 24 min).
- **DEV state:**
  - Runs `develop` `3f6d880` (API and UI) and is back on shared-cpu-1x / 512 MB.
  - The claim is released (conv 80, msg 132529).
  - Data: the synthetic reseed, plus the 19 real recipes (imported without brand `template` keys) and DEV
    QA's `[TEST-TEMP]` rows. Matt's Galactic test recipe is gone.
  - Snapshot from before the first D67 deploy: `vs_Rw9Qxxy96ojSy5Gzag` (5-day retention).
- **Not on prod.** D66, D67, and D68 ship together.

## Next: D66 (brew day)

- Scope it with Matt first. Collect decisions in chat; write the spec only after he says scoping is done.
  D66's decisions so far are in the memory "D63 series scoping" and in CLAUDE.md.
- **Stop 0 carry-ins:**
  - 6507 (D68 gap 4).
  - 6895–6899 (D67 DEV QA).
  - D63's (`d63_foundations_COMPLETE.md`).
  - D70's 3 `react-hooks` lint errors and the maker search that loses typing after the first key.
  - D68's carried items (`d68_recipes_COMPLETE.md`).
  - The batch-dialog fixes 4986, 5203, the batch halves of 4084/4989, and Edit Batch number.
- **D66 QA must recheck** 6895 on a slow network on the brewhouse device, and 6896 with two people.
- **Watch the bundle size:** the main bundle is 2.14 MB against a 3 MiB precache limit, about 1 MB of headroom.
  D66 adds to it, so code splitting may become necessary (it's a backlog line in the D67 record).
- **Watch the schedule read:** if D66 adds to it, the next step is `Locations.readiness/0` in one query.

## Close-out items (still open)

- CLAUDE.md: the "Handoff:" pointer is stale (it still names `SESSION_HANDOFF_2026-11-25.md`), and it calls
  4055/4056 "Matt's queue" when both are backlog now. The completed-deliverables table has no D67 row yet.
- Hersbrucker: Matt adds it to the hop catalog himself.
- Backlog 6711 and 6712.

## Session notes

- **Herdr:** only the lead tab is open (`w1:t1`: lead `w1:p1`, API `w1:p2`, Vite `w1:p3`). The D67 builder pane
  is gone.
- **QA folders:** `~/src/rockcut-d67-qa` (local) and `~/src/rockcut-d67-devqa` (DEV) hold the reports and
  scripts. Their `auth/` copies expire 8 h after the DEV setup ran (10:31).
- **DEV staff code for QA:** the agent creates its own `[TEST-TEMP] QA Brew Staff`, uses its code only on its
  own batches, never writes the code down, and deactivates the user by id afterwards. Local QA (5867) and DEV QA
  (7339) both did this.
- **Reading `Server-Timing` on DEV:** call the API origin. The UI's `/api` proxy drops the header. The scratch
  script `sched_timing.js` read it through Playwright's `allHeaders()`.
- **IO.inspect over `fly ssh … rpc`:** a short id list can print as a charlist (`[56]` printed as `~c"8"`), so
  match ids together with names before deleting anything.
- **`fly scale vm`:** takes no `-y` flag.
