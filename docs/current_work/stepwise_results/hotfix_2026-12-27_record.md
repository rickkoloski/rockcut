# Hotfix 2026-12-27: hex and pnpm audit advisories (record)

Dependency versions only. Branch `hotfix-2026-12-27` from `main` at `c05e3433` (tag `v2026.12.27`), worktree
`~/src/rockcut-hotfix-20261227`. One commit, `c1701d8`, **not pushed**. Files: `rockcut_api/mix.lock`,
`rockcut-ui/pnpm-lock.yaml` and one assertion in `rockcut_api/test/rockcut_api_web/endpoint/parser_cors_test.exs`
(lead-allowed). No `mix.exs`, `package.json`, app code, migrations, config or secrets. The fixed versions are from
osv.dev.

| Library | From → to | Advisory | Does Rockcut use it? |
|---|---|---|---|
| mint | 1.11.0 → 1.12.1 | EEF-CVE-2026-144982 (CRITICAL), -140329 (HIGH), -134902, -144881, -143856, -142018 (MEDIUM); fixed in 1.12.0 | Client only: web push through Req → Finch → Mint (`notifications/web_push.ex:90`), with OTP's system CAs (no castore, no custom `partial_chain`). tz and swoosh list it but don't use it here |
| hpax | 1.1.0 → 1.1.1 | EEF-CVE-2026-129527, -139970, -144493 (MEDIUM) | Through mint, and bandit's HTTP/2. `fly.toml` doesn't turn on HTTP/2 to the app |
| plug | 1.20.4 → 1.21.0 | EEF-CVE-2026-135639, -130409 (HIGH; fixed in 1.20.5), -155471 (LOW; 1.21.0 only) | Yes: multipart and urlencoded bodies are parsed before sign-in, and the Buy-a-Beer import goes through `Plug.Upload`. Matt chose 1.21.0 (see below) |
| phoenix | 1.8.17 → 1.8.19 | EEF-CVE-2026-121807 (HIGH); fixed in 1.8.18 | The only socket, `/live`, is dev-only |
| phoenix_live_view | 1.2.15 → 1.2.18 | EEF-CVE-2026-134907 (HIGH), -144442, -147458 (MEDIUM), -144882 (LOW); fixed in 1.2.17 | Dev LiveDashboard only; no `dynamic_tag` |
| nimble_csv | 1.3.0 → 1.3.1 | EEF-CVE-2026-143855 (HIGH) | Yes: the Buy-a-Beer CSV import (`beer_board/csv.ex`), managers only, 1 MB and 1,000-row cap |
| decimal | 3.2.0 → 3.2.1 | EEF-CVE-2026-137152 (MEDIUM) | Yes: decimal casting of brewing numbers, prices and lots |
| axios | 1.20.0 → 1.23.0 | GHSA-6746-99mh-37fc (high; fixed in 1.21.0), GHSA-26pv-57r2-4g6r (moderate; 1.22.0) | One client (`src/lib/api.ts`) using the browser's default XHR adapter, not fetch. Its base URL is an absolute `https://…`, not slash-only |
| react-router (via react-router-dom) | 7.18.4 → 7.18.8 | GHSA-2rq8-3rm6-2w8f, GHSA-qhgm-jj2j-75wj (high); fixed in 7.18.5 | Single-page app (`createBrowserRouter`, no server rendering, no loaders): neither path is used |

- **Latest patches, not the first fixed versions:** `mix deps.update` takes the newest release `mix.exs` allows,
  and pinning lower would need `mix.exs` edits.
- **Packages left alone:** `deps.update` also moved bandit, websock and websock_adapter, which nothing required;
  their original lock lines are restored and `deps.get` accepts the lock.
- **`package.json` ranges kept:** `pnpm update` raised the axios and react-router-dom ranges; they're back to the
  tag's (`^1.20.0`, `^7.18.4`), and `pnpm install --frozen-lockfile` passes.

## plug 1.21.0 (Matt's choice)
- **Why:** 1.20.6 would have cleared both HIGHs without the changes below. Matt chose 1.21.0 for a clean audit
  (it also fixes the LOW).
- **The 413 message changed:** the text is now "Content Too Large" instead of "Request Entity Too Large". The one
  assertion in `ParserCorsTest` is updated, and no UI code or spec matches on the text.
- **New default limits:** `RockcutApiWeb.Parsers` sets no length, so they apply. They were checked against real
  use; no limit was changed.
  - **Multipart, parts kept in memory: 1 MB.** The only multipart request is the Buy-a-Beer preview. Its CSV is a
    file part, so it falls under the file limit, which is still 8 MB, and the app caps files at 1 MB anyway. The only
    part kept in memory is `mode`, a few bytes.
  - **JSON: 1 MB, down from 8 MB.**
    - **The Buy-a-Beer import confirm is the biggest body.** 1,000 typical rows ≈ 118 KB. At the limits (1,000 rows,
      80-character names, every row a duplicate group): ≈ 517 KB with plain-letter names, ≈ 830 KB with accented
      ones. Only all-emoji names with every row a group go past 1 MB (≈ 1.45 MB).
    - **Everything else is small.** Recipes, batch recipes and templates save one line or step at a time (hundreds
      of bytes). Board settings are under 1 KB, and id lists a few KB. The UI never calls `/api/formulas/execute`.
    - **Long text.** About 20 typed text fields have no length cap (batch, brand, ingredient, lot, shift and order
      notes, recipe note text, …). A paste over 1 MB now gets a 413. The lead is filing the backlog task.

## pnpm itself (not changed)
- **Advisory:** GHSA-jg5c-8mvg-5wph, critical. Through a path in a dependency's manifest, pnpm v12's global virtual
  store can write files outside the store. Affected: 12.0.0 up to 12.10.0, fixed in 12.10.0 (latest 12.31.0).
- **Exposure:** we don't use the global virtual store. Nothing in our config turns it on, and packages install
  into the project's `node_modules/.pnpm`.
- **What a change would mean:** the Dockerfile runs `corepack enable` and then `pnpm install --frozen-lockfile`, so
  the version comes only from `packageManager`. Raising it is one line in `package.json`, used locally (corepack
  fetches it) and by both the DEV and prod builds; the lockfile is format 9.0.
- **Decision (Matt, 2026-12-27):** `packageManager` stays at `pnpm@12.3.4` in this hotfix; the change goes to
  `develop`. After this hotfix, `pnpm audit --prod` still shows this one advisory.

## Checks (local)
- **API:**
  - `mix hex.audit`: clean.
  - `MIX_ENV=prod mix compile --force`: clean, 0 warnings.
  - `mix test`: 4,092 of 4,093 passed (1 doctest, 1 excluded), 341 s. The one failure is
    `SyntheticTest` "seeds three recurring tasks, Keg Wash with two open past Wednesdays (D39)"
    (`synthetic_test.exs:879`), a date problem in the test (see "What failed"). The first run, before the 413
    assertion was updated, had that failure and `ParserCorsTest`.
- **UI:**
  - `pnpm typecheck`: passes.
  - `pnpm lint`: 0 errors, 695 warnings (474 `playwright/no-raw-locators`, 221 `playwright/no-nth-methods`). Not
    rerun at the tag: lint doesn't use type information and the lock change touches no ESLint package.
  - `pnpm build`: passes.
  - `pnpm audit --prod`: only the pnpm advisory.
  - Built bundle: axios `"1.23.0"` and `__reactRouterVersion="7.18.8"`, matching the lock.
- **Full local gate** (`pnpm e2e`, servers from the hotfix worktree): 2026-12-27 18:27, 64.5 min, results
  `rockcut-ui/e2e-results/20261227-182757/`. 1,423 tests: 1,418 passed, 2 failed, 0 flaky, 3 skipped, 0 not run.
  Runner result: FAIL.

| Stage | Project | Passed | Failed | Skipped | Min |
|---|---|---|---|---|---|
| 0 | setup | 1 | 0 | 0 | 0.0 |
| 1 | production | 422 | 1 | 0 | 22.8 |
| 2 | chromium | 244 | 0 | 3 | 7.4 |
| 2 | idea-boards | 51 | 0 | 0 | 4.2 |
| 2 | owners | 19 | 0 | 0 | 2.8 |
| 2 | timeoff | 27 | 0 | 0 | 2.6 |
| 3 | brewery-board | 241 | 0 | 0 | 9.6 |
| 3 | board-replace | 2 | 0 | 0 | 0.4 |
| 4 | ingredients | 248 | 1 | 0 | 9.1 |
| 5 | ingredients-solo | 33 | 0 | 0 | 1.7 |
| 6 | recipes | 79 | 0 | 0 | 10.1 |
| 6 | d58 | 47 | 0 | 0 | 3.2 |
| 6 | production-solo | 1 | 0 | 0 | 0.1 |
| 7 | brewery-solo | 3 | 0 | 0 | 0.2 |
| | **Total** | **1,418** | **2** | **3** | **64.5** |

- **Reruns, each alone** (with the setup stage, so 2 tests per run):
  - P123 (`d49-clean-not-sanitized.spec.ts:99`): **passed**.
  - `d63-fix-1.spec.ts:70` "360 px › Back after deleting (batch)…" (with `--grep`): **passed**.
- **Not done yet:** DEV gate and prod release (the lead's).

## What failed, and what was done
- **P123** (`tests/regression/production/d49-clean-not-sanitized.spec.ts:99`): **likely flake, for task 5911.**
  - In `addCipDone`, the click on the test's own tank ("[TEST-TEMP] Serving 1 …") in the Add CIP Tank dropdown
    highlighted it but didn't select it. The menu stayed open over the "Done" switch, and the test timed out after
    30 s.
  - The open list also held a tank another worker had just made ("[TEST-TEMP] FV5 …"). The likely cause is the
    dropdown re-rendering under the click while another worker changed the tank list (shared data, timing), or the
    menu still opening.
  - It passed alone. Not added to `KNOWN_FLAKES` in the hotfix (lead); the lead adds it to 5911 for `develop`.
    Suggested entry: `dependsOn: 'shared data'`.
- **`d63-fix-1.spec.ts:70`**, 360 px Back after deleting (batch): already in `KNOWN_FLAKES` (timing); passed alone.
- **D39 seed test** (`rockcut_api/test/rockcut_api/seeds/synthetic_test.exs:879`): **a date problem in the test.**
  - "[SEED] Glycol check" repeats on the last Friday of the month, starting today. From Dec 27 the next one is
    Jan 29, past the board window the test checks (today −3 to +27).
  - It fails every year from Dec 26 to Jan 1, and in any month where that window misses the next last Friday.
  - Not changed; the lead is filing the backlog task.
- **`ParserCorsTest` 413 text:** caused by plug 1.21.0; the assertion was updated (above).
- **Migration-order warnings:** `mix test` prints Ecto warnings that migrations 20261118120002/3 and
  20261222140002 run after 20261225230001. They come from the test setup with the release's migrations; no
  migration changed.
