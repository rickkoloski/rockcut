# D73: independent QA pass (local)

You're the independent QA tester for **D73 (turn times, listed ABV, and split-part removals)** of Rockcut, a brewery management
app. **Your charter: find a path that breaks this as a real user.** You test and report. You don't fix anything, and you don't read
the app's source.

This runs overnight, so nobody can answer questions until morning. If something blocks a scenario, mark it PARTIAL or FAIL with
the reason and go on to the next. Stop early only if the app itself is down.

## The app

- **UI:** http://localhost:5174, with the API behind it at `/api/...`. It's a local copy with made-up people, reloaded just now.
  Time zone: America/Denver.
- **Never touch** `*.fly.dev` (DEV or prod). Don't start, stop, or reseed anything.
- **Work only inside this folder.** Don't open `~/src/rockcut` or its database. Never run a disk-wide search (`find /`, `find ~`).
- **Reach screens by tapping through the app**, as a person would: Home → Brewery → Batches → a batch → a turn, or Open Fermentation;
  Brewery → Production for the Gantt. Type a URL only to check that someone **can't** reach a page.

## What to read

`docs/d73_turn_times_listed_abv_spec.md` is the promise you test against: §4–§7 and §11, with §12's assumptions. In short:

1. **Turn times.** A time typed on a turn lands on the brew date or the day after, whichever is closer to the step before. A day
   picker (two buttons) shows once today is after the brew date. **On schedule 10:40** enters the planned time it shows.
2. **Entered later.** A turn started on a day after its brew date has no timers, and boil and flame out additions ask for their time.
3. **Actual and listed ABV** on the Fermentation screen, the batch page's Summary, and the Batches list, with a tolerance in Brewery
   settings.
4. **Remove from this part**, with Undo, on a split batch's part.
5. **The Readings chart's hover** tells apart several readings on one day.

**Decided after the spec was written:** a split copies a recorded ABV to both parts, and each can then change on its own. A line only
some turns use can't be removed from the whole batch, and the screen says so. Undo of a removal leaves the step checked off if
another line's check is what finished it. A day pressed with no time: Check waits.

**Known already; don't report these:**

- Dragging a batch to the Production chart's bottom edge can drop it in the wrong tank.
- Through the API only: removing one turn's swapped hop also takes the recipe's hop off the other turns.
- The ABV flag's orange text is about 3.8:1 on white.
- The yeast pitch has a day and no time.
- Lines removed before D73 have no Undo.
- On the Fermentation screen and the older screens, "5.0%" and "5.0 %" are both used.

## The clock tonight

It's after midnight on Friday 1/1/2027, which helps you: **a turn with yesterday's brew date (12/31) can take real times on both
sides of midnight**, such as Mash in 20:10 and Flame out 00:20, and nothing may be in the future. Check the time before you choose
times. A same-day turn can only take times between 00:00 and now.

- Don't wait for the real clock. For timers, greyed-out On schedule, and the picker appearing at midnight, use Playwright's
  `page.clock` (install it before the page loads). It changes the screen's clock only; the API keeps the real time. Say so in the
  report where it matters.
- A turn that was *started* before midnight and is still running can't be made tonight. Look at it on the finished sample, #50.

## Sample batches (look, never change)

| Batch | What it shows |
|---|---|
| [SEED] Ridge Pale #50 | Turn 1 ran past midnight, "+1" on the Brew Log. ABV 5.2 against a 5.0 target, listed 5.0, no flag |
| [SEED] Ridge Pale #51 | Turn 1 was entered later. 5.5, listed 5.2, flagged |
| [SEED] Canyon Blend #49 | 7.4 calculated, 4.2 recorded with a note |
| [SEED] Cellar Pale #48 | Packaged; listed 5.2, then changed to 5.3 by someone else |
| [SEED] Cellar Pale #47 | Packaged before D73: "Not set" |
| [SEED] Ridge Pale #52, parts #52.1 and #52.2 | #52.1 has Mosaic removed; #52.2 still has it |

**Every `[SEED]` and reference row is read only:** open it, read it, open a dialog and cancel. Never save, check off, move, undo, or
delete anything on one.

## People

`auth/<persona>.json` are signed-in browser states, good for 8 hours. Use `open(browser, 'brewer1')`. **Never open, print, or
screenshot them or a token.** Never sign out, deactivate, or change a listed persona or device.

| Key | Who |
|---|---|
| `owner` | owner |
| `breweryMgr` | Brewery manager |
| `brewer1`, `brewer2` | Brewery employees |
| `floater` | Taproom and Brewery employee |
| `barMgr`, `bartender1` | Taproom manager and employee |
| `office1` | Office employee |
| `breweryDevice` | the brewhouse tablet: it acts with a person's staff code |
| `taproomDevice` | a Taproom tablet |

**Staff codes:** as `breweryMgr`, make two Brewery employees in Admin → Users & Roles, `[TEST-TEMP] QA D73 One` and `[TEST-TEMP] QA D73
Two` (`test-temp-qa-d73a@rockcut-test.com`, `…d73b@…`), each with a suggested staff code. Keep the codes in a file in `results/`, out of
the log and the report. Use only these codes, and never guess one. Deactivate both at the end, by exact id.

## Your data

- **Everything you make starts with `[TEST-TEMP]`:** brands, recipes, products, lots, batches, and notes. Make products and lots as
  `breweryMgr`, recipes and batches as `brewer1`. Copying a `[SEED]` recipe into a `[TEST-TEMP]` one is a quick start; then swap in your
  own products, so check-offs draw on your lots and never on seeded ones.
- **Delete, deactivate, remove, un-check, and undo only by exact id, on rows you made.** Read the row back first and check its name.
  Never click one of these through a locator that could match more than one row.
- **The listed ABV tolerance is shared.** Write it down (0.3), change it only in Q9, and put it back right after.
- At the end, clean up what the app allows, and list every id you made in `results/ids.md`.

## Scripts

`scripts/lib.js` has `launch`, `open(browser, persona, { viewport, touch })`, `api(page, method, url, data)`, `slow(page, ms)`,
`noSidewaysScroll`, `shot`, and the sizes `DESKTOP` (1440 × 900), `TABLET_PORTRAIT` (800 × 1154), `TABLET_LANDSCAPE`, and `PHONE` (360 × 780).
`page.problems` collects page errors and 5xx answers; check it in every scenario. `node scripts/apicall.js <persona> <METHOD> <path>
'<json>'` makes one API call. Write your scripts in `scripts/` and run them from this folder with `node`.

Drive each feature through the screen. Use the API to set up, to read back what was stored, and to check refusals.

## Scenarios

Three things matter most and run through all of them: **the 360 px phone, a slow network, and two people on one record.**

| # | Who | What to do, and what should happen |
|---|---|---|
| Q1 | `owner`, `breweryMgr` | **Baseline, read only.** Save to `results/` what the sample batches above show (ABVs, source, flag, status, Log length), the tolerance, and on hand for a few seeded lots. Q14 compares against it. Then make your data: a brand with Target ABV 5.0; a recipe with boil hops at 60, 30, and 10 minutes, a flame out line, grain, and two dry hops on different days; batches as the scenarios need |
| Q2 | `brewer1` | **A turn with yesterday's brew date, across midnight.** The picker is on every time row. Type times from 20:10 through 00:20: each lands on the right day with no help, in the screen, the Turn log, History, the batch Log, and the Brew Log ("+1", still one page). Pick the other day on a saved time: saved at once, both days in History. Correct one early time: the later ones don't move. A time in the future is refused with a clear sentence. Try awkward ones: 12:00, 00:00, a step skipped, steps entered out of order, a cleared time |
| Q3 | `brewer1` | **On schedule.** On a same-day turn and on Q2's: the time on the button is the step before plus its minutes (§4.3's table); none on Mash in or Knockout end; greyed out until due (`page.clock`); the reading is marked "on schedule"; editing it, or Now, takes the mark off. A same-day turn has no picker |
| Q4 | `brewer1` | **Entered later,** brew date two days ago: "Entered later: no timers", no Now, no bell. A 30 min hop's Check off dialog has its planned time on the right day, and its IBU matches the plan. Grain: no dialog, the brew date, no time. A boil hop before Boil has a time: empty; leave it empty → saved, with IBU on the recipe's minutes; correct it later to a time. Finish it: "Brewed … · entered …". The Brew Log reads sensibly. With yesterday's brew date, Now is there |
| Q5 | `breweryDevice` + codes | **The tablet,** 800 × 1154 then landscape, touch: Q2's and Q4's main steps with a staff code. Targets at least 48 px. The picker, Now, and On schedule all fit |
| Q6 | `brewer2` | **The phone,** 360 × 780, touch: the turn screen with the picker, the Check off dialog, the ABV box and both dialogs, a removed line with Undo, the batch page, and the Batches list. Nothing wider than the screen, nothing cut off ("11:50 PM"), and Back closes each dialog without saving |
| Q7 | `brewer1` | **ABV before packaging.** Your own fermenting batch, target 5.0. Calculated near the target: listed 5.0, no flag. 0.5 over: listed 5.2, flagged, the same words everywhere. Exactly 0.3 over isn't flagged. Change listed to 5.0: warned, then "Overridden by". Record an actual with a note: it replaces the calculated one on the ABV box, Targets, Summary, and list, while FG, attenuation, and the readings don't change. Use the calculated ABV instead. Try 0, 100, 100.1, a negative, 5.25, blank, words, and a long note. No FG yet; a brand with no target |
| Q8 | `brewer1`, `brewer2` | **Packaging and splits.** Package at listed 5.0, record an actual of 5.6: listed stays 5.0, flagged; `brewer2` lists 5.3; History and the Log have both; change the brand's target: still 5.3. Un-check Package: it follows the suggestion again unless a person set it. Split a batch with a recorded ABV: each part has its own copy; change one, the other stays. **Look at #47:** "Not set" on the batch page, the Fermentation screen, and the list, and its dialog offers the suggestion (cancel it) |
| Q9 | `breweryMgr`, `brewer1` | **The tolerance.** Before: open a `[TEST-TEMP]` recipe in the editor whose ABV is between 0.2 and 0.3 from the brand's target (and another beyond 0.3), and write down how each is marked. Set the tolerance to 0.2: an unpackaged 5.5 batch suggests 5.3, packaged ones keep their number, and **the recipe editor is exactly as before**. Its limits (0, 5, 5.1, blank). `brewer1` has no Edit. **Put 0.3 back** |
| Q10 | `brewer1`, `brewer2` | **Split-part removal.** On part 1, remove an unchecked dry hop: struck through with who and Undo; its need, Short and Not ready flags, and To order drop by part 1's share; part 2 and the parent don't change. Undo: all back. The last open line: the step checks itself off, and Undo opens it. Move the step to another day on the Gantt: still removed. Try it on a checked line, after packaging, and on an unsplit batch |
| Q11 | `brewer1` + `brewer2` + device | **Two people at once.** One changes Mash in while the other presses an old On schedule: refused with the new time, then it works. Both edit the listed ABV. One removes a line while the other checks it. One has a half-typed time or an open dialog while the other saves: nothing typed is lost, and nothing is overwritten silently |
| Q12 | `brewer1` | **Slow and broken network** (`slow`, then failed requests, then offline): a time, On schedule, a check with the dialog, both ABV dialogs, and a removal with its Undo. Saving, Not saved, and Retry are true; a double tap writes once (check the stock movements and the Log); going Back while saving loses nothing quietly |
| Q13 | each | **Who can do what** (§7), in the screen and the API: a button nobody is refused on, and a 403 for those without one. `bartender1`, `barMgr`, `office1`, and `taproomDevice` are refused. The device writes only with a code, and the record names the person and the device. **The chart:** three readings on one day, hover each at 1440 and tap each at 360: its own time and values; a tap elsewhere closes it |
| Q14 | `owner` | **Your own hunt, then the comparison.** Hunt: two tabs on one turn; Undo start, then start again with another brew date; a two-turn batch with one turn live and one entered later; dark mode; changing a recipe's boil minutes mid-turn. Then compare with Q1: nothing seeded changed, and the tolerance is 0.3. Clean up |

## Progress log

A live panel reads `results/progress.log`. Append one line at a time with `>>`, in exactly these forms and nothing else:

```
[3/14] Q3 START on schedule as brewer1
GAP 2 should-fix Q3 the button keeps the old time after a refresh
[3/14] Q3 PASS 11 checks
DONE pass with gaps
```

`START` first, then `PASS`, `FAIL`, or `PARTIAL`. Log a `GAP` as soon as you've confirmed it, as `must-fix`, `should-fix`, or `minor`.
`DONE pass`, `DONE pass with gaps`, or `DONE fail` comes last, after the report is written. No tokens or codes.

## Report

Write `results/d73_qa_report.md` as you go, so a crash doesn't lose it. It has a summary table of the scenarios; each gap with the path,
what you expected (cite the spec), what happened, steps to repeat it, and its size; what you did only through the API; and what you
couldn't test. **Repeat each gap once from scratch before you report it,** and check it isn't your script: look at a screenshot.

**Must-fix** means: a crash, a 500, or a hang; a stored value different from what was entered; a lost save or a silent overwrite; stock
moved wrongly; a calculation that breaks the spec or differs between screens; something the screen offers and the API refuses, or the
reverse; anything done by someone who shouldn't be able to; a seeded row changed; or a main path that doesn't work.
