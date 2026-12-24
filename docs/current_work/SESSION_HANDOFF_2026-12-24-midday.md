# Session handoff — 2026-12-24 (midday)

Replaces `SESSION_HANDOFF_2026-12-24.md`. **D72 Stop 7b done, local gate green; DEV redeploy at `4f19326d` next
(Matt said go, 2026-12-24 ~11:15).** Branch `d72-turn-screen`, local only, **nothing pushed**.

## Stop 7b (DEV QA gaps 4–12)

- Commits: `5d0cd166` (API: gaps 4, 7, 9, 12), `b1f2fdc5` (UI: 5, 6, 8, 9, 10, 11), `1cfbcb2b` (`d72-stop7b` spec +
  `impact.ts` coupling), `7eeb227d` (docs: calc rule reworded for gaps 1–3, gaps table, spec decision 26 condition,
  COVERAGE, Runs), `4f19326d` (Matt's answers).
- Gate (local, `--changed e10ed167..HEAD` = **full**, since `brewDay.ts`, `device.ts` and `recipes.ts` are SHARED):
  run 1 1,350 / 0 failed (54.5 min); run 2 1,349 / 1 failed (`scheduler/events_manager:18` S1, event dialog never
  opened; not Stop 7b's code; not in `KNOWN_FLAKES`); `events_manager` alone `--repeat-each=3` 16 / 16; ExUnit ×2
  3,920 / 0; vitest 868 / 868 ×2; typecheck clean; lint 0 errors / 692 warnings.
- Gap 8 fix: the held staff code survives a reload in the same tab (sessionStorage, keyed account:batch:turn, 30 min
  idle, cleared on unpair). Gap 11: a fresh code after the hold sends a Join. Gap 12: not a bug (QA ticked Bittering
  on the batch copy; the prompt reads the recipe version); full condition in spec decision 26.
- **Matt's answers** (COMPLETE doc, Stop 7b "Matt's answers"): Bittering on a batch copy → ask him next time that
  code is touched (memory); 7 px hop text floor OK; the brand needs a target IBU → the DEV QA recheck sets or confirms
  one on DQ Pale (4329) before checking the prompt.
- Process: run 1 ran as the builder's hidden background task (the brief didn't say tabs). Matt let it finish; every
  later run went in its own tab. **Every builder brief with a gate run must say: own herdr tab, `tee -i` log, pwwatch
  split.**

## Next

1. **DEV redeploy at `4f19326d`** (Matt's go): post the updated claim in conv 80; deploy the API then the UI with
   `fly.dev.toml` and the SHA build args (each in its own tab); scale the API up to shared-cpu-2x / 2 GB; reseed
   (`synthetic_status`, `seed_synthetic()`); health sha == `4f19326d` full; re-mint DEV auth
   (`E2E_TARGET=dev npx playwright test --project=setup`), copy into `auth/`, then re-mint local.
2. **DEV Playwright:** §3.5 says `--changed` unless the fix touched shared code, then the full suite. Stop 7b touched
   SHARED files, so it's the **full** suite, `--workers=2`, about 1 h 40 min (last time stages 1–2 ≈ 56 min, 3–7 ≈ 44).
   Must not cross 23:00–midnight with Brewery-board stages.
3. **DEV QA recheck** of gaps 4–12 in the "D72 DEV QA" tab (`devqa72`, `w1:pAA` + qawatch `w1:pAB`): rotate
   `results/progress.log` to `progress_pass1.log`, restart qawatch, rename the tab. Brief must include DQ Pale's target
   IBU and destructive actions by id on own `[TEST-TEMP]` rows only.
4. **Matt:** sound, vibration and the wake lock on the Samsung tablet.
5. Then scale DEV down, release the claim in conv 80, PR to `develop` (`--no-ff`), redeploy `develop` to DEV. All
   outward steps need Matt's OK.
6. **D69:** scoping done, five open questions in `reference/d69_scoping_notes.md`; spec after D72 merges. Next new ID
   D74 (D73 = brite additions).

## Herdr

Tabs: lead; build (`builder`, idle, has Stop 7b context); "D72 DEV QA (done, fail)" (`devqa72` + qawatch; reuse for
the recheck). Stop 7b's run tabs are closed.
