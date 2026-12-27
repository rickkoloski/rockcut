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
      `efficiency` ("75.0%"), `og`, `eog` ("12.4", °P: D72 Stop 6e, the label
      says it), `eog_target` (the brand's), `ibu`, `ibu_target`,
      `ibu_equation` ("Modified Tinseth"), `srm`, `srm_target`, `abv`,
      `notes` (the version's, for the Notes box; Stop 4).
    * `salts`: `[%{salt_id, name, mash, lauter, kettle}]` (oz); `water`:
      `[%{ion, ppm}]` (Ca, Mg, Na, CO₃, HCO₃, SO₄, Cl).
    * `grist`: `[%{malt, lot, lb, extract}]` (`extract`: the expected lot's
      extract % FGDB, else the product's); `total_grist` (lb).
    * `additions`: kettle and fermenter additions (sugar and fruit, process
      aids, spices), `[%{item, unit, amount, when}]` (`when`: "Kettle • 15 min",
      "Ferm • day 6", `addition_when/1`).
    * `hops`: `[%{lot, hop, lb, when, calc_ibu}]` (`lot`: the expected lots and
      alpha, "H-1 · 12.0%"; `hop`: the name and the short form, "Citra T90",
      `hop_name/2`; `when`: "60 min", "Whirlpool", "Hop stand", "DH
      day 7"; `calc_ibu` the line's IBU as calculated, none for dry hops);
      `hop_total_lb`, dry hops included (D72 Stop 6e §4).
    * `kettle_fill`: the bbl rows, 3 to ceil(preboil).
    * `steps`: in order, each `%{kind: "time" | "reading", label, target,
      split}`. A time row is when something happened (bold, left); a
      reading row a value (indented); `split` true when two readings share
      the row (gravity / pH, a rest's Temp / pH: D72 Stop 6e). `target` is
      the printed target or nil. No addition rows (D72 Stop 6e §6: the
      left-hand tables hold the amounts).

  The header's figures are `opts[:input]`'s calc (a batch turn's: the turn
  as planned, D72 Stop 6e §1); the water, the kettle fill and the steps'
  targets are the targets' (`opts[:recipe]`, `opts[:recipe_input]`).
  """

  alias RockcutApi.NumberText
  alias RockcutApi.BrewerySettings
  alias RockcutApi.Recipes.{Calc, CalcInput, Ledger, Version}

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

  @doc """
  The Brew Log for `version` (preloaded as `Recipes.get_version/1` does) and
  `turn`. `opts[:target_exclude]`: line ids left out of the targets (the
  header's OG, IBU, SRM and ABV, the water, the kettle fill and the steps'
  targets and pitch) but listed with their amounts: a turn's lines added on
  brew day (D66 local QA gap 15: an accepted sugar makes up a shortfall, it
  doesn't raise the target). `opts[:input]`: a function over the Calc input.
  """
  def build(%Version{} = v, turn, opts \\ []) do
    # D66 local QA gap 12: `opts[:input]` adjusts the Calc input (a turn's
    # lot specs as recorded, `Production.TurnCalc.with_recorded/2`).
    input = CalcInput.build(v) |> then(opts[:input] || (& &1))
    c = Calc.calculate(input)
    exclude = opts[:target_exclude] || MapSet.new()

    # D72 Stop 6b gap 14: `opts[:recipe]`, the version the targets come from
    # (a turn's lines without its own changes), when it isn't `v`.
    # D72 Stop 6d gap 29: `opts[:recipe_input]` adjusts the targets' input
    # instead of `opts[:input]` (the recipe's lots, not the lots drawn).
    tinput =
      case {opts[:recipe], opts[:recipe_input]} do
        {nil, nil} -> input
        {r, f} -> CalcInput.build(r || v) |> then(f || opts[:input] || (& &1))
      end

    target =
      if Enum.empty?(exclude) and tinput == input,
        do: c,
        else:
          Calc.calculate(%{
            tinput
            | lines: Enum.reject(tinput.lines, &MapSet.member?(exclude, &1.id))
          })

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
      # D72 Stop 6e §1 (Matt, 2026-12-23): the header's calc figures are the turn as
      # planned (`c`: its Changes, its lines added on brew day, the lots of `opts[:input]`),
      # not the recipe's targets.
      header: header(v, c, brand, turn),
      salts:
        for salt <- v.salts do
          %{
            salt_id: salt.id,
            name: salt.ingredient.name,
            mash: oz(salt.mash_oz),
            lauter: oz(salt.lauter_oz),
            kettle: oz(salt.kettle_oz)
          }
        end,
      water: for({key, label} <- @ions, do: %{ion: label, ppm: fixed(target.ions[key], 0)}),
      grist: grist(lines),
      total_grist:
        lb(Enum.sum(for {l, _, out} <- lines, l.section == "grist", do: out.lb || 0.0)),
      additions: additions(lines),
      hops: hops(lines, c),
      # D72 Stop 6e §4: the hops' weight (dry hops too) for the Totals row.
      hop_total_lb: hop_total_lb(lines),
      kettle_fill: Enum.to_list(3..max(3, ceil(target.volumes.preboil))),
      steps: steps(v, target, lines, s, opts[:pitch])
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
      # D72 Stop 6e §2: the label says °P, so the numbers don't.
      og: fixed(c.gravity.og, 1),
      eog: fixed(c.gravity.eog, 1),
      eog_target: Map.get(brand, :target_eog) && fixed(num(brand.target_eog), 1),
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
        line_id: l.id,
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

      %{
        line_id: l.id,
        item: product_name(l),
        unit: unit_word(l),
        amount: amount,
        when: addition_when(l)
      }
    end
  end

  @doc """
  D72 Stop 6e §5 (Matt): an addition's When, where and when together from the
  recipe's "Min or day": "Kettle • 15 min", "Ferm • day 6"; "Kettle" or
  "Ferm" with no time; "Flame out", "Whirlpool", "Mash".
  """
  def addition_when(%{use: "kettle", minutes: m}) when not is_nil(m),
    do: "Kettle • #{plain(num(m), 1)} min"

  def addition_when(%{use: "kettle"}), do: "Kettle"
  def addition_when(%{use: "flame_out"}), do: "Flame out"
  def addition_when(%{use: "whirlpool"}), do: "Whirlpool"
  def addition_when(%{use: "mash"}), do: "Mash"

  def addition_when(%{use: "fermenter", day: d}) when not is_nil(d),
    do: "Ferm • day #{plain(num(d), 1)}"

  def addition_when(%{use: "fermenter"}), do: "Ferm"
  def addition_when(_), do: nil

  # D67 §9.1: First Wort rows first, before the boil additions.
  # D72 Stop 6e §4: `calc_ibu`, the line's IBU as planned (the sheet's calc,
  # `c`); dry hops have none.
  defp hops(lines, c) do
    key = String.to_existing_atom(c.ibu.equation)

    {first_wort, rest} =
      lines
      |> Enum.filter(fn {l, _, _} -> l.section in ["hop_brew_day", "hop_dry"] end)
      |> Enum.split_with(fn {l, _, _} ->
        l.section == "hop_brew_day" and l.use == "first_wort"
      end)

    for {l, input, out} <- first_wort ++ rest do
      %{
        line_id: l.id,
        lot: hop_lot(input),
        hop: hop_name(l.ingredient && l.ingredient.name, l.form),
        # D72 Stop 7b gap 6: the form at the end of `hop`, so the sheet shortens the name, never the form.
        hop_form: l.form && short_form(l.form),
        lb: lb(out.lb, l.amount),
        when: hop_when(l),
        calc_ibu: out.ibu && fixed(out.ibu[key], 1)
      }
    end
  end

  @doc """
  D72 Stop 6e §4: a total's places from its rows as printed ("1.0", "0.25"):
  the most any row has, at least 1, at most 4.
  """
  def text_places(texts) do
    texts
    |> Enum.map(fn
      t when is_binary(t) ->
        case String.split(t, ".") do
          [_, frac] -> String.length(frac)
          _ -> 0
        end

      _ ->
        0
    end)
    |> Enum.max(fn -> 1 end)
    |> max(1)
    |> min(4)
  end

  defp hop_total_lb(lines) do
    hops = for {l, _, out} <- lines, l.section in ["hop_brew_day", "hop_dry"], do: {l, out}

    if hops == [],
      do: nil,
      else:
        fixed(
          Enum.sum(for({_, out} <- hops, do: out.lb || 0.0)),
          text_places(for {l, out} <- hops, do: lb(out.lb, l.amount))
        )
  end

  @doc """
  D72 Stop 6e lead decisions 1 (Matt, 2026-12-23): on the Brew Log only, a
  hop's form short so a long name fits its cell: "T90 Pellet" → "T90" (T90 is
  always pellet), "Whole leaf" → "Leaf"; "Cryo" (and "Extract") as they are.
  The form stays "T90 Pellet" everywhere else.
  """
  def short_form("T90 Pellet"), do: "T90"
  def short_form("Whole leaf"), do: "Leaf"
  def short_form(form), do: form

  @doc "A hop's name on the Brew Log: \"Hallertau Mittelfrüh T90\" (`short_form/1`)."
  def hop_name(name, form),
    do: [name, form && short_form(form)] |> Enum.reject(&(&1 in [nil, ""])) |> Enum.join(" ")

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
    # D72 Stop 6e lead decisions 1 (Matt): no "AA", the header says "Lot / AA".
    alpha = input[:alpha_pct] && "#{fixed(input.alpha_pct, 1)}%"
    short = input[:expected] && input.expected.short && "short"
    [lots, alpha, short] |> Enum.reject(&(&1 in [nil, false, ""])) |> Enum.join(" · ")
  end

  defp lots(%{expected: %{lots: lots}}) when is_list(lots),
    do: lots |> Enum.map(& &1.lot_number) |> Enum.reject(&is_nil/1) |> Enum.join(", ")

  defp lots(_), do: nil

  ## Steps (§7)

  # D72 7093: `pitch` is the weight to pitch as `Ledger.pitch_text/1` words
  # it (the batch's source); a recipe's own sheet has none: Selection needed.
  defp steps(v, c, lines, s, pitch \\ nil) do
    mash = Enum.filter(v.steps, &(&1.type in ["infusion_rest", "mash_step"]))
    vorlauf = Enum.find(v.steps, &(&1.type == "vorlauf"))
    lauter = Enum.find(v.steps, &(&1.type == "lauter"))
    last_rest = List.last(mash)
    hop_stand? = c.hop_stand
    # D72 Stop 6e §6 (Matt): no addition rows in the steps (`lines` only names the
    # yeast); what went in is on the left.

    # Stop 4 fix 1: the values the editor and Calc use, never the kept
    # step's whirl + rest sum: the whirl minutes (the hop stand's with a
    # hop stand) and the rest in effect (version → brand → settings).
    # D67 §9.1: a First Wort hop goes in the kettle as the lauter starts.
    # D66 Stop 3: each time and reading row names its reading key(s)
    # (`keys`), the turn screen's and `reading_spec/1`'s.
    [
      time("mash_in", "Mash-in"),
      reading(["strike_temp", "strike_ph"], "Strike temp / pH", nil, true)
    ] ++
      Enum.flat_map(Enum.with_index(mash, 1), fn {step, i} ->
        label = if step.type == "mash_step", do: "Mash step", else: "Rest"

        # D72 Stop 6e §6 (Matt): one Temp / pH row per rest, the first rest's too
        # (D68 §7 had Rest pH after the first only).
        [
          time("rest_#{i}", label, minutes(step.minutes)),
          reading(["rest_#{i}_temp", "rest_#{i}_ph"], "Temp / pH", temp(step.temp_f), true)
        ]
      end) ++
      if(vorlauf, do: [time("vorlauf", "Vorlauf", minutes(vorlauf.minutes))], else: []) ++
      [time("lauter_start", "Lauter start")] ++
      [
        reading(["mash_temp"], "Mash temp", last_rest && temp(last_rest.temp_f)),
        reading(["first_gravity", "first_ph"], "First gravity / pH", nil, true),
        time("lauter_end", "Lauter end", lauter && minutes(lauter.minutes)),
        reading(["max_temp"], "Max temp", lauter && temp(lauter.temp_f)),
        reading(["last_gravity", "last_ph"], "Last gravity / pH", nil, true),
        reading(["kettle_temp"], "Kettle temp"),
        time("boil", "Boil", minutes(v.boil_min)),
        reading(["preboil_volume"], "Kettle vol", bbl_text(c.volumes.preboil)),
        reading(
          ["preboil_gravity", "preboil_ph"],
          "Preboil gravity / pH",
          plato(c.gravity.preboil),
          true
        )
      ] ++
      [
        time("flame_out", "Flame out"),
        reading(["kettle_volume"], "Kettle vol", bbl_text(c.volumes.end_of_boil))
      ] ++
      if(hop_stand?,
        do: [
          time("hop_stand", "Hop stand", minutes(s.hop_stand_cooling_min)),
          reading(["hop_stand_temp"], "Hop stand temp", temp(s.hop_stand_temp_f))
        ],
        else: []
      ) ++
      [
        time(
          "whirlpool",
          "Whirlpool",
          minutes(if hop_stand?, do: s.hop_stand_whirl_min, else: s.whirlpool_whirl_min)
        ),
        time(
          "whirl_rest",
          "Whirl rest",
          minutes(if hop_stand?, do: c.hop_stand_rest_min, else: c.whirlpool_rest_min)
        )
      ] ++
      [
        time("knockout_start", "Knockout start"),
        reading(["og", "knockout_ph"], "OG / Knockout pH", plato(c.gravity.og), true),
        time("knockout_end", "Knockout end"),
        time(
          "pitch",
          "Pitch #{(is_map(pitch) && pitch[:name]) || yeast_name(lines)}",
          pitch_text(pitch)
        )
      ] ++
      [
        reading(["heatx_temp"], "HeatX temp"),
        reading(["ferm_temp"], "Ferm temp", c.knockout_temp_f && temp(c.knockout_temp_f)),
        reading(["set_temp"], "Set temp", v.ferm_temp_f && temp(v.ferm_temp_f))
      ]
  end

  ## Reading keys (D66 Stop 3, §5.4, decision 12, L11)

  # Each key's kind, by exact key or pattern. The sheet's rows above name
  # these keys; the extra keys are D66's (decision 12) and the kettle fill
  # rows (L11). Gravity is stored as SG, temperatures °F, volumes bbl.
  @time_keys ~w(mash_in vorlauf lauter_start lauter_end boil flame_out hop_stand whirlpool
                whirl_rest knockout_start knockout_end pitch)
  @gravity_keys ~w(first_gravity last_gravity preboil_gravity flame_out_gravity og)
  @temp_keys ~w(strike_temp mash_temp max_temp kettle_temp hop_stand_temp heatx_temp ferm_temp
                set_temp)
  @ph_keys ~w(strike_ph first_ph last_ph preboil_ph post_boil_ph knockout_ph)
  @volume_keys ~w(preboil_volume kettle_volume knockout_volume)

  @max_rests 20
  # L8: a recipe-less turn's kettle fill rows before a pre-boil volume is in.
  @recipe_less_fill_bbl 9
  @max_fill_bbl 100

  @units %{time: "time", gravity: "sg", temp: "f", ph: "ph", volume: "bbl"}

  @doc """
  A reading key's kind and unit: `{:ok, %{kind, unit}}` (`kind` `:time`,
  `:gravity` (SG), `:temp` (°F), `:ph` or `:volume` (bbl)), or `:error` for
  a key that isn't one. The keys: the sheet's time and reading rows
  (`rest_<n>`, `rest_<n>_temp`, `rest_<n>_ph` per mash step), plus
  `flame_out_gravity`, `post_boil_ph`, `knockout_volume` and the kettle
  fill rows `fill_<bbl>_{grant_ph, grant_gravity, kettle_ph, kettle_gravity}`.
  """
  def reading_spec(key) when is_binary(key) do
    case kind(key) do
      nil -> :error
      kind -> {:ok, %{kind: kind, unit: @units[kind]}}
    end
  end

  def reading_spec(_), do: :error

  defp kind(key) when key in @time_keys, do: :time
  defp kind(key) when key in @gravity_keys, do: :gravity
  defp kind(key) when key in @temp_keys, do: :temp
  defp kind(key) when key in @ph_keys, do: :ph
  defp kind(key) when key in @volume_keys, do: :volume

  defp kind(key) do
    cond do
      m = Regex.run(~r/\Arest_(\d{1,2})(_temp|_ph)?\z/, key) ->
        [_, n | rest] = m
        i = String.to_integer(n)

        if i in 1..@max_rests,
          do:
            (case rest do
               [] -> :time
               ["_temp"] -> :temp
               ["_ph"] -> :ph
             end)

      m = Regex.run(~r/\Afill_(\d{1,3})_(grant|kettle)_(ph|gravity)\z/, key) ->
        [_, n, _where, what] = m

        if String.to_integer(n) in 3..@max_fill_bbl,
          do: if(what == "ph", do: :ph, else: :gravity)

      true ->
        nil
    end
  end

  @doc "The kettle fill rows' bbl (L11): from the 3rd to ceil(pre-boil volume)."
  def kettle_fill_bbls(preboil_bbl) when is_number(preboil_bbl),
    do: Enum.to_list(3..max(3, min(ceil(preboil_bbl), @max_fill_bbl)))

  def kettle_fill_bbls(_), do: [3]

  # L8: what a turn with no recipe brews to: one rest, a vorlauf and a
  # lauter, a hop stand, and no values (so no targets).
  defp recipe_less_stand_in do
    v = %Version{
      steps: [
        %RockcutApi.Recipes.Step{type: "infusion_rest"},
        %RockcutApi.Recipes.Step{type: "vorlauf"},
        %RockcutApi.Recipes.Step{type: "lauter"}
      ]
    }

    c = %{
      volumes: %{preboil: nil, end_of_boil: nil, wort_to_fermenter: nil},
      gravity: %{preboil: nil, og: nil, end_of_boil: nil, preboil_sg: nil, og_sg: nil},
      hop_stand: true,
      hop_stand_rest_min: nil,
      whirlpool_rest_min: nil,
      knockout_temp_f: nil
    }

    {v, c}
  end

  @doc """
  D66 Stop 5 (Matt, LEAD 3): the Brew Log of a turn with no recipe. The same
  one-page sheet, with the recipe's targets blank: the header names no
  recipe (`recipe_less: true`), no salts, the water's ions blank, no grist,
  additions or hops (the turn's own added lines go in when it's filled,
  `Production.TurnBrewLog`), the kettle fill rows to 9 bbl, and the steps of
  `reading_rows(nil, …)` (one rest, a vorlauf, a lauter, a hop stand) with no
  targets.
  """
  def recipe_less(turn) do
    {v, c} = recipe_less_stand_in()
    s = BrewerySettings.get()

    blank = %{
      s
      | hop_stand_cooling_min: nil,
        hop_stand_temp_f: nil,
        hop_stand_whirl_min: nil,
        whirlpool_whirl_min: nil
    }

    %{
      header: %{
        recipe: nil,
        version: nil,
        draft: false,
        recipe_less: true,
        based_on: nil,
        based_on_draft: false,
        based_on_published: nil,
        based_on_recipe: nil,
        based_on_published_recipe: nil,
        turn: turn,
        yield: nil,
        efficiency: nil,
        og: nil,
        eog: nil,
        ibu: nil,
        ibu_target: nil,
        ibu_equation: Map.get(@equations, s.ibu_equation, s.ibu_equation),
        srm: nil,
        srm_target: nil,
        abv: nil,
        notes: nil
      },
      salts: [],
      water: for({_key, label} <- @ions, do: %{ion: label, ppm: nil}),
      grist: [],
      total_grist: nil,
      additions: [],
      hops: [],
      kettle_fill: kettle_fill_bbls(@recipe_less_fill_bbl),
      steps: steps(v, c, [], blank) |> Enum.map(&%{&1 | target: nil})
    }
  end

  @doc """
  The turn screen's reading rows for `version` (preloaded as `build/2`
  takes it) with its `calc` (`Calc.calculate/1`), in Brew Log order:
  `[%{key, kind, unit, label, section, target, target_sg}]`. `section`:
  `"mash"` (mash and lauter), `"kettle_fill"`, `"boil"`, `"flame_out"`,
  `"whirlpool"` (hop stand and whirlpool), `"knockout"` or `"pitch"` (the
  pitch time, HeatX, ferm and set temps, Stop 4).
  `target` is the sheet's text; `target_sg` a gravity row's target as SG.
  The same keys as the sheet's rows, plus `flame_out_gravity`,
  `post_boil_ph` at flame out, `knockout_volume` at knockout and the kettle
  fill rows.
  """
  def reading_rows(v, c, fill_to_bbl \\ nil, pitch \\ nil)

  # L8: a turn with no recipe: the sheet's rows for one rest, no targets.
  def reading_rows(nil, fill_to_bbl, _, _) do
    {v, c} = recipe_less_stand_in()

    reading_rows(v, c, fill_to_bbl || @recipe_less_fill_bbl)
    |> Enum.map(&%{&1 | target: nil, target_sg: nil})
  end

  def reading_rows(%Version{} = v, c, fill_to_bbl, pitch) do
    s = BrewerySettings.get()

    s =
      if v.id,
        do: s,
        else: %{s | hop_stand_cooling_min: nil, hop_stand_temp_f: nil, hop_stand_whirl_min: nil}

    sheet = steps(v, c, [], s, pitch)

    keyed =
      for row <- sheet, row[:keys] != nil, {key, i} <- Enum.with_index(row.keys) do
        # D72 Stop 6e §6: a rest's "Temp / pH" row is Temp and Rest pH on the turn screen.
        label =
          if String.match?(key, ~r/\Arest_\d+_ph\z/),
            do: "Rest pH",
            else: split_label(row.label, i, length(row.keys))

        target = if i == 0, do: row.target
        %{key: key, label: label, target: target}
      end

    {before_flame, rest} = Enum.split_while(keyed, &(&1.key != "flame_out"))
    {flame, after_flame} = Enum.split_while(rest, &(&1.key in ["flame_out", "kettle_volume"]))
    {knockout, after_knockout} = Enum.split_while(after_flame, &(&1.key != "pitch"))

    fill =
      for bbl <- kettle_fill_bbls(fill_to_bbl || c.volumes.preboil),
          {suffix, label} <- [
            {"grant_ph", "Grant pH"},
            {"grant_gravity", "Grant gravity"},
            {"kettle_ph", "Kettle pH"},
            {"kettle_gravity", "Kettle gravity"}
          ],
          do: %{key: "fill_#{bbl}_#{suffix}", label: "#{bbl} bbl · #{label}", target: nil}

    knockout =
      Enum.flat_map(knockout, fn
        %{key: "knockout_end"} = row ->
          [
            row,
            %{
              key: "knockout_volume",
              label: "Knockout volume",
              target: bbl_text(c.volumes.wort_to_fermenter)
            }
          ]

        row ->
          [row]
      end)

    flame =
      flame ++
        [
          %{
            key: "flame_out_gravity",
            label: "End-of-boil gravity",
            target: plato(c.gravity.end_of_boil)
          },
          %{key: "post_boil_ph", label: "Post-boil pH", target: nil}
        ]

    {mash, boil} = Enum.split_while(before_flame, &(&1.key != "boil"))
    {pitch, tail} = Enum.split_with(after_knockout, &(&1.key == "pitch"))

    targets_sg = %{
      "preboil_gravity" => c.gravity.preboil_sg,
      "og" => c.gravity.og_sg,
      "flame_out_gravity" => c.gravity.end_of_boil && Calc.sg(c.gravity.end_of_boil)
    }

    [
      {"mash", mash},
      {"kettle_fill", fill},
      {"boil", boil},
      {"flame_out", flame},
      {"whirlpool", Enum.filter(knockout, &whirl?/1)},
      {"knockout", Enum.reject(knockout, &whirl?/1)},
      # D66 Stop 4: the Pitch section holds the pitch time and the temps after it.
      {"pitch", pitch ++ tail}
    ]
    |> Enum.flat_map(fn {section, rows} ->
      for row <- rows do
        {:ok, spec} = reading_spec(row.key)

        Map.merge(row, %{
          section: section,
          kind: spec.kind,
          unit: spec.unit,
          target_sg: Map.get(targets_sg, row.key)
        })
      end
    end)
  end

  defp whirl?(%{key: key}), do: key in ~w(hop_stand hop_stand_temp whirlpool whirl_rest)

  # "First gravity / pH" → "First gravity", "First pH"; "OG / Knockout pH" → "OG", "Knockout pH".
  defp split_label(label, _i, 1), do: label

  defp split_label(label, i, 2) do
    case String.split(label, " / ") do
      [left, right] ->
        if i == 0 do
          left
        else
          words = String.split(left, " ")

          if length(words) > 1 and not String.contains?(right, " "),
            do: Enum.join(Enum.drop(words, -1) ++ [right], " "),
            else: right
        end

      _ ->
        label
    end
  end

  # Stop 4 fix 3: an `each` product prints its pack word ("tablets"), as
  # D65's screens do (`Products.unit_label/1`).
  defp unit_word(%{unit: "each", product: %RockcutApi.Ingredients.Product{} = p}),
    do: RockcutApi.Ingredients.Products.unit_label(p)

  defp unit_word(%{unit: unit}), do: unit

  # D72 Stop 6b gap 16: a turn's sheet names the planned source (`%{text, name}`).
  defp pitch_text(%{text: text}), do: text
  defp pitch_text(nil), do: Ledger.pitch_text(:selection_needed)
  defp pitch_text(text), do: text

  defp yeast_name(lines) do
    case Enum.find(lines, fn {l, _, _} -> l.section == "yeast" end) do
      {l, _, _} -> product_name(l)
      nil -> "yeast"
    end
  end

  defp time(key, label, target \\ nil),
    do: %{kind: "time", label: label, target: target, split: false, keys: [key]}

  defp reading(keys, label, target \\ nil, split \\ false) when is_list(keys),
    do: %{kind: "reading", label: label, target: target, split: split, keys: keys}

  defp bbl_text(nil), do: nil
  defp bbl_text(bbl), do: "#{fixed(bbl, 2)} bbl"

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
  # D72 Stop 6b gap 17: grouped ("2,610.0").
  defp fixed(n, places),
    do: :erlang.float_to_binary(n * 1.0, decimals: places) |> NumberText.group()

  # No trailing zeros: 60.0 → "60", 0.25 → "0.25".
  defp plain(n, places) do
    n
    |> Kernel.*(1.0)
    |> Float.round(places)
    |> :erlang.float_to_binary(decimals: places)
    |> then(fn t ->
      if t =~ ".", do: t |> String.trim_trailing("0") |> String.trim_trailing("."), else: t
    end)
    |> NumberText.group()
  end

  defp num(%Decimal{} = d), do: Decimal.to_float(d)
  defp num(n), do: n * 1.0
end
