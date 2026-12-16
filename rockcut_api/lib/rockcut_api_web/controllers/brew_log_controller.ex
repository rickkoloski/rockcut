defmodule RockcutApiWeb.BrewLogController do
  @moduledoc """
  D66 Stop 5 (spec §10; task 6712.1): the Brew Log in one read.

    * `GET /api/brew_log?version_id=…&turn=1..3` (`Authz` `:recipes`
      `:read`): a version's blank sheet (D68), with the recipe (its name and
      versions, for the Version pick) and the turn.
    * `GET /api/brew_log?batch_id=…&turn=N` (`Authz` `:batch_page` `:read`):
      turn N of the batch on its own recipe (`Production.TurnBrewLog`),
      filled in from the record once the turn has started; with the batch
      (label, its turns for the Turn pick) and the turn.

  Both answer `%{data: sheet, recipe, version, batch, turn, settings}`
  (`batch` nil for a version, `recipe` nil for a batch; `data` nil for a
  batch turn with no recipe). Brewery members, owners and the brewhouse
  device.
  """
  use RockcutApiWeb, :controller

  alias RockcutApi.{Authz, BrewerySettings, Recipes, Repo}
  alias RockcutApi.Brewing.{Batch, BrewTurn}
  alias RockcutApi.Production.{BatchRecipe, Batches, BrewDay, BrewTurns, TurnBrewLog}
  alias RockcutApi.Recipes.{BrewLog, Version}
  alias RockcutApiWeb.RecipeJSON

  action_fallback RockcutApiWeb.FallbackController

  def show(conn, %{"batch_id" => batch_id} = params) do
    with :ok <- allow(conn, :read, :batch_page),
         {:ok, batch} <- fetch_batch(batch_id),
         {:ok, n} <- turn_number(params["turn"], nil),
         {:ok, turn} <- fetch_turn(batch, n) do
      built = TurnBrewLog.build(batch, turn)
      pnums = Batches.p_numbers()
      turns = BrewTurns.list(batch.id)
      version = built.version_id && Repo.get(Version, built.version_id)

      json(conn, %{
        data: built.sheet,
        recipe: nil,
        version:
          version &&
            %{
              id: version.id,
              recipe_id: version.recipe_id,
              label: built.version_label,
              own_recipe: RockcutApi.Production.BatchCopy.copied?(batch.id, version.id)
            },
        batch: %{
          id: batch.id,
          label: Batches.number_label(batch, pnums),
          title: Batches.label(batch, pnums),
          turns:
            if(turns == [],
              do: [%{number: 1, status: turn.status}],
              else: Enum.map(turns, &%{number: &1.turn_number, status: &1.status})
            )
        },
        turn: %{
          number: turn.turn_number,
          of: batch.turns || 1,
          status: turn.status,
          brew_date: turn.brew_date,
          recorded: BrewTurn.started?(turn),
          recipe_less: built.recipe_less
        },
        settings: settings()
      })
    end
  end

  def show(conn, %{"version_id" => version_id} = params) do
    with :ok <- allow(conn, :read, :recipes),
         {:ok, n} <- turn_number(params["turn"], 1..3),
         %{} = v <- Recipes.get_version(version_id) || {:error, :not_found},
         %{} = r <- Recipes.get_recipe(v.recipe_id) || {:error, :not_found} do
      json(conn, %{
        data: BrewLog.build(v, n),
        recipe: RecipeJSON.recipe(r),
        version: %{
          id: v.id,
          recipe_id: v.recipe_id,
          label: BatchRecipe.label(v),
          own_recipe: false
        },
        batch: nil,
        turn: %{
          number: n,
          of: nil,
          status: nil,
          brew_date: nil,
          recorded: false,
          recipe_less: false
        },
        settings: settings()
      })
    end
  end

  def show(_conn, _params),
    do: {:error, {:invalid, %{base: ["Name a version or a batch and turn."]}}}

  ## Helpers

  defp settings do
    s = BrewerySettings.get()
    %{ibu_equation: s.ibu_equation, ibu_tolerance: s.ibu_tolerance}
  end

  defp turn_number(nil, nil), do: {:ok, 1}
  defp turn_number(nil, _range), do: {:ok, 1}

  defp turn_number(t, range) do
    case Integer.parse(to_string(t)) do
      {n, ""} when n >= 1 ->
        if is_nil(range) or n in range, do: {:ok, n}, else: turn_number(:bad, range)

      _ ->
        {:error,
         {:invalid, %{turn: [if(range, do: "must be 1, 2 or 3", else: "must be a turn number")]}}}
    end
  end

  defp fetch_batch(id) do
    case RockcutApi.Ids.parse(to_string(id)) do
      nil ->
        {:error, :not_found}

      bid ->
        case Repo.get(Batch, bid) do
          %Batch{} = b -> {:ok, b}
          nil -> {:error, :not_found}
        end
    end
  end

  # L8: a batch with no recipe shows turn 1 before it has a row.
  defp fetch_turn(batch, n) do
    case BrewDay.get_turn(batch, n) do
      %BrewTurn{} = t ->
        {:ok, t}

      nil ->
        if n == 1 and batch.turns == nil and is_nil(batch.split_parent_id),
          do: {:ok, %BrewTurn{batch_id: batch.id, turn_number: 1, status: "not_started"}},
          else: {:error, :not_found}
    end
  end

  defp allow(conn, action, resource) do
    if Authz.can?(conn.assigns.current_user, action, resource),
      do: :ok,
      else: {:error, :forbidden}
  end
end
