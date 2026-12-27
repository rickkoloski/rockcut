# D69 local QA: recheck 3 (after QA fix 3)

The local stack was reseeded, and `auth/` was re-minted (8 hours, minted HH:MM). The rules of BRIEF.md and RECHECK2.md
still apply:
- No python heredocs, no `sed -i` or `perl -pi`. Write scripts only with the Write tool.
- Never read `auth/` files, and **never print a user's password**, temporary or not, to the console or a file.
- Destructive actions only by exact id, on your own `[TEST-TEMP]` rows.

Make fresh `[TEST-TEMP]` data and new staff users. Name them with " R3", and use emails `test-temp-qa-d69r3@…`
(and `…r3b@`, `…r3c@` if needed).

Progress goes in `results/progress.log` using `[n/6]`. The report goes in `results/d69_qa_recheck3_report.md`, with new
gaps numbered from 27. Each gap gives path → expected → observed → repro, with a size.

Read the builder's answers per gap in `docs/d69_qa_fix_3_answers.md` (copied from the COMPLETE doc).

## Scenarios

- **R0: baseline** (`results/r3_baseline.json`).
- **R1: gap 25.** Brew a turn on the turn screen, leaving Knockout start and end empty, with the brew date in the past.
  Brewery → Batches and the Dashboard show Ferm Start = the day the Fermentation screen counts from. Then do a second
  batch with a knockout start typed. Both must agree on all three screens.
- **R2: gap 22.** On the device (800 × 1154, touch, staff code), lose the first answer on a single-line Check, then
  retry. It ends with no "Not saved", without a reload. Do it three times. Also check a 3-line group and a desktop
  single line once each.
- **R3: gaps 24 and the Undo split Log.**
  1. On a fresh batch, add and check a process aid (50 mL), and add an unchecked dry hop.
  2. Split 50/50. The parent's batch page Recipe table lists the 50 mL as used, and wherever the builder's answer says,
     the parent's screen shows it.
  3. Undo split. The parent's Log shows what came back from the parts.
- **R4: gaps 26 and 23.**
  - Gap 26: an overdue + Add addition whose only lot is in the Warehouse gets a board card on today with Move… and a
    Gantt flag. A recipe line in the same state still does too.
  - Gap 23: a non-number amount on `PATCH /api/production/fermentation_checks/:id`, and on two other fermentation
    number fields, gets a 422 sentence.
- **R5: quick regression** as brewer1 at 360 px and 1440 px:
  - a reading, Set FG, a note, and + Add addition and its check;
  - a lost answer on a desktop Check (gap 1);
  - a split with added lines (gap 19);
  - two tabs correcting one line (gap 20).
- **R6: diff and cleanup** as owner. Deactivate the R3 users and put brewer2's unit back.

`DONE pass` or `DONE fail` on the last line of `progress.log`.
