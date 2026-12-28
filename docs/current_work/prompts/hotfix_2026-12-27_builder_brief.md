# Builder brief: security hotfix (2026-12-27)

You are the **hotfix** builder. The lead (Matt's pane) owns the servers, pushes, DEV and prod. Report to the lead;
end every stop with a summary and any `LEAD:` questions.

## Where
- **Worktree:** `~/src/rockcut-hotfix-20261227`, branch `hotfix-2026-12-27`, cut from `origin/main` at `c05e3433`
  (tag `v2026.12.27`, what prod runs). Work **only** in this worktree. `~/src/rockcut` is `develop`: don't touch it,
  except to write the record named below.
- Precedent: `~/src/rockcut/docs/current_work/stepwise_results/hotfix_v2026.11.24_COMPLETE.md` (read it first).

## Scope: dependency versions only
- **Allowed files:** `rockcut_api/mix.lock`, `rockcut-ui/pnpm-lock.yaml`; `rockcut_api/mix.exs` and
  `rockcut-ui/package.json` (including `pnpm.overrides` for a transitive package) only where a constraint blocks the
  fixed version. No app code, migrations, config or secrets.
- **Stop and ask the lead** (`LEAD:`) before: a major-version bump, any app code change a bump needs, or a failing
  test that the bump seems to cause.
- **pnpm itself** (the critical tooling advisory): report the advisory, the fixed version, and what changing
  `packageManager: pnpm@12.3.4` would mean locally and in the Dockerfiles / fly builds. **Don't change it**; the lead
  decides.

## What to fix (as found at the tag; re-run the audits to confirm)
- `mix hex.audit`: mint 1.11.0 (critical, high, medium), plug 1.20.4, phoenix 1.8.17, phoenix_live_view 1.2.15,
  nimble_csv 1.3.0, decimal 3.2.0, hpax 1.1.0.
- `pnpm audit --prod` in `rockcut-ui`: axios (high, moderate), react-router (2 high), and pnpm (tooling).
- For each one, write down: the advisory id, its severity, the from → to version, and a one-line note on whether
  Rockcut uses the affected code path (search the code: e.g. which deps pull in mint and hpax, whether we parse CSV
  with nimble_csv, and where we use axios and react-router).

## Steps
1. **Set up the worktree.**
   - Copy the gitignored `rockcut_api/.env.synthetic` and `rockcut-ui/.env.test.local` from `~/src/rockcut`.
   - Run `mix deps.get`, `mix ecto.setup`, `mix rockcut.synthetic.setup` and `pnpm install`.
   - This worktree has its own SQLite DB; don't copy one from `~/src/rockcut`, which is on develop's migration
     level.
2. **Run both audits** to confirm the list. Then bump with the smallest change that clears each advisory
   (`mix deps.update <names>`, `pnpm update <names>` or an override).
3. **API checks:**
   - full `mix test`;
   - `MIX_ENV=prod mix compile` is clean;
   - `mix hex.audit` is clean.

   Don't run repo-wide `mix format`.
4. **UI checks:**
   - `pnpm typecheck` (not `pnpm tsc --noEmit`);
   - `pnpm lint` (only the same warnings as at the tag are OK);
   - `pnpm build`;
   - `pnpm audit --prod` is clean, apart from pnpm itself;
   - the built bundle's axios and react-router versions match the lockfile.
5. **Ask the lead for the servers** (`LEAD: start servers from the hotfix worktree`). Ports 4002 and 5174 are fixed,
   so the lead stops develop's servers and starts the worktree's. Then run the full local gate:
   `cd rockcut-ui && pnpm e2e`. Don't start a full run between 23:00 and midnight.
6. **Commit** on `hotfix-2026-12-27`. Name the files when you stage them. One commit, with a message listing each
   bump and its advisory. **Don't push.**
7. **Write the record** at
   `~/src/rockcut/docs/current_work/stepwise_results/hotfix_2026-12-27_record.md`, shaped like the v2026.11.24 one:
   - the table of libraries;
   - the checks with their counts;
   - the pnpm finding;
   - anything that failed, and what you did about it.

## How to run long things (required)
- **Every long run gets its own new herdr tab.** That means `mix test`, `pnpm e2e` and any rerun. Never run one as a
  hidden background Bash task.
  - Create the tab: `herdr tab create --workspace w1 --cwd <dir> --label <short-name>`. Take the pane id and tab id
    from the JSON (`jq` is at /usr/bin/jq), save them to a file, and read them back. Don't retype them.
  - Start the run: `herdr pane run <pane> "caffeinate -ims <cmd> 2>&1 | tee -i /tmp/claude-501/pwlogs/<name>.log; echo MARKER-\$?"`.
  - Never send output only to a file (`> log`) in the tab, and never pipe it through `tail` or `grep`. Matt watches
    the tab.
- **Playwright** also gets a status split in its tab. Run `~/.config/herdr/scripts/pwwatch.sh <log>` by path, then
  read that pane once to confirm it shows the summary line.
- **Waiting:** to wake when a run ends, use
  `herdr pane wait-output <pane> --regex "(?m)^MARKER-\d+\s*$" --source recent-unwrapped`. If a second command runs
  in the same pane, give it a unique marker.
- **Logs** go in `/tmp/claude-501/pwlogs/`, never in `rockcut-ui/test-results/`.
- **Close each tab when its run is done.** Keep it open if it failed, and say so in your report.
- **No disk-wide searches** (`find /`, `find ~`); search only known folders.

## Report
For each stop (after step 4, and at the end), report:
- the versions;
- the check results with their counts;
- the pnpm finding;
- any failing test, with its name and a likely cause;
- your `LEAD:` questions.
