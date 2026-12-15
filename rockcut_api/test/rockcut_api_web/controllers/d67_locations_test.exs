defmodule RockcutApiWeb.D67LocationsTest do
  @moduledoc """
  D67 Stop 3 (spec §8.1–8.3; decisions 10–12, L11, L12; the lead's two
  readings): stock locations.

    * Every write path from the Stop 3 list writes a location: Record
      movement (outgoing on a lot, Oldest first, incoming), pitch, count,
      receiving, a new lot's first movement, Move.
    * Draws follow the one draw order (lead decisions 1 item 7, QA gap 5):
      stock ready to use first, then the oldest lot, then the smallest share
      (ties: lowest position).
    * A count is of one location; with none, the one location holding stock,
      else 422 "Pick the location you counted".
    * Move: a `moved` pair, too much and the same location refused.
    * Reads: per-location sums equal the lot's total; totals, valuation and
      To order don't change when stock moves.
    * The Locations list and Ready to use rules.
    * The default rule (seeds, receiving, new lots) is the migration's.
  """
  use RockcutApiWeb.ConnCase, async: false

  import RockcutApi.PersonaFixtures
  import RockcutApi.IngredientFixtures
  import Ecto.Query, only: [from: 2]

  alias RockcutApi.{Repo, Tasks}
  alias RockcutApi.Brewing.{Ingredient, IngredientCategory, IngredientLot}
  alias RockcutApi.Ingredients.{Inventory, Locations, Movement, Products, Valuation}

  setup do
    p = personas(~w(brewer1 breweryMgr owner))
    c = grain_catalog!()
    price!(c.offer, "44.00")

    Map.merge(c, %{
      p: p,
      brewer: p["brewer1"],
      mgr: p["breweryMgr"],
      w: Locations.default_id_for_key("grains"),
      o: Locations.default_id_for_key("sugars")
    })
  end

  defp today, do: Tasks.today()
  defp iso(offset \\ 0), do: Date.to_iso8601(Date.add(today(), offset))

  defp req(user, verb, path, params \\ %{}) do
    conn = call(user, verb, path, params)
    {conn.status, if(conn.resp_body == "", do: nil, else: Jason.decode!(conn.resp_body))}
  end

  defp base({422, %{"errors" => %{"base" => [message]}}}), do: message
  defp base(other), do: flunk("expected a 422 sentence, got #{inspect(other)}")

  defp eq(a, b), do: Decimal.eq?(Decimal.new(to_string(a)), Decimal.new(to_string(b)))

  # `%{location_id => on_hand}` of a lot, zeros dropped.
  defp at(lot_id) do
    Locations.on_hand([lot_id])
    |> Map.fetch!(lot_id)
    |> Enum.reject(fn {_, q} -> Decimal.eq?(q, 0) end)
    |> Map.new(fn {k, q} -> {k, Decimal.to_string(Decimal.normalize(q), :normal)} end)
  end

  defp move!(c, lot, from, to, quantity) do
    assert {201, _} =
             req(c.brewer, :post, "/api/ingredient_lots/#{lot.id}/move", %{
               from_location_id: from,
               to_location_id: to,
               quantity: quantity,
               occurred_on: iso()
             })
  end

  # A grain lot (Warehouse by default) with `warehouse` there and `on_site` moved On-site.
  defp split_lot!(c, received, warehouse, on_site, number) do
    lot = stocked_lot!(c.product, received, to_string(warehouse + on_site), number)
    if on_site > 0, do: move!(c, lot, c.w, c.o, to_string(on_site))
    lot
  end

  describe "the default rule (decision 11, L11)" do
    test "seeds, receiving and new lots use the migration's rule for every category key", c do
      # The migration's fill, as SQL, against `default_id_for_lot/1` on a lot of each.
      d = d65_catalog!()
      y = yeast_catalog!()
      unkeyed = Repo.insert!(%IngredientCategory{name: "[T] Unkeyed"})
      specialty = Repo.insert!(%IngredientCategory{name: "[T] Specialty", parent_id: c.grains.id})

      categories = [
        c.base,
        specialty,
        c.hops,
        d.fruits,
        d.spices,
        d.sugars,
        d.salts,
        d.process_aids,
        d.consumables,
        y.yeast,
        unkeyed
      ]

      lots =
        for {cat, i} <- Enum.with_index(categories) do
          ing = Repo.insert!(%Ingredient{name: "[T] rule #{i}", category_id: cat.id})
          Repo.insert!(%IngredientLot{ingredient_id: ing.id, lot_number: "R#{i}"})
        end

      %{rows: rows} =
        Repo.query!(
          """
          SELECT l.id,
            CASE WHEN coalesce(c.key, p.key) IN ('grains', 'hops')
              THEN (SELECT id FROM stock_locations WHERE name = 'Warehouse')
              ELSE (SELECT id FROM stock_locations WHERE name = 'On-site') END
          FROM ingredient_lots l
          JOIN ingredients i ON i.id = l.ingredient_id
          LEFT JOIN ingredient_categories c ON c.id = i.category_id
          LEFT JOIN ingredient_categories p ON p.id = c.parent_id
          WHERE l.id IN (#{Enum.map_join(lots, ", ", & &1.id)})
          """,
          []
        )

      migration = Map.new(rows, fn [id, loc] -> {id, loc} end)

      for lot <- lots,
          do: assert(Locations.default_id_for_lot(lot) == migration[lot.id], lot.lot_number)

      # Warehouse for grain (both) and hops; On-site for the other nine.
      assert Enum.count(lots, &(migration[&1.id] == c.w)) == 3

      for key <- ~w(grains hops),
          do: assert(Locations.default_name_for_key(key) == "Warehouse")

      for key <- [nil | ~w(fruits spices sugars consumables yeast future)],
          do: assert(Locations.default_name_for_key(key) == "On-site")

      # The reference seeds (they run on prod) take the rule from the helper.
      for file <- ~w(priv/repo/seeds/hop_reference.exs priv/repo/seeds/d63_reference.exs),
          do: assert(File.read!(file) =~ "Locations.default_id_for_lot(lot.id)", file)
    end

    test "a renamed or inactive default falls back to the first active location", c do
      {:ok, _} = Locations.update(Locations.get!(c.w), %{"name" => "Main store"})
      assert Locations.default_id_for_key("grains") == hd(Locations.active()).id
    end
  end

  describe "Record movement (§8.2)" do
    test "used on a lot: the smaller share first (both ready to use for grain), then the next; one named: only it",
         c do
      lot = split_lot!(c, ~D[2026-01-05], 60, 40, "A")
      assert at(lot.id) == %{c.w => "60", c.o => "40"}

      assert {201, %{"data" => [m]}} =
               req(c.brewer, :post, "/api/inventory_movements", %{
                 kind: "used",
                 quantity: "10",
                 occurred_on: iso(),
                 lot_id: lot.id
               })

      assert m["location_id"] == c.o and m["location"] == "On-site"

      # 60 / 30: 70 takes 30 On-site, then 40 from the Warehouse.
      assert {201, %{"data" => ms}} =
               req(c.brewer, :post, "/api/inventory_movements", %{
                 kind: "used",
                 quantity: "70",
                 occurred_on: iso(),
                 lot_id: lot.id
               })

      assert Enum.map(ms, &{&1["location_id"], &1["quantity"]}) == [{c.o, "-30"}, {c.w, "-40"}]
      assert at(lot.id) == %{c.w => "20"}

      # Warehouse named: 25 is more than it has.
      assert base(
               req(c.brewer, :post, "/api/inventory_movements", %{
                 kind: "used",
                 quantity: "25",
                 occurred_on: iso(),
                 lot_id: lot.id,
                 location_id: c.w
               })
             ) =~ "That's more than lot A has in Warehouse"

      assert {201, _} =
               req(c.brewer, :post, "/api/inventory_movements", %{
                 kind: "used",
                 quantity: "5",
                 occurred_on: iso(),
                 lot_id: lot.id,
                 location_id: c.w
               })

      assert at(lot.id) == %{c.w => "15"}
    end

    test "the draw order (QA gap 5): ready to use before lot age, then the smallest share", c do
      # Grain ready to use On-site only.
      {:ok, _} =
        Locations.update_readiness(%{
          "types" => [%{"key" => "grains", "lead_days" => 1, "available" => [c.o]}]
        })

      # 50 Warehouse / 10 On-site: a 5 lb draw is all On-site.
      lot = split_lot!(c, ~D[2026-01-05], 50, 10, "R")

      assert {201, %{"data" => [m]}} =
               req(c.brewer, :post, "/api/inventory_movements", %{
                 kind: "used",
                 quantity: "5",
                 occurred_on: iso(),
                 lot_id: lot.id
               })

      assert m["location_id"] == c.o

      # An older lot all in the Warehouse waits for the newer On-site stock
      # (R's 5 On-site is the oldest available piece, then NEW's 8).
      newer = split_lot!(c, ~D[2026-03-01], 0, 8, "NEW")

      {201, %{"data" => ms}} =
        req(c.brewer, :post, "/api/inventory_movements", %{
          kind: "used",
          quantity: "15",
          occurred_on: iso(),
          product_id: c.product.id,
          allocation: "oldest_first"
        })

      assert Enum.map(ms, &{&1["lot_id"], &1["location_id"], &1["quantity"]}) == [
               {lot.id, c.o, "-5"},
               {newer.id, c.o, "-8"},
               {lot.id, c.w, "-2"}
             ]

      # A lot preference (D66's brew day) goes first from any location.
      Repo.transaction(fn ->
        assert {:ok, [{%{id: id}, loc, q}]} =
                 Inventory.allocate(c.product.id, Decimal.new(3), {:prefer, lot.id})

        assert {id, loc} == {lot.id, c.w} and Decimal.eq?(q, 3)
      end)
    end

    test "ties go to the lowest position", c do
      lot = split_lot!(c, ~D[2026-01-05], 30, 30, "T")

      {201, %{"data" => [m]}} =
        req(c.brewer, :post, "/api/inventory_movements", %{
          kind: "used",
          quantity: "5",
          occurred_on: iso(),
          lot_id: lot.id
        })

      assert m["location_id"] == c.w
    end

    test "Oldest first keeps lot age first: a location never jumps an older lot", c do
      old = split_lot!(c, ~D[2026-01-01], 10, 20, "OLD")
      new = split_lot!(c, ~D[2026-02-01], 500, 0, "NEW")

      {201, %{"data" => ms}} =
        req(c.brewer, :post, "/api/inventory_movements", %{
          kind: "used",
          quantity: "35",
          occurred_on: iso(),
          product_id: c.product.id,
          allocation: "oldest_first"
        })

      # Grain is ready to use in both: the older lot's smaller share first.
      assert Enum.map(ms, &{&1["lot_id"], &1["location_id"], &1["quantity"]}) == [
               {old.id, c.w, "-10"},
               {old.id, c.o, "-20"},
               {new.id, c.w, "-5"}
             ]

      # Oldest first in one location: the older lot's On-site stock is gone, so the newer's.
      assert base(
               req(c.brewer, :post, "/api/inventory_movements", %{
                 kind: "used",
                 quantity: "1",
                 occurred_on: iso(),
                 product_id: c.product.id,
                 allocation: "oldest_first",
                 location_id: c.o
               })
             ) =~ "in On-site"
    end

    test "incoming onto a lot: where most of it is, else the category default; a location given wins",
         c do
      lot = split_lot!(c, ~D[2026-01-05], 10, 40, "IN")
      mountain = c.mountain.id

      {201, %{"data" => [m]}} =
        req(c.brewer, :post, "/api/inventory_movements", %{
          kind: "traded_in",
          quantity: "5",
          occurred_on: iso(),
          lot_id: lot.id,
          party_id: mountain
        })

      assert m["location_id"] == c.o

      {201, %{"data" => [m]}} =
        req(c.brewer, :post, "/api/inventory_movements", %{
          kind: "loaned_in",
          quantity: "5",
          occurred_on: iso(),
          lot_id: lot.id,
          party_id: mountain,
          location_id: c.w
        })

      assert m["location_id"] == c.w

      empty = stocked_lot!(c.product, ~D[2026-01-06], "10", "EMPTY")
      used = %{kind: "used", quantity: "10", occurred_on: iso(), lot_id: empty.id}
      {201, _} = req(c.brewer, :post, "/api/inventory_movements", used)

      {201, %{"data" => [m]}} =
        req(c.brewer, :post, "/api/inventory_movements", %{
          kind: "traded_in",
          quantity: "3",
          occurred_on: iso(),
          lot_id: empty.id,
          party_id: mountain
        })

      assert m["location_id"] == c.w
    end

    test "an inactive or unknown location is refused; a move isn't recorded here", c do
      lot = stocked_lot!(c.product, ~D[2026-01-05], "10", "X")
      {:ok, cold} = Locations.create(%{"name" => "Cold room"})
      {:ok, _} = Locations.update(cold, %{"active" => false})

      body = %{kind: "used", quantity: "1", occurred_on: iso(), lot_id: lot.id}

      assert base(
               req(
                 c.brewer,
                 :post,
                 "/api/inventory_movements",
                 Map.put(body, :location_id, cold.id)
               )
             ) ==
               "Cold room isn't in use"

      assert {422, %{"errors" => %{"location_id" => ["does not exist"]}}} =
               req(
                 c.brewer,
                 :post,
                 "/api/inventory_movements",
                 Map.put(body, :location_id, 99_999)
               )

      assert {422, %{"errors" => %{"kind" => ["Moves are recorded with Move"]}}} =
               req(c.brewer, :post, "/api/inventory_movements", Map.put(body, :kind, "moved"))
    end
  end

  describe "pitch (D64)" do
    test "a pitch draws like any use and names its location", c do
      y = yeast_catalog!()
      product = yeast_product!(y.chico, y.fermentis, "US-05")
      lot = stocked_lot!(product, ~D[2026-01-05], "4", "Y1")
      batch = batch!("41")

      {201, %{"data" => [m]}} =
        req(c.brewer, :post, "/api/ingredient_products/#{product.id}/pitch", %{
          quantity: "1",
          occurred_on: iso(),
          batch_id: batch.id,
          lot_id: lot.id
        })

      assert m["location_id"] == c.o and m["batch_id"] == batch.id
    end
  end

  describe "count (§8.2, reading 2)" do
    test "a total count of one location changes only that location; no change leaves a 0 there",
         c do
      lot = split_lot!(c, ~D[2026-01-05], 60, 40, "C")
      path = "/api/ingredient_products/#{c.product.id}/count"

      {201, %{"data" => [m]}} =
        req(c.brewer, :post, path, %{
          mode: "total",
          counted: "30",
          counted_on: iso(),
          location_id: c.o
        })

      assert m["location_id"] == c.o and eq(m["quantity"], -10)
      assert at(lot.id) == %{c.w => "60", c.o => "30"}

      {201, %{"data" => [m]}} =
        req(c.brewer, :post, path, %{
          mode: "total",
          counted: "60",
          counted_on: iso(),
          location_id: c.w
        })

      assert m["location_id"] == c.w and eq(m["quantity"], 0)
      assert at(lot.id) == %{c.w => "60", c.o => "30"}

      # Over: onto the newest lot, at the location counted.
      {201, %{"data" => [m]}} =
        req(c.brewer, :post, path, %{
          mode: "total",
          counted: "35",
          counted_on: iso(),
          location_id: c.o
        })

      assert m["location_id"] == c.o and eq(m["quantity"], 5)
    end

    test "by lot at one location", c do
      a = split_lot!(c, ~D[2026-01-05], 60, 40, "BL-A")
      b = split_lot!(c, ~D[2026-01-06], 10, 0, "BL-B")

      {201, %{"data" => ms}} =
        req(c.brewer, :post, "/api/ingredient_products/#{c.product.id}/count", %{
          mode: "by_lot",
          counted_on: iso(),
          location_id: c.w,
          lots: [%{lot_id: a.id, counted: "55"}, %{lot_id: b.id, counted: "10"}]
        })

      assert Enum.map(ms, &{&1["lot_id"], &1["location_id"], &1["quantity"]}) == [
               {a.id, c.w, "-5"}
             ]

      assert at(a.id) == %{c.w => "55", c.o => "40"}
      assert at(b.id) == %{c.w => "10"}
    end

    test "no location: the one holding stock, else 422; none anywhere: the category default", c do
      path = "/api/ingredient_products/#{c.product.id}/count"
      body = %{mode: "total", counted: "0", counted_on: iso()}

      assert base(req(c.brewer, :post, path, body)) == "This product has no lots; add a lot first"

      lot = stocked_lot!(c.product, ~D[2026-01-05], "50", "N")
      move!(c, lot, c.w, c.o, "50")
      {201, %{"data" => [m]}} = req(c.brewer, :post, path, %{body | counted: "45"})
      assert m["location_id"] == c.o

      move!(c, lot, c.o, c.w, "5")
      assert base(req(c.brewer, :post, path, body)) == "Pick the location you counted"
    end
  end

  describe "receiving (§8.2, L11)" do
    test "each allocation takes its location; none given, Warehouse for grain", c do
      {201, %{"data" => o}} =
        req(c.brewer, :post, "/api/purchase_orders", %{
          "supplier_party_id" => c.bsg.id,
          "ordered_on" => iso(-2),
          "lines" => [%{"offer_id" => c.offer.id, "packs_ordered" => 3}]
        })

      [line] = o["lines"]

      assert {200, _} =
               req(c.brewer, :post, "/api/purchase_orders/#{o["id"]}/receive", %{
                 "received_on" => iso(),
                 "lines" => [
                   %{
                     "id" => line["id"],
                     "packs_received" => 3,
                     "allocations" => [
                       %{"lot_number" => "R-1", "packs" => 2},
                       %{"lot_number" => "R-2", "packs" => 1, "location_id" => c.o}
                     ]
                   }
                 ]
               })

      r1 = Inventory.find_lot(c.product.id, "R-1")
      r2 = Inventory.find_lot(c.product.id, "R-2")
      assert at(r1.id) == %{c.w => "110"}
      assert at(r2.id) == %{c.o => "55"}
    end

    test "a line with no allocations (the previous lot) takes the line's location, else the default",
         c do
      prev = stocked_lot!(c.product, ~D[2026-01-05], "55", "PREV")

      order = fn ->
        {201, %{"data" => o}} =
          req(c.brewer, :post, "/api/purchase_orders", %{
            "supplier_party_id" => c.bsg.id,
            "ordered_on" => iso(-2),
            "lines" => [%{"offer_id" => c.offer.id, "packs_ordered" => 1}]
          })

        o
      end

      o = order.()

      {200, _} =
        req(c.brewer, :post, "/api/purchase_orders/#{o["id"]}/receive", %{
          "lines" => [%{"id" => hd(o["lines"])["id"], "packs_received" => 1}]
        })

      o = order.()

      {200, _} =
        req(c.brewer, :post, "/api/purchase_orders/#{o["id"]}/receive", %{
          "lines" => [
            %{"id" => hd(o["lines"])["id"], "packs_received" => 1, "location_id" => c.o}
          ]
        })

      assert at(prev.id) == %{c.w => "110", c.o => "55"}
    end
  end

  describe "a new lot's first movement" do
    test "the category default, or the location given", c do
      body = %{
        "product_id" => c.product.id,
        "supplier_party_id" => c.bsg.id,
        "received_date" => iso(-1),
        "pack_size" => "55",
        "initial_kind" => "opening",
        "initial_quantity" => "110"
      }

      {201, %{"data" => a}} =
        req(c.brewer, :post, "/api/ingredient_lots", Map.put(body, "lot_number", "NL-1"))

      {201, %{"data" => b}} =
        req(
          c.brewer,
          :post,
          "/api/ingredient_lots",
          Map.merge(body, %{"lot_number" => "NL-2", "initial_location_id" => c.o})
        )

      assert at(a["id"]) == %{c.w => "110"}
      assert at(b["id"]) == %{c.o => "110"}

      assert [%{"location_id" => o_id, "name" => "On-site", "on_hand" => "110"}] =
               b["on_hand_by_location"]

      assert o_id == c.o
    end
  end

  describe "Move (§8.2)" do
    test "a moved pair with one date and note; the total stays", c do
      lot = stocked_lot!(c.product, ~D[2026-01-05], "110", "M")

      {201, %{"data" => [out, into], "lot" => after_move}} =
        req(c.brewer, :post, "/api/ingredient_lots/#{lot.id}/move", %{
          from_location_id: c.w,
          to_location_id: c.o,
          quantity: "4",
          occurred_on: iso(-1),
          note: "For Friday"
        })

      assert {out["kind"], out["location_id"], out["quantity"]} == {"moved", c.w, "-4"}
      assert {into["kind"], into["location_id"], into["quantity"]} == {"moved", c.o, "4"}
      assert out["occurred_on"] == into["occurred_on"] and out["note"] == "For Friday"
      assert into["note"] == "For Friday"
      assert eq(after_move["on_hand"], 110)

      assert Enum.map(after_move["on_hand_by_location"], &{&1["name"], &1["on_hand"]}) == [
               {"Warehouse", "106"},
               {"On-site", "4"}
             ]
    end

    test "more than is there, the same location, and a missing side are refused; nothing is written",
         c do
      lot = stocked_lot!(c.product, ~D[2026-01-05], "110", "M2")
      path = "/api/ingredient_lots/#{lot.id}/move"
      body = %{from_location_id: c.o, to_location_id: c.w, quantity: "1", occurred_on: iso()}

      assert base(req(c.brewer, :post, path, body)) ==
               "That's more than lot M2 has in On-site (0 lb)"

      assert base(req(c.brewer, :post, path, %{body | from_location_id: c.w})) ==
               "Pick two different locations"

      assert base(req(c.brewer, :post, path, Map.delete(body, :to_location_id))) ==
               "Pick where it's moving to"

      assert Repo.aggregate(from(m in Movement, where: m.kind == "moved"), :count) == 0
    end

    test "both rows are one write: a failure after the first leaves neither", c do
      lot = stocked_lot!(c.product, ~D[2026-01-05], "110", "M3")
      {:ok, cold} = Locations.create(%{"name" => "Cold room"})

      # The second row's location goes away inside the transaction: the first is rolled back too.
      Repo.query!("""
      CREATE TRIGGER d67_test_fail BEFORE INSERT ON inventory_movements
      WHEN NEW.kind = 'moved' AND NEW.quantity > 0
      BEGIN SELECT RAISE(ABORT, 'test: second row refused'); END
      """)

      assert_raise Exqlite.Error, fn ->
        Inventory.move(
          lot,
          %{
            "from_location_id" => c.w,
            "to_location_id" => cold.id,
            "quantity" => "4",
            "occurred_on" => iso()
          },
          c.brewer
        )
      end

      Repo.query!("DROP TRIGGER d67_test_fail")
      assert Repo.aggregate(from(m in Movement, where: m.kind == "moved"), :count) == 0
      assert at(lot.id) == %{c.w => "110"}
    end
  end

  describe "reads keep totals (plan: Locations: keep totals untouched)" do
    test "per-location sums equal each lot's total; product, totals, valuation and To order don't change when stock moves",
         c do
      hop = hop_catalog!(c)
      price!(hop.hop_offer, "165.00")
      g1 = stocked_lot!(c.product, ~D[2026-01-05], "220", "G1")
      g2 = stocked_lot!(c.product, ~D[2026-02-05], "110", "G2")
      h1 = hop_lot!(hop.hop_product, ~D[2026-01-05], "44", "12.4", "H1")

      Repo.update!(
        Ecto.Changeset.change(Repo.get!(RockcutApi.Ingredients.Product, c.product.id),
          min_on_hand_packs: 10,
          reorder_offer_id: c.offer.id
        )
      )

      snapshot = fn ->
        {:ok, totals} = Valuation.inventory_totals(%{})
        products = Products.list(%{})

        %{
          totals:
            totals
            |> Map.drop([:locations])
            |> update_in([:rows], fn rows -> Enum.map(rows, &Map.delete(&1, :by_location)) end)
            |> update_in([:total], &Map.delete(&1, :by_location)),
          values: Valuation.lots([g1.id, g2.id, h1.id], today()),
          products: Enum.map(products, &{&1.id, &1.on_hand, &1.expired, &1.below_minimum}),
          reorder: RockcutApi.Ingredients.Reorder.list()
        }
      end

      before = snapshot.()
      move!(c, g1, c.w, c.o, "100")
      move!(c, h1, c.w, c.o, "11")
      move!(c, g2, c.w, c.o, "110")
      assert snapshot.() == before

      for lot <- [g1, g2, h1] do
        total = Inventory.on_hand_by_lot([lot.id])[lot.id]

        sum =
          Locations.on_hand([lot.id])[lot.id]
          |> Map.values()
          |> Enum.reduce(Decimal.new(0), &Decimal.add/2)

        assert Decimal.eq?(total, sum)
      end

      # The product, the lot, the use order and Totals show it by location.
      {200, %{"data" => product}} =
        req(c.brewer, :get, "/api/ingredient_products/#{c.product.id}")

      assert Enum.map(product["on_hand_by_location"], &{&1["name"], &1["on_hand"]}) == [
               {"Warehouse", "120"},
               {"On-site", "210"}
             ]

      {200, %{"data" => [list]}} =
        req(c.brewer, :get, "/api/hop_use_lists", %{ingredient_id: hop.citra.id})

      assert Enum.map(hd(list["lots"])["on_hand_by_location"], & &1["on_hand"]) == ["33", "11"]

      {200, %{"data" => totals}} = req(c.brewer, :get, "/api/ingredient_totals/inventory")
      assert Enum.map(totals["locations"], & &1["name"]) == ["Warehouse", "On-site"]
      grain = Enum.find(totals["rows"], &(&1["product_id"] == c.product.id))

      assert [{"Warehouse", gw}, {"On-site", go}] =
               Enum.map(grain["by_location"], &{&1["name"], &1["quantity"]})

      assert eq(gw, 120) and eq(go, 210)

      [w, o] = totals["total"]["by_location"]
      assert {w["name"], o["name"]} == {"Warehouse", "On-site"}
      assert [wq] = Enum.map(w["by_unit"], & &1["quantity"])
      assert [oq] = Enum.map(o["by_unit"], & &1["quantity"])
      assert eq(wq, 153) and eq(oq, 221)
    end
  end

  describe "the Locations list (§8.2, §11, L12)" do
    test "add (at the end, unticked for every type), rename, reorder; names unique in any case",
         c do
      {201, %{"data" => cold}} =
        req(c.mgr, :post, "/api/stock_locations", %{name: "  Cold room "})

      assert cold["name"] == "Cold room" and cold["position"] == 3 and cold["active"]

      assert base(req(c.mgr, :post, "/api/stock_locations", %{name: "cold ROOM"})) ==
               "There's already a location named Cold room"

      assert base(req(c.mgr, :patch, "/api/stock_locations/#{c.o}", %{name: "warehouse"})) ==
               "There's already a location named Warehouse"

      {200, %{"data" => renamed}} =
        req(c.mgr, :patch, "/api/stock_locations/#{cold["id"]}", %{name: "Cold Room"})

      assert renamed["name"] == "Cold Room"

      {200, %{"data" => readiness}} = req(c.brewer, :get, "/api/location_readiness")
      assert Enum.all?(readiness["types"], &(cold["id"] not in &1["available"]))

      {200, %{"data" => list}} =
        req(c.mgr, :put, "/api/stock_locations/order", %{ids: [cold["id"], c.w, c.o]})

      assert Enum.map(list, & &1["name"]) == ["Cold Room", "Warehouse", "On-site"]

      assert {422, _} = req(c.mgr, :put, "/api/stock_locations/order", %{ids: [c.w, c.o]})
    end

    test "a location with stock can't be deactivated (the lots named); the last active stays",
         c do
      a = split_lot!(c, ~D[2026-01-05], 10, 5, "L-A")
      b = split_lot!(c, ~D[2026-01-06], 10, 5, "L-B")
      _ = {a, b}

      assert base(req(c.mgr, :patch, "/api/stock_locations/#{c.o}", %{active: false})) ==
               "On-site still holds stock (lot L-A of Rahr 2-Row and lot L-B of Rahr 2-Row). " <>
                 "Move or use it before you deactivate the location."

      move!(c, a, c.o, c.w, "5")
      move!(c, b, c.o, c.w, "5")

      {200, %{"data" => off}} =
        req(c.mgr, :patch, "/api/stock_locations/#{c.o}", %{active: false})

      refute off["active"]

      assert base(req(c.mgr, :patch, "/api/stock_locations/#{c.w}", %{active: false})) ==
               "At least one location stays active"

      # An inactive location is out of Ready to use and refused as a destination.
      {200, %{"data" => r}} = req(c.brewer, :get, "/api/location_readiness")
      assert Enum.map(r["locations"], & &1["name"]) == ["Warehouse"]
    end
  end

  describe "the synthetic clean-up" do
    test "removes [TEST-TEMP] locations no movement names; one holding stock stays", c do
      {:ok, unused} = Locations.create(%{"name" => "[TEST-TEMP] Empty room"})
      {:ok, held} = Locations.create(%{"name" => "[TEST-TEMP] Full room"})
      lot = stocked_lot!(c.product, ~D[2026-01-05], "10", "CL")
      move!(c, lot, c.w, held.id, "4")

      RockcutApi.Seeds.Synthetic.cleanup_temp()

      assert Repo.get(RockcutApi.Ingredients.StockLocation, unused.id) == nil
      assert Repo.get(RockcutApi.Ingredients.StockLocation, held.id)
    end

    # D67 QA recheck 1, cleanup item: QA left an active `[TEST-TEMP] QA Loc`
    # holding 8 lb of a `[TEST-TEMP]` hop (a tagged variety, a product with no
    # name). Its lots go (their movements cascade), so the location is free and goes too.
    test "a [TEST-TEMP] location holding only [TEST-TEMP] lots goes with them", c do
      variety = Repo.insert!(%Ingredient{name: "[TEST-TEMP] QA Mosaic", category_id: c.hops.id})
      maker = party!("[TEST-TEMP] QA Hop Co", ~w(manufacturer supplier))

      hop =
        Repo.insert!(%RockcutApi.Ingredients.Product{
          ingredient_id: variety.id,
          manufacturer_party_id: maker.id,
          form: "T90 Pellet",
          origin: "USA"
        })

      lot = hop_lot!(hop, ~D[2026-01-05], "11", "12", "QA-L1")
      {:ok, loc} = Locations.create(%{"name" => "[TEST-TEMP] QA Loc"})
      assert loc.active
      move!(c, lot, Locations.default_id_for_lot(lot.id), loc.id, "8")
      assert at(lot.id)[loc.id] == "8"

      # Seeded stock elsewhere is untouched.
      kept = stocked_lot!(c.product, ~D[2026-01-05], "10", "KEEP")

      RockcutApi.Seeds.Synthetic.cleanup_temp()

      assert Repo.get(RockcutApi.Ingredients.StockLocation, loc.id) == nil
      assert Repo.get(IngredientLot, lot.id) == nil
      assert Repo.all(from(m in Movement, where: m.location_id == ^loc.id)) == []
      assert Repo.get(RockcutApi.Ingredients.Product, hop.id) == nil
      assert at(kept.id) == %{Locations.default_id_for_lot(kept.id) => "10"}
    end
  end

  describe "Ready to use (§8.3)" do
    test "the seeds; a change replaces a type's ticks and lead time; 0–14 days", c do
      {200, %{"data" => r, "can_manage" => false}} =
        req(c.brewer, :get, "/api/location_readiness")

      assert Enum.map(r["types"], &{&1["key"], &1["label"], &1["lead_days"], &1["available"]}) ==
               [
                 {"grains", "Grains", 1, [c.w, c.o]},
                 {"hops", "Hops", 1, [c.o]},
                 {"sugars", "Sugars and Extracts", 1, [c.o]},
                 {"fruits", "Fruits", 1, [c.o]},
                 {"spices", "Spices & Flavorings", 1, [c.o]},
                 {"water_salts", "Water Salts", 1, [c.o]},
                 {"process_aids", "Process Aids", 1, [c.o]}
               ]

      {200, %{"data" => r, "can_manage" => true}} =
        req(c.mgr, :put, "/api/location_readiness", %{
          types: [%{key: "hops", lead_days: 3, available: [c.w, c.o]}]
        })

      hops = Enum.find(r["types"], &(&1["key"] == "hops"))
      assert {hops["lead_days"], hops["available"]} == {3, [c.w, c.o]}

      assert base(
               req(c.mgr, :put, "/api/location_readiness", %{
                 types: [%{key: "hops", lead_days: 15, available: []}]
               })
             ) == "The lead time for Hops must be 0 to 14 days"

      assert {422, %{"errors" => %{"types" => [_]}}} =
               req(c.mgr, :put, "/api/location_readiness", %{
                 types: [%{key: "yeast", lead_days: 1, available: []}]
               })

      # Refused: nothing changed.
      {200, %{"data" => r}} = req(c.brewer, :get, "/api/location_readiness")
      assert Enum.find(r["types"], &(&1["key"] == "hops"))["lead_days"] == 3
    end
  end
end
