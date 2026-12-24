defmodule RockcutApi.Recipes.Ledger do
  @moduledoc """
  D66 §5.5, §5.7 (decisions 8, 18, 21; L9, L13): the **running gravity
  ledger** of a turn, then of a batch. Pure: no Repo, no clock; floats
  inside, nothing rounded. `RockcutApi.Production.TurnCalc` builds its
  input from the database.

  ## A turn (`turn/1`)

  Volume and extract at each point of the brew, from the turn's lines: a
  checked line at what was drawn (its lots' extract and moisture, decision
  8: a different grain lot changes the expected OG, never the lb), an
  unchecked one at its planned amount and expected lot. The same sums as
  `Recipes.Calc` (`Calc.extract_lb/2`, `Calc.plato_of/2`), so with no
  readings and the planned lines the ledger's OG is the recipe's.

    * **Pre-boil:** the grain's extract at the pre-boil volume.
    * **End of boil:** plus the kettle sugars, at the end-of-boil volume
      (cold, as Calc counts it: the hot volume × the shrink).
    * **Knockout:** plus the flame-out and whirlpool sugars; the wort into
      the fermenter (less the kettle loss), then the water to fermenter.

  A **measurement overrides** the ledger from that point on (decision 21):
  a pre-boil gravity or volume, an end-of-boil gravity or kettle volume, the
  OG or the knockout volume. A volume with no gravity keeps the extract (the
  gravity follows); a gravity with no volume uses the expected volume.
  Unfermentables follow the brand's attenuation: FG = OG × (1 − attenuation).

  Input:

      %{lines: [%{section, use, lb, extract_fgdb, moisture_pct, extract_pct,
                  kind, brix}],
        efficiency_pct, kettle_loss_bbl, water_to_fermenter_bbl,
        volumes: %{preboil, end_of_boil, shrink},  # Calc's
        attenuation_pct,
        readings: %{preboil_volume, preboil_gravity, kettle_volume,
                    flame_out_gravity, og, knockout_volume}}  # SG, bbl; nil = none

  Output: `preboil`, `end_of_boil`, `knockout` (each `%{volume, plato,
  extract, measured}`; `measured` the keys that set it), `og` (°P), `fg`,
  `abv`, `fermenter_volume` (bbl into the fermenter, with water).

  ## A batch (`blend/1`, L13)

  The finished turns blended by extract and knockout volume.

  ## Sugar (`sugar/3`, decision 18, L9)

  When the expected OG is more than 0.5 °P below the target: the lb of each
  Sugar to add to the kettle to reach it, rounded to 0.5 lb.
  """
  alias RockcutApi.Recipes.Calc

  @gal_per_bbl 31
  @lb_per_gal 8.3304

  @doc "The turn's ledger (see the moduledoc)."
  def turn(input) do
    r = Map.get(input, :readings) || %{}
    lines = Map.get(input, :lines, [])
    eff = num(input.efficiency_pct)
    vols = input.volumes
    shrink = num(vols.shrink)
    kettle_loss = num(input.kettle_loss_bbl)
    water = num(Map.get(input, :water_to_fermenter_bbl) || 0)

    grain = sum(lines, &if(&1.section == "grist", do: Calc.extract_lb(&1, eff), else: 0.0))
    sugar = fn uses -> sum(lines, &sugar_extract(&1, uses)) end

    # Pre-boil.
    pre_volume = num_or(r[:preboil_volume], vols.preboil)
    pre_gravity = r[:preboil_gravity]

    pre_extract =
      if pre_gravity, do: extract_of(Calc.plato(num(pre_gravity)), pre_volume), else: grain

    preboil = %{
      volume: pre_volume,
      extract: pre_extract,
      plato: Calc.plato_of(pre_extract, pre_volume * @gal_per_bbl),
      measured: measured(r, [:preboil_volume, :preboil_gravity])
    }

    # End of boil: the boil-off is the recipe's (pre-boil less end-of-boil).
    boil_off = num(vols.preboil) - num(vols.end_of_boil)

    eob_hot =
      cond do
        r[:kettle_volume] -> num(r[:kettle_volume])
        r[:preboil_volume] -> max(pre_volume - boil_off, 0.0)
        true -> num(vols.end_of_boil)
      end

    eob_cold = eob_hot * shrink

    eob_extract =
      case r[:flame_out_gravity] do
        nil -> pre_extract + sugar.(["kettle"])
        g -> extract_of(Calc.plato(num(g)), eob_cold)
      end

    end_of_boil = %{
      volume: eob_hot,
      extract: eob_extract,
      plato: Calc.plato_of(eob_extract, eob_cold * @gal_per_bbl),
      measured: measured(r, [:kettle_volume, :flame_out_gravity])
    }

    # Knockout.
    ko_extract = eob_extract + sugar.(["flame_out", "whirlpool"])
    wort = num_or(r[:knockout_volume], max(eob_cold - kettle_loss, 0.0))
    kettle_plato = Calc.plato_of(ko_extract, eob_cold * @gal_per_bbl)
    expected_og = diluted(kettle_plato, wort, water)
    og = if r[:og], do: Calc.plato(num(r[:og])), else: expected_og
    fermenter_volume = wort + water

    knockout = %{
      volume: wort,
      extract: extract_of(og, fermenter_volume),
      plato: og,
      measured: measured(r, [:knockout_volume, :og])
    }

    attenuation = Map.get(input, :attenuation_pct)
    fg = if is_number(attenuation), do: og * (1 - attenuation / 100)

    %{
      preboil: preboil,
      end_of_boil: end_of_boil,
      knockout: knockout,
      og: og,
      fg: fg,
      abv: if(fg && og > 0, do: Calc.abv(og, fg)),
      fermenter_volume: fermenter_volume,
      # For `sugar/3`: what the kettle holds and how it reaches the fermenter.
      kettle: %{extract: ko_extract, cold_volume: eob_cold, wort: wort, water: water}
    }
  end

  @doc """
  L13: the batch's OG (°P) and volume (bbl) from its finished turns'
  ledgers (`[%{extract, volume}]`: each turn's `knockout.extract` and
  fermenter volume). nil with no turns.
  """
  def blend([]), do: nil

  def blend(turns) do
    extract = sum(turns, & &1.extract)
    volume = sum(turns, & &1.volume)

    if volume > 0,
      do: %{og: Calc.plato_of(extract, volume * @gal_per_bbl), volume: volume},
      else: nil
  end

  @threshold 0.5

  @doc """
  Decision 18, L9: when `ledger`'s OG is more than 0.5 °P below
  `target_og` (°P), `%{expected, target, options}`: for each of `sugars`
  (`[%{product_id, name, extract_pct}]`, those with no extract left out,
  dextrose first, then by name) the lb to add to the kettle that brings the
  OG to the target, rounded to 0.5 lb (at least 0.5). nil otherwise.
  """
  def sugar(_ledger, nil, _sugars), do: nil

  def sugar(ledger, target_og, sugars) do
    target = num(target_og)
    expected = ledger.og

    if target - expected > @threshold + 1.0e-9 do
      needed = kettle_extract_for(ledger.kettle, target) - ledger.kettle.extract

      options =
        sugars
        |> Enum.filter(&(is_number(num_or(&1.extract_pct, nil)) and num(&1.extract_pct) > 0))
        |> Enum.sort_by(&{not dextrose?(&1.name), String.downcase(&1.name || "")})
        |> Enum.map(fn s ->
          lb = needed / (num(s.extract_pct) / 100)
          Map.put(s, :lb, max(round_half(lb), 0.5))
        end)

      %{expected: expected, target: target, options: options}
    end
  end

  defp dextrose?(name), do: String.contains?(String.downcase(name || ""), "dextrose")

  defp round_half(lb), do: Float.round(lb * 2) / 2

  # The kettle extract that gives `target` °P in the fermenter (bisection on
  # the same knockout sums `turn/1` uses).
  defp kettle_extract_for(k, target), do: bisect(k, target, k.extract, k.extract * 4 + 1000, 0)

  defp bisect(_k, _target, lo, hi, 60), do: (lo + hi) / 2

  defp bisect(k, target, lo, hi, n) do
    mid = (lo + hi) / 2
    og = diluted(Calc.plato_of(mid, k.cold_volume * @gal_per_bbl), k.wort, k.water)
    if og < target, do: bisect(k, target, mid, hi, n + 1), else: bisect(k, target, lo, mid, n + 1)
  end

  ## Pitch size (decision 22, L10)

  @l_per_gal 3.785411784

  @doc """
  Decision 22, L10: the yeast to pitch for the **batch's total** target.

  `batch`: `%{turns: [%{og, volume_bbl, pitch_rate}], pitched_billions}`:
  each turn's own recipe target OG (°P), its planned or recorded volume into
  the fermenter (bbl) and its recipe's pitch rate (M cells/mL/°P); the cells
  already pitched on any turn (billions). `brink`: `%{count, density}`: the
  brink's latest viable count on or before the pitch day (M cells/mL; nil:
  none by then) and the slurry density (lb/gal, a Brewery setting).

  `%{needed, pitched, left, volume_bbl, lb}`: cells in billions; `lb` is
  what is left ÷ the count × the density, rounded to 0.5 lb (nil with no
  count, or nothing left).
  """
  def pitch_needed(batch, brink) do
    turns = Map.get(batch, :turns, [])
    needed = sum(turns, &turn_cells/1)
    pitched = num(Map.get(batch, :pitched_billions) || 0)
    left = max(needed - pitched, 0.0)
    count = Map.get(brink, :count)

    lb = slurry_lb(left, count, brink.density)

    %{
      needed: needed,
      pitched: pitched,
      left: left,
      volume_bbl: sum(turns, &num(&1.volume_bbl)),
      lb: lb
    }
  end

  @doc """
  D72 7093 (spec decision 22, §7.2): **the one weight to pitch**, for the
  Pitch form, the turn screen's target row and Post Boil, and the Brew Log.
  `need` is `pitch_needed/2`'s (its `left` is what is still to pitch);
  `source` the planned or chosen source:

    * `%{brink: name, count: m_per_ml | nil, counted_on, density}`: a brink
      and its latest count on or before the pitch day;
    * `%{lot: lot_number, product: name, pitch_bbl: size | nil, unit}`: a
      purchased yeast lot (bricks or pitchables);
    * nil: none.

  Answers `{:weight, lb, info}` (cells left ÷ count × density, rounded to
  0.5 lb; `lb` nil when nothing is left; `info` = `%{brink, count,
  counted_on}`), `{:units, n, info}` (the product's pitch size covering
  what is left; `n` nil with no pitch size; `info` = `%{lot, product,
  unit}`), `:count_needed` (a brink with no count) or `:selection_needed`.
  """
  def pitch_for_planned(_need, nil), do: :selection_needed
  def pitch_for_planned(_need, %{brink: _, count: nil}), do: :count_needed

  def pitch_for_planned(need, %{brink: name, count: count} = b) do
    {:weight, slurry_lb(need.left, count, b.density),
     %{
       brink: name,
       count: count,
       counted_on: Map.get(b, :counted_on),
       strain: Map.get(b, :strain)
     }}
  end

  def pitch_for_planned(need, %{lot: lot} = l) do
    {:units, pitchables(need, l.pitch_bbl),
     %{
       lot: lot,
       product: Map.get(l, :product),
       unit: Map.get(l, :unit),
       strain: Map.get(l, :strain)
     }}
  end

  @doc """
  `pitch_for_planned/2`'s answer in the words the target row and the Brew
  Log print: "49.0 lb", "3 bricks", "Count needed", "Selection needed".
  """
  def pitch_text({:weight, nil, _}), do: "0 lb"
  def pitch_text({:weight, lb, _}), do: :erlang.float_to_binary(lb * 1.0, decimals: 1) <> " lb"
  def pitch_text({:units, nil, _}), do: "Pitch size needed"

  def pitch_text({:units, n, info}),
    do: "#{n} #{RockcutApi.Ingredients.Catalog.count_unit(n, info.unit || "each")}"

  def pitch_text(:count_needed), do: "Count needed"
  def pitch_text(:selection_needed), do: "Selection needed"

  @doc """
  The slurry (lb, rounded to 0.5) that gives `billions` cells at `count` M
  cells/mL and `density` lb/gal; nil with no count or nothing to give.
  """
  def slurry_lb(billions, count, density) do
    if count && num(count) > 0 && num(billions) > 0,
      do:
        round_half(
          num(billions) * 1.0e9 / (num(count) * 1.0e6) / 1000 / @l_per_gal * num(density)
        ),
      else: nil
  end

  defp turn_cells(t),
    do:
      num(t.pitch_rate) * 1.0e6 * num(t.og) * num(t.volume_bbl) * @gal_per_bbl * @l_per_gal * 1000 /
        1.0e9

  @doc """
  The cells (billions) a pitch of `lb` of slurry gives at `count` M
  cells/mL and `density` lb/gal; nil with no count.
  """
  def slurry_cells(_lb, nil, _density), do: nil

  def slurry_cells(lb, count, density) do
    if num(density) > 0,
      do: num(lb) / num(density) * @l_per_gal * 1000 * num(count) * 1.0e6 / 1.0e9,
      else: nil
  end

  @doc """
  Purchased pitchables (decision 22, §7.1): how many of `pitch_bbl` each
  cover what is left of `need` (`pitch_needed/2`'s), at least 1; nil with no
  pitch size. `pitchable_cells/3`: the cells `quantity` of them give.
  """
  def pitchables(_need, nil), do: nil

  def pitchables(%{needed: needed, left: left, volume_bbl: vol}, pitch_bbl) do
    size = num(pitch_bbl)

    cond do
      size <= 0 -> nil
      needed <= 0 -> max(ceil_div(vol, size), 1)
      true -> max(ceil_div(vol * left / needed, size), 1)
    end
  end

  def pitchable_cells(_need, _quantity, nil), do: nil

  def pitchable_cells(%{needed: needed, volume_bbl: vol}, quantity, pitch_bbl) do
    if vol > 0, do: needed * min(num(quantity) * num(pitch_bbl) / vol, 1.0e6), else: nil
  end

  defp ceil_div(a, b), do: trunc(Float.ceil(a / b - 1.0e-9))

  ## Shared

  @doc "The extract (lb) in `bbl` of wort at `plato` °P."
  def extract_of(plato, bbl) when is_number(plato) and is_number(bbl),
    do: plato / 100 * bbl * @gal_per_bbl * @lb_per_gal * Calc.sg(plato)

  # The wort into the fermenter at `plato`, then water mixed in, by weight
  # (Calc's eOG sum).
  defp diluted(plato, _wort, water) when water <= 0, do: plato

  defp diluted(plato, wort, water) do
    wort_lb = wort * @gal_per_bbl * @lb_per_gal * Calc.sg(plato)
    water_lb = water * @gal_per_bbl * @lb_per_gal

    if wort_lb + water_lb > 0,
      do: 100 * (plato / 100 * wort_lb) / (wort_lb + water_lb),
      else: plato
  end

  defp sugar_extract(%{section: "sugar", use: use} = l, uses) do
    if use in uses, do: Calc.extract_lb(l, 0), else: 0.0
  end

  defp sugar_extract(_line, _uses), do: 0.0

  defp measured(r, keys), do: for(k <- keys, r[k] != nil, do: k)

  defp sum(list, fun), do: Enum.reduce(list, 0.0, &((fun.(&1) || 0.0) + &2))

  defp num_or(nil, fallback), do: fallback && num(fallback)
  defp num_or(v, _fallback), do: num(v)

  defp num(%Decimal{} = d), do: Decimal.to_float(d)
  defp num(n) when is_integer(n), do: n * 1.0
  defp num(n) when is_float(n), do: n
  defp num(nil), do: 0.0
end
