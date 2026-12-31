# D74 builder brief: Stop 6d (one retry on a dropped connection in the test API client)

2026-12-30 · lead → builder. Same rules as `prompts/d74_builder_brief_stop6.md` ("Read first"). Local only.

## Why

DEV gate 2 (`e2e-results/20261230-093109/`, log `rockcut-ui/e2e-results/d74-s6-dev-gate2.log`) had 9 calls from the
specs' own API clients fail with `apiRequestContext.<method>: read ETIMEDOUT`, in three bursts (about 09:56,
10:00, 10:06 Denver), each burst on both workers within seconds. Six tests failed a try because of them,
`d69-ferm-screen:378` and `:411`, `d69-readings:256` and `:295`, `d72-brew-log:232`, `d72-carry-ins:126`.
DEV's request timing log shows none of those calls reached the app (no pause over 20 s, the tests' other
requests answered in ≤ 3.1 s), and the browser kept working. So the failures are connections dropped between
the Mac and Fly, on the long-lived per-worker clients.

**Matt (2026-12-30): retry once, all methods, and log each retry.**

## Do

1. In `tests/config/e2eTag.ts` `tagRequests` (every spec API client goes through it), wrap the call: if it
   throws a **connection error**, meaning its message matches `ETIMEDOUT`, `ECONNRESET` or `socket hang up`,
   make the same call once more with the same URL and options. An HTTP response of any status is never retried
   (it returns as now). A second failure throws the **second** error unchanged. All methods (`get`, `post`, `put`,
   `patch`, `delete`, `head`, `fetch`).
2. **Log each retry** as one line on stdout, so it lands in the run log next to the test:
   `[api-retry] <METHOD> <path> after <error code> · <test tag>`. For example
   `[api-retry] POST /api/ingredient_products after ETIMEDOUT · regression/production/d72-carry-ins.spec.ts:126`.
   No tokens or headers in the line.
3. **Runner summary:** have `scripts/e2e.mjs` count the `[api-retry]` lines in the run's output and print
   `API retries: N` under Totals (with `0` when none), so a gate run shows it without reading the log.
4. Check whether any other place makes spec API calls without `tagRequests` (grep `request.newContext` in
   `tests/`), and route them through it, or say which ones you left and why.

## Checks

- `pnpm typecheck`, `pnpm lint` (0 errors), `vitest`, **`pnpm e2e --dry-run` exits 0**.
- Prove the retry without DEV: a small local test (e.g. a Playwright spec under `tests/` that is not in the
  gate, or a vitest with Playwright's `request`) against a throwaway local HTTP server that **drops the first
  connection** (destroy the socket) and answers the second. It shows one retry, one `[api-retry]` line, and the
  second response. The same server answering **500** shows no retry. A server that drops both shows the second
  error thrown. Remove the throwaway server and spec when done, or keep the test only if it runs without a
  network and outside the gate. Say which.
- One full local `pnpm e2e` is not needed for this; run every changed spec file at 4 workers, and
  `production` at 4 workers once (it is the biggest user of the clients). Long runs in their own tab
  (`tee -i`, `pwwatch.sh` split).

## Record and report

COMPLETE doc, Stop 6 section: a **Stop 6d** line (cause, retry rule, log line, proof). Report the commits and the
proof. `LEAD:` for questions. Keep it short.
