# Session handoff, 2026-12-09

Replaces `SESSION_HANDOFF_2026-12-08.md` (D71 gates and close-out history are there and in the D71 COMPLETE doc).

## Where things stand

- **Prod:** `v2026.11.25` (D63), unchanged. D68 recipes is on `develop` only; Matt will release **D66, D67, and D68 together**.
- **DEV:** `develop` @ `c89ad64` (D71 merged), 1x / 512 MB, **free** (conv 80).
- **D71 COMPLETE.** Series now **D67 → D66 → D69**. **Next new ID: D72.**

## D67 planned need: spec and plan done, Stop 0 not started

- **Branch:** `d67-planned-need`, local only, cut from `develop` @ `c89ad64`, **not pushed**.
  - `dbc1ae2`: spec, **APPROVED**: `docs/current_work/specs/d67_planned_need_spec.md`
    (§2 decisions 1–18, §17 lead assumptions L1–L16 as Matt reviewed them).
  - `e90ea4a`: plan: `docs/current_work/planning/d67_planned_need_plan.md` (Stops 0–6, risks, release).
- **All scoping decisions** (D67, plus D66's "Add yeast to a brink" and the draw-down-at-use rule) are in memory
  `rockcut-d63-recipes-scoping.md`. Read the spec rather than re-deriving anything.
- **Matt has not yet said yes to starting the builder.** The last question to him was: "Do you want me to write
  the Stop 0 brief and start the builder?" Ask once when he's back.

## Next steps

1. With Matt's yes, write `docs/current_work/prompts/d67_builder_brief_stop0.md` (spec §3 + the plan's Stop 0):
   - **6285:** planned batches and split parts save without a batch number.
   - **Schedule fetch speed:** measure `Schedule.load/3` by part, locally and on DEV (no tokens printed); fix what
     dominates; record the baseline. Stop 4 must stay within +20% of it.
   - **DEV reseed timeout:** split `seed_synthetic()` into transactions under 15 s.
   - **`impact.ts`:** add the missing couplings.
2. Prompt the builder via herdr; background `~/.config/herdr/scripts/watch_agent.sh builder <seq>` (if no
   `completion_seq` prints, take `state_change_seq` from `herdr agent list`). The builder's dim input text is a
   suggestion, not Matt.
3. Lead to-do: file the PortableMind task for the DEV reseed timeout (per the plan).

## Raise when relevant

- Tasks **4055** and **4056** (events in calendar feeds; company-wide events): reminded, no decision yet.
- CLAUDE.md "Handoff:" pointer is stale (points at an older handoff).
- **Hersbrucker** isn't in the hop catalog; Matt adds it himself (needed for First Wort examples).
- At the DEV gate (Stop 6): delete Matt's Galactic test recipe on DEV, then import the 19 recipes. The DEV
  reseed wipes imported recipes, so import after reseeding.

## Standing rules (unchanged)

- Builder never pushes, merges, or checks out. Matt's OK before any push or DEV step.
- Clear the builder at stop boundaries unless its context is small.
- Never commit or paste recipe data; the import file and workbook stay git-excluded.
- No `find /` or `find ~`. Filter Bearer/Authorization lines from anything printed.
- Long runs in their own herdr tab with `tee -i` (never `> log`) plus a watch split; `caffeinate -ims`; reseed
  before full runs; no full run started after 23:00 Denver.
- Oxford comma everywhere.
