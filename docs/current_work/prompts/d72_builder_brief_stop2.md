# D72 builder brief: Stop 2 (lines, Added at, IBU by actual time)

2026-12-22 · lead → builder. Stop 1 is done (`d72_turn_screen_COMPLETE.md`, through `50bcbbf0`).

## Read first

- **Spec (approved):** `docs/current_work/specs/d72_turn_screen_redesign_spec.md`:
  - **decision 37** (new, Matt 2026-12-22: the tablets run in portrait at 800 × 1154, and the tablet header
    has two rows);
  - decisions 10–12, 14, 27;
  - **§4.2** (Tablet), **§4.4**, **§5**, §8, §11;
  - §15: the "Added at and IBU" scenarios, "before Start", the tablet and phone lines;
  - §16: L4, L5.
- **Tablet header mock (decision 37):** https://claude.ai/artifact/4rVFKyfHzBAVAgqLfs5MnA. Frames **A**
  (portrait 800 × 1154) and **B2** (landscape 1154 × 800) are chosen; B1 is not. Other mocks are listed in
  Stop 1's brief.
- **Plan:** `docs/current_work/planning/d72_turn_screen_redesign_plan.md`: "Shape" (Component split, Added
  at and IBU), "Stops" (Stop 2), "Risks".
- **Your Stop 1 notes** in `d72_turn_screen_COMPLETE.md` ("For Stops 2 and 3": the line rows are still
  `LineRow`, `CheckedLine`, and `SaltRow` in `TurnLines.tsx`; `openTurnStages(page)` after each turn goto).

Stop after Stop 2 and report. Stop 3 comes as its own brief.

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
- **Scratch files:** unzip or write into a fresh folder named by absolute path. No `cd … && rm -rf *`.
- **Not in Stop 2:**
  - the timers' logic and the alarm (Stop 3);
  - the planned pitch source and Check off now (Stop 4);
  - the finished turn's Edit mode (Stop 5). Leave the hook: the ⋮ menus and "+ Add addition" take a flag
    so Stop 5 can turn them on for a finished turn.

## Do

### A. Tablet header and sizes (decision 37)

1. **`TurnHeader.tsx`, tablet layout:** two rows in portrait and landscape, as mock frames A and B2.
   - **Row 1:** back · title and the "Brewing: … · also here: …" line · Hand over (device only) · ⋮.
   - **Row 2:** the two timer boxes, wide (`flex: 1` each: label, the big countdown in gold, "ends 10:48" /
     "at 10:33" under it, room for the bell at the step timer's upper left), then the chip over Finish turn
     at 48 px.
   - **Then** the Targets line, collapsed.
   - Desktop and phone are unchanged. `DESKTOP_MIN` stays 1300.
2. **Tests:** move `d72-shell`'s tablet describe from 1280 × 800 to **800 × 1154**, and add **1154 × 800**
   for the header: both rows reachable, nothing clipped or scrolling sideways, Targets collapsed. Update the
   file's header comment.

### B. "Brewing: … on <device>" (your Stop 1 LEAD question 1)

3. The turn payload names the **holder's device** (id and name) when a brewhouse device holds the turn,
   next to the holder. The header reads "Brewing: Ana on Brewhouse · also here: Ben (phone)". With no
   device holding it: "Brewing: Ana". With nobody: no "Brewing:" part. A device in "also here" keeps
   "Name (device)". ExUnit for the payload (held by a device, not held) and for a device that isn't
   allowed to see the turn: no change to who sees what.

### C. `LineRow` (shared, a D69 building block, spec §12)

4. Replace `LineRow`, `CheckedLine`, and `SaltRow` with one **`LineRow.tsx`**, in `components/` beside
   `Stage.tsx`, with nothing turn-specific inside (the turn passes data and handlers). Three forms by
   `useLayout`:
   - **Desktop:** one row (spec §4.4): when (time due, "in 27:10", or the use: Grist, Salt, Pitch) · name
     and detail · lot (a link) · amount · Check with "Added at" (Now) for an unchecked line, or "✓ Added
     09:50 · Ana" for a checked one · ⋮.
   - **Tablet:** the same row, with the **lot link under the name and detail** instead of its own column
     (decision 37, mock frame A). Touch targets 48 px.
   - **Phone:** a small card: when, name, ⋮; detail; lot link and amount; then Added at and a full-width
     Check (44 px).
   - The "when" text for a timed line is static for now ("60 min", or the use); Stop 3 makes "in 27:10"
     count down. Leave a prop for it.
   - Its own component test.
5. **The ⋮ menu** (decision 11). Each item opens D66's existing dialog:
   - **Unchecked:** Change amount or time…, Change lot or split lots…, and Remove (only for lines added on
     brew day).
   - **Checked:** Correct amount, lot, or time added…, and Un-check (red).
   - **On the brewhouse device:** the menu's first line says "Asks for a staff code", and each item asks
     for one as D66 does.
   - **The lot text is a link** that opens the lot picker (Change lot or split lots…).
   - The old inline "Change…" buttons go.
   - Phone and browser Back close the menu, then the dialog, as D66's dialogs do.
6. **"+ Add addition"** at the bottom of each stage's lines (Mash, Lauter, Boil, Post Boil). It opens D66's
   Add line with the stage's use preset (grist or mash salt in Mash, lauter or kettle salt in Lauter, boil
   in Boil, whirlpool, hop stand, or process aid in Post Boil). Pick the closest existing use values from
   D66's Add line; say which you used.
7. **Changes before Start** (decision 12): on a turn not started, the ⋮ menu offers the unchecked items and
   they work, for people and for the device with a staff code. Check is disabled until Start, with the
   reason in its tooltip. If D66's API refuses a change before Start, allow it there, the same way and with
   the same checks it already uses after Start. ExUnit for the change before Start, for a person and for the
   device with a code.

### D. Added at and IBU by actual time (spec §5; L4, L5)

8. **Migration:** `brew_turn_checks.added_at :utc_datetime`, filled from `checked_at` for existing rows;
   reversible. Ask me to run it on the dev DB.
9. **API:**
   - Check and Correct accept `added_at`. Without it, Check uses now.
   - Validation in `BrewDay`, with sentences (L4): not in the future (2 minutes' grace), not before the
     turn's start, and not more than 24 hours after it.
   - A Correct that changes only Added at writes the event "Changed Columbus added at: 09:50 → 09:55"
     through `TurnSentences` (decision 27; Stop 0 left room for it). A no-op writes nothing.
   - Every line has Added at. Hops use it for IBU; other lines only show and log it.
10. **`TurnCalc.hop_ibus/4`** (spec §5.2):
    - **Boil hops:** minutes = (the flame out reading's time, else the boil's start + its planned minutes)
      − `added_at`, at least 0. Unchecked boil hops keep the recipe's minutes.
    - **First Wort:** boil start to flame out (or the planned end) × the First Wort factor (D67).
    - **Whirlpool and hop stand:** unchanged (L5).
    - Expose `minutes_actual` per hop for the line detail. The targets table, the swap prompt, the batch
      average, and the Brew Log all read the result; check each of them.
11. **The line detail** for a checked boil hop: "Added 09:50 · 58 min to flame out · 17.8 IBU (plan
    18.2)". It updates when flame out is recorded later.
12. **UI:** "Added at" on the check (time input, default Now) and in the Correct dialog.
13. **ExUnit:**
    - the §15 scenario: boil 09:48 for 60 min; Columbus at 09:50 gives 58 min; Correct to 09:55 lowers the
      IBU and logs the sentence; flame out at 10:50 updates the minutes and the IBU; Added at 30 minutes
      in the future is refused with a sentence;
    - before the turn's start and 24 hours after it are refused;
    - First Wort, and whirlpool unchanged;
    - **D66's IBUs before and after the migration are the same** for turns with no correction (plan,
      Risks);
    - permissions: the device with a code, the device without one (403), and a non-Brewery person (403).

### E. Tests and record

14. **Playwright:** a new spec `tests/regression/production/d72-lines.spec.ts` at desktop (1440 × 900),
    tablet (800 × 1154), and phone (360 × 780):
    - the row, row-with-lot-under, and card forms;
    - the ⋮ items for an unchecked line, a checked line, and a brew-day line (Remove);
    - "Asks for a staff code" as `breweryDevice`;
    - the lot link opens the picker;
    - "+ Add addition" presets the stage's use;
    - before Start: a change saves and Check is disabled;
    - Check with an Added at a few minutes back shows "Added 09:50 · …" and the IBU detail;
    - Correct Added at, then the Turn log sentence.

    Update the D66 specs that clicked the old "Change…" buttons. Use `[TEST-TEMP]` data and existing
    personas. Twice, green, at `--workers=4` where its project copies.
15. **`tests/impact.ts`:** couplings for `components/LineRow.tsx` and the `added_at` / `hop_ibus` code ↔ the
    D66 turn specs, `d72-lines`, and the recipe/Brew Log specs that read IBU. `source: 'D72'`, a one-line
    `why`. Self-checks green. Show `pnpm e2e --changed --dry-run` for a change in `turn_calc.ex`.
16. **`d72_turn_screen_COMPLETE.md`:** a Runs row per run, a "Stop 2" section (what changed, tests,
    commits), the migration under Migrations, and the Summary and "Completed" line updated.

## Checks

- `mix test` for the files you touched, then the full `mix test` once (Stop 1: 3,819).
- `mix compile --warnings-as-errors`.
- UI: `pnpm typecheck`, `pnpm exec vite build`, `pnpm lint`, `vitest` (Stop 1: 769).
- The Playwright specs above, twice, green.

## Report

Keep it short:
- commits (SHA and subject);
- ExUnit, vitest, and Playwright counts;
- one line per item;
- the use values "+ Add addition" presets per stage;
- every IBU caller you checked;
- screenshots of a Boil stage at the three sizes plus the tablet header at 1154 × 800 (paths only);
- the `impact.ts` entries and the dry-run output;
- anything Stop 3 should know.

Mark questions for me with `LEAD:`.
