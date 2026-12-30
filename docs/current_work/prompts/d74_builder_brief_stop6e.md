# D74 builder brief: Stop 6e (recipe line name box keeps what was typed)

2026-12-30 · lead → builder. Same rules as `prompts/d74_builder_brief_stop6.md` ("Read first"). Local only.

## Why

Your Stop 6c `LEAD:` on `recipes/stop7.spec.ts:276` (DEV gate 2 flake): until the ingredient catalog loads, a
recipe line's option has a placeholder key (`x<line id>`, `sectionColumns.tsx`). When `/api/ingredient_products`
arrives while someone is typing, the key changes, MUI resets the input, and `PickerCell` drops the typed text
(the snapshot read "[SEED] Sample 2-Rowstal").

**Matt (2026-12-30): fix the app.** Anyone typing into a line before the catalog arrives can lose their text.

## Do

1. **App:** while a line's name box is focused and being typed in, the catalog arriving (or the option's key
   changing for any reason other than a pick) must not reset the input or the typed text. The pull-down then
   shows the matches from the loaded catalog for what is typed. Nothing is sent until a pick, as now. Esc still
   puts the line's name back (S7c gap 26). Check every picker that uses the same placeholder-key pattern
   (grist, hops, and the other sections, and anywhere else `PickerCell` is used) and fix them the same way.
2. **Tests:**
   - vitest for the cell if it can be tested there (key change while focused keeps the text).
   - A Playwright test in the recipes specs: hold `/api/ingredient_products` back with `page.route` (release it
     after the typing, and unroute at the end, `ignoreErrors`), type into a grist line's name, release, and the
     box still reads what was typed and shows matching options; then Esc restores the name.
   - `stop7.spec.ts:276` unchanged (it should now pass without a wait). If it needs a change, say why.
3. If the right fix changes how the editor behaves beyond keeping the typed text, stop and ask with `LEAD:`.

## Checks

- `pnpm typecheck`, `pnpm lint` (0 errors), `vitest`, **`pnpm e2e --dry-run` exits 0** (move any `impact.ts`
  lines that shift).
- The new test and `stop7.spec.ts:276` at `--repeat-each=20 --workers=4`.
- This is an app change: `pnpm e2e --changed` locally (reseed first, as in the handoff), in its own tab
  (`tee -i`, `pwwatch.sh` split). Report its result; stop and report before fixing anything it turns up that
  isn't from this change.

## Record and report

COMPLETE doc, Stop 6 section: a **Stop 6e** line (cause, fix, tests, runs). Report the commits and runs. `LEAD:`
for questions. Keep it short.
