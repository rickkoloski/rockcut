# D66 builder brief: local QA fixes

2026-12-16 · lead → builder.

## Where things are

The local gate is green. Gate run 2 (19:51, 51.7 min, log `/tmp/claude-501/pwlogs/e2e-d66-gate2.log`) had
1,274 passed, 2 failed (`d63-fix-1` :70 brand at 360 px, `d64-local-qa` :323), and 0 flaky. Both passed
alone with `--repeat-each=2`, 22/22. **First:** add gate run 2 and that rerun to the COMPLETE doc's Runs
table.

The independent local QA pass finished **fail: 7 must-fix, 9 should-fix, 3 minor**. The report is
`docs/current_work/stepwise_results/d66_local_qa_report.md`. Read it in full; each gap has path, expected,
observed, and repro.

Same "Where and how" rules as the earlier stops. **Migrations:** commit alone, then stop for me (I migrate
and restart). **Playwright:** your own specs and `pnpm e2e --changed` only, never the full suite (I run it
after this), and don't start a run between 23:00 and midnight Denver. Don't `mix compile --force` while
Playwright is running. **Checks use `pnpm typecheck`.** Don't run repo-wide `mix format`.

**The local DB can't be reseeded right now** (gap 20 below). QA's `[TEST-TEMP]` batches A, E, and F are
still there. Don't delete rows by hand; fix gap 20 first, then tell me and I'll reseed.

## Fix

Each fix gets a test that fails before it and passes after (ExUnit and/or Playwright), and a line in the
COMPLETE doc's new "Local QA fixes" section (gap, cause, fix, test, commit).

### Must-fix

20. **The reseed fails (found by the lead).** `mix rockcut.synthetic.setup`'s cleanup stage hits
    `FOREIGN KEY constraint failed` deleting `batch_recipe_lines` for `[TEST-TEMP]` products:
    `brew_turn_checks.batch_recipe_line_id` (and `batch_recipe_salt_id`) are `ON DELETE RESTRICT`, and the
    cleanup doesn't remove the checks (or whatever else D66 added that points at those rows: readings,
    pitches, turn events, stock movements from checks) first. Make the cleanup remove a `[TEST-TEMP]`
    batch's D66 rows, and any check on a `[TEST-TEMP]` product's batch line, in the right order. Check every
    D66 table with a RESTRICT foreign key. Test: an ExUnit seed test with a `[TEST-TEMP]` batch that has
    checks, a reading, a pitch, and a stock movement; cleanup removes all of it. The DEV gate's reseed
    depends on this. **Tell me as soon as this one is committed** so I can reseed before you run specs.
1. **Gap 1: process aids plan 0.** The batch page's Recipe section shows planned 0 each / 0 mL for auto
   process aids while Need and the Brew Log count them. One calculation for all three screens.
4. **Gap 4: two-decimal °P doesn't round-trip.** What the person typed in °P (up to 2 decimals) must come
   back the same after save and reload. Store enough precision, or store the typed °P with its unit; your
   call, say which. If it needs a migration, commit it alone and stop for me.
5. **Gaps 5 and 15: accepted brew-day sugar counted as raising the target.** The sugar calculator's sugar
   makes up a shortfall; it doesn't change the target OG. The turn screen's pitch cells and weight, and the
   Brew Log's Target OG and pitch, must all use the target without it. Test: QA's repros (A turn 1; F with
   49 lb dextrose: Brew Log and screen agree, cells unchanged by accepting).
6. **Gap 6: a stale Change… overwrites.** Change… from a stale page must get the stale sentence and reload
   (spec line 270, scenario at line 491), like checks and readings. Test: QA's two-session repro.
9. **Gap 9: Add batch on the brewhouse device.** Don't offer Add batch (or any write the device can't do)
   on the device's Batches list. Test: device matrix.
12. **Gap 12: a finished turn's targets drift.** A finished turn's targets (OG, IBU, and the batch figures
    built from them) must come from what was actually checked (the lots and amounts recorded), not from
    today's lot order and stock. Test: finish a turn, empty its lot, and the turn's and the batch's figures
    don't change.

### Should-fix (fix in this cycle)

3. **Gap 3: Change… can't swap product or Use** (spec §4.2 says it can). Add them.
8. **Gap 8: no bittering-default prompt** after a brew-day hop lot change (spec §5.6 line 297, decision 20).
   Add it.
10. **Gap 10: History shows the UTC date** beside Denver time. Use the brewery's time zone for the date too;
    check every new D66 date display (History, Log, Brew Log, readings, pitches).
13. **Gap 13: Add yeast "A batch" with a blank strain** is refused, but the help text says blank means the
    strains pitched into the batch. Make blank work as the help text says.
16. **Gap 16: phone Back on "Make a draft recipe from this batch"** leaves the batch page. Close the dialog
    and stay, like the other dialogs.
17. **Gap 17: duplicate batch number** shows a raw field error. Give it a sentence.
19. **Gap 19: delete refused with the yeast sentence** when the cause is checked lines. Say what actually
    blocks it.
7. **Gap 7: Add line amount hint** shows "2 sacks, 12 lb, 8 oz" but the API refuses it. Make the hint and
    the parser agree (accept the format, or change the hint to one that works).

### Minor

11. **Gap 11 (6898 carry-in):** the taproom device typing a batch or turn URL should go Home, as
    `/brewery/production` does.
14. **Gap 14:** the batch Log names readings by internal keys ("strike_ph", "fill_6_grant_gravity") and
    "Changed a line (this turn)" has no line or values. Use the screen's labels and say what changed.
18. **Gap 18 (6303):** `ingredient_id does not exist` gets a sentence.

### Not a gap

- **Gap 2 (P-numbers renumber):** by design, D46 spec line 229 ("computed, never stored"). No change. Note
  it in the record.

### Also

- **The deferred LEAD 3 test:** a Playwright test for the Gantt batch dialog's "Replace this batch's own
  recipe?".
- Couple any new specs in `impact.ts`, and update COVERAGE for the new tests.

## Report

Per gap: cause, fix, test, commit. Mark anything you couldn't fix, and any `LEAD:` question, at the top. List
the specs I should include in the next full run.
