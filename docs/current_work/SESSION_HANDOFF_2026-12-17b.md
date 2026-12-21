# Session handoff, 2026-12-17b (written ~16:40)

Replaces `SESSION_HANDOFF_2026-12-17.md`. **Paused until Monday 2026-12-21** (Matt is saving the week's
tokens). Not committed: the `d66-brew-day` branch is pinned at `0215ea56`, the SHA on DEV, so this file is
left untracked; commit it with the next real commit.

## D66 (brew day): on DEV, gate not started
- **Deployed to DEV 2026-12-17** at `0215ea568f07c33462f2789701499ecdc142f597` (branch `d66-brew-day`), API
  v123 and UI v128 (before: v122 / v127, `develop` `3f6d880`). `/api/health` and the UI bundle show the full
  SHA; `check-bundle-versions.mjs` passes. All 9 D66 migrations are up (the app migrates on boot).
- **Snapshot before the deploy:** `vs_jbYByyMYe0JSlnJVXo9n` on `vol_vz8l9elx6oe0dzqv` (rollback point).
- **DEV is claimed** (conv 80, msg 133325). Matt: it can stay claimed; Rick isn't adding anything.
- **Not done (Matt said deploy only):** no scale-up, no reseed (DEV data is from 12-15), no gate run.
- **Next, only with Matt's OK** (`docs/process/three_environment_workflow.md` §4): scale `rockcut-api-dev`
  to shared-cpu-2x / 2 GB, `seed_synthetic()` (after midnight if a run will cross it), `E2E_TARGET=dev pnpm e2e
  --workers=2` in its own herdr tab with pwwatch, then a shorter DEV QA (two-pane tab), scale back, merge
  with `--no-ff`, redeploy `develop`, release the claim. Watch the gate 6 Playwright test (one unexplained
  failure locally).
- At merge, close: 3856, 4084, 4986, 4987, 4989, 5203, 5910, 6302, 6303, 6503, 6507, 6711, 6712,
  6895–6899.

## D72 (new): brew turn screen redesign, scoping in progress
- **Decided (Matt):** D72 is its own deliverable, **after D66 and before D69**. Nothing is used in prod until
  D69 is done: **D66, D67, D68, D72 and D69 release together.** D72 gets the normal full gate (own DEV gate).
  **Next new ID: D73.** CLAUDE.md's series line and "Next new ID" still say D66 → D69 / D72: update them
  with the next commit.
- **Mock:** design canvas "Brew day turn screen: mock",
  https://claude.ai/artifact/RgzenYwwuL2Z6okLNtXV4K (slug `c7f0dd25-5fe3-4996-9ef8-0d6498e543f0`), two
  boards: Brewing (`Main.dc.html`) and Finished (`Finished.dc.html`); a grey "Mock only · view" bar switches
  between them. Local working copies: the session scratchpad (may be gone; re-read with `read_file`).
- **Decisions so far:** one desktop page; stages stacked, each with its own caret (no Expand/Collapse all):
  Turn log (top), Mash (+ grist, mash salts), Lauter (+ lauter salts), Kettle fill (+ kettle salts, bbl ×
  4 grid), Boil, Post Boil (flame out, whirlpool/hop stand, knockout, pitch as subheadings), Notes, Later
  (D69). Sticky header: title, recipe · brew date, "Brewing: Ana on Brewhouse · also here: Ben (phone)"
  on its own line; two same-size black timers (step timer for any timed step: end time · countdown; NEXT
  action: time · countdown); small 32 px buttons with the status chip directly above Finish turn / Turn 2;
  a collapsible targets table (Brand target, Recipe expected, Current turn recorded → projected; brand has
  only ABV/IBU/SRM targets). Compact ~220 px reading fields that wrap. **Hops record the actual time
  added** (editable "Added at", default now) and **IBU uses actual minutes to flame out** (D66 uses
  scheduled minutes in `TurnCalc.hop_ibus` and stamps checks with now()). Screen refreshes itself every
  10–15 s while brewing (D66 doesn't; `refetchOnWindowFocus: false`), no "last updated" text. Line changes:
  ⋮ menu per line (unchecked: change amount/time, change lot/split, Remove for brew-day lines; checked:
  correct, Un-check), lot text links to the picker, "+ Add addition" per stage; on a finished turn only
  after Edit.
- **Spec only when Matt says scoping is done.** Write the shared pieces (added-at time, line ⋮ menu, live
  refresh, collapsible stages) as building blocks D69 reuses.

## Process notes from today
- New standing rule (memory): for significant UI changes or new screens, ask Matt whether he wants a mockup
  first.

## Herdr
- Lead `w1:t1` (`w1:p1`), API `w1:p2`, Vite `w1:p3` (local servers still up). Builder tab `w1:t62`
  (`w1:p9D`, context from the D66 QA-fix stop; clear before new work). E2E tab `w1:t63`, QA tab `w1:t64`
  (finished). The DEV deploy tab was closed and the clean deploy worktree removed.

## Series
D66 (DEV gate left) → D72 turn screen redesign → D69 fermentation; all release together with D67 and D68
after D69 (prod still `v2026.11.25`). Next new ID **D73**.
