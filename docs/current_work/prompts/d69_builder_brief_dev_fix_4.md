# D69 DEV fix 4 (DEV QA recheck 1, gap 13)

DEV QA recheck 1 on `a55d679` passed all nine DEV fix 3 gaps. Report: `~/src/rockcut-d69-devqa/results/d69_dev_qa_recheck1_report.md`. It found one new minor gap, and Matt wants it fixed:

**Gap 13:** the Fermentation screen's Readings chart draws its right-hand °F axis with a label every 5° across the
whole span. With readings from 36 to 66 °F (a crash, batch B on DEV), it draws 75° to 30° in about 50 px, and the
labels overlap. Seen at 1440 × 900 and at 360 and 412 phone widths. Fix: pick the tick step from the span and the
axis height, so labels never overlap at any of those sizes. Check the gravity axis for the same problem and fix it
the same way if it has it.

**DEV QA is running on DEV now (a bittering recheck). Don't touch DEV:** no `fly`, no `E2E_TARGET=dev`, no deploy, no
push. Work locally only; the lead redeploys afterwards.

1. **A test that fails before and passes after:** vitest on the tick choice, plus a Playwright check that no two
   °F labels' boxes overlap at 1440 and 360, on a batch whose readings span 36–66 °F. Show it failing first.
2. **Record:** a "DEV fix 4" section and Runs rows in `stepwise_results/d69_fermentation_COMPLETE.md`. Add a line
   for DEV QA recheck 1: `a55d679`, 2026-12-26/27 23:58–00:56, nine fixes pass, gap 13 new, and gap 14 was the
   setup (the recipe had no bittering hop marked).
3. **Checks:** vitest, `pnpm typecheck` and lint, the d69 specs twice, then `pnpm e2e --changed --dry-run`. Run what
   it selects if it's under about 15 minutes; if it selects the whole suite, run only the d69 and d72 targeted
   specs and say so. No mix test is needed if the change is UI only.

Long runs go in their own herdr tab with a status split (`~/.config/herdr/scripts/pwwatch.sh <log>`), using
`2>&1 | tee <log>`, never `> log`. No disk-wide `find`.

Commit on `d69-fermentation` (`fix: D69 DEV fix 4: …`), don't push. Report with the SHA, the test and the checks,
then stop.
