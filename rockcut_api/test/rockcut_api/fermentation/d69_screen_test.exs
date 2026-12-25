defmodule RockcutApi.Fermentation.D69ScreenTest do
  @moduledoc """
  D69 Stop 2 (§4, §5, L1, L2, L5, L13): the Fermentation screen's payload
  (`Fermentation.Screen.build/2`): the day stages' steps after brew day
  with their state, Day N, the phase, the set temperature and NEXT, the
  summed lines over the brewed turns with their groups, steps and
  due / overdue state, a line not on the Gantt, a split part's share and
  its parent's parts, read-only once packaged and nothing before Brew day;
  and ⋮ → Remove from this batch (`Checks.remove/3`). Made-up `[TEST]`
  recipes and stock.
  """
  use RockcutApi.DataCase, async: false

  import RockcutApi.PersonaFixtures, only: [personas: 1]
  import RockcutApi.ProductionFixtures
  import Ecto.Query, only: [from: 2]

  alias RockcutApi.{IngredientFixtures, RecipeFixtures, Recipes, Repo, Tasks}
  alias RockcutApi.Brewing.Batch
  alias RockcutApi.Fermentation.{Checks, Screen}
  alias RockcutApi.Production.{BatchEvent, BrewDay, Splits, Steps}

  setup do
    p = personas(~w(owner brewer1))
    c = IngredientFixtures.grain_catalog!()
    h = IngredientFixtures.hop_catalog!(c)
    d = IngredientFixtures.d65_catalog!()
    IngredientFixtures.stocked_lot!(c.product, ~D[2026-01-05], "2000", "G-1")
    IngredientFixtures.hop_lot!(h.hop_product, ~D[2026-01-05], "30", "12.0", "CT-24-01")
    dextrose = IngredientFixtures.none_product!(d.dextrose, "Powder", "lb")

    brand = brand!("[TEST] Screen brand")
    recipe = RecipeFixtures.recipe!(brand, %{name: "[TEST] Screen A"})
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

    # A second dry hop on day 7 with no stock: FDH has two lines.
    RecipeFixtures.line!(draft, %{
      section: "hop_dry",
      ingredient_id: h.citra.id,
      form: "Cryo",
      amount: 1,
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
    %{user: p["brewer1"], brand: brand, v: v}
  end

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
    reload(batch)
  end

  defp on(days), do: Date.add(Tasks.today(), days)
  defp line(s, "dry_hop"), do: Enum.find(s.lines, &(&1.kind == "dry_hop" and &1.name =~ "T90"))
  defp line(s, kind), do: Enum.find(s.lines, &(&1.kind == kind))
  defp cryo(s), do: Enum.find(s.lines, &(&1.name =~ "Cryo"))

  test "a planned batch: not available yet, no stages (L1)", ctx do
    batch =
      plan!(ctx.brand, ale_template!("Ale planned"), Tasks.today(), %{
        "recipe_version_id" => ctx.v.id
      })

    s = Screen.build(batch)
    assert s.available == false
    refute Map.has_key?(s, :lines)
  end

  test "day 7: Day N, the stages' steps after brew day, FDH due, NEXT the Set temp", ctx do
    batch = brewed!(ctx, 1, 1)
    s = Screen.build(batch, on(7))

    assert s.available and not s.read_only
    assert s.day == 7
    assert s.batch.brewed_on == Tasks.today()
    assert s.batch.recipe =~ "[TEST] Screen A"

    # No Brew day and no phase markers; FDH due today, the rest later.
    names = Enum.map(s.steps, & &1.name)
    assert names == ["FDH", "Set temp - 58°", "Carb", "Package", "CIP & Sanitize"]
    fdh = Enum.find(s.steps, &(&1.name == "FDH"))
    assert {fdh.day, fdh.state} == {7, "due"}

    assert s.next.name == "Set temp - 58°"
    assert {s.next.day, s.next.in_days, s.next.temperature} == {10, 3, 58}
    assert is_map(s.phase) or is_nil(s.phase)

    # Two days later FDH is overdue.
    assert Enum.find(Screen.build(batch, on(9)).steps, &(&1.name == "FDH")).state == "overdue"
  end

  test "lines: summed over the brewed turns, grouped, tied to FDH; the dextrose isn't on the Gantt",
       ctx do
    batch = brewed!(ctx, 3, 2)
    s = Screen.build(batch, on(7))

    dry = line(s, "dry_hop")
    assert {dry.amount, dry.unit, dry.group, dry.day} == {"4", "lb", "dry_hop", 7}
    assert dry.per_turn == [%{turn: 1, amount: "2"}, %{turn: 2, amount: "2"}]
    assert dry.attached and dry.step_id == Enum.find(s.steps, &(&1.name == "FDH")).id
    assert dry.state == "due"
    assert [%{lot_number: "CT-24-01", amount: "4"}] = dry.draws
    assert is_list(s.lots[dry.item])

    # L5: no addition step on day 3: Not on the Gantt, overdue on day 7.
    sugar = line(s, "other")

    assert {sugar.group, sugar.attached, sugar.day, sugar.state} ==
             {"fermentables", false, 3, "overdue"}

    assert s.add_types.dry_hop != nil and s.add_types.other != nil

    # Checked: done, with its check.
    {:ok, _} = Checks.check(batch, %{"lines" => [%{"key" => dry.key}]}, ctx.user)
    dry = line(Screen.build(batch, on(7)), "dry_hop")
    assert dry.state == "done"
    assert dry.check.amount == "4"
    assert [%{lot_number: "CT-24-01"}] = dry.check.lots
  end

  test "packaged: read-only (L1)", ctx do
    batch = brewed!(ctx, 1, 1)
    Repo.update!(Ecto.Changeset.change(batch, status: "completed"))
    s = Screen.build(reload(batch), on(7))
    assert s.available and s.read_only
    assert line(s, "dry_hop").draws == []
  end

  test "a split part has its own screen with its share; the parent lists its parts (L13)", ctx do
    batch = brewed!(ctx, 1, 1)
    fv = tank!("[TEST] FV screen")

    {:ok, %{part_ids: [p1, p2]}} =
      Splits.split(Repo.get!(Batch, batch.id), %{
        "due_on" => Date.to_iso8601(on(5)),
        "parts" => [
          %{"stays" => true, "volume_bbl" => "3.5"},
          %{"tank_id" => fv.id, "volume_bbl" => "3.5"}
        ]
      })

    parent = Screen.build(reload(batch), on(7))
    assert Enum.map(parent.batch.parts, & &1.id) == [p1, p2]
    assert parent.lines == []

    part = Screen.build(Repo.get!(Batch, p2), on(7))
    assert part.batch.part.parent_id == batch.id
    assert part.batch.part.share == "0.5"
    assert line(part, "dry_hop").amount == "1"
  end

  test "Remove from this batch: the line goes, the event says so; the step checks itself off",
       ctx do
    batch = brewed!(ctx, 1, 1)
    s = Screen.build(batch, on(7))
    dry = line(s, "dry_hop")

    # FDH's Cryo line is still to do: FDH stays open.
    {:ok, result} = Checks.remove(batch, dry.key, ctx.user)
    assert {result.removed, result.stepped} == {dry.key, []}
    s = Screen.build(batch, on(7))
    assert line(s, "dry_hop") == nil

    [event] =
      Repo.all(from(e in BatchEvent, where: e.batch_id == ^batch.id and e.kind == "ferm_removed"))

    assert RockcutApi.Production.TurnSentences.text(event) ==
             "Removed Citra T90 Pellet 2 lb from this batch (day 7)"

    # A line that's checked can't be removed; one not on the batch says so.
    sugar = line(s, "other")
    {:ok, _} = Checks.check(batch, %{"lines" => [%{"key" => sugar.key}]}, ctx.user)
    assert {:error, {:invalid, %{base: [msg]}}} = Checks.remove(batch, sugar.key, ctx.user)
    assert msg =~ "is checked. Un-check it first."
    assert {:error, {:invalid, _}} = Checks.remove(batch, "dry_hop:99:x", ctx.user)
  end

  test "Remove the last open line of a step: the step checks itself off (L7)", ctx do
    batch = brewed!(ctx, 1, 1)
    s = Screen.build(batch, on(7))
    fdh = Enum.find(s.steps, &(&1.name == "FDH"))

    {:ok, r} = Checks.check(batch, %{"lines" => [%{"key" => line(s, "dry_hop").key}]}, ctx.user)
    assert r.stepped == []
    assert Repo.get!(RockcutApi.Production.Step, fdh.id).done_on == nil

    {:ok, r} = Checks.remove(batch, cryo(s).key, ctx.user)
    assert r.stepped == [fdh.id]
    assert Repo.get!(RockcutApi.Production.Step, fdh.id).done_on != nil
    assert Enum.find(Screen.build(batch, on(7)).steps, &(&1.id == fdh.id)).state == "done"
  end
end
