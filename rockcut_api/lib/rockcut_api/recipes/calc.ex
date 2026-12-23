defmodule RockcutApi.Recipes.Calc do
  @moduledoc """
  D68 spec §5: every number a recipe version shows, from one plain map. Pure:
  no Repo, no clock. `RockcutApi.Recipes.CalcInput` builds the map from the
  database (expected lots, use order, settings, overrides); D67/D66 can call
  it with a batch's own lots. Floats inside (the workbook is floating
  point); nothing is rounded here: the screens and the Brew Log round.
  Every number is per turn (§5.8).

  ## Input

      %{
        version: %{target_yield_bbl, fermenter_loss_bbl, water_to_fermenter_bbl,
                   kettle_loss_bbl, mash_efficiency_pct, boil_min,
                   knockout_temp_f, whirlpool_min, hop_stand_min},
        brand: %{target_ibu, target_abv, target_srm, target_eog, attenuation_typical_pct,
                 knockout_temp_f, whirlpool_min, hop_stand_min,
                 category_knockout_temp_f, category_name},
        settings: %{boil_temp_f, evaporation_bbl_per_hr, pellet_factor,
                    first_wort_factor,
                    ibu_equation, ibu_tolerance, hop_stand_temp_f,
                    hop_stand_cooling_min, hop_stand_whirl_min,
                    hop_stand_rest_min, whirlpool_whirl_min, whirlpool_rest_min,
                    whirlfloc_tablets_per_bbl, clarity_ferm_ml_per_plato_bbl,
                    zinc_g_per_bbl, pitch_rate, slurry_billion_cells_per_ml,
                    slurry_density_lb_per_gal,
                    water: %{"ca" => ppm, "mg", "na", "co3", "hco3", "so4", "cl"}},
        lines: [%{id, section, amount, unit, use, minutes, bittering, auto,
                  pitch_rate, form, aid, kind, extract_fgdb, moisture_pct,
                  color_lovibond, extract_pct, brix, brix_typical, alpha_pct,
                  expected}],
        salts: [%{ingredient_id, mash_oz, lauter_oz, kettle_oz,
                  ions: %{"ca" => ppm at 1 g/gal, …}}]
      }

  Numbers may be floats, integers, Decimals or nil. On a line: `kind` is
  `"sugar"` or `"fruit"` (sugar section); `aid` is `"whirlfloc"`,
  `"clarity_ferm"`, `"zinc"` or `"amylo"` for a process aid with a rate
  (§5.10); `brix_typical` says a fruit's Brix is the product's typical
  value; `expected` (the expected lots, from `CalcInput`) is passed through
  untouched. Overrides: a version's knockout / whirlpool / hop stand value
  wins over the brand's, which wins over the category's knockout and the
  settings' rest minutes.

  ## Output (Stop 2 serves it as `calc`)

    * `volumes` (bbl): `target_yield`, `wort_to_fermenter`, `water_to_fermenter`, `knockout` (cold; not shown),
      `shrink` (the ratio), `shrinkage` (hot − cold), `end_of_boil` (hot),
      `preboil` (hot), `evaporation_bbl_per_hr`.
    * `gravity` (°P): `og`, `preboil`, `eog`, `fg`, `end_of_boil` (grain and
      Kettle sugars at knockout: the IBU gravity), `og_kettle` (the wort at
      knockout before any water to fermenter: the gravity the hops boil in,
      RC 2026's OG; equal to `og` without water), and `og_sg`, `preboil_sg`,
      `eog_sg`, `fg_sg`, `og_kettle_sg`.
    * `attenuation_pct` (the brand's typical), `abv` (%).
    * `ibu`: `rc_2026`, `tinseth`, `modified_tinseth`, `equation` (the
      Brewery settings default) and `default` (that equation's value).
    * `srm`; `mcu`.
    * `ions` (ppm): `"ca"`, `"mg"`, `"na"`, `"co3"`, `"hco3"`, `"so4"`, `"cl"`.
    * `yeast`: `pitch_rate` (M cells/mL/°P), `cells`, `slurry_ml`,
      `slurry_gal`, `slurry_lb`, `slurry_billion_cells_per_ml` (the setting).
    * `knockout_temp_f`, `whirlpool_rest_min`, `hop_stand_rest_min`,
      `hop_stand` (true when a line is a hop stand).
    * `inherited`: for `knockout_temp_f`, `whirlpool_min` and
      `hop_stand_min`, where the value comes from when the version doesn't
      set it: `"brand"`, the category's name (`brand.category_name`, else
      `"category"`) or `"settings"`; nil when the version sets it.
    * `bittering`: nil without a bittering line, else `line_id`, `target`,
      `tolerance`, `equation`, `current_lb`, `suggested_lb` and `status`:
      `"within"` (nothing to suggest), `"suggest"`, `"still_over"`
      (suggested 0 isn't enough), `"no_target"` (the brand has no IBU
      target) or `"no_alpha"`.
    * `targets`: `ibu`, `abv`, `srm` (the brand's) and `off`: the keys of
      those this recipe is outside (IBU ± the IBU tolerance, ABV ± 0.3,
      SRM ± 1; §2.15).
    * `lines`: one per input line, in order: `id`, `section`, `lb` (the
      amount in lb, nil for a unit that isn't a weight), `extract_lb`,
      `color_mcu_lb`, `ibu` (`rc_2026`, `tinseth`, `modified_tinseth`; nil
      off the brew-day hop section), `alpha_pct`, `auto_amount` (an aid with
      a rate: the calculated amount, in its unit; tablets whole), `notes`
      (e.g. `"typical_brix"`) and `expected`.
  """

  @lb_per_gal 8.3304
  @gal_per_bbl 31
  @mg_per_lb 453_592.37
  @l_per_gal 3.785411784
  @g_per_oz 28.349523125
  @g_per_lb 453.59237
  @ions ~w(ca mg na co3 hco3 so4 cl)

  # §5.10: Amylo300 is 35 g per 7 bbl turn.
  @amylo_g_per_bbl 35 / 7

  @doc "Every number in spec §5 for `input` (see the moduledoc)."
  def calculate(input) do
    s = settings(input.settings)
    v = version(input.version)
    b = brand(input.brand)
    lines = Enum.map(input.lines, &line/1)

    vol = volumes(v, s)
    grav = gravity(lines, v, vol)
    attenuation = b.attenuation_typical_pct
    fg = if attenuation, do: grav.eog * (1 - attenuation / 100)
    abv = if fg, do: abv(grav.eog, fg)

    has_hop_stand = Enum.any?(lines, &(&1.section == "hop_brew_day" and &1.use == "hop_stand"))
    timeline = timeline(v, b, s, has_hop_stand)
    dilution = dilution(vol)

    hop_ibus =
      Map.new(lines, fn l ->
        {l.ref, if(l.section == "hop_brew_day", do: hop_ibu(l, l.lb, grav, vol, s, v, timeline))}
      end)

    ibu = total_ibu(hop_ibus, s.ibu_equation)
    {mcu, srm} = color(lines, vol, dilution)
    yeast = yeast(lines, s, grav.eog, vol)

    %{
      volumes: vol,
      gravity:
        Map.merge(grav, %{
          fg: fg,
          og_sg: sg(grav.og),
          og_kettle_sg: sg(grav.og_kettle),
          preboil_sg: sg(grav.preboil),
          eog_sg: sg(grav.eog),
          fg_sg: fg && sg(fg)
        }),
      attenuation_pct: attenuation,
      abv: abv,
      ibu: ibu,
      srm: srm,
      mcu: mcu,
      ions: ions(input.salts, s, vol),
      yeast: yeast,
      knockout_temp_f: v.knockout_temp_f || b.knockout_temp_f || b.category_knockout_temp_f,
      inherited: inherited(v, b),
      whirlpool_rest_min: timeline.whirlpool_rest,
      hop_stand_rest_min: timeline.hop_stand_rest,
      hop_stand: has_hop_stand,
      bittering: bittering(lines, hop_ibus, ibu, b, s, grav, vol, v, timeline),
      targets: targets(b, s, ibu.default, abv, srm, grav.eog),
      lines: Enum.map(lines, &line_out(&1, hop_ibus, grav, vol, s))
    }
  end

  # D68 Stop 4 carry-in a: where a value the version doesn't set comes from,
  # for the editor's greyed "68 · Ale" / "20 · settings"; nil when the
  # version sets it.
  defp inherited(v, b) do
    knockout =
      cond do
        v.knockout_temp_f -> nil
        b.knockout_temp_f -> "brand"
        b.category_knockout_temp_f -> b.category_name || "category"
        true -> nil
      end

    rest = fn key ->
      cond do
        v[key] -> nil
        b[key] -> "brand"
        true -> "settings"
      end
    end

    %{
      knockout_temp_f: knockout,
      whirlpool_min: rest.(:whirlpool_min),
      hop_stand_min: rest.(:hop_stand_min)
    }
  end

  ## Units (§5.9)

  @doc "An amount in `unit` as lb; nil for a unit that isn't a weight."
  def to_lb(nil, _unit), do: nil
  def to_lb(amount, unit), do: weight(num(amount), unit)

  defp weight(n, "lb"), do: n
  defp weight(n, "oz"), do: n / 16
  defp weight(n, "g"), do: n / @g_per_lb
  defp weight(n, "kg"), do: n * 1000 / @g_per_lb
  defp weight(_n, _unit), do: nil

  @doc """
  `amount` from one unit to another of the same kind (weights: lb, oz, g,
  kg; volumes: mL, L, fl oz, gal; each/tablets only to itself). nil when they don't
  convert.
  """
  def convert(nil, _from, _to), do: nil
  def convert(amount, unit, unit), do: num(amount)

  def convert(amount, from, to) do
    n = num(amount)

    cond do
      lb = weight(n, from) -> if per = weight(1.0, to), do: lb / per
      ml = volume_ml(n, from) -> if per = volume_ml(1.0, to), do: ml / per
      true -> nil
    end
  end

  defp volume_ml(n, "mL"), do: n
  defp volume_ml(n, "L"), do: n * 1000
  defp volume_ml(n, "fl oz"), do: n * 29.5735295625
  defp volume_ml(n, "gal"), do: n * @l_per_gal * 1000
  defp volume_ml(_n, _unit), do: nil

  ## Gravity (§5.2)

  @doc "°P from SG: the workbook's cubic."
  def plato(sg), do: -616.868 + 1111.14 * sg - 630.272 * sg * sg + 135.997 * sg * sg * sg

  @doc "SG from °P: the cubic solved (Newton's method from 1 + P/250)."
  def sg(p) when is_number(p), do: newton(p, 1 + p / 250, 0)
  def sg(nil), do: nil

  defp newton(_p, x, 50), do: x

  defp newton(p, x, n) do
    f = plato(x) - p
    d = 1111.14 - 2 * 630.272 * x + 3 * 135.997 * x * x
    next = x - f / d
    if abs(next - x) < 1.0e-12, do: next, else: newton(p, next, n + 1)
  end

  @doc """
  The °P of `extract_lb` of extract in `gal` of wort: P = 100 × extract ÷
  (gal × 8.3304 × SG(P)), solved by iterating from SG 1.
  """
  def plato_of(extract_lb, gal) when gal > 0, do: solve_plato(extract_lb, gal, 0.0, 0)
  def plato_of(_extract_lb, _gal), do: 0.0

  defp solve_plato(_e, _gal, p, 100), do: p

  defp solve_plato(e, gal, p, n) do
    next = 100 * e / (gal * @lb_per_gal * sg(p))
    if abs(next - p) < 1.0e-10, do: next, else: solve_plato(e, gal, next, n + 1)
  end

  @doc """
  ABV (%) from eOG and FG in °P, the workbook's Calcs tab (§5.2):
  RE = 0.1886 eOG + 0.8114 FG; ABW = (eOG − RE) ÷ (2.0665 − 0.010665 eOG);
  ABV = ABW × SG(FG) ÷ 0.794.
  """
  def abv(eog, fg) do
    re = 0.1886 * eog + 0.8114 * fg
    abw = (eog - re) / (2.0665 - 0.010665 * eog)
    abw * sg(fg) / 0.794
  end

  ## Volumes (§5.1)

  @doc """
  Water's density (kg/L) at `f` °F (Tanaka et al. 2001). §5.1's shrink is
  the ratio at the boil temperature to 68 °F (0.964 at 202 °F).
  """
  def water_density(f) do
    t = (f - 32) * 5 / 9
    1 - (t + 288.9414) / (508_929.2 * (t + 68.12963)) * (t - 3.9863) * (t - 3.9863)
  end

  defp volumes(v, s) do
    wort_to_fermenter = v.target_yield_bbl + v.fermenter_loss_bbl - v.water_to_fermenter_bbl
    knockout = wort_to_fermenter + v.kettle_loss_bbl
    shrink = water_density(s.boil_temp_f) / water_density(68)
    end_of_boil = knockout / shrink

    %{
      target_yield: v.target_yield_bbl,
      wort_to_fermenter: wort_to_fermenter,
      water_to_fermenter: v.water_to_fermenter_bbl,
      knockout: knockout,
      shrink: shrink,
      shrinkage: end_of_boil - knockout,
      end_of_boil: end_of_boil,
      preboil: end_of_boil + s.evaporation_bbl_per_hr * v.boil_min / 60,
      evaporation_bbl_per_hr: s.evaporation_bbl_per_hr
    }
  end

  # Water to fermenter thins what reaches the fermenter (IBU, color).
  defp dilution(%{wort_to_fermenter: w, water_to_fermenter: water}) when w + water > 0,
    do: w / (w + water)

  defp dilution(_vol), do: 1.0

  defp gravity(lines, v, vol) do
    grain = sum(lines, &grain_extract(&1, v))

    sugar = fn uses ->
      sum(lines, &if(&1.section == "sugar" and &1.use in uses, do: extract(&1)))
    end

    kettle = grain + sugar.(["kettle"])
    knockout_extract = kettle + sugar.(["flame_out", "whirlpool"])

    knockout_gal = vol.knockout * @gal_per_bbl
    p_knockout = plato_of(knockout_extract, knockout_gal)

    # The wort that reaches the fermenter, by weight, then water and
    # fermenter additions mixed in (§5.2 eOG).
    wort_lb = vol.wort_to_fermenter * @gal_per_bbl * @lb_per_gal * sg(p_knockout)
    wort_extract = p_knockout / 100 * wort_lb
    water_lb = vol.water_to_fermenter * @gal_per_bbl * @lb_per_gal

    fermenter =
      Enum.filter(lines, &(&1.section == "sugar" and &1.use == "fermenter" and &1.lb))

    added_extract = sum(fermenter, &extract/1)
    added_lb = sum(fermenter, & &1.lb)

    %{
      og: ratio(wort_extract, wort_lb + water_lb, p_knockout),
      og_kettle: p_knockout,
      eog: ratio(wort_extract + added_extract, wort_lb + water_lb + added_lb, p_knockout),
      preboil: plato_of(grain, vol.preboil * @gal_per_bbl),
      end_of_boil: plato_of(kettle, knockout_gal)
    }
  end

  defp ratio(extract, lb, _fallback) when lb > 0, do: 100 * extract / lb
  defp ratio(_extract, _lb, fallback), do: fallback

  @doc """
  A line's extract (lb) as §5.2 counts it: grain lb × FGDB × (1 −
  moisture) × `efficiency_pct`; sugar lb × extract %; fruit lb × Brix ÷ 100;
  anything else 0. `line` has `section`, `lb` and the line's specs (`kind`,
  `extract_fgdb`, `moisture_pct`, `extract_pct`, `brix`). D66's
  `Recipes.Ledger` counts with it.
  """
  def extract_lb(%{section: "grist"} = line, efficiency_pct),
    do: grain_extract(line, %{mash_efficiency_pct: num(efficiency_pct)})

  def extract_lb(%{section: "sugar"} = line, _efficiency_pct) do
    line
    |> Map.merge(%{
      lb: Map.get(line, :lb) && num(line.lb),
      extract_pct: opt(Map.get(line, :extract_pct)),
      brix: opt(Map.get(line, :brix))
    })
    |> extract()
  end

  def extract_lb(_line, _efficiency_pct), do: 0.0

  # §5.2: lb × FGDB × (1 − moisture) × mash efficiency.
  defp grain_extract(%{section: "grist", lb: lb} = l, v) when is_number(lb) do
    lb * (l.extract_fgdb || 0) / 100 * (1 - (l.moisture_pct || 0) / 100) *
      v.mash_efficiency_pct / 100
  end

  defp grain_extract(_line, _v), do: 0.0

  # Sugar: lb × extract %; fruit: lb × Brix ÷ 100.
  defp extract(%{section: "sugar", lb: lb, kind: "fruit"} = l) when is_number(lb),
    do: lb * (l.brix || 0) / 100

  defp extract(%{section: "sugar", lb: lb} = l) when is_number(lb),
    do: lb * (l.extract_pct || 0) / 100

  defp extract(_line), do: 0.0

  ## IBU (§5.3)

  @doc "Malowicki's isomerization rate at `f` °F relative to 100 °C: exp(−9773·(1/T − 1/373.15))."
  def malowicki(f) do
    k = (f - 32) * 5 / 9 + 273.15
    :math.exp(-9773 * (1 / k - 1 / 373.15))
  end

  # Modified Tinseth (§5.3, the mIBU integral; D68 Stop 5 fixes): Malowicki's
  # factor scales the isomerization **rate**, and the decay runs in clock
  # time: util = bigness(G) ÷ 4.15 × ∫ 0.04·e^(−0.04·t)·M(T(t)) dt, t = minutes
  # since the hop went in. At a constant temperature the integral from t₀ to
  # t₁ is M(T) × (e^(−0.04·t₀) − e^(−0.04·t₁)); the cooling ramp is numeric.
  #
  # After flame out, for a hop that went in `t0` minutes before it: the
  # whirlpool's whirl + rest at the boil temperature, or with a hop stand in
  # the recipe the cooling ramp, then the hop stand's whirl + rest at its
  # temperature (§2.31). A whirlpool hop goes in at flame out, so it gets
  # the same from t = 0; a hop stand hop the hop stand's whirl + rest from
  # t = 0.
  defp timeline(v, b, s, has_hop_stand) do
    whirlpool_rest = v.whirlpool_min || b.whirlpool_min || s.whirlpool_rest_min
    hop_stand_rest = v.hop_stand_min || b.hop_stand_min || s.hop_stand_rest_min
    whirlpool_min = s.whirlpool_whirl_min + whirlpool_rest
    stand_min = s.hop_stand_whirl_min + hop_stand_rest
    m_boil = malowicki(s.boil_temp_f)
    m_stand = malowicki(s.hop_stand_temp_f)
    cool = max(s.hop_stand_cooling_min, 0)

    after_flame_out = fn t0 ->
      if has_hop_stand,
        do: cooling(s, t0) + held(m_stand, t0 + cool, stand_min),
        else: held(m_boil, t0, whirlpool_min)
    end

    %{
      whirlpool_rest: whirlpool_rest,
      hop_stand_rest: hop_stand_rest,
      m_boil: m_boil,
      after_flame_out: after_flame_out,
      whirlpool: after_flame_out.(0),
      hop_stand: held(m_stand, 0, stand_min)
    }
  end

  # ∫ from t0 to t0 + minutes of 0.04·e^(−0.04·t)·M dt at a constant M.
  defp held(m, t0, minutes), do: m * (decay(t0) - decay(t0 + minutes))

  defp decay(t), do: :math.exp(-0.04 * t)

  # The cooling ramp, starting `t0` minutes after the hop went in: the boil
  # temperature down to the hop stand's, a straight line over the cooling
  # minutes, ∫ 0.04·e^(−0.04·t)·M(T(t)) dt by Simpson's rule (600 steps).
  defp cooling(%{hop_stand_cooling_min: minutes}, _t0) when minutes <= 0, do: 0.0

  defp cooling(s, t0) do
    n = 600
    h = s.hop_stand_cooling_min / n

    at = fn i ->
      m = malowicki(s.boil_temp_f + (s.hop_stand_temp_f - s.boil_temp_f) * i / n)
      0.04 * decay(t0 + h * i) * m
    end

    weights =
      for i <- 0..n do
        w = if i in [0, n], do: 1, else: if(rem(i, 2) == 1, do: 4, else: 2)
        w * at.(i)
      end

    Enum.sum(weights) * h / 3
  end

  @doc """
  One brew-day hop line's IBUs (`rc_2026`, `tinseth`, `modified_tinseth`)
  at given gravities (°P: `preboil`, `end_of_boil`, `og_kettle`) and
  volumes (bbl: `end_of_boil`, `wort_to_fermenter`, `water_to_fermenter`),
  for checks worked by hand. `line` has `use`, `minutes`, `alpha_pct`,
  `form` and `lb`; `version` `boil_min` and the rest overrides; `brand` the
  rest overrides; `hop_stand?` whether the recipe has a hop stand line.
  """
  def hop_line_ibu(line, grav, vol, settings, version, brand, hop_stand?) do
    timeline = timeline(version, brand, settings, hop_stand?)
    hop_ibu(line, line.lb, grav, vol, settings, version, timeline)
  end

  @doc """
  D66 §5.6: one brew-day hop line's IBUs (`rc_2026`, `tinseth`,
  `modified_tinseth`) for a line given as Calc's input takes it (`use`,
  `minutes`, `alpha_pct`, `form`, `amount`, `unit`), with `input`'s
  settings, version and brand (as `calculate/1` takes them) and its
  `gravity` and `volumes` (as `calculate/1` gives them). The turn screen's
  IBU at a check's lots.
  """
  def line_ibu(input, line, grav, vol) do
    s = settings(input.settings)
    v = version(input.version)
    b = brand(input.brand)

    hop_stand? =
      Enum.any?(input.lines, &(&1.section == "hop_brew_day" and Map.get(&1, :use) == "hop_stand"))

    l = line(Map.put_new(line, :section, "hop_brew_day"))
    hop_line_ibu(l, grav, vol, s, v, b, hop_stand?)
  end

  # One brew-day hop line's IBUs in the three equations at `lb`.
  #
  # D67 §9.1 (L1): a First Wort hop is a boil addition for the whole boil
  # (t = boil minutes) in all three equations, then × the First Wort factor.
  # The pellet / Cryo factor applies as for any pellet hop.
  defp hop_ibu(%{use: "first_wort"} = l, lb, grav, vol, s, v, timeline) do
    boil = hop_ibu(%{l | use: "boil", minutes: v.boil_min}, lb, grav, vol, s, v, timeline)
    Map.new(boil, fn {k, ibu} -> {k, ibu * s.first_wort_factor} end)
  end

  defp hop_ibu(l, lb, grav, vol, s, v, timeline) do
    alpha = l.alpha_pct

    if is_number(lb) and is_number(alpha) and lb > 0 do
      gal = vol.end_of_boil * @gal_per_bbl
      mg_per_l = alpha / 100 * lb * @mg_per_lb / (gal * @l_per_gal)
      pellet = if l.form in ["T90 Pellet", "Cryo"], do: s.pellet_factor, else: 1.0
      d = dilution(vol)
      {tinseth, modified} = utilization(l, grav, s, v, timeline)

      rc =
        if l.use == "boil",
          do:
            rc_2026_ibu(
              lb,
              alpha / 100,
              min(l.minutes || 0, v.boil_min),
              vol.end_of_boil,
              s.evaporation_bbl_per_hr,
              sg(grav.og_kettle),
              pellet
            ),
          else: 0.0

      %{
        rc_2026: rc * d,
        tinseth: mg_per_l * tinseth * pellet * d,
        modified_tinseth: mg_per_l * modified * pellet * d
      }
    else
      %{rc_2026: 0.0, tinseth: 0.0, modified_tinseth: 0.0}
    end
  end

  @doc """
  RC 2026, the workbook's (D68 Stop 1 fixes, read from the workbook by the
  lead): one boil hop's IBU for `lb` at `alpha` (a fraction), `t` boil
  minutes, `v` the hot end-of-boil bbl, `evap` bbl/hr, `og_sg` (the kettle's,
  undiluted: `og_kettle_sg`) and the pellet
  factor `pellet` (1 for whole cone). The whole SG is scaled by volume and
  averaged with OG: G = ½ × OG_SG × (1 + V ÷ (V + evap × t ÷ 60));
  util = P × (1 − e^(−0.04t)) ÷ 4.15 × 1.65 × 0.000125^(G − 1);
  IBU = 7489 × 16 × lb × alpha × util ÷ (V × 31).
  """
  def rc_2026_ibu(lb, alpha, t, v, evap, og_sg, pellet) do
    g = 0.5 * og_sg * (1 + v / (v + evap * t / 60))
    util = pellet * (1 - :math.exp(-0.04 * t)) / 4.15 * 1.65 * :math.pow(0.000125, g - 1)
    7489 * 16 * lb * alpha * util / (v * 31)
  end

  # {Tinseth, Modified Tinseth} utilization, before the pellet factor.
  defp utilization(%{use: "boil"} = l, grav, _s, v, timeline) do
    t = min(l.minutes || 0, v.boil_min)
    g = boil_gravity(t, grav, v.boil_min)
    tinseth = bigness(g) * (1 - decay(t)) / 4.15
    # The boil at its averaged gravity, then after flame out (the clock
    # continuing from t) at the end-of-boil gravity.
    boil = bigness(g) * held(timeline.m_boil, 0, t)
    post = bigness(sg(grav.end_of_boil)) * timeline.after_flame_out.(t)
    {tinseth, (boil + post) / 4.15}
  end

  defp utilization(%{use: use}, grav, _s, _v, timeline) when use in ["whirlpool", "hop_stand"] do
    integral = if use == "whirlpool", do: timeline.whirlpool, else: timeline.hop_stand
    {0.0, bigness(sg(grav.end_of_boil)) * integral / 4.15}
  end

  defp utilization(_line, _grav, _s, _v, _timeline), do: {0.0, 0.0}

  # §5.3: the gravity averaged over the hop's own boil time: a straight line
  # (in SG) from preboil to the end of the boil, averaged from the hop's
  # addition to the end.
  defp boil_gravity(t, grav, boil_min) do
    pre = sg(grav.preboil)
    finish = sg(grav.end_of_boil)
    at_addition = if boil_min > 0, do: finish - (finish - pre) * t / boil_min, else: finish
    (at_addition + finish) / 2
  end

  defp bigness(g), do: 1.65 * :math.pow(0.000125, g - 1)

  defp total_ibu(hop_ibus, equation) do
    ibus = hop_ibus |> Map.values() |> Enum.reject(&is_nil/1)
    total = fn key -> ibus |> Enum.map(& &1[key]) |> Enum.sum() |> Kernel.+(0.0) end

    totals = %{
      rc_2026: total.(:rc_2026),
      tinseth: total.(:tinseth),
      modified_tinseth: total.(:modified_tinseth)
    }

    Map.merge(totals, %{
      equation: equation,
      default: Map.fetch!(totals, String.to_existing_atom(equation))
    })
  end

  # §5.3: the bittering line's weight that brings the default equation to
  # the brand's target; nothing within the tolerance; never below 0.
  defp bittering(lines, hop_ibus, ibu, b, s, grav, vol, v, timeline) do
    case Enum.find(lines, & &1.bittering) do
      nil ->
        nil

      line ->
        key = String.to_existing_atom(s.ibu_equation)
        own = hop_ibus[line.ref][key]
        per_lb = hop_ibu(line, 1.0, grav, vol, s, v, timeline)[key]
        target = b.target_ibu

        base = %{
          line_id: line.id,
          target: target,
          tolerance: s.ibu_tolerance,
          equation: s.ibu_equation,
          current_lb: line.lb,
          suggested_lb: nil
        }

        cond do
          is_nil(target) ->
            Map.put(base, :status, "no_target")

          abs(ibu.default - target) <= s.ibu_tolerance + 1.0e-9 ->
            Map.put(base, :status, "within")

          per_lb <= 0 ->
            Map.put(base, :status, "no_alpha")

          true ->
            lb = (target - (ibu.default - own)) / per_lb

            if lb < 0,
              do: %{base | suggested_lb: 0.0} |> Map.put(:status, "still_over"),
              else: %{base | suggested_lb: lb} |> Map.put(:status, "suggest")
        end
    end
  end

  ## Color (§5.4)

  # Morey: SRM = 1.4922 × MCU^0.6859, MCU = Σ(lb × °L) ÷ hot end-of-boil gal;
  # grain and every sugar that goes in the kettle (not the fermenter).
  defp color(lines, vol, dilution) do
    gal = vol.end_of_boil * @gal_per_bbl
    mcu = sum(lines, &color_lb(&1)) / gal * dilution
    {mcu, 1.4922 * :math.pow(mcu, 0.6859)}
  end

  defp color_lb(%{section: "grist", lb: lb} = l) when is_number(lb),
    do: lb * (l.color_lovibond || 0)

  defp color_lb(%{section: "sugar", lb: lb, use: use} = l)
       when is_number(lb) and use in ["kettle", "flame_out", "whirlpool"],
       do: lb * (l.color_lovibond || 0)

  defp color_lb(_line), do: 0.0

  ## Water (§5.5)

  # Source water + Σ salt (mash + lauter + kettle oz, as g) × ppm per g/gal ÷
  # the hot end-of-boil gal.
  defp ions(salts, s, vol) do
    gal = vol.end_of_boil * @gal_per_bbl

    Map.new(@ions, fn ion ->
      added =
        Enum.reduce(salts, 0.0, fn salt, acc ->
          oz = num(salt.mash_oz) + num(salt.lauter_oz) + num(salt.kettle_oz)
          acc + oz * @g_per_oz * num(Map.get(salt.ions || %{}, ion) || 0)
        end)

      {ion, num(Map.get(s.water, ion) || 0) + added / gal}
    end)
  end

  ## Yeast (§5.6)

  defp yeast(lines, s, eog, vol) do
    rate =
      case Enum.find(lines, &(&1.section == "yeast" and is_number(&1.pitch_rate))) do
        nil -> s.pitch_rate
        line -> line.pitch_rate
      end

    ml = vol.wort_to_fermenter * @gal_per_bbl * @l_per_gal * 1000
    cells = rate * 1.0e6 * eog * ml
    slurry_ml = cells / (s.slurry_billion_cells_per_ml * 1.0e9)
    slurry_gal = slurry_ml / 1000 / @l_per_gal

    %{
      pitch_rate: rate,
      cells: cells,
      slurry_ml: slurry_ml,
      slurry_gal: slurry_gal,
      slurry_lb: slurry_gal * s.slurry_density_lb_per_gal,
      # D72 Stop 4 (C9): the cell count behind it, for the editor's tooltip.
      slurry_billion_cells_per_ml: s.slurry_billion_cells_per_ml
    }
  end

  ## Targets (§2.15)

  # D72 Stop 6e §3 (Matt): the Effective OG (°P) ± 1.0 too ("eog": equal to
  # the OG when nothing goes in the fermenter).
  defp targets(b, s, ibu, abv, srm, eog) do
    target_eog = Map.get(b, :target_eog)

    off =
      for {key, target, value, tolerance} <- [
            {"ibu", b.target_ibu, ibu, s.ibu_tolerance},
            {"abv", b.target_abv, abv, 0.3},
            {"srm", b.target_srm, srm, 1.0},
            {"eog", target_eog, eog, 1.0}
          ],
          is_number(target) and is_number(value) and abs(value - target) > tolerance + 1.0e-9,
          do: key

    %{ibu: b.target_ibu, abv: b.target_abv, srm: b.target_srm, eog: target_eog, off: off}
  end

  ## Lines

  defp line_out(l, hop_ibus, grav, vol, s) do
    %{
      id: l.id,
      section: l.section,
      lb: l.lb,
      extract_lb: line_extract(l),
      color_mcu_lb: color_lb(l),
      ibu: hop_ibus[l.ref],
      alpha_pct: l.alpha_pct,
      auto_amount: auto_amount(l, grav, vol, s),
      notes: if(l.brix_typical, do: ["typical_brix"], else: []),
      expected: l.expected
    }
  end

  defp line_extract(%{section: "grist"}), do: nil
  defp line_extract(%{section: "sugar"} = l), do: extract(l)
  defp line_extract(_line), do: nil

  # §5.10: Whirlfloc tablets/bbl × kettle bbl (whole tablets); Clarity Ferm
  # mL/°P/bbl × OG × fermenter bbl; zinc g/bbl × kettle bbl; Amylo300 35 g
  # per 7 bbl of yield. The kettle is the hot end-of-boil volume.
  defp auto_amount(%{section: "process_aid", aid: aid}, grav, vol, s) when is_binary(aid) do
    case aid do
      "whirlfloc" -> round(s.whirlfloc_tablets_per_bbl * vol.end_of_boil) * 1.0
      "clarity_ferm" -> s.clarity_ferm_ml_per_plato_bbl * grav.og * vol.wort_to_fermenter
      "zinc" -> s.zinc_g_per_bbl * vol.end_of_boil
      "amylo" -> @amylo_g_per_bbl * vol.target_yield
      _ -> nil
    end
  end

  defp auto_amount(_line, _grav, _vol, _s), do: nil

  ## Input

  defp settings(s) do
    numbers =
      ~w(boil_temp_f evaporation_bbl_per_hr pellet_factor ibu_tolerance hop_stand_temp_f
         hop_stand_cooling_min hop_stand_whirl_min hop_stand_rest_min whirlpool_whirl_min
         whirlpool_rest_min whirlfloc_tablets_per_bbl clarity_ferm_ml_per_plato_bbl
         zinc_g_per_bbl pitch_rate slurry_billion_cells_per_ml slurry_density_lb_per_gal)a

    numbers
    |> Map.new(&{&1, num(Map.fetch!(s, &1))})
    # D67 §9.1: the First Wort factor (1.10 when a caller's map has none).
    |> Map.put(:first_wort_factor, num(Map.get(s, :first_wort_factor) || 1.1))
    |> Map.put(:ibu_equation, Map.get(s, :ibu_equation) || "modified_tinseth")
    |> Map.put(:water, Map.new(s.water, fn {k, val} -> {to_string(k), num(val)} end))
  end

  defp version(v) do
    %{
      target_yield_bbl: num(v.target_yield_bbl),
      fermenter_loss_bbl: num(v.fermenter_loss_bbl),
      water_to_fermenter_bbl: num(Map.get(v, :water_to_fermenter_bbl) || 0),
      kettle_loss_bbl: num(v.kettle_loss_bbl),
      mash_efficiency_pct: num(v.mash_efficiency_pct),
      boil_min: num(v.boil_min),
      knockout_temp_f: opt(Map.get(v, :knockout_temp_f)),
      whirlpool_min: opt(Map.get(v, :whirlpool_min)),
      hop_stand_min: opt(Map.get(v, :hop_stand_min))
    }
  end

  defp brand(b) do
    Map.new(
      ~w(target_ibu target_abv target_srm target_eog attenuation_typical_pct knockout_temp_f whirlpool_min
         hop_stand_min category_knockout_temp_f)a,
      &{&1, opt(Map.get(b, &1))}
    )
    |> Map.put(:category_name, Map.get(b, :category_name))
  end

  @weighed ~w(grist sugar hop_brew_day hop_dry)

  defp line(l) do
    unit = Map.get(l, :unit) || if(l.section in @weighed, do: "lb")

    %{
      ref: make_ref(),
      id: Map.get(l, :id),
      section: l.section,
      use: Map.get(l, :use),
      unit: unit,
      lb: to_lb(Map.get(l, :amount), unit),
      minutes: opt(Map.get(l, :minutes)),
      bittering: Map.get(l, :bittering) == true,
      pitch_rate: opt(Map.get(l, :pitch_rate)),
      form: Map.get(l, :form),
      aid: Map.get(l, :aid),
      kind: Map.get(l, :kind),
      extract_fgdb: opt(Map.get(l, :extract_fgdb)),
      moisture_pct: opt(Map.get(l, :moisture_pct)),
      color_lovibond: opt(Map.get(l, :color_lovibond)),
      extract_pct: opt(Map.get(l, :extract_pct)),
      brix: opt(Map.get(l, :brix)),
      brix_typical: Map.get(l, :brix_typical) == true,
      alpha_pct: opt(Map.get(l, :alpha_pct)),
      expected: Map.get(l, :expected)
    }
  end

  defp sum(list, fun), do: Enum.reduce(list, 0.0, &((fun.(&1) || 0.0) + &2))

  defp opt(nil), do: nil
  defp opt(value), do: num(value)

  defp num(%Decimal{} = d), do: Decimal.to_float(d)
  defp num(n) when is_integer(n), do: n * 1.0
  defp num(n) when is_float(n), do: n
  defp num(nil), do: 0.0
end
