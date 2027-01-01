defmodule RockcutApi.Seeds.D69SeedsTest do
  @moduledoc """
  D69 Stop 8 (spec §12, Reseed; `RockcutApi.Seeds.SyntheticD69`):

    * **The reseed:** the three fermenting [SEED] Galactic batches (#44 FDH
      due today, #45 FG set, #46 a double brew) with each state the brief
      lists, an FG check the day before Crash in every [SEED] template, the
      Not ready and Short cards on the Brewery board; setup twice gives the
      same D69 rows.
    * **`cleanup_temp/0`** over the D69 tables: a `[TEST-TEMP]` batch's
      fermentation checks (and the movements they made), added lines,
      readings, links, batch events and Add to pitch go; a `[TEST-TEMP]`
      product checked and added on a `[SEED]` batch goes with its check,
      its movement and its added line, the [SEED] batch stays.
  """
  # Not async: seeds.exs runs the synthetic setup (global env reads).
  use RockcutApi.DataCase, async: false

  import Ecto.Query
  import ExUnit.CaptureIO

  alias RockcutApi.Accounts.{Department, User}
  alias RockcutApi.Brewing.{Batch, BrewTurn, Ingredient, IngredientLot}
  alias RockcutApi.Fermentation.{Added, AddedLine, Check, Checks, Link, Lines, Og}
  alias RockcutApi.Fermentation.{Reading, Readings, RemovedLine, Warnings, Yeast}
  alias RockcutApi.Ingredients.{Movement, Product}
  alias RockcutApi.Production.{BatchEvent, BrewDay, BrewTurnPitch, Step, Steps, Template}
  alias RockcutApi.Seeds.Synthetic
  alias RockcutApi.Tasks

  @moduletag :capture_log

  defp seed!, do: capture_io(fn -> Code.eval_file("priv/repo/seeds.exs") end)

  defp batch!(number), do: Repo.get_by!(Batch, batch_number: number, status: "fermenting")

  defp steps(batch) do
    Repo.all(
      from(s in Step,
        where: s.batch_id == ^batch.id,
        order_by: [s.due_on, s.id],
        preload: [:step_type, :phase]
      )
    )
  end

  defp step(batch, name), do: Enum.find(steps(batch), &(Steps.name(&1) == name))
  defp day(batch, n), do: Date.add(RockcutApi.Fermentation.Links.first_brew_on(batch), n)
  defp count(q), do: Repo.aggregate(q, :count)

  defp d69_rows do
    ids =
      Repo.all(
        from(b in Batch,
          where: b.batch_number in ~w(44 45 46) and like(b.notes, "[SEED]%"),
          select: b.id
        )
      )

    for {name, schema} <- [
          checks: Check,
          readings: Reading,
          added: AddedLine,
          links: Link,
          events: BatchEvent,
          pitches: BrewTurnPitch
        ],
        into: %{} do
      {name, count(from(x in schema, where: x.batch_id in ^ids))}
    end
    |> Map.put(
      :batches,
      Repo.all(
        from(b in Batch,
          where: b.id in ^ids,
          order_by: b.batch_number,
          select: {b.batch_number, b.fg_plato}
        )
      )
    )
  end

  describe "the reseed" do
    setup do
      seed!()
      {:ok, _} = Synthetic.setup()
      :ok
    end

    test "#44: FDH due today (open, lines not ready), PDH and Amylo checked on their days, the day 3 line not on the Gantt, readings, Add to pitch, two plug dumps, no FG" do
      b = batch!("44")
      today = Tasks.today()
      assert Date.diff(today, day(b, 0)) == 11

      assert step(b, "FDH").due_on == today and is_nil(step(b, "FDH").done_on)
      assert step(b, "PDH").done_on == day(b, 5) and step(b, "PDH").due_on == day(b, 5)
      assert step(b, "Amylo").done_on == day(b, 9)
      plugs = steps(b) |> Enum.filter(&(Steps.name(&1) == "Plug dump"))
      assert Enum.map(plugs, & &1.done_on) == [day(b, 4), day(b, 7)]
      assert is_nil(step(b, "FG check").done_on)

      lines = Lines.lines(b)
      checked = Repo.all(from(c in Check, where: c.batch_id == ^b.id, select: c.recipe_day))
      assert Enum.frequencies(checked) == %{5 => 2, 9 => 2}
      # The day 3 dextrose: no addition step that day, not checked.
      assert [%{kind: "other"}] = Enum.filter(lines, &(&1.recipe_day == 3))
      refute Repo.exists?(from(l in Link, where: l.batch_id == ^b.id and l.recipe_day == 3))
      # 2 turns: 2 × 3 lb Citra on day 11.
      citra = Enum.find(lines, &(&1.recipe_day == 11 and &1.name =~ "Citra"))
      assert Decimal.equal?(citra.amount, 6) and length(citra.per_turn) == 2

      assert count(from(r in Reading, where: r.batch_id == ^b.id)) == 10

      assert [%{source: "none", brew_turn_id: nil}] =
               Repo.all(from(p in BrewTurnPitch, where: p.batch_id == ^b.id))

      assert is_nil(b.fg_plato)

      # The sugar on day 9 raised the eOG.
      l = Og.ledger(b)
      assert l.eog > l.og + 0.5
      assert Float.round(l.og, 1) == 15.2 and l.volume == 14.0
    end

    test "#45: every addition checked, FG check Pass the day before Crash, FG set from the last reading with a note" do
      b = batch!("45")
      today = Tasks.today()
      fg = step(b, "FG check")
      assert fg.done_on == Date.add(today, -1) and fg.result == "pass"
      assert step(b, "Set temp - 58°").due_on == today

      assert Enum.all?(~w(PDH Amylo FDH), &step(b, &1).done_on)
      assert count(from(r in Reading, where: r.batch_id == ^b.id)) == 15
      assert Decimal.equal?(b.fg_plato, Decimal.new("2.5")) and b.fg_abv
      assert b.fg_note =~ "Steady"
      assert b.fg_reading_id == Readings.latest_gravity(b.id).id
    end

    test "#46: a double brew, turn 3 the next day; readings; PDH ahead" do
      b = batch!("46")
      turns = Repo.all(from(t in BrewTurn, where: t.batch_id == ^b.id, order_by: t.turn_number))
      brew_on = day(b, 0)
      assert Enum.map(turns, & &1.brew_date) == [brew_on, brew_on, Date.add(brew_on, 1)]
      assert Enum.all?(turns, &(&1.status == "finished"))

      l = Og.ledger(b)
      assert l.volume == 21.0 and Float.round(l.og, 1) == 15.0
      assert count(from(r in Reading, where: r.batch_id == ^b.id)) == 2
      assert Date.compare(step(b, "PDH").due_on, Tasks.today()) == :gt
    end

    test "every [SEED] template has an FG check the day before its Crash" do
      for t <-
            Repo.all(
              from(t in Template,
                where: like(t.name, "[SEED]%"),
                preload: [steps: [:step_type, :phase]]
              )
            ) do
        fg = Enum.find(t.steps, &(&1.step_type && &1.step_type.name == "FG check"))
        assert fg, t.name

        crash =
          t.steps
          |> Enum.filter(&(&1.phase && &1.phase.name == "Crash"))
          |> Enum.min_by(& &1.day_offset)

        assert fg.day_offset == crash.day_offset - 1 or t.name =~ "Lager", t.name
        assert fg.day_offset < crash.day_offset, t.name
      end
    end

    test "the Brewery board: a Not ready card today (since yesterday) and a Short card tomorrow" do
      today = Tasks.today()
      brewery = Repo.get_by!(Department, key: "brewery")
      cards = Warnings.for_board(brewery, Date.add(today, -7), Date.add(today, 14), today)

      assert Enum.any?(
               cards,
               &(&1.kind == "not_ready_to_use" and &1.day == today and
                   &1.since == Date.add(today, -1) and
                   &1.text =~ "Citra")
             )

      assert Enum.any?(
               cards,
               &(&1.kind == "ingredient_short" and &1.day == Date.add(today, 1) and
                   &1.use == "brew_day")
             )

      assert [] =
               Warnings.for_board(
                 Repo.get_by!(Department, key: "bar"),
                 today,
                 Date.add(today, 7),
                 today
               )
    end

    test "setup twice: the same D69 rows" do
      first = d69_rows()
      assert [{"44", nil}, {"45", _}, {"46", nil}] = first.batches
      assert first.checks == 12 and first.pitches == 1 and first.readings == 27
      {:ok, _} = Synthetic.setup()
      assert d69_rows() == first
    end
  end

  describe "cleanup_temp/0 over the D69 tables" do
    setup do
      seed!()
      {:ok, _} = Synthetic.setup()
      %{by: Repo.get_by!(User, email: "brewer1@rockcut-test.com")}
    end

    test "a [TEST-TEMP] batch's checks (and their movements), added lines, readings, links, events and Add to pitch go",
         %{by: by} do
      seed = batch!("46")
      dx = Repo.get_by!(IngredientLot, lot_number: "[SEED] DX-1")

      {:ok, {batch, _}} =
        RockcutApi.Production.Batches.plan(%{
          "brand_id" => seed.brand_id,
          "template_id" => seed.template_id,
          "brew_on" => Tasks.today(),
          "volume_bbl" => 7,
          "tank_ids" => [],
          "recipe_version_id" => seed.recipe_version_id,
          "turns" => 1
        })

      batch = batch |> Ecto.Changeset.change(notes: "[TEST-TEMP] D69 cleanup") |> Repo.update!()
      {:ok, _} = BrewDay.start_turn(batch, 1, %{}, by)
      {:ok, _} = BrewDay.finish_turn(Repo.get!(Batch, batch.id), 1, %{}, by)
      {:ok, _} = Steps.complete(hd(BrewDay.brew_steps(batch.id)).id, %{}, by)
      batch = Repo.get!(Batch, batch.id)

      {:ok, %{key: key}} =
        Added.add(
          batch,
          %{
            "day" => 0,
            "section" => "sugar",
            "product_id" => dx.product_id,
            "amount_text" => "3"
          },
          by
        )

      {:ok, _} =
        Checks.check(
          batch,
          %{"lines" => [%{"key" => key, "lots" => [%{"lot_id" => dx.id, "amount" => "3"}]}]},
          by
        )

      {:ok, _} = Readings.add(batch, %{"gravity" => "12.0", "gravity_unit" => "plato"}, by)

      {:ok, _} =
        Yeast.add_pitch(
          batch,
          %{"source" => "none", "product_id" => yeast_product().id, "lb" => "2"},
          by
        )

      # D73: a line taken off the batch.
      [hop | _] = for l <- Checks.lines(batch), l.kind == "dry_hop", do: l
      {:ok, _} = Checks.remove(batch, hop.key, by)
      assert count(from(r in RemovedLine, where: r.batch_id == ^batch.id)) == 1

      check_ids = Repo.all(from(c in Check, where: c.batch_id == ^batch.id, select: c.id))
      assert check_ids != []
      assert count(from(m in Movement, where: m.fermentation_check_id in ^check_ids)) == 1
      assert count(from(e in BatchEvent, where: e.batch_id == ^batch.id)) > 0
      on_hand = on_hand(dx)

      :ok = Synthetic.cleanup_temp()

      refute Repo.get(Batch, batch.id)

      for schema <- [
            Check,
            AddedLine,
            RemovedLine,
            Reading,
            Link,
            BatchEvent,
            BrewTurnPitch,
            BrewTurn
          ],
          do:
            assert(count(from(x in schema, where: x.batch_id == ^batch.id)) == 0, inspect(schema))

      assert count(from(m in Movement, where: m.fermentation_check_id in ^check_ids)) == 0
      # The test stock is back on the [SEED] lot.
      assert Decimal.equal?(on_hand(dx), Decimal.add(on_hand, 3))
    end

    test "a [TEST-TEMP] product checked and added on a [SEED] batch goes with its check, movement and added line",
         %{
           by: by
         } do
      seed = batch!("46")
      dx = Repo.get_by!(IngredientLot, lot_number: "[SEED] DX-1")
      seed_product = Repo.get!(Product, dx.product_id)
      seed_ing = Repo.get!(Ingredient, seed_product.ingredient_id)

      ing =
        Repo.insert!(%Ingredient{
          name: "[TEST-TEMP] D69 sugar",
          category_id: seed_ing.category_id
        })

      product =
        Repo.insert!(%{
          seed_product
          | id: nil,
            ingredient_id: ing.id,
            name: nil,
            offers: [],
            feature_values: []
        })

      lot =
        RockcutApi.Ingredients.UseOrder.insert_lot!(%IngredientLot{
          ingredient_id: ing.id,
          product_id: product.id,
          pack_name: "bag",
          pack_size: Decimal.new(50),
          lot_number: "[TEST-TEMP] D69 DX",
          received_date: Tasks.today(),
          status: "available"
        })

      Repo.insert!(%Movement{
        lot_id: lot.id,
        location_id:
          hd(Repo.all(from(m in Movement, where: m.lot_id == ^dx.id, select: m.location_id))),
        kind: "opening",
        quantity: Decimal.new(50),
        occurred_on: Tasks.today(),
        entered_by_id: by.id
      })

      {:ok, %{key: key}} =
        Added.add(
          seed,
          %{"day" => 1, "section" => "sugar", "product_id" => product.id, "amount_text" => "2"},
          by
        )

      {:ok, _} = Checks.check(seed, %{"lines" => [%{"key" => key}]}, by)
      check = Repo.one!(from(c in Check, where: c.product_id == ^product.id))
      added = Repo.one!(from(l in AddedLine, where: l.product_id == ^product.id))
      before = count(from(c in Check, where: c.batch_id == ^seed.id))

      :ok = Synthetic.cleanup_temp()

      refute Repo.get(Product, product.id)
      refute Repo.get(Check, check.id)
      refute Repo.get(AddedLine, added.id)
      assert count(from(m in Movement, where: m.fermentation_check_id == ^check.id)) == 0
      assert Repo.get(Batch, seed.id)
      assert count(from(c in Check, where: c.batch_id == ^seed.id)) == before - 1
    end
  end

  defp yeast_product do
    Repo.one!(
      from(p in Product,
        join: i in assoc(p, :ingredient),
        where: i.name == "[SEED] Sample Ale Yeast",
        order_by: [desc: p.id],
        limit: 1
      )
    )
  end

  defp on_hand(lot),
    do: Repo.one(from(m in Movement, where: m.lot_id == ^lot.id, select: sum(m.quantity)))
end
