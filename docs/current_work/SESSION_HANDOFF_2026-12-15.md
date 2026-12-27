# Session handoff, 2026-12-15 (08:50)

Replaces `SESSION_HANDOFF_2026-12-10.md`.

## Where D67 stands

- **Branch** `d67-planned-need` at `ac972965`, local only, **not pushed**. Stops 0–6 built; QA fixes 1–3 and
  the gate build fix done. Builder and `qa` agents idle (flags intact).
- **Local QA:** pass 1 failed (11 gaps; Matt's decisions in `prompts/d67_lead_decisions_1.md` items 5–7; gaps
  6, 7, 11 accepted). Recheck 1 (`~/src/rockcut-d67-qa/results/d67_qa_recheck1_report.md`): **pass with gaps**
  12 and 13, both fixed (`c69fdeca`, `11e3c5be`); the reseed now removes `[TEST-TEMP]` locations (`e5a71d00`).
- **Local gate passed (2026-12-15):**
  - Full run 07:17 on `b68ed8a9`, after restarting both servers and a reseed: **1,223 passed, 0 failed, 0 flaky,
    3 skipped**, 62.9 min (`brewery-board` 8.5 min). Log `/tmp/claude-501/pwlogs/d67_localgate_full_0717.log`,
    results `rockcut-ui/e2e-results/20261215-071722/`.
  - `mix test` ×3: 3,544 passed, 1 excluded. (Its "rollback 20261119130002" warning is harmless: the D62
    migration test reruns its own migration under D67's newer one.)
  - `pnpm typecheck` clean; lint 3 known errors; `selector-log --check` up to date.
  - `vite build` **failed** (main bundle 2.14 MB > the PWA 2 MiB precache limit; the Fly UI Dockerfile runs the
    same build). Fixed in `33f4970d` (limit 3 MiB, whole app still precached); brief
    `prompts/d67_builder_brief_gate_build.md`. Lead reran typecheck/build/lint: green. No full rerun (config only,
    the e2e run uses the dev server). Code splitting is a backlog line in the COMPLETE doc (~1 MB headroom).
- COMPLETE doc's "Last code commit → ready" line: fill when DEV passes and merges (last code commit `33f4970d`,
  2026-12-15 08:38).

## Next: DEV gate (waiting for Matt's OK)

1. Claim DEV in PortableMind discussion 80.
2. Push the branch; deploy API and UI to DEV with the `GIT_SHA` / `VITE_GIT_SHA` build args.
3. Delete Matt's Galactic test recipe on DEV; reseed; import the 19 recipes (import file stays git-excluded;
   never paste recipe data).
4. Scale `rockcut-api-dev` to shared-cpu-2x/2 GB.
5. `E2E_TARGET=dev pnpm e2e --workers=2` in its own herdr tab with pwwatch.
6. Shorter DEV QA (new agent, auth files minted with the setup project; QA folder rules as in local QA).
7. Re-measure schedule/board reads (`schedule_read` lines) against 8.9 / 8.3 ms; `NeedInput` is now 16 queries.
8. Scale back to 1x/512 MB; release the claim.

Release: D66, D67, and D68 ship together.

## Close-out items

- CLAUDE.md: stale "Handoff:" pointer and the 4055/4056 "queue" wording (both are backlog now).
- Hersbrucker: Matt adds it to the hop catalog himself.
- Backlog 6711, 6712.

## Session notes

- Restart both servers before a gate run (long-running servers slowed `brewery-board`, 10.3 → 8.5 min).
- Vite: `pnpm dev --port 5174`. Type checks: `pnpm typecheck` (never `pnpm tsc --noEmit`).
- Herdr: builder `w1:p92` (tab "D67 builder gate build"), API `w1:p2`, Vite `w1:p3`, run tab `w1:t5W`, QA tab
  `w1:t5X`. The full "Where and how" rules for the builder are in `prompts/d67_builder_brief_stop0.md` (line 18).
- Dev DB backups in `rockcut_api/backups/` (pre Stop 3, pre Stop 5, pre QA fix migrations).
