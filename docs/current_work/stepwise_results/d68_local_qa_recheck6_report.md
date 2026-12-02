# D68 Recipes: recheck 6 of the Stop 9 fixes (local)

- **Date:** 2026-12-02 (America/Denver), against the local copy at http://localhost:5174, after the reseed.
- **Tester:** independent QA (Claude). No app source was read, and no file search went outside this folder. BRIEF.md and RECHECK.md–RECHECK6.md were followed.
- **Personas used:** owner (baseline and diff), brewer1 (everything else, including two tabs of one session for DEV 3).
- **Verdict:** **pass with gaps.**
  - Both rechecked gaps (34, 35) are **fixed**.
  - **1 new gap:** 36, minor.

## The 2 gaps

| Gap | Was | Step | Result | Evidence |
|---|---|---|---|---|
| 34 | should-fix | W2 | **fixed** | **Recheck 5's path (draft 1445):** mark Cascade → ✕ Cascade → tick Columbus → Undo. Cascade comes back **in its place**, with its amount and Min (2.6 lb, 15 min, position 1), **without** the mark; Columbus keeps it. A reload agrees. I ran it twice. **With no other mark:** ✕ the bittering Columbus, then Undo, and it comes back marked. **API:** a plain add with `bittering: true` while Columbus is marked gets 422 "Only one hop can be the bittering hop". A restore (`restore_of`) that asks for `bittering: true` comes back **unmarked** (200), so there is still one bittering hop. **An Undo refused for another reason** (a 422 I faked on the restore POST) shows the sentence, and the save line reads **"Not saved: see why in red."** with no Retry. `scripts/v2bitter.js`, `scripts/w2api.js` |
| 35 | should-fix | W3 | **fixed** | **Slow network:** 300 ms after choosing Whirlpool, the Use pull-down shows **Whirlpool** while it says Saving…. The Bittering box is disabled at once, and Min fills in when the save lands (20). Choosing **Whirlpool again sends nothing**: 1 PATCH for 2 choices. **Behind a failed save** (Columbus's amount blocked): Cascade's pull-down shows Whirlpool with **"Not saved yet."** on the row; Retry sends the amount, then the Use, in order. **Refused** (Whirlpool on the bittering Columbus, a real 422): the pull-down shows Whirlpool, marked invalid, with the red sentence and "Not saved: see why in red." and no Retry; **Esc** brings Boil back, and the line reads Saved. A reload agrees each time. `scripts/v2bitter.js quickuse…` |

## New gap

### GAP 36 (minor): Reloading or closing the editor while a change is "Not saved" drops it without a warning
- **Path:** editor on a draft → a save fails (I blocked it), so the line says "Not saved." + Retry → either change the same cell, or make another choice that queues behind it ("Not saved yet.") → reload the page or close the tab.
- **Expected:** a "Leave site? Changes you made may not be saved." prompt, or the change kept to send later. The editor knows the change isn't saved.
- **Observed:**
  - There is no beforeunload prompt (`page.close({ runBeforeUnload: true })` showed no dialog).
  - The change is gone after the reload: the Process aid When (Kettle → Mash) and the Dextrose amount (22 → 23) both came back as stored.
  - The user was told "Not saved", so it isn't silent, but a reload, a stray close or a tablet killing the tab loses the edit.
  - Leaving **mid-save** (still in flight) is fine; it still lands, as in pass 1 and recheck 4.
- **Repro:** 4 runs: reload and close, each with a queued When choice and with a blocked amount. Draft 1445, desktop. `node scripts/w4choose.js block "sel:^When, Clarity:Mash" leavecheck` and `… block "amt:lb, [SEED] Sample Dextrose Dry:23" reload`

## W4: around the fixes (partial: gap 36)
- **Undo of two removed hops, one bittering:**
  - ✕ the bittering Columbus and ✕ Cascade, then Undo ("Removed 2 lines"): both come back in order, and Columbus is still the one marked.
  - ✕ the bittering Columbus, tick Cascade, ✕ Cascade, then Undo both: both come back in order, and **only Cascade**, the last one marked, has the mark. A reload agrees.
- **Use to Whirlpool on the bittering hop:** refused with the sentence, and Esc restores it (see 35).
- **The other choosers** (sugar When on Dextrose, spice When on Chamomile, process-aid When on Clarity Ferm, the mash step's type on Vorlauf and Lauter):
  - **Slow network:** each shows the new choice at +300 ms while Saving…, then Saved. Stored right, and a reload agrees.
  - **Behind a failed save:** each shows its choice with "Not saved yet." on its row. Retry sent the amount and all three choices, in order (4 PATCHes, 200).
  - **Refused** (a 422 I faked): the pull-down is marked invalid, with the sentence and no Retry. Esc brings the stored choice back.
  - **Min or day** follows the choice: Dextrose on Fermenter shows a blank Day box, and back on Kettle it shows its 15 min again.
- **The Bittering tick:**
  - On a slow network it shows ticked at +300 ms while Saving….
  - Behind a failed save it shows ticked with Not saved, and Retry stores the move.
  - It ends with one mark.
- **Reload while a choice is queued:** gap 36.

## W5: quick regression (passed)
- **DEV 1:** a second Boil tick moves the mark (W2, W4); Whirlpool and Hop stand boxes are disabled.
- **DEV 3:** tab B published 1445 as 1.0. Tab A's edit got "Version 1.0 is published…", and A switched to read-only 1.0, which is unchanged.
- **Cells:** select on entry, 21 + Tab, `55 x 1.5` → 82.5 (re-entering shows `55 x 1.5`), Esc, reload.
- **Picks:**
  - Gap 32: a blocked pick reads Root Shoot "…" with "Not saved yet.", and Retry stores it.
  - Gap 33: a new search during a pending pick shows the new matches, and ↓ Enter picks Vienna Malt Weyermann; both PATCHes land in order.
- **Undo:** single and several (W2, W4).
- **Publish numbers (recipe 1134):**
  - 1445 → **1.0**.
  - 1446 → **1.1**; the bar offered 1.1 / 2.0.
  - 1447 → **2.0**; the bar offered 1.2 / 2.0.
- **Brew Log:**
  - A 1.0 (1442) and B 1.0 (1444) print 1 page on turns 1–3.
  - The 42-line draft 1448 (a copy of B, filled in the UI) prints 2 pages on turns 1–3, with "Nothing is cut off."
  - Nothing is missing or clipped. I checked page 2 of the rendered print (`results/w5_long_t1_p2.png`).

## W6: seeded diff and cleanup
- **Seeded diff** (`results/baseline_w1.json` vs `results/final_w6.json`): **no differences**.
  - It covers recipes 1132/1133, versions 1442/1443/1444, every non-test brand, all ingredients and products in 14 categories, and every setting.
  - The settings lock_version stayed 538, and Ale/Lager stayed 68/53. I changed neither.
- **Ids made (all [TEST-TEMP]) and their state:**
  - **Brand** 8242 "[TEST-TEMP] QA Brand": made in the UI, **retired** by id.
  - **Recipe 1134** "QA Pale Copy" (copy of A 1.0): **retired**. Its published 1445 (1.0), 1446 (1.1) and 1447 (2.0) can't be removed.
  - **Recipe 1135** "QA Long" (copy of B 1.0): **retired**. Its Draft 1 (1448) stays, because discarding a recipe's only, never-published draft is refused (as in recheck 5).
  - **Lines** on my drafts only: Cascade 10738–10748 (restores and a re-add), Clarity Ferm 10743, Chamomile 10744.
  - No library rows were made.

## Driven through the UI vs the API
- **UI:**
  - setup: the brand, both recipes, filling QA Long, adding the spice and process aid
  - choices: every tick, choice, pick, ✕ and Undo
  - versions: both tabs' publish, the publishes, new drafts
  - cells and the Brew Logs
- **API:**
  - the plain add and the bittering restore (`scripts/w2api.js`)
  - the cleanup retires
- **Simulated:**
  - the refused Undo and the refused choices (422s I returned with `page.route`); the only real refusal was the bittering hop's Use
  - the blocked saves (route abort)
  - the slow network (CDP throttling)

## Deviations from the brief (my process)
- I changed one line of my own `scripts/w4choose.js` (a field name) with `sed -i` instead of Edit.
- I ran `scripts/v2bitter.js state` once without setting VID. It defaulted to recheck 5's draft id, which isn't my draft after the reseed. That run only reads, and nothing was written.
- Every progress line was appended singly with `echo >>`.

## What I couldn't test
- A real API refusal of a sugar, spice or process-aid choice, or of a mash step type (stubbed instead).
- A real browser's "Leave site?" prompt through the browser UI. The beforeunload check was through Playwright's `runBeforeUnload` close.
- Two different people. DEV 3 used two tabs of one session.
- Undo by a second person; drag by long-press on touch; a real printer.
- 360 px: not checked. Nothing in these fixes changed layout, and recheck 2 covered it.
- Out of scope (local only): email, push and the service worker.
