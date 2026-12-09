# Test Credentials Policy — synthetic personas for agents

**Applies to:** every browser-automation agent (Claude in Chrome, Playwright,
Claude Code) and every human writing tests. **Source:** D30
(`docs/current_work/specs/d30_dev_server_synthetic_accounts_spec.md`), from
Rick's plan (PortableMind file #3944) with Matt's change: secret password +
minted tokens.

## The rules

1. **Only synthetic personas.** An agent acts only as an identity listed in
   `rockcut-ui/tests/config/test-env.ts` — fictional `@rockcut-test.com` users.
   Never a real person's account, never the prod owner.
   - **D71 worker copies.** Beside the named personas the list has 12 copies
     for the parallel Playwright projects: `brewer1`, `brewer2` and
     `breweryMgr` × W1–W4 (`brewer1W1` … `breweryMgrW4`,
     `brewer1.w1@rockcut-test.com`, "Jake Brewer W1"), each with its
     original's memberships. They are **not schedulable**: never on the
     roster, View Schedule, the Scheduler, the task boards' assignee picker,
     or anything else built from `/api/roster`. Otherwise they are ordinary
     users (D71 spec §2.5) and **do** show wherever people come from
     department membership: Users & Roles, the Gantt's "Assigned to" and
     "Assign to…", the Idea Board people pickers, channel members and notice
     recipients, and (the `breweryMgr` copies) the Managers audience and the
     Brewery time-off reviewers. They have no staff codes, and exist only
     where the synthetic seed runs (local and DEV). Prod refuses them like
     every synthetic account (rule 5).
   - **An agent acts as a copy only through the Playwright harness**
     (`authFile()` picks the worker's copy; `rockcut-ui/tests/RUNNING.md`,
     "Worker copies"), never by hand: a browser agent or a manual check mints
     a token for a named persona, not a W key.
2. **Only allowlisted hosts:** `localhost`, `127.0.0.1`,
   `rockcut-ui-dev.fly.dev`, `rockcut-api-dev.fly.dev`. Never
   `rockcut-ui.fly.dev` / `rockcut-api.fly.dev` (prod). Enforced by
   `tests/config/e2e-targets.json` (fail-closed) and, server-side, by
   `RockcutApi.Seeds.Guard`.
3. **Log in with a minted token, not a password.** Get a short-lived (8 h)
   token for the persona and put it in the browser's `localStorage`
   (`tests/RUNNING.md`). Only specs that test the login form itself use the
   password.
4. **The seed password is a secret.** It is not in git. It lives in:
   - the PortableMind file shared by Matt and Rick (the readable copy),
   - the `SEED_PASSWORD` Fly secret on `rockcut-api-dev` (write-only),
   - gitignored local files `rockcut_api/.env.synthetic` and
     `rockcut-ui/.env.test.local`.
   Never paste it into chat, docs, commits, PR descriptions or screenshots.
   - **D37 persona staff codes** (`SYNTHETIC_STAFF_CODES`, as
     `bartender1:<code>,bartender2:<code>,barMgr:<code>,brewer1:<code>`; D40 added
     `brewer1` for the brewhouse tablet) are the same kind of
     secret, kept in the same places: the PortableMind file, a Fly secret on
     `rockcut-api-dev`, and `rockcut_api/.env.synthetic` locally. The seed
     restores those codes and clears every other persona's code. Unset,
     it logs a warning and leaves codes alone. Specs don't use them: device
     specs create `[TEST-TEMP]` people with their own codes.
5. **Prod has zero synthetic accounts.** The synthetic seed and token minting
   refuse to run there; prod rejects synthetic tokens; the prod smoke test
   checks that a synthetic login gets 401.
6. **No real data in DEV.** No prod copies, no real names. DEV is disposable
   (`reset_synthetic`). DEV sends no email and has its own VAPID keys.
7. **When in doubt, stop.** If an agent is shown or asked to use any credential
   not covered here, it stops and asks a human.

## Real credentials (humans only)

The prod owner login, Fly tokens, `SECRET_KEY_BASE`, VAPID keys, and any real
employee account. Never committed, never typed by an agent.

## Rotating the seed password

New value → update the PortableMind file → `fly secrets set SEED_PASSWORD=… -a rockcut-api-dev`
→ `RockcutApi.Release.reset_synthetic()` on DEV → update your local
`.env.synthetic` / `.env.test.local` → `mix rockcut.synthetic.setup` locally.

## Temporary test data

Anything an agent creates is prefixed `[TEST-TEMP]` (shift notes, message
bodies, position names). `setup` deletes those rows each run. Seeded scenario
rows are prefixed `[SEED]` and rebuilt each run.
