defmodule RockcutApi.Fermentation.D69QaFix1Test do
  @moduledoc """
  D69 QA fix 1 (local QA pass 1, `stepwise_results/d69_local_qa_report.md`):

    * GAP 1: a group Check of 2 and 3 lines saves every line in one
      transaction; a retried group (the same `client_id`) writes nothing new.
    * GAP 8: `draws[].ready` for a process aid lot reads Ready to use for
      Process Aids (On-site ready, the Warehouse not), as the need does.
    * GAP 9: the Fermentation screen's draws and the board's Move… amount are
      one number.

  Made-up `[TEST]` recipes and stock.
  """
  use RockcutApi.DataCase, async: false

  import RockcutApi.PersonaFixtures, only: [personas: 1]
  import RockcutApi.ProductionFixtures
  import Ecto.Query, only: [from: 2]

  alias RockcutApi.{IngredientFixtures, RecipeFixtures, Recipes, Repo, Tasks}
  alias RockcutApi.Fermentation.{Check, Checks, Screen}
  alias RockcutApi.Ingredients.{Inventory, LocationReadiness, Movement, StockLocation}
  alias RockcutApi.Production.{BatchEvent, BrewDay, Steps}

  setup do
    p = personas(~w(owner brewer1))
    c = IngredientFixtures.grain_catalog!()
    h = IngredientFixtures.hop_catalog!(c)
    d = IngredientFixtures.d65_catalog!()
    IngredientFixtures.stocked_lot!(c.product, ~D[2026-01-05], "2000", "G-1")
    h1 = IngredientFixtures.hop_lot!(h.hop_product, ~D[2026-01-05], "20", "12.0", "CT-24-01")
    dextrose = IngredientFixtures.none_product!(d.dextrose, "Powder", "lb")
    amylo = IngredientFixtures.none_product!(d.whirlfloc, "Liquid", "mL")
    dx1 = IngredientFixtures.stocked_lot!(dextrose, ~D[2026-01-05], "50", "DX-1")
    am1 = IngredientFixtures.stocked_lot!(amylo, ~D[2026-01-05], "500", "AM-1")

    brand = brand!("[TEST] QA fix brand")
    recipe = RecipeFixtures.recipe!(brand, %{name: "[TEST] QA fix"})
    draft = RecipeFixtures.version!(recipe)

    RecipeFixtures.line!(draft, %{
      section: "grist",
      product_id: c.product.id,
      amount: 300,
      unit: "lb",
      use: "mash"
    })

    RecipeFixtures.line!(draft, %{
      section: "hop_dry",
      ingredient_id: h.citra.id,
      form: "T90 Pellet",
      amount: 2,
      unit: "lb",
      day: 7
    })

    RecipeFixtures.line!(draft, %{
      section: "sugar",
      product_id: dextrose.id,
      amount: 5,
      unit: "lb",
      use: "fermenter",
      day: 7
    })

    RecipeFixtures.line!(draft, %{
      section: "process_aid",
      product_id: amylo.id,
      amount: 10,
      unit: "mL",
      use: "fermenter",
      day: 7
    })

    {:ok, v} = Recipes.publish(draft.id, "minor", p["owner"])

    %{
      user: p["brewer1"],
      owner: p["owner"],
      h1: h1,
      dx1: dx1,
      am1: am1,
      amylo: amylo,
      brand: brand,
      v: v
    }
  end

  defp brewed!(ctx) do
    batch =
      plan!(
        ctx.brand,
        ale_template!("Ale #{System.unique_integer([:positive])}"),
        Tasks.today(),
        %{"recipe_version_id" => ctx.v.id, "turns" => "1", "volume_bbl" => "7"}
      )

    {:ok, _} = BrewDay.start_turn(reload(batch), 1, %{}, ctx.user)
    {:ok, _} = BrewDay.finish_turn(reload(batch), 1, %{}, ctx.user)
    {:ok, _} = Steps.complete(hd(BrewDay.brew_steps(batch.id)).id, %{}, ctx.user)
    reload(batch)
  end

  defp d(x), do: Decimal.new(to_string(x))
  defp lines(batch), do: Checks.lines(batch)
  defp by_kind(batch, kind), do: Enum.filter(lines(batch), &(&1.kind == kind))

  defp on_hand(lot),
    do: Repo.one(from(m in Movement, where: m.lot_id == ^lot.id, select: sum(m.quantity)))

  defp location(name), do: Repo.get_by!(StockLocation, name: name)

  defp ready!(type, name, available) do
    now = DateTime.utc_now(:second)

    Repo.insert!(
      %LocationReadiness{
        category_key: type,
        location_id: location(name).id,
        available: available,
        inserted_at: now,
        updated_at: now
      },
      on_conflict: [set: [available: available]],
      conflict_target: [:category_key, :location_id]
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
          "occurred_on" => Date.to_iso8601(Tasks.today())
        },
        ctx.owner
      )
  end

  describe "GAP 1: a group Check" do
    test "two lines save together; a retry with the same client_id writes nothing", ctx do
      batch = brewed!(ctx)
      [hop] = by_kind(batch, "dry_hop")
      dex = Enum.find(lines(batch), &(&1.product_id == ctx.dx1.product_id))

      body = %{
        "lines" => [%{"key" => hop.key}, %{"key" => dex.key}],
        "client_id" => "group-2"
      }

      assert {:ok, r} = Checks.check(batch, body, ctx.user)
      assert length(r.checks) == 2 and not r.repeat
      assert Decimal.eq?(on_hand(ctx.h1), d(18)) and Decimal.eq?(on_hand(ctx.dx1), d(45))
      assert [_, _] = Enum.uniq(Enum.map(r.checks, & &1.id))
      assert r.checks |> Enum.map(& &1.group_key) |> Enum.uniq() == ["group-2"]

      # The lost response's retry: the same answer, nothing more drawn or logged.
      assert {:ok, again} = Checks.check(batch, body, ctx.user)
      assert again.repeat
      assert Enum.sort(Enum.map(again.checks, & &1.id)) == Enum.sort(Enum.map(r.checks, & &1.id))
      assert Decimal.eq?(on_hand(ctx.h1), d(18)) and Decimal.eq?(on_hand(ctx.dx1), d(45))
      assert Repo.aggregate(from(c in Check, where: c.batch_id == ^batch.id), :count) == 2

      assert Repo.aggregate(
               from(e in BatchEvent, where: e.batch_id == ^batch.id and e.kind == "ferm_checked"),
               :count
             ) == 1
    end

    test "three lines save together; the retry still answers after one is un-checked", ctx do
      batch = brewed!(ctx)
      day7 = Enum.filter(lines(batch), &(&1.recipe_day == 7))
      assert length(day7) == 3

      body = %{
        "lines" => Enum.map(day7, &%{"key" => &1.key}),
        "client_id" => "group-3"
      }

      assert {:ok, r} = Checks.check(batch, body, ctx.user)
      assert length(r.checks) == 3
      assert Decimal.eq?(on_hand(ctx.am1), d(490))

      # Un-check the line that stored the client_id: the retry still finds its group.
      first = Enum.find(r.checks, &(&1.client_id == "group-3"))
      {:ok, _} = Checks.uncheck(first.id, %{"lock_version" => first.lock_version}, ctx.user)

      assert {:ok, again} = Checks.check(batch, body, ctx.user)
      assert again.repeat and length(again.checks) == 2
      assert Repo.aggregate(from(c in Check, where: c.batch_id == ^batch.id), :count) == 2
    end
  end

  describe "GAP 8: a process aid's readiness" do
    test "On-site ready for Process Aids: ready; in the Warehouse: not ready", ctx do
      ready!("process_aids", "On-site", true)
      ready!("process_aids", "Warehouse", false)
      batch = brewed!(ctx)
      line = Enum.find(lines(batch), &(&1.product_id == ctx.amylo.id))

      # The fixture lot lands in its default place: On-site for a process aid.
      assert [%{ready: true}] = Checks.with_planned_draw(line).draws

      move!(ctx, ctx.am1, "500", "On-site", "Warehouse")
      assert [%{ready: false}] = Checks.with_planned_draw(line).draws

      # The screen's read says the same.
      screen = Screen.build(batch)

      draws =
        screen.lines
        |> Enum.find(&(&1.key == line.key))
        |> Map.fetch!(:draws)

      assert [%{ready: false}] = draws
    end
  end

  describe "GAP 16: the amount is the stock drawn" do
    test "a check whose lots don't add up to its amount is refused, with a sentence", ctx do
      batch = brewed!(ctx)
      [hop] = by_kind(batch, "dry_hop")

      body = %{
        "lines" => [
          %{
            "key" => hop.key,
            "amount" => "4",
            "lots" => [%{"lot_id" => ctx.h1.id, "amount" => "3"}]
          }
        ]
      }

      assert {:error, {:invalid, %{base: [sentence]}}} = Checks.check(batch, body, ctx.user)
      assert sentence == "4 lb doesn't match the lots: 3 lb from CT-24-01."
      assert Decimal.eq?(on_hand(ctx.h1), d(20))
      assert Repo.aggregate(from(c in Check, where: c.batch_id == ^batch.id), :count) == 0

      # Lots that add up: saved, the amount is what was drawn.
      ok = put_in(body, ["lines", Access.at(0), "lots", Access.at(0), "amount"], "4")
      assert {:ok, %{checks: [c]}} = Checks.check(batch, ok, ctx.user)
      assert Decimal.eq?(c.amount, d(4)) and Decimal.eq?(on_hand(ctx.h1), d(16))
    end

    test "a correction whose lots don't add up is refused; one that does logs the amount", ctx do
      batch = brewed!(ctx)
      [hop] = by_kind(batch, "dry_hop")
      {:ok, %{checks: [c]}} = Checks.check(batch, %{"lines" => [%{"key" => hop.key}]}, ctx.user)
      assert Decimal.eq?(c.amount, d(2)) and Decimal.eq?(on_hand(ctx.h1), d(18))

      bad = %{
        "amount" => "4",
        "lots" => [%{"lot_id" => ctx.h1.id, "amount" => "3"}],
        "lock_version" => c.lock_version
      }

      assert {:error, {:invalid, %{base: ["4 lb doesn't match the lots: 3 lb from CT-24-01."]}}} =
               Checks.correct(c.id, bad, ctx.user)

      # Only lots, against the stored amount (2 lb): refused too.
      only_lots = Map.delete(bad, "amount")

      assert {:error, {:invalid, %{base: ["2 lb doesn't match the lots: 3 lb from CT-24-01."]}}} =
               Checks.correct(c.id, only_lots, ctx.user)

      assert Decimal.eq?(on_hand(ctx.h1), d(18))

      good = put_in(bad, ["lots", Access.at(0), "amount"], "4")
      assert {:ok, %{check: c2}} = Checks.correct(c.id, good, ctx.user)
      assert Decimal.eq?(c2.amount, d(4)) and Decimal.eq?(on_hand(ctx.h1), d(16))

      [event] =
        Repo.all(
          from(e in BatchEvent, where: e.batch_id == ^batch.id and e.kind == "ferm_corrected")
        )

      assert RockcutApi.Production.TurnSentences.text(event) ==
               "Changed Citra T90 Pellet: 2 → 4 lb (CT-24-01)"
    end

    test "the same one lot in another share reads as the amount drawn, not lot → lot" do
      old = %{
        "amount" => "4",
        "unit" => "lb",
        "lots" => [%{"lot_number" => "QHB-1", "amount" => "3"}]
      }

      new = %{old | "lots" => [%{"lot_number" => "QHB-1", "amount" => "4"}]}

      assert RockcutApi.Production.TurnSentences.text(%BatchEvent{
               kind: "ferm_corrected",
               payload: %{"line" => "Hop B T90 Pellet", "old" => old, "new" => new}
             }) == "Changed Hop B T90 Pellet: 3 → 4 lb (QHB-1)"
    end
  end

  describe "GAP 9: one amount to move" do
    test "the screen's draws and the board's Move… agree, with another batch's overdue line",
         ctx do
      ready!("hops", "On-site", true)
      ready!("hops", "Warehouse", false)

      Repo.update_all(
        from(s in RockcutApi.Ingredients.CategorySetting, where: s.category_key == "hops"),
        set: [lead_days: 14]
      )

      move!(ctx, ctx.h1, "1", "Warehouse", "On-site")

      # B: its FDH moved to yesterday and not checked (overdue, L17: its need still counts).
      b = brewed!(ctx)
      fdh = Enum.find(steps_of(b), &(Steps.name(&1) == "FDH"))
      Repo.update!(Ecto.Changeset.change(fdh, due_on: Date.add(Tasks.today(), -1)))
      RockcutApi.Fermentation.Links.sync!([b.id])

      e = brewed!(ctx)
      [hop] = by_kind(e, "dry_hop")

      screen_move =
        Screen.build(e).lines
        |> Enum.find(&(&1.key == hop.key))
        |> Map.fetch!(:draws)
        |> Enum.reject(& &1.ready)
        |> Enum.map(&Decimal.new(&1.amount))
        |> Enum.reduce(Decimal.new(0), &Decimal.add/2)

      brewery = RockcutApi.AccountsFixtures.department_fixture("brewery")
      today = Tasks.today()
      {:ok, board} = Tasks.board(brewery, today, Date.add(today, 14), today)

      [card] =
        Enum.filter(board.warnings, &(&1.batch_id == e.id and &1.kind == "not_ready_to_use"))

      board_move =
        card.fix.moves
        |> Enum.map(&Decimal.new(to_string(&1.amount)))
        |> Enum.reduce(Decimal.new(0), &Decimal.add/2)

      assert Decimal.eq?(screen_move, board_move)
    end
  end

  describe "GAP 10: a save sent again" do
    test "the same FG again changes nothing and logs nothing; another FG does", ctx do
      batch = brewed!(ctx)
      attrs = %{"gravity" => "2.5", "gravity_unit" => "plato"}
      assert {:ok, _} = RockcutApi.Fermentation.Fg.set(batch, attrs, ctx.user)
      assert {:ok, _} = RockcutApi.Fermentation.Fg.set(reload(batch), attrs, ctx.user)

      kinds = fn ->
        Repo.all(
          from(e in BatchEvent,
            where: e.batch_id == ^batch.id and e.kind in ["fg_set", "fg_changed"],
            select: e.kind
          )
        )
      end

      assert kinds.() == ["fg_set"]

      assert {:ok, _} =
               RockcutApi.Fermentation.Fg.set(
                 reload(batch),
                 %{attrs | "gravity" => "2.6"},
                 ctx.user
               )

      assert Enum.sort(kinds.()) == ["fg_changed", "fg_set"]
    end

    test "a note sent again with its client_id is stored once", ctx do
      alias RockcutApi.Production.BatchLog
      batch = brewed!(ctx)
      attrs = %{"notes" => "[TEST] Krausen high", "at" => "now", "client_id" => "n-1"}
      {:ok, first} = BatchLog.add_note(batch, attrs, ctx.user)
      {:ok, again} = BatchLog.add_note(batch, attrs, ctx.user)
      assert again.id == first.id

      assert Repo.aggregate(
               from(e in RockcutApi.Brewing.BatchLogEntry,
                 where: e.batch_id == ^batch.id and e.event_type == "note"
               ),
               :count
             ) == 1

      # No client id (an older client): each press is a note, as before.
      {:ok, _} = BatchLog.add_note(batch, Map.delete(attrs, "client_id"), ctx.user)
      {:ok, _} = BatchLog.add_note(batch, Map.delete(attrs, "client_id"), ctx.user)

      assert Repo.aggregate(
               from(e in RockcutApi.Brewing.BatchLogEntry,
                 where: e.batch_id == ^batch.id and e.event_type == "note"
               ),
               :count
             ) == 3
    end

    test "a reading sent again with its client_id is stored once", ctx do
      batch = brewed!(ctx)
      attrs = %{"gravity" => "6.1", "gravity_unit" => "plato", "client_id" => "r-1"}

      {:ok, %{reading: r, repeat: false}} =
        RockcutApi.Fermentation.Readings.add(batch, attrs, ctx.user)

      {:ok, %{reading: again, repeat: true}} =
        RockcutApi.Fermentation.Readings.add(batch, attrs, ctx.user)

      assert again.id == r.id

      assert Repo.aggregate(
               from(x in RockcutApi.Fermentation.Reading, where: x.batch_id == ^batch.id),
               :count
             ) == 1
    end
  end

  describe "GAP 7: the batch page's Used" do
    test "a dry hop and an addition checked on the Fermentation screen show as Used", ctx do
      batch = brewed!(ctx)
      [hop] = by_kind(batch, "dry_hop")

      row = fn page, section ->
        Enum.find(page.recipe, &(&1.section == section and &1.group == "later"))
      end

      assert row.(RockcutApi.Production.BatchPage.build(batch), "hop_dry").used == nil

      {:ok, %{checks: [c]}} = Checks.check(batch, %{"lines" => [%{"key" => hop.key}]}, ctx.user)
      assert Decimal.eq?(row.(RockcutApi.Production.BatchPage.build(batch), "hop_dry").used, d(2))

      # A correction: Used follows it.
      {:ok, _} =
        Checks.correct(c.id, %{"amount" => "3", "lock_version" => c.lock_version}, ctx.user)

      assert Decimal.eq?(row.(RockcutApi.Production.BatchPage.build(batch), "hop_dry").used, d(3))

      # + Add addition of an item the recipe doesn't have, checked: a row of its own.
      g =
        RockcutApi.Repo.insert!(%RockcutApi.Brewing.Ingredient{
          name: "[TEST] Lactose",
          category_id:
            Repo.get!(RockcutApi.Ingredients.Product, ctx.dx1.product_id)
            |> Repo.preload(:ingredient)
            |> then(& &1.ingredient.category_id)
        })

      lactose = IngredientFixtures.none_product!(g, "Powder", "lb")
      IngredientFixtures.stocked_lot!(lactose, ~D[2026-01-05], "20", "LA-1")

      {:ok, %{key: key}} =
        RockcutApi.Fermentation.Added.add(
          batch,
          %{"day" => 7, "section" => "sugar", "product_id" => lactose.id, "amount_text" => "4"},
          ctx.user
        )

      {:ok, _} = Checks.check(reload(batch), %{"lines" => [%{"key" => key}]}, ctx.user)
      page = RockcutApi.Production.BatchPage.build(batch)
      added = Enum.find(page.recipe, &(&1.key == "ferm:#{key}"))
      assert added.added and Decimal.eq?(added.used, d(4)) and Decimal.eq?(added.planned, d(4))
    end
  end

  describe "GAP 5: a reading above the eOG" do
    test "no ABV or attenuation, never a negative one" do
      alias RockcutApi.Fermentation.Og
      assert Og.abv(14.5, 40.0) == nil and Og.attenuation(14.5, 40.0) == nil
      assert is_float(Og.abv(14.5, 3.0)) and Og.attenuation(14.5, 3.0) == 79
    end
  end
end
