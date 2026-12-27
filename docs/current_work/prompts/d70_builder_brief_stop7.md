# D70 builder brief: Stop 7 (the selector log and the lint rules)

2026-12-03 · lead → builder.

## Read first

- **Spec:** `docs/current_work/specs/d70_qa_gate_phase1_spec.md` decision 3 and its exception, §3.7,
  §3.8, and §4 G8.
- **Plan:** `docs/current_work/planning/d70_qa_gate_phase1_plan.md`, **"Stop 7"**.
- **The settled rules** (Rick and Matt, conv 80):
  - role and label selectors are fine;
  - so are drags measured from an element found by `data-testid`;
  - the log covers stand-in CSS, text, and `.nth()`/`.first()`/`.last()` selectors;
  - the rest of the log is fixed later: flaky tests first, any spec a deliverable touches in that
    change, and a sweep after D66 for what's left.

## Where and how

The same rules as before:
- Branch `d70-qa-gate`. Small commits, with paths staged by name, ending with
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. No push, merge, rebase, or stash.
- Never print a synthetic token.
- Don't edit anything outside the repo. No disk-wide `find`.
- Long commands go in a scratchpad script.

**Changes allowed:**
- `rockcut-ui/tests/SELECTOR_LOG.md`, a script in `rockcut-ui/scripts/`, `eslint.config.js`,
  `package.json`, and the lock file.
- **No product code, and no spec changes,** except: a selector that's flaky enough to have held up a
  deliverable (a `KNOWN_FLAKES` entry whose cause is the selector) may be fixed, logged in the Runs
  table, and nothing wider. Ask me first if you think one qualifies.

**New dependency:** `eslint-plugin-playwright` as a dev dependency, with `pnpm add -D`. Check its current
README for the flat-config export and the rule names. Don't guess them.

**Tests:** none needed, apart from lint and a quick `--list`. No Playwright runs unless you change a spec.

## Do

1. **The log script** (`rockcut-ui/scripts/selector-log.mjs`, or similar): it lists, under `tests/`:
   - every `locator('…')` (and `page.locator`, `frameLocator`, and so on) with a CSS or text selector;
   - every `.nth()`, `.first()`, and `.last()`;
   - every `getByText` used where a role or test id would fit is **optional**; say what you chose.

   Give each item its file:line, the selector, and its project.
2. **Keep the classification across refreshes** (Matt's principle: record it once). The script rewrites
   the counts and the list from the code, but **keeps each line's mark and notes** by a stable key, for
   example file + selector text + an occurrence index, not the line number alone.
   - A line that's gone from the code is struck or dropped, and the refresh says which.
   - A new line comes in unmarked, and the refresh lists the unmarked ones.
3. **`SELECTOR_LOG.md`:**
   - **at the top:** counts by kind and by project, and how many are stand-ins, intentional, or
     unmarked;
   - **then one row per item:** file:line, the selector, the `data-testid` it needs and the component
     that would carry it, and the mark, **stand-in** or **intentional, because…** (for example "the
     newest snackbar" or "the n-th day column, by design").
4. **Read and mark every item.** The plan estimates about 600. This is the biggest manual job in D70,
   so take it in batches by project, and commit as you go.
   - Find the component by searching `src/` for the text or class.
   - Never mark an item without reading it.
   - If it's unclear, mark it stand-in and add a note.
5. **Lint:** add the plugin for `tests/**` only:
   - the fixed-wait rule as **error** (Stop 4 left 0 hits);
   - the nth-method and raw-locator rules as **warn**.

   Record the starting warning counts in the COMPLETE doc. `pnpm lint` must show only the 3 known
   errors, plus the new warnings. If the plugin's other recommended rules would add errors, don't turn
   them on. List them in a note for later.
6. **RUNNING.md:** how the log is used (flaky first, touched specs fixed in the same change, a sweep
   after D66), how to refresh it, and that every later fix strikes its line (or the refresh drops it).
7. **The COMPLETE doc:** the counts, and the 3 `react-hooks` errors written up as a **D66 carry-in**
   (spec A1): `BatchFormDialog.tsx:45`, `BatchLogEntryDialog.tsx:32`, and `BrewTurnDialog.tsx:28`.

## Checks

- **G8:** a scratch test (never committed) with `waitForTimeout` fails `pnpm lint` with an error. With
  `.nth()` or a raw `locator()`, it warns. Delete it afterwards.
- **Refresh:** run the script twice; the second run changes nothing. Then move a line in one spec (a
  temporary edit) and show its mark survives the refresh. Revert.
- **Unmarked:** after your pass, the refresh reports 0 unmarked.
- Both typechecks are clean, the `impact.ts` self-checks pass, and `--list` gives 1,169.

## Reply with

- Your commits.
- The counts, by kind, by project, and by mark.
- The top 5 components by number of stand-ins, which is where test ids would pay off most.
- The rule names as you found them.
- The G8 and refresh evidence.
- `LEAD:` notes.

Then stop.
