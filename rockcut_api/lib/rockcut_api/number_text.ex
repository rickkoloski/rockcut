defmodule RockcutApi.NumberText do
  @moduledoc """
  D72 Stop 6b gap 17: numbers as the screens show them, grouped in thousands
  ("2,610", "-1,234.5"), as the UI's `num/2` does (`toLocaleString('en-US')`).
  Only the digits before the point are grouped; anything else passes through.
  """

  @doc ~S"""
      iex> RockcutApi.NumberText.group("2610")
      "2,610"
      iex> RockcutApi.NumberText.group("-1234567.25")
      "-1,234,567.25"
      iex> RockcutApi.NumberText.group("315.5")
      "315.5"
  """
  def group(nil), do: nil

  def group(text) when is_binary(text) do
    case Regex.run(~r/^(-?)(\d+)(\.\d+)?$/, text) do
      [_, sign, int | rest] -> sign <> commas(int) <> Enum.join(rest)
      nil -> text
    end
  end

  defp commas(int) do
    int
    |> String.reverse()
    |> String.replace(~r/(\d{3})(?=\d)/, "\\1,")
    |> String.reverse()
  end
end
