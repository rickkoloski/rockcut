defmodule RockcutApi.Seeds.D64SeedsTest do
  @moduledoc """
  D64 spec Amendment, plan Seeds: `seeds/d64_reference.exs` (through
  `priv/repo/seeds.exs`) twice gives the same rows, and its log line says
  what it added: 3 companies, 10 new ingredients (Chico Ale is there from
  `seeds.exs`), 11 products, 11 offers and 2 prices the first time, 0 new
  the second. No lots. Spot checks, and the old seeded US-05 → Chico Ale.
  """
  # Not async: seeds.exs runs the synthetic setup (global env reads).
  use RockcutApi.DataCase, async: false

  import Ecto.Query
  import ExUnit.CaptureIO

  alias RockcutApi.Brewing.{
    CategoryFieldDefinition,
    Ingredient,
    IngredientCategory,
    IngredientLot
  }

  alias RockcutApi.Ingredients.{Catalog, OfferPrice, Product, Products, SupplierOffer}
  alias RockcutApi.Yeast.StrainType

  @moduletag :capture_log

  defp seed!, do: capture_io(fn -> Code.eval_file("priv/repo/seeds.exs") end)

  defp log_line(output),
    do: output |> String.split("\n") |> Enum.find(&String.starts_with?(&1, "D64 reference:"))

  defp ingredients do
    from i in Ingredient,
      where: i.category_id in ^Catalog.category_ids(["yeast"]),
      where: not like(i.name, "[SEED]%") and not like(i.name, "[TEST-TEMP]%")
  end

  defp products,
    do: from(p in Product, join: i in subquery(ingredients()), on: i.id == p.ingredient_id)

  defp offers,
    do: from(o in SupplierOffer, join: p in subquery(products()), on: p.id == o.product_id)

  defp counts do
    %{
      ingredients: Repo.aggregate(ingredients(), :count),
      products: Repo.aggregate(products(), :count),
      offers: Repo.aggregate(offers(), :count),
      prices:
        Repo.aggregate(
          from(p in OfferPrice, join: o in subquery(offers()), on: o.id == p.offer_id),
          :count
        ),
      lots:
        Repo.aggregate(
          from(l in IngredientLot, join: p in subquery(products()), on: p.id == l.product_id),
          :count
        )
    }
  end

  defp product!(code) do
    Repo.one!(
      from p in Product,
        where: p.name == ^code,
        preload: [:manufacturer, ingredient: :category, offers: :supplier]
    )
  end

  test "twice: the log line's counts, then 0 new; 11 strains, products and offers, 2 prices, no lots" do
    first = log_line(seed!())

    assert first ==
             "D64 reference: 3 companies, 10 new ingredients, 11 new products, 11 new offers, 2 new prices"

    assert counts() == %{ingredients: 11, products: 11, offers: 11, prices: 2, lots: 0}

    second = log_line(seed!())

    assert second ==
             "D64 reference: 3 companies, 0 new ingredients, 0 new products, 0 new offers, 0 new prices"

    assert counts() == %{ingredients: 11, products: 11, offers: 11, prices: 2, lots: 0}

    # No old yeast fields, and none of the three removed strains.
    yeast = Repo.one!(from c in IngredientCategory, where: c.key == "yeast")
    refute Repo.exists?(from d in CategoryFieldDefinition, where: d.category_id == ^yeast.id)

    refute Repo.exists?(
             from i in Ingredient, where: i.name in ["US-05", "WLP001", "Wyeast 1056", "WLP002"]
           )
  end

  test "spot checks: US-05, II-711, WLPMD4000, Lactobacillus brevis" do
    seed!()

    us05 = product!("US-05")
    assert Products.display_name(us05) == "Chico Ale US-05 · Fermentis"
    assert {us05.form, us05.unit, Products.unit_label(us05)} == {"Dry", "each", "bricks"}
    [offer] = us05.offers
    assert {offer.supplier.name, offer.pack_name, offer.pack_note} == {"BSG", "brick", "500 g"}
    assert Decimal.eq?(offer.pack_size, 1)

    assert [%{price_per_pack: price, effective_on: ~D[2026-11-22]}] =
             Repo.all(from p in OfferPrice, where: p.offer_id == ^offer.id)

    assert Decimal.eq?(price, "76.99")

    monk = product!("II-711")
    assert Products.display_name(monk) == "German Monk Lager II-711 · Inland Island"
    assert Products.unit_label(monk) == "pitchables"
    [offer] = monk.offers

    assert {offer.supplier.name, offer.pack_name, offer.pack_note} ==
             {"Inland Island", "pitchable", nil}

    refute Repo.exists?(from p in OfferPrice, where: p.offer_id == ^offer.id)

    modi = product!("WLPMD4000")
    assert Products.display_name(modi) == "Vermont Ale Modi WLPMD4000 · White Labs"
    assert hd(modi.offers).supplier.name == "White Labs"

    types =
      from(i in Ingredient,
        join: t in StrainType,
        on: t.id == i.yeast_strain_type_id,
        select: {i.name, t.name}
      )
      |> Repo.all()
      |> Map.new()

    assert types["Lactobacillus brevis"] == "Lacto"
    assert types["Brett Brux III"] == "Brett"
    assert types["Dry Lager"] == "Lager"
    assert types["Chico Ale"] == "Ale"
  end

  test "an old seeded US-05 becomes Chico Ale, keeping its id; an edit made on the screens sticks" do
    seed!()
    chico = Repo.one!(from i in Ingredient, where: i.name == "Chico Ale")

    # As a database seeded before D64: the strain is called US-05.
    Repo.update!(Ecto.Changeset.change(chico, name: "US-05"))
    seed!()
    assert Repo.get!(Ingredient, chico.id).name == "Chico Ale"
    assert counts().ingredients == 11

    # A price and a pack note edited on the screens aren't put back.
    offer = hd(product!("S-04").offers)
    Repo.update!(Ecto.Changeset.change(offer, pack_note: "11.5 g × 40"))
    seed!()
    assert Repo.get!(SupplierOffer, offer.id).pack_note == "11.5 g × 40"
  end

  describe "D64 Stop 4: synthetic [SEED] yeast" do
    alias RockcutApi.Brewing.Batch
    alias RockcutApi.Production.Step
    alias RockcutApi.Tasks.Task
    alias RockcutApi.Yeast.{Brink, Count, Entry, Harvest, Harvests}

    defp yeast_state do
      today = RockcutApi.Tasks.today()

      seed_products =
        Repo.all(
          from p in Product,
            join: i in assoc(p, :ingredient),
            # D68 Stop 2: not the [SEED] recipes' sample yeast.
            where:
              like(i.name, "[SEED]%") and not like(i.name, "[SEED] Sample %") and
                i.category_id in ^Catalog.category_ids(["yeast"]),
            order_by: i.name,
            preload: [:lots, :feature_values, offers: :prices],
            select: {i.name, p}
        )
        |> Enum.map(fn {name, p} ->
          {name, p.name, p.form, p.min_on_hand_packs, length(p.lots), length(p.offers),
           Enum.map(p.feature_values, &Decimal.to_string(Decimal.normalize(&1.value)))}
        end)

      yb2 = Repo.get_by!(Brink, name: "YB2")
      yb3 = Repo.get_by!(Brink, name: "YB3")
      record = Harvests.open_record(yb2.id)

      harvest_steps =
        Repo.all(
          from s in Step,
            join: t in assoc(s, :step_type),
            join: b in Batch,
            on: b.id == s.batch_id,
            where: t.behavior == "yeast_harvest" and like(b.notes, "[SEED]%"),
            order_by: b.batch_number,
            select: {b.batch_number, s.due_on, s.done_on, s.yeast_outcome}
        )

      %{
        products: seed_products,
        yb2:
          record &&
            {Decimal.to_string(Decimal.normalize(Harvests.on_hand(record))), record.generation,
             Repo.all(from c in Count, where: c.harvest_id == ^record.id, select: c.counted_on)},
        yb2_entry_step:
          record &&
            Repo.one(
              from e in Entry,
                where: e.harvest_id == ^record.id,
                select: not is_nil(e.production_step_id)
            ),
        yb3: {yb3.dirty, Harvests.open_record(yb3.id)},
        open_yeast_tasks:
          Repo.all(
            from t in Task,
              where: not is_nil(t.yeast_brink_id) and is_nil(t.completed_at),
              order_by: t.title,
              select: t.title
          ),
        steps: harvest_steps,
        records: Repo.aggregate(Harvest, :count),
        # Done ones too: a setup doesn't pile up last setup's Count task.
        yeast_tasks: Repo.aggregate(from(t in Task, where: not is_nil(t.yeast_brink_id)), :count),
        today: today
      }
    end

    test "setup twice: the products, Galactic #40's harvest due today, #41's 42 lb gen 2 in YB2 counted 3 days ago, YB3 dirty with Clean YB3" do
      seed!()
      {:ok, _} = RockcutApi.Seeds.Synthetic.setup()
      first = yeast_state()
      {:ok, _} = RockcutApi.Seeds.Synthetic.setup()
      assert yeast_state() == first

      today = first.today
      on = Date.add(today, -3)

      assert first.products == [
               {"[SEED] Dry Ale", "SD-1", "Dry", 2, 1, 1, []},
               {"[SEED] Liquid Ale", "SL-1", "Liquid", 2, 1, 1, ["7"]}
             ]

      assert first.steps == [{"40", today, nil, nil}, {"41", on, on, "harvested"}]
      assert first.yb2 == {"42", 2, [on]}
      assert first.yb2_entry_step
      assert first.yb3 == {true, nil}
      assert first.open_yeast_tasks == ["Clean YB3"]
      assert first.records == 1
      assert first.yeast_tasks == 2
    end

    test "a QA pitch into a [SEED] batch doesn't stop the next setup (the link goes); [TEST-TEMP] brinks go" do
      seed!()
      {:ok, _} = RockcutApi.Seeds.Synthetic.setup()

      galactic =
        Repo.one!(from b in Batch, where: like(b.notes, "[SEED]%") and b.batch_number == "40")

      # A lot of a reference product (not [SEED]'s, which goes with its product).
      us05 = Repo.get_by!(Product, name: "US-05")

      lot =
        Repo.insert!(%IngredientLot{
          ingredient_id: us05.ingredient_id,
          product_id: us05.id,
          pack_name: "brick",
          pack_size: Decimal.new(1),
          lot_number: "QA-1",
          received_date: RockcutApi.Tasks.today()
        })

      Repo.insert!(%RockcutApi.Ingredients.Movement{
        lot_id: lot.id,
        location_id: RockcutApi.Ingredients.Locations.default_id_for_lot(lot.id),
        kind: "used",
        quantity: Decimal.new(-1),
        occurred_on: RockcutApi.Tasks.today(),
        batch_id: galactic.id
      })

      temp = Repo.insert!(%Brink{name: "[TEST-TEMP] YB-x", active: false})
      Repo.insert!(%Harvest{brink_id: temp.id, status: "voided"})

      assert {:ok, _} = RockcutApi.Seeds.Synthetic.setup()
      refute Repo.get(Brink, temp.id)
      assert yeast_state().yb2 |> elem(0) == "42"
    end

    test "cleanup_temp: a [TEST-TEMP] batch a reference lot was pitched into goes, the pitch stays without it" do
      seed!()
      {:ok, _} = RockcutApi.Seeds.Synthetic.setup()

      brand =
        Repo.insert!(%RockcutApi.Brewing.Brand{
          category_id: RockcutApi.Brewing.ale_id(),
          name: "[TEST-TEMP] Galactic x",
          status: "active"
        })

      batch = Repo.insert!(%Batch{brand_id: brand.id, status: "planned"})
      us05 = Repo.get_by!(Product, name: "US-05")

      lot =
        Repo.insert!(%IngredientLot{
          ingredient_id: us05.ingredient_id,
          product_id: us05.id,
          pack_name: "brick",
          pack_size: Decimal.new(1),
          lot_number: "QA-2",
          received_date: RockcutApi.Tasks.today()
        })

      pitch =
        Repo.insert!(%RockcutApi.Ingredients.Movement{
          lot_id: lot.id,
          location_id: RockcutApi.Ingredients.Locations.default_id_for_lot(lot.id),
          kind: "used",
          quantity: Decimal.new(-1),
          occurred_on: RockcutApi.Tasks.today(),
          batch_id: batch.id
        })

      assert :ok = RockcutApi.Seeds.Synthetic.cleanup_temp()
      refute Repo.get(Batch, batch.id)
      assert Repo.get!(RockcutApi.Ingredients.Movement, pitch.id).batch_id == nil
    end

    test "lead decisions 1, item 5: a QA harvest of [SEED] Dry Ale into YB1 doesn't stop setup; YB1 reads empty, the entries stay" do
      seed!()
      {:ok, _} = RockcutApi.Seeds.Synthetic.setup()
      yb1 = Repo.get_by!(Brink, name: "YB1")
      dry = Repo.get_by!(Product, name: "SD-1")
      brewer = Repo.get_by!(RockcutApi.Accounts.User, email: "brewer1@rockcut-test.com")

      enos =
        Repo.one!(from b in Batch, where: like(b.notes, "[SEED]%") and b.batch_number == "41")

      {:ok, record} =
        Harvests.harvest(
          %{
            "brink_id" => yb1.id,
            "lb" => "12",
            "occurred_on" => Date.to_iso8601(RockcutApi.Tasks.today()),
            "batch_id" => enos.id,
            "product_ids" => [dry.id],
            "generation" => 1
          },
          %{brewer | on_device_id: nil}
        )

      log =
        ExUnit.CaptureLog.capture_log(fn ->
          assert {:ok, _} = RockcutApi.Seeds.Synthetic.setup()
        end)

      assert log =~ "YB1 held tagged yeast"
      assert Harvests.open_record(yb1.id) == nil
      assert Repo.get!(Harvest, record.id).status == "voided"
      assert Repo.exists?(from e in Entry, where: e.harvest_id == ^record.id)
      # The [SEED] data is back as it was.
      assert yeast_state().yb2 |> elem(0) == "42"
    end

    test "lead decisions 3: cleanup_temp takes [TEST-TEMP] strain types nothing else uses; others stay" do
      seed!()
      temp = Repo.insert!(%StrainType{name: "[TEST-TEMP] Check type", position: 90})
      used = Repo.insert!(%StrainType{name: "[TEST-TEMP] Used type", position: 91})
      ale = Repo.get_by!(Ingredient, name: "Chico Ale")
      Repo.update!(Ecto.Changeset.change(ale, yeast_strain_type_id: used.id))

      assert :ok = RockcutApi.Seeds.Synthetic.cleanup_temp()
      refute Repo.get(StrainType, temp.id)
      assert Repo.get(StrainType, used.id)
      assert Repo.get_by(StrainType, name: "Ale")
    end
  end
end
