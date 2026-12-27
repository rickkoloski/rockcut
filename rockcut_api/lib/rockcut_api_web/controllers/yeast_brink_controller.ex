defmodule RockcutApiWeb.YeastBrinkController do
  @moduledoc """
  D64 §6.3–§6.5: the brinks (`/api/yeast/brinks`, flat params).

  * `index` (with state; `all=true` takes retired ones too) and `history`:
    Brewery members and owners (`Authz` `:ingredients` read), with
    `can_manage` for the settings.
  * `create` / `update` / `delete`: the settings, Brewery managers and owners
    (`:yeast_settings`).
  * `pitch` / `dump` / `adjust` / `clean`: stock actions, Brewery members and
    owners (`:ingredients` write).
  * `remove_entry` (Stop 3, `DELETE /api/yeast/entries/:id`): Remove a
    mistaken pitch, dump or adjustment (`Harvests.remove_entry/2`: its maker
    or a Brewery manager). History marks each entry `can_remove`, and each
    count `can_change`, for the viewer.

  No device does any of it (the `:brewery` plug and `Authz.Device`), but:

  * `add_yeast` (D66 Stop 4, `POST /api/production/yeast/add`, §7.2): Add
    yeast to a brink by hand (`Harvests.add/2`), any Brewery member
    (`Authz` `:add_yeast` on `:yeast_brinks`) and the brewhouse device with a
    person's staff code. Its questions (a dirty brink, "dumped and replaced")
    are 409 `add_yeast_question`; the answer is the brink with its state.
  """
  use RockcutApiWeb, :controller

  alias RockcutApi.Authz
  alias RockcutApi.Yeast.{Brinks, Harvests}
  alias RockcutApiWeb.{ProductionErrors, StaffCodeActing}

  action_fallback RockcutApiWeb.FallbackController

  def index(conn, params) do
    with :ok <- allow(conn, :read, :ingredients) do
      user = conn.assigns.current_user

      json(conn, %{
        data: Brinks.list(all: params["all"] in ["true", true]),
        can_manage: Authz.can?(user, :manage, :yeast_settings),
        # D66 Stop 4: Add yeast by hand (decision 24): who may, the strains
        # and the purchased lots it can name.
        can_add: Authz.can?(user, :add_yeast, :yeast_brinks),
        strains: RockcutApi.Yeast.Harvests.yeast_products(),
        lots: RockcutApi.Production.TurnPitches.stock_lots()
      })
    end
  end

  def history(conn, %{"id" => id}) do
    with :ok <- allow(conn, :read, :ingredients),
         %{} = brink <- Brinks.get(id) || {:error, :not_found} do
      user = conn.assigns.current_user

      data =
        Enum.map(Brinks.history(brink), fn record ->
          %{
            record
            | entries:
                Enum.map(
                  record.entries,
                  &Map.put(&1, :can_remove, &1.removable and may_change?(user, &1))
                ),
              counts:
                Enum.map(
                  record.counts,
                  &Map.put(&1, :can_change, &1.changeable and may_change?(user, &1))
                )
          }
        end)

      json(conn, %{data: data})
    end
  end

  defp may_change?(user, %{entered_by: by}),
    do: Authz.can?(user, :change, {:yeast_record, %{entered_by_id: by && by.id}})

  def create(conn, params) do
    with :ok <- allow(conn, :manage, :yeast_settings),
         {:ok, brink} <- Brinks.create(params) do
      conn |> put_status(:created) |> json(%{data: one(brink.id)})
    end
  end

  def update(conn, %{"id" => id} = params) do
    with :ok <- allow(conn, :manage, :yeast_settings),
         %{} = brink <- Brinks.get(id) || {:error, :not_found},
         {:ok, brink} <- Brinks.update(brink, Map.delete(params, "id"), conn.assigns.current_user) do
      json(conn, %{data: one(brink.id)})
    end
  end

  def delete(conn, %{"id" => id}) do
    with :ok <- allow(conn, :manage, :yeast_settings),
         %{} = brink <- Brinks.get(id) || {:error, :not_found},
         {:ok, _} <- Brinks.delete(brink) do
      send_resp(conn, :no_content, "")
    end
  end

  def pitch(conn, %{"id" => id} = params), do: act(conn, id, &Harvests.pitch(&1, params, &2))
  def dump(conn, %{"id" => id} = params), do: act(conn, id, &Harvests.dump(&1, params, &2))
  def adjust(conn, %{"id" => id} = params), do: act(conn, id, &Harvests.adjust(&1, params, &2))
  def clean(conn, %{"id" => id}), do: act(conn, id, &Harvests.clean(&1, &2))

  # A stock action; the reply is the brink with its state now.
  defp act(conn, id, fun) do
    with :ok <- allow(conn, :write, :ingredients),
         {:ok, _} <- fun.(id, conn.assigns.current_user) do
      json(conn, %{data: one(String.to_integer(id))})
    end
  end

  def add_yeast(conn, params) do
    with :ok <- allow(conn, :add_yeast, :yeast_brinks),
         {:ok, actor} <- StaffCodeActing.actor(conn, :yeast_brinks, :add_yeast),
         {:ok, record} <- Harvests.add(Map.drop(params, ["staff_code"]), actor) do
      body = %{data: one(record.brink_id), record_id: record.id, status: record.status}
      body = if actor.on_device_id, do: Map.put(body, :recorded_as, actor.name), else: body
      json(conn, body)
    end
    |> ProductionErrors.handle(conn)
  end

  def remove_entry(conn, %{"id" => id}) do
    with :ok <- allow(conn, :write, :ingredients),
         {:ok, record} <- Harvests.remove_entry(id, conn.assigns.current_user) do
      json(conn, %{data: one(record.brink_id)})
    end
  end

  defp one(id), do: Enum.find(Brinks.list(all: true), &(&1.id == id))

  defp allow(conn, action, resource) do
    if Authz.can?(conn.assigns.current_user, action, resource),
      do: :ok,
      else: {:error, :forbidden}
  end
end
