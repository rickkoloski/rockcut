defmodule RockcutApi.Fermentation.D69ChecksTest do
  @moduledoc """
  D69 Stop 1 (§5.1–5.3, L4–L8): a brewed batch's dry hop and fermenter
  lines: links to its addition steps (fill gaps only; moving never
  re-links; a deleted step unlinks), the summed lines over the brewed
  turns, checking one or a group with stock (lots, Source needed), the
  step's own check-off and re-open, correct and un-check until packaged,
  the Gantt's Check all, the batch events and their sentences, and the
  need. Made-up `[TEST]` recipes and stock.
  """
  use RockcutApi.DataCase, async: false

  import RockcutApi.PersonaFixtures, only: [personas: 1]
  import RockcutApi.ProductionFixtures
  import Ecto.Query, only: [from: 2]

  alias RockcutApi.{Fermentation, IngredientFixtures, RecipeFixtures, Recipes, Repo, Tasks}
  alias RockcutApi.Fermentation.{Check, Checks, Link, Links}
  alias RockcutApi.Ingredients.Movement
  alias RockcutApi.Production.{BatchEvent, BatchLog, BrewDay, Step, Steps, TurnSentences}

  setup do
    p = personas(~w(owner brewer1))
    c = IngredientFixtures.grain_catalog!()
    h = IngredientFixtures.hop_catalog!(c)
    d = IngredientFixtures.d65_catalog!()
    IngredientFixtures.stocked_lot!(c.product, ~D[2026-01-05], "2000", "G-1")
    h1 = IngredientFixtures.hop_lot!(h.hop_product, ~D[2026-01-05], "3", "12.0", "CT-24-01")
    h2 = IngredientFixtures.hop_lot!(h.hop_product, ~D[2026-02-05], "20", "12.0", "CT-24-02")
    dextrose = IngredientFixtures.none_product!(d.dextrose, "Powder", "lb")

    brand = brand!("[TEST] Ferm brand")
    recipe = RecipeFixtures.recipe!(brand, %{name: "[TEST] Ferm A"})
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
      day: 3
    })

    {:ok, v} = Recipes.publish(draft.id, "minor", p["owner"])

    %{
      user: p["brewer1"],
      owner: p["owner"],
      h: h,
      h1: h1,
      h2: h2,
      dextrose: dextrose,
      brand: brand,
      v: v
    }
  end

  # A batch of `turns` planned turns brewed today (`brewed` of them), Brew day checked off.
  defp brewed!(ctx, turns, brewed) do
    batch =
      plan!(
        ctx.brand,
        ale_template!("Ale #{System.unique_integer([:positive])}"),
        Tasks.today(),
        %{
          "recipe_version_id" => ctx.v.id,
          "turns" => to_string(turns),
          "volume_bbl" => to_string(7 * turns)
        }
      )

    for n <- 1..brewed do
      {:ok, _} = BrewDay.start_turn(reload(batch), n, %{}, ctx.user)
      {:ok, _} = BrewDay.finish_turn(reload(batch), n, %{}, ctx.user)
    end

    {:ok, _} = Steps.complete(hd(BrewDay.brew_steps(batch.id)).id, %{}, ctx.user)
    batch = reload(batch)
    assert batch.status == "fermenting"
    batch
  end

  defp fdh(batch), do: Enum.find(steps_of(batch), &(Steps.name(&1) == "FDH"))
  defp line(batch, kind), do: Enum.find(Checks.lines(batch), &(&1.kind == kind))
  defp d(x), do: Decimal.new(to_string(x))

  defp on_hand(lot) do
    Repo.one(from(m in Movement, where: m.lot_id == ^lot.id, select: sum(m.quantity)))
  end

  describe "links (L4–L6)" do
    test "the day-7 dry hop links to FDH; the day-3 addition has no step; moving keeps it", ctx do
      batch = brewed!(ctx, 1, 1)
      step = fdh(batch)
      [link] = Repo.all(from(l in Link, where: l.batch_id == ^batch.id))
      assert {link.recipe_day, link.kind, link.production_step_id} == {7, "dry_hop", step.id}

      assert line(batch, "dry_hop").step_id == step.id
      assert line(batch, "other").step_id == nil

      # The step moves to day 9: the link follows it; sync! never re-links.
      Repo.update!(Ecto.Changeset.change(step, due_on: Date.add(Tasks.today(), 9)))
      Links.sync!([batch.id])
      links = Links.by_batch([batch.id])[batch.id]
      assert links[{7, "dry_hop"}].step_id == step.id
      assert Links.effective_day(links, Tasks.today(), 7, "dry_hop") == 9
      assert Links.effective_day(links, Tasks.today(), 3, "other") == 3

      # Deleted: unlinked (the foreign key), the line back on its recipe day.
      Repo.delete!(step)
      assert Links.by_batch([batch.id]) == %{}
    end

    test "lines sum the brewed turns once Brew day is checked off (3 planned, 2 brewed)", ctx do
      batch = brewed!(ctx, 3, 2)
      l = line(batch, "dry_hop")
      assert Decimal.eq?(l.amount, d(4))
      assert Enum.map(l.per_turn, & &1.turn) == [1, 2]
    end
  end

  describe "checking off (§5.2, L7, L8)" do
    test "a group draws its lots, says Source needed, writes one event, checks FDH off", ctx do
      batch = brewed!(ctx, 1, 1)
      hop = line(batch, "dry_hop")

      # 6 lb against 3 + 20: the older lot first, then the next.
      {:ok, r} =
        Checks.check(
          batch,
          %{"lines" => [%{"key" => hop.key, "amount" => "6"}], "client_id" => "c-1"},
          ctx.user
        )

      [check] = r.checks
      assert Decimal.eq?(check.amount, d(6)) and Decimal.eq?(check.source_needed, d(0))
      assert Decimal.eq?(on_hand(ctx.h1), d(0)) and Decimal.eq?(on_hand(ctx.h2), d(17))
      assert r.stepped == [fdh(batch).id]
      assert fdh(batch).done_on == Tasks.today()

      # The same client_id again: the first answer, nothing more drawn.
      {:ok, again} =
        Checks.check(batch, %{"lines" => [%{"key" => hop.key}], "client_id" => "c-1"}, ctx.user)

      assert again.repeat and Decimal.eq?(on_hand(ctx.h2), d(17))

      # Checked already (another client): 409's reason.
      assert {:error, {:stale_ferm_check, _}} =
               Checks.check(batch, %{"lines" => [%{"key" => hop.key}]}, ctx.user)

      [event] = Repo.all(from(e in BatchEvent, where: e.batch_id == ^batch.id))
      text = TurnSentences.text(event)
      assert text =~ "Checked Citra T90 Pellet: 6 lb"
      assert text =~ "CT-24-01" and text =~ "CT-24-02"
      assert Enum.any?(BatchLog.timeline(batch.id), &(&1.source == "batch" and &1.text == text))

      # The dextrose has no stock: checked anyway, Source needed.
      other = line(batch, "other")
      {:ok, %{checks: [o]}} = Checks.check(batch, %{"lines" => [%{"key" => other.key}]}, ctx.user)
      assert Decimal.eq?(o.source_needed, d(5))
    end

    test "correct and un-check per line; un-check re-opens the step; packaged refuses", ctx do
      batch = brewed!(ctx, 1, 1)
      hop = line(batch, "dry_hop")
      {:ok, %{checks: [c]}} = Checks.check(batch, %{"lines" => [%{"key" => hop.key}]}, ctx.user)
      assert Decimal.eq?(on_hand(ctx.h1), d(1))

      {:ok, %{check: c}} =
        Checks.correct(c.id, %{"amount" => "2.5", "lock_version" => c.lock_version}, ctx.user)

      assert Decimal.eq?(c.amount, d("2.5")) and Decimal.eq?(on_hand(ctx.h1), d("0.5"))

      assert {:error, {:stale_ferm_check, _}} =
               Checks.correct(c.id, %{"amount" => "3", "lock_version" => 1}, ctx.user)

      assert fdh(batch).done_on != nil
      {:ok, %{reopened: id}} = Checks.uncheck(c.id, %{"lock_version" => c.lock_version}, ctx.user)
      assert id == fdh(batch).id and fdh(batch).done_on == nil
      assert Decimal.eq?(on_hand(ctx.h1), d(3)) and Repo.get(Check, c.id) == nil

      kinds =
        Repo.all(
          from(e in BatchEvent, where: e.batch_id == ^batch.id, order_by: e.id, select: e.kind)
        )

      assert kinds == ~w(ferm_checked ferm_corrected ferm_unchecked)

      {:ok, %{checks: [c2]}} = Checks.check(batch, %{"lines" => [%{"key" => hop.key}]}, ctx.user)
      reload(batch) |> Ecto.Changeset.change(status: "completed") |> Repo.update!()
      assert {:error, {:invalid, %{base: [msg]}}} = Checks.uncheck(c2.id, %{}, ctx.user)
      assert msg =~ "packaged"
    end

    test "not before Brew day is checked off; Added at not in the future", ctx do
      batch =
        plan!(ctx.brand, ale_template!("Ale early"), Tasks.today(), %{
          "recipe_version_id" => ctx.v.id,
          "turns" => "1",
          "volume_bbl" => "7"
        })

      assert {:error, {:invalid, %{base: [msg]}}} =
               Checks.check(batch, %{"lines" => [%{"key" => "x"}]}, ctx.user)

      assert msg =~ "after Brew day"

      batch = brewed!(ctx, 1, 1)
      hop = line(batch, "dry_hop")
      later = Tasks.today() |> Date.add(2) |> Date.to_iso8601()

      assert {:error, {:invalid, %{base: [msg]}}} =
               Checks.check(
                 batch,
                 %{"lines" => [%{"key" => hop.key}], "added_at" => later <> "T10:00"},
                 ctx.user
               )

      assert msg =~ "future"
    end
  end

  describe "lead decisions 1.1" do
    test "#3: a step that can't check itself off stays open; the line check stands", ctx do
      batch = brewed!(ctx, 1, 1)
      # The order rules refuse FDH (brew day not done any more, the batch still fermenting).
      brew = hd(BrewDay.brew_steps(batch.id))
      Repo.update_all(from(s in Step, where: s.id == ^brew.id), set: [done_on: nil])

      hop = line(batch, "dry_hop")
      {:ok, r} = Checks.check(batch, %{"lines" => [%{"key" => hop.key}]}, ctx.user)

      assert r.stepped == []
      assert [%{step_id: id, name: "FDH", reason: {:brew_first, _} = reason}] = r.held
      assert id == fdh(batch).id and fdh(batch).done_on == nil
      assert line(batch, "dry_hop").check != nil
      assert Decimal.eq?(on_hand(ctx.h1), d(1))
      assert [_] = Repo.all(from(e in BatchEvent, where: e.batch_id == ^batch.id))

      assert RockcutApiWeb.ProductionErrors.sentence(reason) ==
               "Brew day comes first. FDH can't be done before it."
    end

    test "#2: the Gantt's un-check leaves the lines and says so; checking off again asks nothing",
         ctx do
      batch = brewed!(ctx, 1, 1)
      hop = line(batch, "dry_hop")

      {:ok, %{stepped: [step_id]}} =
        Checks.check(batch, %{"lines" => [%{"key" => hop.key}]}, ctx.user)

      {:ok, %{message: msg}} = Steps.uncomplete(step_id, ctx.user)
      assert msg == "FDH's checked line stays checked; un-check it on the Fermentation screen."
      assert line(batch, "dry_hop").check != nil and fdh(batch).done_on == nil
      assert Decimal.eq?(on_hand(ctx.h1), d(1))

      {:ok, {:preview, pre}} = Steps.complete(step_id, %{}, ctx.user, preview: true)
      assert pre.lines == []
      {:ok, _} = Steps.complete(step_id, %{"answer" => "move_only"}, ctx.user)
      assert fdh(batch).done_on != nil

      # A step with nothing checked: no sentence.
      other = brewed!(ctx, 1, 1)
      {:ok, _} = Steps.complete(fdh(other).id, %{"answer" => "move_only"}, ctx.user)
      {:ok, %{message: nil}} = Steps.uncomplete(fdh(other).id, ctx.user)
    end
  end

  describe "the Gantt's check-off (§5.1, panel 3)" do
    test "the preview lists open lines; Check all checks them; step only leaves them", ctx do
      batch = brewed!(ctx, 1, 1)
      step = fdh(batch)

      {:ok, {:preview, pre}} = Steps.complete(step.id, %{}, ctx.user, preview: true)

      assert [%{name: "Citra T90 Pellet", amount: "2", draws: [%{lot_number: "CT-24-01"}]}] =
               pre.lines

      {:ok, _} = Fermentation.check_step(step.id, %{"answer" => "move_only"}, ctx.user)
      assert line(batch, "dry_hop").check != nil
      assert Decimal.eq?(on_hand(ctx.h1), d(1))

      # Another batch: the step only, the line stays to do.
      other = brewed!(ctx, 1, 1)
      {:ok, _} = Steps.complete(fdh(other).id, %{"answer" => "move_only"}, ctx.user)
      assert line(other, "dry_hop").check == nil
    end
  end

  describe "the need (L5)" do
    test "a checked line leaves the need; an unchecked one counts past its day", ctx do
      batch = brewed!(ctx, 1, 1)
      key = &{&1.batch_id, &1[:ferm_kind]}

      need = RockcutApi.Planning.need(today: Date.add(Tasks.today(), 10))
      ferm = for e <- need.entries, e.batch_id == batch.id, e[:ferm_kind], e.counted, do: key.(e)
      assert {batch.id, "dry_hop"} in ferm

      hop = line(batch, "dry_hop")
      {:ok, _} = Checks.check(batch, %{"lines" => [%{"key" => hop.key}]}, ctx.user)
      need = RockcutApi.Planning.need(today: Date.add(Tasks.today(), 10))

      counted =
        for e <- need.entries,
            e.batch_id == batch.id,
            e[:ferm_kind] == "dry_hop",
            e.counted,
            do: e

      assert counted == []
    end
  end

  test "an addition step added later on day 3 gets the gap's link", ctx do
    batch = brewed!(ctx, 1, 1)
    type = Repo.get_by!(RockcutApi.Production.StepType, name: "Addition")

    s =
      Repo.insert!(%Step{
        batch_id: batch.id,
        step_type_id: type.id,
        due_on: Date.add(Tasks.today(), 3),
        position: 99,
        vessel_index: 0
      })

    Links.sync!([batch.id])
    assert line(batch, "other").step_id == s.id
  end
end
