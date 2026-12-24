# Session handoff — 2026-12-24 (early hours)

Replaces `SESSION_HANDOFF_2026-12-23.md`. **D72 is through its local gate and the DEV Playwright gate. Next: DEV QA.**
Branch `d72-turn-screen`, local only, **nothing pushed**. Head `5c0015bd` (plus this handoff).

## D72 status

- **Stops 6c–6g** (QA fix cycles, gaps 20–39) done. Matt's decisions along the way are in the COMPLETE doc
  (`stepwise_results/d72_turn_screen_COMPLETE.md`), each Stop's table. Highlights:
  - **Brew Log redesign (Stop 6e)**, spec `prompts/d72_builder_brief_qa_fix_5.md` + `prompts/d72_lead_decisions_6e_1.md`:
    Calc = the turn as planned (this turn's Changes, brew-day lines; the recipe's expected lot on an unchecked line,
    the lots drawn on a checked one; a **saved Change's lot counts**, the screen-only lot pick doesn't, gap 35); Act =
    used at the drawn lots and the actual time; Recipe expected stays the recipe's. Brand **Target Effective OG**
    (`brands.target_eog`, migration `20261223140001`), flag at ±1.0 °P. Hops: IBU over Calc / Act, Totals with lb;
    ✓ at the left of used amounts, "(plan …)" when different; When "Kettle • 15 min" / "Ferm • day 6"; no addition
    rows in the steps column; Temp / pH split rows for every rest (first-rest pH added on the turn screen); kettle
    fill gravity first on the Brew Log (turn screen stays pH first). Hop form short on the Brew Log only (T90, Cryo,
    Leaf), no "AA". Synthetic seed hop lots are short (SMP-COL-2401…).
  - Gap 34 / 38: every Current turn figure and the yeast need use the drawn lots open or finished; Finish changes
    no number. Gap 37: no Undo start once Brew day is checked off (sentence in the COMPLETE doc; the No brew record
    exception kept). Gap 39 (D66 code): Start / Undo start re-sync the Brewery board's task labels.
  - Accepted, not fixed: gap 36 (hop/lot text over ~28 characters cut at the 6 px floor). Backlogged: gap 30 → task
    7165. Left as is: "Changed this turn" wording after an All remaining turns Change. **Water (ppm) stays on the
    plan** (memory: ask once after D72 has been used on prod).
- **Local QA:** recheck 7 **passed** (`stepwise_results/d72_local_qa_recheck7_report.md`). QA folder
  `~/src/rockcut-d72-qa/` (BRIEF.md … BRIEF8.md; copies in `prompts/d72_local_qa_brief*.md`).
- **Full local run** on `31a64649` (21:26): 1,341 / 4 ingredients flakes, all 4 green alone. Local gate green.
- **DEV gate, Playwright:** claimed in conv 80 (msg 138207, "DEV: deploying `3bc56e52` …"). Deployed `3bc56e52`
  (API health sha checked; UI v131); migrations ran at boot; reseeded; **7092 repair dry run: 0 lines**, no real run.
  Run 1 (22:51) stopped by the lead at 23:47 in stage 3 (Matt: no Brewery-board stages across midnight); stages 3–7
  rerun after a 00:01 reseed, all green (644); stage 1's 12 failures alone: 11 passed, `d66-batch-form:18` failed →
  **Stop 7a** (`prompts/d72_builder_brief_dev_fix_1.md`): a test race with 7100's Back entry, test-only fix
  `438a671e`, 15 / 15 on DEV. **No redeploy needed**: DEV runs `3bc56e52`, the same app code as HEAD. **DEV API
  scaled down** to 1x / 512 MB at 00:45. **The DEV claim is still open** (DEV QA next).
- UI `.dockerignore` now skips `e2e-results` (`06809739`; the UI deploy had uploaded 2.1 GB).

## Next

1. **DEV QA** (independent agent, short pass, as D66's `~/src/rockcut-d66-devqa/`): scale DEV up first
   (`fly scale vm shared-cpu-2x --vm-memory 2048 -a rockcut-api-dev`), reseed, brief from D72's local QA briefs
   (DEV rules: synthetic personas, `[TEST-TEMP]` only, destructive by exact id). Matt's OK for the outward steps.
2. **Matt:** sound, vibration and the wake lock on the Samsung tablet.
3. Then scale DEV down, release the claim in conv 80, the PR to `develop` (`--no-ff`), redeploy `develop` to DEV.
4. **D69.** Matt's scoping is done for now: `docs/current_work/reference/d69_scoping_notes.md` (314 lines, local only,
   git-excluded) and the mock `reference/d69_fermentation_screen_mock.html`. Five open questions with
   recommendations in the notes. **Split decided: brite additions → D73** (after the release), so the **next new ID
   is D74**. The lead writes the D69 spec after D72 merges (move the notes into `planning/` and commit then). The
   `d69-scope` agent (tab "D69 scoping") is done; its screenshots sit in the gitignored `.playwright-mcp/`.

## Herdr

Tabs: lead, build (`builder`, idle, cleared at Stop 7a), "D72 QA (idle)" (`d72-qa` + qawatch), "D69 scoping".
