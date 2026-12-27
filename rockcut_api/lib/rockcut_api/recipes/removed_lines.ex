defmodule RockcutApi.Recipes.RemovedLines do
  @moduledoc """
  D68 Stop 7c (gap 27): the lines just removed from a draft, so Undo can put
  one back as it was even when its product (or hop variety + form) has gone
  inactive. A removal is remembered by `{version_id, line_id}` with the
  line's section, product, ingredient and form, for the editor's 10 s Undo
  plus a margin (`window_ms`, 60 s). `match?/4` accepts a restore only for that
  same line on the same draft, in the same section with the same product
  (or hop variety and form); `forget/2` once it's saved, so only once (Stop
  7d, gap 29: a refused attempt leaves the record). Anything else is a plain
  add.

  The table is per API machine and resets on restart (a restart inside the
  minute turns that Undo into a plain add): fine while prod runs one machine
  (D28), as `Devices.PairingRateLimiter`. Old rows are swept on each removal,
  so the table stays small.
  """
  use GenServer

  @table __MODULE__
  @window_ms 60_000

  def start_link(_opts), do: GenServer.start_link(__MODULE__, :ok, name: __MODULE__)

  @doc "How long a removed line can be restored (ms); `config :rockcut_api, #{inspect(__MODULE__)}, window_ms:`."
  def window_ms,
    do: Application.get_env(:rockcut_api, __MODULE__, []) |> Keyword.get(:window_ms, @window_ms)

  @doc "Remember a line just removed from its draft."
  def remember(line, now \\ now()) do
    :ets.select_delete(@table, [{{:_, :_, :"$1"}, [{:<, :"$1", now - window_ms()}], [true]}])
    :ets.insert(@table, {{line.version_id, line.id}, what(line), now})
    :ok
  rescue
    # No table (a server code-reloaded without its new child): nothing to
    # restore from, so Undo is a plain add; the removal itself stands.
    ArgumentError -> :ok
  end

  @doc """
  Whether `attrs` (a restore's body) is the line `line_id` removed from
  `version_id`: same section and product (or hop variety and form), within
  the window. Stop 7d (gap 29): looking doesn't use the record up; only a
  restore that's saved does (`forget/2`), so a refused attempt leaves it.
  """
  def match?(version_id, line_id, attrs, now \\ now()) do
    case :ets.lookup(@table, {version_id, line_id}) do
      [{_key, what, at}] -> now - at <= window_ms() and what == what(attrs)
      [] -> false
    end
  rescue
    ArgumentError -> false
  end

  @doc "A restore of `line_id` on `version_id` was saved: it can't be restored again."
  def forget(version_id, line_id) do
    :ets.delete(@table, {version_id, line_id})
    :ok
  rescue
    ArgumentError -> :ok
  end

  # What the line is: its section and product, or a hop's section, variety
  # and form (a hop line has no product).
  defp what(%{} = l) do
    get = fn k -> Map.get(l, k) || Map.get(l, to_string(k)) end
    section = to_string(get.(:section))

    case id(get.(:product_id)) do
      nil -> {section, :hop, id(get.(:ingredient_id)), get.(:form) && to_string(get.(:form))}
      product -> {section, product}
    end
  end

  defp id(v), do: RockcutApi.Ids.parse(v)

  defp now, do: System.monotonic_time(:millisecond)

  @impl true
  def init(:ok) do
    :ets.new(@table, [:named_table, :public, :set, write_concurrency: true])
    {:ok, nil}
  end
end
