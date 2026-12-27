# D69 builder brief: Stop 8 (reseed and close-out)

2026-12-25 · lead → builder.

## Read first

- **Spec (approved):** `docs/current_work/specs/d69_fermentation_spec.md`: **§12** (Reseed, Tests), §14 (every group,
  to check coverage), §15. **This brief covers Stop 8 only**; Stop 9 (the gate) is the lead's, with QA agents.
- **Plan:** `docs/current_work/planning/d69_fermentation_plan.md`: "Stops" (Stop 8), "Risks", "Release".
- **The COMPLETE doc:** every stop's section, **Follow-Up Items**, and Notes; `tests/COVERAGE.md`'s D69 rows and GAPs.

Stop after Stop 8 and report.

## Where and how

The same rules as Stops 0–7 (`prompts/d69_builder_brief_stop0.md`, "Where and how"; migrations: write them, stop,
and ask me to run them; none is expected). Plus:
- **The synthetic seed is fail-closed** (D30's guard): add D69 data inside it, never outside; DEV gets it through the
  same `mix rockcut.synthetic.setup`. The seed must stay idempotent (run it twice; same rows, no errors).
- **Playwright:** your specs in their own herdr tab with `tee -i` and a pwwatch split, twice, green, **then `pnpm e2e
  --changed` once** the same way (after a reseed). The full local gate is the lead's. No run starts 23:00–midnight.

## Do

1. **Reseed** (spec §12): synthetic batches in fermentation with readings; a dry hop group done and one due today; a
   process aid; a sugar addition (an eOG change); an Add to pitch; plug dumps; a harvest due; one double-brew batch
   (a turn added the next day); one unattached line ("Not on the Gantt"); one batch with FG set and one without; an
   FG check in the synthetic templates (the last check before Crash); warning cards on the Brewery board (a Not ready
   and a Short) on days that stay current (relative to today, as the other seeded boards are). Each in a persona's
   reach for QA (name them in the report, with batch numbers and what each shows).
2. **`[TEST-TEMP]` cleanup:** `Synthetic.cleanup_temp` covers every new table (`fermentation_checks`,
   `fermentation_links`, `fermentation_readings`, `fermentation_added_lines`, `batch_events`, batch pitches and their
   movements). **Fix the D72 water-salt leak** (Follow-Up Items): the specs' cleanup takes their salts, and a check
   (ExUnit or the harness's end-of-run report) that a full run leaves no `[TEST-TEMP]` products.
3. **The three Stop 3 browser GAPs** (lead decisions 3_2 #5): an SG viewer; Set FG's "differ" note with Change…
   history; FG check Fail → retest, and Pass → Set FG filled in. Close their COVERAGE rows.
4. **Coverage sweep:** each §14 scenario has a test (ExUnit, Vitest, or Playwright) named in COVERAGE.md; list any
   still GAP with why. `impact.ts`: every D69 spec has an entry, and `--changed --dry-run`'s self-check is clean.
5. **Clock-dependent tests:** pin `d72_added_at_test`'s times off midnight (Follow-Up Items) and check the D69 specs
   for any other midnight window (`d69-og` skips 00:00–00:30; note each in RUNNING.md's clock notes).
6. **The COMPLETE doc:** fill "Stop 5 onwards" in Notes; tick what's done in Follow-Up Items; a short "What D69
   does" summary at the top for the release notes.

## Checks

- ExUnit for the seed (idempotent; each listed state present), the cleanup (each new table), and the leak check.
- Full `mix test` once after your last fix (not 00:00–00:10 Denver), `mix compile --warnings-as-errors`, `pnpm
  typecheck`, `pnpm lint` (0 errors), `vitest`.

## Report

Commits; test counts; per item (1–6) a line or two; the seeded batches for QA (persona, batch, what it shows); GAPs
left. `LEAD:` for questions. Keep it short.
