# D66 builder brief: Stop 2 (turns and check-offs)

2026-12-15 · lead → builder.

## Read first

- **Spec (approved):** `docs/current_work/specs/d66_brew_day_spec.md`: §2 decisions 6–11, 14–17, **§5.1, §5.2,
  §5.3, §5.8, §6**, §11, §15 "Brewing a turn" and the who/when scenarios, §16, §17 L1, L4, L6, L7, L8, L15,
  L18. Skim the rest; **this brief covers Stop 2 only**.
- **Plan:** `docs/current_work/planning/d66_brew_day_plan.md`: "Shape" → "Turns and check-offs" and "Device
  and staff code holding", "Stops" (Stop 2), "Risks".
- **Record:** `docs/current_work/stepwise_results/d66_brew_day_COMPLETE.md`, especially your Stop 2 notes
  and the `# Stop 2:` markers in the code.

Stop after Stop 2 and report. Stop 3 comes as its own brief.

## Where and how

Same rules as Stop 0's brief ("Where and how" in `d66_builder_brief_stop0.md`). Two additions:
- **Task numbers in commit subjects:** use the task the commit is for, or just "D66". Stop 1's commits said
  4986, which is the log-time task (Stop 5). Don't rewrite them; get it right from here.
- **One `mix test` at a time** on the test DB (Stop 1's 74 "Database busy" failures).

**No full-suite Playwright runs**: run the specs you add or change. The lead runs the full suite after this
stop.

## Do

### A. Turns and check-offs (API)

1. **Migrations:** `brew_turn_checks` (turn, batch line or version line, amount, unit, by, device, at,
   `source_needed` amount, client id), `inventory_movements.brew_turn_check_id` (nullable), `turn_events`
   (turn, kind, payload, by, device, at), and the No brew record fields on the brew-day step (approved,
   by, at). List the migrations for the lead in the report.
2. **`Production.BrewDay`:** `start_turn/3`, `check/3`, `uncheck/2`, `correct/3`, `finish_turn/2`,
   `hand_over/3`, `no_record!/2`. Every write is one `BEGIN IMMEDIATE` transaction with the turn's
   `lock_version`.
   - **Start:** asks the turn's recipe and version (default: the previous turn's; turn 1: the batch's).
     Turn 1 assigns the batch number (`Batches.with_renumbering` + `next_batch_number`), sets **Brewing**,
     takes the brew date (default today, Denver) and **makes the copy** (L5). A recipe-less batch can start
     (L8).
   - **Check:** allocate through `Locations.draw_order/5`: hops from the variety's use order with spill to
     the next lot (weighted alpha, "Switched to lot … for … lb"); grain from the oldest lot or the
     brewer's lots; **later turns continue the lot** the previous turn ended on. Write `used` movements
     with batch, location, check id, who, and device. A shortfall is recorded as **Source needed**, and
     nothing is drawn for that part. Grain is entered as **sacks + loose lb** (pack size from the product).
   - **Idempotency:** each check carries a client id; a repeat for the same turn returns the first result
     (no second movement).
   - **First check-off fixes the turn's recipe** (Stop 1 marker).
   - **Un-check and correct:** delete the check's movements and rewrite them, refused by D64's
     `LotPitches` count rule with the sentence naming the count. Open to any Brewery member (L6). Every
     change goes in `turn_events` (old and new values, L18).
   - **Finish:** returns the unchecked brew-day lines and empty OG and knockout volume for the dialog; it
     doesn't block (L12). After a day's last turn the API says the brew-day step can be checked off.
   - **Hand over:** a new holder (§6.2).
3. **The brew-day step check-off** (`steps.ex`): when turn 1 set the number, don't assign one again
   (L15). With **no turn started**, refuse unless `no_brew_record: true` (422 `needs_no_record_approval`);
   store who and when, and show "No brew record" on the batch (L4).
4. **Planned need** (`need.ex` `counts/4`): a brew-day line for a turn stops counting once its check
   exists; a batch with No brew record counts no brew-day lines (L4). The dry hop and fermenter half of
   D67's L5 interim stays for D69.
5. **Make a draft** switches to used amounts where checked, defaulting to the last finished turn (Stop 1
   marker).
6. **Authz:** `{:brew_turn, _}` rows for start, check, un-check, correct, finish, hand over, and No brew
   record, per §11. `Authz.Device` allows them for a **Brewery-home device with a staff code**, never
   other devices. Parity rows, and the route suites (`authz_parity/`, `device_route_matrix_test.exs`,
   `wrong_type_ids`, `missing_parent_sweep_test.exs`, `param_ids.ex`).

### B. The turn screen (UI)

7. **`/batches/:id/turns/:n`** (lazy), from: the batch page's Turns list (**Brew**, or **Open** once
   started), and the brew-day step's menu on the Gantt, the Brewery board, and the brewhouse device
   (**Brew turn N** for each turn of that day; two-day brews use `day_one_turns`).
8. **Layout per §5.2,** in Brew Log order: one column on a phone, two in landscape on a tablet and wider.
   This stop builds the **header, Salts, Grist, Boil lines (First Wort, boil hops, kettle sugars, process
   aids, spices), flame-out lines, and whirlpool and hop stand lines**, each a check-off, plus Notes. The
   **reading sections** (§5.4) and the **targets bar** are Stop 3, so leave their slots in place with a
   simple placeholder. Dry hop and fermenter lines show greyed under "Later (D69)".
9. **Check-off line:** planned amount and lot filled in and editable, split across lots, then the check
   shows "✓ 2.0 lb · H-12 · 14:32 · Ana". **Per-line save state:** Saving, Saved, or Not saved with
   Retry. `useBlocker` on leave when anything is Not saved, and phone Back via `useBackCloses`. A stale
   write is refused with a sentence and the line reloads.
10. **Change** on a line: a small dialog (amount, lot, product, Use and minutes) with **This turn / All
    remaining turns**, over `change_line`'s `:turn` and `:remaining` scopes.
11. **Start turn dialog** (recipe and version pick; on turn 1, the brew date and the batch number it will
    get), **Finish turn dialog** (the missing lines and readings; Finish anyway), then **"Check off Brew
    day?"** after the day's last turn. **No brew record** question on the step's check-off with no turn
    started.
12. **Holding on the brewhouse device** (§6.2): **Start** or **Join** asks for a staff code; "Brewing:
    Ana" in the header; the code is kept **in memory only** for this screen and sent with each write until
    Finish, Hand over, or **30 minutes idle** (`acting.ts` gets an `idleMs` per session). A check by
    someone else: **"Not Ana? Enter your code"** on that action only (a one-shot session). Signed-in
    people on a phone or desktop act as themselves.
13. **Corrections and History:** a finished turn opens with **Edit** until the batch is packaged; History
    lists every change with who, when, and which device.

### C. Tests

14. **ExUnit:** each `BrewDay` function, the draw order and spill, continuing the lot, Source needed, the
    idempotent check, un-check refused by a later count, a forced rollback mid-check leaving no movement
    (plan Risks), numbering at turn 1 and not again at the step, `needs_no_record_approval`, Need after a
    check and after No brew record, the device allowed only with a code on a Brewery-home device, and the
    drift guard (the turn screen's lines = `lines_for_turn/2`).
15. **Playwright:** `tests/regression/production/d66-*.spec.ts` for §15 "Brewing a turn" and the
    who/when scenarios: desktop, a 360 px phone, and the brewhouse device with a code, hand-over, a short
    test idle for the 30-minute expiry, and a throttled double tap that writes one movement. Per-worker
    `[TEST-TEMP]` products, lots, and batches, so the specs copy at 4 workers. Delete what you make by exact
    id. Update `impact.ts`.

### D. Record

16. Stop 2 in the COMPLETE record: what changed, Runs rows, the Bundle row, and the schedule read's query
    count after the check-offs join planned need.

## Checks

- `mix test` for touched files, then the full `mix test` once, alone (Stop 1 ended at 3,598).
- `mix compile --warnings-as-errors`; `pnpm typecheck`, `pnpm exec vite build`, `pnpm lint` (2 known
  errors), `vitest`.
- Your new or changed Playwright specs: twice, green, at `--workers=4` where their project copies.

## Report

Commits; counts; the migrations to run; the query count; the bundle row; per item one line; anything Stop 3
should know. Questions for me as `LEAD:`. Keep it short.
