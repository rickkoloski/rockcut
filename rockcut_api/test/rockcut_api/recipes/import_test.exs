defmodule RockcutApi.Recipes.ImportTest do
  @moduledoc """
  D68 Stop 5 (spec §8, §14 A2): `Recipes.Import` against a **made-up**
  fixture (`test/support/fixtures/d68_import/recipes.json`): two new brands
  and one existing, three recipes (an ale with recipe A's values, a lager
  with a three-step mash, an IPA with a whirlpool, a hop stand, a fermenter
  fruit and a lot preference). Every name in it is made up here.
  """
  use RockcutApi.DataCase, async: false

  import Ecto.Query, only: [from: 2]
  import ExUnit.CaptureIO
  import RockcutApi.IngredientFixtures

  alias RockcutApi.{Production, Recipes, Repo}
  alias RockcutApi.AccountsFixtures
  alias RockcutApi.Brewing.{Brand, BrandCategory, Ingredient}
  alias RockcutApi.Ingredients.{Product, ProductFeatureValue}
  alias RockcutApi.Recipes.{Import, Line, Recipe, Salt, Version}

  @fixture Path.expand("../../support/fixtures/d68_import/recipes.json", __DIR__)

  setup do
    # The publisher is the first active owner (a person): not the inactive
    # owner made before it, not the later owner, not a device.
    AccountsFixtures.owner_fixture(%{active: false, name: "Gone Owner"})
    owner = AccountsFixtures.owner_fixture(%{name: "First Owner"})
    AccountsFixtures.owner_fixture(%{name: "Second Owner"})
    AccountsFixtures.device_fixture(%{home: "brewery", name: "Brewhouse"})

    catalog = catalog!()

    {:ok, ale} = Production.create_template(%{"name" => "Fixture Standard Ale"})
    {:ok, lager} = Production.create_template(%{"name" => "Fixture Lager Template"})

    # An existing brand the file updates (category, template, IBU, attenuation).
    {:ok, helles} =
      RockcutApi.Brewing.create_brand(%{"name" => "Fixture Helles", "status" => "active"})

    %{owner: owner, catalog: catalog, ale: ale, lager: lager, helles: helles}
  end

  # The made-up catalog the fixture names.
  defp catalog! do
    c = grain_catalog!()
    d65 = d65_catalog!()
    y = yeast_catalog!()

    maltings = party!("Fixture Maltings", ~w(manufacturer))
    labs = party!("Fixture Labs", ~w(manufacturer))
    orchards = party!("Fixture Orchards", ~w(manufacturer))
    hop_maker = party!("Fixture Hop Farm", ~w(manufacturer))

    ingredient = &Repo.insert!(%Ingredient{name: &1, category_id: &2.id})

    two_row =
      product!(ingredient.("Fixture Two-Row", c.base), maltings,
        extract_fgdb: "80.0",
        moisture_pct: "4.0",
        color_lovibond: "1.8"
      )

    product!(ingredient.("Fixture Caramel 40", c.base), maltings,
      extract_fgdb: "75.0",
      moisture_pct: "5.0",
      color_lovibond: "40"
    )

    lot = stocked_lot!(two_row, ~D[2026-01-05], "1100", "FM-0042")

    dextrose = none_product!(ingredient.("Fixture Dextrose", d65.sugars), "Dry", "lb")
    features!(dextrose, [{"extract_fgdb", "91.3", nil}, {"color_lovibond", "0", nil}])

    peach =
      Repo.insert!(%Product{
        ingredient_id: ingredient.("Fixture Peach", d65.fruits).id,
        manufacturer_party_id: orchards.id,
        form: "Purée",
        unit: "lb"
      })

    features!(peach, [{"brix", "8", "12"}])

    for {name, alpha} <- [{"Fixture Bittering", "15.0"}, {"Fixture Aroma", "6.0"}] do
      p =
        Repo.insert!(%Product{
          ingredient_id: ingredient.(name, c.hops).id,
          manufacturer_party_id: hop_maker.id,
          form: "T90 Pellet",
          unit: "lb"
        })

      features!(p, [{"alpha_acid_pct", alpha, alpha}])
    end

    none_product!(ingredient.("Fixture Whirlfloc Tabs", d65.process_aids), "Tablet", "each")
    none_product!(ingredient.("Fixture Enzyme", d65.process_aids), "Liquid", "g")
    none_product!(ingredient.("Fixture Ginger", d65.spices), "Whole", "oz")
    yeast_product!(ingredient.("Fixture Ale Yeast", y.yeast), labs, "FX-1")
    yeast_product!(ingredient.("Fixture Lager Yeast", y.yeast), labs, nil)
    gypsum = ingredient.("Fixture Gypsum", d65.salts)

    %{two_row: two_row, lot: lot, gypsum: gypsum}
  end

  defp features!(product, rows) do
    for {key, low, high} <- rows do
      Repo.insert!(%ProductFeatureValue{
        product_id: product.id,
        feature_type_id: feature_type!(key).id,
        value: Decimal.new(low),
        value_high: high && Decimal.new(high)
      })
    end
  end

  defp fixture, do: @fixture |> File.read!() |> Jason.decode!()

  defp recipe(name), do: Repo.get_by!(Recipe, name: name) |> Repo.preload(:versions)

  defp counts do
    %{
      brands: Repo.aggregate(Brand, :count),
      recipes: Repo.aggregate(Recipe, :count),
      versions: Repo.aggregate(Version, :count),
      lines: Repo.aggregate(Line, :count)
    }
  end

  defp put_line(data, recipe_i, section, line_i, key, value) do
    update_in(data, ["recipes", Access.at(recipe_i), "lines", section, Access.at(line_i)], fn l ->
      Map.put(l, key, value)
    end)
  end

  describe "create" do
    test "brands made and updated; each recipe published 1.0 through Recipes, by the first active owner",
         %{owner: owner, ale: ale, lager: lager, helles: helles, catalog: catalog} do
      assert {:ok, report} = Import.run(@fixture)

      assert report.brands == %{
               created: ["Fixture Pale Ale", "Fixture Orchard IPA"],
               updated: ["Fixture Helles"],
               unchanged: []
             }

      assert report.recipes == %{
               created: [
                 "Fixture Pale Ale / Fixture Pale Ale",
                 "Fixture Helles / Fixture Helles",
                 "Fixture Orchard IPA / Fixture Orchard IPA"
               ],
               replaced: [],
               skipped: []
             }

      assert report.published_by == %{id: owner.id, name: "First Owner"}
      refute report.dry_run

      # New brands: the file's status; the existing one keeps its own.
      pale = Repo.get_by!(Brand, name: "Fixture Pale Ale")
      assert pale.status == "seasonal"
      assert pale.process_template_id == ale.id
      assert Decimal.eq?(pale.target_ibu, 40)
      assert Decimal.eq?(pale.attenuation_typical_pct, 78)

      lager_id = Repo.get_by!(BrandCategory, name: "Lager").id
      helles = Repo.get!(Brand, helles.id)
      assert helles.status == "active"
      assert helles.category_id == lager_id
      assert helles.process_template_id == lager.id
      assert Decimal.eq?(helles.target_ibu, 18)
      # Typical alone: low and high are typical ∓ 3.
      assert {Decimal.to_string(helles.attenuation_low_pct),
              Decimal.to_string(helles.attenuation_high_pct)} == {"77", "83"}

      for name <- ["Fixture Pale Ale", "Fixture Helles", "Fixture Orchard IPA"] do
        r = recipe(name)
        assert r.status == "in_use"
        assert [v] = r.versions
        assert {v.status, v.major, v.minor} == {"published", 1, 0}
        assert v.published_by_id == owner.id
        assert v.name == nil
      end

      a = Recipes.get_version(hd(recipe("Fixture Pale Ale").versions).id)
      assert a.notes == "Made-up ale for the import test."
      assert Decimal.eq?(a.mash_efficiency_pct, 75)

      assert Enum.map(a.lines, & &1.section) ==
               ~w(grist grist hop_brew_day hop_brew_day sugar yeast)

      assert [%Salt{ingredient_id: gypsum, mash_oz: mash}] = a.salts
      assert gypsum == catalog.gypsum.id and Decimal.eq?(mash, 4)
      # A bare amount is stored as its text, as if typed.
      assert Enum.find(a.lines, &(&1.section == "sugar")).amount_text == "20"

      # The lager's three-step mash, in order, then the app-kept boil and whirlpool.
      h = Recipes.get_version(hd(recipe("Fixture Helles").versions).id)

      assert Enum.map(h.steps, &{&1.type, &1.temp_f && Decimal.to_integer(&1.temp_f)}) == [
               {"infusion_rest", 122},
               {"mash_step", 148},
               {"mash_step", 162},
               {"vorlauf", nil},
               {"lauter", nil},
               {"boil", 202},
               {"whirlpool", 202}
             ]

      assert Enum.at(h.steps, 2).note == "Made-up note"
      aid = Enum.find(h.lines, &(&1.section == "process_aid"))
      assert aid.auto and aid.amount == nil
      assert Enum.find(h.lines, &(&1.section == "hop_brew_day")).bittering

      # The IPA: whirlpool and hop stand hops, the fruit, the lot preference,
      # a dry hop's note, a typed spice amount, a hop named in other case.
      ipa = Recipes.get_version(hd(recipe("Fixture Orchard IPA").versions).id)
      by = &Enum.filter(ipa.lines, fn l -> l.section == &1 end)
      assert [%Line{preferred_lot_id: lot_id}] = by.("grist")
      assert lot_id == catalog.lot.id
      [_boil, whirlpool, stand] = by.("hop_brew_day")
      # Whirlpool without minutes: the rest minutes in effect (settings' 20).
      assert {whirlpool.use, Decimal.to_integer(whirlpool.minutes)} == {"whirlpool", 20}

      assert {stand.use, Decimal.to_integer(stand.minutes), stand.form} ==
               {"hop_stand", 25, "T90 Pellet"}

      assert [%Line{use: "fermenter", day: 5}] = by.("sugar")
      assert [%Line{day: 3, note: "after the made-up rest", use: nil}] = by.("hop_dry")
      assert [%Line{amount_text: "8 oz", unit: "oz"} = spice] = by.("spice")
      assert Decimal.eq?(spice.amount, 8)
      assert [%Line{unit: "g", auto: false} = enzyme] = by.("process_aid")
      assert Decimal.eq?(enzyme.amount, 35)
      assert Enum.map(ipa.steps, & &1.type) |> Enum.take(-3) == ~w(boil hop_stand whirlpool)
    end

    test "the report's numbers: recipe A's values, worked by hand" do
      assert {:ok, report} = Import.run(@fixture)
      pale = Enum.find(report.numbers, &(&1.recipe == "Fixture Pale Ale / Fixture Pale Ale"))

      # The ale is `Recipes.Samples` recipe A under made-up names, so its
      # numbers are the ones `CalcTest` works by hand:
      #   grain 380 × 0.80 × 0.96 × 0.75 + 20 × 0.75 × 0.95 × 0.75 = 229.5675 lb;
      #   + kettle dextrose 20 × 0.913 = 247.8275 lb extract at 7.71 bbl
      #   (7.5 to fermenter + 0.21 kettle loss) → OG 11.878581 °P → 11.88.
      #   IBU (Modified Tinseth in clock time, end-of-boil SG 1.047859,
      #   7.999698 bbl end of boil, ×1.1 pellets, Malowicki 0.673125 at 202 °F;
      #   the boil, then whirl + rest 40 min): 1.5 lb @ 15 % × 60 min 20.979089
      #   + 2 lb @ 6 % × 10 min 9.617302 = 30.596391 → 30.6.
      #   SRM 1.4922 × (1484 ÷ 247.990640)^0.6859 = 5.090617 → 5.1.
      #   FG 11.878581 × (1 − 0.78) = 2.613288; ABV 4.930870 → 4.93.
      assert pale.og_plato == 11.88
      assert pale.ibu_modified_tinseth == 30.6
      assert pale.srm == 5.1
      assert pale.abv == 4.93
      assert pale.expected == %{og_plato: 11.9, ibu_modified_tinseth: 30.6}

      assert length(report.numbers) == 3
      assert Enum.all?(report.numbers, &(is_float(&1.og_plato) and is_float(&1.abv)))

      text = Import.format({:ok, report})
      assert text =~ "Brands created (2): Fixture Pale Ale, Fixture Orchard IPA"
      assert text =~ "Recipes created (3)"

      assert text =~
               "Fixture Pale Ale / Fixture Pale Ale: OG 11.88 °P, IBU 30.6 (Modified Tinseth), " <>
                 "SRM 5.1, ABV 4.93 % · expected OG 11.9 (-0.02), IBU 30.6 (+0.0)"
    end
  end

  describe "run again" do
    test "every recipe is skipped and nothing new is written; brands unchanged" do
      {:ok, _} = Import.run(@fixture)
      before = counts()

      assert {:ok, report} = Import.run(@fixture)
      assert report.recipes.created == [] and report.recipes.replaced == []
      assert length(report.recipes.skipped) == 3
      assert report.brands.created == [] and report.brands.updated == []
      assert length(report.brands.unchanged) == 3
      assert report.numbers == []
      assert counts() == before
    end

    test "replace: the old recipe is retired under a new name, its 1.0 kept; the new one is 1.0" do
      {:ok, _} = Import.run(@fixture)
      old = recipe("Fixture Pale Ale")
      [old_v] = old.versions

      assert {:ok, report} = Import.run(@fixture, replace: true)
      assert length(report.recipes.replaced) == 3
      assert report.recipes.created == [] and report.recipes.skipped == []

      old = Repo.get!(Recipe, old.id) |> Repo.preload(:versions)
      assert old.status == "retired"
      assert old.name == "Fixture Pale Ale (replaced #{RockcutApi.Tasks.today()})"
      assert [%Version{id: id, status: "published"}] = old.versions
      assert id == old_v.id

      new = recipe("Fixture Pale Ale")
      assert new.id != old.id and new.status == "in_use"
      assert [%Version{major: 1, minor: 0, status: "published"}] = new.versions

      # Again the same day: the retired name takes a number.
      {:ok, _} = Import.run(@fixture, replace: true)

      assert Repo.get_by(Recipe,
               name: "Fixture Pale Ale (replaced #{RockcutApi.Tasks.today()}) 2"
             )
    end
  end

  describe "refusals write nothing" do
    test "names that don't resolve: the whole list, grouped by kind" do
      before = counts()
      helles = Repo.get_by!(Brand, name: "Fixture Helles")

      data =
        fixture()
        |> put_line(0, "grist", 0, "product", "Fixture Two-Rowe")
        |> put_line(0, "hop_brew_day", 1, "form", "Cryo")
        |> put_line(2, "grist", 0, "lot", "FM-9999")
        |> put_line(2, "yeast", 0, "maker", "Nobody Labs")
        |> put_in(["recipes", Access.at(0), "salts", Access.at(0), "salt"], "Fixture Chalk")
        |> update_in(["recipes"], &(&1 ++ [%{"brand" => "Fixture Nowhere", "name" => "X"}]))

      assert {:error, {:unresolved, groups}} = Import.run(data)

      assert groups == %{
               "brand" => [%{name: "Fixture Nowhere", where: ["Fixture Nowhere / X"]}],
               "product" => [
                 %{
                   name: "Fixture Maltings / Fixture Two-Rowe",
                   where: ["Fixture Pale Ale / Fixture Pale Ale, grist 1"]
                 },
                 %{
                   name: "Nobody Labs / Fixture Ale Yeast FX-1",
                   where: ["Fixture Orchard IPA / Fixture Orchard IPA, yeast 1"]
                 }
               ],
               "hop" => [
                 %{
                   name: "Fixture Aroma, Cryo",
                   where: ["Fixture Pale Ale / Fixture Pale Ale, hop_brew_day 2"]
                 }
               ],
               "lot" => [
                 %{
                   name: "FM-9999 (Fixture Maltings / Fixture Two-Row)",
                   where: ["Fixture Orchard IPA / Fixture Orchard IPA, grist 1"]
                 }
               ],
               "salt" => [
                 %{name: "Fixture Chalk", where: ["Fixture Pale Ale / Fixture Pale Ale, salts 1"]}
               ]
             }

      assert counts() == before
      assert Repo.get!(Brand, helles.id).category_id == helles.category_id

      text = Import.format({:error, {:unresolved, groups}})
      assert text =~ "Nothing was written. These names don't resolve:"
      assert text =~ "  salt: Fixture Chalk (Fixture Pale Ale / Fixture Pale Ale, salts 1)"
    end

    test "a missing template", %{ale: ale} do
      before = counts()
      Production.retire_template(ale)

      assert {:error, {:unresolved, groups}} = Import.run(@fixture)

      assert groups == %{
               "template" => [
                 %{
                   name: "Fixture Standard Ale",
                   where: ["Brand Fixture Pale Ale", "Brand Fixture Orchard IPA"]
                 }
               ]
             }

      assert counts() == before
    end

    test "D67 §9.1: a hop line with use first_wort imports as First Wort (and may be bittering)" do
      data = put_line(fixture(), 1, "hop_brew_day", 0, "use", "first_wort")
      assert {:ok, _report} = Import.run(data)

      [v] = recipe("Fixture Helles").versions

      [hop] =
        Repo.all(from(l in Line, where: l.version_id == ^v.id and l.section == "hop_brew_day"))

      assert hop.use == "first_wort" and hop.bittering
    end

    test "a write the app refuses rolls back everything before it, brands included" do
      before = counts()
      # The third recipe's spice: 8 lb typed against an amount of 8 (oz).
      data = put_line(fixture(), 2, "spice", 0, "amount_text", "8 lb")

      assert {:error, {:invalid, [sentence]}} = Import.run(data)

      assert sentence ==
               "Fixture Orchard IPA / Fixture Orchard IPA, spice 1: amount 8 and amount_text " <>
                 "\"8 lb\" (128 oz) don't agree."

      assert counts() == before

      # A changeset refusal from `Recipes` names the line too.
      data = put_line(fixture(), 1, "hop_brew_day", 0, "use", "whirlpool")
      assert {:error, {:invalid, [sentence]}} = Import.run(data)
      assert sentence =~ "Fixture Helles / Fixture Helles, hop_brew_day 1: bittering"
      assert counts() == before
    end

    test "the file's shape: unknown keys and missing names are refused before anything else" do
      data =
        fixture()
        |> put_line(0, "grist", 0, "amout", 5)
        |> update_in(["recipes"], &(&1 ++ [%{"brand" => "Fixture Pale Ale"}]))
        |> update_in(["brands"], &(&1 ++ [hd(&1)]))

      assert {:error, {:invalid, errors}} = Import.run(data)

      assert errors == [
               "Brand Fixture Pale Ale is listed twice.",
               "Fixture Pale Ale / Fixture Pale Ale, grist 1: unknown key amout.",
               "Recipe 4 needs a brand and a name."
             ]

      assert {:error, {:invalid, ["Can't read /nope.json: no such file or directory"]}} =
               Import.run("/nope.json")
    end

    test "no active owner: refused" do
      Repo.update_all(RockcutApi.Accounts.User, set: [is_owner: false])

      assert Import.run(@fixture) ==
               {:error, {:invalid, ["There is no active owner to publish the recipes as."]}}
    end
  end

  describe "dry run" do
    test "resolves and computes, writes nothing, and reports the same numbers" do
      before = counts()
      assert {:ok, dry} = Import.run(@fixture, dry_run: true)
      assert dry.dry_run
      assert length(dry.recipes.created) == 3
      assert counts() == before
      refute Repo.get_by(Brand, name: "Fixture Pale Ale")

      {:ok, real} = Import.run(@fixture)

      assert Enum.map(dry.numbers, &Map.delete(&1, :expected)) ==
               Enum.map(real.numbers, &Map.delete(&1, :expected))

      assert Import.format({:ok, dry}) =~ "DRY RUN: nothing was written."
    end

    test "Release.import_recipes and the mix task print the report" do
      out =
        capture_io(fn ->
          assert RockcutApi.Release.import_recipes(@fixture, dry_run: true) == :ok
        end)

      assert out =~ "DRY RUN" and out =~ "Recipes created (3)"

      out = capture_io(fn -> Mix.Tasks.Rockcut.ImportRecipes.run([@fixture, "--dry-run"]) end)
      assert out =~ "DRY RUN"
      assert counts().recipes == 0

      out = capture_io(fn -> Mix.Tasks.Rockcut.ImportRecipes.run([@fixture]) end)
      assert out =~ "Imported." and counts().recipes == 3

      out = capture_io(fn -> Mix.Tasks.Rockcut.ImportRecipes.run([@fixture]) end)
      assert out =~ "Recipes skipped (3)"

      out = capture_io(fn -> Mix.Tasks.Rockcut.ImportRecipes.run([@fixture, "--replace"]) end)
      assert out =~ "Recipes replaced (3)"
    end
  end
end
