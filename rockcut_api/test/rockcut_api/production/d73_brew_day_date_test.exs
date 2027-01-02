defmodule RockcutApi.Production.D73BrewDayDateTest do
  @moduledoc """
  D73 Stop 7g (gap 20, spec §2 decision 3): the day Brew day is checked off on
  from the turn screen and the batch page, `brewed_on` in `check_off/2` (after
  Finish), `brew_day_step/2` (the turn) and `unchecked_brew_days/1` (the batch
  page): its day's first turn's brew date, nil with none. And what follows
  from a Brew day checked off on it: no question, nothing moves, day 0.

  Made-up `[TEST]` recipes only.
  """
  use RockcutApiWeb.ConnCase, async: false

  import RockcutApi.PersonaFixtures, except: [reload: 1]
  import RockcutApi.ProductionFixtures

  alias RockcutApi.{IngredientFixtures, RecipeFixtures, Recipes, Repo, Tasks}
  alias RockcutApi.Brewing.{Batch, BrewTurn}
  alias RockcutApi.Fermentation.Links
  alias RockcutApi.Production.{BrewDay, Step, Steps}
  alias RockcutApi.Tasks.Task

  setup do
    p = personas(~w(owner brewer1))
    c = IngredientFixtures.grain_catalog!()
    brand = brand!("[TEST] Night brand")
    draft = brand |> RecipeFixtures.recipe!(%{name: "[TEST] Night"}) |> RecipeFixtures.version!()

    RecipeFixtures.line!(draft, %{
      section: "grist",
      product_id: c.product.id,
      amount: 100,
      amount_text: "100",
      unit: "lb",
      use: "mash"
    })

    {:ok, v} = Recipes.publish(draft.id, "minor", p["owner"])
    %{user: p["brewer1"], brand: brand, v: v, template: ale_template!()}
  end

  defp plan(ctx, brew_on, extra \\ %{}) do
    plan!(
      ctx.brand,
      ctx.template,
      brew_on,
      Map.merge(
        %{"recipe_version_id" => ctx.v.id, "turns" => "1", "volume_bbl" => "14"},
        extra
      )
    )
  end

  defp ago(days), do: Date.add(Tasks.today(), -days)

  # Starts and finishes turn `n`, brewed on `on`: Finish's `check_off`.
  defp brewed!(ctx, batch, n, on) do
    {:ok, _} = BrewDay.start_turn(reload(batch), n, %{brew_date: Date.to_iso8601(on)}, ctx.user)
    {:ok, %{check_off: offered}} = BrewDay.finish_turn(reload(batch), n, %{}, ctx.user)
    offered
  end

  defp turn(batch, n), do: Repo.get_by!(BrewTurn, batch_id: batch.id, turn_number: n)
  defp on_turn(batch, n), do: BrewDay.brew_day_step(reload(batch), turn(batch, n))
  defp on_page(batch), do: BrewDay.unchecked_brew_days(reload(batch))

  describe "brewed_on" do
    test "one turn: its brew date, in all three and in what the screens get", ctx do
      batch = plan(ctx, ago(1))
      on = ago(1)
      assert %{step_id: id, brewed_on: ^on} = brewed!(ctx, batch, 1, on)
      assert %{id: ^id, brewed_on: ^on} = on_turn(batch, 1)
      assert [%{step_id: ^id, brewed_on: ^on}] = on_page(batch)

      iso = Date.to_iso8601(on)
      base = "/api/production/batches/#{batch.id}"

      turn =
        ctx.user |> call(:get, base <> "/turns/1") |> json_response(200) |> Map.fetch!("data")

      assert turn["brew_day_step"]["brewed_on"] == iso
      assert turn["check_off"]["brewed_on"] == iso
      page = ctx.user |> call(:get, base <> "/page") |> json_response(200) |> Map.fetch!("data")
      assert [%{"brewed_on" => ^iso}] = page["batch"]["brew_day_unchecked"]
    end

    test "two turns on different dates: the first turn's, whichever finishes last", ctx do
      batch = plan(ctx, ago(3), %{"turns" => "2"})
      # Turn 2 finished first: nothing to offer yet.
      assert brewed!(ctx, batch, 2, ago(1)) == nil
      on = ago(2)
      assert %{brewed_on: ^on} = brewed!(ctx, batch, 1, on)
      assert %{brewed_on: ^on} = BrewDay.check_off(reload(batch), turn(batch, 2))
      for n <- 1..2, do: assert(%{brewed_on: ^on} = on_turn(batch, n))
      assert [%{brewed_on: ^on}] = on_page(batch)
    end

    test "a two-day brew: each day's step has its own day's first turn's", ctx do
      batch =
        plan(ctx, ago(4), %{"turns" => "3", "brew_two_days" => "true"})

      [d1, d2] = Enum.map(BrewDay.brew_steps(batch.id), & &1.id)
      assert Enum.map(1..3, &BrewDay.turn_day(reload(batch), &1)) == [1, 1, 2]
      assert brewed!(ctx, batch, 1, ago(4)) == nil
      one = ago(4)
      assert %{step_id: ^d1, brewed_on: ^one} = brewed!(ctx, batch, 2, ago(3))
      two = ago(2)
      assert %{step_id: ^d2, brewed_on: ^two} = brewed!(ctx, batch, 3, ago(2))

      for {n, id, on} <- [{1, d1, one}, {2, d1, one}, {3, d2, two}],
          do: assert(%{id: ^id, brewed_on: ^on} = on_turn(batch, n))

      assert [%{step_id: ^d1, brewed_on: ^one}, %{step_id: ^d2, brewed_on: ^two}] = on_page(batch)
    end

    test "no brew date, or no turn: nil (the screen uses today)", ctx do
      batch = plan(ctx, ago(1))
      assert %{brewed_on: nil, day_finished: false} = on_turn(batch, 1)
      assert on_page(batch) == []

      brewed!(ctx, batch, 1, ago(1))
      t = turn(batch, 1)
      t |> Ecto.Changeset.change(brew_date: nil) |> Repo.update!()
      assert %{brewed_on: nil, day_finished: true} = on_turn(batch, 1)
      assert %{brewed_on: nil} = BrewDay.check_off(reload(batch), turn(batch, 1))
      assert [%{brewed_on: nil}] = on_page(batch)

      Repo.delete!(t)
      assert %{brewed_on: nil, day_finished: false} = BrewDay.brew_day_step(reload(batch), t)
      assert %{brewed_on: nil} = BrewDay.check_off(reload(batch), t)
      assert on_page(batch) == []
    end
  end

  describe "checked off on it, a day later" do
    test "no question, nothing moves, and the fermentation's day 0 is the brew date", ctx do
      batch = plan(ctx, ago(1))
      before = layout(batch)
      %{step_id: id, brewed_on: on} = brewed!(ctx, batch, 1, ago(1))
      attrs = %{"done_on" => Date.to_iso8601(on)}

      assert {:ok, {:preview, %{move: nil}}} =
               Steps.complete(id, Map.put(attrs, "preview", true), ctx.user, preview: true)

      ctx.user
      |> call(:post, "/api/production/steps/#{id}/complete", attrs)
      |> json_response(200)

      step = Repo.get!(Step, id)
      assert step.done_on == ago(1) and step.due_on == ago(1)
      # Who, and when it was pressed: as always.
      assert step.done_by_id == ctx.user.id
      assert DateTime.diff(DateTime.utc_now(), step.completed_at) in 0..60
      assert layout(batch) == before
      assert Repo.get!(Batch, batch.id).status == "fermenting"
      assert Links.first_brew_on(reload(batch)) == ago(1)
      # The Brewery board's card is done that day too.
      assert Repo.get_by!(Task, production_step_id: id).completed_on == ago(1)
    end

    test "brewed a day after the plan: 1 day late, whenever it's pressed", ctx do
      batch = plan(ctx, ago(3))
      %{step_id: id, brewed_on: on} = brewed!(ctx, batch, 1, ago(2))
      attrs = %{"done_on" => Date.to_iso8601(on), "preview" => true}

      assert {:ok, {:preview, %{move: %{days: 1}}}} =
               Steps.complete(id, attrs, ctx.user, preview: true)
    end
  end
end
