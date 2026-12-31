defmodule RockcutApiWeb.FermNumbers do
  @moduledoc """
  D69 QA fix 3 (GAP 23): one check for every number field the fermentation
  write routes take, before any context reads them. A value that isn't
  blank, a JSON number or a string of one (a word, "2..5", a list, a map,
  true) answers 422 with a sentence, as the contexts' own refusals do;
  nothing reads it, so nothing changes. Ranges, decimals and units stay the
  contexts' (`Checks`, `Readings`, `TurnPitches`, `Added`).

  Before, each context parsed its own: most refused a bad string, but the
  replay test for a correction one version behind read `nil and …` (a
  500), and a `lock_version` that was a map went to `to_string/1`.

  The fields: `amount`, `lb`, `quantity`, `gravity`, `temp_f`, `ph`, `abv` and
  `actual` (D73), and `day` at the top; `amount` in each of `lots` and in each of `lines` and
  its `lots`; `lock_version` (a whole number). Ids are `ParamIds`'.
  """

  @numbers %{
    "amount" => "the amount",
    "lb" => "the weight in lb",
    "quantity" => "how many",
    "gravity" => "the gravity",
    "temp_f" => "the temperature",
    "ph" => "the pH",
    "abv" => "the ABV",
    "actual" => "the actual ABV",
    "day" => "the day"
  }

  @doc "`:ok`, or `{:error, {:invalid, %{base: [sentence]}}}` for the first bad field."
  def check(params) when is_map(params) do
    with :ok <- fields(params),
         :ok <- lots(params["lots"]),
         :ok <- lines(params["lines"]) do
      lock_version(params["lock_version"])
    end
  end

  def check(_params), do: :ok

  defp fields(map) do
    Enum.find_value(@numbers, :ok, fn {key, what} ->
      if Map.has_key?(map, key) and not number?(map[key]),
        do: refuse("Enter #{what} as a number.")
    end)
  end

  defp lots(nil), do: :ok
  defp lots(%{} = lots), do: lots |> Map.values() |> lots()

  defp lots(lots) when is_list(lots) do
    Enum.find_value(lots, :ok, fn
      %{} = l -> if number?(l["amount"]), do: nil, else: refuse("Enter the amount as a number.")
      _ -> refuse("Each lot needs a lot and an amount.")
    end)
  end

  defp lots(_), do: refuse("Each lot needs a lot and an amount.")

  defp lines(nil), do: :ok
  defp lines(%{} = by_index), do: by_index |> Map.values() |> lines()

  defp lines(lines) when is_list(lines) do
    Enum.find_value(lines, :ok, fn
      %{} = l ->
        cond do
          not number?(l["amount"]) -> refuse("Enter the amount as a number.")
          (r = lots(l["lots"])) != :ok -> r
          true -> nil
        end

      # Not a line: `Checks`' own sentence.
      _ ->
        nil
    end)
  end

  defp lines(_), do: :ok

  defp lock_version(v) when v in [nil, ""] or is_integer(v), do: :ok

  defp lock_version(v) when is_binary(v) do
    if match?({_, ""}, Integer.parse(String.trim(v))), do: :ok, else: stale()
  end

  defp lock_version(_), do: stale()

  defp stale, do: refuse("Reload and try again: the version sent isn't a number.")

  defp number?(v) when v in [nil, ""] or is_number(v), do: true

  defp number?(v) when is_binary(v) do
    # As `Readings.gravity!/2` reads it: ".5" and "-.5" are numbers.
    text = v |> String.trim() |> String.replace(~r/^(-?)\./, "\\g{1}0.")
    text == "" or match?({_, ""}, Decimal.parse(text))
  end

  defp number?(_), do: false

  defp refuse(sentence), do: {:error, {:invalid, %{base: [sentence]}}}
end
