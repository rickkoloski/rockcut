# D69 QA fix 1 (local QA pass 1)

The independent local QA pass found 16 gaps: `stepwise_results/d69_local_qa_report.md` (read each gap's path,
observed and repro there). The lead's triage is below. Fix in this order, one commit per gap or close group, an
ExUnit and/or Playwright test that fails before and passes after for every **Fix**.

Rules as in the stop briefs: no push, merge, rebase, stash or checkout; migrations: write them, stop, ask the lead.
Every Playwright run in its own herdr tab with `tee -i` and a pwwatch split. No full run starts 23:00–midnight
Denver.

## Must-fix

1. **GAP 1: group Check of 2+ lines → 500** (`Ecto.ConstraintError` on `fermentation_checks_batch_id_client_id_index`):
   the group's single `client_id` is used for every line's insert. Fix so a group Check saves every line in one
   transaction, keeping idempotency: a retried group with the same `client_id` writes nothing new (e.g. derive a
   per-line key from `client_id` + line key, or store the client id on a group row). Also: **no 500 may reach the
   client as an HTML page**; a constraint error on this route answers a JSON 409/422 with a sentence. Tests: ExUnit
   (2- and 3-line groups, a retried group), and a Playwright group Check on desktop and the device. Explain why the
   existing `d69-ferm-screen` / `d69-checks` tests missed it (a Miss row in the COMPLETE doc).
2. **GAP 16: a correction whose amount ≠ the sum of its lots is accepted (200).** The stored amount must equal the
   stock drawn. Either refuse with 422 and a sentence ("4 lb doesn't match the lots: 3 lb from QHB-1.") or derive the
   amount from the lots; pick refuse, matching D66's turn correction if it already refuses (check and say which).
   Same rule for the check POST. The Log sentence "QHB-1 → QHB-1 (4 lb)" for a lot-unchanged correction should read
   as D72's amount sentence ("Changed … 3 → 4 lb"). Tests: ExUnit both routes.
3. **GAP 8: `draws[].ready` is false for an On-site process aid** (QAM-1, Amylo) while the screen and board treat it
   as ready. Find which side is wrong against D67's readiness rule (D67 §… stock locations; process aids may be
   exempt) and make the API, the screen and the board agree from one function. Tests: ExUnit for a process aid lot
   On-site and in the Warehouse.

## Should-fix

4. **GAP 9: the screen and the board disagree on the amount to move** (E day 3 Hop C: screen 2 lb from Warehouse
   QHC-1, board card and Move… 3 lb). One number from one function (the lots the check would draw, oldest first,
   minus what's On-site). Also check the board's "counts B's overdue FDH" remark: an overdue undone line's need
   should still count (L17) — say whether that was the 1 lb difference. Test: ExUnit for both reads on one batch.
5. **GAP 10: a lost-response reading save stores a duplicate.** The reading dialog must keep its `client_id` across
   Save again / Retry until the dialog closes after a success (as Check does), and the API must answer a repeat
   `client_id` with the stored reading (200) or a 409 naming it, never a second row. Same check for Set FG, + Add
   note and Add to pitch. Tests: ExUnit repeat `client_id`; vitest or Playwright for the dialog keeping it.
6. **GAP 7: batch page Recipe "Used" shows "—" for lines checked on the Fermentation screen.** Used must include
   fermentation checks (and the + Add addition lines, and corrections), as it does for turn checks. Test: ExUnit for
   the batch page payload; the `d69-batch-page` spec checks a dry hop's Used.
7. **GAP 2: tablet targets under 48 px on the brewhouse device:** the staff-code prompt's buttons (37 px) and the
   Fermentation dialogs' text fields (40 px). Make both 48 px on the device (the staff-code dialog is shared: fix it
   for every device screen, it's small; keep phone/desktop as they are). Test: a boundingBox check at 800 × 1154.
8. **GAP 6: ABV after a sugar raises eOG once FG is set.** Matt's rule (held item 4, confirmed): keep the stored FG
   and ABV, and the FG box adds "ABV now 6.9 % · Change… to update" when they differ. QA saw no such line after a
   dextrose check on B and D. Make that line appear for an eOG change too (not only a corrected knockout), on the
   Fermentation FG box and the batch Summary's FG. Test: Playwright, Set FG then check a dextrose.

## Minor (fix; they're small)

9. **GAP 3:** the + Add addition refusal starts with "Base " and ends "..": show the sentence alone, one full stop.
10. **GAP 4:** one stored FG shown three ways (1.0115 / 1.012 / 1.011). Rule: the FG box shows it as typed (as D72
    7098 does for readings); every other place rounds the same way (SG 3 dp, °P 1 dp, half up). The Set FG preview's
    1.011 is a truncation: fix it.
11. **GAP 5:** a reading above the eOG (or below 0 attenuation): the dialog warns "Above the eOG (14.5 °P). Save
    anyway?" and saves on a second press; the row shows "—" for ABV and attenuation when they'd be negative.
12. **GAP 11:** offline save shows "Network Error": show the app's "Not saved · Retry" wording (as the turn screen).
13. **GAP 14:** the turn screen's "Later (D69)" heading: rename or remove it now that D69 exists (look at what's under
    it and pick the plain name; say what you chose).
14. **Observation:** the batch page's "Due: Gravity check today: 4 additions…" credits the day's additions to the
    Gravity check step. Say "Day N: Gravity check · 4 additions due" (or list them apart).

## Not gaps (no code change)

- **GAP 13 (Short cards never offer Substitute…):** D67's substitutes are **grain only** (D67 decision 8, §6.3); QA's
  short items weren't grains. The lead fixes the spec's Citra example. Nothing to do.
- **GAP 12 (device cards with no buttons):** the device can't Order… or Move… a lot (D67 §11), so a Not ready card or
  a non-grain Short card has no button there. **Add** one muted line on the device's card instead of buttons: "Fix
  it on a computer". (Small; part of this round.) A grain Short card keeps Substitute… with a staff code.
- **GAP 15 (batch page Log has turn entries the Log stage lacks):** by design: the Log stage lists fermentation
  entries; the batch page's Log lists the whole batch; the shared entries use the same sentences. Nothing to do.
- A note after packaging (201): D66's batch-page Add note works any time; the Fermentation screen is read-only once
  packaged. Nothing to do.

## When done

- Targeted specs twice green on the final code; full `mix test`; vitest; `pnpm typecheck`; lint 0 errors.
- Then one `pnpm e2e --changed` in its own tab (not between 23:00 and midnight Denver; if it's later than 22:50 when
  you're ready, start it after 00:00).
- Runs rows and a "QA fix 1" section in the COMPLETE doc; report each gap as Fixed / Not a gap with its commit and
  test. The lead then runs a QA recheck.
