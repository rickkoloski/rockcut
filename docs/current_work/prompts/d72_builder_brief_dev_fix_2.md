# D72 builder brief: DEV QA fix 2 (Stop 7b)

2026-12-24 · lead → builder.

## Where things are

DEV QA ran on `3bc56e52` and failed: `stepwise_results/d72_dev_qa_report.md` (gaps 1–12). The brief it ran from is
`prompts/d72_dev_qa_brief.md`. Matt's decisions:

- **Gaps 1, 2 and 3: not gaps.**
  - Each hop line's "(plan …)" IBU, the reading targets and the sugar offer's target stay at the turn's plan at its
    expected lots, as you built in Stop 6f. A target is what the brewer aims for.
  - The Current turn row is the live estimate from what's been measured (readings, actual boil minutes). It isn't
    the Brew Log's Calc, and it doesn't have to match it.
  - No code change. Word the COMPLETE doc's calc rule so it says which figures follow Calc and which don't, in plain
    words. The DEV QA brief got this wrong (its item 9), so make the wording hard to misread.
- **Fix all the others: 4, 5, 6, 7, 8, 9, 10, 11 and 12.**

## Do

Read each gap in the report for the path, what was expected, what was seen, and how it was reproduced.

1. **Gap 4 (should-fix):** a turn that isn't started and has no saved Change shows no salt lines, and
   `GET …/turns/1` returns `salts: []` until Start. The recipe's salts should show as lines, as they do after a
   Change or Start.
2. **Gap 5 (should-fix):** the Brew Log's split gravity box is 44 px and "16.25 °P" needs 46 px, so the P is clipped
   and reads as "°F", on screen and in print. Make the widest real value fit (two-decimal °P, and the SG form) and
   keep the one Letter page.
3. **Gap 6 (minor):** Brew Log hop names print at 6 px and overflow their cell, which hides T90 / Leaf. Long names
   (about 25 characters and up) must keep the form readable: wrap or shorten the name, never the form. One Letter
   page still.
4. **Gap 7 (minor):** Link a source by the same person who pitched stores no `linked_by` / `linked_at` /
   `linked_device` and shows no "linked by …" line. A different person works. Record it either way.
5. **Gap 8 (minor):** a reload on the brewhouse tablet drops the held staff code, but the dialog says "Kept for this
   turn until Finish, Hand over, or 30 minutes without a change." Pick one and make them agree.
   - My recommendation: keep it across a reload in the same tab, within the same 30 minutes, if that can be done
     safely (sessionStorage, never localStorage, never the code in a log).
   - If it can't be done safely, change the dialog's words instead. Say which you did and why.
6. **Gap 9 (minor):** "1 pitchables". Singular for one, everywhere that text appears.
7. **Gap 10 (minor):** on a phone (360 px), a long brand name ellipsizes the turn title, so "#45 · Turn 1 of 1" is
   hidden. The batch number and turn must always show; shorten the brand part.
8. **Gap 11 (should-fix):** after the 30-minute hold (or a fresh load), a new code on the tablet records writes as
   the new person and the tablet's header says that person, but `turn.holder` stays the old one, so the other
   screens still show them. No "joined" line is logged. The code's person should become the holder (or join, by the
   D66 rules) the same way Hand over does, with the Turn log line, so every screen agrees.
9. **Gap 12 (should-fix):** the bittering prompt (carry-in 7094) never appeared. The agent tried two ways: a Bittering
   hop given a 15 % lot by a screen-only lot pick on E, and by a saved Change on D, then checked.
   - **Find the cause first.** It might be a condition the prompt needs that the agent didn't meet, or something
     different on DEV's data. One thing to check: Bittering was ticked on the batch's own recipe
     (`PATCH /api/batches/:id/recipe/lines/9274`), not on the recipe.
   - If the prompt is right and the path was wrong, say what the condition is, and make sure the spec and COVERAGE
     name it.
   - If it's a bug, fix it, with a test that fails before.

Same rules as Stops 6a–7a:
- a test per change that fails before it;
- a "Stop 7b" table in the COMPLETE doc (gap, cause or decision, change, test, commit) and COVERAGE rows;
- a migration committed alone, then stop for me to run it;
- your own specs only;
- `pnpm typecheck`, lint 0 errors;
- no repo-wide `mix format`;
- no Playwright run starting 23:00–midnight;
- never print trace step params or staff codes;
- test rows deleted only by exact id.

Leave `CLAUDE.md` alone. Local only: DEV gets a redeploy from me after you stop.

## Before you stop

- Run ExUnit, vitest, and the changed specs plus their `tests/impact.ts` couplings, twice.
- Reply with:
  - each gap's cause and fix (or the decision for 8 and 12);
  - the commits;
  - the test results;
  - anything you think needs Matt.
