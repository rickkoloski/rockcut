defmodule RockcutApi.Recipes.WorkbookTest do
  @moduledoc """
  D68 Stop 5: the 19 recipes against the workbook, **local only**. Tagged
  `:workbook` (excluded by default and never in CI; run
  `mix test --only workbook`). It reads
  `docs/current_work/reference/d68_recipes_import.json` (git-excluded, made
  by the lead's script in `RockcutApi.Recipes.Import`'s format) only if it
  exists, and is skipped otherwise. Nothing from the file is printed beyond
  a recipe's name and the numbers that differ, and no recipe data is in git:
  the expected values are in the same file, on each recipe as
  `"expected": {"og_plato": …, "ibu_modified_tinseth": …}`.

  It imports the file into the test database after `priv/repo/seeds.exs`
  (the reference catalog: grain, hops with their seeded lots, D63–D65
  products, yeast). Process templates the file names are made there as
  empty stand-ins (templates change no number). If only lot preferences
  fail to resolve (the test database has none of the brewery's grain
  lots), they're dropped and the import runs again. Hop alpha comes from the
  seeded hop lots in use order, so an IBU can differ from a run on the
  dev database's copy; the lead's `--dry-run` there prints both.

  Each recipe's OG within 0.1 °P and Modified Tinseth IBU within 0.5.
  """
  use RockcutApi.DataCase, async: false

  import ExUnit.CaptureIO

  alias RockcutApi.{Production, Recipes, Repo}
  alias RockcutApi.Recipes.{Import, Recipe}

  @moduletag :workbook
  @moduletag :capture_log
  @moduletag timeout: :infinity
  @path Path.expand("../../../../docs/current_work/reference/d68_recipes_import.json", __DIR__)

  @tag skip: if(File.exists?(@path), do: false, else: "no #{Path.basename(@path)} here")
  test "the workbook's recipes: OG and Modified Tinseth IBU after the import" do
    capture_io(fn -> Code.eval_file("priv/repo/seeds.exs") end)
    data = @path |> File.read!() |> Jason.decode!()

    for b <- data["brands"] || [], name = b["template"], is_binary(name) do
      unless Repo.exists?(
               from(t in Production.Template,
                 where:
                   is_nil(t.retired_at) and fragment("lower(?)", t.name) == ^String.downcase(name)
               )
             ),
             do: {:ok, _} = Production.create_template(%{"name" => name})
    end

    unless Import.publisher_user(),
      do: RockcutApi.AccountsFixtures.owner_fixture(%{name: "Workbook Owner"})

    result =
      case Import.run(data) do
        {:error, {:unresolved, %{"lot" => _} = groups}} when map_size(groups) == 1 ->
          Import.run(drop_lots(data))

        other ->
          other
      end

    assert {:ok, report} = result, Import.format(result)
    assert report.recipes.skipped == []

    misses =
      for r <- data["recipes"],
          miss <- check(r),
          do: "#{r["brand"]} / #{r["name"]}: #{miss}"

    assert misses == [], Enum.join(misses, "\n")
  end

  defp drop_lots(data) do
    update_in(data, ["recipes", Access.all(), "lines"], fn
      nil ->
        nil

      lines ->
        Map.new(lines, fn {section, list} ->
          {section, Enum.map(list, &Map.delete(&1, "lot"))}
        end)
    end)
  end

  defp check(%{"brand" => brand, "name" => name} = r) do
    expected = r["expected"] || %{}

    recipe =
      Repo.one!(
        from(x in Recipe,
          join: b in assoc(x, :brand),
          where:
            fragment("lower(?)", b.name) == ^String.downcase(brand) and
              fragment("lower(?)", x.name) == ^String.downcase(name) and x.status == "in_use",
          preload: :versions
        )
      )

    c = Recipes.calc(Recipes.in_use(recipe.versions))

    for {what, got, want, tolerance} <- [
          {"OG", c.gravity.og, expected["og_plato"], 0.1},
          {"IBU (Modified Tinseth)", c.ibu.modified_tinseth, expected["ibu_modified_tinseth"],
           0.5}
        ],
        is_number(want),
        abs(got - want) > tolerance,
        do: "#{what} #{Float.round(got * 1.0, 2)}, workbook #{want}"
  end
end
