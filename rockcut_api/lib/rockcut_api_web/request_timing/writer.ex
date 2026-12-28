defmodule RockcutApiWeb.RequestTiming.Writer do
  @moduledoc """
  D74: the one process that owns the request timing file
  (`RockcutApiWeb.RequestTiming`). Requests `cast` their line and never wait;
  when the writer is behind by `@max_queue` lines, a line is dropped instead.

  Rotates when the file would pass `max_bytes` (default 50 MB): the file
  becomes `<path>.1` (replacing the old one), so two files are kept. If the
  file can't be opened or written, lines are dropped, the open is retried at
  most once a minute, and one warning is logged a minute at most; the app
  boots and serves as before.

  Options (else `config :rockcut_api, RockcutApiWeb.RequestTiming.Writer`):
  `:path`, `:max_bytes`, `:name`.
  """

  use GenServer
  require Logger

  @default_max_bytes 50 * 1024 * 1024
  @retry_ms 60_000
  @max_queue 10_000

  def start_link(opts \\ []) do
    GenServer.start_link(__MODULE__, opts, name: Keyword.get(opts, :name, __MODULE__))
  end

  @doc "Queue one line (iodata, with its newline). Never blocks; a no-op when not running."
  def write(line, name \\ __MODULE__) do
    with pid when is_pid(pid) <- GenServer.whereis(name),
         {:message_queue_len, n} when n < @max_queue <- Process.info(pid, :message_queue_len) do
      GenServer.cast(pid, {:line, line})
    end

    :ok
  end

  @doc false
  # For tests: wait until every line queued before it is written.
  def flush(name \\ __MODULE__), do: GenServer.call(name, :flush)

  @impl true
  def init(opts) do
    conf = Application.get_env(:rockcut_api, __MODULE__, [])
    path = Keyword.get(opts, :path) || Keyword.get(conf, :path) || "tmp/request_timing.log"

    max =
      Keyword.get(opts, :max_bytes) || Keyword.get(conf, :max_bytes) || @default_max_bytes

    {:ok,
     open(%{path: Path.expand(path), max: max, io: nil, size: 0, retry_at: nil, warned: nil})}
  end

  @impl true
  def handle_cast({:line, line}, state), do: {:noreply, append(state, line)}

  @impl true
  def handle_call(:flush, _from, state), do: {:reply, :ok, state}

  @impl true
  def terminate(_reason, %{io: io}) when io != nil, do: File.close(io)
  def terminate(_reason, _state), do: :ok

  defp append(%{io: nil} = state, line) do
    if retry?(state), do: state |> open() |> write_line(line), else: state
  end

  defp append(state, line), do: write_line(state, line)

  defp write_line(%{io: nil} = state, _line), do: state

  defp write_line(state, line) do
    bytes = IO.iodata_length(line)
    state = if state.size > 0 and state.size + bytes > state.max, do: rotate(state), else: state

    put(state, line, bytes)
  end

  # Rotating can leave no file open (a failed rename or open).
  defp put(%{io: nil} = state, _line, _bytes), do: state

  defp put(state, line, bytes) do
    case :file.write(state.io, line) do
      :ok -> %{state | size: state.size + bytes}
      {:error, reason} -> state |> close() |> failed(reason)
    end
  end

  defp rotate(state) do
    state = close(state)

    case File.rename(state.path, state.path <> ".1") do
      :ok -> open(state)
      {:error, reason} -> failed(state, reason)
    end
  end

  defp open(state) do
    with :ok <- File.mkdir_p(Path.dirname(state.path)),
         {:ok, io} <- File.open(state.path, [:append, :binary]) do
      size =
        case File.stat(state.path) do
          {:ok, %{size: s}} -> s
          _ -> 0
        end

      %{state | io: io, size: size, retry_at: nil}
    else
      {:error, reason} -> failed(state, reason)
    end
  end

  defp close(%{io: nil} = state), do: state

  defp close(state) do
    File.close(state.io)
    %{state | io: nil}
  end

  defp failed(state, reason) do
    now = System.monotonic_time(:millisecond)

    warned =
      if state.warned == nil or now - state.warned >= @retry_ms do
        Logger.warning(
          "request timing: can't write #{state.path} (#{inspect(reason)}); dropping lines"
        )

        now
      else
        state.warned
      end

    %{state | io: nil, retry_at: now + @retry_ms, warned: warned}
  end

  defp retry?(%{retry_at: nil}), do: true
  defp retry?(%{retry_at: at}), do: System.monotonic_time(:millisecond) >= at
end
