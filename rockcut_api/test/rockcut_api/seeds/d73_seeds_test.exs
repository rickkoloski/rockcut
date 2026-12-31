defmodule RockcutApi.Seeds.D73SeedsTest do
  @moduledoc """
  D73 Stop 2 (plan, "Risks"): no turn in the sample data was entered later,
  and each finished one has the same IBU for every hop as before D73, when a
  check always counted from its Added at, else from when it was checked.
  """
  # Not async: seeds.exs runs the synthetic setup (global env reads).
  use RockcutApi.DataCase, async: false

  import Ecto.Query
  import ExUnit.CaptureIO

  alias RockcutApi.Brewing.{Batch, BrewTurn}
  alias RockcutApi.Production.{BrewDay, BrewTurnCheck, TurnCalc, TurnTimes}
  alias RockcutApi.Seeds.Synthetic

  @moduletag :capture_log

  test "the seeded finished turns: the same IBU as before, with and without an Added at" do
    capture_io(fn -> Code.eval_file("priv/repo/seeds.exs") end)
    {:ok, _} = Synthetic.setup()

    turns = Repo.all(from(t in BrewTurn, where: t.status == "finished"))
    assert turns != []
    refute Enum.any?(turns, &TurnTimes.entered_later?/1)

    with_time = Enum.map(turns, &hops/1)
    assert Enum.any?(with_time, fn {now, _} -> map_size(now) > 0 end)
    for {now, before} <- with_time, do: assert(now == before)

    # As from before Added at.
    Repo.update_all(BrewTurnCheck, set: [added_at: nil])
    for {now, before} <- Enum.map(turns, &hops/1), do: assert(now == before)
  end

  # {the turn's hops now, and with the rule before D73 written into the checks}
  defp hops(turn) do
    batch = Repo.get!(Batch, turn.batch_id)
    {_read, lines, _salts} = BrewDay.turn_lines(batch, turn)
    readings = TurnCalc.readings(turn.id)

    before =
      for l <- lines do
        if l.check,
          do: %{l | check: %{l.check | added_at: l.check.added_at || l.check.checked_at}},
          else: l
      end

    {TurnCalc.build(batch, turn, lines, readings).hops,
     TurnCalc.build(batch, turn, before, readings).hops}
  end
end
