# D73 builder brief: Stop 7b (fixes from local QA and the gate)

2027-01-01 · lead → builder.

Matt asked for **all ten** QA gaps to be fixed (2–11; there is no gap 1), plus the gate's two test faults and the stale selector log.
Do this stop only, then stop and report. This is the last code before the recheck, so keep each fix small and leave nearby code alone.

## Read first

- **Gaps:** `stepwise_results/d73_local_qa_report.md` (steps and what was seen). Screenshots: `~/src/rockcut-d73-qa/results/` (read only; don't open `auth/` or `staff_codes.json`).
- **Spec:** `specs/d73_turn_times_listed_abv_spec.md` §4, §5, and §11.
- **Record:** the Stop 7 section of `stepwise_results/d73_turn_times_listed_abv_COMPLETE.md` has the lead's code check of six gaps and the gate's failures. Add a Stop 7b section and Runs rows.
- **Working rules:** "Where and how" in `prompts/d73_builder_brief_stop0.md`. Same branch, local only, no push.

The causes below marked "lead" come from reading the code, not from repeating the gap. Confirm each with a failing test first. If a cause is wrong, fix the real one and say so.

## Fix

| Gap | Required behavior | Where to look |
|---|---|---|
| **2** | Retyping a saved time keeps the day a person picked, including after a reload or on another device. **Matt's decision: keep the picked day.** | `turn/useDayPick.ts` (lead). The API doesn't store that a day was picked. Proposed, with no migration: treat the saved day as picked when it differs from the guess for the saved time. A saved day that matches its guess is still guessed again, so 23:50 retyped as 00:10 moves to the next day. Pressing another day still wins. |
| **4** | Correct, on a line with a saved Added at: an emptied box doesn't save. The dialog stays open, nothing in it is sent, and the field says: **"Added at can't be cleared. Enter a time, or un-check the line and check it again."** **Matt's decision.** A line with no saved time can still be corrected with the box empty. | `turn/CorrectDialog.tsx`, `turn/addedAt.ts` (lead) |
| **7** | When a save is refused because someone else changed the same thing, the reason shows **at the row**, for time rows, other readings, check-offs, and corrections. What the person typed stays visible in the message, so they can enter it again. Don't show it at the top as well. | `turn/TurnScreen.tsx`, about 345 (lead). A stale On schedule already shows its message in the row: use that pattern. |
| **8** | A refused or failed Remove (and its Undo) gives its reason at the line or in the dialog, and shows that it's saving. | `fermentation/FermentationScreen.tsx`, about 702 (lead) |
| **10** | While a dialog saves, Escape, a tap outside, Cancel, and Back don't close it. On failure it stays open with the reason and what was typed. A request that never answers must still end in an error, so nobody is trapped. Cover the two ABV dialogs, Check off, Correct, and Remove. Leaving the page during the save warns, as time rows do. | `fermentation/AbvDialogs.tsx` `Shell`, `turn/CheckOffDialog.tsx`, `turn/CorrectDialog.tsx`, `usePhoneBackCloses` (lead) |
| **6** | Opening Fermentation or the batch page through the app fetches the current listed ABV and tolerance, instead of trusting a copy up to 30 s old. | Probably `staleTime: 30_000` in `lib/queryClient.ts` (not traced). Fix it on the queries concerned; **don't change the app-wide default**. |
| **3** | On schedule pressed again, when the reading already holds that time and is marked on schedule, writes nothing and logs nothing. If the same time had been typed by hand, the press still marks it on schedule and logs it. | `production/brew_day.ex`, about 1589. Fix it in the API. A replayed `client_id` and a stale `lock_version` must answer as they do now. |
| **5** | A long ABV note is shortened in the box, with a way to read all of it. The buttons stay in reach at 360 px. | The ABV box |
| **9** | Offline, a time row says "Not saved" once, with one Retry. | The reading row's save status |
| **11** | Undo start isn't offered when the turn has readings, as it already isn't when a line or salt is checked. The API's refusal stays. Match the API's rule exactly, so a cleared reading doesn't hide it. | `turn/TurnScreen.tsx:923` (lead) |

## Test faults from the gate

- `tests/regression/production/d72-shell.spec.ts:529` and `:561`: the boil time is worked out as "70 (or 20) minutes ago", which lands on the day before when the run is just after midnight. Make both work at any hour. Check the other `d72-*` and `d73-*` specs for the same pattern and fix what you find.
- `tests/regression/production/gantt-outages.spec.ts:9`: window height 1400 → 1800, as `3bdc6b3d` did for three others.
- `tests/SELECTOR_LOG.md` is stale: run `node scripts/selector-log.mjs`, and give reasons for the 9 selectors in `d73-abv-tolerance` and `d73-abv`. Do this last, after your new tests.

Change tests only for these faults or because a fix above changes what they check. List each one with its reason. Never loosen a check to get a pass.

## Tests to add

One or more per gap, each **seen failing before its fix**. Two people for 7 and 8; slow, failed, and never-answered requests for 10; a reload for 2; 360 px for 5, 7, and 8; the tablet for 7. Gap 3 in ExUnit.

## Checks

1. `pnpm typecheck`, `pnpm lint` (0 errors), `vitest`, `pnpm build`, the selector log check, and `pnpm e2e --dry-run` (exit 0).
2. The full `mix test` with its seed, run alone.
3. Playwright, named files with `--no-deps`: every `d73-*`, `d72-*`, `d66-*`, and `d69-*` spec, `gantt-outages`, and any other spec that uses a file you changed.
4. **Don't run `pnpm e2e --changed` or the full suite.** The lead runs that next.

If a run needs the sample data reloaded or the API restarted, ask with `LEAD:`. A failure gets one rerun alone, and then its cause, not more reruns.

## Report

Commits; for each gap, the cause you confirmed and what changed; tests added and existing tests changed, with why; checks and runs; anything you couldn't settle or chose yourself. Mark questions with `LEAD:`. Keep it short.
