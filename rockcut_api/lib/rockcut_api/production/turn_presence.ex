defmodule RockcutApi.Production.TurnPresence do
  @moduledoc """
  D72 Stop 1 (spec §9, L12): who else is on a brew turn. Each read of the
  turn screen (`BrewDayController.show/2` and every write's answer) records
  the reader, a person or a device, with the time; `seen/3` answers the
  others who read the same turn in the last 60 s (`window_ms`), never the
  reader. The header shows them as "also here: …".

  Kept in memory only (no migration): an ETS table owned by this process,
  keyed by `{turn_key, {kind, user_id}}`, where `turn_key` is
  `{batch_id, turn_number}` (a turn not started has no row yet). Per API
  machine and empty after a restart, which is fine while prod runs one
  machine (D28), as `Recipes.RemovedLines`. Old rows are swept on each read
  and once a minute, so the table stays small.
  """
  use GenServer

  @table __MODULE__
  @window_ms 60_000

  def start_link(_opts), do: GenServer.start_link(__MODULE__, :ok, name: __MODULE__)

  @doc "How long a reader counts as here (ms); `config :rockcut_api, #{inspect(__MODULE__)}, window_ms:`."
  def window_ms,
    do: Application.get_env(:rockcut_api, __MODULE__, []) |> Keyword.get(:window_ms, @window_ms)

  @doc """
  Records `reader` (a `%User{}`, person or device) on `turn_key` and answers
  the others seen on it within the window, oldest first:
  `[%{id, name, kind}]`, `kind` `"person"` or `"device"`.
  """
  def seen(turn_key, reader, now \\ now()) do
    sweep(now)
    me = {kind(reader), reader.id}
    :ets.insert(@table, {{turn_key, me}, reader.name, now})

    :ets.match_object(@table, {{turn_key, :_}, :_, :_})
    |> Enum.reject(fn {{_, who}, _, _} -> who == me end)
    |> Enum.filter(fn {_, _, at} -> now - at <= window_ms() end)
    |> Enum.sort_by(fn {_, _, at} -> at end)
    |> Enum.map(fn {{_, {k, id}}, name, _} -> %{id: id, name: name, kind: k} end)
  rescue
    # No table (a server code-reloaded without its new child): nobody else shown.
    ArgumentError -> []
  end

  # authz-boundary: data invariant (a label for "also here", not an access decision)
  defp kind(%{kind: "device"}), do: "device"
  defp kind(_), do: "person"

  defp sweep(now) do
    :ets.select_delete(@table, [{{:_, :_, :"$1"}, [{:<, :"$1", now - window_ms()}], [true]}])
  end

  defp now, do: System.monotonic_time(:millisecond)

  @impl true
  def init(:ok) do
    :ets.new(@table, [:named_table, :public, :set, write_concurrency: true])
    schedule()
    {:ok, nil}
  end

  @impl true
  def handle_info(:sweep, state) do
    sweep(now())
    schedule()
    {:noreply, state}
  end

  defp schedule, do: Process.send_after(self(), :sweep, @window_ms)
end
