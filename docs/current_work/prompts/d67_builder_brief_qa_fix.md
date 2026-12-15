# D67 builder brief: local QA fixes

2026-12-10 · lead → builder.

## Where things are

Stop 6 part 1 accepted (`0d754e8`, `8d590bc`). The gate's type-check line is now `pnpm typecheck`
(`3c9174f`). The independent local QA pass finished with **fail: 4 must-fix, 3 should-fix, 4 minor**. The
report is `~/src/rockcut-d67-qa/results/d67_qa_report.md` (read it in full; each gap has path, expected,
observed, and repro). Matt's decisions on it are **lead decisions 1, items 6 and 7**
(`prompts/d67_lead_decisions_1.md`, `7e3b890`).

Same "Where and how" rules as Stop 0. **Migrations:** commit alone, then stop for me (backup, migrate,
restart). **Playwright:** your own specs and `pnpm e2e --changed` only; no full suite (I run it after this);
no run after 23:00 Denver. **Checks use `pnpm typecheck`**, never `pnpm tsc --noEmit`.

The QA agent's `[TEST-TEMP]` rows are still in the local DB (listed in `~/src/rockcut-d67-qa/results/ids.md`).
Don't delete them by hand; the next reseed cleans what it can.

## Fix

Each fix gets a test that fails before it and passes after (ExUnit and/or Playwright), and a line in the
COMPLETE doc's new "Local QA fixes" section (gap, cause, fix, test, commit).

1. **Gap 5 (must-fix) and lead decisions item 7: the draw order.** Replace "most stock first within a lot"
   everywhere with one ordering function used by planned need, the `not_ready_to_use` flag, `allocate/4`
   (the real draw: Record movement's "Oldest first", and what D66 will call), and Record movement's
   default location:
   1. a line's **lot preference** first when that lot has stock (any location; it still gets the
      not-ready flag when its stock isn't available);
   2. then every piece (lot × location) in a location **available** for the type before any piece that
      isn't;
   3. within each group, **oldest lot** first (hops: the **use order**);
   4. within a lot, the **smallest share** first; ties go to the location listed first.

   Tests: QA's repro (Move fix of 2 lb On-site clears the flag); 50 Warehouse / 10 On-site with a 5 lb need
   is not flagged; an older lot all in the Warehouse is passed over for a newer On-site lot until that runs
   out; three locations (two available) with stock in all three draw the smaller available share first;
   hops follow the use order inside the available group; the flag and need agree; `allocate/4` and the
   default location follow the same order. Update the COMPLETE doc's "For Stop 4/5" notes and RUNNING if
   they describe the old rule.
2. **Gap 8 (must-fix): stale batch saves.** The batch PATCH needs a version check like recipe lines and
   products (`lock_version`, 409 with a sentence, the dialog refetches and shows the current values). Cover
   every batch write path that the batch dialog, Plan batch, Edit batch, the fix buttons, and Undo use;
   say which writes take the version and which (drags, D47 moves) deliberately don't. If this needs a
   migration, commit it alone and stop for me. Test: QA's two-session repro gets a 409 and loses nothing.
3. **Gap 3 (must-fix): a pencilled batch's Need preview.** The preview must show what the batch would draw
   if it were planned: run it in its place in the order (use day, brew day, P-number) against the stock
   the counted batches leave, with Short where it runs out. It still counts nowhere. Test: QA's repro
   (33 lb, 25 lb planned before, 9 lb pencilled: Short 1 lb, same as after "Schedule this batch"); the
   preview's "lines short" count matches.
4. **Gap 2 (must-fix): the older Batches list is empty.** `GET /api/batches` returns `[]` for everyone,
   so Brewery → Dashboard → Active / Completed and `/batches` show nothing, and Edit batch (6285) can't be
   reached by tapping. Find the cause first and say whether it's from D67 or older (check `develop` and
   `main` behavior: read the code at those refs with `git show`, don't check out). Fix it so the list shows
   the batches it's meant to (and the Dashboard counts agree). Test: the list and counts as owner and
   brewer1; Edit batch reached by tapping.
5. **Gap 1 (should-fix) and lead decisions item 6: brand change.** Keep applying the new brand's default
   recipe and turns at once; add an **Undo** snackbar for the brand change (it restores brand, recipe,
   turns, and day split together, D47 Undo) and a History line for the turns reset as well as the recipe
   change.
6. **Gap 10 (should-fix): a batch on a retired recipe.** The batch dialog shows the retired version with
   "(retired)" instead of a blank picker, with its turns arithmetic; the picker offers it as the current
   value but not for new choices. Retiring a recipe that batches use asks first and names them ("Used by
   P7, P8, X3: they keep this recipe until you change them"). Test both.
7. **Gap 9 (minor): slow network.** Save recipe in the batch dialog is disabled while saving (one PATCH
   on a double tap); History shows a loading state, not "No changes recorded yet", until it has loaded.
8. **Gap 4 (minor): Add to an order without a price.** Say why Save is disabled ("Enter a price for this
   line"). Then the reopened order showing an empty price field: find whether that's D61's (older) or
   D67's. If D67's, fix it. If older, don't fix it; give me the facts for a backlog task.
9. **Selector log:** `node scripts/selector-log.mjs --check` must pass. Mark the 12 unmarked D67 rows (stand-in
   or intentional), adding test ids to app code where a stand-in needs one.
10. **Accepted, not fixed (Matt, 2026-12-10):** gaps 6, 7, and 11. Record each in the COMPLETE doc's
    Deviations with one line why: gap 6, spec §11's "Locations list" row gives members view (the spec table
    is updated: change it in `specs/d67_planned_need_spec.md` and say so); gap 7, the device sees the
    locations on Ready to use; gap 11, L16 rounding by design.

## Checks

- Full `mix test` once; `mix compile --warnings-as-errors`; `pnpm typecheck`; lint (3 known errors only);
  vitest; `selector-log --check` clean.
- Touched and new specs green with `--repeat-each=2`; `pnpm e2e --changed --dry-run` output in the report.
- COMPLETE doc: the "Local QA fixes" section, Deviations lines, Runs rows.

## Report

Commits; per gap: cause, fix, test, and commit; gap 2's origin; gap 4's price-field origin; the batch
writes that take a version; ExUnit count; specs run with results; the dry-run selection. Then stop: I run the
full suite and a QA recheck.
