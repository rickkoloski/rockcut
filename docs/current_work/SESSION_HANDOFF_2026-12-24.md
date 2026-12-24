# Session handoff — 2026-12-24 (morning)

Replaces `SESSION_HANDOFF_2026-12-23.md`. **D72: DEV QA failed; Stop 7b brief written, waiting for Matt's "go".**
Branch `d72-turn-screen`, local only, **nothing pushed**. Head `cbc80cbe` (plus this handoff).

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

## DEV QA (2026-12-24 01:38–03:57)

- Folder `~/src/rockcut-d72-devqa/` (BRIEF.md, scripts pointed at DEV, `results/`). Ran on `3bc56e52`. **Fail**:
  3 must-fix, 4 should-fix, 5 minor. Report `stepwise_results/d72_dev_qa_report.md`, brief
  `prompts/d72_dev_qa_brief.md` (`8854c28d`). Cleanup and the diff against its baseline were clean.
- **Matt: gaps 1–3 are not gaps.** Hop "(plan …)" IBU, reading targets and the sugar target stay at the turn's plan
  at its expected lots (as Stop 6f built them); the Current turn row is the live estimate from measurements, not the
  Brew Log's Calc. The DEV QA brief's item 9 overstated the calc rule. Docs wording only.
- **Fix the rest (4–12):** salts missing before Start (4), °P clipped to "°F" on the Brew Log (5), 6 px hop names
  (6), same-person Link a source not recorded (7), reload drops the staff code (8), "1 pitchables" (9), phone title
  hides "#45 · Turn 1 of 1" (10), the holder not updated by a new code after the hold (11), the bittering prompt
  7094 never appeared (12, cause first). **Stop 7b brief: `prompts/d72_builder_brief_dev_fix_2.md`
  (`cbc80cbe`), NOT sent. Matt said "wait till I say go".**
- DEV API scaled down to 1x / 512 MB at ~04:00. **The DEV claim in conv 80 is still open**; nothing posted there
  since the claim.

## Next

1. On Matt's **go**: `herdr agent prompt builder "/clear"`, then prompt it to read and run
   `docs/current_work/prompts/d72_builder_brief_dev_fix_2.md`; watch it (`watch_agent.sh builder <seq>`).
2. After Stop 7b: Matt's OK → redeploy both apps to DEV at the new HEAD (scale up, reseed), the DEV `--changed`
   specs, then a DEV QA recheck of gaps 4–12 in the same tab ("D72 DEV QA"; rotate `results/progress.log`, re-mint
   DEV auth with `E2E_TARGET=dev npx playwright test --project=setup` and copy into `auth/`, then re-mint local).
3. **Matt:** sound, vibration and the wake lock on the Samsung tablet (headless couldn't settle the wake lock).
4. Then scale DEV down, release the claim in conv 80, the PR to `develop` (`--no-ff`), redeploy `develop` to DEV.
   All outward steps need Matt's OK.
5. **D69 (fermentation): scoping round done, spec not started.**
   - Notes: `docs/current_work/reference/d69_scoping_notes.md` (314 lines) and the mock
     `reference/d69_fermentation_screen_mock.html`, both local only and git-excluded. Brief that started it:
     `reference/d69_scoping_brief.md`.
   - Five open questions with recommendations are in the notes; ask Matt before the spec.
   - Split decided: **brite additions → D73** (after the release). **Next new ID: D74.**
   - Matt chose: the lead writes the D69 spec **after D72 merges**; then move the notes into `planning/` and commit.
   - The `d69-scope` agent (tab "D69 scoping", pane `w1:pA5`) is done and idle; it serves the mock on port 8799.
     When Matt's ready: close the tab and delete its screenshots in the gitignored `.playwright-mcp/`.

## Herdr

Tabs: lead; build (`builder`, idle; clear before Stop 7b); "D72 QA (idle)" (`d72-qa` + qawatch, local, done);
"D69 scoping" (`d69-scope`, idle); "D72 DEV QA (done, fail)" (`devqa72` in `w1:pAA` + qawatch `w1:pAB`; reuse for
the recheck).
