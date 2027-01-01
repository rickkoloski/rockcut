defmodule RockcutApiWeb.FermentationController do
  @moduledoc """
  D69 Stop 1 (spec §5, §11): a batch's dry hop and fermenter lines after
  brew day, and checking them off (`Fermentation.Checks`). API only in
  Stop 1; the Fermentation screen (Stop 2) reads and writes through these.

    * `GET /api/production/batches/:id/fermentation/lines`: the summed lines
      (`key`, `recipe_day`, effective `day`, `kind`, `name`, `amount`,
      `unit`, `per_turn`, `step_id`) with each one's `check` (nil: to do);
    * `POST /api/production/batches/:id/fermentation/checks` `{lines: [{key,
      amount, lots}], added_at, client_id, group}`: one line or a group, in
      one transaction; answers the lines, the new `checks`, `stepped` (the
      steps that checked themselves off) and `repeat`;
    * `PATCH /api/production/fermentation_checks/:id` `{amount, lots,
      added_at, lock_version}` (a correction) and `DELETE` (un-check,
      `lock_version` in the body); both answer the lines.

  D69 Stop 2 (spec §4, §5):

    * `GET /api/production/batches/:id/fermentation`: the Fermentation
      screen in one read (`Fermentation.Screen`);
    * `DELETE /api/production/batches/:id/fermentation/lines/:key`: ⋮ →
      Remove from this batch (`Checks.remove/3`); answers `stepped` and
      `held` as a check does.

  A device write's reply names the person it was recorded as
  (`recorded_as`, the acting window's "Acting as …").

  Brewery members and owners (`Authz` `:fermentation`); the brewhouse
  device reads, and writes with a person's staff code (`Authz.Device`,
  `StaffCodeActing`, decided for the code's person with the same action). A
  check changed since is 409 `stale_ferm_check` with a sentence.
  """
  use RockcutApiWeb, :controller

  alias RockcutApi.{Authz, Repo, Tasks}
  alias RockcutApi.Brewing.Batch

  alias RockcutApi.Fermentation.{
    Abv,
    Added,
    Check,
    Checks,
    Fg,
    Links,
    Og,
    Readings,
    Screen,
    Yeast
  }

  alias RockcutApi.Production.{Draw, Undo}
  alias RockcutApi.Scheduling.Recurrence
  alias RockcutApiWeb.{FermNumbers, ProductionErrors, StaffCodeActing}

  action_fallback RockcutApiWeb.FallbackController

  require Logger

  # QA fix 2 (GAP 1): no route here answers an HTML 500 page (dev's
  # `debug_errors`); an unexpected error is a JSON 500 with a sentence. A
  # transaction it broke saved nothing; what an earlier write saved stays.
  # Exceptions that carry a status under 500 (404s, 400s) go on as before.
  def action(conn, opts) do
    super(conn, opts)
  rescue
    e ->
      if Plug.Exception.status(e) < 500, do: reraise(e, __STACKTRACE__)

      Logger.error(Exception.format(:error, e, __STACKTRACE__))

      conn
      |> put_status(:internal_server_error)
      |> json(%{
        error: "server_error",
        message: "Something went wrong on the server. Reload to see what is saved."
      })
  end

  def screen(conn, %{"id" => id}) do
    with :ok <- allow(conn, :read),
         {:ok, batch} <- fetch(id) do
      screen = Screen.build(batch, Tasks.today(), viewer: conn.assigns.current_user)
      json(conn, %{data: Map.delete(screen, :ledger)})
    end
    |> ProductionErrors.handle(conn)
  end

  def remove_line(conn, %{"id" => id, "key" => key}) do
    with :ok <- allow(conn, :remove),
         {:ok, actor} <- StaffCodeActing.actor(conn, :fermentation, :remove),
         :ok <- FermNumbers.check(conn.params),
         {:ok, batch} <- fetch(id),
         {:ok, result} <- Checks.remove(batch, key, actor) do
      reply(conn, actor, %{
        data: lines_json(Repo.get!(Batch, batch.id)),
        removed: result.removed,
        stepped: result.stepped,
        held: held_json(result.held)
      })
    end
    |> errors(conn)
  end

  @doc """
  D73 (§6): `POST …/fermentation/lines/:key/put_back`, the removed line's
  **Undo** (`Checks.put_back/3`; the same people as Remove). `reopened`: the
  step the removal had checked off; `repeat`: the line was back already.
  """
  def put_back_line(conn, %{"id" => id, "key" => key}) do
    with :ok <- allow(conn, :remove),
         {:ok, actor} <- StaffCodeActing.actor(conn, :fermentation, :remove),
         :ok <- FermNumbers.check(conn.params),
         {:ok, batch} <- fetch(id),
         {:ok, result} <- Checks.put_back(batch, key, actor) do
      reply(conn, actor, %{
        data: lines_json(Repo.get!(Batch, batch.id)),
        put_back: result.put_back,
        reopened: result.reopened,
        repeat: result.repeat
      })
    end
    |> errors(conn)
  end

  def lines(conn, %{"id" => id}) do
    with :ok <- allow(conn, :read),
         {:ok, batch} <- fetch(id) do
      json(conn, %{data: lines_json(batch)})
    end
    |> ProductionErrors.handle(conn)
  end

  def check(conn, %{"id" => id} = params) do
    with :ok <- allow(conn, :check),
         {:ok, actor} <- StaffCodeActing.actor(conn, :fermentation, :check),
         :ok <- FermNumbers.check(conn.params),
         {:ok, batch} <- fetch(id),
         {:ok, result} <- Checks.check(batch, params, actor) do
      reply(conn, actor, %{
        data: lines_json(batch),
        checks: Enum.map(result.checks, &check_json/1),
        stepped: result.stepped,
        # Lead decision 1.1 #3: a step that couldn't check itself off stays
        # open; the lines are checked. "FDH stays open: <the sentence>".
        held: held_json(result.held),
        repeat: result.repeat
      })
    end
    |> errors(conn)
  end

  def correct(conn, %{"id" => check_id} = params) do
    with :ok <- allow(conn, :correct),
         {:ok, actor} <- StaffCodeActing.actor(conn, :fermentation, :correct),
         :ok <- FermNumbers.check(conn.params),
         {:ok, result} <- Checks.correct(check_id, params, actor) do
      reply(conn, actor, %{
        data: lines_json(Repo.get!(Batch, result.check.batch_id)),
        check: check_json(result.check),
        repeat: result.repeat,
        switched: Enum.map(result.switched, &%{&1 | amount: fmt(&1.amount)})
      })
    end
    |> errors(conn)
  end

  def uncheck(conn, %{"id" => check_id} = params) do
    with :ok <- allow(conn, :uncheck),
         {:ok, actor} <- StaffCodeActing.actor(conn, :fermentation, :uncheck),
         :ok <- FermNumbers.check(conn.params),
         {:ok, result} <- Checks.uncheck(check_id, params, actor) do
      reply(conn, actor, %{
        data: lines_json(Repo.get!(Batch, result.batch_id)),
        reopened: result.reopened
      })
    end
    |> errors(conn)
  end

  ## Readings, FG and + Add addition (Stop 3)

  # The dialogs' read outside the screen (the Gantt's and the board's
  # Gravity check / FG check, Set FG from the Crash reminder).
  def readings(conn, %{"id" => id}) do
    with :ok <- allow(conn, :read),
         {:ok, batch} <- fetch(id) do
      json(conn, %{data: readings_payload(batch)})
    end
    |> ProductionErrors.handle(conn)
  end

  def add_reading(conn, %{"id" => id} = params) do
    with :ok <- allow(conn, :reading),
         {:ok, actor} <- StaffCodeActing.actor(conn, :fermentation, :reading),
         :ok <- FermNumbers.check(conn.params),
         {:ok, batch} <- fetch(id),
         {:ok, result} <- Readings.add(batch, params, actor) do
      reply(conn, actor, %{
        data: readings_payload(batch),
        reading_id: result.reading.id,
        repeat: result.repeat
      })
    end
    |> errors(conn)
  end

  def change_reading(conn, %{"id" => reading_id} = params) do
    with :ok <- allow(conn, :reading),
         {:ok, actor} <- StaffCodeActing.actor(conn, :fermentation, :reading),
         :ok <- FermNumbers.check(conn.params),
         {:ok, reading} <- Readings.change(reading_id, Map.delete(params, "id"), actor) do
      reply(conn, actor, %{data: readings_payload(Repo.get!(Batch, reading.batch_id))})
    end
    |> errors(conn)
  end

  def remove_reading(conn, %{"id" => reading_id} = params) do
    with :ok <- allow(conn, :reading),
         {:ok, actor} <- StaffCodeActing.actor(conn, :fermentation, :reading),
         :ok <- FermNumbers.check(conn.params),
         {:ok, reading} <- Readings.remove(reading_id, params, actor) do
      reply(conn, actor, %{data: readings_payload(Repo.get!(Batch, reading.batch_id))})
    end
    |> errors(conn)
  end

  def set_fg(conn, %{"id" => id} = params) do
    with :ok <- allow(conn, :set_fg),
         {:ok, actor} <- StaffCodeActing.actor(conn, :fermentation, :set_fg),
         :ok <- FermNumbers.check(conn.params),
         {:ok, batch} <- fetch(id),
         {:ok, batch} <- Fg.set(batch, params, actor) do
      reply(conn, actor, %{data: readings_payload(batch)})
    end
    |> errors(conn)
  end

  @doc """
  D73 (§5): `PUT …/fermentation/recorded_abv` (`abv`, `note`, or
  `use_calculated`) and `PUT …/fermentation/listed_abv` (`abv`, `note`, or
  `use_suggested`; with the `actual` the dialog showed), each with the
  `lock_version` it opened. Both answer the
  Fermentation screen's `abv` block. After packaging too.
  """
  def record_abv(conn, params), do: put_abv(conn, params, :record_abv, &Abv.record/3)
  def list_abv(conn, params), do: put_abv(conn, params, :list_abv, &Abv.list/3)

  defp put_abv(conn, %{"id" => id} = params, action, write) do
    with :ok <- allow(conn, action),
         {:ok, actor} <- StaffCodeActing.actor(conn, :fermentation, action),
         :ok <- FermNumbers.check(conn.params),
         {:ok, batch} <- fetch(id),
         {:ok, batch} <- write.(batch, params, actor) do
      reply(conn, actor, %{
        data: %{batch_id: batch.id, abv: Abv.json(batch, conn.assigns.current_user)}
      })
    end
    |> errors(conn)
  end

  def add_line(conn, %{"id" => id} = params) do
    with :ok <- allow(conn, :add_line),
         {:ok, actor} <- StaffCodeActing.actor(conn, :fermentation, :add_line),
         :ok <- FermNumbers.check(conn.params),
         {:ok, batch} <- fetch(id),
         {:ok, result} <- Added.add(batch, params, actor) do
      reply(conn, actor, %{data: lines_json(batch), key: result.key, repeat: result.repeat})
    end
    |> errors(conn)
  end

  ## The Yeast stage (Stop 4)

  @doc """
  D69 Stop 4 (§8, panel 6): `GET …/fermentation/pitch_form`, the Pitch
  form's sources for Add to pitch (today), read when the dialog opens.
  """
  def pitch_form(conn, %{"id" => id}) do
    with :ok <- allow(conn, :read),
         {:ok, batch} <- fetch(id) do
      json(conn, %{data: Yeast.pitch_form(batch)})
    end
    |> ProductionErrors.handle(conn)
  end

  @doc """
  `POST …/fermentation/pitches` (Add to pitch: `source`, `product_id`,
  `brink_id` + `lb` + `lock_version`, `lot_id` + `quantity`, `pitched_on`,
  `note`, `client_id`); `PATCH /fermentation_pitches/:id` (a correction),
  `DELETE` (take it back) and `POST …/:id/link` (Link a source). Each
  answers the pitch (or `removed`).
  """
  def add_pitch(conn, %{"id" => id} = params) do
    with :ok <- allow(conn, :pitch),
         {:ok, actor} <- StaffCodeActing.actor(conn, :fermentation, :pitch),
         :ok <- FermNumbers.check(conn.params),
         {:ok, batch} <- fetch(id),
         {:ok, result} <- Yeast.add_pitch(batch, Map.delete(params, "id"), actor) do
      reply(conn, actor, %{data: %{pitch: Yeast.pitch_json(result.pitch)}, repeat: result.repeat})
    end
    |> errors(conn)
  end

  def correct_pitch(conn, %{"id" => pitch_id} = params) do
    with :ok <- allow(conn, :pitch),
         {:ok, actor} <- StaffCodeActing.actor(conn, :fermentation, :pitch),
         :ok <- FermNumbers.check(conn.params),
         {:ok, result} <- Yeast.correct_pitch(pitch_id, Map.delete(params, "id"), actor) do
      reply(conn, actor, %{data: %{pitch: Yeast.pitch_json(result.pitch)}})
    end
    |> errors(conn)
  end

  def remove_pitch(conn, %{"id" => pitch_id} = params) do
    with :ok <- allow(conn, :pitch),
         {:ok, actor} <- StaffCodeActing.actor(conn, :fermentation, :pitch),
         :ok <- FermNumbers.check(conn.params),
         {:ok, _batch} <- Yeast.remove_pitch(pitch_id, Map.delete(params, "id"), actor) do
      reply(conn, actor, %{data: %{removed: pitch_id}})
    end
    |> errors(conn)
  end

  def link_pitch(conn, %{"id" => pitch_id} = params) do
    with :ok <- allow(conn, :pitch),
         {:ok, actor} <- StaffCodeActing.actor(conn, :fermentation, :pitch),
         :ok <- FermNumbers.check(conn.params),
         {:ok, result} <- Yeast.link_pitch(pitch_id, Map.delete(params, "id"), actor) do
      reply(conn, actor, %{data: %{pitch: Yeast.pitch_json(result.pitch)}})
    end
    |> errors(conn)
  end

  @doc """
  D69 Stop 4 (decision 37): `POST …/fermentation/plug_dumps`, + Plug dump:
  a Plug dump step added today and checked off, in one write with one Undo
  (`undo_token`, D48's).
  """
  def add_plug_dump(conn, %{"id" => id}) do
    with :ok <- allow(conn, :yeast_step),
         {:ok, actor} <- StaffCodeActing.actor(conn, :fermentation, :yeast_step),
         :ok <- FermNumbers.check(conn.params),
         {:ok, batch} <- fetch(id),
         {:ok, {result, token}} <-
           Undo.track(actor, %{batches: [batch.id]}, fn -> Yeast.add_plug_dump(batch, actor) end) do
      reply(conn, actor, %{
        data: %{step_id: result.step_id, renumbered: []},
        undo_token: token
      })
    end
    |> errors(conn)
  end

  defp readings_payload(%Batch{} = batch) do
    batch = Repo.get!(Batch, batch.id)
    ledger = Og.ledger(batch)
    brew_on = Links.first_brew_on(batch)
    readings = Screen.readings_json(batch, ledger, brew_on)

    %{
      batch_id: batch.id,
      readings: readings,
      fg: Screen.fg_json(batch, readings, ledger),
      eog: Og.eog_at(ledger, DateTime.utc_now()),
      brewed_on: brew_on,
      packaged: batch.status in ["completed", "dumped"]
    }
  end

  ## JSON

  defp lines_json(%Batch{} = batch) do
    brew_on = Links.first_brew_on(batch)
    links = Map.get(Links.by_batch([batch.id]), batch.id, %{})

    for l <- Checks.lines(batch) do
      %{
        key: l.key,
        recipe_day: l.recipe_day,
        day: Links.effective_day(links, brew_on, l.recipe_day, l.kind),
        on: Links.effective_on(links, brew_on, l.recipe_day, l.kind),
        kind: l.kind,
        section: l.section,
        use: l.use,
        name: l.name,
        amount: fmt(l.amount),
        unit: l.unit,
        per_turn: Enum.map(l.per_turn, &%{turn: &1.turn, amount: fmt(&1.amount)}),
        step_id: l.step_id,
        check: l.check && check_json(l.check)
      }
    end
  end

  defp check_json(%Check{} = c) do
    %{
      id: c.id,
      amount: fmt(c.amount),
      unit: c.unit,
      source_needed: fmt(c.source_needed),
      added_at: c.added_at,
      added_time: clock(c.added_at),
      checked_at: c.checked_at,
      by: c.checked_by && %{id: c.checked_by.id, name: c.checked_by.name},
      device: c.device && c.device.name,
      lock_version: c.lock_version,
      group_key: c.group_key,
      lots:
        Enum.map(c.movements, fn m ->
          %{
            movement_id: m.id,
            lot_id: m.lot_id,
            lot_number: Draw.lot_label(m.lot),
            location_id: m.location_id,
            amount: m |> Draw.drawn(c.unit) |> Decimal.round(4) |> fmt()
          }
        end)
    }
  end

  ## Helpers

  defp held_json(held),
    do:
      Enum.map(
        held,
        &%{step_id: &1.step_id, name: &1.name, message: ProductionErrors.sentence(&1.reason)}
      )

  # D40's `recorded_as` on a device write (the acting window names the person).
  defp reply(conn, actor, body) do
    body = if actor.on_device_id, do: Map.put(body, :recorded_as, actor.name), else: body
    json(conn, body)
  end

  defp allow(conn, action) do
    if Authz.can?(conn.assigns.current_user, action, :fermentation),
      do: :ok,
      else: {:error, :forbidden}
  end

  defp fetch(id) do
    case RockcutApi.Ids.parse(to_string(id)) &&
           Repo.get(Batch, RockcutApi.Ids.parse(to_string(id))) do
      %Batch{} = b -> {:ok, b}
      _ -> {:error, :not_found}
    end
  end

  defp errors(result, conn) do
    case result do
      {:error, {:stale_reading, reading}} ->
        conn
        |> put_status(:conflict)
        |> json(%{error: "stale_reading", message: stale_reading_message(reading)})

      {:error, {:stale_pitch, pitch}} ->
        conn
        |> put_status(:conflict)
        |> json(%{error: "stale_pitch", message: stale_pitch_message(pitch)})

      {:error, :ferm_check_conflict} ->
        conn
        |> put_status(:conflict)
        |> json(%{
          error: "stale_ferm_check",
          message: "Someone checked one of these lines just now. It shows what it is now."
        })

      # QA fix 2 (GAP 20): the sentence names the line's latest action, and
      # the stored check comes back so the open dialog shows what is stored.
      {:error, {:stale_ferm_check, %Check{} = check}} ->
        stored = Checks.load(check.id)

        conn
        |> put_status(:conflict)
        |> json(%{
          error: "stale_ferm_check",
          message: Checks.stale_sentence(stored || check),
          check: stored && Screen.check_json(stored)
        })

      {:error, {:stale_ferm_check, _}} ->
        conn
        |> put_status(:conflict)
        |> json(%{
          error: "stale_ferm_check",
          message: "Someone changed this line since you opened it. It shows what it is now."
        })

      other ->
        ProductionErrors.handle(other, conn)
    end
  end

  defp stale_pitch_message(p) do
    p = Repo.preload(p, :pitched_by)
    who = (p.pitched_by && p.pitched_by.name) || "Someone"
    "#{who} changed this pitch at #{clock(p.updated_at)}. It shows what it is now."
  end

  defp stale_reading_message(r) do
    r = Repo.preload(r, :by)
    who = (r.by && r.by.name) || "Someone"
    "#{who} changed this reading at #{clock(r.updated_at)}. It shows what it is now."
  end

  defp clock(nil), do: nil
  defp clock(at), do: at |> DateTime.shift_zone!(Recurrence.zone()) |> Calendar.strftime("%H:%M")

  defp fmt(nil), do: nil
  defp fmt(%Decimal{} = d), do: d |> Decimal.normalize() |> Decimal.to_string(:normal)
end
