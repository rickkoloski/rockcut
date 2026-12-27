# D67 builder brief: Stop 0 (carry-ins)

2026-12-09 · lead → builder.

## Read first

- **Spec (approved):** `docs/current_work/specs/d67_planned_need_spec.md`: §1, §2 decision 16, **§3**, §12,
  §16. Skim the rest so you know where D67 is going; **this brief covers Stop 0 only**.
- **Plan:** `docs/current_work/planning/d67_planned_need_plan.md`: "Where things are", "Planned need: one
  pure module, one read" (the **Budget** bullet), and "Stop 0 details".
- **D71 record** (`stepwise_results/d71_per_worker_users_COMPLETE.md`): DEV's slow changed-range fetch
  (6.5–7 s, "found, not fixed") and probe 9 (`Schedule.load/3` reads in one transaction).
- **D70 spec / `impact.ts` header:** the coupling rule (the deliverable that adds a coupling adds its entry
  in the same PR).

Stop after Stop 0 and report. Stop 1 comes as its own brief.

## Where and how

- Work in `~/src/rockcut` on branch **`d67-planned-need`**. It's checked out. Don't switch branches.
- **Fallback point:** local tag `pre-d67-2026-12-09` → `c89ad64`.
- **Commits:** small (`fix: D67 …` / `feat: D67 …` / `test: D67 …` / `docs: D67 …`), paths staged by
  name. Don't push, merge, rebase, or stash. End each message with:
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`
- **Servers:** the lead owns them (API :4002, UI :5174). If you need the API restarted or a reseed, ask;
  don't kill the servers.
- **DEV:** you don't touch DEV (no `fly` commands). The lead takes the DEV measurements with Matt's OK.
- **Format:** `mix format` on the files you changed only. Never repo-wide.
- **Data:** never edit or delete seeded reference rows. Never commit or paste recipe data; the import file
  and the workbook in `docs/current_work/reference/` stay git-excluded. Tests use made-up `[SEED]` /
  `[TEST-TEMP]` data only.
- Never print a synthetic token. Filter `Authorization`, `Bearer`, and `token` from anything you print.
  Don't read `.playwright-auth` files from a script.
- Use scratchpad scripts instead of inline zsh arrays. Never `find /` or `find ~`; search known folders
  only. Don't edit anything outside the repo.
- **No full-suite Playwright runs.** Run only the specs you add or change (`--no-deps`, named files); the
  lead runs `--changed` and full runs.
- Oxford comma in any UI copy and docs.

## Do

1. **6285: Edit Batch without a batch number.**
   - `rockcut-ui/src/pages/batches/BatchFormDialog.tsx` (opened from `BatchDetail.tsx`) and the API path it
     saves through stop requiring `batch_number` for a **planned** batch and a **split part**. A planned
     batch shows its P-number (an unbrewed pencilled one its X-number), a split part its part label
     (`#40.1`), read-only where the number field was. The number is required only once the batch is
     brewed.
   - Check the server side too: if the changeset or controller requires `batch_number` on update, make it
     conditional the same way, with a 422 sentence when a brewed batch has none. Don't change how the
     Gantt assigns numbers on brew day.
   - **ExUnit:** update a planned batch and a split part with no number (ok); a brewed batch with none
     (422).
   - **Playwright:** one spec (or tests in the existing batches spec) that edits a planned batch and a
     split part from the old Edit Batch and saves. `[TEST-TEMP]` batches of its own, cleaned up; worker-safe
     (D71 rules; `production` runs at 4 workers).

2. **Schedule fetch: measure, then fix what dominates.**
   - Add timing to the schedule read by part: the queries (as a group, and the slowest few by name),
     `Flags.compute/2`, and JSON building in `json_helpers.ex`. Log one line per request at `:info` (or a
     `Server-Timing` response header, or both), off by default in prod and on in dev and DEV, behind one
     config switch. No params, tokens, or user data in the line beyond the date range and counts.
   - **Locally:** after a reseed (ask me), measure a first load and a **changed date range** on the Gantt
     (the D71 case), 5 times each; report the median and worst for each part.
   - Fix what dominates (likely candidates: a query that runs per batch or per step, a missing index, flags
     recomputed per batch, JSON walking the world more than once). Keep one transaction (D71 probe 9) and
     the same response shape; existing ExUnit for the schedule and flags must pass unchanged. If the fix
     needs a migration (an index), it's allowed; say so.
   - Measure again the same way. Record **before / after** in the COMPLETE doc (see 5).
   - Tell me when it's ready for the DEV measurement; I'll deploy and take DEV's numbers. Those numbers,
     not the local ones, set the **Stop 4 budget** (+20 %).

3. **DEV reseed timeout.** `Release.seed_synthetic()` (`seeds/synthetic.ex` `setup/1` ~282) runs cleanup,
   personas, staff codes, board settings, and the whole scenario in **one** `Repo.transaction`, which goes
   over DEV's 15 s limit after a full DEV run.
   - Split it into stages, each in its own transaction (for example: cleanup of `[TEST-TEMP]` and old
     scenario rows; personas and devices; staff codes, tokens, and board settings; the scenario, split
     further if it's the slow part). Each stage must leave the DB usable if a later one fails, and the
     whole setup must stay **idempotent** (run twice, same result). If a split is unsafe somewhere, a
     per-call `timeout:` for that transaction only is the fallback; say which and why.
   - Time each stage locally on a DB **after** a full-ish run (I'll leave you one, or run the `production`
     project once to create rows). Log stage timings at `:info`.
   - ExUnit: setup twice is idempotent; a failure in a later stage (inject one in the test) leaves earlier
     stages committed and a rerun finishes cleanly.
   - Add a short note to `rockcut-ui/tests/RUNNING.md` (stages, and what to do if one fails).
   - PortableMind task **6710**; put the number in the commit subject or body.

4. **`tests/impact.ts`.**
   - **recipes ↔ production:** batches will carry a recipe version (Stop 2), so changes to the recipe
     area run the production specs that read recipes, and production changes run the recipes specs that
     read batches. Add both directions now, with `source: 'D67'` and a one-line `why`.
   - **ingredients ↔ production:** planned need reads stock, lots, and the use list (Stop 4). Add both
     directions.
   - Keep the self-checks green (the file's own test / `--dry-run`). Show me `pnpm e2e --changed --dry-run`
     output for a change in `recipes.ex` and one in `inventory.ex`.
   - Couplings for new spec folders come in the stops that add them.

5. **`stepwise_results/d67_planned_need_COMPLETE.md`:** start it from
   `docs/templates/stepwise_result_template.md`, with the Runs table in D70's format (when, where, SHA,
   workers, projects, passed, failed, flaky, not run, minutes, reruns, misses, notes). Put the fallback
   point at the top (tag `pre-d67-2026-12-09` → `c89ad642a9e186f25030638bb5e87a094c0a84b7`; the DEV snapshot
   goes in before the first DEV deploy). Add a **Schedule read timings** table (where, case, part,
   median, worst, SHA) and a **Reseed stages** table. Leave the other sections as stubs.

## Checks

- `cd rockcut_api && mix test` for the files you touched, then the full `mix test` once (report the
  count; D71's count is in its COMPLETE doc).
- `mix compile --warnings-as-errors`.
- UI: `pnpm tsc --noEmit`, `tsc -p tsconfig.e2e.json`, and lint (only the 3 known `react-hooks` errors
  from D70; no new ones).
- The Playwright specs you added or changed, at `--workers=4` where they're in `production`: twice, green.
- Rows in the Runs table for each run.

## Report

Commits (SHA and subject); ExUnit and Playwright counts; the timing table before/after, and what the fix
was and why it dominated; the reseed stages and their times; the `impact.ts` entries and the dry-run
output; anything that surprised you or that Stop 1 should know. Keep it short.
