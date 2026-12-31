defmodule RockcutApi.Fermentation.D69ListValuesTest do
  @moduledoc """
  D69 lead decisions 6_1 #1 (Matt, 2026-12-25): the Batches list's and the
  Brewery Dashboard's OG, FG, ABV and Ferm Start from the ledger and Set FG
  (`Fermentation.ListValues` through `GET /api/batches`); a batch typed
  before D69 falls back to its typed values; the query count doesn't grow
  with the batches. Made-up `[TEST]` data.
  """
  use RockcutApiWeb.ConnCase, async: false

  import RockcutApi.PersonaFixtures, except: [reload: 1]
  import RockcutApi.ProductionFixtures
  import Ecto.Query

  alias RockcutApi.{IngredientFixtures, RecipeFixtures, Recipes, Repo, Tasks}
  alias RockcutApi.Brewing.Batch
  alias RockcutApi.Fermentation.{Fg, ListValues, Og, Screen}
  alias RockcutApi.Production.{BrewDay, Step, Steps}
  alias RockcutApi.Recipes.Calc

  setup do
    p = personas(~w(owner brewer1))
    c = IngredientFixtures.grain_catalog!()
    IngredientFixtures.stocked_lot!(c.product, ~D[2026-01-05], "2000", "G-1")
    brand = brand!("[TEST] D69 list brand")
    recipe = RecipeFixtures.recipe!(brand, %{name: "[TEST] D69 list A"})
    draft = RecipeFixtures.version!(recipe)

    RecipeFixtures.line!(draft, %{
      section: "grist",
      product_id: c.product.id,
      amount: 300,
      unit: "lb",
      use: "mash"
    })

    {:ok, v} = Recipes.publish(draft.id, "minor", p["owner"])
    %{p: p, user: p["brewer1"], brand: brand, v: v}
  end

  defp plan(ctx, turns, on \\ Tasks.today()) do
    plan!(ctx.brand, ale_template!("Ale #{System.unique_integer([:positive])}"), on, %{
      "recipe_version_id" => ctx.v.id,
      "turns" => to_string(turns),
      "volume_bbl" => to_string(7 * turns)
    })
  end

  # Brewed today: turn n's knockout `ogs[n]` (SG) and `vols[n]` bbl (nil: not typed); Brew day checked off.
  defp brewed!(ctx, ogs, vols) do
    batch = plan(ctx, length(ogs))

    for {{og, vol}, n} <- Enum.with_index(Enum.zip(ogs, vols), 1) do
      {:ok, _} = BrewDay.start_turn(reload(batch), n, %{}, ctx.user)

      {:ok, _} =
        BrewDay.set_reading(
          reload(batch),
          n,
          %{"key" => "og", "value" => og, "unit" => "sg"},
          ctx.user
        )

      if vol,
        do:
          {:ok, _} =
            BrewDay.set_reading(
              reload(batch),
              n,
              %{"key" => "knockout_volume", "value" => vol},
              ctx.user
            )

      {:ok, _} = BrewDay.finish_turn(reload(batch), n, %{}, ctx.user)
    end

    {:ok, _} = Steps.complete(hd(BrewDay.brew_steps(batch.id)).id, %{}, ctx.user)
    reload(batch)
  end

  defp listed(_conn, user, id) do
    user
    |> call(:get, "/api/batches")
    |> json_response(200)
    |> Map.fetch!("data")
    |> Enum.find(&(&1["id"] == id))
    |> Map.fetch!("list_values")
  end

  test "OG is the ledger's blend (the batch page's), FG / ABV Set FG's, Ferm Start the first knockout's day",
       ctx do
    b = brewed!(ctx, ["1.062", "1.059"], ["7", "7"])
    v = listed(build_conn(), ctx.user, b.id)

    assert v["og_plato"] == Float.round(Og.ledger(b).og, 1)
    assert v["og_sg"] == Float.round(Calc.sg(Og.ledger(b).og), 3)
    assert v["fg_plato"] == nil and v["abv"] == nil
    assert v["ferm_start"] == Date.to_iso8601(Tasks.today())

    {:ok, _} = Fg.set(b, %{"gravity" => "3.0", "gravity_unit" => "plato"}, ctx.user)
    set = Repo.get!(Batch, b.id)
    v = listed(build_conn(), ctx.user, b.id)
    assert v["fg_plato"] == 3.0
    assert v["fg_sg"] == Float.round(Calc.sg(3.0), 3)
    assert v["abv"] == Float.round(Decimal.to_float(set.fg_abv), 1)
  end

  test "QA fix 3 gap 25: no knockout start typed: Ferm Start is the screen's day 0 (the brew date), not today",
       ctx do
    # Brewed with its knockout OG typed today, no Knockout start or end, and
    # Brew day dated 10 days back (QA's backdated brew date).
    b = brewed!(ctx, ["1.060"], ["7"])
    brew_on = Date.add(Tasks.today(), -10)
    [step] = BrewDay.brew_steps(b.id)

    Repo.update_all(from(s in Step, where: s.id == ^step.id),
      set: [due_on: brew_on, done_on: brew_on]
    )

    screen = Screen.build(Repo.get!(Batch, b.id))
    assert screen.day == 10
    day0 = Date.add(screen.today, -screen.day)

    assert listed(build_conn(), ctx.user, b.id)["ferm_start"] == Date.to_iso8601(day0)
    assert ListValues.for_batches([Repo.get!(Batch, b.id)])[b.id].ferm_start == day0

    # A split part shows its parent's day 0, as its screen does.
    part =
      Repo.insert!(%Batch{
        brand_id: b.brand_id,
        status: "fermenting",
        split_parent_id: b.id,
        volume_bbl: Decimal.new("3.5")
      })

    assert ListValues.for_batches([part])[part.id].ferm_start == day0
    assert Screen.build(part).day == 10
  end

  test "QA fix 3 gap 25: a planned batch that hasn't started brewing has no Ferm Start", ctx do
    b = plan(ctx, 1, Date.add(Tasks.today(), 3))
    assert ListValues.for_batches([reload(b)])[b.id].ferm_start == nil
  end

  test "untyped volumes: the planned volume ÷ turns; a part shows its parent's OG", ctx do
    b = brewed!(ctx, ["1.062", "1.058"], [nil, nil])
    v = ListValues.for_batches([b])[b.id]
    # Equal turns: the plain mean of the extract blend, as with 7 + 7 typed.
    typed =
      Og.compute(%{
        turns: [
          %{turn: 1, plato: Calc.plato(1.062), volume: 7.0},
          %{turn: 2, plato: Calc.plato(1.058), volume: 7.0}
        ],
        additions: []
      })

    assert v.og_plato == Float.round(typed.og, 1)

    part =
      Repo.insert!(%Batch{
        brand_id: b.brand_id,
        status: "fermenting",
        split_parent_id: b.id,
        volume_bbl: Decimal.new("7")
      })

    assert ListValues.for_batches([part])[part.id].og_plato == v.og_plato
  end

  test "a brewed turn with no knockout gravity: no OG from the ledger, so the typed one shows",
       ctx do
    b = plan(ctx, 1)
    {:ok, _} = BrewDay.start_turn(reload(b), 1, %{}, ctx.user)
    {:ok, _} = BrewDay.finish_turn(reload(b), 1, %{}, ctx.user)
    assert ListValues.for_batches([reload(b)])[b.id].og_plato == nil
  end

  test "before D69: the typed actual_og, actual_fg, actual_abv and ferm_start_date", ctx do
    old =
      Repo.insert!(%Batch{
        brand_id: ctx.brand.id,
        status: "completed",
        actual_og: Decimal.new("1.060"),
        actual_fg: Decimal.new("1.012"),
        actual_abv: Decimal.new("6.3"),
        ferm_start_date: ~D[2026-03-02]
      })

    v = listed(build_conn(), ctx.user, old.id)
    assert v["og_sg"] == 1.06
    assert v["og_plato"] == Float.round(Calc.plato(1.060), 1)
    assert v["fg_sg"] == 1.012
    assert v["abv"] == 6.3
    assert v["ferm_start"] == "2026-03-02"
  end

  test "the list's query count doesn't grow with the batches (2 vs 8)", ctx do
    for _ <- 1..2, do: brewed!(ctx, ["1.060", "1.058"], ["7", nil])
    few = count_queries(fn -> listed_all(ctx) end)
    for _ <- 1..6, do: brewed!(ctx, ["1.060", "1.058"], ["7", nil])
    many = count_queries(fn -> listed_all(ctx) end)

    assert many == few,
           "GET /api/batches ran #{few} queries for 2 brewed batches, #{many} for 8"

    # ListValues itself: four queries (turns with their readings, the roots' first brew days;
    # D73: the parents of splits, the tolerance), whatever the page.
    batches = Batch |> Repo.all() |> Repo.preload(:brand)
    assert count_queries(fn -> ListValues.for_batches(batches) end) == 4
  end

  defp listed_all(ctx) do
    ctx.user |> call(:get, "/api/batches") |> json_response(200)
  end

  defp count_queries(fun) do
    me = self()
    ref = make_ref()
    id = "list-queries-#{inspect(ref)}"

    :telemetry.attach(
      id,
      [:rockcut_api, :repo, :query],
      fn _, _, _, _ -> send(me, {ref, :q}) end,
      nil
    )

    try do
      fun.()
    after
      :telemetry.detach(id)
    end

    count(ref, 0)
  end

  defp count(ref, n) do
    receive do
      {^ref, :q} -> count(ref, n + 1)
    after
      0 -> n
    end
  end
end
