# Session handoff: 2026-12-27

## Where things stand

**D69 (fermentation) is complete.** It merged to `develop` as PR #108 (`dfa0ae7f`), on Matt's "close out D69",
2026-12-27. The whole series is now built: D66, D67, D68, D70, D71, D72 and D69 are all on `develop` and none is on
prod. Prod is still `v2026.11.25` (D63).

Record: `docs/current_work/stepwise_results/d69_fermentation_COMPLETE.md` (Status, DEV fixes 1–4, Follow-Up Items).

### The D69 gate, in short
- **Local gate PASS.** Local QA recheck 3 passed, then QA fix 4.
- **DEV Playwright** on `e6989929`: 17 of the 18 failures and flakes passed alone. The last, `d56-gantt:118`, was
  the test (DEV fixes 1 and 2). The DEV-load tests are in `KNOWN_FLAKES` and task 5911.
- **DEV QA** (`~/src/rockcut-d69-devqa/results/`):
  - **Pass 1** on `e698992` failed: 9 real gaps and 3 not gaps. DEV fix 3 fixed the nine. Gap 1: a sugar with no
    extract lowered eOG because its weight counted with zero extract. It now leaves eOG alone and says so.
  - **Recheck 1** on `a55d679` passed and found gap 13 (the chart's °F labels overlapped). DEV fix 4 fixed it.
  - **Recheck 2** passed the bittering "Draft 1 made · Open". The offer needs a hop marked Bittering in the recipe
    editor, and the seed recipes have none.
  - **Recheck 3** on `876d114` passed. New minor gap 15 (the chart hover shows one reading per day) is backlogged
    as **task 7248** (Matt).

### DEV
- **Free.** It runs D69's final build `876d114c`, and the API is back at shared-cpu-1x / 512 MB. The release was
  posted in conv 80 (msg 140362), with a soft request to post before deploying over it, so Matt's tablet check can
  run on this build.
- Snapshot from before the D69 deploy: `vs_zbnK22gnjkGSG8ZkB5b`. The API rollback is v128, the UI v133.
- **Lesson (memory + task 5911):** any `E2E_TARGET=dev` run, even one spec, mints tokens, and minting resets every
  synthetic persona's `board_settings`. Don't run e2e on DEV while DEV QA is running.

## Next

1. **Matt's Samsung tablet check** of the turn screen (alarm sound, vibration, wake lock), the D72 carry-in, on DEV
   at `876d114`. Matt does it later; it's needed before the prod release.
2. **Then the prod release** of D66, D67, D68, D72 and D69 together, from a tag on `develop` → `main`. It needs
   Matt's OK. Release flow and gotchas: memory "Rockcut deploy plan" and `03_deployment/ref/`. Prod needs a
   volume snapshot first: the series has many migrations (D69 alone has 8).
3. After the release: D73 (brite additions), next new ID D74. Asks waiting for after D72/D69 are on prod: Brew Log
   Water (ppm), and the bittering behavior on a batch copy.

## Loose ends
- Local branch `d69-fermentation` is merged and can be deleted any time. Local tag `pre-d69-2026-12-24` stays.
- `~/src/rockcut-d69-devqa/` (DEV QA folder) and `~/src/rockcut-d69-qa/` (local QA) can be removed once the release
  is out.
- Herdr: only the lead and build tabs are open. The QA agents are gone with their tabs.
