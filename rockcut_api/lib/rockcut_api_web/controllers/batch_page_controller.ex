defmodule RockcutApiWeb.BatchPageController do
  @moduledoc """
  D66 Stop 5 (spec §9, decision 25, §11; tasks 4986, 6712): the batch page.

  `GET /api/production/batches/:id/page` (Brewery members, owners, the
  brewhouse device; `Authz` `:batch_page` `:read`): the whole page in one
  read:

    * `batch`: the batch as Edit Batch takes it, its label and the
      summary's flags (Source needed, Yeast source needed, No brew record);
    * `summary`: tanks, brew dates and IBU (`Production.BatchPage`); D69
      Stop 6: OG, eOG and volume from the OG ledger (with the reason for an
      OG of "—"), Phase, FG and ABV (Set FG, else the latest reading's),
      Attenuation and Next (`Fermentation.BatchSection`);
    * `fermentation`: the Fermentation section (D69 Stop 6), `og_ledger`
      (the Summary OG cell's ledger) and `typed` (Edit Batch's old typed
      values, "typed before D69", L16);
    * `recipe`: the recipe summary (`BatchRecipeController.body/3`: the
      recipe or own recipe, Mixed recipes, the turns' picks and options) and
      `lines`, planned against used per line, turn by turn;
    * `turns`: a row per turn (status, brew date, brewer, OG, volume, IBU);
    * `yeast`: D64's Yeast section with the turns' pitches (nil when the
      viewer can't see the ingredients);
    * `log`: the log timeline (`Production.BatchLog`) with the
      Fermentation screen's step check-offs and eOG changes, in the same
      sentences as its Log stage (`Fermentation.Screen.batch_log/1`, L19);
    * `need`: D67's Need for the batch;
    * `can`: what the viewer may do here.

  Its query count doesn't grow with the batch's turns (`ReadMemo`).

  `POST /api/production/batches/:id/log_entries` `{notes, at}`: Add note
  (`:batch_page` `:add_note`; the brewhouse device with a person's staff
  code, `StaffCodeActing`). `at` is Denver wall-clock time (4986). Answers
  the new entry as the timeline lists it.
  """
  use RockcutApiWeb, :controller

  alias RockcutApi.{Authz, Brewing, Planning, ReadMemo, Repo}
  alias RockcutApi.Brewing.Batch
  alias RockcutApi.Production.{BatchLog, BatchPage, Batches, BrewDay, TurnPitches}
  alias RockcutApi.Yeast.Generations

  alias RockcutApiWeb.{
    BatchRecipeController,
    ProductionErrors,
    ProductionScheduleController,
    StaffCodeActing
  }

  import RockcutApiWeb.JSONHelpers, only: [batch: 1, batch_need: 4, for_viewer: 2]

  action_fallback RockcutApiWeb.FallbackController

  def show(conn, %{"id" => id}) do
    viewer = conn.assigns.current_user

    with :ok <- allow(viewer, :read),
         {:ok, b} <- fetch(id) do
      json(conn, for_viewer(%{data: ReadMemo.run(fn -> page(b, viewer) end)}, viewer))
    end
  end

  def add_note(conn, %{"id" => id} = params) do
    with :ok <- allow(conn.assigns.current_user, :add_note),
         {:ok, actor} <- StaffCodeActing.actor(conn, :batch_page, :add_note),
         {:ok, b} <- fetch(id),
         {:ok, entry} <-
           BatchLog.add_note(b, Map.take(params, ["notes", "at", "client_id"]), actor) do
      body = %{data: Map.delete(BatchLog.entry(entry), :order)}
      body = if actor.on_device_id, do: Map.put(body, :recorded_as, actor.name), else: body

      conn
      |> put_status(:created)
      |> json(for_viewer(body, conn.assigns.current_user))
    end
    |> ProductionErrors.handle(conn)
  end

  ## The page

  defp page(%Batch{} = b, viewer) do
    built = BatchPage.build(b)
    ferm = RockcutApi.Fermentation.BatchSection.build(b, built)
    pnums = Batches.p_numbers()
    device? = Authz.device?(viewer)
    recipe = BatchRecipeController.body(b, false, checked_turn_ids: built.checked_turn_ids)

    data =
      batch(b)
      |> Map.merge(%{
        label: Batches.number_label(b, pnums),
        title: Batches.label(b, pnums),
        yeast_source_needed: MapSet.member?(TurnPitches.source_needed_ids([b.id]), b.id),
        no_brew_record: BrewDay.no_record?(b.id),
        source_needed: built.summary.source_needed,
        packaged: b.status in ["completed", "dumped"],
        part: not is_nil(b.split_parent_id),
        # D72 Stop 4 (§10, L15): "Brew day not checked off · Check off".
        brew_day_unchecked: BrewDay.unchecked_brew_days(b),
        # D72 §7.1: the Yeast section's "Planned source: YB2 · Change".
        planned_pitch_source:
          if(is_nil(b.split_parent_id), do: RockcutApi.Production.PlannedPitch.json(b))
      })

    %{
      batch: data,
      summary: Map.merge(built.summary, ferm.summary),
      fermentation: ferm.fermentation,
      og_ledger: ferm.og_ledger,
      typed: ferm.typed,
      recipe: Map.put(recipe, :lines, built.recipe),
      turns: Enum.map(built.turns, &Map.delete(&1, :calc)),
      yeast:
        if(Authz.can?(viewer, :read, :ingredients),
          do: Generations.batch_page(b.id, viewer)
        ),
      log: RockcutApi.Fermentation.Screen.batch_log(b),
      need: need(b),
      can: %{
        edit: not device?,
        delete: not device?,
        edit_recipe: not device? and Authz.can?(viewer, :write, :batch_recipe),
        make_draft: not device? and Authz.can?(viewer, :make_draft, :batch_recipe),
        pick_turn_recipe: not device? and Authz.can?(viewer, :pick_turn_recipe, :batch_recipe),
        add_note: Authz.can?(viewer, :add_note, :batch_page),
        brew: Authz.can?(viewer, :read, {:brew_turn, :any}),
        # D72 §11: set the planned pitch source here (people; the device on the turn screen).
        planned_source: not device? and Authz.can?(viewer, :write, :production),
        # D72 Stop 4 (L15): "Brew day not checked off · Check off" (the step route's own rule; the device with a code).
        check_off: Authz.can?(viewer, :write, :production),
        device: device?
      }
    }
  end

  defp need(%Batch{} = b) do
    need = Planning.need()
    entries = Planning.for_batch(need, b.id)
    short_items = for e <- entries, Decimal.gt?(e.short, 0), uniq: true, do: e.item
    on_order = ProductionScheduleController.on_order(short_items, need.item_info)
    locations = Map.new(RockcutApi.Ingredients.Locations.list(), &{&1.id, &1.name})
    batch_need(b.id, need, locations, on_order)
  end

  ## Helpers

  defp allow(viewer, action) do
    if Authz.can?(viewer, action, :batch_page), do: :ok, else: {:error, :forbidden}
  end

  defp fetch(id) do
    case RockcutApi.Ids.parse(to_string(id)) do
      nil ->
        {:error, :not_found}

      bid ->
        case Repo.get(Batch, bid) do
          %Batch{} -> {:ok, Brewing.get_batch!(bid)}
          nil -> {:error, :not_found}
        end
    end
  end
end
