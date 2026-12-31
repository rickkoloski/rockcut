defmodule RockcutApiWeb.RequestTimingTest do
  # D74 (spec §3.1, G1 and G3): one JSON line per API request, behind one
  # switch. Off in test and prod config; on in a test, a request with params,
  # a bearer token, a JSON body and a tag writes only the allowed fields.
  use RockcutApiWeb.ConnCase, async: false

  import ExUnit.CaptureLog
  import RockcutApi.PersonaFixtures

  alias RockcutApiWeb.RequestTiming
  alias RockcutApiWeb.RequestTiming.Writer

  @fields ~w(at method route status ms db_ms queue_ms queries slowest error test request_id)
  @tag_header "x-e2e-test"

  defp tmp_path(name) do
    dir =
      Path.join(System.tmp_dir!(), "rockcut-request-timing-#{System.unique_integer([:positive])}")

    File.mkdir_p!(dir)
    on_exit(fn -> File.rm_rf!(dir) end)
    Path.join(dir, name)
  end

  defp turn_on(opts) do
    Application.put_env(:rockcut_api, :request_timing, true)
    start_supervised!({Writer, opts})
    RequestTiming.attach()

    on_exit(fn ->
      RequestTiming.detach()
      Application.put_env(:rockcut_api, :request_timing, false)
    end)
  end

  # Other async tests' requests can land in the file too: pick this request's line.
  defp line_for(path, conn) do
    Writer.flush()
    [id] = get_resp_header(conn, "x-request-id")

    path
    |> File.read!()
    |> String.split("\n", trim: true)
    |> Enum.map(&{&1, Jason.decode!(&1)})
    |> Enum.filter(fn {_raw, l} -> l["request_id"] == id end)
  end

  test "off in the test config: no writer, no handlers, no file" do
    assert Application.get_env(:rockcut_api, :request_timing) == false
    refute RequestTiming.enabled?()
    assert RequestTiming.children() == []
    assert GenServer.whereis(Writer) == nil

    handlers = :telemetry.list_handlers([:phoenix, :endpoint, :stop])
    refute Enum.any?(handlers, &(&1.id == "rockcut-request-timing"))
  end

  describe "runtime.exs (G3)" do
    setup do
      keys =
        ~w(ROCKCUT_ENV REQUEST_TIMING REQUEST_TIMING_PATH FLY_APP_NAME DATABASE_PATH SECRET_KEY_BASE STAFF_CODE_KEY)

      saved = Map.new(keys, &{&1, System.get_env(&1)})
      Enum.each(keys, &System.delete_env/1)

      on_exit(fn ->
        Enum.each(saved, fn
          {k, nil} -> System.delete_env(k)
          {k, v} -> System.put_env(k, v)
        end)
      end)

      System.put_env("DATABASE_PATH", "/data/x.db")
      System.put_env("SECRET_KEY_BASE", String.duplicate("a", 64))
      System.put_env("STAFF_CODE_KEY", Base.encode64(:crypto.strong_rand_bytes(32)))
      :ok
    end

    defp runtime(env), do: Config.Reader.read!("config/runtime.exs", env: env)[:rockcut_api]

    test "off in prod; on on DEV, writing to its volume; the env var overrides" do
      assert runtime(:prod)[:request_timing] == false

      System.put_env("ROCKCUT_ENV", "dev")
      System.put_env("FLY_APP_NAME", "rockcut-api-dev")
      assert runtime(:prod)[:request_timing] == true

      assert runtime(:prod)[RockcutApiWeb.RequestTiming.Writer][:path] ==
               "/data/request_timing.log"

      System.put_env("REQUEST_TIMING", "0")
      assert runtime(:prod)[:request_timing] == false

      System.put_env("ROCKCUT_ENV", "prod")
      System.put_env("REQUEST_TIMING", "1")
      assert runtime(:prod)[:request_timing] == true
    end

    test "the test env never turns it on in runtime.exs, even with the env var" do
      System.put_env("REQUEST_TIMING", "1")
      refute Keyword.has_key?(runtime(:test), :request_timing)
    end
  end

  describe "on" do
    setup do
      path = tmp_path("request_timing.log")
      turn_on(path: path)
      Map.put(personas(~w(brewer1)), :path, path)
    end

    test "a request with params, a token, a JSON body and a tag: only the allowed fields", ctx do
      conn =
        as(ctx["brewer1"])
        |> put_req_header("content-type", "application/json")
        |> put_req_header(@tag_header, "regression/production/d69.spec.ts:123")
        |> patch("/api/me?secretquery=SECRETQ", Jason.encode!(%{"secret_body" => "SECRETB"}))

      assert conn.status == 422
      assert [{raw, line}] = line_for(ctx.path, conn)

      assert Map.keys(line) |> Enum.sort() == Enum.sort(@fields)
      # In this order, too.
      assert raw
             |> Jason.decode!(objects: :ordered_objects)
             |> Map.get(:values)
             |> Enum.map(&elem(&1, 0)) ==
               @fields

      assert %{
               "method" => "PATCH",
               "route" => "/api/me",
               "status" => 422,
               "test" => "regression/production/d69.spec.ts:123",
               "error" => nil
             } = line

      assert line["queries"] >= 1
      assert is_float(line["ms"]) and is_float(line["db_ms"]) and is_float(line["queue_ms"])
      assert line["at"] =~ ~r/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/
      refute raw =~ ~r/SECRET|bearer|token|authorization|@|secretquery/i
    end

    test "a GET with a query string logs the route pattern, not the path", ctx do
      conn =
        as(ctx["brewer1"])
        |> get("/api/boards/brewery/tasks?from=2026-12-07&to=2026-12-13")

      assert conn.status == 200
      assert [{raw, line}] = line_for(ctx.path, conn)
      assert line["route"] == "/api/boards/:dept/tasks"
      assert line["test"] == nil
      refute raw =~ "2026-12-07"
    end

    test "a tag that isn't spec:line is logged as null", ctx do
      for bad <- [
            "Bearer abc",
            "spec.ts",
            "a b.ts:1",
            "x.ts:1; drop",
            String.duplicate("a", 400) <> ":1"
          ] do
        conn = build_conn() |> put_req_header(@tag_header, bad) |> get("/api/health")
        assert [{raw, %{"test" => nil}}] = line_for(ctx.path, conn)
        refute raw =~ "Bearer"
      end
    end

    test "a body the parser refuses gets a line with its 400", ctx do
      conn =
        build_conn()
        |> put_req_header("content-type", "application/json")
        |> put_req_header(@tag_header, "a/b.spec.ts:9")
        |> post("/api/auth/login", "{not json")

      assert conn.status == 400
      assert [{_raw, line}] = line_for(ctx.path, conn)
      assert %{"status" => 400, "test" => "a/b.spec.ts:9"} = line
    end

    # The two ends a raise can have: inside the router (the endpoint's stop
    # still runs as the error page goes out), or before it (only the error
    # page's event). No route here raises, so the events are sent by hand.
    test "a request that raises still gets a line with its status and the exception", ctx do
      conn = fn tag -> build_conn() |> put_req_header(@tag_header, tag) end
      ev = &RequestTiming.handle_event(&1, &2, &3, nil)

      c = conn.("raise/router.spec.ts:1")
      ev.([:phoenix, :endpoint, :start], %{}, %{conn: c})
      ev.([:phoenix, :router_dispatch, :start], %{}, %{conn: c, route: "/api/batches/:id"})

      wrapped = %Plug.Conn.WrapperError{conn: c, kind: :error, reason: %RuntimeError{}, stack: []}

      ev.([:phoenix, :router_dispatch, :exception], %{}, %{conn: c, kind: :error, reason: wrapped})

      ev.([:phoenix, :endpoint, :stop], %{duration: 1000}, %{conn: %{c | status: 500}})
      ev.([:phoenix, :error_rendered], %{}, %{status: 500, kind: :error, reason: %RuntimeError{}})

      c = conn.("raise/before.spec.ts:1")
      ev.([:phoenix, :endpoint, :start], %{}, %{conn: c})

      ev.([:phoenix, :error_rendered], %{}, %{status: 413, kind: :error, reason: %ArgumentError{}})

      Writer.flush()

      lines =
        ctx.path |> File.read!() |> String.split("\n", trim: true) |> Enum.map(&Jason.decode!/1)

      assert [
               %{"route" => "/api/batches/:id", "status" => 500, "error" => "RuntimeError"}
             ] = Enum.filter(lines, &(&1["test"] == "raise/router.spec.ts:1"))

      assert [%{"route" => nil, "status" => 413, "error" => "ArgumentError"}] =
               Enum.filter(lines, &(&1["test"] == "raise/before.spec.ts:1"))
    end

    test "connection errors are named on the line", ctx do
      for {error, kind} <- [
            {%Exqlite.Error{message: "database is locked"}, "database_locked"},
            {%DBConnection.ConnectionError{
               message: "connection not available and request was dropped from queue after 10ms"
             }, "dropped_from_queue"},
            {%DBConnection.ConnectionError{message: "tcp recv: closed"}, "connection_error"}
          ] do
        tag = "conn/#{kind}.spec.ts:1"
        conn = build_conn() |> put_req_header(@tag_header, tag)
        RequestTiming.handle_event([:phoenix, :endpoint, :start], %{}, %{conn: conn}, nil)

        RequestTiming.handle_event(
          [:rockcut_api, :repo, :query],
          %{query_time: 1000, queue_time: 2000},
          %{source: "tasks", result: {:error, error}},
          nil
        )

        RequestTiming.handle_event(
          [:phoenix, :endpoint, :stop],
          %{duration: 5000},
          %{conn: %{conn | status: 500}},
          nil
        )

        Writer.flush()

        line =
          ctx.path
          |> File.read!()
          |> String.split("\n", trim: true)
          |> Enum.map(&Jason.decode!/1)
          |> Enum.find(&(&1["test"] == tag))

        assert %{"error" => ^kind, "slowest" => "tasks", "queries" => 1, "status" => 500} = line
      end
    end

    test "ReadTiming keeps working beside it: its own key, no double count", ctx do
      RockcutApi.Production.ReadTiming.attach()
      Application.put_env(:rockcut_api, :schedule_timing, true)

      on_exit(fn ->
        Application.delete_env(:rockcut_api, :schedule_timing)
        :telemetry.detach("rockcut-schedule-read-timing")
      end)

      conn =
        as(ctx["brewer1"]) |> get("/api/production/schedule?from=2026-12-01&to=2026-12-31")

      assert conn.status == 200
      assert [_] = get_resp_header(conn, "server-timing")
      assert [{_raw, line}] = line_for(ctx.path, conn)
      assert line["route"] == "/api/production/schedule"
      assert line["queries"] >= 1
      refute Process.get({RequestTiming, :acc})
      refute Process.get({RockcutApi.Production.ReadTiming, :acc})
    end
  end

  test "an unwritable path: requests still succeed, one warning, no crash" do
    blocker = tmp_path("not-a-dir")
    File.write!(blocker, "")
    path = Path.join(blocker, "request_timing.log")

    log =
      capture_log(fn ->
        turn_on(path: path)

        for _ <- 1..3 do
          conn = build_conn() |> get("/api/health")
          assert conn.status == 200
        end

        Writer.flush()
      end)

    assert length(Regex.scan(~r/request timing: can't write/, log)) == 1
    assert Process.alive?(GenServer.whereis(Writer))
    refute File.exists?(path)
  end

  test "rotates past max_bytes, keeping two files" do
    path = tmp_path("request_timing.log")
    turn_on(path: path, max_bytes: 300)

    line = String.duplicate("x", 99) <> "\n"
    for _ <- 1..7, do: Writer.write(line)
    Writer.flush()

    assert File.stat!(path).size <= 300
    assert File.stat!(path <> ".1").size <= 300
    assert File.stat!(path <> ".1").size == 300
    refute File.exists?(path <> ".2")
    # 7 lines of 100 bytes: 3 + 3 rotated away (the first 3 replaced), 1 left.
    assert File.read!(path) == line
  end
end
