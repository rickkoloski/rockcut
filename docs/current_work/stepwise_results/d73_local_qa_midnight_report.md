# D73 live check over midnight

Run from 2027-01-01 23:38 to 2027-01-02 00:05 Denver time, on the real clock, against http://localhost:5174.

**Result: pass with gaps.** The open pages passed midnight as expected, and every entry after it was stored on the right day. One new gap, should-fix (20): checking off Brew day after midnight moves it to Saturday. A's turn page also crashed once during setup, at about 23:41; I couldn't make it happen again.

## Scenarios

| | Scenario | Result |
|---|---|---|
| M1 | Ready | PASS, at 23:43:16 on the second try |
| M2 | Hands off | PASS |
| M3 | Carry on | PASS |
| M4 | Finish and read | PASS, with gap 20 |

## What each page showed

I looked every 10 seconds from 23:57:50 to 00:02:00. The pages weren't touched or reloaded from 23:43:16 until M3.

| Time | A on the computer | A on the tablet | B |
|---|---|---|---|
| 23:57:50 to 00:00:00 | No day buttons. Boil 41:10 left, down to 39:00 | The same | Thu and Fri, with Now |
| 00:00:10 | Fri 1/1 and Sat 1/2 on every time row. Saved times stay on Fri, empty rows are on Sat. 38:50 left | The same | Thu and Fri, no Now. Empty rows moved from Fri to Thu |
| to 00:02:00 | 37:00 left | The same | No change |

- The timers never jumped, and no alarm or message showed.
- The typed pH 5.37 stayed in its box, with the focus and the scroll position unchanged. It wasn't stored until I left the box.
- Flame out's On schedule stayed greyed out at 00:39.

## What was entered, and what was stored

| Batch, who | Entered, at 00:02 | Stored |
|---|---|---|
| A, computer | Left the pH box | 5.37 |
| A, computer | Flame out, typed 23:55 | Fri 23:55 |
| A, computer | Whirlpool, On schedule 23:55 | Fri 23:55, on schedule |
| A, computer | Whirl rest, typed 00:01 | Sat 00:01 |
| A, computer | Knockout start, Now | Sat 00:02 |
| A, computer | 30 min hop, checked with no time typed (now) | Sat 00:02, 0 min to flame out |
| A, computer | 10 min hop, Added at 23:56 | Fri 23:56, 0 min to flame out |
| A, computer | A note | Saved |
| A, tablet with the code | Knockout end, Now | Sat 00:02 |
| A, tablet with the code | Whirlpool hop, checked now | Sat 00:02 |
| B, computer | Lauter end, typed 22:30 | Thu 22:30 |
| B, computer | Boil, typed 23:00 | Thu 23:00 |
| B, computer | Flame out, typed 00:04 | Fri 00:04 |
| B, computer | Malt | Thu 12/31, no time |
| B, computer | 60 min hop, its planned time | Thu 23:00, 64 min to flame out |

- Nothing was refused. The 0 minutes are right: both hops went in after the 23:55 flame out.
- A's first hop, checked at 23:41 before midnight, shows 13.9 min to the 23:55 flame out.

## After Finish

- **With Brew day not checked off, A stays on Friday:** its brew date, the batch page (Jan 1), the Batches list (2027-01-01), and Tasks (Brew day, Fri 1/1). On Production I read the date from the API, because A's row was below the part of the chart I captured.
- The Turn log and batch Log show "Sat 1/2" on Saturday's times. The Brew Log is dated 1/1/2027, with "+1" on Whirl rest, Knockout start, and Knockout end only, and fits one page.
- "Today" was Saturday 1/2 on Production and Tasks.
- `page.problems` was empty on every page.

## New gap

### GAP 20, should-fix. Checking off Brew day after midnight moves the brew to Saturday
- **Path:** a turn that ran past midnight › Finish turn › Check off now. The same from "Brew day not checked off · Check off" on the turn.
- **Expected:** a turn that runs past midnight stays on its brew date, on the Gantt too (spec §2, decision 3).
- **What happened:** the question is "Check off Brew day as done today?" Saying yes gives "Brew day done 1 day late … now Sat Jan 2". The default choice then moves all 13 following steps a day later. Brew day is stored as Sat 1/2, and the Batches list shows 2027-01-02. The turn's own brew date stays Friday, so the screens disagree.
- **Steps:** start a turn on Friday. After midnight, press Finish turn, then Check off now, then Apply.
- **Seen:** on two batches, once from each place. In tonight's earlier check, a Thursday turn entered and finished on Friday got the same question and the same move.
- **Around it:** "Move only Brew day" keeps the other steps' dates, but Brew day still goes to Saturday. No choice keeps it on Friday. Undo is offered.
- **Pictures:** `m4_brewday_MC.png`, `m4_move_MC.png`, `m4_repeat_0.png`

## Seen once, not confirmed: the turn page crashed during setup
- **What happened:** between 23:41:07 and 23:42:08, A's turn page showed "Something went wrong. Reloading usually fixes it." on the computer and on the tablet. B's page was fine. Nothing saved was lost.
- **When:** I had just typed the Boil start and checked off the first hop, and then opened the turn on the tablet.
- **Trying again:** opening A fresh at 23:42 worked. The same steps on another batch, on both screens, didn't crash in 30 seconds.
- **Cause:** I don't know. My first script didn't record the error. The pages did get live style updates from the development server at 23:43:50 and 23:44:56, so a code change at 23:41 is possible. The developer can check whether anything was saved then. If not, this needs a closer look.
- **Pictures:** `m1_crash.png`, `m1_crash_tablet.png`

## Done only through the API
Making the products, lots, recipe lines, and batches, most of the cleanup, and reading back what was stored.

## Not tested
- **The alarm's sound.** The tablet showed "Tap to turn on alarms", and I left it off. No alarm came due during M2.
- A real tablet, or one that slept over midnight. It was emulated in Chromium.
- A save in flight at midnight itself, and a page offline over midnight.
- The yeast pitch after midnight.

## Cleanup
The three batches and seven lots are deleted, and every lot was back at its opening amount first. The brand and recipe are retired, and the ingredients and remaining products are inactive. The user is deactivated, and the tolerance is 0.3. I didn't repeat the seeded-data comparison after this check. Ids are in `results/ids.md`.
