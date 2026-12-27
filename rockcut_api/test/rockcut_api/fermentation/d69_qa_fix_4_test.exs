defmodule RockcutApi.Fermentation.D69QaFix4Test do
  @moduledoc """
  D69 QA fix 4 (local QA recheck 3, `stepwise_results/d69_local_qa_recheck3_report.md`):

    * GAP 27: with no Knockout start or end typed, a turn's knockout is
      dated on its brew day with no time (`OgInput.knockout_at/4`), not when
      the OG was typed. The Readings row (`knockouts[]`), the OG ledger's
      row and the eOG a reading on an earlier day is worked on all follow.
      With a Knockout start typed, that time on the brew day, as before.
    * Split past an overdue step (QA observation): the step stays on the
      parent (D48: a split moves the steps due on or after its day), so a
      part's line for that day has no step. It can still be checked; the
      parent's step checks off by hand. The part's line now says it's
      before the split (`before_split`) instead of offering + Add to the
      Gantt, which a part refuses before its split.

  Made-up `[TEST]` data.
  """
  use RockcutApiWeb.ConnCase, async: false

  import RockcutApi.PersonaFixtures, except: [reload: 1]
  import RockcutApi.ProductionFixtures
  import Ecto.Query

  alias RockcutApi.{IngredientFixtures, RecipeFixtures, Recipes, Repo, Tasks}
  alias RockcutApi.Fermentation.{Added, Checks, Links, Reading, Readings, Screen}
  alias RockcutApi.Production.{BatchChanges, BrewDay, Splits, Steps, Undo}
  alias RockcutApi.Brewing.Batch

  setup do
    p = personas(~w(owner brewer1))
    c = IngredientFixtures.grain_catalog!()
    IngredientFixtures.stocked_lot!(c.product, ~D[2026-01-05], "2000", "G-1")
    brand = brand!("[TEST] D69 QA fix 4")
    draft = RecipeFixtures.version!(RecipeFixtures.recipe!(brand, %{name: "[TEST] QA fix 4"}))

    RecipeFixtures.line!(draft, %{
      section: "grist",
      product_id: c.product.id,
      amount: 300,
      unit: "lb",
      use: "mash"
    })

    {:ok, v} = Recipes.publish(draft.id, "minor", p["owner"])
    %{user: p["brewer1"], owner: p["owner"], brand: brand, v: v, c: c}
  end

  # QA's path: turn 1 started with its Brew date 7 days back, OG and volume
  # typed now, `extra` readings (a Knockout start), finished, Brew day
  # checked off on that day.
  # `dated: false`: turn 1 started with no Brew date (today's), Brew day
  # still checked off 7 days back (gap 25's Playwright path).
  defp brewed_back!(ctx, extra, dated \\ true, days \\ -7) do
    brew_on = Date.add(Tasks.today(), days)

    batch =
      plan!(ctx.brand, ale_template!("Ale #{System.unique_integer([:positive])}"), brew_on, %{
        "recipe_version_id" => ctx.v.id,
        "turns" => "1",
        "volume_bbl" => "7"
      })

    {:ok, _} =
      BrewDay.start_turn(
        reload(batch),
        1,
        if(dated, do: %{"brew_date" => Date.to_iso8601(brew_on)}, else: %{}),
        ctx.user
      )

    for attrs <- [
          %{"key" => "og", "value" => "15.0", "unit" => "plato"},
          %{"key" => "knockout_volume", "value" => "7.2"} | extra
        ] do
      {:ok, _} = BrewDay.set_reading(reload(batch), 1, attrs, ctx.user)
    end

    {:ok, _} = BrewDay.finish_turn(reload(batch), 1, %{}, ctx.user)
    [brew] = BrewDay.brew_steps(batch.id)
    assert brew.due_on == brew_on

    {:ok, _} =
      Steps.complete(
        brew.id,
        %{"done_on" => Date.to_iso8601(brew_on), "answer" => "move_only"},
        ctx.user
      )

    {reload(batch), brew_on}
  end

  defp screen(ctx, batch) do
    ctx.user
    |> call(:get, "/api/production/batches/#{batch.id}/fermentation")
    |> json_response(200)
    |> Map.fetch!("data")
  end

  describe "GAP 27: the knockout row's date" do
    test "no knockout times typed: the brew day, no time (the payload, the ledger, the chart's day 0)",
         ctx do
      {batch, brew_on} = brewed_back!(ctx, [])
      assert Links.first_brew_on(batch) == brew_on

      s = screen(ctx, batch)
      assert s["day"] == 7
      # Failed before: `date` was today (when the OG was typed) with its time.
      assert [%{"turn" => 1, "date" => date, "time" => nil, "brew_date" => bd}] = s["knockouts"]
      assert date == Date.to_iso8601(brew_on) and bd == date

      assert [%{"kind" => "turn", "date" => ^date, "time" => nil}] =
               Enum.filter(s["og_ledger"]["rows"], &(&1["kind"] == "turn"))
    end

    test "a reading on day 3 is worked on the knockout's eOG (it was before the knockout)",
         ctx do
      {batch, brew_on} = brewed_back!(ctx, [])

      {:ok, %{reading: r}} =
        Readings.add(batch, %{"gravity" => "8.0", "gravity_unit" => "plato"}, ctx.user)

      day3 =
        brew_on
        |> Date.add(3)
        |> DateTime.new!(~T[10:00:00], "America/Denver")
        |> DateTime.shift_zone!("Etc/UTC")

      Repo.update_all(from(x in Reading, where: x.id == ^r.id), set: [at: day3])

      s = screen(ctx, batch)
      assert [%{"date" => d, "eog" => eog, "abv" => abv}] = s["readings"]
      assert d == Date.to_iso8601(Date.add(brew_on, 3))
      # Failed before: nil (the knockout was dated today, after the reading).
      assert_in_delta eog, 15.0, 0.01
      assert is_number(abv) and abv > 0
    end

    test "a Knockout start typed: that time on the brew day, as before", ctx do
      {batch, brew_on} =
        brewed_back!(ctx, [%{"key" => "knockout_start", "at" => "13:00"}])

      assert [%{"date" => date, "time" => "13:00"}] = screen(ctx, batch)["knockouts"]
      assert date == Date.to_iso8601(brew_on)
    end

    test "turn 1 started without a Brew date: still day 0 (the Brew day), as the header counts",
         ctx do
      {batch, brew_on} = brewed_back!(ctx, [], false)
      s = screen(ctx, batch)
      assert s["day"] == 7
      assert [%{"date" => date, "time" => nil, "brew_date" => bd}] = s["knockouts"]
      assert date == Date.to_iso8601(brew_on)
      assert bd == Date.to_iso8601(Tasks.today())
    end
  end

  describe "split past an overdue dry hop" do
    setup ctx do
      h = IngredientFixtures.hop_catalog!(ctx.c)
      IngredientFixtures.hop_lot!(h.hop_product, ~D[2026-01-05], "40", "12.0", "CT-24-01")

      draft =
        RecipeFixtures.version!(RecipeFixtures.recipe!(ctx.brand, %{name: "[TEST] QA fix 4 hop"}))

      RecipeFixtures.line!(draft, %{
        section: "hop_dry",
        ingredient_id: h.citra.id,
        form: "T90 Pellet",
        amount: 2,
        unit: "lb",
        day: 7
      })

      {:ok, v} = Recipes.publish(draft.id, "minor", ctx.owner)
      # Brewed 9 days back: the template's FDH (day 7) is 2 days overdue.
      {batch, brew_on} = brewed_back!(%{ctx | v: v}, [], true, -9)

      {:ok, _} =
        Added.add(
          batch,
          %{
            "day" => 7,
            "section" => "hop_dry",
            "ingredient_id" => h.citra.id,
            "form" => "T90 Pellet",
            "amount_text" => "3"
          },
          ctx.user
        )

      [line] = Checks.lines(Repo.get!(Batch, batch.id))
      fdh = Repo.get!(RockcutApi.Production.Step, line.step_id)
      assert Date.compare(fdh.due_on, Tasks.today()) == :lt and fdh.done_on == nil
      fv = tank!("[TEST] FV QA4 #{System.unique_integer([:positive])}")

      {:ok, {%{part_ids: part_ids}, _}} =
        Undo.track(ctx.user, %{batches: [batch.id]}, fn ->
          Splits.split(Repo.get!(Batch, batch.id), %{
            "due_on" => Date.to_iso8601(Tasks.today()),
            "parts" => [
              %{"stays" => true, "volume_bbl" => "3.5"},
              %{"tank_id" => fv.id, "volume_bbl" => "3.5"}
            ]
          })
        end)

      %{
        batch: batch,
        brew_on: brew_on,
        fdh: fdh,
        parts: Enum.map(part_ids, &Repo.get!(Batch, &1))
      }
    end

    test "the step stays on the parent; each part's line (recipe + added, one line) has none and says so",
         ctx do
      assert Repo.get(RockcutApi.Production.Step, ctx.fdh.id).batch_id == ctx.batch.id
      assert Checks.lines(Repo.get!(Batch, ctx.batch.id)) == []

      for part <- ctx.parts do
        s = Screen.build(Repo.get!(Batch, part.id))
        assert [l] = s.lines
        assert l.step_id == nil and Decimal.eq?(l.amount, "2.5")
        # Failed before: no `before_split` (the screen offered + Add to the Gantt).
        assert %{
                 split_on: split_on,
                 parent_step: "FDH",
                 parent_step_done: false,
                 parent_label: pl
               } =
                 l.before_split

        assert split_on == Tasks.today() and pl == s.batch.part.parent_label
        # What + Add to the Gantt would have done on that day.
        assert {:error, :before_split} =
                 BatchChanges.add_step(Repo.get!(Batch, part.id), %{
                   "step_type_id" => s.add_types.dry_hop,
                   "due_on" => Date.to_iso8601(l.on)
                 })
      end
    end

    test "a part's line still checks, and the parent's step checks off by hand (then says so)",
         ctx do
      [p1, p2] = ctx.parts
      [l] = Checks.lines(Repo.get!(Batch, p1.id))

      assert {:ok, _} =
               Checks.check(Repo.get!(Batch, p1.id), %{"lines" => [%{"key" => l.key}]}, ctx.user)

      assert [%{check: %{}}] = Checks.lines(Repo.get!(Batch, p1.id))

      # Nothing on it to check itself off: by hand, D47's late-step question.
      assert Repo.get!(RockcutApi.Production.Step, ctx.fdh.id).done_on == nil
      assert {:error, {:answer_required, _}} = Steps.complete(ctx.fdh.id, %{}, ctx.user)
      assert {:ok, _} = Steps.complete(ctx.fdh.id, %{"answer" => "move_only"}, ctx.user)

      [l2] = Screen.build(Repo.get!(Batch, p2.id)).lines
      assert l2.before_split.parent_step_done
    end

    test "an unsplit batch's and a later day's lines have no before_split", ctx do
      assert {:ok, _} = Splits.undo_split(Repo.get!(Batch, ctx.batch.id))
      [l] = Screen.build(Repo.get!(Batch, ctx.batch.id)).lines
      refute Map.has_key?(l, :before_split)
      assert l.step_id == ctx.fdh.id
    end
  end
end
