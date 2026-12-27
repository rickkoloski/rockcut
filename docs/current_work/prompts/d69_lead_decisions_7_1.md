# D69 Stop 7: lead decisions 7_1

1. **One card per flag, at its first short day:** OK. It follows D67's flag.
2. **Touch screens, first tap shows the note and the second opens the batch:** OK.
3. **" · None": fix it now, at the source.** Put one shared helper on the API (and the UI if names are built there)
   that drops a trailing " · None" from a line's display name, and use it for the flag's text and note (board cards,
   Gantt flags, and any other place a flag sentence shows) as well as `TurnSentences`. Don't change the library or
   the line rows. Tests: ExUnit for a flag on a product with no manufacturer; the board spec checks the card text
   has no "· None". Run `task-board-d69-warnings` and the Gantt flag specs you touched, twice. No full run: Stop 8's
   run is the full check.
4. **Your `--changed` run** (1,385 passed, 2 failed; both pass alone and don't touch Stop 7 code) counts as Stop 7's
   and 6_1's full local check. Mark both failures as flakes in the Runs rows.

Commit locally, add Runs rows, retake `d69s7-800.png`, and report.
