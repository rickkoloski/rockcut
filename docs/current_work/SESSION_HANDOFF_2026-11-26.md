# Session handoff, 2026-11-26 (written 2026-11-25, ~23:50)

## Where things stand

- **Prod:** `v2026.11.25` (D63), unchanged. Rollback refs in `SESSION_HANDOFF_2026-11-25.md`.
- **D68 recipes is in build.** Branch **`d68-recipes`** (from `develop` @ `78756c0`), **local, not
  pushed**. Commits:
  - `9d8fd37` spec (approved), `ab0b9d7` plan, `5e7e9e8` Stop 0 brief, `bda5772` spec update +
    Stop 0b brief.
  - **Stop 0** `3c394d2`..`0e4647a` (8): Use order button + ingredient-name links, db_connection
    2.10.3 (+ telemetry 1.4.3), formulas "Recipe not found" (per call, 200 batch kept), "Product not
    found", OfferDialog waits for categories, T9 and P26 waits, d63-stop-2 180 s limit, COVERAGE.
  - **Stop 0b** `0d0bf55`..`03705b9` (4): the brewhouse device **views** the Ingredient Library, Use
    order, brinks / Strain Types and purchasing; every write still 403; other devices refused.
  - Both reviewed by the lead and accepted. ExUnit 3,160 (two seeds), builds clean, lint 8 old.
- **Local API** was restarted for the dependency change (it's running, :4002; UI :5174).

## Next

1. **Full local Playwright run** in its own herdr tab (`2>&1 | tee` + pwwatch split; not before a
   midnight crossing). Stop 0/0b only ran their own specs.
2. If green: write **Stop 1** (data + `Recipes.Calc`, plan "Shape" and "Stops") as a new section of
   `docs/current_work/prompts/d68_builder_brief.md`, prompt the builder, watch it.
3. **Matt, on DEV later:** the Use order long-press drag on a phone.

## Key files

- Spec `docs/current_work/specs/d68_recipes_spec.md` (§2 decisions, §4.7 UDM mapping, §14 answers).
- Plan `docs/current_work/planning/d68_recipes_plan.md`.
- Brief `docs/current_work/prompts/d68_builder_brief.md` (Stop 0, Stop 0b).
- **Local only, never commit:** `docs/current_work/reference/` — `Recipes Current.xlsx`,
  `recipe_editor_mockup.html` (published privately: https://claude.ai/artifact/NFYr5wC8jFM2rGwx69B8hT,
  shows Galactic, opens on Brew Log layout B), later `d68_recipes_import.json`.
- PortableMind: **Recipe Calculator Equations (D68)**, file #6044 in `/rockcut/specs` (mirrors spec §5;
  update both together).

## Notes

- Matt's decisions from this session are all in the spec; the memory note `rockcut-d63-recipes-scoping`
  has the history. New standing rule: **Oxford comma** in all copy, specs and briefs.
- Builder (w1:p4): `/clear`ed at the end of this session. Pane names survive `/clear`.
- `fly` session expired this session; `! fly auth login` before any prod/DEV read.

## Update, 2026-11-26 ~02:15 (lead, before a usage-limit stop)

- Full local Playwright after Stop 0/0b: **green** (557 passed + production-chain rerun 766/766; the
  first pass's 2 Gantt failures were seed dates across midnight → reseeded).
- **Stop 1 brief** committed `7c9a663` (lead decisions: retire old recipe API+UI now; brew turn
  `recipe_version_id` nullable; all brands → Ale, import places lagers; one IBU equation select).
- Builder **finished Stop 1** (~02:13): dev DB migrated, API restarted. Its report and **16 LEAD notes**
  are in the builder pane (w1:p4). **Next: review them.** Key: note 1 (RC 2026 is a guess, check vs
  Galactic 22.7), note 5 (whirlpool hops with a hop stand: followed decision 31, not §5.3's wording),
  note 9 (Amylo 5 g/bbl, aids found by ingredient name), note 16 (tsc e2e error in d68-stop-0.spec.ts:168
  from Stop 0). Lint 8 → 3. Then the full Playwright run, then Stop 2.

## Update, 2026-11-26 ~10:55 (lead)

- Stops 1, 2, and 3 done and accepted, each with a fix round; full local Playwright after Stop 3:
  **1123 passed, 1 skipped**. Briefs in `prompts/d68_builder_brief.md` (Stop 1 … Stop 4).
- **Stop 4 brief committed (`c25cc9c`), NOT sent: Matt said "ask before sending stop 4".** Plan when he
  says go: `/clear` the builder (its context is very large), then prompt it with the Stop 4 section
  (written to stand alone).
- Then Stop 5 (import, the `:workbook` check: verifies RC 2026, Tinseth, Modified against the 19
  recipes), Stop 6 (COVERAGE, gates, QA).

## Update, 2026-11-30 ~10:25 (lead)

- Matt OK'd Stop 4; builder `/clear`ed, then Stop 4 done + fixes (`f8f2298` … `c034d15`), accepted.
  Full local Playwright on Stop 4 running (tab "D68 S4 PW full").
- **D66 carry-in:** the app-kept `whirlpool` recipe step stores whirl + rest as one sum (20 + 20 = 40).
  The Brew Log reads the effective values from Calc instead (Stop 4 fix 1). When D66 builds a brew
  turn's actual steps from `recipe_steps`, split whirl and rest (or read Calc) first.
- **Stop 5 (import) brief: ask Matt before sending** (as for Stop 4).

## Update, 2026-11-30 ~11:55 (lead)

- Stop 4 fully green: production-chain rerun 798/798 after `fb22686` (d47-qa-fixes "1 day" plural).
- Matt OK'd Stop 5; builder `/clear`ed and prompted with the Stop 5 section (`75a83da`). Next: review,
  then the lead's workbook → JSON script and the `:workbook` check.

## Update, 2026-11-30 ~12:30 (lead)

- Stop 5 done (`062f05c` … `b0b1b5f`), importer tests 11/11. Lead's local scripts (git-excluded, in
  `reference/`): `xlsx_read.py`, `d68_workbook_to_json.py` (name mapping; refuses unmapped names),
  `d68_calc_copy.exs` (imports into a dev-DB copy, dumps Calc), `d68_solve_eff.py` (efficiency so OG
  matches the sheet), `d68_expected_ibu.py` (independent clock-time Modified Tinseth). The import JSON
  is written; every name resolved; all 19 OGs match (≤ 0.03 °P; Crusher target yield 14 = 7 wort + 7
  water, diluted OG 7.47).
- **`:workbook` check found a Calc bug:** Modified Tinseth used stretched time, 30–55 % high on all 19
  (Galactic 33 vs the spec's 21.3). Stop 5 fixes brief `e1670fc` + `e50b374` (clock-time integral;
  whirlpool hops with a hop stand per decision 31); spec §5.3 `63216b8`; PortableMind #6044 updated.
  Builder working on it. Then rerun `mix test --only workbook`.
- **Before DEV/prod import:** the 11 existing brand names in the JSON are guesses from the workbook
  (Altruism, Controlled Burn, CCY, Chaos Canyon, Canyon Crusher, Galactic Portal, Goblin Forest, Munich
  Helles, Interference IPA, Enos Pils, Tyndall Porter): check against prod (`fly auth login`), or the
  importer creates duplicates.
