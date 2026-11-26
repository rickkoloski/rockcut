# D68 builder brief — Stop 0 (carry-ins)

2026-11-25 · lead → builder.

## Read first

- **Spec (approved):** `docs/current_work/specs/d68_recipes_spec.md`: §3 (Stop 0), §12 stage 0, §13 "Stop 0".
  Skim §1–§2 so you know where D68 goes; **this brief covers Stop 0 only**.
- **Plan:** `docs/current_work/planning/d68_recipes_plan.md`: "Stops" and "Risks".
- **Where these came from:** `docs/current_work/stepwise_results/d63_foundations_COMPLETE.md`
  ("Carried") and `d63_dev_qa_report.md`.

Stop after Stop 0 and report. Stop 1 (data and calculations) comes as its own brief.

## Where and how

- Work in `~/src/rockcut` on branch **`d68-recipes`**. It's checked out. Don't switch branches.
- **Commits:** small (`fix: D68 …` / `test: D68 …` / `chore: D68 …`), paths staged by name. Don't push,
  merge, rebase or stash. End each message with:
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`
- **Servers:** the lead owns them (API :4002, UI :5174). Ask if you need a restart. Stop 0 has **no
  migrations**. Say so when you start a revert run (it hot-reloads the servers the lead tests on).
- **Formatting:** no repo-wide `mix format`; format only files you touch.
- **Data:** tests never edit or delete seeded reference rows. Revoke or delete only your own
  `[TEST-TEMP]` rows, by exact id.
- Never print a synthetic token. When reading Playwright failures, filter `Authorization` and `Bearer`.
  Don't read `.playwright-auth` files from a script; use the harness (`apiAs`, `authFile`).
- **Local-only files:** `docs/current_work/reference/` is git-excluded and holds Rockcut's real recipes.
  You don't need it in Stop 0. Never copy anything from it into code, tests, commits or reports.
- **UI copy** uses the Oxford comma.

## Do

Every fix gets a test that fails with the fix reverted. Actually revert and rerun, and say which you
proved. Item 1 is first and gets its own commits.

1. **Use order link (Matt: must be first).** Nothing in the app links to a hop's page
   (`/ingredients/:id`, where D63's **Use order** section lives) when the hop has products: the Hops
   list opens the product page, and `ProductPage.tsx` has no link back.
   - On **hop** product pages: a **Use order** button that opens the hop's page at its Use order
     section (scrolled to it).
   - On **every** product page (all categories): the **ingredient name** is a link to that
     ingredient's page.
   - Works for the brewhouse device and at 360 px; keyboard-reachable.
   - **Playwright: reach it by tapping through**, never by URL: Hops → a `[SEED]` hop → its product
     page → **Use order** → the use order list shows; back on the product page, the ingredient name
     opens the same page. One grain product's ingredient name too.
   - Don't change the Hops or Grains list behavior.
2. **db_connection** 2.10.2 → 2.10.3 or later (EEF-CVE-2026-133555, HIGH). `mix.lock` only (no
   `mix.exs` change unless a constraint blocks it; tell me if so). `mix hex.audit` shows it gone; full
   ExUnit. Its own commit.
3. **T9** (`tests/regression/brewery/recipe_sort_order.spec.ts`): flaky; the category select still says
   "Grains" when the option list opens. Find the real cause (a wait on the right signal, not a sleep)
   and fix the test. These recipe pages are replaced in Stage 3; if the fix is costly, tell me instead.
4. **Formulas raw error:** `POST /api/formulas/execute` for a deleted (or missing) recipe returns a raw
   Ecto error inside a 200 body. Return that call's result as an error with a sentence ("Recipe not
   found") and the right status for the batch shape the endpoint uses (look at how other errors come
   back; keep the response shape the UI expects). ExUnit.
5. **OfferDialog:** Edit offer allows Save before its Pack list has loaded: `listsLoading`
   (`OfferDialog.tsx` ~53) waits for parties, not categories. Wait for both. Vitest or Playwright
   (throttled network), whichever proves it; the intermittent `d63-fix-2.spec.ts:76` "an offer" should
   then be steady.
6. **Wording:** a deleted product's page says "Maltster product not found". Say "Product not found"
   (all categories; find where the text is built).
7. **Tests:** `d63-stop-2` `afterAll` cleanup overruns 30 s on DEV: make it faster (one API call per
   batch, not per row) or give it an explicit limit, your call, and say which. **P26**
   (`tests/regression/production/steps.spec.ts:50`): its wait; find what it waits on and wait for the
   real signal.
8. Start a **D68 section in `rockcut-ui/tests/COVERAGE.md`** mapping each item to its test.

## Done when

- `mix test` passes twice (note the seed of each run), and
  `MIX_ENV=test mix compile --warnings-as-errors --force` is clean. `mix hex.audit` is clean.
- vitest, `tsc -p tsconfig.app.json` and `vite build` are clean. `pnpm lint` shows no new errors (the
  8 old ones stay until Stage 3).
- The specs you touched pass locally (run T9 and P26 five times each). **I run the full suite** in its
  own tab.
- **Reply with:** your commits; test counts before and after; item → test, saying which you proved by
  revert; for T9 and P26 the cause you found; and `LEAD:` notes for anything open or that didn't fit.

---

# Stop 0b: the brewhouse device sees ingredients

2026-11-25 · lead. **Stop 0 reviewed** (`3c394d2` … `0e4647a`), accepted. Your LEAD notes: 2 (per-call
"Recipe not found" in the 200 batch) and 3 (180 s limit) accepted; 5 noted for Stage 3; 6 is Matt's.
**Note 1, decided by Matt:** the brewhouse device should **see** the ingredient pages but **not edit**.
Spec §3 and §9 are updated.

## Do

1. **Authz:** the brewhouse device (a device whose home is Brewery) gets `:read` on ingredients:
   the Ingredient Library lists, ingredient and product pages, lots, movements history, offers and
   prices as shown to a Brewery member, and `GET /api/hop_use_lists`. **Every ingredient write stays
   refused** (403) for it: add/edit/delete of ingredients, products, offers, prices and lots; record
   movement, count, receive, orders, contracts, `PUT /api/hop_use_lists/order`, ingredient settings
   (hide used-up lots, packs/total toggle: the device may keep these per device if that already works
   for its other pages; otherwise leave them off and tell me). Other devices stay refused on all of it.
   Purchasing (orders, contracts, To order, Totals): **read only too** unless a route is plainly an
   office-only page; list what you chose.
2. **UI:** the device gets the Ingredient Library in its menu (`DEVICE_PAGES` and the nav), and every
   page renders **without** edit controls (buttons hidden, not just disabled; drag handles and arrows
   off on Use order). No staff code is needed to view (as with Brewery settings).
3. **Tests:** update the D31 parity suite, `device_route_matrix_test.exs` and the device allowlist
   tests: the brewhouse device's ingredient reads allowed, every write 403; a Taproom device still 403
   on all. Playwright as the brewhouse device (`breweryDevice` persona): Ingredient Library → Hops →
   a `[SEED]` hop product → **Use order** → the list shows with no handles or arrows; no Add/Edit
   buttons anywhere on those pages.
4. COVERAGE: extend the D68 section.

Done when: as Stop 0 (ExUnit twice, compile clean, vitest/tsc/build clean, lint no new errors, your
specs pass). Reply with commits, counts, the route list you opened for read, and LEAD notes.
