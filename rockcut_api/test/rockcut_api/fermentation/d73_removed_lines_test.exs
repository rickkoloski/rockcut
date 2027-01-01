defmodule RockcutApi.Fermentation.D73RemovedLinesTest do
  @moduledoc """
  D73 Stop 5 (spec §6, L9): Remove from this batch on a split's part and on an
  unsplit batch, and its Undo: what the lines, planned need, the Gantt's step,
  the flags, To order, the batch page, and the Log say of each; the step it
  checks off and opens again; statuses; a turn's own values; the schedule's
  Undo; and query counts. Made-up `[TEST]` recipes and stock.
  """
  use RockcutApiWeb.ConnCase, async: false

  import RockcutApi.PersonaFixtures, except: [reload: 1]
  import RockcutApi.ProductionFixtures
  import Ecto.Query, only: [from: 2]

  alias RockcutApi.{
    AccountsFixtures,
    IngredientFixtures,
    Planning,
    RecipeFixtures,
    Recipes,
    Repo,
    StaffCodes,
    Tasks
  }

  alias RockcutApi.Brewing.Batch

  alias RockcutApi.Fermentation.{
    Added,
    BatchSection,
    Checks,
    Lines,
    Links,
    Og,
    RemovedLine,
    Screen,
    Warnings
  }

  alias RockcutApi.Ingredients.Reorder

  alias RockcutApi.Production.{
    BatchCopy,
    BatchEvent,
    BatchPage,
    BatchRecipeLine,
    BrewDay,
    Splits,
    Step,
    Steps,
    TurnSentences,
    Undo
  }

  @form "T90 Pellet"

  setup do
    p = personas(~w(owner breweryMgr brewer1 brewer2 bartender1))
    c = IngredientFixtures.grain_catalog!()
    h = IngredientFixtures.hop_catalog!(c)
    d = IngredientFixtures.d65_catalog!()
    IngredientFixtures.stocked_lot!(c.product, ~D[2026-01-05], "5000", "G-1")
    # 1 lb in stock: the dry hops run short.
    lot = IngredientFixtures.hop_lot!(h.hop_product, ~D[2026-01-05], "1", "12.0", "CT-24-01")
    dextrose = IngredientFixtures.none_product!(d.dextrose, "Powder", "lb")
    IngredientFixtures.stocked_lot!(dextrose, ~D[2026-01-05], "50", "DX-1")

    brand = brand!("[TEST] D73 removals")
    draft = RecipeFixtures.version!(RecipeFixtures.recipe!(brand, %{name: "[TEST] D73 removals"}))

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
      form: @form,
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

    {:ok, v} = Recipes.publish(draft.id, "minor", p["owner"])

    %{
      p: p,
      user: p["brewer1"],
      brand: brand,
      v: v,
      h: h,
      lot: lot,
      dextrose: dextrose,
      whirlfloc: d.whirlfloc,
      citra: "dry_hop:7:hop-#{h.citra.id}-#{@form}",
      sugar: "other:7:p-#{dextrose.id}",
      hop_item: {:hop, h.citra.id, @form},
      sugar_item: {:product, dextrose.id}
    }
  end

  ## Helpers

  # Two turns (4 lb of Citra and 10 lb of dextrose on day 7, both on FDH), brewed.
  defp brewed!(ctx) do
    batch =
      plan!(
        ctx.brand,
        ale_template!("Ale #{System.unique_integer([:positive])}"),
        Tasks.today(),
        %{
          "recipe_version_id" => ctx.v.id,
          "turns" => "2",
          "volume_bbl" => "14"
        }
      )

    for n <- 1..2 do
      {:ok, _} = BrewDay.start_turn(reload(batch), n, %{}, ctx.user)
      {:ok, _} = BrewDay.finish_turn(reload(batch), n, %{}, ctx.user)
    end

    {:ok, _} = Steps.complete(hd(BrewDay.brew_steps(batch.id)).id, %{}, ctx.user)
    reload(batch)
  end

  defp split!(batch, ctx) do
    fv = tank!("[TEST] FV #{System.unique_integer([:positive])}")

    {:ok, {%{part_ids: ids}, token}} =
      Undo.track(ctx.user, %{batches: [batch.id]}, fn ->
        Splits.split(
          reload(batch),
          %{
            "due_on" => Date.to_iso8601(Date.add(Tasks.today(), 1)),
            "parts" => [
              %{"stays" => true, "volume_bbl" => "3.5"},
              %{"tank_id" => fv.id, "volume_bbl" => "10.5"}
            ]
          },
          ctx.user
        )
      end)

    {Enum.map(ids, &Repo.get!(Batch, &1)), token}
  end

  # Split, and its Split step done: the parts are fermenting.
  defp parts!(ctx) do
    batch = brewed!(ctx)
    {parts, _} = split!(batch, ctx)
    split = Enum.find(steps_of(batch), &(&1.step_type.behavior == "split"))
    {:ok, _} = Steps.complete(split.id, %{"answer" => "move_only"}, ctx.user)
    [one, two] = Enum.map(parts, &reload/1)
    assert one.status == "fermenting"
    %{parent: reload(batch), one: one, two: two}
  end

  defp keys(batch), do: batch |> reload() |> Checks.lines() |> Enum.map(& &1.key) |> Enum.sort()
  defp amounts(batch), do: Map.new(Checks.lines(reload(batch)), &{&1.key, num(&1.amount)})
  defp num(nil), do: nil
  defp num(%Decimal{} = d), do: Decimal.to_float(d)

  defp need_entries(batch),
    do: [today: Tasks.today()] |> Planning.need() |> Planning.for_batch(batch.id)

  # The batch's counted dry hop and fermenter need, `%{key => amount}`, as its lines are keyed.
  defp need(batch) do
    for e <- need_entries(batch), e.kind == :later, e.counted, reduce: %{} do
      acc ->
        key = Lines.key(e.ferm_kind, e.recipe_day, e.item)
        Map.update(acc, key, num(e.amount), &(&1 + num(e.amount)))
    end
  end

  # What's open on the screen is what need counts.
  defp agree!(batch) do
    batch = reload(batch)
    open = for l <- Checks.lines(batch), is_nil(l.check), into: %{}, do: {l.key, num(l.amount)}
    assert open == need(batch)
    open
  end

  defp remove!(batch, key, user) do
    {:ok, r} = Checks.remove(reload(batch), key, user)
    r
  end

  defp put_back!(batch, key, user) do
    {:ok, r} = Checks.put_back(reload(batch), key, user)
    r
  end

  defp check!(batch, keys, user) do
    lines = Enum.map(keys, &%{"key" => &1})
    {:ok, r} = Checks.check(reload(batch), %{"lines" => lines}, user)
    r
  end

  defp encoded(key), do: URI.encode(key, &URI.char_unreserved?/1)
  defp refused({:error, {:invalid, %{base: [sentence]}}}), do: sentence
  defp fdh(batch), do: named(batch, "FDH")
  defp rows(batch), do: Repo.all(from(r in RemovedLine, where: r.batch_id == ^batch.id))

  defp said(batch) do
    Repo.all(from(e in BatchEvent, where: e.batch_id == ^batch.id, order_by: e.id))
    |> Enum.filter(&(&1.kind in ["ferm_removed", "ferm_put_back"]))
    |> Enum.map(&TurnSentences.text/1)
  end

  defp skipped(batch),
    do:
      Repo.all(
        from(l in BatchRecipeLine, where: l.batch_id == ^batch.id and l.skipped, select: l.id)
      )

  defp cards(batch) do
    today = Tasks.today()

    %{key: "brewery"}
    |> Warnings.for_board(today, Date.add(today, 30), today)
    |> Enum.filter(&(&1.batch_id == batch.id))
  end

  defp count_queries(fun) do
    me = self()
    id = "d73-removed-#{System.unique_integer([:positive])}"

    :telemetry.attach(id, [:rockcut_api, :repo, :query], fn _, _, _, _ -> send(me, id) end, nil)

    try do
      fun.()
    after
      :telemetry.detach(id)
    end

    drain(id, 0)
  end

  defp drain(id, n) do
    receive do
      ^id -> drain(id, n + 1)
    after
      0 -> n
    end
  end

  describe "on a part" do
    test "the line comes off that part only, in its lines and its need; Undo brings both back",
         ctx do
      %{parent: parent, one: one, two: two} = parts!(ctx)
      recipe = Repo.all(from(l in RockcutApi.Recipes.Line, where: l.version_id == ^ctx.v.id))
      copies = Repo.all(from(l in BatchRecipeLine, where: l.batch_id == ^parent.id))

      assert agree!(one) == %{ctx.citra => 1.0, ctx.sugar => 2.5}
      assert agree!(two) == %{ctx.citra => 3.0, ctx.sugar => 7.5}

      assert %{removed: key, stepped: [], held: []} = remove!(one, ctx.citra, ctx.user)
      assert key == ctx.citra

      assert agree!(one) == %{ctx.sugar => 2.5}
      assert agree!(two) == %{ctx.citra => 3.0, ctx.sugar => 7.5}
      assert agree!(parent) == %{}
      # No entry at all, as a skipped line has none.
      refute Enum.any?(need_entries(one), &(&1.item == ctx.hop_item and not &1.on_parent))

      assert Repo.all(from(l in RockcutApi.Recipes.Line, where: l.version_id == ^ctx.v.id)) ==
               recipe

      assert Repo.all(from(l in BatchRecipeLine, where: l.batch_id == ^parent.id)) == copies
      assert [%{copy_line_ids: [], production_step_id: nil}] = rows(one)
      assert rows(parent) ++ rows(two) == []

      [gone] = Lines.removed(reload(one))
      assert {gone.key, num(gone.amount), gone.recipe_day} == {ctx.citra, 1.0, 7}
      assert gone.step_id == fdh(one).id
      assert gone.removed.removed_by.id == ctx.user.id
      assert Lines.removed(reload(two)) == [] and Lines.removed(reload(parent)) == []

      assert %{reopened: nil, repeat: false} = put_back!(one, ctx.citra, ctx.p["brewer2"])
      assert agree!(one) == %{ctx.citra => 1.0, ctx.sugar => 2.5}
      assert rows(one) == [] and Lines.removed(reload(one)) == []

      assert said(one) == [
               "Removed Citra T90 Pellet 1 lb from this part (day 7)",
               "Put back Citra T90 Pellet 1 lb (day 7)"
             ]

      # A second Undo of the same line changes nothing and isn't an error.
      version = reload(one).lock_version
      assert %{repeat: true, reopened: nil} = put_back!(one, ctx.citra, ctx.user)
      assert length(said(one)) == 2
      assert reload(one).lock_version == version
    end

    test "the last open line: the step checks itself off and the row keeps it; Undo opens it",
         ctx do
      %{one: one, two: two} = parts!(ctx)
      step = fdh(one)
      check!(one, [ctx.sugar], ctx.user)
      assert %{stepped: [stepped], held: []} = remove!(one, ctx.citra, ctx.user)
      assert stepped == step.id
      assert Repo.get!(Step, step.id).done_on
      assert [%{production_step_id: kept}] = rows(one)
      assert kept == step.id
      refute fdh(two).done_on

      assert %{reopened: reopened} = put_back!(one, ctx.citra, ctx.user)
      assert reopened == step.id
      refute Repo.get!(Step, step.id).done_on
      # The checked line stays checked.
      assert Enum.find(Checks.lines(reload(one)), &(&1.key == ctx.sugar)).check
    end

    test "a step someone un-checked since is left alone; one the removal didn't check off too",
         ctx do
      %{one: one} = parts!(ctx)
      check!(one, [ctx.sugar], ctx.user)
      remove!(one, ctx.citra, ctx.user)
      {:ok, _} = Steps.uncomplete(fdh(one).id, ctx.user)
      assert %{reopened: nil} = put_back!(one, ctx.citra, ctx.user)
      refute fdh(one).done_on

      # Removed first; the sugar's check then checks the step off.
      {:ok, _} =
        Checks.uncheck(
          Enum.find(Checks.lines(reload(one)), & &1.check).check.id,
          %{},
          ctx.user
        )

      assert %{stepped: []} = remove!(one, ctx.citra, ctx.user)
      assert %{stepped: [_]} = check!(one, [ctx.sugar], ctx.user)
      assert [%{production_step_id: nil}] = rows(one)
      assert %{reopened: nil} = put_back!(one, ctx.citra, ctx.user)
      assert fdh(one).done_on
    end

    test "put back onto a step another line checked off: open on a done step, it shows, counts, and can be checked",
         ctx do
      %{one: one} = parts!(ctx)
      remove!(one, ctx.citra, ctx.user)
      assert %{stepped: [step_id]} = check!(one, [ctx.sugar], ctx.user)
      put_back!(one, ctx.citra, ctx.user)
      assert Repo.get!(Step, step_id).done_on

      assert agree!(one) == %{ctx.citra => 1.0}
      shown = Enum.find(Screen.build(reload(one)).lines, &(&1.key == ctx.citra))
      assert %{check: nil, step_id: ^step_id} = shown
      refute shown.state == "done"

      assert %{stepped: [], held: []} = check!(one, [ctx.citra], ctx.user)
      assert Enum.all?(Checks.lines(reload(one)), & &1.check)
      assert agree!(one) == %{}
      assert Repo.get!(Step, step_id).done_on
    end

    test "the step rules refuse: the whole Undo is refused with their sentence", ctx do
      %{parent: parent, one: one} = parts!(ctx)
      remove!(one, ctx.citra, ctx.user)
      {:ok, _} = Steps.complete(named(one, "Package").id, %{"answer" => "move_only"}, ctx.user)
      Repo.update!(Ecto.Changeset.change(reload(one), status: "fermenting"))
      # No rule holds an addition step done, so the row names one that is held:
      # brew day, while a part's Package is done.
      brew = hd(BrewDay.brew_steps(parent.id))
      Repo.update!(Ecto.Changeset.change(hd(rows(one)), production_step_id: brew.id))

      assert {:error, {:exit_done, _}} = Checks.put_back(reload(one), ctx.citra, ctx.user)
      assert [_] = rows(one)
      assert length(said(one)) == 1

      path =
        "/api/production/batches/#{one.id}/fermentation/lines/#{encoded(ctx.citra)}"

      conn = call(ctx.user, :post, path <> "/put_back")
      assert conn.status in [409, 422] and conn.resp_body =~ "not done first"
    end

    test "a checked line is refused; Undo is allowed until it's packaged or dumped", ctx do
      %{one: one, two: two} = parts!(ctx)
      check!(one, [ctx.citra], ctx.user)

      assert refused(Checks.remove(reload(one), ctx.citra, ctx.user)) ==
               "Citra T90 Pellet is checked. Un-check it first."

      remove!(two, ctx.citra, ctx.user)

      for status <- ~w(completed dumped) do
        Repo.update!(Ecto.Changeset.change(reload(two), status: status))
        assert refused(Checks.put_back(reload(two), ctx.citra, ctx.user)) =~ "packaged"
        assert refused(Checks.remove(reload(two), ctx.sugar, ctx.user)) =~ "packaged"
        assert [_] = Lines.removed(reload(two))
      end

      Repo.update!(Ecto.Changeset.change(reload(two), status: "conditioning"))
      assert %{repeat: false} = put_back!(two, ctx.citra, ctx.user)
      assert refused(Checks.put_back(reload(two), "dry_hop:9:x", ctx.user)) =~ "isn't on this"
    end

    test "a line someone just removed can't be checked or removed: the sentence says who", ctx do
      %{one: one} = parts!(ctx)
      remove!(one, ctx.citra, ctx.user)
      sentence = "#{ctx.user.name} removed Citra T90 Pellet from this part."
      other = ctx.p["brewer2"]
      attrs = %{"lines" => [%{"key" => ctx.citra}]}
      assert refused(Checks.check(reload(one), attrs, other)) == sentence
      assert refused(Checks.remove(reload(one), ctx.citra, other)) == sentence
      assert length(rows(one)) == 1
    end

    test "an addition made later with the same item, day, and kind is its own line and counts",
         ctx do
      %{one: one} = parts!(ctx)
      remove!(one, ctx.citra, ctx.user)

      {:ok, %{key: key}} =
        Added.add(
          reload(one),
          %{
            "day" => 7,
            "section" => "hop_dry",
            "ingredient_id" => ctx.h.citra.id,
            "form" => @form,
            "amount_text" => "3"
          },
          ctx.user
        )

      assert key == ctx.citra
      assert agree!(one) == %{ctx.citra => 3.0, ctx.sugar => 2.5}
      [line] = for l <- Checks.lines(reload(one)), l.key == ctx.citra, do: l
      assert line.refs == [] and line.added
      assert [%{key: ^key}] = Lines.removed(reload(one))

      # Its own Remove takes the added part, with no row of its own; Undo of the first sums them.
      assert num(Enum.find(Lines.removed(reload(one)), &(&1.key == key)).amount) == 1.0
      put_back!(one, ctx.citra, ctx.user)
      assert agree!(one) == %{ctx.citra => 4.0, ctx.sugar => 2.5}
      remove!(one, ctx.citra, ctx.user)
      assert agree!(one) == %{ctx.citra => 1.0, ctx.sugar => 2.5}
      assert rows(one) == []
    end

    test "Undo of a line added again and checked since is refused", ctx do
      %{one: one} = parts!(ctx)
      remove!(one, ctx.sugar, ctx.user)

      {:ok, _} =
        Added.add(
          reload(one),
          %{
            "day" => 7,
            "section" => "sugar",
            "product_id" => ctx.dextrose.id,
            "amount_text" => "3"
          },
          ctx.user
        )

      check!(one, [ctx.sugar], ctx.user)
      assert refused(Checks.put_back(reload(one), ctx.sugar, ctx.user)) =~ "Un-check it first"
      assert [_] = rows(one)
    end

    test "a step that moves keeps its removal; the removed line moves with it", ctx do
      %{one: one} = parts!(ctx)
      remove!(one, ctx.citra, ctx.user)
      Repo.update!(Ecto.Changeset.change(fdh(one), due_on: Date.add(Tasks.today(), 9)))
      Links.sync!([one.id])
      assert agree!(one) == %{ctx.sugar => 2.5}
      screen = Screen.build(reload(one))
      assert [%{day: 9, recipe_day: 7}] = screen.removed_lines
      put_back!(one, ctx.citra, ctx.user)
      assert Enum.all?(Screen.build(reload(one)).lines, &(&1.day == 9))
    end

    test "before the Split is checked off: the parts' lines are theirs already", ctx do
      batch = brewed!(ctx)
      {[one, two], _} = split!(batch, ctx)
      remove!(one, ctx.citra, ctx.user)
      assert agree!(one) == %{ctx.sugar => 2.5}
      assert agree!(two) == %{ctx.citra => 3.0, ctx.sugar => 7.5}
      put_back!(one, ctx.citra, ctx.user)
      assert agree!(one) == %{ctx.citra => 1.0, ctx.sugar => 2.5}
    end
  end

  describe "every reader" do
    test "the Gantt step's lines and Check all, the move prompt, and stay_checked", ctx do
      %{one: one} = parts!(ctx)
      step = fdh(one)
      assert [_, _] = Checks.open_lines(step)
      assert [%{count: 2}] = Checks.lines_moving([step.id])
      remove!(one, ctx.citra, ctx.user)
      assert [%{key: key}] = Checks.open_lines(step)
      assert key == ctx.sugar
      assert [%{key: ^key}] = Checks.preview_lines(step)
      assert [%{count: 1}] = Checks.lines_moving([step.id])

      {:ok, _} = Steps.complete(step.id, %{"lines" => "all", "answer" => "move_only"}, ctx.user)
      assert [%{key: ^key, check: %{}}] = Checks.lines(reload(one))
      assert Checks.stay_checked([step.id]) =~ "checked line stays checked"
    end

    test "Short and Not ready to use on the board (the Gantt's flags), and To order", ctx do
      %{one: one, two: two} = parts!(ctx)
      # 1 lb in stock for 1 + 3 lb.
      short = fn b -> Enum.filter(cards(b), &(&1.kind == "ingredient_short")) end
      ready = fn b -> Enum.filter(cards(b), &(&1.kind == "not_ready_to_use")) end

      planned = fn ->
        need = Planning.need(today: Tasks.today())
        num(need.items[ctx.hop_item].total)
      end

      assert planned.() == 4.0
      assert short.(two) != []
      before = {length(short.(one)), length(ready.(one))}

      to_order = fn ->
        row = Enum.find(Reorder.list(), &(&1.product.id == ctx.h.hop_product.id))
        row && num(row.planned_need.total)
      end

      need_before = to_order.()
      remove!(two, ctx.citra, ctx.user)
      assert planned.() == 1.0
      assert Enum.filter(short.(two), &(&1.use == "dry_hop")) == []
      assert Enum.filter(ready.(two), &(&1.use == "dry_hop")) == []
      assert {need_before, to_order.()} == {4.0, 1.0}

      put_back!(two, ctx.citra, ctx.user)
      assert planned.() == 4.0
      assert short.(two) != []
      assert {length(short.(one)), length(ready.(one))} == before
      assert to_order.() == need_before
    end

    test "the batch page's Recipe and Fermentation sections, the screen, and the OG ledger",
         ctx do
      %{parent: parent, one: one} = parts!(ctx)
      ledger = Og.json(Og.ledger(reload(one)))
      remove!(one, ctx.citra, ctx.user)
      screen = Screen.build(reload(one))
      assert Enum.map(screen.lines, & &1.key) == [ctx.sugar]

      assert [
               %{
                 name: "Citra T90 Pellet",
                 amount: "1",
                 unit: "lb",
                 recipe_day: 7,
                 group: "dry_hop",
                 by: %{},
                 device: nil,
                 time: <<_::binary-size(5)>>
               } = gone
             ] = screen.removed_lines

      # Its day is its step's, as the open line's beside it is.
      assert gone.day == hd(screen.lines).day
      assert gone.by.id == ctx.user.id
      assert gone.date == Tasks.today()
      assert Og.json(Og.ledger(reload(one))) == ledger

      section = BatchSection.build(reload(one), BatchPage.build(reload(one)))
      assert section.fermentation.counts.addition_days == 1
      refute Enum.any?(section.fermentation.due_lines, &(&1.key == ctx.citra))

      # The parent's page sums the parts' checks: the other part's Citra only.
      check!(one, [ctx.sugar], ctx.user)
      page = BatchPage.build(reload(parent))
      hop = Enum.find(page.recipe, &(&1.section == "hop_dry"))
      assert hop.used == nil and num(hop.planned) == 4.0
      assert Screen.build(reload(parent)).removed_lines == []
    end

    test "need's and the screen's query counts don't grow with the parts or the removals", ctx do
      %{one: one} = parts!(ctx)
      read = fn -> count_queries(fn -> Planning.need(today: Tasks.today()) end) end
      none = read.()
      remove!(one, ctx.citra, ctx.user)
      assert read.() == none

      for _ <- 1..3 do
        %{one: a, two: b} = parts!(ctx)
        for part <- [a, b], key <- [ctx.citra, ctx.sugar], do: remove!(part, key, ctx.user)
      end

      assert read.() == none
      lines = fn -> count_queries(fn -> Lines.removed(reload(one)) end) end
      single = lines.()
      remove!(one, ctx.sugar, ctx.user)
      assert lines.() == single
    end
  end

  describe "on an unsplit batch" do
    test "skips as before, names the copy lines it skipped, and Undo brings back just those",
         ctx do
      batch = brewed!(ctx)

      [hop] =
        Repo.all(
          from(l in BatchRecipeLine, where: l.batch_id == ^batch.id and l.section == "hop_dry")
        )

      {:ok, _} = BatchCopy.skip_line(batch, grist_id(batch))

      remove!(batch, ctx.citra, ctx.user)
      assert [%{copy_line_ids: ids}] = rows(batch)
      assert ids == [hop.id]
      assert agree!(batch) == %{ctx.sugar => 10.0}
      [gone] = Lines.removed(reload(batch))
      assert num(gone.amount) == 4.0

      assert %{repeat: false} = put_back!(batch, ctx.citra, ctx.user)
      assert agree!(batch) == %{ctx.citra => 4.0, ctx.sugar => 10.0}
      assert skipped(batch) == [grist_id(batch)]

      assert said(batch) == [
               "Removed Citra T90 Pellet 4 lb from this batch (day 7)",
               "Put back Citra T90 Pellet 4 lb (day 7)"
             ]
    end

    defp grist_id(batch) do
      Repo.one(
        from(l in BatchRecipeLine,
          where: l.batch_id == ^batch.id and l.section == "grist",
          select: l.id
        )
      )
    end

    test "a batch with no copy yet (No brew record): the removal makes it, and Undo works", ctx do
      batch =
        plan!(ctx.brand, ale_template!("Ale NR"), Tasks.today(), %{
          "recipe_version_id" => ctx.v.id,
          "turns" => "1",
          "volume_bbl" => "7"
        })

      Repo.update!(Ecto.Changeset.change(batch, status: "fermenting"))
      refute BatchCopy.copied?(batch.id, ctx.v.id)
      remove!(batch, ctx.citra, ctx.user)
      assert [%{copy_line_ids: [id]}] = rows(batch)
      assert skipped(batch) == [id]
      put_back!(batch, ctx.citra, ctx.user)
      assert amounts(batch) == %{ctx.citra => 2.0, ctx.sugar => 5.0}
    end

    test "a turn's own amount and lot come back", ctx do
      batch = brewed!(ctx)

      [hop] =
        Repo.all(
          from(l in BatchRecipeLine, where: l.batch_id == ^batch.id and l.section == "hop_dry")
        )

      {:ok, _} =
        BatchCopy.change_line(
          batch,
          hop.id,
          %{"amount_text" => "3", "preferred_lot_id" => ctx.lot.id},
          scope: :turn,
          turn: 2
        )

      turn = fn n ->
        l = Enum.find(BatchCopy.lines_for_turn(reload(batch), n).lines, &(&1.id == hop.id))
        {num(l.amount), l.preferred_lot_id, l.skipped}
      end

      assert {turn.(1), turn.(2)} == {{2.0, nil, false}, {3.0, ctx.lot.id, false}}
      remove!(batch, ctx.citra, ctx.user)
      assert agree!(batch) == %{ctx.sugar => 10.0}
      assert [%{amount: gone}] = Lines.removed(reload(batch))
      assert num(gone) == 5.0
      put_back!(batch, ctx.citra, ctx.user)
      assert {turn.(1), turn.(2)} == {{2.0, nil, false}, {3.0, ctx.lot.id, false}}
      assert agree!(batch) == %{ctx.citra => 5.0, ctx.sugar => 10.0}
    end

    test "an automatic process aid's calculated amount is the one shown and brought back", ctx do
      tabs = IngredientFixtures.none_product!(ctx.whirlfloc, "Tablet", "each", "[TEST] Tabs")
      recipe = RecipeFixtures.recipe!(ctx.brand, %{name: "[TEST] D73 auto aid"})
      draft = RecipeFixtures.version!(recipe)

      RecipeFixtures.line!(draft, %{
        section: "grist",
        product_id: Repo.get!(RockcutApi.Recipes.Version, ctx.v.id) |> grist_product(),
        amount: 300,
        unit: "lb",
        use: "mash"
      })

      RecipeFixtures.line!(draft, %{
        section: "process_aid",
        product_id: tabs.id,
        unit: "each",
        use: "fermenter",
        day: 3,
        auto: true
      })

      {:ok, v} = Recipes.publish(draft.id, "minor", ctx.p["owner"])
      batch = brewed!(%{ctx | v: v})
      assert [%{key: key, amount: %Decimal{} = amount}] = Checks.lines(batch)
      assert Decimal.gt?(amount, 0)
      remove!(batch, key, ctx.user)
      assert [%{amount: gone}] = Lines.removed(reload(batch))
      assert Decimal.eq?(gone, amount)
      put_back!(batch, key, ctx.user)
      assert [%{amount: back}] = Checks.lines(reload(batch))
      assert Decimal.eq?(back, amount)
    end

    defp grist_product(version) do
      Repo.one!(
        from(l in RockcutApi.Recipes.Line,
          where: l.version_id == ^version.id and l.section == "grist",
          select: l.product_id
        )
      )
    end

    # Before D73 Stop 5 this changed nothing and still said "Removed".
    test "a line only some turns use is refused: nothing changes, and nothing is logged", ctx do
      batch = brewed!(ctx)

      [hop] =
        Repo.all(
          from(l in BatchRecipeLine, where: l.batch_id == ^batch.id and l.section == "hop_dry")
        )

      {:ok, _} =
        BatchCopy.split_line(
          batch,
          hop.id,
          %{"amount_text" => "0.5", "ingredient_id" => mosaic!(ctx).id, "form" => @form},
          scope: :turn,
          turn: 1
        )

      key = "dry_hop:7:hop-#{mosaic!(ctx).id}-#{@form}"
      before = {amounts(batch), skipped(batch), reload(batch).lock_version, all_events(batch)}
      assert elem(before, 0)[key] == 0.5

      assert refused(Checks.remove(reload(batch), key, ctx.user)) ==
               "Only some turns use Mosaic T90 Pellet, so it can't be removed from the whole batch."

      assert {amounts(batch), skipped(batch), reload(batch).lock_version, all_events(batch)} ==
               before

      assert rows(batch) == []
      agree!(batch)

      # The same hop on the batch too: some of it would stay on turn 1, so all of it does.
      [part] = Repo.all(from(l in BatchRecipeLine, where: l.batch_id == ^batch.id and l.skipped))
      {:ok, _} = BatchCopy.change_line(batch, hop.id, %{"ingredient_id" => part.ingredient_id})
      before = {amounts(batch), skipped(batch)}
      assert refused(Checks.remove(reload(batch), key, ctx.user)) =~ "Only some turns use"
      assert {amounts(batch), skipped(batch)} == before
      assert rows(batch) == []
    end

    defp all_events(batch),
      do: Repo.aggregate(from(e in BatchEvent, where: e.batch_id == ^batch.id), :count)

    defp mosaic!(ctx) do
      alias RockcutApi.Brewing.Ingredient
      alias RockcutApi.Ingredients.Product

      case Repo.get_by(Ingredient, name: "Mosaic") do
        nil ->
          i = Repo.insert!(%Ingredient{name: "Mosaic", category_id: ctx.h.citra.category_id})
          maker = ctx.h.hop_product.manufacturer_party_id
          Repo.insert!(%Product{ingredient_id: i.id, manufacturer_party_id: maker, form: @form})
          i

        i ->
          i
      end
    end

    test "put back in the batch recipe editor: it counts, and isn't shown as removed", ctx do
      batch = brewed!(ctx)
      remove!(batch, ctx.citra, ctx.user)
      [%{copy_line_ids: [id]}] = rows(batch)
      {:ok, _} = BatchCopy.change_line(batch, id, %{"skipped" => false})
      assert agree!(batch) == %{ctx.citra => 4.0, ctx.sugar => 10.0}
      assert Lines.removed(reload(batch)) == []
      assert %{repeat: true} = put_back!(batch, ctx.citra, ctx.user)

      # Removed here again: one row still, and Undo works.
      remove!(batch, ctx.citra, ctx.p["brewer2"])
      assert [%{removed_by_id: by, copy_line_ids: [^id]}] = rows(batch)
      assert by == ctx.p["brewer2"].id
      put_back!(batch, ctx.citra, ctx.user)
      assert agree!(batch) == %{ctx.citra => 4.0, ctx.sugar => 10.0}
    end

    test "a row whose line is gone from the recipe isn't listed, and its Undo says so", ctx do
      batch = brewed!(ctx)
      remove!(batch, ctx.citra, ctx.user)
      Repo.delete_all(from(l in BatchRecipeLine, where: l.id in ^skipped(batch)))
      assert Lines.removed(reload(batch)) == []
      assert refused(Checks.put_back(reload(batch), ctx.citra, ctx.user)) =~ "isn't on this batch"
    end

    test "the step it checked off opens again", ctx do
      batch = brewed!(ctx)
      check!(batch, [ctx.sugar], ctx.user)
      assert %{stepped: [id]} = remove!(batch, ctx.citra, ctx.user)
      assert %{reopened: ^id} = put_back!(batch, ctx.citra, ctx.user)
      refute fdh(batch).done_on
    end
  end

  describe "splits and the schedule's Undo" do
    test "removed from the whole batch, then split: not listed on the parts; Undo split brings its Undo back",
         ctx do
      batch = brewed!(ctx)
      remove!(batch, ctx.citra, ctx.user)
      {[one, two], _} = split!(batch, ctx)

      for part <- [one, two] do
        assert keys(part) == [ctx.sugar]
        assert Lines.removed(reload(part)) == []
        agree!(part)
      end

      assert Lines.removed(reload(batch)) == []

      assert refused(Checks.put_back(reload(batch), ctx.citra, ctx.user)) ==
               "This batch was split, so its additions are on its parts."

      {:ok, _} = Splits.undo_split(reload(batch))
      assert [_] = Lines.removed(reload(batch))
      put_back!(batch, ctx.citra, ctx.user)
      assert agree!(batch) == %{ctx.citra => 4.0, ctx.sugar => 10.0}
    end

    test "Undo split drops the parts' rows: the parent's lines are whole, the events in its Log; its own Undo puts them back",
         ctx do
      batch = brewed!(ctx)
      {[one, _two], _} = split!(batch, ctx)
      remove!(one, ctx.citra, ctx.user)

      {:ok, {_, token}} =
        Undo.track(ctx.user, %{batches: [batch.id]}, fn -> Splits.undo_split(reload(batch)) end)

      assert Repo.aggregate(RemovedLine, :count) == 0
      assert agree!(batch) == %{ctx.citra => 4.0, ctx.sugar => 10.0}
      assert said(batch) == ["Removed Citra T90 Pellet 1 lb from this part (day 7)"]

      {:ok, _} = Undo.undo(ctx.user, token)
      assert [_] = rows(one)
      assert agree!(one) == %{ctx.sugar => 2.5}
      assert [%{amount: _}] = Lines.removed(reload(one))
    end

    test "the schedule's Undo of a split takes the part's removal with the part", ctx do
      batch = brewed!(ctx)
      {[one, _], token} = split!(batch, ctx)
      remove!(one, ctx.citra, ctx.user)
      assert {:ok, _} = Undo.undo(ctx.user, token)
      assert Repo.aggregate(RemovedLine, :count) == 0
      assert agree!(batch) == %{ctx.citra => 4.0, ctx.sugar => 10.0}
    end

    test "a step deleted on the Gantt leaves the row without it; its Undo gives it back", ctx do
      %{one: one} = parts!(ctx)
      check!(one, [ctx.sugar], ctx.user)
      remove!(one, ctx.citra, ctx.user)
      step = fdh(one)

      {:ok, {_, token}} =
        Undo.track(ctx.user, %{batches: [one.id]}, fn ->
          {:ok, Repo.delete!(Repo.get!(Step, step.id))}
        end)

      assert [%{production_step_id: nil}] = rows(one)
      {:ok, _} = Undo.undo(ctx.user, token)
      assert [%{production_step_id: id}] = rows(one)
      assert id == step.id
    end

    test "deleting the batch takes its rows", ctx do
      batch = brewed!(ctx)
      remove!(batch, ctx.citra, ctx.user)
      Repo.delete_all(from(b in Batch, where: b.id == ^batch.id))
      assert Repo.aggregate(RemovedLine, :count) == 0
    end
  end

  describe "the API" do
    test "Remove and Undo for a person and the brewhouse device with a code; not a Taproom person",
         ctx do
      %{one: one} = parts!(ctx)

      path =
        "/api/production/batches/#{one.id}/fermentation/lines/#{encoded(ctx.citra)}"

      {:ok, _} = StaffCodes.set(ctx.p["brewer2"], "2222", ctx.p["breweryMgr"])
      device = AccountsFixtures.device_fixture(%{home: "brewery", name: "Brewhouse"})
      token = AccountsFixtures.device_token_fixture(device, "Brewhouse Tab")

      for {method, url} <- [{:delete, path}, {:post, path <> "/put_back"}] do
        assert status(ctx.p["bartender1"], method, url, %{}) == 403

        assert %{"error" => "staff_code_required"} =
                 json_response(call_device(token, method, url, %{}), 422)

        body = json_response(call_device(token, method, url, %{staff_code: "2222"}), 200)
        assert body["recorded_as"] == ctx.p["brewer2"].name

        if method == :delete do
          assert [%{"key" => key}] = body["data"]
          assert key == ctx.sugar
          data = json_response(call(ctx.user, :get, fermentation(one)), 200)["data"]
          assert [%{"device" => "Brewhouse", "by" => %{"id" => by}}] = data["removed_lines"]
          assert by == ctx.p["brewer2"].id
        else
          assert %{"put_back" => key, "reopened" => nil, "repeat" => false} = body
          assert key == ctx.citra
          assert length(body["data"]) == 2
        end
      end

      events =
        Repo.all(from(e in BatchEvent, where: e.batch_id == ^one.id and like(e.kind, "ferm_%")))

      assert Enum.all?(events, &(&1.device_id == device.id and &1.by_id == ctx.p["brewer2"].id))

      assert json_response(call(ctx.user, :post, path <> "/put_back"), 200)["repeat"]
    end

    defp fermentation(batch), do: "/api/production/batches/#{batch.id}/fermentation"
  end
end
