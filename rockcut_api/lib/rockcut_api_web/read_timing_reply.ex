defmodule RockcutApiWeb.ReadTimingReply do
  @moduledoc """
  D67 Stop 0: send a read's JSON with its build and encoding timed
  (`RockcutApi.Production.ReadTiming`), one log line, and a `Server-Timing`
  header. When timing is off it is `json/2`: the same body either way.
  """

  import Plug.Conn
  alias RockcutApi.Production.ReadTiming

  @doc "`body_fun` builds the response map; `info` is the line's range and counts."
  def json(conn, info, body_fun) do
    if ReadTiming.enabled?() do
      body = ReadTiming.part(:json, body_fun)
      encoded = ReadTiming.part(:encode, fn -> Jason.encode_to_iodata!(body) end)
      timing = ReadTiming.finish(info)

      conn
      |> put_resp_header("server-timing", timing)
      |> put_resp_content_type("application/json")
      |> send_resp(200, encoded)
    else
      Phoenix.Controller.json(conn, body_fun.())
    end
  end
end
