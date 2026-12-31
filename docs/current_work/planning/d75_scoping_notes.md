# D75: scoping notes (messages, notes and files)

Proposed by Matt 2026-12-30; split from a wider list the same day (the Gantt and Scheduler items went to D76,
`d76_scoping_notes.md`). Not scoped yet: no spec until Matt says scoping is done.

## Decisions

1. **(Matt, 2026-12-30)** D75 = messages, notes and files. D76 takes the Gantt, Scheduler and brewhouse-device items.

## In scope (proposed)

- **Clickable web links** in messages, tasks, boards and other notes. Only `http(s)` links, opened in a new tab
  (`rel="noopener noreferrer"`), never `javascript:` or other schemes; one shared text component where notes show.
- **Images and other files** sent or uploaded through messages, tasks and boards.
- **7252:** notes and text fields with no length cap (413 over 1 MB since plug 1.21.0). Caps on every text field,
  decided with the upload limits.
- **4990:** messages can't be deleted (a DEV test message is stuck).

## Open questions (for scoping)

- Files: where they live (Fly volume, or object storage such as Tigris), size and type limits, image previews,
  the phone camera, shared tablets (upload or view only), who sees a file (exactly who can see its message,
  task or card), what a delete does to its files, backups (SQLite snapshots don't cover object storage), prod cost.
- 4990: who can delete a message (author only, managers too), and whether a deleted message leaves a
  "message deleted" line; deleting its files.
- Which "other notes" get links (batch Log notes, recipe notes, Idea Board cards, …).
- Mockup first? (ask before the spec)

## Size

About D53 (Boards). Files are most of it and get their own scoping round.
