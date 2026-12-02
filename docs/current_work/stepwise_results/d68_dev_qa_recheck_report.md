# D68 DEV QA recheck — build 7305bcf

- **Date:** 2026-12-02 (America/Denver). The ribbon read `DEV · 7305bcf` at the start and at the end.
- **Personas used:** `owner` (E1, E6), `brewer1` (E2–E5), `brewer2` (E5), `breweryDevice` (E5), `bartender1` (E5).
- **Verdict:** gap 1 is **fixed, with a new problem** (gap 4, must-fix), and gap 3 is **fixed**. There were no 500s and no page errors, and the seeded data is unchanged.

## Summary

| # | Scenario | Result |
|---|---|---|
| E1 | Baseline as owner | PASS: ribbon 7305bcf; A = recipe 107 (1.0 = v143, Draft 1 = v144); B = recipe 108 (1.0 = v145); brands 1568/1569; settings; Ale 68 / Lager 53 |
| E2 | Gap 1 from scratch | FAIL: gap 1 fixed, new gap 4 |
| E3 | Gap 3 from scratch | PASS: fixed, for both publish and retire |
| E4 | New behavior on DEV's real network | PASS: 14 checks |
| E5 | Quick regression | PASS: 16 checks |
| E6 | Seeded diff and cleanup | PASS: 0 differences across 10 paths; my recipes retired |

### First-pass gaps

| Gap | What | Now |
|---|---|---|
| 1 (must-fix) | A second Bittering tick was refused 422, and "Not saved · Retry" stuck | **Fixed, with a new problem (gap 4).** Ticking another Boil line moves the mark (`move_bittering: true`, 200). The UI and the API agree after every click, including three fast clicks A→C→A on the real network, and after a reload. The suggestion row ("USE x LB", or "The brand has no IBU target.") moves to the newly marked line. Whirlpool and Hop stand lines have the box disabled. A plain API second-bittering write is still 422 "Only one hop can be the bittering hop". |
| 3 (minor) | A stale second tab stayed editable after the other tab published | **Fixed.** The stale tab's edit gets 422, then shows "Version 1.0 is published. Make a new draft to change it.". The tab switches to Version 1.0, read-only, with New draft and no Publish or Retry. A recipe retired from another tab works the same way: the tab shows "This recipe is retired" and the Retired mark, with Put back in use and no Retry. |

## New gap

### Gap 4: must-fix. A refused Whirlpool / Hop stand on the bittering hop stays on screen after Bittering is unticked, and Boil is what's stored

- **Path:** Brewery → Recipes → a `[TEST-TEMP]` draft → Hops, brew day. Take the line marked **Bittering** and set its Use to **Whirlpool** (or Hop stand).
- **Expected:** The brew day hop ends up as the Use the brewer chose and sees on screen. RECHECK says a refusal shows its sentence until **Esc** puts the stored value back. Once the brewer has done what the sentence asks (unticked Bittering), the shown Whirlpool should either be saved or be put back to Boil. "Saved" shouldn't sit next to a choice that isn't stored.
- **Observed:**
  1. Use → Whirlpool: `PATCH …/lines/1058 {"use":"whirlpool"}` gets **422** `Only a Boil hop can be the bittering hop`. The cell shows Whirlpool in red, and the line reads "Not saved: see why in red." with no Retry. This part is as designed.
  2. The brewer then unticks Bittering, as the sentence implies. Only `{"bittering":false}` is sent (200), and the save line says **Saved**. The row still shows **Whirlpool**, and the red sentence is still there, although it no longer applies. The API stores **use = boil**. The row's IBU and the recipe IBU are worked out from what's stored.
  3. Picking Whirlpool again sends nothing, because the select already shows Whirlpool. The only way out is Boil → Whirlpool, or Esc.
  4. After a reload the line is **Boil**, the hop the brewer saw set to Whirlpool. The Brew Log prints it as a Boil addition.
- **Why must-fix:** The value shown after "Saved" differs from what's stored, and a reload brings Boil back (BRIEF: "a stored value that differs from what was entered"). The stale red sentence is the only clue.
- **Repro (seen twice, in separate runs, on draft 146 of recipe 109):**
  1. Tick Bittering on a Boil hop.
  2. Set that line's Use to Whirlpool.
  3. Untick Bittering.
  4. The row shows Whirlpool and "Saved", but `GET /api/recipe_versions/146` has use `boil`. Reload: Boil.
- **Evidence:** `scripts/e2bitter.js`, `scripts/e2b.js` (V1); `results/shots/e2_whirlpool_refused.png`, `results/shots/e2_whirlpool_after_untick.png`.
- **For comparison:** Esc on the refused select puts Boil back and clears the sentence (V2). A good save on another line leaves the refused choice and its sentence showing and reads "Saved" (V3), which matches RECHECK.

## E4: new behavior (real DEV network, plus `slow()` for the pending checks)

- **Choosers while saving:** all five showed the new choice 150 ms after the change, with "Saving…", then "Saved". Each stored value matched, and all held after a reload. The five were sugar When (kettle↔flame out), spice When, process-aid When (kettle↔mash), mash step type (infusion rest↔mash step), and hop Use (whirlpool↔boil).
- **Bittering tick while saving:** it showed ticked at 150 ms, was stored true, and the mark moved.
- **Pending product pick (Crystal 40 → Munich):** the row read "[SEED] Sample Maltster … … … …" while saving, then "79 9 [SEED] Sample Munich" once saved. One caveat: both malts have the same maker, so this run couldn't tell the new maker from the old.
- **Pick during a failed save:** I blocked line saves so they failed. The row showed "Not saved yet.", the picked maker (Rahr) and "…". Esc put back Munich and its numbers.
- **Failed save (network):**
  - Sugar → Whirlpool showed at once, with "Not saved. RETRY".
  - A spice When change queued behind it also showed at once.
  - Esc on the sugar select put back the stored Kettle and left the queued spice choice alone.
  - With the network back, Retry sent only the spice change (200). Sugar stayed Kettle and spice was stored as mash, matching the screen.
- **Refused then good:** a refused hop Use showed "Not saved: see why in red." with 0 Retry buttons. The next good save (Minutes on the other hop) read Saved. Esc then put back Boil and cleared the sentence.
- **Undo of a removed bittering hop after the mark moved:**
  - ✕ on the marked Columbus showed "Removed [SEED] Sample Columbus T90 Pellet UNDO".
  - Ticking Cascade moved the mark.
  - Undo brought Columbus back (as line 1075, in its old place) **unmarked**, and Cascade kept the mark. The API and the reload agree.
- **Search typed during a pending pick:** "Crys" stayed in the box, with focus and the list open, after the pick's save finished. The stored product was the pick, and Esc showed it.

## E5: regression

- **Cells:**
  - `55 x 1.5` showed 82.5, re-entered as "55 x 1.5", and stored 82.5 with that text.
  - `8 oz` became 0.5 lb.
  - `5 x`, `-3` and `1,5` each turned red with a sentence ("Use numbers with + − x / ( ), such as 55 x 1.5", "Amounts can't be negative.") and sent nothing.
  - Tab went to the next cell and stored what was typed.
- **Undo:** two ✕ in the window gave "Removed 2 lines UNDO". Undo brought both back in place (6 lines, as before).
- **Rename:** Esc cancelled. Enter saved "[TEST-TEMP] E5 renamed …", and it held after a reload.
- **Publish numbers:**
  - The first publish was 1.0.
  - brewer1 and brewer2 published two drafts at the same moment, both bars offering "MINOR 1.1". They got **1.1 and 1.2**, no duplicate.
  - New draft, then Major, gave **2.0**.
  - A write to published 1.1 got 422 "Version 1.1 is published. Make a new draft to change it."
- **Two people on one draft:** brewer1 saved 73. brewer2's stale 76 got 409 and "Someone else changed this draft. Here is the current one." It showed 73, with no silent overwrite. brewer2 then retyped 76, and it saved.
- **Brew Log (brewer1 and breweryDevice, `page.pdf` Letter):**
  - A 1.0, turns 1, 2 and 3: **1 page** each.
  - B 1.0: **1 page**.
  - `[TEST-TEMP] D68DEV2 Long` (49 lines): **exactly 2 pages**, with the notice "This recipe doesn't fit one page even at the smallest rows, so it prints on 2 pages. Nothing is cut off."
  - No cut-off or wrapped text was detected, and there were no console errors.
  - A's header (OG 11.9 • 11.9 °P, IBU 30.6, Modified Tinseth, brand target 40) matches the editor.
- **Personas:**
  - `brewer1`: sees Recipes, edits, and gets 200 on line and recipe writes. Settings and knockout get 403, and the UI offers no settings Edit.
  - `breweryDevice`: sees Recipes and the Brew Log. Its title bar has only SHOW BREW LOG, with no empty lines or editable cells; the Bittering column is plain text. Every write is 403: line, recipe, settings, knockout, brand, product and ingredient. Library read is 200.
  - `bartender1`: no Brewery nav. `/recipes`, `/recipes/110` and `/brewery/settings` go Home, and every API call is 403.
- **Console and 500s:** no 5xx on any run. No page errors. The console showed only "Failed to load resource … 422/409" lines for the refusals I caused on purpose.

## Observations (not gaps)

- On a first publish the bar offers "MINOR 1.0" and "MAJOR 1.0", which are the same number.
- An edit typed in a stale tab after the other tab published or retired is dropped, as RECHECK describes. The sentence says why.
- Seen once, not checked further: a hop switched Boil → Hop stand → Boil came back with Minutes 20 (it was 10). This looks like the Hop stand default being kept.
- A recipe "Galactic" (56) is on DEV and isn't mine or `[SEED]`. I didn't touch it.

## Ids made and cleaned up (all through the UI as brewer1 unless noted)

| Kind | Id | Name | End state |
|---|---|---|---|
| Brand | 1570 | [TEST-TEMP] D68DEV2 Brand | Left **active**. As in pass 1, I didn't guess an inactive status. I set target IBU 40 and attenuation 78 on it by API. |
| Recipe | 109 | [TEST-TEMP] D68DEV2 Bitter (copy of A 1.0) | **Retired** (owner, API, by id). Versions 147 = 1.0, 146 = 1.1, 148 = 1.2, 149 = 2.0; no drafts left. |
| Recipe | 110 | [TEST-TEMP] D68DEV2 Long (copy of B 1.0, 49 lines) | **Retired**. Never published; its last draft (150) can't be discarded. |

I made no ingredients or products and changed no settings or Ale / Lager values. The seeded diff (`scripts/e6diff.js results/e1_baseline.json results/e6_after.json`) has 0 differences. The ids are also in `results/ids.txt`.

## UI vs API

- **Through the UI:** making the brand and recipes; every cell, pick, chooser, bittering, ✕/Undo, rename, publish, new draft, retire and put back; both tabs; the two-person checks; the Brew Logs.
- **Only through the API:**
  - the seeded snapshots;
  - the plain second-bittering write and the write to a published version;
  - the persona write matrix (current values sent back, on my rows only);
  - the brand's IBU target;
  - the final retires.

## What I couldn't test

- **Phone width (360 px) and touch:** not in RECHECK's E5 list, so not run this time. Long-press drag on a real phone is Matt's check and was skipped.
- **A product pick between two makers:** the pending-maker check used two malts from the same maker, so I couldn't see the maker change. The "…" cells were seen.
- **A save queued behind a failed one, then a server error rather than a network error:** I only simulated a network failure. I didn't cause a real 5xx.
- **"Leaving the editor while Not saved":** not tested, because RECHECK lists it as known.
