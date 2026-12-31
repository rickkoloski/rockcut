defmodule RockcutApiWeb.RequestTiming do
  @moduledoc """
  D74 (spec §3.1): one JSON line per API request, for finding where DEV's time
  goes. On when `config :rockcut_api, :request_timing` is true (local dev and
  DEV; off in prod and test; `REQUEST_TIMING=1|0` overrides in a release).

  Built like `RockcutApi.Production.ReadTiming`: telemetry handlers attached
  once at start-up, the numbers kept in the request's own process dictionary
  (under its own key, so the two never touch each other's), and nothing in the
  line but timings and names:

      {"at", "method", "route", "status", "ms", "db_ms", "queue_ms", "queries",
       "slowest", "error", "test", "request_id"}

  - `at` is when the request started (UTC, ms); `ms` the whole request, from
    `Plug.Telemetry` to the response; `route` the router's pattern
    (`/api/batches/:id`), or null when nothing matched (a CORS preflight, a 404).
  - `db_ms`, `queue_ms`, `queries`: Ecto's `query_time` and `queue_time` summed
    over the queries the request's process ran (a `Task` it starts isn't
    counted); `slowest` is the source (table) of the slowest query, or `begin`,
    `commit` or `rollback` for those.
  - `error`: `database_locked`, `dropped_from_queue` or `connection_error`
    when a query failed that way (whether or not the request raised), else the
    exception's module when the request raised, else null.
  - `test`: the `x-e2e-test` header when it looks like `spec/path.ts:123`,
    else null.

  Never a path, params, query string, body, header (but the test tag), user or
  token. Lines go to `RockcutApiWeb.RequestTiming.Writer`, which owns the file;
  a request never waits for it.
  """

  alias RockcutApiWeb.RequestTiming.Writer

  @key {__MODULE__, :acc}
  @handler "rockcut-request-timing"
  @tag_header "x-e2e-test"
  @tag_shape ~r/^[\w.\/-]+:\d+$/

  @events [
    [:phoenix, :endpoint, :start],
    [:phoenix, :endpoint, :stop],
    [:phoenix, :router_dispatch, :start],
    [:phoenix, :router_dispatch, :exception],
    [:phoenix, :error_rendered],
    [:rockcut_api, :repo, :query]
  ]

  def enabled?, do: Application.get_env(:rockcut_api, :request_timing, false) == true

  @doc "The writer, when on (for the application's children); none when off."
  def children, do: if(enabled?(), do: [Writer], else: [])

  @doc "Attach the handlers (once, at start-up; a no-op when off)."
  def attach do
    if enabled?() do
      :telemetry.attach_many(@handler, @events, &__MODULE__.handle_event/4, nil)
    end

    :ok
  end

  @doc false
  def detach, do: :telemetry.detach(@handler)

  @doc false
  # A handler that raises is detached by :telemetry, so nothing here may.
  def handle_event(event, measurements, meta, _config) do
    event(event, measurements, meta)
  rescue
    _ -> :ok
  end

  defp event([:phoenix, :endpoint, :start], _m, %{conn: conn}) do
    Process.put(@key, %{
      t0: System.monotonic_time(),
      at: DateTime.utc_now(),
      method: conn.method,
      route: nil,
      request_id: request_id(conn),
      test: test_tag(conn),
      db: 0,
      queue: 0,
      queries: 0,
      slowest: nil,
      error: nil
    })
  end

  defp event([:phoenix, :router_dispatch, :start], _m, meta) do
    update(fn acc -> %{acc | route: meta[:route]} end)
  end

  defp event([:phoenix, :router_dispatch, :exception], _m, meta) do
    update(fn acc -> %{acc | error: acc.error || error_kind(meta[:kind], meta[:reason])} end)
  end

  defp event([:rockcut_api, :repo, :query], m, meta) do
    update(fn acc ->
      query = m[:query_time] || 0

      slowest =
        case acc.slowest do
          {t, _} when t >= query -> acc.slowest
          _ -> {query, source(meta)}
        end

      %{
        acc
        | db: acc.db + query,
          queue: acc.queue + (m[:queue_time] || 0),
          queries: acc.queries + 1,
          slowest: slowest,
          error: acc.error || db_error(meta[:result])
      }
    end)
  end

  # The response went out: the usual end of a request.
  defp event([:phoenix, :endpoint, :stop], m, %{conn: conn}) do
    finish(conn.status, m[:duration])
  end

  # A raise rendered as an error page. When the raise was inside the router the
  # endpoint's stop has already written the line; when it was before (a parser),
  # this is the only end the request gets.
  defp event([:phoenix, :error_rendered], _m, meta) do
    update(fn acc -> %{acc | error: acc.error || error_kind(meta[:kind], meta[:reason])} end)
    finish(meta[:status], nil)
  end

  defp event(_event, _m, _meta), do: :ok

  defp update(fun) do
    case Process.get(@key) do
      nil -> :ok
      acc -> Process.put(@key, fun.(acc))
    end
  end

  defp finish(status, duration) do
    case Process.delete(@key) do
      nil ->
        :ok

      acc ->
        duration = duration || System.monotonic_time() - acc.t0

        line =
          Jason.OrderedObject.new([
            {"at", DateTime.to_iso8601(DateTime.truncate(acc.at, :millisecond))},
            {"method", acc.method},
            {"route", acc.route},
            {"status", status},
            {"ms", ms(duration)},
            {"db_ms", ms(acc.db)},
            {"queue_ms", ms(acc.queue)},
            {"queries", acc.queries},
            {"slowest", with({_, s} <- acc.slowest, do: s)},
            {"error", acc.error},
            {"test", acc.test},
            {"request_id", acc.request_id}
          ])

        Writer.write([Jason.encode_to_iodata!(line), ?\n])
    end
  end

  defp request_id(conn) do
    case Plug.Conn.get_resp_header(conn, "x-request-id") do
      [id | _] -> id
      _ -> nil
    end
  end

  defp test_tag(conn) do
    case Plug.Conn.get_req_header(conn, @tag_header) do
      [tag | _] when byte_size(tag) <= 300 -> if Regex.match?(@tag_shape, tag), do: tag
      _ -> nil
    end
  end

  defp source(meta) do
    case meta[:source] do
      s when is_binary(s) ->
        s

      _ ->
        case meta[:query] do
          q when is_binary(q) ->
            case q |> String.trim_leading() |> String.downcase() do
              "begin" <> _ -> "begin"
              "commit" <> _ -> "commit"
              "rollback" <> _ -> "rollback"
              _ -> nil
            end

          _ ->
            nil
        end
    end
  end

  defp db_error({:error, e}), do: connection_error(e)
  defp db_error(_), do: nil

  defp error_kind(_kind, %Plug.Conn.WrapperError{reason: reason}), do: error_kind(:error, reason)

  defp error_kind(:error, %{__exception__: true, __struct__: mod} = e),
    do: connection_error(e) || inspect(mod)

  defp error_kind(kind, _reason) when kind in [:throw, :exit], do: Atom.to_string(kind)
  defp error_kind(_kind, _reason), do: "error"

  # The errors that point at the single connection (spec §3.1).
  defp connection_error(%{__exception__: true, __struct__: mod} = e) do
    message = Exception.message(e)

    cond do
      message =~ "database is locked" -> "database_locked"
      message =~ "dropped from queue" -> "dropped_from_queue"
      mod == DBConnection.ConnectionError -> "connection_error"
      true -> nil
    end
  rescue
    _ -> nil
  end

  defp connection_error(_), do: nil

  defp ms(native) when is_integer(native),
    do: Float.round(System.convert_time_unit(native, :native, :microsecond) / 1000, 1)

  defp ms(_), do: 0.0
end
