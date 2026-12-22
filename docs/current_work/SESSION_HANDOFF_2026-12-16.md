# Session handoff, 2026-12-16 (written 2026-12-15, 23:45)

Replaces `SESSION_HANDOFF_2026-12-15b.md`.

## D66 (brew day): Stops 0 and 1 landed, Stop 2 built and not yet reviewed

- **Spec** `specs/d66_brew_day_spec.md` (APPROVED; Matt changed L9, L10 and L16) and **plan**
  `planning/d66_brew_day_plan.md`. Briefs: `prompts/d66_builder_brief_stop0.md`, `_stop1.md`, `_stop2.md`.
  Record: `stepwise_results/d66_brew_day_COMPLETE.md` (Runs, Bundle, query counts, per-stop notes).
- **Branch `d66-brew-day`**, from `develop` `e6c6afe`. Fallback: local tag `pre-d66-2026-12-15` → `e6c6afe`.
- **Pushed (Matt OK, no PR):** `develop` at `e6c6afe` (CLAUDE.md after D67) and `d66-brew-day` at `c98d0bc`
  (end of Stop 1). **Not pushed yet:** `3039805` (Stop 2 brief), `3c99a790` (CLAUDE.md backlog: every open
  PortableMind task plus D66's own list) and Stop 2's 9 commits `4773fba`…`cdf3b6f`. Push them with Stop 2
  once it is reviewed (same OK: push after a stop lands).
- **Plan change (Matt OK):** the `brew_turns` rebuild moved from Stop 2 to Stop 1 (turn rows for the per-turn
  recipe pick). Old Brew Turn dialog columns stay until Stop 5.

### Stop 0 (carry-ins), landed
- 21 commits; ExUnit 3,558. Code splitting: main chunk 2.14 MB → 0.78 MB. 6711: `ingredients` 24.7 →
  ~11 min (4 workers + a new `ingredients-solo` stage).
- Full local run: 1,237 / 1,244, 4 production failures. 3 were **test-data pileup** (kept no-tank batches
  from yeast specs filled the Unassigned lane; fixed in tests `77a93d5`). After a real reseed the production
  folder was 260/261; the one (`d66-deleted-batch:66`) turned out to be an app race, fixed in Stop 1
  (`4f74d07`).
- **"Fresh setup" ≠ reseed:** the Playwright `setup` project only mints tokens. Reseed is
  `cd rockcut_api && MIX_ENV=dev mix rockcut.synthetic.setup`.

### Stop 1 (the batch's own recipe, a recipe per turn), landed
- 10 commits; ExUnit 3,598; lint 2 known. Migrations `20261215120001/2` run on the dev DB.
- Schedule read 53 → 55 queries (flat with batch count). Main chunk +57 KB for the data router (6503's
  `useBlocker`); the lead accepted it.
- Answers given: `turn_number` kept; own recipe refuses D67 substitutes; version values and mash steps
  read-only in the batch editor until Stop 5; `d67-additions` spec changed rather than the old route.
- Commits wrongly cite 4986 (log time, Stop 5); left as is, the builder was told.
- Yeast specs now take back their pitches; one test (`d64-local-qa` gap 5) still leaves a batch, so **reseed
  before the DEV gate**.
- Known flake seen once: `templates.spec` P15 (empty ramp phase label), 16/16 on rerun.

### Stop 2 (turns and check-offs): next steps
The builder reported at 23:40 (in the build pane: `herdr agent read builder --source recent-unwrapped`):
9 commits, full `mix test` 3,640 / 0, typecheck, build, vitest 698 and lint (2 known) clean; no `LEAD:`
questions. **Its Playwright specs are not run yet** (they needed the migrations). The lead ran migrations
`20261216120001–3` on the dev DB and restarted the API at 23:40. Query counts: NeedInput 18 idle, 20 with
brewing batches (flat); the dev schedule read still to measure (expected 55, +1 while a batch is Brewing).
1. Prompt the builder (still holding Stop 2's context; don't clear yet) to run its new and changed
   Playwright specs twice at 4 workers, measure the schedule read, and finish the record.
2. Review: `BrewDay` transactions (`mode: :immediate`, lock_version), the idempotent check, un-check vs the
   `LotPitches` count rule, the device allowlist (Brewery home + staff code only), the recipe-name scan
   against `reference/d68_recipes_import.json` (as done for Stop 1).
3. **Full local Playwright** (plan: after Stops 0, 2 and 5): reseed first, then in the `e2e d66s0` tab
   (`w1:t63`, panes `w1:p9E` + pwwatch `w1:p9F`): `caffeinate -ims pnpm e2e 2>&1 | tee -i e2e-d66s2.log`.
   Not after 23:00. Rerun failures in the same tab with a fresh log.
4. Push `d66-brew-day`; write the Stop 3 brief (readings, `GravityField` and °P, `Ledger`, IBU per lot,
   `HopSwap`, sugar calculator: spec §5.4–5.7, §8); `/clear` the builder; prompt; background
   `watch_agent.sh builder <seq>`.

## Herdr
- Lead `w1:t1` (`w1:p1`), API `w1:p2`, Vite `w1:p3`. Builder tab `w1:t62`, pane `w1:p9D` (started with
  bypassPermissions + disallowed git push/merge/rebase/branch -d/-D/stash/checkout/switch, gh, fly). E2E tab
  `w1:t63`.

## PortableMind
- 34 open tasks. 6285 and 6710 closed this session. **Close at D66 merge:** 3856, 4986, 4987, 4989 and 5203
  (check the non-batch halves first), 5910, 6302, 6303, 6503, 6507, 6711, 6712, 6895–6899.
- Nothing planned for D72 yet; configurable RBAC (3847, phases 3849–3853) is the largest unscheduled item.

## Series
D66 (Stops 3–6 left) → D69 fermentation. D66, D67 and D68 go to prod together (prod still `v2026.11.25`).
Next new ID D72.
