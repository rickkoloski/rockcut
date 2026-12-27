# D72: local QA recheck 5

Same rules as `BRIEF.md` (personas, tokens, staff codes, `[TEST-TEMP]` data, seeded rows read only,
destructive steps only by exact id, sizes, progress log format, report rules). Read it again first.
**Scripts:** write and edit them with the Write/Edit tools only (no sed, no heredocs, no `rm`). Never print
a Playwright trace step title or parameters (they can carry staff codes).

Recheck 4 (`results/d72_qa_recheck4_report.md`) found gaps 32 (must-fix) and 33 (minor). The builder fixed both
(Stop 6e), and Matt also redesigned parts of the **Brew Log** and added a **brand Effective OG target**. Local was
reseeded and `auth/` re-minted for this pass; make fresh data and two fresh staff users. Your recheck-4 scripts are
in `scripts/`; reuse them. Gap 30 is backlogged: don't retest it.

**`results/progress.log` was emptied** (recheck 4 is in `progress_pass5.log`). N = 9. Number new gaps from **34**.

## What changed (check against these; Matt's decisions, 2026-12-23)

**The calc rule.** *Calc* (Brew Log header OG, Effective OG, IBU calc, Color, ABV; each hop's Calc IBU) = the turn
as planned: amounts with this turn's Changes and lines added on brew day; lots = the recipe's expected lot on an
unchecked line, the lots drawn on a checked line. A lot picked but not yet checked doesn't count (it's screen-only).
*Act* (hops, and the header's "actual") = what went in: amount used, lots drawn, actual boil time. The turn
screen's **Recipe expected** row is unchanged (still the batch's recipe). Calc OG rising after an accepted sugar
top-up is **expected** (Matt). **Gap 32:** open and finished turns with the same draws read the same; Finish
changes no number.

**Brew Log header.** "Calc OG & Effective OG (°P)" · `9.9 • 9.9 on 10.8 brand target` (`…, no brand target`
without one; no "°P" after the numbers). IBU (label unchanged) · `28.7 actual · 27.6 calc on 40.0 brand target`.
"Calc Color (SRM)" · `3.1 on 5.0 brand target`.

**Brand target.** New "Target Effective OG (°P)" on the brand dialog and brand page, range 0–40 °P. The recipe
editor's summary shows it in the Brand column (on the Effective OG row when that row shows, else the OG row) and
flags a recipe more than ±1.0 °P off it, like ABV and SRM.

**Hops table.** "IBU" centered over two columns "Calc" and "Act" (small header type, two header rows in one row's
height); Calc filled from the start, Act as each hop is checked, dry hops blank. Last row "Totals": hops' total lb
(used where checked, plan where not), Calc total = header calc, Act total = header actual. The hop name shows the
form short on the Brew Log only (**T90**, **Cryo**, **Leaf**); the lot reads "HA2 · 15.0%" (no "AA"). Widths: Lot
26%, Hop 23%, Lb 20%, When 15%, Calc 8%, Act 8%.

**Left-hand tables.** A **✓ at the left edge** of an amount once that ingredient is checked (grist Lb, salts by
step, additions Amount, hops Lb), the number right-aligned; none on totals. **Gap 33:** salts show the amount
checked ("2.5 (plan 2.0)"). Additions show what was used ("✓ 22.0 (plan 20.0)"); When reads "Kettle • 15 min",
"Ferm • day 6", plain "Kettle" / "Ferm" with no time, "Flame out", "Whirlpool", "Mash".

**Steps column.** No addition rows (sugar, process aid, spice, hops) in the steps. Each rest / mash step is one
"Temp / pH" split row with the temp target on the right; **the first rest has a pH** (on the turn screen too: every
rest now has Temp then Rest pH). Kettle fill table: bbl, G-grav, G-pH, K-grav, K-pH (gravity first). The **turn
screen's** kettle fill stays pH first (Matt). **Water (ppm)** still follows the plan (expected, not a gap).

**Fit.** Every seeded recipe's sheet still fits one Letter page; long sheets still go to 2 pages. Text that doesn't
fit its cell shrinks (down to 6 px); nothing should be cut off.

## Scenarios

| # | Recheck |
|---|---|
| T1 | Setup: your data (hops in T90, Cryo and Leaf forms with lots of different alpha, a malt with two lots of different extract, a sugar, Whirlfloc, gypsum and calcium chloride in oz, an addition with kettle minutes and one in the fermenter with a day, a recipe with three rests), a brand with an Effective OG target, two staff users with codes, batches as you need them; a fresh baseline. |
| T2 | **Calc rule + gap 32:** a turn with the malt drawn from the other lot and a hop Changed and drawn more than planned: Brew Log header Calc OG / IBU / Color / ABV and the hop Calc / Act columns, open and after Finish (identical), before and after each check; a lot picked but not checked doesn't move Calc; Recipe expected on the turn screen unchanged; an accepted sugar top-up raises Calc OG (expected). Hand-check one Calc and one Act IBU. |
| T3 | **Brew Log header + brand target:** labels and wording as above, with and without a brand target; the brand dialog / page field (save, edit, range 0–40, clear); the recipe editor's Brand column and the ±1.0 °P flag (inside and outside, with and without a fermenter addition). |
| T4 | **Hops table:** two-row header, Calc / Act, Totals row (lb and both IBU totals match the header), dry hop blank, form short (T90 / Cryo / Leaf), no "AA"; nothing cut off with the longest names you can make realistic (e.g. "Hallertau Mittelfrüh", a 16-character lot number). |
| T5 | **✓ and amounts + gap 33:** ✓ at the left edge, lined up, on grist, salts (each step), additions and hops once checked, not before, none on totals; salts and additions show the amount used ("(plan …)" when it differs); un-check removes the ✓. |
| T6 | **Additions' When:** Kettle with minutes, Kettle without, fermenter with a day, without, Flame out, Whirlpool, Mash. |
| T7 | **Steps column:** no addition rows; Temp / pH split rows for every rest including the first; the turn screen's first-rest pH field saves, logs and fills the Brew Log box; kettle fill gravity first on the Brew Log, pH first on the turn screen; readings land under the right headers. |
| T8 | **Fit and print:** one page for every seeded recipe at turns 1 and 3 and for your recipe; a 2-page sheet still paginates; print preview matches the screen. |
| T9 | **Regression sweep, then cleanup:** gap 9 live refresh (3 runs), gaps 20–29 and 31 (one check each), SG as typed, late-brew title, Undo start (gap 13's four cases), the 7092 swap, the stale sentence, slow-network Saving / Retry, 360 px no sideways scroll and phone Back. Then diff against T1, clean up (including your brand's target), and deactivate your two users by id. |

## Report

`results/d72_qa_recheck5_report.md`: per item (gaps 32, 33; each change above) as built / not / partly, with evidence;
the sweep; new gaps from 34; ids made and cleaned up; `DONE <pass | pass with gaps | fail>` last in the log.
