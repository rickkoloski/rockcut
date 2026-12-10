# D67 builder brief: Stop 4 (planned need and To order)

2026-12-10 · lead → builder.

## Stop 3, from the lead's side

Accepted (`0728134`..`26e7058`). Putting Move and on hand per location in the lot dialog and on the
product page (there's no separate lot page) is fine, and so is the device seeing locations only on Ready to
use. After a reseed the lead's full local run was **green: 1,194 passed, 0 failed, 0 flaky, 6 skipped**
(the known `fixme`s; 63.8 min, started 12:25, log `/tmp/claude-501/pwlogs/d67_stop3_full_1225.log`). Add
it to the COMPLETE doc's Runs table. Every stage ran 5–15 % slower than the morning's 59.4 min run, which
looks like machine load, not Stop 3. Say so in the row's note; the lead checks the next full run.

## Read first

- **Spec:** **§5** (all), **§7**, §2 decisions 3–6 and 9, §4.2 (turns by day, split shares), §8.3 (only
  "Stock in any location still counts as on hand"), §11 (the "See a batch's … Need" row), §15 **"Planned
  need"** and **"To order"** (plus the Need lines in "Recipe on the batch": split 7 / 7, the two-day 2 + 1),
  §17 **L5, L6, L7, L9, L16**.
- **Plan:** "Planned need: one pure module, one read" (all of it), "To order", the Risks rows on the
  schedule read, on need differing between callers, and on 4-worker stock collisions.
- **Lead decisions 1, item 1:** the budget.
- **COMPLETE doc:** "Schedule read timings" (Stop 0's method and numbers) and "For Stop 4" (your own notes:
  `Locations.on_hand/1`, `Inventory.stock_and_locations/1`, `allocate/4`, `Locations.readiness/0`, type keys).
- **Code:** `recipes/calc.ex` and `calc_input.ex` (auto amounts), `recipes/line.ex` (uses and `day`),
  `production/schedule.ex` `load/3` (one transaction), `production/flags.ex` (read only: no flags this
  stop), `reorder.ex` (To order ~80–118), `use_order.ex`, Stop 2's turns-by-day function, `ToOrderPage`,
  `TotalsPage`, `ProductPage`, `UseOrderSection`, `Gantt/BatchDialog.tsx`.

Same "Where and how" rules as Stop 0 (`d67_builder_brief_stop0.md`). This stop should need **no
migration**. If it turns out to need one, stop and ask first. **Playwright:** your own new specs and
`pnpm e2e --changed` only. No full suite (the lead runs it after Stop 5), and start no run after 23:00
Denver. If you run a whole project as a regression check, say so in the report.

## Do

### 1. `RockcutApi.Planning.Need` (pure) and `Planning.NeedInput.build/1`

- **Pure module**, like `Recipes.Calc`: no Repo calls. Input = the counted batches (each with its turns by
  day, use days, lines resolved to product or hop variety + form, the line's lot preference, the split
  share), the stock (on hand per lot **per location**, not expired), the hop use lists, the Ready to use
  settings and today. Output:
  - per batch line: need amount, use day, the **draws** (lot, location, amount) in draw order, and the
    **short** amount;
  - per product (and per hop variety + form): total planned need and the list of batch lines behind it
    (batch, brew day, use day, amount);
  - enough for Stop 5's three flags to read without a query (draws with their locations and days, the
    volume vs turns × yield facts). Don't build the flags.
- **What counts** (§5.1, decisions 3 and 5, L5, L6): planned, unbrewed batches with a recipe; pencilled
  never (their own dialog shows their need "not counted"); every line except yeast and water (salts count).
  **L5 interim:** a brewed batch's dry hop and fermenter lines count until their day has passed or the batch
  is packaged. Its brew-day lines don't count. D66 replaces the brew-day half, so put the rule in one
  function with a comment naming D66 and D69.
- **Amount and day** (§5.2): per-turn amount × turns (× the part's share for a split part); auto amounts
  from `Recipes.Calc`, computed **once per version per request**. Brew-day lines split by Stop 2's turns by
  day (a two-day 2 + 1 puts two thirds on day 1). Dry hop and fermenter lines go on the first brew day +
  the line's day.
- **Draws:** hops through the variety + form's use list, lot by lot; grain and the rest by product, oldest
  received lot first; the line's lot preference first when it has stock. Within a lot use your Stop 3 order
  (most-held location first). Stock = on hand in **all** locations (Ready to use never reduces stock), not
  expired, minus earlier needs. **On order never covers a shortage** (L7).
- **Order:** by use day, then brew day, then P-number.
- **Rounding** (L16): keep full precision inside; round only for display (lb 2 dp, oz 1 dp, each whole).
  A shortage is real only when it's above 0 after rounding to the product's display places. Say what you
  chose at the boundary.
- `NeedInput.build/1` gathers everything in a **fixed number of queries** (batches + steps, versions'
  lines, stock grouped by lot and location, use lists, settings), never per batch or per line. ExUnit
  asserts the query count doesn't grow with the number of batches (for example, 2 batches vs 12).

### 2. Callers: one computation per request

- **Schedule read:** `Schedule.load/3` computes need inside its transaction (flags and need see the same
  moment) and puts what the Gantt needs on each batch (a need summary: lines short, and whether it has a
  recipe). The Need tab can use its own endpoint if that keeps the schedule JSON small. Say which you chose.
- **Batch Need tab** (Gantt batch dialog): each line's need, day, the lots it draws (in use order, with
  location), and **Short** with the amount. A pencilled batch shows its own need labelled "not counted".
  A split part shows its share. No recipe: "No recipe: planned need not counted". The brewhouse device
  sees it read-only.
- **Product page and Use order page:** "Planned need: 42 lb over 3 batches", opening the batch list.
- **To order** (§7): `Reorder` gets need from `Planning.Need` in **one call for every product on the
  page**. To order (packs) = ceiling((planned need + minimum − on hand − on order) ÷ pack size), never
  below 0. A product with **no minimum** gets a To order when need > on hand + on order. Below minimum is
  unchanged. A **Planned need** column (unit and packs) opens the batch list (batch, brew day, use day,
  amount), on Inventory and Orders → To order. **Hops (L9):** a variety + form's need is split across its
  products by the use list (the lots it would draw); shortfall beyond the list goes to the line's lot
  preference's product, else the product with the most recent order. Totals and Copy (TSV) include the
  column.
- **One answer everywhere:** ExUnit asserts the same product total from the schedule read, the product
  page, Use order, and To order.

### 3. The budget (lead decisions 1, item 1)

Stop 0's local medians: first load **7.4 ms**, changed range **6.9 ms** (in-process, the method in the
COMPLETE doc). Stop 4 must stay within **+20 %**: **8.9 ms** and **8.3 ms** medians.
- Measure with Stop 0's script and method, on the **reseeded** local DB (ask me for the reseed).
- Measure again on a **copy** of the dev DB with the 19 real recipes imported
  (`mix rockcut.import_recipes` with `docs/current_work/reference/d68_recipes_import.json`, the copy only,
  never the live dev DB) and `Release.attach_recipes(dry_run: false)` on that copy, so every planned batch
  has a recipe. Report **only counts and timings**: no recipe names, lines, or amounts in the report, the
  COMPLETE doc, or commits. Delete the copy afterwards.
- Over budget: a per-request memo first. An ETS cache only if measured necessary, and only after I've
  decided it with Matt. Stop and tell me before building one.
- Record the before and after numbers in the COMPLETE doc's timing table (Stop 4 rows).

### 4. `impact.ts`

Couplings for the need module (it's read by production, ingredients, and To order), new specs registered.

## Tests

- **ExUnit first, on the pure module:** order by use day, then brew day, then P-number; two batches on one
  hop where stock covers the first only (the later one is short by the difference, lots in use-list order);
  the day 7 dry hop of an earlier batch vs a day 3 boil hop (day 3 first); spill through the use list; lot
  preference first, and ignored when it has no stock; pencilled never counted; L5 interim (brewed batch:
  dry hop counts before its day, not after, and not after packaging; brew-day lines don't count); turns
  2 → 1 clears a shortage; split 7 / 7 shares; two-day 2 + 1 and 1 + 2; stock across two locations counts
  in full, including Warehouse stock not ready to use; expired lots never count; auto amounts; rounding at
  the boundary; yeast and water excluded, salts included.
- **ExUnit on the callers:** `NeedInput` query count is flat; the four callers agree; To order per §7 (the
  minimum-4 / 3 on hand / 2 packs need case = 3; no minimum, need above and below stock; on order lowers
  To order but never a shortage); the hop split (L9); permissions (the device reads, never writes); the
  route suites for any new route.
- **Playwright** (`production` and `ingredients`, worker-safe at 4 workers for `production`: `[TEST-TEMP]`
  products, lots, recipes, and batches of its own; D71 copies): §15 "Planned need" (the pencilled case
  included), "To order", and the Need lines in "Recipe on the batch" (split 7 / 7; two-day 2 + 1, then
  1 + 2, reload kept). Turn Stop 2's Need `fixme`s into real tests. The shortage **flag** is Stop 5: where a
  scenario says "no flag" or "short", assert the Need tab's **Short**, and leave a `test.fixme` naming Stop
  5 for the flag itself.

## Checks

- Full `mix test` once (Stop 3 ended at 3,457 plus the cleanup test); `mix compile --warnings-as-errors`.
- `pnpm tsc --noEmit`, `tsc -p tsconfig.e2e.json`, lint (only the 3 known errors), vitest.
- Your new specs green; `pnpm e2e --changed --dry-run` output in the report.
- COMPLETE doc: a Stop 4 section, the budget rows, and Runs-table rows for what you ran.

## Report

Commits; ExUnit count; the budget table (seeded and 19-recipe copy, before and after, with counts of
batches and lines only); the rounding and L5 choices; where the Need tab gets its data; the specs written
and run, with results and `fixme`s; the dry-run selection; anything Stop 5 should know (what the flags can
read from the need output).
