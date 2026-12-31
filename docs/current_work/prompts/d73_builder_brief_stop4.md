# D73 builder brief: Stop 4 (ABV screens)

2026-12-31 · lead → builder.

## Read first

- **Spec:** `specs/d73_turn_times_listed_abv_spec.md` **§5**, the last line of §4.4, §7, §11 "ABV", and §12 L6–L8.
- **Mocks** (local only): `reference/d73_mock/shots/`: `Abv.png`, `AbvDialogs.png`, `Settings.png`. They set the layout and
  the words. The spec wins where they differ. Never copy their sample data into seeds.
- **Record:** the Stop 3 section of `stepwise_results/d73_turn_times_listed_abv_COMPLETE.md` (the payload, and "Reads wrongly
  on today's screens"). Fill in Stop 4, the Runs rows, and a "Narrow runs" row.

Do Stop 4 only, then stop and report. The working rules are Stop 0's ("Where and how"). No migration is expected.

**Stop 3 passed review.**

## Do

### 1. Two small API changes first (own commit)

- **The gap you reported:** leave Set FG alone. The listed ABV write also sends the actual the dialog showed (`actual`, or null
  for none). If the batch's actual is different now, refuse with 409: "The actual ABV is 5.6% now. Check the listed ABV
  again." This covers an FG change, whatever the version says. A request that leaves `actual` out works as now. A repeat that
  changes nothing still passes.
- **One actual on every screen:** `Abv.shown/2` uses the latest reading's only when there is no actual at all. An old typed ABV
  then shows the same in the Targets and Summary as in the list and the ABV box.

### 2. The ABV box (Fermentation screen)

In its own files, not in `ReadingsStage.tsx`. Beside the FG box on the desktop, below it on the tablet and phone.

- "ABV" with "Target 5.0%" beside it: 13 px, bold, `warning.dark`, and a readable warning shade in dark mode (at least 4.5:1).
  No target: leave it out.
- **Actual:** the number, a Recorded or Calculated pill, and the eOG and FG under a calculated one, or "Calculated: 7.4%" under
  a recorded one. The note with who and when. No actual: "Not known yet".
- **Listed:** the number and where it came from: "The brand target", "Suggested: 0.3 below the actual" (or above), "Saved at
  packaging", or "Overridden by Jake Brewer, 1/12" with its note. No number: the API's `text`.
- **The strip:** `flag` in the warning color. `accepted` in the calm color, naming who: "Listed is 0.5 from the actual. Jake
  Brewer chose this." Otherwise nothing.
- Packaged: "Packaged 1/12. Listed stays 5.0% unless a brewer changes it."
- **Record actual…**, **Change listed…**, and **History** (both histories, newest first). `can` decides the two buttons, so they
  work after packaging while the rest stays read-only. A split's parent shows the actual, no listed number, and "Set it on
  each part".
- The strip's words and the flags come from the API. The browser never works out a flag.

### 3. The two dialogs

- Titles with the target beside them. The words are the mock's.
- **Record actual:** the field starts with the recorded number, else empty. "Use the calculated ABV instead" shows only when a
  number is recorded; with nothing calculated, it reads "Clear the recorded ABV".
- **Change listed:** starts with the current listed number. The warning shows as the person types, on whole tenths, from the
  dialog's own actual and tolerance (exactly the tolerance: no warning). The button says what it saves: "List at 5.0%". "Use the
  suggested 5.2%" shows when it would change something. No actual: say so, and saving a number still works.
- Each limit is checked before sending, with the API's words. Decimals use "." only.
- `DialogSave` (Saving…, Not saved, Retry), the staff code on the device, Enter submits, the phone's Back closes, and 48 px on
  the tablet. A live refresh never changes an open dialog. On a 409: show the sentence, load the new numbers beside the field,
  and keep what was typed; the next Save uses them.

### 4. Everywhere else

- **Targets, This batch ABV:** the note follows `abv_source`: "recorded", "on latest" only for `latest`, and none for
  calculated. "now 6.4%" shows only beside a calculated number. The closed Targets line follows the same rule.
- **Batch page Summary:** "Actual ABV" (Calculated, Recorded, or on latest) and "Listed ABV" with the flag's words, the accepted
  words, or `text`. "ABV now" stays with the FG and never compares itself with a recorded number.
- **The FG box and the batch page's Fermentation section** say "calculated 7.4% ABV" when an ABV is recorded, and read as they
  do now otherwise.
- **Batches list:** the ABV column is "Actual ABV" and "Listed ABV" follows it. Both are searchable. A listed cell with a flag
  has an icon with the words on hover and for a screen reader. "Not set" shows only on packaged batches; otherwise the cell is
  blank. Check the widths at 1440, 800, and 360.
- **Settings:** an **ABV** group with "Listed ABV tolerance", 0.3 % ABV, and the spec's help text in the dialog.
- After either save, the Fermentation screen, the batch page, and the Batches list all show the new number without a reload.
  After a tolerance or brand target change, they show it the next time they load.

### 5. A finished turn that was entered later

The turn header says "Brewed Tue 12/29 · entered Thu 12/31" in place of "Brewed 14:02–14:20" (Matt, 2026-12-31). Other finished
turns don't change. It must fit at 360 and 800. Check any other place that prints those two times.

### 6. Check while you're there

In the turn screen's readings at 360 px, a browser with a 12-hour clock showed a time field cut off ("11:50 P"). Compare
with `develop`. If D73 caused it, fix it. If it's older and the fix is only a width, fix it too. Otherwise report it.

### Not in this stop

Split-part removals, seeds, the recipe editor, the Dashboard, or Set FG's behavior.

## Tests

- **ExUnit:** the `actual` check (changed, the same, null, left out, a retry) and `shown/2`.
- **Vitest:** every sentence and source; the dialog's warning at, under, and over the tolerance; the list cells; the notes in
  §4; the header text.
- **Playwright,** `production/d73-abv.spec.ts`: §11 "ABV" at 1440 × 900, 800 × 1154 (the brewhouse device with a staff code),
  and 360 × 780 (nothing wider than the screen). Include dark mode, `bartender1` refused, two people on one listed ABV, a
  parent and its parts after a Split, and packaging then un-checking. The tolerance is shared by every test: put the test that
  changes it in the solo project, restore it, and add it to `SHARED_STATE`. Add `impact.ts` and COVERAGE rows.
- Screenshots of the box (each state in the mock), both dialogs, the Summary, the list, and the settings group, at the sizes
  that apply. Say where they are.

## Checks

- The full `mix test` with its seed; `pnpm typecheck`; `pnpm lint` (0 errors); `vitest`; `pnpm e2e --dry-run` exits 0.
- Named files first: the new spec, `d73-entered-later`, `d73-turn-times`, the `d69-*` screen specs, `d66-batch-page`,
  `d66-batches-list`, and `d63-stop-3`.
- **Then the full run,** once, from a clean tree: `pnpm e2e --changed` with no range. It picks the full suite because of Stop
  3's `authz.ex` and `router.ex`. It's the narrow-runs trial's midway run, so write its row under "Narrow runs" with any misses.
  Use `caffeinate -dims`, and don't start it between 23:00 and midnight. If the day has changed since the last load, run
  `mix rockcut.synthetic.setup` first.
- **A failure:** rerun it alone once, look for the cause, and report both. `d69-batch-page.spec.ts:442` failed once in Stop 2's
  full run with no cause found. If it fails again, it's a real bug: find the cause.

## Report

Commits; screenshots; existing tests you changed, and why; anything that differs from the mocks; what you found in §6; checks
and runs; and anything you couldn't settle. Mark questions with `LEAD:`. Keep it short.
