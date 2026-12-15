defmodule RockcutApi.Production.ReadTiming do
  @moduledoc """
  D67 Stop 0: where the schedule read's time goes, by part. On when
  `config :rockcut_api, :schedule_timing` is true (dev and DEV; off in prod
  and test; `SCHEDULE_TIMING=1|0` overrides in a release).

  Per request, in the request's own process: `start/0`, then `part/2`
  around each piece (`Schedule.read/3` names its queries and passes;
  the controller names `json` and `encode`). Ecto's query events are
  counted under the part that ran them, so the queries show as a group and
  the slowest few by name. `finish/1` logs one `:info` line and returns
  the `Server-Timing` header value. Nothing in the line but the date range,
  counts, and milliseconds: no params, tokens, or user data.

  When off, `part/2` only calls its function.
  """

  require Logger

  @key {__MODULE__, :acc}
  @handler "rockcut-schedule-read-timing"

  def enabled?, do: Application.get_env(:rockcut_api, :schedule_timing, false) == true

  @doc "Attach the Ecto query handler (once, at start-up; a no-op when off)."
  def attach do
    if enabled?() do
      :telemetry.attach(@handler, [:rockcut_api, :repo, :query], &__MODULE__.handle_query/4, nil)
    end

    :ok
  end

  @doc "Begin timing this request's read; `label` starts its log line."
  def start(label \\ "schedule_read") do
    if enabled?() do
      Process.put(@key, %{label: label, t0: now(), part: nil, parts: [], queries: []})
    end

    :ok
  end

  @doc "Run `fun` as part `name`: its time, and the queries it ran."
  def part(name, fun) do
    case Process.get(@key) do
      nil ->
        fun.()

      acc ->
        outer = acc.part
        Process.put(@key, %{acc | part: name})
        t = now()
        result = fun.()
        ms = ms(now() - t)

        Process.put(@key, %{
          Process.get(@key)
          | part: outer,
            parts: [{name, ms, outer} | Process.get(@key).parts]
        })

        result
    end
  end

  @doc false
  def handle_query(_event, measurements, meta, _config) do
    case Process.get(@key) do
      nil ->
        :ok

      acc ->
        total = (measurements[:total_time] || measurements[:query_time] || 0) |> ms()
        q = {acc.part || :other, meta[:source] || "?", total}
        Process.put(@key, %{acc | queries: [q | acc.queries]})
    end
  end

  @doc "Drop this request's timing without a line (a refused read)."
  def discard do
    Process.delete(@key)
    :ok
  end

  @doc """
  Log the line and return the `Server-Timing` value (nil when off).
  `info` is the range and counts: `%{from:, to:}` and any counts (`batches:` …).
  """
  def finish(info) do
    case Process.delete(@key) do
      nil ->
        nil

      acc ->
        total = ms(now() - acc.t0)
        parts = Enum.reverse(acc.parts)
        top = for {name, ms, nil} <- parts, do: {name, ms}
        q_ms = acc.queries |> Enum.map(&elem(&1, 2)) |> Enum.sum()

        by_part =
          acc.queries
          |> Enum.group_by(&elem(&1, 0))
          |> Enum.map(fn {name, qs} ->
            {name, length(qs), qs |> Enum.map(&elem(&1, 2)) |> Enum.sum()}
          end)
          |> Enum.sort_by(&(-elem(&1, 2)))

        slow =
          by_part |> Enum.take(5) |> Enum.map_join(" ", fn {n, c, m} -> "#{n}=#{r(m)}ms/#{c}" end)

        cpu =
          parts
          |> Enum.reject(&(elem(&1, 2) == nil))
          |> Enum.map_join(" ", fn {n, m, _} -> "#{n}=#{r(m)}" end)

        Logger.info(
          "#{acc.label} from=#{info[:from]} to=#{info[:to]} " <>
            Enum.map_join(Enum.sort(Map.drop(info, [:from, :to])), "", fn {k, v} ->
              "#{k}=#{v} "
            end) <>
            "total=#{r(total)}ms " <>
            Enum.map_join(top, " ", fn {n, m} -> "#{n}=#{r(m)}ms" end) <>
            " queries=#{r(q_ms)}ms/#{length(acc.queries)} slowest=[#{slow}] parts=[#{cpu}]"
        )

        [{"total", total}, {"db", q_ms} | top]
        |> Enum.map_join(", ", fn {n, m} -> "#{n};dur=#{r(m)}" end)
    end
  end

  defp now, do: System.monotonic_time()
  defp ms(native), do: System.convert_time_unit(native, :native, :microsecond) / 1000
  defp r(ms), do: :erlang.float_to_binary(ms / 1, decimals: 1)
end
