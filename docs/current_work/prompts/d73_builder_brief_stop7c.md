# D73 builder brief: Stop 7c (Undo start after a pitch)

2027-01-01 · lead → builder. Matt said yes to fixing the case you left alone in Stop 7b. Same working rules. This only.

- **Fix:** the turn menu doesn't offer Undo start when the API would refuse it for yeast: a pitch on this turn
  (`TurnPitches.any?`, any source, a "Yeast source needed" one too), or yeast pitched into the batch (`pitched?`).
  See `BrewDay.undo_start`, about 1285–1297. Match its rule exactly. Removing the pitch, or taking it back, offers it again.
- **How:** use what the turn's payload already has if that gives the exact rule. If it doesn't, add it to the API's answer
  (for example through `undo_start_refused`, with its sentence), keeping the page's query count within its test's limit.
  The API's refusals and their sentences stay as they are.
- **Tests, seen failing first:** a pitch on this turn, and a pitch on the batch's other turn if the API refuses that; each
  offered again once the pitch is gone. ExUnit too if the API changes.
- **Checks:** `pnpm typecheck`, `pnpm lint`, `vitest`, the selector log check, and `pnpm e2e --dry-run`. Playwright,
  named files with `--no-deps`: `d73-stop7b-turn`, `d72-shell`, `d72-pitch-flow`, `d66-yeast`, `d66-brew-turn`, and any
  other spec that uses Undo start. The full `mix test`, alone, only if the API changes.
- **Don't run** `pnpm e2e --changed` or the full suite.
- **Record:** add it to the Stop 7b section, with Runs rows, and remove it from "left alone". Commit; don't push.
- Close your run tabs when their runs end. Then stop and report, short. Mark questions with `LEAD:`.
