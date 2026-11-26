defmodule RockcutApi.Recipes.WorkbookTest do
  @moduledoc """
  D68 plan "Calculations first, and alone": the 19 recipes against the
  workbook, **local only**. Tagged `:workbook` (excluded by default; run
  `mix test --only workbook`). It reads
  `docs/current_work/reference/d68_recipes_import.json` (git-excluded, made
  in Stop 5) only if it exists, and is skipped otherwise. Nothing from the
  file is printed beyond a recipe's name and the numbers that differ.

  The shape it expects (Stop 5 makes the file; adjust here if it differs):

      {"recipes": [
        {"name": "…",
         "calc_input": {Recipes.Calc's input, string keys: version, brand,
                        settings, lines, salts},
         "expected": {"og": °P, "ibu": {"rc_2026", "tinseth",
                      "modified_tinseth"}, "srm": …, "volumes": {…}}}]}

  OG within 0.1 °P and each IBU given within 0.5 (plan); SRM within 0.5 and
  volumes within 0.01 bbl when given.
  """
  use ExUnit.Case, async: true

  alias RockcutApi.Recipes.Calc

  @moduletag :workbook
  @path Path.expand("../../../../docs/current_work/reference/d68_recipes_import.json", __DIR__)

  @tag skip: if(File.exists?(@path), do: false, else: "no #{Path.basename(@path)} here")
  test "the workbook's recipes: OG, the three IBUs, SRM and volumes" do
    %{"recipes" => recipes} = @path |> File.read!() |> Jason.decode!()

    misses =
      for %{"name" => name, "calc_input" => input, "expected" => expected} <- recipes,
          miss <- check(Calc.calculate(atomize(input)), expected),
          do: "#{name}: #{miss}"

    assert misses == [], Enum.join(misses, "\n")
  end

  defp check(c, expected) do
    pairs =
      [{"og", c.gravity.og, expected["og"], 0.1}, {"srm", c.srm, expected["srm"], 0.5}] ++
        for {key, want} <- expected["ibu"] || %{},
            do: {"ibu #{key}", Map.fetch!(c.ibu, String.to_existing_atom(key)), want, 0.5}

    volumes =
      for {key, want} <- expected["volumes"] || %{},
          do: {"volume #{key}", Map.fetch!(c.volumes, String.to_existing_atom(key)), want, 0.01}

    for {what, got, want, tolerance} <- pairs ++ volumes,
        is_number(want),
        abs(got - want) > tolerance,
        do: "#{what} #{Float.round(got * 1.0, 2)}, workbook #{want}"
  end

  # Calc's input with atom keys, except the maps keyed by ion ("ca", …).
  defp atomize(map) when is_map(map) do
    Map.new(map, fn
      {key, value} when key in ["water", "ions"] -> {String.to_atom(key), value}
      {key, value} -> {String.to_atom(key), atomize(value)}
    end)
  end

  defp atomize(list) when is_list(list), do: Enum.map(list, &atomize/1)
  defp atomize(value), do: value
end
