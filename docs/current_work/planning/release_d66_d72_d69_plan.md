# Release plan: the recipes-to-fermentation train to prod (v2026.12.27)

Matt: "Take develop to prod" (2026-12-27). Prod is `v2026.11.25` (D63): API v47 / UI v42, health sha `0f464c24`.
`main` is an ancestor of `develop`, so no `-s ours` sync is needed before the release PR.

## 1. What ships
- **D68** recipes (tables, versions, the editor, Calc, the Brew Log, the import).
- **D67** planned need (a recipe on every planned batch, need and shortage flags, substitutes, stock locations,
  First Wort).
- **D66** brew day (the batch's recipe, the turn screen, the pitch, the batch page, Brewery → Batches).
- **D70** QA gate and **D71** per-worker test users (test tooling only).
- **D72** the turn screen redesign.
- **D69** fermentation.

## 2. Migrations (37, at boot via `Ecto.Migrator`)
`20261126120001` → `20261225230001`: D68 ×4, D67 ×7, D66 ×9, D72 ×9, D69 ×8. Prod is at `20261124120007`.
- `d68_rebuild_recipe_tables` drops the old `recipes`, `recipe_ingredients`, `mash_steps`,
  `recipe_process_steps`, `water_profiles` and `brew_turns`. It raises if any of them has rows.
- **Pre-check on prod (read-only, 2026-12-27):** all six have 0 rows. Brands 12, batches 11 (7 completed,
  4 fermenting, none planned), users 13 (3 devices), lots 29, movements 29.
- The 4 fermenting and 7 completed batches have no brew turns. The Batches list and the Dashboard fall back to their
  typed `actual_og` / `actual_fg` / `actual_abv` / `ferm_start_date`. D69 keeps those columns.

## 3. Secrets, config, dependencies
- No new secret.
- New optional env vars: `SCHEDULE_TIMING` (off in prod by default) and `REPO_HEALTH_INTERVAL_MS` (default
  15 min). Neither is set.
- `seeds.exs` is unchanged since `main`, so no `Release.seed()` run.

## 4. Steps
1. **Release PR** `develop → main`, "Release v2026.12.27: recipes to fermentation (D66–D72, D69)", listing every
   migration. Post a heads-up in conv 80.
2. **Snapshot** the prod volume and record its id (check `created_at`; the nightly one may be newer).
3. **Squash-merge, tag** `v2026.12.27`, push the tag.
4. **Clean worktree** of the tag (`~/src/rockcut-release-20261227`).
5. **API:** `fly deploy --remote-only -a rockcut-api --build-arg GIT_SHA=<tag sha>` (`--depot=false` if the builder
   hangs). Start the machine if it's stopped. Confirm `schema_migrations` reaches `20261225230001`.
6. **One-time data steps (spec D67 §13, D66 plan, D72 plan):**
   - `Release.import_recipes("/tmp/d68_recipes_import.json", dry_run: true)`. Copy the local file up first; it's
     git-excluded. Read the report: brands matched or made, templates found, every product resolved. Then run it
     for real.
   - `Release.attach_recipes()`, the dry run, then `dry_run: false`. Prod has no planned batches, so expect 0.
   - `Release.repair_line_names()`, the dry run only. Expect 0, since prod has no brew turns.
   - Remove the uploaded JSON from the machine.
7. **UI:** `fly deploy --remote-only -a rockcut-ui --build-arg VITE_GIT_SHA=<tag sha> --build-arg
   VITE_BUILD_ID=v2026.12.27`.
8. **Record** the new versions and rollback targets in the release PR.

## 5. Smoke (agent)
- Health 200, `"env":"prod"`, sha == the tag. The UI's `data-sha` == the tag. `sw.js` is `no-cache`.
- `pnpm audit --prod`, `mix hex.audit`, and `check-bundle-versions.mjs` against prod.
- A synthetic login gets 401, and there are 0 synthetic users.

## 6. Matt's checks (Matt only; the agent never logs in)
- He logs in. Brewery → Recipes lists the 19 imported recipes.
- A fermenting batch's page and its Fermentation screen open, and its OG / FG show the typed values.
- **Release step (D69 spec §13):** in Brewery → Production → Templates, change the last Gravity check in each
  template to **FG check**. The agent lists the prod templates that have a Gravity check after the deploy.
- **The Brewery device:** the turn screen opens in the tablet layout, the filled bell shows, and the screen stays
  on. **The Samsung check** (alarm sound, vibration, wake lock): Matt chose to do it later, on prod or DEV.
- Installed apps show "New version available · Reload".

## 7. Rollback
- **UI only:** `fly deploy --image` UI v42.
- **API:** restore the pre-release snapshot, then the API v47 image (the migrations are forward-only and drop
  tables), then UI v42. Post which in conv 80.

## 8. After
- Close-out: a `-s ours` sync of `main` into `develop` after checking that main's tree equals develop's.
- conv 80, CLAUDE.md (prod line, the D66–D72/D69 rows "On prod in `v2026.12.27`"), the deploy-plan memory, the
  handoff. Archive the QA folders.
