# Session handoff, 2026-12-26 (morning)

This replaces `SESSION_HANDOFF_2026-12-24-evening.md`. **D69 (fermentation) is in its last local fix round.**

- Branch: `d69-fermentation` in `~/src/rockcut`. All work is local; nothing is pushed or merged.
- Lead mode: the lead is `w1:p1` (tab "lead"), and the builder is pane `w1:p9R` (tab "build", agent `builder`).

## Where D69 stands

- **Stops 0–9 are done.** The local gate passed on 2026-12-25: 1,391 passed, 0 failed, `6eb37d6d`.
- **Local QA** (agent `qa-d69`, folder `~/src/rockcut-d69-qa`):
  - Pass 1 failed, and so did rechecks 1 and 2. The builder ran QA fixes 1, 2, and 3.
  - **Recheck 3 passed** (2026-12-26 06:59). Gap 27 (minor) and one observation were left over.
  - The reports are in `stepwise_results/d69_local_qa_report.md` and `…_recheck{1,2,3}_report.md`. The fix briefs are
    `prompts/d69_builder_brief_qa_fix_{1,2,3,4}.md`.
- **QA fix 4 is in progress** (`prompts/d69_builder_brief_qa_fix_4.md`). There's no QA recheck after it; DEV QA
  covers it.
  - Gap 27 is fixed in `a857e665`: with no knockout time typed, the knockout is dated on its brew day with no time.
  - The split-past-an-overdue-step item went with **option 1** (the lead chose it on the builder's question), fixed
    in `25cb354e`. On a part, a line dated before the split says so instead of offering "+ Add to the Gantt", which
    was refused. The rest is D48's split rule (only open steps due on or after the split day move), and the
    builder writes it up as a follow-up.
  - At handoff, the builder was running its targeted d69 and d72 specs (tab "QA fix 4 targeted"). Then it runs a
    reseed and `pnpm e2e --changed`, adds the "QA fix 4" record, and stops.
- **To pick up:** get the builder's seq and start the watcher again (the old one died with the clear):
  ```
  herdr agent list | python3 -c "import json,sys;d=json.load(sys.stdin);r=d['result'];a=r if isinstance(r,list) else r.get('agents',[]);print([x.get('state_change_seq') for x in a if x.get('name')=='builder'])"
  ~/.config/herdr/scripts/watch_agent.sh builder <seq>   # in the background
  ```
  Then read `herdr pane read w1:p9R --lines 60` to see whether it already finished.
- **Accept QA fix 4 if:** the full run is green, or its failures are known flakes that pass alone (the ingredients
  flake `d63-fix-1.spec.ts:70` has shown up in several runs), and mix test fails only on the date-window seed test
  below. Close the finished test tabs, keeping lead, build, QA speed, and the D69 QA tab.

## Matt's decisions this session (all in the spec, the held list, or the briefs)

- The Batches list and Dashboard columns use the ledger values (OG blended, FG and ABV from Set FG, Ferm Start =
  day 0). The Dashboard keeps its existing OG and Ferm Start columns; nothing was added.
- Held items 1–4 are confirmed, and so is item 6, the L12 amendment: Set FG's ABV uses the latest eOG
  (`planning/d69_held_for_matt.md`).
- **D73 is on hold** until D69 wraps. See `planning/d73_scoping_notes.md`, which includes the "Skip on this part"
  option for recipe lines on a split part.
- **"Ask me about the DEV gate only after we pass locally"** (2026-12-26). Don't ask about DEV until QA fix 4 is
  green.

## Calls the lead made (Matt said he's fine with these)

- **GAP 16:** D69 refuses (422) a check or correction whose lots don't add up. D66's brew-day correction is
  unchanged ("Source needed"), per "a brew is always saved".
- **GAP 21:** not a gap (see the Dashboard decision above).
- A split part showing "planned" is D48's design, unchanged. Undo start being refused for brewer1 on a finished
  turn is D72's rule, unchanged.

## Follow-ups (in the COMPLETE doc's Follow-Up Items)

- `seeds/synthetic_test` "Brewery task board (D38)…" fails depending on the date: the monthly Glycol check isn't
  found in the board window on 12-26. It fails without any D69 code, and it passed on 12-25. It's not a blocker. File
  it on task 5911 or fix it when convenient.
- TurnScreen has the same `inDialog(relatedTarget)` focus-hold pattern as gap 22. It's probably not hit, because the
  turn holds its own code. Not changed.
- Split past an overdue step: the parent's empty step stays overdue until someone checks it off by hand (D48 rule
  plus D69 links).
- The brand page's general edit button has no accessible name.
- `GET /api/batches/<deleted id>` returns an HTML debug page in dev only. The builder confirms prod renders JSON.

## Next, once QA fix 4 is green

1. Tell Matt local QA has passed and **ask him about the DEV gate**.
2. DEV gate, with his OK:
   - claim DEV in conv 80;
   - deploy both apps with SHA build args;
   - scale the API to shared-cpu-2x / 2 GB;
   - migrate and reseed;
   - `pnpm e2e --workers=2`;
   - DEV QA (a shorter brief, run from the QA folder against DEV);
   - **Matt's Samsung check** of the turn screen (alarm sound, vibration, wake lock);
   - scale down and release the claim.
3. Then the PR to `develop`, and the release of D66/D67/D68/D72/D69 to prod from a tag. Before the release, check
   prod's step type names on a snapshot copy, with Matt's OK. After the deploy, Matt swaps the last Gravity check in
   each prod template to FG check.
4. Revisit D73.

## How things are set up

- **QA agent:** `qa-d69`, agent pane `w1:pFV`, with a qawatch split `w1:pFW`, in the tab "D69 QA recheck 3"
  (`w1:t9H`). Recheck setup steps:
  1. reseed;
  2. `npx playwright test --project=setup`, then `cp tests/.playwright-auth/*.json ~/src/rockcut-d69-qa/auth/`;
  3. copy the brief into the folder with "minted HH:MM" filled in;
  4. rotate `results/progress.log`;
  5. restart qawatch in `w1:pFW`, then `/clear` and prompt qa-d69.
- **QA's repeated slips:** heredocs, `perl -pi`, and once printing temporary passwords. Keep the tightened rules in
  every QA brief.
- **QA speed tab** (`w1:t6Z`): read-only, talks to Matt directly.
