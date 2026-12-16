# D66 builder brief: Stop 5 (batch page and Brew Log)

2026-12-16 · lead → builder.

## Read first

- **Spec (approved):** `docs/current_work/specs/d66_brew_day_spec.md`: §2 decisions 2, 13, 25, 26, 27
  (6712); **§9, §10**; §3 item 9 (4986, and the 4084 lint that goes with the old dialogs); §4.2; §11; §15
  "Batch page and Brew Log"; §16 ("Old dialogs"); §17 L2, L13, L14.
- **Plan:** `docs/current_work/planning/d66_brew_day_plan.md`: "Shape" → "Turn screen, batch page, Brew
  Log", "Stops" (Stop 5).
- **Record:** `docs/current_work/stepwise_results/d66_brew_day_COMPLETE.md`: every "Notes for Stop 5", Stop
  1's lead answer 4 (the batch editor's read-only parts) and Stop 4's section.

Stop after Stop 5 and report. Stop 6 (COVERAGE and the gate) comes as its own brief.

## Where and how

Same rules as Stop 0's brief ("Where and how" in `d66_builder_brief_stop0.md`), plus: a commit's task
number is the task it is for, or just "D66"; **one `mix test` at a time**; never paste recipe data from
`reference/` into code, tests, commits or the record. Migrations: stop and ask the lead (`LEAD:`) before
your specs need them; don't run them on the dev DB yourself.

**No full-suite Playwright runs.** Run the specs you add, change or replace, and once, the specs `impact.ts`
couples to each UI file you touch. This stop rebuilds `BatchDetail.tsx`, which most production and batch
specs open: run every project that reads it, and say which. **The lead runs the full suite after this
stop** (the plan's run after Stops 0, 2 and 5).

## Do

### A. The batch page (§9, decision 25)

1. **`BatchDetail.tsx` rebuilt as sections**, each its own component: **Summary** (number, brand, status,
   tanks, brew dates, recipe or "Own recipe", turns, the blended OG and volume from `Recipes.Ledger` (L13),
   IBU, flags: Source needed, Yeast source needed, No brew record), **Recipe** (planned against used per
   line, turn by turn on expand; skipped and added lines marked; Edit and Make a draft recipe, §4.2, L14),
   **Turns** (a row per turn: status, date, brewer, OG, volume, IBU → Brew / Open; **Show Brew Log** per
   turn), **Yeast** (D64's section with Stop 4's pitches by turn), **Log** (item 3), **Need** (D67's Need
   for the batch). Batch OG / FG use Stop 3's `GravityField`.
2. **One read** for the page if it can be done without a per-turn query; measure the page's query count
   before and after and report both.
3. **Log timeline** (decision 26): `batch_log_entries` kept as the batch's log, with the turns'
   `turn_events` (brew-day events, corrections, hand-overs, pitches) merged in time order; **Add note** (the
   device with a staff code, §11). **4986:** log times are entered and shown as Denver wall-clock and
   stored correctly (the bug saved them as UTC); fix the existing rows' reading if they were stored wrong,
   or say why not (prod has 0 log entries).
4. **The batch recipe editor's read-only parts** (Stop 1, lead answer 4): make the batch copy's **mash
   steps** editable there (`batch_recipe_steps`), as any copy line is. If the version's values (targets,
   yield) aren't part of the copy, keep them read only and say so in the report.
5. 360 px: no sideways page scroll (6897 rules); phone Back closes every dialog on the page.

### B. The Brew Log (§10, 6712)

6. **6712.1, one read:** `GET /api/brew_log?version_id=…` or `?batch_id=…&turn=…` returns the sheet,
   the version or batch copy, the turn and the settings together; the Brew Log page makes one request.
7. **From a batch turn** the same one-page sheet (D68 Layout B) with the recorded values in the blanks:
   lots and alpha, used lb, actual IBU per hop line and total, times, readings, kettle fill readings,
   flame-out gravity and pH, knockout volume, the pitch (strain, brink or lot, lb). Unrecorded blanks stay
   blank; before brewing it prints the blank sheet as D68 does. One Letter page; `lib/brewLogFit` still
   decides two pages when it can't fit.
8. **6712.2:** Recipe **Scale** saves its scaled lines in one write (`POST /api/recipe_versions/:id/scale`).

### C. Old dialogs and routes out (§16)

9. Remove **`BrewTurnDialog.tsx`** and **`BatchLogEntryDialog.tsx`**, the old `resources "/brew_turns"`
   routes and whatever only they used; the brew-turn writes are the turn screen's. Drop the old
   `brew_turns` columns nothing reads any more (`actual_og`, `actual_volume`, `actual_efficiency`,
   `knockout_volume_bbl`, and any others), in a migration; prod has 0 brew turns. Keep the
   `batch_log_entries` routes the log timeline needs. Their old specs are **replaced** by specs for the new
   page, never left skipped.
10. **`pnpm lint`: 0 errors.** The last 2 (`BatchLogEntryDialog.tsx:32`, `BrewTurnDialog.tsx:28`) go with
    the dialogs. Task 4084 closes on that.
11. Every route suite updated for removed and added routes (`authz_parity/`, `device_route_matrix_test.exs`,
    `wrong_type_ids`, `missing_parent_sweep_test.exs`, `param_ids.ex`), with parity rows for the page's
    reads and Add note.

### D. Tests

12. **ExUnit:** the page read (and its query count flat with turns), the log timeline's order and Denver
    times (4986), Add note on the device with a code only, the Brew Log read from a version and from a turn
    (recorded values in place, blanks blank), Scale in one write, the drift guard (the Brew Log, Need and
    the turn screen list the same lines for a turn), the removed routes gone.
13. **vitest:** whatever the page and the sheet's fill logic compute on the client.
14. **Playwright:** §15 "Batch page and Brew Log" (summary, Recipe planned against used, Turns, Yeast,
    Log, Need; Show Brew Log for turn 1 with the recorded lots, lb, IBU per hop and total, readings and
    pitch; print preview one page), Add note on the device, 4986's time, 360 px. Replace the old dialogs'
    specs. Per-worker `[TEST-TEMP]` rows, cleaned up by exact id. Update `impact.ts`.

### E. Record

15. Stop 5 in the COMPLETE record: what changed, Runs rows, the Bundle row (the page is rebuilt; say the
    main chunk and precache sizes against the 3 MiB limit), the schedule read, NeedInput and batch page
    query counts, and notes for Stop 6 (what QA should tap through).

## Checks

- `mix test` for touched files, then the full `mix test` once, alone (Stop 4: 3,732).
- `mix compile --warnings-as-errors`; `pnpm typecheck` (never `pnpm tsc --noEmit`), `pnpm exec vite build`,
  **`pnpm lint` with 0 errors**, `vitest`.
- Your new, changed and replacing Playwright specs: twice, green, at `--workers=4` where their project
  copies; the coupled projects once.

## Report

Commits; counts; the migrations to run; the query counts; the bundle row; per item one line; anything Stop 6
and QA should know. Questions for me as `LEAD:`. Keep it short.
