# Test coverage map

Scenario → where it's tested (workflow §6). **GAP** means no automated test yet.
Started with D32; earlier deliverables' scenarios are added as they're touched.

## D31 — RBAC consolidation (`specs/d31_rbac_consolidation_spec.md`)

| # | Scenario | Layer |
|---|---|---|
| S1–S3 | Brewery routes redirect non-members; members get the page | Playwright `regression/brewery/route_gating.spec.ts` |
| S4–S8 | Behavior unchanged per persona (scheduler, time off, messages, users) | ExUnit `authz_parity/` (394 tests); DEV independent pass |

## D32 — Schedule events + Taproom rename (`specs/d32_schedule_events_spec.md`)

| # | Scenario | Layer |
|---|---|---|
| S1 | Manager adds a timed event from the Events row; persists as draft | Playwright `scheduler/events_manager` |
| S2 | Publish week publishes events (+ shifts); events notify nobody | Playwright `events_manager`; ExUnit `schedule_event_controller_test` (no Notification rows) |
| S3 | All-day two-day event shows "All day" on both days | Playwright `events_manager` |
| S4 | Employee sees a published event read-only; API 403 on change | Playwright `events_visibility`; ExUnit |
| S5 | Employee can't see a draft; API 404 | Playwright `events_visibility`; ExUnit |
| S6 | Other department's manager can't change it; can add their own | Playwright `events_visibility`; ExUnit `authz_events_test` |
| S7 | Two-department manager creates and publishes in both | Playwright `events_visibility`; ExUnit |
| S8 | Owner creates, edits, publishes anywhere | Playwright `events_visibility`; ExUnit |
| S9 | Overlapping shift gets no conflict warning | Playwright `events_manager` |
| S10 | "Taproom" in nav, channels, positions; position names unchanged | Playwright `scheduler/taproom_rename`, `smoke/roles` |
| S11 | Migration leaves an owner's own rename alone | **Manual** (scratch copy of the dev DB; recorded in the PR) |
| S12 | Add shift / Add event default to the viewed week (3940) | Playwright `scheduler/add_dialog_week` (revert-and-rerun recorded) |
| S13 | Weekly series: 8 Tuesday drafts; Publish week publishes one | Playwright `events_recurring`; ExUnit `schedule_event_series_test` |
| S14 | Monthly 3rd Sunday, 12-month cap, 7 PM across DST | Playwright `events_recurring`; ExUnit `recurrence_test` (Nov 1 / Mar 14) |
| S15 | "This only" vs "this and following" edits | Playwright `events_recurring`; ExUnit |
| S16 | Delete this only / this and following | Playwright `events_recurring`; ExUnit |
| S17 | Extend adds drafts past the old last date | Playwright `events_recurring`; ExUnit (idempotent, skips deleted dates) |
| S18 | Other personas can't change or extend a series; employees read-only | Playwright `events_recurring`; ExUnit |
| S19 | A Sunday-evening shift shows in its own week (Colorado day bounds) | Playwright `scheduler/sunday_shift` (revert-and-rerun recorded); ExUnit `shift_controller_test` |
| G2 | Saving an event someone else deleted shows a message and refreshes | Playwright `scheduler/events_dev_findings` |
| G3 | Moving a repeating date to another day ("this and following") moves later dates; API refuses a day move without a rule (422); split keeps the total count | Playwright `events_dev_findings`; ExUnit `schedule_event_series_test` |
| G4 | A long event title doesn't widen its day column | Playwright `events_dev_findings` |
| G5 / A4 | Ends by 3 AM → start day only; longer → each day with continuation labels | Playwright `events_dev_findings` |
| — | Extend with nothing to add says so | Playwright `events_dev_findings` |
| — | Unknown repeat type → 422 | ExUnit `schedule_event_series_test` |
| G1 | Concurrent writes (SQLite single writer) | **Manual** burst scripts on DEV (6 series at once, 2×365-date series + shift saves): all 201 with pool size 1. No automated load test; tracked with backlog 3855 |

Known gaps:
- **GAP:** the taproom device's view of events (D33).

## D33 — Taproom device access (`specs/d33_taproom_device_access_spec.md`)

| # | Scenario | Layer |
|---|---|---|
| S1 | Owner creates a device; not in Users & Roles, roster or assignees; change log | Playwright `devices/shared_devices_admin`; ExUnit `device_controller_test`, `device_account_test` |
| S2 | barMgr pairs a tablet in a second browser; listed with last seen | Playwright `devices/pairing`; ExUnit `device_controller_test`, `devices_test` |
| S3 | breweryMgr can't pair or revoke taproom tablets (403) | Playwright `devices/device_permissions`; ExUnit `device_controller_test` |
| S4 | Used, expired, wrong code refused; 6th wrong code rate-limited (IPv6 /64, global cap 50, atomic, header trusted only on Fly) | ExUnit `devices_test`, `devices/pairing_rate_limiter_test`, `device_controller_test` (429); Playwright `pairing` (wrong-code message); **DEV** header-spoof check |
| S5 | Password login as the device refused | ExUnit `device_account_test`, `synthetic_test` |
| S6 | Device nav and app bar | Playwright `devices/device_session`; ExUnit `device_session_api_test` |
| S7 | Published shifts/events only; claim 403 | Playwright `device_session`; ExUnit `authz_device_test`, `device_session_api_test`, `device_route_matrix_test` |
| S8 | All-staff + Taproom read-only; post 403; no Managers | Playwright `device_session`, `messaging/channel_urls`; ExUnit `authz_device_test`, `device_session_api_test` |
| S9 | Typed URLs → "Not available on a shared device"; API 403 | Playwright `device_session`; ExUnit `device_route_matrix_test` (every route) |
| S10 | Device not among All-staff recipients | ExUnit `device_account_test`, `authz_device_test` |
| S11 | Revoke one of two tablets | Playwright `pairing`; ExUnit `auth_plug_device_test`, `device_controller_test` |
| S12 | Deactivate → every tablet signed out | Playwright `device_permissions`; ExUnit `auth_plug_device_test` |
| S13 | ~~Personal sign-in; 5-minute idle return without re-pairing, also across sleep~~ Retired in D54 (no personal sign-in on a tablet); see D54 S244–S246 | — |
| S14 | Device never member/owner/assignee; 422; nobody (owners included) acts on behalf of a device | ExUnit `device_account_test` (incl. membership changeset), `authz_device_test` (owner → device); Playwright `shared_devices_admin` (API 422) |
| 3939 | Unknown channel URL redirects; no 403 polling; failed send shows an error (every user) | Playwright `messaging/channel_urls` (revert-and-rerun recorded) |

### D33 DEV fix cycle 1 (gaps from DEV pass 1)

| Gap | Layer |
|---|---|
| G1 deactivate revokes tablets; reactivation needs new pairings | ExUnit `devices_test`, `auth_plug_device_test` |
| ~~G2 a personal session ends when its tablet is revoked/deactivated~~ Retired in D54 (no personal sign-in on a tablet) | — |
| G3 other tabs re-sync; Availability load error | Playwright `devices/shared_device_no_personal_login` (D54: a person's sign-out in tab A, tab B leaves the app), `devices/availability_errors` |
| G4 sign-out only after a server revoke; stale tab can't unpair | Playwright `devices/device_signout` |
| G5 Deactivate confirmation | Playwright `shared_devices_admin`, `device_permissions` (S12) |
| G6 no Calendar sync; no refused requests on device pages | Playwright `device_session` |
| G7 unpaired tablet lands on setup with a notice | Playwright `pairing` (S11), `device_permissions` (S12), `device_signout` |
| G8 no email in any device-readable response | ExUnit `device_route_matrix_test` (walks every device-allowed route) |
| G9 no Pair button on a deactivated device; API 422 | Playwright `shared_devices_admin`; ExUnit `device_controller_test` |


## D34 — Revocable sign-in sessions + profile page (`specs/d34_session_revocation_spec.md`)

Specs that end, revoke or change a person's session use a throwaway `[TEST-TEMP]` person (`regression/auth/helpers.ts`), never a shared persona token.

| # | Scenario | Layer |
|---|---|---|
| S1 | Sign-in returns a working `ses_` token | ExUnit `session_revocation_test`, `sessions_test`; Playwright (every spec: minted persona tokens are sessions) |
| S2 | Logout → old token 401 | ExUnit `session_revocation_test` (revert-and-rerun recorded); Playwright `auth/session_revocation` (revert-and-rerun recorded: UI sent no token) |
| S3 | Logout in one browser; the other stays | ExUnit `session_revocation_test`; Playwright `auth/session_revocation` |
| S4 | ~~Tablet Sign out revokes the personal token~~ Retired in D54 (no personal sign-in on a tablet). The login form still sends `X-Rockcut-Device` on a tablet: see D54 S246 | — |
| S5 | ~~Idle return revokes it~~ Retired in D54 (no personal sign-in on a tablet) | — |
| S6 | ~~Revoke unreachable → tablet still returns; 15-min idle / 12-h cap on the server~~ Retired in D54 (no personal sign-in on a tablet) | — |
| S7 | ~~Revoking/deactivating/deleting a tablet ends sessions started on it~~ Retired in D54 (no personal sign-in on a tablet); D54 S249 revokes the ones left at release | — |
| S8 | Own password change revokes other sessions | ExUnit `session_revocation_test`; Playwright `auth/profile` (S18) |
| S9 | Owner reset revokes all | ExUnit `session_revocation_test` |
| S10 | Deactivation unchanged | ExUnit `session_revocation_test`, `sessions_test` |
| S11 | Made-up `ses_` → 401; stale/garbage device header → normal 30-day sign-in | ExUnit `session_revocation_test` (D54 S248) |
| S12 | ~~Pre-D34 token still accepted~~ Retired in D51 (4058): pre-D34 tokens are refused, see D51 S2 | — |
| S13 | ~~Pre-D34 token refused after reset / own change / sign-out-others~~ Retired in D51 (4058): refused always | — |
| S14 | Profile → Sign out of all other devices | ExUnit `session_revocation_test` (audit); Playwright `auth/session_revocation` |
| S15 | ~~No profile during a personal sign-in on a tablet~~ Retired in D54 (no personal sign-in on a tablet) | — |
| S16 | Device → `DELETE /api/sessions/others` 403 | ExUnit `session_revocation_test`, `device_route_matrix_test` |
| S17 | Profile details, read-only; phone-width icon | Playwright `auth/profile` |
| S18 | Change password: wrong current, success, others signed out, new password works | Playwright `auth/profile` |
| S19 | Mismatch / too short refused | Playwright `auth/profile` |
| S20 | Device `/profile` → not available; no link | Playwright `auth/profile` |
| S21 | Show/hide toggle on login, forced reset, profile | Playwright `auth/password_toggle` |
| S22 | Managers/owners see only their own details | Playwright `auth/profile` (barMgr) |
| — | Synthetic sessions refused where the guard is off (prod) | ExUnit `synthetic_test` |

## D37 — Buy-a-Beer Board + staff codes (`specs/d37_buy_a_beer_board_spec.md`)

ExUnit files are under `rockcut_api/test/`; Playwright under `tests/regression/taproom/`
(`beer-board-replace` runs in its own `board-replace` project, see `RUNNING.md`).

| # | Scenario | Layer |
|---|---|---|
| S1 | barMgr sets `bartender1`'s code; masked on reopen, eye reveals; audits | Playwright `staff-codes` (S1); ExUnit `staff_codes_test` (set/reveal audits), `staff_code_controller_test` (S1) |
| S2 | Code in use refused; Suggest fills a free one | Playwright `staff-codes` (S2); ExUnit `staff_code_controller_test` (S2), `staff_codes_test` |
| S3 | Not a Taproom member: no section; PUT 422 | Playwright `staff-codes` (S3); ExUnit `staff_code_controller_test` (S3) |
| S4 | breweryMgr / bartender1: no section; GET/PUT 403 | Playwright `staff-codes` (S4); ExUnit `staff_code_controller_test` (S4) |
| S5 | bartender1 adds with no code prompt; persists; no History or file buttons | Playwright `beer-board-staff` (S5/S31: no History tab, no Export/Import); ExUnit `beer_board_controller_test` (S5), `beer_board_admin_controller_test` (staff 403 on export/import) |
| S6 | barMgr's History: "Sam Pour · created" | Playwright `beer-board-staff` (S6); ExUnit `beer_board_controller_test` (S6) |
| S7 | Tablet redeem with bartender2's code; toast; "on Shared Device" in History | Playwright `beer-board-device` (S7); ExUnit `beer_board_controller_test` (S7) |
| S8 | Tablet: last beer confirms, entry gone after reload; History 1 → 0 | Playwright `beer-board-device` (S7/S8), `beer-board-staff` (S8); ExUnit `beer_board_test`, `beer_board_controller_test` (S8/S17) |
| S9 | 5 wrong codes lock the tablet; message; nothing changes | Playwright `beer-board-device` (S9 ×2: inline error; lock message, mocked 429); ExUnit `beer_board_controller_test` (S9), `staff_codes/rate_limiter_test` |
| S10 | Tablet POST with no code → 422 `staff_code_required` | ExUnit `beer_board_controller_test` (S10), `device_route_matrix_test` (`@device_with_code`) |
| S11 | Tablet + barMgr's code: History, import, export 403; no tab or file buttons | ExUnit `beer_board_controller_test` (S11), `beer_board_admin_controller_test` (S11, all four routes), `device_route_matrix_test`; Playwright `beer-board-device` (S7: no History tab, no Export/Import) |
| S12 | bartender2 leaves the Taproom: code cleared; wrong on the tablet | Playwright `staff-codes` (S12); ExUnit `beer_board_controller_test` (S12), `staff_codes_test` (clearing) |
| S13 | ~~Tablet "Sign in as me" → Redeem: no code prompt; History plain name~~ Retired in D54 (no personal sign-in on a tablet) | ExUnit `beer_board_controller_test` (S5/S6: a person's write logs no device) |
| S14 | floater has the same access as bartender1 | Playwright `beer-board-staff` (S14); ExUnit `beer_board_controller_test` (S14/S16) |
| S15 | office1 / brewer1: no nav, URL goes Home, API 403 | Playwright `beer-board-staff` (S15); ExUnit `beer_board_controller_test` (S15) |
| S16 | owner: board, History, any Taproom member's code | Playwright `staff-codes` (S16, reveal); ExUnit `beer_board_controller_test` (S14/S16), `staff_code_controller_test` (S16) |
| S17 | Two bartenders on the last beer: one wins, the other "already removed" | Playwright `beer-board-staff` (S17); ExUnit `beer_board_test` (concurrent tasks), `beer_board_controller_test` (S8/S17) |
| S18 | Search "chr" matches either name; sort Bought by / Beers left | Playwright `beer-board-staff` (S18) |
| S19 | Edit count 2 → 5; History "edited · 2 → 5" | Playwright `beer-board-staff` (S19); ExUnit `beer_board_controller_test` (S19) |
| S20 | Export CSV: header + rows, comma name intact (and History export) | Playwright `beer-board-import` (S20 ×2); ExUnit `beer_board_csv_test` (S20), `beer_board_admin_controller_test` (S20) |
| S21 | Import Add: 1 New, 2 groups; Confirm waits | Playwright `beer-board-import` (S21); ExUnit `beer_board_import_test` (S21), `beer_board_admin_controller_test` (S21/S22) |
| S22 | Combine Pat ("Chris & Lee"), Allow Sam; reload; History (import) | Playwright `beer-board-import` (S22); ExUnit `beer_board_import_test` (S22) |
| S23 | Pick: uncheck the board entry; warning; History deleted + created | Playwright `beer-board-import` (S23); ExUnit `beer_board_import_test` (S23) |
| S24 | Combine unavailable over 99; Allow / Pick work | Playwright `beer-board-import` (S24); ExUnit `beer_board_import_test` (S24 ×2) |
| S25 | Replace: count + beers warning, group, `REPLACE`; board = file | Playwright `beer-board-replace` (S25); ExUnit `beer_board_import_test` (S25), `beer_board_admin_controller_test` (S25) |
| S26 | Row errors by row number; nothing imported | Playwright `beer-board-import` (S26); ExUnit `beer_board_csv_test` (S26), `beer_board_admin_controller_test` (S26) |
| S27 | Board changed before Confirm → 409; Re-preview shows the new member | Playwright `beer-board-import` (S27); ExUnit `beer_board_import_test` (S27 + count change, Replace signature), `beer_board_admin_controller_test` (S27) |
| S28 | Export then Replace with it: same lines and dates, imported today | Playwright `beer-board-replace` (S28); ExUnit `beer_board_import_test` (S28), `beer_board_csv_test` (S28/S29) |
| S29 | `=HYPERLINK(...)` exported with `'`, re-imports intact | Playwright `beer-board-import` (S29); ExUnit `beer_board_csv_test` (S29, S28/S29) |
| S30 | No date column → import date; filled date kept; `M/D/YYYY` accepted | Playwright `beer-board-import` (S30); ExUnit `beer_board_csv_test` (S30, Excel US dates), `beer_board_import_test` (S30) |
| S31 | Added by hand: moved off today, Imported blank | Playwright `beer-board-staff` (S5/S31); ExUnit `beer_board_test` (create) |
| — | Synthetic seed: `[SEED]` entries, persona codes from `SYNTHETIC_STAFF_CODES` (set, skipped when unset, leftovers cleared, bad list refused), `[TEST-TEMP]` cleanup, idempotent | ExUnit `seeds/synthetic_test` |
| — | Tablet numeric keypad for the staff code (Pixel / Samsung) | **Manual** on DEV (plan LIMITATIONS) |
| — | CSV download from the Android Chrome PWA (fetch + Blob) | **Manual** on DEV |
| — | A real Excel or Numbers export imports (fixture is hand-made) | **Manual** on DEV |
| — | `STAFF_CODE_KEY` missing → API refuses to boot | **Manual** on DEV (first deploy) |

### D37 DEV pass 1 (gaps from the DEV QA report)

| Gap | Layer |
|---|---|
| G1 a manager renames someone and removes them from their department in one save (no "Forbidden"; Taproom code cleared) | Playwright `auth/manager_removes_member` (barMgr / Taproom with a code; breweryMgr / Brewery); D35 owner-flag order: `scheduler/calendar_feed_rotation` |
| G2 the 5th wrong code locks (spec S9 reworded) | as S9 |
| G3 a typed code is masked in Users & Roles; the eye shows it with no fetch; hidden on reopen | Playwright `staff-codes` (DEV pass 1 G3: computed `-webkit-text-security`) |
| G4 a pasted `" 1234"`, `"12-34"`, `"12 34"`, `"123456"` keeps 4 digits | Playwright `beer-board-device` (DEV pass 1 G4: `fill` and `insertText`, no submit) |
| G5 other columns are ignored and listed; missing/repeated still errors | ExUnit `beer_board_csv_test` (G5), `beer_board_admin_controller_test` (G5: preview `ignored_columns` + apply); Playwright `beer-board-import` (DEV pass 1 G5) |
| G8 History's labels (spec wording) | as S6, S7, S19, S22, S23 |
| G9 after "Only N left" the Redeem dialog shows the fresh count, stepper and last-beer wording | Playwright `beer-board-staff` (DEV pass 1 G9: API redeem by bartender2 mid-dialog) |

## D38 — Brewery Task Board (`specs/d38_brewery_task_board_spec.md`)

D38's rows only (spec "Delivery split"): S9g, S32–S37a, S42–S48, S49's staff code and S50 are D40;
S52–S69 are D39. ExUnit files are under `rockcut_api/test/` (`tasks_test` = the context,
`placement_test` = `tasks/placement_test`, controller = `task_board_controller_test`);
Playwright under `tests/regression/brewery/`, all `task-board-*` in the `brewery-board`
project (4 workers since D71, each as its own copies; see `RUNNING.md`). D71 moved S20/S21, S23h and
S23i to `regression/brewery-solo/unfinished-and-future.spec.ts` (project `brewery-solo`, one worker).

| # | Scenario | Layer |
|---|---|---|
| S1 | Two rows of 7 days; brewer1's header "name · position · times · hours" | Playwright `task-board-header` (S1 ×3: shift line, two shifts with total hours, an open shift); ExUnit `task_board_test` (published Brewery only, roster order, Colorado day) |
| S2 | No published Brewery shifts → "No brewers scheduled"; Daily card stays | Playwright `task-board-header` (S2); ExUnit `task_board_test` |
| S3 | A draft shift stays off the header, for the manager too, until published | Playwright `task-board-header` (S3, breweryMgr); ExUnit `task_board_test` (published only) |
| S4 | A published all-day Brewery event shows; a Taproom event doesn't | Playwright `task-board-header` (S4); ExUnit `task_board_test` (events) |
| S5 | Approved time off isn't shown | Playwright `task-board-header` (S5) |
| S6 | + Add a task on today: bottom, unassigned, persists | Playwright `task-board-tasks` (S6); ExUnit `tasks_test` (create) |
| S7 | Assign to brewer1: initials, no notification, My tasks filter | Playwright `task-board-tasks` (S7: brewer1's `/api/notifications` checked); ExUnit `tasks_test` (assigned event, eligible assignee), `authz_test` (who can be assigned) |
| S8 | Check on today: no dialog, struck through with ✓ name; uncheck clears | Playwright `task-board-tasks` (S8); ExUnit `tasks_test` (own day, uncomplete) |
| S8a | Unfinished → On today: leaves the card, on today after its own tasks, "planned …" | Playwright `task-board-finish-elsewhere` (S8a); ExUnit `tasks_test` (each display), `placement_test` (finished-elsewhere order) |
| S8b | On both days: in place "done …" and on today "planned …"; neither drags | Playwright `task-board-finish-elsewhere` (S8b), `task-board-drag` (finished elsewhere can't be dragged); ExUnit `placement_test` (both, both locked) |
| S8c | On its planned day: done only there | Playwright `task-board-finish-elsewhere` (S8c); ExUnit `tasks_test` |
| S8d | Uncheck the "both" copy on today → confirm → open on its day, amber, on Unfinished | Playwright `task-board-finish-elsewhere` (S8d); ExUnit `tasks_test` (uncomplete clears all four fields) |
| S8e | Cancel: still open, nothing logged | Playwright `task-board-finish-elsewhere` (S8e) |
| S8f | `complete` with no `display` off its own day → 422 `display_required` | Playwright `task-board-finish-elsewhere` (S8f, API); ExUnit `tasks_test` (S8f), controller (needs a display) |
| S8g | A future-day task finished early asks too; On today moves it | Playwright `task-board-finish-elsewhere` (S8g); ExUnit `tasks_test` (past and future day) |
| S9 | Delete after a confirm; gone after a reload | Playwright `task-board-tasks` (S9); ExUnit `tasks_test` (delete keeps history) |
| S9a | Menu: Add notes → Notes focused → notes icon, "Edit notes"; bottom sheet at phone width | Playwright `task-board-tasks` (S9a, menu), `task-board-phone` (S9a ×2: sheet, locked moves greyed; back closes the sheet, ×2) |
| S9b | Change day… 6 weeks out: out of the range, bottom of that day | Playwright `task-board-tasks` (S9b); ExUnit `tasks_test` (day change → bottom) |
| S9c | Mark completed on yesterday's task → the same dialog | Playwright `task-board-finish-elsewhere` (S9c) |
| S9d | A finished-elsewhere card: Change day / Move up / Move down greyed, "Mark not done first to move it" | Playwright `task-board-tasks` (S9d), `task-board-phone` (S9a locked); ExUnit `tasks_test` (locked can't move or change day) |
| S9e | Long-press on the Pixel starts a drag, not the menu; a short tap opens the menu | **Manual** (DEV, Pixel, brewer1; plan LIMITATIONS checklist 1). Playwright `task-board-phone` (S15) drives the long press with emulated touch only |
| S9f | Hide completed on every day, remembered after a reload | Playwright `task-board-tasks` (S9f) |
| S10 | History: added, assigned, completed, uncompleted, moved, deleted, with who and when | Playwright `task-board-history` (S10 ×2, plus Load more and one task's history); ExUnit `tasks_test` (list_events), controller (history) |
| S11 | brewer1: no History; API 403 | Playwright `task-board-history` (S11); ExUnit controller (permissions), `authz_test` |
| S12 | Drag the 3rd task to the top; persists, for brewer2 too | Playwright `task-board-drag` (S12, mouse); ExUnit `tasks_test` (S12) |
| S13 | Drag from today to day 9 between two tasks; both counts update | Playwright `task-board-drag` (S13); ExUnit `tasks_test` (S13) |
| S14 | Keyboard move across days; Escape puts it back | Playwright `task-board-drag` (S14 ×2); a refused move snaps back with a toast (forced 500); Vitest `components/dnd/moveModel.test.ts` |
| S15 | Phone width: one day at a time; long-press reorders; a swipe changes day | Playwright `task-board-phone` (layout, strip and counts, arrows, swipe vs vertical, S15 long-press reorder with emulated touch, and to the very bottom of a day ending in a finished-elsewhere card). Touch on real hardware: **Manual** (DEV, Pixel; plan LIMITATIONS checklist 1–7) |
| S16 | Two people move one task at once: both succeed, last wins, boards agree | Playwright `task-board-tasks` (S16, two contexts; a reload stands in for the 60-second refresh); ExUnit `tasks_test` (concurrent moves, lists dense). The refresh with real latency: DEV |
| S17 | Empty or 201-character title: inline error, nothing saved | Playwright `task-board-tasks` (S17); ExUnit `tasks_test` (title length) |
| S18 | Unfinished card first: open past tasks with dates, not done tasks or Daily | Playwright `task-board-range` (S18); ExUnit `placement_test` (overdue list), `task_board_test` (Unfinished ignores the range) |
| S19 | Drag from the Unfinished card onto day 2 | Playwright `task-board-range` (S19) |
| S20 | Move all to today: confirm; own tasks first, then oldest-first; 3 moves logged | Playwright `brewery-solo/unfinished-and-future` (S20, S21; D71, was `task-board-range`); ExUnit `tasks_test` (S20 order and events), controller (count) |
| S21 | No open past tasks → no Unfinished card | Playwright `brewery-solo/unfinished-and-future` (S20, S21, S23h; D71, were `task-board-range`, `task-board-future`) |
| S22 | All-past range: amber edge, Unfinished still lists them, Previous/Next by its length, Today resets | Playwright `task-board-range` (S22) |
| S23 | Over 31 days: "Up to 31 days", not applied | Playwright `task-board-range` (S23); ExUnit controller (422 `range_too_long`) |
| S23a | 1 week is this browser's default (reload, Today); another browser opens on 2 weeks | Playwright `task-board-range` (S23a) |
| S23b | Custom range highlights neither side; Today uses the default; 2 weeks starts from From | Playwright `task-board-range` (S23b) |
| S23c | + Add a task on Future: bottom, no date, survives a reload and a range change | Playwright `task-board-future` (S23c); ExUnit `tasks_test` (create on Future) |
| S23d | Drag a Future task onto a day between two tasks | Playwright `task-board-future` (S23d); ExUnit `tasks_test` (S23d) |
| S23e | Drag a day's task onto Future between two; History "→ Future" | Playwright `task-board-future` (S23e); ExUnit `tasks_test` (S23e) |
| S23f | Change day… from Future 5 weeks out; Move to Future | Playwright `task-board-future` (S23f), `task-board-phone` (sheet); ExUnit `tasks_test` (No day → bottom of Future) |
| S23g | Check a Future task: no dialog, done on today "from Future"; Mark not done → bottom of Future | Playwright `task-board-future` (S23g); ExUnit `tasks_test` (S23g), `placement_test` |
| S23h | Open Future tasks only: no Unfinished card, no Move all | Playwright `brewery-solo/unfinished-and-future` (S23h; D71). The reminder half is D40 (S32) |
| S23i | Empty Future list still shows its message | Playwright `brewery-solo/unfinished-and-future` (S23i; D71) |
| S23j | Phone: the strip's Future stop shows the list and its + Add a task | Playwright `task-board-phone` (S23j) |
| S24 | Tick Temps, Pressures: 2/4 with who and when; brewer2 sees it; untick → 1/4 | Playwright `task-board-daily` (S24 ×2, incl. a refused tick snapping back); ExUnit `daily_test` (tick/untick, events) |
| S25 | Tomorrow's checks disabled; API 422 | Playwright `task-board-daily` (S25); ExUnit `daily_test` (S25), controller |
| S26 | Yesterday 3/4 amber; the 4th can be ticked | Playwright `task-board-daily` (S26); ExUnit `daily_test` (S26) |
| S27 | A Daily card doesn't drag | Playwright `task-board-daily` (S27) |
| S28 | Add DO, drag it first, rename Temps; past days keep their counts out of 4 | Playwright `task-board-daily-items` (S28 ×2: drag, Move up/down); ExUnit `daily_test` (S28, which items a day counts) |
| S29 | Retire Backups: today 3 items, yesterday still ✓ Backups | Playwright `task-board-daily-items` (S29); ExUnit `daily_test` (S29) |
| S30 | brewer1: no Edit Daily items; `POST /api/boards/brewery/daily_items` 403 | Playwright `task-board-daily-items` (S30); ExUnit controller (permissions) |
| S31 | 13th item "Up to 12 items"; duplicate "Already on the list" | Playwright `task-board-daily-items` (S31); ExUnit `daily_test` (cap, duplicate), controller |
| S38 | floater: same access as brewer1 | Playwright `task-board-access` (S38); ExUnit `authz_test` |
| S39 | bartender1 / office1: no nav, URL goes Home, every D38 route 403 | Playwright `task-board-access` (S39, both personas); ExUnit controller (Taproom-only 403 on every route), `authz_test` |
| S40 | owner (no memberships): Tasks, History, Edit Daily items | Playwright `task-board-access` (S40); ExUnit controller, `authz_test` |
| S41 | taproomDevice: `GET /api/boards/brewery/tasks` 403 | Playwright `task-board-access` (S41); ExUnit controller (a device gets 403 on every route), `device_route_matrix_test` (people-only), `authz_test` |
| S49 | Leaving the Brewery: open tasks unassigned; done task and Daily check keep the name (the code is D40) | ExUnit `accounts_test` (S49 ×3: memberships, deactivation, staying), `tasks_test` (S49). No Playwright: the Users & Roles save is D37's `auth/manager_removes_member` (breweryMgr), which doesn't look at tasks |
| S51 | 11:30 pm Colorado is still that day | ExUnit `tasks_test` (S51: MST, MDT, midnight, completion day). "Today" on DEV's UTC machine after 6 pm Colorado: DEV (LIMITATIONS) |
| — | Synthetic seed: `[SEED]` tasks, Daily checks, a Brewery event relative to today; idempotent; `[TEST-TEMP]` cleanup; reset restores the four items | ExUnit `seeds/synthetic_test` (D38) |
| — | Migrations: four default Daily items for the Brewery department; reversible | ExUnit `tasks_test` (new department gets the items); **Manual** rollback on a scratch copy of the dev DB (2026-10-11, in the handoff note) |
| — | `@dnd-kit` in the release build / PWA bundle | **Manual** on DEV (`pnpm audit --prod`, `check-bundle-versions.mjs`) |

### D38 DEV pass 1 (gaps from the DEV QA report)

| Gap | Layer |
|---|---|
| G1 a stale Edit dialog sends only the changed fields (a notes save keeps someone else's rename; nothing changed → no request); same for an unchanged Daily item rename after the list refetched | Playwright `task-board-tasks` (G1: brewer1 + brewer2 contexts, request body + persist-verify), `task-board-daily-items` (G1: owner renames via the API, a reorder refetches the list) |
| G2 the Daily tick label (spec S24 reworded) | as S24 |
| G3 `PATCH /api/boards/brewery/daily_items/:id {active: true}` on a retired item → 422 `retired`, still retired | ExUnit controller (G3) |
| G4 a past day (and today) shows only items that existed that day plus any ticked that day; ticking a day before an item was added → 422 `not_yet_added`; an item added today shows and ticks today | ExUnit `daily_test` (G4 ×4: rows and counts, the tick refused, added today, a check from before the fix), controller (G4: 422 + the board row); Playwright `task-board-daily-items` (G4: rows, count, 422, persist-verify, the toast on a stale board) |
| S29 | Playwright `task-board-daily-items` (S29) now ticks the `[TEST-TEMP]` item **today** (a just-added item can't be ticked yesterday); a tick on an earlier day stays in ExUnit `daily_test` (S29) |

### D38 DEV pass 2 (Matt's Pixel checks)

| Gap | Layer |
|---|---|
| A a long-press drag to the very bottom of a day lands there: below the day's own tasks, above any card finished there from another day (those always sort last), and the placeholder shows that spot | Playwright `task-board-phone` (S15 very bottom: today with 4 `[TEST-TEMP]` tasks and a finished-from-yesterday card, the page auto-scrolled to its end, placeholder position, `move` body `before_id: null`, persist-verify) |
| B Android back with the task sheet open closes the sheet only; the URL stays `/tasks/brewery` and the next back leaves the board; a sheet closed by tapping outside leaves no extra back | Playwright `task-board-phone` (Back closes the sheet; tapping outside). The real back gesture on the Pixel: **Manual** (DEV) |

## D39 — Recurring tasks + D38 follow-ups (`specs/d38_brewery_task_board_spec.md` §3.10, §5)

D39's rows only (spec "Delivery split"): S52–S67 and S69–S78; S68 (the staff code on the tablet)
is D40. ExUnit files are under `rockcut_api/test/` (`series_test` and `series_edits_test` =
`tasks/…`, `recurrence_test` = `scheduling/recurrence_test`, controllers =
`task_series_controller_test` and `task_followups_controller_test`); Vitest under
`src/lib/` (`repeat.test`, `tasks.test`); Playwright under `tests/regression/brewery/`, in the
`brewery-board` project (4 workers since D71). `task-board-phone` emulates the Pixel (412 px, touch, CDP
long-press); the real gestures on hardware are **Pixel (manual)** on DEV.

| # | Scenario | Layer |
|---|---|---|
| S52 | Weekly on Wed: "Repeats every week on Wed", ↻ on every Wednesday, 11 months out too | Playwright `task-board-recurring` (S52, S67); ExUnit `series_test` (S52: through today + 12 months), `recurrence_test` (weekly); Vitest `repeat.test` (defaultRule, taskRepeatSummary) |
| S53 | Every 2 weeks on Mon and Thu, from this week | Playwright `task-board-recurring` (S53); ExUnit `series_test` (S53), `recurrence_test` (weekly) |
| S54 | Monthly on day 31: the last day in shorter months | Playwright `task-board-recurring` (S54); ExUnit `series_test` (S54) |
| S55 | Monthly on the last Friday | Playwright `task-board-recurring` (S55); ExUnit `series_test` (S55), `recurrence_test` (monthly by weekday) |
| S56 | Quarterly on the 15th from Oct 15 | Playwright `task-board-recurring` (S56); ExUnit `series_test` (S56) |
| S57 | Annually on Mar 1, after 3 times | Playwright `task-board-recurring` (S57); ExUnit `series_test` (S57), `recurrence_test` (ends) |
| S58 | Checking this week's leaves next week's open | Playwright `task-board-recurring` (S58); ExUnit `series_test` (S58) |
| S59 | A drag to Thu moves only that one; no second copy | Playwright `task-board-recurring` (S59); ExUnit `series_edits_test` (moves: S59, Decision 4 onto Future) |
| S60 | Edit → Just this one: only that week changes | Playwright `task-board-recurring` (S60, S69, S61: request body + persist-verify); ExUnit `series_edits_test` (edit "this") |
| S61 | Edit → This and all following: later ones change, earlier and own-changed ones don't | Playwright `task-board-recurring` (S60, S69, S61); ExUnit `series_edits_test` (edit "following", content only) |
| S62 | Rule change weekly → monthly first Wed, after the confirm (Decision 2) | Playwright `task-board-recurring` (S62); ExUnit `series_edits_test` (edit "following" with a new rule); Vitest `repeat.test` (removeLaterWording) |
| S63 | Stop repeating: "Removes 40 later occurrences"; keep or remove the own-changed ones | Playwright `task-board-recurring` (S63); ExUnit `series_edits_test` (stop repeating) |
| S64 | Delete Just this one: gone, not made again | Playwright `task-board-recurring` (S64 and delete "This and all following"); ExUnit `series_test` (delete "this"), `series_edits_test` (delete "following") |
| S65 | 3 missed occurrences on Unfinished; Move all to today | Playwright `task-board-recurring` (S65: three missed occurrences); ExUnit `series_edits_test` (S65) |
| S66 | The daily scan adds one more week; a second run adds nothing | **ExUnit only** `series_test` (top_up ×7: a day later, a week later, no History, until, count, skipped dates, no duplicates): a scheduler job with no UI, and Playwright can't move the clock |
| S67 | Add with No day: Repeat disabled, "Pick a day to repeat" | Playwright `task-board-recurring` (S52, S67); ExUnit controller `task_series_controller_test` (repeat_needs_day) |
| S69 | Editing only an occurrence's notes asks Just this one / This and all following | Playwright `task-board-recurring` (S60, S69, S61: the scope dialog); ExUnit `series_edits_test` (scope: scope_required, a one-off ignores it), controller (scope_required) |
| S70 | First visit at phone width is the vertical view; one day survives a reload | Playwright `task-board-phone` (S70); **Pixel (manual)** |
| S71 | Long-press drag down to day 3, the page scrolling; lands where dropped | Playwright `task-board-phone` (S71: CDP touch, auto-scroll, persist-verify); **Pixel (manual)**: the real long-press and edge scroll |
| S72 | Long-press drag off the Unfinished card onto tomorrow | Playwright `task-board-phone` (S72); **Pixel (manual)** |
| S73 | One-day view on today: from Unfinished to between today's first and second | Playwright `task-board-phone` (S73); Vitest `tasks.test` (boardMoveRule); **Pixel (manual)** |
| S74 | Long-press drag onto the Future list | Playwright `task-board-phone` (S74); **Pixel (manual)** |
| S75 | Restore Temps: at the bottom, old ticks kept, the retired days keep their counts (Decision 5); refused at 12 | Playwright `task-board-daily-items` (S75: same-day retire/restore, the 12-item refusal); ExUnit `daily_test` (restore_item, retired spans ×5), controller `task_followups_controller_test` (restore). The retired-days rule is **ExUnit only**: Playwright can't backdate the History events |
| S76 | Back closes the Edit dialog, "where should it show" and Change day…; the board stays | Playwright `task-board-phone` (S76 ×3: each dialog, the sheet → dialog handover, Cancel leaves no dead back); **Pixel (manual)**: the real back gesture |
| S77 | Saving a dialog for a task someone deleted: "This task was deleted"; nothing recreated | Playwright `task-board-tasks` (S77: brewer1 + brewer2 contexts); ExUnit controller `task_followups_controller_test` (O-1, S77: 410 deleted vs 404); Vitest `tasks.test` (taskGone / taskError) |
| S78 | Editing a one-off can make it repeat; Future needs a day; a finished one has no Repeat; one History entry | Playwright `task-board-recurring` (S78, breweryMgr); ExUnit `series_edits_test` (making a one-off repeat ×4), controller (PATCH with repeat); Vitest `tasks.test` (made_repeating) |
| — | Decision 1 (O-3): a retired item ticked today shows a disabled box; untick refused | Playwright `task-board-daily-items` (Decision 1); ExUnit `daily_test`, controller `task_followups_controller_test` |
| — | GAP-1 / GAP-2: any PATCH on a retired item is 422 `retired` | ExUnit `daily_test` (GAP-1), controller `task_followups_controller_test` (GAP-1, GAP-2) |
| — | O-2: the Edit Daily items dialog picks up a rename on the board's refetch | Playwright `task-board-daily-items` (O-2) |
| — | Nothing is dropped onto the Unfinished card, at any width | Playwright `task-board-range` (a task dragged over the Unfinished card); Vitest `tasks.test` (boardMoveRule) |
| — | History reads the series actions | Playwright `task-board-recurring` (History reads the series actions, breweryMgr); Vitest `repeat.test` (summaryFromDetail) |

## D41 — Department task boards (`specs/d41_department_task_boards_spec.md`)

S101–S120. ExUnit files are under `rockcut_api/test/`: `task_boards_test` (the context per
board), controllers `task_boards_controller_test` (the board in the path, S115 over HTTP,
`/api/me`'s `task_boards`, the All departments route), `authz_parity/task_boards_test` (every
persona × every board, and the All departments view), `device_route_matrix_test` (devices:
403 on every board route), `seeds/synthetic_test` (the seed). Vitest under `src/lib/`
(`tasks.test`). Playwright `tests/regression/tasks/task-board-departments.spec.ts` and the
brewery folder (S117), all in the `brewery-board` project (4 workers since D71).

| # | Scenario | Layer |
|---|---|---|
| S101 | bartender1: nav → Tasks opens "Taproom tasks", no switcher, Taproom shifts, no Daily card | Playwright `task-board-departments` (S101); ExUnit `task_boards_test` (the header is the board's department's) |
| S102 | bartender1: typed `/tasks/brewery` → `/tasks/bar`; the Brewery API 403 | Playwright `task-board-departments` (S102); ExUnit controller `task_boards_controller_test` (S102, S114), `authz_parity/task_boards_test`; Vitest `tasks.test` (boardTarget) |
| S103 | floater: switcher lists Brewery and Taproom; `/tasks` reopens the remembered one | Playwright `task-board-departments` (S103); Vitest `tasks.test` (boardTarget, the remembered board) |
| S104 | owner: all four boards (then All departments), History and Daily items on each | Playwright `task-board-departments` (S104); ExUnit controller (`/api/me` task_boards), `authz_parity/task_boards_test` |
| S105 | bartender1: only Taproom members to assign; brewer1 through the API → 422 | Playwright `task-board-departments` (S105); ExUnit `task_boards_test` (S105), controller (S105); Vitest `tasks.test` (taskSaveError) |
| S106 | floater: a weekly series on the Brewery shows only there | Playwright `task-board-departments` (S106); ExUnit `task_boards_test` (an occurrence of another board's series is not found) |
| S107 | barMgr: Set up Daily checks → "Lines cleaned", Taproom card "Daily 0/1"; the Brewery's keeps its four | Playwright `task-board-departments` (S107–S108); ExUnit `task_boards_test` (Daily items only on their board) |
| S108 | barMgr: History is Taproom events only | Playwright `task-board-departments` (S107–S108); ExUnit `task_boards_test` (History is per board, events carry the department), controller (S108) |
| S109 | breweryMgr: typed `/tasks/bar` → `/tasks/brewery`; Taproom History 403 | Playwright `task-board-departments` (S109); ExUnit controller (S109, S110), `authz_parity/task_boards_test` |
| S110 | splitRole: manager tools on the Taproom board, none on the Brewery's | Playwright `task-board-departments` (S110); ExUnit controller (S109, S110), `authz_parity/task_boards_test` |
| S111 | dualMgr: Taproom and Office, manager tools on both | Playwright `task-board-departments` (S111); ExUnit controller (`/api/me` task_boards) |
| S112 | owner removes a `[TEST-TEMP]` person from the Taproom: only the Taproom task unassigned | Playwright `task-board-departments` (S112, Users & Roles); ExUnit `task_boards_test` (leaving a department clears only that board, deactivated: every board); Vitest `tasks.test` (History "left the Taproom") |
| S113 | brewer1: old `/brewery/tasks` → `/tasks/brewery`, 1 week / Hide completed kept | Playwright `task-board-departments` (S113), `brewery/task-board-range` (an old link keeps its range); Vitest `tasks.test` (the storage-key fallback) |
| S114 | noDept: no Tasks entry, URL → Home, 403; the Taproom tablet 403 | Playwright `task-board-departments` (S114 ×2); ExUnit controller (S102, S114), `device_route_matrix_test` |
| S115 | floater: a Brewery id on the Taproom board → 404, unchanged; brewer1 → 403 | Playwright `task-board-departments` (S115, over HTTP); ExUnit `task_boards_test` (each board keeps to itself), controller (S115: every task and Daily item route) |
| S116 | The daily scan tops up a Taproom and a Brewery series, each on its own board | **ExUnit only** `task_boards_test` (the top-up covers every board): a scheduler job with no UI |
| S117 | brewer1: every D38/D39 scenario on `/tasks/brewery` | Playwright the brewery folder (`tests/regression/brewery/`), paths and names updated only; ExUnit the D38/D39 suites, renamed only |
| S118 | owner: switcher → All departments; Brewery then Taproom today with Daily counts, Office and the Brewery's Daily count tomorrow, no Sales, no header | Playwright `task-board-departments` (S118); ExUnit `task_boards_test` (all_boards), controller (S118: tagged cards, Daily counts); Vitest `tasks.test` (departmentSections, switcher) |
| S119 | owner: nothing draggable or tickable; a Taproom card opens `/tasks/bar` at its day, where it can be changed | Playwright `task-board-departments` (S119; S119 at phone width, one-day view); ExUnit controller (every other route under `all` is 404); Vitest `tasks.test` (allBoardCardLink, rangeForDay) |
| S120 | breweryMgr, floater: no All departments; `/tasks/all` → their board; API 403 | Playwright `task-board-departments` (S120 ×2); ExUnit controller (S120, devices included), `authz_parity/task_boards_test` (All departments rows); Vitest `tasks.test` (boardTarget never picks `all`) |
| — | Seed: Taproom and Office `[SEED]` tasks, Sales empty, Daily items only on the Brewery; `cleanup_temp` and `reset` on every board | ExUnit `seeds/synthetic_test` (the other boards, D41 ×4) |
| — | The rename migrations on DEV's real D38/D39 data; the installed PWA's old link; the switcher and header against DEV's schedule | **Manual on DEV** (handoff note LIMITATIONS) |

## D42 — Task board follow-ups + required password reset (`specs/d42_task_board_follow_ups_spec.md`)

S121–S142. ExUnit files are under `rockcut_api/test/`: `rockcut_api_web/plugs/password_reset_gate_test`
(§2.1), controllers `task_boards_controller_test` (S124), `task_board_controller_test` (the header
key), `daily_item_delete_test` (§2.4), `task_series_controller_test` (the series preview, §2.6),
`device_route_matrix_test` (the new DELETE route), `rockcut_api/tasks/series_edits_test` ("notes
only", §2.5 and the keep offer), `rockcut_api/tasks/series_ends_test` (§2.6 and R2, §3). Vitest
under `src/lib/` (`tasks.test`, `repeat.test`). Playwright
`tests/regression/tasks/task-board-follow-ups.spec.ts`, in the `brewery-board` project (4 workers since D71).

| # | Scenario | Layer |
|---|---|---|
| S121 | newhire (reset required): board 403, beer board 403, `/api/me` 200 | Playwright `task-board-follow-ups` (S121, API); ExUnit `password_reset_gate_test` (19 routes across areas and both pipelines, the four allowed ones, devices unaffected) |
| S122 | a `[TEST-TEMP]` person after an owner resets their password: a write 403, new password, then 200 | **ExUnit only** `password_reset_gate_test` (S122; also a person created with a temporary password): the reset signs the person out everywhere, so the browser side is S123 |
| S123 | a person with a temporary password signs in: "Set a new password", then the board works | Playwright `task-board-follow-ups` (S123, a `[TEST-TEMP]` person) |
| S124 | floater: a Taproom task's id as a Brewery move's `before_id` → 404, nothing changes | Playwright `task-board-follow-ups` (S124, API); ExUnit controller `task_boards_controller_test` (S124; a same-board `before_id` still works), `tasks_test` (a stale one goes last) |
| S125 | bartender1: Taproom day with no one scheduled → "No one scheduled" from `no_one_scheduled` | Playwright `task-board-follow-ups` (S125, also the API key); ExUnit controller `task_board_controller_test` (header) |
| S126 | barMgr: add "[TEST-TEMP] Typo", retire, Delete; History "Deleted the Daily item"; no day's count changes | Playwright `task-board-follow-ups` (S126, persist-verified); ExUnit `daily_item_delete_test` (S126) |
| S127 | breweryMgr: a retired item ticked once has no Delete; API 422 `has_ticks` | Playwright `task-board-follow-ups` (S127); ExUnit `daily_item_delete_test` (S127) |
| S128 | breweryMgr: DELETE an active item → 422 `not_retired`; a Taproom item → 403 | Playwright `task-board-follow-ups` (S128, API); ExUnit `daily_item_delete_test` (S128; another board's id 404, owners may) |
| S129 | brewer1: notes on one "just this one", then "following" title + notes from earlier: that one keeps its notes | **ExUnit only** `series_edits_test` ("notes only": S129, notes reach only the ones whose notes were the series'): no UI change |
| S130 | brewer1: a title on one "just this one", then "following" title: that one keeps its title | **ExUnit only** `series_edits_test` (S130); Playwright `brewery/task-board-recurring` (S60/S61, a title-changed one keeps its values) |
| S131 | breweryMgr: split weekly → monthly, Edit series… on the earlier part, Ends → Never: monthly stays monthly, no "Removes", ~12 months | ExUnit `series_ends_test` (S131: same parts and rules, to the horizon, one History entry); the wording in Playwright `task-board-follow-ups` ("Extends the series.") |
| S132 | breweryMgr: unsplit weekly ending on a date → After 5 times: "Removes N later occurrences"; 5 remain | Playwright `task-board-follow-ups` (S131/S132 wording: "Removes 11 later occurrences.", then 5 through the API); ExUnit `series_ends_test` (S132), controller `task_series_controller_test` (the preview); Vitest `repeat.test` (endsOnlyChange) |
| S133 | breweryMgr: 12 active Daily items: Add and Restore disabled with the hint | Playwright `task-board-follow-ups` (S133), `brewery/task-board-daily-items` (S31, S75 updated: greyed out, the API still refuses) |
| S134 | floater: Brewery 2 weeks + Hide completed; Taproom keeps its own; back on Brewery they hold | Playwright `task-board-follow-ups` (S134, revert-checked); Vitest `tasks.test` (the choices per board, All departments included) |
| S135 | brewer1 with D41 settings in this browser: the same span / Hide completed / phone view after D42 | Playwright `task-board-follow-ups` (S135); Vitest `tasks.test` (S135: the shared value, then the board's own; the D41 key before it) |
| S136 | brewer1: First day → Monday on a Wednesday: Mon–Sun, Mon and Tue dimmed and usable; Next → next Mon | Playwright `task-board-follow-ups` (S136, revert-checked; remembered after a reload); Vitest `tasks.test` (weekStart, defaultRange) |
| S137 | brewer1: First day → Sunday, 2 weeks: this Sun through next Sat; "Today" returns there | Playwright `task-board-follow-ups` (S137); Vitest `tasks.test` (S136, S137) |
| S138 | owner: All departments on Monday, Brewery on Today; an All card for Tuesday opens Brewery with Tuesday in range | Playwright `task-board-follow-ups` (S138); Vitest `tasks.test` (S138: rangeForDay with a first day) |
| S139 | brewer1 at 412×915: Monday, vertical view starts Monday scrolled to today; one-day opens today | Playwright `task-board-follow-ups` (S139, emulated touch) |
| S140 | brewer1: First day → Monday, then a typed range shows as typed | Playwright `task-board-follow-ups` (S140) |
| S141 | breweryMgr: weekly Wed after 10; split to Thu at the 6th; Wed → Fri from the 3rd: every part "After 10 times", 10 in all | **ExUnit only** `series_ends_test` (S141), `series_edits_test` (count-ended split, updated for R2): the dialog shows the API's count |
| S142 | breweryMgr: the same split, Ends → After 12 from the later part: 12, the Thursday rule unchanged | **ExUnit only** `series_ends_test` (S142; a part stored as a date before D42 still a date) |
| — | A notes-only occurrence is offered for keeping (split, Stop repeating, Ends-only) | ExUnit `series_edits_test` (keep and remove, revert-checked) |
| — | A `password_reset_required` answer in an open tab shows "Set a new password" | **GAP (manual)**: a manager's reset revokes the session (401), so no test reaches the 403 in a browser; the handler is `api.ts` + `useAuth.ts` |
| — | Old split parts stored as dates (D39) and real per-browser D41 settings | **Manual on DEV** (handoff note LIMITATIONS) |

## D40 — Shared tablets on the boards, shift-end reminder, dashboard card (`specs/d38_brewery_task_board_spec.md` §3.4, §3.5, §3.8; `planning/d40_tablets_reminder_dashboard_plan.md`)

S9g, S32–S37a, S42–S50, S68. ExUnit files are under `rockcut_api/test/`: controllers
`task_board_device_test` (the tablets on the boards), `staff_code_controller_test`, `rockcut_api/staff_codes_test`,
`accounts_test` (S49), `task_shift_end_reminder_test` (the reminder, injected clock), `authz_device_test` and
`authz_test` (the device rows), `rockcut_api_web/device_route_matrix_test` (the routes a tablet reaches),
`seeds/synthetic_test` (`breweryDevice`, `brewer1`'s code). Vitest: `src/lib/acting.test`,
`src/hooks/useActing.test`, `src/lib/tasks.test` (todaysTasks). Playwright (written; first run at the local gate):
`tests/regression/tasks/task-board-tablets.spec.ts` and `task-board-dashboard.spec.ts` (the
`brewery-board` project, 4 workers since D71), `taproom/staff-codes.spec.ts` (S48 and D37's rows updated).

| # | Scenario | Layer |
|---|---|---|
| S9g | breweryDevice: the task menu opens without a code; Mark completed asks for one | Playwright `task-board-tablets` (S9g, persist-verified, History); ExUnit `task_board_device_test` (S9g: reads need no code, a write 422 `staff_code_required`); Vitest `useActing.test` |
| S32 | brewer1 7a–3p: one push between 2:00 and 2:05, "Still open today: 4 tasks, Daily 2/4", own first, then unassigned, then others with initials; bell entry; opens Tasks on today | ExUnit `task_shift_end_reminder_test` (S32 ×2: text, order, initials, deep link, channels, no resend); **manual on DEV/Pixel**: the real push and its tap |
| S33 | everything done by 2:00 → nothing | ExUnit `task_shift_end_reminder_test` (S33; the shift is still settled in the ledger) |
| S34 | the shift extended after the reminder → no second | ExUnit `task_shift_end_reminder_test` (S34) |
| S35 | the toggle off → no reminder | ExUnit `task_shift_end_reminder_test` (S35); Playwright `task-board-dashboard` (S35 UI: the row, on by default, both switches off, persist-verified) |
| S36 | a 45-minute shift → none | ExUnit `task_shift_end_reminder_test` (S36; also draft and unassigned shifts) |
| S37 | bartender1's Taproom shift → nothing; no toggle | ExUnit `task_shift_end_reminder_test` (S37); Playwright `task-board-dashboard` (S37: no row) |
| S37a | two shifts → one reminder before each, each with what's open then | ExUnit `task_shift_end_reminder_test` (S37a; also a late scan inside the 10-minute window) |
| S42 | breweryDevice after pairing: Brewery → Tasks, no History, Edit Daily items or My tasks | Playwright `task-board-tablets` (S42; `/tasks/bar` and `/tasks/all` go back to its board); ExUnit `task_board_device_test` (S42 `/api/me`), `synthetic_test` (breweryDevice's `/api/me`) |
| S43 | tick Temps with brewer1's code; "Acting as" banner; a second tick needs no code; History "<name> on Shared Device" | Playwright `task-board-tablets` (S43; Done ends it, Cancel changes nothing); ExUnit `task_board_device_test` (S43: `recorded_as`, `device_id`, History); Vitest `useActing.test`, `acting.test` |
| S44 | add, 5 idle minutes, add → asks again | Playwright `task-board-tablets` (S44, with Playwright's clock); Vitest `acting.test` (the timer, a slept tablet), `useActing.test` (S44); ExUnit `task_board_device_test` (S44: the server keeps no window) |
| S45 | bartender1's code on the brewhouse tablet → wrong code | Playwright `task-board-tablets` (S45, a `[TEST-TEMP]` Taproom person); ExUnit `task_board_device_test` (S45: counts toward the lock; floater accepted on both tablets) |
| S46 | 5 wrong codes → locked 10 minutes | ExUnit `task_board_device_test` (S46: a right code waits too; another board's 403s don't count); Playwright `task-board-tablets` (the lock message, a stubbed 429) |
| S47 | `POST …/tasks` with no `staff_code` → 422 `staff_code_required` | **ExUnit only** `task_board_device_test` (S47), `device_route_matrix_test` (every tablet write route) |
| S48 | breweryMgr sets and reveals brewer2's code | Playwright `taproom/staff-codes` (S48, a `[TEST-TEMP]` Brewery person; S3/S4/S12 updated to D40's rules); ExUnit `staff_code_controller_test` (S48; barMgr refused for a Brewery-only person; `/api/me` `staff_codes` for any manager), `staff_codes_test` |
| S49 | breweryMgr removes brewer2 (Brewery only) from the Brewery: open task unassigned, history keeps the name, the code is cleared (no department left) | ExUnit `accounts_test` (S49 (D40); and leaving one of two departments keeps the code), `staff_codes_test` (S49); Playwright `auth/manager_removes_member` (G1, a Taproom-only person) |
| S50 | brewer1 Brewery Dashboard: "Daily 2/4" with the unticked names, the first 5 tasks, "+2 more", "1 unfinished…"; ticking updates the board | Playwright `task-board-dashboard` (S50, against the board's own read; the board shows the tick); Vitest `tasks.test` (todaysTasks) |
| S68 | breweryDevice creates a recurring task → asks for a code; History "<name> on Shared Device · created" | Playwright `task-board-tablets` (S68); ExUnit `task_board_device_test` (S68) |
| — | the Taproom tablet: Tasks in its nav, its board with a Taproom code; the Brewery board 403 | Playwright `task-board-tablets` (Taproom tablet), `brewery/task-board-access` (S41 updated), `tasks/task-board-departments` (S114 updated); ExUnit `task_board_device_test` |
| — | a tablet on History, Daily items changes, another board, All departments → 403 | ExUnit `task_board_device_test`, `authz_device_test`, `authz_test`, `device_route_matrix_test` |
| — | the beer board's staff-code flow, now through the shared `StaffCodeActing` | ExUnit `beer_board_controller_test` (unchanged, green); Playwright `taproom/beer-board-device` (unchanged) |
| — | the reminder's real push on a phone; a real tablet's touch and keypad | **Manual on DEV** (handoff note LIMITATIONS) |

## D43 — UI tweaks (`specs/d43_ui_tweaks_spec.md`)

| # | Scenario | Layer |
|---|---|---|
| S143 | brewer1 with no setting: Light, black logo, nothing asks | Playwright `ui/theme` (S143); ExUnit `color_mode_test` (default `light`) |
| S144 | account menu → Dark changes in place; ✓ on Dark | Playwright `ui/theme` (S144: no reload, logo, ✓; a refused save reverts with a message) |
| S145 | Dark in another browser | Playwright `ui/theme` (S145, a fresh context); ExUnit `color_mode_test` |
| S146 | Match this device follows the browser, live | Playwright `ui/theme` (S146, `emulateMedia`) |
| S147 | breweryMgr sets the Brewhouse tablet to Dark; the tablet loads dark | Playwright `ui/theme` (S147); ExUnit `color_mode_test` (manager 200, theme-only; rename by a manager 403) |
| S148 | ~~Sign in as me on a Dark tablet: stays dark~~ Retired in D54 (no personal sign-in on a tablet); `/api/me` gives the person's own theme | — |
| S149 | bartender1: no Shared devices page; PATCH 403 | Playwright `ui/theme` (S149); ExUnit `color_mode_test`, `authz_device_test` |
| S150 | owner (Dark): every page and the main dialogs readable | **Manual** (Task 3 sweep, screenshots kept for the PR); QA's DEV pass |
| S151 | board page, columns, today, cards: distinct in both themes | Playwright `ui/task-board-ui` (S151, light and dark) |
| S152 | nav order Home, Tasks, Schedule; phone drawer the same (D53: Home, Tasks, Boards, Schedule) | Playwright `ui/layout` (S152) |
| S153 | title in the top bar; board switcher; "‹ Settings" back link; no breadcrumbs | Playwright `ui/layout` (S153, a temp category) |
| S154 | phone: the title replaces the logo; Home keeps it | Playwright `ui/layout` (S154) |
| S155 | account menu contents; Profile; Log out | Playwright `ui/layout` (S155; Log out with a spare session); `auth/profile`, `auth/session_revocation`, `auth/offline_logout` updated |
| S156 | brewer1 View Schedule: no header buttons; Calendar sync opens its dialog | Playwright `ui/schedule` (S156) |
| S157 | breweryMgr: setup buttons only on the Scheduler; no Calendar sync there | Playwright `ui/schedule` (S157) |
| S158 | taproomDevice: no Calendar sync | Playwright `ui/schedule` (S158) |
| S159 | week totals match the rows and follow the Department filter | Playwright `ui/schedule` (S159) |
| S160 | Move; ↑ ↑ (quick) ; Enter; order saved | Playwright `ui/schedule` (S160, restores the order) |
| S161 | Move ↓ + Finished; Move + Esc | Playwright `ui/schedule` (S161) |
| S162 | brewer1: no Scheduler, no ⋮ or arrows | Playwright `ui/schedule` (S162) |
| S163 | today's Daily all ticked: open, struck, dimmed; after reload closed | Playwright `ui/task-board-ui` (S163, restores the ticks); `brewery/task-board-daily` S24 updated |
| S164 | a 2/4 day looks normal and starts closed; unfinished today open | Playwright `ui/task-board-ui` (S164) |
| S165 | preferences: In-app and Push only | Playwright `ui/notification-prefs` (S165); `scheduler/calendar_feed_rotation` Q3 updated |
| S166 | Position menu: headings vs positions, both themes | Playwright `ui/position-menu` (S166, computed styles) |
| S167 | Taproom header: 8a, open 10a, 12p | Playwright `ui/task-board-ui` (S167) |
| S168 | Brewery header: the 7a+3p brewer first, then 11a | Playwright `ui/task-board-ui` (S168) |
| S169 | sign-in page, Match this device, dark browser: green logo | Playwright `ui/theme` (S169) |

DEV QA pass 1 fixes (`stepwise_results/d43_dev_qa_report.md`):

| Gap | What | Layer |
|---|---|---|
| G1 | bell popover in Dark: timestamps 4.5:1, ⚙ 3:1 | Playwright `ui/theme` (owner in Dark, G1; `ui/contrast.ts`) |
| G2 | icon buttons in Dark 3:1 on the board, Scheduler, Profile and the sign-in page | Playwright `ui/theme` (owner in Dark, G2) |
| G3 | shift-chip text 4.5:1 on every shade; done card "✓ name" and initials 4.5:1 in both themes | Vitest `src/lib/colors.test.ts`; Playwright `ui/task-board-ui` (a done task card) |
| G4 | a click elsewhere ends Move; arrows in an open dialog move nothing | Playwright `ui/schedule` (G4) |
| G5 | a theme save that fails offline or never answers reverts and says so (Escape and a click don't hide it) | Playwright `ui/theme` (offline; never answers; refused) |
| obs | User change log page title | Playwright `ui/layout` (S153 block) |

## D46 — Tanks, phases & step types, templates (`specs/d46_production_scheduling_spec.md` §3.1–§3.4; `planning/d46_tanks_templates_plan.md`)

Playwright specs are in `regression/production/`, project `production` (one worker until D71, now 4: the lists are shared, so tests read their own rows or what the page drew, and a reorder, which names every active row, takes the tank-order lock; P13 is in `regression/production-solo/`). Lead decision 1: the Gantt parts of P6–P10 come with D47; out-of-service periods are tested on the Tanks page here.

| # | Scenario | Layer |
|---|---|---|
| P1 | brewer1 adds a tank: listed last, persists | Playwright `production/tanks` (P1: through the hub, fields checked through the API after a reload); ExUnit `production_test` (order), `production_controller_test`. The Gantt row → D47 |
| P2 | drag a tank above FV1: order persists, for brewer2 too | Playwright `production/tanks` (P2: arrow up once, then a drag by the handle; reload; brewer2's browser); ExUnit `production_test` (reorder takes exactly the active ids). Gantt order → D47 |
| P3 | Add "fv1": "A tank named FV1 already exists." | Playwright `production/tanks` (P3); ExUnit `production_test` (case-insensitive, retired names too), `production_controller_test` |
| P4 | Retire a tank with unfinished steps: refused, listing the batches | Playwright `production/tanks` (P4: since D47 a real planned batch in the tank; the page names it); ExUnit `undo_cips_test` (refused, a marker doesn't hold the tank), `seeds/synthetic_test` |
| P5 | Retire an empty tank; Retired list; Restore | Playwright `production/tanks` (P5: the spec's confirm text, reload, Restore puts it last); ExUnit `production_test`. "Gone from the Gantt and pickers" → D47 |
| P6 | Serving 2 out Oct 27–Nov 2 over a planned batch: preview, band, tag, flag | **D47** (Gantt, batches, flags). The period itself: P9's and the out-of-service specs |
| P7 | Until further notice from today, "Valve repair" | Playwright `production/out-of-service` (P7: Now group, "Out from <today>" chip, reload, API state `now`). Status line and band → D47 |
| P8 | Back in service today | Playwright `production/out-of-service` (P8: yesterday becomes the last day, under Past; a period that started today is deleted; only a current period offers it); ExUnit `production_test` |
| P9 | an overlapping period is refused, naming the other | Playwright `production/out-of-service` (P9: exact message, nothing saved); ExUnit `production_test`, `production_controller_test` |
| P10 | Delete a period; its flags clear; Undo | Playwright `production/out-of-service` (Delete on the Tanks page). Flags and Undo → D47 |
| P11 | Add step type "Hop stand check": in the editor's picker | Playwright `production/lists` (P11); ExUnit `production_test` (always `plain`) |
| P12 | Retire a type a template uses: hidden from pickers, the template keeps its step | Playwright `production/lists` (P12, a `[TEST-TEMP]` stand-in for Fining so the seed list stays as it is); ExUnit `production_test` (retired type refused when adding; the step stays) |
| P13 | Transfer: no Retire, rename only | Playwright `production-solo/step-type-rename` (P13, D71, was `production/lists`: Edit with the built-in note, rename and back; API retire 422); ExUnit `production_test`, `production_controller_test` |
| P14 | build "Lager with transfer": day order, CIP for the first tank on day 35, preview in color | Playwright `production/templates` (P14: every entry through Add step / Add phase start, notes on Diacetyl test, after a reload; preview phases by day, CIP hatched, task-list dots); ExUnit `production_test` (transfer adds the CIP), `seeds/synthetic_test` (the `[SEED]` copy) |
| P15 | ramp 58° → 32°, 10°/day, from day 18 after FDH | Playwright `production/templates` (P15: the dialog's preview line, days 18–21, chained `move_all`, the last links to Conditioning, the direct FDH link replaced, Crash on the first); ExUnit `production_test` |
| P16 | link Carb → Package "move only": "stays by default" | Playwright `production/templates` (P16: the row shows "after Carb · stays" after a reload; a loop is refused in the dialog); ExUnit `production_test` (cycle, order, exists) |
| P17 | remove the Package: allowed, the banner (lead decision 3; the wording "The first tank has no Package, Split or Transfer.") | Playwright `production/templates` (P17: banner after a reload, Incomplete badge in the list; Brew day has no Remove); ExUnit `production_test` (`issues`) |
| P18 | brewer2 duplicates "Standard ale", renames: independent copy | Playwright `production/templates` (P18, `[SEED] Standard ale`; the copy is renamed `[TEST-TEMP]` and retired); ExUnit `production_test` (deep copy, "Copy of … (2)") |
| P19 | bartender1 / barMgr: Home, API 403; breweryDevice read-only | Playwright `production/access` (bartender1 and barMgr: no nav entry, every setup URL goes Home, API 403; owner and floater open every page; since D50 breweryDevice reads the setup and its setup changes are 403 "Not available on a shared device"); ExUnit `authz_parity/production_test` (12 personas), `authz_test`, `device_route_matrix_test`. The read-only pages on the device: D50 P106 |

Also covered: the hub's counts (`production/tanks`); a period's first day carries its last along, and the order check before saving (`production/out-of-service`); a new phase's palette color, recolor and duplicate name (`production/lists`); the 12 colors readable (≥ 4.5:1) in both modes and the preview model (Vitest `src/lib/production.test.ts`).

Not automated (accepted at Task 2): drag on touch (the shared layer's long-press; by hand on the Pixel/Samsung at the DEV gate). Display limits: Brew day's starting temperature shows only in its Edit dialog; the preview's CIP hatch covers that day's phase color; no "Will be flagged" preview until D47.

DEV gate fix cycle 2 (`stepwise_results/d46_qa_report.md`, `prompts/d46_lead_decisions_3.md`):

| Gap | What | Layer |
|---|---|---|
| M1 | a Transfer/Filter goes into a new tank only (422 `transfer_not_new_tank`); its CIP on the tank it leaves; "Into tank" offers only the next new tank and isn't changed by switching the type | ExUnit `production_test` (into the same tank, skipping one, before the first, a change back, two the same day), `production_controller_test` (the message); Playwright `production/qa-fixes` (M1 ×2); Vitest `production.test` (`newTankFor`, `existingTanks`). Revert-and-rerun: with the check removed, 3 ExUnit tests fail; restored, 39/39 pass |
| 1 | link pickers offer only reachable steps (day order, no loops, not already linked) | Playwright `production/qa-fixes` (Add step and the links editor), `production/templates` P16 (no loop offered); Vitest (`reachable`) |
| 2 | dialogs that save at once say Close; removing a link and deleting a period ask first | Playwright `production/qa-fixes` (minor 2), `production/out-of-service` (P10 and the tank dialog's Close) |
| 3 | a 404 on a row someone else removed: "This was removed by someone else. Reload to see the latest." + Reload | Playwright `production/qa-fixes` (a step removed by brewer2, then edited); Vitest (`prodError`) |
| 4 | a step or ramp in a tank no Transfer/Filter starts: 422 `no_such_tank` | ExUnit `production_test`, `production_controller_test` |
| 5 | ramp preview keeps to 28–80°F, whole degrees, ≥ 1°/day; inline error, nothing added | Playwright `production/qa-fixes` (minor 5); Vitest (`rampPlan`) |
| 6 | Out chips, the Now chip, the Incomplete badge ≥ 4.5:1 in both themes | Playwright `production/qa-fixes` (minor 6, light and dark, `ui/contrast.ts`; the theme set for the page only) |
| 7 | phone preview: tank labels stay in view while scrolling; fades where there's more | Playwright `production/qa-fixes` (390 px, `[SEED] Lager with transfer`) |
| 8 | capacity ≥ 10,000: "Capacity must be under 10,000 bbl."; names NFKC-normalized ("Ｆv1" = FV1) | ExUnit `production_test`; Playwright `production/qa-fixes` (the capacity message) |
| 9 | Add phase start's help text: Comes after only | Playwright `production/qa-fixes` (minor 9) |

## D47 — Batch schedule and Gantt (`specs/d46_production_scheduling_spec.md` §3.5–§3.10; `planning/d47_batch_schedule_gantt_plan.md`)

Playwright specs are in `regression/production/` (project `production`, 4 workers since D71, each as its own copies). Each test makes its own `[TEST-TEMP]` brand, tanks and batches (`schedule.ts` `Made`) and removes them; brewed batches are un-checked first. P-number assertions are relative (read before, compare after). P49–P51 read the `[SEED]` schedule; P52 works on a `[TEST-TEMP]` serving tank of its own (D71; it used to change Serving 1). ExUnit: `production/schedule_test` (batches, numbers, moves, check-off), `production/status_flags_test` (pure status and flags), `production/undo_cips_test` (Undo, CIPs, sign-offs, P4, performance), `production_schedule_controller_test` (HTTP, authz), `seeds/synthetic_test` (the D47 seed). Vitest: `src/lib/gantt.test.ts` (layout, ranges, stacking, prefs).

| # | Scenario | Layer |
|---|---|---|
| P1, P2 (Gantt) | a new tank is the last row before Unassigned; the rows follow the Tanks order, for brewer2 too | Playwright `production/tanks` (Set up menu, row order), `production/gantt` (P2 as brewer2) |
| P4 | Retire a tank in use: refused, naming the batch | Playwright `production/tanks` (real batch); ExUnit `undo_cips_test` |
| P6 | ⋯ → Mark out of service over a planned batch: named before saving; band, Out tag, the batch's flag badge | Playwright `production/gantt-outages`; ExUnit `status_flags_test` (`out_of_service`) |
| P7 | empty spot → Mark out of service, until further notice | Playwright `production/gantt-outages` (status "Out of service · Valve repair", "Out from …", band) |
| P8 | the band → Back in service today; under Past | Playwright `production/gantt-outages` |
| P9 | an overlapping period from the Gantt is refused | Playwright `production/gantt-outages` |
| P10 | Delete a period: the flag clears; Undo | Playwright `production/gantt-outages`; ExUnit `undo_cips_test`, `production_schedule_controller_test` (outage Undo) |
| P20 | rows, today line, 6 weeks, every status line | Playwright `production/gantt` (status lines compared with the API) |
| P21 | Plan batch: ghosted, P-number, renumbering named | Playwright `production/batches`; ExUnit `schedule_test` (planning, P-numbers) |
| P22 | empty spot → Plan a batch with an Unassigned transfer: two bars, the arrow | Playwright `production/batches` |
| P23, P24 | same brew day: the first keeps the lower P; two-day brew names | Playwright `production/batches`; ExUnit `schedule_test` |
| P25–P28 | the move prompt: default all (listed), move only (warning, flag), Carb's default only, Undo | Playwright `production/steps`; ExUnit `schedule_test` (`following`, default, out of order, previews) |
| P29 | a date in the batch dialog runs the prompt; the dialog stays | Playwright `production/steps` |
| P30, P31 | drag a bar: planned every step, brewed only unfinished; no prompt; Undo | Playwright `production/batches`; ExUnit `schedule_test` (`shift`) |
| P32, P33 | drag a part to another tank or Unassigned; No tank flag near its fill | Playwright `production/batches`; ExUnit `schedule_test`, `status_flags_test` (`no_tank`) |
| P34 | check off Set temp due today: the status line's temperature (D69: Check off anyway past the "No FG yet" reminder) | Playwright `production/steps`; ExUnit `status_flags_test` |
| P35 | check off 2 days late: moves, then the prompt | Playwright `production/steps`; ExUnit `schedule_test` (off-plan) |
| P36–P39 | the brew-day number: suggestion, taken, non-plain note, duplicate ignoring case, un-check frees it, API 422 | Playwright `production/batches`; ExUnit `schedule_test`, `production_schedule_controller_test` |
| P40 | change a brewed batch's number; a taken one refused | Playwright `production/batches`; ExUnit `schedule_test` |
| P41–P44 | addition, temperature, assignee (initials), notes | Playwright `production/steps`; ExUnit `schedule_test` (step edits, Brewery members only) |
| P45 | + Note opens the step; closing returns, Note ✎ | Playwright `production/steps` |
| P46 | expand: step rows, diamonds, links solid/dashed; remembered; Expand/Collapse all | Playwright `production/gantt` |
| P47 | « names only, status on hover; remembered | Playwright `production/gantt`; Vitest (`readPrefs`) |
| P48 | zoom, 4 weeks back, From/To; remembered; 7–730 days | Playwright `production/gantt`; Vitest (`clampRange`, `dayWidth`) |
| P49–P51 | the seed's FV4, FV5 (red) and Serving 1 status lines and flag | Playwright `production/gantt`; ExUnit `status_flags_test` (every §3.8 row), `seeds/synthetic_test` |
| P52 | Add CIP & Sanitize already done: Sani 0 days, the flag clears | Playwright `production/flags-cips` (on its own `[TEST-TEMP]` tank since D71; Undo); ExUnit `undo_cips_test` |
| P53, P54 | overlap + dirty fill (!2); bigger than the tank | Playwright `production/batches`; ExUnit `status_flags_test` |
| P55–P57 | sign off with a note; a change reopens it; Remove sign-off | Playwright `production/flags-cips`; ExUnit `status_flags_test` (signatures), `undo_cips_test` |
| P58, P59 | a CIP while beer is in the tank; drag a standalone CIP, Undo | Playwright `production/flags-cips`; ExUnit `undo_cips_test` |
| P60 | Delete planned batch; renumbering | Playwright `production/batches`; ExUnit `schedule_test` |
| P61 | brewer1 and brewer2 move steps in one batch at once | Playwright `production/flags-cips` (two contexts, reload: both agree) |
| P62–P64 | owner and floater full access; office1 Home and 403 | Playwright `production/gantt`, `production/access`; ExUnit `production_schedule_controller_test` |
| P109 | Split - Transfer / Split - Filter in templates; planning copies the method | Playwright `production/followups-4650` (editor), `production/batches` (planned batch); ExUnit `production_test`, `production_schedule_controller_test` |
| P111 | Package - Partial in templates: not an exit, no CIP | Playwright `production/followups-4650`; ExUnit `production_test` |
| P112 | a partial Package done: the batch and the tank carry on; Partial in the step dialog renames it | Playwright `production/batches`; ExUnit `schedule_test`, `status_flags_test` |

Task 4650 (D46 recheck N1–N4, item 10) and lead decisions 1 item 1: Playwright `production/followups-4650` (N1 day order, N2 the Remove warning, N3 the ramp cap, N4a–b messages, P109, P111, the handle and keyboard reorder, a Transfer's CIP follows its day); ExUnit `production_test` ("D47 task 0"), `production_controller_test`.

Also covered: Undo (restore, stale 409, expiry, another person, a delete and a plan undone) in ExUnit `undo_cips_test` and `production_schedule_controller_test`; the old Batches page and Brewery Dashboard skip schedule batches (`undo_cips_test`); the schedule loads in ~10 ms for 12 weeks, 10 tanks and 30 batches (`undo_cips_test`, logged).

DEV gate fix cycle 1 (`stepwise_results/d47_qa_report.md`, lead decisions 4):

| # | Finding | Test |
|---|---|---|
| M1 | typing a date opens the move prompt mid-typing | Playwright `production/d47-qa-fixes` (types 12152026: no request until Enter, then one preview for Dec 15; again, committed by leaving the field). `DateField` is used for every date that moves or checks off (batch dialog, step dialog Done on / Or move to, CIP, out of service) |
| M2 | "#40" gets around the duplicate check | ExUnit `schedule_test` (check_number, the brew-day check-off and the batch dialog's edit); Playwright `production/d47-qa-fixes` (brew day and batch dialog refuse "#&lt;taken&gt;"; " #n " saved as n, the field shows it) |
| M3 | a full Package done early: bar, stranded steps, flags, overlap | ExUnit `status_flags_test` (a done step before an unfinished one it follows; `Steps.out_of_order?/2` shared with the preview; the part ends at the done exit, its CIP still to come included; stranded steps; held to the exit, a done standalone CIP ends the dirty fill, no overlap), `schedule_test` (the preview's warning and the flag agree); Vitest `gantt` (end, reach, stranded, no phase after the exit, tracks); Playwright `production/d47-qa-fixes` (red dot, flag, badge, the bar ends before Carb, the batch dialog's note) |
| 1 | "Bigger than tank" ignores dates | ExUnit `status_flags_test` (moving the batch changes the signature) |
| 2 | the Unassigned header is see-through | Playwright `production/gantt` (P20: opaque background) |
| 3 | empty spot → out of service ignores the tapped day | Playwright `production/d47-qa-fixes` |
| 4 | double-clicking Apply clicks through | Playwright `production/batches` (minor 4: nothing opens) |
| 5 | a bar dropped over the tank column still moves | Playwright `production/batches` (minor 5: a bar over the tank names, a dot below the chart: no prompt, nothing moved) |
| 6 | names only cuts long names, no tooltip | Playwright `production/gantt` (P47: the name's title; the tooltip starts with the full name) |
| 7 | the API takes 1-day and 731-day ranges | ExUnit `schedule_test`, `production_schedule_controller_test` (422 `range_invalid`) |
| 8 | the Remove-Transfer warning names no tank | Playwright `production/followups-4650` (N2: "After transfer 1 depends on it.") |
| 9 | trimmed number in the field; duplicate "planned"; check-off message | Playwright `production/d47-qa-fixes` (M2 field; "FDH done · 8 following steps moved 2 days later."). The plan dialog ignores a second submit while saving (not reproducible as a test) |
| 10 | a done standalone CIP while beer is in the tank isn't flagged | ExUnit `status_flags_test` |
| P32 | a refetch mid-drag | Playwright `production/batches` ("P32 on DEV": the minute's refetch arrives mid-drag with a new tank; the drop still lands, by tank id). The P32 spec measures the lane after scrolling |
| P5 | Restore "last" with tanks added meanwhile | Playwright `production/tanks` (P5 checks it's after every tank active before; the handle test in `followups-4650` is relative to its neighbour too) |
| Addition | live feedback while dragging (the hint that follows the pointer) | Vitest `gantt` (`dragHint`: day and ±days, → tank / Unassigned, out of service, overlap, before the step it follows, Move only past a follower, outside the chart); Playwright `production/d47-qa-fixes` (mid-drag: a sideways drag, a row change into an out-of-service tank in red, outside the chart; nothing moved). Touch places it above the finger: by hand at the DEV gate with the long-press |

DEV gate fix cycle 2 (`stepwise_results/d47_qa_recheck.md`, lead decisions 5):

| # | Finding | Test |
|---|---|---|
| N1 | the brew-day check-off preview announced renumbering that doesn't happen | ExUnit `schedule_test` ("brew-day check-off preview": the preview's `renumbered` equals the write's, with and without a change) |
| N2 | the bar's hover tooltip covers the drag hint | Playwright `production/d47-qa-fixes` (N7, N2: hidden through the drag, back only once the pointer moves) |
| N3 | the drag hint clipped at the right edge | Playwright `production/d47-qa-fixes` (N3: flipped left, inside the window) |
| N4 | a completed part's leftover CIP | ExUnit `status_flags_test` (the stay ends at the exit; `leftover_cip`; no overlap; the leftover CIP in another stay is "CIP while beer is in the tank"; on the exit day it cleans after it, "Sani 0 days"); Vitest `gantt` (bar ends at the exit, the CIP dot holds no lane, the drag hint sees no overlap past the exit) |
| N5 | after an Escape-cancelled drag the next CIP drag did nothing (its release clicked through and opened the empty-spot menu) | Playwright `production/d47-qa-fixes` (N5: Esc a dot and a CIP drag, then the CIP moves) |
| N6 | a dot's out-of-service hint | Vitest `gantt` (a fill or exit dot checks the new stay; any other dot its own day) |
| N7 | a drag back to its start opened the dialog | Playwright `production/d47-qa-fixes` (N7: nothing opens, nothing sent) |
| Remove-Transfer | Remove before the preview; every dependent tank named | Playwright `production/followups-4650` (N2: the preview held back, Remove disabled with a spinner, Cancel works; "After transfer 1 and After transfer 2 depend on it.") |
| Seed sign-off | showed as reopened on DEV | ExUnit `seeds/synthetic_test` (a fresh seed reads as signed off; still so days later and after another batch renumbers Enos) |
| Plan "Ferment in" | FV7 after picking QR1 while tanks were added | Playwright `production/d47-qa-fixes` (the menu's rows hold while it's open through a refetch that adds a tank; picked by id) |

Fix cycle 3 (lead decisions 6):

| # | Item | Test |
|---|---|---|
| 1 | flag signatures differed between nodes (`term_to_binary`) | ExUnit `status_flags_test` (a canonical pipe-joined string, pinned; 30 and 30.0, a `Date` built three ways: one signature; too-big with a 20.0 capacity), `seeds/synthetic_test` (the seeded sign-off reads as signed off) |
| 2 | a fill or exit dot's hint checks the stay as the default answer leaves it | Vitest `gantt` (an outage just after the stay, the fill +2 days: red with "move all", clear with "move only") |
| 3 | a reason that applies only to the other answer is a neutral second line | Vitest `gantt` ("If you move only this step: after Carb, which follows it"; red only when "move only" is the default) |
| 4 | Remove-Transfer while loading: `aria-label="Remove"`, `aria-busy="true"` | Playwright `production/followups-4650` (N2) |

Not automated (LIMITATIONS, lead decisions 3): touch long-press drag (450 ms) — by hand on the tablet or the Pixel at the DEV gate; links between tanks aren't drawn in an expanded tank (the transfer arrow covers the hand-off). The "Label by" picker came with D56 (S16).

## D48 — Changing a batch (`specs/d46_production_scheduling_spec.md` §3.11, §3.6 D48 toolbar, §3.8 marks; `planning/d48_batch_changes_plan.md`)

Playwright specs are in `regression/production/` (project `production`, 4 workers since D71), each on its own `[TEST-TEMP]` data with relative P-number checks.

| # | Scenario | Layer |
|---|---|---|
| P65–P66 | Add step: an addition after FDH, slotted before Set temp 58°; Added; the template unchanged; Undo | Playwright `d48-batch-changes`; ExUnit `batch_changes_test`, `production_batch_changes_controller_test` |
| P67 | Something else with no name: "Give the step a name." | Playwright `d48-batch-changes`; ExUnit `batch_changes_test`, controller test |
| P68 | Add a ramp 60° → 40° at 10°/day: three chained Set temp steps | Playwright `d48-batch-changes`; ExUnit `batch_changes_test` |
| P69 | Change ramp…: only unfinished steps rebuilt, from the last finished temperature | Playwright `d48-batch-changes`; ExUnit `batch_changes_test` |
| P70–P71 | Remove a step: links pass through; Brew day has no Remove (API `brew_day`) | Playwright `d48-batch-changes`; ExUnit `batch_changes_test`, controller test |
| P72, P74 | Add a Filter into a tank (CIP for the first tank, transfer arrow); remove it from the step dialog | Playwright `d48-batch-changes`; ExUnit `batch_changes_test`, controller test (both routes, Undo) |
| P73 | A transfer before a done step: "Some steps after that date are already done. Pick a later date." | Playwright `d48-batch-changes`; ExUnit `batch_changes_test`, controller test |
| P75, P110 | Split - Transfer / Split - Filter: 12 bbl stays, 8 bbl to another tank; labels, own steps, gold arrows; the staying part shares its parent's lane (row doesn't grow) | Playwright `d48-split-select`; ExUnit `splits_marks_test`; Vitest `gantt` (split lanes) |
| P76–P78 | Volumes must add up (the spec's message); two parts can't share a tank; no part staying adds a CIP | Playwright `d48-split-select`; ExUnit `splits_marks_test`, controller test |
| P79 | Parts move on their own | Playwright `d48-split-select`; ExUnit `splits_marks_test` |
| P80–P81 | Undo split merges with part 1's schedule; refused once a part step is done | Playwright `d48-split-select`; ExUnit `splits_marks_test` |
| P82 | A planned split: parts P-numbered from the parent, then its number at brew day; the Split's check-off fills them | Playwright `d48-split-select`; ExUnit `splits_marks_test` |
| P83–P84 | Change a planned batch's template (added step kept, added transfers dropped, the message) and brand (parts follow) | Playwright `d48-batch-changes`; ExUnit `batch_changes_test`, controller test (Undo) |
| P85, P88 | Ctrl-click select and drag together (the prompt about what follows); Shift-click range in one tank | Playwright `d48-split-select` |
| P86 | Assign to… "4 steps assigned to Riley Wort." | Playwright `d48-split-select` |
| P87 | Pixel: long-press starts selection mode, taps add, drag moves all; a swipe still scrolls | **Manual** at the DEV gate |
| P89 | Undo after a split | Playwright `d48-split-select` (P75); ExUnit `splits_marks_test` (Undo of split and of Undo split) |
| P113 | Shift-drag: move only, no prompt, "(only this step)" with Undo | Playwright `d48-split-select` |
| P114–P117 | Mark dirty / Mark clean (note, marker tooltip), the flags they raise and clear; none on a tank in use (API `tank_in_use`); History → Remove; Undo | Playwright `d48-split-select`; ExUnit `splits_marks_test`, controller test |
| P118 | Today: a week back plus the zoom's weeks, always scrolls back (the D47 no-op); a new zoom keeps the start | Playwright `d48-toolbar`; Vitest `gantt` (`defaultRange`, `rangeForZoom`) |
| P119 | Collapse all \| ● \| Expand all follows the carets; the middle restores the mix; remembered | Playwright `d48-toolbar`; Vitest `gantt` (`expandMode`); the mix is on the account since D56 decision 19 (see D56 S16) |
| P120 | "6 weeks ▾" zoom menu and Add process ▾ (Plan batch…, CIP & Sanitize…), mouse and keyboard; old buttons gone | Playwright `d48-toolbar` (the other production specs open the dialogs through the menu) |
| P121 | 20 px step rows with a mouse, 28 px on touch and at phone width; phases at 16 px, steps at 28 px; diamonds and links on their rows | Playwright `d48-toolbar` (desktop, phone width, `hasTouch`); Vitest `gantt` (`layoutRows` with 20 px) |
| — | Drags auto-scroll the grid near its edges (rows below the fold, dates past the right edge); a press in an edge zone doesn't scroll until it heads that way | Playwright `d48-batch-changes` ("a short window"); the P32/P33 and drag-hint specs drag to off-screen rows |
| — | Flag signatures start with the recipe version `v1|`; a current sign-off stays signed off | ExUnit `status_flags_test`, `seeds/synthetic_test` |
| — | DEV seed: a split batch (one part stays), an added filter, a clean and a dirty mark; `[TEST-TEMP]` parts and marks cleaned up | ExUnit `seeds/synthetic_test` |
| — | Brewery members and owners only (403 for others); the new routes people-only until D50 (now the brewhouse device's, with a staff code: D50) | ExUnit controller test, `device_route_matrix_test` |

| DEV QA M1 | Transfers, filters and splits only while the beer is in that tank (`before_fill`, `after_exit`, "The split has to be after brew day."); added steps and ramps from brew day; dialogs default to the first valid day | ExUnit `batch_changes_test`, `splits_marks_test`, controller test; Playwright `d48-fix-cycle-1` |
| DEV QA M2, minors 6, 8 | A split parent can't be deleted or resized until Undo split (a note in place of Delete); a part shows "P5.2 · …" and has no Delete; Undo of a delete restores vessels, steps, links and a ramp | ExUnit `splits_marks_test`, controller test; Playwright `d48-fix-cycle-1` |
| DEV QA M3 | No transfer or part into the tank the beer is in: "The beer is already in FV2."; Into leaves that tank out | ExUnit `batch_changes_test`, `splits_marks_test`, controller test; Playwright `d48-fix-cycle-1` |
| DEV QA 7a, 7b | Template change names a dropped added transfer; kept ramps and steps (one checked off before brew day too) stay linked in | ExUnit `batch_changes_test`; Playwright `d48-fix-cycle-1` (7a) |
| DEV QA 9, 10, 11 | Zoom tooltip "Weeks on screen"; a two-batch move: "2 batches · 2 steps moved 1 day later", following steps under each batch; Ctrl/Cmd+Space selects, Escape clears | Playwright `d48-fix-cycle-1`; ExUnit controller test (preview batches) |
| Pixel | Auto-scroll down on a phone: the edge zone is the part of the grid on screen; the page scrolls once the grid is at its end | Playwright `d48-fix-cycle-1` (412×915); Matt rechecks on the Pixel |
| DEV QA N1 | No two vessels in a row in one tank (Unassigned never matches) after Add transfer / filter, a part's own transfer, Remove transfer, a template change, a split or Undo split: "The beer goes into Q1RC next, on Fri Dec 18."; Into leaves out the next tank and the preview refuses it; the old exit's CIP isn't counted as moving (it goes on with that exit) | ExUnit `batch_changes_test`, `splits_marks_test`, controller test; Playwright `d48-fix-cycle-2` |
| DEV QA N2, N3 | A brewed part reads "#44.2 · the parent's number"; a part's volume is locked like the parent's (`split`) | ExUnit `splits_marks_test`, controller test; Playwright `d48-fix-cycle-2` |
| DEV QA N4, N6 | A part's steps and ramps start on its Split (`before_split`, "A step can't come before the split."); added steps and ramps end on or before the tank's exit (`after_exit`; a ramp refused whole) | ExUnit `batch_changes_test`, `splits_marks_test`, controller test |
| DEV QA N5 | The split dialog clears its refusal when the day, the method or a part changes | Playwright `d48-fix-cycle-2` |
| DEV QA check | A brewed split's part 2 (own tank) opens on a click: not reproduced | Playwright `d48-fix-cycle-2` |
| DEV QA addendum 1 | Setting a vessel's tank (batch dialog pickers, drag onto another row) and Plan batch's tanks: the same `same_tank` refusals, on the vessels after the save; the drag hint names it in red | ExUnit `batch_changes_test`, controller test; Vitest `gantt` (drag hint); Playwright `d48-fix-cycle-2` |
| DEV QA addendum 2 | Change ramp… refused (`after_exit`) when a regenerated step would be after the tank's exit | ExUnit `batch_changes_test` |
| DEV QA R1 | An Undo of a change to a batch's vessels is stale (409 `undo_stale`) once any of that batch's vessels changed since: tank change, add / remove transfer, template change, split, Undo split, Plan batch; a move's Undo isn't affected; what an Undo puts back passes the N1 rule (`same_tank`) | ExUnit `undo_vessels_test` (the two-user sequence, one test per kind), controller test (409) |
| DEV QA R2 | Add step, Add a ramp, Change ramp, Add transfer / filter, Split and Plan batch clear a refusal when their input changes (`useRefusal`); the batch dialog's banner clears on a new change or when another dialog opens from it | Playwright `d48-fix-cycle-3` |
| DEV QA R3 | A split where nothing stays names the part ("Part 1: The beer goes into Q1RB next, on …"); part 1's picker leaves out the next tank then | ExUnit `splits_marks_test`, controller test; Playwright `d48-fix-cycle-3` |
| DEV QA R4 | A Move only that puts a batch's transfers out of date order is allowed and flagged `transfer_order` ("P7's transfers are out of order: on Thu Dec 17 the beer goes into Q1SB, which it's already in."), in place of the same batch's `dirty_fill`; it clears on a move back, Undo or Move all | ExUnit `batch_changes_test`; Playwright `d48-fix-cycle-3` |
| DEV QA X1 | Undo of an Undo split is stale (409 `undo_stale`) once any vessel of the split's tree changed since (the merged batch's included), and what it puts back passes the tree rule | ExUnit `split_tree_test` (QA's sequence, an unused tank, nothing changed, the tree rule without the stale check), controller test (409) |
| DEV QA X2 | On a split, a part's tank change, a transfer added or removed on a part, a split and every Undo follow the rule over the whole tree (`same_tank`, named on the part: "Part 2: The beer is already in FV9.", "Part 2 can't go into FV1: part 1 stays there."); the pickers leave those tanks out and a bar drag's hint names the reason | ExUnit `split_tree_test`, controller test; Vitest `gantt.test` (`treeRefusal`); Playwright `d48-fix-cycle-4` |
| Lock while split (Matt) | The parent's tanks and the staying part's first tank can't change while split (`split`, "Undo the split first."): read-only pickers with "Undo the split first to change it", Add transfer / filter off on the parent, a bar drag's hint and drop refused; no transfer added or removed on the parent | ExUnit `split_tree_test`, controller test; Vitest `gantt.test` (`splitLocked`); Playwright `d48-fix-cycle-4` |
| DEV QA X3 | Undo split puts the batch back as it was (steps, links, tanks), whether part 1 or part 2 stayed or nothing did: it merges the part that stays (else part 1) and puts back the parent's links into and out of the moved steps | ExUnit `split_tree_test` |
| DEV QA X4 | With nothing staying, part 1's picker leaves out the next tank (also while part 1 is still "(stays here)"); the split dialog shows the refusal before Split | Playwright `d48-fix-cycle-4`, `d48-fix-cycle-3` |
| DEV QA X5 | A refused Undo refetches the schedule: the chart and the batch dialog show the server's tanks at once | Playwright `d48-fix-cycle-4` |
| DEV QA Y1 | A split batch moves as one tree: Move all from any parent step on or before the Split (Brew day, FDH, the Split) moves the Split and every part's unfinished steps by the same days, listed in the prompt under each part's label, titled "P5 and its 2 parts · …" ("N batches · …" stays for separate batches); moving the Split itself (drag, dialog, API, a late check-off) or shifting the parent's bar carries the parts with either answer; a done part step refuses those moves (`part_step_done`); a part step before its Split raises "Steps out of order" for the part; Undo reverses the whole tree | ExUnit `split_moves_test` (Brew day, FDH, the Split with each answer and +20, Shift, Move only, the flag and its clearing, the done-step refusal, Undo), `splits_marks_test` (updated), controller test (preview groups, carried, the refusal's message); Playwright `d48-fix-cycle-5` (the prompt's groups, the Split's snackbar, Undo) |
| DEV QA Y2 | A Split, Transfer/Filter or Package (on a part: its parent's) can't be checked off before brew day (`before_brew_day`, "Check off brew day first."), in the preview and the write; brew day can't be un-checked while one of them is done (`exit_done`); un-checking a Split or Package without a done brew day gives planned, with no number | ExUnit `split_moves_test` (QA's sequence, a part's Package, a lager's Transfer and Package, the brewed control, an old bad state put right), `schedule_test` (updated), controller test (the message); Playwright `d48-fix-cycle-5` (the step dialog's refusal) |
| DEV QA Y3 | Brand and Template are read-only on a split parent and its parts ("Undo the split first to change it"); the API refuses the parent's brand with `split` | ExUnit `batch_changes_test` (updated), controller test (422); Playwright `d48-fix-cycle-5` |
| DEV QA Z1 | A split part can't get ahead of its parent's Split: a part's Transfer/Filter or Package (staying part too) is refused while the Split isn't done (`before_split`, "Check off Split - Transfer first."; `before_brew_day` wins), in the preview and the write; the Split can't be un-checked while a part's exit is done (`part_exit_done`, "Mark … P1.2: Package not done first."); with the Split not done every part is planned (a part with a done FDH/Carb too; a part already left fermenting is put right by the next un-check in its family) | ExUnit `split_moves_test` (both of QA's routes, the staying part, the precedence, the order back, a part's Transfer, the lager control, an old bad state put right), controller test (both messages); Playwright `d48-fix-cycle-6` (the step dialog's two refusals) |
| DEV QA Z2 | A late or early check-off of the Split names the parts it carries: "Split - Transfer done, 5 days late. … P6.1 and … P6.2 moved with it." | Playwright `d48-fix-cycle-6` (the wording, Undo) |
| DEV QA Z3 | `PATCH /api/production/steps/:id` refuses `due_on`, `done_on` and `completed_at` (`date_not_here`, 422) instead of ignoring them | Controller test `production_schedule_controller_test` |
| DEV QA AA1 | Undo obeys the order rules: an Undo that marks a step done runs the check-off rules (`before_brew_day`, `before_split`), one that marks it not done the un-check rules (`exit_done`, `part_exit_done`), against the schedule as the Undo leaves it; refused with the rule's own code and message, nothing undone, and the same Undo works once the blocker is cleared; the stale check is unchanged (a full Package is still `undo_stale`) | ExUnit `split_moves_test` (QA's paths A, B and C, brew day both ways, controls), controller test (path A over HTTP with two users, the 422); Playwright `d48-fix-cycle-7` (path A with owner and breweryMgr: the Undo's refusal, part 2 unchanged) |
| DEV QA AA2 | Brew day's `exit_done` names the part when the done exit is a part's ("Mark … #44.2: Transfer not done first."); a parent's own exit keeps "Mark Split - Transfer not done first." | ExUnit `split_moves_test` |

Not automated: P87 (touch long-press selection on the Pixel) and a touch drag's auto-scroll, by hand at the DEV gate.

## D49 — Task list linkage, Clean not sanitized, Pencilled batches (`specs/d46_production_scheduling_spec.md` §3.12–§3.12b; `planning/d49_schedule_task_list_plan.md`)

Playwright specs are in `regression/production/` (project `production`) and, for the board, `regression/tasks/task-board-linked` (project `brewery-board`, after `production`), each on its own `[TEST-TEMP]` data.

| # | Scenario | Layer |
|---|---|---|
| P90 | Plan a batch: each task-list step a task on its day ("TANK · Brand P1 · FDH"), Planned batch pill; no marker has one | Playwright `task-board-linked`; ExUnit `task_link_test`, `task_board_linked_test` |
| P91 | Show planned batches off: hidden, still off after a reload; brewer2's board unaffected | Playwright `task-board-linked`; ExUnit `task_board_linked_test` (`/api/me`, PUT) |
| P92 | Drag a linked task 2 days later: the move prompt on the board; Apply moves the step and the following ones; Cancel puts the card back | Playwright `task-board-linked`; ExUnit `task_board_linked_test` |
| P93 | Check off a step due today on the board: done on the Gantt, no "where should it show" | Playwright `task-board-linked`; ExUnit `task_board_linked_test` |
| P94 | Check off a step planned 3 days ago: moves to today with the move prompt | Playwright `task-board-linked`; ExUnit `task_board_linked_test` |
| P95 | Check off a planned batch's brew day on the board: the batch number prompt; the title then has "#N" | Playwright `task-board-linked`; ExUnit `task_board_linked_test` |
| P96 | Edit a linked task: "This task comes from the production schedule" + Open in schedule (the step dialog on the Gantt); no title or day fields | Playwright `task-board-linked` |
| P97 | Assign a linked task to brewer2: the step's assignee (the Gantt's initials come from it, D47's rendering tests) | Playwright `task-board-linked`; ExUnit `task_board_linked_test`, `task_link_test` |
| P98 | The step's notes changed on the schedule show on the board | Playwright `task-board-linked`; ExUnit `task_link_test` |
| P99 | Delete a linked task: "Take this off the task list? …"; the step stays, off the list; the schedule's Undo brings it back | Playwright `task-board-linked`; ExUnit `task_board_linked_test`, `task_link_test` |
| P100 | The step dialog's "Show on the Brewery task list" on: the task comes back on its day | Playwright `task-board-linked`; ExUnit `task_link_test` |
| P101 | Into another tank / its batch number: the titles follow | Playwright `task-board-linked` (tank), P95 (number); ExUnit `task_link_test` (renumbering, renames) |
| P102 | Gantt → Task list: Late / Today / the next days; check off, Move to [date], assign, Open; follows Show planned batches | Playwright `d49-task-list` |
| P103 | A standalone CIP: "TANK · CIP & Sanitize" on the board; checked off there, the tank is sanitized | Playwright `task-board-linked`; ExUnit `task_link_test` |
| P104–P107 | The brewhouse tablet on the schedule | **D50** (Matt, 2026-10-26): see the D50 section |
| P108 | No recurring options on a linked task; Change day… has no Future and runs the move prompt | Playwright `task-board-linked`; ExUnit `task_board_linked_test` (`linked_task`) |
| — | ~~The brewhouse tablet: linked tasks read-only (`linked_task_device`)~~ Replaced by D50 §2.5: on the tablet they work with a staff code (D50 section, D4 and "linked tasks on the device") | — |
| — | A phase marker has no task-list switch (step dialog, template row, Add phase start) (decision 6.1) | Playwright `d49-task-list` |
| — | The Dashboard's Today's tasks card: a linked brew day (batch number) opens its step on the schedule, nothing checked off; a CIP checks off in the card (decision 8.3) | Playwright `task-board-linked` |
| — | Move all to today leaves linked tasks; shift-end reminders list them | Playwright `brewery-solo/unfinished-and-future` (S20; D71, was `task-board-range`); ExUnit `task_board_linked_test`, `task_shift_end_reminder_test` |
| BB1 | A refused snackbar Undo keeps its button until the token runs out; the same Undo works once another user clears the blocker | Playwright `d49-undo-retry` |
| BB2 | The Split's Undo after a part's full Package, brew day's in a split family, a Split un-check's after brew day, a late Split's: refused with the rule's own code, then undone once it's cleared (the late Split's parts get their dates back); a real change since is still `undo_stale` | ExUnit `split_moves_test` |
| P122 | Sani 40 days → Mark… → Clean not sanitized: "Clean no sani 0 days" (amber), a marker, rows ≥ 56 px, the current state greyed; Undo | Playwright `d49-clean-not-sanitized`; ExUnit `clean_not_sanitized_test` |
| P123 | A fill after it: "isn't sanitized" (soft), signed off in the Flags list; a done CIP & Sanitize (or a planned one, a Sanitize, a Clean & sanitized mark) clears it | Playwright `d49-clean-not-sanitized`; ExUnit `clean_not_sanitized_test` |
| P124 | Dirty → Clean not sanitized: the dirty flags clear; History names it | Playwright `d49-clean-not-sanitized`; ExUnit `clean_not_sanitized_test` |
| P125 | Add process ▾ → CIP… → CIP - no sani, already done: Clean no sani, no dirty flags (the board title "TANK · CIP - no sani": `task-board-linked`) | Playwright `d49-clean-not-sanitized`; ExUnit `clean_not_sanitized_test` |
| P126 | Step dialog switches an exit CIP to CIP - no sani (renamed); the next fill gets "isn't sanitized", not dirty; a done CIP can't switch | Playwright `d49-clean-not-sanitized`; ExUnit `clean_not_sanitized_test` |
| P127 | Sanitize on a Clean no sani tank: Sani 0 days; a fill after it has no flags | Playwright `d49-clean-not-sanitized`; ExUnit `clean_not_sanitized_test` |
| P128 | Planned CIP - no sani, then Sanitize, then a fill: no flags; delete the Sanitize → "isn't sanitized" | Playwright `d49-clean-not-sanitized`; ExUnit `clean_not_sanitized_test` |
| P129 | Sanitize done on a dirty tank (empty-spot menu's Add CIP…): still dirty, "no CIP planned"; the step dialog says "The tank was dirty: run a CIP first." | Playwright `d49-clean-not-sanitized`; ExUnit `clean_not_sanitized_test` |
| — | A template's CIP entry takes the variant and passes it to planned batches | Playwright `d49-clean-not-sanitized`; ExUnit `clean_not_sanitized_test` |
| P130 | Plan batch → Pencil in (Unassigned): an X-number, faded, hatched, labeled Pencilled; no "No tank assigned"; no board tasks | Playwright `d49-pencilled`, `task-board-linked` (board); ExUnit `pencilled_test`, controller test |
| P131 | Dragged over a scheduled batch: its overlap flag muted (no Mark OK, not in the chip or the badge); the scheduled batch keeps its own, open; `flag_muted` | Playwright `d49-pencilled`; ExUnit `pencilled_test`, controller test; Vitest `gantt` (`flagChip`, `badgeText`) |
| P132 | Schedule this batch: a P-number by date (others renumber), drawn normally, flags open; Undo; its tasks on the board | Playwright `d49-pencilled`, `task-board-linked` (board); ExUnit `pencilled_test` |
| P133 | Pencil in a scheduled planned batch: an X-number, faded; not offered (and `step_done`) once a step is done; its tasks leave the board | Playwright `d49-pencilled`, `task-board-linked` (board); ExUnit `pencilled_test` |
| P134 | Brew day on a pencilled batch: "Schedule this batch first." (`schedule_first`); Cancel leaves it; Schedule, then the number prompt and the check-off | Playwright `d49-pencilled`; ExUnit `pencilled_test`, controller test |
| P135 | Show planned batches on: a pencilled batch's steps never show on the board | Playwright `task-board-linked`; ExUnit `task_link_test` |
| — | X-numbers by brew date, renumbered both ways; split parts follow their parent (X1.2), scheduled together | ExUnit `pencilled_test` |

## D51 part 2 — Auth cleanup, build commit (`specs/d51_security_cleanup_spec.md` Part 2)

| # | Scenario | Coverage |
|---|----------|----------|
| S1 | `owner` signs in on the web; pages load; sign out (sessions only) | Playwright full suite (every spec signs in with `ses_` sessions); ExUnit `session_revocation_test` |
| S2 | A pre-D34-style token gets 401 and the UI shows the sign-in page | ExUnit `session_revocation_test` ("pre-D34 tokens (D51, task 4058)": correctly signed `"user auth"` and `"synthetic auth"` tokens → 401); Playwright `auth/pre_d34_token` (stale token in `localStorage` → sign-in page, `rockcut_token` cleared) |
| S3 | A paired tablet keeps working (~~"Sign in as me" works~~ retired in D54) | Playwright `devices/*`; ExUnit `auth_plug_device_test`, `device_session_api_test` |
| S4 | Minted persona tokens work locally and on DEV | Playwright `auth.setup.ts` (every run); ExUnit `synthetic_test` |
| S5 | `barMgr` adds a person: the temporary password shows once; they sign in with it and must set their own | ExUnit `user_controller_test` (a typed `password` is ignored, never echoed, generated one signs in; `filter_parameters`), `password_reset_gate_test`; Playwright `auth/helpers.createTempPerson` uses the returned `temp_password` |
| S6 | `/api/health` on DEV shows the deployed SHA; the DEV ribbon shows the same short SHA | ExUnit `health_controller_test`; **manual** on DEV (pre-flight, `RUNNING.md`) |
| G1/G5 | Brewing numbers have ranges (ABV 0–100, SG 0.950–1.200, °F, ppm, …): out of range → 422 naming the range; 40-digit / `1e308` JSON numbers refused; the inputs carry `min`/`max`/`step="any"` | ExUnit `brewing/ranges_test` (every field: both bounds, just outside), `brewing_ranges_controller_test` (raw JSON per resource: in range saves, 40 digits refused; update to 1000 / 1e308 / -5 keeps the old value); Playwright `brewery/brand-ranges` (breweryMgr, `[TEST-TEMP]` brand, ABV 1000: browser refuses, then API 422 shown in the dialog, 5.25 after reload) |

## D54 — Remove "Sign in as me" from shared tablets (`specs/d54_remove_tablet_sign_in_as_me_spec.md`)

Retired with it: D33 S13, G2; D34 S4–S7, S15; D37 S13; D43 S148 (marked above). Playwright `devices/personal_signin`, `devices/personal_signin_revoke` and `devices/tablet_idle` (both its tests were D36-G/I personal-session idle) are deleted; the personal-session cases in `device_header`, `device_signout` (G4 stale tab), `device_session` (S6 now expects no button), `pwa-update/update_prompt` (S176), `ui/theme` (S148) and `taproom/beer-board-device` (S13) go with them. The mocked staff-code lockout messages in `beer-board-device` and `tasks/task-board-tablets` match the new text.

| # | Scenario | Coverage |
|---|---|---|
| S244 | Tablet header: no Sign in as me; device pill, theme, Sign out | Playwright `devices/shared_device_no_personal_login`, `devices/device_header` (both widths), `devices/device_session` (S6) |
| S245 | Paired tablet types `/login`: the refusal, no form; the login form shows the refusal in place of the form when the API refuses | Playwright `devices/shared_device_no_personal_login` |
| S246 | `POST /api/session` with a live `X-Rockcut-Device`: 403 for the right and a wrong password (and an unknown email), no session row | ExUnit `session_revocation_test` (revert-and-rerun recorded); Playwright `devices/shared_device_no_personal_login` (API; persist-verified: Sign out of all other devices revokes 0) |
| S247 | `bartender1` signs in normally without the header (30 days) | ExUnit `session_revocation_test`; Playwright `auth/*` |
| S248 | A revoked, made-up or person token in the header: normal login | ExUnit `session_revocation_test`; Playwright `devices/shared_device_no_personal_login` (revoked `[TEST-TEMP]` tablet) |
| S249 | Release migration revokes tablet sessions only; the tablet returns to its shared screen | ExUnit `migrations/revoke_tablet_personal_sessions_test` (revert-and-rerun recorded; since D55 it runs D55's column drop down first). The start-up shim, its Vitest and its Playwright case were **removed in D55** (§2.8): every tablet has started the D54 app (task 5164) |
| S250 | Staff codes unchanged: Acting as for 5 minutes, Buy-a-Beer | Existing Playwright `tasks/task-board-tablets`, `taproom/beer-board-device`; ExUnit `task_board_device_test`, `beer_board_controller_test` |
| S251 | Tablet revoked: "This tablet was unpaired" straight away (4988), never a sign-in form | Playwright `devices/shared_device_no_personal_login` (a paired tablet revoked by the owner). The stale set-aside-token case went with the shim in D55 |
| S252 | `breweryMgr` Profile → Change password; Sign out of all other devices | ExUnit `session_revocation_test` (S8, S14); Playwright `auth/profile`, `auth/session_revocation` |
| S253 | `POST /api/session` with a live tablet token in `Authorization` only (DEV QA G1): 403 for the right and a wrong password, no session; a revoked, made-up or person token there: normal login | ExUnit `session_revocation_test` (revert-and-rerun recorded) |
| S254 | Blank browser, typed `/login` (or another URL) → Set up as a shared device: ends on the tablet's Home, not the refusal (DEV QA G5) | Playwright `devices/shared_device_no_personal_login` (revert-and-rerun recorded) |
| — | `Sessions.create/3` refuses `:device_token` | ExUnit `sessions_test` |

## D53 Part 1 — Multiple assignees on tasks (`specs/d53_idea_boards_spec.md` §3; `planning/d53_part1_multi_assignees_plan.md`; `prompts/d53_part1_lead_decisions_1.md`)

ExUnit files are under `rockcut_api/test/`: `tasks/assignees_test` (the one writer), `tasks/multi_assignees_test` (the context, series, leaving, History names), controller `task_board_multi_assignee_test` (the API, linked tasks, the tablet, the route matrix, S221), `migrations/create_task_assignees_test` (the backfill), `seeds/synthetic_test`. Vitest `tasks.test`. Playwright `regression/brewery/task-board-multi-assignee.spec.ts` (19 tests; passing locally at stop point 3).

| # | Scenario | Layer |
|---|---|---|
| S216 | brewer1 adds brewer2 and floater: two sets of initials after a reload; History "Assigned Riley Wort, Jordan Float to …" (lead decision 2: full names) | Playwright `task-board-multi-assignee` (S216 ×2); ExUnit `multi_assignees_test`, `task_board_multi_assignee_test`; Vitest `tasks.test` (wording) |
| S217 | My tasks shows a shared task for each person, in either place | Playwright (S217 ×2); ExUnit `multi_assignees_test` (`open_work`); Vitest `tasks.test` (`cardShown`) |
| S218 | owner removes someone from the Brewery: off the open tasks, the other person stays, first recomputed, History "Removed …" | Playwright (S218); ExUnit `multi_assignees_test` (leaving, series, other board, done tasks keep the name) |
| S219 | A weekly series with two people; new occurrences carry both; a "following" edit changes later ones | Playwright (S219); ExUnit `multi_assignees_test` (this, following, exceptions, finished, split, chain, Ends-only, one-off → repeat, top-up) |
| S220 | Linked task: one person, the single picker, a change reaches the step; two through the API → 422 | Playwright (S220); ExUnit `task_board_multi_assignee_test` (one, none, two, schedule → task, leaving, tablet) |
| S221 | Shift-end push: each person on a shared task hears once; it's theirs | ExUnit `task_board_multi_assignee_test` (S221; the scanner's clock is injected). No browser path: **DEV only by hand** |
| S222 | Brewhouse tablet with a staff code adds two people; History names the acting person | Playwright (S222); ExUnit `task_board_multi_assignee_test` |
| — | Lead decision 3: the same people in another order isn't a change (no write, event, scope question or exception); the dialog keeps the order of who stays and adds new ones last | ExUnit `multi_assignees_test` (context, series), `task_board_multi_assignee_test` (API); Playwright (decision 3 ×3); Vitest `tasks.test` (`samePeople`) |
| — | §3.1: `assignee_id` always equals the first; backfill; rows go with the task | ExUnit `assignees_test`, `multi_assignees_test` (`assert_in_step`), `migrations/create_task_assignees_test`, `seeds/synthetic_test` |
| — | §3.3: a lone `assignee_id` from a UI tab on the old version; a refusal names the person | ExUnit `task_board_multi_assignee_test`, `assignees_test`; Playwright (old tab, refusal); Vitest `tasks.test` (`taskSaveError`) |
| — | Old single-assignee History rows read as before | ExUnit `multi_assignees_test` (stored rows); Vitest `tasks.test` (exact wording) |
| — | Up to three initials then "+N"; tooltip names everyone; the title keeps its room and nothing runs off the card; a person who left stays visible until removed; phone back closes the list, then the dialog | Playwright (one test each; the layout check was confirmed failing on the old layout) |
| — | Dashboard Today's tasks shows everyone, chips together, the title keeps its room at phone width | Playwright (at phone width; confirmed failing on the old layout) |
| — | QA gap 1 (lead decisions 3): a rule change keeps people, title and notes on dates that survive; a new date takes the people of the last occurrence before it not changed on its own (lead decisions 4; a finished one counts; none, the series' own); later top-ups go on from the latest; the confirm and History say so | ExUnit `multi_assignees_test` ("QA gaps 1 and 2"), `task_board_multi_assignee_test` (through the API), both confirmed failing with the fix reverted; Playwright (QA gap 1, through the dialog); Vitest `repeat.test`, `tasks.test` |
| — | QA gap 2: an occurrence changed on its own stays marked after a split, so a later "following" leaves it alone | ExUnit, as above, confirmed failing with the fix reverted |
| — | QA gap 3: over 100 distinct ids is one quick 422; five refusals by name and a count below it | ExUnit `task_board_multi_assignee_test` (100, 101, 30,000), confirmed failing with the fix reverted |
| — | QA gap 7: the linked-task refusal names the person under `assignee_ids` | ExUnit `task_board_multi_assignee_test`, confirmed failing with the fix reverted |
| — | QA gap 10: a long name wraps in the phone people list | Playwright (at phone width), confirmed failing with the fix reverted |
| — | Rollback API: the board reads one person when `assignees` is absent | Vitest `tasks.test` (`cardPeople`). Not run against an old API: **GAP** |

## D53 Part 2 — Boards (Idea Boards in code) and the §4.8 follow-ups (`specs/d53_idea_boards_spec.md` §4, §5; `planning/d53_part2_idea_boards_plan.md`)

ExUnit files are under `rockcut_api/test/`: `rockcut_api_web/idea_board_route_matrix_test` (every route × 5 boards × 8 actors), `authz_parity/idea_boards_test`, `authz_device_test`, `rockcut_api_web/device_route_matrix_test`, controller `idea_board_controller_test` (reads), `idea_board_write_test` (writes, the lock matrix), `idea_board_send_test` (§4.7), `idea_boards/watchers_test` (§4.6), `migrations/create_idea_boards_test`, `seeds/synthetic_test` ("Idea Boards"), `tasks/qa_followups_test` (§4.8). Vitest `ideas.test`, `tasks.test`, `repeat.test`. Playwright `regression/ideas/` in the one-worker `idea-boards` project (`idea-boards-smoke.spec.ts`, `boards-scenarios.spec.ts`), and `regression/tasks/task-board-qa-followups.spec.ts` in `brewery-board`.

| # | Scenario | Layer |
|---|---|---|
| S223 | bartender1: nav → Boards opens `/boards/bar`, Ideas / Planned / Doing / Done; switcher Taproom, Company | Playwright smoke (S223); ExUnit route matrix (`/api/idea_boards`), `migrations/create_idea_boards_test` (starter lists) |
| S224 | A list and a card with labels, checklist, due date and bartender2; kept after a reload; nobody watching | Playwright smoke (S224, through the UI) and scenarios (S224); ExUnit `idea_board_write_test` (S224), `watchers_test` (no rows) |
| S225 | One notification naming both changes; none to the person who made them | ExUnit `watchers_test` (S225, clock pinned). Playwright (S225): the Watch toggle and the card's eye. The 10–15 minute timing and push: **DEV by hand** |
| S226 | floater's switcher: Taproom, Brewery, Company (Company last) | Playwright scenarios (S226; boards in department order, as the task boards); ExUnit route matrix |
| S227 | brewer1 → `/boards/bar` goes to `/boards/brewery`; API 403 | Playwright smoke and scenarios (S227); ExUnit route matrix |
| S228 | barMgr locks a list; bartender1 can't add, edit, move or archive (423); barMgr keeps editing | Playwright smoke (S228) and scenarios (S228, crafted PATCH 423); ExUnit `idea_board_write_test` (lock matrix: 12 writes) |
| S229 | A locked card: bartender1 can't edit or drag it; its neighbours still move | Playwright scenarios (S229, mouse drag); ExUnit `idea_board_write_test` |
| S230 | splitRole: no Lock on Brewery, Lock on Taproom | Playwright scenarios (S230); ExUnit `idea_board_write_test`, parity |
| S231 | Company lock: breweryMgr 403; owner locks; then 423 for breweryMgr and brewer1 | Playwright scenarios (S231); ExUnit `idea_board_write_test` |
| S232 | office1 assigns bartender1 on a Company card | Playwright scenarios (S232); ExUnit `idea_board_write_test` |
| S233 | Send: one task with both people, ☐ notes, From link, chip with the day | Playwright smoke (S233, to the task dialog's "From the … board" link and back) and scenarios (S233); ExUnit `idea_board_send_test` |
| S234 | One task per item, then the card moves to Done | Playwright scenarios (S234); ExUnit `idea_board_send_test` |
| S235 | Ticked on the task board → "✓ Done" | Playwright scenarios (S235); ExUnit `idea_board_send_test` |
| S236 | office1's Company card sends to Office; brewer1 "not in Office, left off" | Playwright scenarios (S236); ExUnit `idea_board_send_test` |
| S237 | Archive a list, find it with Archived's search (name, card title or description, ignoring case; "Nothing archived matches"), restore it with its cards; only barMgr deletes for good | Playwright smoke (S237) and scenarios (S237 search, S237 delete); Vitest `ideas.test` (`archivedMatching`); ExUnit `idea_board_write_test` |
| S238 | noDept: only Company, full use; `/boards/bar` → `/boards/company` | Playwright scenarios (S238); ExUnit route matrix |
| S239 | Phone: tabs, a card URL, back closes it, a long press drops a card on another list's tab | Playwright smoke (S239) and scenarios (S239, touch drop on a tab) |
| S240 | barMgr: Taproom History only; bartender1 403; barMgr 403 on Company History | Playwright smoke (S240) and scenarios (S240); ExUnit route matrix |
| S241 | taproomDevice: Taproom and Company, view only; writes 403; Brewery 403 | Playwright smoke (S241) and scenarios (S241); ExUnit route matrices, `authz_device_test` |
| S242 | Two notifications for changes 15 minutes apart; none after Watch off; the Watching filter | ExUnit `watchers_test` (S242); Playwright scenarios (S242: the filter). Real timing: **DEV by hand** |
| S243 | floater removed from Taproom: no more notifications; the watch is gone | ExUnit `watchers_test` (S243), `idea_board_write_test` (S243). Not in Playwright (it changes a shared persona's memberships) |
| S255 | A note on a locked card saves; the rest stays read-only | Playwright scenarios (S255); ExUnit `idea_board_write_test` (S255), `watchers_test` (watchers hear of it) |
| S256 | bartender1 adds a label but can't rename or delete (403); barMgr's delete strips it from a locked card | Playwright scenarios (S256 ×2); ExUnit `idea_board_write_test` |
| S257 | A non-manager can't archive an unlocked list holding a locked card, and is told why | Playwright scenarios (S257); ExUnit `idea_board_write_test` |
| S258 | A past due date sends for Today; no Repeat per item; a locked card has no Send for bartender1, barMgr sends it | Playwright scenarios (S258 ×2); ExUnit `idea_board_send_test` |
| S259 | A deleted sent task → "Removed", title kept | Playwright scenarios (S235 and S259); ExUnit `idea_board_send_test` |
| S260 | Deactivating a `[TEST-TEMP]` person: off cards and watches; notes stay under their name | Playwright scenarios (S260); ExUnit `idea_board_write_test` (S260) |
| S261 | Notes newest first, author and time, "edited"; bartender2 403; barMgr deletes | Playwright scenarios (S261 ×2); ExUnit `idea_board_write_test` |
| — | Archived cards are read-only (lead decisions 2) | ExUnit `idea_board_write_test` |
| — | Seed and reseed: `[SEED]` data on Brewery, Taproom, Company; `[TEST-TEMP]` lists, cards and labels removed on every board | ExUnit `seeds/synthetic_test` ("Idea Boards") |
| §4.8 gap 4 | A following edit's History names everyone it took off later occurrences | ExUnit `qa_followups_test`, Vitest `tasks.test`, Playwright `task-board-qa-followups` (gap 4); all confirmed failing with the fix reverted |
| §4.8 gap 5 | Leaving: one History row per series, with its count | ExUnit `qa_followups_test`, Vitest `tasks.test`; confirmed failing reverted |
| §4.8 gap 6 | Mark not done doesn't put a former member back | ExUnit `qa_followups_test`; confirmed failing reverted |
| §4.8 gap 9 | Deactivation reads "(deactivated)" | ExUnit `qa_followups_test`, Vitest `tasks.test`; confirmed failing reverted |
| §4.8 gap 11 | One person, a repeat and notes: the initials go under the title | Playwright `task-board-qa-followups` (gap 11); confirmed failing reverted |
| §4.8 gap 13 | A rule change from the first occurrence with keep: kept ones join the new series | ExUnit `qa_followups_test` (×2); confirmed failing reverted |
| §4.8 gap 14 | A kept occurrence moved off its day: the confirm says its old day can be made again (`keeps_moved`) | ExUnit `qa_followups_test`, Vitest `repeat.test`; confirmed failing reverted |
| Recheck 2 obs. 1 | Removed occurrences with their own notes: the confirm and History say so | ExUnit `qa_followups_test` (×2), Vitest `repeat.test`, `tasks.test`; confirmed failing reverted |
| Recheck 2 obs. 2 | The Ends "After N times" error reads as a sentence (no `count:`) | Vitest `tasks.test` (`taskSaveError`); confirmed failing reverted |

## D55 — Tablets and tidy-up (`specs/d55_tablets_and_tidy_spec.md`; `planning/d55_tablets_and_tidy_plan.md`; `prompts/d55_lead_decisions_1.md`)

ExUnit files are under `rockcut_api/test/`; Vitest under `rockcut-ui/src/`. Playwright specs written; **not yet run** (stop 2: servers belong to D53). "Revert" = confirmed failing with the fix reverted.

| # | Scenario | Coverage |
|---|---|---|
| T1 | Tablet: a 401 on one route, `/api/me` fine → stays paired and working | Vitest `lib/api.test` (revert), `hooks/useAuth.test` (401 on `/api/me` itself, revert); Playwright `devices/stray_401` (T1) |
| T2 | Person: a 401 on one route, `/api/me` fine → stays signed in | Vitest `lib/api.test`, `hooks/useAuth.test` (revert); Playwright `devices/stray_401` (T2) |
| T3 | A revoked tablet still unpairs on its next request (and at start-up, on the first try) | Vitest `lib/api.test`, `hooks/useAuth.test` (one recheck, no "retrying"); Playwright `devices/stray_401` (T3, temp device), `devices/shared_device_no_personal_login` (S251) |
| T4 | A deactivated person is still signed out (and at start-up, on the first try) | Vitest `lib/api.test`, `hooks/useAuth.test`; Playwright `devices/stray_401` (T4, temp person) |
| — | §2.1: a burst of 401s makes one `/api/me` call; 5xx/network keeps the token; an older token or none, and a failed sign-in, make no check; D42's 403 unchanged | Vitest `lib/api.test` (revert) |
| T5 | Tablet, unknown URL → "Page not found" with Go to Home | Playwright `devices/unknown_url` (T5). No unit test (App can't load under Vitest); revert check waits for the Playwright run |
| T6 | Tablet, real personal page → "Not available on a shared device" | Playwright `devices/unknown_url` (T6), `devices/device_session` (S9) |
| — | A person's unknown URL still goes Home | Playwright `devices/unknown_url` |
| — | A tablet opens Boards (`/boards`, a board, a card), not "Page not found" | Playwright `devices/unknown_url` |
| T7 | Malformed JSON / an oversize body from the UI's origin: readable 400/413 JSON, not "Failed to fetch" and not dev's HTML debug page; a disallowed origin still gets no CORS header | ExUnit `endpoint/parser_cors_test` (revert; a `Plug.Debugger` pipeline stands in for dev's `debug_errors`, lead decisions 5); Playwright `app/parser_errors` (T7, cross-origin `fetch`) |
| T8 | Malformed `memberships` (map, string, `[null]`, `["x"]`, form-encoded) → 422 on `memberships`, nothing saved; `PUT …/memberships` the same (and `null` there) | ExUnit `controllers/user_memberships_malformed_test` (owner and manager, revert); Playwright `app/parser_errors` (T8) |
| T9 | Grain bill ingredient with Sort Order empty → saved at the end; null on update → end; left out of an update → stays | ExUnit `controllers/recipe_ingredient_sort_order_test` (revert); Playwright `brewery/recipe_sort_order` (T9, persist-verified) |
| — | `parseApiError` copes with any body (500, HTML, empty, odd shapes) | Vitest `lib/parseApiError.test` (revert) |
| T10 | Missing ingredient category (new and old URL) → "Category not found" + link back | Playwright `brewery/recipe_sort_order` (T10). No unit test; revert check waits for the Playwright run |
| T11 | Tab title, manifest name/short_name/description, Apple title say Rock Cut; the manifest an installed app reads after the update | Playwright `pwa-update/app_name` (`PWA_UPDATE=1`). Installed Android label: **manual** on the Pixel |
| T12 | Field definition with Sort Order empty → saved at the end (§2.10) | ExUnit `controllers/field_definition_sort_order_test` (the 500 confirmed first: NOT NULL); Playwright `brewery/recipe_sort_order` (T12, persist-verified) |
| T13 | An out-of-range id (`99999999999999999999`) in any route's URL → 404, never 500 (§2.11) | ExUnit `plugs/out_of_range_ids_sweep_test`: every route with an `id`/`*_id` param, from the router (178 at D55), as the owner (404) and as `taproomDevice` (404 where it can reach, 14; else DeviceGate's 403). Revert: `PathIds` off → the sweep fails with the driver's 500 (`Exqlite.Error`) |
| T14 | A write naming a parent that doesn't exist (`12345`, `0`, `-1`) → 422 "does not exist" on that field, never 500; nothing saved (§2.12) | ExUnit `missing_parent_sweep_test`: built from the schemas (every `belongs_to` a `*changeset*` casts: 45 fields in 34 changesets at D55), so a new one without `RockcutApi.Changeset.validate_parents/2` fails; `controllers/missing_parent_test`: 14 create routes through the API (brewing, positions, shift templates, shifts, devices, time off, schedule events, availability), persist-verified; a route that looks the parent up first keeps its answer (shift position: 403). Revert (helper off, in a scratch copy): the sweep lists all 45, the API test raises `Ecto.ConstraintError` |
| — | §2.11: an out-of-range id in the body or query (`*_id`, `*_ids`, `ids`, any depth) → 422 on that key (a nested one on its top-level key, e.g. `memberships`), nothing saved: shifts, time off, schedule events, devices, recipes, production batches/CIPs/steps, users; `before_id` keeps D38's rule | ExUnit `plugs/param_ids_test` (revert: `ParamIds` off → the driver's 500) |
| — | §2.11: memberships `department` past the range → 422 "unknown department" (POST and PUT) | ExUnit `controllers/user_memberships_malformed_test` (revert) |
| — | Gap 10: task-board History `task_id` / Boards History `card_id` that isn't a usable id (`1e20`, `abc`, `-1`, `0`, past the range) → 422 on that param; absent or empty → the whole History | ExUnit `controllers/history_filter_test` (revert); D53's `idea_board_fix_cycle_1_test` updated to expect 422 (lead decisions 3) |
| — | `Ids.page`: digits past the range or the cap → the last page (empty); junk → page 1 | ExUnit `ids_test` (revert), `history_filter_test` (both Histories: `page=99999999999999999999` → `data: []`) |
| — | Messages `before` that isn't a usable id → 422 (was a 500) | ExUnit `controllers/history_filter_test` (revert) |
| — | DEV QA gap 8/9 (lead decisions 6): ingredient category Sort Order null/""/left out on create → the end; null/"" on update → the end; left out → stays (was a 500 on null). `""` on grain bill and category fields → the end (saved 0) | ExUnit `controllers/ingredient_category_sort_order_test`, `field_definition_sort_order_test`, `recipe_ingredient_sort_order_test` (revert); Playwright `brewery/recipe_sort_order` (gap 8: Add Category empty, clearing on Edit; persist-verified) |
| — | Gap 11: a parent id of the wrong type (`"abc"`, `1.5`, `true`, `[]`, `{}`) → 422 "is invalid" on that field, never 500 and never ignored (shift `position_id`, time off/availability `user_id` were 500 or created for the caller) | ExUnit `wrong_type_ids_sweep_test`: every signed-in write route from the router × each shape, owner and `taproomDevice`; every schema `belongs_to` key × each shape; QA's cases with nothing saved (revert: old `ParamIds` → fails); `missing_parent_sweep_test` (every writable `belongs_to` changeset: an error, no raise) |
| — | Gap 6/7: `memberships` naming a department twice → 422 on `memberships` (create and update, nothing saved); `memberships: null` on create → 422 "must be a list" (left out = no roles) | ExUnit `controllers/user_memberships_malformed_test` (revert) |
| — | Gap 13: `POST /api/notifications/<missing or someone else's>/read` → 404 | ExUnit `controllers/notification_controller_test` (revert) |
| — | Gap 2: mid-session, a 401 whose `/api/me` recheck is offline/5xx/timeout → "Can’t reach the server, retrying…", rechecks every 10 s, `/api/me` 200 → banner gone and the view's queries reload (no navigation); still paired; a 401 still unpairs | Vitest `lib/api.test` (gap 2, revert); Playwright `devices/stray_401` (gap 2, tablet, route-mocked) |
| — | Gap 10: a brand, recipe, ingredient or batch URL that names nothing → "<thing> not found" + link back (was a spinner / blank) | Vitest `lib/notFound.test` (no 404 retry); Playwright `brewery/recipe_sort_order` (gap 10) |
| — | Gap 4: tablet, unknown channel URL → "Page not found"; a real channel it can't open → "Not available on a shared device" | Vitest `lib/channels.test`; Playwright `devices/unknown_url` (gap 4) |
| — | §2.7: `mix compile --warnings-as-errors` clean | The gate |
| — | §2.8: the two unread columns dropped; down brings them back; up again; rows and sign-ins kept | ExUnit `migrations/drop_unread_session_columns_test`; up/down/up on the dev DB by hand (stop 2 status) |

## D50 — The brewhouse device on the production schedule (`specs/d50_brewhouse_device_spec.md`; `planning/d50_brewhouse_device_plan.md`; `prompts/d50_lead_decisions_1.md`, `_2.md`)

ExUnit files are under `rockcut_api/test/`; Vitest under `rockcut-ui/src/`. Playwright specs: `regression/production/d50-*.spec.ts` (project `production`; the device spec at 1366×768 mouse, the touch spec at 1280×800 `hasTouch`), `tasks/task-board-linked` (project `brewery-board`), `devices/brewhouse_show_planned` (`chromium`). Staff codes belong to `[TEST-TEMP]` Brewery people (and one Taproom person), never the personas. "Revert" = confirmed failing with the fix reverted.

| # | Scenario | Coverage |
|---|---|---|
| P104 | breweryDevice: Brewery → Production; the Gantt reads; Check off asks for a staff code first (cancel changes nothing) | Playwright `d50-brewhouse-device` (P104); ExUnit `production_device_test` (P104), `device_route_matrix_test` (every read 2xx with no email) |
| P105 | A drag with brewer A's code: the move prompt, recorded as A on the device, "Acting as A" on the Gantt; the next write inside the window asks nothing | Playwright `d50-brewhouse-device` (mouse), `d50-brewhouse-touch` (long-press drag); ExUnit `production_device_test` (`recorded_as`, the Undo record's person and device) |
| P106 | Tanks, Templates (and the editor), Phases & steps read-only on the device ("Set up on a personal account"); the API refuses every setup change | Playwright `d50-brewhouse-device` (P106), `production/access` (P19/P106); ExUnit `device_route_matrix_test` (all 28 setup writes 403 "Not available on a shared device", with a code or without) |
| P107 | taproomDevice: a typed `/brewery/production…` is "Not available on a shared device", no Production in its nav; every production route 403 | Playwright `d50-brewhouse-device` (P107); ExUnit `device_route_matrix_test` (Taproom device × every production route, code or not), `authz_device_test` |
| D1 | Plan batch from a template with a code: P-number, linked tasks on the Brewery board, recorded as the person | Playwright `d50-brewhouse-device` (D1, through the dialog; needs `GET /api/brands` on the device, lead decisions 2.1); ExUnit `production_device_test` (D1) |
| D2 | Mark OK on a flag with a code: signed off by that person, "· on Brewhouse tablet" | Playwright `d50-brewhouse-device` (D2); ExUnit `production_device_test` (D2: `flag_signoffs.device_id`, the schedule's `device_name`) |
| D3 | A Taproom member's code: "That staff code isn't right", the dialog stays, nothing changes | Playwright `d50-brewhouse-device` (D3); ExUnit `production_device_test` (four kinds of write), `task_board_linked_test` (on a linked task) |
| D4 | Check off a linked brew day on the Brewery board with a code: the batch-number prompt; done on the Gantt by that person, on the device | Playwright `task-board-linked` (D4); ExUnit `task_board_linked_test` (D4) |
| D5 | B's code on A's Undo: "Only A can undo this."; the Undo stays and A's code undoes it; A on their own login can too | Playwright `d50-brewhouse-device` (D5); ExUnit `production_device_test` (D5), `undo_cips_test`, `production_schedule_controller_test` (`undo_not_yours` for people; expired first, lead decisions 1) |
| D6 | Multi-select three steps and drag: one block, the prompt, as the acting person — touch at 1280×800, mouse at 1366×768 | Playwright `d50-brewhouse-touch` (long-press, taps, touch drag), `d50-brewhouse-device` (Ctrl-click, mouse drag) |
| D7 | Batch changes with a code | Playwright `d50-brewhouse-device` (**Add step only**); ExUnit `production_device_test` (add step, transfer, split, Undo split) |
| D8 | Five wrong codes lock the device; the board is locked too (one counter) | ExUnit `production_device_test` (four on the Gantt + one on the board; a CIP check-off counts a wrong code once); Playwright `d50-brewhouse-device` (the lock message in the dialog, stubbed 429) |
| D9 | Owner: Shared devices → Show planned batches off for a Brewery device (no switch on a Taproom one); stays off; the tablet's `/api/me` follows; no person's setting changes | Playwright `devices/brewhouse_show_planned`; ExUnit `production_device_test` (decision 5: owner only, null 422) |
| L1 | Template editor: pick "Leads to: FDH" on PDH, Save → linked after a reload; Links above Notes; a refused Save links nothing | Playwright `d50-links` (L1, **revert**); Vitest `lib/links.test` (`pickedLinks`, `linkChoices`) |
| L2 | Step dialog: add "Comes after" with Save, Remove another; the move prompt follows the new links; Undo puts each back | Playwright `d50-links` (L2); ExUnit `production_device_test` (L2, the move preview's `following`) |
| L3 | A loop, a later-day "comes after", another batch, a duplicate: not offered; the API refuses them | Playwright `d50-links` (L3, pickers); ExUnit `production_device_test` (`link_cycle`, `link_order`, `link_other_batch`, `link_exists`, `link_pick`, 404); Vitest `lib/links.test` |
| L4 | L2 on the device with a code, recorded as the person | Playwright `d50-brewhouse-device` (L4); ExUnit `production_device_test` (L4) |
| — | A split's parts link within their tree, not to another batch | ExUnit `production_device_test`; Vitest `lib/links.test` (`splitTree`) |
| — | Linked tasks on the device: checkbox, drag, every menu action, Open in schedule; every write needs a code (422 without), as the person; a same-day reorder logs the device | Playwright `task-board-linked` (D50 describe); ExUnit `task_board_linked_test`, `task_board_multi_assignee_test`, `device_route_matrix_test` |
| — | Out-of-service periods and CIPs on the device with a code | ExUnit `production_device_test`; UI through the same `useActing` path (`OutageDialog`) |
| — | Authz: a Brewery-home device `:read`/`:write` `:production`, never `:setup`; any other device nothing | ExUnit `authz_device_test`, `authz_test` |
| — | "Done … by Jake · on Brewhouse tablet" in the step status | Vitest `lib/links.test` (`stepStatus`); ExUnit `production_device_test` (`done_on_device`) |
| — | A person's Gantt: no code dialog, no "Acting as" | Playwright `d50-brewhouse-device` ("a person") |
| — | Migration `add_production_device_ids`: up, down, up | By hand on the test DB (stop 1 status) |
| DEV QA gap 1 | A real person's code from another department: 422 `staff_code_not_allowed` "That staff code can't do this here", not counted toward the lock (a locked device still answers 429 first); production, the task boards and Buy-a-Beer; the dialog stays open with the field cleared | ExUnit `production_device_test` (D3, five not-allowed on the Gantt and board don't lock, five wrong do; revert), `task_board_device_test` (S45, the Taproom tablet; revert), `beer_board_controller_test` (S12, a Brewery person's code; revert), `task_board_linked_test` (revert); Vitest `lib/acting.test`, `hooks/useActing.test` (revert); Playwright `d50-fix1` (five tries, no lock), `d50-brewhouse-device` (D3), `task-board-tablets` (S45) |
| DEV QA gap 4 | Removing a tank's condition mark asks first (Cancel keeps it, Remove deletes it); on the device the staff code comes after the confirm | Playwright `d50-fix1` (person, revert; device), `d48-split-select` (P117 through the confirm) |

## D59 — Owners department (`specs/d59_owners_department_spec.md` §5; `planning/d59_owners_department_plan.md`; `prompts/d59_lead_decisions_1.md`, `_2.md`, `_3.md`)

ExUnit files are under `rockcut_api/test/`; Vitest under `rockcut-ui/src/`. Playwright specs: `regression/owners/owner.spec.ts`, `owners-asst.spec.ts`, `negatives.spec.ts` (project `owners`, one worker: O2 puts `office1` in Owners for a while, and the Owners boards are shared by the three files). Everything a spec makes is `[TEST-TEMP]`, deleted by id; O2 puts `office1` back to Office employee in `afterAll`; O10 turns the `message_posted` bell on for the four people it checks and restores their preferences after. `regression/tasks/task-board-departments` S104 now expects Owners in the owner's switcher.

| # | Scenario | Coverage |
|---|---|---|
| O1 | owner: Tasks → switcher → Owners; a task for owner2 and ownersAsst, both shown; no schedule header | Playwright `owner` (O1: the dialog offers owner, owner2 and ownersAsst; the POST's assignees; initials after a reload; no `day-header-*`, API headers all `null`); ExUnit `owners_privacy_test` (no header; another board keeps its own), `task_boards_test` (no shift query), `owners_pickers_test` (owners on the Owners board, assignable) |
| — | Decision 8: owners offered on the Owners boards only | Playwright `owner` (Taproom task dialog: bartender2 offered, owner2 not); ExUnit `owners_pickers_test` (task board and Idea Board `/people`: Owners lists every active owner, Brewery none); Vitest `lib/tasks.test` (`boardMembers`) |
| O2 | owner: Users & Roles → office1 → Owners as member (no Manager option); office1 then sees Owners in Tasks, Boards, Messages; removed again | Playwright `owner` (O2: options `— None —`/`Member`, the PUT body, office1's switchers, channel list and composer, removal through the dialog; restored in `afterAll`); ExUnit `owners_membership_test` (add and remove, audited); Vitest `lib/userRoles.test` |
| O3 | ownersAsst: Tasks → Owners; tick, move to tomorrow; no History or Edit Daily items | Playwright `owners-asst` (O3: check box, Change day…, after a reload and in the API; no manager items in the gear; History 403, Daily item create 403, owner's History 200); ExUnit `owners_privacy_test` (ownersAsst reads/writes; History, Daily items and All departments refused) |
| O4 | ownersAsst: Boards → Owners; adds a card; an owner-locked card is refused | Playwright `owners-asst` (O4: card added through the list, kept after a reload; "Only an owner can change it. Notes stay open."; PATCH 423 "Locked by an owner"; unlock and History 403); ExUnit `owners_pickers_test` (lock wording by the flag), `owners_privacy_test` (can't manage), `idea_board_route_matrix_test`; Vitest `lib/ideas.test` (`lockHolder`) |
| O5 | dualMgr: Owners in no list; typed `/tasks/owners` refused | Playwright `negatives` (O5: task and Idea Board switchers, sidebar channels, `/tasks/owners` → `/tasks/bar`, `/boards/owners` → another board, `/messages/dept:owners` "Channel not found"; board, Idea Board and channel API 403, `/api/channels` and `/api/me` without Owners); ExUnit `owners_privacy_test` (every list, read and write) |
| O6 | dualMgr: edits ownersAsst's Office details; Owners chip read-only; can't remove it. **D58 lead decisions 1:** no chip, and only the Office role (nobody manages Owners) | Playwright `negatives` (O6 on ownersAsst: no Owners select or text, Name disabled; O6 on a `[TEST-TEMP]` Office + Owners person: Office → Manager saves, Owners stays); ExUnit `owners_membership_test` (O6 both ways); Vitest `lib/userRoles.test` (`membershipsPayload`) |
| O7 | dualMgr: API memberships adding self to Owners → 403, nothing changed | Playwright `negatives` (O7, alone and with an Office change in the same request); ExUnit `owners_membership_test` (self, a request that also changes a managed department applies nothing, user create in Owners) |
| O8 | owner: API memberships with Owners as manager → 422 "Owners has no managers" | Playwright `owner` (O8, on a `[TEST-TEMP]` person; unchanged after); ExUnit `owners_membership_test` (update and create, the department's name in the message, `Membership.changeset`) |
| O9 | owner: Owners absent from the Scheduler, View Schedule, shift/event/positions dialogs, Calendar sync; API → 422 | Playwright `owner` (O9 UI: both Department filters, the grid, Add shift → Position, Add event → Department, Manage positions, Calendar sync; O9 API: position and event 422, no Owners feed, rotate 404); ExUnit `owners_not_scheduled_test` (positions, shifts, events, series, this/following), `calendar_feed_controller_test` (feed 404) |
| — | Copy previous week, templates, series extend/split into Owners | ExUnit `owners_not_scheduled_test` (they POST shifts/events through the same changesets; templates need a position, and none can be in Owners: lead decisions 1, item 4) |
| O10 | ownersAsst posts in Owners; owner/owner2 told (in-app/push per prefs); office1 not | Playwright `owners-asst` (O10: post through the composer; owner and owner2 get one `message_posted` record each, office1 and dualMgr none, office1's read 403), `negatives` (office1: no Owners channel, typed URL "Channel not found"); ExUnit `owners_privacy_test` (owners told, non-members not; another department's post doesn't tell a non-member owner), `messaging_test`. **Push itself: manual-only** (same dispatcher as every channel) |
| O11 | owner: Shared devices home picker leaves out Owners; API → 422 | Playwright `owner` (O11: picker, create 422, update 422 on `home_department_id`); ExUnit `device_controller_test` |
| O12 | taproomDevice: typed `/tasks/owners`, `/boards/owners` | Playwright `negatives` (O12: both land on the Taproom boards, `/messages/dept:owners` "Not available on a shared device", API 403 like the Brewery board); ExUnit `owners_privacy_test` (device), `device_route_matrix_test` |
| O13 | owner: All departments shows Owners' tasks with the others | Playwright `owner` (O13: an Owners task in the Owners section, Owners the last section); ExUnit `owners_privacy_test` |
| — | §4.4 Owners last: task boards, Idea Boards (before Company), Messages, Users & Roles | Playwright `owner` (O1 switcher, the §4.4 test: Idea Board switcher, sidebar channels, ownersAsst's roles column), `regression/tasks/task-board-departments` S104; ExUnit `accounts_test` (`sort_departments/2`, `list_departments/0`), `messaging_test`, `task_boards_controller_test`, `owners_privacy_test`; Vitest `lib/userRoles.test` (`sortMemberships`) |
| — | No Owners heading in the left nav | Manual-only (Stage 3 browser check; `DEPT_META` has no `owners`, commented in `App.tsx`) |
| — | Migration: up, down (refuses once Owners is used), up | ExUnit `migrations/add_owners_department_test` |
| — | Synthetic setup: ownersAsst, `[SEED]` Owners task and card, idempotent | ExUnit `seeds/synthetic_test` |
| — | Decision 9 (DEV gap 5): non-members (people and devices) get no Owners in `/api/departments` or in anyone's `/api/roster` departments; ownersAsst and owner do; a manager's Users & Roles has no Owners membership (D58 lead decisions 1 removed the chip) | ExUnit `owners_privacy_test` ("who knows Owners exists": office1, dualMgr, taproomDevice, ownersAsst, owner; dualMgr's `/api/users` has no Owners membership); Playwright `negatives` (O5, O10/O5, O12: both lists; O6) |
| — | DEV gap 6: refusals don't name Owners ("That department isn't on the schedule"; 403 "You can't assign roles in that department") | ExUnit `owners_not_scheduled_test`, `owners_membership_test`, `owners_privacy_test` (breweryMgr position); Playwright `owner` (O9 API), `negatives` (O7 body) |
| — | DEV gap 2: no Hide shifts on the Owners board; Brewery keeps it | Playwright `owner` (Gap 2); ExUnit `task_boards_controller_test` (`/api/me` task_boards carry `scheduling`) |
| — | DEV gap 3: Users & Roles grid reads "Owners: member" | Playwright `owner` (§4.4 roles column); Vitest `lib/userRoles.test` (`membershipLabel`) |
| — | DEV gap 7: assignee refusal "must be an Owners member or an owner"; "an Office member", "a Brewery member" | ExUnit `owners_pickers_test` (task board and Idea Board card) |

## D58 — Board settings on the server, managers and everyone, backlog sweep (`specs/d58_board_settings_and_managers_spec.md` §5; `planning/d58_board_settings_and_managers_plan.md`)

ExUnit files are under `rockcut_api/test/`; Vitest under `rockcut-ui/src/`. Playwright specs: `regression/d58/settings.spec.ts` (S1–S6), `managers.spec.ts` (S7–S14), `sweep.spec.ts` (S15–S17, S19–S21), `follow-ups.spec.ts` (S22, S24–S27), in project `d58` (one worker, after `brewery-board`: both change the same personas' board settings and the Brewery board). S18 is in `regression/taproom/staff-codes.spec.ts`, S23 in `regression/taproom/beer-board-staff.spec.ts` (S17), S28 in `regression/ideas/list-drag.spec.ts` (project `idea-boards`).

Board settings are per account on the server now, so they would leak between specs and runs. The `setup` project starts each run with none: the token mint (`Synthetic.mint_tokens/0`, local and DEV) clears every synthetic account's `board_settings`, as `Synthetic.setup/0` does; `auth.setup.ts` puts back any left on pre-minted tokens (`E2E_TOKENS_JSON`) through the API. `regression/boardSettings.ts` resets a persona's boards to the defaults before and after each test in every spec that changes them (the board specs in `brewery-board` and `d58`); the API has no "forget", so a spec about the carry-over (S2, D42 S135, D41 S113) uses a `[TEST-TEMP]` person whose board has nothing saved yet. The old specs that set the D41/D42/D45 local keys to get a view (`task-board-phone`, `task-board-multi-assignee` at phone width, `task-board-departments` S119) now save it on the server; S135, S113 and D45 S188 check the server's settings.

Everything the specs make is `[TEST-TEMP]` and removed by id (people deactivated by id; `setup` deletes them later). S7's add, S8's refusal, S9–S11 and S24 are on `[TEST-TEMP]` people; the seeded personas (bartender1, floater, ownersAsst, noDept, inactive) are only looked at.

| # | Scenario | Coverage |
|---|---|---|
| S1 | brewer1: 1 week, Hide completed, Monday, My tasks; the board in another browser | Playwright `settings` (each change's PUT, the server's map, a second context shows the four and Mon–Sun); ExUnit `board_settings_test` (S1, merge, `/api/me`); Vitest `lib/tasks.test` (defaults, `boardSettings`) |
| S2 | brewer1: a browser with D45 local settings, first load | Playwright `settings` (on a `[TEST-TEMP]` Brewery person: one PUT with the three values, per-board keys cleared, `rockcut.tasks.board` kept; a stale local value later isn't sent), `task-board-follow-ups` S135 (D41 shared keys), `task-board-departments` S113 (pre-D41 keys); Vitest `lib/tasks.test` (carry-over: local + no server → one save then cleared; lead decisions 1, DEV QA gap 1: an empty, partial or full server entry → only the missing keys saved, never the server's, then cleared; a failed save → keys kept); Playwright `settings` (a partial server entry: one PUT with the missing key only) |
| S3 | taproomDevice: View and Hide shifts kept; bartender1's unchanged | Playwright `settings` (S3, no staff code asked, after a reload and on the server), `brewery/task-board-hide-shifts` S188; ExUnit `board_settings_test` (S3) |
| S4 | taproomDevice: API, the Brewery board → 403 | Playwright `settings` (Brewery and All 403, breweryDevice on the Taproom's 403, unknown board 404, bad value 422, lead decisions 1 / DEV QA gap 3: `view: "mine"` 422, home board 200); ExUnit `board_settings_test` (S4, All and Owners, a staff code in the body, the brewhouse device, My tasks 422 for a device) |
| S5 | owner: All departments Unassigned + 1 week; Brewery's own unchanged | Playwright `settings` (S5; My tasks on All → 422); ExUnit `board_settings_test` (S5, "My tasks isn't a view on All departments") |
| S6 | breweryMgr: a 40-day URL → 31 days, the notice, URL corrected | Playwright `settings` (Brewery: the 31 days from `from`, `to` replaced, history not pushed, the notice goes on Next; lead decisions 1, DEV QA gaps 4, 5: To before From, garbage, Feb 30 and Nov 31 → the default two weeks, "That date range wasn't valid…" and no range in the URL; owner on All departments); Vitest `lib/tasks.test` (`boardRange`: clamp, invalid ranges incl. calendar-invalid dates, `fix`; `isDateKey`) |
| — | "Not saved" toast when a setting's save fails | Playwright `settings` (the PUT answered 500: the toast, 1 week kept on the page, the server unchanged) |
| S7 | breweryMgr: everyone listed; bartender1 read-only with Add department (Brewery); adds it | Playwright `managers` (the list without devices, bartender1's flags, read-only note, disabled Name, no Reset password or staff code, "View only" chip, Add department offers Brewery only; the add on a `[TEST-TEMP]` Taproom employee keeps Taproom); ExUnit `managers_everyone_test` (S7 on bartender1 itself, an empty PUT removes nothing, addable only managed departments) |
| S8 | breweryMgr → floater (Taproom + Brewery): Deactivate | Playwright `managers` (floater's dialog read-only but for the Brewery role, switch greyed with the tooltip; on a `[TEST-TEMP]` stand-in: deactivate, rename and reset 403, the Brewery role changes in the dialog); ExUnit `managers_everyone_test` (S8 on floater) |
| S9 | dualMgr → `[TEST-TEMP]` Taproom + Office: deactivate, reactivate | Playwright `managers` (through the dialog, both ways); ExUnit `managers_everyone_test` (S9; barMgr refused on the same person) |
| S10 | barMgr → noDept: deactivate, reactivate | Playwright `managers` (on a `[TEST-TEMP]` person with no department; noDept's own flags read); ExUnit `managers_everyone_test` (S10 on noDept, owners with no department, employees, last-owner guard) |
| S11 | dualMgr → Office + Owners: only the Office role; no Owners; details and Deactivate refused (lead decisions 1) | Playwright `managers` (on a `[TEST-TEMP]` Office + Owners person: no Owners in the dialog, Name disabled, no Reset password, Office → Manager saves, Owners kept, rename 403, PATCH active 403), owner's own pass on the same shape, `owners/negatives` O6; ExUnit `managers_everyone_test` (S11 on ownersAsst), `owners_privacy_test` |
| S12 | breweryMgr → ownersAsst: Office only, no Owners anywhere | Playwright `managers` (the `/api/users` row, the dialog, and every API response on the page: no `owners` key, `owners_only: true` or "Owners"); ExUnit `managers_everyone_test` (S12, after Add department), `owners_privacy_test`, `accounts` `user_access/2` |
| S13 | breweryMgr API on bartender1: name / reset password / staff code → 403 | Playwright `managers` (bartender1's staff code read 403; name, schedulable, reset password, staff code set/remove/read and a role on a `[TEST-TEMP]` Taproom employee, all 403, nothing changed); ExUnit `managers_everyone_test` (S13 on bartender1 itself, barMgr still can) |
| — | Lead decisions 1 (DEV QA gaps 12, 13): Add department on an owner or an Owners member doesn't open their account | Playwright `managers` (on a `[TEST-TEMP]` owner and a `[TEST-TEMP]` Office + Owners person: Add department, the reply has no Owners, the dialog stays read-only with no Reset password or staff code, reset / rename / staff code 403); ExUnit `managers_everyone_test` (both paths, and a fully managed person still works), `authz_parity/people_test` (#35 flips), `authz_test` |
| — | Lead decisions 1 (DEV QA gaps 7, 6): no Owners membership for managers on any row; neutral Active tooltip | Playwright `managers` (gaps 12, 13 reply; S12; the tooltip "You can't change Active for this person."), `owners/negatives` O6; ExUnit `owners_privacy_test` (gap 7: Add department reply and row), `managers_everyone_test` (`user_access/2`) |
| S14 | breweryMgr: Office positions 403; Brewery's work | Playwright `managers` (create/rename/move/delete an Office `[TEST-TEMP]` position 403; a Brewery one created, renamed, moved-to-Office 403, deleted; Manage positions shows Office "view only" with no buttons, the Department pick-list Brewery only); ExUnit `managers_everyone_test` (S14, shift and schedule templates), `authz_parity/schedule_setup_test` (D58 flips); Vitest `lib/positions.test` |
| S15 | brewer1: move one ("Just this one"), then change the rule | Playwright `sweep` (the confirm's note, keep: no card on the old day, the moved one on its new day, the new pattern's other days); ExUnit `tasks/qa_followups_test` (5202, from the first date and later in the series, top-up); Vitest `lib/repeat.test` (`ruleChangeNote`) |
| S16 | breweryMgr: split a weekly event; "following" from before the split | Playwright `sweep` (the split, no internal end shown, the Scheduler's "this and all following" rename reaches the Thursdays, delete following takes them); ExUnit `schedule_event_series_split_test` (G1 edit and delete, R1 both, the chain: Extend, delete the later part, count; lead decisions 1, DEV QA gap 8: an earlier part's dialog shows the chain's current rule) |
| S17 | barMgr: a shift for inactive → 422 "is not active" | Playwright `sweep` (create and reassign); ExUnit `scheduling_test` (create, edit, drag; existing shifts untouched), `shift_controller_test` |
| — | Lead decisions 1 (DEV QA gap 9): deactivating opens the person's future shifts | Playwright `sweep` (barMgr on a `[TEST-TEMP]` person: "2 future shifts will become open shifts. Deactivate?", Cancel sends nothing; Deactivate: the draft stays a draft, the published one is open, a past one keeps them); ExUnit `accounts/deactivate_shifts_test` (manager and owner, the open-shift notification, one change-log entry with the count, none when there are none, reactivating gives nothing back, a refused deactivate changes nothing, `future_shifts` count 403/404); Vitest `lib/activity.test` |
| S18 | Staff code Remove, then Cancel; Remove, then Save | Playwright `regression/taproom/staff-codes` (as barMgr, the Taproom manager; owner takes the same dialog path); Vitest `lib/staffCode.test` |
| S19 | bartender1, taproomDevice: `/boards/bar/cards/99999999` | Playwright `sweep` (bartender1, brewer1 and taproomDevice; a missing and a bad id; the notice, the URL, no card dialog); Vitest `lib/ideas.test` |
| S20 | brewer1: `/api/me` delayed at start-up | Playwright `sweep` (loading at once, "Still connecting…" at 4 s, not before, Retry loads); Vitest `lib/startup.test` (fake timers) |
| S21 | taproomDevice header at 320 / 360 / 384 px | Playwright `sweep` (one line, icon Sign out with its label, the pill before it, the logo's gap, no horizontal scroll, the board title on one line; unchanged at 412 px) |
| S22 | barMgr: import with a blank, a long and a repeated extra header | Playwright `follow-ups` (preview only: "(blank)", listed once, wraps inside the dialog); ExUnit `beer_board_csv_test` |
| S23 | bartender1: Redeem an entry another session just removed | Playwright `regression/taproom/beer-board-staff` S17 (the dialog closes, the board says why and refreshes) |
| S24 | owner → `[TEST-TEMP]` Taproom person: Taproom → "— None —" | Playwright `follow-ups` (the select shows it, "The staff code is cleared when you press Save.", Cancel leaves the role and code) |
| S25 | owner: the change log after set / reveal / remove | Playwright `follow-ups` (one row each, no raw `staff_code.*`); Vitest `lib/activity.test` |
| S26 | barMgr: History "Sam Pour", then "Shared Device"; Export CSV | Playwright `follow-ups` (a `[TEST-TEMP]` entry by bartender1 found by name, every row names Sam; Shared Device rows all from tablets; each export sends the same `q` and matches); ExUnit `beer_board_admin_controller_test`; Vitest `lib/beerBoard.test` |
| S27 | brewer1: Enable push in a private window | Playwright `follow-ups` (a refusing `pushManager.subscribe` stood in, since the dev server has no service worker: the message, the button still enabled, no page error, nothing posted); Vitest `lib/push.test`. **A real private window: manual-only** (Stage 3b browser check) |
| — | Lead decisions 1 (DEV QA gap 10): `PUT /api/notification_preferences` checks the shape | ExUnit `notification_controller_test` (null, non-map, null or non-boolean value, unknown channel or event → 422 and nothing stored; every listed event and channel, and `{}`, saved); the dialog sends only the events and channels it lists (old stored ones, e.g. `shift_published`, are dropped on the next save); Playwright `task-board-dashboard` S35 and `owners/owners-asst` re-run green |
| S28 | bartender1: drag a Taproom list right; reload | Playwright `regression/ideas/list-drag` (order kept, History, a locked list), project `idea-boards`; the task-board and Idea Board drag specs re-run green |
| — | Synthetic setup and the token mint clear board settings | ExUnit `seeds/synthetic_test` |

## D56 — Production timing: pre-brew steps, test results, small items (`specs/d56_production_timing_spec.md` §5; `planning/d56_production_timing_plan.md`)

ExUnit files are under `rockcut_api/test/`; Vitest under `rockcut-ui/src/`. Playwright specs: `regression/production/pre-brew.spec.ts` (S1–S6), `test-results.spec.ts` (S7–S15), `d56-gantt.spec.ts` (S16, S20), `d56-template-save.spec.ts` (S18), all in project `production`; `regression/tasks/task-board-d56.spec.ts` (S17, S19) in `brewery-board`; S21 is in `regression/ideas/boards-scenarios.spec.ts` (project `idea-boards`). Every spec's templates, step types, tanks, brands and batches are `[TEST-TEMP]` and removed by id (`d56.ts` `Setup`, `schedule.ts` `Made`); results and retests are un-checked, latest retest first, before a batch goes. Persist-verified: each test reloads (or reads the API) before its last assertions.

The Gantt's expanded tanks, "Label by" and the Tanks setting's "Your selection" mix are on the account now (decisions 18, 19, `board_settings.production`), so the specs that change them put brewer1's back to none (`d56.ts` `resetGanttView`: `d48-toolbar` before and after each test, `d56-gantt` too, `gantt` and `steps` after); the specs that expand tanks with the Tanks setting wait for its save (`settingsMenu.ts` `boardSettingsSaved`, `gantt-expand`).

| # | Scenario | Coverage |
|---|---|---|
| S1 | breweryMgr: Templates, "Prep grain" at day −1; a Transfer at −1 | Playwright `pre-brew` (the pre-brew note, the Transfer offered greyed out with "A Transfer can't be before brew day.", saved first at −1 in the first tank with no phase, the preview's dot left of brew day after a reload; the API's 422); ExUnit `production/pre_brew_test` (day −30…−1, plain only, −31), `production_controller_test` |
| S2 | brewer1: Plan batch from it on FV3 | Playwright `pre-brew` (planned in the dialog, the pre-brew dot on the day the batch before it ends, left of brew day after a reload, no `tank_overlap` flag); ExUnit `pre_brew_test` (overlap from brew day), Vitest `gantt` (the bar's first drawn day) |
| S3 | brewer1: drag the bar 2 days later; Undo | Playwright `pre-brew` (brew day and the pre-brew step +2 days; dragged back, then Undo: both +2 again; after a reload); ExUnit `pre_brew_test` (move with brew day, Undo) |
| S4 | brewer1: batch dialog, brew day by the date box, Move only | Playwright `pre-brew` (the prompt's "moves with brew day either way" line, the pre-brew step +1, PDH unchanged, after a reload); ExUnit `pre_brew_test` |
| S5 | brewer1: drag the pre-brew dot onto brew day | Playwright `pre-brew` (the hint "A pre-brew step stays before brew day", no prompt, unchanged after a reload); Vitest `gantt` (`moveRefusal`); ExUnit `pre_brew_test` (`before_brew_day`) |
| S6 | brewer1: tick the pre-brew task of a planned batch | Playwright `pre-brew` (no batch number prompt; done, still planned with its P-number and no batch number after a reload; un-ticked); ExUnit `pre_brew_test`, `task_board_linked_test` |
| S7 | breweryMgr: "Has a result" on a type; Diacetyl test has it | Playwright `test-results` (on a `[TEST-TEMP]` type standing in for Rouse, so the seed's types stay as they are: switched on, kept after a reload; Diacetyl test shows "Has a result"; a template with both shows "Retest after 2 days" under each, 3 saved on one); ExUnit `production_test_results_controller_test`, `test_results_test` (migration default, built-in types) |
| S8 | brewer1: Gantt, the test's dot, Fail, Retest in 2 days, Move all | Playwright `test-results` (the move prompt after a retest: "… failed · retest <day>", "<batch> · retest <day>", "Move them with the retest", "Keep the following steps' dates", no "Move only Diacetyl test"; ✗ on the dot after a reload; the retest 2 days on; Set temp - 40° +2 days and linked after the retest); ExUnit `test_results_test`; Vitest `testResults` (`moveWords`, `outcomeBody`, `needsRepreview`) |
| S9 | brewer1: board, tick the test, Fail, Continue as planned | Playwright `test-results` (the result prompt on the board; after a reload "✗ Fail · continued as planned"; no retest; the next step unchanged); Vitest `testResults` (`taskResultText`) |
| S10 | brewer1: step dialog Fail, Retest; the snackbar's Undo | Playwright `test-results` (no ✗ after a reload, no retest, not done, the next step back, its link back on the test); ExUnit `test_results_test` (decision 8) |
| S11 | brewer1: three Fails in a row; sign off; a 4th | Playwright `test-results` (the flag "<batch> · 3 failed Diacetyl tests" in the Flags dialog, signed off; after the 4th: "4 failed …", open again, "Was signed off"); ExUnit `test_results_test` (the chain, decision 16) |
| S12 | breweryDevice with a staff code: Fail, Retest | Playwright `test-results` (the code asked, the prompt, the retest's task on the board, the test's task "✗ Fail · retest <day>" after a reload); ExUnit `production_test_results_controller_test` (device) |
| S13 | brewer1 API: a has-result step with no result | Playwright `test-results` (422 `result_required`, not done); ExUnit `production_test_results_controller_test` |
| S14 | brewer2 API: pre-brew at −31; retest days 0 | Playwright `test-results` (template step −31 → 422; template retest days 0 → 422; check-off with retest days 0 → 422, not done); ExUnit `pre_brew_test`, `production_test_results_controller_test` |
| S15 | office1 API: record a result | Playwright `test-results` (403, not done); ExUnit `production_test_results_controller_test` |
| S16 | brewer1: two batches in FV3, expand, "Label by" | Playwright `d56-gantt` (the picker on the first step row with both batches; the picked batch's rows by name only, the other's "step · batch"; after a reload; on `/api/me`; in a second browser context, whose own pick comes back here; decision 19: the caret's tank is the saved mix, and the second context's Collapse all then "Your selection" reopens it); ExUnit `board_settings_test` (the `production` key: rows and batch ids only, `mix` rows too, beside the task boards', 403 for office1 and the Taproom tablet, the brewhouse device's own); Vitest `gantt` (`labelChoices`, `labelBatch`, `cleanGanttSettings`, `ganttView`, the carry-over), `hooks/useAuth.test` (read and save), `meRefresh` (a refresh keeps a Label by being saved) |
| S17 | brewer1, two browsers: Show planned batches in A; B comes back to the screen | Playwright `task-board-d56` (B's clock: no `/api/me` within the minute, then one, and the Planned batch card goes with no reload; a 500 from `/api/me` shows nothing and changes nothing; the next return reads it); Vitest `meRefresh` (`refreshDue`, `mergeRefresh`, the write log) |
| S18 | breweryMgr: a new day and two links on FDH, the server refuses the second | Playwright `d56-template-save` (the refused "Leads to Carb" made through the API after the pick: "Leads to Carb: Those steps are already linked.", the dialog stays, neither the day nor the first link saved; the race undone, Save again saves all three, after a reload); ExUnit `production_controller_test` (5210: one PATCH, a savepoint per link, 422 names the link) |
| S19 | brewer1: a linked task off the list | Playwright `task-board-d56` (5211: still in the expanded tank's rows and the batch dialog; its name opens the step dialog, which puts it back on the board); `task-board-linked` P99/P100 |
| S20 | brewer1: Pencil in from the batch dialog, Ctrl/Cmd+Z | Playwright `d56-gantt` (4950: the hint, the snackbar below the dialog's title and in the lower half, still there after 7 s, the shortcut with focus in the dialog undoes it, not pencilled after a reload); Vitest `undoSnack` (`isUndoShortcut`, `inTextField`, `snackAutoHide`, `undoHint`) |
| S21 | bartender1: a card's due date typed key by key | Playwright `ideas/boards-scenarios` ("due date typed by hand", 5791) |
| — | Decisions 18, 19: the expanded tanks, Label by and Your selection carried over from the browser once | Vitest `gantt` (only what the server lacks, the mix on its own too; cleared after; a failed save keeps them; range, zoom and names-only stay local), `hooks/useAuth.test` (`mix` read and saved), `meRefresh` (a refresh keeps a mix being saved) |
| — | Mark not done on a failed test whose retest is open asks first; done retest refuses | Vitest `tasks` (`linkedRetestOn`); ExUnit `test_results_test`, `task_board_linked_test` (`retest_done`) |

## D44 — Time off: Scheduler dialogs, archive, notifications (`specs/d44_scheduler_time_off_dialogs_spec.md` §4; `planning/d44_time_off_plan.md`)

ExUnit files are under `rockcut_api/test/`; Vitest under `rockcut-ui/src/`. Playwright specs: `regression/timeoff/employee.spec.ts` (bartender1, E1–E5), `manager.spec.ts` (barMgr, M1–M9), `owner.spec.ts` (O1–O2), `negatives.spec.ts` (breweryMgr N1, taproomDevice N2), in project `timeoff` (one worker: the badge is every pending request a person sees, so a parallel file's request would move it; nothing in `chromium` makes Taproom time off, and the Brewery board's brewer2 requests don't reach bar counts, so O1 compares the owner's badge with `/api/me` rather than a number from before). Every request a spec makes has a `[TEST-TEMP]` note and is cancelled by id, as its requester, after each test (`timeoff/helpers.ts` `cleanupTimeOff`). Denied requests and those already past can't be cancelled; `setup` deletes them (notes starting `[TEST-TEMP]`). Notifications are asserted through `/api/notifications` (in-app records), matched on the request's unique note or the reviewer's note.

| # | Scenario | Coverage |
|---|---|---|
| — | Brewery manager approves a brewer's pending PTO from the grid | Same path as M1 with barMgr/bartender1 (Playwright `manager` M1); who may review: ExUnit `authz_parity/time_off_test`, `time_off_d44_test` |
| — | An employee opens their own time off and sees no buttons (teammates' time off isn't shown to employees) | Playwright `employee` (E5: own pending and approved from the agenda, Close only; E3: Archive); Vitest `lib/timeoff.test` (`canReviewTimeOff`) |
| — | Owner denies a pending request | Playwright `owner` (O1: from the grid, chip gone after a reload, status in the API, bartender2 told) |
| — | A manager approves their own request (and gets no decision notification) | Playwright `manager` (M5: Review on My requests, Approved, no new `time_off_reviewed`); ExUnit `time_off_d44_test` (self-approval sends nothing) |
| — | A manager of another department can't review | Playwright `negatives` (N1: no chip, no agenda row, API 403); ExUnit `time_off_d44_test` (stranger on a past request 403), `authz_parity/time_off_test` |
| — | The chip and the badge update without a reload | Playwright `manager` (M1: `Off (pending)` → `Off`, Schedule and Time off badges −1, then persisted); conflict warnings refresh with the same `['time_off']` invalidation (D24/D36 specs cover the warnings themselves) |
| — | Time off page: only current and later; Archive has last month's PTO | Playwright `employee` (E3, plus `?when=current|past` in the API); ExUnit `time_off_d44_test` (`when` split, newest first, 422 on an unknown value) |
| — | Time off ending today still shows until tomorrow | Playwright `employee` (E3); ExUnit `time_off_d44_test` (ending 23:59 Colorado today current, yesterday past, 23:30 yesterday Colorado = this morning UTC past); Vitest `lib/timeoff.test` (`isPastTimeOff`) |
| — | A denied future request stays in My requests until its last day passes | Playwright `employee` (E4) |
| — | A pending request nobody reviewed shows "Not reviewed", no buttons; the API refuses a review | Playwright `manager` (M8: the Archive reply shows a real past request as pending — one can't be made through the API any more, see item 0 — "Not reviewed" on the row and in the dialog, Close only); ExUnit `time_off_d44_test` (review and cancel of a past request 422, inserted directly) |
| — | A manager's Archive has their department's past requests, not another's; a past one can't be reviewed (422) or cancelled | Playwright `manager` (M7); ExUnit `time_off_d44_test` (visibility under `when=past`) |
| — | A bartender requests PTO: both Taproom managers and every owner are told, a Brewery manager isn't | Playwright `employee` (E1: barMgr, dualMgr, splitRole, owner, owner2 one each; breweryMgr and Sam none), `negatives` (N1); ExUnit `time_off_d44_test` (recipients = `Authz.can?(_, :review, req)` over every fixture user; no devices, no inactive owner) |
| — | A manager's own request reaches the other managers and owners, not them | Playwright `manager` (M5); ExUnit `time_off_d44_test` |
| — | Time off entered on someone's behalf notifies no one | Playwright `manager` (M6: the form's For, created approved, no `time_off_requested` or `time_off_reviewed`); ExUnit `time_off_d44_test` |
| — | The bartender's badge is 1 on Schedule and Time off until approved | Playwright `employee` (E1: +1 without a reload, kept after one, back after barMgr approves) |
| — | The approving manager's badge drops by one without a reload | Playwright `manager` (M1) |
| — | A request nobody reviewed stops counting the day after its last day | ExUnit `time_off_d44_test` (`pending_time_off`: a past pending request not counted). Not in Playwright: it needs the clock to move |
| — | `pending_time_off`: own and reviewable each once; another department's manager 0; devices 0 | ExUnit `time_off_d44_test`, `authz_device_test`, `authz_parity/capabilities_test`; Playwright `owner` (O1: badge = `/api/me`), `negatives` (N2) |
| — | A manager denies with a note; the bartender is told with it and sees it on their request | Playwright `employee` (E4), `manager` (M2: from the Time off page's Review, then in a bartender1 context) |
| — | A manager removes approved time off from View Schedule after the confirm step; the employee is told | Playwright `manager` (M3: "Remove approved time off?" with the note, row gone after a reload, `denied` in the API, `time_off_reviewed` with the note) |
| — | View Schedule: a bartender sees their own pending and approved time off, not a teammate's | Playwright `employee` (E5: each day of a two-day request, Pending marked, bartender2's absent); Vitest `lib/timeoff.test` (`agendaTimeOffByDay`) |
| — | The Taproom manager approves from the agenda | Playwright `manager` (M4: a timed request "2:00 PM–5:00 PM", Pending gone after a reload) |
| — | A position filter hides time off rows; the department filter keeps a department's members | Playwright `manager` (M9: Brewery hides Sam, Taproom shows, a position hides); Vitest `lib/timeoff.test` (also Open shifts only, My shifts) |
| — | The Taproom tablet's agenda shows no time off; a device's `GET /api/time_off` is 403 | Playwright `negatives` (N2: no rows, no `/api/time_off` call, no Time off item, no badge, 403, `pending_time_off` 0); ExUnit `authz_device_test`, `device_route_matrix_test` |
| — | Item 0 (Matt 2026-11-16): an own request that has already ended is refused, "This date has passed. Ask your manager to enter it for you." | Playwright `employee` (E2: the form shows it, nothing stored); ExUnit `time_off_d44_test` (own past 422, nothing stored, no one told; ending today and yesterday→tomorrow fine; managers and owners too; on behalf with past dates approved) |
| — | Both events in Notification preferences with the normal defaults | ExUnit `time_off_d44_test` (`enabled?` defaults, `update_prefs` accepts them); manual-only for the dialog's two rows (Stage 2 browser check) |
| — | The bell shows the body's lines; clicking opens `/time_off` | Manual-only (Stage 2 browser check); `data.url` asserted in Playwright `employee` E1 |
| — | Email and push delivery of the two events | Manual-only (the D18/D21 dispatcher; ExUnit covers the in-app records and the preferences) |
| — | Lead decisions 1, item 1: approve only from pending, deny only from pending or approved, else 409 "This request has already been <status>."; `expected_status` not the stored one → 409 "This request has changed since you opened it.", nothing stored, no one told; 403 and the past 422 first | ExUnit `time_off_d44_test` ("review state rule": approved/denied/cancelled, Remove, stale view, two reviewers at once, check order); Playwright `manager` (M10: approved elsewhere under an open dialog, M11: cancelled under it — the dialog shows the 409 and the current state and buttons) |
| — | Item 2: timed time off ending at 12:00 AM shows on the day before only | Vitest `lib/timeoff.test` (`timeOffLastDayKey`, Scheduler markers, agenda, labels; a Thursday shift isn't a conflict) |
| — | Item 3: the note to the employee keeps its label on the border at 390 px | Manual-only (headless 390×844 check during the fix: label shrunk with its notch even mid-transition) |
| — | Item 4: seeded time off at Colorado times | ExUnit `seeds/synthetic_test` |
| — | Item 5: theme G1 makes its own notification | Playwright `ui/theme` (G1: an office1 `[TEST-TEMP]` request, cancelled by id) |
| — | DEV fix cycle 1, G1: an open page's badges catch up on in-app navigation (at most one `/api/me` per 30 s); opening Time off reads its list again | Playwright `dev-fixes` (D1: two browsers, Sam submits, barMgr navigates; the list on the way back, the badge after 30 s with a fake clock, one `/api/me`) |
| — | G2: notes stop at 2,000 (API and fields); long unbroken notes wrap (page, dialog, bell) at 390 px | ExUnit `time_off_d44_test` (2,000 ok, 2,001 a field error, for both notes; nothing stored, no one told; 403 first); Playwright `dev-fixes` (D2: no sideways scroll on the page, in the dialog or the bell, `maxlength` 2000) |
| — | G3: Cancel slower to clear the badge | See the fix cycle report (measured locally) |
| — | G4: a past approved `[SEED]` request for the Archive | ExUnit `seeds/synthetic_test` |
| — | G5 (Matt): a dot on the phone's ☰ while time off is pending and the drawer is closed; not on tablets | Playwright `dev-fixes` (D3), `negatives` (N2: no dot on the tablet) |
| — | G7 (Matt): no overlap with the person's pending or approved time off; own vs on-behalf message | ExUnit `time_off_d44_test` (each overlap, touching at midnight and at a timed edge allowed, denied/cancelled don't block, someone else's doesn't, order of checks); Playwright `dev-fixes` (D4, D5: the form shows each message) |
| — | G6 (Matt): a request starts at most 365 days ahead; the year shows on dates in another year | ExUnit `time_off_d44_test` (365 ok, 366 refused, own and on behalf; the start counts); Vitest `lib/timeoff.test` (`describeTimeOffRange` with the year) |
| — | G8: the desktop nav's collapse button has a name | Manual-only (aria-labels "Collapse navigation" / "Expand navigation") |
| — | N1 (DEV fix cycle 2): note fields count from 1,800 ("1,950 / 2,000") and say "· the rest was cut" when a paste or typing hits 2,000 | Playwright `dev-fixes` (D6: paste 2,100 keeps 2,000 with the message; Backspace clears it; typing to the cap isn't a cut, past it is). The review and Remove note fields share the hook (`useNoteLimit`) |
| — | N2 (DEV fix cycle 2): the year on View Schedule's day headings and the Scheduler's week label outside this year; both years across New Year | Vitest `lib/datetime.test` (this year, next and last year, across New Year); Playwright `dev-fixes` (D7: a next-year agenda heading, the New Year week and the week after) |

## D60 — Grain catalog and inventory (`specs/d60_grain_catalog_inventory_spec.md` §9; `planning/d60_grain_catalog_inventory_plan.md`)

ExUnit files are under `rockcut_api/test/` (mostly `rockcut_api_web/controllers/ingredients_api_test.exs`, "IAT" below); Vitest under `rockcut-ui/src/`. Playwright specs in `regression/ingredients/`: `brewer.spec.ts` (brewer1, B1–B11), `lots.spec.ts` (brewer2, L1–L2), `manager.spec.ts` (breweryMgr M1; floater and splitRole M2), `owner.spec.ts` (O1–O3), `phone.spec.ts` (brewer1 at 360 px, P1–P3), `refusals.spec.ts` (bartender1 R1, breweryDevice R2), `slow.spec.ts` (brewer1 on a throttled network, S1–S2), in project `ingredients` (one worker: the sacks/lb toggle is per account on the server and B3/L1/M1 set brewer1's, brewer2's and breweryMgr's). Every spec that moves stock makes its own `[TEST-TEMP]` Rahr product under 2-Row with a BSG offer (`ingredients/helpers.ts` `makeProduct`, `makeLot`); the reference products and the `[SEED]` lots are only read. `afterAll` removes by id what the API lets go (lots with only their first movement, offers, the product, unused companies); a product whose lots have movements is made inactive, and the next `mix rockcut.synthetic.setup` deletes it with its lots, movements, offers and prices (ExUnit `seeds/grain_seeds_test` "synthetic setup deletes [TEST-TEMP] ingredient rows"). Inventory is asserted on screen and through `on_hand_lb`.

| # | Scenario | Coverage |
|---|---|---|
| — | brewer1 adds a maltster product with color entered as 3.0 SRM; the page shows 2.78 °L "entered as 3.0 SRM" | Playwright `brewer` (B1: Add maltster product from the library, convert popup "Stored as: 2.78 °L", Use, the page and the API's `entered_value`/`entered_unit`); Vitest `lib/brewingUnits.test` (SRM → °L, `enteredAs`); IAT "feature values: applicability, range, entered units" |
| — | A BSG offer ($48.50/sack, milled, 55 lb); $51.00 from next month leaves today's $48.50, history shows both | Playwright `brewer` (B2: offer and both prices on screen, history newest first with "(current)", `current_price` in the API); IAT "current price is the latest effective on or before today in Colorado" |
| — | brewer2 adds a lot with an opening amount of 12 sacks; extract shows the standard; a changed moisture is marked on the lot, the standard unchanged | Playwright `lots` (L1: offer prefilled, "changed from standard (4.50)" in the form, the lot's chip, no extract chip, `on_hand_lb` 660, product moisture still 4.5); IAT "a lot copies the standard features unless the body gives its own"; Vitest `lib/ingredientFeatures.test` (`differs`) |
| — | Extract entered as 37.0 PPG stores 80.1 % FGDB; as-is with no moisture asks for the moisture first | Playwright `lots` (L2: the popup's message and a disabled Use, then PPG → 80.1, saved with `entered_unit` ppg); Vitest `lib/brewingUnits.test` (PPG, as-is needs a moisture under 100) |
| — | Used in brewing 2 sacks 10 lb → 9 sacks 45 lb; total lb shows 540 lb; brewer2's toggle unaffected | Playwright `brewer` (B3: on screen and `on_hand_lb`, the toggle saved on the account and kept after a reload, brewer2's still sacks); IAT "quantity display: a Brewery member saves sacks or lb; another person's is unaffected"; Vitest `lib/brewingUnits.test` (`formatQuantity`, the setting) |
| — | Loaned out of 3 sacks needs a partner brewery; a use larger than on hand is refused with the on-hand | Playwright `brewer` (B4: the app's "Pick the partner brewery for a trade or loan" and no request without the partner, then saved with `[SEED] Mountain Brewing`; 20 sacks refused with "That's more than the 9 sacks on hand", nothing changed); IAT "trades and loans need a partner brewery", "more than on hand is refused with the on-hand" |
| — | Oldest first: 5 sacks empties the older lot (Depleted) and takes 2 from the newer, as two movements; 1 sack from the newer by choice | Playwright `brewer` (B5: lot statuses and on-hands on screen and in the API, the two `used` movements); IAT "oldest first takes the older lot to 0, then the newer", "a chosen lot gives it all"; ExUnit `ingredients/inventory_concurrency_test` (two parallel uses) |
| — | Oldest first skips an expired lot; an expired lot picked by hand works | Playwright `brewer` (B6: Expired set on the lot dialog, "13 sacks · 3 sacks expired", oldest first from the newer lot only, the Expired lot picked by name, `expired_lb`); IAT "oldest first skips an expired lot; a chosen expired lot still gives", "past the non-expired stock is refused" |
| — | breweryMgr counts one total 2 sacks under on-hand (off the oldest lot); Count by lot 8 and 0 adjusts both, the empty lot Depleted, the history shows the count | Playwright `manager` (M1: on screen and in the API, three count adjustments); IAT "counts (§3.8)" (total under/over/equal, by lot, expired lots, refusals) |
| — | floater and splitRole get the Ingredients pages | Playwright `manager` (M2: Grains list, a product page, Companies); `brewery/route_gating` (D31, `/ingredients` and categories); IAT "who (spec decision 12)" |
| — | bartender1: no Ingredients in the nav, `/ingredients` not available, `GET /api/ingredient_products` 403 | Playwright `refusals` (R1: no Ingredient Library in the drawer; `/ingredients`, `/ingredients/companies`, a product page go Home, the usual for Brewery pages since D31; four D60 lists 403); IAT "who … gets 403 on every D60 route" |
| — | breweryDevice: 403 on every D60 route | Playwright `refusals` (R2: 26 method/route pairs; writes name an id that doesn't exist); IAT "the brewhouse device gets 403 on every D60 route"; ExUnit `device_route_matrix_test` (every route classified) |
| — | owner adds a company with roles maltster and supplier; deleting Rahr (in use) says deactivate instead | Playwright `owner` (O1: role chips and the API's roles; Rahr's Delete shows "This company is in use; deactivate it instead"; the unused new one deletes); IAT "a party in use can't be deleted, only deactivated" |
| — | brewer1 at 360 px: Grains list as cards, no sideways scroll; Add lot full screen; `5,2` in moisture refused, `1,234` lb saves 1234 | Playwright `phone` (P1: cards with on hand, °L and % FGDB; P2: a product page with lots and movements, and Companies, no sideways scroll, the full product name under the header; P3: full-screen paper 360 px wide, `5,2` shows "Use . for the decimal point" with Save disabled, the request sends "5.2" and 1234 lb); Vitest `lib/brewingUnits.test` (`parseDecimal`: thousands groups, comma decimals refused), `lib/ingredientFeatures.test` |
| — | Settings → Categories: Grains shows five children; no Origin or Maltster field definitions | Playwright `owner` (O2); ExUnit `seeds/grain_seeds_test` (children, the 38 grains placed, no Origin/Maltster rows), IAT "categories (§3.1)" |
| — | Recipe Grain Bill: the lot label shows "Rahr · lot #" | Playwright `brewer` (B7: the dialog opens on Grains listing its children's grains, Base narrows them, the lot as "Rahr · lot # · 2 sacks · Available", a depleted lot left out, saved 201, Est. OG 1.046 on the recipe page and the brand's list); IAT "the ingredient list's category filter"; Vitest `lib/ingredientFeatures.test` (`categoryOptions`), `lib/recipeEstimates.test` |
| — | `est_og` gives the same result as before the feature migration | ExUnit `formulas/brewing_calcs_parity_test`, `migrations/copy_lot_specs_to_features_test` |
| — | Slow network: Add lot, Record movement and Count don't write twice on a double click (lead decisions 2, gap 6) | Playwright `slow` (S1 Add lot, S2 Record movement: CDP throttling, a double-click on Save, exactly one POST, one lot, one movement set; both fail with the pre-fix FormDialog); Vitest `lib/submitGate.test` (the gate every FormDialog uses, so Count and the other D60 dialogs too) |
| — | Lead decisions 2 (local QA fix cycle 1): lot delete asks first, naming its stock (gap 9); sack size fixed after the first movement (gap 14) | Playwright `brewer` (B8: the confirm's text, Cancel keeps the lot, Delete removes it; the sack size box disabled); Vitest `lib/inventory.test` (`lotDeleteMessage`); IAT "delete: only with just its first movement", "the sack size changes only while the lot has just its first movement" |
| — | Category delete with grains or sub-categories → 422 with a message, shown in the dialog (gap 12); a new child sorts after its siblings | Playwright `owner` (O3: a `[TEST-TEMP]` child with a grain, "This category has grains; move them first" in the confirm, sort order 5); IAT "delete: refused with a message…", "a new child goes after its siblings" |
| — | Refusals in plain words and the person's sacks/lb (gap 1); Oldest first's on-hand without expired stock | Playwright `brewer` (B4 "That's more than the 9 sacks on hand", B6 the Oldest first helper); IAT movement and count refusals under `base`; Vitest `lib/inventory.test` (`oldestFirstOnHand`), `lib/parseApiError.test` (feature messages without the key) |
| — | Delete company asks first (gap 2) | Playwright `owner` (O1: Cancel in the confirm, then Delete) |
| — | Feature values kept to the type's decimals (since D61 fix cycle 1, gap 13: more places are refused, not rounded); "changed from standard" compares shown values (gap 4) | IAT "feature values with more places than the type keeps are refused, not rounded"; Vitest `lib/ingredientFeatures.test` (`differs` with decimals); Playwright `lots` (L1) |
| — | Convert popup refuses results outside the range and negative values; moisture over 100 refused on the form (gaps 10, 11) | Playwright `lots` (L2: 50 PPG → "108.2 % FGDB is out of range", Use disabled; −1 "Enter 0 or more"; moisture 150 refused, Save disabled); Vitest `lib/ingredientFeatures.test` (`rangeError`) |
| — | A count equal to on-hand is "Counted, no change"; a total overage with every lot expired is refused (gap 11) | Playwright `brewer` (B9); IAT "equal writes Counted, no change", "a by-lot count with no difference", "a total overage with every lot expired is refused" |
| — | No movement dated after today (Colorado) (gap 13); quantities under 0.01 lb refused, lb kept to 2 decimals | IAT "a movement can't be dated after today", "lb are kept to 2 decimals"; Playwright `brewer` (B9: the date pickers' max is today) |
| — | Lead decisions 3 (QA recheck 1): Delete is disabled with the reason on a lot that can't be deleted (later movements, incl. "Counted, no change", or a recipe uses it); the confirm opens only for a deletable lot (gap 15) | Playwright `brewer` (B8: later movement, Delete disabled with the reason, waiting for both queries; first movement only, the confirm; B10: a lot a recipe uses); Vitest `lib/inventory.test` (`lotDeleteBlocked`: either the lot's reason or the dialog's movements disables it, lead decisions 4); IAT "delete: only with just its first movement" (`delete_blocked` on the lot JSON, show and list) |
| — | Over 0 but under 0.01 lb shows "Enter at least 0.01 lb" under the box, Save disabled, nothing sent, in every quantity box (gap 16) | Vitest `lib/brewingUnits.test` (`readQuantity`: lb, sacks + lb, 0 and empty kept); Playwright `brewer` (B11: Record movement and Count total, no POST) |
| — | Android back closes the dialogs (`useBackCloses`) | Manual-only (phone check) |
| — | Grains list search and filters (category, maltster, supplier, on hand only), collapsible groups | GAP in Playwright; IAT "list filters: category with children, maltster, supplier, on hand"; Vitest `lib/ingredientFeatures.test` (search) |
| — | Grain dialog (add a grain under a child category) and adding/renaming a child category | GAP in Playwright; IAT "categories (§3.1)" (one level) |

## D61 — Purchasing, malt contracts, reorder and totals (`specs/d61_purchasing_contracts_spec.md` §8; `planning/d61_purchasing_contracts_plan.md`)

ExUnit under `rockcut_api/test/`: `rockcut_api_web/controllers/purchasing_api_test.exs` ("PAT": contracts, orders, who, delete rules, lot numbers), `receiving_totals_api_test.exs` ("RTT": receive, valuation, totals, reorder), `d61_carry_over_test.exs`, `rockcut_api/authz_contracts_test.exs`, `ingredients/purchasing_schemas_test.exs`, `migrations/unique_lot_number_per_product_test.exs`, `seeds/grain_seeds_test.exs`. Vitest under `rockcut-ui/src/lib/` (`purchasing.test`, `tsv.test`, `brewingUnits.test`, `ingredientFeatures.test`, `inventory.test`). Playwright in `regression/ingredients/` (project `ingredients`): `orders.spec.ts` (brewer1, PO1–PO8), `contracts.spec.ts` (breweryMgr C1, brewer1 C2), `reorder-totals.spec.ts` (brewer1, T1–T3), `phone.spec.ts` P4–P5, `slow.spec.ts` S3–S4, `refusals.spec.ts` R1–R2, and D60's specs for the carry-over. Every spec orders from and contracts with its own `[TEST-TEMP]` supplier (`helpers.ts` `makePurchasing`), so no real offer gets a price row. Orders can't be deleted, so those suppliers, their offers and products stay until the next `mix rockcut.synthetic.setup` removes them with their orders and contracts (ExUnit `seeds/grain_seeds_test` "synthetic setup deletes [TEST-TEMP] orders and contracts").

| # | Scenario | Coverage |
|---|---|---|
| — | breweryMgr creates a contract (two lines); the offers' price history shows the prices "Contract <year>" from Jan 1 (today in this year) | Playwright `contracts` (C1: the dialog's "… price becomes $40.00 from <today>" list, the price row on the offer); PAT "a contract's prices go into the offers' history from Jan 1…", "this year's contract price is effective today (A2); a past year writes none"; Vitest `purchasing.test` (`contractPriceChanges`) |
| — | brewer1 sees the contract but has no New/Edit | Playwright `contracts` (C2: no New, Edit or Delete; POST/PUT/DELETE 403); PAT "who"; ExUnit `authz_contracts_test` (splitRole reads, doesn't write) |
| — | brewer1's new order: prices default to the offer's current price; running total "36 sacks · 1,980 lb" and "36 of 40 sacks", 40 of 40 | Playwright `orders` (PO1: also 44 of 80, whole sacks, the order page and the list); PAT "the price defaults…; totals and the target progress"; Vitest `purchasing.test` (`runningTotal`, `targetProgress`) |
| — | brewer2 changes an open order; cancels another; a received order can't be edited or cancelled | Playwright `orders` (PO2 edit 6 → 8 and Cancel with its confirm; PO3 read-only after receiving); PAT "cancelled and received orders are read-only (409)" |
| — | Receive in full: previous lot (received date unchanged), a new lot # with specs from the standard; on hand rises; the contract counts it; lots carry cost | Playwright `orders` (PO3 previous lot preselected, on hand and cost per lb; PO5 New lot # with Specs); RTT "in full into the previous lot…", "a new lot number makes a lot…"; Playwright `contracts` (C1: received 12) |
| — | Receive short (ordered 10, received 8): closed with both numbers; inventory and the contract count 8 | Playwright `orders` (PO4); RTT "short (decision 29, 44)…" |
| — | Split a received line across two lot numbers; the rows must add up | Playwright `orders` (PO4: "5 + 3 = 8 of 8", Receive disabled at 7); RTT "split across lots…"; Vitest `purchasing.test` (`splitSummary`) |
| — | An off-contract order received: inventory rises, the contract's received doesn't | Playwright `contracts` (C1); PAT "figures: … off-contract and other years don't count" |
| — | Received beyond the contract: "over by N"; Shortfall lists what's short | Playwright `contracts` (C1: "over by 2", Shortfall lists the second product only); PAT "figures…", "shortfall sorts by short, most first" |
| — | Minimum on hand, below minimum on the Grains list and product page, To order 1; 4 on order → nothing to order; Start an order makes an open order for the reorder offer's supplier | Playwright `orders` (PO7: minimum in the product dialog, Below minimum on the page and the Grains list, Open orders); `reorder-totals` (T1: To order 1, on order subtracts, the offer changed per row, Start an order "1 of 2", prefilled, saved); RTT "reorder (§3.5)"; Vitest `purchasing.test` (`toOrder`) |
| — | Inventory totals: rows in lb and $, grand total; a lot with no cost estimated at the offer price; supplier filter; As of before a receipt drops it; Copy pastes as columns | Playwright `reorder-totals` (T2: 330 lb $252.00 est., As of 3 days ago 110 lb $84.00 est., Copy read from the clipboard: header, row, total, plain numbers); RTT "inventory totals (§3.6)", "lot cost and value (§3.4, A4)"; Vitest `tsv.test` |
| — | Order totals: filter by supplier and date range; open counts ordered, received counts received | Playwright `reorder-totals` (T3: per-supplier subtotal and total, Copy rows and totals); RTT "order totals (§3.6, decision 35)" |
| — | bartender1: no new pages, every new route 403; breweryDevice: every new route 403 | Playwright `refusals` (R1: `/ingredients/orders`, contracts, to-order, totals go Home, new APIs 403; R2: 12 D61 calls); PAT "who" (every D61 route for bartender1, office1 and the brewhouse device); ExUnit `device_route_matrix_test` |
| — | 360 px: the order page, Receive, To order and totals don't scroll sideways; dialogs full screen | Playwright `phone` (P4 orders list cards, New order and Receive full screen, the order page, a product page; P5 Contracts and Shortfall, To order, both totals tables) |
| — | Slow network: a double-click on Save in New order and Receive writes once | Playwright `slow` (S3, S4) |
| — | Two receives at once: one wins, the other 409 | RTT "two receives at once…" |
| — | Carry-over: company in use → Delete disabled with the reason; category the same | Playwright `owner` (O1, O3); ExUnit `d61_carry_over_test`, PAT "delete rules joined" (contracts and orders) |
| — | Carry-over: `1.555` lb → "Use at most 2 decimals"; features by their decimals | Playwright `brewer` (B11), `lots` (L1); Vitest `brewingUnits.test`, `ingredientFeatures.test` |
| — | Carry-over: on hand reads "usable · expired" the same in the header, list, Count and Record movement | Playwright `brewer` (B6); Vitest `ingredientFeatures.test`, `inventory.test` |
| — | Carry-over: a second lot with an existing lot # (any case) refused; receiving into it adds to it | PAT "lot numbers (lead note 4)"; RTT "a lot number the product has, in any case, adds to that lot…"; ExUnit `migrations/unique_lot_number_per_product_test` |
| — | Carry-over: an expired lot isn't offered in the recipe lot picker; no Add field on Grains | Playwright `brewer` (B7), `owner` (O2); Vitest `inventory.test` (`recipeLotChoices`), `ingredientFeatures.test` (`isGrainCategory`); ExUnit `d61_carry_over_test` |
| — | Receiving into an expired lot is refused; an inactive offer isn't put on a line | Playwright `orders` (PO6, the message on the line); RTT "an expired lot takes no more…"; PAT "an inactive offer is refused…" |
| — | Contract delete once received refused; offer delete when on an order or under a contract refused | PAT "figures…" (delete), "delete rules joined" |
| — | Android back closes the new dialogs (`useBackCloses`) | Manual-only (phone check) |
| — | Contract Delete from the page; Edit from the page | Playwright `qa-fixes` (F1: Delete disabled with the reason once received, a contract with nothing received deletes through the confirm); Edit: GAP in Playwright (API covered: PAT "an unchanged price writes nothing on update…", "a line remembers its offer") |

**Local QA fix cycle 1** (`prompts/d61_lead_decisions_1.md`, spec Amendments; gap numbers are the QA report's). ExUnit `rockcut_api_web/controllers/d61_fix_cycle_1_test.exs` ("FC1"); Playwright `qa-fixes.spec.ts` (breweryMgr F1, brewer1 F2–F5).

| Item | Rule | Coverage |
|---|---|---|
| 1 (gap 18) | Delete contract disabled with the reason when grain was received; `delete_blocked` on the JSON; the API refusal unchanged | FC1 "a line counts every offer…"; Playwright F1 (disabled, the tooltip, a deletable one deletes) |
| 2 (gap 2, 2a) | An open on-contract order counts as on order in the year of its expected date, else its order date | FC1 (ordered last Dec 31, expected this year: on order this year; expected next year: on order there) |
| 3 (gap 17, 17a) | A line counts every offer of its product from its supplier by weight in its sack size, to 2 decimals; $ at line prices; Shortfall the same | FC1 (5 × 50 lb + 5 × 55 lb = 10.5 on a 50 lb line, over by 0.5, $420.00); Playwright F1 ("10.5", "over by 0.5"); Vitest `purchasing.test` (`sacksFigure`) |
| 4 (gap 3) | The card's total remaining is what's still owed (= Shortfall); over in its own total | FC1 (`remaining_sacks` 20, `over_sacks` 0.5); Playwright F1 (total 5, "Over: 0.5 sacks") |
| 5 (gap 5) | No value at all is `null` / "—" / an empty Copy cell; a partly valued product keeps its value | RTT "rows per product…" (`value` null, unvalued lb); Playwright F4 |
| 6 (gap 10) | Sacks boxes take thousands separators (`1,234`), still whole only | Vitest `purchasing.test` (`parseSacks`); Playwright F2 (New order running total, Receive "Received in full") |
| 7 (gap 11) | Prices with a third decimal refused (order lines, contract lines, offer prices), nothing written | FC1 "prices to 2 decimals" |
| 8 (gap 12) | Received before the order date refused; the picker's min is the order date | FC1 (the day before 422, the order date 200); Playwright F2 (`min`, the message, Receive disabled) |
| 9 (gap 13) | Feature values with too many places refused, not rounded: receive's new lot, lot and product create/update | FC1 (receive, nothing written); IAT "feature values with more places than the type keeps are refused" (products PATCH, lots POST/PATCH) |
| 10 (gap 4) | The reorder offer picked on To order is saved (`reorder_offer_id`); inactive or another product's refused; a deactivated one falls back | FC1 "reorder offer"; Playwright F3 (PUT on pick, kept after reload), T1 |
| 11 (gap 1) | The duplicate lot # message has no "lot number:" prefix | PAT "lot numbers", `d61_carry_over_test` (`base`); Playwright F5 (Add lot) |
| 12 (gap 6) | Inventory totals' total has `expired_lb`, on the Total row and in Copy | RTT "rows per product…"; Playwright F4 |
| 13 (gap 7) | A past As of says Expired is today's status | Playwright F4 (no note today, the note yesterday) |
| 14 (gap 8) | Order totals subtotal and total rows show sacks ordered / received | FC1 "order totals"; Playwright T3 (screen and Copy) |
| 15 (gap 9) | An invalid `from`/`to` on order totals → 422 | FC1 "order totals" |
| 16 (gap 15) | A receive lists every line with its quantity; a listed line with no allocations goes to its previous lot | FC1 "every line needs a received quantity…" |
| 17 (gap 16) | 360 px: To order's number in view (Minimum and On order under the product, the offer short and wrapping) | Playwright P5 (the To order cell within 360 px) |
| 18 | One "All grains" in the Category filter; a receipt names its order in History | Playwright F4 (options unique), F5 (reference, "Order #<id>"); FC1 "History (item 18)" |
| 19 | PO7 and P4 wait for the save / the dialog's history entry, not a fixed time | Playwright PO7, P4 (`expectPhoneDialogClosed`) |
| 20 | To order's on order converted by weight to the reorder offer's sack size (50 + 55 lb on order) | FC1 "reorder on order by weight (item 20)"; Vitest `purchasing.test` (`toOrder`) |
| 21 | Gap 19: at 360 px To order's offer has a full-width row of its own; no sideways scroll inside the card; supplier · sack size not cut | Playwright P5 |
| 22 | PO7 on the release build: dialogs opened with `openDialog` (enter transition done, its API reads answered) before filling and Save; also orders, contracts, receive, phone, slow, To order, QA fixes | Playwright PO1–PO8, C1, F2, F5, T1, P3, P4, S1–S4 |

**DEV QA fix cycle** (`prompts/d61_lead_decisions_2.md`; gap numbers are the DEV QA report's). ExUnit `rockcut_api_web/controllers/d61_lead_decisions_2_test.exs` (LD2); Playwright `regression/ingredients/dev-qa-fixes.spec.ts`.

| Item | Rule | Coverage |
|---|---|---|
| 1 (gaps 1, 2) | Orders and contracts carry `lock_version`; Edit sends back the one it opened; another version → 409 "Someone else changed this order/contract since you opened it…", nothing written (lines, price rows); none → 422; cancel and receive bump it; the dialog keeps its input and the page refetches | LD2 "an order saved from an older version", "a contract saved from an older version"; Playwright D1, D2 (two browsers) |
| 2 (gap 5) | ConfirmDialog's confirm has FormDialog's gate: a double tap sends one cancel / one delete; "already cancelled" for one's own cancel is done, not an error | Playwright D3 (slow, one POST, no message), D5 (slow, one DELETE) |
| 3 (gap 3) | The Year picker lists every year with a contract, plus this year ±2; the Year box says "A whole year, 2000–2100" and Save waits | LD2 "the contract years"; Playwright D5; Vitest `purchasing.test` (`contractYears`, `contractYear`) |
| 4 (LEAD 1, item 22) | Save waits for a dialog's lists (Edit maltster product, Add lot, Grain lot, Ingredient, Ingredient lot, Offer). FormDialog keeps the browser's checks (item 6: `noValidate` dropped, D51 G5 relies on the range check) | Playwright D4 (lists held: disabled, enabled, one PUT) |
| 7 (gap 6) | Save waits for the lists in the remaining D61 dialogs too: Edit/New contract (parties, the supplier's offers, products), Edit/New order and To order's Start an order (the same), Receive (each line's lots and product, feature types), and Record movement for a trade or loan (parties). Count, Add price, Company (order target) and the confirms load no lists | Playwright D4 (item 7: Edit contract, lists held: disabled, enabled, one PUT) |
| 8 (gap 9) | Record movement's partner field says "Loading partner breweries…" (picker disabled) until `/api/parties` answers, "No partner breweries yet" only when it answered with none, and a message if it failed; a trade or loan's Save waits for the list | Playwright D6 (item 8: parties held: loading line, no "none", Save disabled; released: one POST) |
| 5 (gap 4, Matt 4a) | A past-year contract writes no price row, on create or a changed price; the dialog says "<year> is over: saving changes no offer prices." (existing wording) | PAT "this year's contract price is effective today (A2); a past year writes none"; Playwright D5 |

## D62 — Packs, units and manufacturer + hops (`specs/d62_hops_other_ingredients_spec.md` §9 *Stage 1*, *Hops*, *People, devices, edges* and the Amendments; `planning/d62_hops_other_ingredients_plan.md`)

Fruit, spices, sugars and consumables moved to **D65** (spec's split Amendment); their §9 scenarios aren't here. ExUnit under `rockcut_api/test/`: `rockcut_api_web/controllers/hops_api_test.exs` ("HAT"), `rockcut_api/ingredients/catalog_units_test.exs` ("CUT"), `migrations/packs_units_and_manufacturer_test.exs`, `migrations/hop_features_and_crop_year_test.exs`, `seeds/hop_seeds_test.exs`, `seeds/grain_seeds_test.exs`, `d61_carry_over_test.exs`, `ingredients_api_test.exs` ("IAT"), and every D60/D61 file renamed to packs/quantity/manufacturer in Stage 1. Vitest under `rockcut-ui/src/lib/` (`hops.test`, `brewingUnits.test`, `ingredientFeatures.test`, `purchasing.test`, `inventory.test`). Playwright in `regression/ingredients/` (project `ingredients`): `hops.spec.ts` (H1–H7), `hops-edges.spec.ts` (E1–E8), and every D60/D61 spec (grain unchanged). Every hop a spec makes is a `[TEST-TEMP]` variety from a `[TEST-TEMP]` company (`helpers.ts` `makeHopProduct`); the 27 seeded hop products and 28 seeded lots (Matt's cooler, 2026-11-19) are only read (E1, E7, E8 reads), never written.

| # | Scenario | Coverage |
|---|---|---|
| S1 | brewer1: every D60/D61 grain flow reads as before ("12 sacks 22.5 lb", "36 of 40 sacks", receiving into the previous lot, a count by lot) | Playwright `brewer` B1–B11, `orders` PO1–PO8, `manager` M1, `lots`, `phone`, `slow`, `reorder-totals`, `qa-fixes`, `dev-qa-fixes` (renamed JSON, no assertion weakened); ExUnit `packs_units_and_manufacturer_test` (a D61 database keeps every value under its new name; down restores), CUT "packs + the loose part in the unit, as grain has always read", "grain names are unchanged" |
| S2 | owner on Companies: Rahr shows the Manufacturer chip; the Grains list still says "Maltster" | Playwright E1 (Rahr's chip; Grains header "Maltster", Hops header "Manufacturer"); `owner` O1 (a new company's roles) |
| H-a | brewer1 adds YCH Citra Pellet with origin and alpha/beta/oil ranges; another manufacturer's Citra Pellet is another product; a duplicate refused ("<manufacturer> already has T90 Pellet Citra.") | Playwright H1 (UI, low > high refused, the list's columns, the duplicate's sentence); HAT "hop products (§3.3, §3.6)" (form required, unit set, origin optional, the unique rule with Hopsteiner, named "(Lupomax)" duplicate, ranges ≤, 2 decimals); Vitest `hops.test` |
| H-b | A BSG offer for the hop product is box · 11 lb, not editable; $165.00/box shows $15.00/lb | Playwright H2; HAT "hop offers" (set when omitted, anything else 422 "Hop offers are 11 lb boxes") |
| H-c | brewer2: Add lot with crop year 2025, alpha 14.1 (outside 11–13: marked), 4 boxes = 44 lb; without alpha or crop year, refused | Playwright H3 (nothing sent, the mark, "4 boxes"); HAT "hop lots" (2000..next year, alpha required, beta/oil optional, range not copied, `outside_range`, edits can't remove them) |
| H-d | brewer1: "Used in brewing" 6.5 lb Oldest first across two lots; Total "37.5 lb" | Playwright H4; HAT "Used in brewing, Oldest first, across two lots in lb" |
| H-e | breweryMgr: the 2027 contract's hop line 440 lb at $14.50/lb; price history $159.50/box from 2027-01-01; 10 boxes received → received 110 lb, remaining 330 lb; brewer1 can't edit the line | Playwright H6 (future year: the dialog's "440 lb = 40 boxes", "$159.50 / box", the price row, on order 110 lb), E3 (a `[TEST-TEMP]` supplier's **current-year** contract, since receipts can't be future-dated: 10 boxes received → 110 lb received, 220 lb remaining after the 330 lb edit; brewer1 has no Edit and PUT 403); HAT "hop contract lines" (only grain and hops; × 11 from Jan 1; a past year writes none; received/remaining/shortfall in lb) |
| H-f | brewer1: a BSG order of 30 sacks + 6 boxes reads "36 of 40 packs"; receiving the hops into a new lot asks for crop year and alpha | Playwright H5; HAT "a mixed BSG order (A5) and receiving hops"; Vitest `purchasing.test` (`targetProgress` packs) |
| H-g | A recipe on a D62 Citra lot gives the same `est_ibu` as a pre-D62 lot with the same alpha; the recipe lot label "… · lot # · 2025 · 12.4% AA" | HAT "est_ibu (§5)", "the range isn't copied…" (label); ExUnit `formula_runtime_test` (est_ibu) |
| H-h | `inventory_on_hand` returns `{value, unit}` | IAT "inventory_on_hand: a product's or an ingredient's on hand, with the unit (D62 §3.9)" |
| H-i | Hop reference seed: 27 products with ranges and origin, one box · 11 lb offer each with no price, 28 lots with crop year, alpha and an Opening amount dated 2026-11-19 (409.6 lb); twice changes nothing; a lot edited on the screens isn't topped up | ExUnit `hop_seeds_test` (counts twice, Galaxy 71.0 lb / 17.6 % / 2025, Citra Cryo 26.9 %, Magnum 0.6 lb, Chinook from Billy Goat, Pink Boots Blend with no range, EKG left out, a used and re-cased lot not topped up, a changed origin kept), `grain_seeds_test` (party roles, product counts with the hops); Playwright E1 (Galaxy on the Hops list in lb) |
| P-a | floater and splitRole: the new pages work | Playwright E6 (Hops list, a hop product page with its lots), `manager` M2 (grain) |
| P-b | bartender1: not in the nav, 403; breweryDevice: every D62 route 403 | Playwright E7 (a hop product page goes Home, hop reads 403), E8 (15 hop calls each for breweryDevice and bartender1: reads on a seeded hop, writes on a `[TEST-TEMP]` one, nothing changed), `refusals` R1–R2; ExUnit `device_route_matrix_test` (the routes are D60/D61's) |
| P-c | Two people, one record: an open order with hop lines; a contract with a hop line → 409 for the second save | Playwright E2 (order, "6 of 40 boxes" on reopen), E3 (contract); LD2 (the 409 rule) |
| P-d | 360 px: the hop product page and Add lot with crop year and ranges have no sideways scroll | Playwright H7 (Hops cards, product page, Add lot) |
| P-e | Slow network: a double-click on Save in hop Add lot and on Receive with a new hop lot writes once | Playwright E4, E5 |
| P-f | Settings → Categories: Hops shows no custom fields; the API refuses one (split Amendment) | Playwright `owner` O2 (no Add field), E1 (no Add field, POST 422 "Hops use features, not custom fields"); ExUnit `d61_carry_over_test` "no custom fields on Hops" (create, and moving one to Hops) |
| — | Migrations: a loose Hops lot (no product) stops the migration with the lots listed | ExUnit `hop_features_and_crop_year_test` |
| — | A hop contract line of 440.5 lb round-trips (`quantity` decimal, Stop 1 note 4) | ExUnit `purchasing_schemas_test`, HAT "a hop line in lb at $/lb…" |
| — | Two people edit one hop **product** in two tabs | Covered since local QA fix cycle 1 (gap 9 below): products carry `lock_version`, the second save → 409 |
| — | 360 px Totals with units | **D65** (mixed units); grain + hops Totals at 360 px: Playwright `phone` P5 (lb only) |
| — | Seeded hop rows on screen match Matt's cooler list | Manual (Matt checks the Hops list against the cooler after the prod seed) |
| — | Android back closes the hop dialogs (`useBackCloses`) | Manual-only (phone check), as D61 |

**Local QA fix cycle 1** (`prompts/d62_lead_decisions_1.md`; gap numbers are the local QA report's). ExUnit `rockcut_api_web/controllers/d62_fix_cycle_1_test.exs` ("FC1"), `migrations/product_lock_version_and_grain_only_offer_form_test.exs`; Vitest `src/lib/d62FixCycle1.test.ts`; Playwright `regression/ingredients/d62-fix-cycle-1.spec.ts` (G-tests).

| Gap | Rule | Coverage |
|---|---|---|
| 1 | The duplicate hop product message is the API's sentence only (`base`) | FC1 "gap 1"; Playwright `hops` H1 (exact alert text) |
| 2 | Ranges read "11–13", "12.5" (equal ends), "≥ 12", "≤ 9"; a blank range is left off the phone card | Vitest `d62FixCycle1` (`formatRange`), `hops.test`; Playwright G2 |
| 3 | Non-grain offers have no form (migration, seed, API); a form on one → 422 "Only grain offers are milled or whole"; pickers read "box · 11 lb" | FC1 "gap 3"; the migration test (forms, prices, order lines, FKs, down); `hop_seeds_test` (form nil); Vitest `offerPackText`; Playwright G3 |
| 4 | Totals → Inventory: All categories (default), Grains + children, Hops; general headings Ingredient, Manufacturer, Form, On hand, Packs, Value, $/unit with each product's own pack; Grains reads as D61; Copy follows the view | FC1 "gap 4" (rows carry form and category key); Playwright G4; `reorder-totals` T2 and `qa-fixes` F4 pick Grains first |
| 5 | Manufacturer pickers and filters list the category's manufacturers; dialogs add the product's own and "Other manufacturer…" | Vitest `manufacturersFor`; Playwright G5, `hops` H1 |
| 6 | The Orders list column is Packs ("4 sacks", "5 packs") | Playwright G6 |
| 7 | A topped-up lot is valued at the most recent price paid (by design, D61 A4; Matt 2026-11-20) | `receiving_totals_api_test` "lot cost and value (§3.4, A4)" |
| 8 | 360 px: line pickers lead with variety and form and wrap | Vitest `pickerName`; Playwright G8 (360 px) |
| 9 | Products carry `lock_version`: a stale save → 409 "Someone else changed this product since you opened it…", none → 422; the dialog keeps the version it opened and refetches on a 409 | FC1 "gap 9" (hop and grain); Playwright G9 (two browsers) |
| 10 | Receiving into a lot # the product has: its values shown read only ("Adds to existing lot H1"); a different crop year or spec → 422 naming the lot's values, nothing written | FC1 "gap 10" (hops and grain); Playwright G10 |
| 11 | Totals → Orders per pack name ("3 boxes · 6 sacks"); Copy has an ordered/received pair per pack name | FC1 "gap 11"; Playwright G11, `reorder-totals` T3 |
| 12 | To order: nothing on hand reads "0 lb" | Playwright G12 |
| — | Hops has no subcategories (UI hides Add subcategory; API 422 "Hops has no subcategories") | FC1; Playwright "Hops has no Add subcategory" |

**Local QA recheck fix cycle** (`prompts/d62_lead_decisions_2.md`; the recheck's gap numbers). ExUnit FC1 (gap 16 is in its gap 10 block); Vitest `src/lib/d62FixCycle2.test.ts`; Playwright `regression/ingredients/d62-fix-cycle-2.spec.ts`.

| Gap | Rule | Coverage |
|---|---|---|
| 16 | A receipt into an existing lot that sends a spec the lot has blank, or a blank for one it has, → the same 422 ("…, no beta acid; …"), nothing written (was a 500); a spec not sent is fine. Receipts into the previous lot (`lot_id`) still ignore specs (D61, lead) | FC1 "a spec the lot has blank, or a blank for one it has…" (beta, oil, diastatic power, both directions) |
| 17 | To order after someone else's product save: the 409 refetches the rows, says "Someone else changed this product. The list is up to date now; pick the offer again.", the picker returns to the saved offer and the next pick saves | Playwright G17 (two people) |
| 13 | "Other maltster/manufacturer…" opens the full list at once, keeping the value until a pick, by mouse and touch | Playwright G13 (desktop mouse, 360 px touch; the menu really open, not fading out) |
| 14 | Grain says "Other maltster…"; hops "Other manufacturer…" | Playwright G13/G14 |
| 15 | To order: a hop offer reads "… · box · 11 lb", a grain offer as D61 ("BSG · 55 lb"); the caption's pack follows each row's product (hop-only "boxes"; empty list "sacks") | Vitest `reorderOfferPack`, `reorderListPack`; Playwright G15 |
| 18 | A contract's hop line drops the leading supplier ("Citra T90 Pellet · YCH price becomes …"); grain keeps D61's "BSG Rahr 2-Row price becomes …" | Vitest `contractPriceChanges`; Playwright G18 |

**QA recheck 2 fix cycle** (`prompts/d62_lead_decisions_3.md`). Vitest `src/lib/d62FixCycle3.test.ts`; Playwright `regression/ingredients/d62-fix-cycle-2.spec.ts`.

| Gap | Rule | Coverage |
|---|---|---|
| 19 | To order's message (the 409's too) clears on the next offer pick, before its save returns, and stays gone after it saves | Playwright G17 (the re-pick's PUT held 1.5 s: no alert during or after) |
| 20 | A contract line with several offers from the supplier lists its price change only once its offer is picked, naming it by its current price ("… (now $150.00/box) price becomes …"; grain "(now $44.00/sack)" in D61's wording; "(no current price)" without one); one offer reads as before | Vitest `offerNow`, `contractPriceChanges`; Playwright G20 (two hop and two grain offers), G18 (one offer) |

**5911 (part): O9.** The O9 that failed under full local load is `regression/owners/owner.spec.ts` O9 (UI) (D59; `ingredients/owner.spec.ts` has only O1–O3). Cause: `settingsMenu.ts` `choiceOptions` read the department options once, straight after opening the choice; right after `goto('/schedule')` (and on the Scheduler) `/api/departments` may not have answered yet, so only "All departments" was there. Reproduced by holding `/api/departments` 1.5 s (`["schedule-department-all"]`). Fix: `choiceOptions(…, ready)` waits for a named option first; O9 passes Taproom's. O9 (UI and API) ran 10× each beside the full `ingredients` project: 20/20.

## D65 — Fruit, spices, sugars and consumables (`specs/d65_fruit_spices_sugars_consumables_spec.md` §10 and the Amendments; `planning/d65_fruit_spices_sugars_consumables_plan.md`)

**Stop 0: the D62 DEV QA gaps carried into D65** (spec Amendment "D62 DEV QA gaps carried into D65"; decisions in D62's `prompts/d62_lead_decisions_5.md`; gap numbers are the D62 DEV QA report's). ExUnit `rockcut_api_web/controllers/d65_stop0_test.exs` ("S0") and `d62_fix_cycle_1_test.exs` ("FC1"); Vitest `src/lib/d65Stop0Companies.test.ts`, `d65Stop0Receive.test.ts`, `d65Stop0Library.test.ts`, `d65Stop0AddLot.test.ts`; Playwright `regression/ingredients/d65-stop-0.spec.ts` (brewer1, project `ingredients`). "Revert" marks a test seen failing with its fix taken out.

| Gap | Scenario | Coverage |
|---|---|---|
| 1 | Companies list: a supplier's Order target reads "40 packs" (the dialog's "Order target (packs)"), never "sacks" | Vitest `orderTargetText` (revert); Playwright `orders` PO1 ("40 packs") |
| 2 | Receiving into an existing lot # that has a crop year, with `crop_year` sent null, "" or spaces → 422, nothing written; `crop_year` not sent still adds to the lot | FC1 gap 10 "a crop year sent blank (nil, \"\" or spaces) for a lot that has one is refused; nothing is written" (revert), "nothing sent adds to it as before" |
| 3 | Receive split of 0: the footer says "Each lot needs at least 1 box. Remove the empty one." ("sack" for grain), the 0 is marked with its row's remove button; Receive stays disabled until the 0 is removed or changed; removing it receives | Vitest `emptySplitText` (revert); Playwright "gap 3" (revert) |
| 4 | Ingredient Library: the Category (and a grain child) is in the URL (`?category=<id>`, `all`); Back and the "Ingredients" / "Ingredient Library" links return to it; no parameter is the Grains default | Vitest `categoryFromParam`, `categoryParam`, `libraryHref` (storage off → default); Playwright "gap 4" Hops and Base, desktop and 360 px (revert) |
| — | Add lot supplier: with offers, Supplier defaults to the reorder offer's supplier, else the newest offer's, and has no "None"; the API refuses a lot of a product with an active offer without a supplier (missing, null, blank) → 422 "Pick the supplier; this product's lots come from its offers' suppliers", nothing written; no offer (or only inactive ones) saves without one as before | S0 "Add lot supplier" (refused, allowed, no offer; revert); Vitest `defaultLotSupplier` (revert); Playwright "Add lot supplier" (revert: the two-offer default) |

**Stop 1: categories, catalog, products** (plan Stop 1; spec §2 decision 8, §4.1–§4.3, §5 items 1–3, A9, A10). ExUnit `rockcut_api/migrations/d65_products_and_categories_test.exs` ("MIG"), `rockcut_api_web/controllers/d65_stop1_test.exs` ("S1"); Vitest `src/lib/d65Stop1.test.ts`; Playwright `regression/ingredients/d65.spec.ts` (brewer1; brewer2 for the salt). Its rows are `[TEST-TEMP]` ingredients in the D65 categories (`helpers.ts` `makeD65Ingredient`, `makeD65Product`, `makeD65Lot`), never the seeded Whirlfloc or Dextrose; clean-up also takes a None product by its tagged ingredient, and a tagged subcategory is deleted by id.

| Scenario | Coverage |
|---|---|
| Migrations on a D62-prod-shaped database: products, features, offers, prices, lots, movements, order and contract lines, recipe lines, minimum and reorder offer survive the products rebuild; `foreign_key_check` empty; foreign keys still point at the new table; a None product once, a second refused by the unique index | MIG "everything D62 holds survives…" |
| Categories end as §4.1: Water Salts and Finings under Other Consumables (no Acids), Whirlfloc in Finings, "Dextrose (Corn Sugar)", no Irish Moss, no Future Ingredients, the three Form fields gone (Yeast's stays); a second run changes nothing | MIG (same test); Playwright "categories" (API and Categories page) |
| Kept and logged: Irish Moss with a recipe line, a non-empty Future Ingredients, a stray at the top of Other Consumables | MIG "Irish Moss with a recipe line…" |
| A D65 lot with no product stops the migration, naming it | MIG "a D65 lot with no product stops the migration" |
| `down` refused while a product has no manufacturer; otherwise D62's shape | MIG "down: …" |
| `mix ecto.reset`, seeds and `mix rockcut.synthetic.setup` on a fresh database end in the migrated shape; the hop reference unchanged (28 lots, 409.6 lb); setup removes tagged D65 rows (a None product with its lot, a tagged subcategory, a tagged company) | Run by hand on a throwaway database (Stop 1 report) |
| Catalog lists per category and per Other Consumables child; another child gets the union (A10); sugars by form; default pack per unit; manufacturer required on grain and hops only; no contract unit for D65 | S1 "Catalog (§4.2)"; the category JSON's `catalog` |
| The manufacturer is optional on D65 products ("None"), required on grain and hops | S1 "the manufacturer…"; Playwright "a None salt product…" |
| Form required, from the category's (or child's) list | S1 "a form from the category's (or child's) list…" |
| Unit from the list; sugars by form; Dry in gal → 422 "Dry sugars are in lb"; grain and hops keep D62 (the API sets lb) | S1 "the unit comes from the list…"; HAT (D62); Playwright "sugars…" (the dialog locks Dry to lb, the API refuses gal) |
| The unit is fixed once the product has a lot | S1 "the unit is fixed once the product has a lot" |
| A second None product → "There's already a Calcium Sulfate (Gypsum) Powder with manufacturer None." (and "Whirlfloc T") | S1 "a missing manufacturer is one value…"; Playwright "a None salt product…" |
| `display_name` "… · None" with and without a product name; lists, JSON and Totals never print nil or an empty maker; Totals' manufacturer "None" | S1 "None, with and without a product name…"; Vitest `makerName`, `pickerName` |
| `each` whole: a lot's first movement and pack size, movements, Oldest first (2 + 1, never a fraction), counts total and by lot, offer pack sizes, receipts; "Whirlfloc T is counted in whole tablets" / "… in whole numbers" | S1 "each in whole numbers (§4.3)" (4 tests); Vitest `readQuantity`, `formatQuantity` in tablets; Playwright "Whirlfloc T reads tablets…" (dialog and API) |
| `unit_label` "tablets" for a Tablet `each`, in the API and the UI | S1; Vitest `unitLabel`; Playwright "Whirlfloc T…", 360 px |
| No Add field / Add subcategory on Fruits, Spices & Flavorings, Sugars and Extracts (UI hidden, API 422 on POST and on PUT moving a field there); Other Consumables takes a child, which gets the union lists | S1 "categories (A9, §4.1)"; Vitest `allowsChildren`, `isManagedCategory`; Playwright "categories" |
| The ingredient formula: optional, ≤ 40 characters | S1 "the ingredient formula" |
| A D65 product can't go on a contract line ("Contracts are for grain and hops") | S1 "contracts (decision 3)" |
| Strawberry: Purée (gal) and Whole (lb) with their own on hand; the duplicate refused | Playwright "Strawberry…" |
| Cinnamon (Ground, oz), Vanilla Extract (Extract, fl oz), no feature fields | Playwright "spices…" |
| 360 px: the fruit and Whirlfloc library cards and product pages, no sideways scroll | Playwright "at 360 px" |
| Stop 0 LEAD note 4: the library shows a loading state while the categories load | Playwright "Stop 0 LEAD note 4…" |
| D65 packs read by name in the pickers ("pail · 5 gal", "tub · 872 tablets") | Vitest `offerPackText`, `reorderOfferPack` |

**Stop 2: features, offers, totals** (plan Stop 2; spec §4.4, §4.5, §5 items 2, 4–6; the salts, sugars, fruit and finings amendments). ExUnit `rockcut_api/migrations/d65_features_and_pack_note_test.exs` ("MIG2"), `rockcut_api_web/controllers/d65_stop2_test.exs` ("S2"); Vitest `src/lib/d65Stop2.test.ts`; Playwright `regression/ingredients/d65-stop2.spec.ts` (brewer1; owner for Totals; breweryMgr for the contract dialog; floater, splitRole, bartender1, breweryDevice, brewer2 for the edges). Totals tests filter to the spec's own `[TEST-TEMP]` supplier. "Revert" marks a test seen failing with its fix taken out.

| Scenario | Coverage |
|---|---|
| Stop 2 item 0: O2 checks Add field on Yeast Strains; Fruits shows the note; a category page never flashes Add field while the category list loads | Playwright `owner` O2; `d65` "Stop 2 item 0…" (revert: the page read the list, not its own catalog) |
| Migration: Brix and the seven ions, extract at 2 decimals, `only_form`, Fruits' and Sugars' rows, `pack_note`; a second run changes nothing; down undoes it | MIG2 |
| Fruit Brix: a range on the product (either end blank, low above high refused, 2 decimals or over 100 refused); on the lot optional, never copied, 8.55 refused, outside marked (`outside_range`) | S2 "fruit Brix" (2 tests); Playwright "fruit" (typical 6.5–9 beside the box, 8.55 can't be saved, API 422) |
| Sugars: extract copied to the lot and editable, 2 decimals, 3 refused; Brix only on Liquid: a Dry lot sent a Brix → 422 on create, edit and Receive | S2 "sugars" (revert: `only_form`); Vitest `lotTypesFor`, `lotFeatureBasis`; Playwright "sugars" |
| Receiving into an existing lot # with Brix 8.5: 9.0 refused; 8.5 or nothing adds to it | S2 "receiving into an existing lot #" |
| Ions on a Water Salts ingredient: GET/PUT, cleared by nil; 422 for another ingredient, a non-ion, 2 decimals, over 1,000; read-only in the product and ingredient JSON | S2 "ions…" (revert: Water Salts only; revert: the value rules); Vitest `ionsText`; Playwright "Water Salts…" (dialog grid and formula, ingredient page, product page read-only) |
| The pack note: ≤ 40 characters, in offer and order JSON; read "tub · 872 tablets (5 lb)" on offers, order lines, Receive and To order | S2 "a note of at most 40 characters…" (revert); Vitest `offerPackText`, `reorderOfferPack`; Playwright "a mixed order…" (order page, To order) |
| Pack names per Other Consumables child (Water Salts bag/pail/tub; Finings jug/bottle/bag/tub; another child the union); the offer dialog lists them with the unit's default pack (gal → pail) | S2 "Water Salts takes…" (revert); Playwright "fruit" (offer dialog starts at pail) |
| Recipe lot label (A11): "Oregon Fruit Strawberry Purée · S-1 · 8.5 °Bx"; no Brix when the lot has none; grain unchanged | S2 "the recipe lot label" (revert) |
| `each` below 1: "at least 1 tablet" / "at least 1", never 0.01 (lots and movements) | S2 "each below 1" (revert); Vitest `minQuantity` |
| `inventory_on_hand` over the API returns its unit: `{11.5, "gal"}`; an ingredient with products in two units is refused | S2 "inventory_on_hand over the API" (revert: the controller dropped the unit); Playwright "fruit" |
| Totals → Inventory: a subtotal per unit, one line each, never added; one $ total; Copy keeps Unit; Grains view as D61 | S2 "Totals (§4.5)"; Playwright "a mixed order…" (owner, filtered to its supplier) |
| Totals → Orders: "2 bags · 6 boxes · 30 sacks · 1 tub"; the quantity column per unit (an all-lb range reads as D61) | S2 "Totals"; Playwright "a mixed order…" |
| A mixed order reads "39 of 40 packs"; Receive prefills extract (91) and makes a whole Whirlfloc lot (872) | Playwright "a mixed order…" |
| To order: Whirlfloc with 600 on hand and a minimum of 1 tub shows (0.69 tubs); a product with no stock reads "0 tablets" | Playwright "a mixed order…" |
| The contract dialog never offers a D65 product; the API refuses one | Playwright "the contract dialog…"; S1 "contracts" |
| Extract (now 2 decimals) still reads "81.5", "91.0" on grain screens | Vitest `formatFeature` |
| floater and splitRole use the new pages; bartender1 and breweryDevice get 403 on every D65 route (incl. ions) | Playwright "edges"; ExUnit `device_route_matrix_test` (ions routes classified) |
| Two people, one record: the second save of a fruit product gets the 409 and writes nothing | Playwright "two people, one record" |
| Slow network: a double-click on Save in Add lot, and on Receive, writes once | Playwright "slow network" (2 tests) |
| 360 px: the fruit product page, Add lot with Brix, the Whirlfloc count and Totals with mixed units have no sideways scroll | Playwright "at 360 px" |

**Stop 3: reference seed, `[SEED]` data, and §10 in full.** ExUnit `rockcut_api/seeds/d65_seeds_test.exs` ("SEED"), `rockcut_api_web/controllers/d65_stop3_test.exs` ("S3"); Vitest `d65Stop2.test.ts` (`perUnitLabel`); Playwright `d65-stop2.spec.ts` "§10 gaps closed in Stop 3". Every test that counts D65 rows filters to its own `[TEST-TEMP]` rows (or, in ExUnit, to the reference rows by excluding `[SEED]`/`[TEST-TEMP]`); no test edits or deletes a seeded reference row.

| Scenario | Coverage |
|---|---|
| The reference seed twice: 36 new ingredients (+ Dextrose (Corn Sugar) and Whirlfloc reused), 29 products, 30 offers, 26 priced, no lots; grain (44) and hop (27, 28 lots) counts unchanged | SEED "twice…"; `grain_seeds_test`, `hop_seeds_test` |
| Spot checks: Gypsum (CaSO₄·2H₂O, Ca 61.5, SO₄ 147.4, $32.00/bag, None), Anhydrous has no product, Strawberry (two offers, 6.5–9), Watermelon 12–12, Black Strap Molasses 81.95, Honey from Redstone, one Dextrose, Whirlfloc T "tub · 872 (5 lb)" $92.00, SoNature Lime (no Brix, no price), two Lemons, the ten spices | SEED "spot checks" |
| An edit on the screens sticks (formula, price) | SEED "an edit made on the screens sticks" |
| `[SEED]` Peach (gal), Rice Syrup Solids (lb), Fining Tablets (each): offer, price, minimum, one lot; setup twice recreates them | SEED "synthetic setup twice…"; run by hand on a throwaway database and the dev DB |
| Ions save with the ingredient in one transaction; a bad ion leaves the name unchanged; ions outside Water Salts make no ingredient | S3 (revert) |
| $ per unit is singular: "$0.1055/tablet" | Vitest `perUnitLabel` |
| §5.1: the Fruits list shows the Brix range, the Sugars list extract | Playwright `d65-stop2` "fruit", "sugars" |
| A products view (Grains, Hops, D65) shows a loading state until the products are in, not "No products" on every ingredient | Playwright `d65` "Stop 3: while the products load…" (revert) |
| G3/G6/G11's race (Stop 2 LEAD note 8): a goto right after a dialog's Cancel was aborted by the dialog's delayed `history.back()` (1 in 9 runs); it waits for the history entry now | Playwright `d62-fix-cycle-1` G3/G6/G11, 15/15 with `--repeat-each` |

**D65 §10 scenarios → layer** (spec §10; "gap" marks what isn't covered).

| §10 scenario | Coverage |
|---|---|
| Fruit: Strawberry with a maker, Purée (gal) and Whole (lb), each its own on hand; the duplicate refused | Playwright `d65` "Strawberry…"; S1 |
| Fruit: a pail · 5 gal offer; lots with Brix 8.5 and without; 8.55 refused | Playwright `d65-stop2` "fruit"; S2 |
| Fruit: a count of "2 pails 1.5 gal" | Playwright `d65-stop2` "fruit" |
| Fruit: `inventory_on_hand` `{11.5, "gal"}`; refused for the ingredient (mixed units) | S2; Playwright `d65-stop2` "fruit" |
| Sugars: Dextrose (Dry, lb, 91): extract copied and editable, no Brix | Playwright `d65-stop2` "sugars"; S2 |
| Sugars: Black Strap Molasses (Liquid, 81.95): extract copied, optional Brix | Playwright `d65-stop2` "sugars"; S2 |
| Sugars: Liquid in gal; the API refuses Dry in gal | Playwright `d65` "sugars…"; S1 |
| Spices: Cinnamon (Ground, oz, bag · 16 oz) and Vanilla Extract (Extract, fl oz, bottle · 32 fl oz), no features | Playwright `d65` "spices…"; `d65-stop2` "§10 gaps…" (the offers) |
| Other consumables, as brewer2: Calcium Chloride (Water Salts, Flake, lb), a liquid fining (fl oz, jug · 128); Whirlfloc T (tablets, tub · 872) | Playwright `d65-stop2` "§10 gaps…" (brewer2); `d65` "Whirlfloc T…"; S2 (per-child packs) |
| 2.5 Whirlfloc refused | Playwright `d65`; S1 |
| Whirlfloc under Finings, Irish Moss gone; Water Salts and Finings under Other Consumables; Future Ingredients gone | Playwright `d65` "categories"; MIG |
| Purchasing: a mixed order (grain, hop, sugar, Whirlfloc) "39 of 40 packs" | Playwright `d65-stop2` "a mixed order…" (a `[TEST-TEMP]` supplier, not BSG, so the seeded offers stay untouched) |
| Receive: extract prefilled, a whole Whirlfloc lot | Playwright `d65-stop2` "a mixed order…" |
| Whirlfloc minimum 1 tub with 600 on hand shows on To order | Playwright `d65-stop2` "a mixed order…" |
| The contract dialog doesn't offer Dextrose; the API refuses it | Playwright `d65-stop2` "the contract dialog…"; S1 |
| Totals as owner: per-unit subtotals (lb, gal, oz, fl oz, each) and one $ total; Copy's Unit column; the Grains view as D61; Orders "2 bags · 6 boxes · 30 sacks · 1 tub" | Playwright `d65-stop2` "a mixed order…" (lb, each) and "§10 gaps…" (fl oz); S2 (gal, oz, each, lb) |
| floater and splitRole: the new pages work | Playwright `d65-stop2` "edges" |
| bartender1: not in the nav, API 403; breweryDevice: every D65 route 403 | Playwright `d65-stop2` "edges" (API); `refusals` R1 (nav, D60); `device_route_matrix_test` |
| Two people, one record: the second save gets the 409, nothing written | Playwright `d65-stop2` "two people, one record" |
| Receive into an existing lot #: Brix 8.5 shows read-only; 9.0 → 422 | Playwright `d65-stop2` "§10 gaps…"; S2 |
| 360 px: the fruit product page, Add lot with Brix, the Whirlfloc count, Totals with mixed units | Playwright `d65-stop2` "at 360 px"; `d65` "at 360 px" |
| Slow network: a double-click on Save in Add lot and Receive writes once | Playwright `d65-stop2` "slow network" (2) |
| Add field and Add subcategory hidden on Fruits, Spices & Flavorings, Sugars and Extracts; the API refuses both; Other Consumables allows Add subcategory | Playwright `d65` "categories"; S1 |

**Gaps:** none of the §10 scenarios is uncovered. Two are covered at a narrower scope than written:
- **The mixed order isn't with BSG:** it uses a `[TEST-TEMP]` supplier so tests never write to the seeded BSG offers.
- **The spice offers are made through the API:** only the jug offer goes through the offer dialog.


### D65 lead decisions 1 — local QA fix cycle (`prompts/d65_lead_decisions_1.md`)

`F1` = ExUnit `d65_fix1_test.exs`; `V1` = vitest `d65Fix1.test.ts`; Playwright is `d65-fix-1`. **(revert)** = shown failing with the fix taken out.

| Gap | Coverage |
|---|---|
| 5, 7: a fractional `each` count (0.5 tub of 333) is refused, never rounded: "<product> is counted in whole tablets", Save disabled, nothing sent (Add lot, Count, Record movement); 0 says "Enter at least 1 tablet"; 0.5 pail of 5 gal still saves 2.5 | Playwright "gaps 5, 7" at desktop and 360 px **(revert)**, "Count and Record movement…"; V1. Receive takes whole packs only, so it can't make a fraction |
| 13: Delete Ingredient with a product: disabled with the reason; the API 422s; one without products deletes. A product on a contract line and an offer a contract line names: 422, not 500 | Playwright "gap 13"; F1 **(revert, the ingredient)** |
| 1, 10: a refusal in a tall dialog is scrolled into view and focused (FormDialog, every dialog) | Playwright "gaps 1, 10" at 1366×768 **(revert)** |
| 11: a lot's pack name is its category's (create, edit); grain keeps sack, hops box | F1 **(revert)** |
| 2: "Brix is entered on Liquid sugar lots, not on the product"; "Brix is only for Liquid sugars" | F1; `d65_stop2_test`, `d65-stop2` (wording) |
| 3: the default pack is in the category's list (a fl oz spice → bottle) | Playwright "gap 3"; F1 (offer and lot); V1 |
| 4: ions and Brix with one place on screens, labels and reopened dialogs ("Ca 72.0", "14.0 °Bx", "6.5–9.0") | Playwright "gap 4"; F1 (lot label); V1 |
| 6: "1 tablet", "−1 tablet", "1 tub 1 tablet" | Playwright "gaps 6, 8"; F1; V1 |
| 8: "tablets" on the order total, the Receive picker, a Totals line of only Tablet products ("each" for a mix); "Quantity · tubs of 333 tablets" | Playwright "gaps 6, 8", "gaps 5, 7"; F1 (order and inventory sums, the mix); `d65-stop2` |
| 9: Totals' Manufacturer filter has None | Playwright "gap 9"; F1 |
| 12: product names unique in any case (migration `20261121140001`); "None" refused | F1 |
| Decided: the form is fixed once a product has a lot (UI disabled, API 422) | Playwright "the form is fixed…"; F1 |
| Decided, Q13: the recipe lot picker on a D65 lot shows "· 8.5 °Bx" | Playwright "Q13" |

### D65 lead decisions 2 — QA recheck 1 leftovers (`prompts/d65_lead_decisions_2.md`)

`F2` = ExUnit `d65_fix2_test.exs`; `V2` = vitest `d65Fix2.test.ts`; Playwright is `d65-fix-2`. **(revert)** = shown failing with the fix taken out.

| Gap | Coverage |
|---|---|
| 8 (leftover): a count's pack reads "tubs of 872 tablets (5 lb)" on the order line in New order and the order edit dialog (also Add price and the quantity header, through `packSizeText`) | Playwright "gap 8" **(revert)**; V2 |
| 14: a disabled Delete Ingredient (and Delete Category) keeps its name; its reason is the tooltip and its `aria-describedby` | Playwright "gap 14" **(revert)** |
| 15: the duplicate refusal names the existing product in its stored spelling (create and rename; None and a manufacturer) | F2 **(revert)**; F1 (wording updated) |
| 16: −1 or 0 tablets says "Enter at least 1 tablet" as it's typed in Add lot and Record movement; Count (0 allowed) and decimal units keep "Enter 0 or more" | Playwright "gap 16" at desktop and 360 px **(revert)**; V2 |

### D65 lead decisions 3 — DEV QA fix cycle (`prompts/d65_lead_decisions_3.md`)

`F3` = ExUnit `d65_fix3_test.exs`; `V3` = vitest `d65Fix3.test.ts`; Playwright is `d65-fix-3`. **(revert)** = shown failing with the fix taken out.

| Gap | Coverage |
|---|---|
| 2: "Other manufacturer…" / "Other maltster…" keeps the product dialog and its input, opens every manufacturer company with a search box (keyboard: ArrowDown into the list, Enter picks); on a phone Back closes the list only; the pick saves (fruit and grain, Add and Edit) | Playwright "gap 2" × 4, desktop and 360 px **(revert)** |
| 3: Totals Copy: per-unit Total rows carry no $; the $ total is its own "Total value" / "Total <supplier> value" row (Inventory and Orders; grain-only and all-lb layouts unchanged) | Playwright "gaps 3, 4" **(revert)**; D61 Copy tests unchanged |
| 4: Copy's Unit is the label ("tablets") and counts are whole ("750") | Playwright "gaps 3, 4" **(revert)**; V3; `d65-stop2` (now "tablets") |
| 1: the Formula box only on Water Salts; the API refuses a new formula elsewhere (422), keeps a stored one, allows clearing | F3 **(revert)**; Playwright "gap 1" **(revert)** |
| 5: All Categories fits 360 px (Notes under the name, lot rows wrap) | Playwright "gap 5" **(revert)** |
| 6: before a quantity, the order summary counts the line's own pack ("0 pails · 0 gal · $0.00"), New order and Edit order | Playwright "gap 6" **(revert)**; V3 |

### D65 lead decisions 4 — DEV QA recheck 1 fix cycle (`prompts/d65_lead_decisions_4.md`)

`F4` = ExUnit `d65_fix4_test.exs`; `V4` = vitest `d65Fix4.test.ts`; Playwright is `d65-fix-4`. **(revert)** = shown failing with the fix taken out.

| Gap | Coverage |
|---|---|
| 8: a feature value must have its feature's shape, or 422 with nothing stored or cleared: a product's Brix takes `low` and/or `high` only (`{value}`, `{lo}`, `{}`, an extra key refused; a number is "a range"); a single value (lot Brix, extract) takes `value` with the entered pair only (`{low}` refused); an ion given as a map is "not a number". Leaving Brix out keeps it; `null` or both ends blank clears it | F4 product Brix, lot Brix and extract tests **(revert)**; F4 keep/clear and ion tests (pass either way: already the behaviour) |
| 7: before any line has an offer the summary counts "packs" ("0 packs · 0 lb · $0.00", "0 of 40 packs") with no supplier, a mixed supplier and in Edit order; a supplier whose offers are all sacks keeps "0 of 40 sacks" (D61) | Playwright "gap 7" **(revert)**; V4 **(revert)**; `purchasing.test` (D61 empty "sacks") unchanged |
| Timing: `test.slow()` on the three long D65 tests (`d65-stop2` mixed order and brewer2 spices/fl oz; `d65` Strawberry) | — |

## D64 — Yeast, brinks, harvests and cell counts (`specs/d64_yeast_harvests_spec.md`; `planning/d64_yeast_harvests_plan.md`)

**Stop 1: yeast products, strain types, pitch from a lot, gap 9** (plan Stop 1; spec §2 decisions 1–6 and 22, §4.1–§4.3, §4.6, §6.1–§6.2, the last paragraph of §6.4, §9, §11 and the Amendment). ExUnit `rockcut_api/migrations/d64_yeast_test.exs` ("MIG"), `rockcut_api_web/controllers/d64_stop1_test.exs` ("S1"), `rockcut_api/authz_yeast_settings_test.exs` ("AZ"), `rockcut_api/seeds/d64_seeds_test.exs` ("SEED"); Vitest `src/lib/d64Stop1.test.ts` ("V1"); Playwright `regression/ingredients/d64.spec.ts` (brewer1; breweryMgr for the settings; project `ingredients`). Its rows are a `[TEST-TEMP]` strain and lab of its own (`makeD65Ingredient(…, 'yeast')`); the seeded reference strains are only read; a strain type it adds is deleted in `afterAll`. **(revert)** = shown failing with the rule taken out.

| Rule | Coverage |
|---|---|
| Migration 1: `yeast_strain_types` seeded Ale, Lager, Brett, Lacto (once); `ingredients.yeast_strain_type_id`, a type in use can't be deleted (restrict) | MIG "up: …", "down … up again" |
| Migration 2: `ferm_temp_f` (32–100, 0 dp), `attenuation_pct` (0–100, 0 dp), `pitch_bbl` (0.5–60, 1 dp); Yeast Strains rows: temp and attenuation ranges on the product, none on lots; pitch size a value on Liquid only (`only_form`), copied, `lot_required`; a rerun gives the same rows | MIG "up: …" (the 0/1 booleans: caught a text "true"/"false" bug), "down … up again"; `copy_lot_specs_to_features_test` |
| Migration 3: the five old yeast fields deleted, another field kept and logged; WLP001 / Wyeast 1056 / WLP002 deleted when unused, kept and logged ("D64: kept …") otherwise; a yeast lot with no product stops it, naming the lot, nothing tidied | MIG "up: …", "stops, naming them …" |
| Migration 4: `inventory_movements.batch_id` (the plan's `ingredient_movements`), restrict | MIG "up: …"; S1 pitch tests |
| Yeast is managed: Dry / Liquid, `each`, packs brick / pitchable / case, a Dry offer or lot brick or case, a Liquid one pitchable or case, the default pack by form; a Liquid fining's `each` still reads `each` | S1 "Catalog (§4.1)", "offers and lots by form (§4.1)" (brick refused on Liquid, pitchable on Dry); V1 `unitLabel` |
| "bricks" / "pitchables" labels, singular for 1; the whole-number sentence names the code: "US-05 is counted in whole bricks" (lot, movement, offer pack size, Pitch); "at least 1 brick" | S1 "whole bricks and pitchables (§4.1)", pitch "whole bricks only …"; V1 units tests; Playwright "a yeast product needs …" (1.5 pitchables refused in Add lot) |
| The lab is required (no None), labelled "Lab"; the code (product name) is required; duplicates in any case refused | S1 "the lab is required …" **(revert)**, "the code …", "the same code …"; V1 `manufacturerLabel`, `noManufacturerAllowed`; Playwright "a yeast product needs …" (no None, nothing sent without lab or code), library "Lab" filter |
| Display "Chico Ale US-05 · Fermentis" (grain keeps "Rahr 2-Row"); pickers lead with it; the recipe lot label adds the lot and a Liquid lot's pitch size | S1 "reads 'Chico Ale US-05 · Fermentis' …", "a yeast lot's picker label …"; V1 `pickerName`; Playwright library + product page |
| Features: temp and attenuation ranges in bounds, low ≤ high; pitch size Liquid only ("Pitch size is only for Liquid yeast"), optional on the product, 0.5–60, 1 dp; a form change drops it | S1 "features (§4.3, Amendment 6)" |
| A Liquid lot needs its pitch size: copied from the product (sent or not), typed when the product has none, the lot keeps 10 while the product says 7; a Dry lot takes none and needs none | S1 "a Liquid lot needs its pitch size …", "a Dry lot takes no pitch size …" **(revert: the form filter in `check_required`)**; V1 `requiredLotKeys`, `lotTypesFor`; Playwright "a yeast product needs …" (prefilled 7, "Enter the pitch size", saved 10, product 7) |
| No Add subcategory or Add field on Yeast Strains (API 422); Grains still takes a child | S1 "no subcategory or field on Yeast Strains"; `d61_carry_over_test`, `d65_stop1_test` moved to Other Consumables; V1/`d65Stop1.test` `allowsChildren`, `isManagedCategory` |
| Strain types: listed by every Brewery member (`can_manage` false), written by Brewery managers and owners only (403 for brewer1 and splitRole); unique in any case; in use → rename or retire, delete refused (422); retired types stay on their strains but aren't a new pick; a type only on a yeast strain | S1 "strain types (A13)" (7 tests); Playwright "strain types: a manager adds, renames and deletes one", "… read-only for a brewer" |
| `Authz` `:yeast_settings`: read Brewery members and owners, manage owners and Brewery managers; no device; D31 boundary unchanged | AZ (parity table, device); `authz_boundary_test` |
| Every yeast route refuses a device (403) and a bartender | S1 pitch "a bartender and the brewhouse device …"; `device_route_matrix_test` (the 7 routes classified) |
| Pitch from purchased yeast: `used` movements naming the batch, Oldest first (2 + 1 over two lots) or a picked lot; batch required and existing (a wrong-type id is D55's "is invalid"); not in the future; whole and ≤ on hand, nothing written when refused; yeast products only | S1 "pitch from purchased yeast" (7 tests; "only yeast is pitched" **(revert)**); Playwright "Pitch 1 brick into a batch …" (nothing sent without a batch; "2 bricks" after; "→ <batch> · brew day" on the movement) |
| The batches a pitch names: every batch with its label ("Galactic #41"), open = not completed or dumped | S1 "the batches a pitch names" |
| Library: Strain, Lab, Code, Form, Type, Temp °F, Atten. %, on hand, suppliers $/brick; Form and Type filters | Playwright "the seeded strains read …" |
| Gap 9: an order line with no offer reads "Packs" / "$ / pack" (no supplier, mixed supplier, Edit order → Add line); a sacks-only supplier "Sacks" / "$ / sack"; a number typed first is kept; one helper with gap 7's summary | V1 "gap 9" (4 tests); Playwright "gap 9 …" **(revert: the old labels fail at "Packs")** |
| 360 px: the yeast library cards, a yeast product page, Pitch and the New order line have no sideways scroll | Playwright "at 360 px" |
| Reference seed: 3 labs, 11 strains with types, 11 products, 11 offers, 2 prices, no lots; the log line "D64 reference: 3 companies, 10 new ingredients, 11 new products, 11 new offers, 2 new prices", then 0 new; US-05 → Chico Ale (keeping its id); edits stick; `seeds.exs` seeds Chico Ale, no old fields or strains | SEED (3 tests); `grain_seeds_test` counts |

**Stop 2: brinks, records, counts, board tasks** (plan Stop 2; spec §2 decisions 7–9 and 16–21, §4.4, §4.5, §4.7, §5.2–§5.3, §6.3–§6.5, §7, §8). ExUnit `rockcut_api/migrations/d64_brinks_test.exs` ("MIG2"), `rockcut_api/yeast/rules_test.exs` ("RULES"), `rockcut_api_web/controllers/d64_stop2_test.exs` ("S2"; its brinks are TB…, never the seeded YB1–YB4), `rockcut_api/authz_yeast_settings_test.exs` ("AZ"); Vitest `src/lib/d64Stop2.test.ts` ("V2"); Playwright `regression/ingredients/d64-stop2.spec.ts` (brewer1, breweryMgr). Harvests have no route or screen until Stop 3: they're made through `Yeast.Harvests.harvest/2` in S2 and, for the browser check, by a `mix run` script with `[TEST-TEMP]` rows removed by id.

| Rule | Coverage |
|---|---|
| Migrations 5–10: YB1–YB4 seeded once, name unique in any case; one `in_brink` record per brink; one open Count / Clean task per brink and kind (a done one doesn't count); down / up | MIG2 (3 tests) |
| §5.3 from the batch's pitches: Mother → gen 1; one strain gen n → n + 1; one strain, several sources → max + 1 (Mother 0); two or more strains → co-ferment gen 1; a co-ferment alone → n + 1; a co-ferment + another strain → new co-ferment gen 1; nothing pitched → nil | RULES (one row per table line) |
| §5.3 harvesting on top: same set same gen unchanged; same set, other gen → the higher **(revert)**; different sets → co-ferment of the union, gen 1; the fold over `harvested` entries in id order; a refold after removing an entry | RULES |
| `harvest/2`: into an empty brink (record, strains, generation, Count task due the harvest day); refusals (0 lb, 3 dp, the future, no batch, a non-yeast product, gen 0, a retired brink), nothing written | S2 "harvest (context …)" |
| The has-yeast question; `on_top` adds to the one record (weight up, higher gen, sources listed) and leaves one Count task; a different strain makes a co-ferment | S2 "a brink with yeast asks first …", "on top with a different strain …" |
| "This brink is empty": the old record closes at 0 with "Emptied when the 11/22 harvest went in"; no dirty mark, no Clean task | S2 "'This brink is empty' …" |
| The dirty question; `dirty_ok` records, clears the mark, leaves Clean open | S2 "a dirty brink asks first …" |
| Pitch from a brink: lb ≤ on hand ("TB2 has 42 lb") **(revert)**, the entry keeps the strains and generation; batch required, not in the future, an empty brink refused; a stale `lock_version` is a 409 with nothing written; two people pitching the last lb: the second refused | S2 "pitch from a brink" (4 tests); V2 `readLb`; browser check (50 lb refused, 24 pitched) |
| Closing at 0 (pitch, dump, adjust to 0): `emptied`, `emptied_on`, dirty since that day, "Clean TB2" due that day | S2 pitch "the rest …", "dump …", "adjust …"; browser check (adjust to 0 → dirty, Clean YB2 on the board) |
| Adjust weight: an entry of the difference; the same weight and a minus refused | S2 "adjust 40 → 33 …" |
| Mark clean: refused on a clean brink; clears the mark and ticks the open Clean task | S2 "Mark clean …" |
| The task hook: ticking Clean on the Brewery board (the one `Tasks.complete` path, people and the device) clears dirty **(revert)**; un-ticking doesn't dirty again; ticking Count doesn't clean | S2 "ticking Clean TB2 on the Brewery board …", "ticking another task …"; browser check (tick Clean YB2 → YB2 clean) |
| Counts: Add count ticks Count; tomorrow, 0 cells, 101 %, 2 dp and an empty brink refused; in effect = latest on or before the day, ties to the last entered; one before the latest harvest still applies, marked, with Recount due | S2 "cell counts" (4 tests); V2 `countText`; browser check (Count ticks, Recount due goes) |
| A count is changed or deleted by its maker or a Brewery manager (not another brewer, 403), until a pitch dated on or after it (409) **(revert)** | S2 "changed or deleted by its maker …", "a pitch dated on or after …"; AZ `{:yeast_record, _}` table |
| Brink settings: everyone lists, managers and owners write (brewer1, splitRole 403); name unique in any case, ≤ 40; empty weight > 0, 2 dp; retire refused with yeast in it **(revert)**, an empty one retires and restores; delete only with no history | S2 "brink settings" (5 tests); Playwright "Yeast settings → Brinks …", "read-only for a brewer"; browser check (breweryMgr adds `[TEST-TEMP] YB5` 150 lb, retires it) |
| History: records newest first, entries and counts, who entered | S2 "history …" |
| Every new route refuses a bartender and the brewhouse device (403) | S2 "a bartender and the brewhouse device …"; `device_route_matrix_test` (14 routes) |
| The Brinks tab beside Strains: state, Co-ferment, gen, on hand, count, Recount due, sources, harvested; actions by state; the empty weight beside lb fields; cards and no sideways scroll at 360 px | Playwright "the Brinks tab …", "at 360 px"; V2; browser check (desktop and 360 px) |

**Stop 3: the Yeast harvest step, the batch page, un-check and Undo** (plan Stop 3; spec §2 decisions 10–17 and 19, §4.8, §5, §6.6, §8; lead items 1–8 of the Stop 3 brief). ExUnit `rockcut_api/migrations/d64_step_test.exs` ("MIG3"), `rockcut_api_web/controllers/d64_stop3_test.exs` ("S3"; its brinks are TB…), `rockcut_api/seeds/synthetic_test.exs` ("SYN"); Vitest `src/lib/harvest.test.ts` ("V3"); Playwright `regression/production/d64-harvest.spec.ts` ("PROD", project `production`), `regression/tasks/task-board-d64-harvest.spec.ts` ("BOARD", project `brewery-board`), `regression/ingredients/d64-stop3.spec.ts` ("ING", project `ingredients`). The Playwright rows are `[TEST-TEMP]` batches (a template of their own: Brew day, Yeast harvest day 7 and #2 day 8, Package) and `[TEST-TEMP]` brinks (`production/yeast.ts`), cleaned up newest entry first (Remove, un-check, counts), then the batches; a brink with history is retired, and `mix rockcut.synthetic.setup` deletes it (SYN). They never pitch purchased yeast into a batch they delete, never pitch from and count on one record, and never answer "This brink is empty" (S3 covers those). **(revert)** = shown failing with the rule taken out.

| Scenario | Coverage |
|---|---|
| Migration 11: `production_steps.yeast_outcome` and `yeast_note` | MIG3 |
| Migration 12: the not-retired "Yeast harvest" (any case) gets `yeast_harvest` and `built_in`; down puts it back; renamed or retired, it stops naming what it found ("Harvest yeast" (plain), "… (plain, retired)") with nothing changed (A10); pre-brew template and batch steps of that type are logged and kept | MIG3 (revert: the stop); `production_test` built-in list |
| `Generations.for_batch/1`: no pitches nil; a lot pitch is the Mother (gen 0 → gen 1); a brink pitch's snapshot (gen 2 → 3); a lot of another strain with it → co-ferment gen 1 | S3 (revert: Mother as 1) |
| A second pull from a batch with nothing pitched takes the first pull's strains and generation; pitches win over an earlier pull (builder's call, LEAD note) | S3 `Generations.defaults/1` (revert); BOARD 360 px |
| Preview: `needs_yeast` and `yeast` (brinks with state and empty weight, default brink, defaults, products); nothing written; any other step has neither | S3 "preview" |
| The default brink is where the batch's earlier pull went, while that record is still there; not once it's dumped | S3 (revert); PROD "from a brink pitch…" |
| No outcome → 422 `yeast_required`, a wrong one 422; nothing written | S3 (revert) |
| Harvested: in one transaction with the step (`production_step_id`, `batch_id`, `done_on` as the date, the note); Count due; done on another day → that day | S3 (revert: dumped written as a harvest); PROD "nothing pitched…" |
| The harvest's own refusals (no brink, over 10,000 lb, no strain) roll the check-off back | S3; PROD (no strain: "Pick the strain" before sending) |
| Yeast dumped: only `yeast_outcome` / `yeast_note` on the step; no brink, entry or task; the step dialog says "Yeast dumped · too much trub" | S3 (revert); PROD "Yeast dumped…" |
| The dirty question: 409 `yeast_question` `dirty` with "YB2 is marked as dirty, record harvest anyway?"; nothing written; Cancel keeps the dialog; Record anyway saves and clears the mark | S3 (revert: the body); PROD "a dirty brink…" |
| The has-yeast question: "… shows yeast in brink. Do you want to harvest on top or is this brink empty?"; Harvest on top adds to the record; This brink is empty closes the old one at 0 with no dirty mark or Clean task | S3; PROD "from a brink pitch…"; BOARD 360 px |
| Dirty and with yeast: dirty is asked first, then has-yeast | S3 |
| Who: a person who can't edit ingredients is refused (403; on a device `staff_code_not_allowed`), checked in the context | S3 "who … the context" (revert) |
| The device on the Gantt and the board with brewer2's code: recorded as brewer2, `device_id` on the entry, "· on Brewhouse tablet" in History and on the step | S3 (revert: `device_id`); BOARD "the brewhouse device…" |
| A bartender's code: "That staff code can't do this here", nothing written, not counted (six in a row, then a brewer's code works) | S3; BOARD |
| The linked Brewery task: the same check-off, preview and refusal | S3; BOARD "a person checks off…" |
| Un-check: allowed with nothing after (the entry goes, the record voids, the open Count task is deleted with a `deleted` event); refused after a count, a pitch, a dump or an adjustment with "YB2 has been pitched from or counted since this harvest. The harvest can't be un-checked." | S3 (revert: the call; revert: `locked?`); PROD "Mark not done…"; BOARD (on the board) |
| Un-check of a harvest on top: back to the brink's strains, generation and weight; the Count task stays while an uncounted harvest needs it | S3 (revert: `recount_needed?`) |
| Yeast dumped un-checks freely | S3 |
| Undo of the check-off: the harvest comes out; refused once counted (the same 409); Undo of an un-check refused ("Check it off again to record the harvest."); a Yeast dumped un-check is put back; `undo_not_yours` and expiry unchanged; from the device by the same code | S3 (revert: `yeast_flips!`); PROD "Undo of the check-off…", "Undo of Mark not done…" |
| The Harvest dialog: brink states ("YB1 · empty", "YB2 · 42 lb US-05 gen 2", "YB3 · dirty"), "YB2 empty: 148 lb" beside Yeast weight, strains and generation prefilled or asked (gen 1), the body, the questions, the snackbar | V3; PROD; BOARD |
| One press at a time: a double press on Save writes once | PROD "one press at a time" |
| The batch page's Yeast section: "38 lb from YB2 · US-05 gen 2", "2 bricks Chico Ale US-05, lot F123 · Mother", one line per pull with "(on top)", "Yeast dumped · <note>"; Brewery members only (403 bartender and device, 404 unknown) | S3 (revert: on top); V3 `pitchedText`, `pullText`; ING "the batch page…" |
| Remove on History: a pitch, dump or adjustment, the record's latest, by its maker or a Brewery manager (403 otherwise); not after a count; a harvest never (un-check its step); the "Emptied when …" adjustment never; a closing entry reopens the record (not with a newer record on the brink), clears dirty and deletes the open Clean task | S3 (revert: each of the six); ING "Remove…", "Remove refused…" (the API's sentence in the confirm) |
| `can_remove` per viewer in History (the maker and a manager see Remove, brewer2 doesn't) | S3; ING |
| New routes refuse a device | `device_route_matrix_test` |
| `[TEST-TEMP]` brinks go with their records and tasks in the synthetic clean-up; others stay | SYN (revert) |
| 360 px: the Harvest dialog with the has-yeast question, the batch page's Yeast section | BOARD "at 360 px"; ING "at 360 px" |

**Stop 4: `[SEED]` data, the batch-delete fix, the §13 sweep** (Stop 4 brief items 1–4). ExUnit `rockcut_api_web/controllers/d64_stop4_test.exs` ("S4"), `rockcut_api/seeds/d64_seeds_test.exs` ("SEED", the synthetic `[SEED]` yeast); Playwright `regression/ingredients/d64-scenarios.spec.ts` ("SCEN", project `ingredients`, lean: no tank or template of its own; the one batch purchased yeast was pitched into is left for `setup`, which releases the link), plus the Stop 3 files. **(revert)** = shown failing with the rule taken out.

| Rule | Coverage |
|---|---|
| A batch with yeast pitched into it (a lot movement, a brink `pitched` entry) or harvested from it is refused with "<label> has yeast pitched into it or harvested from it. Remove those first." (422), nothing changed, on every delete path: the production schedule's delete, the batches page, Undo split (its parts), the Undo of a Plan | S4 (one per path, each **(revert)**; the brink entries **(revert)**); PROD "Stop 4: Delete planned batch is refused…" (the sentence in the batch dialog) |
| Totals → Inventory keeps bricks and pitchables in their own subtotals (both `each`), as tablets are | S4 "Totals…" **(revert)**; SCEN "purchasing…"; `d65-stop2`, `d65-fix-1` (`totals-inventory-total-tablets`) |
| Synthetic `[SEED]` yeast: `[SEED] Dry Ale` SD-1 and `[SEED] Liquid Ale` SL-1 (7 bbl), each with an offer, a minimum and a lot; Galactic #40's Yeast harvest due today, not done; Enos #41's done 3 days ago, 42 lb of `[SEED] Dry Ale` gen 2 in YB2, counted that day; YB3 dirty with open "Clean YB3"; setup twice gives the same, with no piled-up brink tasks | SEED "setup twice…" (**(revert)**: the seeding, the tagged records, the tagged tasks); `mix rockcut.synthetic.setup` ×2 on the dev DB |
| A QA pitch from a reference lot into a `[SEED]` or `[TEST-TEMP]` batch doesn't stop setup (the link goes, the stock stays); `[TEST-TEMP]` brinks go | SEED "a QA pitch…" **(revert)**, "cleanup_temp: a [TEST-TEMP] batch…" **(revert)**; SYN |
| The e2e tsc config is clean | `tsc -p tsconfig.e2e.json` |

**Spec §13 → tests** (every persona scenario; "S1/S2/S3/S4" ExUnit, "PROD/BOARD/ING/SCEN" Playwright as above, "d64" `regression/ingredients/d64.spec.ts`, "d64-stop2" its Stop 2 file).

| §13 scenario | Coverage |
|---|---|
| brewer1 adds Fermentis (the lab) and orders through BSG as the supplier | S1 "the lab is required…"; d64 "a yeast product needs its lab and code…"; SCEN "purchasing…" (a lab that's also the supplier) |
| The strain with product US-05, Dry, temp 59–75 °F, attenuation 78–82 % | S1 "features (§4.3…)"; d64 library and product page |
| A brick offer at $X | SCEN "purchasing…" ($76.99 a brick); SEED (offers and prices) |
| Order 4 bricks and receive them: on hand "4 bricks" | SCEN "purchasing…" (Receive on the order page) |
| Recording 1.5 bricks is refused | S1 "whole bricks and pitchables"; d64 (1.5 refused in Add lot) |
| brewer2 adds WLP001 Liquid with pitch size 7 bbl; a lot at 10 bbl: the lot keeps 10, the product says 7 | S1 "a Liquid lot needs its pitch size…"; d64 "a yeast product needs…"; SCEN "purchasing…" (lot at 10) |
| To order shows US-05 under its minimum | SCEN "purchasing…" (4 bricks under 5) |
| Totals lists bricks and pitchables in their own subtotal | S4 "Totals…"; SCEN "purchasing…" |
| Gap 9: "Packs" / "$ / pack"; a sacks-only supplier "Sacks" | V1; d64 "gap 9…" |
| Mother → gen 1: Pitch 2 bricks into #41 from the product page; check off #41's Yeast harvest on the Gantt into YB1, 30 lb, "good slurry": the dialog fills gen 1 | SCEN "Mother → gen 1 → gen 2…"; S3 `for_batch` (Mother gen 0) |
| YB1 shows 30 lb gen 1; "Count YB1" due on the board | SCEN; PROD "nothing pitched…" (Count due); S2/S3 |
| Add count 1,200 M/mL, 92 %: the Count task ticks | SCEN; S2 "Add count ticks…" |
| Pitch 30 lb from YB1 into #44: empty and dirty, "Clean YB1" due; #44's harvest defaults to gen 2 | SCEN; S2 "the rest…"; S3 |
| Second pull: defaults to the first brink; "YB2 shows yeast…" → Harvest on top adds 12 lb; the batch page shows both pulls; YB2 one record | PROD "from a brink pitch…"; ING "the batch page…"; S3 |
| Same strain, other generation: #47 (US-05 gen 4) onto YB2 (gen 2) → gen 4, from #44 and #47 | SCEN "the same strain at another generation…"; RULES; S2 |
| Different strains in a brink: WLP002 gen 1 onto US-05 gen 4 → "Co-ferment: US-05 + WLP002 · gen 1" | S2 "on top with a different strain…"; RULES; S3 (un-check of it) |
| Different strains pitched into a batch → co-ferment gen 1; repitched and harvested again → the same co-ferment, gen 2 | SCEN "co-ferment…"; S3 `for_batch`; RULES |
| The brink was really empty: "This brink is empty" closes the old record at 0 with the note; no Clean task | S2 "'This brink is empty'…"; S3 "This brink is empty…" |
| A dirty brink: "YB1 is marked as dirty, record harvest anyway?" → Record anyway: saved, not dirty, "Clean YB1" still there | PROD "a dirty brink asks first…"; BOARD 360 px; S2; S3 |
| Dump brink "infected": empty, dirty, "Clean YB2" added | SCEN "the Brinks tab…"; S2 "dump…" |
| Adjust weight 40 → 33 with a note; adjusting to 0 empties it | SCEN "the Brinks tab…" (33); S2 "adjust 40 → 33…" (0) |
| Ticking "Clean YB2" on the board clears dirty; Mark clean does too and ticks the task | S2 "ticking Clean TB2 on the Brewery board…" **(revert)**, "Mark clean…"; SCEN "the Brinks tab…" (Mark clean) |
| Counts 11/18 and 11/21: a pitch dated 11/20 uses 11/18, one dated 11/22 uses 11/21 | S2 "the count in effect…" |
| After a harvest on top, the earlier count still shows "· before the … harvest · Recount due" | SCEN "a count before the latest harvest…"; S2; V2 `countText` |
| A count dated tomorrow is refused | S2 "refusals: tomorrow…" |
| Yeast dumped "too much trub": no brink change; the batch shows "Yeast dumped · too much trub" | PROD "Yeast dumped…"; ING "the batch page…"; S3 |
| Un-checking a harvest with nothing after it: the entry goes, the brink is empty, the Count task is gone | PROD "Mark not done…"; S3 |
| Un-checking refused after a count or a pitch (409, the sentence); Undo refused the same way | PROD "Mark not done…", "Undo of the check-off…"; BOARD; S3 |
| breweryDevice with brewer2's code: the harvest "· on Brewhouse tablet" | BOARD "the brewhouse device…" (a `[TEST-TEMP]` brewer's code, as D50); S3 |
| breweryDevice: every yeast route 403 | `device_route_matrix_test`; S1/S2/S3 |
| A bartender's valid code: "can't do this here", nothing written | BOARD; S3 |
| bartender1: no Yeast in the nav; the API 403 | SCEN "bartender1…"; S1/S2 |
| brewer1: brink settings read-only | d64-stop2 "a brewer sees the brink settings read-only" |
| breweryMgr / owner: add YB5 with 150 lb, rename, retire while empty | d64-stop2 "Yeast settings → Brinks…"; S2 "brink settings" |
| Retiring YB2 with yeast in it is refused | S2 "brink settings" **(revert)** |
| Two people pitch the last 20 lb: the second refused, nothing written | SCEN "two people…"; S2 "two people pitch the last 20 lb…" |
| 360 px: the Harvest dialog (both questions), the Brinks tab, Pitch, Add count, the batch page: no sideways scroll | BOARD "at 360 px" (has-yeast, dirty); d64-stop2 "at 360 px"; SCEN "at 360 px"; ING "at 360 px" |
| Slow network: a double press on Save in the Harvest dialog, Pitch and Add count writes once | PROD "one press at a time…"; SCEN "a double press on Pitch and on Add count…" |

**Local QA fix cycle** (lead decisions 3–5; `stepwise_results/d64_local_qa_report.md`). ExUnit `rockcut_api_web/controllers/d64_local_qa_test.exs` ("LQA"), `d64_seeds_test` ("SEED"); Vitest `src/lib/d64LocalQa.test.ts` ("VL"); Playwright `regression/ingredients/d64-local-qa.spec.ts` ("LQ"), `regression/production/d64-harvest-touch.spec.ts` ("TOUCH"). Every row is **(revert)**.

| Gap | Coverage |
|---|---|
| 1 yeast product labels (no toggle, one $/brick per table, "brick · 1 brick") | VL `packIsUnit`; LQ "gap 5: … gap 1" |
| 2 History direction, "Adjusted −7 lb (40 → 33)" | VL `entryAmountText`; LQ "gaps 2 and 9" |
| 3 a pitch or count before the first harvest (add, edit a count; same day, on top later and earlier) | LQA "gap 3"; VL `beforeHarvestText`; LQ "gap 3" |
| 4 closing at 0 deletes the open Count task; Remove brings it back with its day; an empty brink is never due | LQA "gap 4" |
| 5 a lot pitch taken back (maker or manager; not after a count of the product; pitches only), product page and batch page | LQA "gap 5"; LQ "gap 5" (2) |
| 6 the Gantt, the Harvest dialog and both questions at 360 px with touch | TOUCH (2) |
| 7 un-check / Undo after "This brink is empty" restores the old record (Gantt, board, device) | LQA "gap 7"; LQ "gap 7" |
| 8 a harvest into a dirty brink: un-check / Undo puts the mark back unless it was cleaned since | LQA "gap 8" |
| 9 `can_remove` is the API's own rule | LQA "gap 9"; LQ "gaps 2 and 9" |
| 10 un-ticking the latest Clean task dirties an empty brink | LQA "gap 10"; S2 "ticking Clean TB2…" |
| 11 deleting the count that ticked Count opens it again | LQA "gap 11" |
| 12 renaming a brink renames its open tasks | LQA "gap 12" |
| 13 a brand with batches or recipes isn't deleted, and says why | LQA "gap 13"; LQ "gap 13" |
| Decisions 6: a retired brink's closing entry isn't removed ("YB2 is retired. Restore it first.", `can_remove` too); an un-check or Undo that would reopen a record there is refused | LQA "a retired brink" (4) |
| Decisions 6: Adjust and Dump dated before the first harvest | LQA "Adjust and Dump…"; LQ "gap 3" (Adjust's dialog) |
| Decisions 6: the offer hint reads as a saved offer, "brick · 1 (5 lb)" | LQ "gap 5: … gap 1" |
| 15 (decisions 7) Edit and Delete on a count in History, shown exactly when the API allows | LQA "gap 15"; LQ "gap 15" |
| 16 "This brink is empty" with an earlier day: the closing adjustment isn't before the old record's entries; un-check restores | LQA "gap 16" |
| 17 a split's part counts its parent's pitches (dialog, default brink, batch page "into #73"); the parent's harvest as the fallback | LQA "gap 17"; vitest `harvest.test.ts` `pitchedText`; LQ "gaps 17, 20 and 21" |
| 18 a Clean or Count task that opens again takes the brink's name now, unless retitled | LQA "gap 18" |
| 19 a has-yeast answer about yeast that changed is asked again with the brink now; nothing written; old clients asked again | LQA "gap 19"; vitest `brinkAnswer`; d64-harvest "gap 19" |
| 20, 21 the batch page's delete of a part or of a batch with parts is refused in Production's words; no other key holds a batch | LQA "gaps 20 and 21"; LQ "gaps 17, 20 and 21" |
| 22 (decisions 8) the batch page's title and delete question name a part "#44.1" or a planned batch, never null | LQA "gap 22"; LQ "gaps 17, 20 and 21" |
| 23 counts carry `lock_version`: a stale, missing or malformed one on Edit or Delete → 409, nothing written; the dialog keeps its input, History refetches, reopening has the change | LQA "gap 23"; LQ "gap 23" (two sessions) |
| 24 adding, deleting or re-dating a count settles the Count task one way; a note edit leaves it (an un-tick by hand sticks); an emptied record's count decides what Remove or an un-check brings back | LQA "gap 24"; LQ "gap 24" |
| 16 (decisions 8) the closing adjustment isn't before the old record's latest count | LQA "gap 16: … dates past a count" |
| 25 (decisions 9) Edit, Delete or Remove of a count, entry, lot pitch, brink or strain type that's gone says so in a sentence instead of "Not found", and the screen behind refreshes; a harvest into a deleted brink | LQ "gap 25" (5: Edit, Delete and Remove one test each since D74 Stop 6); LQA "gap 25" |
| Obs.: an empty strain list, generation over 999, `[TEST-TEMP]` strain types | LQA "observations"; VL; SEED |

## D63: Foundations for recipes

Spec `docs/current_work/specs/d63_foundations_spec.md`. Playwright `regression/ingredients/d63-stop-0.spec.ts` ("S0") unless named; rows marked **(revert)** were run with the fix reverted and failed.

**Stop 0 (carry-ins, §3)**

| Item | Coverage |
|---|---|
| 6260 Back at 360 px closes Dump brink and Mark clean; the next Back leaves the page | S0 "Dump brink and Mark clean…" **(revert)** |
| 6260 from Brink History, Back closes only Remove / Delete count, then History | S0 "from Brink History…" **(revert)** |
| 6260 Back does nothing while the confirm is in flight (twice), and nothing is left behind | S0 "while Remove is in flight…" **(revert** of the guard alone**)** |
| 6260 Remove pitch on the batch page | S0 "Remove pitch on the batch page…" **(revert)** |
| 6260 Back never runs a second answer (`onCancel`) | S0 "the second answer…" **(revert**; and with Back wired to the answer**)** |
| 6260 a confirm that deletes and navigates lands there: batch, brand, recipe, ingredient, product, category | S0 "as breweryMgr: deleting (…)" (6) **(revert** fails at the Back step before the landing check**)** |
| 6260 the Idea card's Discard and Delete for good close the card, which navigates (from the board: `navigate(-1)`; from a link: replace) | `ideas/boards-scenarios` "D63 at 360 px…" (2) **(revert** of `afterBackCloses` alone, and of 6260**)** |
| 6260 the board's, Daily items' and out-of-service confirms keep one Back entry (their own hooks removed) | S76 tests in `task-board-phone`, `task-board-daily-items`, `production/out-of-service` |
| 6260 a real phone's Back gesture | **manual-only** (Playwright's `goBack()` is a history back) |
| 6261 a voided record with no entries isn't listed; one with entries is | ExUnit `d64_local_qa_test` "D63 (6261)" (2; the first **(revert)**); S0 "6261…" **(revert)** |
| 6262 one helper (`sumByUnit`) for New order and the order page; tablets too | Vitest `d63Stop0.test.ts` **(revert** to one `each` sum**)**; S0 "6262…" **(revert)** |
| 5911 S16 steps a week at a time, each week loaded (`openScheduler`) | `d58/sweep` S16 (not provable by revert: the old steps pass locally too) |

**Stop 1 (catalog, §5)**: ExUnit `rockcut_api/migrations/d63_catalog_test` ("MIG": D64's released seeds on a database of its own, the four migrations run for real, then the seeds), `rockcut_api_web/controllers/d63_units_test` ("UNITS"); Vitest `d63Stop1.test.ts` ("V1"); Playwright `regression/ingredients/d63-stop-1.spec.ts` ("S1"; the seeded rows read only).

| Item | Coverage |
|---|---|
| §5.1 Finings renamed in any case, by the parent's key; a Process Aids already there stops it; a Finings elsewhere isn't touched; the seeds don't double a lower-case one | MIG "Process Aids" (4) **(revert**: duplicate stop, case, parent key; Finings back in `seeds.exs`; not the lower-case guard**)**; S1 "lists Whirlfloc T…" |
| §5.1 `Catalog` knows Process Aids and Finings; g and mL only there (refused on salts, spices, fruit, sugar; kg and ml refused) | UNITS "where g and mL are" **(revert)**; `d65_stop1_test` |
| §5.1 pack sizes 250 g, 1,000 g, 1,000 mL, 10,000 mL; 10,000.01 refused on offers and lots; usual packs (g bag, mL bottle) | UNITS "pack sizes" **(revert** of each limit and the packs**)**; S1 "a g product…" |
| §5.1 quantities to 0.01, refusals and counts in g / mL, packs + unit | UNITS "quantities"; V1 |
| §5.1 order, receive ("2 bags", 500 g), cost per unit, To order, Totals with g and mL subtotals | UNITS "ordered, received…" **(revert)**; V1; S1 "2 bags of zinc…" |
| §5.1, §5.2 the new rows; an existing row, and EKG with any lot, left alone | MIG "the new rows", "a row already there…" **(revert** of the lot rule**)**; `hop_seeds_test`, `d65_seeds_test`, `grain_seeds_test`; S1 "seeded rows" |
| §5.3 each value corrected; each changed by hand left and logged; one removed not put back; lots and other makers' products untouched | MIG "values" (5) **(revert**: old-value, none and maker guards**)** |
| §5.4 the product moves with offer and price; left with a lot, when Anhydrous has one, or when it isn't the seeded one; no second product from the seeds | MIG "calcium chloride" (4) **(revert**: the lot and Anhydrous guards, and the seed; not the "isn't the seeded one" guard**)**; S1 |
| §5.5 split with movements, alpha, cost and prices; six ways of not being as seeded; renamed by hand; an order or contract line (rename only); the seeds never add a second lot | MIG "Pink Boots" (10) **(revert**: the lots, offers and lines guards, the price copy, `ingredient_id`, the seed's two; not the second-product or '24-there guards**)**; S1 |
| §5.6 from D64, the seeds twice: the second adds 0, nothing comes back or doubles; an empty database: the migrations do nothing, and its catalog ends the same | MIG "from D64's data" (5) and its `setup` **(revert**: Finings, Hydrous's product, DME, Pilsner moisture put back**)** |
| A top row's actions stay on the right when they wrap | `ui/d52` "the top row" **(revert)** |
| TaskBoardTest not async ("Database busy") | seed 537802: 9 failed before, 0 after |
| Stop 2 item 0a: at 360 px the top row's actions are where they were before 17c166a on all seven pages; at 1440 px as Stop 1 left them | `ui/d52` "the top row at 360 px…" **(revert** to `ml: 'auto'` at every width**)**, "the top row…" **(revert** of the margin**)** |

**Stop 2 (hop use lists, §4)**: ExUnit `rockcut_api_web/controllers/d63_use_order_test` ("USE"), `rockcut_api/migrations/d63_catalog_test` "the use order's backfill" ("BACK"; D64's fixtures), `device_route_matrix_test`, `authz_parity/brewing_test`; Vitest `d63Stop2.test.ts` ("V2"), `saveQueue.test.ts` ("Q"); Playwright `regression/ingredients/d63-stop-2.spec.ts` ("S2", its own `[TEST-TEMP]` hops).

| Item | Coverage |
|---|---|
| §4.1 backfill: received date, crop year, id; per variety and form, across makers; by key, children too; a placed lot kept, a rerun adds at the end; an empty database | BACK (3) **(revert** of each**)** |
| §4.1 a new lot is max + 1 in its own write: Add lot, receiving, `Brewing.create_ingredient_lot`, the hop and D63 seeds; four at once; none outside Hops; not settable | USE "a lot's place"; BACK; S2 "a lot added…" **(revert** of each path but the synthetic seed, whose lots aren't hops**)** |
| §4.1 changes of list: a lot's product, a product's ingredient, an ingredient's category; a product's form stays fixed; another maker's same form doesn't move | USE "a lot's place" **(revert** of each**)**; S2 "a product moved to another hop…" |
| §4.1 receiving into, counting, using and expiring move nothing; a lot at 0 keeps its place | USE **(revert** of the place kept at 0; the rest has no code to revert**)**; S2 "a lot added…", "hidden by default…" |
| §4.2 GET; a null position crashes nothing; `Inventory.use_order` | USE "reading" **(revert)** |
| §4.2 PUT: 422 for a foreign, repeated, missing, unknown or used-up lot and bad params; gaps kept, shared or null places numbered | USE "reordering" **(revert)** |
| §4.2 `version`: 409 when a lot was reordered, added, used up, back or deleted; two at once; not for an edit or a partial use | USE **(revert** of the check and of the stock part; the positions in the hash are not provable alone, the order is in it too**)**; S2 "brewer2 moves from a stale list", "a lot added / used up meanwhile" **(revert** of the refetch**)** |
| §4.3 outgoing kinds and count shortfalls in use order, that maker's lots only, Expired skipped; overages and "no change" on the newest by date then id; grain and yeast unchanged | USE "allocation" **(revert** of each: use order, every category, last of the list, id only, the tie, all expired**)**; S2 "using and counting" |
| §4.4 drag, arrows, keyboard; In use; T90 and Cryo apart; same for brewer2 | S2 "the list"; V2 **(revert**: In use and Expired**)** |
| §4.4 Record movement and Count wording, hops only (the lot dialog's Expired too) | S2, V2 **(revert** both ways**)** |
| §4.4 Hide used-up lots: per account, default on, Hops list and hop page; a failed save says so | USE, V2, S2 "Hide used-up lots" **(revert)** |
| A second move before the first save answers; a failed save puts the old order back | Q, S2 "two brewers, and a slow or broken network" **(revert**: the queue, the hold, the reset, the version carried, the waiting save**)** |
| §7 Brewery members, managers, owners; office1, bartenders, every device 403 | USE "who", the matrix and parity suites, S2 "office1…" (the controller's own `Authz` check is behind the `:brewery` scope: not provable by revert) |
| 360 px: full-width rows, arrows on screen, long-press drag, no sideways scroll | S2 "at 360 px" |
| a real phone's long-press | **manual-only** |
| PurchasingSchemasTest not async | item 0b, test code only |

**Stop 3 (brewery settings, the `[SEED]` hop; §6, §9)**: ExUnit `rockcut_api_web/controllers/d63_brewery_settings_test` ("SET"), `rockcut_api/migrations/d63_brewery_settings_test` ("SETMIG": a database of its own, real connections), `seeds/hop_seeds_test` ("HOPS"), `device_route_matrix_test`; Vitest `d63Stop3.test.ts` ("V3"); Playwright `regression/ingredients/d63-stop-3.spec.ts` ("S3"; the one settings row is put back through the API after each test).

| Item | Coverage |
|---|---|
| §6.1 the starting values, on the migration's row and on one made by the first read or write; the database takes one row | SET "the row", SETMIG **(revert**: the recreate, a starting value, the check**)** |
| §6.1 first reads at once make one row | SETMIG **(revert** of `on_conflict`**)** |
| §6.1 every limit, inclusive, both ends of each; empty, text, comma, exponent; decimals refused, not rounded; the three equations | SET "limits" **(revert** of each**)**; V3; S3 "250, text…" **(revert)** |
| §6.1 zinc stored per bbl, shown, typed and refused per 8 bbl; zinc and Clarity Ferm kept when not changed | SET "a save"; V3; S3 "equations, and zinc…", "opening and saving…" **(revert** of the scale and of sending every box**)** |
| §6.2 a stale `lock_version` is 409 with a sentence and the current values; missing refused; checked in `BEGIN IMMEDIATE` | SET "the version", SETMIG "saves at once…" **(revert** of each**)** |
| §6.2 `updated_by` from the session; nothing different isn't a change | SET "a save" **(revert)** |
| §6.2, §7 each column: members read, managers and owners edit, others neither; the brewhouse device reads with no code and its PUT is 403 with a manager's; other devices neither | SET "who", the route matrix **(revert** of each `Authz` rule, the PUT's scope and the PUT's check; the GET's own check is behind the `:brewery` scope: not provable alone**)**; S3 |
| §6.2 the page: groups, both lines, nav, device's nav, no Edit for viewers; everyone else Home; old `/settings` redirects kept | S3, `ui/d52` "nav: …" **(revert)** |
| §6.2 "Last changed by … on …"; none before anyone has | SET; V3; S3 **(revert)** |
| §6.2 two editors: the sentence, the current values, the typing kept, Save and Edit still usable | V3; S3 "two editors…" (2) **(revert)** |
| a double-click on Save writes once (slow network) | S3 (the gate is `FormDialog`'s, not reverted here) |
| 360 px: no sideways scroll; Back closes Edit and stays on the page | S3 "360 px…" **(revert** of `phone`**)** |
| §4.4 A9: the switch and the packs / total toggle don't touch each other, kept after a reload | SET "the account's ingredient settings" **(revert)**; S3 "the switch and…" |
| §9 the `[SEED]` hop: one form, three lots, two makers, one used up, one expired; a second setup is the same; never from the seeds in prod | HOPS **(revert** of each lot's part and the tag**)**; S3 "the [SEED] hop" (read only) |
| counts that gained the `[SEED]` hop | `grain_seeds_test`, `d65_seeds_test`, `hop_seeds_test`, `d63_catalog_test` |

**§12 → tests** (Stops 0–3)

| Scenario | Test |
|---|---|
| Stop 0: Back on Dump brink, Mark clean, Remove pitch; from History → Remove; a confirm that navigates | S0; a real phone's Back gesture: **manual** (Playwright's `goBack()` is a history back) |
| Stop 0: a voided empty record; 20 bricks and 12 pitchables | S0 "6261…", "6262…" |
| Use order: received-date order, drag to the top, kept, "In use", same for brewer2 | S2 "the list" |
| Use order: arrows at 360 px, keyboard | S2 "at 360 px", "the list"; a long-press on a real phone: **manual** (touch is simulated) |
| Use order: add a lot (end), receive into one (stays) | S2 "a lot added…" |
| Use order: Record movement "In use order", spill, a lot by hand; Count short and over | S2 "using and counting"; USE "allocation" |
| Use order: expired skipped; used up hidden, shown per account, back in place | S2 "Hide used-up lots"; S3 "the [SEED] hop" |
| Use order: two brewers | S2 "two brewers…" |
| Use order: grain as before; office1 and the device 403; T90 and Cryo apart | USE; S2 |
| Catalog: Process Aids, zinc ordered, received, counted, subtotals | S1; UNITS |
| Catalog: EKG, calcium chloride, Pink Boots | S1 (read only); MIG |
| Catalog: seeds twice; a value edited first is left | MIG |
| Settings: brewer1 sees, no Edit; breweryMgr 1.5 and "Last changed by"; owner edits | S3 |
| Settings: two editors | S3 "two editors…" |
| Settings: 250, text, a comma decimal | S3 "250, text…" |
| Settings: the brewhouse device; bartender1, office1, a Taproom device | S3; SET "who" |
| Release: Matt's prod checks (§9) | **manual** (prod) |

**Fix cycle 1 (local QA)**: Vitest `d63Fix1.test.ts` ("VF1"), `d63Stop2.test.ts` ("V2"); Playwright `regression/ingredients/d63-fix-1.spec.ts` ("F1", 1366 and 360 px).

| Item | Coverage |
|---|---|
| Gap 1: Count says the extra goes onto the newest lot that isn't expired (hops, and the rest) | V2 "only a hop reads…" **(revert** of each**)**; S2 "Count…", "a grain still says…" |
| Gap 3: Back after deleting a product, ingredient, batch, brand, recipe or category says not found (an order can't be deleted) | F1 "Back after deleting (…)" (12) **(revert)** |
| Gap 3: the page isn't read again, and doesn't say not found, on its way out | F1 the same **(revert** of the skipped refetch on product; of the wait on brand**)**; VF1 "waits until…", "stops watching…" **(revert)** |
| Gap 3: a row someone else deletes keeps the open form, though its read answers 404 | F1 "a product someone else deletes…" (2) **(revert)** |
| Gap 4: the pack note's example: tablets and other counts, and a brick; none on weights, volumes, pitchables or cases of them | VF1 "the pack note hint" **(revert)** |

**Fix cycle 2 (local QA recheck 1)**: Playwright `regression/ingredients/d63-fix-2.spec.ts` ("F2").

| Item | Coverage |
|---|---|
| Saving a product (1366 and 360 px), ingredient, offer or lot (both lot dialogs) someone else deleted says "This … was deleted, so it can't be saved."; the dialog and the typing stay | F2 (6) **(revert)** |
| A missing supplier, maker, ingredient, category, strain type or product named in those saves is a 422, so it never reads as the row being deleted | F2 "a missing supplier…" (the API's own answers; nothing to revert) |

## D68: Recipes

Spec `docs/current_work/specs/d68_recipes_spec.md`; plan `docs/current_work/planning/d68_recipes_plan.md`. Playwright `regression/ingredients/d68-stop-0.spec.ts` ("S0") unless named; rows marked **(revert)** were run with the fix reverted and failed.

**Stop 0 (carry-ins, §3)**

| Item | Coverage |
|---|---|
| 1 Use order button on a hop product page opens the hop's page scrolled to Use order; the ingredient name on the product page opens the same page; reached by tapping from Home → Brewery → Ingredient Library → Hops → a Citra product (desktop and 360 px) | S0 "Hops → Citra product → Use order…" (2) **(revert** of all three files; and of the scroll alone, which fails at 360 px, the only width where Citra's page scrolls**)** |
| 1 a grain product's ingredient name opens the grain's page; no Use order button there | S0 "a grain product's ingredient name…" (2) **(revert)** |
| 1 keyboard: Tab reaches Use order and the ingredient name; Enter follows each | S0 "keyboard…" **(revert)** |
| 1 the brewhouse device | not reachable: the device has no Ingredient Library (403 on every ingredient route, `refusals` R2, `hops-edges` E8) |
| 1 a real phone's long-press drag in Use order | **manual-only** (Matt, on DEV): `d63-stop-2` "…the arrows and a long-press move a lot" drives the long-press with CDP touch events at 360 px, but a real finger's hold, scroll, and tolerance on a phone can only be checked on one |
| 2 db_connection 2.10.3 | `mix hex.audit` clean; full ExUnit |
| 3 T9: the Add Ingredient dialog resets Category to Grains when its lists arrive; the test waits for both | `brewery/recipe_sort_order` T9 **(revert**: with the lots answer slowed by 1.5 s, the old test fails and the new one passes**)**; 5 runs |
| 4 `/api/formulas/execute` for a deleted or missing recipe: that call is `not_found`, "Recipe not found"; the batch stays 200 | ExUnit `formula_controller_test` "a deleted or missing recipe…" **(revert)** |
| 5 Edit offer: Save disabled and Pack empty until the categories arrive | S0 "item 5: Save is disabled…" (categories held) **(revert)**; `d63-fix-2` "an offer" 5 runs |
| 6 a deleted product's page says "Product not found" (grain and hop) | S0 "item 6: a … product's page says…" (2) **(revert)** |
| 7 `d63-stop-2` clean-up: an explicit 180 s limit on its `afterAll` | the whole file locally (33 with `d63-fix-2` and S0) |
| 7 P26 waits for the move's POST answer and the snack, not the prompt closing | `production/steps` P26 **(revert**: with the move slowed by 1.5 s, the old test fails and the new one passes**)**; 5 runs |

**Stop 0b (the brewhouse device sees ingredients, Matt)**

| Item | Coverage |
|---|---|
| Brewhouse device: `:read` on `:ingredients`, `:contracts`, `:yeast_settings`, and saving its own `ingredients` board settings; never `:write`/`:manage`; a Taproom or Office device none of it | ExUnit `authz_device_test` "D68 Stop 0b ingredients" (2), `authz_contracts_test`, `authz_yeast_settings_test` **(revert** of `Authz.Device` and the router**)** |
| Every ingredient, brink, Strain Type and purchasing GET answers the brewhouse device 2xx (real rows); a Taproom device gets the `:brewery` plug's 403; people unchanged | ExUnit `device_route_matrix_test` `@brewery_device_ingredient_reads` (3 tests) **(revert)** |
| Every write (everything in `@denied`) is the router gate's 403 for the brewhouse device too, with a staff code or without | ExUnit `device_route_matrix_test` "every denied route, the ingredient writes among them…" |
| Older device refusals now read-allowed, write-refused | ExUnit `ingredients_api_test`, `purchasing_api_test`, `d64_stop1_test`, `d64_stop2_test`, `d63_use_order_test`; Playwright `refusals` R2 (with `taproomDevice` 403 on all), `hops-edges` E8, `d63-stop-2` "office1 and the Taproom device…", `d65-stop2` "…breweryDevice on every write" |
| Tapped through as `breweryDevice`: Ingredient Library → Hops → a Citra product → Use order; the list shows with no handles or arrows; no Add, Edit, Delete, Record movement, Count, Add lot, Add offer, Add price, minimum Change; a lot row opens nothing; no staff code asked | S0 "Stop 0b: … Use order…" **(revert** of the pages**)** |
| Purchasing view only: no New order, New contract, Start an order (or its checkboxes), Receive/Edit/Cancel order | S0 "Stop 0b: Purchasing is view only…" **(revert)** |
| Brinks: Actions shows History only; no Yeast settings gear | S0 "Stop 0b: Brinks: each Actions menu has History only…" (Ingredient Library → Yeast Strains → Brinks; every brink's menu, History opens) **(revert** of the menu filter alone, and of the gear**)** (Stop 6) |
| `/ingredients/categories` and `/ingredients/companies` on the device: "Not available on a shared device" | S0 "Stop 0b: the categories and companies setup pages say…" (the list, a category, companies; by URL, since the device's library has no settings menu to tap, which S0 "…Use order…" checks) **(revert** of the two device routes**)** (Stop 6) |

**Stop 1 (data and `Recipes.Calc`, §4, §5)**

ExUnit unless named. Calc's fixtures are worked by hand (`Recipes.Samples` A and B, made up; the arithmetic is in `calc_test`'s comments).

| Item | Coverage |
|---|---|
| M1 refuses, naming the table, while `recipe_ingredients`, `mash_steps`, `recipe_process_steps`, `water_profiles`, `recipes` or `brew_turns` has a row; nothing changes | `migrations/d68_recipe_tables_test` "M1 refuses old rows" (2) |
| M1 database checks: section and use, bittering only on a Boil hop and one per version, published numbered and unnamed / draft named and unnumbered, unique (recipe, major, minor), draft names and recipe names unique ignoring case, step types | `d68_recipe_tables_test` "the database's checks" |
| M2: Ale 68 °F / Lager 53 °F; every brand in Ale with its fields kept; `category_id` required; batches still point at their brands | `d68_recipe_tables_test` "every brand is in Ale…" |
| M3: one `ibu_equation` (Modified Tinseth), the D63 two dropped; 45 / 15 / 90, 1.0, 8.8 | `d68_recipe_tables_test` "settings…" |
| `brew_turns.recipe_version_id` nullable, `recipe_id` gone; a missing version is 422 "does not exist" | `d68_recipe_tables_test` "brew turns…"; `missing_parent_test` (brew_turns row) |
| The three roll back on an empty database and migrate again (also run by hand: `MIX_ENV=test mix ecto.rollback --step 3`, then migrate) | `d68_recipe_tables_test` "the three roll back…"; `d63_brewery_settings_test` (migration) down/up |
| Range checks on versions, lines, steps, salts and the brand fields (attenuation may pass 100, to 150) | `brewing/ranges_test` (16 new rows) |
| Publish numbering: first 1.0, x.(y+1), (x+1).0; the name goes, other drafts stay; a published version, another kind or a missing id is refused | `recipes/publish_test` "the rule" (2) |
| Two publishes at once take different numbers (`BEGIN IMMEDIATE`, six at once over real connections, 5 rounds) | `publish_test` "six drafts published at once…" **(revert** of `mode: :immediate`**)** |
| The spec's published checks: the 7 bbl chain 7.50 / 7.71 / 0.29 / 8.00 / 8.34; ABV 10.63 % and 5.36 %; the °P cubic both ways; Malowicki 0.673 / 0.174 | `recipes/calc_test` "the spec's published checks" (5) |
| RC 2026, the workbook's formula (Stop 1 fixes): 1.0 lb, alpha 0.154, pellet, 90 min, V 8.00, evap 0.23, OG SG 1.058954396 → util 0.304881, IBU 22.685; A's and B's RC lines worked again by hand (A 37.636383; B 19.343896, on the undiluted kettle OG `og_kettle`, then diluted once) | `calc_test` "RC 2026: 1.0 lb…", and the A and B IBU tests |
| Recipe A (single infusion, boil hops, a kettle sugar): volumes, extract, OG / preboil / eOG / FG / ABV, IBU per line in the three equations, SRM, ions, yeast, knockout from the category | `calc_test` "recipe A" (5) |
| Recipe B (three-step mash, whirlpool and hop stand, fermenter fruit with typical Brix, water to fermenter, bittering, auto Whirlfloc and Clarity Ferm, recipe knockout override): the same, plus eOG below OG, dilution, the suggestion | `calc_test` "recipe B" (5) |
| Bittering within / still over / no target; the default equation follows the settings; knockout brand and recipe overrides; attenuation over 100 %; target tolerances; whirlpool rest override; units; blank amount or alpha; Amylo300 and zinc | `calc_test` "rules" (10) |
| Expected lots: grain oldest received with stock, its specs over the product's; expired skipped; a preference used / used up; no stock | `recipes/calc_input_test` "grain" (5) |
| Hops: use order across makers, spill with a weighted alpha, short, oz converted, used-up and expired skipped, preference first and used up, no-stock alpha fallbacks; `est_ibu` reads it | `calc_input_test` "hops" (8) |
| Fruit's typical Brix (flagged) and a lot's own; process aids by name; salts' ions; settings; category knockout | `calc_input_test` "the rest of the input" (2) |
| Read-only: no movement made, on-hand unchanged | `calc_input_test` "read-only…" |
| `est_og` / `est_ibu` take `recipe_version_id`: Calc's OG (°P) and default IBU; "Recipe version not found" for a deleted or missing one | `formula_controller_test`, `formula_runtime_test`, `formula_catalog_test` |
| The 19 recipes against the workbook (OG ±0.1 °P, IBU ±0.5) | `recipes/workbook_test`, tagged `:workbook`, **local only** (skipped without `d68_recipes_import.json`; the lead runs it after Stop 5) |
| Old recipe API gone (schemas, controllers, routes, context, JSON); the route lists follow | `device_route_matrix_test` (30 routes out), `authz_parity/brewing_test`, `wrong_type_ids_sweep_test` and `param_ids_test` (now on `/api/batches`), `missing_parent_test`; old `recipe_ingredient_sort_order_test` and `brewing_calcs_parity_test` removed with the code |
| A lot delete is refused while a recipe line prefers it: "A recipe prefers this lot, so it can't be deleted" (the lot JSON's `delete_blocked` too) | `ingredients_api_test` "delete: only with just its first movement and no recipe line preferring it" **(revert)**; vitest `inventory.test` (wording). Playwright B10 returns in Stop 2 with the line routes |
| `Seeds.Synthetic` clean-up: a tagged brand's recipes, versions and brew turns go; a line naming a tagged product goes; a line preferring a tagged lot loses the preference | `seeds/synthetic_test` "removes [TEST-TEMP] … brands…", `seeds/grain_seeds_test` (a real recipe's preferred tagged lot) |
| Brands made without a category go in Ale | `brewing/brand_test`; every brand fixture (`RockcutApi.Brewing.ale_id/0`) |
| Settings: one IBU equation and the five new numbers, their limits and refusals | `d63_brewery_settings_test` (5 rows added, "the equation is one of the three"); vitest `d63Stop3.test` "D68 §4.6…" (2); Playwright `d63-stop-3` "the equation, the slurry density, and zinc…" and every value with a Mash heading |
| Old recipe UI gone: route, pages, dialogs, estimates hook; BrandDetail's list, the Dashboard's Recipes count and Recent Recipes, BatchDetail's Recipe column, BrewTurnDialog's Recipe select | `tsc`, `vite build`; `brand-ranges`, `d52`, `task-board-dashboard`, `d64-local-qa` (batch page). Removed with the pages: T9 `recipe_sort_order`, `brewer` B7, `d65-fix-1` Q13, and the recipe rows of `d63-fix-1` and `d63-stop-0` (the new pages join those lists in Stop 3). Stop 0 item 3 (T9) and item 4 (`recipe_id`) are superseded by these rows |
| `tsc -p tsconfig.e2e.json` clean (Stop 1 fixes: `d68-stop-0` item 5's party typed with its `name`); in the gate list from now on | `tsc -p tsconfig.e2e.json` |
| `pnpm lint` 8 → 3: 4084's five recipe-dialog errors went with the dialogs; the 3 left (`BatchLogEntryDialog`, `BrewTurnDialog`, …: setState in an effect) were there before | `pnpm lint` |

**Stop 2 (the recipe API, Authz, `[SEED]` recipes)**

ExUnit unless named. `RecipesApiTest` = `controllers/recipes_api_test`; A and B are built by `Recipes.Samples.build!/3` (the `[SEED]` code path) under "[TEST]".

| Item | Coverage |
|---|---|
| Authz `:recipes`: `:read` and `:write` for Brewery members of any role and owners; nobody else | `authz_parity/recipes_test` (every persona, reads and writes, 24 tests) |
| The brewhouse device reads recipes, a version, the Brew Log and the categories; every write is the router gate's 403; a Taproom device gets the `:brewery` plug's 403 | `device_route_matrix_test` `@brewery_device_recipe_reads` (2xx with real rows), `@denied` (16 writes), "every production route is the module plug's 403"; `RecipesApiTest` "permissions (§9)" (2) |
| Category knockout: read like the settings (device too), changed only by Brewery managers and owners, 32–100 °F; a brand's recipe fields need `:recipes :write` | `authz_parity/recipes_test` "changes a category's knockout" (8); `RecipesApiTest` "categories…", "brand recipe fields…" |
| `GET /api/recipes` (brand filter, version in use, drafts, last changed); `GET /api/recipes/:id` (drafts first with base and last changed by, then published newest first); 404 | `RecipesApiTest` "recipes" (the list; show) |
| New blank recipe: the brand's first named after it, "Draft 1" with rest 45 / vorlauf 15 / lauter 90 and the kept boil and whirlpool; a second needs a name; names unique ignoring case; unknown brand | `RecipesApiTest` "new blank…" |
| New from a version: "<recipe> 1.0", its draft based on it with the same lines and numbers; unknown `from_version_id` | `RecipesApiTest` "new from a version…"; `missing_parent_test` |
| Rename and retire; bad status; taken name | `RecipesApiTest` "rename and retire…" |
| A version: lines by section and position, steps (kept marked), salts, `calc`; 404 | `RecipesApiTest` "lines by section…" |
| A published version refuses all 12 writes: "Version 1.0 is published. Make a new draft to change it."; nothing changes | `RecipesApiTest` "a published version refuses every write…" |
| Values and name saved with `calc` in the answer and "last changed by"; `lock_version` required; ranges | `RecipesApiTest` "values…" |
| Two people on one draft: the stale save is 409 "Someone else changed this draft. Here is the current one." with the current draft and its `calc`, on every kind of draft write | `RecipesApiTest` "two people on one draft…" |
| Amounts: the parser's table (math, units, blank, refusals, negatives; `5 5` and `5.` refused) | `recipes/amount_test` (5); `RecipesApiTest` "amounts…" (kept as typed, stored in the line's unit, a client's `amount` ignored) |
| Lines: a section's end, reorder (bad ids 422), delete, another version's line 404 | `RecipesApiTest` "a new line goes at its section's end…" |
| A product must fit its section; a hop must be an active variety + form | `RecipesApiTest` "a product must fit the section…" |
| A lot preference must be the line's product's (grain) or hop + form's; `calc` shows it used | `RecipesApiTest` "a lot preference must be…"; `missing_parent_test` (`preferred_lot_id`, `product_id`) |
| Bittering only on a Boil hop and one per version: sentences, not 500s | `RecipesApiTest` "bittering…" |
| Defaults: whirlpool / hop stand minutes from the version, brand, settings; mash minutes by type; Whirlfloc starts auto with its calculated amount, typing makes it not auto, clearing makes it auto again | `RecipesApiTest` "defaults…", "mash steps…" |
| App-kept steps: boil, then hop stand (cooling, at its temperature) and whirlpool (its whirl + rest at the hop stand temperature) with a hop stand line, else whirlpool at the boil temperature; rewritten when boil minutes or hop uses change; can't be typed or changed | `RecipesApiTest` "defaults…" (hop stand), "mash steps…" (boil 75) |
| Salts: water salts only, each once, empty rows dropped, ranges, a missing ingredient | `RecipesApiTest` "salts…"; `missing_parent_test` "a salt's ingredient…" |
| Versions (§13): Citra short and Try 152 °F from 1.0; minor → 1.1; Try is "based on 1.0", latest 1.1; major → 2.0; draft names unique ignoring case; bad kind | `RecipesApiTest` "Citra short and Try 152 °F…" |
| A draft from a draft keeps its lines, steps and salts; the next free "Draft n" | `RecipesApiTest` "a draft from a draft…" |
| Two publishes at once through the API take 1.1 and 1.2 | `RecipesApiTest` "two publishes at once…" (and Stop 1's real-connection `publish_test`) |
| Discard: a draft goes, the published version unchanged; the only never-published version can't ("Retire the recipe instead"); once there's another draft it can | `RecipesApiTest` "discard…" |
| Brew Log for B: header (yield, efficiency, OG, eOG, IBU with the equation's name and the target, SRM), the steps in order with targets (three-step mash, Mash temp = the last rest, boil hops and kettle aids, flame out, hop stand then whirlpool, knockout, pitch lb, fermenter additions, Ferm temp = knockout, Set temp), hops with When and lot / AA, grist, additions, kettle fill rows | `RecipesApiTest` "B: header…" |
| Brew Log for a draft: its name and base, salts; turn outside 1–3 is 422; 404 | `RecipesApiTest` "a draft prints its name and base…" |
| Brand fields: category, attenuation (low ≤ typical ≤ high), knockout, an active template (a retired one 422; a missing one 422); FG and knockout follow | `RecipesApiTest` "brand recipe fields…"; `missing_parent_test` (`process_template_id`) |
| `[SEED]` recipes: A and B on `[SEED]` brands, published 1.0 through `Recipes`, A with "Draft 1"; Calc gives the samples' numbers; setup again rebuilds them; `[TEST-TEMP]` recipes cleaned up | `seeds/synthetic_test` "[SEED] recipes (D68 Stop 2)"; the D64/D65/grain seed counts leave the "[SEED] Sample" rows out (grain: + 16 products, + 21 feature values) |
| Every new route in the router suites | `device_route_matrix_test` (classified), `wrong_type_ids_sweep_test` (generated from the router), `missing_parent_test` (5 recipe cases + salts) |
| `recipe_versions.updated_by_id` (migration, additive) | `RecipesApiTest` "values…", "show…"; migrated, rolled back and migrated on the test DB |
| Playwright B10: a lot a recipe line prefers shows Delete disabled with "A recipe prefers this lot, so it can't be deleted" (the line made through the API) | `brewer` B10 |

**Stop 2 fixes**

| Item | Coverage |
|---|---|
| 1 Brew Log: Max temp = the lauter step's temperature (blank without one), Mash temp = the last rest's, Strike temp blank | `RecipesApiTest` "Max temp is the lauter step's temperature…" |
| 2 `based_on_published`: the nearest published version up the `based_on` chain (version and recipe JSON); 1.0 → Draft 1 → Draft 2, another draft published as 1.1: Draft 2 says based on Draft 1, published base 1.0, latest 1.1; a blank recipe's draft has none | `RecipesApiTest` "stale base through a draft…" |
| 3 `[SEED]` (and `[TEST]`) sample grain and hop products each have one stocked lot with the samples' specs: Calc's numbers unchanged, the Brew Log's grist and hop lines name a lot, never "short" (and no stray "· false" after the alpha, fixed) | `seeds/synthetic_test` "[SEED] recipes" (exact numbers + lots); `RecipesApiTest` "B: header…" (Magnum "[TEST] Sample Magnum T90 Pellet · 13.0% AA", both grist rows; lots are named after their ingredient and form, never an id, so `D63CatalogTest`'s snapshots stay equal) |

**Stop 3 (the recipe editor)**

Playwright `regression/recipes/` (project `recipes`: one worker, after `ingredients`, because the specs change the shared Brewery settings, Ale's knockout and the [SEED] brands, each put back after; they change no lot). Every screen is reached from the nav; tests that change a recipe work on a `[TEST-TEMP]` copy made through the app's New recipe bar, retired after (there is no recipe delete). "E" = `editor.spec`, "V" = `versions.spec`, "BS" = `brands-settings.spec`, "R" = `refusals.spec`, "L" = `list.spec`.

§13 scenarios:

| §13 scenario | Test |
|---|---|
| Editor: `55 x 1.5` in a grain line, Tab: 82.5, OG changes; reload: 82.5, the cell shows `55 x 1.5` | E "55 x 1.5 in a grain line…" (also the live preview "= 82.5 lb") |
| Editor: add a grain from the empty line, a new empty line appears; reorder by drag and arrows; reload: order holds | E "a grain from the empty line…" (drag, ▲, Alt+↑) |
| Editor: Esc puts back the old value; Enter keeps the new one | E "Esc puts back the old value…" (amount and a typed cell) |
| Editor: mark a boil hop bittering: the suggestion under it, gold; "Use x lb" sets it; the hint says within tolerance | E "bittering…" (on B: Use x lb, 3.14 since Stop 5 fixes → "IBU is within 2 of the 55 target.") |
| Editor: IBU pull-down to RC 2026: the summary changes, the suggestion doesn't | E "bittering…" |
| Editor: yield 7 → 3.5: the bar offers to scale; Keep: OG rises; Scale: OG returns | E "yield 7 → 3.5…" (×0.546) |
| Editor: 50 lb fruit in the fermenter: eOG beside OG; ABV uses eOG | E "50 lb of fruit…" (ABV equals calc's, from eOG; "10 °Bx (typical)") |
| Editor: fold every section and the top bar; the summaries show | E "every section and the top bar fold…" |
| Editor: at 360 px every section reachable, no page sideways scroll | E "at 360 px…" (grids scroll in their own box) |
| Versions: drafts "Citra short" and "Try 152 °F" from 1.0; minor → 1.1; Try "Based on 1.0; 1.1 has been published since"; major → 2.0 | V "from 1.0, drafts…" |
| Versions: a draft copied from another draft has its lines; two drafts can't share a name | V "a draft copied from a draft…" |
| Versions: 1.0 opens read-only and prints; a draft prints with its name | V "version 1.0 opens read-only…" (Show Brew Log opens the sheet, "Version 1.0 · Turn 1"); BL "from [SEED] A…" (the draft prints) |
| Versions: brewer1 and brewer2 on one draft: the stale save gets the sentence and the current draft | `two-people.spec` (two contexts; ×10) |
| Versions: discard a draft: the published version unchanged | V "discard a draft…" (and the never-published refusal sentence) |
| Brands and settings: brand attenuation 82: FG changes; brand knockout 66, recipe's 64 | BS "the brand page…" (since Stop 6, the Brew Log's Ferm temp: 66, then the copy's 64); CI "a: …" |
| Brands and settings: IBU equation default to Tinseth: the suggestion follows | BS "the IBU equation default to Tinseth…" (since Stop 6, the Brew Log too) |
| Refusals: the brewhouse device sees recipes, no edit cells; API writes 403 | R "the brewhouse device…" |
| Refusals: `bartender1`, `office1`, a Taproom device: no Recipes nav; URL goes Home; API 403 | R (the Taproom tablet gets the app's "Not available on a shared device", D36) |
| Refusals: a bad amount (`5 x`), a negative, a comma decimal: refused with a sentence | R "bad amounts…"; vitest `amountExpr.test` (every API table case) |
| Brew Log scenarios | Stop 4, below |

Other items:

| Item | Coverage |
|---|---|
| Nav: Brewery → Recipes after Production; "Brands & Recipes" → "Brands"; the device's Recipes, read-only | R, L; `d52` "Brands: Add Brand…" |
| Recipe list by brand with version in use, draft badge, last changed; New recipe inline (blank: the brand's name; a copy: "<recipe> 1.0"); retired hidden until Show retired; the dashboard's Recipes count | L (2), every `tempCopy` |
| A brand's recipes on its page; its brewing values (Ale/Lager, attenuation, knockout, rests, template) by Brewery members | BS "the brand page…" |
| Ale and Lager on Brewery → Settings: managers change the knockout (32–100), others view | BS "Ale and Lager…", "as brewer1…" |
| Save queue: one write in flight, the newest lock_version; a 409 takes the server's draft and drops the queue; a refusal drops one write; a network failure waits for Retry | vitest `draftQueue.test` (4); `slow-network.spec` (Saving… → Saved, Not saved → Retry; ×10); `two-people.spec` |
| `amountExpr.ts` agrees with `Recipes.Amount` on every case of its table | vitest `amountExpr.test` (43) |
| Number display: volumes 2 decimals, efficiency 1, lb at least 1 and more when typed, decimal-aligned | vitest `recipeFormat.test` (4); E "number display…" |
| ✕ with a 10-second Undo that puts the line back in its place | E "✕ removes a line…" |
| Key-stat columns (§2.12) | ExUnit `recipes_api_test` "each line's key stats…"; seen in E |
| The unrouted `pages/Recipes.tsx` demo removed | `tsc`, `vite build` |

**Stop 4 (the Brew Log, and Stop 3 carry-ins)**

Playwright in the same `recipes` project. "BL" = `brew-log.spec`, "CI" = `carry-ins.spec`. "One Letter page" = Chromium's PDF (`page.pdf({ format: 'Letter' })`, the page's `@page letter portrait` with 0.5 in margins) has one page, the sheet says it fits (`data-fits`), nothing is taller than the sheet, and no cell has `scrollWidth > clientWidth`; in print media the nav and the pickers are hidden. With `BREW_LOG_PDF_DIR` set, BL writes A's and the longest copy's PDFs there.

§13 "Brew Log":

| §13 scenario | Test |
|---|---|
| From `[SEED]` A (DEV) / Galactic (prod): Show Brew Log → one Letter page; the steps and targets as §7; turn 2 says Turn 2; a draft prints its name and "based on x.y" | BL "from [SEED] A, Show Brew Log…" (every step row: kind, label, target, split; time rows bold, readings indented, no step headers; kettle fill from bbl 3 with four equal columns; Batch #, Date, Brewer blank; the turn picker; the version picker to Draft 1: "Draft 1 · based on 1.0 · Turn 2", one page; Back to the recipe). Galactic is Matt's prod check |
| A recipe with a three-step mash and a hop stand still fits one page | BL "the longest shape…": a `[TEST-TEMP]` copy of B (three mash rests, a hop stand) grown through the app to 10 hop lines, 6 grains, 4 additions: one Letter page, nothing cut off |

Other items:

| Item | Coverage |
|---|---|
| Layout B (§2.35): left 57 % header, salts with Water ppm, grist with Total grist, additions, hops, notes; right 43 % kettle fill and steps | BL "from [SEED] A…" (header lines as the server words them); the PDFs |
| Fit to one page (§2.34): rows 24 → 14 px, then each cell's text, never wrapping; on load, on fonts ready, and on `beforeprint` | vitest `brewLogFit.test` (8); BL (every printed case) |
| Print: `@page { size: letter portrait; margin: 0.5in }`, a Print button, the app chrome hidden | BL `printsOnePage` (print media), "the brewhouse device…" (Print calls `window.print`) |
| Reached from the editor, the recipe list's row action (the version in use), the brewhouse device | BL "from [SEED] A…", "the recipe list has a Brew Log row action…", "the brewhouse device opens the Brew Log and prints it; no edit controls" |
| The version's notes in the Notes box | `RecipesApiTest` "the version's notes print in the Notes box" |
| A hop line with no amount: blank target, not a bare "lb" (seen in the longest copy) | `RecipesApiTest` "a hop line with no amount yet…" |
| Carry-in a: knockout, whirlpool rest, hop stand rest show the value in effect, greyed, with where it comes from ("68 · Ale", "20 · settings", "66 · brand"); typing overrides, clearing inherits | ExUnit `calc_test` "inherited…"; CI "a: …" (published and draft; the Brew Log follows the override); BS "the brand page…", "Ale and Lager…" |
| Carry-in b: the hop Lot column has room (≥ 200 px at 1280) and a long lot shows in full on hover and keyboard focus | CI "b: …" |
| Carry-in c: the yeast row's values under their headers (right edges within 2 px); pitch rate in effect ("1.5 · settings", greyed); ferm temp: the product's range, else the recipe's ("66 °F · recipe", greyed) | CI "c: …" |
| Carry-in d: at 360 px all eight summary values show, wrapping onto further rows; no sideways scroll | CI "d: …" |
| Carry-in e: Brewery settings drops "Recipes start using these in an upcoming release." | CI "e: …"; `d63-stop-3` "every value…" |
| Carry-in f: Water lists active salts only (an active product); a salt the version has that isn't active stays, marked "inactive" | CI "f: …" (Hydrous calcium chloride gone; A's two `[SEED]` salts marked) |

**Stop 5 (the recipe import, the importer only)**

ExUnit only (no screen): "IMP" = `rockcut_api/recipes/import_test.exs` against the made-up fixture `test/support/fixtures/d68_import/recipes.json` (two new brands and one existing; an ale with recipe A's values, a lager with a three-step mash, an IPA with a whirlpool, a hop stand, a fermenter fruit, and a lot preference). "WB" = `rockcut_api/recipes/workbook_test.exs` (`:workbook`, local only). The format is `RockcutApi.Recipes.Import`'s moduledoc.

| Item | Coverage |
|---|---|
| Create: missing brands made with the file's status; every listed brand's category, template, target IBU, and attenuation set (typical alone → ∓ 3); each recipe one version, published 1.0 through `Recipes`, by the first active owner (not an inactive owner, a later owner, or a device) | IMP "brands made and updated; each recipe published 1.0…" |
| Lines, mash steps, salts, and notes as the file has them: names resolved case-insensitively, a bare amount stored as its text, `amount_text` kept ("8 oz"), an auto process aid, the bittering line, whirlpool minutes defaulted, a lot preference | IMP "brands made and updated…" |
| The report's numbers: OG °P, Modified Tinseth IBU, SRM, and ABV per recipe, worked by hand for the ale (recipe A's working: 11.88, 30.6, 5.1, 4.93); `expected` beside them | IMP "the report's numbers…" |
| Run again: every recipe skipped, brands unchanged, nothing new | IMP "every recipe is skipped…" |
| `replace: true`: the old recipe retired and renamed "(replaced <date>)", its 1.0 kept; the new one 1.0; a second replace the same day numbers the name | IMP "replace: …" |
| An unresolved name (product, hop + form, salt, lot, brand): nothing written; the whole list, grouped by kind, with where each is used | IMP "names that don't resolve…" |
| A missing (retired) template: nothing written; listed under template | IMP "a missing template" |
| A write the app refuses (amount vs `amount_text`, a changeset refusal) rolls everything back, brands included, naming the recipe and line | IMP "a write the app refuses…" |
| The file's shape: unknown keys, missing names, duplicates, an unreadable path; no active owner | IMP "the file's shape…", "no active owner: refused" |
| `--dry-run`: resolves and computes, writes nothing, the same numbers as the real run | IMP "resolves and computes…" |
| `Release.import_recipes(path, opts)` and `mix rockcut.import_recipes PATH [--replace] [--dry-run]` print the report | IMP "Release.import_recipes and the mix task…" |
| The workbook check: the real file imported into the test DB after `seeds.exs`; OG ±0.1 °P and Modified Tinseth IBU ±0.5 against the file's own `expected`; skipped when the file isn't there, never in CI | WB (the lead runs it) |

**Stop 5 fixes (Modified Tinseth in clock time)**

| Item | Coverage |
|---|---|
| Malowicki's factor scales the rate; the decay runs in clock time from the hop's addition: a boil hop's boil at its averaged gravity, then after flame out (clock continuing) at the end-of-boil gravity; a whirlpool hop from flame out (with a hop stand: the cooling ramp, then the stand); a hop stand hop the stand's whirl + rest. The lead's made-up check table (boil 60 / 15 / 0, whirlpool, hop stand; with and without a hop stand) | ExUnit `calc_test` "Modified Tinseth in clock time: the lead's check" |
| A and B reworked by hand (A 30.596391, B 29.445606; B's suggestion 3.142236 lb); the Brew Log IBU box (B: 29.4); the import report (30.6) | `calc_test` A and B, "rules"; `recipes_api_test` Brew Log header; IMP "the report's numbers…" |

**Persona scenarios (§13), Stop 6**

Every §13 bullet and the test that walks it. Each Playwright test reaches its screen from Home by tapping through the nav (`openRecipes` / `openRecipe` / `tempCopy` in `regression/recipes/helpers.ts`, `library` in S0); a URL is typed only where the bullet is that a URL is refused. Galactic (prod) is `[SEED]` A here. "(revert)" = proved in Stop 6 by reverting the code and seeing it fail.

| §13 bullet | Test |
|---|---|
| **Stop 0:** as `brewer1` on a phone, Hops → Citra → a Citra product → Use order opens the hop's use order; the ingredient name opens the same page; a grain product's ingredient name opens its page | S0 "at 360 px › Hops → Citra product → Use order…", "at 360 px › a grain product's ingredient name…" (and the desktop pair) |
| **Editor:** `[SEED]` A, `55 x 1.5` in a grain line, Tab: 82.5, OG changes; reload: 82.5, the cell shows `55 x 1.5` when entered | E "55 x 1.5 in a grain line…" |
| **Editor:** add a grain from the empty line: a new empty line; reorder by drag and by arrows; reload: the order holds | E "a grain from the empty line…" |
| **Editor:** Esc puts back the old value; Enter keeps the new one | E "Esc puts back the old value…" |
| **Editor:** mark a boil hop bittering: the suggestion under it, gold; "Use x lb" sets it; the hint says within tolerance | E "bittering…" (on a copy of B; the spec's 1.84 is 3.14 since the Stop 5 fixes) |
| **Editor:** the IBU pull-down to RC 2026: the summary changes, the suggestion doesn't | E "bittering…" |
| **Editor:** yield 7 → 3.5: the bar offers to scale; Keep: OG rises; Scale: OG returns | E "yield 7 → 3.5…" |
| **Editor:** 50 lb fruit in the fermenter: eOG beside OG; ABV uses eOG | E "50 lb of fruit in the fermenter…" |
| **Editor:** fold every section and the top bar; the summaries show | E "every section and the top bar fold…" |
| **Editor:** at 360 px every section reachable, no page sideways scroll | E "at 360 px › every section is reachable…" |
| **Versions:** from 1.0, drafts "Citra short" and "Try 152 °F"; Citra short as minor → 1.1; Try says "Based on 1.0; 1.1 has been published since"; Try as major → 2.0 | V "from 1.0, drafts…"; ExUnit `RecipesApiTest` "Citra short and Try 152 °F…" |
| **Versions:** a draft copied from another draft has its lines; two drafts can't share a name | V "a draft copied from a draft…" |
| **Versions:** 1.0 opens read-only and prints; a draft prints with its name | V "version 1.0 opens read-only…" (Show Brew Log: "Version 1.0 · Turn 1"); BL "from [SEED] A…" (1.0 on one Letter page; Draft 1 "· based on 1.0"); BL "the brewhouse device opens the Brew Log and prints it…" (Print) |
| **Versions:** `brewer1` and `brewer2` on one draft: the second, stale save gets a sentence and the current draft | `two-people.spec` (two browser contexts) |
| **Versions:** discard a draft: the published version is unchanged | V "discard a draft…" |
| **Brew Log:** Show Brew Log → one Letter page; the steps and targets as §7; turn 2 says Turn 2; a draft prints its name and "based on x.y" | BL "from [SEED] A, Show Brew Log…". Galactic itself: **manual-only**, Matt's prod check after the import (prod data never comes into tests) |
| **Brew Log:** a recipe with a three-step mash and a hop stand still fits one page | BL "the longest shape fits one Letter page…" |
| **Brands and settings:** as `breweryMgr`, the brand's attenuation 82: FG changes on its recipe; brand knockout 66: the Brew Log's Ferm temp target is 66; the recipe's 64: it's 64 | BS "the brand page: attenuation 82…" (Brands → the brand → its recipe → Show Brew Log: 66; a copy's draft at 64 → Show Brew Log: 64) **(revert**: Ferm temp pinned to 68 in `BrewLog`**)**; CI "a: …" |
| **Brands and settings:** as `breweryMgr`, the IBU equation default to Tinseth: the suggestion and the Brew Log follow | BS "the IBU equation default to Tinseth: the suggestion, the summary, and the Brew Log follow" (the Brew Log's IBU line names Tinseth and its number changes) **(revert**: the Brew Log's equation pinned to Modified Tinseth**)** |
| **Refusals:** the brewhouse device sees recipes and prints the Brew Log; no edit cells; API writes 403 | R "the brewhouse device › sees Recipes and a version…"; BL "the brewhouse device opens the Brew Log and prints it…"; ExUnit `device_route_matrix_test` (every recipe write 403) |
| **Refusals:** `bartender1`, `office1`, a Taproom device: no Recipes nav; URL goes Home; API 403 | R "bartender1: …", "office1: …", "taproomDevice: …" (the tablet: "Not available on a shared device"); ExUnit `authz_parity/recipes_test` |
| **Refusals:** a bad amount (`5 x`), a negative, and a comma decimal are refused with a sentence | R "bad amounts › 5 x, a negative and a comma decimal…"; vitest `amountExpr.test`; ExUnit `recipes/amount_test`, `RecipesApiTest` "amounts…" |

**The plan's Risks table, Stop 6**

| Risk | Guard → test |
|---|---|
| Autosave races (fast Tab, two people) | Client write queue: vitest `draftQueue.test` (one write in flight, newest `lock_version`, a 409 drops the queue) and `slow-network.spec`. `lock_version` on every write: `RecipesApiTest` "two people on one draft…" (every kind of draft write). Two browsers: `two-people.spec` |
| Publish numbering collides | `publish_test` "six drafts published at once…" (real connections, 5 rounds) **(revert** of `mode: :immediate`, Stop 1**)**; `RecipesApiTest` "two publishes at once…" |
| Brew Log overflows a page on a long recipe | BL "the longest shape fits one Letter page…" (Chromium's Letter PDF has one page; no cell cut off) |
| Dropping the old tables breaks other suites | `d68_recipe_tables_test` "M1 refuses old rows" (2); full ExUnit at every stop (Stop 6: 3290 passed, 1 excluded, seeds 991444 and 848682) |
| Recipe data leaks into git | `[SEED]`, `[TEST-TEMP]` and made-up names only; the import fixture is made up; `workbook_test` reads the git-excluded file only when present; the lead's `git diff` check before each landing |
| Calc drifts from the workbook | `calc_test` (worked by hand), the lead's `:workbook` run (19 recipes, after the Stop 5 fixes) |
| flags.ex signatures change meaning | Its "recipe version" is the signature format's own (`@signature_version` "v1"), not a D68 recipe; D68 changes nothing it hashes. ExUnit `production/status_flags_test` pins the canonical string ("v1\|7\|30\|35\|2026-10-30\|") and its hash |
| A run crossing midnight | Process (5911): no long run started after 23:00 |

**Stop 7 (the local QA's 21 gaps)**

Report: `docs/current_work/stepwise_results/d68_local_qa_report.md`. "S7" = Playwright `regression/recipes/stop7.spec.ts` (project `recipes`); "API7" = ExUnit `controllers/recipes_stop7_test`; vitest `draftQueue.test` ("Q") and `cellRules.test` ("CR"). Every S7 test reaches its screen from Home by tapping (gap 2's typed URLs are the point of it). **Every row was proved by revert**: each fix reverted alone (UI and API separately), its S7 test or API7 describe failed, and passed again restored. The gap 16 test first passed with its fix reverted (it checked the brand page before its list had loaded); it now waits for `[SEED]` A's row and fails on revert.

| Gap | Fix | Test |
|---|---|---|
| 1 Brew Log in its own tab | Show Brew Log (editor, brewhouse device) and the list's Brew Log: `target="_blank" rel="noopener"` | S7 "gap 1: Show Brew Log and the list's Brew Log…", "the brewhouse device › gap 1…"; every Brew Log test now reads the new tab (`showBrewLog` in `helpers.ts`) |
| 2 Taproom device on a typed recipe URL | `/recipes…` goes Home, as people do | S7 "the Taproom device › gap 2…"; R "taproomDevice: …" |
| 3 An empty amount saved | Client: red, "Enter an amount. To remove the line, use ✕.", nothing sent (an auto process aid may clear). API: refused on update | S7 "gap 3…"; API7 "gap 3" (3) |
| 4 Minutes and Day bounce off the server | Client rules (`lib/cellRules.ts`, the API's limits) on every number cell: red, a sentence, nothing sent, text kept; a server 422 shows on the cell as a sentence ("Minutes must be between 0 and 600."), never a toast or a snap back | S7 "gap 4…"; CR (5) |
| 5 Tab stops on the Lot text | Not a tab stop (hover still shows it in full) | S7 "gap 5…"; CI "b: …" (hover only) |
| 6 Loose pull-down filter; Esc keeps text | Filter on the name and maker, any case; Esc on the empty line clears. **Stop 7b (not fixed at Stop 7):** the filter was right; the extra rows were stale. A name several makers share (2-Row, Pilsner, Rye, Vienna, Wheat, White; Lemon and Lime) is several options with one label, MUI keys its rows by label, and React's repeated keys left rows behind as the list narrowed. Rows are now keyed by the option (`getOptionKey`) | S7 "gap 6…": typed a key at a time (`fill` never showed it), "Crystal" and "Munich" in Grist and "Dextrose" in Sugar and fruit list only rows containing the text; reverted, "Munich" lists the extras |
| 7 Scale leaves salts unscaled, says Saved | Scale rounds lines to 4 decimals and salts to 3; a refused part keeps the indicator at "Not saved." with Retry (the queue keeps refused writes aside) | S7 "gap 7…" (salts × ratio, ≤ 3 decimals, Saved; then a refused salts write: Not saved until Retry); Q "after a refusal the state stays failed…" |
| 8 eOG always in the summary | Only with fermenter sugar or fruit (the Brew Log as §7) | S7 "gap 8…"; E "50 lb of fruit…" (shown with it); CI "d: …" |
| 9 No draft rename | Rename in the title bar (through the save queue); a duplicate shows the API's sentence; none on a published version | S7 "gap 9…" |
| 10 Discard erases copies' base | API: the copies' `based_on` moves to the discarded draft's base (no migration; the FK stays `nilify_all`) | API7 "gap 10" (a child and a grandchild); S7 "gaps 10, 15…" |
| 11 Draft discarded by someone else | A 404 stops the queue: "This draft was discarded by someone else." with Back to the recipe; read only; no Saved | S7 "gap 11…"; Q "a 404 says the draft is gone…" |
| 12 Entering a cell appends | Click, tap or Tab selects the text | S7 "gap 12…" |
| 13 A pending or failed save shows the old value | Each cell keeps what was sent until its save answers (`cellContext.ts`): the typed value, "Not saved yet." on a failure; Retry sends it | S7 "gap 13…"; Q "a cell's newer write replaces its refused one…" |
| 14 Long Brew Log cut off (Matt: option a) | Shrink first; still too long at the smallest rows, it continues onto a second page (Stop 7b, gap 23, replaces Stop 7's stacked columns) | S7 "gap 14, S7b gap 23…" (below) |
| 15 "based on <draft>" | `based on "Draft 1" (from 1.0)` in the editor, the version pickers and the Brew Log (`based_on_draft`, `based_on_published` in its header) | S7 "gaps 10, 15…"; API7 "gap 15" |
| 16 No Retire | Retire recipe (with a confirm) and Put back in use in the editor; retired recipes leave the list and the brand page until Show retired | S7 "gap 16…" |
| 17 A retired recipe editable | Read only with a Retired mark (no cells, New draft, Publish, Rename, Discard); its Brew Log prints; the API refuses draft writes, New draft, Publish and Discard with "This recipe is retired. Put it back in use to change it." | S7 "gap 17…"; API7 "gap 17" |
| 18 Inactive product line uneditable | Marked "inactive"; its amount saves and it can be removed; the API refuses an inactive product only when a line is given it | S7 "gap 18…" (a `[TEST-TEMP]` malt made inactive); API7 "gap 18" |
| 19 No upper limit | 10,000 lb a line (the same in its unit); salts 160 oz (10 lb) in one place; client and API, with a sentence | S7 "gaps 19, 20…"; API7 "gaps 19, 20" (3); CR |
| 20 Silent rounding to 0 | A non-zero amount stored as 0 is refused: "The smallest amount is 0.0001 lb."; conversions and expressions round to 4 decimals and the cell shows that | S7 "gaps 19, 20…"; API7 "gaps 19, 20"; CR |
| 21 Discard offered, then refused | No Discard draft until the recipe has a published version; Retire recipe instead | S7 "gap 21…" |

Existing tests changed by Stop 7: every Brew Log read moves to the new tab (BL, BS, V, CI "a: …"; `showBrewLog`); CI "b: …" hover only (gap 5); CI "d: …" without eOG on A (gap 8); R "taproomDevice: …" goes Home (gap 2); V "a draft copied from a draft…" (`based on "From 1.0" (from 1.0)`, gap 15) and V "discard a draft…" (no Discard draft before the first publish, gap 21); ExUnit `brewing/ranges_test` (a line's amount to 5,000,000 in its unit, the lb limit being `Recipes.Amount`'s; salts their own test, gap 19). ExUnit 3300 passed, 1 excluded (seeds 42803, 233566).

**Stop 7b (the recheck's gaps)**

Report: `docs/current_work/stepwise_results/d68_local_qa_recheck_report.md`. Same keys as Stop 7; "S7b" tests are in `stop7.spec.ts` too. **Every row was proved by revert** (each fix alone, UI and API separately; its test failed and passed again restored).

| Gap | Fix | Test |
|---|---|---|
| 6 (not fixed at Stop 7) | See the gap 6 row above | S7 "gap 6…" |
| 22 The Rename bar ignores Enter and doesn't take focus | Opens with the cursor in Draft name and the name selected; Enter saves as the button does; Esc cancels | S7b "gap 22…" (focus and selection, typed name + Enter saves, Esc sends nothing); reverted twice: no focus, then no Enter/Esc |
| 23 A Brew Log that doesn't fit one page prints on 3 | At the smallest rows still too long: each column's pieces are measured on one long sheet and placed page by page (`paginate`); each page is its own Letter sheet with both columns; a table continued on a new page repeats its title ("Hops (continued)") and header row; the header, the salts and the Notes box are never split; rows stay at 14 px; what's on screen is what prints | S7 "gap 14, S7b gap 23…": one `[TEST-TEMP]` copy of B grown to 37 lines / 8 steps (1 page), 40 / 8 and 42 / 11 with every water salt (2 pages), each on turns 1–3: `data-pages`, the notice, both columns on every page, no row or Notes box outside its page, Set temp last, `page.pdf` Letter pages; reverted: 3 pages. vitest `brewLogFit.test` "paginate" (5), "fitAt" |
| 24 Undo can't restore a removed line whose product is inactive | Undo sends `restore: true`: the line comes back as it was, inactive mark included (the product or hop + form must still exist and fit the section; a plain add of an inactive one is still refused). If Undo is refused anyway, the sentence shows and nothing waits for Retry | S7b "gap 24…" (a `[TEST-TEMP]` malt made inactive: ✕, Undo, Saved, the line back inactive with its amount); API7 "gap 24" (a grain and a hop) |
| 25 A retired recipe renamed through the API | `PATCH /api/recipes/:id` with a new name on a retired recipe: 422 "This recipe is retired. Put it back in use to change it."; putting it back and renaming in one request works | API7 "gap 25" |

Existing tests changed by Stop 7b: S7 "gap 6…" and "gap 14…" (above); ExUnit `recipes_api_test` "rename and retire…" checks the taken name on a rename that also puts the recipe back in use (gap 25 refuses a plain rename of a retired recipe). ExUnit 3302 passed, 1 excluded (seeds 276519, 188580); vitest 657.

**Stop 7c (recheck 2's minors)**

Report: `docs/current_work/stepwise_results/d68_local_qa_recheck2_report.md`. Same keys; "S7c" tests are in `stop7.spec.ts`. **Every row was proved by revert** (each fix alone, UI and API separately).

| Gap | Fix | Test |
|---|---|---|
| 26 Esc on a line's pull-down keeps the typed text | The picker's text is always controlled: Esc puts the line's name back at once, selected (the next key replaces it), and sends nothing; as the Add pull-down clears | S7c "gap 26…" (a grist line with "Crystal", a hop line with "Mos": Esc, Esc again, then `z`, then Esc and Tab; no write sent) |
| 27 `restore: true` adds any inactive line (reverses the Stop 7b call) | `Recipes.RemovedLines` (ETS, supervised; no migration) remembers each removed line by draft + line id for 60 s, after the removal commits. Undo sends `restore_of: <removed line id>`; the API skips the inactive check only when that record matches: same draft, same section, same product (or hop variety + form), within the window, once (the record goes with any attempt). `restore: true` and anything else are a plain add. Per API machine, emptied on restart (then Undo is a plain add); a server without the table answers as a plain add, never a 500 | API7 "gap 27" (4): `restore: true` / never removed; another section, and only once; another draft, another product; after the window. API7 and S7b "gap 24" now use `restore_of`; S7b "gap 24" reverted to `restore: true` fails |
| 28 "Based on 1.0; 1.0 has been published since" on a copy | A base ref in another recipe carries `recipe: {id, name}`; the Brew Log header `based_on_recipe` / `based_on_published_recipe`. The title, picker and Brew Log say `based on "<recipe>" 1.0`; the note compares only this recipe's versions: "Copied from <recipe> 1.0; this recipe's 1.0 has been published since" | S7c "gap 28…"; API7 "gap 28"; vitest `recipesBase.test` (4) |

Existing tests changed by Stop 7c: every `[TEST-TEMP]` copy's Draft 1 now reads `based on "<A or B>" 1.0` (`tempCopy` in `helpers.ts`; BL "the longest shape…", BS knockout, T1 two people, S7 "gap 9", S7b "gap 22"). ExUnit 3307 passed, 1 excluded (seeds 671739, 125839); vitest 661; `recipes` 61/61.

**Stop 7d (recheck 3's gaps)**

Report: `docs/current_work/stepwise_results/d68_local_qa_recheck3_report.md`. Same keys; "S7d" tests are in `stop7.spec.ts`. **Every row was proved by revert** (each fix alone, UI and API separately). No API restart needed (no new process).

| Gap | Fix | Test |
|---|---|---|
| 29 A refused restore uses up the record (reverses the Stop 7c note) | `RemovedLines.match?/4` looks without taking; `forget/2` runs only after a restore is saved. A refused attempt (wrong section, draft, product, or a bad amount) leaves the record, so the right restore inside the window still works, once | API7 "gap 29" (four refused attempts, then the right restore 200, then a second 422); API7 "gap 27 › not into another section… only once" now saves the right restore after the wrong one |
| 30 A pick that hasn't saved shows the old product | A line's pick goes through the cell entries (gap 13): the picker shows the picked product at once while Saving, after a failure with "Not saved yet." (Retry sends it), and with the API's sentence when refused (Esc then puts the stored product back) | S7d "gap 30…": a slow save (held until released: the pick shows, `data-pending="saving"`, then stays) and a blocked save (the pick shows, "Not saved yet.", Retry stores it, kept after a reload). After 7d: the picker's accessible name follows the pending pick too (`labelFor`); asserted in both, and reverted it reads the stored product |
| 31 Two removals, one Undo | Each removal is undoable for its own 10 s; the ones still undoable share one bar ("Removed 2 lines"); Undo restores them all, newest first, each in its old place (ids mapped as they come back) | S7d "gap 31…": two active grist lines, then an active line and an inactive one (`[TEST-TEMP]` malt), each back in order with the inactive mark; a removal past its 10 s leaves the bar, and Undo brings back only the other |

ExUnit 3308 passed, 1 excluded (seeds 2766, 748673); vitest 661; `recipes` 63/63.

After Stop 7d: S7 "gaps 19, 20…" checks the salt error on the row it filled, by id. It failed 2 in 10 when it re-found "the first salt row", because the catalog's other salts can render ahead of it after the fill. Pinned, it passed 20 in 20.

**Stop 8 (DEV QA gaps 1 and 3, recheck 4's gaps 32 and 33)**

Reports: `docs/current_work/stepwise_results/d68_dev_qa_report.md` (DEV gaps; gap 2 left as it is, Matt's call: a blank Minutes or Day is allowed) and `d68_local_qa_recheck4_report.md`. "S8" tests are in `stop8.spec.ts`. **Every row was proved by revert** (each fix alone, UI and API separately). DEV 1 adds an API parameter, so the local API needed a restart for S8 "DEV 1" (no migration, no new process).

| Gap | Fix | Test |
|---|---|---|
| DEV 1 A second Bittering tick is refused (422) and "Not saved · Retry" sticks | The tick sends `bittering: true, move_bittering: true`: the API clears the other bittering line in the same transaction (a refused line rolls the clear back). A direct write without `move_bittering` keeps the rule (at most one, Boil only). The suggestion row follows the new line (`data-line`) | S8 "DEV 1…" (B's Citra set to Boil, ticked: one PATCH, 200; Citra checked, Magnum not; the row under Citra; kept after a reload); ExUnit `recipes_api_test` "Stop 8 (DEV gap 1)" (plain write 422; a whirlpool hop with the flag 422 and Magnum keeps the mark; with the flag 200, one bittering line, `calc.bittering.line_id`) |
| DEV 3 A draft published in another tab stays editable; its edit sticks at "Not saved · Retry" | A refusal of the whole draft (`errors.base`) reads the version and the recipe again; if it's published (or the recipe retired) the queue halts, the editor shows the sentence (the conflict alert) and the version as it is, read only: no Publish, Rename, save line or Retry | S8 "DEV 3…" (published through the API, then an amount edit: "Version 1.0 is published. Make a new draft to change it.", the version chip, no cells; then a recipe retired through the API: its sentence and the Retired mark) |
| DEV 1 + 3, the stuck "Not saved" | `draftQueue`: Retry is only for failures a retry can fix (no answer, a 5xx). A 4xx shows its sentence on the cell (or the page) and the indicator reads "Not saved: see why in red." with no Retry, until a later save goes (then Saved), the cell sends again, or Esc drops it | S8 "stuck Not saved…" (a mocked 422 on an amount: the sentence, no Retry; another amount saves: Saved; a mocked 503: Not saved with Retry, Retry saves); vitest `draftQueue.test` (refused, 5xx, halt, dropping the last failed write) |
| 32 During a pending or failed pick, the rest of the row shows the old product | While a line's pick is Saving, failed or refused, its row reads as the pick: the picked maker (Maltster / Manufacturer), "…" for what only the saved line can say (extract, °L, °Lintner, lot, IBU, alpha, sugar content, unit, ferm temp), the line's labels, and the section summary. Esc on a failed pick now puts the stored product back (as on a refused one), and with nothing left unsaved the indicator leaves "Not saved" | S8 "gap 32…" (held save: "…" in Extract %, °L, °Lintner and Lot, summary names Munich, then the real values; blocked save: Pilsner's row "…", Esc: Munich's details and summary back, no Retry; Munich after a reload) |
| 33 Keys typed into a pull-down whose pick is saving are dropped | The pull-down's value keeps its object identity until it names another product (the catalog's options are rebuilt on each editor render, and MUI resets the typed text whenever the value object changes, focused or not). A search typed while a pick saves now survives the save landing; the list is the new search's | S8 "gap 33…" (pick Munich, held; type "Sample", the first save lands, type " Pilsner": the box reads "Sample Pilsner", every option matches, Enter picks [SEED] Sample Pilsner; two PATCHes; kept after a reload). Reverted, the box reads "[SEED] Sample Munich Pilsner" |

Existing tests changed by Stop 8: S7 "gap 4…" (a server refusal now reads "Not saved: see why in red.", no Retry) and S7 "gap 7…" (the salts' failing save is a 503, which Retry fixes; a 422 is no longer retried).

ExUnit 3308 passed, 1 excluded (seeds 919539, 184524); vitest 664; `recipes` 68/68; `d68-stop-0` 12/12.

**Stop 9 (recheck 5's gaps 34 and 35)**

Report: `docs/current_work/stepwise_results/d68_local_qa_recheck5_report.md`. "S9" tests are in `stop9.spec.ts`. **Every row was proved by revert** (the API and UI halves of 34 separately). No migration, no new API parameter.

| Gap | Fix | Test |
|---|---|---|
| 34 Undo of a removed bittering hop is refused once another hop was marked; the save line reads Saved | A restore (`restore_of`, Undo) of a bittering line while another line has the mark comes back without it; with no other mark it comes back marked, as before. A plain add keeps the rule. A restore refused anyway stays refused in the queue, so the save line reads "Not saved: see why in red." | S9 "gap 34…" (B's Citra to Boil; ✕ Magnum, tick Citra, Undo: Magnum back in its place with its amount, unmarked, Citra marked, kept after a reload; a stubbed 422 on Undo: the sentence, "Not saved: see why in red.", no Retry); ExUnit `recipes_stop7_test` "gap 34 (Stop 9)" (back marked when none has it; unmarked after another took it; a plain add 422; one bittering line) |
| 35 The hop Use pull-down shows the old Use while the new one is saving or queued; choosing again sends a second write | Every line's Use / When pull-down (Hops, Sugars, Spices, Process aids), the mash step's type, and the Bittering tick are keyed cell writes: the choice shows at once while Saving, queued, failed ("Not saved yet.", Retry sends it) or refused (the sentence; Esc puts the stored one back). Choosing what's shown sends nothing. Min or day and the Bittering box follow the Use just chosen | S9 "gap 35…" (held saves: Hop stand shows at once, Hop stand again sends nothing, Boil, the tick shows at once; 3 PATCHes in order; queued behind a failed amount: the untick shows with "Not saved yet.", Retry saves it; a stubbed 422: Hop stand with the sentence, "Not saved: see why in red.", Esc back to Whirlpool; kept after a reload). Reverted, the pull-down read "whirlpool" while Hop stand saved |

ExUnit 3309 passed, 1 excluded (seeds 634177, 436755); vitest 664; `recipes` 70/70; `d68-stop-0` 12/12.

## D67: Planned need

Spec `docs/current_work/specs/d67_planned_need_spec.md` §15; plan `docs/current_work/planning/d67_planned_need_plan.md`; record `docs/current_work/stepwise_results/d67_planned_need_COMPLETE.md`. Playwright paths are under `regression/`; ExUnit under `rockcut_api/test/`. **ExUnit only** and **not covered** rows say why. `production` specs run at 4 workers (D71 copies), the `ingredients` and `recipes` ones at one.

| §15 scenario | Playwright | ExUnit |
|---|---|---|
| **Recipe on the batch** | | |
| Plan batch for a brand at 14 bbl: Recipe defaults to its recipe in use, Turns 2; the batch dialog shows it; reload: same | `production/d67-batch-recipe` "Plan batch at 14 bbl…" | `d67_batch_recipe_test` "Plan takes the brand's default…" |
| Turns 3 on 14 bbl: the dialog says "3 turns × 7 bbl = 21 bbl"; Save is allowed | `d67-batch-recipe` "Turns 3 on 14 bbl…" | `production/batch_recipe_test` "pure rules" (turns; the sentence is the UI's) |
| The volume mismatch flag; Set volume to 21 bbl clears it; a 15 bbl batch at 2 turns, signed off, reopens at 16 | `d67-batch-recipe` "the volume mismatch flag (Stop 5)…" | `production/need_flags_test` "volume_mismatch (§4.2, L2)" |
| Change the brand: the recipe clears and the new brand's default is offered | `d67-batch-recipe` "changing the brand clears the recipe…" | `d67_batch_recipe_test` "a brand change through the dialog…" |
| A brand with no recipe: save works; the bar tooltip says "No recipe: planned need not counted" | `d67-batch-recipe` "changing the brand…" (dialog and bar tooltip), "a brand with no recipe plans without one" (Plan) | `batch_recipe_test` "a retired recipe is skipped; a brand with none plans without a recipe"; `planning/need_test` "no recipe: nothing counted…" |
| `breweryMgr`, Edit batch on a planned batch with no number and on a split part: both save (6285) | `production/d67-edit-batch` "6285…" | `controllers/batch_edit_number_test` (3: both save; a brewed batch with none is 422) |
| Split 14 bbl 7 / 7: each part's Need is half the parent's | `d67-batch-recipe` "Need follows the turns by day… and a split part's Need is its share", "a split part shows its parent's recipe and its share, read-only" | `planning/need_test` "a split 7 / 7…"; `batch_recipe_test` "a split's part refuses recipe fields…" |
| Over two days at 21 bbl: Turns 3, "Day 1: 2 turns · Day 2: 1 turn"; Need two thirds / a third; 1 + 2 kept after reload; untick: all on day 1 | `d67-batch-recipe` "over two days at 21 bbl…", "Need follows the turns by day…" | `d67_batch_recipe_test` "a two-day brew shows its split"; `need_test` "a two-day 2 + 1…"; `batch_recipe_test` "turns by day on a two-day brew" (4) |
| (deviation) Untick "over two days" on an existing batch | **not covered:** the setting is offered in Plan only (an existing batch's two-day setting can't change; COMPLETE "Deviations", Stop 2). The Plan untick is tested | |
| **Publish → Move batches** | | |
| #1, #2 ticked, X1 unticked; untick #2, Move: #1 on 1.1, #2 and X1 on 1.0; History says so | `production/d67-move-batches` "Publish 1.1: #1 and #2 ticked…" | `d67_batch_recipe_test` "Publish → Move batches (§4.3)" (5) |
| Publish recipe B (no batches): no question | `d67-move-batches` "Not now moves none; a recipe with no batches publishes without a question" | `d67_batch_recipe_test` "…publishing with none asks nothing" |
| **Planned need** | | |
| Two planned batches on one hop, stock for the first only: the earlier has no flag, the later is short by the difference, lots in use-list order | `production/d67-planned-need` "two batches on one hop…", "the shortage flag (Stop 5)…" | `need_test` "two batches on one hop…"; `need_flags_test` "ingredient_short (§6.1)" |
| A day 7 dry hop of an earlier batch and a day 3 boil hop: the day 3 boil hop gets the stock first | `d67-planned-need` "a day 7 dry hop…" | `need_test` "a day 7 dry hop of an earlier batch comes after a day 3 boil hop" |
| A pencilled batch with a big need: no flag, no change in To order; its dialog says "not counted" | `d67-planned-need` "a pencilled batch with a big need…" | `d67_planned_need_test` "a pencilled batch: worked out, \"not counted\"…" |
| Turns 2 → 1: the shortage clears | `d67-planned-need` "Turns 2 → 1 clears the shortage" | `need_test` "turns 2 → 1 clears a shortage" |
| **Shortages and fix buttons** | | |
| Add to an order: the supplier's open order gets a line in whole packs; the flag says "on order"; receiving clears it | `production/d67-fixes` "Add to an order…" | `d67_fixes_api_test` "whole packs; the single open order, else none; never the device" |
| Use a substitute: `breweryMgr` lists Pilsner-Barke for Pilsner; `brewer1` chooses it: the flag clears, Need shows it; Undo puts it back | `d67-fixes` "Use a substitute…" (made-up `[TEST-TEMP]` grains, not the named products) | `need_flags_test` "Use a substitute (§6.2 item 2)" (4); `d67_fixes_api_test` (substitutions with Undo and Remove); `migrations/d67_substitutes_test` |
| Pick another recipe or version from the flag | `d67-fixes` "Pick another recipe or version…" | |
| Move the batch from the flag | `d67-fixes` "Move the batch: filled with the latest day before its brew day that the stock covers…" | `need_flags_test` "cover_day (§6.2 item 4)"; `d67_fixes_api_test` "cover_day: people and the device" |
| (deviation) "moving later than a receipt clears the flag" | **not covered:** not offered. Moving later never frees planning's stock (receipts aren't planned), so Move offers the latest covering day before the brew day; a receipt clears the flag by itself (Add to an order's test) | |
| **To order** | | |
| Minimum 4 packs, 3 on hand, 0 on order, 2 packs of planned need: To order 3; the Planned need cell opens the two batches | `ingredients/d67-planned-need` "minimum 4, 3 on hand…" | `d67_planned_need_test` "To order (§7)" |
| No minimum: shows with need above stock; blank with need below | `ingredients/d67-planned-need` "no minimum…" | `d67_planned_need_test` "no minimum…" |
| (also) a hop's Use order shows the form's planned need; To order at 360 px | `ingredients/d67-planned-need` "a hop's Use order…" | `d67_planned_need_test` "one answer everywhere" |
| **Locations** | | |
| After migration: a grain lot all in the Warehouse, a process aid On-site | `ingredients/d67-locations` L1 (on the reseeded DB) | `migrations/d67_stock_locations_test` (the fill rule, and down) |
| `brewer1` moves 4 lb Warehouse → On-site: both update, totals unchanged; more than is there is refused | `d67-locations` L2 | `d67_locations_test` "Move (§8.2)" (3); `authz_parity/locations_test` (moves) |
| Receive hops: Warehouse by default; one allocation to On-site | `d67-locations` L3 | `d67_locations_test` "receiving (§8.2, L11)" |
| Count On-site only: the Warehouse is unchanged | `d67-locations` L4 | `d67_locations_test` "count (§8.2, reading 2)" |
| `breweryMgr`: add "Cold room", rename it; a location with stock can't be deactivated (lots named) | `d67-locations` L5 | `d67_locations_test` "the Locations list" |
| (also) Move at 360 px, phone Back closes it | `d67-locations` P1 | |
| **Ready to use** | | |
| Hops in the Warehouse brewing tomorrow: not ready on brew day only (grain ready from the Warehouse); Move clears it; Hops lead time 8 flags the dry hop day | `d67-locations` RF1 | `need_flags_test` "not_ready_to_use (§8.3)" (the lead-time window; moving the hops) |
| Untick Warehouse for Grains: the grain flagged; a new location starts unticked; ticked for Hops with the hops there: no flag | `d67-locations` RF2 | `need_flags_test` "moving the hops on site clears it; unticking…", "a new location starts unticked…"; `d67_locations_test` "add (at the end, unticked for every type)…" |
| A sugar received into the Warehouse, used within the lead time: flagged | `d67-locations` RF3 | `need_flags_test` "the lead-time window…" (any type by its key) |
| (also) the settings: seeds, edit, limits, 360 px, brewer1 and the device view only | `d67-locations` R1–R4 | `d67_fixes_api_test` "managers and owners change it; brewers and the device see it" |
| **Recipe additions** | | |
| First Wort IBU = the same hop at full boil × 1.1; bittering allowed; the suggestion shows | `recipes/d67-additions` "First Wort: its IBU…" | `recipes/d67_first_wort_calc_test`; `d67_recipe_additions_test` "First Wort (§9.1)" |
| `breweryMgr` sets the factor to 1.0: the IBU drops to full boil | `d67-additions` "the First Wort factor…" | `d67_recipe_additions_test` "the First Wort factor (§9.1, §11)" |
| A draft published as "Citra short" shows "1.1 · Citra short"; renamed after a batch uses it | `d67-additions` "a published version keeps its name…" | `d67_recipe_additions_test` "version names (§9.2)" |
| Delete 1.1 (latest, no batches): gone, with a note; the next minor is 1.1 again; delete 1.2 between 1.1 and 1.3: a gap; 1.0 used by #1 refused naming #1 | `d67-additions` "delete the latest…", "delete is refused for a used version…" | `d67_recipe_additions_test` "delete a version (§9.3, L14)" (the latest, a gap, used, the only version) |
| (also) the version menu at 360 px | `d67-additions` "360 px…" | |
| **Refusals** | | |
| The brewhouse device sees Need and flags; Use a substitute and Move the batch, never Add to an order | `d67-fixes` "the brewhouse device: sees the shortage flag…" | `d67_fixes_api_test` "the schedule's flags carry `fix`; the device sees them" |
| The device sets a batch recipe with a staff code | **ExUnit only:** `d67_batch_recipe_test` "the brewhouse device (L13)" (2: with a code, recorded as the person; a Taproom person's code can't, another device 403). The device's Recipe picker is the same dialog the people tests use; a Playwright test would only add the staff-code prompt, which D50's specs cover | `d67_batch_recipe_test` |
| The device: no substitutes list editing, no stock Move, no settings edits (403 with a sentence) | `d67-locations` R4 (settings view only); **the rest ExUnit only** (the device has no Ingredient Library writes since D68 Stop 0b, so there is no button to press) | `d67_fixes_api_test` (substitutes PUT), `authz_parity/locations_test`, `device_route_matrix_test` (the D67 routes classified) |
| The device chooses a substitute with a staff code | **ExUnit only:** `d67_fixes_api_test` "the device with a staff code (L13); without one 422; a bartender 403". The Playwright device test stops at the buttons shown | `d67_fixes_api_test` |
| `bartender1`, `office1`, a Taproom device: none of the new screens; API 403 | **ExUnit only.** The new screens sit inside pages those people can't open already (Gantt, Ingredient Library, Brewery settings: D31, D41, D68 Stop 0b Playwright); the new routes' 403s are API checks | `authz_parity/locations_test`, `d67_planned_need_test` "permissions…", `d67_fixes_api_test`, `d67_recipe_additions_test` "permissions (§11)", `device_route_matrix_test` |
| `brewer1`: Locations list and the two settings view-only; API 403 on writes | `d67-locations` R3 (Ready to use view only) | `authz_parity/locations_test` (adds, renames, reorders, Ready to use only as an owner or Brewery manager) |

**Stop items outside §15**

| Item | Coverage |
|---|---|
| Stop 0: schedule and board read timing (`ReadTiming`, `Server-Timing`) | ExUnit `controllers/read_timing_test` (2) |
| Stop 0: reseed in stages, task 6710 (order, idempotent, a failed stage then a rerun) | ExUnit `seeds/d67_setup_stages_test` (3) |
| Stop 3 item 0: the recipe editor asks for the product list once per open (was 8; 634 in one DEV run) | `recipes/d67-product-fetches` (`@smoke`) |
| Stop 4: one planned-need answer in the schedule, product, Use order, To order and Totals | ExUnit `d67_planned_need_test` "one answer everywhere"; `planning/need_input_test` (query ceiling 14) |
| Stop 5: `tsc -b` clean | `pnpm typecheck` (`tests/RUNNING.md`) |

## D66: Brew day

Spec `docs/current_work/specs/d66_brew_day_spec.md` §15 and §3; plan `docs/current_work/planning/d66_brew_day_plan.md`; record `docs/current_work/stepwise_results/d66_brew_day_COMPLETE.md`. Playwright paths are under `regression/`; ExUnit under `rockcut_api/test/rockcut_api/` (`production/` unless named). The `production` and `ingredients` specs run at 4 workers (D71 copies; `ingredients` since 6711), `recipes` at one. Every D66 spec makes its own `[TEST-TEMP]` products, lots, brinks, brands, recipes and batches: §15's names (#P, YB2, H-14, Ana) are the test's own rows, not the seed's. **GAP** = no automated test of the screen step: the QA agent starts with these.

| §15 scenario | Playwright | ExUnit |
|---|---|---|
| **The batch's own recipe** | | |
| Batch page → Recipe → boil hop 2.0 → 2.5 lb: "Own recipe · from A 1.0"; Need 5.0 lb; Publish 1.1: Move batches doesn't list it | `production/d66-own-recipe` "a hop changed on the batch…" | `d66_batch_copy_test` "batch scope: the first change copies…", "lists a following batch; not one with its own copy…" |
| The batch's recipe changed to B: "Replace this batch's own recipe?"; No keeps it | `d66-own-recipe` "Edit Batch to another recipe asks first…" (Edit Batch; the Gantt's batch dialog asks the same through the API's 422 and has no test of its own) | `d66_batch_copy_test` "asks first when the batch has its own copy…", "a batch without a copy changes without asking"; `controllers/d66_batch_recipe_api_test` |
| Skip Whirlfloc, split the base malt, replace a hop with another variety: Need follows; planned against used shows each | `d66-own-recipe` "skip, put back, and split a line…" (skip, Put back, split); `d66-batch-page` "the sections from one read…" (planned 600 lb against used 300 lb). **Replace a hop: ExUnit only** (no spec drives the batch editor's product cell) | `d66_batch_copy_test` "skip: kept and marked…", "split: two lines from one, both in Need; replace: another variety" |
| Turn 2 on A 1.1 on the Turns list: Need per turn, "Mixed recipes" | `d66-own-recipe` "turn 2 on 1.1 from the Turns list…" | `d66_batch_copy_test` "set, clear, refused for a draft and once the turn is finished; Need per turn; Mixed recipes" |
| Start turn 2 offers A 1.1; Other recipes… → B: targets and Brew Log are B's | **GAP (Playwright):** no test picks Other recipes… in Start turn | `d66_brew_day_test` "turn 2 offers turn 1's own pick…"; `d66_batch_copy_test` "a turn on another recipe gets its own copy…"; `d66_batch_page_test` "for a started turn and one not started" (the turn's own sheet) |
| After turn 2's first check-off its recipe can't change; the batch to C: only turns not started without a pick follow | **GAP (Playwright)** | `d66_brew_day_test` "the first check fixes the turn's recipe"; `d66_batch_copy_test` "asks first… turns with a pick keep it" |
| **Brewing a turn** | | |
| Start turn 1: batch number, Brewing; grain 6 sacks + 15 lb; on hand drops | `production/d66-brew-turn` "Brew from the batch page: start, grain and hop spill…" | `d66_brew_day_test` "turn 1 numbers the batch, sets Brewing, makes the copy…", "grain by sacks + loose…" |
| The mash salts checked | **ExUnit only:** the spec's recipes have no salts; Stop 2 checks a salt per part the same way as a line | `d66_brew_day_test` (salt parts through `turn_lines`, "Need: …"); `d66_batch_page_test` "every line with an amount and every salt…" |
| Need stops counting turn 1's grain; turn 2's still counts | **ExUnit only** (the spec's Need reads are D67's, unchanged) | `d66_brew_day_test` "Need: a turn's checked line stops counting; the other turn's still counts" |
| Hop spill: "Switched to lot H-14 for 0.6 lb", weighted alpha, IBU | `d66-brew-turn` "Brew from the batch page…" (spill sentence); IBU on `d66-batch-page` (Turns' IBU, the Brew Log's per hop) | `d66_brew_day_test` "a hop spills into the next lot…"; `d66_readings_test` "a spill's weighted alpha, the turn's total so far, and the batch average" |
| 0.5 lb in all lots for 2.0 lb: checked, **Source needed** 1.5 lb | **GAP (Playwright):** the screen's Source needed line isn't asserted | `d66_brew_day_test` "not enough in all lots: checked, Source needed…"; `d66_batch_page_test` "Source needed shows when a check couldn't be covered" |
| Un-check: stock back; after a count, refused with the count's date | `d66-brew-turn` "Brew from the batch page…" (Un-check). **The count refusal: ExUnit only** | `d66_brew_day_test` "un-check puts the stock back; after a count it's refused with the count's date" |
| Pre-boil 13.2 °P at 8.3 bbl → sugar offer → 20 lb → check → expected OG up; 1.059 SG = 14.5 °P | `production/d66-readings` "pre-boil 13.2 °P at 8.3 bbl → sugar offer…" | `d66_readings_test` "§15: pre-boil 13.2 °P…", "Calc.plato/1 and sg/1 against the table vitest reads too"; vitest `gravity.test.ts` |
| Finish turn 1 with OG blank: asked, Finish anyway | `d66-brew-turn` "Brew from the batch page…" | `d66_brew_day_test` "finish lists what's missing…"; `d66_readings_test` "Finish lists OG and knockout volume from the readings table" |
| Turn 2: lots continue from turn 1; Aim for | `d66-readings` "turn 2: Aim for…". **Lots continue: ExUnit only** | `d66_brew_day_test` "later turns continue the lot the previous turn ended on"; `d66_readings_test` "turn 2: aim for…" |
| Finish turn 2: "Check off Brew day?" Yes: Fermenting; the Gantt's step done | **GAP (Playwright):** the specs finish turn 1 of 2 only | `d66_brew_day_test` "finish lists what's missing; the step is offered after the day's last turn" |
| 360 px: no sideways scroll | `d66-brew-turn` "one column, no sideways scroll…"; `d66-readings` "readings in one column…" | |
| Phone Back from the turn screen with a Not saved line asks | **GAP (Playwright):** `d66-unsaved` covers the guard on the recipe editor and the batch's own recipe, not the turn screen | |
| **Brewhouse device** | | |
| Brew turn 1 → code → "Brewing: …"; no new question for 30 min; after 30 idle minutes, asked | `d66-brew-turn` "Start asks a code; checks send it…", "30 idle minutes…" (fast-forwarded clock). The spec opens the turn by URL, not the step dialog | `d66_brew_day_test` "the device starts and checks only with a code, as that person"; `authz_parity/brew_turn_test` |
| "Not … ? Enter your code" → another code: the line shows them | `d66-brew-turn` "Start asks a code…" | |
| Hand over: header changes; History shows both | `d66-brew-turn` "Start asks a code…" (`handed_over` once) | `d66_brew_day_test` "hand over: the holder changes and History shows both" |
| A Taproom device can't open `/batches/:id/turns/1` | `devices/d66-taproom-brewery-urls` (local QA gap 11: `/batches`, a batch, its turn and Brew Log go Home) | `device_route_matrix_test` (every route × `taproomDevice`); `d66_batch_page_test` "… a taproom device can't" |
| **Slow network and two people** | | |
| Three quick checks on a slow network: Saving → Saved in order | `d66-brew-turn` "a double tap on a slow network writes one check…" (one line, two taps) | `d66_brew_day_test` "the same client id twice writes one check…", "a check through the route with the screen's UUID client id…" |
| Network dropped: Not saved and Retry; Retry saves once; leaving asks (6895 recheck) | **GAP (Playwright):** QA on the device, devtools offline | the client id test above |
| Two people on one turn: different lines, both see both; the same line: stale sentence and reload | **GAP (Playwright)** | `d66_brew_day_test` "a line someone checked already is a stale check naming them", "… a stale check is 409 with the sentence"; `d66_readings_test` "per-reading staleness…" |
| **Corrections** | | |
| `breweryMgr` on a finished turn: 315 → 300 lb; lot +15; History; packaged: Edit gone | `d66-brew-turn` "Brew from the batch page…" (a correction by `brewer1` on a turn in progress). **A finished turn and a packaged batch: ExUnit only** | `d66_brew_day_test` "correct 345 → 330 lb: the lot goes up 15, History keeps old and new", "a packaged batch's turns can't change" |
| **No brew record** | | |
| Check off a batch with no turns: "No brew record… Check off anyway?" → Yes; nothing left stock; Need stops; then Brew turn 1 is allowed | **GAP (Playwright):** the Gantt question isn't clicked by any spec (`Made.checkOff` in `production/schedule.ts` sends the approval through the API) | `d66_brew_day_test` "no turn started: needs_no_record_approval; approved, Need stops counting brew-day lines" |
| **Yeast** | | |
| Pitch from a brink: weight from its count, changed to 30, saved; on hand drops; the batch page shows it under turn 1 | `production/d66-yeast` "pitch from a brink…" | `d66_yeast_test` "from a brink: D64's pitch with the batch…", "the screen: a brink's weight from its count…", "pure: both turns…" |
| No record → Yeast source needed on the batch page and bar → Add yeast from "A batch" → Link a source: flag clears, drawn on the pitch day | `d66-yeast` "No record → flagged on the batch page and the bar → Link a source…" | `d66_yeast_test` "no record: …", "a brink: the draw dated the pitch day, the flag clears", "from a batch: strains and generation default…" |
| Add yeast before a record ("replaced by"); inside one with a later count: refused | `d66-yeast` "Add yeast from a brink: dated before its record…" | `d66_yeast_test` "dated before an existing record…", "inside a record with a later count…"; `yeast/backdating_test` (each branch) |
| Purchased bricks: "Draw down lot … by 2?" Yes / No | `d66-yeast` "a purchased lot…" | `d66_yeast_test` "lab yeast: generation 0…; draw down yes, no, and no lot" |
| (also) the device pitches with the held code; 360 px and phone Back | `d66-yeast` "a pitch with the held code…", "the Pitch section and Add yeast: no sideways scroll…" | `d66_yeast_test` "the brewhouse device pitches and adds yeast only with a staff code" |
| **Batch page and Brew Log** | | |
| The page's sections; Show Brew Log for turn 1; print preview one page | `production/d66-batch-page` "the sections from one read, then Show Brew Log…" | `d66_batch_page_test` "summary, recipe planned against used…", "a turn before brewing is the blank sheet…" |
| Deleted on the Gantt, Back: "This batch was deleted" (D63); phone Forward: the same (6302) | `production/d66-deleted-batch` (both tests) | |
| (also) Add note in Denver time (4986); recipe-less Brew Log (6712); 360 px; the device view only with Add note by code | `d66-batch-page` "Add note in Denver time…", "a recipe-less turn…", "no sideways scroll…", "view only; Add note asks for the code…" | `d66_batch_page_test` "notes and the turns' events in time order, in Denver time", "a recipe-less turn: the same sheet…", "Add note on the brewhouse device…" |

**§3 carry-ins (Stop 0) and the stop items**

| Task / item | Coverage |
|---|---|
| 6507 bittering hop Use | `recipes/d66-carry-ins` (2) |
| 6895 two saves in one batch dialog | `production/d66-batch-dialog` "6895…"; QA rechecks on the device on a slow network |
| 6896 stale recipe save | `d66-batch-dialog` "6896…" (two people) |
| 6897 Batches list at 360 px | `production/d66-batches-list` (per status) |
| 6898 Taproom device typed Brewery URLs | `devices/d66-taproom-brewery-urls` |
| 6899 Record movement's Location help | vitest `src/lib/d66StopZero.test.ts` (`drawOrderHelp`, each lot order); `ingredients/d63-stop-2` "Record movement: In use order by default…" (the hop case it caught) |
| D70's 3 `react-hooks` lint errors; 4084 | `pnpm lint`: 0 errors, none in `src/` (Stop 5) |
| Maker search loses typing | `ingredients/d65-fix-3` (the D70 carry-in test; the retry removed) |
| 4986 log time in Denver | `d66-batch-page` "Add note in Denver time…"; `d66_batch_page_test` (winter and summer) |
| 5203 labelled selects | `production/d66-batch-form` "5203…" (D72 Stop 7a: waits for Edit Batch's Back entry to come off before the `goto`) |
| 4989 batch form checks | `d66-batch-form` "4989: /batches/new…", "4989: Rating refuses 0 and 2.5…" |
| D63 carry-in, 6302 deleted batch | `production/d66-deleted-batch` |
| 6303 missing ingredient on a yeast product | `ingredients/d63-fix-2` "6303…"; `rockcut_api_web/controllers/d66_stop0_test` |
| 5910 a finished step doesn't block the drag | **ExUnit only:** `production/test_results_test` "5910: …" (2). The drag is D47's, unchanged in the UI; the hint reads the same rule (`gantt.ts`) |
| 3856 repo telemetry | **ExUnit only:** `repo_health_test` (a log line, no UI) |
| Code splitting | `app/d66-lazy-chunk` (2); bundle sizes in the record |
| 6711 `ingredients` at 4 workers | the full runs (record: Runs, "`ingredients` at 4 workers") |
| `pickBrand`, `[TEST-TEMP]` brands with recipes | the five specs that use it; `seeds/d66_cleanup_test` |
| `impact.ts` couplings | `pnpm e2e --changed --dry-run` self-check |
| 6503 Not saved on leaving | `production/d66-unsaved` (2) |
| 6712 recipe-less Brew Log | `d66-batch-page` "a recipe-less turn…"; `d66_batch_page_test` |
| 4987 °Plato | `d66-readings` (°P and SG); `d66_readings_test`; vitest `gravity.test.ts` |
| Add line on a recipe-less turn (L8) | `d66-readings` "Add line on a recipe-less turn…"; `d66_readings_test` |
| Undo start (LEAD 4) | `d66-brew-turn` "the holder undoes a start from the menu…"; `d66_brew_day_test` "Undo start" (6) |
| Batch mash steps editable (Stop 5) | **ExUnit only:** `d66_batch_page_test` "add, change, reorder and remove…"; QA taps it |
| Recipe Scale in one write | `recipes/stop7` "S7 gap 7: Scale ingredients…"; `d66_batch_page_test` "every line with an amount and every salt, one lock_version step" |
| Bittering default draft | **ExUnit only:** `d66_readings_test` "after a hop lot change: offered at those lots' alpha; Yes makes a draft" |

**Local QA fixes** (`stepwise_results/d66_local_qa_report.md`; each in the record's "Local QA fixes")

| Gap | Coverage |
|---|---|
| 20 reseed with brewed `[TEST-TEMP]` batches | **ExUnit only:** `seeds/d66_cleanup_test` "a [TEST-TEMP] batch's brew day and a check on a [TEST-TEMP] product's line go with setup…" |
| 1 auto lines' planned amount | **ExUnit only:** `d66_batch_page_test` (gap 1) |
| 4 °P kept to two decimals | `d66-readings` "readings in one column…" (14.22 after a reload); `d66_readings_test` (gap 4); vitest `gravity.test.ts` (round trip) |
| 5, 15 expected OG and Need's target | **ExUnit only:** `d66_readings_test` (gaps 5 and 15) |
| 6 two people change the same line | `d66-brew-turn` "two people change the same line…"; `d66_brew_day_test` (gap 6) |
| 3 Change… swaps product and Use | `d66-brew-turn` "Change… swaps a hop to Whirlpool and the grain…"; `d66_brew_day_test` "Change… changes a hop's Use and a grain line's product…" |
| 9 no Add Batch on the device | `d66-brew-entry` (the device has no `batches-add-button`) |
| 12 a finished turn keeps its specs | **ExUnit only:** `d66_readings_test` (gap 12) |
| 8 the bittering default offer | **ExUnit only:** `d66_readings_test` (gap 8) |
| 10 History's Denver date | **ExUnit only:** `d66_brew_day_test` "History: the Denver date beside the Denver time" |
| 13 Add yeast from a batch, Strain blank | **ExUnit only:** `d66_yeast_test` "from a batch with Strain blank…" |
| 16 phone Back on Make a draft | `d66-batch-page` "no sideways scroll; phone Back closes Add note and Make a draft" |
| 17 a taken batch number | **ExUnit only:** `d66_stop0_test` "Edit Batch with another batch's number…" |
| 18 (6303) a missing ingredient | **ExUnit only:** `d66_stop0_test` 6303 "Add", "Edit" (the sentence) |
| 19 a delete held by checked lines | **ExUnit only:** `d66_brew_day_test` "a batch with a checked line: the delete says so…" |
| 7 the Add line amount hint | `d66-readings` "Add line on a recipe-less turn…" (the hint, a refusal as a sentence, `55 x 2`) |
| 11 (6898) the Taproom device's batch URLs | `devices/d66-taproom-brewery-urls` (four `/batches…` URLs) |
| 14 the Log's reading names; the changed line | vitest `d66StopTwo.test.ts` "names every reading key and the changed line"; `d66_brew_day_test` gap 3 test (the payload) |
| LEAD 3 the Gantt batch dialog's "Replace this batch's own recipe?" | `d66-batch-dialog` "the Gantt batch dialog: Save recipe on a batch with its own recipe asks first…" |

**Added at the gate (spec §5.1, Matt, 2026-12-16)**

| Scenario | Playwright | ExUnit / vitest |
|---|---|---|
| Brewery → Batches after Production opens the list (brewer1) | `production/d66-brew-entry` "Brewery → Batches after Production opens the list" | `production/d66_brew_queue_test` "… the Batches list → 200 / 403" (every persona) |
| The brewhouse device: Dashboard and Batches in its nav, the list view only | `d66-brew-entry` "Dashboard and Batches in its nav; the Brew card opens Start…" | `d66_brew_queue_test` "the brewhouse device reads all three; a Taproom tablet doesn't"; `device_route_matrix_test` (`GET /api/batches`, `…/next_turn`, `…/brew_queue` in `@brewery_device_ok`) |
| The Taproom tablet: no Batches or Dashboard | `d66-brew-entry` "no Brewery heading, so no Batches or Dashboard" | the same two (403) |
| The turn screen's batch number opens the batch page (people, device) | `d66-brew-entry` (brewer1 from the Gantt, the device from the Brew card); `d66-brew-turn` "Brew from the batch page…", "Start asks a code…" | |
| The Gantt batch dialog's "Open batch page" | `d66-brew-entry` "the Gantt batch dialog: Brew on the brew day…" | |
| Brew on the Gantt batch dialog: turn 1 with Start open | `d66-brew-entry` "the Gantt batch dialog: Brew on the brew day…" | vitest `src/lib/d66Gate.test.ts` (`brewTarget`) |
| ± 1 day: Brew the day before and after, not two days off | `d66-brew-entry` "± 1 day…" (the Gantt dialog) | vitest `d66Gate.test.ts` (`inBrewWindow`, `brewOffered`); `d66_brew_queue_test` "in_window?…" |
| Brew on the board's brew-day card; tapping the card still opens its menu | `d66-brew-entry` "the board's brew-day card…" | |
| The next unfinished turn; none left | **ExUnit only** for turn 2 and none left (the spec's batches have one turn) | `d66_brew_queue_test` "next_of…", "the answers: … null once every turn is finished" |
| Dashboard's Brew card: today's batch, the rest by brew day, each opens its next turn | `d66-brew-entry` "Brewery → Dashboard's Brew card…" | `d66_brew_queue_test` "today's window and the rest, by brew day…", "never a pencilled batch, a No brew record batch…", "a batch with no recipe: turn 1", query count 2 vs 6 |
| The device's Brew card; Start still asks a code | `d66-brew-entry` (the card opens Start; saving it with a code is `d66-brew-turn`'s device test) | |
| Brew on the board on the brewhouse device | **GAP (Playwright):** the same `TaskCard` as people's; QA taps it | |

**GAPs for the QA agent first:** Start turn 2 → Other recipes…; a turn's recipe locked after its first check; Source needed on the turn screen; Finish the day's last turn → "Check off Brew day?" → Fermenting and the step done on the Gantt; phone Back from the turn screen with a Not saved line; the network dropped (Not saved, Retry once); two people on one turn; a finished turn's correction by `breweryMgr` and Edit gone once packaged; No brew record from the Gantt, then Brew turn 1; a Taproom device typing `/batches/<id>/turns/1`; the batch copy's mash steps; Brew on the board's card on the brewhouse device.

## D72: Brew turn screen

Spec `docs/current_work/specs/d72_turn_screen_redesign_spec.md` §15 (and §3, §14); plan `docs/current_work/planning/d72_turn_screen_redesign_plan.md`; record `docs/current_work/stepwise_results/d72_turn_screen_COMPLETE.md`. Playwright paths are under `regression/production/` unless named; ExUnit under `rockcut_api/test/rockcut_api/` (`production/` unless named). Every D72 spec makes its own `[TEST-TEMP]` products, lots, brinks, brands, recipes, batches and staff (codes): §15's names (Ana, YB2, YB4, Hop A) are the test's own rows, not the seed's. The `production` project runs at 4 workers. **GAP** = no automated test of the screen step: the Stop 6 QA agent starts with these.

| §15 scenario | Playwright | ExUnit / vitest |
|---|---|---|
| **Stop 0 carry-ins** | | |
| Hop B → Change… → Hop A → Check: Hop A on the line, History, the batch page and the Brew Log; Hop B's used unchanged; other batches' Need and flags unchanged (7092) | `d72-carry-ins` "7092: a hop swapped on turn 1…" (the turn screen and its batch page row). **Need, flags and the repair: ExUnit only** | `d72_line_names_test` "QA's repro…", "a dry run lists the seeded mismatch…" |
| YB4 planned (1,500 M/mL): the header, Post Boil and the Brew Log say the Pitch form's weight; cleared: Selection needed (7093) | `d72-pitch-flow` "Planned source on the batch page…", "a brink with no count: Count needed; none: Selection needed" | `d72_pitch_weight_test` (each §7.2 row; the five places agree) |
| Bittering prompt: Yes twice quickly → one draft, "Draft … made · Open", one Turn log line; No on another turn stays gone after a reload (7094) | **GAP (Playwright):** no spec taps Yes twice | `d72_carry_ins_test` "Yes twice at once makes one draft…", "No is kept…", "people only…"; `d72_turn_sentences_test` "7094…" |
| Make a draft from a turn: used amounts unscaled; Whirlfloc whole (7095) | **ExUnit only** | `d72_carry_ins_test` "380 lb stays 380 and Whirlfloc 15 stays 15…" |
| No-record pitch 20 lb → Link a source → a bricks lot: asks how many, nothing filled in; the record isn't replaced (7096) | `d72-carry-ins` "7096: Link a source asks how many were pitched…" | `d72_carry_ins_test` "a lot: the amount is required…", "a brink: the recorded lb and cells stay…" |
| A lot-only change says only the lot; Save with no change writes nothing (7097); °P 14.22 and 14.2 as typed (7098) | 7098: `d66-readings` phone "…" types 14.22 then 14.2 in °P and reads "14.22 °P (1.058) → 14.2 °P (1.058)" in History (Stop 6a gap 12: the screen now sends what was typed). **7097: ExUnit only** | `d72_turn_sentences_test` "7097…", "7098…", "a lot-only correction…", "°P typed 14.22 and 14.2…" |
| `breweryDevice`: no Recipe button on the batch page (7099); 360 px Edit Batch → Back closes it (7100) | `d72-carry-ins` "7099…", "7100…", "Show Brew Log is reachable; phone Back closes Edit Batch" | |
| Two people on one checked line: the second save gets "… changed this line at 22:00. It shows what it is now." (7101) | `d66-brew-turn` "two people change the same line…" | `d72_turn_sentences_test` "the stale sentence names the line's newest event…" |
| (also) the Gantt's numbering sentence; "Show Brew Log" at 1366 px | `d48-fix-cycle-1`; `d72-carry-ins` "Show Brew Log fits in the Turns table…" | |
| **Layouts** | | |
| Desktop 1440 as `brewer1`, in progress: header and Targets open, Boil open with Now; collapse Boil, open Mash; kept through refresh | `d72-shell` "the desktop layout; the stages and the open rules…" | vitest `stages.test.ts` (open rules, chips), `Stage.test.ts`, `useLayout.test.ts` |
| Tablet 800 × 1154 and 1154 × 800 as `breweryDevice` with a code: two-row header, Targets one line, 48 px; ⋮ "Asks for a staff code" | `d72-shell` "the tablet layout: two header rows at 48 px…" (both sizes, as `brewer1`); `d72-lines` tablet "the row with the lot under the name; ⋮ says 'Asks for a staff code'…" (`breweryDevice`) | `useLayout.test.ts` |
| Phone 360 × 780 as `brewer2`: stacked header, timers side by side, Targets sideways, lines as cards, the kettle-fill grid scrolls inside Lauter, nothing wider than the screen | `d72-shell` "the phone layout…"; `d72-lines` "lines as cards…" | `LineRow.test.ts` |
| `breweryDevice` on a 1440 window: desktop layout with Hand over and staff codes | **GAP (Playwright):** the layout is by width only (`useLayout.test.ts`); no spec signs the device in at 1440 | `useLayout.test.ts` |
| **Two people** | | |
| Device (Ana's code) and `brewer2` on a phone: each sees "also here"; Ana checks a hop, the phone shows it within 15 s; brewer2's half-typed reading isn't overwritten | `d72-shell` "the refresh doesn't overwrite typing; the other person's change shows after blur" (two browser contexts, one machine) | `d72_turn_presence_test` (60 s window, per turn, person and device); `useLiveRefresh.test.ts` (the edit guard) |
| **Added at and IBU** | | |
| Boil 09:48; Columbus at 09:50 "58 min to flame out · … IBU"; Correct to 09:55: IBU drops, "Changed Columbus added at: 09:50 → 09:55"; flame out at 10:50 updates; 30 min ahead refused | `d72-lines` "Check with Added at a few minutes back…" (check, Correct, the Turn log). **Flame out recorded later and the refusals: ExUnit only** | `d72_added_at_test` "the §15 scenario…", "30 minutes in the future, before the start, and 24 hours after it are refused", "First Wort…", "D66's IBUs are the same…" |
| **Timers and alarm** | | |
| Boil running: "BOIL · 60 MIN / 10:48 · 42:10 left"; NEXT; the bell on: banner and tone a minute before Dextrose; Dismiss; not again on reload; "Boil done"; "2:10 over" in amber | `d72-timers` "boil running: the step and NEXT; the alarm…" (fake clock) | `timers.test.ts`, `turnTimers.test.ts`, `useAlarm.test.ts`; `d72_added_at_test` "boil end = boil start + …" |
| `brewer1` (off): slashed → outline (saved) → filled (screen on) → off; another device: the same setting | `d72-timers` "'No step running' and 'NEXT · —'; the bell…" (a reload keeps it). **Another device: ExUnit only** | `controllers/d72_turn_alarm_test` "a person: off by default; PATCH saves it; GET /api/me returns it" |
| `breweryDevice` (filled): Ana holds it, her own setting off; the device still rings and stays awake | `d72-timers` tablet "'Tap to turn on alarms' before any gesture; Join with a code; the device keeps its filled bell…" | `controllers/d72_turn_alarm_test` "held with a staff code, the device keeps its own setting"; `migrations/d72_turn_alarm_test` |
| **Pitch** | | |
| Batch page → Planned source → YB2: the weight; on Post Boil the device (code) changes it to a lot: the count; Pitch opens on it | `d72-pitch-flow` "Planned source on the batch page…"; device "changes the planned source on the Post Boil line to a lab lot; Pitch opens on it" (pitchables: a bricks lot has no pitch size, Stop 4 lead decision 1) | `d72_pitch_weight_test` "changed on the turn screen…", "a pitchables lot…", "a bricks lot…" |
| Device, Staff 1: Pitch → No record 20 lb; Staff 2: Link a source → YB4: pitched by Staff 1, linked by Staff 2; History "Staff 2 linked the source: YB4 (20 lb)" | `d72-pitch-flow` "one person pitches No record, another links the source…" (two people, not the device) | `d72_carry_ins_test` "another person links…", "the same person links…", "the brewhouse device with Staff 2's code…" |
| Recipe editor → Yeast: "Est. slurry lb" with the Brewery setting in its tooltip | `d72-pitch-flow` "the recipe editor: 'Est. slurry lb'…"; `recipes/carry-ins` "c: the yeast row…" | |
| (also) the Gantt batch dialog doesn't move when the planned source loads (Stop 4 lead decision 4) | `d72-pitch-flow` "the Gantt batch dialog: nothing moves…" (the sources held back, a step date's box read before and after); `d47-qa-fixes` "M1…" unchanged | |
| **Flow** | | |
| Finish the last turn → "Check off Brew day?" → Check off now: checked today (a late brew asks first); Fermenting. Not now: "Brew day not checked off · Check off" on the header and batch page | `d72-pitch-flow` "Finish the last turn → Check off now; another batch: Not now…". **The late brew's question: ExUnit only** | `d72_flow_test` "only after the day's last turn…", "today: checked as today…", "a late brew asks its question first", "the brewhouse device…" |
| No brew record approved → Start turn 1 clears the marks; History keeps the approval | `d72-pitch-flow` "No brew record approved → Start turn 1…" | `d72_flow_test` "Start turn 1 clears the marks…" (and Undo start puts them back, Stop 5), "the stuck path: start, un-check Brew day, Undo start → Planned and deletable" |
| A turn not started: ⋮ → Change amount or time… works; Check disabled until Start | `d72-lines` "before Start: ⋮ Change amount or time… saves; Check is disabled with its reason" | `d72_added_at_test` "a person changes amount and time…", "the device changes before Start with a staff code…" |
| **Finished turn** | | |
| A finished turn: no timers, "Brewed 07:02–11:52", stages collapsed, "1 reading not recorded" on Post Boil; Edit turns on the ⋮ menus; a correction saves and logs; Edit off | `d72-finished` "a finished turn: no timers, 'Brewed …'…" (desktop, also Turn 2 →); tablet "Edit on the brewhouse device: each correction asks for a staff code"; "turned (1154 × 800)…"; phone "the phone header on the last turn…" (Batch page); `d72-shell` "a finished turn: no stage open…" | `d72_added_at_test` "a finished turn's corrections…" (a person; the device with a code; without one, 422 `staff_code_required`); vitest `stages.test.ts` "Stop 5 (§4.5): a finished turn tags what a stage is missing…" |
| **Stop 6a: local QA fixes** (`d72_local_qa_report.md`, gaps 1–13) | | |
| 1: Targets "under" compares the projected IBU with the recipe's; within tolerance says so, green | | vitest `targetsText.test.ts` |
| 2: a stage before Now (or a finished turn's) shows Done only when nothing in it is missing | `d72-shell` (the chips) | vitest `stages.test.ts` |
| 3: no boil-addition timers once flame out is recorded | | vitest `timers.test.ts` "after flame out, boil additions stop counting down…" |
| 4: every tablet touch target is 48 px, in the dialogs and menus too | `d72-shell` tablet "every touch target is 48 px or more…" (portrait and landscape: the turn, its menu, History, a line menu, Change, Planned pitch source, Finish) | |
| 5: phone Back closes the turn menu and stays on the turn | `d72-shell` phone "Back with the turn menu open…" | |
| 6: phone Back with a Not saved line, Stay keeps the page's URL | `d72-shell` phone "Back with a reading not saved: Not saved → Stay…"; `d66-unsaved` | |
| 7: a planned lot or brink of another strain: the Pitch form opens on its strain | `d72-pitch-flow` "a planned lot of another strain…" | vitest `pitchStrainDefault.test.ts` |
| 8: a No record pitch's cells with thousands commas | | `d72_pitch_weight_test` "cells still needed with no weight to give are grouped…" |
| 9: the live refresh applies while a reading is typed in (only that field and unsaved lines kept) | `d72-shell` "the refresh doesn't overwrite typing; the other person's change shows while typing", "\"also here\"…" (a check from the other person shows within 15 s while typing) | vitest `livePins.test.ts` |
| 10: a this-turn-only hop swap doesn't feed the bittering offer | | `d72_carry_ins_test` "D72 Stop 6a gap 10…" |
| 11: Make a draft's wording (the turn's amounts, not scaled) | `d66-batch-page` | |
| 12: °P typed is what's saved and shown (14.2 after 14.22) | `d66-readings` phone (above, 7098) | vitest `gravity.test.ts` (`gravityReadingBody`, `typedNumber`) |
| 13: Undo start only for the holder or a Brewery manager; others don't see it, the API's 403 says who can | `d66-brew-turn` "another member's turn: no Undo start…" | `authz_parity/brew_turn_test` "undo_start parity"; `d66_brew_day_test`; vitest `turnText.test.ts` |
| **Stop 6b: local QA fixes, round 2** (`d72_local_qa_recheck1_report.md`, gaps 9, 12, 14–19) | | |
| 9: another person's change shows within 15 s while a reading is typed, Saving or Not saved; the stage that was Now stays open when their change moves Now | `d72-shell` phone "when someone moves Now on, the stage that was Now stays open…"; "the device's checks show on the phone within 15 s, all stages open, not boiling / boil running / after flame out: typing, Saving, Not saved" (the brewhouse device with a staff code; a held POST; an aborted one); `--repeat-each=10` | vitest `stages.test.ts` "keptOnMove…" |
| 12: a reading typed in SG shows in SG as typed (1.0577) in the Turn log, History, batch Log and Brew Log | `d66-readings` phone "readings in one column…" (switched to SG, 1.0612 typed: "14.2 °P (1.058) → 1.0612 (15.x °P)" in History) | `d72_turn_sentences_test` "SG typed 1.0577…" (History and batch Log "1.0577 (14.2 °P)", Brew Log "1.0577 SG", Cleared, no unit as before); vitest `gravity.test.ts` `gravityReadingBody` |
| 14: Recipe expected (and the Brew Log's figures) stay at the recipe: a this-turn Change moves the turn, an edit to the batch's own recipe moves both | | `d72_carry_ins_test` "D72 Stop 6b gap 14…" |
| 15: the tablet's title link and "Turn on" are 48 px; the touch test measures every focusable, interactive-role or clickable element, the alarm banner included | `d72-shell` tablet "every touch target is 48 px or more…" (`smallTargets`, no exceptions; the bell on) | |
| 16: the Brew Log's Pitch row names the planned (or pitched) source's strain and where from | | `d72_pitch_weight_test` (the pitchables lot of another strain, the brink, the pitched brink) |
| 17: numbers grouped ("2,610 lb on hand") on the turn screen, batch page, Brew Log and Turn log; fields ungrouped | | vitest `d72Stop6b.test.ts`; `number_text_test` (doctest, the sentence) |
| 18: the bittering Yes draft prefers the lot its weight was sized for; its own calc suggests nothing | | `d72_carry_ins_test` "the Yes draft prefers the lot…" |
| 19: Finish → Check off now titles the question with the step's name ("Brew day done 3 days late") | | `d66_brew_day_test` "finish lists what's missing…" (the `check_off` name) |
| **Stop 6c: local QA fixes, round 3** (`d72_local_qa_recheck2_report.md`, gaps 20–25) | | |
| 20: on a shared device every app-bar control is 48 px or more (Open / Expand navigation, Sign out); a personal sign-in's bar unchanged | `d72-shell` tablet "on the brewhouse device the app bar's controls are 48 px or more" (portrait, landscape; `smallTargets` on `header.MuiAppBar-root`); `devices/device_header` (Sign out 48 px, one line) | |
| 21: a Change's event stores plain amounts ("1250"); the Turn log, History and batch Log say "390 → 1,250 lb"; an event stored grouped in Stop 6b still reads whole; the Brew Log's Lb cell compares grouped words as numbers | `d72-lines` "gap 22…" (the Turn log: "200 → 1,250 lb (this turn)") | `d72_turn_sentences_test` "D72 Stop 6c gap 21…" (1,250 and 9,500 through History and the batch Log; 12,500 g pure; the grouped Stop 6b event); vitest `d72Stop6c.test.ts` (`usedText` 1,250.0 / 12,500.0) |
| 22: after a Change (own, or another person's by the live refresh) an unchecked line's check field shows the new planned amount and Check draws it; text typed there stays | `d72-lines` desktop "gap 22: after a Change, own or by refresh…" (own 2 → 2.5; brewer2's 1 → 1.25 and grain 200 → 1,250 with loose lb typed) | |
| 23: the Brew Log's Total grist follows the rows: used where checked, the plan where not | | `d72_carry_ins_test` "D72 Stop 6c gap 23: Total grist" (380.0, 1,250.0 after a Change, 390.0 after 390 is checked) |
| 24: the bittering Yes draft's weight is sized for the lot it carries (drawn most): the draft reads on target with no new suggestion; drawn most from the recipe's own lot, no question | | `d72_carry_ins_test` "gap 24: after a split (0.49/0.51, 0.3/0.7) or one lot…" |
| 25: an amount-only correction of a split check keeps the split, scaled (2 places, counted units whole; the rest on the lot drawn most); the dialog shows the lots first; a lot short of its share is refused and Save waits for a pick | `d72-lines` desktop "gap 25: correcting only the amount of a split check keeps the split, scaled…" | `d72_turn_sentences_test` "D72 Stop 6c gap 25…" (on a turn: 1.5 → 1.1 = 0.73 + 0.37, the sentence, the refusal leaves the check, a picked lot); "the scaled shares, pure"; vitest `d72Stop6c.test.ts` `scaledSplit` |
| **Stop 6d: local QA fixes, round 4** (`d72_local_qa_recheck3_report.md`, gaps 26–29, 31; gap 30 to the backlog) | | |
| 26: a Change on an auto line (Whirlfloc) is planned, logged ("16 → 18 each") and drawn: This turn, All remaining turns and the batch's recipe; the turn's other lines unchanged; every line kind on the turn plans what a Change types | | `d72_stop6d_test` "gap 26…" (planned, the event's before/after, the Brew Log addition, Need, the check's movement; remaining; batch; every line kind) |
| 27: a salt entered in oz reads in oz (planned, field, check, Turn log, batch page and its lots); the lot is drawn in lb (2 oz = 0.125 lb); a correction in oz | | `d72_stop6d_test` "gap 27…" (the screen's salt unit and planned, the check JSON's lot amount, the `checked` event, stock, a correction to 3 oz, the batch page row) |
| 28: the Lot field shows its choice: "Same lots, scaled" on a split check's Correct…, "Use order" in Change… | `d72-lines` desktop "gap 28: the Lot field shows…" | |
| 29: a finished turn's Recipe expected (Targets IBU, OG, ABV, SRM; the Brew Log header's IBU calc, OG, SRM, ABV) stays at the recipe's lots: a lot of other alpha, a split, a Change of lot this turn; the actual follows the lots; an open turn of the same recipe reads the same | | `d72_stop6d_test` "gap 29…" (open, finished and turn 2; a this-turn lot Change) |
| 31: the Hop / Product field in Change… can be searched while the screen refreshes; picking a match swaps the hop (Add line's field the same) | `d72-lines` desktop "gap 31: the Hop field in Change… can be searched…" (types, waits for a live refresh, one match, swap in History) | |
| **Stop 6e: local QA fixes, round 5, and the Brew Log changes** (`d72_local_qa_recheck4_report.md`, gaps 32–33; Matt 2026-12-23) | | |
| 32: an open turn's hop IBUs and the Brew Log's % extract follow the grist lot drawn (the same numbers open and finished; Finish moves none); a second turn at the recipe's lot reads lower | | `d72_stop6e_test` "gap 32…" (G-2 at 76 %: screen IBU so far and projected, expected OG, the header, the grist extract, each hop's Calc and Act, before and after Finish; a second batch from G-1) |
| §1: the Brew Log header's calc is the turn as planned (the lots drawn on a checked line); the turn screen's Recipe expected stays the recipe; a this-turn Change moves the Brew Log's calc to the turn's projection; a brew-day sugar raises Calc OG, the steps' OG target stays | | `d72_stop6e_test` "§1–2…"; `d72_stop6d_test` "gap 29…" (log figures the same open and finished); `d72_carry_ins_test` "gap 14…"; `d66_readings_test` "an accepted brew-day sugar…" |
| §2: "Calc OG & Effective OG (°P)" `9.9 • 9.9 on 10.8 brand target` / ", no brand target"; "Calc Color (SRM)" `3.1 on 5.0 brand target`; no °P after the numbers | `d72-brew-log` "a turn part-way…"; `recipes/brew-log` "from [SEED] A…" (the labels and values) | vitest `d72Stop6e.test.ts` (`ogText`, `srmText`); `recipes_api_test` "brew log (§7) B…" (`og`, `eog`, `eog_target`) |
| §3: `brands.target_eog` (0–40 °P) in the brand dialog and page; the recipe summary's Brand column on OG (Effective OG when it shows); a recipe more than 1.0 °P off is flagged | `d72-brew-log` "the brand's Effective OG target…" (the field refuses 41; 12.5 saved and shown; Brand 12.5 on OG; ± 0.9 not flagged, + 1.5 flagged) | `d72_stop6e_test` "§3…" (the range, `Calc` targets `eog`, the ± 1.0 flag) |
| §4: hops IBU in Calc and Act under one two-row header one row tall; Calc from the start (dry hops none), Act once checked; Totals (lb used where checked else the plan, dry hops in; the header's calc and actual) | `d72-brew-log` "a turn part-way…" (1.0 lb plan, 1.1 lb used: Act / Calc ≈ 1.1, Totals 1.1 lb, totals = header); `recipes/brew-log` "from [SEED] A…" (head, Calc, Act blank, Totals), "the longest shape…" (2 + 10 + 1 rows); `d66-batch-page` "the sections from one read…" | `d72_stop6e_test` "§4…"; `recipes_api_test` "brew log (§7) B…" (`calc_ibu` adds up to the header, `hop_total_lb`) |
| §5 and 33: a ✓ at the left of each amount checked (grist, salts by step, additions, hops; none on totals); the salt as checked "2.5 (plan 2.0)"; the sugar "22.0 (plan 20.0)"; When "Kettle • 15 min", "Ferm • day 5", "Kettle", "Ferm" | `d72-brew-log` "a turn part-way…" (each cell, the ✓ at the box's left, none on Totals); `d66-batch-page` (✓300.0, ✓2.0) | `d72_stop6e_test` "§5 and gap 33…"; `recipes_api_test` "brew log (§7) B…" (When); vitest `d72Stop6e.test.ts` (`saltText`) |
| §6: no addition rows in the steps; one Temp / pH split row per rest, the first rest's too (the turn screen's Rest pH reading for rest 1, saved and printed); the kettle fill gravity first (the turn screen's order unchanged) | `d72-brew-log` "a turn part-way…"; `recipes/brew-log` "from [SEED] A…" (the step list, `bblG-gravG-pHK-gravK-pH`) | `d72_stop6e_test` "§6…" (rows, `rest_1_ph` saved, the sheet's values); `recipes_api_test` "brew log (§7) B…"; `d67_recipe_additions_test` (no First Wort row); `d66_batch_page_test` (fill values order) |
| Lead decisions 1 (Matt 2026-12-23): on the Brew Log only, the hop form short ("T90", "Cryo", "Leaf") and no "AA" in the lot text; the turn screen, History, Need and flags keep "T90 Pellet" | `d72-brew-log` "a turn part-way…" (Hop cell `/ T90$/`, lot "… · 12.0%"); `d66-batch-page` (lot "… · 12.0%"); `recipes/brew-log` (every printed sheet: no "T90 Pellet" / "Whole leaf" in a Hop cell, no "% AA" in a Lot / AA cell) | `d72_stop6e_test` "lead decisions 1…" (`short_form/1`, `hop_name/2`; open and checked lot text); `d72_line_names_test`; `recipes_api_test` B; `d66_batch_page_test` |
| Lead decisions 1: nothing cut off in the hops' Hop and Lot / AA cells at the 6 px floor with the seeded names (the seed's hop lots SMP-<variety>-24<form>) and the longest real lot "ERH.MAG.20241209 · 12.0%" (fits at 7 px) | `recipes/brew-log` (5 seeded sheets and the longest shape; annotation `hop-font-min`); `d72-brew-log` "the longest real-style lot…" (annotation `long-lot-font`) | `recipes_api_test` "each line's key stats…", B (the hop lot numbers); `seeds/synthetic_test` "[SEED] recipes…" |
| **Stop 6f: local QA fixes, round 6** (`d72_local_qa_recheck5_report.md`, gaps 34–37; Matt 2026-12-23) | | |
| 34: the turn screen's Current turn SRM follows the lots drawn while open, the same as the Brew Log's Calc Color; every number `TurnCalc.build/5` gives (rows, targets, ledger, hops, batch) is the same open and finished; Recipe expected unchanged | | `d72_stop6e_test` "Stop 6f gap 34…" (G-2 at 6 °L; open against finished) |
| 35 (Matt: not a gap): a lot set in a saved Change… This turn counts in the Brew Log's Calc before the check (line and header); nothing moves before it | | `d72_stop6e_test` "Stop 6f gap 35…" |
| 37: no Undo start once the turn's Brew day is checked off: the menu doesn't offer it (desktop manager, the device), the API refuses with "Brew day is checked off, so turn N's start can't be undone. Mark Brew day not done on Brewery → Production first."; offered before the check-off and after Mark not done; 1 and 2 turns; a No brew record start keeps its Undo start | `d72-pitch-flow` "Undo start after Brew day is checked off (breweryMgr)", the device's "1 turn, Brew day checked off…" | `d72_flow_test` "Stop 6f gap 37…" (3); `d72_flow_test` "No brew record…" (the exception) |
| **Stop 6g: local QA fixes, round 7** (`d72_local_qa_recheck6_report.md`, gaps 38–39; Matt 2026-12-23) | | |
| 38: the batch's yeast need follows the turn as planned (the lots drawn on a checked line) while open, the same as once finished: the need (cells), the Pitch section's need, brink weights and lot counts, the planned weight, the planned source's sentence, the targets rows' Pitch and the Brew Log's pitch row; Finish moves none of them | | `d72_stop6e_test` "Stop 6g gap 38…" (G-2 at 76 % lowers the need while open; every yeast figure the same open and finished) |
| 39: Start and Undo start bring the Brewery board's linked tasks up to date in the same write: the started batch's "#N" (or its P-number again), the planned batches renumbered by it, every stored title as `TaskLink.want/1` makes it | | `d72_flow_test` "Stop 6g gap 39…" |
| **Stop 7b: DEV QA fixes** (`d72_dev_qa_report.md`, gaps 4–12; Matt 2026-12-24: 1–3 not gaps, the calc rule in the COMPLETE doc) | | |
| 4: a turn not started with no saved Change (no copy yet) lists the recipe's salts (mash, lauter, kettle), as after a Change or Start; `GET …/turns/n` has them | `d72-stop7b` "gap 4…" | `d72_stop7b_test` "gap 4…" |
| 5: the Brew Log's split box: the gravity half is the wide one (66 %): "16.25 °P" and "1.0577 SG" whole on screen and in print, the pH half "5.25"; one Letter page | `d72-stop7b` "gaps 5 and 6…" (each half's `scrollWidth ≤ clientWidth`, screen and print media) | |
| 6: a long hop name on the Brew Log: the Hop cell shrinks to 7 px, then the name shortens (…); the form ("T90", "Leaf") always shows whole; one Letter page | `d72-stop7b` "gaps 5 and 6…" (a 40-character hop: the form inside the cell, the name ellipsized, 7 px); `recipes/brew-log` (the seeded sheets, nothing overflows) | vitest `d72Stop7b.test.ts` "gap 6…" (the 7 px floor, then the clip; other cells still 6 px) |
| 7: Link a source by the person who pitched records `linked_by`, `linked_at` and the device, as by someone else; the Turn log line stays "Linked a source: …" | **ExUnit only** (the row's "linked by …" is the same component as a link by someone else, `d72-carry-ins`) | `d72_stop7b_test` "gap 7…"; `d72_carry_ins_test` "the same person links: recorded…" |
| 8: on the brewhouse device a reload in the same tab keeps the held code for the rest of its 30 minutes (sessionStorage, never localStorage; per account and turn; unpairing clears it) | `d72-stop7b` "gap 8…" (reload → a check with no code, recorded as the holder; nothing in localStorage) | vitest `d72Stop7b.test.ts` "gap 8…" (read back after a reload, gone after 30 min, Forget, unpairing) |
| 9: "1 pitchable" / "1 brick" for one (the pitch row, the pitched summary, the Turn log, the planned count, the lot pickers); "2 pitchables" for more | | `d72_stop7b_test` "gap 9…"; vitest `d72Stop7b.test.ts` "gap 9…" |
| 10: at 360 px the title keeps the batch number and "· Turn 1 of 1"; a long brand name is what shortens (…); no sideways scroll | `d72-stop7b` "gap 10…" (brewer2) | |
| 11: after the 30-minute hold (or a new tab), the code given becomes the turn's holder on the server as a Join does ("Took over from <name> on <device>" in the Turn log), so the device, the API and another person's phone name the same brewer; the next write asks nothing; the same person again on the same device joins nothing | `d72-stop7b` "gap 11…" (Ana → 31 min → Ben's code: holder Ben, one "joined", brewer2's phone "Brewing: Ben on Brewhouse tablet") | |
| 12 (not a bug): the bittering prompt needs the **recipe's** hop ticked Bittering (not the batch's own recipe), a recipe hop checked from a lot of another alpha, a brand target IBU, the recipe missing it at that alpha by more than the tolerance, and a suggestion ≥ 0.05 lb away (spec decision 26) | | `d72_stop7b_test` "gap 12…" (ticked on the batch only, QA's PATCH: nothing; ticked on the recipe, the same lot: asked) |
| **§14 Reseed and clean-up** | | |
| [SEED] planned sources (a brink with a count, a lot, none); Added at on brewed turns' checks | (every spec runs on the seed) | `seeds/d72_seeds_test` "setup gives the [SEED] batches a brink, a lot and none…", "the setup's Added at heal…" |
| `cleanup_temp/0`: a `[TEST-TEMP]` batch's brew-day salt, bittering answer, pitch with linked by and planned source go; a `[SEED]` batch that planned a `[TEST-TEMP]` brink or lot keeps its row, the source cleared | | `seeds/d72_seeds_test` "cleanup_temp removes a [TEST-TEMP] batch's D72 rows…" |

**GAPs for the Stop 6 QA brief** (only a person can check these):

- **Sound and vibration:** the alarm's tone (Web Audio, every 2 s until Dismiss) and a phone's vibration, with sound on, on the brewhouse tablet and a phone. The specs check the banner, the ledger and "Tap to turn on alarms", not what comes out of the speaker.
- **The wake lock on a real Android Chrome:** the filled bell keeps the screen on while the turn is in progress; it asks again when the page comes back; where the browser refuses, the tooltip says the screen may sleep.
- **The tablets as they are used:** 800 × 1154 in portrait and 1154 × 800 turned, with touch (48 px targets, measured by `d72-shell` since Stop 6a gap 4, the ⋮ menus, the code dialog with the on-screen keyboard), including Edit on a finished turn asking a code for each correction.
- **Slow network on the brewhouse device:** Saving / Not saved / Retry on a check, a reading and a correction; the live refresh never overwrites a Saving or Not saved line; the Gantt batch dialog's step dates don't move while the planned source loads.
- **Two real devices on one turn:** the brewhouse tablet (a code held) and a phone: "also here" on each, a check on one showing on the other within 15 s, a half-typed reading on the phone kept; one person in Edit on a finished turn while the other's screen refreshes.
- **The brewhouse device on a 1440 px laptop window:** the desktop layout with Hand over and staff codes (decision 17).
- **Screen steps with no spec:** the bittering prompt's Yes tapped twice quickly (one draft), the late brew's question from Check off now, and Make a draft from a batch (unscaled, Whirlfloc whole).

## D69: Fermentation

Spec `docs/current_work/specs/d69_fermentation_spec.md`; plan `docs/current_work/planning/d69_fermentation_plan.md`; record `docs/current_work/stepwise_results/d69_fermentation_COMPLETE.md`. Playwright paths are under `regression/production/`; ExUnit under `rockcut_api/test/rockcut_api/production/`. Each spec makes its own `[TEST-TEMP]` products, lots, brands, recipes and batches.

| Scenario | Playwright | ExUnit / vitest |
|---|---|---|
| **Stop 0 carry-ins (D72)** | | |
| Gap 13: Yes on the bittering prompt (the bittering hop drawn from a 20 % lot, the recipe's expected lot 12 %, the brand's target the recipe's own IBU) reads "Draft n made · Open", never "Draft Draft n"; the same after a reload; Open goes to the draft | `d72-carry-ins` "D72 gap 13: Yes on the bittering prompt…" (Yes tapped once; twice quickly is still ExUnit only) | `d72_carry_ins_test` "Yes twice at once makes one draft…" (the screen's `bittering_drafts`: label "Draft n", `status` "draft"); vitest `turnText.test` "bitteringMadeText" (a default draft, a renamed one, published since) |
| Option B: a checked boil hop before the boil has a time: "Boil · 60 min · … IBU (plan …)" on the scheduled minutes; once the boil has a time: "Added HH:MM · … min to flame out · … IBU (plan …)"; unchecked unchanged | `d72-lines` "option B: a boil hop checked before the boil starts…" | vitest `lineText.test` "D69 Stop 0 (option B)…" (boil, First Wort, the full form, unchecked) |
| **Stop 1: data and the Gantt link** | | |
| Step behaviors: PDH, FDH, Dry hop, Addition, Amylo and Fining are `addition`, Gravity check `gravity_check` (no Pass / Fail), Plug dump `plug_dump`, a new FG check `fg_check` (Pass / Fail), all built in; scheduling, moves, pre-brew, splits and check-off treat them as `plain` (`Steps.plain_like?/1`) | | `d69_step_behaviors_test` (8); `migrations/d69_step_types_test` (3); `production_test` (the 20 types) |
| The has_result lock: Gravity check and FG check show the box disabled with "Takes a reading" / "Takes a reading and Pass / Fail"; the API refuses a change with a sentence | `lists` "D69: Gravity check and FG check show Takes a result locked, with the reason" | `d69_step_behaviors_test` "the has_result lock…" |
| An old failed Gravity check no longer flags; FG check Fail adds a retest | | `d69_step_behaviors_test` |
| Links: a day-7 dry hop links to FDH (fill gaps only, L4); a day-3 addition with no step stays unlinked; a moved step keeps its link (the effective day moves); a deleted step unlinks; a step added later on the day fills the gap | `d69-ferm-screen` "a moved PDH takes its lines…", "Not on the Gantt…" (Stop 2) | `fermentation/d69_checks_test` "links (L4–L6)", "an addition step added later on day 3…" |
| Lines sum the brewed turns once Brew day is checked off (3 planned, 2 brewed → 2 turns) | | `fermentation/d69_checks_test`; `planning/need_test` "D69: links and brewed turns…" |
| Need: a linked line counts on its step's day, until checked; unchecked past its day still counts; checked leaves it | | `planning/need_test` "D69…"; `fermentation/d69_checks_test` "the need (L5)" |
| Check a group: lots in use order with spill, Source needed when stock runs out, one `ferm_checked` event and its sentence on the batch page's Log, the step checks itself off (L7); a repeat client_id answers the first; an already-checked line is 409 | | `fermentation/d69_checks_test` "a group draws its lots…"; `fermentation_controller_test` |
| Correct and un-check per line (stale lock_version 409); un-check re-opens the step; packaged refuses; not before Brew day; Added at not in the future | | `fermentation/d69_checks_test` "correct and un-check…", "not before Brew day…" |
| The Gantt check-off of an addition step with open lines asks Check all N as planned / Open the Fermentation screen / Check off the step only; Check all checks them as planned | `d69-ferm-screen` "the Gantt: PDH asks…" (Stop 2) | `fermentation/d69_checks_test` "the Gantt's check-off (§5.1, panel 3)"; vitest `fermentation.test` |
| A moved linked step says "FDH's 3 hops move to day 9" (move prompt and snackbar) | **GAP** (kept: vitest only, Stop 2 Follow-Up; `d69-ferm-screen` "a moved PDH…" checks the lines move, not the words) | vitest `fermentation.test` "says where a moved step takes its lines" |
| Routes: Brewery members and owners, others 403; the brewhouse device reads and writes with a staff code (422 without); a Taproom tablet 403 | | `authz_parity/fermentation_test` (13); `device_route_matrix_test`; `fermentation_controller_test` (from the device with a code) |
| The lot draw moved from BrewDay to `Production.Draw` with no behavior change | the D66 / D72 turn specs (lead's full run) | the 21 D66 / D72 draw test files, 304 before and after |
| **Stop 2: the Fermentation screen** | | |
| The payload: Day N, the stages' steps from brew day (no Brew day, markers, plug dumps or harvests) with due / overdue / later / done, NEXT, the phase and set temperature; lines summed over the brewed turns (No brew record: all planned) with per-turn parts, groups, their step, draws, Not on the Gantt; a check's shape; nothing before Brew day; read-only once packaged; a split part its share (planned until the Split, going by its parent, L13) and the parent's parts | `d69-ferm-screen` "the screen…", "before Brew day…" | `fermentation/d69_screen_test` (7) |
| Header: title, "Day 7", the two black boxes (PDH due today with its hops; NEXT FDH · day 13 · in 6 days), Fermenting; Targets open on desktop, minimized on the tablet and phone, three rows; stages Log, Readings, Yeast, then the day stages; Readings and today open, today Now, the next Up next; red names for due and overdue (the name only) | `d69-ferm-screen` "the screen…" (1440), "staff codes…" (800 × 1154), "the phone…" (360 × 780) | vitest `fermStages.test` (13: order, groups, chips, red names, summaries, open by default, per turn, countdown, boxes, Check text, done and held lines) |
| A group: each line ticked with its lot and amount; untick counts down ("Check 1 · 4 lb", the hint); ⋮ Change amount or lot… first; one Check; the step stays open until the rest is in, then checks itself off; "✓ All 2 added …"; ⋮ Correct (a dated Added at) and Un-check (the step re-opens); Remove from this batch (event, the step checks itself off when nothing is left) | `d69-ferm-screen` "additions…" | `fermentation/d69_screen_test` "Remove from this batch…", "Remove the last open line…" |
| Not on the Gantt: checkable as it is; + Add to the Gantt adds an Addition step that day (D48 add step) | `d69-ferm-screen` "Not on the Gantt…" | |
| Ways in: the batch page's Open Fermentation, the Gantt prompt's Open the Fermentation screen (nothing checked off), a linked task's ⋮ Open Fermentation | `d69-ferm-screen` "the screen…", "the Gantt…"; `task-board-d69-warnings` "Stop 2 carry-in: the linked PDH task's Open Fermentation…" (Stop 7) | |
| Staff codes: the brewhouse device's Check asks for a code, "Acting as … · Done" (the boards' 5-minute session), the next write doesn't ask, Done ends it; checks recorded as the person on the device; a Taproom person is sent Home | `d69-ferm-screen` "staff codes…", "before Brew day…" | `authz_parity/fermentation_test` (screen and remove rows); `device_route_matrix_test` |
| Two people: another person's Check shows by the 12 s refresh, held while a dialog of the screen's is open | `d69-ferm-screen` "two people…" | |
| **Stop 3: readings, FG and + Add addition** | | |
| + Add reading (header, "+ Reading" on the phone; and the Readings stage): gravity in the viewer's unit (kept as typed), temperature, pH, Taken at (now by default), note; the live line "ABV … % · attenuation … %"; refused empty and pH alone (L11); the row with ABV and attenuation on the knockout OG; the chart gets a point | `d69-readings` "readings…" (1440), "+ Add reading asks for a staff code…" (800 × 1154, `breweryDevice`), "the phone…" (360 × 780: an SG reading shows in °P) | `fermentation/d69_readings_test` "°P as typed, SG as typed…", "refusals…"; vitest `fermReadings.test` (units, ABV = `Recipes.Calc.abv/2`, attenuation, the live line) |
| As a person whose unit is SG: every gravity on the screen in SG only (table, chart, summary, FG box, Log via `text_sg`) | `d69-readings` "a person whose unit is SG sees every gravity in SG only…" (Stop 8: `brewer2`'s worker copy set to SG and back; found the Log stage's "Newest: …" in °P, fixed) | vitest `fermReadings.test` "gravity in the viewer unit", "in SG, every gravity…"; `d69_readings_test` (the Log's `text_sg`) |
| The summary ("1 reading + 2 knockouts · latest …, … % ABV, … % attenuation, 70°F, today HH:MM · FG not set"); the table (Day, When, Gravity, ABV, Atten., Temp, pH, By, Note) with knockout rows from the turns, not editable, "—" for ABV and attenuation; ⋮ Change… and Remove…, each logged | `d69-readings` "readings…" | `d69_readings_test` "client_id answers the first; a stale lock_version is a conflict; change and remove are logged"; vitest `fermReadings.test` (summary, table rows) |
| FermChart: gravity and temperature panels on one day axis (no second y-scale), ABV on the gravity panel's left grid, expected FG dashed, the Gantt's steps marked through the crash, today shaded, knockouts hollow; three sizes | `d69-readings` (points, today; screenshots at the three sizes) | vitest `fermReadings.test` "the chart data" (days with the time, knockouts at brew day, through the crash, SG ranges, no temperature panel) |
| FermChart's step labels never overlap at any width: staggered in two rows, skipped when neither fits, every dashed mark kept (lead decisions 3_2 #2) | `d69-readings` phone (no two labels' boxes overlap; marks ≥ labels) | vitest `fermReadings.test` "the chart step labels" (`placeStepLabels`) |
| Tablet (800 × 1154): the Readings table fits the stage with no sideways scroll; By short (first name · device's first word), the knockout note on one line without its chip (lead decisions 3_2 #1) | `d69-readings` tablet (table's right edge inside the stage; ` · Brewhouse`; "Turn 1 knockout" nowrap) | |
| Set FG…: the latest reading filled in, "Typed by you." once changed, the ABV it saves; the FG box "FG 2.5 °P · 6.5 % ABV · <name> 12/25", Change…, History; the summary says FG; the Log "Set FG …" | `d69-readings` "readings…" | `d69_readings_test` "Set FG…" (from a reading, typed SG, changed: `fg_changed`, refusals); vitest `fgBoxText`, `differText` ("they differ") |
| Set FG with two differing readings shows "The last two readings differ by 0.2 °P"; Change… to 2.4 keeps both in History | `d69-readings` "Set FG… with the last two readings 2.6 and 2.4 notes they differ…" (Stop 8; the batch page's Summary FG and ABV too) | vitest `differText`; `d69_readings_test` (`fg_changed` with old and new) |
| Crash: the stage's "No FG yet · Set it" and its warning; checking off the step that starts Crash asks (Set FG… / Check off anyway), never refused; the Log shows the step check-off (lead decision 2_1 #2) | `d69-readings` "Crash…" | `d69_readings_test` "the Crash check-off returns fg_missing…", "the Log…" |
| Gravity check: the check-off opens the reading form (no Pass / Fail); a reading required; saving checks the step off; the reading in the table with its step | `d69-readings` "Gravity check…" (from the screen; the Gantt and the board use the same `flows.checkOff`) | `d69_readings_test` "Gravity check…"; `production/d69_step_behaviors_test` (with a reading) |
| FG check: Pass / Fail required, the latest reading as context, the reading optional; Pass with none → "FG check · Pass · no new reading (latest 6.0 °P, m/d)" in the Log; Set FG… offered, Not now leaves FG not set | `d69-readings` "Gravity check…" | `d69_readings_test` "FG check: Pass with a reading, Pass with none…, Fail with a retest", "FG check with no readings" |
| FG check Fail with Retest after 2 days; Pass → Set FG… with that reading filled in | `d69-readings` "FG check Fail with Retest after 2 days adds a retest FG check 2 days on…" (Stop 8) | `d69_readings_test` (the retest step 2 days on; `reading_id` in the reply) |
| + Add addition (decision 43): the same hop on its day adds to the recipe line ("2 turns × 2 lb + 1 lb added", 5 lb); ⋮ Remove takes only the added part; a new item joins its day ("Added to this batch") and the Log; counts as need until checked; refused once checked ("… already checked on day 9…"), packaged, or on a parent with parts (the button hidden there) | `d69-readings` "+ Add addition…" | `d69_readings_test` "+ Add addition…" (one turn + need + remove; a double batch; a moved step's day; the refusals); vitest `addedText`, `removeLabel` |
| **Stop 4: yeast (Add to pitch, plug dumps, harvests)** | | |
| Pitches saved on the batch: `brew_turn_pitches.brew_turn_id` nullable, `batch_id` not null, backfilled from each pitch's turn (two batches, one with two turns); down then up keeps them; a movement keeps its pitch | | `migrations/d69_batch_pitches_test` |
| + Add to pitch (panel 6): the Pitch form with nothing filled in, dated today, the planned source first; from a brink (drawn, on hand drops), several, a lot (a movement), No record (Yeast source needed); the row "Day N · Add to pitch · US-05", the source, the amount, "✓ Pitched m/d HH:MM · name"; the Log "Added to the pitch: …" | `d69-yeast` "PITCH…" (1440), "+ Add to pitch asks for a staff code…" (800 × 1154, `breweryDevice`), "the phone…" (360 × 780) | `fermentation/d69_yeast_test` "from a brink…", "from a lot…"; vitest `fermYeast.test` (pitch rows) |
| Add to pitch: D64's generation (max + 1 over the brinks drawn), the pitch day not in the future or before brew day, a client_id repeat answers the first, refused before Brew day, once packaged and on a parent with parts; a split part's own pitch, its harvest counting the parent's (L13) | | `d69_yeast_test` "the pitch day…", "refused before Brew day…", "a split part…" |
| ⋮ Change… / Remove… / Link a source… on an Add to pitch row (D66's dialogs): the draw follows; a stale lock_version is a 409; the brink's History refuses it ("Remove it there"); the turn routes don't take it | `d69-yeast` "PITCH…" (Remove) | `d69_yeast_test` "change and remove…" |
| PLUG DUMPS AND HARVESTS: one row per step in day order, several of each; a plug dump's Check off asks (panel 7) and checks the Gantt step off ("✓ Dumped …"); Harvest… opens D64's dialog as it is and the row shows "YB3 · 38 lb · US-05 gen N · ✓ Harvested …"; the stage's summary, tag ("Harvest day N") and red name when due or overdue | `d69-yeast` "PLUG DUMPS AND HARVESTS…" | `d69_yeast_test` "steps in day order…"; vitest `fermYeast.test` (step rows, summary, tag, alert) |
| + Plug dump: added today and checked off in one write, one Undo takes both back; + Yeast harvest: added today (D48), the Harvest dialog opens, Cancel leaves the step unchecked on the Gantt | `d69-yeast` "PLUG DUMPS AND HARVESTS…" (+ Plug dump, + Yeast harvest cancelled), tablet (+ Plug dump in the code window) | `d69_yeast_test` "+ Plug dump…", "+ Yeast harvest…" |
| The Log: Add to pitch, its change / removal / link, plug dumps and harvests one sentence each; a harvest step isn't doubled as "Checked off Yeast harvest" | `d69-yeast` (the API's log) | `d69_yeast_test` "+ Yeast harvest…" |
| Routes: Brewery members; the brewhouse device with a staff code; a Taproom person's code and a Taproom tablet refused | `d69-yeast` tablet | `d69_yeast_test` "the routes…"; `authz_parity/fermentation_test`; `device_route_matrix_test` |
| The synthetic clean-up takes a [TEST-TEMP] batch with an Add to pitch from a lot (its movement), and the lot gets its stock back | | `d69_yeast_test` "the synthetic clean-up" |
| **Stop 5: OG and eOG** | | |
| The ledger: each turn's knockout (°P or SG as typed), the checked sugars and fruit (Calc's extract; fruit by Brix; gal adds nothing), the blend; #57 eOG 15.2 → 15.6 °P from day 6 with readings before keeping their ABV; #61 turn 3 the next day (OG 15.2 → 15.0, volume 29.6 → 44.6 bbl, the ABV dips); no knockout gravity: OG —, no ABV; a split part from the parent's eOG at the split | `d69-og` "This batch: OG "turns 1–2", eOG "+ … day 0"…", "Targets minimized…", "Targets sideways…" (1440, 800 × 1154, 360 × 780) | `fermentation/d69_og_test` (Og.compute: #57, #61, single turn, no knockout, split parts, fruit; the loader: SG knockouts and + Add addition, an un-checked addition ripples, a stored FG's ABV) |
| **Stop 6: the batch page, Edit Batch, + Add note, one Log** | | |
| The batch page's Summary (Phase, OG and eOG from the ledger, FG, ABV, Attenuation, Next), the Fermentation section, Open Fermentation; the Batches list and the Dashboard | `d69-batch-page` "the Summary from the ledger…", "6_1 #1: the Batches list and the Dashboard…", tablet "the Summary and section fit…" | `fermentation/d69_batch_page_test` (fermenting, before Brew day, packaged); `fermentation/d69_list_values_test` |
| Edit Batch: the seven fields gone; an older typed FG read-only ("typed before D69"); a PATCH with `actual_fg` 422 with a sentence | `d69-batch-page` "Edit Batch without the seven fields…" | `d69_batch_page_test` "a changed value is refused with a sentence…", "nothing in the app, its seeds or its imports writes them" |
| + Add note on the Log stage (the batch page's Add note): on both Logs, the readings unchanged; one sentence writer (L19) | `d69-batch-page` "§14 Notes: Log → + Add note with a staff code…" | `d69_batch_page_test` "Add note from the brewhouse device…", "every fermentation kind says the same…" |
| **Stop 7: task board warnings** | | |
| Cards on the Brewery board: Not ready "dry hop today" on today since yesterday (not on yesterday), the note on hover, Move… On-site clears it; Short "brews tomorrow" with Order… and Substitute…; Show planned batches hides them; tap opens the batch; the Taproom board none; the device: Substitute… with a code, never Order…; one-day and vertical views; no "· None" | `tasks/task-board-d69-warnings` (8 tests, 1440 / 800 × 1154 / 360) | `fermentation/warnings_test` (10); `d69_board_warnings_test` (4) |
| **Stop 8: reseed and close-out** | | |
| The reseed: #44 (FV10, day 11: FDH due today with its hops not On-site, PDH and Amylo checked on their days, the day 3 dextrose not on the Gantt, readings, an Add to pitch with no record, plug dumps days 4 and 7, no FG), #45 (FV11, FG check Pass yesterday, FG set, Crash today), #46 (FV12, a double brew, turn 3 the next day); an FG check the day before Crash in the [SEED] templates; the Not ready and Short cards; setup twice the same | | `seeds/d69_seeds_test` "the reseed" (6) |
| `cleanup_temp/0` over the D69 tables: a `[TEST-TEMP]` batch's checks (their movements, the stock back), added lines, readings, links, events and Add to pitch; a `[TEST-TEMP]` product checked and added on a `[SEED]` batch | | `seeds/d69_seeds_test` "cleanup_temp/0 over the D69 tables" (2) |
| The D72 water-salt leak: `d72-brew-log` and `d72-stop7b` delete their salted 1.1 after the batch, so `cleanupIngredients` deletes the salt; `recipes/stop7` gap 14 adds the library's salts only; `pnpm e2e` prints "Left on the dev DB ([TEST-TEMP], before → after)" and a new `[TEST-TEMP]` water salt is a problem (FAIL) | the specs themselves (Stop 8 runs: water salts 0 → 0) | `mix rockcut.synthetic.leftovers` (`Synthetic.leftovers/0`) |

### D69 persona scenarios (§14): the test for each

| §14 group: scenario | Test |
|---|---|
| Stop 0: Yes → "Draft … made · Open"; the 60 min boil hop "(plan …)" then the full form | `d72-carry-ins` "D72 gap 13…"; `d72-lines` "option B…" |
| The screen: #57 at 1440 (header, NEXT, open stages, red names, sticky header and Targets, minimize) | `d69-ferm-screen` "the screen…" |
| The screen: `breweryDevice` at 800 × 1154 (Targets on one line, 48 px, lots under the line) | `d69-ferm-screen` "staff codes…"; `d69-og` "Targets minimized…" |
| The screen: `brewer2` at 360 × 780 (boxes side by side, + Reading, Targets sideways, no sideways scroll) | `d69-ferm-screen` "the phone…"; `d69-readings` "the phone…"; `d69-og` "Targets sideways…" |
| The screen: `bartender1` refused | `d69-ferm-screen` "before Brew day: …a Taproom person is sent Home"; `authz_parity/fermentation_test` |
| Additions: untick Mosaic → Check 2; Check Mosaic checks the step off; lots drawn; need | `d69-ferm-screen` "additions…"; `d69_checks_test` "a group draws its lots…", "a checked line leaves the need…" |
| Additions: ⋮ Change amount or lot… then Check; Correct after (the movement adjusts, the Log) | `d69-ferm-screen` "additions…"; `d69_checks_test` "correct and un-check per line…" |
| Additions: drag FDH day 8 → 9 (the stage and D67's need move) | `d69-ferm-screen` "a moved PDH takes its lines…"; `planning/need_test` "D69…" |
| Additions: PDH from the Gantt: Check all 3 as planned / step only | `d69-ferm-screen` "the Gantt: PDH asks…"; `d69_checks_test` "the preview lists open lines…" |
| Additions: dextrose, purée, coriander and Amylo on one day (three groups, Amylo alone) | vitest `fermStages.test` "groups a day…" (no Playwright: the grouping is the payload's, drawn by the same group component) |
| Additions: 2 turns × 2 lb; 3 planned, 2 brewed: 4 lb, To order 4 | `d69-readings` "+ Add addition…" ("2 turns × 2 lb"); `d69_checks_test` "lines sum the brewed turns…"; `need_test` |
| Additions: Not on the Gantt, + Add to the Gantt | `d69-ferm-screen` "Not on the Gantt…" |
| Readings and FG: + Add reading (°P) with ABV and attenuation, the chart point; brewer2 in SG | `d69-readings` "readings…", "a person whose unit is SG…" |
| Readings and FG: Set FG… with 2.6 and 2.4 (differ), 2.5 with a note, the box and Summary; Change… to 2.4 | `d69-readings` "Set FG… with the last two readings 2.6 and 2.4…" |
| Readings and FG: Crash with no FG (No FG yet · Set it; Check off anyway) | `d69-readings` "Crash…"; `steps` P34 |
| Readings and FG: Gravity check from the Gantt takes a reading, no Pass / Fail; an old Gravity check's Pass in History | `d69-readings` "Gravity check takes a reading…" (from the screen; the Gantt uses the same `flows.checkOff`); `d69_step_behaviors_test` "an old Gravity check with a Pass and a Fail chain still reads right…" |
| Readings and FG: FG check Fail → retest 2 days on; Pass → Set FG… filled in; Not now | `d69-readings` "FG check Fail with Retest…", "Gravity check takes a reading…" (Not now) |
| Readings and FG: FG check with no new reading → "no new reading (latest …)"; Set FG… on a batch with no readings opens empty | `d69-readings` "Gravity check takes a reading…"; `d69_readings_test` "FG check with no readings" |
| Readings and FG: Production → Lists, the two boxes disabled; Diacetyl test still toggles and asks Pass / Fail | `lists` "D69: Gravity check and FG check show Takes a result locked…"; `d69_step_behaviors_test` "Diacetyl test and every other type keep the checkbox"; `test-results` (D56) |
| OG and eOG: #57 dextrose day 6; #61 turn 3 the next day | `d69-og` (This batch, the ledger, readings on the eOG then); `d69_og_test` "#57…", "#61…" (the turn added later: ExUnit only) |
| Yeast: + Add to pitch from YB2 as `breweryDevice` with a code; plug dump day 4 and + Plug dump; Harvest… and + Yeast harvest | `d69-yeast` (4 tests) |
| Staff codes: the code once, then a reading and Set FG without asking; 5 idle minutes ask again; a Taproom person's code "can't do this here", not counted | `d69-ferm-screen` "staff codes…"; `d69-readings` and `d69-yeast` tablet; vitest `acting.test` (the 5 idle minutes); `d69_yeast_test` "the routes…" (a Taproom person's code) |
| Batch page and Edit Batch | `d69-batch-page` (5 tests) |
| Task board: Not ready (since Tue, Move… On-site), Short with Order… and Substitute…, tap opens the batch; Taproom none | `task-board-d69-warnings` (8 tests) |
| Notes: + Add note on the device, both Logs, readings unchanged | `d69-batch-page` "§14 Notes…" |
| Two people: the device checks the FDH group; the phone shows it within 15 s; a half-typed reading isn't overwritten | `d69-ferm-screen` "two people…" (a dialog open holds the refresh: the same edit guard as the reading form) |

GAPs left in D69: the moved-step words ("FDH's 3 hops move to day 9", vitest only), #61's turn added the next day in a browser (ExUnit `d69_og_test` only), and the 5-minute idle expiry on the Fermentation screen itself (vitest `acting.test` and D40's board tests share the session).

## D73: Turn times, listed ABV, and split-part removals

Spec `docs/current_work/specs/d73_turn_times_listed_abv_spec.md`; plan `docs/current_work/planning/d73_turn_times_listed_abv_plan.md`; record `docs/current_work/stepwise_results/d73_turn_times_listed_abv_COMPLETE.md`. Playwright paths are under `regression/production/`; ExUnit under `rockcut_api/test/rockcut_api/production/`.

| Scenario | Playwright | ExUnit / vitest |
|---|---|---|
| **Stop 0 carry-ins** | | |
| 7110 (a): with every hop checked as planned, the Brew Log's actual IBU equals its calc (header and each hop); minutes, lot alpha, and amount each move only what they explain | | `d73_carry_ins_test` "7110 (a)…" (4 tests) |
| 7110 (b): a turn's IBU with every hop in takes the drawn lot's alpha for a checked hop and the expected lot's for an unchecked one | | `d73_carry_ins_test` "7110 (b)…" |
| 7111: an unbrewed batch's page lists its mash and kettle salts, planned summed over the turns, nothing used | `d66-batch-page` "7111: an unbrewed batch lists its mash and kettle salts…" | `d73_carry_ins_test` "7111…" |
| 7248: the Readings chart picks the dot nearest the pointer (across and up, 28 px), either of a reading's dots; two in one place pick the later; the tooltip's day, time, gravity, temperature, and ABV; the picked dot ringed; inside the chart | `d73-ferm-chart` "three readings on one day…" (1440, hover each gravity and temperature dot), "a tap on a dot shows it…" (360 × 780, touch: tap, tap another, tap away on and off the chart) | vitest `fermReadings.test` "the chart pick (7248)" (`nearestDot`, `chartTip`, `tipPlace`) |
| **Stop 1: turn times (spec §4.1–4.3)** (`turn_times_test` = `d73_turn_times_test`; `api_test` = `d73_turn_times_api_test`; both run `test/fixtures/turn_times.json` with vitest `turnTimes.test`) | | |
| A same-day turn: every time stays on the brew date; no picker; Now; no On schedule on Mash in | `d73-turn-times` "the clock (nothing saved)…" (before midnight), "On schedule saves…" (Mash in has none) | `turn_times_test` "the day rule (the shared cases)" |
| The day rule: both sides of midnight, no step before, a tie, a future time, a picked day, corrections, Added at per stage, and the March and November clock changes | | `turn_times_test` and vitest `turnTimes.test` (the same cases) |
| On schedule: the planned time saved and marked; an edit, Now, or a clear takes the mark off; it stays after a time is in | `d73-turn-times` "On schedule saves the planned time with its mark…" | `api_test` "On schedule (§4.3)" (every key; mash steps, no Vorlauf, a hop stand) |
| On schedule greyed until it's due; the picker appears at midnight on an open page; Now goes a day later | `d73-turn-times` "the clock (nothing saved)…" (`page.clock`) | `api_test` "not before it's due…" |
| Boil 23:50, Flame out 00:50 on the next day; the timers and the Brew Log's "+1" agree, one page; the turn stays on its brew date | `d73-turn-times` tablet (`breweryDevice`, staff code, 48 px), "the timers run past midnight…" | `api_test` "HH:MM with no day…" |
| A hop's Added at past midnight: the next day, its minutes to flame out; the day in Correct | `d73-turn-times` "Added at past midnight…" | `api_test` "Added at (§4.1)" |
| The other day pressed on a saved time: saved at once, both days in History | `d73-turn-times` "a day pressed on a saved time…" | `api_test` "a picked day wins…" |
| Two people: Mash in or a step before moved → the old On schedule is refused with the new time; press again → saved | `d73-turn-times` "two people…" (Lauter start and Lauter end) | `api_test` "a stale one: 409…" |
| A refresh keeps the time and day being entered | `d73-turn-times` "a refresh keeps…" | |
| `brewer2` at 360 × 780: the time and days on one line, the buttons under them, nothing wider than the screen | `d73-turn-times` phone | |
| A hop stand recipe's timer minutes are the Brew Log's (were the whirlpool's); IBU unchanged | | `d73_hop_stand_clock_test` |
| **Stop 2: entered later (spec §4.4)** (`later` = `d73-entered-later`; `later_test` = `d73_entered_later_test`; vitest `addedAt.test`, `lineText.test`, `LineRow.test`) | | |
| Start after the brew date: "Entered later: no timers", "Brew date … · entered …", no timer boxes or bell; the picker on every row and no Now; yesterday's brew date keeps Now | `later` "no timers and no Now…", "yesterday's brew date…", tablet, phone | `later_test` "L3: started at 00:20…" |
| A 30 min hop's Check off dialog starts from its planned time on the right day, and its IBU is the plan's; Cancel and phone Back save nothing | `later` "no timers and no Now…", phone | `later_test` "planned_added_at", "IBU (L4)"; vitest `addedAt.test` |
| A flame out line: at Flame out, else Boil + the boil's minutes (a hop can't be one) | | `later_test` "a flame out line…"; vitest `addedAt.test` |
| Boil with no time: the field is empty; left empty, no time and the recipe's minutes; Correct sets one after, "no time → 10:20" in History | `later` "Boil with no time…", "a time cleared from the dialog…" | `later_test` "a check with no Added at", "a correction" |
| Grain, First Wort, and the whirlpool: no dialog, the brew date with no time | `later` "grain, First Wort, and the whirlpool…" | vitest `lineText.test` "no Added at" |
| Two people: a refresh leaves an open dialog alone; a line someone else checked is refused with their name | `later` "two people…" | |
| The brewhouse device with a staff code; 48 px | `later` tablet | `later_test` "the brewhouse device…" |
| A finished turn under Edit asks the same way | `later` "finished…" | |
| A day pressed with no time: Check waits; pressed again it's cleared; on any turn | `later` "a day with no time on a turn that is not entered later…", "Boil with no time…" | `later_test` "a day with no time"; vitest `addedAt.test` |
| Stock leaves on the brew date; seeded turns' IBU unchanged; the seed leaves "no time" alone | | `later_test` "stock leaves…"; `d73_seeds_test`; `d72_seeds_test` |
| **Stop 4: the ABV screens (spec §5, §11 "ABV")** (`abv` = `d73-abv`; `tolerance` = `ingredients-solo/d73-abv-tolerance`; `abv_test` = `fermentation/d73_abv_test`; `writes_test` = `fermentation/d73_abv_writes_test`; vitest `fermAbv.test`, `batchFerm.test`, `fermTargets.test`, `batchListValues.test`) | | |
| Not known yet; recorded with a note, then cleared; History; the field limits in the API's words | `abv` "not known yet…" | `writes_test`; vitest `fermAbv.test` |
| 0.5 over the target: suggested, flagged on the box, the Summary, and the list (icon with the words); the target listed anyway is accepted with the brewer's name; back to the suggestion | `abv` "0.5 over the target…" | `abv_test`; vitest `fermAbv.test`, `batchFerm.test`, `batchListValues.test` |
| A recorded ABV replaces the calculated one on the box, FG box, Targets, the Summary, and the Fermentation section, with no reload; "on latest" and "now" only where they apply | `abv` "on target; a recorded ABV…" | vitest `fermTargets.test` "D73 §5.3…", `fermReadings.test` |
| The dialog's live warning under, at, and over the tolerance, on whole tenths | `abv` "0.5 over the target…" | vitest `fermAbv.test` "the warning…" |
| Two people: the listed ABV is refused when the actual, or the listed one, changed; the new numbers show, what was typed stays, and the next Save saves | `abv` "two people…" | `writes_test` (`actual`, `lock_version`) |
| A lost answer: Not saved, then Retry | `abv` "a lost answer…" | |
| Packaged: the listed ABV stays when the target moves; both buttons work; un-checked, it follows again | `abv` "packaged…" | `writes_test` |
| A split: the parent has the actual and "Set it on each part"; each part has its own | `abv` "a split…" | `abv_test` |
| Dark mode at 4.5:1; `bartender1` refused; the brewhouse device with a staff code, 48 px; 360 × 780, Back closes a dialog | `abv` "dark mode…", "bartender1…", tablet, phone | |
| The tolerance: 0.3 to 0.5 in Settings changes the list, the batch page, and the box with no reload; its limits and help; the group at 360 | `tolerance` (both) | vitest `d63Stop3.test` |
| A finished turn entered later: "Brewed Tue 12/29 · entered Thu 12/31", inside the screen at 1440, 800, and 360 | `d73-entered-later` "finished…" | vitest `turnTimes.test` "the words" |
| **Stop 5: removal on a split part (spec §6, §11 "Split parts")** (`removal` = `d73-part-removal`; `removed_test` = `fermentation/d73_removed_lines_test`; vitest `fermStages.test` "removed lines") | | |
| Part 1: ⋮ Remove from this part → struck through with who, when, and Undo, out of the counts and Check; part 1's need drops (API and its batch page), part 2's and the parent's don't; Undo; both in the Log | `removal` "part 1…" | `removed_test` "the line comes off that part only…", "every reader" (Gantt step, Check all, move prompt, Short, Not ready, To order, batch page, OG ledger) |
| The last open line: the step checks itself off, and Undo opens it; one un-checked since is left alone; a refusal refuses the whole Undo | `removal` "the last open line…" | `removed_test` "the last open line…", "a step someone un-checked…", "the step rules refuse…" |
| An unsplit batch: the same, by the skip in its own recipe; only the copy lines the removal skipped come back, a turn's own amount and lot with them | `removal` "an unsplit batch…" | `removed_test` "on an unsplit batch" |
| Two people: a removal and its Undo show on the other screen; checking a line just removed is refused with who; a second Undo changes nothing | `removal` "two people…" | `removed_test` "a line someone just removed…", "the line comes off…" |
| An addition made later with the same item and day shows and counts; its own ⋮ takes only the added part | | `removed_test` "an addition made later…", "Undo of a line added again and checked…" |
| Split, Undo split, the schedule's Undo, a moved or deleted step, a deleted batch | | `removed_test` "splits and the schedule's Undo", "a step that moves…"; `d69_seeds_test` (cleanup) |
| A lost answer: Not saved, Retry; dark mode at 4.5:1; the brewhouse device with a staff code, 48 px; 360 × 780 | `removal` "a lost answer…", "dark mode…", tablet, phone | `removed_test` "the API"; `authz_parity/fermentation_test`; `device_route_matrix_test` |
| **Stop 7b: the local QA gaps** (`7bt` = `d73-stop7b-turn`; `7bf` = `d73-stop7b-ferm`; both hold, cut, or never answer a save with `saving.ts`) | | |
| A saved time retyped after a reload keeps the picked day (a time row, and Added at in Correct); a guessed day is guessed again; the other day still wins | `7bt` "gap 2…" | vitest `turnTimes.test` "a saved time retyped" |
| On schedule pressed again on the time it already holds: nothing written or logged; on the same time typed by hand it still marks | | `api_test` "pressed again on the same time…" |
| Correct refuses an emptied Added at, at the field; with no saved time the box can stay empty | `7bt` "gap 4…" | |
| A long ABV note: shortened, Show all, the buttons in reach at 360 px | `7bf` "gap 5…" | vitest `fermAbv.test` "a long note…" |
| Fermentation opened again within seconds shows the listed ABV someone else changed | `7bf` "gap 6…" | |
| Two people on a time, another reading, a check-off, and a correction: the reason and what was typed at the row, no banner (1440, the tablet with a staff code, 360) | `7bt` "gap 7…" (three), "gaps 7 and 10…" | vitest `refusedText.test` |
| Remove: Saving, and its refusal in its dialog (1440 and 360); a refused Undo at its line | `7bf` "gap 8…" (two), "gaps 8 and 10…" | |
| Offline, a time row says "Not saved" once | `7bt` "gap 9…" | |
| Check off, Correct, Record actual, Change listed, and Remove stay open while they save: Escape, a tap outside, Cancel, and Back; slow, failed, and never answered; the leave question | `7bt` and `7bf` "gap 10…" (desktop and phone) | |
| No Undo start with a reading or notes; a cleared reading gives it back | `7bt` "gap 11…" | |
| No Undo start with a pitch on the turn, or yeast pitched outside the turns; another turn's pitch doesn't count; back once it's removed (Stop 7c) | `d72-pitch-flow` "Undo start after a pitch…" | `d66_yeast_test` "the screen says why…" |
| **Stop 7d: the recheck's gaps** (`7d` = `d73-stop7d`; `queue` = vitest `readingQueue.test`) | | |
| A reading changed again while it saves (a time, its day, a third change, a clear, On schedule, a temperature, a pH, a gravity): the last one is stored, with one Log line per write; a double tap writes once | `7d` "gap 12…", "gap 13…", "gaps 12 and 13…" (desktop, and the tablet with a staff code) | `queue` "one save at a time" |
| What's being typed when a save is answered stays | `7d` "what is being typed…" | |
| A first save lost (never arrived, or only its answer lost): "Not saved", and Retry or another entry saves the newest, in no one else's name; leaving asks | `7d` "a first save lost…" | `queue` "lost" |
| Someone else's change in between: the newest entry is refused, with what was typed; a first save refused for its own reason: the newer one is saved, and nothing is said about the first (Stop 7e) | `7d` "someone else's change…", "a first save refused…" | `queue` "refused" |
| A cancelled staff code: the typed value (and notes) stays, "Not saved" with Retry, until saved or put back; Now and On schedule leave the row as it was | `7d` "gap 17…" (two) | `queue` "the staff code cancelled" |
| The Batches list opened again shows the listed ABV someone else changed | `7d` "gap 6…" | |
| A turn opened again shows what's stored at once, and keeps what's being typed | `7d` "gap 14…" | |
| A row's reason at the bottom edge or under the header is brought into view; in the middle, nothing moves (1440 and 360) | `7d` "gap 16…" (two) | |
| **Stop 7e: a refused value, and notes changed again while they save** (`7e` = `d73-stop7e`) | | |
| A refused pH, temperature, volume, gravity (each unit), or future time: it stays, "Not saved" with the reason at the row, in view (1440, the tablet with a staff code, 360), no Retry, no banner; a new value is tried, the stored one put back sends nothing; leaving asks | `7e` "A: pH 55…", "A: a temperature…", "A: a time still to come…", "A and B…" (two) | `queue` "refused" |
| A good value entered while the refused one saves; the stored one put back meanwhile | `7e` "A: a good value entered…" | `queue` "the newer entry is still tried…" |
| Now refused: the row as it was, with the reason; On schedule refused | `7e` "A: a time still to come…" (Now) | `queue` "Now leaves the row…", "On schedule's time moved…" |
| Refused because the turn was un-started or is gone: said on top, and the box says "Not saved" | `7e` "A: refused because the turn…", "A: the turn is gone…" | |
| Notes changed again during a slow save, a third time, back to the old text, and cleared; what's being typed stays; leaving asks | `7e` "B: notes changed again…", "B: what is being typed…", "A and B: with a staff code…" | `queue` "the notes…" |
| A first save of the notes lost, before or after it reached the API; someone else's change in between, said at the box with what was typed (1440 and 360) | `7e` "B: a first save lost…", "B: someone else's change…", "A and B at 360 px…" | `queue` "the notes…" |
| Someone else's change arrives before the refusal (Retry, a slow save, the Notes stage closed and opened again): the box shows theirs; what's being typed stays (a temperature, a time, a gravity, and notes) | `7e` "someone else's notes arrive…", "a reading changed by someone else…" | |
| After a normal save, and two in a row, the old text never comes back on the way | `7e` "a normal save…" | |
| A refused check-off (grain, a hop, a salt, a line added on brew day; an amount too large, an Added at still to come): "Not saved" with the reason on the line, in view (1440, the tablet with a staff code, 360), what was typed stays, no Retry, no banner; changed, the reason goes; put back, nothing is unsaved; leaving asks; a good one is checked once | `7e` "C: too much grain…", "C: put back…", "C: a salt…", "C: an Added at…", "C: with a staff code…", "C at 360 px…" | |
| A refused line (grain, a salt, a line added on brew day) someone else then checks: no reason, leaving doesn't ask, and un-checked it starts over | `7e` "C: a refused line someone else checks…" | |
| A check-off refused for no permission or an un-started turn: said on top; a refused line whose stage is closed starts over | `7e` "C: refused, but not for what was typed…", "C: a stage closed…" | |
| **Stop 7f: a half-filled time, and a long message** (`7f` = `d73-stop7f`) | | |
| A time with no AM or PM, in an empty row and a saved one: it stays, "Not saved" with the reason at the row, in view, no Retry; nothing is sent or cleared; leaving asks; completed, it saves; put back or emptied, nothing is sent; every part of a saved one erased clears it (1440) | `7f` "18: an empty row…", "18: a saved row…" | |
| Now and On schedule from a half-filled box; Now refused shows what was stored; a day pressed waits for the time, and the stored time typed again with another day saves that day | `7f` "18: Now and On schedule…", "18: a day pressed…" | |
| The live refresh, someone else's change, a slow save, and the day buttons appearing at midnight (360) leave what is half typed; a stage closed drops it | `7f` "18: someone else's change…", "18: half filled again…", "18: the day buttons appear…" | |
| No staff code is asked for a half-filled time on the tablet | `7f` "18: no staff code…" | |
| Part of a time in Added at (a grain line, a hop, a salt, and the Check off and Correct dialogs) is refused, and nothing is checked or changed | `7f` "Added at on a grain line…", "Added at in the Check off…" | |
| A message taller than the window shows its start, clear of the header; a short one is brought up just enough (360) | `7f` "19: 2,000 characters…" | |
| **Stop 7g: Brew day is checked off on its brew date** (`7g` = `d73-stop7g`, `date_test` = `d73_brew_day_date_test`) | | |
| A turn brewed yesterday as planned and finished today: Check off now asks "as done Fri 1/1?", no late question, Brew day and the later steps keep their dates, Undo takes it back; the same from the header and the batch page; the Batches list shows the brew date | `7g` "Finish → Check off now…", "the header's Check off…", "the batch page's Check off…" | `date_test` "no question, nothing moves…" |
| Brewed on another day than planned: 1 day late, 1 day early, from the brew date; brewed today as before | `7g` "planned two days ago…", "planned today and brewed yesterday…", "planned and brewed today…" | `date_test` "brewed a day after the plan…" |
| Two turns on different dates (the first turn's), a two-day brew (each day's own), no turn or no date (today) | | `date_test` "brewed_on" |
| The brewhouse device with a staff code, after Finish and on the batch page: done by that person (800) | `7g` tablet, both | |
| A refused check-off says why on the turn screen and the batch page | `7g` "refused…" | |
| **Stop 6: sample data, and the spec §11 scenarios not in a row above** (`seeds_test` = `seeds/d73_seeds_test`) | | |
| The sample data: the eight rows of the Stop 6 brief; set up twice, for yesterday, just after midnight, and over both clock changes; nothing dated in the future; cleanup, and the tolerance back to 0.3 | | `seeds_test` |
| A blended batch, 7.4 calculated and 4.2 recorded with a note: 4.2 Recorded everywhere, attenuation and the readings unchanged; back to 7.4 | `abv` "on target; a recorded ABV…" (other numbers) | `writes_test` "FG, attenuation, the readings…"; `seeds_test` |
| Packaged at 5.0, then an actual of 5.6: 5.0 stays, flagged; another brewer lists 5.3, both in History; the brand's target moves and the saved number stays | `abv` "packaged…" | `writes_test` "the saved number stays…"; `seeds_test` |
| Packaged before D73: "Not set"; 4.8 typed is saved | none: by hand | `writes_test` "packaged with nothing listed…"; `seeds_test`; vitest `batchFerm.test` |
| `breweryMgr` sets 0.2: an open 5.5 batch suggests 5.3, a packaged one keeps its number; `brewer1` has no Edit | `tolerance` (0.3 to 0.5); `ingredients-solo/d63-stop-3` "as brewer1" | `writes_test` "the tolerance…" |
| The tolerance leaves the recipe editor unchanged | none: by hand | none |
