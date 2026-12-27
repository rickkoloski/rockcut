# D71 builder brief — Stop 1 (the copies in the seed)

2026-12-06 · lead → builder.

## Read first

- **Spec (approved):** `docs/current_work/specs/d71_per_worker_test_users_spec.md`: §1, §2, §3.1, §4
  (U1–U3), §7. Skim the rest so you know where D71 goes; **this brief covers Stop 1 only**.
- **Plan:** `docs/current_work/planning/d71_per_worker_test_users_plan.md`: "Ground rules", "Where things
  are", and "Stop 1".
- **Today's seed:** `rockcut_api/lib/rockcut_api/seeds/synthetic.ex` (`@personas` ~160, `personas/0`,
  `setup/1`, `reset_board_settings/0`, `status/0`, `mint_tokens/0`), `lib/rockcut_api/release.ex`,
  `lib/mix/tasks/rockcut.synthetic.ex`, and the synthetic ExUnit tests (find them with grep in
  `rockcut_api/test`).

Stop after Stop 1 and report. Stop 2 (the copies in the suite) comes as its own brief.

## Where and how

- Work in `~/src/rockcut` on branch **`d71-per-worker-users`**. It's checked out. Don't switch branches.
- **Commits:** small (`feat: D71 …` / `test: D71 …` / `docs: D71 …`), paths staged by name. Don't push,
  merge, rebase, or stash. End each message with:
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`
- **Servers:** the lead owns them (API :4002, UI :5174); both are up. If you need the API restarted or a
  reseed, ask; don't kill the servers.
- **Format:** `mix format` on the files you changed only. Never repo-wide (it reformats the legacy tree).
- **Data:** never edit or delete seeded reference rows.
- Never print a synthetic token. When reading mint output or Playwright JSON, filter `Authorization`,
  `Bearer`, and `token`. Don't read `.playwright-auth` files from a script.
- Use scratchpad scripts instead of inline zsh arrays (they trip permission prompts).
- Never `find /` or `find ~`; search known folders only.
- Don't edit anything outside the repo.
- **No full-suite Playwright runs.** This stop is API-side; the lead runs the suite.

## Do

1. **The copies in `seeds/synthetic.ex`.**
   - Generate them from the originals in one place (a function or a module attribute built by a
     comprehension), not 12 hand-written rows. Originals: `brewer1`, `brewer2`, `breweryMgr`. Copies
     `n = 1..4`:
     - key `<key>W<n>` (for example `brewer1W1`, `breweryMgrW4`);
     - email local part `<local>.w<n>` (`brewer1.w1@rockcut-test.com`,
       `brewery.manager.w4@rockcut-test.com`);
     - name `<name> W<n>` (`Jake Brewer W1`, `Morgan Mash W4`);
     - the original's memberships and roles; flags = defaults plus `schedulable: false`.
   - Make the copy list easy to read from elsewhere (for example `worker_copies/0` returning the copy
     maps with their original's key), since Stop 2 mirrors it in TypeScript.
   - `personas/0` includes them, so `setup/1`, `reset_board_settings/0`, `status/0`, and
     `mint_tokens/0` cover them. Confirm each by reading the code; if any of them filters personas in a
     way that drops the copies, fix it there.
   - **No `[SEED]` scenario rows reference the copies.** Check the scenario builders: anything that
     iterates over all personas (for example to add tasks, shifts, staff codes, or memberships) must
     skip the copies. Anything keyed to a named original stays as it is.
   - **Staff codes:** don't give the copies codes in this stop. Report which brewery-board device specs
     (`rockcut-ui/tests/regression/brewery/` and `tasks/`) act on a device with brewer1's, brewer2's, or
     breweryMgr's own staff code, if any, so Stop 2 can decide.
   - Update the module's doc comment (the persona list) with one line for D71.
2. **ExUnit** (the synthetic module's tests, or a new D71 test file beside them):
   - after setup, 12 copies exist, active, `schedulable: false`, with their original's memberships and
     roles;
   - `Accounts.list_roster/1` (as the owner persona) contains none of them;
   - `status/0` lists them, and `mint_tokens/0` returns a token for each (assert the keys, never print
     a token);
   - setup twice is idempotent (no duplicates);
   - the guard still refuses outside DEV/local (reuse the existing guard test's pattern).
3. **`stepwise_results/d71_per_worker_users_COMPLETE.md`:** start it from
   `docs/templates/stepwise_result_template.md`, with the Runs table in D70's format (when, where, SHA,
   workers, projects, passed, failed, flaky, not run, minutes, reruns, misses, notes). Put the fallback
   point at the top: tag `pre-d71-2026-12-06` → `ee4145697ce8eb414787ec2b5e186f5a77c0e669`, DEV snapshot
   `vs_Z7YonnZYMlkiX85GDbK` (2026-12-06; a fresh one goes before the first DEV deploy). Leave the other
   sections as stubs.

## Checks

- `cd rockcut_api && mix test <the synthetic test files>` green, then the full `mix test` once (ExUnit
  only; report the count; D70 ended at 3,310 passed).
- `mix compile --warnings-as-errors`.
- **Don't run `mix rockcut.synthetic.setup` against the lead's dev DB yourself.** Tell me when you're
  ready; I'll run setup and status (U1) and check the roster (U3) in the browser.
- Add a Runs-table row for the ExUnit run.

## Report

When done, reply with: the commits (SHA and subject), the ExUnit counts, what you found in the
scenario builders (anything that iterates over all personas, and what you did), the staff-code finding,
and anything that surprised you or that you'd do differently. Keep it short.
