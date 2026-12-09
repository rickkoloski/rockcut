defmodule RockcutApi.Production.ScheduleReadConsistencyTest do
  @moduledoc """
  D71 (probe 9, Matt): `Schedule.load/3` reads batches, vessels and steps in
  separate queries. On one SQLite connection another request's write can run
  between two of them; a planned batch deleted after the vessels read and
  before the steps read came back with vessels and no steps, its part had no
  start, and `Flags.overlaps/2` raised (a 500 at GET /api/production/schedule).
  The load now reads in one transaction, so a write waits for it.

  The interleaving is forced: a telemetry handler on the repo's queries starts
  the delete in another process right after the `batch_vessels` read and gives
  it a moment to run before the read goes on.
  """
  use RockcutApi.DataCase, async: false

  import RockcutApi.ProductionFixtures

  alias RockcutApi.Brewing.Batch
  alias RockcutApi.Production.{Batches, Schedule}

  @today ~D[2026-10-21]
  @handler "d71-schedule-read-consistency"

  defp load, do: Schedule.load(Date.add(@today, -30), Date.add(@today, 60), @today)

  # While `load/0` runs: after its vessels read, another process deletes `batch`
  # (steps, links and vessels in one commit), and the read waits up to 300 ms for it.
  defp deleting_mid_read(batch, fun) do
    me = self()

    :telemetry.attach(
      @handler,
      [:rockcut_api, :repo, :query],
      fn _event, _measurements, meta, _config ->
        if self() == me and Map.get(meta, :source) == "batch_vessels" and !Process.get(@handler) do
          Process.put(@handler, true)

          task =
            Task.async(fn ->
              {:ok, _} = Batches.delete_planned(Repo.get!(Batch, batch.id))
              :deleted
            end)

          send(me, {:delete_task, task})
          Task.yield(task, 300)
        end
      end,
      nil
    )

    try do
      fun.()
    after
      :telemetry.detach(@handler)
    end
  end

  test "a planned batch deleted in the middle of the read: the schedule still loads, before or after the delete" do
    tank = tank!("FV read")

    batch =
      plan!(brand!("Read"), ale_template!("Read ale"), Date.add(@today, 3), %{
        "tank_ids" => [tank.id]
      })

    assert {:ok, sched} = deleting_mid_read(batch, &load/0)
    assert_received {:delete_task, task}
    assert Task.await(task) == :deleted

    # One moment: the batch is either whole (read before the delete) or gone.
    case Enum.find(sched.batches, &(&1.batch.id == batch.id)) do
      nil -> :ok
      entry -> assert entry.steps != [] and Enum.map(entry.vessels, & &1.tank_id) == [tank.id]
    end

    refute Repo.get(Batch, batch.id)
    assert {:ok, after_delete} = load()
    refute Enum.any?(after_delete.batches, &(&1.batch.id == batch.id))
  end

  test "the range check is unchanged" do
    assert {:error, :range_invalid} = Schedule.load(@today, Date.add(@today, 2), @today)
  end
end
