defmodule RockcutApiWeb.ReadTimingTest do
  # D67 Stop 0: the schedule and board reads, timed behind one switch. On: the
  # same body, a Server-Timing header, one log line with the range and counts
  # only. Off: no header. A refused read leaves nothing behind.
  use RockcutApiWeb.ConnCase, async: false

  import ExUnit.CaptureLog
  import RockcutApi.PersonaFixtures

  alias RockcutApi.Production.ReadTiming

  setup do
    people = personas(~w(brewer1 owner))
    ReadTiming.attach()
    # The test config logs warnings and up; the info line is what's checked.
    level = Logger.level()
    Logger.configure(level: :info)

    on_exit(fn ->
      Logger.configure(level: level)
      Application.delete_env(:rockcut_api, :schedule_timing)
      :telemetry.detach("rockcut-schedule-read-timing")
    end)

    people
  end

  defp timing(on), do: Application.put_env(:rockcut_api, :schedule_timing, on)

  test "the schedule read: same body on and off; header and line only when on", ctx do
    path = "/api/production/schedule?from=2026-12-01&to=2026-12-31"

    timing(false)
    off = call(ctx["brewer1"], :get, path)
    assert off.status == 200
    assert get_resp_header(off, "server-timing") == []

    timing(true)
    ReadTiming.attach()

    log =
      capture_log([level: :info], fn ->
        on = call(ctx["brewer1"], :get, path)
        assert on.status == 200
        assert Jason.decode!(on.resp_body) == Jason.decode!(off.resp_body)
        assert [header] = get_resp_header(on, "server-timing")

        assert header =~
                 ~r/^total;dur=[\d.]+, db;dur=[\d.]+, load;dur=[\d.]+, json;dur=[\d.]+, encode;dur=[\d.]+$/
      end)

    assert log =~
             ~r/schedule_read from=2026-12-01 to=2026-12-31 batches=0 flags=\d+ steps=0 total=/

    assert log =~ "queries="
    refute log =~ ~r/bearer|token|@/i
    refute Process.get({ReadTiming, :acc})
  end

  test "the board reads are timed the same way; a refused read leaves no timing", ctx do
    timing(true)

    log =
      capture_log([level: :info], fn ->
        res =
          call(ctx["brewer1"], :get, "/api/boards/brewery/tasks?from=2026-12-07&to=2026-12-13")

        assert res.status == 200
        assert [_] = get_resp_header(res, "server-timing")

        all = call(ctx["owner"], :get, "/api/boards/all/tasks?from=2026-12-07&to=2026-12-13")
        assert all.status == 200
        assert [_] = get_resp_header(all, "server-timing")

        # Too long a range: refused after the timing started.
        long =
          call(ctx["brewer1"], :get, "/api/boards/brewery/tasks?from=2026-01-01&to=2026-12-31")

        assert long.status in [400, 422]
        assert get_resp_header(long, "server-timing") == []
      end)

    assert log =~ "board_read from=2026-12-07 to=2026-12-13 board=brewery total="
    assert log =~ "board_read from=2026-12-07 to=2026-12-13 board=all total="
    refute Process.get({ReadTiming, :acc})
  end
end
