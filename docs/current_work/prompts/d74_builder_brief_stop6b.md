# D74 builder brief: Stop 6b (one shared nav helper)

2026-12-29 · lead → builder. Same rules as `prompts/d74_builder_brief_stop6.md` ("Read first").

## Why

The lead's full local rerun at `4f63f742` (19:20, `e2e-results/20261229-192004/`, log
`rockcut-ui/e2e-results/d74-s6-local-run2.log`): **1,435 passed, 1 failed, 0 flaky, 58.9 min.** Your four fixes
and the `brewer1` lock held (brewery-board 9.2 min again).

The failure is the same race you fixed in `recipes/carry-ins.spec.ts:122`, in another copy of the same nav code:
`ingredients/d68-stop-0.spec.ts:197` (Stop 0b, `breweryDevice`). The `library()` helper (line 13) went to `/`,
asked whether "Ingredient Library" was visible, clicked, and expected `/ingredients`. The page stayed on
`/tasks/brewery`, where `/` sends a Brewery-home device (`App.tsx:1048`), so the click went nowhere.

Twelve places hand-roll this "open Brewery's section, then click an item" step
(`grep -rn "getByText('Brewery', { exact: true }).click()" rockcut-ui/tests`):
`ingredients-solo/d63-stop-3:278`, `recipes/helpers.ts:23`, `recipes/brands-settings:29` and `:99`,
`recipes/refusals:15`, `recipes/stop7:489` and `:824`, `recipes/list:52`, `recipes/brew-log:232`,
`ingredients/d68-stop-0:19`, `production/d66-deleted-batch:43`, `production/d50-brewhouse-device:46`. Plus your
new copy in `carry-ins.spec.ts:122`.

## Do

1. **One helper** (for example `openNavItem(page, section, item)` in `tests/regression/settle.ts` or a new
   `nav.ts`). It waits for the nav to be ready, including where `/` redirects (a device lands on its board, so
   wait for the URL to settle, not for `/api/departments` alone if a device doesn't fetch it). Then it opens the
   section if the item isn't showing, waits for `transitionsDone`, clicks, and lets the caller check the URL.
   Phone callers open the drawer first, as now.
2. **Use it at every site above**, carry-ins included. Keep each test's own URL check and assertions. Where a site
   differs (`d50-brewhouse-device:46` clicks Brewery unconditionally, `d63-stop-3:278` is inside a loop), keep
   what it tests.
3. If the race turns out to be in the app (a click on a nav item lost or undone by the `/` redirect after the
   page has shown the nav), stop and report it with `LEAD:` before changing the app.

## Checks

- `pnpm typecheck`, `pnpm lint` (0 errors), `vitest`.
- **`pnpm e2e --dry-run` must exit 0.** It runs the `impact.ts` self-checks. Your Stop 6 edit to `carry-ins`
  moved a `KNOWN_FLAKES` line (17 → 18), and the full run refused to start until I fixed it (`4f63f742`). Any
  line you move in a file named in `KNOWN_FLAKES` or the other `impact.ts` lists has to move there too.
- Playwright: `d68-stop-0.spec.ts:197` at `--repeat-each=20 --workers=4`, then one run of every changed spec
  file at 4 workers, in one tab (own tab, `tee -i`, `pwwatch.sh` split). No ExUnit (no API change).

## Record and report

COMPLETE doc, Stop 6 section: a **Stop 6b** line (cause, helper, sites, repeat result) and Runs rows (my 19:20 run
and yours). Report the commits, the repeat result, and any site you left alone and why. `LEAD:` for questions.
Keep it short.
