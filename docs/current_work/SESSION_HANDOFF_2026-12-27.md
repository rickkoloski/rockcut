# Session handoff: 2026-12-27

## Where things stand

**Prod is `v2026.12.27`:** D66 brew day, D67 planned need, D68 recipes, D70 QA gate, D71 per-worker test users, D72
turn screen redesign and D69 fermentation, released on Matt's "Take develop to prod".
- Release PR #109, squash `c05e3433`, tag `v2026.12.27`. **API v48, UI v43.** Health and the UI bundle both report
  `c05e3433`, with build id `v2026.12.27`.
- **Rollback:** restore snapshot `vs_OlaJB9vy6No8cn5b5oYqn8Ov` (17:34 UTC, before the API deploy), then API **v47**
  and UI **v42**. The migrations are forward-only and drop tables, so the API rollback needs the snapshot.
- Plan: `docs/current_work/planning/release_d66_d72_d69_plan.md`. The versions are in the PR #109 comment and conv 80
  (msg 140394).

### What the release did
- **37 migrations ran at boot**, and `schema_migrations` is at `20261225230001`. `d68_rebuild_recipe_tables` dropped
  the old recipe and `brew_turns` tables; the pre-check found all six empty.
- **`import_recipes`:** the 19 workbook recipes are published, 10 brands were created, and 9 existing brands got
  their recipe fields. A dry run afterwards skips all 19. The local file was uploaded with `fly ssh sftp put` and
  removed afterwards.
- **`attach_recipes`:** 0 (prod has no planned batches). **`repair_line_names`:** 0.
- **Prod data before the release:** 11 batches (7 completed, 4 fermenting, none with brew turns), so the Batches list
  and Dashboard show their typed OG / FG / ABV. 13 users, 3 devices.
- **The D69 release step didn't apply:** none of the 4 prod templates (Standard Ale, Hazy IPA, Filtered Lager,
  Un-filtered Lager) has a Gravity check. If Matt wants FG checks, he adds the step to the templates.
- **Smoke green:**
  - health 200, UI 200, `sw.js` `no-cache`;
  - the bundle's axios and react-router match the lockfile;
  - synthetic login (`POST /api/session`) gets 401, and there are 0 synthetic users.

### D69 itself
D69 merged to `develop` as PR #108 (`dfa0ae7f`) earlier today, after the DEV gate and DEV QA plus rechecks 1–3.
Record: `stepwise_results/d69_fermentation_COMPLETE.md`. Gap 15 (the chart hover) is in the backlog as task 7248.

## Next

1. **Matt's prod checks (tomorrow):**
   - log in; Brewery → Recipes lists the 19;
   - a fermenting batch's page and its Fermentation screen open with the typed OG / FG;
   - the Brewery device's turn screen in the tablet layout, with the filled bell, staying on;
   - **the Samsung check** (alarm sound, vibration, wake lock; the D72 carry-in), on prod or DEV;
   - "New version available · Reload" on installed apps.
2. **Close-out, after his checks pass and with his OK:**
   - check that main's tree equals develop's, then a `-s ours` sync of `main` into `develop` (close-out PR);
   - CLAUDE.md: the prod line → `v2026.12.27`, and D66, D67, D68, D70, D71, D72 and D69 → "On prod in `v2026.12.27`";
   - remove the worktree `~/src/rockcut-release-20261227`;
   - archive and delete the QA folders `~/src/rockcut-d69-qa/` and `~/src/rockcut-d69-devqa/` (and any older ones
     left);
   - conv 80 close-out post; the deploy-plan memory.
3. **A security hotfix is due.** At the tag, `mix hex.audit` flags mint 1.11.0 (critical, high and medium), plug
   1.20.4, phoenix 1.8.17, phoenix_live_view 1.2.15, nimble_csv 1.3.0, decimal 3.2.0 and hpax 1.1.0.
   `pnpm audit --prod` flags axios (high and moderate) and react-router (2 high), plus pnpm itself (critical; a
   tooling advisory). None of these changed in this release: they're the versions v2026.11.25 already ran, with
   advisories published since. Do it the way the v2026.11.24 hotfix was done: branch from `main`, bump, check, then
   merge to both.
4. After that: D73 (brite additions), and next new ID D74. Questions waiting for after D72 and D69 have been used on
   prod: Brew Log Water (ppm), and the bittering behavior on a batch copy.

## DEV
- DEV is free. It runs D69's final build `876d114c` at shared-cpu-1x / 512 MB (conv 80 msg 140362).
- Lesson: any `E2E_TARGET=dev` run mints tokens, and minting resets every synthetic persona's `board_settings`. Don't
  run one while DEV QA is running.

## Loose ends
- Herdr: lead, build and "PROD release" tabs are open. The PROD release tab can be closed.
- The local branch `d69-fermentation` is merged and can be deleted. The local tag `pre-d69-2026-12-24` stays.
