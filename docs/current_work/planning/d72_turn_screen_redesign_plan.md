# D72: Brew Turn Screen Redesign — Plan

2026-12-22 · lead. **Spec:** `specs/d72_turn_screen_redesign_spec.md` (approved by Matt 2026-12-22; L1–L16
approved as written). **Branch:** `d72-turn-screen`, from `develop` @ `27246e9`. The builder works in
`~/src/rockcut`. Never push, merge or check out; the lead lands each stop.

**Mocks** (read-only references for the builder; open in a browser, never copy their sample data into
seeds): desktop https://claude.ai/artifact/RgzenYwwuL2Z6okLNtXV4K (Brewing, Finished), phone
https://claude.ai/artifact/49X4SMxKb2K6otcrwcZ5Ur, tablet https://claude.ai/artifact/TYtshKAk283MQT8SiGuMHz
(header across the top; ignore its "Side rail" tweak).

## Where things are (as of `27246e9`)

- **Turn screen UI:** `rockcut-ui/src/pages/batches/TurnPage.tsx` (1,561 lines: `isDevice` ~100 from
  `user.kind`, the hold ~130–190, header ~743–860, `BitteringPrompt` ~562, the "Check off Brew day?"
  `ConfirmDialog` ~669–682 that navigates to the Gantt, `ChangeDialog` ~1390–1460 with `productChanged`),
  `TurnReadings.tsx` (485), `TurnPitch.tsx` (423). App default `refetchOnWindowFocus: false`
  (`lib/queryClient.ts:8`).
- **Turn data API:** `rockcut_api/lib/rockcut_api/production/brew_day.ex` (`turn_lines/2` ~186, `group/1`
  ~126 by use, `line_name/1` ~2037, event text and History), `batch_copy.ex` (`lines_for_turn/2` ~122,
  `change_line/4` ~679 with `check_previous!/3`, `make_draft/4` ~1158), `brew_turn_check.ex` (`checked_at`,
  `salt_timing`, `lock_version`, `client_id`), `brew_turn_reading.ex` (`key`, `value`, `at`, `unit`,
  `entered_at`), `turn_event.ex`, `turn_calc.ex` (`hop_ibus/4` ~455 uses the line's `minutes`; IBU totals
  ~303–331; `bittering_default`), `turn_pitches.ex` (`screen/3` ~90, `link/3` ~556),
  `turn_brew_log.ex`. Controller `rockcut_api_web/controllers/brew_day_controller.ex` (stale sentences
  ~861 "changed this line" and ~873 "checked this line at #{checked_at}", the 7101 bug).
- **Reading keys:** `recipes/brew_log.ex` ~330: `@time_keys` (`mash_in vorlauf lauter_start lauter_end boil
  flame_out hop_stand whirlpool whirl_rest knockout_start knockout_end pitch`), gravity, temp (`kettle_temp`
  is the Lauter "Ending kettle temp"), pH and volume keys. The printed sheet's pitch row ~315 uses
  `c.yeast.slurry_lb` (the recipe's nominal count: the 7093 bug, with the turn screen's target row).
- **Pitch weight:** `recipes/ledger.ex` `pitch_needed/2` ~221 (cells for the batch, ÷ count × density); the
  Pitch form already uses it with the brink's count.
- **Bittering draft:** `recipes.ex` `bittering_draft/3` ~405 (no once-only guard: 7094).
- **Batch page:** `pages/batches/BatchDetail.tsx`, `BatchPageSections.tsx`, `BatchRecipeSection.tsx`
  ("Show Brew Log" ~276, clipped at 1366 px), `BatchYeastSection.tsx`, `BatchFormDialog.tsx` (Edit Batch:
  7100's Back). Gantt batch dialog `pages/production/Gantt/BatchDialog.tsx` ~372–378 (the numbering
  sentence).
- **Brew-day step check-off:** `production/steps.ex` (numbering and `fermenting` on the `brew` behavior),
  the move/early-late prompts in `pages/production/Gantt/StepDialog.tsx` and `flows.tsx` (reuse for Check off
  now).
- **Users:** `accounts/user.ex` (`kind`, `color_mode`, `board_settings`); `me_controller.ex` (reads
  `color_mode`); devices' color mode via `device_controller.ex` ~38–43 (`:set_color_mode`). Device allowlist
  `authz/device.ex`.
- **Route suites that fail the build when a route is missing:** `authz_parity/`,
  `device_route_matrix_test.exs`, the `wrong_type_ids` sweep, `missing_parent_sweep_test.exs`, `param_ids.ex`.
- **Tests:** `rockcut-ui/tests/impact.ts`; D66's Playwright specs under `tests/production/d66-*`;
  `pnpm typecheck` only (not `pnpm tsc --noEmit`). Don't run repo-wide `mix format`.

## Shape

### Component split (spec §12)
`TurnPage.tsx` is too big to grow. Stop 1 splits it into a folder `pages/batches/turn/`:
- `TurnScreen.tsx` (data, refresh, layout pick), `TurnHeader.tsx` (three layouts), `TargetsTable.tsx`
  (wide and sideways forms), `Stage.tsx` (**shared**: caret, summary, chip, open state), `stages.ts` (which
  lines and readings go in which stage, the summaries, the Now / Done / Up next chips; pure, Vitest),
  `LineRow.tsx` (**shared**: row and card forms, ⋮ menu, lot link, Added at, Check), `TurnLog.tsx`,
  the existing dialogs moved unchanged (`ChangeDialog`, Correct, Add line, Finish, Start).
- Shared hooks in `src/hooks/`: `useLiveRefresh` (interval while visible, paused by an edit guard),
  `useTurnTimers` (pure `timers.ts` + a 1 s tick), `useAlarm` (tone, vibration, once-per-event ledger,
  wake lock). `useLayout` returns `phone | tablet | desktop` from the width only.
- No logic moves into components that D66's ExUnit or Playwright already cover without a test following it.

### Layout breakpoints (spec §4.1, L1)
`phone` < 600 px; `tablet` 600 px up to `DESKTOP_MIN`; `desktop` from `DESKTOP_MIN`. Stop 1 sets
`DESKTOP_MIN` from the prod tablets' Chrome width: the builder adds a one-line width readout behind
`?w=1` on any page (removed at Stop 5), and the lead asks Matt to read it on the Brewery device and a
Taproom tablet in landscape. Until then, 1300. **Measured 2026-12-22 (Matt): 800 × 1154; the tablets
run in portrait. `DESKTOP_MIN` stays 1300; the tablet layout targets 800 px with a two-row header (spec
decision 37).**

### Live refresh (spec §9, L11, L12)
- `refetchInterval: 12_000` on the turn query while `status === 'in_progress'` (or Edit on) and
  `document.visibilityState === 'visible'`.
- An **edit guard** (a counter: focused input, open dialog, Saving / Not saved line) pauses applying a
  refetch to the form's state; queued data applies when the guard drops. Inputs keep local state; the
  refetch updates only fields not being edited.
- **Also here:** the turn GET records the reader (user or device id, last seen) in an in-memory ETS table
  keyed by turn, swept after 60 s; the response lists the others. No migration.

### Added at and IBU (spec §5)
- Migration: `brew_turn_checks.added_at :utc_datetime` (fill from `checked_at`). Check and Correct accept
  `added_at`; validation per L4 in `BrewDay` with sentences.
- `TurnCalc.hop_ibus/4`: for a checked boil hop, minutes = (flame_out reading `at`, else boil `at` + boil
  minutes) − `added_at`, floored at 0; First Wort = boil start to flame out (or planned) × the factor;
  whirlpool / hop stand unchanged (L5). Unchecked: the recipe's minutes. Expose `minutes_actual` per hop for
  the line detail.

### Timers and alarm (spec §6)
- `timers.ts` (pure, Vitest with a fake clock): from the turn's time readings, the recipe steps' minutes
  (Brewery settings defaults), and the lines' due times → `{ step: {label, minutes, endsAt} | null, next:
  {label, at} | null, events: [{id, kind, at}] }`. Event ids are stable (`step:boil:end`,
  `line:<id>:due-60s`) for the once-per-event ledger.
- `useAlarm`: Web Audio oscillator tone (L14), unlocked on the first gesture; `navigator.vibrate` where
  present; the banner with Dismiss; the ledger in `sessionStorage` per turn (L7). Wake lock:
  `navigator.wakeLock.request('screen')` while mode is `alarm_wake`, the turn is in progress and the page is
  visible; re-request on `visibilitychange`; release on leave.
- Setting: migration `users.turn_alarm` (`off` default; set `alarm_wake` for `kind = device` in the
  migration and at device creation). `GET /api/me` returns it; `PATCH /api/me` accepts it (people); the
  device's own change through the `device_controller` pattern used for `color_mode` (a `:set_turn_alarm`
  action, no staff code; `Authz.Device` allows it). Parity rows for both.

### Planned pitch source (spec §7)
- Migration: `batches.planned_yeast_brink_id`, `planned_yeast_lot_id` (FKs, nullable; check at most one).
  `Batch` changeset; batch dialog / Edit Batch and the batch page Yeast section set it; the turn screen's
  Post Boil line changes it (device with a code). Routes through the existing batch update with
  `lock_version`; the turn-screen change is its own small endpoint so `Authz.Device` can allow only it.
- **One weight function** (7093): `Recipes.Ledger.pitch_for_planned/2` → `{:weight, lb, count_info} |
  {:units, n, product} | :count_needed | :selection_needed`, used by `TurnPitches.screen/3`, the turn
  targets (`TurnCalc`), the Brew Log row (`brew_log.ex` ~315 via `turn_brew_log.ex`), and the Pitch form's
  prefill. Removes the turn screen's and sheet's use of `c.yeast.slurry_lb`.

### Bittering answer (7094, spec decisions 25–26)
- Migration: `brew_turn_bittering_answers` (turn, batch line, answer `yes|no`, draft version id, by,
  device, at; unique on turn + line). Yes runs `bittering_draft/3` inside the same transaction and stores
  the version id; a second Yes returns the stored draft (no new draft). No stores `no`. `TurnCalc`'s
  `bittering_default` is suppressed when an answer exists. Both write a `turn_events` row (decision 26).

### Log sentences (7097, 7098, 7101, spec §8)
- One module `Production.TurnSentences` builds every turn event's sentence (check, change, correct,
  un-check, reading, pitch, bittering, Added at); History (`BrewDay`), the batch Log (`batch_log.ex`) and the
  turn screen's Turn log call it. Change events store the before/after of each field changed; the sentence
  names only those; a no-op change writes no event (decision 27).
- °P precision (L10): migration `brew_turn_readings.decimals :integer` (nil = as stored); the reading write
  records the digits typed after the point; sentences and the Brew Log format with it (7098).
- Stale sentence (7101): the controller's 409 for `stale_line` uses the line's newest `turn_events` row
  (any kind) and its `inserted_at`, through `TurnSentences.stale/2`.

### 7092 (hop swap keeps the old name)
- `BatchCopy.change_line/4`: when `ingredient_id` or `product_id` changes, set the line's `name` (and form,
  section key) from the new ingredient/product in the same changeset; Need and the batch page group by
  `ingredient_id` (check `planning/need.ex`, `batch_page.ex` for name-keyed grouping and switch it to ids).
- **Repair** (one-time, idempotent): `Release.repair_line_names/1` (`dry_run: true` default) lists and
  fixes batch copy lines whose `name` doesn't match their ingredient/product; run on DEV at the DEV gate,
  locally in Stop 0. Prod has no brew turns; the release plan runs the dry run only.

### Check off now and No brew record (spec §10)
- Extract the Gantt's brew-day check-off flow (early/late question, move prompt, Undo) from
  `StepDialog.tsx` / `flows.tsx` into a hook both call; the turn screen's dialog uses it. "Brew day not
  checked off" from the turn payload (`brew_day_step: {id, checked}` and whether the day's last turn is
  finished, L15).
- `BrewDay.start/…`: on a batch with the No brew record approval, clear its marks in the same transaction
  and write a History/Log event ("…, later brewed turn N").

## Stops

0. **Carry-ins** (spec §3): **7092 first** (line naming, id grouping, the repair + ExUnit for QA's repro),
   then `pitch_for_planned` without the planned-source data yet (planned source arrives in Stop 4; Stop 0
   lands the function, its tests and the sheet/turn callers on the brink chosen in the Pitch form, else
   "selection needed"), 7094 (answers table), 7095 (unscaled draft; `each` stays whole), 7096 (Link a
   source per L13), 7097/7098/7101 (`TurnSentences`, decimals), 7099 (no Recipe on device), 7100 (Back
   closes Edit Batch), the Gantt numbering sentence and "Show Brew Log" at 1366 px. Full local Playwright
   at the end (shared sentence and naming code).
1. **Shell:** the `turn/` split (no behavior change first, D66 Playwright green), then `useLayout` and the
   three headers, `TargetsTable` (wide, sideways), `Stage` and `stages.ts` (order, Kettle fill in Lauter,
   salts by timing L3, open rules, summaries, chips), the Turn log stage, "Ending kettle temp (°F)",
   `useLiveRefresh` with the edit guard, "also here". The `?w=1` width readout. Playwright at three sizes.
2. **Lines:** `LineRow` (row/card), ⋮ menu items by state, lot link, "+ Add addition" with the stage's use,
   changes before Start (Check disabled), device "Asks for a staff code"; `added_at` (migration, API,
   bounds) and IBU by actual minutes; Added at in Correct; the line detail text.
3. **Timers and alarm:** `timers.ts`, the two timer boxes in three layouts, over-time amber, `useAlarm`
   (tone, vibration, banner, ledger, tap-to-enable), the bell button and its three states,
   `users.turn_alarm` (migration, `/api/me`, device action, parity), wake lock, the ⋮ help line. Playwright
   with a fake clock (`page.clock`).
4. **Pitch and flow:** planned source (migration, batch page, Gantt dialog / Edit Batch, Post Boil change
   endpoint, device allowlist), `pitch_for_planned` on planned sources, §7.2 states everywhere, Pitch form
   prefill; Check off now (shared hook), the header/batch-page "Brew day not checked off" line; No brew
   record cleared at Start; the recipe editor's "Est. slurry lb" header and tooltip (decision 35); Link a
   source's "linked by" on the row and in History (decision 36, task 7113). Full local Playwright.
5. **Finished turn and Edit;** remove the `?w=1` readout; reseed (planned sources: one brink, one lot, one
   none; `added_at` on brewed turns); `[TEST-TEMP]` cleanup for the new tables; `impact.ts` couplings;
   COVERAGE.
6. **Gate:** full local gate → local QA (360 px; the tablet in portrait at 800 × 1154 and in landscape at
   1154 × 800; slow network on the brewhouse device; two people on one turn incl. refresh not overwriting
   typing; alarms with sound on and the wake lock on a real Android Chrome if available; every screen by
   tapping through; destructive steps by exact id on own `[TEST-TEMP]` rows) → DEV (claim in conv 80,
   scale up, reseed, the 7092 repair dry run then real run, `pnpm e2e --workers=2`, DEV QA, scale down).

Each stop ends with a report to the lead and gets its own brief; clear the builder between stops.
`--changed` between full runs.

## Risks

| Risk | Guard |
|---|---|
| The split breaks D66 behavior | Stop 1 splits first with no behavior change and runs D66's Playwright before any redesign |
| Refresh overwrites typing or a Not saved line | Edit guard; Playwright types during a forced refetch and asserts the text survives; ExUnit not needed |
| Timers drift or ring twice | Pure `timers.ts` with fake-clock Vitest; stable event ids; the ledger in `sessionStorage`; Playwright with `page.clock` |
| Browsers block sound | Tap-to-enable banner; Playwright checks the banner path; QA checks real sound on Android Chrome |
| Wake lock unsupported or released by the OS | Re-request on `visibilitychange`; tooltip says the screen may sleep; never blocks the alarm |
| 7092's repair touches the wrong rows | Dry run lists rows first; idempotent; only lines whose name ≠ their ingredient/product; ExUnit on a seeded mismatch |
| Added at breaks IBU on old turns | Fill from `checked_at`; ExUnit compares D66 IBUs before/after for turns with no correction |
| One pitch weight function misses a caller | Grep for `slurry_lb` in the turn and sheet paths; ExUnit asserts the Pitch form, turn targets and Brew Log agree for each §7.2 state |
| Device writes widen | Each new device write is its own route and `Authz.Device` entry; `device_route_matrix_test` rows |
| "Also here" leaks across turns or grows | ETS keyed by turn, 60 s sweep, ids only |
| A run crossing midnight | Don't start a full run between 23:00 and midnight Denver (after midnight is fine) |

## Release
D72 ships in the train with D66, D67 and D68 after D69 (spec decision 1). Its additions to the train's
release plan: the migrations above (prod has no brew turns, so `added_at` fill and the 7092 repair touch
nothing; run the repair's dry run and expect 0); devices get `turn_alarm = alarm_wake`; Matt's check on the
Brewery device: the turn screen opens in the tablet layout, the filled bell shows, and the screen stays on.
Rollback = the pre-release snapshot, then the previous images.
