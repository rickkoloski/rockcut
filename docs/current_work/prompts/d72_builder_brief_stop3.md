# D72 builder brief: Stop 3 (timers and the alarm)

2026-12-22 · lead → builder. Stop 2 is done (`d72_turn_screen_COMPLETE.md`, through `ab088301`; lead
decisions for Stop 2 in `94a6d35b`).

## Read first

- **Spec (approved):** `docs/current_work/specs/d72_turn_screen_redesign_spec.md`:
  - decisions 7, 18–21, 37;
  - **§6** (all of it), §11 (the alarm row), §12;
  - §15 "Timers and alarm";
  - §16: L6, L7, L8, L14.
- **Plan:** `docs/current_work/planning/d72_turn_screen_redesign_plan.md`: "Shape" (Timers and alarm),
  "Stops" (Stop 3), "Risks" (timers drift or ring twice; browsers block sound; wake lock).
- **Mocks:** the bell's three states are drawn in the desktop, phone, and tablet mocks (listed in Stop 1's
  brief; press the bell in the tablet mock to see them cycle). Tablet header: frames A and B2 of
  https://claude.ai/artifact/4rVFKyfHzBAVAgqLfs5MnA.
- **The record:** `stepwise_results/d72_turn_screen_COMPLETE.md`: your Stop 2 notes for Stop 3 (`LineRow`'s
  countdown prop, `turn-timer-step-bell-slot`, `boil_clock` in `turn_calc.ex`) and **Lead decisions
  (Stop 2)**.

Stop after Stop 3 and report. Stop 4 comes as its own brief.

## Where and how

The rules are the same as Stop 0's brief (`d72_builder_brief_stop0.md`, "Where and how"). In short:
- Branch `d72-turn-screen` in `~/src/rockcut`; don't switch.
- Small commits, paths staged by name, with the Co-Authored-By line. Don't push, merge, rebase, or stash.
- The lead owns the servers, migrations on the dev DB, API restarts, and reseeds: ask with `LEAD:`.
- No `fly`. `mix format` on changed files only. Never print tokens.
- `pnpm typecheck`, not `pnpm tsc --noEmit`.
- Oxford comma in UI copy and docs.
- **No full-suite Playwright runs:** run the specs you add or change, plus the D66/D72 turn specs. The lead
  runs `--changed` and the full run.
- **Don't recompile while a Playwright run is going** (`mix compile --force` mid-run cost a rerun in Stop 2).
- **Scratch files** go in a fresh folder named by absolute path. Don't revert files with `git checkout` (it's
  blocked): for a throwaway probe, copy the file aside first and copy it back.
- **Not in Stop 3:**
  - the planned pitch source, Check off now, and No brew record (Stop 4);
  - the finished turn's Edit mode (Stop 5).
  - No server push: the alarm is in the page only (decision 18).

## Do

### A. Carry-ins from Stop 2 (lead decisions 2 and 4)

1. **Join writes a turn event**, as Start and Hand over do, so `holder_device` names the device after a Join
   and the Turn log says who took over where (one sentence through `TurnSentences`). ExUnit: after a Join,
   the payload's `holder_device` is the device, and the Turn log has the sentence.
2. **A Salt section in Add line.**
   - It lists water salt products, and the brewer picks the timing.
   - The stage presets it: **Mash → mash, Lauter → kettle fill, Post Boil → flame out**. L3 places the new
     line in that stage.
   - Lauter's "+ Add addition" opens Add line on Salt, not "Process aid · kettle". Mash's stays on Grist
     and also offers Salt.
   - Use D66's salt timing values (`salt_timing`) and its salt line shape. Say what you reused.
   - ExUnit for adding a kettle-fill salt on brew day (it groups in Lauter) and a flame-out salt (Post
     Boil). Playwright: Lauter's "+ Add addition" adds a salt that shows in Lauter.

### B. Timers (spec §6.1, §6.2; L6)

3. **`src/lib/timers.ts`** (pure, Vitest with a fake clock):
   - **Input:** the turn's time readings, the recipe steps' minutes (Brewery settings defaults where a step
     has none), the boil clock, the lines' due times, and now.
   - **Output:** `{ step: {label, minutes, endsAt, over} | null, next: {label, at} | null, events: [{id,
     kind, at, text}] }`.
   - **The step:** the latest started step whose end hasn't passed or been recorded: mash rest, Vorlauf,
     Lauter (start to end), Boil (start + boil minutes), Whirlpool, Whirl rest. Past its end it's `over`
     until its end is recorded or the next step starts.
   - **NEXT:** the earliest of the next unchecked addition's due time (boil additions: boil start + boil
     minutes − the line's minutes; flame out lines at the boil's end) and the next step's planned start.
   - **Events:** the step's end, and each addition's due time minus 60 s. **Stable ids** (`step:boil:end`,
     `line:<id>:due-60s`) for the once-per-event ledger.
   - Reuse `boil_clock`'s rules: the API's and the UI's boil end must agree. Add an ExUnit or Vitest case
     that pins one turn's boil end in both.
   - Vitest for each step kind, over time, no step running, a recorded end, a checked line dropping out of
     NEXT, and a flame-out line.
4. **`src/hooks/useTurnTimers.ts`** (shared, a D69 building block): `timers.ts` plus a 1 s tick while the
   page is visible.
5. **The two timer boxes** in all three headers (desktop, the tablet's two rows, the phone's side-by-side):
   - **Step box:** "BOIL · 60 MIN" over "10:48 · 42:10 left" (desktop) or the big countdown with "ends
     10:48" under it (tablet and phone). Past the end: "10:48 · 2:10 over" / "2:10 over" in **amber**. No
     step running: "No step running" (L6).
   - **NEXT box:** "NEXT · ADD DEXTROSE DRY 20 LB" over "10:33 · in 27:10", or "in 27:10" with "at 10:33"
     under it. Nothing due: "NEXT · —".
   - `SINCE START` goes away. The lines' "when" column counts down ("in 27:10") through `LineRow`'s
     countdown prop.
   - A finished turn shows no timers (spec §4.5). Leave the rest of the finished turn to Stop 5.

### C. The alarm (spec §6.3; L7, L14)

6. **`src/hooks/useAlarm.ts`** (shared, a D69 building block):
   - **The tone:** a Web Audio oscillator, loud, repeating every 2 s until Dismiss. No audio file.
   - **Phones:** `navigator.vibrate` with a pattern, where the browser has it.
   - **The banner:** over every stage, "Boil done 10:48" or "Add Dextrose Dry 20 lb at 10:33", with
     Dismiss.
   - **Once per event (L7):** a ledger in `sessionStorage` per turn, by event id. A dismissed alarm doesn't
     ring again on refresh, on another stage, or when the screen reopens within the same step. Dismissing
     on one screen doesn't dismiss it on another person's screen.
   - **Sound needs a tap:** Start, Join, any Check, or the bell counts as the unlocking gesture. Until then,
     a sound-on setting shows "Tap to turn on alarms" in the banner.
7. **The wake lock:** with the filled bell, while the turn is in progress and the page is visible:
   - request `navigator.wakeLock.request('screen')`, again on `visibilitychange`, and release it on leave;
   - where the browser refuses or lacks it, the bell still rings, and the tooltip says the screen may sleep;
   - it never blocks the alarm.

### D. The bell and the setting (spec §6.3, §6.4; decisions 20, 21; L8)

8. **Migration:** `users.turn_alarm` (`off` | `alarm` | `alarm_wake`; default `off`). Existing devices
   (`kind = device`) get `alarm_wake`, and so do new devices at creation. Reversible. Ask me to run it on the
   dev DB.
9. **API:**
   - `GET /api/me` returns `turn_alarm`. `PATCH /api/me` accepts it for people.
   - **The device's own change** follows the `device_controller` pattern used for `color_mode`: a
     `:set_turn_alarm` action, **no staff code**, not logged (L8). `Authz.Device` allows that one field.
   - **The device keeps its own setting** when someone holds it with a staff code (decision 21). The turn
     screen reads the signed-in account's setting (the device's), never the holder's.
   - Parity rows for both, and `device_route_matrix_test` rows. Invalid values get 422 with a sentence.
10. **The bell button** sits at the step box's upper left (the slot from Stop 2), at 44 px. Each press
    cycles: outline bell = alarm → filled bell = alarm and keep the screen on → bell with a diagonal slash,
    dimmed = off.
    - It saves at once and counts as the tap that unlocks sound.
    - Its aria label and the desktop tooltip name the state, as in the tablet mock.
    - The turn screen's ⋮ menu gets the help line "Filled bell: alarm, and the screen stays on."
11. **ExUnit:**
    - the migration's defaults (person `off`, existing device `alarm_wake`, new device `alarm_wake`);
    - a person's PATCH;
    - the device's own change with no code;
    - a device can't change another account's setting;
    - an invalid value gets 422;
    - a Taproom tablet changing its own setting: allowed or refused, matching how `color_mode` behaves for
      it today (say which).

### E. Tests and record

12. **Playwright** (new spec `tests/regression/production/d72-timers.spec.ts`), using `page.clock`:
    - Boil running: "BOIL · 60 MIN / 10:48 · 42:10 left" and NEXT naming the next addition;
    - with the bell on, 1 minute before the addition the banner shows; Dismiss; a reload doesn't bring it
      back;
    - at the boil's end, "Boil done" rings; past the end, "2:10 over" in amber;
    - "No step running";
    - as `brewer1` (default off): the slashed bell; press → outline (saved); press → filled; press → off;
      reload keeps it;
    - as `breweryDevice` (default filled bell): hold it with brewer1's staff code; the device's bell stays
      filled;
    - "Tap to turn on alarms" before any gesture.

    Assert the banner and the audio path's state, not real sound (you can stub `AudioContext` in the page).
    Run it at desktop, plus the timers' layout at tablet (800 × 1154) and phone (360 × 780). Twice, green, at
    `--workers=4` where its project copies.
13. **`tests/impact.ts`:** couplings for `timers.ts`, `useTurnTimers`, `useAlarm`, and the `turn_alarm`
    API ↔ `d72-timers` and the turn specs. `source: 'D72'`, a one-line `why`. Self-checks green. Show the
    selection for a change in `timers.ts` (the runner's `select()`, as in Stop 2, is fine).
14. **`d72_turn_screen_COMPLETE.md`:** a Runs row per run, a "Stop 3" section (what changed, tests,
    commits), the migration under Migrations, and the Summary and "Completed" line updated.

## Checks

- `mix test` for the files you touched, then the full `mix test` once (Stop 2: 3,835).
- `mix compile --warnings-as-errors`.
- UI: `pnpm typecheck`, `pnpm exec vite build`, `pnpm lint`, `vitest` (Stop 2: 782).
- The Playwright specs above, plus every `d66-*` and `d72-*` turn spec, twice, green.

## Report

Keep it short:
- commits (SHA and subject);
- ExUnit, vitest, and Playwright counts;
- one line per item;
- what Add line's Salt reused from D66;
- the Taproom tablet's own `turn_alarm` change: allowed or refused;
- screenshots of the header with a running boil at the three sizes, one over time (amber), and the alarm
  banner (paths only);
- the `impact.ts` entries and the selection;
- anything Stop 4 should know.

Mark questions for me with `LEAD:`.
