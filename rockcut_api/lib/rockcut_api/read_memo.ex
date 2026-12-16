defmodule RockcutApi.ReadMemo do
  @moduledoc """
  D66 Stop 5 (brief item 2): a memo for one read, in the calling process
  only. The batch page works out every turn's numbers (OG, volume, IBU)
  through the same functions the turn screen uses (`Production.TurnCalc`,
  `Recipes.CalcInput`, `Production.BatchCopy`); inside `run/1` their
  lookups by the same arguments (a version, a product's lots, a hop's use
  order, the Brewery settings …) are read once, so the page's query count
  doesn't grow with its turns.

  Outside `run/1`, `fetch/2` just calls the function: writes and every other
  read are untouched. Use it only around a read that writes nothing.
  """

  @key :rockcut_read_memo

  @doc "Run `fun` with the memo on (nested runs share the outer one)."
  def run(fun) when is_function(fun, 0) do
    case Process.get(@key) do
      nil ->
        Process.put(@key, %{})

        try do
          fun.()
        after
          Process.delete(@key)
        end

      _ ->
        fun.()
    end
  end

  @doc "Whether a memo is on in this process."
  def on?, do: Process.get(@key) != nil

  @doc "`fun.()`'s value for `key`, read once per `run/1`."
  def fetch(key, fun) when is_function(fun, 0) do
    case Process.get(@key) do
      nil ->
        fun.()

      memo ->
        case Map.fetch(memo, key) do
          {:ok, value} ->
            value

          :error ->
            value = fun.()
            Process.put(@key, Map.put(Process.get(@key) || %{}, key, value))
            value
        end
    end
  end

  @doc "Put a value read ahead (several at once) under `key`; nothing when off."
  def put(key, value) do
    case Process.get(@key) do
      nil -> :ok
      memo -> Process.put(@key, Map.put(memo, key, value))
    end

    value
  end

  @doc "The value under `key`, or `default` (no call)."
  def get(key, default \\ nil) do
    case Process.get(@key) do
      nil -> default
      memo -> Map.get(memo, key, default)
    end
  end
end
