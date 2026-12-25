defmodule RockcutApi.Planning.NeedTest do
  @moduledoc """
  D67 Stop 4: `Planning.Need`, the pure module, on made-up batches, lines
  and lots (no database). Spec §5, decisions 3–6, L5, L6, L7, L16.
  """
  use ExUnit.Case, async: true

  alias RockcutApi.Planning.Need

  @today ~D[2027-03-01]
  @wh 1
  @on_site 2
  @positions %{@wh => 0, @on_site => 1}

  @citra {:hop, 10, "T90 Pellet"}
  @pils {:product, 20}
  @salt {:salt, 30}

  @items %{
    @citra => %{name: "Citra T90 Pellet", unit: "lb", type_key: "hops", fallback_product_id: 11},
    @pils => %{name: "Pilsner", unit: "lb", type_key: "grains", fallback_product_id: 20},
    @salt => %{
      name: "Gypsum",
      unit: "lb",
      type_key: "water_salts",
      fallback_product_id: 31
    },
    {:product, 40} => %{name: "Whirlfloc", unit: "each", type_key: "process_aids"},
    {:product, 50} => %{name: "Coriander", unit: "oz", type_key: "spices"}
  }

  defp d(x), do: Decimal.new(to_string(x))

  defp batch(id, brew_on, attrs \\ []) do
    Map.merge(
      %{
        id: id,
        label: "B#{id}",
        p_number: "P#{id}",
        part_number: nil,
        status: "planned",
        pencilled: false,
        brew_days: [brew_on],
        version_id: 1,
        turns: 1,
        day_one_turns: nil,
        two_days: false,
        share: nil,
        parent_id: nil,
        has_parts: false,
        volume_bbl: d(7),
        target_yield_bbl: d(7)
      },
      Map.new(attrs)
    )
  end

  defp line(id, item, amount, attrs \\ []) do
    {section, use} =
      case item do
        {:hop, _, _} -> {"hop_brew_day", "boil"}
        {:salt, _} -> {"salt", "mash"}
        _ -> {"grist", "mash"}
      end

    Map.merge(
      %{
        id: id,
        section: section,
        use: use,
        day: nil,
        position: id,
        item: item,
        amount: amount && d(amount),
        preferred_lot_id: nil
      },
      Map.new(attrs)
    )
  end

  defp hop_lot(id, on_hand, attrs \\ []) do
    Map.merge(
      %{
        id: id,
        lot_number: "H-#{id}",
        product_id: 11,
        ingredient_id: 10,
        form: "T90 Pellet",
        received_date: ~D[2026-10-01],
        use_position: id,
        status: "available",
        on_hand: Map.new(on_hand, fn {loc, q} -> {loc, d(q)} end)
      },
      Map.new(attrs)
    )
  end

  defp grain_lot(id, on_hand, attrs \\ []) do
    Map.merge(
      %{
        id: id,
        lot_number: "G-#{id}",
        product_id: 20,
        ingredient_id: 21,
        form: nil,
        received_date: ~D[2026-10-01],
        use_position: nil,
        status: "available",
        on_hand: Map.new(on_hand, fn {loc, q} -> {loc, d(q)} end)
      },
      Map.new(attrs)
    )
  end

  defp run(batches, versions, lots, opts \\ []) do
    Need.compute(%{
      today: @today,
      batches: batches,
      versions: versions,
      items: @items,
      lots: lots,
      positions: Keyword.get(opts, :positions, @positions),
      readiness: Keyword.get(opts, :readiness)
    })
  end

  defp on_site_ready, do: ready(%{"hops" => [@on_site], "grains" => [@on_site]})

  # Ready to use: `%{type_key => [location ids]}` → `Locations.readiness/0`'s shape.
  defp ready(by_type) do
    %{
      locations: [],
      types: Enum.map(by_type, fn {key, ids} -> %{key: key, lead_days: 1, available: ids} end)
    }
  end

  defp entries(result, batch_id), do: Map.get(result.by_batch, batch_id, [])
  defp one(result, batch_id), do: hd(entries(result, batch_id))

  defp draws(entry),
    do: Enum.map(entry.draws, &{&1.lot_id, &1.location_id, Decimal.to_string(&1.amount)})

  defp eq(%Decimal{} = a, b), do: Decimal.eq?(a, d(b))

  describe "order" do
    test "by use day, then brew day, then P-number" do
      versions = %{
        1 => [line(1, @pils, 10)],
        2 => [line(2, @pils, 10, section: "hop_dry", use: nil, day: 2)]
      }

      result =
        run(
          [
            # Brewed on Mar 5, mash on Mar 5.
            batch(1, ~D[2027-03-05]),
            # Brewed on Mar 4, its day-2 line on Mar 6.
            batch(2, ~D[2027-03-04], version_id: 2),
            # Two batches on one day: the lower P-number first.
            batch(4, ~D[2027-03-03], p_number: "P4"),
            batch(3, ~D[2027-03-03], p_number: "P3")
          ],
          versions,
          [grain_lot(100, [{@wh, 25}])]
        )

      assert Enum.map(result.entries, & &1.batch_id) == [3, 4, 1, 2]
      assert eq(one(result, 3).short, 0)
      assert eq(one(result, 4).short, 0)
      # 25 lb: P3 10, P4 10, then 5 for Mar 5; Mar 6 gets none.
      assert eq(one(result, 1).short, 5)
      assert eq(one(result, 2).short, 10)
    end

    test "a day 7 dry hop of an earlier batch comes after a day 3 boil hop" do
      versions = %{
        1 => [line(1, @citra, 4, section: "hop_dry", use: nil, day: 7)],
        2 => [line(2, @citra, 4)]
      }

      # Batch 1 brews Mar 1 (dry hop Mar 8); batch 2 brews Mar 3 (boil Mar 3).
      result =
        run(
          [batch(1, ~D[2027-03-01]), batch(2, ~D[2027-03-03], version_id: 2)],
          versions,
          [hop_lot(100, [{@wh, 4}])]
        )

      assert eq(one(result, 2).short, 0)
      assert draws(one(result, 2)) == [{100, @wh, "4"}]
      assert one(result, 1).use_day == ~D[2027-03-08]
      assert eq(one(result, 1).short, 4)
    end
  end

  describe "hops through the use list" do
    test "two batches on one hop: stock covers the first only, the later is short by the difference" do
      versions = %{1 => [line(1, @citra, 6)]}

      result =
        run(
          [batch(1, ~D[2027-03-02]), batch(2, ~D[2027-03-04])],
          versions,
          # Use list: 102 first (position 1), then 101 (position 2).
          [hop_lot(101, [{@wh, 3}], use_position: 2), hop_lot(102, [{@wh, 5}], use_position: 1)]
        )

      first = one(result, 1)
      assert eq(first.short, 0)
      assert draws(first) == [{102, @wh, "5"}, {101, @wh, "1"}]

      second = one(result, 2)
      assert draws(second) == [{101, @wh, "2"}]
      # 6 needed, 8 on hand, 6 taken first: short 4.
      assert eq(second.short, 4)
      assert result.batches[2].lines_short == 1
      assert result.batches[1].lines_short == 0
    end

    test "spills through the use list, lot by lot" do
      versions = %{1 => [line(1, @citra, 10)]}

      result =
        run(
          [batch(1, ~D[2027-03-02])],
          versions,
          [
            hop_lot(1, [{@wh, 2}], use_position: 3),
            hop_lot(2, [{@wh, 3}], use_position: 1),
            hop_lot(3, [{@wh, 4}], use_position: 2),
            # Other forms and other hops never.
            hop_lot(4, [{@wh, 50}], form: "Cryo"),
            hop_lot(5, [{@wh, 50}], ingredient_id: 99)
          ]
        )

      e = one(result, 1)
      assert draws(e) == [{2, @wh, "3"}, {3, @wh, "4"}, {1, @wh, "2"}]
      assert eq(e.short, 1)
    end

    test "the lot preference first while it has stock; ignored when it has none" do
      lots = [hop_lot(1, [{@wh, 5}], use_position: 1), hop_lot(2, [{@wh, 5}], use_position: 2)]

      result =
        run([batch(1, ~D[2027-03-02])], %{1 => [line(1, @citra, 6, preferred_lot_id: 2)]}, lots)

      e = one(result, 1)
      assert e.preference == "used"
      assert draws(e) == [{2, @wh, "5"}, {1, @wh, "1"}]

      empty = [hop_lot(1, [{@wh, 5}], use_position: 1), hop_lot(2, [{@wh, 0}], use_position: 2)]

      result =
        run([batch(1, ~D[2027-03-02])], %{1 => [line(1, @citra, 4, preferred_lot_id: 2)]}, empty)

      e = one(result, 1)
      assert e.preference == "used_up"
      assert draws(e) == [{1, @wh, "4"}]
    end

    test "a later batch's preference doesn't jump the queue: an earlier batch already took that lot" do
      lots = [hop_lot(1, [{@wh, 5}], use_position: 1), hop_lot(2, [{@wh, 5}], use_position: 2)]

      versions = %{
        1 => [line(1, @citra, 5, preferred_lot_id: 2)],
        2 => [line(2, @citra, 5, preferred_lot_id: 2)]
      }

      result =
        run([batch(1, ~D[2027-03-02]), batch(2, ~D[2027-03-03], version_id: 2)], versions, lots)

      assert draws(one(result, 1)) == [{2, @wh, "5"}]
      # Lot 2 is used up by then: back to the use list.
      assert one(result, 2).preference == "used_up"
      assert draws(one(result, 2)) == [{1, @wh, "5"}]
    end
  end

  describe "grain and the rest by product" do
    test "oldest received lot first (no date is the oldest)" do
      lots = [
        grain_lot(1, [{@wh, 5}], received_date: ~D[2026-11-01]),
        grain_lot(2, [{@wh, 5}], received_date: ~D[2026-09-01]),
        grain_lot(3, [{@wh, 5}], received_date: nil)
      ]

      result = run([batch(1, ~D[2027-03-02])], %{1 => [line(1, @pils, 12)]}, lots)
      assert draws(one(result, 1)) == [{3, @wh, "5"}, {2, @wh, "5"}, {1, @wh, "2"}]
    end

    test "stock in two locations counts in full, Warehouse stock not ready to use included" do
      # No location ready to use: oldest lot, then the smallest share (lead decisions 1 item 7).
      lots = [
        grain_lot(1, [{@wh, 3}, {@on_site, 5}]),
        grain_lot(2, [{@wh, 4}], received_date: ~D[2026-12-01])
      ]

      result = run([batch(1, ~D[2027-03-02])], %{1 => [line(1, @pils, 10)]}, lots)
      e = one(result, 1)
      assert draws(e) == [{1, @wh, "3"}, {1, @on_site, "5"}, {2, @wh, "2"}]
      assert eq(e.short, 0)
      assert e.type_key == "grains"
    end

    test "expired lots never count" do
      lots = [grain_lot(1, [{@wh, 50}], status: "expired"), grain_lot(2, [{@wh, 4}])]
      result = run([batch(1, ~D[2027-03-02])], %{1 => [line(1, @pils, 10)]}, lots)
      e = one(result, 1)
      assert draws(e) == [{2, @wh, "4"}]
      assert eq(e.short, 6)
    end

    test "no stock at all: short by the whole need" do
      result = run([batch(1, ~D[2027-03-02])], %{1 => [line(1, @pils, 10)]}, [])
      assert one(result, 1).draws == []
      assert eq(one(result, 1).short, 10)
    end
  end

  describe "draw order (lead decisions 1 item 7, QA gap 5)" do
    test "QA's repro: after moving 2 lb On-site, the lot's On-site share is drawn, nothing from the Warehouse" do
      # H1: 17 Warehouse, 2 On-site (the Move fix's 2 lb). A 2 lb boil line.
      lots = [hop_lot(1, [{@wh, 17}, {@on_site, 2}])]

      r =
        run([batch(1, ~D[2027-03-02])], %{1 => [line(1, @citra, 2)]}, lots,
          readiness: on_site_ready()
        )

      assert draws(one(r, 1)) == [{1, @on_site, "2"}]
    end

    test "50 Warehouse / 10 On-site with a 5 lb need draws On-site only" do
      lots = [grain_lot(1, [{@wh, 50}, {@on_site, 10}])]

      r =
        run([batch(1, ~D[2027-03-02])], %{1 => [line(1, @pils, 5)]}, lots,
          readiness: on_site_ready()
        )

      assert draws(one(r, 1)) == [{1, @on_site, "5"}]
    end

    test "an older lot all in the Warehouse waits for a newer On-site lot to run out" do
      lots = [
        grain_lot(1, [{@wh, 20}], received_date: ~D[2026-09-01]),
        grain_lot(2, [{@on_site, 6}], received_date: ~D[2026-11-01])
      ]

      versions = %{1 => [line(1, @pils, 4)]}
      batches = [batch(1, ~D[2027-03-02]), batch(2, ~D[2027-03-03])]
      r = run(batches, versions, lots, readiness: on_site_ready())
      assert draws(one(r, 1)) == [{2, @on_site, "4"}]
      # The On-site lot runs out: the rest spills into the older Warehouse lot.
      assert draws(one(r, 2)) == [{2, @on_site, "2"}, {1, @wh, "2"}]
    end

    test "three locations, two available, stock in all three: the smaller available share first" do
      cooler = 3
      positions = Map.put(@positions, cooler, 2)
      readiness = ready(%{"grains" => [@on_site, cooler]})
      lots = [grain_lot(1, [{@wh, 1}, {@on_site, 8}, {cooler, 3}])]

      r =
        run([batch(1, ~D[2027-03-02])], %{1 => [line(1, @pils, 11.5)]}, lots,
          readiness: readiness,
          positions: positions
        )

      assert draws(one(r, 1)) == [{1, cooler, "3"}, {1, @on_site, "8"}, {1, @wh, "0.5"}]
    end

    test "ties within a lot go to the location listed first" do
      lots = [grain_lot(1, [{@wh, 4}, {@on_site, 4}])]
      r = run([batch(1, ~D[2027-03-02])], %{1 => [line(1, @pils, 6)]}, lots)
      assert draws(one(r, 1)) == [{1, @wh, "4"}, {1, @on_site, "2"}]
    end

    test "hops follow the use order inside the available group" do
      lots = [
        hop_lot(1, [{@wh, 10}], use_position: 1),
        hop_lot(2, [{@on_site, 3}], use_position: 3),
        hop_lot(3, [{@on_site, 4}], use_position: 2)
      ]

      r =
        run([batch(1, ~D[2027-03-02])], %{1 => [line(1, @citra, 9)]}, lots,
          readiness: on_site_ready()
        )

      assert draws(one(r, 1)) == [{3, @on_site, "4"}, {2, @on_site, "3"}, {1, @wh, "2"}]
    end

    test "a lot preference goes first from any location, then the available group" do
      lots = [
        hop_lot(1, [{@on_site, 10}], use_position: 1),
        hop_lot(2, [{@wh, 2}, {@on_site, 1}], use_position: 2)
      ]

      r =
        run(
          [batch(1, ~D[2027-03-02])],
          %{1 => [line(1, @citra, 5, preferred_lot_id: 2)]},
          lots,
          readiness: on_site_ready()
        )

      e = one(r, 1)
      assert e.preference == "used"
      assert draws(e) == [{2, @on_site, "1"}, {2, @wh, "2"}, {1, @on_site, "2"}]
    end

    test "Locations.draw_order/5 is the order allocate and need share" do
      alias RockcutApi.Ingredients.Locations
      stock = %{1 => %{@wh => d(17), @on_site => d(2)}, 2 => %{@on_site => d(5)}, 3 => %{}}
      available = MapSet.new([@on_site])

      assert Locations.draw_order([1, 2, 3], stock, available, @positions) ==
               [{1, @on_site}, {2, @on_site}, {1, @wh}]

      assert Locations.draw_order([1, 2, 3], stock, available, @positions, 2) ==
               [{2, @on_site}, {1, @on_site}, {1, @wh}]

      # Nothing available: age, then the smallest share.
      assert Locations.draw_order([1, 2], stock, MapSet.new(), @positions) ==
               [{1, @on_site}, {1, @wh}, {2, @on_site}]
    end
  end

  describe "a pencilled batch's preview (QA gap 3)" do
    test "QA's repro: 33 lb, 25 lb planned before, 9 lb pencilled: Short 1 lb, as after Schedule this batch" do
      # H1 22 lb, H2 11 lb. Planned uses of 25 lb before Jan 25 (22 + 3 from H2).
      lots = [hop_lot(1, [{@wh, 22}], use_position: 1), hop_lot(2, [{@wh, 11}], use_position: 2)]

      versions = %{
        1 => [line(1, @citra, 22)],
        2 => [line(2, @citra, 3)],
        # The pencilled batch: 3 turns, two lines of the hop (First Wort 1 lb
        # and boil 2 lb a turn), 9 lb in all.
        3 => [line(3, @citra, 1), line(4, @citra, 2)]
      }

      planned = [
        batch(1, ~D[2027-01-16]),
        batch(2, ~D[2027-01-20], version_id: 2)
      ]

      x = batch(3, ~D[2027-01-25], version_id: 3, turns: 3, pencilled: true, p_number: "X2")
      pencilled = run(planned ++ [x], versions, lots)
      scheduled = run(planned ++ [%{x | pencilled: false, p_number: "P3"}], versions, lots)

      shorts = fn r -> r |> entries(3) |> Enum.map(&Decimal.to_string(&1.short)) end
      drawn = fn r -> r |> entries(3) |> Enum.map(&draws/1) end

      # 8 lb left in H2 for 9 lb: the second line is short 1 lb, both ways.
      assert shorts.(pencilled) == shorts.(scheduled)
      assert drawn.(pencilled) == drawn.(scheduled)
      assert [first, second] = entries(pencilled, 3)
      assert eq(first.short, 0) and eq(second.short, 1)
      assert pencilled.batches[3].lines_short == scheduled.batches[3].lines_short
      assert pencilled.batches[3].lines_short == 1

      # Still counts nowhere: the item's total and the stock are the planned batches' only.
      assert eq(pencilled.items[@citra].total, 25)
      assert pencilled.batches[3].counted == false
    end

    test "two pencilled batches each preview against the counted stock, not each other's" do
      lots = [grain_lot(1, [{@wh, 10}])]
      versions = %{1 => [line(1, @pils, 8)]}

      r =
        run(
          [
            batch(1, ~D[2027-03-02], pencilled: true, p_number: "X1"),
            batch(2, ~D[2027-03-03], pencilled: true, p_number: "X2")
          ],
          versions,
          lots
        )

      assert eq(one(r, 1).short, 0)
      assert eq(one(r, 2).short, 0)
    end
  end

  describe "what counts" do
    test "pencilled never counted: its need is worked out, nothing taken" do
      versions = %{1 => [line(1, @pils, 100)]}

      result =
        run(
          [
            batch(1, ~D[2027-03-02], pencilled: true, p_number: "X1"),
            batch(2, ~D[2027-03-03])
          ],
          versions,
          [grain_lot(1, [{@wh, 100}])]
        )

      x = one(result, 1)
      assert x.counted == false
      assert x.reason == "pencilled"
      # What it would draw, against what's left at its place.
      assert draws(x) == [{1, @wh, "100"}]
      # The planned batch after it gets everything.
      assert draws(one(result, 2)) == [{1, @wh, "100"}]
      assert eq(one(result, 2).short, 0)
      assert eq(result.items[@pils].total, 100)
      assert result.items[@pils].batch_count == 1
      assert result.batches[1].counted == false
    end

    test "D69 (replaces L5 interim): a brewed batch's dry hop counts until checked, past its day too, never once packaged" do
      versions = %{
        1 => [
          line(1, @citra, 2),
          line(2, @citra, 3, section: "hop_dry", use: nil, day: 7)
        ]
      }

      lots = [hop_lot(1, [{@wh, 100}])]

      # Brewed Feb 25: the boil hop was used; the dry hop (Mar 4) counts.
      brewing = run([batch(1, ~D[2027-02-25], status: "fermenting")], versions, lots)
      [boil, dry] = entries(brewing, 1)
      assert {boil.counted, boil.reason} == {false, "brewed"}
      assert {dry.counted, dry.use_day} == {true, ~D[2027-03-04]}
      assert eq(brewing.items[@citra].total, 3)

      # Brewed Feb 20: the dry hop day (Feb 27) has passed, unchecked: it still counts.
      passed = run([batch(1, ~D[2027-02-20], status: "fermenting")], versions, lots)
      assert Enum.map(entries(passed, 1), & &1.reason) == ["brewed", nil]
      assert eq(passed.items[@citra].total, 3)

      # Checked off: it stops counting.
      checked =
        run(
          [
            batch(1, ~D[2027-02-20],
              status: "fermenting",
              ferm_checked: MapSet.new([{7, "dry_hop", @citra}])
            )
          ],
          versions,
          lots
        )

      assert Enum.map(entries(checked, 1), & &1.reason) == ["brewed", "checked"]
      assert checked.items == %{}

      packaged = run([batch(1, ~D[2027-02-25], status: "completed")], versions, lots)
      assert Enum.map(entries(packaged, 1), & &1.reason) == ["packaged", "packaged"]
      assert packaged.items == %{}
    end

    test "D69: a linked line goes on its step's day; after Brew day only the brewed turns count" do
      versions = %{1 => [line(2, @citra, 3, section: "hop_dry", use: nil, day: 7)]}
      lots = [hop_lot(1, [{@wh, 100}])]

      moved =
        run(
          [
            batch(1, ~D[2027-02-25],
              status: "fermenting",
              ferm_links: %{{7, "dry_hop"} => %{step_id: 55, due_on: ~D[2027-03-06]}}
            )
          ],
          versions,
          lots
        )

      [dry] = entries(moved, 1)

      assert {dry.use_day, dry.step_id, dry.recipe_day, dry.ferm_kind} ==
               {~D[2027-03-06], 55, 7, "dry_hop"}

      # A 3-turn plan with 2 brewed: 2 × 3 lb.
      two =
        run(
          [batch(1, ~D[2027-02-25], status: "fermenting", turns: 3, brewed_turns: [1, 2])],
          versions,
          lots
        )

      assert eq(one(two, 1).amount, 6)

      # Planned (NeedInput gives brewed turns only once Brew day is checked off): all 3.
      planned = run([batch(1, ~D[2027-03-25], turns: 3)], versions, lots)
      assert eq(one(planned, 1).amount, 9)
    end

    test "no recipe: nothing counted, the summary says so" do
      result = run([batch(1, ~D[2027-03-02], version_id: nil, turns: nil)], %{}, [])
      assert result.entries == []
      assert result.batches[1].has_recipe == false
    end

    test "a line with no amount takes nothing and isn't short" do
      result = run([batch(1, ~D[2027-03-02])], %{1 => [line(1, @pils, nil)]}, [])
      e = one(result, 1)
      assert e.no_amount
      assert eq(e.short, 0)
    end

    test "salts count (L6), drawn across the salt's products" do
      salt_lots = [
        grain_lot(1, [{@on_site, 0.5}],
          product_id: 31,
          ingredient_id: 30,
          received_date: ~D[2026-01-01]
        ),
        grain_lot(2, [{@on_site, 2}],
          product_id: 32,
          ingredient_id: 30,
          received_date: ~D[2026-02-01]
        )
      ]

      result = run([batch(1, ~D[2027-03-02])], %{1 => [line(1, @salt, 1)]}, salt_lots)
      e = one(result, 1)
      assert draws(e) == [{1, @on_site, "0.5"}, {2, @on_site, "0.5"}]
      assert eq(result.by_product[31].total, 0.5)
      assert eq(result.by_product[32].total, 0.5)
    end
  end

  describe "turns" do
    test "turns 2 → 1 clears a shortage" do
      versions = %{1 => [line(1, @citra, 4)]}
      lots = [hop_lot(1, [{@wh, 5}])]

      assert eq(one(run([batch(1, ~D[2027-03-02], turns: 2)], versions, lots), 1).short, 3)
      assert eq(one(run([batch(1, ~D[2027-03-02], turns: 1)], versions, lots), 1).short, 0)
    end

    test "a two-day 2 + 1 puts two thirds of the brew-day lines on day 1; 1 + 2 a third" do
      versions = %{
        1 => [
          line(1, @pils, 300),
          line(2, @citra, 1, section: "hop_dry", use: nil, day: 7)
        ]
      }

      two_day = [~D[2027-03-02], ~D[2027-03-03]]
      lots = [grain_lot(1, [{@wh, 5000}]), hop_lot(2, [{@wh, 50}])]

      result = run([batch(1, nil, brew_days: two_day, turns: 3, two_days: true)], versions, lots)
      [d1, d2, dry] = entries(result, 1)
      assert {d1.turn_day, d1.use_day, Decimal.to_string(d1.amount)} == {1, ~D[2027-03-02], "600"}
      assert {d2.turn_day, d2.use_day, Decimal.to_string(d2.amount)} == {2, ~D[2027-03-03], "300"}
      # Dry hop: from the first brew day, every turn.
      assert {dry.use_day, Decimal.to_string(dry.amount)} == {~D[2027-03-09], "3"}

      result =
        run(
          [batch(1, nil, brew_days: two_day, turns: 3, two_days: true, day_one_turns: 1)],
          versions,
          lots
        )

      [d1, d2, _] = entries(result, 1)
      assert {Decimal.to_string(d1.amount), Decimal.to_string(d2.amount)} == {"300", "600"}

      # 0 + 3: every turn on day 2.
      result =
        run(
          [batch(1, nil, brew_days: two_day, turns: 3, two_days: true, day_one_turns: 0)],
          versions,
          lots
        )

      [only, _dry] = entries(result, 1)
      assert {only.turn_day, Decimal.to_string(only.amount)} == {2, "900"}
    end

    test "a split 7 / 7: the parent brews it all; each part counts its share of the dry hop" do
      versions = %{
        1 => [
          line(1, @pils, 300),
          line(2, @citra, 4, section: "hop_dry", use: nil, day: 7)
        ]
      }

      lots = [grain_lot(1, [{@wh, 5000}]), hop_lot(2, [{@wh, 50}])]
      brew = ~D[2027-03-02]

      result =
        run(
          [
            batch(1, brew, turns: 2, has_parts: true, volume_bbl: d(14)),
            batch(2, brew,
              parent_id: 1,
              part_number: 1,
              share: d("0.5"),
              turns: 2,
              volume_bbl: d(7)
            ),
            batch(3, brew,
              parent_id: 1,
              part_number: 2,
              share: d("0.5"),
              turns: 2,
              volume_bbl: d(7)
            )
          ],
          versions,
          lots
        )

      # The parent: the mash only (2 turns × 300).
      assert [%{line_id: 1} = mash] = entries(result, 1)
      assert Decimal.to_string(mash.amount) == "600"

      # Each part: half the mash (shown, counted on the parent) and half the dry hop.
      for part <- [2, 3] do
        [m, dry] = entries(result, part)
        assert {m.on_parent, m.counted, eq(m.amount, 300)} == {true, false, true}
        assert {dry.counted, eq(dry.amount, 4)} == {true, true}
      end

      # Counted once: 600 lb of grain, 8 lb of hops.
      assert eq(result.items[@pils].total, 600)
      assert eq(result.items[@citra].total, 8)
    end
  end

  describe "rounding (L16)" do
    test "a shortage is real only above 0 at the product's places" do
      versions = %{1 => [line(1, @pils, "10.004")]}
      covered = run([batch(1, ~D[2027-03-02])], versions, [grain_lot(1, [{@wh, 10}])])
      e = one(covered, 1)
      assert eq(e.short, 0)
      assert eq(e.short_raw, "0.004")
      assert covered.batches[1].lines_short == 0

      versions = %{1 => [line(1, @pils, "10.005")]}
      short = run([batch(1, ~D[2027-03-02])], versions, [grain_lot(1, [{@wh, 10}])])
      assert eq(one(short, 1).short, "0.01")
    end

    test "oz to 1 place, each whole" do
      assert Need.places("oz") == 1
      assert Need.places("each") == 0
      assert Need.places("lb") == 2
      assert Need.places("g") == 2

      spice = {:product, 50}

      lot = grain_lot(1, [{@on_site, 2}], product_id: 50)
      r = run([batch(1, ~D[2027-03-02])], %{1 => [line(1, spice, "2.04")]}, [lot])
      assert eq(one(r, 1).short, 0)
      r = run([batch(1, ~D[2027-03-02])], %{1 => [line(1, spice, "2.05")]}, [lot])
      assert eq(one(r, 1).short, "0.1")

      tabs = {:product, 40}
      lot = grain_lot(1, [{@on_site, 3}], product_id: 40)
      r = run([batch(1, ~D[2027-03-02])], %{1 => [line(1, tabs, "3.4")]}, [lot])
      assert eq(one(r, 1).short, 0)
      r = run([batch(1, ~D[2027-03-02])], %{1 => [line(1, tabs, 4)]}, [lot])
      assert eq(one(r, 1).short, 1)
    end
  end

  describe "totals" do
    test "per item and per product, with the batches behind them (batch, brew day, use day, amount)" do
      versions = %{
        1 => [line(1, @citra, 2), line(2, @citra, 1, section: "hop_dry", use: nil, day: 5)]
      }

      result =
        run(
          [batch(1, ~D[2027-03-02]), batch(2, ~D[2027-03-04])],
          versions,
          [hop_lot(1, [{@wh, 100}])]
        )

      item = result.items[@citra]
      assert eq(item.total, 6)
      assert item.batch_count == 2

      assert Enum.map(item.batches, &{&1.batch_id, &1.use_day, Decimal.to_string(&1.amount)}) == [
               {1, ~D[2027-03-02], "2"},
               {2, ~D[2027-03-04], "2"},
               {1, ~D[2027-03-07], "1"},
               {2, ~D[2027-03-09], "1"}
             ]

      assert eq(result.by_product[11].total, 6)
    end

    test "L9: a hop's need per product by the lots it draws; the shortfall to the preferred lot's product, else the fallback" do
      lots = [
        hop_lot(1, [{@wh, 2}], product_id: 11, use_position: 1),
        hop_lot(2, [{@wh, 3}], product_id: 12, use_position: 2)
      ]

      result = run([batch(1, ~D[2027-03-02])], %{1 => [line(1, @citra, 10)]}, lots)
      assert eq(result.by_product[11].total, 2 + 5)
      assert eq(result.by_product[12].total, 3)
      assert eq(result.items[@citra].total, 10)

      # The preferred lot (product 12) is used up: the shortfall goes to its product.
      lots = [hop_lot(1, [{@wh, 2}], product_id: 11), hop_lot(2, [{@wh, 0}], product_id: 12)]

      result =
        run([batch(1, ~D[2027-03-02])], %{1 => [line(1, @citra, 10, preferred_lot_id: 2)]}, lots)

      assert eq(result.by_product[11].total, 2)
      assert eq(result.by_product[12].total, 8)
    end
  end
end
