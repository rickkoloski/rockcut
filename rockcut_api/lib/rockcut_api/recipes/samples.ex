defmodule RockcutApi.Recipes.Samples do
  @moduledoc """
  D68 Stop 1: two **made-up** recipes, A and B, with made-up specs (never
  Rockcut's; spec §11). `RockcutApi.Recipes.CalcTest` checks `Recipes.Calc`
  against numbers worked by hand from these values, and Stop 2 seeds them
  as the `[SEED]` recipes. Change a value here and the hand-worked numbers
  in that test must be worked again.

    * **A** (a pale ale): single infusion, boil hops only, one kettle sugar,
      no bittering line, two salts.
    * **B** (a fruited IPA): three-step mash, a whirlpool and a hop stand, a
      fermenter fruit with a blank Brix (the product's typical), auto
      Whirlfloc and Clarity Ferm, a bittering line, a dry hop, water to
      fermenter, a recipe knockout override.

  `calc_input/1` is Calc's input for one, with the Brewery settings at the
  values they start at (`settings/0`).
  """

  @doc "The Brewery settings' starting values (D63 + D68), as Calc's `settings`."
  def settings do
    %{
      boil_temp_f: 202,
      evaporation_bbl_per_hr: 0.23,
      pellet_factor: 1.1,
      ibu_equation: "modified_tinseth",
      ibu_tolerance: 2.0,
      hop_stand_temp_f: 170,
      hop_stand_cooling_min: 15,
      hop_stand_whirl_min: 20,
      hop_stand_rest_min: 20,
      whirlpool_whirl_min: 20,
      whirlpool_rest_min: 20,
      whirlfloc_tablets_per_bbl: 2,
      clarity_ferm_ml_per_plato_bbl: 1.3333,
      zinc_g_per_bbl: 0.09375,
      pitch_rate: 1.5,
      slurry_billion_cells_per_ml: 1.0,
      slurry_density_lb_per_gal: 8.8,
      water: %{"ca" => 20, "mg" => 3, "na" => 4, "co3" => 0, "hco3" => 18, "so4" => 2, "cl" => 3}
    }
  end

  @doc "Recipe A or B (`:a`, `:b`): brand, version, lines, steps and salts, with their made-up specs."
  def recipe(:a) do
    %{
      brand: %{
        name: "Sample Trail Pale",
        category: "Ale",
        target_ibu: 40,
        attenuation_low_pct: 75,
        attenuation_typical_pct: 78,
        attenuation_high_pct: 81
      },
      name: "Sample Trail Pale",
      version: %{
        target_yield_bbl: 7,
        fermenter_loss_bbl: 0.5,
        water_to_fermenter_bbl: 0,
        kettle_loss_bbl: 0.21,
        mash_efficiency_pct: 75.0,
        boil_min: 60,
        ferm_temp_f: 66
      },
      lines: [
        grain(1, "Sample 2-Row", 380, 80.0, 4.0, 1.8),
        grain(2, "Sample Crystal 40", 20, 75.0, 5.0, 40),
        %{
          id: 3,
          section: "sugar",
          product: "Sample Dextrose",
          kind: "sugar",
          amount: 20,
          unit: "lb",
          use: "kettle",
          minutes: 15,
          extract_pct: 91.3,
          color_lovibond: 0
        },
        hop(4, "Sample Columbus", "T90 Pellet", 1.5, 15.0, "boil", 60),
        hop(5, "Sample Cascade", "T90 Pellet", 2.0, 6.0, "boil", 10),
        %{id: 6, section: "yeast", product: "Sample Ale Yeast", use: "pitch"}
      ],
      steps: [
        %{type: "infusion_rest", temp_f: 152, minutes: 60},
        %{type: "vorlauf", minutes: 15},
        %{type: "lauter", minutes: 90}
      ],
      salts: [
        salt("Sample Gypsum", 4, %{"ca" => 61.5, "so4" => 147.4}),
        salt("Sample Calcium Chloride", 2, %{"ca" => 72.0, "cl" => 127.4})
      ]
    }
  end

  def recipe(:b) do
    %{
      brand: %{
        name: "Sample Bramble IPA",
        category: "Ale",
        target_ibu: 55,
        attenuation_low_pct: 77,
        attenuation_typical_pct: 80,
        attenuation_high_pct: 83
      },
      name: "Sample Bramble IPA",
      version: %{
        target_yield_bbl: 7,
        fermenter_loss_bbl: 0.5,
        water_to_fermenter_bbl: 0.2,
        kettle_loss_bbl: 0.21,
        mash_efficiency_pct: 72.5,
        boil_min: 90,
        ferm_temp_f: 64,
        knockout_temp_f: 64
      },
      lines: [
        grain(1, "Sample Pilsner", 360, 81.0, 4.5, 1.6),
        grain(2, "Sample Munich", 30, 79.0, 4.0, 9.0),
        %{
          id: 3,
          section: "sugar",
          product: "Sample Raspberry Purée",
          kind: "fruit",
          amount: 50,
          unit: "lb",
          use: "fermenter",
          day: 5,
          # Blank on the lot: the product's typical (8–12 °Bx → 10).
          brix: 10.0,
          brix_typical: true
        },
        hop(4, "Sample Magnum", "T90 Pellet", 1.0, 13.0, "boil", 60) |> Map.put(:bittering, true),
        hop(5, "Sample Citra", "Cryo", 1.5, 24.0, "whirlpool", nil),
        hop(6, "Sample Mosaic", "Whole leaf", 2.0, 12.0, "hop_stand", nil),
        %{
          id: 7,
          section: "hop_dry",
          ingredient: "Sample Citra",
          form: "T90 Pellet",
          amount: 10,
          unit: "lb",
          day: 3,
          alpha_pct: 12.0
        },
        aid(8, "Whirlfloc", "each", "kettle", "whirlfloc"),
        aid(9, "Clarity Ferm", "mL", "fermenter", "clarity_ferm"),
        %{id: 10, section: "yeast", product: "Sample IPA Yeast", use: "pitch", pitch_rate: 1.0}
      ],
      steps: [
        %{type: "infusion_rest", temp_f: 122, minutes: 20},
        %{type: "mash_step", temp_f: 148, minutes: 40},
        %{type: "mash_step", temp_f: 162, minutes: 20},
        %{type: "vorlauf", minutes: 15},
        %{type: "lauter", minutes: 90}
      ],
      salts: []
    }
  end

  @doc "`Recipes.Calc`'s input for recipe A or B."
  def calc_input(which) do
    r = recipe(which)

    %{
      version: r.version,
      brand: Map.put(r.brand, :category_knockout_temp_f, 68),
      settings: settings(),
      lines: r.lines,
      salts: Enum.map(r.salts, &Map.drop(&1, [:ingredient]))
    }
  end

  defp grain(id, product, lb, fgdb, moisture, lovibond) do
    %{
      id: id,
      section: "grist",
      product: product,
      amount: lb,
      unit: "lb",
      use: "mash",
      extract_fgdb: fgdb,
      moisture_pct: moisture,
      color_lovibond: lovibond
    }
  end

  defp hop(id, ingredient, form, lb, alpha, use, minutes) do
    %{
      id: id,
      section: "hop_brew_day",
      ingredient: ingredient,
      form: form,
      amount: lb,
      unit: "lb",
      use: use,
      minutes: minutes,
      alpha_pct: alpha
    }
  end

  defp aid(id, product, unit, use, aid) do
    %{
      id: id,
      section: "process_aid",
      product: product,
      unit: unit,
      use: use,
      auto: true,
      aid: aid
    }
  end

  defp salt(ingredient, mash_oz, ions),
    do: %{ingredient: ingredient, mash_oz: mash_oz, lauter_oz: 0, kettle_oz: 0, ions: ions}
end
