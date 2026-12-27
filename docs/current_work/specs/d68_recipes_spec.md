# D68: Recipes — Spec

**Status:** APPROVED (Matt, 2026-11-25). Scoping was done in chat, 2026-11-24 to 2026-11-25 ("start the
spec", 2026-11-25). Decisions are in §2. §14 records A1–A6, answered 2026-11-25.
**Series:** D63 foundations (on prod, `v2026.11.25`) → **D68 recipes** → D67 planned need →
D66 brew day → D69 fermentation. Next new ID: **D70**.
**Branch:** `d68-recipes`, cut from `develop` @ `78756c0`.
**Concept:** 13_recipes (new).
**Mockup:** `docs/current_work/reference/recipe_editor_mockup.html` (local only, git-excluded),
published privately for Matt. The editor and the Brew Log in this spec follow it. It shows Galactic
Portal from the workbook.

## 1. Why

Rockcut's recipes live in `Recipes Current.xlsx`, one sheet per beer, with a Brew Log tab that is
printed for each turn. D68 moves them into the app:
- a **recipe editor** that works like the spreadsheet: lines you type into, live numbers, no dialogs;
- **versions**: drafts, published minor and major versions, the history kept;
- the brewery's **calculations** in one place: volumes, gravity, three IBU equations, color, FG and ABV,
  water, yeast;
- a printed **Brew Log**, one Letter page per turn;
- the **19 current recipes** loaded.

It names catalog products and hop varieties from D60–D65 and reads D63's use order and brewery
settings. It changes no batch screen: choosing a recipe on a batch is D67/D66.

It keeps the Len Silverston UDM concepts: a recipe is a **Product** definition (a bill of materials,
"Product Component") for a brand; its lines name **Products** (grain, sugars, process aids, spices,
yeast) or a hop **variety + form**, never a lot. Lots are only *expected*, from inventory.

## 2. Decisions (Matt)

**Recipes and versions**
1. A recipe is written for a **target yield** (usually 7 bbl, 3–8). A batch is 1–3 identical turns.
2. Most brands have one recipe in use, but a brand can have more (shortages, test batches).
3. Any change makes at least a **minor version**; the brewer chooses **major** when publishing.
4. Edits **save to the draft automatically**. **Publish** (minor or major) is the only button.
   A recipe can have **several drafts** at once, each with a name (Matt, 2026-11-25).
   Any Brewery member edits and publishes.
5. Each brand has a **default process template**: Filtered Lager = Altruism, Enos Pils; Un-filtered
   Lager = Helles, Dunkel, Festbier, CCY, Canyon Crusher; Hazy IPA = Galactic Portal; Standard Ale =
   every other brand. Matt adjusts these in the app later. (Choosing or changing a template on a batch
   is D67/D66.)

**Editor (mockup)**
6. A full page, **no dialogs** over other screens; it looks like the workbook.
7. Every section always has **one empty line**; when it's used, a new empty line appears below it.
8. An **ingredient pull-down** (type to filter); editable cells for amounts and times.
9. Amounts take **math** (`55 x 1.5`) and **units** (`8 oz`), and keep the typed text.
10. **Tab** goes to the next editable cell. **Enter** leaves the cell, keeping what's typed. **Esc**
    leaves it, putting back the value from before.
11. Lines are reordered by **drag and drop** (a handle) **and** ▲/▼ arrows (Alt+↑/↓ too), in every
    section.
12. **Key stats** sit in separate columns beside each line: grain = Maltster, Extract %, °L,
    °Lintner; hops = Lot, Alpha %; sugars and fruit = Manufacturer, **Sugar content** (91.3 % extract,
    or 11 °Bx for fruit); yeast = fermentation temperature.
13. Sections: a top bar of **Volumes | Process values | Mash** (three tables, one bar); then Grist,
    Sugar and fruit, **Hops, brew day** (Use: Boil, Whirlpool, Hop stand), **Hops, dry hop**, Process
    aids, Spices, Yeast, Water.
14. **Chevrons** fold the top bar (as one) and each section. Expanded, the top bar's headers are the
    three tables' own; folded, it reads "Volumes, process values, and mash" and a one-line summary
    (yield, hot volume, efficiency, boil, mash rests). Each folded section keeps a short summary.
15. The summary bar has **two lines**: **Brand** (its targets) and **This recipe** (calculated). A
    recipe value outside the brand target is **gold**: IBU ±2 (the brewery's IBU tolerance), ABV ±0.3,
    SRM ±1.
16. An **IBU pull-down** in the summary bar shows any of the three equations, for viewing only. The
    **bittering suggestion, the target comparison and the Brew Log always use the Brewery settings
    default**.
17. The bittering suggestion sits in a row **under the bittering hop**, gold when off target, with a
    "Use x lb" button.
18. Number display: volumes always **2 decimals**; mash efficiency **1 decimal**; pounds and salt
    ounces **at least 1 decimal, more when typed** (330.0, 0.25); quantities **aligned on the decimal
    point**. Text in the app and the Brew Log uses the **Oxford comma**.

**Volumes and gravity**
19. Volumes are worked **backward from the target yield**: wort to fermenter, kettle loss, **cooling
    shrinkage** (calculated, shown), end of boil (hot), preboil (hot). The cold knockout volume is used
    but **never shown**.
20. Changing the yield **keeps ingredient amounts** and recalculates. A bar **offers** to scale the
    ingredients instead.
21. **OG** is the wort at **knockout**: grain plus every kettle, flame-out and whirlpool sugar, no
    fermenter sugar. **Effective OG (eOG)** counts later fermenter additions as if they'd gone in the
    kettle; FG, attenuation and ABV use it. eOG can be lower than OG (fruit weaker than the wort).
22. Fermenter fruit **does not change the yield**. Total extract (lb) is not shown.
23. Sugar and fruit go in at **Kettle, Flame out, Whirlpool or Fermenter**. Brite additions are D69.
24. Evaporation is a Brewery setting, **shown but not editable** on a recipe.

**Mash**
25. Mash steps: **Infusion rest, Mash Step, Vorlauf, Lauter**, in any order the brewer sets.
26. Defaults (Brewery settings): rest **45 min**, vorlauf **15**, lauter **90**; Mash Step none.

**Hops**
27. A hop line names a **variety and form**, never a crop year, maker or lot. Its alpha is the **first
    lot in use order** with stock (D63); if that lot is short, it spills into the next with a weighted
    alpha, and says "short" if none is left. A recipe may set a **lot preference** for a line (§4.7).
28. The pellet factor (1.1) applies to pellets **and cryo**; whole cone gets none.
29. **Three IBU equations**, always calculated: **RC 2026** (the workbook's), **Tinseth**, and
    **Modified Tinseth** (Malowicki's temperature factor on the boil, plus whirlpool and hop stand
    time). Modified Tinseth is the Brewery settings default.
30. One brew-day hop can be marked **bittering**; the suggestion changes only its weight.
31. A whirlpool and a hop stand in one recipe: whirlpool hops go in **at flame out**, the wort cools to
    the hop stand temperature, the hop stand hops go in, then whirl and rest.

**Brand**
32. A brand has a **target IBU**, attenuation **low / typical / high** (typical ±3), and optional
    target ABV and SRM. Target ABV and SRM are **not seeded**.
33. **Knockout temperature:** defaults **Ale 68 °F, Lager 53 °F**, held by the brand's **Ale / Lager**
    category (§4.5, §14 A1); a brand can override it; a recipe can override the brand.

**Brew Log (printed sheet)**
34. One **US Letter portrait** page per turn, **always one page**: rows and text shrink to fit; text
    never wraps.
35. Layout **B** of the mockup: left 57 % = header, salts with water ions beside them, grist, kettle /
    fermenter additions, hops, notes; right 43 % = **kettle fill readings** (from bbl 3 to the preboil
    volume: G-grav, G-pH, K-grav, K-pH, the four columns equal; D72 Stop 6e: gravity first) and the
    **brew steps**.
36. A brew step is a **time row** (bold, at the left: when it happened) or a **reading row** (indented:
    a value), with the **target** at the right. Two readings can share a row in a split box
    (gravity / pH). No column headers.
37. Any version, including a draft, can be printed. Lots shown are the **expected** ones (hops by use
    order, grain oldest received). The editor's button is **Show Brew Log**.

## 3. Stop 0: carry-ins

Before any recipe work. From the D63 closeout and Matt.

| Item | Fix |
|---|---|
| **Use order link (Matt, must be first)** | Nothing in the app links to a hop's page (`/ingredients/:id`, Use order) when the hop has products. Add a **Use order** button on hop product pages, and make the **ingredient name a link** to its page on every product page (all categories). Tests reach it by tapping through from the Hops list, never by URL |
| **Brewhouse device sees ingredients** (Matt, 2026-11-25) | The brewhouse device (home Brewery) can **see** the Ingredient Library, product pages, lots and a hop's Use order, but **not edit** anything there: no Add, Edit, Delete, Record movement, Count, Receive, reorder or settings, and every ingredient write is 403. Today it gets 403 on every ingredient route. Other devices stay refused |
| Long-press drag | Matt checks the Use order long-press drag on a phone (not done in D63) |
| **db_connection** | 2.10.2 → 2.10.3 or later (EEF-CVE-2026-133555, HIGH). `mix.lock` only; full ExUnit |
| **T9** | `recipe_sort_order` flake: the category select still says "Grains" when the list opens. (The old recipe pages go away in Stage 2; the fix moves to the new editor's tests if so) |
| Formulas raw error | `POST /api/formulas/execute` for a deleted recipe returns a raw Ecto error in a 200 body: return 404 with a sentence |
| OfferDialog | Edit offer allows Save before its Pack list has loaded (`listsLoading` waits for parties, not categories) |
| Wording | A deleted product's page says "Maltster product not found": say "Product not found" |
| Tests | `d63-stop-2` afterAll cleanup limit; P26's wait |

## 4. Data

Prod has **no** recipes, recipe lines, mash or process steps, water profiles, brew turns or batch log
entries (checked 2026-11-24). The recipe tables are **rebuilt**; nothing is migrated.

### 4.1 Recipes and versions
- `recipes`: brand, **name** (the first: the brand's name, "Galactic Portal"; a copy of a version: that
  name plus the version, "Galactic Portal 3.2"; any name can be typed instead, §14 A5),
  status **in use / retired**, position within the brand. Unique name within a brand.
- `recipe_versions`: recipe, **major, minor**, status **draft / published**, published at and by,
  `lock_version`, and the recipe's own values (§4.2). Unique (recipe, major, minor).
- A recipe can have **several drafts at once** (Matt, 2026-11-25). A draft has a **name** the brewer
  gives it ("Citra short", "Try 152 °F"; default "Draft 1", "Draft 2", …, unique within the recipe)
  and the version it was **based on**. The default name can be typed over when the draft is made,
  and any draft can be **renamed** later. A draft has **no number** until it's published.
- **New draft** copies any version (published or another draft). **Publish** asks minor or major and
  takes the next number **at that moment** (the highest published x.y → x.(y+1) or (x+1).0). A
  published version never changes. **Discard draft** deletes it.
- Publishing one draft leaves the others as drafts. A draft whose base is no longer the latest
  published version says so ("Based on 1.1; 1.2 has been published since"). Nothing merges
  automatically.
- A new recipe starts with one draft; its first publish is 1.0.
- `brew_turns.recipe_id` becomes `recipe_version_id` (prod has no rows). D66 uses it.

### 4.2 A version's own values
Target yield, fermenter loss, water to fermenter, kettle loss, mash efficiency (1 decimal), boil
minutes, fermentation temperature, knockout temperature override, whirlpool / hop stand minute
overrides, notes. Evaporation, boil temperature, pellet factor, hop stand temperature and source water
come from Brewery settings and aren't stored on the version.

### 4.3 Lines
`recipe_lines` (version, **section**, position, …). One table, with a section key:

| Section | Names | Amount | Use / when | Other |
|---|---|---|---|---|
| grist | a grain **product** | lb | Mash | lot preference (optional) |
| sugar | a sugar or fruit **product** | lb | Kettle, Flame out, Whirlpool, Fermenter | minutes or day |
| hop_brew_day | hop **ingredient + form** | lb | Boil, Whirlpool, Hop stand | minutes, **bittering** flag, lot preference |
| hop_dry | hop **ingredient + form** | lb | day | "when, in words" note, lot preference |
| process_aid | a process-aid **product** | its unit (g, mL, tablets, …) | Mash, Kettle, Whirlpool, Fermenter | minutes or day, note, **auto** flag (§5.10) |
| spice | a spice **product** | oz (g, lb converted) | Mash, Kettle, Flame out, Whirlpool, Fermenter | minutes or day, note |
| yeast | a yeast **product** | — | pitch | pitch rate (M cells/mL/°P) |

- `amount` (decimal, in the line's unit) and `amount_text` (as typed: "55 x 1.5", "8 oz").
- Units: lb, oz, g, kg; mL, L; each/tablets as the product's unit. A typed unit is converted to the
  line's unit (DR-4).
- Bittering: at most one line, and only a Boil line.

### 4.4 Steps (the brew-day routing) and salts
- `recipe_steps` (version, position, type, temperature °F, minutes, note). Types: **infusion_rest,
  mash_step, vorlauf, lauter** (entered in the Mash table) and **boil, whirlpool, hop_stand**
  (kept by the app from the version's boil minutes, whirlpool and hop stand minutes and temperatures,
  and its hop uses; not typed as rows).
- Together they are the beer's **brew-day routing** (§4.7): the standard steps, durations and
  temperatures for making one turn. The Brew Log prints them; D66 creates a brew turn's actual steps
  from them.
- `recipe_salts` (version, **water-salt ingredient** from D65, mash oz, lauter oz, kettle oz). The
  editor lists every water-salt ingredient as a row.

### 4.5 Brand
- New fields: attenuation **low / typical / high** % (may exceed 100), knockout temperature override,
  whirlpool / hop stand minute overrides, **default process template**.
- **Ale / Lager is a product category** (§4.7): `brand_categories` (Ale, Lager), each holding its
  knockout default (68 / 53 °F, moved from Brewery settings to the category). Every brand is in
  exactly one; styles (IPA, Sour, …) can be added later as more categories without new columns.
- `target_ibu`, `target_abv`, `target_srm` stay.

### 4.6 Brewery settings (additions to D63's)
| Setting | Starts at | Limits |
|---|---|---|
| IBU equation (hold and print: **one** default) | **Modified Tinseth** | the three |
| Mash rest / vorlauf / lauter minutes | 45 / 15 / 90 | 0–600 |
| Yeast slurry cell count (billion cells/mL) | 1.0 | 0.1–10 |
| **Yeast slurry density** (lb/gal, weight per volume) | **8.8** | 8.0–10.0 |
D63's two equation settings become one ("IBU equation"), set to Modified Tinseth.

### 4.7 Data model (Silverston UDM)
D68 keeps the Universal Data Model patterns the ingredient series uses (D60–D65). In the spec's terms:

| UDM concept | In D68 |
|---|---|
| **Product** (finished good) | the brand: the beer |
| **Product Component** (bill of materials) | a recipe version's lines, against a base quantity (the target yield) |
| **Engineering Change** (BOM revision) | a **version**: a draft is a proposed change; **publish** approves it and gives it a number. The spec copies the whole bill into each version instead of dating each component row (from / thru); the history it keeps is the same, and drafts and printing stay simple |
| **Product** (specific) | grain, sugar, fruit, process aid, spice and yeast products, by maker (D60–D65) |
| **Generic product** with variants (**Product Association**, substitute) | a hop **ingredient + form** ("Citra, T90 Pellet"); each maker's product is a variant. D63's use list orders the variants' lots. D67 adds **substitute products** for grain shortages the same way |
| **Product Category** (classification) | **Ale / Lager** (§4.5), with the knockout default; room for styles |
| **Product Feature** (quality targets) | the brand's target IBU, ABV, SRM and attenuation. They stay columns: every brand has the same few, and they already exist |
| **Work Effort Type** (standard routing) | the recipe's **steps** (§4.4): mash, boil, whirlpool, hop stand. D46's process templates are the fermentation routing. D66 turns both into actual work efforts |
| **Inventory Item** | a lot. A recipe line never holds one: the **lot preference** (A6) is a planning preference that a batch copies into its **Reservation** (D67) and consumes on brew day as a **Work Effort Inventory Assignment** (D66) |
| **Party Role** | makers, suppliers and labs, as in D60–D65 |
| **Unit of Measure** | each product's unit (D62); recipe lines convert between units (§5.9) |

## 5. Calculations

One module on the API (`Recipes.Calc`) calculates everything; the editor and the Brew Log show what it
returns (§6.6). Every number below is checked against the workbook in tests (§11).

### 5.1 Volumes (backward)
- Wort to fermenter = yield + fermenter loss − water to fermenter.
- Knockout (cold) = wort to fermenter + kettle loss. Not shown.
- End of boil (hot) = knockout ÷ shrink, where shrink is water's density ratio between the boil
  temperature and 68 °F (0.964 at 202 °F). **Cooling shrinkage** = hot − cold, shown.
- Preboil (hot) = end of boil + evaporation × boil hours.
- Example (7 bbl): 7.50 → 7.71 → shrinkage 0.29 → 8.00 → 8.34.

### 5.2 Extract and gravity
- Grain extract (lb) = lb × FGDB × (1 − moisture) × mash efficiency. A lot's own FGDB and moisture
  are used when the expected lot has them, otherwise the product's standard specs.
- Sugars: lb × extract %. Fruit: lb × Brix ÷ 100 (a blank Brix uses the product's typical value and
  says so).
- °P ↔ SG: the workbook's cubic, everywhere (`P = −616.868 + 1111.14·SG − 630.272·SG² +
  135.997·SG³`), solved for SG when needed.
- **OG** (°P) = kettle extract ÷ (knockout volume × 31 gal × 8.3304 lb/gal × SG), solved together.
- **Preboil gravity** = grain extract at the preboil volume (no sugars).
- **eOG**: the wort at knockout plus every fermenter addition (its extract and its weight), as °P.
  With water to fermenter, that water dilutes OG, eOG, IBU and SRM.
- **FG** = eOG × (1 − typical attenuation); a value above 100 % gives a negative FG.
- **ABV**, the workbook's Calcs tab (Matt, 2026-11-25): real extract RE = 0.1886 × eOG + 0.8114 × FG;
  ABW = (eOG − RE) ÷ (2.0665 − 0.010665 × eOG); ABV = ABW × SG(FG) ÷ 0.794. (Not ASBC's 0.1808 /
  0.8192, which reads 0.05–0.10 higher.) Check: 21.44 / 2.5 °P → 10.63 %; 12.45 / 2.4 → 5.36 %.

### 5.3 IBU
- Utilization uses the gravity averaged over **each hop's own boil time** (the workbook's way), and
  the hot end-of-boil volume. Pellet factor on pellets and cryo.
- **RC 2026:** the workbook's (whole-SG scaling); whirlpool and hop stand count 0.
- **Tinseth:** standard, with the pellet factor; whirlpool and hop stand count 0.
- **Modified Tinseth:** the mIBU integral in **clock time**: utilization = bigness(G) ÷ 4.15 ×
  ∫ 0.04·e^(−0.04·t)·M(T(t)) dt, t = minutes since the hop went in, M = Malowicki's factor
  `exp(−9773·(1/T − 1/373.15))` (0.673 at 202 °F, 0.174 at 170 °F); M scales the rate, the decay runs
  in clock time (at a constant T, t₀ → t₁ gives M × (e^(−0.04·t₀) − e^(−0.04·t₁))). Boil hops: their
  boil minutes at the boil temperature (G averaged over their own boil time), then, clock continuing,
  the post–flame-out part at the end-of-boil gravity: whirl + rest at the boil temperature, or, with a
  hop stand, the cooling ramp then whirl + rest at the hop stand temperature. Whirlpool hops go in at
  flame out (decision 31) and take that same post–flame-out path from t = 0. Hop stand hops: whirl +
  rest at the hop stand temperature from t = 0. (2026-11-30: clarified after the `:workbook` check.)
- **Bittering suggestion:** the bittering line's weight that brings the default equation's IBU to the
  brand target; nothing within the tolerance; never below 0 ("still over" if 0 isn't enough).
- Check: Galactic gives RC 22.7, Tinseth 18.8, Modified 21.3 (workbook 22.7 for RC).

### 5.4 Color and attenuation
- **SRM (Morey):** 1.4922 × (MCU)^0.6859, MCU = Σ(lb × °L) ÷ (hot end-of-boil gal); kettle sugars'
  color counts.
- **Attenuation** is the brand's typical; the recipe has no override.

### 5.5 Water
- Ions (ppm) = source water + Σ salt oz × the salt's ion fraction ÷ the hot end-of-boil volume (as
  the workbook does), for mash, lauter and kettle together. No target.

### 5.6 Yeast
- Cells needed = pitch rate (M cells/mL/°P) × 10⁶ × eOG (°P) × wort-to-fermenter volume (mL).
- Slurry volume = cells needed ÷ the **slurry cell count** (cells/mL; the Brewery setting until D66
  uses the brink's own count).
- **Slurry weight (lb)** = slurry volume (gal) × the **yeast slurry density** setting (lb/gal, starts
  at 8.8). The Brew Log's Pitch target is this weight.

### 5.7 Lots (expected)
- Hops: §2.27. Grain: the product's oldest received lot with stock, unless the line has a lot preference.
- No lot is reserved or moved (D67/D66).

### 5.8 Turns
- Every number is per turn. A batch of 2–3 turns is D67/D66.

### 5.9 Units
- Lines keep their unit; calculations convert (oz, g, kg → lb; mL ↔ L).

### 5.10 Process aids with a rate
- **Whirlfloc** (tablets/bbl × kettle bbl), **Clarity Ferm** (mL/°P/bbl × OG × bbl), **Zinc** (g per
  bbl × kettle bbl) are **auto** lines: their amount is calculated from the brewery setting, shown,
  and replaced if the brewer types one (the line stops being auto). **Amylo300**: 35 g per 7 bbl
  turn, auto likewise. Copper is a note.

## 6. Editor

### 6.1 Where
- **Brewery → Recipes** lists recipes by brand (name, version in use, draft badge, last changed).
  A brand's page lists its recipes. **New recipe** asks the brand and the name (blank recipe, or a copy
  of an existing version: the name defaults to "Galactic Portal 3.2"), then opens the editor.
- `/recipes/:id` opens the latest **published** version (a new recipe: its draft). A **version picker**
  lists the drafts (name, based on, last changed by) above the published versions; published
  versions open read-only. The recipe list shows how many drafts a recipe has.

### 6.2 Layout
As the mockup: the title bar (name, the draft's name and "based on x.y", or "Version x.y"; **Show Brew Log**; Publish or New draft), the
summary bar (§2.15–16), then the top bar and sections (§2.13–14). At phone width the grids scroll
sideways inside their own box; the page doesn't.

### 6.3 Cells
- Number cells: math and units (§2.9); a bad entry turns the cell red with "Use numbers with + − x /
  ( ), such as 55 x 1.5"; the value isn't saved.
- The pull-down filters as you type; ↑/↓ move, Enter picks, Esc keeps the old ingredient. It lists
  the section's catalog (active products only; hops as variety + form).
- Picking an ingredient fills its defaults (mash step minutes, whirlpool / hop stand minutes from the
  brand or settings, auto process-aid amounts).
- ✕ removes a line (with Undo for 10 s rather than a confirm).

### 6.4 Saving
- Each committed cell (Enter, Tab, leaving it, a pick, a move) **saves the draft**. A saving / saved
  indicator shows; a failed save says so and keeps the cell.
- Two people on one draft: each save sends `lock_version`; a stale save gets 409, a sentence, and the
  current draft (no silent overwrite).
- A published version shows **New draft** (an inline bar asks the draft's name, prefilled "Draft n").
  Its cells aren't editable.
- **Publish** (on a draft) shows an inline bar: Minor x.(y+1) · Major (x+1).0 · Cancel, using the
  numbers at that moment.

### 6.5 Yield change
The scale bar (§2.20): "Yield changed from 7.00 to 3.50 bbl. Ingredient amounts stay the same, so OG,
IBU, and color were recalculated." **Scale ingredients (×0.546)** scales grain, sugar, hops, process
aids (not auto ones), spices and salts by the wort-volume ratio; **Keep amounts** hides it.

### 6.6 Numbers on screen
The save's answer carries the calculated values (§5), so the editor shows them after each save.

## 7. Brew Log

- Printed from the editor (**Show Brew Log**), from a recipe's page, and on the brewhouse device.
  Picks a version (default: the one in use) and a turn (1–3).
- The page is HTML with print CSS (`@page letter portrait`), opened in its own tab and printed by the
  browser. Layout B (§2.34–37). The fit-to-one-page shrink runs before printing.
- **Header:** recipe name, version and turn; Batch #, Date, Brewer blank; "Batch yield & Efficiency
  7.00 bbl • 75.0%"; "Calc OG & Effective OG (°P) 14.5 • 14.5 on 14.0 brand target" (", no brand
  target" without one; the brand's Effective OG target, D72 Stop 6e §3); "IBU *Modified Tinseth* 21.3
  calc on 21.0 brand target"; "Calc Color (SRM) 4.4, no brand target". *(D72 Stop 6e, Matt
  2026-12-23: was "Target OG & Effective OG 14.5 °P • 14.5 °P" and "Color (SRM) 4.4 calc, …". On a
  batch turn's sheet the calc is the turn as planned: D72 spec §5.3.)*
- **Salts** (oz by mash / lauter / kettle) with **Water (ppm)** beside them.
- **Grist:** Malt, Lot, Lb, % extract, Total grist. **Kettle / fermenter additions:** Item, Unit,
  Amount, When ("Kettle • 15 min", "Ferm • day 6", "Kettle", "Ferm", "Flame out", "Whirlpool",
  "Mash"; D72 Stop 6e). **Hops:** Lot / AA, Hop, Lb, When (60 min, Whirlpool, Hop stand, DH day 7),
  and IBU in two columns under one header, **Calc** (the line as planned) and **Act** (once checked;
  blank on a recipe's sheet), with a **Totals** row (the weight, dry hops included, and the IBU
  totals); D72 Stop 6e §4.
- **Kettle fill readings:** rows bbl 3 to ceil(preboil), G-grav, G-pH, K-grav, K-pH (D72 Stop 6e:
  gravity first, as every "gravity / pH" row).
- **Brew steps** with targets: Mash-in (Strike temp / pH); each rest or Mash Step (minutes, then one
  **Temp / pH** split row, the temp target at the right; *D72 Stop 6e, Matt 2026-12-23: the first rest
  has a pH too, and the separate "Rest pH after the first" rows are gone*); Vorlauf; Lauter start
  (Mash temp = the last rest's temperature, First gravity / pH); Lauter end (Max temp = the lauter
  temperature, Last gravity / pH, Kettle temp); Boil (minutes, kettle vol = preboil, Preboil gravity /
  pH); Flame out (kettle vol = end of boil); with a hop stand: Hop stand (cooling minutes), Hop stand
  temp; Whirlpool, Whirl rest (minutes); Knockout start (OG / Knockout pH, target OG); Knockout end;
  Pitch *strain* (lb); HeatX temp; Ferm temp (target = knockout temperature); Set temp (fermentation
  temperature). *(D72 Stop 6e §6, Matt: no addition rows in the steps (kettle, flame-out, whirlpool,
  First Wort, fermenter); the amounts are in the left-hand tables.)*
- Blank boxes stay blank (D66 fills them from brew-day records later).

## 8. Seed: the 19 recipes and their brands

- **Brands to create** (status **seasonal**): The Casual, Dunkel, Le Petit Citron, Clove Hitch,
  Festbier, Kolsch, Mayhem, Pale Sour.
- **Target IBU** (Modified Tinseth): Casual 83, Alt 33, Dunkel 21, Burn 17, CCY 8, Chaos 44, Citron 23,
  Clove 21, Crusher 3.5 (diluted), Festbier 16, Galactic 21, Goblin 75, Helles 12, Inter 95, Kolsch 18,
  Mayhem 24, Pils 34, Sour 4, Tyndall 12.
- **Attenuation typical %** (low/high ±3): Pils 80, Alt 79.5, Burn 71, Tyndall 70, Interference 103,
  Galactic 80, Crusher 100, Goblin 77, Helles 80, Festbier 79, Dunkel 74, CCY 100, Kolsch 80,
  Casual 74, Chaos 72, Clove 71, Citron 100, Mayhem 75, Sour 80.
- **Templates:** §2.5. **Yeast:** lagers German Monk Lager (II-711), ales East Coast IPA (II-008),
  Kolsch Kolsch II.
- **Recipes:** the 19 sheets (Casual, Alt, Dunkel, Burn, CCY, Chaos, Citron, Clove, Crusher, Festbier,
  Galactic, Goblin, Helles, Inter, Kolsch, Mayhem, Pils, Sour, Tyndall), published as 1.0, with the
  scoping rules: kettle loss 0.21 cold (Chaos 0.27, Mayhem 0.115); efficiency set so OG matches the
  sheet; Galactic DH days 7 and 12; Casual, Goblin, Inter DH day 12; Amylo day 6 (Citron, Crusher,
  Inter), day 3 (Mayhem), 35 g per 7 bbl; Crusher's 7 bbl water to fermenter; Columbus lines name
  Columbus; Chaos, Goblin and Sour use Columbus (25) at 15.4 %; CCY's Amylo day 6; whirlpool and hop
  stand lines from the sheets' Whirlpool / Coolpool. Name mapping (2-Row Genie Pale = Root Shoot
  2-Row; Wheat, Malted White = Root Shoot Wheat, White; …) is a table in the plan.
- **How it's loaded:** the one-time import (§14 A2). Each recipe's OG and Modified Tinseth IBU must match the scoping values
  (OG to 0.1 °P, IBU to 0.5).
- `[SEED]` (DEV, tests) gets two **made-up** recipes, never workbook recipes.

## 9. Permissions

| Action | Brewery member | Brewery manager | Owner | Others | Brewhouse device | Other devices |
|---|---|---|---|---|---|---|
| See recipes, versions, Brew Log | ✓ | ✓ | ✓ | – | ✓ | – |
| Edit a draft, make a draft, publish, discard | ✓ | ✓ | ✓ | – | – | – |
| New recipe, retire a recipe | ✓ | ✓ | ✓ | – | – | – |
| Brand recipe fields (attenuation, knockout, template, Ale/Lager) | ✓ | ✓ | ✓ | – | – | – |
| Category knockout defaults (Ale, Lager) | – | ✓ | ✓ | – | view | – |
| Ingredient Library, products, lots, Use order (D68 Stop 0) | ✓ | ✓ | ✓ | – | **view** | – |
| Brewery settings additions | – | ✓ | ✓ | – | view | – |

## 10. Replaced and not in D68

**Replaced:** the old recipe pages (`RecipeDetail` and its tabs, `RecipeFormDialog`,
`RecipeIngredientDialog`, `MashStepDialog`, `ProcessStepDialog`, `WaterTab`) and their API; this
closes **4084**'s five recipe-dialog lint errors and **4989**'s recipe half (Water tab browser check,
`min=0` fields, unstarred mash fields, "is invalid" messages, `vv1.0`). The D6 formulas `est_og` and
`est_ibu` read `Recipes.Calc` (**DR-2** resolved: real gravity). **DR-3** resolved (real recipes).
**DR-4** recipe half resolved (§4.3, §5.9). **4987** °Plato: every gravity in recipes is °P.

**Not in D68:** recipe on the Gantt batch, shortages, To order (D67); brew-day records, lot choice
and drawdown, readings, sugar/DME calculator, over-target hop swaps, **pitch weight from a brink** (pick
the strain, then the brink, use that brink's latest measured cell count, show the slurry weight to pitch)
(D66); fermentation additions,
dry hop entry, brite additions, retroactive OG from readings (D69); substitute products for shortages (D67); dilution water beyond the one
field; recipe cost.

## 11. Data and release
- **Migrations:** drop and rebuild the recipe tables (they're empty on prod; the migration refuses if
  any row exists); `recipe_steps`; brand fields; brand categories (Ale, Lager) with every brand placed
  by the yeast rule; brewery-setting additions; `brew_turns` column.
- **Rollback:** restore the pre-release snapshot, then the previous images.
- **Before the release** (read-only, prod): no rows in the recipe tables or brew turns; the eight
  brands don't exist yet; the catalog has every product the 19 recipes name (the plan's mapping).
- **After:** Matt opens Galactic and one lager, checks OG / IBU against the sheet, and prints a Brew
  Log.
- **Tests:** a fixture with the 19 recipes' expected OG, IBU (three equations), SRM and volumes,
  checked by ExUnit against `Recipes.Calc` (the recipes stay out of git, so the
  fixture uses the two made-up recipes plus hand-worked numbers).

## 12. Building it: stages
0. **Stop 0** (§3), Use order link first.
1. **Data and calculations:** tables, brand and settings fields, `Recipes.Calc` with its tests.
2. **API:** recipes, versions, lines, mash, salts, save / publish / draft, calc on save.
3. **Editor** (§6), replacing the old pages.
4. **Brew Log** (§7).
5. **Seed** (§8) and `[SEED]` data.
6. COVERAGE, then the gate: local gate → local QA (360 px, slow network, two people on one draft) →
   DEV Playwright + DEV QA. QA briefs reach every new screen **by tapping through the app**, not by
   URL.

## 13. Persona scenarios

**Stop 0**
- As `brewer1` on a phone: Hops → Citra → a Citra product page → **Use order** opens the hop's use
  order; the ingredient name on the product page opens the same page. A grain product's ingredient
  name opens its page too.

**Editor**
- As `brewer1` from Brewery → Recipes: open `[SEED]` recipe A; type `55 x 1.5` in a grain line, Tab:
  82.5 shows, OG changes; reload: still 82.5, and the cell shows `55 x 1.5` when entered.
- Add a grain from the empty line: a new empty line appears. Reorder by drag and by arrows; reload:
  the order holds.
- Esc in a cell puts back the old value; Enter keeps the new one.
- Mark a boil hop bittering: the suggestion appears under it, gold; "Use 1.84 lb" sets it; the hint
  says within tolerance.
- Switch the IBU pull-down to RC 2026: the summary changes, the suggestion doesn't.
- Change yield 7 → 3.5: the bar offers to scale; Keep: OG rises; Scale: OG returns.
- Add 50 lb fruit to the fermenter: eOG shows beside OG; ABV uses eOG.
- Fold every section and the top bar; the summaries show.
- At 360 px: every section reachable, no page sideways scroll.

**Versions**
- From 1.0, make drafts "Citra short" and "Try 152 °F". Publish "Citra short" as minor: it's 1.1, and
  "Try 152 °F" says "Based on 1.0; 1.1 has been published since". Publish it as major: 2.0.
- A new draft copied from another draft has that draft's lines. Two drafts can't share a name.
- Version 1.0 opens read-only and prints; a draft prints with its name.
- `brewer1` and `brewer2` on one draft: the second stale save gets a sentence and the current draft.
- Discard a draft: the published version is unchanged.

**Brew Log**
- From Galactic (prod) or `[SEED]` A (DEV): Show Brew Log → one Letter page; the steps and targets as
  §7; turn 2 says Turn 2; a draft prints its name and "based on x.y".
- A recipe with a three-step mash and a hop stand still fits one page.

**Brands and settings**
- As `breweryMgr`: set Galactic's attenuation to 82: FG changes on its recipe. Set the brand knockout
  to 66: the Brew Log's Ferm temp target is 66; set the recipe's to 64: it's 64.
- As `breweryMgr`: change the IBU equation default to Tinseth: the suggestion and the Brew Log follow.

**Refusals**
- The brewhouse device: sees recipes and prints the Brew Log; no edit cells; API writes 403.
- `bartender1`, `office1`, a Taproom device: no Recipes nav; URL goes Home; API 403.
- A bad amount (`5 x`), a negative, and a comma decimal are refused with a sentence.

## 14. Answered (Matt, 2026-11-25)

- **A1 Ale or lager:** yes. Every brand is in the **Ale** or **Lager** product category (§4.5), seeded
  by the yeast rule (German Monk Lager brands are lagers; Kolsch is an ale). The category holds the
  knockout default (§2.33).
- **A2 Loading the 19 recipes:** a **one-time import from a local file**. The file is made from the
  workbook and **saved locally** (`docs/current_work/reference/d68_recipes_import.json`, git-excluded)
  so the recipes can be re-imported later. The import (`Release.import_recipes(path)`, run over
  `fly ssh` after the file is copied up) creates brands, recipes and their 1.0 versions; run again, it
  skips a recipe whose name already exists unless told to replace it. The recipes never go in git.
- **A3 Yeast slurry:** yes, a Brewery setting, **1.0 billion cells/mL** to start. A second setting,
  **yeast slurry density, 8.8 lb/gal** (Matt, 2026-11-25), turns slurry volume into pounds; the
  workbook's 9.3 was heavier than packed yeast (cells ≈ 1.10 g/mL, beer ≈ 1.01; a 40–60 % solids
  slurry ≈ 1.06 g/mL). Matt may replace it with a weighed liter of degassed slurry.
  Sources put harvested slurry at about 1–2 billion cells/mL (1 is the usual default; Wyeast ties
  40–60 % solids to about 1.2). Matt: 1.0 is a fine default. On brew day (D66) the brewer picks the strain, then the brink, and the
  pitch weight uses that brink's latest measured count (D64) instead.
- **A4 Where numbers are calculated:** only on the API (§6.6).
- **A5 Recipe names:** a brand's first recipe is named after the brand. A **new recipe made from an
  existing version** defaults to that recipe's name plus the version ("Galactic Portal 3.2"); the
  brewer can type over it. Names stay unique within a brand.
- **A6 Lot check on a recipe:** yes, stored as a **lot preference** on the line (§4.7), never as stock
  held by the recipe. The preferred lot shows on the line and the Brew Log; if it runs out, the line
  goes back to use order and says so. A batch copies it into its reservation (D67).
