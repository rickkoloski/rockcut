# Session handoff, 2026-12-09 (night)

Replaces `SESSION_HANDOFF_2026-12-09.md` (morning: D67 spec and plan done, Stop 0 not started).

## Where things stand

- **Prod:** `v2026.11.25` (D63), unchanged. D66, D67, and D68 release together.
- **DEV:** `develop` @ `c89ad64`, 1x / 512 MB, **free** (conv 80). Not touched this session.
- **D67 branch** `d67-planned-need`, **local only, not pushed**, HEAD `604647a` (22 commits on `c89ad64`).
  Fallback: local tag `pre-d67-2026-12-09` → `c89ad64` (not pushed).
- **Stops 0, 1, and 2 built and committed.** Stop 2's Playwright has **not run** (Matt: stop before PW
  tonight). Next new ID: **D72**.

## What's done (details in `stepwise_results/d67_planned_need_COMPLETE.md`)

- **Stop 0:** 6285 (Edit Batch without a batch number); read timing by part on the schedule and both board
  GETs (`SCHEDULE_TIMING`, `:info` line + `Server-Timing`; on in dev/DEV); reseed in 9 stages + 6
  user-reference indexes (task **6710**); `impact.ts` couplings. **Finding:** the Gantt read is ~7 ms
  locally; D71's 6.5–7 s DEV case was the **task board All departments** read, not the Gantt.
- **Stop 1:** First Wort (Use, IBU in all three equations, bittering, factor setting 1.10, Brew Log),
  version names kept on publish, rename, delete an unused published version (`recipe_notes`),
  `Recipes.used_by/1`. Recipes Playwright passed twice.
- **Stop 2:** recipe version, turns, and day split on batches; Recipe picker in Plan batch, the Gantt batch
  dialog, and the old Edit batch; `batch_history` + History list; Publish → Move batches;
  `Release.attach_recipes/1` (tested, never run outside the test DB); `[SEED]` recipes on Altruism P1,
  Enos, Oktoberfest X1. ExUnit **3,397 / 0**. Specs `d67-batch-recipe.spec.ts` (8 + 2 fixme) and
  `d67-move-batches.spec.ts` (2) **written, not run**.
- **Decisions:** `docs/current_work/prompts/d67_lead_decisions_1.md` (DEV measured at the Stop 6 gate,
  Stop 4 budget +20 % on Stop 0's local 7.4 / 6.9 ms; "Draft n" dropped on publish, typed names kept;
  `batch_history`; Rick's check-in items). `attach_recipes` also covers pencilled batches (spec L15 says
  planned): lead accepted, told Matt.
- **Local dev DB** is migrated through `20261209140002`. Backups from before Stops 1 and 2 were in the
  lead's scratchpad (may be gone after a reboot; not needed).

## Next steps

1. **Reseed locally, then the full local Playwright run** (Stop 2 touched shared files, so `--changed`
   selects everything anyway): its own herdr tab, `caffeinate -ims`, `2>&1 | tee -i <log>`, a
   `pwwatch.sh` split. Not after 23:00.
2. Failures → a Stop 2 fix brief for the builder (clear it first).
3. **Stop 3 brief (locations, spec §8.1–8.2):** start with **lead decisions 1 item 4**, the recipe
   editor's 634 product-list fetches (bound them with a check). Keep the migration rule (builder commits a
   migration alone; lead backs up the dev DB, migrates, restarts the API). Stop 3 lists every movement
   write path first (plan).
4. Stop 3 is followed by another full run (plan: full runs after Stops 2, 3, and 5).

## The builder

- herdr tab **build** (pane `w1:p92`), agent `builder`, started this session with the standard
  `--disallowedTools` flags. **Clear it before the next brief**; everything it needs is in git: the
  spec, plan, `d67_builder_brief_stop0–2.md` ("Where and how" is in Stop 0's), `d67_lead_decisions_1.md`,
  and the COMPLETE doc (its Stop 0–2 sections and "For Stop 3" notes). Nothing lives only in its
  context.
- From its Stop 2 report, for Stop 3: brands with recipes can't be deleted (the reseed cleanup clears batch
  recipes first); `batch_history` is there for any batch change worth a line.
- After a herdr restart, check the builder's flags (`herdr pane process-info`) and restart it if they're
  missing.

## Rick (conv 80)

- His check-in (msg 122156) answered in msg **125173**: D70 record filled (`3cbe76f`), commit → ready lines
  (D70 1 h 46 min, D71 1 h 28 min), backlog **6711** (`ingredients` at 4 workers, after Stop 3) and
  **6712** (Brew Log sequential requests; Scale line-by-line saves).

## Raise when relevant

- CLAUDE.md "Handoff:" pointer is stale (says `SESSION_HANDOFF_2026-11-25.md`); its 4055/4056 "queue"
  wording too: Matt moved both to the **backlog** (2026-12-09). Fix at D67's close-out.
- **Hersbrucker** isn't in the hop catalog; Matt adds it himself.
- At the DEV gate (Stop 6): delete Matt's Galactic test recipe on DEV, reseed, import the 19 recipes,
  measure the schedule and board reads (`schedule_read` / `board_read` log lines), record commit → ready.

## Standing rules (unchanged)

- Builder never pushes, merges, or checks out. Matt's OK before any push or DEV step.
- Never commit or paste recipe data; the import file and workbook stay git-excluded.
- No `find /` or `find ~`. Filter Bearer/Authorization lines from anything printed.
- Long runs in their own herdr tab with `tee -i` (never `> log`) plus a watch split; reseed before full
  runs; no full run started after 23:00 Denver.
- Oxford comma everywhere.
