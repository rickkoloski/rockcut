defmodule RockcutApi.Fermentation.Abv do
  @moduledoc """
  D73 (spec §5): a batch's **actual** and **listed** ABV. The one place
  either is worked out: the Fermentation screen, the batch page, and the
  Batches list all read them here.

  **Actual** = the recorded ABV, else the calculated one (Set FG's
  `fg_abv`, else the `actual_abv` typed before D69).

  **Listed** (`listed/4`):

    * a dumped batch, and the parent of a split: none;
    * set by a brewer: that number. Outside the tolerance of the actual it's
      flagged, unless the actual is still the one it was saved against
      (`accepted`);
    * packaged: the number saved at packaging, flagged when the actual is
      now further off than the tolerance; "Not set" when none was saved;
    * open: the suggestion (`suggested/3`), flagged when it isn't the
      brand's target.

  Every number is rounded to tenths first (half up), and the math is on
  whole tenths. Exactly the tolerance is within it.

  **Writes:** `record/3` and `list/3` (people, and the brewhouse device with
  a staff code), `packaged!/2` and `unpackaged!/2` (`Production.Steps`, in
  its transaction). Each change is a `batch_events` row: `abv_recorded`,
  `abv_cleared`, `abv_listed`, `abv_listed_cleared`, `abv_listed_packaged`,
  and `abv_carried_over` (below).
  FG, attenuation, and the readings never change here.

  **A split** (`split!/3`; Matt, 2026-12-31): each part starts with a copy of
  the parent's recorded ABV (`abv_carried_over`), its own from then on. The
  listed ABV isn't copied.
  """
  import Ecto.Query, only: [from: 2]

  alias RockcutApi.{Authz, BrewerySettings, Repo}
  alias RockcutApi.Accounts.User
  alias RockcutApi.Brewing.Batch
  alias RockcutApi.Fermentation.Checks
  alias RockcutApi.Production.{BatchEvent, Batches, BatchLog}
  alias RockcutApi.Scheduling.Recurrence

  @open ~w(fermenting conditioning)
  @record_kinds ~w(abv_recorded abv_cleared abv_carried_over)
  @list_kinds ~w(abv_listed abv_listed_cleared abv_listed_packaged)
  @people [:recorded_abv_by, :recorded_abv_device, :listed_abv_by, :listed_abv_device]
  @no_record [
    recorded_abv: nil,
    recorded_abv_note: nil,
    recorded_abv_at: nil,
    recorded_abv_by_id: nil,
    recorded_abv_device_id: nil
  ]
  @no_listed [
    listed_abv: nil,
    listed_abv_source: nil,
    listed_abv_actual: nil,
    listed_abv_note: nil,
    listed_abv_at: nil,
    listed_abv_by_id: nil,
    listed_abv_device_id: nil
  ]

  ## The rules (pure)

  @doc "`%{value, source, calculated}`: `source` is `:recorded`, `:calculated`, or nil (not known)."
  def actual(%Batch{} = b) do
    calculated = tenths(b.fg_abv || b.actual_abv)
    recorded = tenths(b.recorded_abv)

    %{
      value: number(recorded || calculated),
      source:
        cond do
          recorded -> :recorded
          calculated -> :calculated
          true -> nil
        end,
      calculated: number(calculated)
    }
  end

  @doc """
  The ABV the Targets' This batch row and the Summary show: the actual, as
  everywhere else. With no actual at all and no FG, the latest reading's
  (`latest`, `source` `:latest`).
  """
  def shown(%Batch{} = b, latest) do
    actual = actual(b)

    if is_nil(actual.value) and is_nil(b.fg_plato) and latest != nil,
      do: %{value: latest, source: :latest},
      else: Map.take(actual, [:value, :source])
  end

  @doc "The number closest to `target` within `tolerance` of `actual` (nil with no actual)."
  def suggested(actual, target, tolerance),
    do: number(suggest(tenths(actual), tenths(target), tenths(tolerance)))

  defp suggest(nil, _target, _tolerance), do: nil
  defp suggest(actual, nil, _tolerance), do: actual
  defp suggest(actual, target, tol), do: target |> max(actual - tol) |> min(actual + tol)

  @doc """
  `%{value, source, suggested, flag, text, accepted}`. `source`: `:brewer`,
  `:packaged`, `:suggested`, or nil. `flag`: the sentence to show as a
  warning. `text`: why there is no number. `split_parent: true` for the
  parent of a split.
  """
  def listed(%Batch{} = b, target, tolerance, opts \\ []) do
    actual = b |> actual() |> Map.fetch!(:value) |> tenths()
    tol = tenths(tolerance)
    target = tenths(target)
    saved = tenths(b.listed_abv)
    packaged? = b.status == "completed"

    base = %{
      value: nil,
      source: nil,
      suggested: number(suggest(actual, target, tol)),
      flag: nil,
      text: nil,
      accepted: false
    }

    cond do
      b.status == "dumped" or opts[:split_parent] == true ->
        %{base | suggested: nil}

      saved != nil and b.listed_abv_source == "brewer" ->
        off? = outside?(saved, actual, tol)
        accepted? = off? and tenths(b.listed_abv_actual) == actual

        %{
          base
          | value: number(saved),
            source: :brewer,
            accepted: accepted?,
            flag: if(off? and not accepted?, do: off_sentence(saved, actual))
        }

      packaged? and saved != nil ->
        off? = outside?(saved, actual, tol)

        %{
          base
          | value: number(saved),
            source: :packaged,
            flag: if(off?, do: off_sentence(saved, actual))
        }

      packaged? ->
        %{base | text: "Not set"}

      actual == nil ->
        %{base | text: "Not set until the ABV is known"}

      true ->
        value = suggest(actual, target, tol)

        %{
          base
          | value: number(value),
            source: :suggested,
            flag: if(outside?(target, actual, tol), do: missed_sentence(actual, target, value))
        }
    end
  end

  defp outside?(nil, _actual, _tol), do: false
  defp outside?(_number, nil, _tol), do: false
  defp outside?(number, actual, tol), do: abs(number - actual) > tol

  defp off_sentence(saved, actual),
    do: "Listed is #{shown_tenths(abs(saved - actual))} from the actual."

  @doc """
  What an accepted listed ABV says in place of a flag (`listed`:
  `listed/4`'s answer), nil when it isn't one: "Listed is 0.5 from the
  actual. Jake Brewer chose this."
  """
  def accepted_text(%Batch{} = batch, %{accepted: true} = listed) do
    by = Repo.preload(batch, :listed_abv_by).listed_abv_by

    off_sentence(tenths(listed.value), tenths(actual(batch).value)) <>
      " #{if(by, do: by.name, else: "A brewer")} chose this."
  end

  def accepted_text(_batch, _listed), do: nil

  defp missed_sentence(actual, target, value) do
    way = if actual > target, do: "over", else: "under"

    "Actual is #{shown_tenths(abs(actual - target))} #{way} target. Listed at #{shown_tenths(value)}%."
  end

  ## Reads

  @doc "`%{batch_id => listed/4's answer}` for `batches`: two queries whatever the page (and one for brands not loaded)."
  def listed_for([]), do: %{}

  def listed_for(batches) do
    tolerance = tolerance()
    parents = split_parents(Enum.map(batches, & &1.id))

    for b <- Repo.preload(batches, :brand), into: %{} do
      {b.id, listed(b, target(b), tolerance, split_parent: MapSet.member?(parents, b.id))}
    end
  end

  @doc "`listed/4`'s answer for one batch."
  def listed_of(%Batch{} = batch), do: listed_for([batch])[batch.id]

  @doc """
  The Fermentation screen's `abv` block, and what both writes answer. With
  a `viewer`, `can` says what they may do here now (nil without one).
  Histories are newest first.
  """
  def json(%Batch{} = batch, viewer \\ nil) do
    batch = Repo.preload(batch, [:brand | @people])
    actual = actual(batch)
    listed = listed_of(batch)

    {recorded, listings} =
      batch.id
      |> BatchLog.timeline()
      |> Enum.filter(&(&1.source == "batch" and &1.kind in (@record_kinds ++ @list_kinds)))
      |> Enum.reverse()
      |> Enum.split_with(&(&1.kind in @record_kinds))

    %{
      lock_version: batch.lock_version,
      target: batch |> target() |> tenths() |> number(),
      tolerance: tolerance() |> tenths() |> number(),
      actual:
        Map.merge(actual, %{
          recorded:
            batch.recorded_abv &&
              saved(
                batch.recorded_abv_note,
                batch.recorded_abv_at,
                batch.recorded_abv_by,
                batch.recorded_abv_device
              ),
          history: recorded
        }),
      listed:
        Map.merge(listed, %{
          accepted_text: accepted_text(batch, listed),
          saved:
            if(listed.source in [:brewer, :packaged],
              do:
                saved(
                  batch.listed_abv_note,
                  batch.listed_abv_at,
                  batch.listed_abv_by,
                  batch.listed_abv_device
                )
            ),
          history: listings
        }),
      can: viewer && can(batch, viewer)
    }
  end

  defp can(batch, viewer) do
    open? = is_nil(refusal(batch, :record))

    %{
      record: open? and Authz.can?(viewer, :record_abv, :fermentation),
      list: open? and Authz.can?(viewer, :list_abv, :fermentation)
    }
  end

  defp saved(note, at, by, device) do
    local = at && DateTime.shift_zone!(at, Recurrence.zone())

    %{
      note: note,
      at: at,
      date: local && DateTime.to_date(local),
      time: local && Calendar.strftime(local, "%H:%M"),
      by: by && %{id: by.id, name: by.name},
      device: device && device.name
    }
  end

  defp target(%Batch{brand: %{target_abv: target}}), do: target
  defp target(_), do: nil

  defp tolerance, do: BrewerySettings.get().listed_abv_tolerance

  defp split_parents(ids) do
    from(b in Batch, where: b.split_parent_id in ^ids, distinct: true, select: b.split_parent_id)
    |> Repo.all()
    |> MapSet.new()
  end

  ## Writes

  @doc """
  Record the actual ABV: `abv` (0 to 100, one decimal) and `note`, or
  `use_calculated: true`, which clears the recorded one. `{:ok, batch}`.
  The same again changes nothing, whatever `lock_version` it sends; a real
  change with an old one is `{:error, {:conflict, sentence}}`.
  """
  def record(%Batch{} = batch, attrs, %User{} = actor) do
    write(
      batch,
      attrs,
      :record,
      fn batch, attrs ->
        before = actual(batch)
        old = %{abv: text(before.value), source: before.source, note: batch.recorded_abv_note}

        if yes?(attrs["use_calculated"]) do
          unless is_nil(batch.recorded_abv) do
            {@no_record, "abv_cleared", %{old: old, calculated: text(before.calculated)}}
          end
        else
          abv = number!(attrs["abv"], "actual ABV")
          note = note!(attrs["note"])

          unless tenths(batch.recorded_abv) == abv and batch.recorded_abv_note == note do
            {[
               recorded_abv: decimal(abv),
               recorded_abv_note: note,
               recorded_abv_at: DateTime.utc_now(:second),
               recorded_abv_by_id: actor.id,
               recorded_abv_device_id: actor.on_device_id
             ], "abv_recorded",
             %{
               old: old,
               new: %{abv: shown_tenths(abv), note: note},
               calculated: text(before.calculated)
             }}
          end
        end
      end,
      actor
    )
  end

  @doc """
  Set the listed ABV: `abv` and `note` as `record/3`, or `use_suggested:
  true`: on an open batch that clears the brewer's number, and on a
  packaged one it saves the suggestion as the packaged number.

  `actual`: the actual ABV the person saw (nil for none). When it's another
  number now, a real change is `{:error, {:conflict, sentence}}`: Set FG
  changes the actual but not `lock_version`. Left out, nothing is checked.
  """
  def list(%Batch{} = batch, attrs, %User{} = actor) do
    write(
      batch,
      attrs,
      :list,
      fn batch, attrs ->
        now = listed_of(batch)
        actual = actual(batch).value

        old = %{
          abv: text(now.value),
          source: now.source,
          note: if(now.source == :brewer, do: batch.listed_abv_note),
          actual: text(number(tenths(batch.listed_abv_actual)))
        }

        event = fn abv, source, note ->
          %{
            old: old,
            new: %{abv: shown_tenths(abv), source: source, note: note},
            actual: text(actual)
          }
        end

        cond do
          not yes?(attrs["use_suggested"]) ->
            abv = number!(attrs["abv"], "listed ABV")
            note = note!(attrs["note"])

            same? =
              now.source == :brewer and tenths(now.value) == abv and
                batch.listed_abv_note == note and
                tenths(batch.listed_abv_actual) == tenths(actual)

            unless same?,
              do:
                {listing(abv, "brewer", actual, note, actor), "abv_listed",
                 event.(abv, "brewer", note)}

          batch.status != "completed" ->
            if now.source == :brewer,
              do: {@no_listed, "abv_listed_cleared", %{old: old, suggested: text(now.suggested)}}

          is_nil(now.suggested) ->
            invalid!("There is no suggested ABV until the actual ABV is known.")

          now.source == :packaged and now.value == now.suggested ->
            nil

          true ->
            abv = tenths(now.suggested)

            {listing(abv, "packaged", actual, nil, actor), "abv_listed",
             event.(abv, "packaged", nil)}
        end
      end,
      actor
    )
  end

  # One write: refused by status, then `fun`'s `{changes, kind, payload}` (nil:
  # nothing changes, and nothing is written), then the version.
  defp write(%Batch{id: id}, attrs, what, fun, actor) do
    attrs = Map.new(attrs, fn {k, v} -> {to_string(k), v} end)

    Repo.transaction(
      fn ->
        batch = Repo.get(Batch, id) || Repo.rollback(:not_found)
        if sentence = refusal(batch, what), do: invalid!(sentence)

        case fun.(batch, attrs) do
          nil ->
            batch

          {changes, kind, payload} ->
            if what == :list, do: seen_actual!(batch, attrs)

            case Batches.check_version(id, attrs["lock_version"]) do
              :ok -> :ok
              {:error, reason} -> Repo.rollback(reason)
            end

            batch |> Ecto.Changeset.change(changes) |> Repo.update!()
            event!(batch, kind, actor, payload)
            Batches.bump_versions!([id])
            Repo.get!(Batch, id)
        end
      end,
      mode: :immediate
    )
  end

  defp seen_actual!(batch, %{"actual" => seen}) do
    now = tenths(actual(batch).value)
    seen = if seen in [nil, ""], do: nil, else: number!(seen, "actual ABV")

    unless seen == now do
      is =
        if now,
          do: "The actual ABV is #{shown_tenths(now)}% now.",
          else: "The actual ABV isn't known now."

      Repo.rollback({:conflict, "#{is} Check the listed ABV again."})
    end
  end

  defp seen_actual!(_batch, _attrs), do: :ok

  defp refusal(%Batch{} = batch, what) do
    cond do
      Batches.split_parent?(batch) ->
        "This batch was split. Set it on each part."

      batch.status == "dumped" ->
        "This batch was dumped, so its ABV can't change."

      batch.status == "completed" or Checks.status(batch) in @open ->
        nil

      what == :record ->
        "Record the actual ABV after Brew day is checked off."

      true ->
        "Set the listed ABV after Brew day is checked off."
    end
  end

  ## Packaging

  @doc """
  A full Package step just completed `batch` (in the caller's transaction):
  saves the suggestion as the listed ABV, as `actor`. A brewer's number
  stays; with no suggestion nothing is saved.
  """
  def packaged!(%Batch{} = batch, actor) do
    now = listed_of(batch)

    if now.source != :brewer and now.suggested != nil do
      actual = actual(batch).value
      abv = tenths(now.suggested)

      batch
      |> Ecto.Changeset.change(listing(abv, "packaged", actual, nil, actor))
      |> Repo.update!()

      event!(batch, "abv_listed_packaged", actor, %{
        new: %{abv: shown_tenths(abv), source: "packaged"},
        actual: text(actual)
      })
    end

    :ok
  end

  @doc "That step was un-checked: the number saved at packaging goes (a brewer's stays)."
  def unpackaged!(%Batch{} = batch, actor) do
    if batch.listed_abv_source == "packaged" do
      batch |> Ecto.Changeset.change(@no_listed) |> Repo.update!()

      event!(batch, "abv_listed_cleared", actor, %{
        old: %{abv: text(number(tenths(batch.listed_abv))), source: "packaged"},
        unpackaged: true
      })
    end

    :ok
  end

  defp listing(abv, source, actual, note, actor) do
    [
      listed_abv: decimal(abv),
      listed_abv_source: source,
      listed_abv_actual: actual |> tenths() |> decimal(),
      listed_abv_note: note,
      listed_abv_at: DateTime.utc_now(:second),
      listed_abv_by_id: actor && actor.id,
      listed_abv_device_id: actor && actor.on_device_id
    ]
  end

  ## A split

  @doc """
  `batch` was just split into `part_ids` (in the caller's transaction): its
  recorded ABV, with the note, when, who, and device, goes onto each part.
  With none recorded nothing is written.
  """
  def split!(%Batch{recorded_abv: nil}, _part_ids, _actor), do: :ok

  def split!(%Batch{} = batch, part_ids, actor) do
    copy = batch |> Map.take(Keyword.keys(@no_record)) |> Map.to_list()

    for id <- part_ids do
      part = Batch |> Repo.get!(id) |> Ecto.Changeset.change(copy) |> Repo.update!()

      event!(part, "abv_carried_over", actor, %{
        abv: text(actual(batch).value),
        note: batch.recorded_abv_note
      })
    end

    :ok
  end

  @doc "Undo split, before the parts' events go to the parent: drops the carried-over ones."
  def unsplit!(part_ids) do
    Repo.delete_all(
      # authz-boundary: data invariant
      from(e in BatchEvent, where: e.batch_id in ^part_ids and e.kind == "abv_carried_over")
    )

    :ok
  end

  # `actor` is nil only where `Steps.uncomplete/1` or `Splits.split/2` is
  # called without one.
  defp event!(batch, kind, actor, payload) do
    Repo.insert!(%BatchEvent{
      batch_id: batch.id,
      kind: kind,
      payload: payload,
      by_id: actor && actor.id,
      device_id: actor && actor.on_device_id,
      at: DateTime.utc_now(:second)
    })
  end

  ## What a request sends

  defp number!(value, name) do
    text = if is_number(value), do: to_string(value), else: value

    cond do
      not is_binary(text) or String.trim(text) == "" ->
        invalid!("Enter the #{name}.")

      not (String.trim(text) =~ ~r/\A-?(\d{1,12}(\.\d{0,12})?|\.\d{1,12})\z/) ->
        invalid!("Enter the #{name} as a number.")

      true ->
        {:ok, d} = text |> String.trim() |> pad() |> Decimal.cast()

        cond do
          Decimal.lt?(d, 0) or Decimal.gt?(d, 100) ->
            invalid!("The #{name} must be between 0 and 100 %.")

          not Decimal.eq?(Decimal.round(d, 1), d) ->
            invalid!("Enter the #{name} with one decimal at most, like 4.2.")

          true ->
            tenths(d)
        end
    end
  end

  defp pad(text),
    do: text |> String.replace(~r/\A(-?)\./, "\\g{1}0.") |> String.trim_trailing(".")

  defp note!(v) when v in [nil, ""], do: nil

  defp note!(v) when is_binary(v) do
    case String.trim(v) do
      "" -> nil
      t -> if String.length(t) > 2000, do: invalid!("Keep the note to 2,000 characters."), else: t
    end
  end

  defp note!(_), do: invalid!("Write the note as text.")

  defp yes?(v), do: v in [true, "true"]

  defp invalid!(sentence), do: Repo.rollback({:invalid, %{base: [sentence]}})

  ## Tenths

  defp tenths(nil), do: nil
  defp tenths(n) when is_integer(n), do: n * 10
  defp tenths(f) when is_float(f), do: f |> Decimal.from_float() |> tenths()

  defp tenths(%Decimal{} = d),
    do: d |> Decimal.mult(10) |> Decimal.round(0, :half_up) |> Decimal.to_integer()

  defp number(nil), do: nil
  defp number(t), do: t / 10

  defp decimal(nil), do: nil
  defp decimal(t), do: Decimal.new(1, t, -1)

  defp shown_tenths(t), do: "#{div(t, 10)}.#{rem(t, 10)}"
  defp text(nil), do: nil
  defp text(value), do: value |> tenths() |> shown_tenths()
end
