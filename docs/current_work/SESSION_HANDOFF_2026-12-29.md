# Session handoff: 2026-12-29

## Where things stand

**Prod is `v2026.12.27-2`:** the security hotfix (API v49 / UI v44; rollback = API v48 / UI v43 images, no
migrations). Matt's prod check and the Samsung check passed on 2026-12-28. The mint 1.12.1 advisory goes in the
**next hotfix** (Matt), not D74.

**D74: QA gate speed and flaky tests,** on branch `d74-qa-gate-flakes` (HEAD `2dca2fdc`, clean, not pushed). **Stops 0–5
are done; next is Stop 6 (the gates).**
- Spec (approved): `docs/current_work/specs/d74_qa_gate_flakes_spec.md`. Plan:
  `planning/d74_qa_gate_flakes_plan.md`. Record: `stepwise_results/d74_qa_gate_flakes_COMPLETE.md` (Stops 1–5,
  both lead QA notes, the Runs table). Briefs: `prompts/d74_builder_brief_stop1.md` … `stop5.md`.
- **Stop 3 (DEV measuring run, Dec 29 00:01, 151 min, 1,398 passed / 8 failed / 9 flaky):** the turn routes were
  3.6% of requests but 33% of time and 36% of DB time (~600 queries a call); 47% of request time was waiting for the
  one DB connection. Matt picked §3.3 option a.
- **Stop 4 (the slow route):** the turn page and its saves load once and in bulk (`ReadMemo`, `LotPool`, summary
  build, exact on-hand sums in the database). A turn page went from 1,000–3,900 queries to 125–140 and no longer
  grows with history; query budgets in `test/rockcut_api/production/d74_turn_page_test.exs`. Used-up lots leave the
  turn screen's pickers (Matt; exceptions: lots this batch drew, preferred, pitched or planned). `mix
  rockcut.history_load` builds a local "years of history" DB; `scripts/d74_turn_golden.sh build|save|check` compares
  the turn page's output. **One migration:** the index on `brew_turn_checks (brew_turn_id)` (20261229120000;
  rollback needs no snapshot). Lead QA of the lot picker passed.
- **Stop 5 (known races):** 13 tests fixed in the tests, each proven by a repeat run (10–32 repeats);
  `KNOWN_FLAKES` 63 → 56. Two app fixes Matt approved: the Scheduler's week in the address
  (`/scheduler?week=YYYY-MM-DD`, replace on move, bad or missing = this week) and Back after a delete never showing
  the deleted row (in `dropWhenLeft`, all five pages). Lead QA of both passed. Still in `KNOWN_FLAKES` until DEV
  proves them: S123 ("Set a new password") and task-board S16 (`task-board-tasks.spec.ts:345`). Repeat runs of
  events_manager S2 collide with their own copies (repeat-only; left).

**Local timing so far:** run 3 of 2026-12-28 = 58.3 min (1,418 passed, 2 failed, both since fixed in Stop 5).

## Next

1. **Stop 6, local:** a full local run (`caffeinate -dims pnpm e2e`, Mac plugged in, own herdr tab with `tee -i` and a
   `pwwatch.sh` split; not started 23:00–midnight) and `mix test` twice with seeds. Reseed local first if the seed is
   stale (stop the API in w1:p2, `mix ecto.reset`, `mix phx.server`). Expect 0 failures (G10).
2. **Then ask Matt about DEV** (only after the local pass). Two DEV gates in a row at `--workers=2`: claim DEV in conv
   80, deploy API + UI from a clean worktree with the SHA build args, scale `rockcut-api-dev` to shared-cpu-2x / 2 GB,
   reseed (after midnight if the run is after midnight), run `caffeinate -dims env E2E_TARGET=dev pnpm e2e
   --workers=2`, copy `/data/request_timing.log`, run the report script, scale back to 1x / 512 MB, post "DEV: free".
   Done = no failures outside `KNOWN_FLAKES` (G9). Watch: S123 and task-board S16, and whether the Stop 3 turn-screen
   failures (d66-brew-turn, d72-* specs, d66-readings) are gone; compare the time with Stop 3's 151 min.
3. **Stop 7:** worker trial on DEV at 3, then 4 workers (same DEV size); keep the higher count only if clean.
4. **Stop 8:** close-out: `KNOWN_FLAKES` notes, the workflow doc's worker count, the COMPLETE record, PR to `develop`.
   Release notes: D74 has one index-only migration.

## Builder

Pane "builder" (w1:p9R, tab "build"). Its context is all Stop 5: `/clear` it before Stop 6 or 7 work. Watch with
`~/.config/herdr/scripts/watch_agent.sh builder <seq>` in the background. Today it once stopped to ask a question without a state
change (10:29, idle ~20 min); if a watcher seems quiet too long, read the pane.

## Other open items

- Remove the old DEV worktree `~/src/rockcut-d74-dev` (detached at `9b37fff2`) when DEV work no longer needs it.
- D73 (brite additions) is on hold; idea 6 (a recorded ABV for blended beers like Canyon Crusher) was added
  2026-12-28 in `planning/d73_scoping_notes.md`.
- Brew history (`~/src/brewsheets`): Matt is reviewing flags in the "brew review" tab (pane w1:pK6, ~3,000 open);
  batch 1650 is on hold for his recheck. The 2026-12-28b review answers were applied (63 fixes, 42 batches).
- Scratchpad helpers (may be cleared): `turn_queries.exs` (queries per helper), DB backups before reseed and index.
