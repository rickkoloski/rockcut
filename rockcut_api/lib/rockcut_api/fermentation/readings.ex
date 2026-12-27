defmodule RockcutApi.Fermentation.Readings do
  @moduledoc """
  D69 §6.1–6.2 (decisions 17, 18, L10, L11, L13): a batch's **readings** in
  the tank after brew day.

    * `add/3`, `change/3` and `remove/3`, each one `BEGIN IMMEDIATE`
      transaction with a `batch_events` row (`ferm_reading_added`,
      `ferm_reading_changed`, `ferm_reading_removed`); `insert!/4` is the
      add inside another transaction (a Gravity check or FG check
      check-off, `Steps.complete/4`).
    * **What a reading takes:** `gravity` with `gravity_unit` (`plato`:
      −13.5 to 43.9 °P with up to 2 decimals; `sg`: 0.950–1.200 with up to
      4), kept as typed (D72 gap 12) and stored in °P; `temp_f` (25–120 °F,
      1 decimal); `ph` (0–14, 2 decimals); `at` (now, or a Denver time; not
      in the future with 2 minutes' grace, not before the first brew day,
      L10); `note` (up to 2,000). **A gravity or a temperature** (L11): pH
      alone isn't a reading.
    * `client_id`: a repeat answers the first (`repeat: true`);
      `lock_version` on change and remove (`{:stale_reading, reading}`).
    * Only once Brew day is checked off; a packaged batch refuses with a
      sentence (L1).

  Refusals are `{:invalid, %{base: [sentence]}}`.
  """
  import Ecto.Query

  alias RockcutApi.Repo
  alias RockcutApi.Accounts.User
  alias RockcutApi.Brewing.Batch
  alias RockcutApi.Fermentation.{Checks, Links, Reading}
  alias RockcutApi.Production.{BatchLog, Step, Steps}
  alias RockcutApi.Recipes.Calc
  alias RockcutApi.Scheduling.Recurrence

  @open ~w(fermenting conditioning)
  @grace 120
  @plato_min Decimal.new("-13.5")
  @plato_max Decimal.new("43.9")
  @sg_min Decimal.new("0.950")
  @sg_max Decimal.new("1.200")

  ## Reads

  @doc "Batch `batch_id`'s readings, oldest first, with who, device and step."
  def list(batch_id) do
    Repo.all(
      from(r in Reading,
        where: r.batch_id == ^batch_id,
        order_by: [r.at, r.id],
        preload: [:by, :device, production_step: [:step_type, :phase]]
      )
    )
  end

  @doc "The batch's latest reading with a gravity (nil: none)."
  def latest_gravity(batch_id) do
    Repo.one(
      from(r in Reading,
        where: r.batch_id == ^batch_id and not is_nil(r.gravity_plato),
        order_by: [desc: r.at, desc: r.id],
        limit: 1,
        preload: [:by, :device]
      )
    )
  end

  ## Writes

  @doc """
  Add a reading to `batch` as `actor`. `{:ok, %{reading, repeat}}`.
  """
  def add(%Batch{} = batch, attrs, %User{} = actor) do
    attrs = stringify(attrs)

    Repo.transaction(
      fn ->
        batch = writable!(batch)

        case repeat(batch, attrs["client_id"]) do
          %Reading{} = r -> %{reading: r, repeat: true}
          nil -> %{reading: insert!(batch, attrs, actor, nil), repeat: false}
        end
      end,
      mode: :immediate
    )
  end

  @doc """
  The add inside a caller's transaction (a Gravity check or FG check
  check-off): `step` is the step it was taken for (nil: none). Rolls back
  with the refusal.
  """
  def insert!(%Batch{} = batch, attrs, %User{} = actor, step, opts \\ []) do
    attrs = stringify(attrs)
    batch = writable!(batch)
    values = values!(attrs, batch, nil)

    reading =
      %Reading{
        batch_id: batch.id,
        production_step_id: step && step.id,
        by_id: actor.id,
        device_id: actor.on_device_id,
        client_id: blank(attrs["client_id"])
      }
      |> Ecto.Changeset.change(values)
      |> Repo.insert!()
      |> load!()

    if Keyword.get(opts, :event, true),
      do: Checks.event!(batch, "ferm_reading_added", actor, payload(reading))

    reading
  end

  @doc "Check a reading's values for `batch` without saving (a check-off's preview); rolls back with the refusal."
  def validate!(%Batch{} = batch, attrs) do
    batch = writable!(batch)
    values!(stringify(attrs), batch, nil)
    :ok
  end

  @doc """
  Change reading `id` (`gravity` + `gravity_unit`, `temp_f`, `ph`, `at`,
  `note`; `lock_version`). A field left out keeps its value; an empty one
  clears it (still a gravity or a temperature). `{:ok, reading}`.
  """
  def change(id, attrs, %User{} = actor) do
    attrs = stringify(attrs)

    Repo.transaction(
      fn ->
        {reading, batch} = writable_reading!(id)
        lock!(reading, attrs["lock_version"])
        values = values!(attrs, batch, reading)

        changed =
          reading
          |> Ecto.Changeset.change(values)
          |> then(fn cs ->
            if cs.changes == %{},
              do: cs,
              else: Ecto.Changeset.change(cs, lock_version: reading.lock_version + 1)
          end)

        if changed.changes == %{} do
          reading
        else
          new = changed |> Repo.update!() |> load!()

          Checks.event!(batch, "ferm_reading_changed", actor, %{
            reading_id: new.id,
            old: payload(reading),
            new: payload(new)
          })

          new
        end
      end,
      mode: :immediate
    )
  end

  @doc "Remove reading `id` (`lock_version`). An FG set from it keeps its value. `{:ok, reading}`."
  def remove(id, attrs, %User{} = actor) do
    attrs = stringify(attrs)

    Repo.transaction(
      fn ->
        {reading, batch} = writable_reading!(id)
        lock!(reading, attrs["lock_version"])
        Repo.delete!(reading)
        Checks.event!(batch, "ferm_reading_removed", actor, payload(reading))
        reading
      end,
      mode: :immediate
    )
  end

  ## Values

  # The columns from `attrs`; `old` (a change) keeps what isn't sent.
  defp values!(attrs, batch, old) do
    {gravity, typed_unit, typed_text} =
      if Map.has_key?(attrs, "gravity") or is_nil(old),
        do: gravity!(attrs["gravity"], attrs["gravity_unit"]),
        else: {old.gravity_plato, old.typed_unit, old.typed_text}

    temp =
      if Map.has_key?(attrs, "temp_f") or is_nil(old),
        do: number!(attrs["temp_f"], "the temperature", 25, 120, 1, "°F"),
        else: old.temp_f

    ph =
      if Map.has_key?(attrs, "ph") or is_nil(old),
        do: number!(attrs["ph"], "the pH", 0, 14, 2, nil),
        else: old.ph

    at =
      if (Map.has_key?(attrs, "at") and blank(attrs["at"]) != nil) or is_nil(old),
        do: at!(attrs["at"], batch),
        else: old.at

    note =
      if Map.has_key?(attrs, "note") or is_nil(old),
        do: note!(attrs["note"]),
        else: old.note

    if is_nil(gravity) and is_nil(temp) do
      invalid!(
        if ph,
          do: "Enter a gravity or a temperature. pH alone isn't a reading; add a note instead.",
          else: "Enter a gravity or a temperature."
      )
    end

    %{
      gravity_plato: gravity,
      typed_unit: typed_unit,
      typed_text: typed_text,
      temp_f: temp,
      ph: ph,
      at: at,
      note: note
    }
  end

  @doc """
  A typed gravity: `{plato, typed_unit, typed_text}` (all nil when blank),
  or a refusal. °P: −13.5 to 43.9 with up to 2 decimals; SG: 0.950–1.200
  with up to 4. The unit is the field's, never a guess (D66).
  """
  def gravity!(value, unit) do
    text = value |> to_text() |> String.trim()
    text = String.replace(text, ~r/^(-?)\./, "\\g{1}0.")

    cond do
      text == "" ->
        {nil, nil, nil}

      unit not in ["plato", "sg"] ->
        invalid!("Say whether the gravity is °P or SG.")

      true ->
        n =
          case Decimal.parse(text) do
            {d, ""} -> d
            _ -> invalid!("Enter the gravity as a number.")
          end

        places = places(text)

        case unit do
          "plato" ->
            if Decimal.lt?(n, @plato_min) or Decimal.gt?(n, @plato_max) or places > 2,
              do:
                invalid!(
                  "Enter °P from −13.5 to 43.9 with up to two decimals. For an SG like 1.059, switch to SG."
                )

            {n, "plato", text}

          "sg" ->
            if Decimal.lt?(n, @sg_min) or Decimal.gt?(n, @sg_max) or places > 4,
              do: invalid!("Enter SG from 0.950 to 1.200. For °P like 14.5, switch to °P.")

            plato =
              n |> Decimal.to_float() |> Calc.plato() |> Decimal.from_float() |> Decimal.round(4)

            {plato, "sg", text}
        end
    end
  end

  defp number!(value, what, min, max, places, unit) do
    text = value |> to_text() |> String.trim()

    if text == "" do
      nil
    else
      n =
        case Decimal.parse(text) do
          {d, ""} -> d
          _ -> invalid!("Enter #{what} as a number.")
        end

      range = "#{min}–#{max}#{if unit, do: " #{unit}", else: ""}"

      cond do
        Decimal.lt?(n, min) or Decimal.gt?(n, max) ->
          invalid!("Enter #{what} from #{range}.")

        places(text) > places ->
          invalid!(
            "Enter #{what} with up to #{places} decimal#{if places == 1, do: "", else: "s"}."
          )

        true ->
          n
      end
    end
  end

  # L10: now, or a Denver time; not in the future (2 minutes' grace), not before the first brew day.
  defp at!(value, batch) do
    at =
      case BatchLog.parse_at(value) do
        {:ok, at} -> at
        {:error, {:invalid, %{at: [sentence]}}} -> invalid!(sentence)
      end

    brew_on = Links.first_brew_on(batch)

    cond do
      DateTime.compare(at, DateTime.add(DateTime.utc_now(), @grace)) == :gt ->
        invalid!("A reading can't be in the future.")

      brew_on && Date.compare(local_date(at), brew_on) == :lt ->
        invalid!("A reading can't be before brew day (#{brew_on.month}/#{brew_on.day}).")

      true ->
        at
    end
  end

  defp note!(value) do
    case value |> to_text() |> String.trim() do
      "" -> nil
      t when byte_size(t) > 2000 -> invalid!("Keep the note to 2,000 characters.")
      t -> t
    end
  end

  defp places(text) do
    case String.split(text, ".") do
      [_, frac] -> String.length(frac)
      _ -> 0
    end
  end

  ## The event payload (TurnSentences says it)

  @doc "A reading's values for its event and the screen (gravity as stored and as typed)."
  def payload(%Reading{} = r) do
    local = DateTime.shift_zone!(r.at, Recurrence.zone())

    %{
      reading_id: r.id,
      gravity_plato: fmt(r.gravity_plato),
      typed_unit: r.typed_unit,
      typed_text: r.typed_text,
      temp_f: fmt(r.temp_f),
      ph: fmt(r.ph),
      note: r.note,
      date: Date.to_iso8601(DateTime.to_date(local)),
      time: Calendar.strftime(local, "%H:%M"),
      step_id: r.production_step_id,
      step: step_name(r)
    }
  end

  defp step_name(%Reading{production_step: %Step{} = s}), do: Steps.name(s)
  defp step_name(_), do: nil

  ## Helpers

  defp writable!(%Batch{} = batch) do
    batch = Repo.get(Batch, batch.id) || Repo.rollback(:not_found)

    cond do
      batch.status in ["completed", "dumped"] ->
        invalid!("This batch is packaged, so its readings can't change.")

      Checks.status(batch) not in @open ->
        invalid!("Add readings after Brew day is checked off.")

      true ->
        batch
    end
  end

  defp writable_reading!(id) do
    id = RockcutApi.Ids.parse(to_string(id)) || Repo.rollback(:not_found)
    reading = Repo.get(Reading, id) || Repo.rollback(:not_found)
    batch = Repo.get!(Batch, reading.batch_id)

    if batch.status in ["completed", "dumped"],
      do: invalid!("This batch is packaged, so its readings can't change.")

    {load!(reading), batch}
  end

  defp repeat(_batch, blank) when blank in [nil, ""], do: nil

  defp repeat(batch, client_id) do
    Repo.one(
      from(r in Reading, where: r.batch_id == ^batch.id and r.client_id == ^to_string(client_id))
    )
    |> case do
      nil -> nil
      r -> load!(r)
    end
  end

  defp lock!(_reading, blank) when blank in [nil, ""], do: :ok

  defp lock!(%Reading{lock_version: v} = r, given) do
    if to_string(v) == to_string(given), do: :ok, else: Repo.rollback({:stale_reading, r})
  end

  defp load!(%Reading{} = r),
    do: Repo.preload(r, [:by, :device, production_step: [:step_type, :phase]], force: true)

  defp local_date(at), do: at |> DateTime.shift_zone!(Recurrence.zone()) |> DateTime.to_date()

  defp to_text(nil), do: ""
  defp to_text(v) when is_binary(v), do: v
  defp to_text(v) when is_integer(v), do: Integer.to_string(v)
  defp to_text(v) when is_float(v), do: Float.to_string(v)
  defp to_text(%Decimal{} = d), do: Decimal.to_string(d, :normal)
  defp to_text(_), do: invalid!("Enter a number.")

  defp fmt(nil), do: nil
  defp fmt(%Decimal{} = d), do: d |> Decimal.normalize() |> Decimal.to_string(:normal)

  defp invalid!(sentence), do: Repo.rollback({:invalid, %{base: [sentence]}})

  defp blank(v) when v in [nil, ""], do: nil
  defp blank(v), do: v

  defp stringify(attrs) when is_map(attrs), do: Map.new(attrs, fn {k, v} -> {to_string(k), v} end)
  defp stringify(_), do: %{}
end
