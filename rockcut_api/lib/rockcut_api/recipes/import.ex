defmodule RockcutApi.Recipes.Import do
  @moduledoc ~S'''
  D68 §8, §14 A2: the one-time recipe import. It reads a JSON file (or the
  same thing as a map), resolves every name in it against the catalog,
  then, in one transaction, creates or updates the brands and creates each
  recipe and publishes its 1.0 through `RockcutApi.Recipes` (the code path
  the editor uses: `create_recipe`, `update_version`, `create_step`,
  `create_line`, `put_salts`, `publish`). Nothing is inserted directly.

  Run it with `run/2`, `RockcutApi.Release.import_recipes/2` (over
  `fly ssh`) or `mix rockcut.import_recipes PATH [--replace] [--dry-run]`.

  ## The file

  One JSON object with `brands` and `recipes`. Every name is matched
  exactly, ignoring case and surrounding spaces. Numbers are JSON numbers
  (or strings); round them as the app stores them (yields and losses 2
  decimals, efficiency and temperatures 1, attenuation 1, salts 3).

      {
        "brands": [
          {"name": "Fixture Pale Ale",
           "status": "seasonal",
           "category": "Ale",
           "template": "Fixture Standard Ale",
           "target_ibu": 40,
           "attenuation_low_pct": 75,
           "attenuation_typical_pct": 78,
           "attenuation_high_pct": 81}
        ],
        "recipes": [
          {"brand": "Fixture Pale Ale",
           "name": "Fixture Pale Ale",
           "version": {"target_yield_bbl": 7, "fermenter_loss_bbl": 0.5,
                       "water_to_fermenter_bbl": 0, "kettle_loss_bbl": 0.21,
                       "mash_efficiency_pct": 75.0, "boil_min": 60,
                       "ferm_temp_f": 66},
           "notes": "Made-up notes.",
           "mash": [
             {"type": "infusion_rest", "temp_f": 152, "minutes": 60},
             {"type": "vorlauf", "minutes": 15},
             {"type": "lauter", "minutes": 90}
           ],
           "lines": {
             "grist": [
               {"maker": "Fixture Maltings", "product": "Fixture Two-Row",
                "amount": 380, "lot": "FM-001"},
               {"maker": "Fixture Maltings", "product": "Fixture Caramel 40",
                "amount": 20}
             ],
             "sugar": [
               {"maker": "None", "product": "Fixture Dextrose", "amount": 20,
                "use": "kettle", "minutes": 15},
               {"maker": "Fixture Orchards", "product": "Fixture Peach Purée",
                "amount": 50, "use": "fermenter", "day": 5}
             ],
             "hop_brew_day": [
               {"hop": "Fixture Bitter", "form": "T90 Pellet", "amount": 1.5,
                "use": "boil", "minutes": 60, "bittering": true},
               {"hop": "Fixture Citrus", "form": "T90 Pellet", "amount": 2,
                "use": "whirlpool", "lot": "FC-22"},
               {"hop": "Fixture Citrus", "form": "T90 Pellet", "amount": 2,
                "use": "hop_stand", "minutes": 25}
             ],
             "hop_dry": [
               {"hop": "Fixture Citrus", "form": "T90 Pellet", "amount": 10,
                "day": 7, "note": "after the diacetyl rest"}
             ],
             "process_aid": [
               {"maker": "None", "product": "Fixture Kettle Tabs Tablet", "use": "kettle",
                "minutes": 15},
               {"maker": "Fixture Labs", "product": "Fixture Enzyme",
                "amount": 35, "use": "fermenter", "day": 6}
             ],
             "spice": [
               {"maker": "None", "product": "Fixture Ginger Whole", "amount": 8,
                "amount_text": "8 oz", "use": "flame_out"}
             ],
             "yeast": [
               {"maker": "Fixture Labs", "product": "Fixture Ale FX-1",
                "pitch_rate": 1.0}
             ]
           },
           "salts": [
             {"salt": "Fixture Gypsum", "mash_oz": 4, "lauter_oz": 0, "kettle_oz": 1.5}
           ],
           "expected": {"og_plato": 13.1, "ibu_modified_tinseth": 40.2}}
        ]
      }

  ### Brands

  `name` (required). `status` is used only when the brand is made (default
  `seasonal`; `active`, `seasonal` or `retired`). `category` names a brand
  category (`Ale`, `Lager`; a new brand without one is Ale). `template`
  names an active process template. `target_ibu`, and attenuation as
  `attenuation_low_pct` / `attenuation_typical_pct` / `attenuation_high_pct`
  (typical alone sets low and high to typical ∓ 3). A key left out leaves
  an existing brand's value as it is. A recipe's brand must be listed here
  or exist already.

  ### Recipes

  `brand` and `name` (required; unique within the brand, ignoring case).
  `version`: the version's own values (§4.2), any of `target_yield_bbl`,
  `fermenter_loss_bbl`, `water_to_fermenter_bbl`, `kettle_loss_bbl`,
  `mash_efficiency_pct`, `boil_min`, `ferm_temp_f`, `knockout_temp_f`,
  `whirlpool_min`, `hop_stand_min`, `notes`; a value left out is the new
  recipe's default (7 bbl, the settings' losses, 75 %, 60 min). `notes`
  beside `version` is the same field.

  `mash`: the mash steps in order, each `type` (`infusion_rest`,
  `mash_step`, `vorlauf`, `lauter`), `temp_f`, `minutes`, `note`. Left out,
  the recipe keeps the app's default mash (a rest, vorlauf and lauter at the
  settings' minutes). Boil, whirlpool and hop stand are never listed: the
  app keeps them from `boil_min` and the hop lines.

  `lines`: one list per section, in order: `grist`, `sugar` (sugar and
  fruit), `hop_brew_day`, `hop_dry`, `process_aid`, `spice`, `yeast`.

  | Section | Names it | Amount unit | Other keys |
  |---|---|---|---|
  | grist | `maker` + `product` | lb | `lot` |
  | sugar | `maker` + `product` | lb | `use` (kettle, flame_out, whirlpool, fermenter), `minutes`, `day` |
  | hop_brew_day | `hop` + `form` | lb | `use` (first_wort, boil, whirlpool, hop_stand), `minutes`, `bittering`, `lot` |
  | hop_dry | `hop` + `form` | lb | `day`, `note`, `lot` |
  | process_aid | `maker` + `product` | the product's unit (g, mL, each…) | `use` (mash, kettle, whirlpool, fermenter), `minutes`, `day` |
  | spice | `maker` + `product` | the product's unit (oz, g…) | `use` (mash, kettle, flame_out, whirlpool, fermenter), `minutes`, `day` |
  | yeast | `maker` + `product` | none | `pitch_rate` (M cells/mL/°P) |

  Every line may have `note` and `lot`.

    * **Products** (every section but hops): `maker` is the manufacturer's
      name, or `"None"` for a product with none. `product` is the product
      as the app shows it without the maker: the ingredient and the
      product's own name if it has one ("Chico Ale US-05", "Whirlfloc T"),
      else the ingredient and its form ("Lime Purée", "Calcium Sulfate
      (Gypsum) Powder"; grain has no form: "2-Row"). The ingredient name
      alone also matches when that maker has only one such product in the
      section. Only active products in the section's categories match.
    * **Hops**: `hop` is the hop ingredient's name ("Citra"), `form` the
      product form ("T90 Pellet", "Cryo", "Whole leaf"); some active hop
      product must have that form. A hop line never names a maker.
    * **Salts** (`salts`): `salt` is the water-salt ingredient's name, with
      `mash_oz`, `lauter_oz`, `kettle_oz` (blank = 0).
    * **Lot preference** (`lot`): a lot number of the line's product (for a
      hop: of that hop in that form, any maker).
    * **Amounts**: `amount` is a number in the line's unit. `amount_text`
      (optional) is what the editor shows as typed ("55 x 1.5", "8 oz"); when
      both are given they must agree. A process aid with a rate (Whirlfloc,
      Clarity Ferm, zinc, Amylo) and no amount is calculated (auto).
    * **Minutes**: left out is blank, not 0 (0 is flame out). A whirlpool or
      hop stand hop without minutes gets the rest minutes in effect.

  `expected` (optional, for the `:workbook` check): `og_plato` and
  `ibu_modified_tinseth`. The report shows them beside the app's numbers.

  ## What it does

  1. Reads and checks the file's shape (unknown keys are refused, so a
     typo isn't silently dropped).
  2. **Resolves everything first.** If any brand, category, template,
     product, hop + form, salt or lot doesn't resolve, nothing is written
     and the answer is `{:error, {:unresolved, %{kind => [%{name, where}]}}}`.
  3. In one `BEGIN IMMEDIATE` transaction: makes the missing brands, sets
     every listed brand's category, template, target IBU and attenuation,
     then each recipe: a recipe whose name the brand has already is
     **skipped**, unless `replace: true`, which renames the old one "<name>
     (replaced <date>)", retires it (its published versions stay) and makes
     the new one. Each new recipe gets one draft, filled in and published
     as 1.0 by the **publisher**: the first active owner (a person, not a
     device, by lowest user id).
  4. `dry_run: true` does all of it, then rolls the transaction back: the
     report is real, nothing is kept.

  Answers `{:ok, report}`, `{:error, {:unresolved, groups}}` or
  `{:error, {:invalid, [sentence]}}` (the file's shape, no owner, or a
  write the app refused, naming the recipe and line). `format/1` prints
  either.
  '''
  import Ecto.Query

  alias Ecto.Changeset
  alias RockcutApi.{Brewing, Recipes, Repo}
  alias RockcutApi.Accounts.User
  alias RockcutApi.Brewing.{Brand, BrandCategory, Ingredient, IngredientLot}
  alias RockcutApi.Ingredients.{Catalog, Product, Products}
  alias RockcutApi.Production.Template
  alias RockcutApi.Recipes.{Amount, Recipe, Step, Version}

  @sections ~w(grist sugar hop_brew_day hop_dry process_aid spice yeast)
  @hop_sections ~w(hop_brew_day hop_dry)
  @weighed ~w(grist sugar hop_brew_day hop_dry)

  @line_keys %{
    "grist" => ~w(maker product amount amount_text note lot),
    "sugar" => ~w(maker product amount amount_text use minutes day note lot),
    "hop_brew_day" => ~w(hop form amount amount_text use minutes bittering note lot),
    "hop_dry" => ~w(hop form amount amount_text day note lot),
    "process_aid" => ~w(maker product amount amount_text use minutes day note lot),
    "spice" => ~w(maker product amount amount_text use minutes day note lot),
    "yeast" => ~w(maker product pitch_rate note lot)
  }

  @default_use %{"grist" => "mash", "yeast" => "pitch"}

  @brand_keys ~w(name status category template target_ibu attenuation_low_pct
                 attenuation_typical_pct attenuation_high_pct)
  @recipe_keys ~w(brand name version notes mash lines salts expected)
  @step_keys ~w(type temp_f minutes note)
  @salt_keys ~w(salt mash_oz lauter_oz kettle_oz)

  @doc "Import `path_or_map`. Options: `replace` (default false), `dry_run` (default false)."
  def run(path_or_map, opts \\ []) do
    replace? = Keyword.get(opts, :replace, false)
    dry_run? = Keyword.get(opts, :dry_run, false)

    with {:ok, data} <- load(path_or_map),
         {:ok, plan} <- shape(data),
         {:ok, user} <- publisher(),
         {:ok, plan} <- resolve(plan) do
      write(plan, user, replace?, dry_run?)
    end
  end

  @doc "The publisher: the first active owner (a person), by lowest id; nil when there's none."
  def publisher_user do
    Repo.one(
      from(u in User,
        # authz-boundary: data invariant (who signs the imported 1.0s, not an access decision)
        where: u.is_owner and u.active and u.kind == "person",
        order_by: u.id,
        limit: 1
      )
    )
  end

  defp publisher do
    case publisher_user() do
      nil -> {:error, {:invalid, ["There is no active owner to publish the recipes as."]}}
      user -> {:ok, user}
    end
  end

  ## Reading

  defp load(%{} = map), do: {:ok, map}

  defp load(path) when is_binary(path) do
    with {:ok, text} <- read(path),
         {:ok, data} <- decode(text) do
      {:ok, data}
    end
  end

  defp read(path) do
    case File.read(path) do
      {:ok, text} -> {:ok, text}
      {:error, reason} -> invalid("Can't read #{path}: #{:file.format_error(reason)}")
    end
  end

  defp decode(text) do
    case Jason.decode(text) do
      {:ok, %{} = data} -> {:ok, data}
      {:ok, _} -> invalid("The file must be one JSON object with brands and recipes.")
      {:error, e} -> invalid("The file isn't JSON: #{Exception.message(e)}")
    end
  end

  defp invalid(sentence), do: {:error, {:invalid, [sentence]}}

  ## The file's shape

  defp shape(data) do
    brands = Map.get(data, "brands", [])
    recipes = Map.get(data, "recipes")

    errors =
      cond do
        not is_list(recipes) -> ["\"recipes\" must be a list."]
        not is_list(brands) -> ["\"brands\" must be a list."]
        true -> []
      end

    if errors != [] do
      {:error, {:invalid, errors}}
    else
      {brands, brand_errors} = shape_brands(brands)
      {recipes, recipe_errors} = shape_recipes(recipes)

      case brand_errors ++ recipe_errors do
        [] -> {:ok, %{brands: brands, recipes: recipes}}
        errors -> {:error, {:invalid, errors}}
      end
    end
  end

  defp shape_brands(brands) do
    {list, errors} =
      brands
      |> Enum.with_index(1)
      |> Enum.map_reduce([], fn {b, i}, errors ->
        where = "Brand #{i}"

        cond do
          not is_map(b) ->
            {nil, errors ++ ["#{where} must be an object."]}

          not present?(b["name"]) ->
            {nil, errors ++ ["#{where} has no name."]}

          true ->
            where = "Brand #{b["name"]}"
            {b, errors ++ unknown_keys(b, @brand_keys, where)}
        end
      end)

    list = Enum.reject(list, &is_nil/1)
    {list, errors ++ duplicates(list, &key(&1["name"]), &"Brand #{&1["name"]} is listed twice.")}
  end

  defp shape_recipes(recipes) do
    {list, errors} =
      recipes
      |> Enum.with_index(1)
      |> Enum.map_reduce([], fn {r, i}, errors ->
        cond do
          not is_map(r) ->
            {nil, errors ++ ["Recipe #{i} must be an object."]}

          not present?(r["brand"]) or not present?(r["name"]) ->
            {nil, errors ++ ["Recipe #{i} needs a brand and a name."]}

          true ->
            where = "#{r["brand"]} / #{r["name"]}"
            {plan, more} = shape_recipe(r, where)
            {plan, errors ++ more}
        end
      end)

    list = Enum.reject(list, &is_nil/1)

    {list,
     errors ++
       duplicates(
         list,
         &{key(&1.brand), key(&1.name)},
         &"#{&1.where} is listed twice."
       )}
  end

  defp shape_recipe(r, where) do
    version = Map.get(r, "version", %{})
    lines = Map.get(r, "lines", %{})
    mash = Map.get(r, "mash")
    salts = Map.get(r, "salts", [])
    value_keys = Enum.map(Version.values(), &to_string/1)

    errors =
      unknown_keys(r, @recipe_keys, where) ++
        if(is_map(version),
          do: unknown_keys(version, value_keys, "#{where}, version"),
          else: ["#{where}: version must be an object."]
        ) ++
        if(is_map(lines),
          do: unknown_keys(lines, @sections, "#{where}, lines"),
          else: ["#{where}: lines must be an object of sections."]
        ) ++
        list_of_maps(mash, "#{where}, mash", @step_keys, true) ++
        list_of_maps(salts, "#{where}, salts", @salt_keys, false)

    line_errors =
      if is_map(lines) do
        for section <- @sections,
            Map.has_key?(lines, section),
            error <-
              list_of_maps(lines[section], "#{where}, #{section}", @line_keys[section], false),
            do: error
      else
        []
      end

    errors = errors ++ line_errors

    if errors != [] do
      {nil, errors}
    else
      version =
        case r["notes"] do
          nil -> version
          notes -> Map.put(version, "notes", notes)
        end

      plan = %{
        where: where,
        brand: String.trim(r["brand"]),
        name: String.trim(r["name"]),
        version: version,
        mash: mash,
        lines:
          for(
            section <- @sections,
            {line, i} <- Enum.with_index(Map.get(lines, section) || [], 1),
            do: %{section: section, n: i, data: line, where: "#{where}, #{section} #{i}"}
          ),
        salts: Enum.with_index(salts, 1),
        expected: r["expected"]
      }

      {plan, []}
    end
  end

  defp list_of_maps(nil, _where, _keys, true), do: []

  defp list_of_maps(list, where, keys, _nil_ok) when is_list(list) do
    list
    |> Enum.with_index(1)
    |> Enum.flat_map(fn
      {%{} = m, i} -> unknown_keys(m, keys, "#{where} #{i}")
      {_, i} -> ["#{where} #{i} must be an object."]
    end)
  end

  defp list_of_maps(_list, where, _keys, _nil_ok), do: ["#{where} must be a list."]

  defp unknown_keys(map, allowed, where) do
    case Map.keys(map) -- allowed do
      [] -> []
      keys -> ["#{where}: unknown #{plural("key", length(keys))} #{Enum.join(keys, ", ")}."]
    end
  end

  defp duplicates(list, key_fun, message) do
    list
    |> Enum.group_by(key_fun)
    |> Enum.filter(fn {_k, items} -> length(items) > 1 end)
    |> Enum.map(fn {_k, [first | _]} -> message.(first) end)
  end

  ## Resolving

  defp resolve(plan) do
    catalog = catalog()
    {brands, misses} = resolve_brands(plan.brands, catalog)

    {recipes, misses} =
      Enum.map_reduce(plan.recipes, misses, fn r, misses ->
        misses =
          if Map.has_key?(brands, key(r.brand)) or Map.has_key?(catalog.brands, key(r.brand)),
            do: misses,
            else: [{"brand", r.brand, r.where} | misses]

        {lines, misses} = Enum.map_reduce(r.lines, misses, &resolve_line(&1, &2, catalog))
        {salts, misses} = Enum.map_reduce(r.salts, misses, &resolve_salt(&1, &2, r, catalog))
        {%{r | lines: lines, salts: salts}, misses}
      end)

    case misses do
      [] ->
        {:ok, %{plan | brands: Enum.map(plan.brands, &brands[key(&1["name"])]), recipes: recipes}}

      misses ->
        {:error, {:unresolved, group(misses)}}
    end
  end

  defp group(misses) do
    misses
    |> Enum.reverse()
    |> Enum.group_by(&elem(&1, 0))
    |> Map.new(fn {kind, items} ->
      {kind,
       items
       |> Enum.group_by(&elem(&1, 1), &elem(&1, 2))
       |> Enum.map(fn {name, wheres} -> %{name: name, where: Enum.uniq(wheres)} end)
       |> Enum.sort_by(&String.downcase(&1.name))}
    end)
  end

  defp catalog do
    products =
      from(p in Product,
        where: p.active,
        preload: [:manufacturer, ingredient: [category: :parent]]
      )
      |> Repo.all()

    %{
      products: products,
      brands: Map.new(Repo.all(Brand), &{key(&1.name), &1}),
      categories: Map.new(Repo.all(BrandCategory), &{key(&1.name), &1}),
      templates:
        from(t in Template, where: is_nil(t.retired_at))
        |> Repo.all()
        |> Enum.group_by(&key(&1.name))
    }
  end

  defp resolve_brands(brands, catalog) do
    Enum.reduce(brands, {%{}, []}, fn b, {acc, misses} ->
      where = "Brand #{b["name"]}"

      {category, misses} =
        case b["category"] do
          nil ->
            {nil, misses}

          name ->
            case catalog.categories[key(name)] do
              nil -> {nil, [{"category", to_string(name), where} | misses]}
              c -> {c, misses}
            end
        end

      {template, misses} =
        case b["template"] do
          nil ->
            {nil, misses}

          name ->
            case Map.get(catalog.templates, key(name), []) do
              [t] ->
                {t, misses}

              [] ->
                {nil, [{"template", to_string(name), where} | misses]}

              _ ->
                {nil, [{"template", "#{name} (more than one active template)", where} | misses]}
            end
        end

      b = %{
        name: String.trim(b["name"]),
        data: b,
        category: category,
        template: template,
        existing: catalog.brands[key(b["name"])]
      }

      {Map.put(acc, key(b.name), b), misses}
    end)
  end

  defp resolve_line(%{section: section, data: d} = line, misses, catalog)
       when section in @hop_sections do
    hop = d["hop"]
    form = d["form"]

    candidates =
      if present?(hop) and present?(form),
        do:
          Enum.filter(catalog.products, fn p ->
            key_of(p) == "hops" and key(p.ingredient.name) == key(hop) and
              key(p.form) == key(form)
          end),
        else: []

    case candidates do
      [] ->
        {line, [{"hop", "#{hop}, #{form}", line.where} | misses]}

      [p | _] ->
        line = Map.merge(line, %{ingredient_id: p.ingredient_id, form: p.form, product: p})
        resolve_lot(line, misses, catalog)
    end
  end

  defp resolve_line(%{section: section, data: d} = line, misses, catalog) do
    maker = d["maker"]
    name = d["product"]
    label = "#{if present?(maker), do: maker, else: "(no maker)"} / #{name}"

    in_section =
      Enum.filter(catalog.products, &(fits?(&1, section) and maker?(&1, maker)))

    by_short = Enum.filter(in_section, &(key(Products.short_name(&1)) == key(name)))
    by_ingredient = Enum.filter(in_section, &(key(&1.ingredient.name) == key(name)))

    case {present?(maker) and present?(name), by_short, by_ingredient} do
      {false, _, _} ->
        {line, [{"product", label <> " (needs maker and product)", line.where} | misses]}

      {true, [p], _} ->
        resolve_lot(Map.merge(line, %{product_id: p.id, product: p}), misses, catalog)

      {true, [], [p]} ->
        resolve_lot(Map.merge(line, %{product_id: p.id, product: p}), misses, catalog)

      {true, [], []} ->
        {line, [{"product", label, line.where} | misses]}

      {true, many_short, many_ingredient} ->
        names =
          (many_short ++ many_ingredient)
          |> Enum.uniq_by(& &1.id)
          |> Enum.map_join(", ", &Products.short_name/1)

        {line, [{"product", "#{label} (more than one: #{names})", line.where} | misses]}
    end
  end

  defp resolve_lot(%{data: %{"lot" => lot}} = line, misses, _catalog) when lot not in [nil, ""] do
    number = key(lot)

    lots =
      if line.section in @hop_sections do
        from(l in IngredientLot,
          join: p in assoc(l, :product),
          where:
            l.ingredient_id == ^line.ingredient_id and p.form == ^line.form and
              fragment("lower(trim(?))", l.lot_number) == ^number,
          select: l.id
        )
      else
        from(l in IngredientLot,
          where:
            l.product_id == ^line.product_id and
              fragment("lower(trim(?))", l.lot_number) == ^number,
          select: l.id
        )
      end
      |> Repo.all()

    name = "#{lot} (#{line_name(line)})"

    case lots do
      [id] -> {Map.put(line, :lot_id, id), misses}
      [] -> {line, [{"lot", name, line.where} | misses]}
      _ -> {line, [{"lot", name <> " (more than one lot has it)", line.where} | misses]}
    end
  end

  defp resolve_lot(line, misses, _catalog), do: {line, misses}

  defp line_name(%{section: s, data: d}) when s in @hop_sections, do: "#{d["hop"]}, #{d["form"]}"
  defp line_name(%{data: d}), do: "#{d["maker"]} / #{d["product"]}"

  defp resolve_salt({salt, i}, misses, r, _catalog) do
    where = "#{r.where}, salts #{i}"
    name = salt["salt"]

    found =
      from(i in Ingredient,
        where: fragment("lower(trim(?))", i.name) == ^key(name),
        preload: [category: :parent]
      )
      |> Repo.all()
      |> Enum.filter(&Catalog.water_salts?(&1.category))

    case found do
      [ingredient] -> {{Map.put(salt, "ingredient_id", ingredient.id), i}, misses}
      _ -> {{salt, i}, [{"salt", to_string(name), where} | misses]}
    end
  end

  defp key_of(%Product{ingredient: %{category: category}}), do: Catalog.key(category)

  # The section's categories, as `Recipes` checks a line's product.
  defp fits?(p, section) do
    category = p.ingredient.category

    case section do
      "grist" ->
        key_of(p) == "grains"

      "sugar" ->
        key_of(p) in ["sugars", "fruits"]

      "spice" ->
        key_of(p) == "spices"

      "yeast" ->
        key_of(p) == "yeast"

      "process_aid" ->
        key_of(p) == "consumables" and
          String.downcase(category.name) in ["process aids", "finings"]
    end
  end

  defp maker?(%Product{manufacturer: nil}, maker), do: key(maker) == "none"
  defp maker?(%Product{manufacturer: m}, maker), do: key(m.name) == key(maker)

  ## Writing

  defp write(plan, user, replace?, dry_run?) do
    Repo.transaction(
      fn ->
        {brands, brand_report} = write_brands(plan.brands)

        results =
          Enum.map(plan.recipes, fn r ->
            brand = Map.get(brands, key(r.brand)) || existing_brand!(r.brand)
            write_recipe(r, brand, user, replace?)
          end)

        report = %{
          dry_run: dry_run?,
          replace: replace?,
          published_by: %{id: user.id, name: user.name},
          brands: brand_report,
          recipes: %{
            created: for(%{outcome: :created} = x <- results, do: x.label),
            replaced: for(%{outcome: :replaced} = x <- results, do: x.label),
            skipped: for(%{outcome: :skipped} = x <- results, do: x.label)
          },
          numbers: for(%{numbers: n} = x <- results, n != nil, do: Map.put(n, :recipe, x.label))
        }

        if dry_run?, do: Repo.rollback({:dry_run, report}), else: report
      end,
      mode: :immediate,
      timeout: :infinity
    )
    |> case do
      {:ok, report} -> {:ok, report}
      {:error, {:dry_run, report}} -> {:ok, report}
      {:error, {:invalid, errors}} -> {:error, {:invalid, errors}}
      {:error, other} -> {:error, {:invalid, [inspect(other)]}}
    end
  end

  defp write_brands(brands) do
    Enum.reduce(brands, {%{}, %{created: [], updated: [], unchanged: []}}, fn b, {acc, report} ->
      attrs = brand_attrs(b)

      case b.existing do
        nil ->
          attrs =
            Map.merge(attrs, %{"name" => b.name, "status" => b.data["status"] || "seasonal"})

          case Brewing.create_brand(attrs) do
            {:ok, brand} -> {Map.put(acc, key(b.name), brand), add(report, :created, b.name)}
            {:error, cs} -> refuse("Brand #{b.name}", cs)
          end

        brand ->
          if Brand.changeset(brand, attrs).changes == %{} do
            {Map.put(acc, key(b.name), brand), add(report, :unchanged, brand.name)}
          else
            case Brewing.update_brand(brand, attrs) do
              {:ok, brand} ->
                {Map.put(acc, key(b.name), brand), add(report, :updated, brand.name)}

              {:error, cs} ->
                refuse("Brand #{b.name}", cs)
            end
          end
      end
    end)
  end

  defp existing_brand!(name),
    do: Repo.one!(from(b in Brand, where: fragment("lower(trim(?))", b.name) == ^key(name)))

  defp add(report, kind, name), do: Map.update!(report, kind, &(&1 ++ [name]))

  defp brand_attrs(b) do
    d = b.data

    attenuation =
      case {d["attenuation_typical_pct"], d["attenuation_low_pct"], d["attenuation_high_pct"]} do
        {typical, nil, nil} when not is_nil(typical) ->
          case Decimal.cast(typical) do
            {:ok, t} ->
              %{
                "attenuation_low_pct" => Decimal.sub(t, 3),
                "attenuation_typical_pct" => t,
                "attenuation_high_pct" => Decimal.add(t, 3)
              }

            :error ->
              %{"attenuation_typical_pct" => typical}
          end

        _ ->
          Map.take(d, ~w(attenuation_low_pct attenuation_typical_pct attenuation_high_pct))
      end

    d
    |> Map.take(["target_ibu"])
    |> Map.merge(attenuation)
    |> then(fn a -> if b.category, do: Map.put(a, "category_id", b.category.id), else: a end)
    |> then(fn a ->
      if b.template, do: Map.put(a, "process_template_id", b.template.id), else: a
    end)
    |> Map.new(fn {k, v} -> {k, text(v)} end)
  end

  defp write_recipe(r, brand, user, replace?) do
    label = "#{brand.name} / #{r.name}"

    existing =
      Repo.one(
        from(x in Recipe,
          where: x.brand_id == ^brand.id and fragment("lower(?)", x.name) == ^key(r.name)
        )
      )

    cond do
      existing && not replace? ->
        %{outcome: :skipped, label: label, numbers: nil}

      true ->
        if existing, do: retire!(existing, r)
        published = create!(r, brand, user)
        c = Recipes.calc(published)

        %{
          outcome: if(existing, do: :replaced, else: :created),
          label: label,
          numbers: numbers(c, r.expected)
        }
    end
  end

  # §14 A2: replace never deletes; names are unique within a brand, so the
  # old one gives up its name.
  defp retire!(recipe, r) do
    base = "#{String.slice(recipe.name, 0, 70)} (replaced #{RockcutApi.Tasks.today()})"

    name =
      Stream.iterate(1, &(&1 + 1))
      |> Stream.map(fn
        1 -> base
        n -> "#{base} #{n}"
      end)
      |> Enum.find(fn name ->
        not Repo.exists?(
          from(x in Recipe,
            where: x.brand_id == ^recipe.brand_id and fragment("lower(?)", x.name) == ^key(name)
          )
        )
      end)

    case Recipes.update_recipe(recipe, %{"name" => name, "status" => "retired"}) do
      {:ok, _} -> :ok
      {:error, cs} -> refuse(r.where <> " (retiring the old one)", cs)
    end
  end

  defp create!(r, brand, user) do
    recipe =
      case Recipes.create_recipe(%{"brand_id" => brand.id, "name" => r.name}, user) do
        {:ok, recipe} -> recipe
        {:error, e} -> refuse(r.where, e)
      end

    [draft] = recipe.versions
    id = draft.id

    write = fn where, fun ->
      lock = Repo.get!(Version, id).lock_version

      case fun.(%{"lock_version" => lock}) do
        {:ok, _} -> :ok
        {:error, e} -> refuse(where, e)
      end
    end

    values = Map.new(r.version, fn {k, v} -> {k, text(v)} end)

    if values != %{},
      do: write.("#{r.where}, version", &Recipes.update_version(id, Map.merge(&1, values), user))

    if r.mash do
      for s <- Repo.all(from(x in Step, where: x.version_id == ^id)),
          s.type in Step.mash_types(),
          do: write.(r.where, &Recipes.delete_step(id, s.id, &1, user))

      for {step, i} <- Enum.with_index(r.mash, 1) do
        attrs = step |> drop_nils() |> Map.new(fn {k, v} -> {k, text(v)} end)
        write.("#{r.where}, mash #{i}", &Recipes.create_step(id, Map.merge(&1, attrs), user))
      end
    end

    for line <- r.lines do
      attrs = line_attrs(line)
      write.(line.where, &Recipes.create_line(id, Map.merge(&1, attrs), user))
    end

    salts =
      for {salt, _i} <- r.salts do
        salt
        |> Map.take(~w(ingredient_id mash_oz lauter_oz kettle_oz))
        |> drop_nils()
        |> Map.new(fn {k, v} -> {k, text(v)} end)
      end

    if salts != [],
      do: write.("#{r.where}, salts", &Recipes.put_salts(id, Map.put(&1, "salts", salts), user))

    lock = Repo.get!(Version, id).lock_version

    case Recipes.publish(id, "major", user, lock) do
      {:ok, published} -> published
      {:error, e} -> refuse("#{r.where}, publish", e)
    end
  end

  defp line_attrs(%{section: section, data: d} = line) do
    names =
      if section in @hop_sections,
        do: %{"ingredient_id" => line.ingredient_id, "form" => line.form},
        else: %{"product_id" => line.product_id}

    d
    |> Map.take(~w(use minutes day note bittering pitch_rate))
    |> drop_nils()
    |> Map.new(fn {k, v} -> {k, text(v)} end)
    |> Map.put_new_lazy("use", fn -> @default_use[section] end)
    |> drop_nils()
    |> Map.merge(names)
    |> Map.put("section", section)
    |> Map.merge(amount(line))
    |> then(fn a ->
      if line[:lot_id], do: Map.put(a, "preferred_lot_id", line.lot_id), else: a
    end)
  end

  # `amount_text` as typed, else the amount; both given must agree.
  defp amount(%{data: d} = line) do
    amount = d["amount"]
    typed = d["amount_text"]

    cond do
      present?(typed) and not is_nil(amount) ->
        unit = if line.section in @weighed, do: "lb", else: Products.unit(line.product)

        case {Amount.parse(typed, unit, Products.unit_label(line.product)), Decimal.cast(amount)} do
          {{:ok, %Decimal{} = parsed}, {:ok, given}} ->
            if Decimal.eq?(Decimal.round(parsed, 4), Decimal.round(given, 4)),
              do: %{"amount_text" => typed},
              else:
                Repo.rollback(
                  {:invalid,
                   [
                     "#{line.where}: amount #{text(amount)} and amount_text \"#{typed}\" " <>
                       "(#{Decimal.to_string(parsed, :normal)} #{unit}) don't agree."
                   ]}
                )

          _ ->
            %{"amount_text" => typed}
        end

      present?(typed) ->
        %{"amount_text" => typed}

      not is_nil(amount) ->
        %{"amount_text" => text(amount)}

      true ->
        %{}
    end
  end

  defp numbers(c, expected) do
    og = round_to(c.gravity.og, 2)
    ibu = round_to(c.ibu.modified_tinseth, 1)

    base = %{
      og_plato: og,
      ibu_modified_tinseth: ibu,
      srm: round_to(c.srm, 1),
      abv: round_to(c.abv, 2)
    }

    case expected do
      %{} = e ->
        Map.put(base, :expected, %{
          og_plato: e["og_plato"],
          ibu_modified_tinseth: e["ibu_modified_tinseth"]
        })

      _ ->
        base
    end
  end

  defp round_to(nil, _), do: nil
  defp round_to(n, places), do: Float.round(n * 1.0, places)

  defp refuse(where, %Changeset{} = cs),
    do: Repo.rollback({:invalid, ["#{where}: #{errors(cs)}"]})

  defp refuse(where, {:invalid, errors}) when is_map(errors),
    do: Repo.rollback({:invalid, ["#{where}: #{errors(errors)}"]})

  defp refuse(where, other), do: Repo.rollback({:invalid, ["#{where}: #{inspect(other)}"]})

  defp errors(%Changeset{} = cs) do
    cs
    |> Changeset.traverse_errors(fn {msg, opts} ->
      Enum.reduce(opts, msg, fn {k, v}, acc ->
        String.replace(acc, "%{#{k}}", to_string(inspect_value(v)))
      end)
    end)
    |> errors()
  end

  defp errors(map) when is_map(map),
    do:
      Enum.map_join(map, "; ", fn {field, msgs} ->
        "#{field} #{Enum.join(List.wrap(msgs), ", ")}"
      end)

  defp inspect_value(v) when is_binary(v) or is_number(v) or is_atom(v), do: v
  defp inspect_value(v), do: inspect(v)

  ## Printing

  @doc "The report, or the refusal, as lines of text."
  def format({:ok, report}) do
    b = report.brands
    r = report.recipes

    head =
      [
        if(report.dry_run, do: "DRY RUN: nothing was written.", else: "Imported."),
        "Published by #{report.published_by.name} (user #{report.published_by.id}).",
        "Brands created (#{length(b.created)}): #{names(b.created)}",
        "Brands updated (#{length(b.updated)}): #{names(b.updated)}",
        "Brands unchanged (#{length(b.unchanged)}): #{names(b.unchanged)}",
        "Recipes created (#{length(r.created)}): #{names(r.created)}",
        "Recipes replaced (#{length(r.replaced)}): #{names(r.replaced)}",
        "Recipes skipped (#{length(r.skipped)}): #{names(r.skipped)}"
      ]

    rows =
      for n <- report.numbers do
        "  #{n.recipe}: OG #{n.og_plato} °P, IBU #{n.ibu_modified_tinseth} (Modified Tinseth), " <>
          "SRM #{n.srm}, ABV #{n.abv} %" <> expected(n)
      end

    Enum.join(head ++ if(rows == [], do: [], else: ["Numbers (per turn):" | rows]), "\n")
  end

  def format({:error, {:unresolved, groups}}) do
    lines =
      for {kind, items} <- Enum.sort(groups),
          item <- items do
        "  #{kind}: #{item.name} (#{Enum.join(item.where, "; ")})"
      end

    Enum.join(["Nothing was written. These names don't resolve:" | lines], "\n")
  end

  def format({:error, {:invalid, errors}}),
    do: Enum.join(["Nothing was written:" | Enum.map(errors, &"  #{&1}")], "\n")

  defp expected(%{expected: e} = n) do
    og = e.og_plato && " · expected OG #{e.og_plato} (#{diff(n.og_plato, e.og_plato)})"

    ibu =
      e.ibu_modified_tinseth &&
        ", IBU #{e.ibu_modified_tinseth} (#{diff(n.ibu_modified_tinseth, e.ibu_modified_tinseth)})"

    "#{og}#{ibu}"
  end

  defp expected(_), do: ""

  defp diff(got, want) when is_number(got) and is_number(want) do
    d = Float.round((got - want) * 1.0, 2)
    if d >= 0, do: "+#{d}", else: "#{d}"
  end

  defp diff(_, _), do: "?"

  defp names([]), do: "none"
  defp names(list), do: Enum.join(list, ", ")

  ## Little helpers

  defp key(nil), do: nil
  defp key(text), do: text |> to_string() |> String.trim() |> String.downcase()

  defp present?(v), do: is_binary(v) and String.trim(v) != ""

  defp drop_nils(map), do: Map.reject(map, fn {_, v} -> is_nil(v) end)

  defp text(v) when is_float(v), do: Float.to_string(v)
  defp text(v) when is_integer(v), do: Integer.to_string(v)
  defp text(%Decimal{} = v), do: Decimal.to_string(v, :normal)
  defp text(v), do: v

  defp plural(word, 1), do: word
  defp plural(word, _), do: word <> "s"
end
