# D69: local QA recheck 1

Same rules as `BRIEF.md` (read it again: personas, tokens, `[TEST-TEMP]` data, seeded rows read only, destructive
actions by exact id, scripts with the Write tool only, **no shell heredocs, `sed -i` or `rm`**). The app was reseeded
and `auth/` re-minted (8 hours, minted HH:MM). Make fresh `[TEST-TEMP]` data and new staff users as in Q2 (the old
three are deactivated: make new ones with the same names plus " R1" and emails `test-temp-qa-d69r1@…`,
`…d69r1b@…`, `…d69r1c@…`; edit the scripts' names and emails first).

Your pass-1 report is `results/d69_qa_report.md`. The builder's answers, per gap:

| Gap | Builder's answer | Recheck |
|---|---|---|
| 1 must-fix | Fixed: a group Check saves every line in one transaction; a retried group writes nothing new; no HTML 500 on this route | R1 |
| 2 should-fix | Fixed: 48 px staff-code buttons and dialog fields on the device | R2 |
| 3 minor | Fixed: the refusal is the sentence alone | R3 |
| 4 minor | Fixed: the FG box shows FG as typed; every other place rounds the same way (SG 3 dp, °P 1 dp) | R3 |
| 5 minor | Fixed: a reading above the eOG warns and saves on a second press; ABV / attenuation "—" instead of negative | R3 |
| 6 should-fix | Fixed (Matt amended L12): Set FG's ABV uses the latest eOG, from a reading or typed; "ABV now … · Change… to update" when the stored ABV differs, on the FG box and the batch Summary | R4 |
| 7 should-fix | Fixed: the batch page Recipe "Used" includes Fermentation checks, + Add addition lines and corrections | R4 |
| 8 must-fix | Fixed: `draws[].ready` and the screen and board agree, from one function | R5 |
| 9 should-fix | Fixed: the screen's amount to move comes from planned need, as the board's (your 1 lb was B's overdue FDH taking the On-site stock first) | R5 |
| 10 should-fix | Fixed: the reading dialog keeps its client_id across Save again / Retry; a repeated client_id stores one row (also Set FG, + Add note, Add to pitch) | R6 |
| 11 minor | Fixed: the app's "Not saved · Retry" wording offline | R6 |
| 12 should-fix | Not a gap (the device can't Order… or Move… a lot, D67 §11), **plus** a device card with no fix it may do there says "Fix it on a computer"; a grain Short card keeps Substitute… with a staff code | R5 |
| 13 should-fix | Not a gap: Substitute… is for grains only (D67 decision 8); the spec's Citra example was wrong and is fixed | R5 |
| 14 minor | Fixed: the turn screen's "Later (D69)" heading renamed or removed | R3 |
| 15 minor | Not a gap: the Log stage lists fermentation entries, the batch page's Log the whole batch; shared entries use the same sentences | — |
| 16 must-fix | Fixed: a check or correction whose lots don't add up to its amount is refused (422 with a sentence) | R1 |
| Obs. | The batch page's "Due" line no longer credits the day's additions to the Gravity check step | R4 |

## Scenarios

| # | Persona | Expected |
|---|---|---|
| R0 | `owner`, `breweryMgr` | **Baseline, read only** (as Q1, shorter): the seeded fermenting batches #44–#46, the brinks, a few lots' on hand, the personas' °P/SG. Diff at the end (R8). |
| R1 | `brewer1`, `breweryDevice` | **Gaps 1 and 16:** a 2-line and a 3-line group Check on desktop and on the device (code): every line ✓, each lot draws once, the step checks itself off when the last line is done. Under `slow()` lose the response and Check again: one write. Gap 16: the Correct… call with an amount ≠ the sum of its lots: 422 with a sentence, nothing stored; a consistent correction saves and the Log reads as an amount change. Also try the POST with mismatched lots. |
| R2 | `breweryDevice` | **Gap 2:** at 800 × 1154 and 1154 × 800, measure the staff-code prompt's buttons and every Fermentation dialog's fields and buttons: ≥ 48 px. |
| R3 | `brewer1`, `brewer2` | **Gaps 3, 4, 5, 14:** the + Add addition refusal wording; FG 1.0115 set by an SG viewer: the FG box as typed, Targets, Batches list, Dashboard and the Set FG preview all 1.012; a 40 °P reading: the warning, Save anyway, ABV/attenuation "—"; the turn screen's old "Later (D69)" heading gone (what's there now?). |
| R4 | `brewer1` | **Gaps 6, 7, Obs.:** set FG from a reading, then check a dextrose that raises eOG: "ABV now … · Change… to update" on the FG box and the batch Summary; Change… stores the new ABV. Batch page Recipe "Used" for a dry hop and a sugar checked on the Fermentation screen, and for a + Add addition line, and after a correction. The batch page's Due line wording. |
| R5 | `brewer1`, `breweryDevice` | **Gaps 8, 9, 12, 13:** an On-site process aid: `draws[].ready` true, no Not ready card; in the Warehouse: false and a card. The amount to move: the screen and the board card and its Move… agree (with and without another batch's overdue line on the same product). The device: a Not ready card says "Fix it on a computer"; a grain Short card shows Substitute… and asks a code; a hop Short card: Order… on a person's board, "Fix it on a computer" on the device. |
| R6 | device or `brewer1`, `slow` | **Gaps 10, 11:** a reading with a lost response, then Save again: one row. The same for Set FG, + Add note and Add to pitch. Offline: "Not saved · Retry" wording; Retry after reconnect saves once. |
| R7 | as each needs | **What pass 1 couldn't test:** Plug dump ("Check off Plug dump?", no weight; + Plug dump makes a checked step that day); a **split part** (split one of your batches on the Gantt: each part its own Fermentation screen, eOG from the parent's, + Add addition on a part only, refused on the parent); **two tabs** on one batch; **Back during a save**; the bittering prompt's "Draft 1 made · Open" (if it needs a hop lot with a different alpha than the recipe expects, set that up; say exactly what you saw if it still doesn't come). |
| R8 | `owner` | **Diff and cleanup:** against R0; nothing seeded changed; °P/SG as found; every id listed; your users deactivated by id. |

## Progress log

`results/progress.log` was rotated (pass 1 is in `progress_pass1.log`). Same forms as BRIEF.md, with `[n/9]` and
R-numbers (`[1/9] R0 START …`). Report: `results/d69_qa_recheck1_report.md`, each gap marked **Fixed**, **Not
fixed** (with repro), or **New gap N** (numbered from 17).
