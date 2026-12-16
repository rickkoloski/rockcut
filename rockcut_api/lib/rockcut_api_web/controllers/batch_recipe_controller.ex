defmodule RockcutApiWeb.BatchRecipeController do
  @moduledoc """
  D66 Stop 1 (spec §4, §11): a batch's own recipe (`Production.BatchCopy`)
  and its turns' recipes (`Production.BrewTurns`).

  `GET /api/production/batches/:id/recipe` (Brewery members, owners, the
  brewhouse device): the batch's recipe as the recipe editor reads a version
  (`data`, nil without a recipe; `?view=summary` leaves it out), with
  `batch` (label, status, own-recipe label, editable), `turns` (each turn's
  recipe) and `turn_options` (the recipes a turn may pick: the brand's in
  use first, then every other recipe in use, each with its published
  versions).

  Writes (people only, `Authz` `:batch_recipe`): each takes the batch's
  `lock_version` and answers the same body; a stale one is 409 with the
  current body and "Someone changed this batch since you opened it…". A
  line named by the version's line id (the batch had no copy yet) sends
  `of: "version"`.
  """
  use RockcutApiWeb, :controller

  import Ecto.Query

  alias RockcutApi.{Authz, Repo}
  alias RockcutApi.Brewing.Batch
  alias RockcutApi.Production.{BatchCopy, BatchRecipe, Batches, BrewTurns}
  alias RockcutApi.Recipes.{Recipe, Version}
  alias RockcutApiWeb.{ProductionErrors, RecipeJSON}

  action_fallback RockcutApiWeb.FallbackController

  def show(conn, %{"id" => id} = params) do
    with :ok <- allow(conn, :read),
         {:ok, batch} <- fetch(id) do
      json(conn, body(batch, params["view"] != "summary"))
    end
  end

  def create_line(conn, %{"id" => id} = params),
    do: write(conn, id, :write, &BatchCopy.add_line(&1, line_attrs(params), &2))

  def update_line(conn, %{"id" => id, "line_id" => line_id} = params),
    do:
      write(
        conn,
        id,
        :write,
        &BatchCopy.change_line(&1, line_id, line_attrs(params), scoped(&2, params))
      )

  def delete_line(conn, %{"id" => id, "line_id" => line_id}),
    do: write(conn, id, :write, &BatchCopy.remove_line(&1, line_id, &2))

  def split_line(conn, %{"id" => id, "line_id" => line_id} = params),
    do:
      write(
        conn,
        id,
        :write,
        &BatchCopy.split_line(&1, line_id, line_attrs(params), scoped(&2, params))
      )

  def order_lines(conn, %{"id" => id} = params),
    do:
      write(
        conn,
        id,
        :write,
        &BatchCopy.order_lines(&1, Map.take(params, ["section", "ids"]), &2)
      )

  def salts(conn, %{"id" => id} = params),
    do: write(conn, id, :write, &BatchCopy.put_salts(&1, Map.take(params, ["salts"]), &2))

  # D66 Stop 5 (Stop 1 lead answer 4): the batch's own mash steps.
  def create_step(conn, %{"id" => id} = params),
    do: write(conn, id, :write, &BatchCopy.add_step(&1, step_attrs(params), &2))

  def update_step(conn, %{"id" => id, "step_id" => step_id} = params),
    do: write(conn, id, :write, &BatchCopy.change_step(&1, step_id, step_attrs(params), &2))

  def delete_step(conn, %{"id" => id, "step_id" => step_id}),
    do: write(conn, id, :write, &BatchCopy.remove_step(&1, step_id, &2))

  def order_steps(conn, %{"id" => id} = params),
    do: write(conn, id, :write, &BatchCopy.order_steps(&1, Map.take(params, ["ids"]), &2))

  @doc "`PUT /api/batches/:id/turns/:number/recipe` `{ recipe_version_id (nil: the batch's), lock_version }`."
  def turn_recipe(conn, %{"id" => id, "number" => number} = params) do
    with :ok <- allow(conn, :pick_turn_recipe),
         {:ok, batch} <- fetch(id),
         {:ok, _turn} <-
           BrewTurns.set_recipe(
             batch,
             number,
             params["recipe_version_id"],
             conn.assigns.current_user,
             params["lock_version"]
           ) do
      json(conn, body(Repo.get!(Batch, batch.id), false))
    end
    |> ProductionErrors.handle(conn)
  end

  @doc "`POST /api/batches/:id/recipe/draft` `{ turn, name? }`: the new draft (`data`, as a version)."
  def draft(conn, %{"id" => id} = params) do
    with :ok <- allow(conn, :make_draft),
         {:ok, batch} <- fetch(id),
         {:ok, draft} <-
           BatchCopy.make_draft(batch, params["turn"], conn.assigns.current_user,
             name: blank(params["name"])
           ) do
      conn
      |> put_status(:created)
      |> json(%{data: RecipeJSON.version(RockcutApi.Recipes.get_version(draft.id))})
    end
  end

  ## Helpers

  @line_keys ~w(section product_id ingredient_id form amount_text use minutes day note bittering
    pitch_rate preferred_lot_id skipped move_bittering)

  defp line_attrs(params), do: Map.take(params, @line_keys)

  defp step_attrs(params), do: Map.take(params, ~w(type temp_f minutes note))

  defp scoped(opts, params) do
    opts
    |> Keyword.put(:scope, params["scope"])
    |> Keyword.put(:turn, params["turn"])
  end

  defp write(conn, id, action, fun) do
    with :ok <- allow(conn, action),
         {:ok, batch} <- fetch(id) do
      opts = [
        lock_version: conn.params["lock_version"],
        actor: conn.assigns.current_user,
        of: conn.params["of"]
      ]

      case fun.(batch, opts) do
        {:ok, _} ->
          json(conn, body(Repo.get!(Batch, batch.id), true))

        {:error, {:stale, _}} ->
          conn
          |> put_status(:conflict)
          |> json(
            Map.put(body(Repo.get!(Batch, batch.id), true), :errors, %{
              base: [Batches.stale_message()]
            })
          )

        other ->
          other
      end
    end
  end

  defp fetch(id) do
    case RockcutApi.Ids.parse(id) && Repo.get(Batch, RockcutApi.Ids.parse(id)) do
      %Batch{} = b -> {:ok, b}
      nil -> {:error, :not_found}
    end
  end

  defp allow(conn, action) do
    if Authz.can?(conn.assigns.current_user, action, :batch_recipe),
      do: :ok,
      else: {:error, :forbidden}
  end

  defp blank(nil), do: nil

  defp blank(s) when is_binary(s) do
    case String.trim(s) do
      "" -> nil
      t -> t
    end
  end

  defp blank(_), do: nil

  ## The body

  @doc false
  # D66 Stop 5: `checked_turn_ids` (the batch page has read every turn's
  # checks): a turn is fixed when finished or checked, with no query per turn.
  def body(%Batch{} = batch, with_version?, opts \\ []) do
    batch = Repo.preload(batch, [:brand, :split_parent])
    pnums = if is_nil(batch.batch_number), do: Batches.p_numbers(), else: %{}
    number = Batches.number_label(batch, pnums)
    turns = BrewTurns.list(batch.id)
    copied = BatchCopy.copied_versions(batch.id)
    root = batch.split_parent || batch
    versions = labels([root.recipe_version_id | Enum.map(turns, & &1.recipe_version_id)])

    {data, extras} =
      if with_version? do
        case BatchCopy.view(root) do
          {nil, _} -> {nil, nil}
          {v, extras} -> {version_json(v, extras, batch), extras}
        end
      else
        {nil, nil}
      end

    own = root.recipe_version_id in copied

    turn_rows =
      Enum.map(turns, fn t ->
        effective = t.recipe_version_id || root.recipe_version_id

        %{
          id: t.id,
          number: t.turn_number,
          status: t.status,
          recipe_version_id: t.recipe_version_id,
          version_id: effective,
          label: versions[effective],
          own_pick: not is_nil(t.recipe_version_id),
          copied: effective in copied,
          fixed: fixed?(t, opts[:checked_turn_ids]),
          lock_version: t.lock_version
        }
      end)

    mixed = turn_rows |> Enum.map(& &1.version_id) |> Enum.uniq() |> length() > 1

    %{
      data: data,
      copied: extras && extras.copied,
      batch: %{
        id: batch.id,
        label: "#{(batch.brand && batch.brand.name) || "Batch"} #{number}" |> String.trim(),
        number: number,
        status: batch.status,
        recipe_version_id: root.recipe_version_id,
        recipe_label: versions[root.recipe_version_id],
        own_recipe: own,
        own_recipe_label: if(own, do: "Own recipe · from #{versions[root.recipe_version_id]}"),
        mixed: mixed,
        turns: root.turns,
        lock_version: batch.lock_version,
        editable: is_nil(batch.split_parent_id) and batch.status not in ["completed", "dumped"],
        part: not is_nil(batch.split_parent_id)
      },
      turns: turn_rows,
      turn_options: turn_options(batch.brand_id)
    }
  end

  defp fixed?(t, nil), do: BrewTurns.fixed?(t)
  defp fixed?(t, checked), do: t.status == "finished" or MapSet.member?(checked, t.id)

  defp version_json(v, extras, batch) do
    json = RecipeJSON.version(v)

    lines =
      Enum.map(json.lines, fn l ->
        case Map.get(extras.lines, l.id) do
          nil ->
            l

          x ->
            l
            |> Map.merge(%{
              skipped: x.skipped,
              source_line_id: x.source_line_id,
              batch_line_id: x.batch_line_id,
              planned_amount: x.planned_amount,
              overridden: x.overridden,
              added_on_brew_day: x.added_on_brew_day
            })
            |> then(fn l ->
              if x.skipped, do: %{l | amount: x.amount, amount_text: x.amount_text}, else: l
            end)
        end
      end)

    # Stop 5: a copy's steps are the batch's own (their ids are the copy's).
    steps =
      Enum.map(json.steps, &Map.put(&1, :batch_step_id, if(extras.copied, do: &1.id)))

    %{json | lines: lines, steps: steps, lock_version: batch.lock_version}
  end

  defp labels(ids) do
    ids = ids |> Enum.reject(&is_nil/1) |> Enum.uniq()

    Repo.all(from(v in Version, where: v.id in ^ids, preload: :recipe))
    |> Map.new(&{&1.id, BatchRecipe.label(&1)})
  end

  # §4.1a: the brand's recipes in use first (each with its published
  # versions, newest first), then every other recipe in use ("Other recipes…").
  defp turn_options(brand_id) do
    Repo.all(
      from(v in Version,
        join: r in Recipe,
        on: r.id == v.recipe_id,
        join: b in assoc(r, :brand),
        where: r.status == "in_use" and v.status == "published",
        order_by: [b.name, r.position, r.id, desc: v.major, desc: v.minor],
        select: {r.id, r.name, r.brand_id, b.name, v}
      )
    )
    |> Enum.group_by(fn {rid, name, bid, bname, _} -> {rid, name, bid, bname} end, &elem(&1, 4))
    |> Enum.map(fn {{rid, name, bid, bname}, vs} ->
      %{
        recipe_id: rid,
        name: name,
        brand_id: bid,
        brand: bname,
        own_brand: bid == brand_id,
        versions:
          vs
          |> Enum.sort_by(&{-&1.major, -&1.minor})
          |> Enum.map(&%{id: &1.id, label: Version.display_label(&1)})
      }
    end)
    |> Enum.sort_by(&{not &1.own_brand, &1.brand, &1.name})
  end
end
