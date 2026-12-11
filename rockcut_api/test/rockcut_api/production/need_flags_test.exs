defmodule RockcutApi.Production.NeedFlagsTest do
  @moduledoc """
  D67 Stop 5: the three planned-need flags on the schedule read
  (`ingredient_short`, `not_ready_to_use`, `volume_mismatch`; spec §6.1,
  §8.3, §4.2), substitutions moving need (and Undo, Remove, and a recipe
  change clearing them), and "Move the batch"'s date (`Planning.cover_day/3`).
  Made-up `[TEST]` products, lots and recipes.

  The recipe: 300 lb 2-Row per turn (mash), 2 lb Citra T90 Pellet per turn
  (boil), 1 lb Citra per turn dry hop on day 7; target yield 7 bbl. A batch
  of 2 turns needs 600 lb grain, 4 lb boil hops and 2 lb dry hops. Lots
  land in their default location (grain and hops: the Warehouse), where
  only grain is ready to use (seeded, §8.3), lead time 1 day.
  """
  use RockcutApi.DataCase, async: false

  import RockcutApi.ProductionFixtures

  alias RockcutApi.{AccountsFixtures, IngredientFixtures, Planning, RecipeFixtures, Recipes, Repo}
  alias RockcutApi.Brewing.Batch

  alias RockcutApi.Ingredients.{
    CategorySetting,
    Inventory,
    LocationReadiness,
    Locations,
    Orders,
    StockLocation,
    Substitutes
  }

  alias RockcutApi.Production.{
    BatchHistory,
    BatchSubstitution,
    Batches,
    Flags,
    Schedule,
    Signoffs,
    Substitutions,
    Undo
  }

  @brew ~D[2027-03-10]

  setup do
    user = AccountsFixtures.owner_fixture()
    c = IngredientFixtures.grain_catalog!()
    h = IngredientFixtures.hop_catalog!(c)

    grain_lot = IngredientFixtures.stocked_lot!(c.product, ~D[2026-01-05], "500", "G-1")
    hop_lot = IngredientFixtures.hop_lot!(h.hop_product, ~D[2026-01-05], "5", "12.0", "H-1")

    pils = Repo.insert!(%RockcutApi.Brewing.Ingredient{name: "Pilsner", category_id: c.base.id})
    barke = IngredientFixtures.product!(pils, c.rahr, [extract_fgdb: "81"], "Barke")
    IngredientFixtures.stocked_lot!(barke, ~D[2026-01-05], "1000", "B-1")

    brand = brand!("[TEST] Flag brand")
    recipe = RecipeFixtures.recipe!(brand)
    v = RecipeFixtures.version!(recipe)

    RecipeFixtures.line!(v, %{
      section: "grist",
      product_id: c.product.id,
      amount: 300,
      unit: "lb",
      use: "mash"
    })

    RecipeFixtures.line!(v, %{
      section: "hop_brew_day",
      ingredient_id: h.citra.id,
      form: "T90 Pellet",
      amount: 2,
      unit: "lb",
      use: "boil",
      minutes: 60
    })

    RecipeFixtures.line!(v, %{
      section: "hop_dry",
      ingredient_id: h.citra.id,
      form: "T90 Pellet",
      amount: 1,
      unit: "lb",
      day: 7
    })

    {:ok, v} = Recipes.publish(v.id, "minor", user)
    grist = Repo.get_by!(RockcutApi.Recipes.Line, version_id: v.id, section: "grist")

    %{
      user: user,
      c: c,
      h: h,
      brand: brand,
      recipe: recipe,
      version: v,
      grist: grist,
      template: ale_template!(),
      grain_lot: grain_lot,
      hop_lot: hop_lot,
      barke: barke
    }
  end

  defp plan(ctx, brew_on \\ @brew, extra \\ %{}) do
    plan!(
      ctx.brand,
      ctx.template,
      brew_on,
      Map.merge(
        %{"recipe_version_id" => ctx.version.id, "turns" => "2", "volume_bbl" => "14"},
        extra
      )
    )
  end

  defp flags(today) do
    {:ok, s} = Schedule.load(Date.add(today, -7), Date.add(today, 30), today)
    s.flags
  end

  defp kind(flags, kind), do: Enum.filter(flags, &(&1.kind == kind))
  defp of(flags, kind, batch), do: Enum.filter(kind(flags, kind), &(batch.id in &1.batch_ids))

  defp location(name), do: Repo.get_by!(StockLocation, name: name)

  defp ready!(type, name, available) do
    loc = location(name)
    now = DateTime.utc_now(:second)

    Repo.insert!(
      %LocationReadiness{
        category_key: type,
        location_id: loc.id,
        available: available,
        inserted_at: now,
        updated_at: now
      },
      on_conflict: [set: [available: available]],
      conflict_target: [:category_key, :location_id]
    )
  end

  defp lead!(type, days) do
    Repo.update_all(
      from(s in CategorySetting, where: s.category_key == ^type),
      set: [lead_days: days]
    )
  end

  defp move!(ctx, lot, qty, from, to) do
    {:ok, _} =
      Inventory.move(
        lot,
        %{
          "quantity" => qty,
          "from_location_id" => location(from).id,
          "to_location_id" => location(to).id,
          "occurred_on" => "2026-12-01"
        },
        ctx.user
      )
  end

  defp label(batch), do: "#{Batches.p_numbers()[batch.id]} [TEST] Flag brand"

  ## ingredient_short

  describe "ingredient_short (§6.1)" do
    test "one per batch and item, text, day; signature stable over two reads", ctx do
      b = plan(ctx)
      today = Date.add(@brew, -20)

      [grain] =
        of(flags(today), "ingredient_short", b) |> Enum.filter(&(&1.fix.type_key == "grains"))

      assert grain.message == "#{label(b)}: Rahr 2-Row short 100 lb on Mar 10"
      assert grain.key == "ingredient_short:#{b.id}:p#{ctx.c.product.id}"
      assert grain.fix.short == "100"
      assert grain.fix.product_id == ctx.c.product.id
      assert grain.fix.lines == [%{line_id: ctx.grist.id, product_id: ctx.c.product.id}]
      refute grain.muted

      # Hops: per variety + form; 5 lb covers the 4 lb boil, the dry hop is 1 lb short on day 7.
      [hop] =
        of(flags(today), "ingredient_short", b) |> Enum.filter(&(&1.fix.type_key == "hops"))

      assert hop.message =~ ~r/: Citra T90 Pellet short 1 lb on Mar 17$/

      again = of(flags(today), "ingredient_short", b)

      assert Enum.map(again, &{&1.key, &1.signature}) |> Enum.sort() ==
               Enum.map(of(flags(today), "ingredient_short", b), &{&1.key, &1.signature})
               |> Enum.sort()
    end

    test "on order is in the text, never clears it, and doesn't change the signature (L7)", ctx do
      b = plan(ctx)
      today = Date.add(@brew, -20)

      [before] =
        of(flags(today), "ingredient_short", b) |> Enum.filter(&(&1.fix.type_key == "grains"))

      {:ok, _} =
        Orders.create(
          %{
            "supplier_party_id" => ctx.c.bsg.id,
            "ordered_on" => "2026-12-01",
            "lines" => [
              %{"offer_id" => ctx.c.offer.id, "packs_ordered" => 2, "price_per_pack" => "40"}
            ]
          },
          ctx.user
        )

      [after_] =
        of(flags(today), "ingredient_short", b) |> Enum.filter(&(&1.fix.type_key == "grains"))

      assert after_.message == before.message <> " (2 packs on order)"
      assert after_.signature == before.signature
      assert after_.fix.on_order_packs == 2
    end

    test "a sign-off holds after a re-read and reopens when the shortage changes", ctx do
      b = plan(ctx)
      today = Date.add(@brew, -20)
      [f] = of(flags(today), "ingredient_short", b) |> Enum.filter(&(&1.fix.type_key == "grains"))
      {:ok, _} = Signoffs.sign_off(%{key: f.key, signature: f.signature}, ctx.user)

      [f] = of(flags(today), "ingredient_short", b) |> Enum.filter(&(&1.fix.type_key == "grains"))
      assert f.signed_off

      {:ok, _} = Batches.update(Repo.get!(Batch, b.id), %{"turns" => "3", "volume_bbl" => "21"})
      [f] = of(flags(today), "ingredient_short", b) |> Enum.filter(&(&1.fix.type_key == "grains"))
      refute f.signed_off
      assert f.was_signed_off
      assert f.message =~ "short 400 lb"
    end

    test "a grain with no stock at all is short; covered stock: no flag", ctx do
      b = plan(ctx)
      today = Date.add(@brew, -20)

      Repo.delete_all(
        from(m in RockcutApi.Ingredients.Movement, where: m.lot_id == ^ctx.grain_lot.id)
      )

      [f] = of(flags(today), "ingredient_short", b) |> Enum.filter(&(&1.fix.type_key == "grains"))
      assert f.message =~ "short 600 lb"

      Repo.delete_all(
        from(l in RockcutApi.Brewing.IngredientLot, where: l.id == ^ctx.grain_lot.id)
      )

      IngredientFixtures.stocked_lot!(ctx.c.product, ~D[2026-01-05], "600", "G-2")

      assert of(flags(today), "ingredient_short", b)
             |> Enum.filter(&(&1.fix.type_key == "grains")) == []
    end

    test "pencilled: muted", ctx do
      b = plan(ctx, @brew, %{"pencilled" => true})
      today = Date.add(@brew, -20)
      assert [f | _] = of(flags(today), "ingredient_short", b)
      assert f.muted
    end
  end

  ## Substitutions

  describe "Use a substitute (§6.2 item 2)" do
    setup ctx do
      {:ok, _} =
        Substitutes.put(RockcutApi.Ingredients.Products.get!(ctx.c.product.id), [ctx.barke.id])

      :ok
    end

    test "need moves to the substitute, the flag clears, History; Undo restores it", ctx do
      b = plan(ctx)
      today = Date.add(@brew, -20)

      assert [_] =
               of(flags(today), "ingredient_short", b)
               |> Enum.filter(&(&1.fix.type_key == "grains"))

      {:ok, {_sub, token}} =
        Undo.track(ctx.user, %{batches: [b.id]}, fn ->
          Substitutions.put(
            Repo.get!(Batch, b.id),
            %{"line_id" => ctx.grist.id, "product_id" => ctx.barke.id},
            ctx.user
          )
        end)

      assert of(flags(today), "ingredient_short", b)
             |> Enum.filter(&(&1.fix.type_key == "grains")) == []

      need = Planning.need(today: today)
      [e] = Planning.for_batch(need, b.id) |> Enum.filter(&(&1.line_id == ctx.grist.id))
      assert e.item == {:product, ctx.barke.id}
      assert Decimal.eq?(e.amount, 600)
      assert e.substitute_for.name == "Rahr 2-Row"
      assert e.name =~ "Barke"
      assert [%{text: "Substitute: Rahr 2-Row → " <> _}] = BatchHistory.list(b.id)

      {:ok, _} = Undo.undo(ctx.user, token)
      assert Repo.all(BatchSubstitution) == []
      assert BatchHistory.list(b.id) == []

      assert [_] =
               of(flags(today), "ingredient_short", b)
               |> Enum.filter(&(&1.fix.type_key == "grains"))
    end

    test "a changed amount (L10), Remove, and the refusals", ctx do
      b = Repo.get!(Batch, plan(ctx).id)

      {:ok, _} =
        Substitutions.put(
          b,
          %{"line_id" => ctx.grist.id, "product_id" => ctx.barke.id, "amount" => "250"},
          ctx.user
        )

      [e] =
        Planning.need(today: Date.add(@brew, -20))
        |> Planning.for_batch(b.id)
        |> Enum.filter(&(&1.line_id == ctx.grist.id))

      assert Decimal.eq?(e.amount, 500)

      {:ok, :removed} = Substitutions.remove(b, ctx.grist.id, ctx.user)
      assert Repo.all(BatchSubstitution) == []
      assert hd(BatchHistory.list(b.id)).text =~ "Substitute removed"

      refuse = fn attrs ->
        {:error, {:invalid, %{base: [s]}}} = Substitutions.put(b, attrs, ctx.user)
        s
      end

      assert refuse.(%{"line_id" => ctx.grist.id, "product_id" => ctx.h.hop_product.id}) =~
               "substitutes"

      assert refuse.(%{"line_id" => -1, "product_id" => ctx.barke.id}) =~ "grain line"

      assert refuse.(%{"line_id" => ctx.grist.id, "product_id" => ctx.barke.id, "amount" => "0"}) =~
               "more than 0"
    end

    test "a recipe or version change removes them with a History line", ctx do
      b = Repo.get!(Batch, plan(ctx).id)

      {:ok, _} =
        Substitutions.put(b, %{"line_id" => ctx.grist.id, "product_id" => ctx.barke.id}, ctx.user)

      {:ok, _} =
        Batches.update(Repo.get!(Batch, b.id), %{"recipe_version_id" => nil}, actor: ctx.user)

      assert Repo.all(BatchSubstitution) == []

      assert Enum.any?(
               BatchHistory.list(b.id),
               &(&1.text =~ "Substitutes removed with the recipe change")
             )
    end

    test "the product page list: grain only, no self, no duplicates; delete refusals", ctx do
      product = RockcutApi.Ingredients.Products.get!(ctx.c.product.id)
      hop = RockcutApi.Ingredients.Products.get!(ctx.h.hop_product.id)

      assert {:error, {:invalid, %{base: ["Only a grain product has substitutes."]}}} =
               Substitutes.put(hop, [])

      assert {:error, {:invalid, %{base: [_]}}} = Substitutes.put(product, [product.id])

      assert {:error, {:invalid, %{base: [_]}}} =
               Substitutes.put(product, [ctx.barke.id, ctx.barke.id])

      assert {:error, {:invalid, %{base: [s]}}} = Substitutes.put(product, [hop.id])
      assert s =~ "isn't grain"
      assert [%{id: id}] = Substitutes.list(product.id)
      assert id == ctx.barke.id

      b = Repo.get!(Batch, plan(ctx).id)

      {:ok, _} =
        Substitutions.put(b, %{"line_id" => ctx.grist.id, "product_id" => ctx.barke.id}, ctx.user)

      Repo.delete_all(
        from(l in RockcutApi.Brewing.IngredientLot, where: l.product_id == ^ctx.barke.id)
      )

      barke = RockcutApi.Ingredients.Products.get!(ctx.barke.id)

      assert {:error, {:invalid, %{base: [s]}}} = RockcutApi.Ingredients.Products.delete(barke)
      assert s =~ "is the substitute on"
    end
  end

  ## not_ready_to_use

  describe "not_ready_to_use (§8.3)" do
    test "the lead-time window: before, inside, on the use day, after; grain is ready from the Warehouse",
         ctx do
      b = plan(ctx)
      at = fn today -> of(flags(today), "not_ready_to_use", b) end

      assert at.(Date.add(@brew, -2)) == []
      assert [f] = at.(Date.add(@brew, -1))
      assert f.key == "not_ready_to_use:#{b.id}:hops:2027-03-10"

      assert f.message ==
               "#{label(b)}: brew day Mar 10 — 4 lb Citra T90 Pellet in the Warehouse, not ready to use (lot H-1)"

      assert [%{lot_id: lot, amount: "4", to_location_id: to}] = f.fix.moves
      assert lot == ctx.hop_lot.id
      assert to == location("On-site").id
      assert [_] = at.(@brew)
      # The dry hop day (Mar 17) isn't inside its window yet; after the brew day nothing for it.
      assert at.(Date.add(@brew, 1)) == []
      assert [g] = at.(Date.add(@brew, 6))
      assert g.message =~ "dry hop day Mar 17 — 1 lb Citra T90 Pellet in the Warehouse"

      lead!("hops", 8)
      assert length(at.(Date.add(@brew, -1))) == 2
    end

    test "moving the hops on site clears it; unticking the Warehouse for grain flags the grain",
         ctx do
      b = plan(ctx)
      today = Date.add(@brew, -1)

      move!(
        ctx,
        Repo.get!(RockcutApi.Brewing.IngredientLot, ctx.hop_lot.id),
        "5",
        "Warehouse",
        "On-site"
      )

      assert of(flags(today), "not_ready_to_use", b) == []

      ready!("grains", "Warehouse", false)
      assert [f] = of(flags(today), "not_ready_to_use", b)
      assert f.message =~ "brew day Mar 10 — 500 lb Rahr 2-Row in the Warehouse"
    end

    test "a new location starts unticked; ticking it clears", ctx do
      b = plan(ctx)
      today = Date.add(@brew, -1)
      {:ok, cold} = Locations.create(%{"name" => "Cold room"})

      move!(
        ctx,
        Repo.get!(RockcutApi.Brewing.IngredientLot, ctx.hop_lot.id),
        "5",
        "Warehouse",
        "Cold room"
      )

      assert [f] = of(flags(today), "not_ready_to_use", b)
      assert f.message =~ "in the Cold room"

      ready!("hops", "Cold room", true)
      assert of(flags(today), "not_ready_to_use", b) == []
      assert cold.name == "Cold room"
    end

    test "stock split across two locations: only the part not ready is named", ctx do
      b = plan(ctx)
      today = Date.add(@brew, -1)
      # On-site 3, Warehouse 2: the 4 lb boil draws On-site (ready to use) 3, Warehouse 1.
      move!(
        ctx,
        Repo.get!(RockcutApi.Brewing.IngredientLot, ctx.hop_lot.id),
        "3",
        "Warehouse",
        "On-site"
      )

      assert [f] = of(flags(today), "not_ready_to_use", b)
      assert f.message =~ "— 1 lb Citra T90 Pellet in the Warehouse, not ready"
      assert [%{amount: "1"}] = f.fix.moves
      assert of(flags(today), "not_ready_to_use", b) |> hd() |> Map.get(:signature) == f.signature
    end

    test "QA gap 5: the Move fix clears the flag though the lot has more in the Warehouse; need agrees",
         ctx do
      # An older 21 lb lot of the same hop, drawn first; the boil takes 4 lb.
      big = IngredientFixtures.hop_lot!(ctx.h.hop_product, ~D[2025-12-01], "21", "12.0", "H-0")
      b = plan(ctx)
      today = Date.add(@brew, -1)

      assert [f] = of(flags(today), "not_ready_to_use", b)

      assert [%{lot_id: lot_id, amount: "4", from_location_id: from, to_location_id: to}] =
               f.fix.moves

      assert lot_id == big.id

      # The fix: move the 4 lb to the first available location. 17 stay in the Warehouse.
      {:ok, _} =
        Inventory.move(
          Repo.get!(RockcutApi.Brewing.IngredientLot, big.id),
          %{
            "quantity" => "4",
            "from_location_id" => from,
            "to_location_id" => to,
            "occurred_on" => "2026-12-01"
          },
          ctx.user
        )

      assert of(flags(today), "not_ready_to_use", b) == []

      # Need draws the boil from On-site, the dry hop (later) from the Warehouse.
      boil =
        Planning.need(today: today)
        |> Planning.for_batch(b.id)
        |> Enum.find(&(&1.use == "boil"))

      assert [%{lot_id: ^lot_id, location_id: on_site}] = boil.draws
      assert on_site == location("On-site").id
    end

    test "pencilled: muted", ctx do
      b = plan(ctx, @brew, %{"pencilled" => true})
      assert [f] = of(flags(Date.add(@brew, -1)), "not_ready_to_use", b)
      assert f.muted
    end
  end

  ## volume_mismatch

  describe "volume_mismatch (§4.2, L2)" do
    test "compared at 2 places; text; sign-off reopens on a change", ctx do
      today = Date.add(@brew, -20)
      ok = plan(ctx, @brew, %{"volume_bbl" => "14.004"})
      assert of(flags(today), "volume_mismatch", ok) == []

      b = plan(ctx, Date.add(@brew, 1), %{"volume_bbl" => "15"})
      assert [f] = of(flags(today), "volume_mismatch", b)
      assert f.message == "#{label(b)}: batch is 15 bbl, 2 turns × 7 bbl = 14 bbl"
      # QA gap 8: Set volume sends the batch's version back.
      assert f.fix == %{
               type: "volume",
               volume: "14",
               turns: 2,
               lock_version: reload(b).lock_version
             }

      {:ok, _} = Signoffs.sign_off(%{key: f.key, signature: f.signature}, ctx.user)
      assert [%{signed_off: true}] = of(flags(today), "volume_mismatch", b)

      {:ok, _} = Batches.update(Repo.get!(Batch, b.id), %{"volume_bbl" => "16"})
      assert [%{signed_off: false, was_signed_off: true}] = of(flags(today), "volume_mismatch", b)

      {:ok, _} = Batches.update(Repo.get!(Batch, b.id), %{"volume_bbl" => "14"})
      assert of(flags(today), "volume_mismatch", b) == []
    end

    test "pencilled: muted", ctx do
      b = plan(ctx, @brew, %{"volume_bbl" => "15", "pencilled" => true})
      assert [%{muted: true}] = of(flags(Date.add(@brew, -20)), "volume_mismatch", b)
    end
  end

  ## Move the batch's date

  describe "cover_day (§6.2 item 4)" do
    test "the latest day before the brew day on which stock covers it; nil when never", ctx do
      today = Date.add(@brew, -20)
      # Both 1 turn (300 lb each), 500 lb on hand: the first is covered, the second 100 lb short.
      first = plan(ctx, @brew, %{"turns" => "1", "volume_bbl" => "7"})
      second = plan(ctx, Date.add(@brew, 5), %{"turns" => "1", "volume_bbl" => "7"})
      key = "p#{ctx.c.product.id}"

      assert of(flags(today), "ingredient_short", first)
             |> Enum.filter(&(&1.fix.type_key == "grains")) == []

      assert Planning.cover_day(second.id, key, today: today) == Date.add(@brew, -1)
      assert Planning.cover_day(first.id, key, today: today) == nil

      # Nothing on hand at all: no day covers it.
      Repo.delete_all(
        from(m in RockcutApi.Ingredients.Movement, where: m.lot_id == ^ctx.grain_lot.id)
      )

      assert Planning.cover_day(second.id, key, today: today) == nil
    end
  end

  test "Flags.compute with no need in the world adds none of them" do
    assert Flags.compute(%{parts: [], cips: [], tanks: [], today: @brew}, []) == []
  end
end
