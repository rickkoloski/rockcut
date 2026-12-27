defmodule Mix.Tasks.Rockcut.ImportRecipes do
  @shortdoc "Import recipes from a JSON file (D68 §14 A2)"
  @moduledoc """
  Usage: mix rockcut.import_recipes PATH [--replace] [--dry-run]

  Reads PATH (the format is in `RockcutApi.Recipes.Import`), resolves every
  name first (nothing is written if one doesn't resolve), then creates the
  brands and recipes and publishes each 1.0. `--replace` retires and
  replaces a recipe whose name the brand already has (default: skip it);
  `--dry-run` does everything, then rolls it back, and prints the report.
  Exits 1 when nothing was imported because of a refusal.
  """
  use Mix.Task

  @impl true
  def run(args) do
    {opts, paths, bad} = OptionParser.parse(args, strict: [replace: :boolean, dry_run: :boolean])

    case {paths, bad} do
      {[path], []} ->
        Mix.Task.run("app.start")

        result =
          RockcutApi.Recipes.Import.run(path,
            replace: Keyword.get(opts, :replace, false),
            dry_run: Keyword.get(opts, :dry_run, false)
          )

        Mix.shell().info(RockcutApi.Recipes.Import.format(result))
        unless match?({:ok, _}, result), do: exit({:shutdown, 1})

      _ ->
        Mix.raise("Usage: mix rockcut.import_recipes PATH [--replace] [--dry-run]")
    end
  end
end
