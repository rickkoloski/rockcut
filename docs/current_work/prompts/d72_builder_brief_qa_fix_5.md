# D72 builder brief: local QA fixes, round 5, and Brew Log changes (Stop 6e)

2026-12-23 · lead → builder.

## Where things are

Stop 6d is done (`c800da3c`…`1ebfffd9`). QA recheck 4 **failed** on gap 32 (must-fix) and gap 33 (minor); gaps 26–29
and 31 are fixed and the sweep is clean. Report: `docs/current_work/stepwise_results/d72_local_qa_recheck4_report.md`
(read "New gaps" and "Notes, not gaps").

Matt then reviewed the Brew Log and decided the changes below (2026-12-23, in chat with the lead). **Mock:**
`docs/current_work/reference/d72_brewlog_full_page_mock.html` (local only, git-excluded; open it in a browser,
"Proposed" sheet, "Highlight what changes"). It was built from the real page's HTML and CSS; match it.

Same rules as Stops 6a–6d (`d72_builder_brief_qa_fix_4.md`): a test per change that fails before it; a "Stop 6e" table
in the COMPLETE doc (cause or decision, change, test, commit); COVERAGE rows; **a migration committed alone, then stop
for me to run it**; your own specs only; `pnpm typecheck`; no repo-wide `mix format`; no Playwright run starting
23:00–midnight; never print trace step params; test rows deleted only by exact id. Leave `CLAUDE.md` alone (my
uncommitted backlog line).

## 1. Calc vs actual: the rule (Matt)

- **Calc** (Brew Log header OG, Effective OG, IBU calc, Color, ABV; each hop's Calc IBU) = the turn **as planned**:
  amounts with this turn's Changes and lines added on brew day; lots = the recipe's expected lot on an **unchecked**
  line, the **lots drawn** on a **checked** line. A lot pick that isn't checked yet is screen-only and doesn't count.
- **Act** (hops only, per line and total; the header's "actual") = what went in: amount used, lots drawn, actual boil
  time. Blank until checked.
- The turn screen's **Recipe expected** row is unchanged: still the batch's recipe (gap 14 / 29 rule). Only the Brew
  Log header moves. This replaces Stop 6b's choice to hold the Brew Log header at the recipe (that was the lead's
  extension of gap 14, not Matt's decision).
- **Gap 32** (an open turn's actual IBU and Brew Log % extract ignore the grist lot drawn until Finish) must be gone
  under this rule: open and finished turns with the same draws read the same, and Finish changes no number. Test it.

## 2. Brew Log header

- **"Calc OG & Effective OG (°P)"** · `9.9 • 9.9 on 10.8 brand target` (no "°P" after the numbers). With no brand
  target: `9.9 • 9.9, no brand target`.
- **IBU** (label unchanged, equation subscript stays) · `28.7 actual · 27.6 calc on 40.0 brand target` (calc per §1).
- **"Calc Color (SRM)"** · `3.1 on 5.0 brand target` (no "calc" word in the value); no target: `3.1, no brand target`.
- ABV follows §1 too.

## 3. New brand target: Effective OG (°P)  (migration)

- `brands.target_eog` (decimal, nullable), with a range check in `Brewing.Ranges` like the other targets (°P; pick a
  sane range and say what). Brand dialog and brand page, next to the ABV, IBU and SRM targets: "Effective OG (°P)".
- **Recipe editor summary** (`SummaryBar.tsx`): the Brand column shows it on the **Effective OG** row when that row
  shows, otherwise on the **OG** row (they're equal then).
- **Flag:** a recipe more than **±1.0 °P** from it is flagged the same way ABV (±0.3) and SRM (±1) are
  (`Calc` targets `off`).
- The Brew Log header uses it (§2).

## 4. Hops table

- IBU becomes two columns: a two-row header, **"IBU"** centered across both, **"Calc"** and **"Act"** centered under it,
  both header rows in the smaller (9 px) type, the two rows together one normal row tall.
- Widths: Lot / AA 26%, Hop 23%, Lb 20%, When 15%, Calc 8%, Act 8%.
- Calc filled from the start (dry hops blank); Act as each hop is checked.
- Last row **"Totals"** (was "Total IBU"): the hops' total weight under Lb (lb used where checked, the plan where not,
  the Total grist rule, dry hops included), Calc total (= header calc) and Act total (= header actual).

## 5. Amounts used, check marks, additions

- **Check marks:** once an ingredient is added (checked), its amount gets a **✓ at the left edge of the box**, the
  number right-aligned, so the ticks line up down each table: Grist Lb, Salts (each step column), Additions Amount,
  Hops Lb. Unchecked: just the plan. Totals rows: no ✓.
- **Gap 33:** the Salts table shows the amount checked (with ✓), not the plan, like the other tables ("2.5 (plan 2.0)"
  when it differs).
- **Kettle / fermenter additions:** Amount shows what was used once checked, `✓ 22.0 (plan 20.0)` like grist and hops.
  Widths: Item 36%, Unit 14%, Amount 28%, When 22%.
- **When** shows where and when from the recipe's "Min or day" column: `Kettle • 15 min`, `Ferm • day 6`; plain
  `Kettle` / `Ferm` when the recipe has no time; `Flame out`, `Whirlpool`, `Mash` unchanged. (Today
  `BrewLog.addition_when/1` shows only one half.)

## 6. Steps column (right side)

- **Remove every addition row** from the steps (sugar, process aid, spice and hop rows under Boil, Flame out,
  Whirlpool, First Wort…): `additions_at/2` in the steps. Their used amounts now live in the left-hand tables (§5).
- **Rests and mash steps:** one **"Temp / pH"** row each, a split box like "Strike temp / pH" (temp left, pH right),
  the temp target on the right; the separate "Rest pH" rows go. **The first rest gets a pH** too (today
  `brew_log.ex` adds Rest pH only `if i > 1`, from D68 §7 "Rest pH after the first"; Matt has changed that). That
  needs a `rest_1_ph` reading on the turn screen: pair each rest's temp and pH there the same way, and make sure the
  reading spec, validation and logs accept it.
- **Kettle fill table:** columns become **bbl, G-grav, G-pH, K-grav, K-pH** (gravity first, pH second, as every
  "gravity / pH" row). Values move with their headers. If the turn screen has the same fill table with pH first,
  tell me before changing it.

## 7. Fit

The sheet must still fit one Letter page for a 3-turn recipe where it did before (`brewLogFit`), and the 2-page
behavior must still work. Say what the tallest seeded recipe does now.

## Before you stop

- ExUnit and vitest green; `pnpm typecheck` and lint clean (0 errors).
- Every `d66-*` / `d72-*` spec, `d47-qa-fixes` and `recipes` green twice; plus the brand specs you touch.
- The COMPLETE doc: Stop 6e table (decisions as "Matt 2026-12-23"), Runs rows; COVERAGE rows; spec updates where the
  D68 / D72 spec text is now wrong (Rest pH after the first; the Brew Log header and hops table).
- Reply with: the commits; the gap 32 cause; the Effective OG range you chose; what the turn screen needed for the
  first rest's pH; fit results; anything for me to migrate or restart. Then I run QA recheck 5 and the full local run.
