# D70 builder brief: Stop 4 (fixed waits, pixel positions, drag pauses, and `page.clock`)

2026-12-03 · lead → builder.

## Read first

- **Spec:** `docs/current_work/specs/d70_qa_gate_phase1_spec.md` decision 3, §3.4, and §3.5.
- **Plan:** `docs/current_work/planning/d70_qa_gate_phase1_plan.md`, **"Stop 4"**. The plan has the
  file list, the `longPress`, `dragBy`, and `followToLane` notes, and the pixel cases.
- **Your own work:** `tests/impact.ts` (`KNOWN_FLAKES` and `SHARED_STATE`).

## Where and how

The same rules as before:
- Branch `d70-qa-gate`. Small commits by area, with paths staged by name, ending with
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. No push, merge, rebase, or stash.
- Never print a synthetic token.
- Don't edit anything outside the repo. No disk-wide `find`.
- Long commands go in a scratchpad script.
- Tests never edit or delete seeded reference rows.

**Product code:** the only change allowed is adding a `data-testid` (or an `aria-` attribute) a test
needs for a real signal. Don't change behavior or timing. List every one in the COMPLETE doc. If a wait
covers a real app race, **don't fix the app**: report it to me, and leave the wait with a
`// D70: app race, see LEAD note` comment until I decide.

**Tests:** filtered runs. One file at a time with `--repeat-each=3` is expected, and so are a few
files together. Keep each run under about 10 min. No project or full runs: **I run the full suite at
the end of this stop.** `pwa-update` needs `PWA_UPDATE=1` and the preview build; if you need it, ask me
and I'll set it up. Ask me for a reseed or a server restart too.

## Do

1. **Count first:** `grep -rn waitForTimeout rockcut-ui/tests`. I count 34 today. Check that it matches
   the plan's 19 files, and list any difference.
2. **Each fixed wait:** read what it's waiting for, then replace it with the real signal:
   - a web-first `expect`;
   - `expect.poll`;
   - `page.waitForResponse`;
   - `page.clock` for app timers.

   The plan names the `page.clock` cases: the 7 s snackbars (`d56-gantt:102`, `d49-undo-retry:70`) and
   `stray_401`'s 10 s recheck.

   For `pwa-update`, try `page.clock` first. If the service worker's timers don't follow it, poll for the
   bar or `<html data-build>`.
3. **Drag helpers** (`production/schedule.ts`, `production/device.ts`, and the long-press holds):
   - **`longPress`:** the hold stays, because it imitates the app's threshold. Name the app constant it
     must exceed (find it in `src/components/dnd/`) in the comment, and import it if you can.
   - **Everything else:** replace each pause with a wait for the drag state, the overlay, or the target
     lane. Keep a pause only if dnd-kit needs it between moves, with the reason in a comment.
   - **`followToLane`'s** 40 ms × up to 200 steps: wait for the lane to change, per spec §3.5.
4. **The 4 pixel cases** (spec §3.4):
   - close by `Escape` or a click on the named backdrop;
   - move the mouse away to a point taken from a found element.
5. **S9 in `beer-board-device`** (your Stop 3 note): add it to `SHARED_STATE`. The wrong codes count
   toward the device's lockout, and a retry adds more. Fix it only if it's simple and inside the rules,
   for example resetting the lockout in an `afterEach` through an API the test already uses. Otherwise
   record it.
6. **Log every change** in the COMPLETE doc: file:line, before, after, or "kept, because…".
7. **A removed wait that exposes a race is a finding.** Make the test wait for the right signal. If the
   race is in the app, report it (see Product code), and record it in `KNOWN_FLAKES` or
   `SHARED_STATE` as it fits.

## Checks

- `grep -rn waitForTimeout rockcut-ui/tests` finds only the kept pauses (expected: only `longPress`, if
  no signal exists). Each has a comment and an `eslint-disable-next-line` with the reason.
- Run every touched spec file with `--repeat-each=3`, in groups of files under about 10 min per run, and
  through `pnpm e2e` so the stages and couplings apply. 0 failed and 0 flaky. A flaky result is a
  finding, not a pass: fix it, or report it.
- Give the time before and after for each file that used `page.clock` or a drag helper. Measure both
  with the same filter: one run on the old code (`git stash` isn't allowed; use the commit before your
  change in a temporary worktree, or the times in G2's JSON under `e2e-results/20261203-101527/`), and
  one on the new.
- Lint shows only the 3 known errors, both typechecks are clean, the `impact.ts` self-checks pass, and
  `--list` gives 1,169. If a change moves a test's line, update its `KNOWN_FLAKES` or `SHARED_STATE`
  line (the self-check will tell you).

## Reply with

- Your commits.
- The before and after `waitForTimeout` counts, and what's left and why.
- The `data-testid`s added.
- Any app races found.
- The `--repeat-each=3` results per file group.
- The per-file times.
- `LEAD:` notes: anything only a full or DEV run can prove.

Then stop. I'll run the full suite (G2 again) and compare it with 74.1 min.
