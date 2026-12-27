# Session handoff, 2026-12-02

## Where things stand

- **Prod:** `v2026.11.25` (D63), unchanged. Rollback refs in `SESSION_HANDOFF_2026-11-25.md`.
- **D68 recipes is COMPLETE.** PR #102 merged to `develop` as `29facb7` (merge commit). Completion record
  `docs/current_work/stepwise_results/d68_recipes_COMPLETE.md`. **Not on prod**, and Matt plans no release
  of recipes on their own: they aren't used before D66, D67, and D69.
- **DEV** runs `develop` `29facb7` (API and UI). DEV is free (posted in conv 80).
- **Next new ID: D70.** Matt is starting D70 next, in a fresh session.

## Carried from D68

- **D66 Stop 0:** task **6507** (D68 DEV gap 4, must-fix): changing the bittering hop's Use to Whirlpool or
  Hop stand is refused, and after unticking Bittering the row still shows Whirlpool next to "Saved" while
  Boil is stored. Fix: clear the mark and save the Use in one write, like `move_bittering`.
- **Backlog:** task **6503** (a "Not saved" change dropped on reload or close with no warning).
- **Not filed (waiting on Matt):** the S160 Scheduler Move-mode flake; the DEV reseed timing out after a full
  DEV run. Workaround: run the seed in an eval with the Repo `timeout` raised, for example
  `Application.load(:rockcut_api); c = Application.get_env(:rockcut_api, RockcutApi.Repo);
  Application.put_env(:rockcut_api, RockcutApi.Repo, Keyword.merge(c, timeout: 600_000));
  RockcutApi.Release.seed_synthetic()`.
- **Kettle salt flame-out timing** can't be stored (brew-day work, D66).
- **Real recipe import to DEV:** not approved. If Matt approves it, first delete his Galactic test recipe on
  DEV by exact id (he asked for delete, not rename and retire; confirm the id with him), then import
  without `--replace`. The import file is local only in `docs/current_work/reference/`.
- **Matt, on DEV:** the long-press drag on a phone (Use order and the recipe lines) is still unchecked.

## Housekeeping done

- The `~/src/rockcut-d68-dev` worktree is removed. QA folders `~/src/rockcut-d68-qa/` and
  `~/src/rockcut-d68-devqa/` are kept (local only; reports are also in `stepwise_results/`).
- Herdr tabs from D68 ("D68 S7 PW full", "d68-local-qa", "d68-dev-qa") can be closed.
