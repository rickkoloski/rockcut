defmodule RockcutApi.Fermentation.Fg do
  @moduledoc """
  D69 §6.3 (decisions 8, 9, 15, 39, L12): **Set FG…**, the brewer's call.

  `set/3` sets (or changes) the batch's FG from one of its readings
  (`reading_id`) or a typed gravity (`gravity` + `gravity_unit`, kept as
  typed), with an optional `note`. The ABV it saves (L12): from the eOG in
  force at the reading's time, or for a typed FG the latest eOG
  (`Fermentation.Og`). Each set or change is a `batch_events` row
  (`fg_set`, `fg_changed`: the History and the Log). Changeable until the
  batch is packaged (L1); never set on its own (an FG check's Pass only
  offers it).
  """
  alias RockcutApi.Repo
  alias RockcutApi.Accounts.User
  alias RockcutApi.Brewing.Batch
  alias RockcutApi.Fermentation.{Checks, Og, Reading, Readings}
  alias RockcutApi.Scheduling.Recurrence

  @open ~w(fermenting conditioning)

  @doc "Set or change the FG. `{:ok, batch}` (with `fg_set_by`, `fg_device`)."
  def set(%Batch{} = batch, attrs, %User{} = actor) do
    attrs = Map.new(attrs, fn {k, v} -> {to_string(k), v} end)

    Repo.transaction(
      fn ->
        batch = writable!(batch)
        ledger = Og.ledger(batch)
        now = DateTime.utc_now(:second)

        {plato, typed_unit, typed_text, reading} =
          case attrs["reading_id"] do
            blank when blank in [nil, ""] ->
              case Readings.gravity!(attrs["gravity"], attrs["gravity_unit"]) do
                {nil, _, _} -> invalid!("Pick a reading or enter the FG.")
                {p, u, t} -> {p, u, t, nil}
              end

            id ->
              r = reading!(batch, id)
              {r.gravity_plato, r.typed_unit, r.typed_text, r}
          end

        # L12 as amended (QA fix 1, GAP 6; lead 2026-12-25): from a reading or
        # typed, the ABV is on the eOG in force now, so a sugar checked after
        # the FG's reading counts.
        eog = Og.eog_at(ledger, nil)
        abv = Og.abv(eog, Decimal.to_float(plato))
        note = note!(attrs["note"])
        old = values(batch)

        same? =
          old.fg_plato != nil and Decimal.eq?(batch.fg_plato, plato) and
            old.typed_text == typed_text and old.typed_unit == typed_unit and
            old.reading_id == (reading && reading.id) and old.note == note and
            old.abv == fmt(abv && Decimal.from_float(abv))

        # QA fix 1 (GAP 10): the same FG again (a retried save whose answer
        # was lost) changes nothing and logs nothing.
        if same?, do: Repo.rollback({:fg_unchanged, batch})

        updated =
          batch
          |> Ecto.Changeset.change(
            fg_plato: plato,
            fg_abv: abv && Decimal.from_float(abv),
            fg_typed_unit: typed_unit,
            fg_typed_text: typed_text,
            fg_reading_id: reading && reading.id,
            fg_set_at: now,
            fg_set_by_id: actor.id,
            fg_device_id: actor.on_device_id,
            fg_note: note
          )
          |> Repo.update!()

        new = values(updated)

        if old.fg_plato,
          do: Checks.event!(updated, "fg_changed", actor, %{old: old, new: new}),
          else: Checks.event!(updated, "fg_set", actor, new)

        Repo.preload(updated, [:fg_set_by, :fg_device], force: true)
      end,
      mode: :immediate
    )
    |> case do
      {:error, {:fg_unchanged, b}} ->
        {:ok, Repo.preload(b, [:fg_set_by, :fg_device], force: true)}

      other ->
        other
    end
  end

  @doc "The FG's values for an event and the screen (nil fields when not set)."
  def values(%Batch{} = b) do
    reading = b.fg_reading_id && Repo.get(Reading, b.fg_reading_id)

    %{
      fg_plato: fmt(b.fg_plato),
      typed_unit: b.fg_typed_unit,
      typed_text: b.fg_typed_text,
      abv: fmt(b.fg_abv),
      reading_id: b.fg_reading_id,
      reading_date: reading && reading.at |> local() |> DateTime.to_date() |> Date.to_iso8601(),
      note: b.fg_note
    }
  end

  defp reading!(batch, id) do
    id = RockcutApi.Ids.parse(to_string(id)) || invalid!("That reading isn't on this batch.")

    case Repo.get(Reading, id) do
      %Reading{batch_id: bid, gravity_plato: g} = r when bid == batch.id and not is_nil(g) -> r
      %Reading{batch_id: bid} when bid == batch.id -> invalid!("That reading has no gravity.")
      _ -> invalid!("That reading isn't on this batch any more.")
    end
  end

  defp writable!(%Batch{} = batch) do
    batch = Repo.get(Batch, batch.id) || Repo.rollback(:not_found)

    cond do
      batch.status in ["completed", "dumped"] ->
        invalid!("This batch is packaged, so its FG can't change.")

      Checks.status(batch) not in @open ->
        invalid!("Set FG after Brew day is checked off.")

      true ->
        batch
    end
  end

  defp note!(v) when v in [nil, ""], do: nil

  defp note!(v) when is_binary(v) do
    case String.trim(v) do
      "" -> nil
      t when byte_size(t) > 2000 -> invalid!("Keep the note to 2,000 characters.")
      t -> t
    end
  end

  defp note!(_), do: invalid!("Write the note as text.")

  defp local(at), do: DateTime.shift_zone!(at, Recurrence.zone())

  defp fmt(nil), do: nil
  defp fmt(%Decimal{} = d), do: d |> Decimal.normalize() |> Decimal.to_string(:normal)

  defp invalid!(sentence), do: Repo.rollback({:invalid, %{base: [sentence]}})
end
