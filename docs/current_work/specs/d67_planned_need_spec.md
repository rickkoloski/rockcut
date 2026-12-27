# D67: Planned Need — Spec

**Status:** APPROVED (Matt, 2026-12-09). Scoping was done in chat on 2026-12-09 ("scoping is done, write the
spec"). Section 2 records Matt's decisions; section 17 records the lead's assumptions L1–L16 as reviewed
(L2, L4, L5, L10, L12, L14 answered; the rest approved as written).
**Series:** D70 QA gate and D71 per-worker test users (both merged to `develop`) → **D67 planned need** → D66 brew
day → D69 fermentation. D68 recipes is on `develop`/DEV only; **D66, D67 and D68 go to prod together**
(Matt, 2026-12-09). Next new ID: **D72**.
**Branch:** `d67-planned-need`, cut from `develop` @ `c89ad64`.
**Concepts:** 11_production, 12_ingredients, 13_recipes.

## 1. Why

D68 put the recipes in the app, but nothing on the production schedule knows what a batch will use. D67
connects them:
- a **recipe on every planned batch** (version and number of turns);
- **planned need**: what every planned batch will use, on the day it's used, set against stock in brew-day
  order;
- **shortage flags** on the Gantt, each with **fix buttons**;
- **To order** that counts planned need, not only the minimum on hand;
- **stock locations** (Warehouse and On-site), with a warning when a batch's stock isn't in a location
  ready to use for its ingredient type (Brewery settings; with the seeds, hops in the Warehouse);
- recipe additions found while scoping: **First Wort** hops, **version names** that survive publishing,
  and **deleting a published version that was never used**.

The Len Silverston UDM concepts stay (spec D68 §4.7): a batch's recipe is the **Product** definition it
will make; planned need is a calculated **requirement**, not a reservation (no Inventory Item is held); a
grain **substitute** is a Product Association (substitute); a location is a **Facility** holding Inventory
Item quantities.

## 2. Decisions (Matt, 2026-12-09)

**A recipe on the batch**
1. The **Add batch** (Plan batch) and **Edit batch** dialogs choose the recipe. The default is the brand's
   recipe in use. **Turns** default to the batch volume ÷ the recipe's target yield, and can be changed (1–3).
   A **split part** takes its share of the parent's recipe by volume.
2. **When a new version is published** and batches use that recipe, Publish asks whether to move them to it.
   It shows **one list of the batches**, each with a tick box. **Pencilled batches are listed too, unticked.**
   Only batches on that recipe are listed.

**Planned need**
3. **Planned batches count; pencilled batches never count** (that is why pencilled batches exist). All
   planned batches count, with no time window.
4. **No lots are held.** Need is **calculated in brew-day order**: the earliest use gets the stock first.
   **Nothing leaves inventory in D67** (Matt, 2026-12-09): planned need, substitutions and shortage fixes
   write no movement and never change on hand. An ingredient comes off inventory only when its use is
   **checked off** in D66 (brew day) or D69 (fermentation), and only the amount and lot recorded then.
   Until then it stays on hand and keeps counting as planned need.
5. **Every recipe ingredient counts except yeast and water**: grain, hops, sugars and fruit, process aids,
   spices. (Yeast comes from brinks; D66 handles "Yeast source needed".)
6. **Each line is needed on the day it's used**, not all on brew day: mash, boil, First Wort, whirlpool and
   hop stand on brew day; dry hops on brew day + the line's day; Use = fermenter lines on brew day + the
   line's day (D68's "Min or day" column; blank = brew day). D66 and D69 draw stock down **when the item is
   used**, by the same rule (recorded here for them).

**Shortages**
7. A batch that can't be covered gets a **shortage flag**. Its fix buttons are all four: **Add to an
   order**, **Use a substitute**, **Pick another recipe or version**, and **Move the batch**.
8. **Grain substitutes:** a substitute list on each grain product, edited by owners and Brewery managers.
   Choosing a substitute for a batch changes **that batch's need only**; editing the batch's recipe lines is
   D66. **Grain only for now** (Matt, 2026-12-09): hops already move across makers and lots of one variety +
   form through the use list; another variety, and sugars, fruit, process aids and spices, are changed on the
   batch's own copy in D66.

**To order**
9. **To order = all planned need + the minimum on hand − on hand − on order**, rounded up to whole packs.
   A **Planned need** column opens the list of batches behind it.

**Locations**
10. **Warehouse** and **On-site** are separate locations. **One lot can have quantity in both.** Stock can
    be drawn from either. The locations are an **editable list** (seeded with those two).
11. When D67 reaches prod, existing **grain and hop lots start in the Warehouse; everything else On-site**.
12. A **"not ready to use" warning** shows when a batch's stock is in a location that isn't available for
    use close to the day it's used. It is **split by use day**: one warning per day the ingredient goes in
    (brew day, each dry hop or fermenter day), each starting a number of days before that day.
    **Brewery settings, per ingredient type** (Matt, L12): which locations are **available for use**, and
    the **lead time** (days). Seeded: **On-site available for every type; Warehouse for grain only**; lead
    time 1 day. With the seeds, hops in the Warehouse get the warning; grain in the Warehouse doesn't.

**Recipe additions**
13. **First Wort**, a new brew-day hop Use. IBU = **full boil time × the First Wort factor**, a **Brewery
    setting, default 1.1** (the pellet/Cryo factor still applies). A First Wort hop **can be the bittering
    hop**. No current recipe uses it. (Matt chose this after the sources and the Enos Pils check in §6.2.)
14. **A version that was never used can be deleted**, even when published. "Used" = on **any** batch,
    planned or pencilled.
15. **Brewers name drafts and published versions**; a name can be changed at any time, even after the
    version has been used.

**Folded in**
16. **6285** (Edit Batch requires a batch number), **DEV's slow changed-range schedule fetch** (D71 "found,
    not fixed"), and **the DEV reseed timeout after a full DEV run** (D68 carried, not yet filed).
17. **The 19 workbook recipes are imported into DEV** (Matt's Galactic test recipe on DEV is deleted first).
18. **Release:** D66, D67 and D68 go to prod together.

## 3. Stop 0: carry-ins

1. **6285:** Edit Batch (`pages/batches/BatchFormDialog.tsx`) no longer requires a batch number. A planned
   batch shows its P-number, a split part its part label; the number is required only once the batch is
   brewed (D66 sets it on brew day). ExUnit and a Playwright test for a planned batch and a split part.
2. **DEV's slow schedule fetch** for a changed date range (6.5–7 s on DEV, D71): measure it locally and on
   DEV with the server timings, find where the time goes (`Schedule.load/3`, `Flags.compute/2`), fix it, and
   record before/after in the COMPLETE doc. D67 adds planned need to the same read, so this comes first
   (§12).
3. **The DEV reseed timeout:** `Release.seed_synthetic()` after a full DEV run goes over DEV's 15 s limit in
   one transaction. Split it into smaller transactions (or a longer timeout for this call only) so it
   finishes under the limit. File it in PortableMind and close it in D67.
4. **`tests/impact.ts`:** add the recipes ↔ production coupling (D70 spec: the deliverable that adds a
   coupling adds its entry in the same PR), and ingredients ↔ production for planned need.

## 4. A recipe on the batch

### 4.1 Data
- `batches.recipe_version_id` (nullable), `batches.turns` (1–3, nullable while no recipe) and
  `batches.day_one_turns` (nullable; only for a two-day brew, see §4.2).
- A split part has no recipe of its own; its share is its volume ÷ the parent batch's volume (L3).
- The **old brew turns** keep their `recipe_version_id` (D66 rebuilds brew turns).

### 4.2 Choosing it
- **Plan batch** (`PlanBatchDialog`) and **Edit batch** (Gantt `BatchDialog`, and `BatchFormDialog`) get a
  **Recipe** picker: the brand's recipes in use, each with its published versions, newest first, drafts not
  offered. Default: the brand's recipe in use (the first by position when there are several), newest version.
- **Turns:** default round(batch volume ÷ the version's target yield), kept between 1 and 3; the brewer can
  change it. The dialog shows "2 turns × 7 bbl = 14 bbl" beside the batch volume. Save is never refused.
- **Turns by day** (Matt, L4): every turn is on the brew day, except for a batch brewed **over two days**
  ("1 of 2" / "2 of 2"). Then the turns are split, **larger half first** by default (2 = 1 + 1, 3 = 2 + 1), and
  the dialog shows **Day 1: _ turns · Day 2: _ turns**, which the brewer can change (each day 0 to all turns,
  adding up to Turns). A changed split is kept (`day_one_turns`); a blank one follows the default, also when
  Turns changes. Unticking "over two days" puts every turn on day 1. With 1 turn the choice is which day.
- **Volume mismatch flag** (Matt, L2): when the batch volume **doesn't equal** turns × the version's target
  yield (to the 2 places both are stored in), the batch gets a `volume_mismatch` flag on the Gantt and in the
  Flags list for the brewer: "#41 Enos Pils: batch is 15 bbl, 2 turns × 7 bbl = 14 bbl". The dialog shows the
  same sentence before saving. Fix buttons: **Change turns** and **Set volume to 14 bbl**. It signs off like
  other flags (the signature is the volume, turns and yield, so a change reopens it). Pencilled batches get
  it muted, as D49 mutes their other flags. Need is still worked from turns × yield.
- **Changing the brand** clears the recipe and offers the new brand's default.
- **No recipe** is allowed (a brand without one yet). The batch shows "No recipe: planned need not counted"
  on its bar tooltip and in its dialog. It is not a shortage flag.
- A **brewed** batch's recipe can't be changed here (D66 owns the batch's own copy).

### 4.3 Publishing a new version (decision 2)
When a draft is published and any **unbrewed** batch uses an earlier version of **the same recipe**, Publish
opens **Move batches to x.y?**: one row per batch (label, brand, brew day, version now). Planned batches
are ticked, pencilled batches unticked; **Move** moves the ticked ones, **Not now** moves none. The batch
History records each move. Publishing with no such batches asks nothing.

## 5. Planned need

### 5.1 What counts
- Every **planned, unbrewed** batch with a recipe (decision 3). Pencilled batches never count; they show
  their own need on their dialog only, labelled "not counted".
- A brewed batch's lines that aren't used yet still count until they are used (dry hops, fermenter
  additions): see L5.
- Every recipe line except **yeast** (and water and salts: salts count, see L6).

### 5.2 Amount and day
- **Amount:** the line's per-turn amount × turns (× the part's share for a split part), in the product's
  unit. An auto amount (Whirlfloc, Clarity Ferm, zinc, Amylo) uses its calculated amount.
- **Day** (decision 6): mash, boil, **First Wort**, whirlpool, hop stand, kettle, flame out → the brew day of
  that turn (§4.2 turns by day); dry hop and fermenter lines → the batch's first brew day + the line's day.
- **What it draws from:**
  - **Hops:** the hop variety + form's **use list** (D63), lot by lot, spilling into the next lot; the line's
    **lot preference** (D68 A6) goes first when it has stock. Pounds are fixed; alpha doesn't change need.
  - **Grain and everything else:** the **product**, oldest received lot first; the line's lot preference
    first when it has stock.
  - **Stock** = usable on hand in **all locations**, not expired (§8), minus the needs that come earlier.
    On order doesn't cover a shortage (it shows beside it).
- **Order:** by use day, then brew day, then the batch's P-number. Two batches on one day: the lower
  P-number first.

### 5.3 Where it shows
- **The batch** (Gantt batch dialog → **Need** tab): each line's need, day, the lots it would draw from (in
  use order), and **Short** with the amount when it can't be covered.
- **The product page** and **Use order page**: "Planned need: 42 lb over 3 batches" with the batch list.
- **To order** (§7).
- The brewhouse device sees all of it read-only.

## 6. Shortages and fix buttons

### 6.1 The flag
- `ingredient_short`: one flag per **batch and product** (hops: per variety + form), on the Gantt and in
  the Flags list, like D47–D56's flags. Text: "#41 Enos Pils: Galaxy T90 short 0.75 lb on Mar 3 (2 packs
  on order)". Signed-off flags behave as D47's (a change in the shortage reopens it; the signature is the
  product, the short amount and the day).
- No flag for a grain with no lots that uses standard specs **when it has stock**: a grain with no stock is
  short like anything else (the D63 note covered specs, not quantity).

### 6.2 Fix buttons (decision 7)
1. **Add to an order:** opens the supplier's **open** purchase order for the product's offer (D61's picked
   offer, else the latest order's, else the first active), or a new one if none is open, with a line for
   the shortage in whole packs (§7 rounding). Saving it doesn't clear the flag (only receiving does); the
   flag then says "on order". Any Brewery member; not the device.
2. **Use a substitute** (grain only): lists the product's substitutes with their stock; choosing one
   records a **batch substitution** (this batch, this line, the substitute product, the same pounds unless
   changed). Need moves to the substitute; the batch dialog shows "Pilsner → Pilsner-Barke (substitute)".
   Undo removes it. D66 copies it into the batch's own recipe.
3. **Pick another recipe or version:** opens the batch's Recipe picker (§4.2).
4. **Move the batch:** opens the batch's move (D47's drag rules and the move-all / move-only question) with
   the date the stock first covers it, if on hand plus later releases ever do; otherwise just the move.

### 6.3 Grain substitutes (decision 8)
- **Substitutes** section on a grain product page: an ordered list of other grain products. Owners and
  Brewery managers add, remove and reorder; anyone in Brewery sees it. A substitute is one-way (A lists B
  doesn't make B list A).

## 7. To order (decision 9)

- **To order** (packs) = ceiling((planned need + minimum on hand − on hand − on order) ÷ pack size), never
  below 0. A product with **no minimum** now gets a To order too when planned need is more than on hand +
  on order.
- **Below minimum** stays as it is (on hand < minimum).
- New column **Planned need** (in the product's unit, and packs) on Inventory and Orders → To order. It opens
  the batch list (batch, brew day, use day, amount).
- **Hops** are listed per product as today; a variety + form's need is split across its products by the use
  list (L9).
- Totals and Copy (TSV) include the new column.

## 8. Locations (decisions 10–12)

### 8.1 Data
- `stock_locations` (name, position, active). Seeded **Warehouse**, **On-site**.
- Each **movement** gets a `location_id`. A lot's on hand per location = the sum of its movements there; its
  total is unchanged.
- New movement kind **moved**: one Move writes a pair (out of one location, into the other) with the same
  date and note.
- **Migration:** every existing movement gets a location by the lot's category: **grain and hops →
  Warehouse; everything else → On-site** (decision 11).

### 8.2 Screens
- **Lot page:** on hand per location, and **Move** (from, to, amount, date, note). Moving more than is there
  is refused with a sentence.
- **Receiving** (D61): each allocation asks the location; default Warehouse for grain and hops, On-site for
  everything else (L11).
- **Counts:** by location ("Counted, no change" per location); a count only changes that location.
- **Record movement** (used / traded / loaned): picks the location; the default is where the one draw
  order starts (lead decisions 1 item 7, 2026-12-10: stock ready to use first, then the oldest lot, then the
  smallest share; it replaced "the most on hand").
- **Lists:** product and Use order pages show on hand per location; Inventory totals by location and in all.
- **Locations list** in Ingredient settings: owners and Brewery managers add, rename, reorder, deactivate.
  A location with stock can't be deactivated (the sentence names the lots). At least one stays active.

### 8.3 Ready to use: settings and warning (decision 12)
- **Brewery settings → "Ready to use"**: one row per ingredient type that counts as need (Grains, Hops,
  Sugars and Extracts, Fruits, Spices & Flavorings, Water Salts, Process Aids), one tick box per active
  location (**available for use**), and a **lead time** in days (0–14). Owners and Brewery managers edit;
  anyone in Brewery sees it.
- **Seeds:** On-site ticked for every type; Warehouse ticked for **Grains** only; lead time **1** for every
  type. A **new location** starts unticked for every type (L12).
- **Stock in any location still counts as on hand** for planned need, shortages and To order (§5, §7). The
  setting decides only the warning.
- `not_ready_to_use`: one per **batch, ingredient type and use day** (brew day; each dry hop or fermenter
  day). It shows from **use day − that type's lead time** through the use day, while any stock that day's
  lines would draw (§5.2) is in a location not available for that type.
- Text: "#41 Enos Pils: dry hop day Mar 10 — 4 lb Citra T90 in the Warehouse, not ready to use (lot
  2025-14)". Its fix button is **Move** (opens the lot's Move to the first available location, the amount
  filled in).
- Not for pencilled batches. Signs off like other flags.

## 9. Recipe additions

### 9.1 First Wort (decision 13)
- New Use **First Wort** (`first_wort`) in **Hops, brew day**: listed first on the Brew Log, "First Wort
  (in the kettle during lauter)", before the boil additions.
- **IBU** in all three equations (L1): the hop is treated as a **boil addition for the full boil time**
  (Tinseth: t = boil minutes; modified Tinseth: the boil integral for the whole boil plus the after-flame-out
  part as for a boil hop; RC 2026: t = boil minutes), then × the **First Wort factor**. The pellet / Cryo
  factor applies as for any pellet hop.
- **Brewery setting "First Wort factor"**: default **1.10**, limits 1.00–1.50, 2 places; owners and Brewery
  managers edit; anyone in Brewery sees it. On the Brewery settings page beside the pellet factor.
- **Bittering:** a First Wort line can be the bittering hop; the suggestion solves for its pounds through
  the factor. The rule "Only a Boil hop can be the bittering hop" becomes "Only a Boil or First Wort hop…".
- **Check (Enos Pils, local, 2026-12-09):** today 33.64 modified Tinseth. With 2 lb Hersbrucker T90 at
  3.5 % alpha as First Wort: full boil 6.58 IBU (total 40.21); × 1.1 **7.24 (40.87)**; full boil + 30 min
  6.60 (40.24). ExUnit pins the × 1.1 figure with a made-up recipe of the same shape.
- **Hersbrucker** isn't in the hop catalog; Matt adds it before using it (not a D67 seed).

### 9.2 Version names (decision 15)
- A version keeps its **name** when published; the version picker and Brew Log show "1.2 · Citra short".
  Names are unique per recipe across drafts and published versions. **Rename** is allowed on any version,
  at any time, by any Brewery member; a retired recipe's versions can't be renamed (as recipe names, D68 gap 25).

### 9.3 Deleting a version (decision 14)
- **Delete version** on a published version that **no batch uses** (planned, pencilled or brewed; old brew
  turns count too). A used version shows "Used by #41, #44 — change their recipe to delete it".
- A recipe's **only** version can't be deleted ("Retire the recipe instead", as D68).
- Drafts based on it keep their base's base (D68 gap 10).
- **Deleted completely** (Matt, L14 option b): the version and its lines are removed. Numbers come from the
  highest **existing** published version, as D68 does, so deleting the latest version frees its number
  (delete 1.2 → the next minor publish is 1.2 again); deleting an older one leaves a gap (1.1, 1.3). The
  recipe keeps a one-line note: "1.2 deleted by Jake Brewer, Dec 9, 2026" (`recipe_notes`, shown under the
  version list).
- **Variants are recipes** (Matt, 2026-12-09): a variant such as "RootShoot" is its own recipe under the
  brand with its own numbers ("RootShoot 3.0"). No change to numbering.

## 10. Screens (summary)
- Gantt: Plan batch and batch dialogs (Recipe, Turns, Need tab); new flags with fix buttons; the
  Publish → Move batches dialog in the recipe editor.
- Recipe editor: First Wort in the Use pull-down; version name on published versions; Rename; Delete
  version.
- Ingredients: Planned need on product, Use order and To order; locations on lots, receiving, counts,
  movements; Move; Substitutes on grain products; Locations list.
- Brewery settings: First Wort factor; Ready to use (locations available and lead time per ingredient type).
- At 360 px every new control is reachable without sideways page scroll; phone Back closes the new
  dialogs (`useBackCloses`).

## 11. Permissions

| Action | Brewery member | Brewery manager | Owner | Others | Brewhouse device | Other devices |
|---|---|---|---|---|---|---|
| See a batch's recipe, Need, shortage and not-ready-to-use flags | ✓ | ✓ | ✓ | – | ✓ | – |
| Set a batch's recipe / turns; move batches on publish | ✓ | ✓ | ✓ | – | ✓ with a staff code (L13) | – |
| Use a substitute on a batch | ✓ | ✓ | ✓ | – | ✓ with a staff code | – |
| Add to an order (fix button) | ✓ | ✓ | ✓ | – | – | – |
| Edit a product's substitutes | – | ✓ | ✓ | – | view | – |
| Move stock between locations; counts and movements by location | ✓ | ✓ | ✓ | – | view | – |
| See the Locations list | view | ✓ | ✓ | – | view | – |
| Change the Locations list | – | ✓ | ✓ | – | – | – |
| Rename a version, delete an unused version | ✓ | ✓ | ✓ | – | – | – |
| First Wort factor, Ready to use settings | – | ✓ | ✓ | – | view | – |

## 12. Not in D67
- The batch's **own copy** of the recipe, changing lines per turn, lot choice and **drawdown** on brew day,
  "Source needed", "Add yeast" to a brink by hand (D66).
- Dry hop and fermenter addition entry and their drawdown (D69).
- Any inventory movement from planning: stock leaves only at check-off in D66/D69 (decision 4).
- Holding lots for a batch (decision 4), a time window on need (decision 3), expected delivery dates on
  orders.
- The other Bryntum ideas in 4670 (planned vs actual, tank capacity row, date bands, print, live updates).

## 13. Data and release
- **Migrations:** `batches.recipe_version_id`, `batches.turns`; `batch_substitutions`;
  `product_substitutes`; `stock_locations` (seeded) and `inventory_movements.location_id` (filled by
  category, decision 11), the `moved` kind; recipe line Use `first_wort`; version name kept on publish and a
  `recipe_notes` (the deleted-version line); the Brewery settings (First Wort factor, Ready to use).
- **DEV:** after deploy, delete the Galactic test recipe, then run the import of the 19 workbook recipes
  (`RockcutApi.Release.import_recipes/2`, the local file; check first that DEV has the templates the brands
  name: Filtered Lager, Un-filtered Lager, Standard Ale, Hazy IPA). The recipes stay out of git.
- **Prod (with D66 and D68):** the release plan for that train covers the import and a one-time step that
  gives each unbrewed planned batch its brand's recipe in use (L15). Rollback = the pre-release snapshot,
  then the previous images.
- **Tests:** ExUnit for need order, spill, substitutes, location sums, the migration's location rule, To
  order with and without a minimum, First Wort IBU in all three equations, version delete/rename; Playwright
  per scenario group (§15); `[TEST-TEMP]` names and cleanup; new specs registered in `tests/impact.ts`.

## 14. Building it: stages
0. **Stop 0** (§3): 6285, the DEV schedule fetch, the reseed timeout, `impact.ts`.
1. **Recipe additions** (§9): First Wort and its IBU, version names, rename, delete; the two settings.
2. **Recipe on the batch** (§4): data, dialogs, Publish → Move batches.
3. **Locations** (§8.1–8.2): data, migration, lots, receiving, counts, movements, Move, Locations list.
4. **Planned need** (§5) and **To order** (§7).
5. **Flags and fix buttons** (§6, §8.3, the §4.2 volume mismatch flag), **substitutes** (§6.3).
6. COVERAGE, then the gate: local gate → local QA (360 px, slow network, two people on one batch) → DEV
   (import first) Playwright + DEV QA. QA briefs reach every new screen by tapping through the app; every
   destructive step by exact id on its own `[TEST-TEMP]` rows.

## 15. Persona scenarios

**Recipe on the batch**
- As `brewer1` on the Gantt: **Plan batch** for `[SEED]` brand A at 14 bbl: Recipe defaults to its recipe in
  use, Turns 2; save; the batch dialog shows "Recipe A 1.0 · 2 turns". Reload: same.
- Change Turns to 3: the dialog says "batch is 14 bbl, 3 turns × 7 bbl = 21 bbl"; save is allowed and the
  batch gets the **volume mismatch** flag. **Set volume to 21 bbl** from the flag: the flag clears. Plan a
  15 bbl batch: Turns 2, the flag shows; sign it off; change the volume to 16: it reopens.
- Change the brand: the recipe clears and the new brand's default is offered.
- A brand with no recipe: save works; the bar tooltip says "No recipe: planned need not counted".
- As `breweryMgr`, Edit batch on a **planned batch with no batch number** and on a **split part**: both save
  (6285).
- Split a 14 bbl batch 7 / 7: each part's Need is half the parent's.
- Plan a 21 bbl batch **over two days**: Turns 3, "Day 1: 2 turns · Day 2: 1 turn"; Need shows two thirds of
  the brew-day lines on day 1 and a third on day 2. Change it to 1 + 2: Need follows; reload: kept. Untick
  "over two days": all 3 turns on day 1.

**Publish → Move batches**
- As `brewer1`: recipe A has planned batches #1, #2 and pencilled X1 on 1.0. Publish a draft as 1.1: the
  dialog lists #1, #2 ticked and X1 unticked; untick #2, Move: #1 on 1.1, #2 and X1 on 1.0; History says so.
- Publish recipe B (no batches): no question.

**Planned need**
- As `brewer1`: two planned batches use the same hop; stock covers the first only: the earlier brew day
  has no flag, the later one is **short** by the difference, and the lot names follow the use list.
- A dry hop on day 7 of an earlier batch and the boil hop of a batch brewed on day 3: the day 3 boil hop
  gets the stock first.
- A pencilled batch with a big need: no flag anywhere and no change in To order; its dialog shows its need
  "not counted".
- Change Turns 2 → 1: the shortage clears.

**Shortages and fix buttons**
- **Add to an order:** opens the supplier's open order with a line in whole packs; the flag now says
  "on order"; receive it: the flag clears.
- **Use a substitute** (grain): as `breweryMgr`, list Pilsner-Barke as Pilsner's substitute; as `brewer1`,
  choose it on the short batch: the flag clears, Need shows the substitute; Undo puts it back.
- **Pick another recipe or version** and **Move the batch** from the flag: each opens its dialog; moving
  later than a receipt clears the flag.

**To order**
- A product with minimum 4 packs, 3 on hand, 0 on order and 2 packs of planned need: To order 3. The
  Planned need cell opens the two batches.
- A product with no minimum and planned need above stock: To order shows; with need below stock: blank.

**Locations**
- After migration (local DB copy): a grain lot is all in the Warehouse, a process aid On-site.
- As `brewer1` on a hop lot: Move 4 lb Warehouse → On-site: both locations update; totals unchanged; a move
  of more than is there is refused with a sentence.
- Receive an order of hops: the location defaults to Warehouse; change it to On-site for one allocation.
- Count On-site only: the Warehouse quantity is unchanged.
- As `breweryMgr`: add "Cold room", rename it, try to deactivate a location with stock: refused with the lots
  named.

**Ready to use**
- A planned batch brewing tomorrow with its boil hops and its grain in the Warehouse: a **not ready to
  use** flag for the hops on brew day only (grain is available from the Warehouse); its dry hop day (day 7)
  has no flag yet. Move the hops On-site: the flag clears. Set the Hops lead time to 8 (as `breweryMgr`):
  the dry hop day's flag shows too.
- As `breweryMgr`: untick Warehouse for Grains: the grain now gets its own flag for brew day. Add a
  location "Cold room": it starts unticked everywhere; tick it for Hops; move the hops there: no flag.
- Receive a sugar into the Warehouse: a batch using it within the lead time gets the flag.

**Recipe additions**
- As `brewer1`: add 2 lb of a pellet hop as **First Wort**: its IBU equals the same hop at full boil × 1.1;
  mark it bittering: allowed; the suggestion appears. As `breweryMgr`, set the factor to 1.0: the IBU drops
  to the full-boil value.
- Publish a draft named "Citra short": the version shows "1.1 · Citra short"; rename it after a batch uses
  it: allowed.
- Delete 1.1 (the latest) with no batches: gone, and the recipe says "1.1 deleted by …"; the next minor
  publish is 1.1 again. Publish 1.2 and 1.3, delete 1.2: the list shows 1.1, 1.3. Try to delete 1.0 used by
  #1: refused naming #1.

**Refusals**
- The brewhouse device: sees Need and flags; sets a batch recipe with a staff code; no Add to order, no
  substitutes list editing, no Move, no settings edits (API 403 with a sentence).
- `bartender1`, `office1`, a Taproom device: none of the new screens; API 403.
- `brewer1`: Locations list and the two settings are view-only; API 403 on writes.

## 16. Watch-outs for the plan
- **Schedule read cost:** need and the two new flags are computed in the schedule read; Stop 0's
  measurement sets the budget, and the plan says how need is cached or batched (one pass over lines and
  lots, not per batch).
- **Movements with a location** touch every inventory screen from D60–D65; the plan lists them and the
  existing tests that change.
- **Hops per product vs per variety + form:** need is planned per variety + form but To order lists
  products (L9).

## 17. Lead's assumptions (reviewed by Matt, 2026-12-09)

- **L1** First Wort uses the same full-boil rule and factor in **all three** IBU equations (D68's RC 2026 is
  boil-only today).
- **L2** Turns default rounds to the nearest whole turn (14 bbl ÷ 7 = 2; 10 bbl ÷ 7 = 1). **Answered (Matt,
  2026-12-09):** when the batch volume doesn't equal the turns' total yield, **flag it for the brewer** (§4.2
  volume mismatch flag).
- **L3** A split part's share is by volume, and the parent's recipe and turns apply to the whole tree.
- **L4** **Answered (Matt, 2026-12-09):** several turns can share one brew day (the usual case). For a
  two-day brew, turns are split across the two days by default, the larger half first, and the brewer can
  choose the split (§4.2 turns by day).
- **L5** A line stops counting as need only when its use is **checked off** (D66 brew day, D69 fermentation;
  decision 4), and on hand drops by what was recorded then. **Interim, until D69 ships** (D66, D67 and D68 go
  to prod first): dry hop and fermenter lines can't be checked off yet, so they stop counting once their day
  has passed or the batch is packaged, and nothing is taken off inventory for them (the brewer records it by
  hand with Record movement, as today). D66 replaces the brew-day half of this rule; D69 the rest.
  **Confirmed (Matt, 2026-12-09).**
- **L6** Water salts count as need (they're ingredients with stock); water itself doesn't.
- **L7** On order doesn't clear a shortage (orders have no expected date); the flag says how much is on
  order.
- **L8** Add to an order uses the supplier's single open order, or a new order when there is none or more
  than one.
- **L9** For hops, To order splits a variety + form's need across its products in use-list order (the lots
  it would draw); shortfall beyond the list goes to the product of the line's lot preference, else the
  product with the most recent order.
- **L10** The substitute keeps the same pounds unless the brewer changes it (no extract adjustment; D66
  shows the new OG on brew day).
- **L11** Receiving defaults follow the migration rule (grain and hops → Warehouse, the rest → On-site).
- **L12** **Answered (Matt, 2026-12-09):** which locations are available for use, and the lead time, are
  Brewery settings per ingredient type (§8.3); seeded On-site for all, Warehouse for grain only. Lead's
  addition: a new location starts unavailable for every type until ticked.
- **L13** The brewhouse device may set a batch's recipe and use a substitute with a staff code (it already
  works the schedule, D50).
- **L14** **Answered (Matt, 2026-12-09), option (b):** a deleted version is removed completely; its number
  is reused when it was the latest (numbers come from the highest existing version), with a one-line note
  on the recipe. Variants are separate recipes under the brand (option a for numbering).
- **L15** At the prod release, each unbrewed planned batch gets its brand's recipe in use (the first by
  position), turns by §4.2; batches of brands with no recipe get none.
- **L16** The Need tab and flags round to the product's display places (lb 2 dp, oz 1 dp, each whole).
