# D69 DEV fix 3 (DEV QA gaps)

You're the builder on `d69-fermentation` in `~/src/rockcut`. D69 (the Fermentation screen) passed the local gate and
local QA. On DEV:

- The DEV gate ran with DEV fixes 1 and 2. Those were test-only, and their commits are on the branch: `dbb4341b`,
  `b3d78881` and `46cd213f`.
- The independent DEV QA pass ran on `e698992` and came back **fail**. Read its report first:
  `~/src/rockcut-d69-devqa/results/d69_dev_qa_report.md`. Each gap there has its path, the expected and observed
  behavior, and a repro.
- The record so far is in `docs/current_work/stepwise_results/d69_fermentation_COMPLETE.md`, and the spec is in
  `docs/current_work/specs/d69_fermentation_spec.md`.

**DEV is claimed and QA's data is on it. Don't touch DEV:** no `fly`, no `E2E_TARGET=dev`, no deploy, no push. Work
locally only. The lead redeploys.

## Fix all nine (Matt, 2026-12-26)

| Gap | Size | Fix |
|---|---|---|
| 1 | must | **A fermentable addition with no extract set must not lower eOG.** Today `Fermentation.OG.addition_row/2` (`og.ex:243`) always adds the addition's lb to `add_lb` (the mass), while `Calc.extract` treats a nil `extract_pct` / `brix` as 0, so the addition acts like water: 10 lb took 14.48 → 14.45 °P. A *nil* extract (or nil Brix for fruit) is unknown, not zero. Such an addition adds **neither extract nor weight**, so eOG is unchanged. The screen's line and Targets, and the Log, say so in plain words, e.g. "no extract set, so eOG is unchanged", with a way to the product. A real 0 (typed) still counts as typed. Setting the extract later recomputes back to the addition's day, as it already does. **And (Matt): the Add product dialog for sugars gets the "Extract (% FGDB)" field that Edit has, and fruit gets Brix if Add lacks it.** Check which other Add paths create sugar/fruit products (Ingredient Library, + Add addition's new-product path if any) and give them the same field. |
| 11 | must | After a sugar is checked past Set FG, the batch page Summary says "ABV now 6.4 %" and the API has `abv_now`, but **the Fermentation screen's FG box** still says "FG 3.1 °P · 6.3 % ABV" with no hint. QA fix 1 (`1dbce7af`, `d56ca829`, the COMPLETE doc's row "6 (should) ABV stale after a sugar") meant the FG box to say "ABV now … · Change… to update". Find why the local test passes and DEV doesn't. QA's repros: B, a check, then a correction 4 → 8 lb; D, one 4 lb check. Possibly the correction path, a cached screen payload, or the live refresh. Fix it, with a test on the path that failed. The Batches list and Targets keeping the stored ABV until FG is set again is **by design** (lead decisions 5_2): leave those, but make sure Targets doesn't contradict the FG box without a hint. If it does, show the same "ABV now" hint. |
| 6 | should | On a 360 px phone, the titles in the dark today and Next boxes are wider than their boxes and overlap. They must wrap or ellipsize inside their own box and stay readable. Also check 390 and 412. |
| 8 | should | Save reading, Set FG and Add note show no "Saving…" / "Saved" on a slow network. Give them the same Saving→Saved line Check has (D72's pattern), kept through the live refresh as the existing rules say. |
| 3 | minor | The Log line for a corrected Added at drops the date ("added at: 17:04 → 10:00" for a 7-day move). Show the date whenever the date changes, or always. |
| 4 | minor | PDH and FDH checked off on the same day merge into one "Primary dry hop · 5 hops" group, with hops listed twice. Each step's lines stay under their own step's group. |
| 7 | minor | Phone: Set FG / Change FG's "Last readings" table is cut off at the right (ABV, Atten. and By hidden). Make it fit or scroll inside the dialog. And "The last two readings differ by 0.000 SG" for a 0.1 °P difference: show enough precision (or the °P difference) so a real difference isn't rounded to 0. |
| 9 | minor | "Not saved · Retry": Retry is plain text in a `<div>`. Make Retry a real button that retries the same save, with the same client_id, so it writes once. |
| 12 | minor | An overdue line whose lot is partly in the Warehouse shows "[TEST-TEMP] QWH-A + [TEST-TEMP] QWH-A · 5 lb": the same lot twice, with no Warehouse word. Show the lot once, and say what the Gantt flag and the card say (e.g. "3 lb in the Warehouse, not ready to use"). |

**Not gaps (no change):**
- Gap 2, no FG or ABV on the Dashboard: Matt's decision, the same as local gap 21.
- Gap 5, Collapse navigation at 30 × 30: already in the D72 backlog.
- Gap 10, no Substitute… on a hop Short card: the spec offers Substitute… for grain only, and "Fix it on a computer" on the device is by design.
- The report's Observations: no change. If one is trivial and inside D69, you may name it.

## Also check

QA saw brewer2's `board_settings` on DEV reset to `{}` by something outside its scripts, around 17:42–17:50. The
lead's DEV run of the d56-gantt "DEV gap 1" test was at about that time. Check whether that spec, or the e2e setup it
runs (auth / setup project), resets persona settings. If it does on a shared persona, make it not do that, or list it.

## How

1. **For each fixed gap, a test that fails before and passes after,** where it can be tested: ExUnit for gaps 1, 3 and
   11's API side, and Playwright or vitest for the UI ones. Show each failing on the current code first. Keep tests
   worker-safe: `[TEST-TEMP]` names, exact ids, and `SHARED_STATE` in `tests/impact.ts` if they touch shared rows.
2. **Record:** a "DEV fix 3" section in the COMPLETE doc, with one row per gap (what, commit, test), and Runs rows.
   Add one line on DEV QA's pass: `e698992`, 2026-12-26 16:10–19:00, fail, 12 gaps with 9 fixed and 3 not gaps.
3. **Checks:**
   - `mix test` (the known date-dependent seed failure is OK; say which one);
   - vitest, `pnpm typecheck` and lint;
   - the d69 and d72 targeted specs, twice;
   - then `pnpm e2e --changed` locally.

   Don't run repo-wide `mix format`; format only the files you touched.

Long runs (Playwright, the `--changed` run, `mix test`) go in their own herdr tab with a status split
(`~/.config/herdr/scripts/pwwatch.sh <log>`). Use `2>&1 | tee <log>`, never `> log` in the tab. No disk-wide `find`.

Commit on `d69-fermentation` (`fix: D69 DEV fix 3: …`, one or a few commits), don't push. Report with the commit SHAs,
each gap's test, and the check results, then stop.
