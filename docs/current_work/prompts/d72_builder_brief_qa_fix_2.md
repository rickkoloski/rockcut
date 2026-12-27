# D72 builder brief: local QA fixes, round 2 (Stop 6b)

2026-12-22 · lead → builder.

## Where things are

QA recheck 1 finished **pass with gaps**. The report is
`docs/current_work/stepwise_results/d72_local_qa_recheck1_report.md`; read it in full. The must-fix gaps
(1, 10, 13) are fixed and nothing regressed. **Matt's decision: fix everything left.** The full gate on
`8bb8b4aa` had only known flaky tests (lead note 1; task 5911).

Same rules as Stop 6a (`d72_builder_brief_qa_fix.md`): a test per fix that fails before it, a row in the
COMPLETE doc's "Local QA fixes" table, COVERAGE updated, migrations committed alone and stop for me, your own
specs only (no full suite), `pnpm typecheck`, no repo-wide `mix format`. **No Playwright run may start
between 23:00 and midnight Denver**: do the code and unit tests first and run specs after midnight.

## Fix

1. **Gap 9 (not fixed reliably).** In 3 of 9 runs the device's check never showed on the phone while a
   reading field was focused or a line was Not saved (polls returned 200), and during a held Saving POST it
   showed only when the phone's own save returned. It worked in the other 6. QA's repro scripts are
   `~/src/rockcut-d72-qa/scripts/r8a.js` and `r8g.js` (read them; don't run QA's scripts against seeded
   rows). Find the trigger: think about which stages are open (Lauter, Boil, Post Boil; an auto-opened Post
   Boil), a pending mutation that holds or discards the incoming data, and refetches started while a save is
   in flight. Fix so another person's change always shows within 15 s while typed text, Saving and Not
   saved lines are kept. Make the Playwright test cover the failing shape (those stages open, a held POST),
   and run it `--repeat-each=10`.
2. **Gap 12 remainder: SG as typed.** In SG mode, 1.0577 is stored with `decimals: null` and logged as
   "14.2 °P (1.058)" (and a change as "14.2 °P (1.058) → 14.3 °P (1.058)"). A reading typed in SG shows in
   SG as typed (1.0577) in the Turn log, History, batch Log and Brew Log; °P stays as fixed.
3. **Gap 14 (Matt's decision): "Recipe expected" stays at the recipe.** A this-turn Change (Hop B 2 → 1.5
   lb) must not move the Recipe expected row (36.4 stays 36.4), so the turn reads about 4.9 under recipe.
   The Brew Log's calc line follows the same rule; say which figure it shows. The batch's own recipe
   (Edit on the batch recipe, not a this-turn Change) is still "the recipe" for that batch: say how you
   tell them apart.
4. **Gap 15:** the last two tablet targets under 48 px: the title link to the batch (286 × 23) and "Tap to
   turn on alarms · TURN ON" (69 × 44). Add them to the tablet measuring test, and make that test measure
   every visible interactive element on the screen, not a list.
5. **Gap 16:** with a planned lot from "Other strains…", the Brew Log's pitch line names the recipe's strain
   ("QA72r-D · 2 pitchables"). It must name what will be pitched, as the batch page and turn do. Check the
   Brew Log's other yeast fields for the same mix-up.
6. **Gap 18:** the draft made by the bittering Yes has the new weight (1.85 lb, sized for HA2 15%) but keeps
   HA1 12% as its expected lot, so its own calc reads 34.5 IBU and suggests 2.33 lb right away. The draft
   must carry the lot (or alpha) the weight was sized for, so it reads on target with no new suggestion.
7. **Gap 17:** lot amounts on hand are ungrouped ("2610 lb on hand"). Group every number the turn screen,
   batch page and Brew Log show (a shared formatter, if there isn't one).
8. **Gap 19:** Finish → Check off now on a late brew titles the question "null done 3 days late"; the
   header's Check off says "Brew day done 3 days late". Use the same title on both paths.

## Before you stop

- ExUnit and vitest green; `pnpm typecheck` and lint clean; every d66/d72 spec, d47-qa-fixes and recipes
  green twice (after midnight).
- The COMPLETE doc: "Local QA fixes" rows and Runs.
- Reply with the commits, the gap 9 cause, the gap 14 answers, and anything to migrate or restart. Then I
  run the full gate and QA recheck 2.
