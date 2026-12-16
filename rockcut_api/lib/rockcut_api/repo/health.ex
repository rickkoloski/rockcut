defmodule RockcutApi.Repo.Health do
  @moduledoc """
  D66 Stop 0 (task 3856): repo telemetry and SQLite health, logged only (no
  admin view, spec L20).

  * A `:telemetry` handler on `[:rockcut_api, :repo, :query]` keeps each
    query's `queue_time` and `total_time` (µs) by source (the table, or
    `"-"`) and command (`select`, `insert`, …) in an ETS table, and counts
    the queries refused with `SQLITE_BUSY` / "database is locked".
  * Every `interval_ms` (15 minutes by default) one `:info` line: the
    database's size (`page_count × page_size`), the `-wal` file's size,
    `PRAGMA busy_timeout`, a **passive** checkpoint's result (`busy`, `log`,
    `checkpointed` pages; never `TRUNCATE`, which takes the write lock), the
    busy count, and p95 / p99 of queue and total time per source and command
    over the rolling window (`window_ms`, the interval by default). Samples
    older than the window are dropped at each report and once a minute.

  No params, SQL text, or user data in the line or the table: only table
  names, commands, and times.

  Config: `config :rockcut_api, RockcutApi.Repo.Health, enabled: true,
  interval_ms: 900_000, window_ms: 900_000, top: 12` (`enabled: false` in
  test; `REPO_HEALTH_INTERVAL_MS` overrides the interval in a release).
  """
  use GenServer
  require Logger

  @table :rockcut_repo_health
  @handler "rockcut-repo-health"
  @prune_ms 60_000
  @default_interval 900_000

  ## Start-up

  def start_link(opts), do: GenServer.start_link(__MODULE__, opts, name: __MODULE__)

  @impl true
  def init(_opts) do
    if enabled?() do
      new_table()
      :telemetry.attach(@handler, [:rockcut_api, :repo, :query], &__MODULE__.handle_query/4, nil)
      Process.send_after(self(), :report, interval())
      Process.send_after(self(), :prune, @prune_ms)
      {:ok, %{}}
    else
      :ignore
    end
  end

  @impl true
  def handle_info(:report, state) do
    try do
      Logger.info(line(report()))
    rescue
      e -> Logger.warning("repo_health failed: #{Exception.message(e)}")
    end

    Process.send_after(self(), :report, interval())
    {:noreply, state}
  end

  def handle_info(:prune, state) do
    prune(now_ms() - window())
    Process.send_after(self(), :prune, @prune_ms)
    {:noreply, state}
  end

  @impl true
  def terminate(_reason, _state), do: :telemetry.detach(@handler)

  @doc "A public ETS table for the samples (the GenServer owns it; tests make their own)."
  def new_table do
    :ets.new(@table, [:named_table, :public, :duplicate_bag, write_concurrency: true])
  end

  def enabled?, do: Keyword.get(config(), :enabled, true)
  defp interval, do: Keyword.get(config(), :interval_ms, @default_interval)
  defp window, do: Keyword.get(config(), :window_ms, interval())
  defp top, do: Keyword.get(config(), :top, 12)
  defp config, do: Application.get_env(:rockcut_api, __MODULE__, [])

  ## The handler (in the querying process: cheap, never raises)

  @doc false
  def handle_query(_event, measurements, metadata, _config) do
    if :ets.whereis(@table) != :undefined do
      key = {to_string(metadata[:source] || "-"), command(metadata)}
      queue = us(measurements[:queue_time])
      total = us(measurements[:total_time])
      :ets.insert(@table, {:sample, now_ms(), key, queue, total})
      if busy?(metadata[:result]), do: :ets.insert(@table, {:busy, now_ms()})
    end

    :ok
  rescue
    _ -> :ok
  end

  defp command(%{result: {:ok, %{command: c}}}) when is_atom(c) and not is_nil(c),
    do: Atom.to_string(c)

  defp command(%{query: q}) when is_binary(q) do
    case Regex.run(~r/^\s*(\w+)/, q) do
      [_, word] -> String.downcase(word)
      _ -> "-"
    end
  end

  defp command(_), do: "-"

  @doc "Whether a query's result is SQLite's busy refusal."
  def busy?({:error, %{message: m}}) when is_binary(m),
    do:
      String.contains?(String.downcase(m), [
        "database is locked",
        "database is busy",
        "sqlite_busy"
      ])

  def busy?(_), do: false

  defp us(nil), do: nil
  defp us(native), do: System.convert_time_unit(native, :native, :microsecond)

  defp now_ms, do: System.monotonic_time(:millisecond)

  ## The window

  @doc "Drop samples and busy marks older than `cutoff` (monotonic ms)."
  def prune(cutoff) do
    if :ets.whereis(@table) != :undefined do
      :ets.select_delete(@table, [
        {{:sample, :"$1", :_, :_, :_}, [{:<, :"$1", cutoff}], [true]},
        {{:busy, :"$1"}, [{:<, :"$1", cutoff}], [true]}
      ])
    end

    :ok
  end

  @doc """
  The window's stats from `samples` (`[{at_ms, {source, command}, queue_us,
  total_us}]`) and `busy` marks (`[at_ms]`), those at or after `cutoff` only:
  `%{queries, busy, by: [%{source, command, count, queue_p95, queue_p99,
  total_p95, total_p99}]}` (µs; nil without a measurement), busiest first,
  at most `top`.
  """
  def stats(samples, busy, cutoff, top \\ 12) do
    kept = Enum.filter(samples, fn {at, _, _, _} -> at >= cutoff end)

    by =
      kept
      |> Enum.group_by(fn {_, key, _, _} -> key end)
      |> Enum.map(fn {{source, command}, rows} ->
        queue = rows |> Enum.map(&elem(&1, 2)) |> Enum.reject(&is_nil/1)
        total = rows |> Enum.map(&elem(&1, 3)) |> Enum.reject(&is_nil/1)

        %{
          source: source,
          command: command,
          count: length(rows),
          queue_p95: percentile(queue, 95),
          queue_p99: percentile(queue, 99),
          total_p95: percentile(total, 95),
          total_p99: percentile(total, 99)
        }
      end)
      |> Enum.sort_by(&{-&1.count, &1.source, &1.command})
      |> Enum.take(top)

    %{queries: length(kept), busy: Enum.count(busy, &(&1 >= cutoff)), by: by}
  end

  @doc "The nearest-rank percentile `p` of `values` (nil when empty)."
  def percentile([], _p), do: nil

  def percentile(values, p) do
    sorted = Enum.sort(values)
    rank = max(ceil(p / 100 * length(sorted)), 1)
    Enum.at(sorted, rank - 1)
  end

  ## The report

  @doc "The report now: the window's stats and the database's health."
  def report do
    cutoff = now_ms() - window()
    prune(cutoff)
    rows = :ets.match_object(@table, {:sample, :_, :_, :_, :_})
    samples = for {:sample, at, key, q, t} <- rows, do: {at, key, q, t}
    busy = for {:busy, at} <- :ets.match_object(@table, {:busy, :_}), do: at
    Map.merge(stats(samples, busy, cutoff, top()), sqlite())
  end

  @doc "The SQLite side: sizes, busy_timeout, and a passive checkpoint."
  def sqlite do
    page_count = pragma("page_count")
    page_size = pragma("page_size")
    db = RockcutApi.Repo.config()[:database]

    wal =
      case db && File.stat(db <> "-wal") do
        {:ok, %{size: size}} -> size
        _ -> 0
      end

    checkpoint =
      case RockcutApi.Repo.query("PRAGMA wal_checkpoint(PASSIVE)", [], log: false) do
        {:ok, %{rows: [[busy, log, done]]}} -> %{busy: busy, log: log, checkpointed: done}
        _ -> nil
      end

    %{
      db_bytes: page_count && page_size && page_count * page_size,
      wal_bytes: wal,
      busy_timeout_ms: pragma("busy_timeout"),
      checkpoint: checkpoint
    }
  end

  defp pragma(name) do
    case RockcutApi.Repo.query("PRAGMA #{name}", [], log: false) do
      {:ok, %{rows: [[v | _] | _]}} -> v
      _ -> nil
    end
  end

  @doc """
  The log line: `repo_health db_bytes=… wal_bytes=… busy_timeout_ms=…
  checkpoint=busy:0,log:4,checkpointed:4 busy=0 queries=120 | <source>
  <command> n=… queue_p95=… queue_p99=… total_p95=… total_p99=…; …`
  (times in ms, 1 decimal).
  """
  def line(r) do
    head =
      [
        "repo_health",
        "db_bytes=#{v(r.db_bytes)}",
        "wal_bytes=#{v(r.wal_bytes)}",
        "busy_timeout_ms=#{v(r.busy_timeout_ms)}",
        "checkpoint=#{checkpoint(r.checkpoint)}",
        "busy=#{r.busy}",
        "queries=#{r.queries}"
      ]
      |> Enum.join(" ")

    case r.by do
      [] ->
        head

      by ->
        rows =
          Enum.map_join(by, "; ", fn s ->
            "#{s.source} #{s.command} n=#{s.count} queue_p95=#{ms(s.queue_p95)} " <>
              "queue_p99=#{ms(s.queue_p99)} total_p95=#{ms(s.total_p95)} total_p99=#{ms(s.total_p99)}"
          end)

        head <> " | " <> rows
    end
  end

  defp checkpoint(%{busy: b, log: l, checkpointed: c}), do: "busy:#{b},log:#{l},checkpointed:#{c}"
  defp checkpoint(_), do: "-"

  defp v(nil), do: "-"
  defp v(n), do: n

  defp ms(nil), do: "-"
  defp ms(us), do: :erlang.float_to_binary(us / 1000, decimals: 1)
end
