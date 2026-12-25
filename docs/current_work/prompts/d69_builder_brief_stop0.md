# D69 builder brief: Stop 0 (D72 carry-ins)

2026-12-24 · lead → builder.

## Read first

- **Spec (approved):** `docs/current_work/specs/d69_fermentation_spec.md`: §1, **§3**, and skim the rest so you know
  where D69 is going. **This brief covers Stop 0 only.**
- **Plan:** `docs/current_work/planning/d69_fermentation_plan.md`: "Where things are", "Stops" (Stop 0), "Risks".
- **The gaps:** `docs/current_work/stepwise_results/d72_turn_screen_COMPLETE.md`, "DEV QA recheck 1" (~1069–1075),
  and `stepwise_results/d72_dev_qa_recheck1_report.md`, GAP 13. The D72 spec
  (`specs/d72_turn_screen_redesign_spec.md`) decision 25 has the wording.

Stop after Stop 0 and report. Stop 1 comes as its own brief.

## Where and how

- Work in `~/src/rockcut` on branch **`d69-fermentation`**. It's checked out. Don't switch branches.
- **Fallback point:** make a local tag `pre-d69-2026-12-24` on the current HEAD (`ed939fc3`, the plan commit) before
  your first commit.
- **Commits:** small (`fix: D69 …` / `test: D69 …` / `docs: D69 …`), paths staged by name. Don't push, merge,
  rebase, or stash. End each message with: `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`
- **Servers:** the lead owns them (API :4002, UI :5174). If you need the API restarted, a migration run, or a
  reseed, ask; don't kill the servers.
- **DEV:** you don't touch DEV (no `fly` commands).
- **Format:** `mix format` on the files you changed only. Never repo-wide.
- **Data:** never edit or delete seeded reference rows. `docs/current_work/reference/` stays git-excluded (don't
  stage it). Tests use made-up `[SEED]` / `[TEST-TEMP]` data only.
- Never print a synthetic token. Filter `Authorization`, `Bearer`, and `token` from anything you print. Don't read
  `.playwright-auth` files from a script. Never print Playwright trace step params.
- Use scratchpad scripts instead of inline zsh arrays. Never `find /` or `find ~`; search known folders only. Don't
  edit anything outside the repo.
- **Type check:** `pnpm typecheck` (never `pnpm tsc --noEmit`, which checks no file).
- **Playwright:** run only the specs you add or change (`--no-deps`, named files). **Every Playwright run goes in its
  own herdr tab**, piped `2>&1 | tee -i <log>`, with a `~/.config/herdr/scripts/pwwatch.sh <log>` split (launch it
  by path and read the pane once: its second line must be "Failures so far"). Never a hidden background task, and
  never `> log` alone (Matt sees a blank pane). **No Playwright run starts 23:00–midnight** (Denver); after
  midnight is fine. The lead runs `--changed` at the end of this stop.
- **Don't start D69 Stop 1.** No step behaviors, fermentation tables, or screen work here.
- Oxford comma in any UI copy and docs.

## Do

1. **Gap 13 (minor): "Draft Draft 1 made · Open".** After Yes on the bittering prompt (QA's path: a turn → Boil →
   the bittering hop checked from a lot far enough off to miss the brand's target IBU → **Yes** → reload), the line
   reads "Draft Draft 1 made · Open". The draft's own label is "Draft 1", and the prompt puts "Draft" in front of
   it. D72 decision 25 says **"Draft v1.3 made · Open"**. The Turn log already reads right ("made Draft 1").
   - Find where the prompt's text is built (`rockcut-ui/src/pages/batches/turn/BitteringPrompt.tsx`, and the API
     reply that carries the draft: `production/bittering_answers.ex` / `recipes.ex` `bittering_draft`).
   - Make it name the draft by its version label as decision 25 does. Check how drafts and versions are labelled
     (D68's recipe versions) before you choose: if "v1.3" is what the draft would publish as, use that; if the
     draft has no version number until it's published, say so with `LEAD:` and propose the wording, don't guess.
     Never "Draft Draft".
   - Tests: Vitest or ExUnit for the text (the reply after Yes, and after a reload), and a case in the existing
     bittering Playwright spec (`tests/production/d72-*` or `d66-*`, whichever covers the prompt).
2. **Option B: the "(plan …)" figure on every checked boil hop.** Today a checked boil hop shows "(plan …)" only
   once its boil minutes are known (the boil has a start time); before that it reads "Boil · 60 min · planned 1.5 lb
   · 21 IBU" with no plan figure (`rockcut-ui/src/pages/batches/turn/lineText.ts`, `hopDetail`).
   - **Change:** whenever the line is checked, show the plan figure. Before the boil time is known: **"Boil · 60 min
     · 21 IBU (plan 16.8)"**, on the scheduled minutes. Once it's known: the full form, unchanged ("Added 16:21 ·
     58.7 min to flame out · 21 IBU (plan 16.8)").
   - Check where the plan figure comes from before the boil start (the turn payload's hop target / `TurnCalc`); if
     the API doesn't send it until the boil starts, send it (the scheduled minutes) and say so.
   - Tests: Vitest in `lineText.test.ts` for both states (and unchecked unchanged); one Playwright step in the D72
     lines spec.
3. **Record.** Start `stepwise_results/d69_fermentation_COMPLETE.md` from `docs/templates/stepwise_result_template.md`
   with D72's Runs table format. Fallback point at the top (the tag). A **Carry-ins** table: item, cause, what
   changed, tests, commit. `tests/COVERAGE.md` rows for any test you add. `tests/impact.ts` only if a coupling is
   new (say so if not).

## Checks

- `cd rockcut_api && mix test` for the files you touched, then the full `mix test` once if you touched the API
  (report the count; D72's last full was in its COMPLETE doc).
- `mix compile --warnings-as-errors` if you touched the API.
- UI: `pnpm typecheck`, `pnpm lint` (0 errors), `vitest`.
- The Playwright specs you changed: twice, green, at the workers their project allows; a Runs row for each run.

## Report

Commits (SHA and subject); test counts; per item one line on the cause and the fix; the wording you used for gap 13
and why; anything Stop 1 should know. Mark questions for me with `LEAD:`. Keep it short.
