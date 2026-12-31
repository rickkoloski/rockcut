defmodule RockcutApi.Seeds.D72SeedsTest do
  @moduledoc """
  D72 Stop 5 (spec §14):

    * **The reseed:** the [SEED] batches with a recipe get planned pitch
      sources, one of each kind: a brink with a count (YB2), a yeast lot of
      pitchables ([SEED] SL-1) and none; setup twice gives the same. A check
      without Added at gets its checked at.
    * **`cleanup_temp/0`:** a `[TEST-TEMP]` batch's D72 rows go with it (the
      brew-day salt, the bittering answer, the pitch with its linked by, the
      planned source), and a `[SEED]` batch that planned a `[TEST-TEMP]` brink
      or lot keeps its row with the source cleared.
  """
  # Not async: seeds.exs runs the synthetic setup (global env reads).
  use RockcutApi.DataCase, async: false

  import Ecto.Query
  import ExUnit.CaptureIO

  alias RockcutApi.Brewing.{Batch, BrewTurn, IngredientLot}
  alias RockcutApi.Production.{BatchRecipeSalt, BrewTurnBitteringAnswer, BrewTurnCheck}
  alias RockcutApi.Production.{BrewTurnPitch, BrewTurns}
  alias RockcutApi.Recipes.Line
  alias RockcutApi.Seeds.Synthetic
  alias RockcutApi.Yeast.Brink

  @moduletag :capture_log

  defp seed!, do: capture_io(fn -> Code.eval_file("priv/repo/seeds.exs") end)

  defp planned do
    Repo.all(
      from(b in Batch,
        where:
          like(b.notes, "[SEED]%") and b.status == "planned" and is_nil(b.split_parent_id) and
            not is_nil(b.recipe_version_id),
        order_by: b.id,
        left_join: br in Brink,
        on: br.id == b.planned_yeast_brink_id,
        left_join: l in IngredientLot,
        on: l.id == b.planned_yeast_lot_id,
        select: {br.name, l.lot_number}
      )
    )
  end

  test "setup gives the [SEED] batches a brink, a lot and none; twice gives the same" do
    seed!()
    {:ok, _} = Synthetic.setup()
    first = planned()
    assert first == [{"YB2", nil}, {nil, "[SEED] SL-1"}, {nil, nil}]
    {:ok, _} = Synthetic.setup()
    assert planned() == first
  end

  test "the setup's Added at heal fills a check's missing Added at from its checked at" do
    seed!()
    {:ok, _} = Synthetic.setup()
    {batch, turn} = temp_batch!()
    check = check!(batch, turn)
    Repo.update_all(from(c in BrewTurnCheck, where: c.id == ^check.id), set: [added_at: nil])

    # The scenario_recipes stage runs it; a [SEED] recipe's rebuild would take this batch's checks.
    Synthetic.heal_added_at()
    c = Repo.get!(BrewTurnCheck, check.id)
    assert c.added_at == c.checked_at

    # D73 §4.4: on a turn entered later, no Added at is the answer, and stays.
    turn |> Ecto.Changeset.change(brew_date: Date.add(turn.brew_date, -2)) |> Repo.update!()
    Repo.update_all(from(c in BrewTurnCheck, where: c.id == ^check.id), set: [added_at: nil])
    Synthetic.heal_added_at()
    assert Repo.get!(BrewTurnCheck, check.id).added_at == nil
  end

  test "cleanup_temp removes a [TEST-TEMP] batch's D72 rows; a [SEED] batch keeps its row, its source cleared" do
    seed!()
    {:ok, _} = Synthetic.setup()
    {batch, turn} = temp_batch!()
    person = Repo.get_by!(RockcutApi.Accounts.User, email: "brewer1@rockcut-test.com")

    temp_brink = Repo.insert!(%Brink{name: "[TEST-TEMP] YB-plan"})
    seed_lot = Repo.get_by!(IngredientLot, lot_number: "[SEED] SL-1")

    temp_lot =
      Repo.insert!(%{
        seed_lot
        | id: nil,
          lot_number: "[TEST-TEMP] SL-x",
          movements: [],
          feature_values: []
      })

    batch =
      batch
      |> Batch.planned_source_changeset(%{planned_yeast_brink_id: temp_brink.id})
      |> Repo.update!()

    salt =
      Repo.insert!(%BatchRecipeSalt{
        batch_id: batch.id,
        recipe_version_id: batch.recipe_version_id,
        ingredient_id: seed_lot.ingredient_id,
        kettle_oz: Decimal.new(1),
        brew_turn_number: 1,
        kettle_timing: "kettle_fill"
      })

    line = Repo.one!(from(l in Line, where: l.version_id == ^batch.recipe_version_id, limit: 1))

    answer =
      Repo.insert!(%BrewTurnBitteringAnswer{
        brew_turn_id: turn.id,
        recipe_line_id: line.id,
        answer: "no",
        by_id: person.id,
        at: DateTime.utc_now(:second)
      })

    pitch =
      Repo.insert!(%BrewTurnPitch{
        brew_turn_id: turn.id,
        batch_id: batch.id,
        source: "none",
        lb: Decimal.new(20),
        pitched_on: Date.utc_today(),
        pitched_by_id: person.id,
        linked_by_id: person.id,
        linked_at: DateTime.utc_now(:second)
      })

    check = check!(batch, turn)

    # The [SEED] batches plan the [TEST-TEMP] brink and lot.
    [seed_a, seed_b | _] =
      Repo.all(
        from(b in Batch,
          where: like(b.notes, "[SEED]%") and not is_nil(b.recipe_version_id),
          order_by: b.id
        )
      )

    for {b, attrs} <- [
          {seed_a, %{planned_yeast_brink_id: temp_brink.id, planned_yeast_lot_id: nil}},
          {seed_b, %{planned_yeast_lot_id: temp_lot.id, planned_yeast_brink_id: nil}}
        ] do
      Repo.get!(Batch, b.id) |> Batch.planned_source_changeset(attrs) |> Repo.update!()
    end

    :ok = Synthetic.cleanup_temp()

    refute Repo.get(Batch, batch.id)
    refute Repo.get(BrewTurn, turn.id)
    refute Repo.get(BatchRecipeSalt, salt.id)
    refute Repo.get(BrewTurnBitteringAnswer, answer.id)
    refute Repo.get(BrewTurnPitch, pitch.id)
    refute Repo.get(BrewTurnCheck, check.id)
    refute Repo.get(Brink, temp_brink.id)
    refute Repo.get(IngredientLot, temp_lot.id)

    a = Repo.get!(Batch, seed_a.id)
    b = Repo.get!(Batch, seed_b.id)
    assert is_nil(a.planned_yeast_brink_id) and is_nil(b.planned_yeast_lot_id)
  end

  # A [TEST-TEMP] batch on the first [SEED] batch's recipe, one turn, started.
  defp temp_batch! do
    seed =
      Repo.one!(
        from(b in Batch,
          where: like(b.notes, "[SEED]%") and not is_nil(b.recipe_version_id),
          order_by: b.id,
          limit: 1
        )
      )

    batch =
      Repo.insert!(%Batch{
        brand_id: seed.brand_id,
        template_id: seed.template_id,
        status: "planned",
        volume_bbl: seed.volume_bbl,
        recipe_version_id: seed.recipe_version_id,
        turns: 1,
        notes: "[TEST-TEMP] D72 cleanup"
      })

    BrewTurns.sync!(batch)

    person = Repo.get_by!(RockcutApi.Accounts.User, email: "brewer1@rockcut-test.com")
    {:ok, _} = RockcutApi.Production.BrewDay.start_turn(batch, 1, %{}, person)
    {Repo.get!(Batch, batch.id), Repo.get_by!(BrewTurn, batch_id: batch.id, turn_number: 1)}
  end

  # A check on the turn's first grist line (no stock drawn: Source needed).
  defp check!(batch, turn) do
    person = Repo.get_by!(RockcutApi.Accounts.User, email: "brewer1@rockcut-test.com")
    {_r, lines, _} = RockcutApi.Production.BrewDay.turn_lines(batch, turn)
    line = Enum.find(lines, &(&1.section == "grist"))

    {:ok, %{check: c}} =
      RockcutApi.Production.BrewDay.check(
        batch,
        1,
        %{line_id: line.batch_line_id, amount: "1", source_needed: true},
        person
      )

    c
  end
end
