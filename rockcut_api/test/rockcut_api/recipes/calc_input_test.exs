defmodule RockcutApi.Recipes.CalcInputTest do
  @moduledoc """
  D68 §5.7, §2.27, §14 A6: `Recipes.CalcInput` builds Calc's input from the
  database. Grain and sugar: the oldest received lot with stock, its own
  specs over the product's. Hops: use order across makers, spilling into the
  next lot with a weighted alpha, "short" when the stock runs out. A lot
  preference wins while it has stock, else the usual rule with
  `"used_up"`. Expired lots are never expected. Nothing is reserved or moved.
  """
  use RockcutApi.DataCase, async: false

  import RockcutApi.IngredientFixtures
  import RockcutApi.RecipeFixtures

  alias RockcutApi.{BrewerySettings, Recipes}
  alias RockcutApi.Ingredients.{Inventory, Movement}
  alias RockcutApi.Recipes.CalcInput

  defp line_input(version, id), do: Enum.find(CalcInput.build(version).lines, &(&1.id == id))

  defp movements, do: Repo.aggregate(Movement, :count)

  describe "grain" do
    setup do
      c = grain_catalog!()
      # Product standard: 81.5 % FGDB, 2.0 °L (no moisture).
      newer = stocked_lot!(c.product, ~D[2026-03-01], "110", "G-NEW")
      older = stocked_lot!(c.product, ~D[2026-01-01], "55", "G-OLD")
      lot_features!(older, extract_fgdb: "80.0", moisture_pct: "4.5")
      empty = stocked_lot!(c.product, ~D[2025-12-01], "0", "G-EMPTY")
      v = version!()
      line = line!(v, %{section: "grist", product_id: c.product.id, amount: 300, unit: "lb"})
      %{c: c, v: v, l: line, newer: newer, older: older, empty: empty}
    end

    test "the oldest received lot with stock; its specs over the product's", t do
      l = line_input(t.v, t.l.id)
      assert [%{id: id, lot_number: "G-OLD"}] = l.expected.lots
      assert id == t.older.id
      assert l.extract_fgdb == 80.0
      assert l.moisture_pct == 4.5
      # Not on the lot: the product's standard.
      assert l.color_lovibond == 2.0
      assert %{preference: nil, short: false} = l.expected
    end

    test "an expired lot is never expected", t do
      Repo.update!(Ecto.Changeset.change(t.older, status: "expired"))
      l = line_input(t.v, t.l.id)
      assert [%{lot_number: "G-NEW"}] = l.expected.lots
      assert l.extract_fgdb == 81.5
    end

    test "a preference wins while it has stock, else back to oldest with used_up", t do
      Repo.update!(Ecto.Changeset.change(t.l, preferred_lot_id: t.newer.id))
      l = line_input(t.v, t.l.id)
      assert [%{lot_number: "G-NEW"}] = l.expected.lots
      assert %{preference: "used", preferred_lot_id: pid} = l.expected
      assert pid == t.newer.id

      Repo.update!(Ecto.Changeset.change(t.l, preferred_lot_id: t.empty.id))
      l = line_input(t.v, t.l.id)
      assert [%{lot_number: "G-OLD"}] = l.expected.lots
      assert l.expected.preference == "used_up"
    end

    test "no stock at all: no lot, short, the product's specs", t do
      for lot <- [t.newer, t.older],
          do: Repo.update!(Ecto.Changeset.change(lot, status: "expired"))

      l = line_input(t.v, t.l.id)
      assert %{lots: [], short: true} = l.expected
      assert l.extract_fgdb == 81.5
    end

    test "read-only: nothing is moved or reserved", t do
      before = movements()
      on_hand = Inventory.on_hand_by_lot([t.older.id])
      Recipes.calc(t.v)
      assert movements() == before
      assert Inventory.on_hand_by_lot([t.older.id]) == on_hand
    end
  end

  describe "hops" do
    setup do
      c = grain_catalog!()
      h = hop_catalog!(c)
      # A second maker's T90 Pellet of the same hop: one use list across makers.
      bsg = party!("BSG Hops", ~w(manufacturer supplier))

      other =
        Repo.insert!(%RockcutApi.Ingredients.Product{
          ingredient_id: h.citra.id,
          manufacturer_party_id: bsg.id,
          form: "T90 Pellet"
        })

      # Use order is by position: first, second, third (made in that order).
      first = hop_lot!(h.hop_product, ~D[2026-01-01], "3", "12.0", "H-1")
      second = hop_lot!(other, ~D[2026-02-01], "4", "14.0", "H-2")
      third = hop_lot!(h.hop_product, ~D[2026-03-01], "11", "10.0", "H-3")
      v = version!()

      line =
        line!(v, %{
          section: "hop_brew_day",
          ingredient_id: h.citra.id,
          form: "T90 Pellet",
          amount: 5,
          unit: "lb",
          use: "boil",
          minutes: 60
        })

      %{h: h, v: v, l: line, first: first, second: second, third: third}
    end

    test "spills into the next lot in use order with a weighted alpha", t do
      l = line_input(t.v, t.l.id)
      # 3 lb of H-1 at 12.0 and 2 lb of H-2 at 14.0: (36 + 28) ÷ 5 = 12.8
      assert [{"H-1", 3.0}, {"H-2", 2.0}] = Enum.map(l.expected.lots, &{&1.lot_number, &1.lb})
      assert_in_delta l.alpha_pct, 12.8, 1.0e-9
      assert l.expected.short == false
    end

    test "in another unit: 48 oz is 3 lb, all from the first lot", t do
      Repo.update!(Ecto.Changeset.change(t.l, amount: Decimal.new(48), unit: "oz"))
      l = line_input(t.v, t.l.id)
      assert [{"H-1", 3.0}] = Enum.map(l.expected.lots, &{&1.lot_number, &1.lb})
      assert l.alpha_pct == 12.0
    end

    test "more than the stock: every lot taken, short", t do
      Repo.update!(Ecto.Changeset.change(t.l, amount: Decimal.new(20)))
      l = line_input(t.v, t.l.id)
      # 3 at 12 + 4 at 14 + 11 at 10 = 36 + 56 + 110 = 202 over 18 lb
      assert [3.0, 4.0, 11.0] = Enum.map(l.expected.lots, & &1.lb)
      assert_in_delta l.alpha_pct, 202 / 18, 1.0e-9
      assert l.expected.short
    end

    test "a used-up lot and an expired one are skipped", t do
      Repo.insert!(%Movement{
        lot_id: t.first.id,
        location_id: RockcutApi.Ingredients.Locations.default_id_for_lot(t.first.id),
        kind: "used",
        quantity: Decimal.new(-3),
        occurred_on: ~D[2026-04-01]
      })

      Repo.update!(Ecto.Changeset.change(t.second, status: "expired"))
      l = line_input(t.v, t.l.id)
      assert [{"H-3", 5.0}] = Enum.map(l.expected.lots, &{&1.lot_number, &1.lb})
      assert l.alpha_pct == 10.0
    end

    test "a preference first while it has stock, spilling into the use order", t do
      Repo.update!(Ecto.Changeset.change(t.l, preferred_lot_id: t.second.id))
      l = line_input(t.v, t.l.id)
      # 4 lb of H-2 at 14, then 1 lb of H-1 at 12: 68 ÷ 5 = 13.6
      assert [{"H-2", 4.0}, {"H-1", 1.0}] = Enum.map(l.expected.lots, &{&1.lot_number, &1.lb})
      assert_in_delta l.alpha_pct, 13.6, 1.0e-9
      assert l.expected.preference == "used"
    end

    test "a used-up preference goes back to the use order and says so", t do
      Repo.update!(Ecto.Changeset.change(t.second, status: "expired"))
      Repo.update!(Ecto.Changeset.change(t.l, preferred_lot_id: t.second.id))
      l = line_input(t.v, t.l.id)
      assert [{"H-1", 3.0}, {"H-3", 2.0}] = Enum.map(l.expected.lots, &{&1.lot_number, &1.lb})
      assert l.expected.preference == "used_up"
    end

    test "no stock: short; the first lot in use order's alpha, else the products' range", t do
      for lot <- [t.first, t.second, t.third],
          do: Repo.update!(Ecto.Changeset.change(lot, status: "expired"))

      l = line_input(t.v, t.l.id)
      assert %{lots: [], short: true} = l.expected
      assert l.alpha_pct == 12.0

      Repo.delete_all(RockcutApi.Ingredients.LotFeatureValue)
      # The Citra product's alpha range is 11–13: 12.0.
      assert line_input(t.v, t.l.id).alpha_pct == 12.0
    end

    test "est_ibu reads the use order's alpha (DR-2)", t do
      ibu = Recipes.calc(t.v).ibu.default
      assert ibu > 0

      {:ok, %{value: value}} =
        RockcutApi.Formulas.FormulaRuntime.execute(
          "est_ibu",
          %{"recipe_version_id" => t.v.id},
          %{repo: Repo}
        )

      assert value == Float.round(ibu, 1)
    end
  end

  describe "the rest of the input" do
    test "fruit with no Brix on its lot: the product's typical, flagged" do
      d65 = d65_catalog!()
      v = version!()
      product = none_product!(d65.strawberry, "Purée", "lb")

      for {key, low, high} <- [{"brix", "8", "12"}] do
        Repo.insert!(%RockcutApi.Ingredients.ProductFeatureValue{
          product_id: product.id,
          feature_type_id: feature_type!(key).id,
          value: Decimal.new(low),
          value_high: Decimal.new(high)
        })
      end

      line =
        line!(v, %{
          section: "sugar",
          product_id: product.id,
          amount: 50,
          unit: "lb",
          use: "fermenter"
        })

      l = line_input(v, line.id)
      assert %{kind: "fruit", brix: 10.0, brix_typical: true} = l

      lot = stocked_lot!(product, ~D[2026-01-01], "100")
      lot_features!(lot, brix: "9.5")
      assert %{brix: 9.5, brix_typical: false} = line_input(v, line.id)

      c = Recipes.calc(v)
      assert Enum.find(c.lines, &(&1.id == line.id)).extract_lb == 50 * 9.5 / 100
    end

    test "process aids with a rate, by name; salts' ions; the settings; the category's knockout" do
      d65 = d65_catalog!()
      v = version!()
      whirlfloc = none_product!(d65.whirlfloc, "Tablet", "each")

      aid =
        line!(v, %{
          section: "process_aid",
          product_id: whirlfloc.id,
          unit: "each",
          use: "kettle",
          auto: true
        })

      assert line_input(v, aid.id).aid == "whirlfloc"

      assert CalcInput.aid("Clarity Ferm") == "clarity_ferm"
      assert CalcInput.aid("Zinc Sulfate Heptahydrate") == "zinc"
      assert CalcInput.aid("Amylo300") == "amylo"
      assert CalcInput.aid("Gypsum") == nil
      assert CalcInput.aid("[SEED] Whirlfloc") == "whirlfloc"

      for {key, value} <- [{"ca_ppm_per_g_gal", "61.5"}, {"so4_ppm_per_g_gal", "147.4"}] do
        Repo.insert!(%RockcutApi.Ingredients.IngredientFeatureValue{
          ingredient_id: d65.gypsum.id,
          feature_type_id: feature_type!(key).id,
          value: Decimal.new(value)
        })
      end

      salt!(v, %{ingredient_id: d65.gypsum.id, mash_oz: 4, lauter_oz: 0, kettle_oz: 0})
      input = CalcInput.build(v)
      assert [%{ions: ions}] = input.salts
      assert ions == %{"ca" => Decimal.new("61.5"), "so4" => Decimal.new("147.4")}
      assert input.settings.ibu_equation == BrewerySettings.get().ibu_equation
      assert input.settings.water["ca"] == BrewerySettings.get().water_ca_ppm
      assert input.brand.category_knockout_temp_f == Decimal.new(68)

      c = Recipes.calc(v)
      assert c.knockout_temp_f == 68.0

      # Ca: the source water's 20 + 4 oz × 28.349523 g × 61.5 ÷ the hot end-of-boil gal
      assert_in_delta c.ions["ca"],
                      20 + 4 * 28.349523125 * 61.5 / (c.volumes.end_of_boil * 31),
                      1.0e-9

      # 2 tablets/bbl × 7.999698 kettle bbl → 16
      assert Enum.find(c.lines, &(&1.id == aid.id)).auto_amount == 16.0
    end
  end
end
