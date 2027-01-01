# D76: scoping notes (Gantt, Scheduler and the brewhouse device)

Split from Matt's D75 list 2026-12-30 (`d75_scoping_notes.md`). Not scoped yet: no spec until Matt says scoping is
done.

## Decisions

1. **(Matt, 2026-12-30)** D76 = the Gantt, Scheduler and brewhouse-device items below; D75 is messages, notes and
   files.

## In scope (proposed)

- **4238:** move the Scheduler grid's D13 drag (HTML5 drag and drop, `pages/schedule/WeekGrid.tsx`) onto the
  shared `@dnd-kit` layer (`components/dnd/`): touch and keyboard drag; D13's behavior kept.
- **6107:** confirm before deleting a shift or event (same Scheduler screens).
- **4670:** Production Gantt ideas from Bryntum; pick two or three of the six (fix buttons for tank flags,
  planned vs actual, tank capacity row, brewery-wide date bands, print / PDF, live updates). D67 already added fix
  buttons for the stock flags (Short, Not ready, volume); the tank fixes are not built.
- **7108:** a schedule write's response reads batches outside a transaction (`Schedule.batches/2` from
  `render_write/4`); goes with 4670's live updates.
- **7165:** 48 px touch targets on the brewhouse device outside the turn screen (side nav, task board, Production).
- **7105 (optional):** DEV's changed-range board fetch takes 6.5–7 s (`GET /api/boards/:dept/tasks` was the top
  route by total time in D74's DEV gate 1).
- **7348 (Matt, 2026-12-31):** dragging a batch to the bottom edge of the Production chart scrolls it past its real end, so the
  batch can land in the wrong tank. On prod, older than D73. Likely in `useTimelineDrag.ts`. Its test needs a window short
  enough to scroll: D73 made the window taller in the specs that hit it.

## Open questions (for scoping)

- Which 4670 ideas.
- Mockup first? (ask before the spec)
