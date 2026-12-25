# D72 builder brief: Stop 0 (D66 DEV QA carry-ins)

2026-12-22 · lead → builder.

## Read first

- **Spec (approved):** `docs/current_work/specs/d72_turn_screen_redesign_spec.md`: §1, §2 (decisions 22,
  25–30, 33, 34), **§3**, §7.2, §8, §16 (L10, L13). Skim the rest so you know where D72 is going; **this
  brief covers Stop 0 only**.
- **Plan:** `docs/current_work/planning/d72_turn_screen_redesign_plan.md`: "Where things are", "Shape"
  (Pitch weight, Bittering answer, Log sentences, 7092), "Stops" (Stop 0), "Risks".
- **The gaps:** `docs/current_work/stepwise_results/d66_dev_qa_report.md` (GAPs 1–10: path, expected,
  observed, repro) and `d66_brew_day_COMPLETE.md`, "DEV gate" (the task numbers).

Stop after Stop 0 and report. Stop 1 comes as its own brief.

## Where and how

- Work in `~/src/rockcut` on branch **`d72-turn-screen`**. It's checked out. Don't switch branches.
- **Fallback point:** local tag `pre-d72-2026-12-22` → `b2c3edca` (the spec and plan commit).
- **Commits:** small (`fix: D72 …` / `feat: D72 …` / `test: D72 …` / `docs: D72 …`), paths staged by name,
  the PortableMind task number in the subject or body. Don't push, merge, rebase, or stash. End each message
  with: `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`
- **Servers:** the lead owns them (API :4002, UI :5174). If you need the API restarted, a migration run on
  the dev DB, or a reseed, ask; don't kill the servers.
- **DEV:** you don't touch DEV (no `fly` commands).
- **Format:** `mix format` on the files you changed only. Never repo-wide.
- **Data:** never edit or delete seeded reference rows. Never commit or paste recipe data; the files in
  `docs/current_work/reference/` stay git-excluded. Tests use made-up `[SEED]` / `[TEST-TEMP]` data only.
- Never print a synthetic token. Filter `Authorization`, `Bearer`, and `token` from anything you print.
  Don't read `.playwright-auth` files from a script.
- Use scratchpad scripts instead of inline zsh arrays. Never `find /` or `find ~`; search known folders
  only. Don't edit anything outside the repo.
- **Type check:** `pnpm typecheck` (never `pnpm tsc --noEmit`, which checks no file).
- **No full-suite Playwright runs.** Run only the specs you add or change (`--no-deps`, named files); the
  lead runs `--changed` and the full run at the end of this stop.
- **Don't start the turn screen redesign.** No layout, stage, timer, or alarm work here; that's Stops 1–3.
  Where a fix touches `TurnPage.tsx`, keep it small so Stop 1's split stays a pure move.
- Oxford comma in any UI copy and docs.

## Do

### A. Must-fix (block the release)

1. **7092 first: a hop swapped with Change… keeps the old hop's name.** QA (GAP 2): turn screen → an
   unchecked Hop B Whirlpool 20 min line → Change… → Hop: Hop A → Save → Check. The PATCH sends Hop A's
   `ingredient_id` and the check draws Hop A's lot, but the line keeps `name` "Hop B"; History says Hop B;
   the batch page counts the used against Hop B; other batches' Need and the Gantt flags label their Hop A
   line "Hop B".
   - **Fix:** `BatchCopy.change_line/4`: when `ingredient_id` or `product_id` changes, set the line's name
     (and form and anything else derived from the ingredient or product) from the new one **in the same
     changeset**. Then find every place that groups or labels by the line's stored name (`planning/need.ex`,
     `batch_page.ex`, `turn_brew_log.ex`, the flags, History) and make it key by id and name from the
     ingredient/product. Say what you found.
   - Find why it leaked into **other** batches (a shared cache, a name-keyed map in Need, or a shared row?)
     and fix the cause, not just the label.
   - **Repair:** `RockcutApi.Release.repair_line_names/1` (`dry_run: true` default; returns the rows it
     would change): batch copy lines whose stored name doesn't match their ingredient/product. Idempotent;
     only those rows. Run it on the local dev DB through me (ask).
   - **Tests:** ExUnit for QA's repro end to end (line, History, planned/used, Need for this and another
     batch, flags, Brew Log all say Hop A; Hop B's used unchanged), and for the repair (dry run lists a
     seeded mismatch; the real run fixes it; a second run changes nothing). A Playwright test for the
     screen path.
2. **7093: one pitch weight, everywhere.** QA (GAP 6): the Pitch form gives 49 lb (YB4 at 1,500 M/mL) but
   the turn screen's Pitch yeast target row and the Brew Log show 36.6 lb (the recipe's nominal 1,000
   M/mL via `c.yeast.slurry_lb`, `recipes/brew_log.ex` ~315).
   - **Add** `Recipes.Ledger.pitch_for_planned/2` (or a better-named function in the same place) returning
     `{:weight, lb, info}` (brink with a count on or before the pitch day: cells needed ÷ count × 8.8
     lb/gal, rounded to 0.5 lb; reuse `pitch_needed/2`), `{:units, n, product}` (a yeast lot: from the
     product's pitch size), `:count_needed` (a brink with no count), or `:selection_needed` (none).
   - **Use it** in the turn screen's target row, the Post Boil / Pitch section's displayed weight, and the
     Brew Log's pitch row. The planned source columns arrive in Stop 4, so for now the source is the brink
     or lot the batch already pitched or the Pitch form has chosen; with none, show "Selection needed" (the
     sheet prints that text). **No path may still use `slurry_lb` for the weight to pitch.**
   - **Tests:** ExUnit for each of the four results and that the Pitch form, the turn screen's target and
     the Brew Log agree for a brink with a count (QA's numbers: 31,464 billion cells at 1,500 M/mL → 49 lb).

### B. Should-fix

3. **7094: the bittering prompt answered once.** QA (GAP 1): Yes twice made two drafts (1008, 1009); No
   hides it only until a reload.
   - Migration `brew_turn_bittering_answers` (turn, batch line, answer `yes`/`no`, draft recipe version id,
     by, device, at; unique turn + line). Yes runs `Recipes.bittering_draft/3` in the same transaction and
     stores the version id; a repeated Yes (double tap, two people) returns the stored draft. No stores
     `no`. `TurnCalc`'s `bittering_default` is not offered for a turn + line with an answer.
   - Both answers write a turn event (spec decision 26): "Bittering default: made draft v1.3 (Hop A 2 lb,
     was 1.5 lb)" / "Bittering default: kept 1.5 lb".
   - UI: after Yes the prompt shows "Draft v… made · Open" (link to the draft); after No it's gone, also
     after reload. Keep it where it is today; Stop 2 moves it under the hop line.
   - ExUnit: Yes twice concurrently → one draft; No survives a reload; people only (device 403, as D66).
4. **7095: Make a draft without scaling.** QA (GAP 5): 380 → 354.67 lb; Whirlfloc 14.93 tablets. The
   decision is **no scaling** (D66 spec §4.2 and L14 are already updated): the draft gets the turn's used
   amounts as recorded. `each` lines stay whole numbers. ExUnit with QA's numbers (380 stays 380,
   Whirlfloc 15 stays 15).
5. **7096: Link a source never replaces a recorded pitch silently.** QA (GAP 8): a No-record pitch of 20 lb
   → Link a source → a bricks lot: "How many" prefilled with 1, the pitch became "1 bricks" and pitched
   cells dropped from 8,603 billion to 0.
   - Per spec L13: the dialog says what will be recorded, asks the amount **in the source's unit with no
     number filled in** (required), and keeps the recorded cells unless the brewer changes them. A brink
     source in lb keeps the recorded lb as today.
   - ExUnit for the API (cells kept; amount required for a unit lot); Playwright for the dialog.

### C. Minor

6. **7097, 7098, 7101: one sentence writer.** Add `RockcutApi.Production.TurnSentences` and route every turn
   event's sentence through it: the turn's History (`BrewDay`), the batch page's Log (`batch_log.ex`), and
   the 409 stale sentences in `brew_day_controller.ex` (~861, ~873). (Stop 1's Turn log stage will read it
   too.)
   - **7097:** change events keep the before and after of each field they changed (amount, unit, lots and
     their amounts, ingredient/product, minutes; Added at arrives in Stop 2). The sentence names only what
     changed (spec decision 27): "Changed Hop A lot: HA1 + HA2 → HA2 (1.5 lb)", "Changed Hop A: 1.5 → 2 lb
     (HA2)", "Changed Hop A: 1.5 lb HA1 + HA2 → 2 lb HA2". A change that changes nothing writes **no**
     event. Old events without the new detail keep their old sentence.
   - **7098:** migration `brew_turn_readings.decimals` (nil = as stored); the reading write records the
     digits typed after the point (°P and anything else typed as a decimal). History, the batch Log and the
     Brew Log show °P as typed (14.22 stays 14.22, 14.2 stays 14.2). Readings already stored: as today.
   - **7101:** the `stale_line` 409 names the line's **newest** event (any kind) and its time: "Jake Brewer
     changed this line at 22:00. It shows what it is now." (today it says "checked" with `checked_at`).
     The reading 409 already works; keep it.
   - ExUnit per sentence form (lot only, amount only, both, no-op → no event; °P 14.22 / 14.2; stale after a
     change and after a check). Update any D66 test that asserted the old wording.
7. **7099:** the brewhouse device's batch page doesn't show the Recipe button (the API already refuses).
   Playwright as `breweryDevice`.
8. **7100:** phone and browser Back with **Edit Batch** open closes the dialog and stays on the batch page,
   as Add note, Make a draft, Add yeast, and Link a source already do (reuse their Back handling).
   Playwright at 360 px and desktop.
9. **Gantt numbering sentence:** `pages/production/Gantt/BatchDialog.tsx` ~372–378 says "the real number is
   set when brew day is checked off"; D66 numbers the batch at Start turn 1. Reword both branches (parent
   and part) to match. Check the D66 code for where the number is set before you write the sentence.
10. **"Show Brew Log" clipped at 1366 px:** the batch page's Turns table (`BatchRecipeSection.tsx` ~276 or
    wherever the Turns table lives). Nothing clipped at 1366 and at 360 px (Playwright at both widths).

### D. Record

11. **`stepwise_results/d72_turn_screen_COMPLETE.md`:** start it from
    `docs/templates/stepwise_result_template.md` with D66's Runs table format. Fallback point at the top
    (tag `pre-d72-2026-12-22` → `b2c3edca`; the DEV snapshot goes in before the first DEV deploy). A
    **Carry-ins** table: task, what changed, tests, commit.
12. **`tests/impact.ts`:** couplings for the new pieces (`TurnSentences` ↔ the batch page Log and turn
    History specs; the pitch weight ↔ the Pitch form, turn screen and Brew Log specs), `source: 'D72'`, a
    one-line `why`. Self-checks green; show `pnpm e2e --changed --dry-run` for a change in
    `batch_copy.ex`.

## Checks

- `cd rockcut_api && mix test` for the files you touched, then the full `mix test` once (report the count;
  D66's last was 3,757).
- `mix compile --warnings-as-errors`.
- UI: `pnpm typecheck`, `pnpm exec vite build`, `pnpm lint`, `vitest`.
- The Playwright specs you added or changed: twice, green, at `--workers=4` where their project copies.
- Rows in the Runs table for each run.

## Report

Commits (SHA and subject); ExUnit, vitest and Playwright counts; per item what you changed (one line each);
for 7092, the cause of the leak into other batches and every place you switched from name to id; the repair's
dry run output on the dev DB (after I run it); the `impact.ts` entries and dry-run output; anything that
surprised you or that Stop 1 should know. Mark questions for me with `LEAD:`. Keep it short.
