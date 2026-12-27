# Session handoff, 2026-12-21 (written ~23:00)

Replaces `SESSION_HANDOFF_2026-12-20.md`. **D66 is closed**; next is **D72 scoping** with Matt (no spec until
he says scoping is done).

## D66 (brew day): COMPLETE, merged to `develop`
- Pushed `8108706` + `26cafe2`, then the close-out docs (`0063fc3`). **PR #106 merged** (merge commit) →
  `develop` **`431ed43`**. Prod unchanged (`v2026.11.25`).
- **DEV QA** (agent `devqa66`, `~/src/rockcut-d66-devqa/`, 20:15–22:29 on `8108706`, scaled up + reseeded):
  **fail**, 2 must-fix, 3 should-fix, 5 minor; no 500s; 16 of 17 local fixes hold; nothing seeded or real
  changed (YB4 `has_history` now set). Report `stepwise_results/d66_dev_qa_report.md`; record
  `stepwise_results/d66_brew_day_COMPLETE.md` "DEV gate".
- **Matt carried all ten gaps to D72 Stop 0** (D66 ships only with D72 and D69): tasks **7092–7101**.
  **7092** (hop swapped with Change… keeps the old name; used counted as the old hop; leaks into other
  batches' Need and flags: a data bug, do first) and **7093** (turn screen "Pitch yeast" row and Brew Log
  show 36.6 lb at a nominal count; the Pitch form uses the brink's count) are **must-fix and block the
  release**. 7094 bittering prompt repeats; 7095 Make a draft: **no scaling (Matt)**, spec §4.2 and L14
  updated; 7096 Link a source replaces a No record pitch's amount; minors 7097 (lot-only change "1.5 → 1.5
  lb"), 7098 (°P one decimal in logs), 7099 (device sees Recipe button), 7100 (Back on Edit Batch leaves the
  page), 7101 (stale sentence gives the check time).
- QA's observations (not gaps) worth a look in D72: "Check off Brew day?" offers Open the schedule, not a
  direct check-off; "No brew record" stays in the turn header after a turn; Change… on the device before
  Start; "Show Brew Log" clipped at 1366 px; the Gantt dialog still says the number is set at check-off.
- Closed the 18 D66 tasks (3856, 4084, 4986, 4987, 4989, 5203, 5910, 6302, 6303, 6503, 6507, 6711, 6712,
  6895–6899).

## DEV
- Runs `develop` **`431ed43`** (API v125 / UI v130), shared-cpu-1x / 512 MB, healthy. **Claim released** in
  conv 80 (msg 136442). Snapshot before `8108706`: `vs_K3PpVV1PY5DSzDMOgekD`.
- `rockcut-ui/tests/.playwright-auth` holds **DEV** tokens: run `npx playwright test --project=setup` before
  a local Playwright run.

## D72 (brew turn screen redesign): scoping, next
- Mock: https://claude.ai/artifact/RgzenYwwuL2Z6okLNtXV4K (boards Brewing `Main.dc.html`, Finished
  `Finished.dc.html`). Decisions so far: `SESSION_HANDOFF_2026-12-17b.md` § D72 (one desktop page, stacked
  collapsible stages Turn log → Mash → Lauter → Kettle fill → Boil → Post Boil → Notes → Later; sticky header
  with two timers, "Brewing: … · also here: …", collapsible targets table; hops' actual added time → IBU;
  10–15 s refresh; ⋮ per line, "+ Add addition"; finished turn read-only until Edit). Write the shared pieces
  as building blocks D69 reuses.
- **Open questions put to Matt (unanswered):**
  1. Phone (360 px) and the landscape brewhouse tablet: how the stages and two timers fit (the mock is
     desktop).
  2. Carry-ins that land on the new screen: which pitch weight the header / Post Boil shows (7093); where
     the bittering prompt lives (7094); History/Log wording in the Turn log (7097, 7098, 7101).
  3. QA observations touching the flow: "Check off Brew day?", "No brew record" in the header, Change…
     before Start on the device.

## Herdr
- Lead `w1:t1` (`w1:p1`, API `w1:p2`, Vite `w1:p3`; local servers up, checkout on `develop`). Builder
  `w1:t62` (clear before new work). The old E2E/QA tabs and the D66 DEV QA tab are closed.

## Series
D72 → D69; D66, D67, D68, D72 and D69 release together after D69 (prod still `v2026.11.25`). Next new ID
**D73**.
