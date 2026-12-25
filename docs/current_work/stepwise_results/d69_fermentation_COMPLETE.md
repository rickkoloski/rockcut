# D69: Fermentation — Complete (in progress)

**Spec:** `docs/current_work/specs/d69_fermentation_spec.md`
**Plan:** `docs/current_work/planning/d69_fermentation_plan.md`
**Branch:** `d69-fermentation` (from `develop`)
**Fallback point:** local tag `pre-d69-2026-12-24` on `ed939fc3` (the plan commit).
**Completed:** —

---

## Summary

In progress. Stop 0 (the D72 carry-ins) is done: gap 13 ("Draft Draft 1 made") and option B (the "(plan …)"
figure on every checked boil hop).

---

## Runs

Every gate run, full or partial, local and DEV: one row per run. **Misses** = specs a later run failed that the
fix loop's `--changed` didn't select. **Notes:** what the run was for, every failure, and every flaky or possibly
non-deterministic test.

| When (Denver) | Where | SHA | Workers | Projects | Passed | Failed | Flaky | Not run | Min | Reruns | Misses | Notes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 2026-12-24 22:19 | local | work tree = `6df2c031` | 4 | `production`, `d72-lines` + `d72-carry-ins` (`--no-deps`) | 17 | 0 | 0 | 0 | 1.0 | 0 | — | Stop 0 run 1: the two changed specs (15 before + the gap 13 and option B tests). |
| 2026-12-24 22:20 | local | the same | 4 | the same | 17 | 0 | 0 | 0 | 1.0 | 0 | — | Stop 0 run 2. |
| 2026-12-24 22:2x | ExUnit | the same | — | `mix test` (all) | 3,920 | 0 | 0 | 0 (1 excluded) | 4.5 | 0 | — | Same count as D72's last (3,920): one existing test extended, none added. `mix compile --warnings-as-errors` clean. vitest 872 / 872 (90 files; 868 + 4); `pnpm typecheck` clean; lint 0 errors (692 warnings, unchanged). |
| 2026-12-24 22:28 | local (lead) | `8cbbd5ff` | 4 | `pnpm e2e --changed` (full suite: `src/lib/brewDay.ts` is SHARED; a stray empty `rockcut_api_dev.db` at the repo root, no entry, was the second reason; deleted and ignored in `1fb924a8`) | 1,351 | 1 | 0 | 0 (3 skipped) | 59.9 | 0 | 0 | Results `rockcut-ui/e2e-results/20261224-222815/`. The 1: `ingredients/d63-fix-1:70` 360 px Back after deleting (batch), the known 4-worker flake (D72 Runs, 2026-12-22 21:33; task 5911). No D69 code in that page. |
| 2026-12-24 23:30 | local (lead) | the same | default | `ingredients` (`--no-deps`): `d63-fix-1.spec.ts:70` alone (5 pages × 2 widths) | 10 | 0 | 0 | 0 | 0.3 | 0 | 0 | All passed. Stop 0's local check is green. |

---

## Carry-ins (Stop 0)

| Item | Cause | What changed | Tests | Commit |
|---|---|---|---|---|
| D72 gap 13 (minor): after Yes on the bittering prompt the line read "Draft Draft 1 made · Open" | `BitteringPrompt.tsx` put "Draft " in front of the draft's label, and a draft's label is already its name ("Draft 1"). Decision 25's "Draft v1.3" can't be shown: a draft has no number until it's published, and minor or major is chosen then (`Recipes.publish/4`) | The line names the draft by its own label: **"Draft 1 made · Open"** (matches the Turn log's "made Draft 1"). A renamed draft gets "Draft" in front ("Draft Citra short made"); one published since reads "Draft published as v1.3". `bittering_drafts` on the turn screen carries the version's `status` (`BitteringAnswers.drafts/1`); the words are `bitteringMadeText` in `turn/turnText.ts` | vitest `turnText.test` "bitteringMadeText" (3); ExUnit `d72_carry_ins_test` "Yes twice at once…" (label "Draft n", status "draft", after a reload); Playwright `d72-carry-ins` "D72 gap 13…" (Yes, then a reload) | `d5b45401` |
| Option B: a checked boil hop showed "(plan …)" only once the boil had a start time | `hopDetail` (`turn/lineText.ts`) showed the plan only in the full form (with `minutes_actual`) | A checked Boil, Kettle or First Wort hop with no boil times yet: **"Boil · 60 min · 21 IBU (plan 16.8)"** on the recipe's minutes; with times, the full form unchanged. The API already sent `planned_ibu` before the boil starts (`TurnCalc.hop_ibus/4`, the recipe's minutes): **no API change**. Whirlpool and hop stand lines are unchanged ("Whirlpool · 20 min · planned 1 lb · 17.8 IBU") | vitest `lineText.test` "D69 Stop 0 (option B)…"; Playwright `d72-lines` "option B…" (checked before the boil, then the boil a minute back and a reload) | `6df2c031` |

`tests/COVERAGE.md`: a new D69 section with both rows. `tests/impact.ts`: no new coupling (`pages/batches/turn/**`
already selects `d72-carry-ins` and `d72-lines`; `production/**` selects the production specs). The test helper
`regression/production/need.ts` takes an optional `bittering` on a brew-day hop line.

---

## Deviations from Spec

- Gap 13's wording: "Draft 1 made · Open", not decision 25's "Draft v1.3 made · Open" (see Carry-ins). For the lead.

---

## Follow-Up Items

- [ ] D69 Stop 0 carry-in still open: Matt's Samsung tablet check (alarm sound, vibration, wake lock) on DEV during
  D69's gate.

---

## Notes

- Stop 1 onwards: to come.
