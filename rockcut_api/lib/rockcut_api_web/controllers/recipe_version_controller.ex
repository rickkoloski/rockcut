defmodule RockcutApiWeb.RecipeVersionController do
  @moduledoc """
  D68 Stop 2: `/api/recipe_versions` (flat params). Reads (the version with
  `calc`, the Brew Log) for Brewery members, owners and the brewhouse
  device; every draft write for Brewery members and owners (`Authz`
  `:recipes`), people-only routes. Each draft write takes the
  `lock_version` its screen opened and answers the whole draft with `calc`;
  a stale one is 409 with "Someone else changed this draft. Here is the
  current one." and the current draft.
  """
  use RockcutApiWeb, :controller

  alias RockcutApi.{Authz, Recipes}
  alias RockcutApi.Production.BatchRecipe
  alias RockcutApi.Recipes.BrewLog
  alias RockcutApiWeb.{ProductionErrors, RecipeJSON, StaffCodeActing}

  action_fallback RockcutApiWeb.FallbackController

  def show(conn, %{"id" => id}) do
    with :ok <- allow(conn, :read),
         %{} = v <- Recipes.get_version(id) || {:error, :not_found},
         do: json(conn, %{data: RecipeJSON.version(v)})
  end

  def brew_log(conn, %{"id" => id} = params) do
    with :ok <- allow(conn, :read),
         {:ok, turn} <- turn(params["turn"]),
         %{} = v <- Recipes.get_version(id) || {:error, :not_found},
         do: json(conn, %{data: BrewLog.build(v, turn)})
  end

  defp turn(nil), do: {:ok, 1}

  defp turn(t) do
    case Integer.parse(to_string(t)) do
      {n, ""} when n in 1..3 -> {:ok, n}
      _ -> {:error, {:invalid, %{turn: ["must be 1, 2 or 3"]}}}
    end
  end

  def update(conn, %{"id" => id} = params),
    do: write(conn, id, &Recipes.update_version(id, params, &1))

  def delete(conn, %{"id" => id} = params) do
    with :ok <- allow(conn, :write) do
      case Recipes.discard(id, params, conn.assigns.current_user) do
        {:ok, :deleted} -> send_resp(conn, :no_content, "")
        other -> answer(conn, other)
      end
    end
  end

  # D67 §9.2: rename any version (`PUT /recipe_versions/:id/name`).
  def rename(conn, %{"id" => id} = params) do
    with :ok <- allow(conn, :write),
         {:ok, v} <- Recipes.rename_version(id, params, conn.assigns.current_user),
         do: json(conn, %{data: RecipeJSON.version(Recipes.get_version(v.id))})
  end

  # D67 §9.3: delete a published version no batch uses
  # (`DELETE /recipe_versions/:id/published`). A draft is discarded through
  # `delete/2`, so a stale discard can never remove a published version.
  def delete_published(conn, %{"id" => id}) do
    with :ok <- allow(conn, :write),
         {:ok, :deleted} <- Recipes.delete_published(id, conn.assigns.current_user),
         do: send_resp(conn, :no_content, "")
  end

  def draft(conn, %{"id" => id} = params) do
    with :ok <- allow(conn, :write),
         {:ok, v} <- Recipes.new_draft(id, params, conn.assigns.current_user) do
      conn |> put_status(:created) |> json(%{data: RecipeJSON.version(Recipes.get_version(v.id))})
    end
  end

  # D67 §4.3: a publish also answers `move_batches`, the unbrewed batches on
  # the recipe's other versions (the editor's "Move batches to x.y?").
  def publish(conn, %{"id" => id} = params) do
    with :ok <- allow(conn, :write),
         {:ok, lock} <- lock(params["lock_version"]) do
      case Recipes.publish(id, params["kind"], conn.assigns.current_user, lock) do
        {:ok, v} ->
          v = Recipes.get_version(v.id)

          json(conn, %{
            data: RecipeJSON.version(v),
            move_batches: BatchRecipe.move_candidates(v)
          })

        other ->
          answer(conn, other)
      end
    end
  end

  @doc """
  D67 §4.3: `POST /recipe_versions/:id/move_batches` `{ batch_ids,
  staff_code? }`: move the ticked batches to this version (Brewery people;
  the brewhouse device with a staff code, `StaffCodeActing` on
  `:production`). Answers `{ data: { moved: [ids] } }`.
  """
  def move_batches(conn, %{"id" => id} = params) do
    with {:ok, actor} <- StaffCodeActing.actor(conn, :production),
         {:ok, moved} <- BatchRecipe.move_batches(id, params["batch_ids"], actor) do
      body = %{data: %{moved: moved}}

      body =
        if actor.on_device_id, do: Map.put(body, :recorded_as, actor.name), else: body

      json(conn, body)
    end
    |> ProductionErrors.handle(conn)
  end

  defp lock(v) when is_integer(v), do: {:ok, v}

  defp lock(v) when is_binary(v) do
    case Integer.parse(v) do
      {n, ""} -> {:ok, n}
      _ -> {:error, {:invalid, %{lock_version: ["is invalid"]}}}
    end
  end

  defp lock(nil), do: {:error, {:invalid, %{lock_version: ["can't be blank"]}}}
  defp lock(_), do: {:error, {:invalid, %{lock_version: ["is invalid"]}}}

  def create_line(conn, %{"id" => id} = params),
    do: write(conn, id, &Recipes.create_line(id, params, &1))

  def update_line(conn, %{"id" => id, "line_id" => line_id} = params),
    do: write(conn, id, &Recipes.update_line(id, line_id, params, &1))

  def delete_line(conn, %{"id" => id, "line_id" => line_id} = params),
    do: write(conn, id, &Recipes.delete_line(id, line_id, params, &1))

  def order_lines(conn, %{"id" => id} = params),
    do: write(conn, id, &Recipes.order_lines(id, params, &1))

  def create_step(conn, %{"id" => id} = params),
    do: write(conn, id, &Recipes.create_step(id, params, &1))

  def update_step(conn, %{"id" => id, "step_id" => step_id} = params),
    do: write(conn, id, &Recipes.update_step(id, step_id, params, &1))

  def delete_step(conn, %{"id" => id, "step_id" => step_id} = params),
    do: write(conn, id, &Recipes.delete_step(id, step_id, params, &1))

  def order_steps(conn, %{"id" => id} = params),
    do: write(conn, id, &Recipes.order_steps(id, params, &1))

  def salts(conn, %{"id" => id} = params),
    do: write(conn, id, &Recipes.put_salts(id, params, &1))

  defp write(conn, _id, fun) do
    with :ok <- allow(conn, :write), do: answer(conn, fun.(conn.assigns.current_user))
  end

  defp answer(conn, {:ok, v}),
    do: json(conn, %{data: RecipeJSON.version(Recipes.get_version(v.id))})

  defp answer(conn, {:error, {:stale, id}}) do
    conn
    |> put_status(:conflict)
    |> json(%{
      data: RecipeJSON.version(Recipes.get_version(id)),
      errors: %{base: [Recipes.stale_message()]}
    })
  end

  defp answer(_conn, error), do: error

  defp allow(conn, action) do
    if Authz.can?(conn.assigns.current_user, action, :recipes),
      do: :ok,
      else: {:error, :forbidden}
  end
end
