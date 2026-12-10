defmodule RockcutApi.Recipes.BrewLog do
  @moduledoc """
  D68 spec §7: everything the printed Brew Log shows for one version and one
  turn (1–3), from `Recipes.Calc` and the expected lots, already rounded and
  worded, so the sheet (Stop 4) does no math. Numbers follow §2.18: volumes
  2 decimals, efficiency 1, gravity (°P) 1, IBU and SRM 1, pounds at least 1
  (more when the line has more), salts in oz the same.

  The answer:

    * `header`: `recipe`, `version` ("1.0" or the draft's name), `draft`,
      `based_on` (a draft's base, "1.0" or a draft's name), `based_on_draft`
      (that base is a draft), `based_on_published` (then its nearest
      published version; Stop 7 gap 15), `based_on_recipe` and
      `based_on_published_recipe` (Stop 7c gap 28: that base's recipe when
      it's another recipe, as a copy's is), `turn`, `yield` ("7.00 bbl"),
      `efficiency` ("75.0%"), `og`, `eog` ("12.4 °P"), `ibu`, `ibu_target`,
      `ibu_equation` ("Modified Tinseth"), `srm`, `srm_target`, `abv`,
      `notes` (the version's, for the Notes box; Stop 4).
    * `salts`: `[%{name, mash, lauter, kettle}]` (oz); `water`:
      `[%{ion, ppm}]` (Ca, Mg, Na, CO₃, HCO₃, SO₄, Cl).
    * `grist`: `[%{malt, lot, lb, extract}]` (`extract`: the expected lot's
      extract % FGDB, else the product's); `total_grist` (lb).
    * `additions`: kettle and fermenter additions (sugar and fruit, process
      aids, spices), `[%{item, unit, amount, when}]`.
    * `hops`: `[%{lot, hop, lb, when}]` (`lot`: the expected lots and alpha,
      "H-1 · 12.0% AA"; `when`: "60 min", "Whirlpool", "Hop stand", "DH day 7").
    * `kettle_fill`: the bbl rows, 3 to ceil(preboil).
    * `steps`: in order, each `%{kind: "time" | "reading", label, target,
      split}`. A time row is when something happened (bold, left); a
      reading row a value (indented); `split` true when two readings share
      the row (gravity / pH). `target` is the printed target or nil.
  """
  alias RockcutApi.BrewerySettings
  alias RockcutApi.Recipes.{Calc, CalcInput, Version}

  @equations %{
    "rc_2026" => "RC 2026",
    "tinseth" => "Tinseth",
    "modified_tinseth" => "Modified Tinseth"
  }

  @sections ~w(grist sugar hop_brew_day hop_dry process_aid spice yeast)

  @ions [
    {"ca", "Ca"},
    {"mg", "Mg"},
    {"na", "Na"},
    {"co3", "CO₃"},
    {"hco3", "HCO₃"},
    {"so4", "SO₄"},
    {"cl", "Cl"}
  ]

  @doc "The Brew Log for `version` (preloaded as `Recipes.get_version/1` does) and `turn`."
  def build(%Version{} = v, turn) do
    input = CalcInput.build(v)
    c = Calc.calculate(input)
    inputs = Map.new(input.lines, &{&1.id, &1})

    # §2.13: the editor's section order, then each section's own.
    lines =
      v.lines
      |> Enum.sort_by(
        &{Enum.find_index(@sections, fn s -> s == &1.section end), &1.position, &1.id}
      )
      |> Enum.map(&{&1, Map.get(inputs, &1.id), Enum.find(c.lines, fn l -> l.id == &1.id end)})

    s = BrewerySettings.get()
    brand = v.recipe.brand

    %{
      header: header(v, c, brand, turn),
      salts:
        for salt <- v.salts do
          %{
            name: salt.ingredient.name,
            mash: oz(salt.mash_oz),
            lauter: oz(salt.lauter_oz),
            kettle: oz(salt.kettle_oz)
          }
        end,
      water: for({key, label} <- @ions, do: %{ion: label, ppm: fixed(c.ions[key], 0)}),
      grist: grist(lines),
      total_grist:
        lb(Enum.sum(for {l, _, out} <- lines, l.section == "grist", do: out.lb || 0.0)),
      additions: additions(lines),
      hops: hops(lines),
      kettle_fill: Enum.to_list(3..max(3, ceil(c.volumes.preboil))),
      steps: steps(v, c, lines, s)
    }
  end

  defp other_recipe(%Version{recipe_id: id}, %Version{recipe_id: id}), do: nil
  defp other_recipe(%Version{recipe_id: id}, _v), do: RockcutApi.Recipes.recipe_name(id)

  defp header(v, c, brand, turn) do
    based_on = v.status == "draft" && v.based_on && Version.display_label(v.based_on)
    # Gap 15: a draft copied from a draft names that draft and its published base.
    from_draft = based_on && v.based_on.status == "draft"
    published = from_draft && RockcutApi.Recipes.based_on_published(v)

    %{
      recipe: v.recipe.name,
      # D67 §9.2: "1.2 · Citra short".
      version: Version.display_label(v),
      draft: v.status == "draft",
      based_on: based_on || nil,
      based_on_draft: !!from_draft,
      based_on_published: (published && Version.label(published)) || nil,
      # Stop 7c (gap 28): a base in another recipe (a copy's) names it.
      based_on_recipe: based_on && other_recipe(v.based_on, v),
      based_on_published_recipe: published && other_recipe(published, v),
      turn: turn,
      yield: "#{fixed(c.volumes.target_yield, 2)} bbl",
      efficiency: "#{fixed(num(v.mash_efficiency_pct), 1)}%",
      og: plato(c.gravity.og),
      eog: plato(c.gravity.eog),
      ibu: fixed(c.ibu.default, 1),
      ibu_target: brand.target_ibu && fixed(num(brand.target_ibu), 1),
      ibu_equation: Map.get(@equations, c.ibu.equation, c.ibu.equation),
      srm: fixed(c.srm, 1),
      srm_target: brand.target_srm && fixed(num(brand.target_srm), 1),
      abv: c.abv && "#{fixed(c.abv, 1)}%",
      notes: v.notes
    }
  end

  defp grist(lines) do
    for {l, input, out} <- lines, l.section == "grist" do
      %{
        malt: product_name(l),
        lot: lots(input),
        lb: lb(out.lb, l.amount),
        extract: input.extract_fgdb && "#{fixed(input.extract_fgdb, 1)}%"
      }
    end
  end

  defp additions(lines) do
    for {l, _input, out} <- lines,
        l.section in ["sugar", "process_aid", "spice"],
        l.use in ["kettle", "flame_out", "whirlpool", "fermenter", "mash"] do
      amount =
        cond do
          l.auto and out.auto_amount -> plain(out.auto_amount, 2)
          l.section == "sugar" -> lb(out.lb, l.amount)
          l.amount -> plain(num(l.amount), 4)
          true -> nil
        end

      %{item: product_name(l), unit: unit_word(l), amount: amount, when: addition_when(l)}
    end
  end

  defp addition_when(%{use: "kettle", minutes: m}) when not is_nil(m),
    do: "#{plain(num(m), 1)} min"

  defp addition_when(%{use: "kettle"}), do: "Kettle"
  defp addition_when(%{use: "flame_out"}), do: "Flame out"
  defp addition_when(%{use: "whirlpool"}), do: "Whirlpool"
  defp addition_when(%{use: "mash"}), do: "Mash"
  defp addition_when(%{use: "fermenter", day: d}) when not is_nil(d), do: "Day #{d}"
  defp addition_when(%{use: "fermenter"}), do: "Fermenter"

  # D67 §9.1: First Wort rows first, before the boil additions.
  defp hops(lines) do
    {first_wort, rest} =
      lines
      |> Enum.filter(fn {l, _, _} -> l.section in ["hop_brew_day", "hop_dry"] end)
      |> Enum.split_with(fn {l, _, _} ->
        l.section == "hop_brew_day" and l.use == "first_wort"
      end)

    for {l, input, out} <- first_wort ++ rest do
      %{
        lot: hop_lot(input),
        hop: "#{l.ingredient && l.ingredient.name} #{l.form}",
        lb: lb(out.lb, l.amount),
        when: hop_when(l)
      }
    end
  end

  defp hop_when(%{section: "hop_dry", day: d}) when not is_nil(d), do: "DH day #{d}"
  defp hop_when(%{section: "hop_dry"}), do: "DH"
  # Stop 4 fix 2: no minutes yet is a blank When; a real 0 prints "0 min".
  defp hop_when(%{use: "first_wort"}), do: "First Wort (in the kettle during lauter)"
  defp hop_when(%{use: "boil", minutes: nil}), do: nil
  defp hop_when(%{use: "boil", minutes: m}), do: "#{plain(num(m), 1)} min"
  defp hop_when(%{use: "whirlpool"}), do: "Whirlpool"
  defp hop_when(%{use: "hop_stand"}), do: "Hop stand"

  defp hop_lot(nil), do: nil

  defp hop_lot(input) do
    lots = lots(input)
    alpha = input[:alpha_pct] && "#{fixed(input.alpha_pct, 1)}% AA"
    short = input[:expected] && input.expected.short && "short"
    [lots, alpha, short] |> Enum.reject(&(&1 in [nil, false, ""])) |> Enum.join(" · ")
  end

  defp lots(%{expected: %{lots: lots}}) when is_list(lots),
    do: lots |> Enum.map(& &1.lot_number) |> Enum.reject(&is_nil/1) |> Enum.join(", ")

  defp lots(_), do: nil

  ## Steps (§7)

  defp steps(v, c, lines, s) do
    mash = Enum.filter(v.steps, &(&1.type in ["infusion_rest", "mash_step"]))
    vorlauf = Enum.find(v.steps, &(&1.type == "vorlauf"))
    lauter = Enum.find(v.steps, &(&1.type == "lauter"))
    last_rest = List.last(mash)
    hop_stand? = c.hop_stand
    at = fn uses -> additions_at(lines, uses) end

    # Stop 4 fix 1: the values the editor and Calc use, never the kept
    # step's whirl + rest sum: the whirl minutes (the hop stand's with a
    # hop stand) and the rest in effect (version → brand → settings).
    # D67 §9.1: a First Wort hop goes in the kettle as the lauter starts.
    [
      time("Mash-in"),
      reading("Strike temp / pH", nil, true)
    ] ++
      Enum.flat_map(Enum.with_index(mash), fn {step, i} ->
        label = if step.type == "mash_step", do: "Mash step", else: "Rest"

        [time(label, minutes(step.minutes)), reading("Temp", temp(step.temp_f))] ++
          if(i > 0, do: [reading("Rest pH")], else: [])
      end) ++
      if(vorlauf, do: [time("Vorlauf", minutes(vorlauf.minutes))], else: []) ++
      [time("Lauter start")] ++
      at.(["first_wort"]) ++
      [
        reading("Mash temp", last_rest && temp(last_rest.temp_f)),
        reading("First gravity / pH", nil, true),
        time("Lauter end", lauter && minutes(lauter.minutes)),
        reading("Max temp", lauter && temp(lauter.temp_f)),
        reading("Last gravity / pH", nil, true),
        reading("Kettle temp"),
        time("Boil", minutes(v.boil_min)),
        reading("Kettle vol", "#{fixed(c.volumes.preboil, 2)} bbl"),
        reading("Preboil gravity / pH", plato(c.gravity.preboil), true)
      ] ++
      at.(["kettle", "boil"]) ++
      [time("Flame out"), reading("Kettle vol", "#{fixed(c.volumes.end_of_boil, 2)} bbl")] ++
      at.(["flame_out"]) ++
      if(hop_stand?,
        do:
          [
            time("Hop stand", minutes(s.hop_stand_cooling_min)),
            reading("Hop stand temp", temp(s.hop_stand_temp_f))
          ] ++ at.(["hop_stand"]),
        else: []
      ) ++
      [
        time(
          "Whirlpool",
          minutes(if hop_stand?, do: s.hop_stand_whirl_min, else: s.whirlpool_whirl_min)
        ),
        time(
          "Whirl rest",
          minutes(if hop_stand?, do: c.hop_stand_rest_min, else: c.whirlpool_rest_min)
        )
      ] ++
      at.(["whirlpool"]) ++
      [
        time("Knockout start"),
        reading("OG / Knockout pH", plato(c.gravity.og), true),
        time("Knockout end"),
        time("Pitch #{yeast_name(lines)}", "#{fixed(c.yeast.slurry_lb, 1)} lb")
      ] ++
      at.(["fermenter"]) ++
      [
        reading("HeatX temp"),
        reading("Ferm temp", c.knockout_temp_f && temp(c.knockout_temp_f)),
        reading("Set temp", v.ferm_temp_f && temp(v.ferm_temp_f))
      ]
  end

  defp additions_at(lines, uses) do
    for {l, _input, out} <- lines,
        l.section in ["sugar", "process_aid", "spice", "hop_brew_day"],
        l.use in uses do
      amount =
        cond do
          l.auto and out.auto_amount -> "#{plain(out.auto_amount, 2)} #{unit_word(l)}"
          l.section in ["sugar", "hop_brew_day"] -> with_unit(lb(out.lb, l.amount), "lb")
          l.amount -> "#{plain(num(l.amount), 4)} #{unit_word(l)}"
          true -> nil
        end

      name =
        if l.section == "hop_brew_day",
          do: "#{l.ingredient.name} #{l.form}",
          else: product_name(l)

      reading(name, amount)
    end
  end

  # Stop 4 fix 3: an `each` product prints its pack word ("tablets"), as
  # D65's screens do (`Products.unit_label/1`).
  defp unit_word(%{unit: "each", product: %RockcutApi.Ingredients.Product{} = p}),
    do: RockcutApi.Ingredients.Products.unit_label(p)

  defp unit_word(%{unit: unit}), do: unit

  # A line with no amount yet prints a blank target, not a bare unit.
  defp with_unit(nil, _unit), do: nil
  defp with_unit(n, unit), do: "#{n} #{unit}"

  defp yeast_name(lines) do
    case Enum.find(lines, fn {l, _, _} -> l.section == "yeast" end) do
      {l, _, _} -> product_name(l)
      nil -> "yeast"
    end
  end

  defp time(label, target \\ nil), do: %{kind: "time", label: label, target: target, split: false}

  defp reading(label, target \\ nil, split \\ false),
    do: %{kind: "reading", label: label, target: target, split: split}

  defp minutes(nil), do: nil
  defp minutes(m), do: "#{plain(num(m), 1)} min"

  defp temp(nil), do: nil
  defp temp(t), do: "#{plain(num(t), 1)} °F"

  defp plato(nil), do: nil
  defp plato(p), do: "#{fixed(p, 1)} °P"

  # Grain by its maker and grain ("Rahr 2-Row", the sheet's Malt column);
  # every other product by its ingredient (and its own product name, if any).
  defp product_name(%{section: "grist", product: %{} = p}),
    do: RockcutApi.Ingredients.Products.display_name(p)

  defp product_name(%{product: %{ingredient: %{name: name}} = p}),
    do: Enum.join(Enum.reject([name, p.name], &is_nil/1), " ")

  defp product_name(_), do: nil

  ## Numbers

  # Pounds: at least 1 decimal, more when the line was typed with more (§2.18).
  defp lb(nil), do: nil
  defp lb(n), do: fixed(n, 1)

  defp lb(nil, _amount), do: nil

  defp lb(n, %Decimal{} = amount) do
    places = max(1, min(4, -amount.exp))
    fixed(n, places)
  end

  defp lb(n, _), do: lb(n)

  defp oz(%Decimal{} = d), do: if(Decimal.eq?(d, 0), do: nil, else: lb(Decimal.to_float(d), d))

  defp fixed(nil, _), do: nil
  defp fixed(n, places), do: :erlang.float_to_binary(n * 1.0, decimals: places)

  # No trailing zeros: 60.0 → "60", 0.25 → "0.25".
  defp plain(n, places) do
    n
    |> Kernel.*(1.0)
    |> Float.round(places)
    |> :erlang.float_to_binary(decimals: places)
    |> then(fn t ->
      if t =~ ".", do: t |> String.trim_trailing("0") |> String.trim_trailing("."), else: t
    end)
  end

  defp num(%Decimal{} = d), do: Decimal.to_float(d)
  defp num(n), do: n * 1.0
end
