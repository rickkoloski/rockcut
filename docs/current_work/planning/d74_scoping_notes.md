# D74: scoping notes (QA gate speed and flaky tests)

Started 2026-12-28. From backlog task 5911 (flaky tests) and its subtask 7268 (the v2026.12.27-2 hotfix gates).
Scoping done 2026-12-28; spec `specs/d74_qa_gate_flakes_spec.md` (draft, for approval).

## Why

- Local full run about 58 min (since D71). DEV gate at 2 CPU / 2 GB, `--workers=2`: D72 111 min, D69 139 min, the
  hotfix 148 min; the production stage grew 57 → 79 → 83 min.
- Every DEV gate ends with 15–25 failures that pass alone, so every gate needs a rerun and a sort. Most are 5 s waits
  for a turn or Fermentation write to show. Theory since D60 (not tested; logs lost each time): writes queue on DEV's
  single SQLite connection under two workers.

## Decisions (Matt, 2026-12-28)

1. **Part A, DEV timing: measure first.** A time-boxed look at why DEV writes are slow (server timings, keep the logs,
   test the single-connection theory). Fix the app if the slowness is real; otherwise DEV-only longer waits through
   one helper.
2. **Scope: A, B and C.** D (the selector sweep: 146 stand-ins, 695 lint warnings) is out, for a later sweep.
   - **B, known races:** `d63-fix-1.spec.ts:70`; X2 and the drag helper (`dragToLane`); P123 and the leftover
     `[TEST-TEMP]` tanks; S16, S123, S74, 4232 (Publish week confirm), S160.
   - **C, small fixes:** task 7251 (the D39 seed test fails Dec 26 – Jan 1); record the ExUnit seed of first-run
     failures; `KNOWN_FLAKES` entries for whatever D74 doesn't fix (7268's list).
3. **Done when:** two DEV gates in a row with no failures outside `KNOWN_FLAKES`, and a local run with none; gate
   times recorded against today's (58 min local, about 148 min DEV).
4. **Process:** the usual spec → stops → local gate → DEV gate, without the independent QA passes (no UI to tap
   through), unless part A's app fix changes behavior.
5. **Time box for part A: one DEV gate run** with the timing logs. If that run doesn't give the answer, Matt and the
   lead discuss further options (not an automatic fallback).
6. **DEV-only request timing, kept:** each API call's duration and its SQLite wait, written to a file on DEV's
   volume, behind the DEV env check (`ROCKCUT_ENV=dev`); off on prod. It stays for future gates.
7. **More speed after clean:** after two clean gates at 2 workers, one trial at 3–4 workers on the same DEV size
   (D71's per-worker users allow 4); keep it if it stays clean. No bigger DEV machine.

## Open questions

- (next round)
