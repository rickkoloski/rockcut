defmodule RockcutApi.Production.D66BrewQueueTest do
  @moduledoc """
  D66 spec §5.1, "Added at the gate" (Matt, 2026-12-16): the Brew buttons'
  next turn, the brew day's window (the day before and after), the
  Dashboard's Brew card (`Production.BrewQueue`) and who reads them.
  """
  use RockcutApiWeb.ConnCase, async: false

  import Ecto.Query
  import RockcutApi.PersonaFixtures
  import RockcutApi.ProductionFixtures

  alias RockcutApi.{AccountsFixtures, Authz, IngredientFixtures, RecipeFixtures, Recipes, Repo}
  alias RockcutApi.Brewing.{Batch, BrewTurn}
  alias RockcutApi.Production.{Batches, BrewQueue, Step}

  describe "pure rules" do
    test "next_of: the lowest turn not finished; nil when all are; a recipe-less batch has one" do
      two = %Batch{turns: 2}
      assert BrewQueue.next_of(two, []) == %{number: 1, status: "not_started"}
      assert BrewQueue.next_of(two, [{1, "in_progress"}]) == %{number: 1, status: "in_progress"}

      assert BrewQueue.next_of(two, [{1, "finished"}, {2, "not_started"}]) == %{
               number: 2,
               status: "not_started"
             }

      assert BrewQueue.next_of(two, [{1, "finished"}, {2, "finished"}]) == nil
      assert BrewQueue.next_of(%Batch{turns: nil}, []) == %{number: 1, status: "not_started"}
      assert BrewQueue.next_of(%Batch{turns: nil}, [{1, "finished"}]) == nil
    end

    test "in_window?: the brew day and one day either side" do
      d = ~D[2026-12-16]
      assert BrewQueue.in_window?([d], d)
      assert BrewQueue.in_window?([d], Date.add(d, -1))
      assert BrewQueue.in_window?([d], Date.add(d, 1))
      refute BrewQueue.in_window?([d], Date.add(d, 2))
      refute BrewQueue.in_window?([d], Date.add(d, -2))
      # A two-day brew: from the day before day 1 to the day after day 2.
      assert BrewQueue.in_window?([d, Date.add(d, 1)], Date.add(d, 2))
      refute BrewQueue.in_window?([], d)
    end
  end

  setup do
    p = personas()
    c = IngredientFixtures.grain_catalog!()
    brand = brand!("[TEST] Brew queue")
    recipe = RecipeFixtures.recipe!(brand)
    v = RecipeFixtures.version!(recipe)

    RecipeFixtures.line!(v, %{
      section: "grist",
      product_id: c.product.id,
      amount: 55,
      unit: "lb",
      use: "mash"
    })

    {:ok, v} = Recipes.publish(v.id, "minor", p["owner"])
    today = RockcutApi.Tasks.today()
    tpl = ale_template!()

    plan = fn day, extra ->
      plan!(
        brand,
        tpl,
        Date.add(today, day),
        Map.merge(%{"recipe_version_id" => v.id, "turns" => "2", "volume_bbl" => "14"}, extra)
      )
    end

    %{p: p, today: today, plan: plan, brand: brand, tpl: tpl}
  end

  defp ids(rows), do: Enum.map(rows, & &1.batch_id)

  describe "list/1 (the Dashboard's Brew card)" do
    test "today's window and the rest, by brew day; turns left only", ctx do
      now = ctx.plan.(0, %{})
      yesterday = ctx.plan.(-1, %{})
      later = ctx.plan.(5, %{})
      sooner = ctx.plan.(3, %{})
      too_old = ctx.plan.(-2, %{})

      q = BrewQueue.list(ctx.today)
      assert Enum.sort(ids(q.today)) == Enum.sort([now.id, yesterday.id])
      others = ids(q.others)

      assert Enum.filter(others, &(&1 in [too_old.id, sooner.id, later.id])) == [
               too_old.id,
               sooner.id,
               later.id
             ]

      row = Enum.find(q.today, &(&1.batch_id == now.id))
      assert row.next_turn == 1 and row.next_status == "not_started" and row.turns == 2
      assert row.brew_date == ctx.today
      assert row.label == Batches.number_label(Repo.get!(Batch, now.id), Batches.p_numbers())

      # Turn 1 finished: the next is turn 2; both finished: gone.
      Repo.update_all(from(t in BrewTurn, where: t.batch_id == ^now.id and t.turn_number == 1),
        set: [status: "finished"]
      )

      assert Enum.find(BrewQueue.list(ctx.today).today, &(&1.batch_id == now.id)).next_turn == 2

      Repo.update_all(from(t in BrewTurn, where: t.batch_id == ^now.id),
        set: [status: "finished"]
      )

      refute now.id in ids(BrewQueue.list(ctx.today).today)
    end

    test "never a pencilled batch, a No brew record batch or one whose brew day is done", ctx do
      pencilled = ctx.plan.(0, %{})
      {:ok, _} = Batches.pencil(Repo.get!(Batch, pencilled.id))
      no_record = ctx.plan.(0, %{})

      Repo.update_all(from(s in Step, where: s.batch_id == ^no_record.id),
        set: [no_brew_record: true]
      )

      done = ctx.plan.(0, %{})

      Repo.update_all(
        from(s in Step,
          where: s.batch_id == ^done.id,
          where:
            s.step_type_id in subquery(
              from(t in RockcutApi.Production.StepType, where: t.behavior == "brew", select: t.id)
            )
        ),
        set: [done_on: ctx.today]
      )

      kept = ctx.plan.(0, %{})
      q = BrewQueue.list(ctx.today)
      all = ids(q.today) ++ ids(q.others)
      assert kept.id in all
      refute pencilled.id in all
      refute no_record.id in all
      refute done.id in all
    end

    test "a batch with no recipe: turn 1", ctx do
      b = plan!(brand!("[TEST] Brew queue no recipe"), ctx.tpl, ctx.today)
      row = Enum.find(BrewQueue.list(ctx.today).today, &(&1.batch_id == b.id))
      assert row.next_turn == 1 and row.turns == 1
    end

    test "the query count doesn't grow with the batches (2 vs 6)", ctx do
      for d <- [0, 2], do: ctx.plan.(d, %{})
      two = count_queries(fn -> BrewQueue.list(ctx.today) end)
      for d <- [0, 1, 3, 4], do: ctx.plan.(d, %{})
      six = count_queries(fn -> BrewQueue.list(ctx.today) end)
      assert two == six
      assert six <= 6
    end
  end

  describe "routes and who" do
    @members ~w(owner owner2 breweryMgr brewer1 floater splitRole)
    @others ~w(barMgr dualMgr bartender1 office1 sales1 noDept)

    for {who, code} <- Enum.map(@members, &{&1, 200}) ++ Enum.map(@others, &{&1, 403}) do
      test "#{who}: the Brew card, a batch's next turn and the Batches list → #{code}", ctx do
        b = ctx.plan.(0, %{})
        user = ctx.p[unquote(who)]
        assert status(user, :get, "/api/production/brew_queue") == unquote(code)
        assert status(user, :get, "/api/production/batches/#{b.id}/next_turn") == unquote(code)
        assert status(user, :get, "/api/batches") == unquote(code)
        assert Authz.can?(user, :read, :batches) == (unquote(code) == 200)
      end
    end

    test "the answers: today's batch with its next turn; null once every turn is finished", ctx do
      b = ctx.plan.(0, %{})
      conn = call(ctx.p["brewer1"], :get, "/api/production/batches/#{b.id}/next_turn")
      assert json_response(conn, 200)["data"] == %{"number" => 1, "status" => "not_started"}

      q = json_response(call(ctx.p["brewer1"], :get, "/api/production/brew_queue"), 200)["data"]
      assert Enum.any?(q["today"], &(&1["batch_id"] == b.id and &1["next_turn"] == 1))

      Repo.update_all(from(t in BrewTurn, where: t.batch_id == ^b.id), set: [status: "finished"])

      assert json_response(
               call(ctx.p["brewer1"], :get, "/api/production/batches/#{b.id}/next_turn"),
               200
             )["data"] == nil

      assert status(ctx.p["brewer1"], :get, "/api/production/batches/999999999/next_turn") == 404
    end

    test "the brewhouse device reads all three; a Taproom tablet doesn't", ctx do
      b = ctx.plan.(0, %{})
      brewhouse = AccountsFixtures.device_fixture(%{home: "brewery", name: "Brewhouse"})
      token = AccountsFixtures.device_token_fixture(brewhouse, "Brewhouse Tab")
      {taproom, tap_token} = taproom_device()

      for path <- [
            "/api/production/brew_queue",
            "/api/production/batches/#{b.id}/next_turn",
            "/api/batches"
          ] do
        assert call_device(token, :get, path).status == 200, path
        assert call_device(tap_token, :get, path).status == 403, path
      end

      assert Authz.can?(brewhouse, :read, :batches)
      refute Authz.can?(taproom, :read, :batches)
      # The list's writes stay people-only.
      assert call_device(token, :post, "/api/batches", %{}).status == 403
    end
  end

  defp count_queries(fun) do
    me = self()
    ref = make_ref()
    id = "d66-brew-queue-#{inspect(ref)}"

    :telemetry.attach(
      id,
      [:rockcut_api, :repo, :query],
      fn _, _, _, _ -> send(me, {ref, :q}) end,
      nil
    )

    try do
      fun.()
      count(ref, 0)
    after
      :telemetry.detach(id)
    end
  end

  defp count(ref, n) do
    receive do
      {^ref, :q} -> count(ref, n + 1)
    after
      0 -> n
    end
  end
end
