defmodule RockcutApi.Fermentation.D69QaFix3Test do
  @moduledoc """
  D69 QA fix 3 (local QA recheck 2, `stepwise_results/d69_local_qa_recheck2_report.md`):

    * GAP 24: a split parent keeps what it checked before the split, recipe
      lines and + Add additions: its batch page's Recipe table lists them
      (Used, Added), and its Fermentation screen shows them read-only (no ⋮;
      the parts check now).
    * GAP 26: an overdue dry hop or fermenter line still to do whose stock
      isn't On-site keeps its Not ready to use flag past its use day, so its
      card stays on today with Move… (L17), for + Add addition lines and
      recipe lines alike. Brew-day lines keep the window that ends on their
      use day.

  Made-up `[TEST]` recipes and stock.
  """
  use RockcutApi.DataCase, async: false

  import RockcutApi.PersonaFixtures, only: [personas: 1]
  import RockcutApi.ProductionFixtures

  alias RockcutApi.{IngredientFixtures, RecipeFixtures, Recipes, Repo, Tasks}
  alias RockcutApi.Brewing.Batch
  alias RockcutApi.AccountsFixtures
  alias RockcutApi.Fermentation.{Added, Checks, Screen, Warnings}
  alias RockcutApi.Production.{BatchPage, BrewDay, Flags, Signoffs, Splits, Steps, Undo}

  setup do
    p = personas(~w(owner brewer1))
    c = IngredientFixtures.grain_catalog!()
    h = IngredientFixtures.hop_catalog!(c)
    d = IngredientFixtures.d65_catalog!()
    IngredientFixtures.stocked_lot!(c.product, ~D[2026-01-05], "2000", "G-1")
    IngredientFixtures.hop_lot!(h.hop_product, ~D[2026-01-05], "40", "12.0", "CT-24-01")
    dextrose = IngredientFixtures.none_product!(d.dextrose, "Powder", "lb")
    amylo = IngredientFixtures.none_product!(d.whirlfloc, "Liquid", "mL")
    IngredientFixtures.stocked_lot!(dextrose, ~D[2026-01-05], "50", "DX-1")
    molasses = IngredientFixtures.none_product!(d.molasses, "Liquid", "lb")
    IngredientFixtures.stocked_lot!(molasses, ~D[2026-01-05], "50", "MO-1")
    IngredientFixtures.stocked_lot!(amylo, ~D[2026-01-05], "500", "AM-1")

    brand = brand!("[TEST] QA fix 3 split")

    draft =
      RecipeFixtures.version!(RecipeFixtures.recipe!(brand, %{name: "[TEST] QA fix 3 split"}))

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

    {:ok, v} = Recipes.publish(draft.id, "minor", p["owner"])

    batch =
      plan!(brand, ale_template!("Ale #{System.unique_integer([:positive])}"), Tasks.today(), %{
        "recipe_version_id" => v.id,
        "turns" => "1",
        "volume_bbl" => "7"
      })

    {:ok, _} = BrewDay.start_turn(reload(batch), 1, %{}, p["brewer1"])

    for {key, value, unit} <- [{"og", "1.059", "sg"}, {"knockout_volume", "7", nil}] do
      attrs = %{"key" => key, "value" => value}
      attrs = if unit, do: Map.put(attrs, "unit", unit), else: attrs
      {:ok, _} = BrewDay.set_reading(reload(batch), 1, attrs, p["brewer1"])
    end

    {:ok, _} = BrewDay.finish_turn(reload(batch), 1, %{}, p["brewer1"])
    {:ok, _} = Steps.complete(hd(BrewDay.brew_steps(batch.id)).id, %{}, p["brewer1"])

    %{
      user: p["brewer1"],
      batch: reload(batch),
      h: h,
      dextrose: dextrose,
      molasses: molasses,
      amylo: amylo
    }
  end

  defp d(x), do: Decimal.new(to_string(x))

  defp add!(batch, attrs, user) do
    {:ok, r} = Added.add(Repo.get!(Batch, batch.id), attrs, user)
    r.key
  end

  defp aid(ctx, amount, day),
    do: %{
      "day" => day,
      "section" => "process_aid",
      "product_id" => ctx.amylo.id,
      "amount_text" => amount
    }

  defp split!(batch, ctx) do
    fv = tank!("[TEST] FV split #{System.unique_integer([:positive])}")

    {:ok, {%{part_ids: ids}, _token}} =
      Undo.track(ctx.user, %{batches: [batch.id]}, fn ->
        Splits.split(Repo.get!(Batch, batch.id), %{
          "due_on" => Date.to_iso8601(Date.add(Tasks.today(), 5)),
          "parts" => [
            %{"stays" => true, "volume_bbl" => "3.5"},
            %{"tank_id" => fv.id, "volume_bbl" => "3.5"}
          ]
        })
      end)

    Enum.map(ids, &Repo.get!(Batch, &1))
  end

  defp row(page, key), do: Enum.find(page.recipe, &(&1.key == key))

  describe "GAP 24: a split parent keeps what it checked before the split" do
    test "the batch page's Recipe table: a checked + Add addition as an unsplit batch has it, and a checked recipe line's Used",
         ctx do
      [hop] = Checks.lines(ctx.batch)
      aid_key = add!(ctx.batch, aid(ctx, "50", 3), ctx.user)

      {:ok, _} =
        Checks.check(
          ctx.batch,
          %{"lines" => [%{"key" => aid_key}, %{"key" => hop.key}]},
          ctx.user
        )

      unsplit = BatchPage.build(Repo.get!(Batch, ctx.batch.id))
      aid_unsplit = row(unsplit, "ferm:#{aid_key}")
      assert aid_unsplit.added and Decimal.eq?(aid_unsplit.used, d(50))
      hop_unsplit = Enum.find(unsplit.recipe, &(&1.section == "hop_dry"))
      assert Decimal.eq?(hop_unsplit.used, d(2))

      [_p1, _p2] = split!(ctx.batch, ctx)
      page = BatchPage.build(Repo.get!(Batch, ctx.batch.id))

      aid_row = row(page, "ferm:#{aid_key}")
      assert aid_row, "the parent's page lost the checked aid"
      assert aid_row.added and Decimal.eq?(aid_row.used, d(50))
      assert Decimal.eq?(aid_row.planned, d(50))

      hop_row = Enum.find(page.recipe, &(&1.section == "hop_dry"))
      assert hop_row.used && Decimal.eq?(hop_row.used, d(2))
    end

    test "the parent's Fermentation screen: its checked lines, read-only, on their day", ctx do
      aid_key = add!(ctx.batch, aid(ctx, "50", 3), ctx.user)
      {:ok, _} = Checks.check(ctx.batch, %{"lines" => [%{"key" => aid_key}]}, ctx.user)
      [_, _] = split!(ctx.batch, ctx)

      screen = Screen.build(Repo.get!(Batch, ctx.batch.id))
      assert [line] = Enum.filter(screen.lines, &(&1.key == aid_key))
      assert line.check != nil and line.read_only and line.recipe_day == 3
      # Nothing else of the parent's shows: the parts hold the rest.
      assert Enum.all?(screen.lines, & &1.read_only)
    end

    test "an unsplit batch and a part: parent_checked is empty", ctx do
      assert Checks.parent_checked(ctx.batch) == []
      [p1, _] = split!(ctx.batch, ctx)
      assert Checks.parent_checked(p1) == []
    end
  end

  describe "Undo split Log" do
    test "a part's own Log entries (an added line, a note) come back on the parent", ctx do
      [p1, _p2] = split!(ctx.batch, ctx)
      add!(p1, aid(ctx, "20", 9), ctx.user)

      {:ok, _} =
        RockcutApi.Production.BatchLog.add_note(
          Repo.get!(Batch, p1.id),
          %{"notes" => "[TEST] a note on part 1", "client_id" => "qa3-note"},
          ctx.user
        )

      texts = fn b -> b |> Screen.batch_log() |> Enum.map(&(&1[:text] || &1[:body] || "")) end
      on_part = texts.(Repo.get!(Batch, p1.id))
      added = Enum.find(on_part, &(&1 =~ "Added" and &1 =~ "20 mL"))
      assert added, "part 1's Log: #{inspect(on_part)}"
      assert Enum.any?(on_part, &(&1 =~ "a note on part 1"))

      {:ok, _} = Splits.undo_split(Repo.get!(Batch, ctx.batch.id))
      on_parent = texts.(Repo.get!(Batch, ctx.batch.id))
      assert added in on_parent
      assert Enum.any?(on_parent, &(&1 =~ "a note on part 1"))
    end
  end

  describe "GAP 26: an overdue later line not On-site" do
    # Brewed 9 days ago: the recipe's dry hop (day 7) was due 2 days ago; an
    # added dry hop on day 3 was due 6 days ago. The hop lot is in the
    # Warehouse (not ready to use for hops).
    setup ctx do
      today = Tasks.today()

      batch =
        plan!(
          ctx.batch.brand_id |> then(&Repo.get!(RockcutApi.Brewing.Brand, &1)),
          ale_template!("Ale #{System.unique_integer([:positive])}"),
          Date.add(today, -9),
          %{
            "recipe_version_id" => ctx.batch.recipe_version_id,
            "turns" => "1",
            "volume_bbl" => "7"
          }
        )

      {:ok, _} = BrewDay.start_turn(reload(batch), 1, %{}, ctx.user)
      {:ok, _} = BrewDay.finish_turn(reload(batch), 1, %{}, ctx.user)
      [brew] = BrewDay.brew_steps(batch.id)

      {:ok, _} =
        Steps.complete(
          brew.id,
          %{"done_on" => Date.to_iso8601(brew.due_on), "answer" => "move_only"},
          ctx.user
        )

      %{
        late: reload(batch),
        today: today,
        brewery: AccountsFixtures.department_fixture("brewery")
      }
    end

    defp not_ready(batch, today) do
      need = RockcutApi.Planning.need(today: today, readiness: true)

      %{parts: [], cips: [], marks: [], tanks: [], today: today, need: need, on_order: []}
      |> Flags.compute(Signoffs.list())
      |> Enum.filter(&(&1.kind == "not_ready_to_use" and batch.id in &1.batch_ids))
    end

    defp cards(ctx) do
      Warnings.for_board(ctx.brewery, Date.add(ctx.today, -1), Date.add(ctx.today, 5), ctx.today)
      |> Enum.filter(&(&1.batch_id == ctx.late.id and &1.kind == "not_ready_to_use"))
    end

    test "an overdue + Add addition, Warehouse only: a flag and a card on today with its moves",
         ctx do
      add!(ctx.late, hop3(ctx), ctx.user)
      day3 = Date.add(ctx.today, -6)

      assert [flag] = Enum.filter(not_ready(ctx.late, ctx.today), &(&1.fix.use_day == day3))
      assert [%{lot_number: "CT-24-01", amount: amount}] = flag.fix.moves
      assert Decimal.eq?(amount, d(3))

      assert [card] = Enum.filter(cards(ctx), &(&1.use_day == day3))
      assert card.day == ctx.today and card.since == Date.add(day3, -1)
      assert card.use == "dry_hop"
    end

    test "an overdue recipe dry hop, Warehouse only: the same (L17)", ctx do
      day7 = Date.add(ctx.today, -2)
      assert [flag] = Enum.filter(not_ready(ctx.late, ctx.today), &(&1.fix.use_day == day7))
      assert [%{lot_number: "CT-24-01"}] = flag.fix.moves
      assert [card] = Enum.filter(cards(ctx), &(&1.use_day == day7))
      assert card.day == ctx.today
    end

    test "control: the same hop added for tomorrow (day 10) is flagged, as it was before", ctx do
      add!(ctx.late, %{hop3(ctx) | "day" => 10}, ctx.user)
      tomorrow = Date.add(ctx.today, 1)
      assert [_] = Enum.filter(not_ready(ctx.late, ctx.today), &(&1.fix.use_day == tomorrow))
      assert [%{day: day}] = Enum.filter(cards(ctx), &(&1.use_day == tomorrow))
      assert day == ctx.today
    end

    test "once checked, the flag and card are gone", ctx do
      key = add!(ctx.late, hop3(ctx), ctx.user)
      {:ok, _} = Checks.check(ctx.late, %{"lines" => [%{"key" => key}]}, ctx.user)
      day3 = Date.add(ctx.today, -6)
      assert Enum.filter(not_ready(ctx.late, ctx.today), &(&1.fix.use_day == day3)) == []
      assert Enum.filter(cards(ctx), &(&1.use_day == day3)) == []
    end
  end

  defp hop3(ctx),
    do: %{
      "day" => 3,
      "section" => "hop_dry",
      "ingredient_id" => ctx.h.citra.id,
      "form" => "T90 Pellet",
      "amount_text" => "3"
    }
end
