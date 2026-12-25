# D72 builder brief: Stop 1 (the shell)

2026-12-22 · lead → builder. Stop 0 is done (`d72_turn_screen_COMPLETE.md`, through `00778d8b`).

## Read first

- **Spec (approved):** `docs/current_work/specs/d72_turn_screen_redesign_spec.md`: §2 (decisions 2–9,
  13–17), **§4.1–§4.3**, §8, **§9**, §12, §14 "Stages" (Stop 1), §15 (the scenarios about layout, stages,
  refresh, and "also here"), §16 (L1, L2, L3, L11, L12). §4.4 (lines) is Stop 2, and §6 (timers) is Stop 3.
  Read them so the shell leaves room for them, but don't build them.
- **Plan:** `docs/current_work/planning/d72_turn_screen_redesign_plan.md`: "Where things are", "Shape"
  (Component split, Layout breakpoints, Live refresh), "Stops" (Stop 1), "Risks".
- **Mocks** (read-only; never copy their sample data into seeds or tests):
  - desktop https://claude.ai/artifact/RgzenYwwuL2Z6okLNtXV4K (boards Brewing `Main.dc.html`, Finished
    `Finished.dc.html`);
  - phone https://claude.ai/artifact/49X4SMxKb2K6otcrwcZ5Ur;
  - tablet https://claude.ai/artifact/TYtshKAk283MQT8SiGuMHz (header across the top; ignore its "Side
    rail" tweak).
- **Stop 0's record:** `stepwise_results/d72_turn_screen_COMPLETE.md` (Runs format, lead decisions 1–4).

Stop after Stop 1 and report. Stop 2 comes as its own brief.

## Where and how

The rules are the same as Stop 0's brief (`d72_builder_brief_stop0.md`, "Where and how"). In short:
- Branch `d72-turn-screen` in `~/src/rockcut`; don't switch.
- Small commits with the task or "D72" in the subject, paths staged by name, and the Co-Authored-By line.
  Don't push, merge, rebase, or stash.
- The lead owns the servers, migrations on the dev DB, and reseeds: ask.
- No `fly`. `mix format` on changed files only. Never print tokens.
- `pnpm typecheck`, not `pnpm tsc --noEmit`.
- Oxford comma in UI copy and docs.
- **No full-suite Playwright runs.** Run the specs you add or change, plus the D66 turn-screen specs named
  below. The lead runs `--changed` and any full run.
- **Not in Stop 1:**
  - the line row redesign, the ⋮ menu, "+ Add addition", and Added at (Stop 2);
  - the timers' logic and the alarm (Stop 3). The header has **placeholders** for the two timer boxes,
    sized as in the mocks and labelled as today's elapsed time, or empty, so Stop 3 only fills them;
  - the planned pitch source and Check off now (Stop 4);
  - the finished turn's Edit mode (Stop 5).

## Do

### A. The split first, with no behavior change

1. Move `pages/batches/TurnPage.tsx` (1,569 lines), `TurnReadings.tsx` and `TurnPitch.tsx` into
   `pages/batches/turn/` per the plan's "Component split": `TurnScreen.tsx`, `TurnHeader.tsx`, the dialogs
   in their own files (`ChangeDialog`, Correct, Add line, Finish, Start, `BitteringPrompt`), and the
   readings and pitch pieces.
   - **A pure move:** same markup, same test ids, same behavior, same route. Keep a thin re-export at the
     old path only if something else imports it.
   - Commit it on its own (`refactor: D72 split TurnPage into pages/batches/turn/`).
2. Run D66's turn-screen Playwright against the split, **before any redesign**: `tests/production/d66-*`
   specs that open the turn screen, plus `d72-carry-ins`. Twice, green. Add a Runs row for each run. If a
   spec fails, the move wasn't pure: fix the move, not the spec.

### B. Layout

3. **`src/hooks/useLayout.ts`:** returns `phone | tablet | desktop` from the window width only (live on
   resize). `phone` < 600, `tablet` 600 up to `DESKTOP_MIN`, `desktop` from `DESKTOP_MIN`. Set
   `DESKTOP_MIN = 1300` in one exported constant; the lead sets the real value from Matt's readings (L1).
   Vitest for the edges (599/600, DESKTOP_MIN − 1 / DESKTOP_MIN).
4. **The `?w=1` width readout:** on any page, `?w=1` shows a small fixed line with
   `window.innerWidth × innerHeight`, `devicePixelRatio`, and the layout name `useLayout` picks. Keep it in
   one component mounted once in the app shell, so Stop 5 removes it in one commit. Tell me when it's in,
   so I can ask Matt to read it on the Brewery device and a Taproom tablet.
5. **`TurnHeader.tsx`, three layouts** per spec §4.2 and the mocks:
   - **Desktop:** title block, two timer placeholders, Hand over (device only), status chip over the
     primary button, ⋮; the Targets row under it, open by default.
   - **Tablet:** one row (back, title and the "Brewing: … · also here: …" line, two timer placeholders,
     Hand over, chip over Finish turn, ⋮) at 48 px touch size; Targets collapsed by default to one line of
     projections.
   - **Phone:** back · title · ⋮; the "Brewing: …" line; the two timer placeholders side by side; a Targets
     button holding one line of projections beside the chip over Finish turn. Collapsed by default.
   - Everything today's header does (Start / Undo start, Finish, Hand over, the hold, Saving / Not saved,
     No brew record) keeps working in all three. Leave the "Check off Brew day?" flow as it is today
     (Stop 4 changes it).
6. **`TargetsTable.tsx`:** the wide form (desktop, tablet open) and the sideways form (phone open: rows
   OG, ABV, IBU, SRM, Into FV; columns Brand, Recipe, This turn), with the one-line projections when
   collapsed. The open/closed state is kept per person for the browser session (L2: `sessionStorage`, keyed
   by the user or device id, not the server). Same numbers as today's targets bar; no new math.

### C. Stages

7. **`Stage.tsx` (shared, a D69 building block, spec §12):** caret, name, one-line summary (its own line
   under the name on a phone), a chip (Done, Now with a green border, Up next, or none), and an open state.
   Controlled or uncontrolled; nothing turn-specific in it. Its own Vitest or component test.
8. **`stages.ts` (pure, Vitest):** from the turn's data, which lines and readings go in which stage, in the
   order Turn log → Mash → Lauter → Kettle fill (inside Lauter) → Boil → Post Boil → Notes → Later;
   - kettle salts **at kettle fill** in Lauter, **at flame out** in Post Boil (L3);
   - Lauter ends with the KETTLE FILL bbl grid (sideways-scrolling on a phone);
   - Boil holds the sugar offer; Post Boil groups its readings under its four subheadings and holds the
     Whirlfloc and pitch lines;
   - Notes is the turn's notes field; Later lists dry hop and fermenter lines, not checkable (D66 L1);
   - the summaries ("Started 09:48 · 2 of 3 additions left · flame out 10:48") and the chips;
   - the open rules: in progress → the Now stage; not started → Mash; finished → none. A stage the person
     opens or closes stays so while they're on the screen and for the browser session (L2).
   Inside each stage, lines first, then readings. **Today's line rows and reading inputs, moved as they are**
   (Stop 2 redesigns the rows). Vitest per rule, including a turn with no salts, one with both timings,
   and a finished turn.
9. **Turn log stage (`TurnLog.tsx`):** the turn's events newest first, with time and who, each sentence
   from `TurnSentences` (Stop 0) through the existing History data. No second sentence writer in the UI.
10. **"Ending kettle temp (°F)":** the Lauter `kettle_temp` reading's label (plan, "Where things are").

### D. Live refresh and "also here"

11. **`src/hooks/useLiveRefresh.ts` (shared, a D69 building block):** `refetchInterval: 12_000` on the turn
    query while `status === 'in_progress'` and `document.visibilityState === 'visible'`; nothing on a
    finished or not-started turn. The **edit guard** is a counter: a focused input, an open dialog, or a
    Saving / Not saved line holds it. While it's held, a refetch doesn't apply to the form's state; queued
    data applies when it drops. Inputs keep local state; a refetch updates only fields not being edited
    (L11). Leave a hook point for Stop 5's Edit mode (refresh while Edit is on).
12. **"Also here" (API):** the turn GET records the reader (user id or device id, last seen) in an ETS
    table keyed by turn, swept after 60 s (L12); the response lists the **others** (name and kind), not the
    reader. No migration. ETS owned by a supervised process. ExUnit: two readers see each other, a reader
    gone 61 s drops out, a reader never sees itself, and one turn's readers don't show on another turn.
    The header's "Brewing: … · also here: …" line shows them.

### E. Tests and record

13. **Playwright** (new spec `tests/production/d72-shell.spec.ts`) at desktop (1440 × 900), tablet
    (1280 × 800), and phone (360 × 780):
    - the layout each width picks;
    - the header's controls reachable, and nothing clipped or scrolling sideways (except the kettle-fill
      grid on a phone);
    - stage order, the Now chip, and the open rules for a not-started turn, a turn in progress, and a
      finished one;
    - open/close kept across a reload in the same session;
    - Targets open/closed per layout;
    - the Turn log newest first;
    - **refresh doesn't overwrite typing:** type in a reading, force a refetch (another context writes to
      the turn), and assert the text survives and the other change shows after blur;
    - "also here" with two contexts.
    Use `[TEST-TEMP]` data and existing personas only. Twice, green, at `--workers=4` where its project
    copies.
14. **`tests/impact.ts`:** couplings for `pages/batches/turn/**` and the shared hooks (`useLayout`,
    `useLiveRefresh`, `Stage`) ↔ the D66 turn specs and `d72-shell`; the "also here" API ↔ `d72-shell`.
    `source: 'D72'`, a one-line `why`. Self-checks green. Show `pnpm e2e --changed --dry-run` for a change
    in `turn/TurnHeader.tsx`.
15. **`d72_turn_screen_COMPLETE.md`:** a Runs row per run, and a "Stop 1" section (what changed, tests,
    commits). Update the Summary and the "Completed" line.

## Checks

- `mix test` for the files you touched, then the full `mix test` once (Stop 0's count was 3,814).
- `mix compile --warnings-as-errors`.
- UI: `pnpm typecheck`, `pnpm exec vite build`, `pnpm lint`, `vitest` (Stop 0: 735).
- The Playwright specs above, twice, green.

## Report

Keep it short:
- commits (SHA and subject);
- ExUnit, vitest, and Playwright counts;
- the split (files and line counts; anything that wasn't a pure move, and why);
- one line per item;
- screenshots of the turn screen at the three sizes (paths only);
- the `impact.ts` entries and the dry-run output;
- anything Stop 2 or 3 should know.

Mark questions for me with `LEAD:`.
