defmodule RockcutApi.Release do
  @moduledoc """
  Release tasks for running migrations from the command line.

  Usage:
    bin/rockcut_api eval "RockcutApi.Release.migrate"
  """

  @app :rockcut_api

  def migrate do
    load_app()

    for repo <- repos() do
      {:ok, _, _} = Ecto.Migrator.with_repo(repo, &Ecto.Migrator.run(&1, :up, all: true))
    end
  end

  def seed do
    load_app()

    for repo <- repos() do
      {:ok, _, _} =
        Ecto.Migrator.with_repo(repo, fn _repo ->
          seed_file = Application.app_dir(@app, "priv/repo/seeds.exs")
          Code.eval_file(seed_file)
        end)
    end
  end

  ## Synthetic personas (D30) — DEV/local only; RockcutApi.Seeds.Guard refuses prod.

  def seed_synthetic do
    {:ok, count} = with_repo(fn -> RockcutApi.Seeds.Synthetic.setup() end)
    IO.puts("Synthetic personas seeded: #{count}")
  end

  def reset_synthetic do
    {:ok, count} = with_repo(fn -> RockcutApi.Seeds.Synthetic.reset() end)
    IO.puts("Synthetic personas reset: #{count}")
  end

  def synthetic_status do
    with_repo(fn -> RockcutApi.Seeds.Synthetic.status() end)
    |> Enum.each(fn s ->
      IO.puts(
        String.pad_trailing(s.key, 14) <>
          String.pad_trailing(s.email, 36) <>
          "exists=#{s.exists} active=#{s.active} authenticates=#{s.authenticates}"
      )
    end)
  end

  @doc "Print a short-lived session token for a persona (the agent login path)."
  def mint_token(persona_key) do
    with_repo(fn -> RockcutApi.Seeds.Synthetic.mint_token(persona_key) end)
    |> IO.puts()
  end

  @doc "Print a 10-minute pairing code for a synthetic device persona (D33; DEV/local only)."
  def pair_synthetic_device(persona_key \\ "taproomDevice") do
    with_repo(fn -> RockcutApi.Seeds.Synthetic.pairing_code(persona_key) end)
    |> IO.puts()
  end

  @doc "Print tokens for every active persona as JSON (used by the Playwright auth setup)."
  def mint_tokens_json do
    with_repo(fn -> RockcutApi.Seeds.Synthetic.mint_tokens() end)
    |> Jason.encode!()
    |> IO.puts()
  end

  @doc """
  D68 §14 A2: import recipes from a JSON file (`RockcutApi.Recipes.Import`
  has the format). Options: `replace: true` retires and replaces a recipe
  whose name the brand has already (default: skip it); `dry_run: true`
  resolves and computes, writes nothing. Prints the report and answers
  `:ok` or `:error`. Over `fly ssh`:

      /app/bin/rockcut_api eval 'RockcutApi.Release.import_recipes("/tmp/recipes.json", dry_run: true)'
  """
  def import_recipes(path, opts \\ []) do
    result = with_repo(fn -> RockcutApi.Recipes.Import.run(path, opts) end)
    IO.puts(RockcutApi.Recipes.Import.format(result))
    if match?({:ok, _}, result), do: :ok, else: :error
  end

  @doc """
  D67 L15, at the D66/D67/D68 release only: give each unbrewed batch on
  the schedule its brand's recipe in use and default turns. **Dry run by
  default**; `attach_recipes(dry_run: false)` writes.
  """
  def attach_recipes(opts \\ []) do
    result = with_repo(fn -> RockcutApi.Production.AttachRecipes.run(opts) end)
    IO.puts(RockcutApi.Production.AttachRecipes.format(result))
    if match?({:ok, _}, result), do: :ok, else: :error
  end

  @doc """
  D72 7092: History lines written under a swapped hop's old name
  (`Production.RepairLineNames`). **Dry run by default**; answers the rows
  it would change (or changed with `dry_run: false`) and prints them.

      /app/bin/rockcut_api eval 'RockcutApi.Release.repair_line_names()'
  """
  def repair_line_names(opts \\ []) do
    result = with_repo(fn -> RockcutApi.Production.RepairLineNames.run(opts) end)
    IO.puts(RockcutApi.Production.RepairLineNames.format(result))

    case result do
      {:ok, %{rows: rows}} -> rows
      other -> other
    end
  end

  defp with_repo(fun) do
    load_app()
    [repo | _] = repos()
    {:ok, result, _} = Ecto.Migrator.with_repo(repo, fn _repo -> fun.() end)
    result
  end

  def rollback(repo, version) do
    load_app()
    {:ok, _, _} = Ecto.Migrator.with_repo(repo, &Ecto.Migrator.run(&1, :down, to: version))
  end

  defp repos do
    Application.fetch_env!(@app, :ecto_repos)
  end

  defp load_app do
    Application.load(@app)
  end
end
