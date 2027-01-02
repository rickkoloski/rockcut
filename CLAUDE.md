# Rockcut Brewing Co

Brewery management app for Matt at Rockcut Brewing Co, Estes Park, Colorado.

## Technology Stack

| Component | Technology |
|-----------|-----------|
| API | Phoenix 1.8 (Elixir) — port 4002 locally |
| Database | SQLite (WAL mode) |
| Frontend | React 19 SPA (Vite, MUI 7, pnpm) — port 5174 locally |
| Hosting | Fly.io (rockcut-api.fly.dev, rockcut-ui.fly.dev) |
| Auth | Bearer tokens, EnvAuth pattern |
| Data Grid | datagrid-extended (vendored stub in `rockcut-ui/vendor/`, task 3999) |

## Current Work

Active deliverables live in `docs/current_work/`:
- `specs/` — What to build
- `planning/` — How to build it
- `prompts/` — CC instructions
- `stepwise_results/` — Completion records
- `issues/` — Blocked items

## Project Structure

```
rockcut/
├── rockcut_api/          # Phoenix API
│   ├── lib/rockcut_api/brewing/  # 13 Ecto schemas + context
│   ├── lib/rockcut_api_web/      # Controllers, router, plugs
│   └── priv/repo/                # Migrations, seeds
├── rockcut-ui/           # React SPA
│   ├── src/pages/        # Route pages (brands, recipes, ingredients, batches, settings)
│   ├── src/components/   # Shared components (FormDialog, PageHeader, StatusChip, etc.)
│   ├── src/hooks/        # useApiQuery, useApiMutation, useAuth
│   └── src/lib/          # api.ts, types.ts, queryClient.ts, parseApiError.ts
└── docs/                 # SDLC documentation
    ├── current_work/     # Active deliverables
    ├── chronicle_by_concept/  # Completed work by domain
    ├── templates/        # Doc templates
    └── process/          # SDLC workflow docs
```

## Running the Project

```bash
# API
cd rockcut_api && mix phx.server    # http://localhost:4002

# UI
cd rockcut-ui && pnpm dev           # http://localhost:5174

# Deploy
cd rockcut_api && fly deploy --remote-only --build-arg GIT_SHA=$(git rev-parse HEAD)
cd rockcut-ui && fly deploy --remote-only --build-arg VITE_GIT_SHA=$(git rev-parse HEAD)

# Seed prod
fly ssh console -a rockcut-api -C "/app/bin/rockcut_api eval 'RockcutApi.Release.seed()'"
```

## Key Patterns

- **API params**: Flat (not nested). `{ name, category_id }` not `{ ingredient: { name } }`
- **useApiUpdate**: Callers spread payload: `{ id: item.id, ...payload }`
- **FormDialog**: Handles preventDefault internally; child dialogs just pass `async () => {}`
- **Error handling**: All form dialogs catch mutations, display via `parseApiError` + FormDialog `error` prop
- **Batch size units**: LOV — `bbls`, `gallons`, `liters` (backend + frontend must stay in sync)
- **datagrid-extended**: a vendored stub (`rockcut-ui/vendor/datagrid-extended`, plain MUI `DataGrid`) imported through a Vite alias; types come from `src/datagrid-extended.d.ts`. The plain grid is intended (Rick, msg 83601). The UI Docker build installs from `pnpm-lock.yaml` with `--frozen-lockfile`, and pnpm is pinned via `packageManager` (task 3999).

## Auth

- **Local dev + DEV server:** fictional `@rockcut-test.com` personas only (D30). Agents log in with a minted token (`mix rockcut.synthetic.token <persona>`), not a password — see `docs/process/test-credentials-policy.md` and `rockcut-ui/tests/RUNNING.md`. The seed password is a secret (PortableMind file shared by Matt + Rick; locally in gitignored `rockcut_api/.env.synthetic`).
- Prod secrets: ADMIN_EMAIL, ADMIN_PASSWORD_HASH, STAFF_CODE_KEY (D37: 32 bytes base64; the API won't boot without it, and losing it makes stored staff codes unreadable) (Fly secrets). Humans only.

## Conventions

- **Deliverable IDs**: D1, D2, ... Dnn (sequential, never reused)
- **Next deliverable**: **Prod is `v2026.12.27-2`** (security hotfix on top of `v2026.12.27`, PR #110 squash `061ae612`: API v49 / UI v44; rollback = API v48 / UI v43 images, no migrations). `v2026.12.27` (release PR #109, squash `c05e3433`: API v48 / UI v43; rollback = restore snapshot `vs_OlaJB9vy6No8cn5b5oYqn8Ov`, then API v47 / UI v42) shipped D66, D67, D68, D70, D71, D72 and D69. Matt's prod check and the Samsung tablet check (tone, wake lock; the tablet has no vibration motor) passed (2026-12-28). Before it: `v2026.11.25` (D63), `v2026.11.24` (security hotfix), D64 in `v2026.11.23`, D65 in `v2026.11.22`, D62 in `v2026.11.20`, D61 in `v2026.11.19` and D60 in `v2026.11.18`. Prod shared devices: Tablet-1, Tablet-2 (Taproom) and "Brewery Test 1" (the brewhouse device, home Brewery).
  - **Series, in order:** the series is done: D66 brew day, D67 planned need, D68 recipes, D70 QA gate, D71 per-worker test users, D72 turn screen redesign and D69 fermentation are **on prod in `v2026.12.27`**. D71's watch-only items (Taproom Daily lock, S138's DEV time budget, DEV's slow changed-range fetch) are in `stepwise_results/d71_per_worker_users_COMPLETE.md`. Each deliverable's carried items are in its `stepwise_results/*_COMPLETE.md`. °Plato 4987. **Matt's rule:** a brew is always saved; a yeast pitch with no matching record is marked "Yeast source needed". Left for `develop`: the pnpm 12 tooling advisory (Matt).
  - **Next new ID:** D77. D73, D75, and D76 are taken by planned deliverables (`planning/d73_scoping_notes.md`, `d75_scoping_notes.md`, `d76_scoping_notes.md`). D74 (QA gate speed and flaky tests) is complete on `develop`, not on prod.
  - **Backlog:** 6107 (Scheduler delete confirm), 5789 (may a manager edit their own name and email), 4055 (events in calendar feeds), 4056 (company-wide events), 6301 (plain wording when saving or deleting a row someone else deleted, remaining dialogs), 4990 (messages can't be deleted), 4238 (Scheduler drag onto the shared `@dnd-kit` layer), 4670 (Production Gantt ideas), 7248 (the Fermentation chart's hover shows one reading per day), 7165 (48 px targets on the brewhouse device outside the turn screen), 7347 (removing one turn's swapped hop also takes the recipe's hop off the other turns; API only), 7365 (pressing the day already highlighted on a turn's time isn't remembered after a reload), 7366 (a check-off changed after a lost reply is refused under the person's own name), 7367 (Retry of a lost Now records the Retry's time), 7368 (a refused yeast pitch shows its reason only at the top, and the form empties), 7378 (Add note saves a half-filled time as now), 7379 (Events and time off: Save does nothing with a half-filled time), 7348 (dragging a batch to the Production chart's bottom edge can drop it in the wrong tank; D76), 3855 (SQLite → Postgres trigger conditions and steps), and configurable RBAC 3847 (phases 2–6: 3849–3853; roadmap `planning/rbac_configurable_authorization_roadmap.md`).
  - **Gate order (D44, D60–D65):** local gate → independent local QA (360 px, slow network, two people on one record) → DEV Playwright + a shorter DEV QA, in `docs/process/three_environment_workflow.md` §3 (D70).
  - **Build SHA:** `/api/health` reports `{env, sha}`. DEV deploys pass `--build-arg GIT_SHA=…` (API) and `VITE_GIT_SHA=…` (UI); prod deploys pass both, plus `VITE_BUILD_ID`.
  - D19–D72 are on prod (D57 merged into D56). Handoff: the newest `docs/current_work/SESSION_HANDOFF_*.md`.
- **Commit format**: `feat: implement D6 feature name` or `fix: description`

## SDLC Process Compliance

This project follows the SDLC framework from `~/src/pm-sdlc/`.

**Every deliverable follows `docs/process/three_environment_workflow.md`** (Rick, 2026-09-28): spec with persona scenarios → local gate → DEV gate (claim DEV in PortableMind discussion 80, full Playwright on DEV, independent agent pass) → prod release from a tag. Read it at the start of each deliverable. The §2 one-time branch cleanup is **done** (2026-09-30): `develop` is the default branch and every deliverable branches from it as one flat PR; `main` is what prod runs, and hotfixes branch from `main` and merge to both.

**CC must:**
- Follow the deliverable workflow (Spec → Planning → Implementation → Result)
- Use deliverable IDs (D1, D2, ...) for all new work
- Create specs before implementing non-trivial features
- Document completions in stepwise_results/
- Ask before deviating from established process

**Do not:**
- Skip the spec phase for significant work
- Implement features without deliverable IDs
- Deviate from the process without explicit approval

If unsure about process, reference `~/src/pm-sdlc/lifecycles/native.md`.

## Completed Deliverables

| ID | Description | Concept |
|----|-------------|---------|
| D1 | Data Model — 13 tables, migrations, seeds | 01_data_model |
| D2 | CRUD APIs — 13 controllers, 65+ routes | 01_data_model |
| D3 | Deployment — Both apps on Fly.io | 03_deployment |
| D4 | Auth — Login gate, bearer tokens, EnvAuth | 04_auth |
| D5 | Scaffold UI — Full React SPA with CRUD forms | 02_scaffold_ui |
| D6 | Formula Execution Service — FormulaCatalog, FormulaRuntime, 3 brewing formulas | 05_dynamic_formulas |
| D7 | DataGrid Formula Engine — parser, evaluator, remote functions, visual indicators | 05_dynamic_formulas |
| D8 | Formula Editing UX | 05_dynamic_formulas |
| D9 | Column Visibility Toggle — 8 grids | 02_scaffold_ui |
| D10 | Users & Tiered Authorization — users/departments/memberships, Authz, module gating, user management (replaces EnvAuth) | 06_auth_roles |
| D11 | Staff Scheduling — company-wide positions, department shifts, draft→publish, open-shift claim, agenda UI | 07_scheduling |
| D12 | Schedule Weekly Grid + Color Palette — Mon–Sun grid, department colors, unpublish, publish-week, roster | 07_scheduling |
| D13 | Schedule Grid Drag-and-Drop — reschedule/reassign/unassign (auto-draft); any employee any department | 07_scheduling |
| D14 | Scheduling Templates — position standard hours, copy previous week, named week/day templates | 07_scheduling |
| D15 | Schedule Bulk Actions & Roster Controls — delete/publish week, hide-from-schedule, employee order | 07_scheduling |
| D16 | Time-Off Requests — PTO/Sick/Unpaid/Personal, partial/full day, approve-deny, grid off-markers | 07_scheduling |
| D17 | Calendar Feeds — ICS user/department/whole-schedule feeds (Google/Apple sync), rotatable tokens | 07_scheduling |
| D18 | Notifications — core + in-app bell + email, per-user prefs; publish/assign/open events | 08_notifications |
| D19 | PWA — installable app shell (vite-plugin-pwa/Workbox manifest + service worker + icons + install prompt); app-shell precache, no API caching | 02_scaffold_ui |
| D20 | Department-Grouped Navigation — collapsible left nav (Schedule, per-department headings, Admin, Messages); /schedule agenda + /scheduler grid split | 06_auth_roles |
| D21 | Web Push Notifications — web_push channel in the D18 dispatcher (VAPID/web_push_ex + Req), push_subscriptions, custom service worker push handlers, per-device enable UI | 08_notifications |
| D22 | Shift Reminders — one reminder ~1h before a published shift (shift_reminder event); lightweight GenServer scanner + shift_reminders dedup ledger | 08_notifications |
| D23 | Team Messaging — derived pre-defined channels (All-staff, Managers, per-department); full-history access from membership; message_posted email+push; /messages UI + unread badges | 08_notifications |
| D24 | Scheduling Conflict Warnings — non-blocking, client-side detection (approved time-off overlap + double-booking); marked chips + tooltip + week banner in the grid, live warning in the shift dialog (src/lib/conflicts.ts) | 07_scheduling |
| D25 | Employee Availability — recurring weekly self-declared slots (unavailable/preferred), availability_slots table + RockcutApi.Availability + /api/availability + /availability editor page; unavailable slots feed conflicts.ts as an `availability` conflict kind. **+ Time-off enhancements** (same push): cross-day timed requests; grid off-chips show times + pending (amber) distinctly; managers/owners enter time off & availability on-behalf of managed employees (Authz.can_manage_user?); approval workflow — approve own, cancel/deny an approved request (confirm step), date-sorted lists, "Approved by" | 07_scheduling |
| D26 | Company-wide Home + Brewery Dashboard — new generic `/` landing (quick-link cards) for all employees; old brewers' dashboard moved to `/brewery` (brewery-only), reached via Brewery → Dashboard; top-level Home nav link; catch-all route → `/` | 02_scaffold_ui |
| D27 | Per-position color shades + scheduler polish — `positions.color_shade` (HSL lightness of the dept hue) with a swatch picker; color controls moved **into** the Manage-positions dialog (standalone Colors dialog removed); agenda chip shows position only; week-grid name row = name + reorder arrows + ⋮ menu on one line | 07_scheduling |
| D28 | Production deploy readiness — first prod deploy of the scheduler-pwa line (fresh SQLite DB, shared `rockcut` Fly org): UI Docker build fixed (PWA deps, `vite build`, pnpm-workspace.docker.yaml), nginx `no-cache` for SW/shell, prod mail no-op stub, always-on single API machine + snapshots, reference-data + owner-only seed; runbook in `03_deployment/ref/production_deploy_runbook.md` | 03_deployment |
| D29 | RBAC capability model (design only) — inventory of all 48 authorization decisions; model = owner flag + fixed baseline + per-department roles; 8 modules (brewing department-bound); read/edit/manage × own/department/all; `Authz.scope` for lists; owner-only set; `counts_as_manager` role flag; decided change: managers limited to own departments for positions/templates/user create, roster order owner-only | 06_auth_roles |
| D30 | Shared DEV server + synthetic test accounts — `rockcut-api-dev`/`rockcut-ui-dev` (fly.dev.toml, DEV ribbon); 17 fictional `@rockcut-test.com` personas + scenario data behind a fail-closed guard (`ROCKCUT_ENV` + host allowlist); secret seed password (private PortableMind file) and 8-hour minted tokens for agents; Playwright scaffold (`rockcut-ui/tests`); credentials policy in `docs/process/test-credentials-policy.md` | 03_deployment |
| D31 | RBAC consolidation — every authorization decision through `Authz` (`can?/3` over every area, `scope/3` for lists, managers audience); frozen 394-test parity suite; boundary test fails the build on owner/role checks outside `Authz`; Brewery routes gated in the UI | 06_auth_roles |
| D32 | Schedule events — one-off and recurring (weekly/monthly-by-weekday, 12-month cap + Extend, this/following edits, Colorado wall-clock via `tz`), Events row in the Scheduler, published with the week; Bar → Taproom display rename (key stays `bar`); Colorado day bounds for week queries; SQLite single-connection default (G1) | 07_scheduling |
| D33 | Taproom device access — `users.kind` device accounts, one-time pairing codes (rate-limited) and revocable `dev_` tokens, deny-by-default `DeviceGate` + `Authz.Device`, read-only tablet UI with "Sign in as me" and a 5-minute idle return, Admin → Shared devices; PWA `orientation: any`; setup guide `docs/process/taproom_tablet_setup.md` | 06_auth_roles |
| D34 | Revocable sign-in sessions + profile page — `user_sessions` (HMAC-hashed `ses_` tokens; sign-out, password change/reset and deactivation revoke); pre-D34 tokens honored to expiry with a per-user cutoff; tablet "Sign in as me" sessions die at sign-out/idle return or after 15 idle minutes; Profile (Change password, Sign out of all other devices); show/hide on passwords; "Can't reach the server, retrying…" instead of signing out on network/proxy errors | 04_auth |
| D35 | Calendar feed links reset when someone leaves or loses access — shared feeds rotate in the same transaction (deactivation, demotion, owner flag removed); one "Re-subscribe" notification per recipient (in-app + push); Reset button asks and notifies; change-log entries for link resets and owner access; Calendar sync links on the API host (they never worked on prod before) | 07_scheduling |
| D36 | Backlog sweep + time-off conflict fix — timed time off conflicts only with overlapping shifts (all-day covers the day; Scheduler loads through the next Monday); `/live` socket dev-only; "Channel not found" / "Not available on a shared device"; tablet header at phone width; manifest content type; series-extend 404; DEV reseed cleans events/series/brands; tablet idle across tabs, abandoned "Sign in as me" form returns, offline sign-outs retried; null nav lists + top-level error boundary | 07_scheduling |
| D37 | Buy-a-Beer Board + staff codes — Taproom board of prepaid beers (add/redeem/edit/delete, atomic redeem), manager History + CSV export/import (Add/Replace, duplicate groups, stale-preview check, ignored columns); 4-digit staff codes (HMAC digest + AES-GCM under `STAFF_CODE_KEY`) identify the person for writes on the shared tablet, rate-limited per device; `nimble_csv`; fixes the D35 manager-removal "Forbidden" in Users & Roles | 09_taproom |
| D38 | Brewery Task Board — Brewery → Tasks: day columns with the published schedule header, Daily checks card, drag within/between days and to Future (shared `@dnd-kit` layer in `components/dnd/`), Unfinished card + Move all to today, "where should it show" for tasks finished on another day, History, Edit Daily items; Colorado "today"; phone width one day at a time with a bottom-sheet menu that Android back closes. On prod in `v2026.10.14` | 10_brewery_tasks |
| D39 | Recurring Brewery tasks + D38 follow-ups — weekly/monthly/quarterly/annual repeats kept 12 months ahead by the daily scheduler (`brewery_task_series`, shared `Recurrence`), this/following edits with split chains (`continues_series_id`, `internal_end`), Stop repeating, keep-or-remove for occurrences changed on their own, one-off → repeat; phone vertical all-days view with long-press drag between days and Android back closing every dialog; restore retired Daily items. On prod in `v2026.10.14` | 10_brewery_tasks |
| D41 | Department task boards — one board per department (Brewery, Taproom, Office, Sales) at `/tasks/:dept` with its own tasks, repeats, Daily items, History and schedule header; tables and modules renamed (`tasks`, `RockcutApi.Tasks`, `/api/boards/:dept`), access before the id, assignees from the board's department, leaving a department unassigns on that board; top-level Tasks nav + board switcher; Daily card hidden until a board has items; owners' read-only All departments view (`/tasks/all`). On prod in `v2026.10.14` | 10_brewery_tasks |
| D42 | Task board follow-ups + required password reset (4117) — the API refuses all but the reset flow while a reset is required (`PasswordResetGate`); First day (Today / Sunday / Monday, past days dimmed) and per-board settings; delete never-ticked retired Daily items; greyed-out cap; notes-only edits and Ends-only changes in repeating tasks; "After N times" kept across a split; foreign `before_id` 404; `no_one_scheduled`. On prod in `v2026.10.14` | 10_brewery_tasks |
| D40 | Shared tablets on the boards, shift-end reminder, dashboard card — a tablet reads/writes its home department's board with a staff code (`StaffCodeActing`, code in the body only, 5-minute "Acting as" window in the UI); staff codes for every employee; Brewery shift-end push (`task_reminders` ledger, D22 scanner); Brewery Dashboard Today's tasks card; `breweryDevice` persona. On prod in `v2026.10.14` | 10_brewery_tasks |
| D43 | UI tweaks — Hop Field light theme and Hop Field Night dark mode (`users.color_mode`: per person in the account menu, per tablet in Shared devices, Match this device), board layer colors, logos, title in the top bar, account menu, Tasks under Home, schedule button moves, Scheduler week totals and Move mode, finished Daily card, In-app/Push-only preferences, position menu, day header by start time. On prod in `v2026.10.15` | 02_scaffold_ui |
| D44 | Time off: Scheduler dialogs, Archive, notifications, badges — one dialog (Approve / Deny / Remove with a note) from the Scheduler, View Schedule's agenda (new time off rows) and the Time off page; current/future list + Archive; one Colorado last-day rule; review-state 409s for stale views; no own past requests, no overlap, a year ahead at most, notes ≤ 2,000; `time_off_requested` / `time_off_reviewed`; `pending_time_off` badges and the phone ☰ dot. First run of local QA before DEV. On prod in `v2026.11.17` | 07_scheduling |
| D45 | "New version available · Reload" prompt (task 4054): service worker in prompt mode, checks on screen wake and daily, shared tablets reload themselves when idle, first rollout reloads open pages once; View Schedule opens on today + 6; Hide shifts on the task boards (events stay). On prod in `v2026.10.16` | 02_scaffold_ui |
| D46 | Production setup (task 4629): Brewery → Production hub; tanks with out-of-service periods; phases and step types (seeded, built-in behaviors); process templates (Brew day at 0, Transfer/Filter into a new tank with CIP, links, ramps, issues banner, per-tank preview). On prod in `v2026.10.27` | 11_production |
| D47 | Production schedule (task 4630): batches from templates, P-numbers and brew-day batch numbers, the Gantt at Brewery → Production (phase bars, dots with initials, status lines, flags with sign-off, standalone CIPs, out of service), drags with a live hint and the move-all/move-only prompt, server-side Undo; Split - Transfer/Filter and Package - Partial in templates. On prod in `v2026.10.27` | 11_production |
| D48 | Changing a batch (task 4631): add/remove steps, ramps, transfers, template/brand changes; splits into parts (#40.1) that move as one tree, with locks and check-off order (nothing empties a tank before brew day; a part's exit waits for the Split; Undo obeys the same rules); Gantt multi-select; Shift-drag = Move only; clean/dirty tank marks. On prod in `v2026.10.27` | 11_production |
| D49 | Task list linkage, Clean not sanitized, pencilled batches (task 4632): production steps on the Brewery board two-way (`tasks.production_step_id`, `TaskLink.sync!` after every schedule write, the move/batch-number/off-plan prompts on the board, Planned batch pill and per-person Show planned batches, the Gantt's Task list panel; the tablet sees linked tasks read-only until D50; markers never get a task); the `cleaned` mark, CIP variants and the `unsanitized_fill` flag; pencilled batches with X-numbers and muted flags; D48's BB1/BB2 Undo retries. On prod in `v2026.10.27` | 11_production |
| D50 | The brewhouse device on the production schedule (task 4934) — a Brewery-home shared device works the schedule with a staff code (`Authz.Device` `:production`, `StaffCodeActing` on every schedule write, "· on <device>" via nullable device ids), setup read-only, other devices 403; the board's linked tasks on the device; Undo only by its maker (`undo_not_yours`); per-device Show planned batches; template links saved by Save (§2.6) and editable batch-step links with Undo (§2.7); a valid code from someone not allowed says "can't do this here" and isn't counted; confirm before removing a condition mark; D54's tablet shim removed. On prod in `v2026.11.09` | 11_production |
| D51 | Security and cleanup sweep, two releases. Part 1 (`v2026.10.28`, hotfix): bandit 1.14, jose, plug_crypto, decimal 3 via Ecto 3.14, UI build-tool advisories (tasks 3994, 4119, 4233). Part 2 (`v2026.10.28-2`): pre-D34 tokens refused (4058, no date hold), user create never echoes a typed password (4231), build commit on `/api/health` and the DEV ribbon (4669), range checks on every brewing number (`Brewing.Ranges`, SG gravity), test-limiter resets and flake fixes (4060, 4933). On prod in `v2026.10.28-2` | 03_deployment |
| D52 | Refinements — custom outline nav icons and a collapsed rail that opens sections in place; one top row with a settings gear on seven pages (`PageToolbar`, `SettingsGear`); `Schedule.tsx` split into View Schedule / Scheduler (D44 item 0, 4707); striped drafts, Publish week confirm (4232); Gantt Task list over the chart, full-height chart, no legend, tank `abbreviation` (migration), template-preview steps, same-day dots across parts (4949); notes on hover; extend a series from its last occurrence (count-ended series too); `/tasks/<board name>` (4318); Acting-as contrast (4298); ingredient categories under the library; `useApiList` (4063); channel Retry (4062). On prod in `v2026.10.30` | 02_scaffold_ui |
| D53 | Boards + multiple assignees on tasks — several people per task and series (`task_assignees`, `Tasks.Assignees`); Boards at `/boards` per department + Company (lists, cards, people, labels, checklists, timestamped notes, manager locks, Watch batched 10–15 min, Send to task list, archive/search, History; tablets view only); `RockcutApi.Ids`; three repeat-task fixes. On prod in `v2026.11.08` | 10_brewery_tasks |
| D54 | Remove "Sign in as me" from shared tablets — a live tablet token gets 403 "This device is already set as a shared device. Personal logins not accepted."; tablet sessions, the idle return and the theme handover removed; a start-up shim settles a tablet left mid personal session; pairing ends on Home; 4988. Staff codes unchanged. On prod in `v2026.11.04` | 06_auth_roles |
| D55 | Tablets and tidy-up — a stray 401 is rechecked with `/api/me` before a tablet unpairs or a person is signed out (retry banner); tablet "Page not found"; readable 400/413 with CORS; memberships 422s; empty Sort Order = the end; "not found" pages; warnings-as-errors; two unread columns dropped (rollback needs the snapshot); "Rock Cut Brewing"; out-of-range and wrong-type ids → 404/422 (`PathIds`, `ParamIds`); missing parents → 422 (`validate_parents/2`). D54's tablet shim kept for now (PR #59). On prod in `v2026.11.08-2` | 06_auth_roles |
| D56 | Pre-brew steps, test results and retests (D57 folded in), and follow-ups — template steps before brew day (`production_steps.pre_brew` by origin), `has_result` step types with Pass / Fail and retests the followers wait on, brew day first (decision 26), the Gantt view and "Label by" on the account with a refresh on return, 5210/5211/4950/5791. On prod in `v2026.11.16` | 11_production |
| D58 | Board settings on the server, managers and everyone, and a backlog sweep — `users.board_settings` per person and board (a device its home board only; one-time fill-in carry-over), 31-day URL cap and invalid-range notices; every manager lists everyone with Add department, and details/reset/staff code/Active need a manager of every department the person is in (`Authz` `@account_actions`); Owners hidden from managers; deactivating opens future shifts after a question; positions stop at a manager's departments; event-series split chains; Buy-a-Beer import/History follow-ups; Idea Board list drag; notification preference validation. On prod in `v2026.11.12` | 06_auth_roles |
| D59 | Owners department (task 5764) — an `owners_only`, not-`scheduling` department with its own task board, Idea Board and channel, private to owners and the members they add; non-members (devices included) can't tell it exists (`Authz.can?(:see, {:department, d})`); only owners staff it, no managers; owners offered as assignees on its boards only; every owner notified on its channel; last in every list (`Accounts.sort_departments/2`). On prod in `v2026.11.11` | 06_auth_roles |
| D60 | Grain catalog and inventory — Grains with five sub-categories, maltster products with standard specs as feature rows (Extract % FGDB, Color °L, DP °Lintner, Protein, Moisture) and convert popups (As-is / PPG, SRM / EBC, °WK), companies as parties with roles, supplier offers and price history, lots with movements (Oldest first in `BEGIN IMMEDIATE`, counts total or by lot, "Counted, no change", Expired by hand), sacks/lb per person, `.`-only decimals, save lock in FormDialog, Est. OG via `/api/formulas/execute`; grain reference seed (8 companies, 38 grains, 44 products). Silverston UDM patterns. On prod in `v2026.11.18` | 12_ingredients |
| D61 | Purchasing, malt contracts, reorder and totals — purchase orders with a running total toward the supplier's sack target, receiving into the previous lot / a new lot # / a split in one `BEGIN IMMEDIATE` transaction with the cost per lb on each receipt; yearly contracts per supplier (owners and Brewery managers; price written from Jan 1 or today, none for a past year; on order / received / remaining by weight); lot value at the most recent price paid, "as of" any date; minimum on hand, To order and Below minimum; Inventory and Orders totals with Copy (TSV); stale order/contract saves refused (`lock_version`, 409); unique case-insensitive lot # per product; ConfirmDialog one press at a time; Save waits for a dialog's lists; the D60 carry-over list; lint 21 → 8. On prod in `v2026.11.19` | 12_ingredients |
| D62 | Packs, units and manufacturer + hops — sacks → packs (`pack_name` + `pack_size`) and quantities in the product's unit, maltster → manufacturer (grain screens still say "Maltster"), category keys (`Ingredients.Catalog`); hop products (variety + form + origin, alpha/beta/oil ranges), offers always box · 11 lb, lots with crop year and alpha (2 dp); mixed grain + hop orders in packs, hop contract lines in lb; Totals by category and per pack name; product `lock_version` (409, refetch before retry); an existing lot # read-only with mismatches refused; hop reference seed (27 products, 28 lots). Fruit/spices/sugars split to D65. On prod in `v2026.11.20` | 12_ingredients |
| D65 | Fruit, spices, sugars and other consumables — Fruits, Spices & Flavorings and Sugars and Extracts with fixed forms and units (no subcategories or Add field); Other Consumables with Water Salts and Finings (Whirlfloc moved; Irish Moss and Future Ingredients removed); manufacturer optional ("None", `ingredient_products` rebuilt), case-insensitive product names; `each` whole numbers with "tablets", never rounded; Brix ranges and lot Brix, extract % FGDB on sugars, salt formulas and ion contributions (`ingredient_feature_values`), feature shapes enforced (422); offer pack notes; mixed-unit To order and Totals with per-unit subtotals and one $ total; unit and form locked once a product has a lot; FormDialog scrolls refusals into view; foreign-key deletes as 422s; D62 DEV QA carry-overs; D65 reference seed (8 companies, 36 ingredients, 29 products, 30 offers, 26 prices). Gap 9 moved to D64. On prod in `v2026.11.22` | 12_ingredients |
| D64 | Yeast, brinks, harvests and cell counts — yeast products (lab + strain + form; whole bricks and pitchables; temperature and attenuation specs, pitch size; editable Strain Types); brinks YB1–YB4 with one yeast record each (pitch, adjust, dump, mark clean, counts with versions, History with Remove); `yeast_harvest` step behavior with the Harvest dialog on the Gantt, board and brewhouse device (dirty and has-yeast questions, Yeast dumped, un-check and Undo that restore); generations, Mother and co-ferments, split parts count the parent's pitches; Count and Clean board tasks; batch page Yeast section; batch and brand deletes refused with a sentence; D65 gap 9; D64 reference seed (11 products and offers). DEV QA gaps 1–3 moved to D63. On prod in `v2026.11.23` | 12_ingredients |
| D63 | Foundations for recipes — Process Aids (was Finings) with g and mL; spice products, EKG, value corrections, calcium chloride on Anhydrous, Pink Boots '23 and '24; hop use order (one list per hop and form across makers, driving movements and count shortfalls; Hide used-up lots); Brewery settings page; phone Back closes confirmations, deleted rows say so; D64 carry-ins 6260–6262. Carried to D68: the in-app link to Use order. On prod in `v2026.11.25` | 12_ingredients |
| D68 | Recipes — recipe tables, brand categories (Ale, Lager) and brand recipe fields, `Recipes.Calc` (OG, eOG, FG, ABV, IBU Tinseth/default, SRM Morey, bittering suggestion); versions (draft, publish minor/major, rename, discard, retire); the one-page recipe editor (math and units in cells, Undo of removed lines, Keep or Scale yield, 360 px); the Brew Log (one Letter page, 3 turns, 2 pages when it can't fit); `mix rockcut.import_recipes`. Gap 4 carried to D66 (6507). On prod in `v2026.12.27` | 13_recipes |
| D70 | QA gate — `pnpm e2e` stage runner (lanes, per-stage output, `--dry-run`), `--changed` selection from `tests/impact.ts` (couplings, `KNOWN_FLAKES`, `SHARED_STATE`, self-checks), `@smoke`, retries on DEV only, fixed waits and pixel positions replaced, loose P-/X-numbers, `SELECTOR_LOG.md` + `eslint-plugin-playwright`; the gate order local → local QA → DEV (`three_environment_workflow.md` §3, DEV scaled up for the run). S73 carried to D71. On prod in `v2026.12.27` | 03_deployment |
| D71 | Per-worker test users — 12 synthetic copies (`brewer1`, `brewer2`, `breweryMgr` × W1–W4, not schedulable, no staff codes) so `production` and `brewery-board` run at 4 workers (`authFile`/`apiAs` pick the worker's copy; `COPYING_PROJECTS`; the runner refuses > 4); worker-safe shared-data tests and locks, `production-solo`/`brewery-solo`, layout c; `Schedule.load/3` reads in one transaction; full local run 73.8 → ~58 min; DEV gate stays at `--workers=2`. On prod in `v2026.12.27` | 03_deployment |
| D67 | Planned need — a recipe (version and turns) on every planned batch, split parts by volume, Publish asks to move batches to the new version; planned need for every recipe ingredient but yeast and water, on the day each line is used, set against stock in brew-day order (pencilled batches never count; no lots held, nothing leaves inventory until D66/D69 check-off); shortage flags on the Gantt with fix buttons (Add to an order, Use a substitute, Pick another recipe or version, Move the batch); grain substitutes; To order counts planned need; stock locations (Warehouse, On-site) with readiness warnings; First Wort hops, version names that survive publishing, deleting a never-used published version. DEV QA gaps 6895–6899 carried to D66. On prod in `v2026.12.27` | 11_production |
| D66 | Brew day — a batch's own recipe (a copy per batch, a recipe or version per turn, the batch recipe editor, Make a draft); the turn screen (Start / Undo start, check-off lines that draw stock by lot with spills and Source needed, Change…, corrections, readings with °P or SG, the targets bar, the sugar offer, hop swap and bittering-default prompts, Finish → Check off Brew day?, History, Saving / Not saved); the brewhouse device holding a turn with staff codes; No brew record; the pitch (brink, lot or No record → Yeast source needed, Link a source) and Add yeast with backdating; the batch page (Summary, planned against used, Turns, Yeast, Log with Add note, Need) and the filled-in Brew Log; Brewery → Batches, Brew buttons and the Dashboard Brew card; D67/D68 carry-ins. DEV QA gaps carried to D72 (7092–7101). On prod in `v2026.12.27` | 11_production |
| D72 | Brew turn screen redesign — Matt's 2026-12-17 mock: the turn page by width (phone, tablet portrait 800×1154 two-row header, desktop ≥ 1300), the targets table, stages with chips and open rules, the Turn log and 12 s live refresh; one line row in three forms with the ⋮ menu, Added at, boil hop IBU by actual minutes; step timer, NEXT, line countdowns, the alarm (tone, vibration, banner), the wake lock and the bell; the planned pitch source on every screen; Check off now; the Brew Log redesign (Calc / Act / Recipe expected, brand Target Effective OG, hop IBU, Temp / pH rows, short hop forms at a 7 px floor); the held staff code across a reload; D66 DEV QA carry-ins 7092–7101. Gap 13, "(plan …)" option B and the Samsung check carried to D69. On prod in `v2026.12.27` | 11_production |
| D69 | Fermentation — the Fermentation screen (from the batch page, the Gantt and the board) from Brew day check-off to packaging, in desktop, tablet and phone layouts: header (day, phase, today, NEXT, Targets), Log, Readings and Yeast stages and one stage per day; dry hops and fermenter additions tied to their Gantt step, checked by group, Change amount or lot…, corrections that move stock, + Add addition, Not on the Gantt + Add to the Gantt; readings with ABV and attenuation, the chart, Set FG… and the FG check step; the OG / eOG ledger (turns blended by extract, fermentables from their day; a sugar with no extract leaves eOG alone); yeast (Add to pitch, plug dumps, harvests); the batch page Summary and one Log from the ledger, Edit Batch without the old typed fields; Short and Not ready warning cards on the Brewery board; staff codes on the brewhouse device; splits copying added lines; D72 carry-ins ("Draft 1 made", "(plan …)"). Gap 15 backlogged (7248); Matt's Samsung check before the release. On prod in `v2026.12.27` | 11_production |
| D74 | QA gate speed and flaky tests — DEV-only request timing with a per-run report (`request-timing.md`); the turn page loads in bulk (a check-off from 1,154–2,418 to 170–176 queries) and its lot lists leave out used-up lots the batch doesn't use; the Scheduler's week in the address; Back after a delete shows "not found"; the recipe line name box keeps typed text; one board-settings save at a time; the known races fixed, `KNOWN_FLAKES` 48 → 35, one logged retry on dropped connections; the D39 seed test on any date. DEV gates 1 and 3 with 0 failed; the DEV gate stays at `--workers=2` (3 failed the trial). Tasks 5911, 7268, 7251. On `develop` (PR #113), not on prod | 03_deployment |

## References

- Data model spec: `docs/chronicle_by_concept/01_data_model/specs/d01_data_model_spec.md`
- UI spec: `docs/chronicle_by_concept/02_scaffold_ui/specs/d05_scaffold_ui_spec.md`
- Deployment docs: `docs/chronicle_by_concept/03_deployment/ref/`
- SDLC process: `docs/process/overview.md`
- Bootstrap guide: `~/src/ops/process/bootstrap-phoenix-react.md`
