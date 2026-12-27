# D69 Stop 8: lead decisions 8_1

1. **Blocker:** the lead's gate run (`pnpm e2e`) stops at the self-check: "KNOWN_FLAKES:
   rockcut-ui/tests/regression/production/steps.spec.ts:52 is not a test or describe line". Your P25 / minor 9 / M1
   fixes moved lines. Point every `KNOWN_FLAKES` and coupling line entry at the right line, run
   `pnpm e2e --changed --dry-run` and `pnpm e2e --dry-run` (both self-checks clean), commit, and report. Don't start
   any Playwright run: the lead's gate run goes next, and no edits after you report.
2. **Leftover check:** keep failing a run only on a new `[TEST-TEMP]` water salt. Products, ingredients and recipes
   stay print-only (the reseed clears them). Nothing to do.
3. **#44–#46 in FV10–FV12** instead of the mock's #57 / #61: OK.
4. **The three GAPs left** go to the local QA brief (the lead adds them). Nothing to do.
