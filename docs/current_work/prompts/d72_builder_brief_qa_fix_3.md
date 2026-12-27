# D72 builder brief: local QA fixes, round 3 (Stop 6c)

2026-12-23 · lead → builder.

## Where things are

Stop 6b is done (head `19f3790d`, plus the lead's handoff and QA files in `be0acda2`). QA recheck 2
**failed**: every Stop 6b gap (9, 12, 14–19) holds, the regression sweep is clean, but it found new gaps
20–25. The report is `docs/current_work/stepwise_results/d72_local_qa_recheck2_report.md`; read it in full,
especially "New gaps (20 on)". The handoff is `docs/current_work/SESSION_HANDOFF_2026-12-23.md`.
**Matt's decision: fix all six, gap 20 included.**

Same rules as Stops 6a and 6b (`d72_builder_brief_qa_fix.md`, `d72_builder_brief_qa_fix_2.md`):
- a test per fix that fails before the fix;
- a row per gap in the COMPLETE doc's new "Stop 6c: local QA fixes, round 3" table (cause, fix, test,
  commit), and `tests/COVERAGE.md` updated;
- a migration is committed alone, and then you **stop for me** to run it before anything that loads it
  (the 23:38 `CheckRepoStatus` lesson in the handoff);
- your own specs only, no full suite; `pnpm typecheck` (not `tsc --noEmit`); no repo-wide `mix format`;
- **no Playwright run may start between 23:00 and midnight Denver**; a short run in that hour is fine
  only if it ends before 00:00;
- never print trace step params or anything with a staff code, token or password;
- delete or deactivate test rows only by exact id, and only `[TEST-TEMP]` rows you made.

## Fix

1. **Gap 21 (must-fix): a Change to 1,000 or more is logged as "390 → 1 lb".** The history payload has
   `after.amount "1,250"`, so the gap 17 grouping is reaching a value that is later parsed or cut. Stored and
   payload amounts stay plain numbers ("1250"); grouping happens only at display. Find every place gap 17's
   `NumberText.group/1` (or the UI formatter) feeds a stored value, a payload or text that is parsed again,
   and fix them all, not just Change. Test 1,250 and 12,500 through the Turn log, History and batch Log.
2. **Gap 22 (must-fix): after Change amount, the check field keeps the old amount.** Until a reload, Check
   posts and draws the old amount (1.5 instead of 1.7, 20 instead of 25, 390 instead of 1,250). After a
   Change saved by this person or arriving by a live refresh, an unchecked line's field shows the new planned
   amount, unless the person has typed in that field (keep typed text, as gap 9 requires). Cover both: own
   Change, and another person's Change arriving by refresh.
3. **Gap 25 (must-fix): an amount-only correction of a split-lot check moves it all onto the first lot.**
   (0.3 HA1 + 0.7 HA2 → 1.1 HA1; checks 1318, 1319.) The dialog shows "HA1 + HA2" but a blank Lot field and
   PATCHes only `amount`. The rule: a correction that changes only the amount keeps the split, scaled in
   proportion (lots rounded to the line's precision, the remainder on the most-drawn lot), and the dialog
   shows the lots it will draw before Save. If a lot can't cover its scaled share, say so and let the person
   pick, never move stock to a lot they didn't choose. The Turn log reads "1 lb HA1 + HA2 → 1.1 lb HA1 + HA2"
   with the per-lot amounts where the log already shows them. If you think another rule is clearly better,
   stop and tell me before building it.
4. **Gap 24 (should-fix): the bittering Yes draft after a near-even split is off target.** 2.05 lb is sized
   for the blend's alpha (13.5%) but the draft carries HA2 (15%), so it reads 42.6 against 40 ± 2 and
   suggests 1.87 lb at once. The draft's weight and its lot must agree: size the weight for the lot the
   draft carries (the most-drawn lot), so the draft reads on target with no new suggestion. The prompt
   ("Make a draft with the bittering hop at N lb?") states that same N. Test 0.49/0.51, 0.3/0.7 and one lot.
5. **Gap 23 (minor): Brew Log "Total grist 1,250.0" sums the plan** while the Malt row reads "390.0 (plan
   1,250.0)". The total follows the rows: what went in where a line is checked, the plan where it isn't, the
   same rule the rows use. Check the Brew Log's other totals for the same mix-up.
6. **Gap 20 (minor): the brewhouse tablet's app bar.** "Open navigation" is 40×40 (portrait) and SIGN OUT
   73×31 (both sizes). Make every app-bar control 48 px or more on a shared device (or a coarse pointer;
   say which you chose). The desktop and phone look stays as it is for personal sign-ins unless the same
   change is harmless there. Extend the `d72-shell` `smallTargets` measuring test to include the app bar.
   This is shared code: say what else renders that bar, so I know whether a full run is needed.
7. **Runs table:** add the lead's Stop 6b full run (`e2e-results/20261223-003301/`, 00:33–01:27 on
   `19f3790d`: 1,332 passed, 2 failed, 0 flaky, 3 skipped; the failures Gantt P49–P51 and P46, the
   after-midnight rollover in task 5911) and the Gantt rerun after the ~01:28 reseed (both passed).

## Before you stop

- ExUnit and vitest green; `pnpm typecheck` and lint clean (0 errors).
- Every `d66-*` / `d72-*` spec, `d47-qa-fixes` and `recipes` green twice.
- The COMPLETE doc: the Stop 6c table and Runs rows; COVERAGE rows.
- Reply with: the commits; the cause of gaps 21, 22 and 25; the gap 25 rule as built; what renders the app
  bar (gap 20); and anything for me to migrate or restart. Then I run QA recheck 3 (and a full run if
  shared code moved).
