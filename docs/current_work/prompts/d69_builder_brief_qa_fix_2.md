# D69 QA fix 2 (local QA recheck 1)

The QA recheck (`stepwise_results/d69_local_qa_recheck1_report.md`; read each gap's path, observed and repro there)
found gaps 1 (not fixed), 17, 18, 19, 20 and 21, plus some observations. The lead's triage is below. One commit per gap
or close group, and for every **Fix** an ExUnit and/or Playwright test that fails before the fix and passes after.
Record it in the COMPLETE doc as a "QA fix 2" section with a Runs row, as in QA fix 1.

The rules are the same as in the stop briefs: no push, merge, rebase, stash, or checkout. Write any migration, stop, and
ask the lead to run it. Every Playwright run goes in its own herdr tab with `tee -i` and a pwwatch split. No full run
starts 23:00–midnight Denver. Reseed before a full run that starts on a different date from the last seed (QA fix 1's
gantt failures).

## Must-fix

1. **GAP 1 and GAP 17: a retried Check (same `client_id`) → HTML 500** `KeyError … :id not found in
   #Ecto.Association.NotLoaded<association :checked_by …>`. The dedupe path builds its answer from a check that has
   no preloads. A retry with the same `client_id` must answer as the first save did: 200 with the stored check(s),
   lines shown ✓, and no "Something went wrong". This holds for a single line and for a 2- or 3-line group, and
   nothing may be written twice. Pass 1's single-line retry answered 409, and the brief asked that a retry write
   nothing new. A 200 replay is better, because the screen then shows saved, not a conflict. If you keep a 409,
   the screen must treat it as saved. Also: **no route on the fermentation controller may return an HTML 500 page.**
   Add the JSON fallback (a 500 with a sentence, as other API controllers do) if the controller lacks one. Look for
   the same unpreloaded-replay pattern on corrections, readings, Set FG, notes, and Add to pitch, and fix any you
   find. Tests: ExUnit for a replayed single line, a replayed 3-line group, and a replayed correction. Playwright:
   a dropped first response on a group Check, on both desktop and the device, ends showing ✓. Add a Miss row for
   why QA fix 1's retried-group test didn't catch it.
2. **GAP 19: Split drops the batch's + Add addition lines.** Added lines belong to the batch (decision 43). On a
   split, they must split by share onto the parts exactly as the recipe lines do (planned need, board cards, Gantt
   links), including any that are already checked. A checked one stays on the parent's record (Log and history),
   and only the unchecked remainder splits. Say what you chose and why. **Undo split** must bring back both the parent's
   lines and every line added on a part (sum the parts' lines back onto the parent, or keep each part's added line
   as a parent added line). Undo dropping #50.1's Coriander +1 oz is part of this gap. Tests: ExUnit for split
   then undo, with added lines on the parent and on a part. Playwright: split a batch with an added dry hop, and
   both parts' screens and the board show the halves.

## Should-fix

3. **GAP 20: the 409 for two tabs correcting one line.** The sentence must name the most recent action on the line
   ("Jake Brewer changed this line to 2 lb at 01:21."), and the dialog must refresh to what is stored when it shows
   the 409. Don't keep the stale "✓ 2.5 lb". Tests: ExUnit for the sentence, and Playwright with two pages.

## Minor (fix; they're small)

4. **GAP 18:** the batch page Summary's FG uses the same 3 dp rounding as Targets and the list. Only the FG box shows
   the typed value.
5. **ABV format:** use one format everywhere. "6.0 %" (one decimal) is in the FG box and Readings, and "6 %" is in
   the Log, Targets, and Summary. Pick the one most places already use, and use the same helper everywhere.
6. **eOG Log line names only one fermentable** when one group check raised eOG with two (dextrose and mango). Name
   every fermentable in that check.

## Not gaps or check only

- **GAP 21 (no FG and ABV on the Dashboard):** not a gap. Matt's decision switched the Dashboard's *existing*
  columns (OG and Ferm Start) to the ledger. He didn't add columns. The QA brief's wording overstated it. No change.
- **A split part's status is "planned" while its parent is fermenting:** check whether this was already true
  before D69 (develop's split code). If it was, list it in the COMPLETE doc as pre-existing, with no change. If D69
  caused it, fix it.
- **Checking a step's lines on another day moves the step's done date to that day:** expected (done is when it was
  done). No change.
- **Bittering "Draft 1 made · Open":** QA couldn't reach it twice. Its notes are in "Couldn't test or reach". Write
  the exact steps that reach it on the seed (batch, lot, target IBU, and what to tap), naming the Playwright test
  that covers it, so the next recheck can follow them. If no test covers it, add one.

## When done

mix test, vitest, typecheck, lint, the targeted d69-* and d72-* Playwright specs twice, then `pnpm e2e --changed`
(reseed first). Report: per gap, Fixed with its commit and test, or your reason. Stop.
