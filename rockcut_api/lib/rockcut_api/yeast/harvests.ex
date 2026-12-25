defmodule RockcutApi.Yeast.Harvests do
  @moduledoc """
  D64 §4.5, §5.2, §6.3–§6.4: the yeast in a brink and every write to it.

  Every write runs in one `BEGIN IMMEDIATE` transaction (D60's pattern), reads
  the brink's open record inside it, never takes on hand below 0 ("YB2 has
  18 lb", 422) and bumps the record's `lock_version`; a write sent with the
  version it opened is refused (409) when someone else has written since.

  * `harvest/2`: a harvest into a brink (Stop 3 calls it from the Yeast
    harvest step; nothing else does). A dirty brink asks first
    (`{:yeast_question, :dirty, brink}`; `dirty_ok` records anyway and clears
    the mark), then a brink with yeast in it (`{:yeast_question, :has_yeast,
    brink}`; `brink_answer` `on_top` adds to the record, `empty` closes it
    with an `adjusted` entry to 0; the answer carries the `record_id` it was
    asked about, and for `empty` its `lock_version`, else it's asked again;
    "Emptied when the 11/22 harvest went in",
    with no dirty mark and no Clean task). The record's strains and
    generation are refolded (`Rules.fold/1`), and the brink's Count task is
    opened, due the harvest day.
  * `pitch/3`, `dump/3`, `adjust/3`: draw down, empty, or set the weight.
    Reaching 0 closes the record (`emptied`, `emptied_on`), marks the brink
    dirty and opens its Clean task, due that day.
  * `clean/2`: Mark clean (a dirty brink only): clears the mark and ticks
    the open Clean task.
  * `unrecord_step/2` (Stop 3, §5.4): un-checking a Yeast harvest step (or
    Undo of its check-off) takes its entry out, refolds the record or voids
    it, and deletes the open Count task unless another harvest still needs
    it. Refused once anything was pitched, dumped, adjusted or counted on
    that record after the entry (`{:yeast_locked, brink}`, 409).
  * `remove_entry/2` (Stop 3, spec §8, A8, lead item 7): Remove on a brink's
    History takes out a mistaken `pitched`, `dumped` or `adjusted` entry
    (its maker or a Brewery manager), only the record's latest entry with
    no count after it; one that closed the record reopens it (unless the
    brink has a newer record), clears the dirty mark and deletes the open
    Clean task. A harvest goes only by un-checking its step, and the
    "Emptied when the … harvest went in" adjustment never goes.
  """
  import Ecto.Query

  alias RockcutApi.{Authz, Repo, Tasks}
  alias RockcutApi.Brewing.Batch
  alias RockcutApi.Ingredients.{Catalog, Product}

  alias RockcutApi.Yeast.{
    Backdating,
    BoardTasks,
    Brink,
    Count,
    Entry,
    Generations,
    Harvest,
    HarvestProduct,
    Rules
  }

  @max_lb Decimal.new(10_000)

  ## Reads

  @doc "The brink's open (`in_brink`) record, or nil."
  def open_record(brink_id) do
    Repo.one(from h in Harvest, where: h.brink_id == ^brink_id and h.status == "in_brink")
  end

  @doc "On hand of a record: the sum of its entries, in lb."
  def on_hand(%Harvest{id: id}), do: on_hand(id)

  def on_hand(id) when is_integer(id) do
    Repo.one(from e in Entry, where: e.harvest_id == ^id, select: sum(e.quantity_lb)) ||
      Decimal.new(0)
  end

  @doc "The day the record's yeast was first harvested (the earliest `harvested` date), or nil."
  def first_harvested_on(record_id) do
    Repo.one(
      from e in Entry,
        where: e.harvest_id == ^record_id and e.kind in ["harvested"],
        select: min(e.occurred_on)
    )
  end

  @doc """
  Lead decisions 5 (gap 3, Matt): the refusal of a pitch or count dated `on`
  before the record's first harvest, or nil. The Pitch, count, Adjust and Dump
  actions ask (the last two: lead decisions 6);
  it isn't a rule of the entries themselves (D63's brew day must never be
  left unrecorded because of a yeast record).
  """
  def before_harvest(brink, record, on) do
    first = first_harvested_on(record.id)

    if first && Date.before?(on, first) do
      {:invalid,
       %{base: ["#{brink.name}'s yeast was harvested #{short(first)}. Pick that day or later."]}}
    end
  end

  @doc "A record's strains (product ids, in order)."
  def product_ids(harvest_id) do
    Repo.all(
      from l in HarvestProduct,
        where: l.harvest_id == ^harvest_id,
        order_by: l.product_id,
        select: l.product_id
    )
  end

  ## Harvest

  @doc """
  Harvest into a brink. `attrs` (flat): `brink_id`, `lb` (> 0, 2 dp),
  `occurred_on` (not in the future), `batch_id` (the source batch),
  `product_ids` (yeast products) and `generation` (1 or more), `note`,
  `production_step_id` (Stop 3), `dirty_ok`, `brink_answer`
  (`on_top` / `empty`). `{:ok, record}`, `{:error, {:yeast_question, kind,
  brink}}`, or the 422.
  """
  def harvest(attrs, actor) do
    with {:ok, lb} <- lb(attrs["lb"]),
         {:ok, on} <- date(attrs["occurred_on"]),
         {:ok, batch_id} <- batch(attrs["batch_id"]),
         {:ok, ids} <- strains(attrs["product_ids"]),
         {:ok, generation} <- generation(attrs["generation"]) do
      write(fn ->
        brink = active_brink!(attrs["brink_id"])
        open = open_record(brink.id)

        cond do
          brink.dirty and not truthy?(attrs["dirty_ok"]) ->
            Repo.rollback({:yeast_question, :dirty, brink})

          open && not answers?(attrs, open) ->
            Repo.rollback({:yeast_question, :has_yeast, brink})

          # Gap 19: answered about yeast that has gone since.
          is_nil(open) and id(attrs["record_id"]) != nil ->
            refuse("#{brink.name} is empty now. Save again to harvest into it.")

          true ->
            :ok
        end

        if brink.dirty do
          brink |> Ecto.Changeset.change(dirty: false, dirty_since: nil) |> Repo.update!()
        end

        open =
          if open && attrs["brink_answer"] == "empty" do
            empty_for_harvest!(brink, open, on, actor)
            nil
          else
            open
          end

        record = open || Repo.insert!(%Harvest{brink_id: brink.id, status: "in_brink"})

        insert_entry!(
          record,
          %{
            kind: "harvested",
            quantity_lb: lb,
            occurred_on: on,
            batch_id: batch_id,
            production_step_id: attrs["production_step_id"],
            product_ids: ids,
            generation: generation,
            note: note(attrs["note"]),
            cleared_dirty: brink.dirty,
            cleared_dirty_since: if(brink.dirty, do: brink.dirty_since || on)
          },
          actor
        )

        record = refold!(record)
        BoardTasks.open!(brink, "recount", on, actor)
        record
      end)
    end
  end

  # Lead decisions 7 (gap 19): the answer is about the record it was asked
  # about; "This brink is empty" about that record as it was (`lock_version`).
  defp answers?(attrs, open) do
    id(attrs["record_id"]) == open.id and
      case attrs["brink_answer"] do
        "on_top" -> true
        "empty" -> version(attrs["lock_version"]) == open.lock_version
        _ -> false
      end
  end

  defp id(v) when is_integer(v) or is_binary(v), do: RockcutApi.Ids.parse(to_string(v))
  defp id(_), do: nil

  # "This brink is empty" (A6): the old record closes at 0 with the note; no
  # dirty mark and no Clean task, since the brink is being filled now.
  # Its Count task goes too (the harvest opens its own), its due day kept on
  # the adjustment (gap 4). Dated the harvest's day, but not before the old
  # record's latest entry or count (gap 16).
  defp empty_for_harvest!(brink, record, on, actor) do
    left = on_hand(record)

    closed_on =
      [
        Repo.one(from e in Entry, where: e.harvest_id == ^record.id, select: max(e.occurred_on)),
        Repo.one(from c in Count, where: c.harvest_id == ^record.id, select: max(c.counted_on))
      ]
      |> Enum.reject(&is_nil/1)
      |> then(&Enum.max([on | &1], Date))

    task = BoardTasks.open_task(brink.id, "recount")

    if Decimal.gt?(left, 0) do
      insert_entry!(
        record,
        %{
          kind: "adjusted",
          quantity_lb: Decimal.negate(left),
          occurred_on: closed_on,
          note: "Emptied when the #{short(on)} harvest went in",
          closed_recount_due_on: task && (task.due_on || on)
        },
        actor
      )
    end

    delete_open_task!(brink, "recount", actor)

    record
    |> Ecto.Changeset.change(
      status: "emptied",
      emptied_on: closed_on,
      lock_version: record.lock_version + 1
    )
    |> Repo.update!()
  end

  @doc """
  The record's strains and generation from its `harvested` entries
  (`Rules.fold/1`), rewritten; bumps `lock_version`.
  """
  def refold!(%Harvest{} = record) do
    entries = Repo.all(from e in Entry, where: e.harvest_id == ^record.id)

    case Rules.fold(entries) do
      nil ->
        record

      state ->
        Repo.delete_all(from l in HarvestProduct, where: l.harvest_id == ^record.id)

        Repo.insert_all(
          HarvestProduct,
          Enum.map(state.product_ids, &%{harvest_id: record.id, product_id: &1})
        )

        record
        |> Ecto.Changeset.change(
          generation: state.generation,
          coferment: state.coferment,
          lock_version: record.lock_version + 1
        )
        |> Repo.update!()
    end
  end

  ## Add yeast by hand (D66 decision 24)

  @source_kinds ~w(lab brewery starter batch)

  @doc """
  D66 §7.2 (decision 24; L19): yeast added to a brink by hand, with no
  harvest step. `attrs` (flat): `brink_id`, `occurred_on` (not in the
  future), `lb` (> 0, 2 dp), `product_ids` (yeast strains), `generation`
  (0 = the Mother, up to 999), `source_kind` (`lab` with an optional
  `source_lot_id`; `brewery` with `source_name`; `starter`; `batch` with
  `source_batch_id`, packaged batches too), `note`; `draw_down` (a lab lot:
  `true` writes a `used` movement of `draw_quantity` whole bricks or
  pitchables on that lot, decision 24c; no lot, no movement, L19);
  `dirty_ok`; `replace_answer` `"dumped"` with `record_id` and
  `record_lock_version` (the "dumped and replaced" answer).

  Strains and generation default from a source batch (24a,
  `Generations.defaults/1`), else generation 0 for lab yeast.

  Where the record goes is `Backdating.place/2` (24b): an ordinary add opens
  a record (a dirty brink asks first, `{:add_yeast_question, :dirty, brink,
  nil}`); one dated before an existing record is history, closed the day
  before the next record starts ("Replaced by the 12/10 record"), with no
  dirty mark and no task; one inside the open record with nothing after the
  day asks `{:add_yeast_question, :replace, brink, record}` and, answered,
  dumps the old record that day and opens the new one; one with a later
  entry is refused with a sentence naming it. `{:ok, record}`.
  """
  def add(attrs, actor) do
    attrs = Map.new(attrs, fn {k, v} -> {to_string(k), v} end)

    with {:ok, kind} <- source_kind(attrs["source_kind"]),
         {:ok, lb} <- lb(attrs["lb"]),
         {:ok, on} <- date(attrs["occurred_on"]),
         {:ok, source} <- source(kind, attrs),
         defaults = source[:batch_id] && Generations.defaults(source.batch_id),
         {:ok, ids} <- add_strains(blank_list(attrs["product_ids"]), source, defaults),
         {:ok, generation} <- add_generation(attrs["generation"], kind, defaults),
         {:ok, draw} <- draw_down(attrs, source) do
      write(fn ->
        brink = active_brink!(attrs["brink_id"])

        case Backdating.place(record_facts(brink.id), on) do
          :new ->
            if brink.dirty and not truthy?(attrs["dirty_ok"]),
              do: Repo.rollback({:add_yeast_question, :dirty, brink, nil})

            open_added!(brink, on, lb, ids, generation, kind, source, attrs, actor)

          {:replaced_by, next, closes_on} ->
            history_added!(
              brink,
              on,
              closes_on,
              next,
              lb,
              ids,
              generation,
              kind,
              source,
              attrs,
              actor
            )

          {:ask_replace, %{id: record_id}} ->
            record = Repo.get!(Harvest, record_id)

            unless replace_answered?(attrs, record),
              do: Repo.rollback({:add_yeast_question, :replace, brink, record})

            dump_for_add!(brink, record, on, actor)
            open_added!(brink, on, lb, ids, generation, kind, source, attrs, actor)

          {:refuse, _record, event} ->
            refuse(Backdating.sentence(brink.name, event))
        end
        |> tap(fn _ -> if draw, do: draw_lot!(draw, on, actor) end)
      end)
    end
  end

  # Every record of the brink (voided ones left out) as `Backdating` reads it.
  defp record_facts(brink_id) do
    records =
      Repo.all(from h in Harvest, where: h.brink_id == ^brink_id and h.status != "voided")

    ids = Enum.map(records, & &1.id)

    entries =
      Repo.all(from e in Entry, where: e.harvest_id in ^ids)
      |> Enum.group_by(& &1.harvest_id)

    counts =
      Repo.all(from c in Count, where: c.harvest_id in ^ids)
      |> Enum.group_by(& &1.harvest_id)

    Enum.map(records, fn h ->
      es = Map.get(entries, h.id, [])

      %{
        id: h.id,
        start:
          es
          |> Enum.filter(&(&1.kind in ["harvested"]))
          |> Enum.map(& &1.occurred_on)
          |> Enum.min(Date, fn -> nil end),
        end: if(h.status == "in_brink", do: nil, else: h.emptied_on),
        open: h.status == "in_brink",
        events:
          Enum.map(es, &%{kind: &1.kind, on: &1.occurred_on}) ++
            Enum.map(Map.get(counts, h.id, []), &%{kind: "count", on: &1.counted_on})
      }
    end)
  end

  defp open_added!(brink, on, lb, ids, generation, kind, source, attrs, actor) do
    if brink.dirty do
      brink |> Ecto.Changeset.change(dirty: false, dirty_since: nil) |> Repo.update!()
    end

    record =
      Repo.insert!(
        Map.merge(
          %Harvest{brink_id: brink.id, status: "in_brink"},
          source_fields(kind, source, attrs)
        )
      )

    insert_entry!(
      record,
      %{
        kind: "harvested",
        quantity_lb: lb,
        occurred_on: on,
        batch_id: source[:batch_id],
        product_ids: ids,
        generation: generation,
        note: note(attrs["note"]),
        cleared_dirty: brink.dirty,
        cleared_dirty_since: if(brink.dirty, do: brink.dirty_since || on)
      },
      actor
    )

    record = refold!(record)
    BoardTasks.open!(brink, "recount", on, actor)
    record
  end

  # 24(b): history that never takes over recorded entries: closed the day
  # before the next known record starts, with no dirty mark and no task.
  defp history_added!(brink, on, closes_on, next, lb, ids, generation, kind, source, attrs, actor) do
    next_start = Date.add(closes_on, 1)

    record =
      Repo.insert!(
        Map.merge(
          %Harvest{
            brink_id: brink.id,
            status: "emptied",
            emptied_on: closes_on,
            replaced_by_id: next.id
          },
          source_fields(kind, source, attrs)
        )
      )

    insert_entry!(
      record,
      %{
        kind: "harvested",
        quantity_lb: lb,
        occurred_on: on,
        batch_id: source[:batch_id],
        product_ids: ids,
        generation: generation,
        note: note(attrs["note"])
      },
      actor
    )

    insert_entry!(
      record,
      %{
        kind: "adjusted",
        quantity_lb: Decimal.negate(lb),
        occurred_on: closes_on,
        note: "Replaced by the #{short(next_start)} record"
      },
      actor
    )

    refold!(record)
  end

  defp replace_answered?(attrs, record) do
    attrs["replace_answer"] == "dumped" and id(attrs["record_id"]) == record.id and
      version(attrs["record_lock_version"]) == record.lock_version
  end

  # "Dumped and replaced": the old record's rest is dumped on the day; no dirty
  # mark and no Clean task (the brink is filled now), its Count task goes.
  defp dump_for_add!(brink, record, on, actor) do
    left = on_hand(record)

    if Decimal.gt?(left, 0) do
      insert_entry!(
        record,
        %{
          kind: "dumped",
          quantity_lb: Decimal.negate(left),
          occurred_on: on,
          note: "Dumped and replaced on #{short(on)}"
        },
        actor
      )
    end

    delete_open_task!(brink, "recount", actor)

    record
    |> Ecto.Changeset.change(
      status: "emptied",
      emptied_on: on,
      lock_version: record.lock_version + 1
    )
    |> Repo.update!()
  end

  defp source_fields(kind, source, attrs) do
    %{
      source_kind: kind,
      source_batch_id: source[:batch_id],
      source_name: source[:name],
      source_lot_id: source[:lot_id],
      source_note: note(attrs["source_note"])
    }
  end

  defp draw_lot!(%{lot: lot, quantity: quantity}, on, actor) do
    %{
      "kind" => "used",
      "lot_id" => to_string(lot.id),
      "quantity" => Decimal.to_string(quantity, :normal),
      "occurred_on" => Date.to_iso8601(on),
      "note" => "Added to a brink"
    }
    |> RockcutApi.Ingredients.Inventory.create_movement(actor)
    |> case do
      {:ok, _} -> :ok
      {:error, reason} -> Repo.rollback(reason)
    end
  end

  defp source_kind(k) when k in @source_kinds, do: {:ok, k}
  defp source_kind(_), do: {:error, invalid(:source_kind, "Pick where the yeast came from")}

  defp source("batch", attrs) do
    with {:ok, batch_id} <- batch(attrs["source_batch_id"]), do: {:ok, %{batch_id: batch_id}}
  end

  defp source("brewery", attrs) do
    case note(attrs["source_name"]) do
      nil -> {:error, invalid(:source_name, "Enter the brewery's name")}
      name -> {:ok, %{name: String.slice(name, 0, 120)}}
    end
  end

  defp source("lab", attrs) do
    case attrs["source_lot_id"] do
      blank when blank in [nil, ""] ->
        {:ok, %{}}

      v ->
        yeast = Catalog.category_ids(["yeast"])
        lid = RockcutApi.Ids.parse(to_string(v))

        lot =
          lid &&
            Repo.one(
              from l in RockcutApi.Brewing.IngredientLot,
                join: p in Product,
                on: p.id == l.product_id,
                join: i in assoc(p, :ingredient),
                where: l.id == ^lid and i.category_id in ^yeast
            )

        if lot,
          do: {:ok, %{lot_id: lot.id, lot: lot}},
          else: {:error, invalid(:source_lot_id, "Pick a yeast lot")}
    end
  end

  defp source("starter", _attrs), do: {:ok, %{}}

  # 24(c): Yes draws the lot down by the bricks or pitchables given; No, none.
  defp draw_down(attrs, source) do
    cond do
      not truthy?(attrs["draw_down"]) ->
        {:ok, nil}

      is_nil(source[:lot]) ->
        {:error, invalid(:draw_down, "Pick the lot to draw down")}

      true ->
        case decimal(attrs["draw_quantity"]) do
          {:ok, q} ->
            if Decimal.gt?(q, 0) and Decimal.eq?(Decimal.round(q, 0), q),
              do: {:ok, %{lot: source.lot, quantity: q}},
              else: {:error, invalid(:draw_quantity, "Enter a whole number, at least 1")}

          :error ->
            {:error, invalid(:draw_quantity, "Enter how many to draw down")}
        end
    end
  end

  defp add_generation(v, kind, defaults) when v in [nil, ""] do
    cond do
      defaults -> {:ok, defaults.generation}
      kind == "batch" -> {:ok, 1}
      true -> {:ok, 0}
    end
  end

  defp add_generation(v, _kind, _defaults) do
    case Integer.parse(to_string(v)) do
      {n, ""} when n >= 0 and n <= 999 -> {:ok, n}
      _ -> {:error, invalid(:generation, "must be 0 (the Mother) to 999")}
    end
  end

  # D66 local QA gap 13: a blank Strain arrives as `[]` (or `[""]`) from the
  # dialog; blank means the source batch's strains.
  defp blank_list(v) when v in [nil, ""], do: nil

  defp blank_list(v) when is_list(v) do
    case Enum.reject(v, &(&1 in [nil, ""])) do
      [] -> nil
      ids -> ids
    end
  end

  defp blank_list(v), do: v

  ## Stock actions

  @doc """
  Pitch from a brink into a batch (§6.4): `lb` (> 0, ≤ on hand), `batch_id`,
  `occurred_on` (not in the future), `note`, `lock_version` (optional).
  The entry keeps the strains and generation the record has now.
  """
  def pitch(brink_id, attrs, actor) do
    with {:ok, lb} <- lb(attrs["lb"]),
         {:ok, on} <- date(attrs["occurred_on"]),
         {:ok, batch_id} <- batch(attrs["batch_id"]) do
      write(fn ->
        {brink, record} = held!(brink_id, attrs)
        if error = before_harvest(brink, record, on), do: Repo.rollback(error)
        left = on_hand(record)

        if Decimal.gt?(lb, left), do: Repo.rollback(has(brink, left))

        entry =
          insert_entry!(
            record,
            %{
              kind: "pitched",
              quantity_lb: Decimal.negate(lb),
              occurred_on: on,
              batch_id: batch_id,
              product_ids: product_ids(record.id),
              generation: record.generation,
              note: note(attrs["note"])
            },
            actor
          )

        after_draw!(brink, record, entry, Decimal.sub(left, lb), on, actor)
      end)
    end
  end

  @doc "Dump the brink (§6.3): the rest goes; `occurred_on`, `note`, `lock_version`."
  def dump(brink_id, attrs, actor) do
    with {:ok, on} <- date(attrs["occurred_on"]) do
      write(fn ->
        {brink, record} = held!(brink_id, attrs)
        # Lead decisions 6: Dump, dated as Pitch is.
        if error = before_harvest(brink, record, on), do: Repo.rollback(error)
        left = on_hand(record)

        entry =
          insert_entry!(
            record,
            %{
              kind: "dumped",
              quantity_lb: Decimal.negate(left),
              occurred_on: on,
              note: note(attrs["note"])
            },
            actor
          )

        after_draw!(brink, record, entry, Decimal.new(0), on, actor)
      end)
    end
  end

  @doc """
  Adjust weight (§6.3): `weight_lb` is the yeast weight now (≥ 0, 2 dp; the
  brink's empty weight isn't subtracted, decision 8); `occurred_on`, `note`,
  `lock_version`. 0 empties it as a dump does.
  """
  def adjust(brink_id, attrs, actor) do
    with {:ok, weight} <- weight(attrs["weight_lb"]),
         {:ok, on} <- date(attrs["occurred_on"]) do
      write(fn ->
        {brink, record} = held!(brink_id, attrs)
        # Lead decisions 6: Adjust weight, dated as Pitch is.
        if error = before_harvest(brink, record, on), do: Repo.rollback(error)
        left = on_hand(record)
        diff = Decimal.sub(weight, left)

        if Decimal.eq?(diff, 0),
          do: Repo.rollback(invalid(:weight_lb, "#{brink.name} has #{lb_text(left)} already"))

        entry =
          insert_entry!(
            record,
            %{
              kind: "adjusted",
              quantity_lb: diff,
              occurred_on: on,
              note: note(attrs["note"])
            },
            actor
          )

        after_draw!(brink, record, entry, weight, on, actor)
      end)
    end
  end

  @doc "Mark clean (§6.3): a dirty brink only; clears the mark and ticks its open Clean task."
  def clean(brink_id, actor) do
    write(fn ->
      brink = brink!(brink_id)

      unless brink.dirty,
        do: Repo.rollback({:invalid, %{base: ["#{brink.name} isn't marked dirty"]}})

      brink = brink |> Ecto.Changeset.change(dirty: false, dirty_since: nil) |> Repo.update!()
      BoardTasks.tick!(brink, "clean", actor)
      brink
    end)
  end

  # After a draw: bump the version; at 0 the record closes, the brink is
  # dirty and its Clean task opens, due that day. Its open Count task goes
  # (an empty brink can't be counted); the closing entry keeps its due day, so
  # removing the entry brings it back (gap 4).
  defp after_draw!(brink, record, entry, left, on, actor) do
    if Decimal.eq?(left, 0) do
      if task = BoardTasks.open_task(brink.id, "recount") do
        entry |> Ecto.Changeset.change(closed_recount_due_on: task.due_on || on) |> Repo.update!()
        delete_open_task!(brink, "recount", actor)
      end

      record =
        record
        |> Ecto.Changeset.change(
          status: "emptied",
          emptied_on: on,
          lock_version: record.lock_version + 1
        )
        |> Repo.update!()

      brink |> Ecto.Changeset.change(dirty: true, dirty_since: on) |> Repo.update!()
      BoardTasks.open!(brink, "clean", on, actor)
      record
    else
      record |> Ecto.Changeset.change(lock_version: record.lock_version + 1) |> Repo.update!()
    end
  end

  # The brink and its open record (none: "YB2 is empty"), the version checked.
  defp held!(brink_id, attrs) do
    brink = brink!(brink_id)

    record =
      open_record(brink.id) || Repo.rollback({:invalid, %{base: ["#{brink.name} is empty"]}})

    case version(attrs["lock_version"]) do
      nil ->
        :ok

      v when v == record.lock_version ->
        :ok

      _ ->
        Repo.rollback(
          {:conflict,
           "#{brink.name} changed since you opened it (someone pitched, counted or adjusted it). Close and try again."}
        )
    end

    {brink, record}
  end

  defp brink!(id) do
    case RockcutApi.Ids.parse(to_string(id)) do
      nil -> Repo.rollback(:not_found)
      id -> Repo.get(Brink, id) || Repo.rollback(:not_found)
    end
  end

  defp active_brink!(id) do
    if id in [nil, ""], do: Repo.rollback({:invalid, %{brink_id: ["Pick the brink"]}})
    # Lead decisions 9 (gap 25): deleted while the Harvest dialog was open.
    id = RockcutApi.Ids.parse(to_string(id))
    brink = (id && Repo.get(Brink, id)) || refuse("That brink was deleted. Pick another brink.")

    unless brink.active,
      do: Repo.rollback({:invalid, %{brink_id: ["#{brink.name} is retired"]}})

    brink
  end

  defp insert_entry!(record, attrs, actor) do
    Repo.insert!(
      struct(
        Entry,
        Map.merge(attrs, %{
          harvest_id: record.id,
          entered_by_id: actor.id,
          device_id: actor.on_device_id
        })
      )
    )
  end

  ## Un-check (Stop 3, §5.4)

  @doc """
  Take out the harvest a Yeast harvest step's check-off recorded, inside the
  caller's transaction: `:ok` (nothing recorded is `:ok` too), or
  `{:error, {:yeast_locked, brink}}` once something was pitched, dumped,
  adjusted or counted on the record after the entry. The record refolds
  (a harvest on top goes back to what the brink held), or is voided when it
  has no harvest left. The brink's open Count task is deleted (as `actor`,
  logged on the board) unless a harvest left on the record has had no count
  since.
  """
  def unrecord_step(step_id, actor) do
    case Repo.one(from e in Entry, where: e.production_step_id == ^step_id) do
      nil ->
        :ok

      entry ->
        write(fn ->
          record = Repo.get!(Harvest, entry.harvest_id) |> Repo.preload(:brink)

          if locked?(record, entry), do: Repo.rollback({:yeast_locked, record.brink})

          Repo.delete!(entry)

          record =
            if Repo.exists?(
                 from e in Entry, where: e.harvest_id == ^record.id and e.kind in ["harvested"]
               ) do
              refold!(record)
            else
              # No harvest left: whatever else is on it came before (nothing
              # can come after, `locked?/2`), so the record goes as a whole.
              record
              |> Ecto.Changeset.change(status: "voided", lock_version: record.lock_version + 1)
              |> Repo.update!()
            end

          put_back_dirty!(record, entry)

          unless recount_needed?(record), do: delete_open_task!(record.brink, "recount", actor)
          if record.status == "voided", do: restore_emptied!(record, actor)
          :ok
        end)
        |> case do
          {:ok, :ok} -> :ok
          error -> error
        end
    end
  end

  # Lead decisions 4 (gap 7, Matt): the record "This brink is empty" closed
  # when `voided` began is open again as it was: its adjustment goes, and its
  # Count task comes back if one was due. Closing it and starting the next
  # were one write, and voiding the next reopens it at once, so it's the
  # brink's last record that isn't voided; one that ends any other way than
  # with that adjustment was pitched out, dumped or adjusted to 0.
  defp restore_emptied!(voided, actor) do
    old =
      Repo.one(
        from h in Harvest,
          where: h.brink_id == ^voided.brink_id and h.id < ^voided.id and h.status != "voided",
          order_by: [desc: h.id],
          limit: 1
      )

    last =
      old && old.status == "emptied" &&
        Repo.one(
          from e in Entry, where: e.harvest_id == ^old.id, order_by: [desc: e.id], limit: 1
        )

    if last && last.kind in ["adjusted"] && harvest_emptying?(last) do
      unless voided.brink.active, do: refuse(retired(voided.brink))
      Repo.delete!(last)

      old
      |> Ecto.Changeset.change(
        status: "in_brink",
        emptied_on: nil,
        lock_version: old.lock_version + 1
      )
      |> Repo.update!()

      if due = last.closed_recount_due_on,
        do: BoardTasks.open!(voided.brink, "recount", due, actor)
    end

    :ok
  end

  # Gap 8: what the harvest cleared. With its record voided the brink is as
  # dirty as it was; with other harvests still in it, the first of them
  # carries the mark (the brink was never cleaned under it either).
  defp put_back_dirty!(_record, %Entry{cleared_dirty_since: nil}), do: :ok

  defp put_back_dirty!(%Harvest{status: "voided"} = record, entry) do
    if entry.cleared_dirty do
      record.brink
      |> Ecto.Changeset.change(dirty: true, dirty_since: entry.cleared_dirty_since)
      |> Repo.update!()
    end

    :ok
  end

  defp put_back_dirty!(record, entry) do
    Repo.one!(
      from e in Entry,
        where: e.harvest_id == ^record.id and e.kind in ["harvested"],
        order_by: e.id,
        limit: 1
    )
    |> Ecto.Changeset.change(
      cleared_dirty: entry.cleared_dirty,
      cleared_dirty_since: entry.cleared_dirty_since
    )
    |> Repo.update!()

    :ok
  end

  # Anything but a harvest on the record after `entry`, or a count since
  # (D66, LEAD 3: by date, the same date by id; a count the same day by
  # when it was entered, the same second counting as since).
  defp locked?(record, entry) do
    Repo.all(
      from e in Entry,
        where: e.harvest_id == ^record.id and e.kind not in ["harvested"]
    )
    |> Enum.any?(&entry_later?(&1, entry)) or
      Repo.all(from c in Count, where: c.harvest_id == ^record.id)
      |> Enum.any?(&count_since?(&1, entry))
  end

  @doc """
  Whether the open record has a harvest no count covers (`covering/2`): the
  one rule for the Count task and Recount due (lead decisions 8, gap 24).
  """
  def recount_needed?(%Harvest{status: "in_brink"} = record),
    do: harvests(record.id) != [] and covering(record) == []

  def recount_needed?(_record), do: false

  @doc """
  The record's counts that cover all its harvests, the last entered first: a
  count dated after each, or the same day and since it. Since it on the same
  day means entered since, or given that day in this write (`dated_now`, a
  count's id).
  """
  def covering(%Harvest{} = record, dated_now \\ nil) do
    harvests = harvests(record.id)

    Repo.all(
      from c in Count,
        where: c.harvest_id == ^record.id,
        order_by: [desc: c.inserted_at, desc: c.id]
    )
    |> Enum.filter(fn c ->
      Enum.all?(harvests, fn e ->
        case Date.compare(c.counted_on, e.occurred_on) do
          :gt -> true
          :eq -> c.id == dated_now or DateTime.compare(c.inserted_at, e.inserted_at) != :lt
          :lt -> false
        end
      end)
    end)
  end

  @doc """
  The brink's latest Count task, nil with none; for an emptied record the
  latest from before it emptied (a later one is the next record's).
  """
  def latest_count_task_id(%Harvest{} = record) do
    tasks =
      from t in Tasks.Task,
        where: t.yeast_brink_id == ^record.brink_id and t.yeast_kind == "recount",
        order_by: [desc: t.id],
        limit: 1,
        select: t.id

    closed_at =
      record.status == "emptied" &&
        Repo.one(from e in Entry, where: e.harvest_id == ^record.id, select: max(e.inserted_at))

    Repo.one(if closed_at, do: where(tasks, [t], t.inserted_at < ^closed_at), else: tasks)
  end

  defp harvests(record_id),
    do: Repo.all(from e in Entry, where: e.harvest_id == ^record_id and e.kind in ["harvested"])

  defp delete_open_task!(brink, kind, actor) do
    case BoardTasks.open_task(brink.id, kind) do
      nil ->
        :ok

      # Not through a person (a direct `Steps.uncomplete/1`): no board event.
      task when is_nil(actor) ->
        Repo.delete!(task)
        :ok

      task ->
        case Tasks.delete_one(task, actor) do
          {:ok, _} -> :ok
          {:error, reason} -> Repo.rollback(reason)
        end
    end
  end

  ## Remove a mistaken entry (Stop 3, spec §8, A8)

  @doc """
  Remove a `pitched`, `dumped` or `adjusted` entry from a brink's History, as
  `actor` (its maker or a Brewery manager, `Authz` `{:yeast_record, _}`).
  Only the latest entry of its record, with no count entered after it. One
  that emptied the record reopens it, which needs the brink to have no newer
  record; the dirty mark it set is cleared and the open Clean task deleted.
  Refusals are `{:conflict, sentence}` (409); `{:ok, record}`. D66 Stop 4:
  `as: :brew_turn` when a turn's pitch is taken back (`Production.TurnPitches`
  asked `Authz` for the turn; the refusals are the same).
  """
  def remove_entry(entry_id, actor, opts \\ []) do
    write(fn ->
      entry =
        case RockcutApi.Ids.parse(to_string(entry_id)) do
          nil -> Repo.rollback(:not_found)
          id -> Repo.get(Entry, id) || Repo.rollback(:not_found)
        end

      record = Repo.get!(Harvest, entry.harvest_id) |> Repo.preload(:brink)
      brink = record.brink

      # D66 Stop 4: a turn's pitch is taken back by any Brewery member
      # (decision 15, L6); the caller asked `Authz` `{:brew_turn, _}`.
      unless opts[:as] == :brew_turn or Authz.can?(actor, :change, {:yeast_record, entry}),
        do: Repo.rollback(:forbidden)

      facts =
        record
        |> removal_facts()
        |> Map.merge(%{
          turn_pitches: turn_pitch_entries([entry.id]),
          added_pitches: added_pitch_entries([entry.id]),
          as_turn: opts[:as] == :brew_turn
        })

      if sentence = remove_refusal(entry, facts), do: refuse(sentence)

      if entry.kind in ["harvested"] and record.source_kind do
        remove_added!(record, entry, actor)
      else
        Repo.delete!(entry)

        if record.status == "emptied" do
          record =
            record
            |> Ecto.Changeset.change(
              status: "in_brink",
              emptied_on: nil,
              lock_version: record.lock_version + 1
            )
            |> Repo.update!()

          brink |> Ecto.Changeset.change(dirty: false, dirty_since: nil) |> Repo.update!()

          # A Clean task from before this yeast went in (a harvest recorded
          # anyway) is still to do.
          unless Repo.exists?(
                   from e in Entry, where: e.harvest_id == ^record.id and e.cleared_dirty
                 ),
                 do: delete_open_task!(brink, "clean", actor)

          if due = entry.closed_recount_due_on,
            do: BoardTasks.open!(brink, "recount", due, actor)

          record
        else
          record |> Ecto.Changeset.change(lock_version: record.lock_version + 1) |> Repo.update!()
        end
      end
    end)
  end

  # D66 (LEAD 2): Add yeast's record goes with its entries, counts and
  # strains (cascade). An open one: its Count task goes and a dirty mark it
  # cleared comes back. A record it replaced keeps its own close.
  defp remove_added!(record, entry, actor) do
    brink = record.brink

    if record.status == "in_brink" do
      delete_open_task!(brink, "recount", actor)

      if entry.cleared_dirty,
        do:
          brink
          |> Ecto.Changeset.change(dirty: true, dirty_since: entry.cleared_dirty_since)
          |> Repo.update!()
    end

    Repo.delete!(record)
    record
  end

  @doc """
  Gap 9: why `entry` can't be removed, or nil: the one rule behind Remove and
  History's `can_remove` (who's asking is `Authz`'s). `facts`: the `record`,
  its `brink`, `entries` and `counts`, and `newer` (the brink has a
  later record that isn't voided).
  """
  def remove_refusal(%Entry{} = entry, %{record: record, brink: brink} = facts) do
    cond do
      # D66 (LEAD 2): yeast added by hand is removed here, the whole record.
      entry.kind in ["harvested"] and not is_nil(record.source_kind) ->
        added_refusal(entry, facts)

      entry.kind in ["harvested"] ->
        "A harvest is removed by un-checking its Yeast harvest step."

      # D66 Stop 4: a turn's pitch goes from the turn screen, which keeps
      # the pitch and its entry together.
      # D69 Stop 4: an Add to pitch goes from the Fermentation screen.
      not Map.get(facts, :as_turn, false) and
          MapSet.member?(Map.get(facts, :added_pitches, MapSet.new()), entry.id) ->
        "This pitch was added on the Fermentation screen. Remove it there."

      not Map.get(facts, :as_turn, false) and
          MapSet.member?(Map.get(facts, :turn_pitches, MapSet.new()), entry.id) ->
        "This pitch was recorded on the turn screen. Remove it there."

      entry.kind in ["adjusted"] and harvest_emptying?(entry) ->
        "That adjustment came with a harvest, so it can't be removed."

      # D66 decision 24(b): a backdated record's close keeps it history.
      entry.kind in ["adjusted"] and replaced_closing?(entry) ->
        "That entry closed yeast added before a later record, so it can't be removed."

      record.status == "voided" ->
        "That harvest was un-checked, so its record can't change."

      # D66 (LEAD 3): later by date, the same date by id; backdated yeast and
      # Link a source write entries out of id order.
      Enum.any?(facts.entries, &entry_later?(&1, entry)) ->
        "Only the latest entry on #{brink.name} can be removed."

      Enum.any?(facts.counts, &count_since?(&1, entry)) ->
        "#{brink.name} has been counted since, so this can't be removed."

      record.status == "emptied" and facts.newer ->
        "#{brink.name} has been filled again since, so this can't be removed."

      # Lead decisions 6: a retired brink holds no yeast, so nothing reopens in it.
      record.status == "emptied" and not brink.active ->
        retired(brink)

      true ->
        nil
    end
  end

  @doc "D66 Stop 4: which of `entry_ids` a turn's pitch wrote (`brew_turn_pitches.yeast_entry_id`)."
  def turn_pitch_entries([]), do: MapSet.new()

  def turn_pitch_entries(entry_ids) do
    Repo.all(
      from p in RockcutApi.Production.BrewTurnPitch,
        where: p.yeast_entry_id in ^entry_ids,
        select: p.yeast_entry_id
    )
    |> MapSet.new()
  end

  @doc "D69 Stop 4: which of `entry_ids` an Add to pitch wrote (a pitch with no turn)."
  def added_pitch_entries([]), do: MapSet.new()

  def added_pitch_entries(entry_ids) do
    Repo.all(
      from p in RockcutApi.Production.BrewTurnPitch,
        where: p.yeast_entry_id in ^entry_ids and is_nil(p.brew_turn_id),
        select: p.yeast_entry_id
    )
    |> MapSet.new()
  end

  defp retired(brink), do: "#{brink.name} is retired. Restore it first."

  # D66 (LEAD 2): an Add yeast record goes whole, while nothing but its own
  # harvest (and, as history, its "Replaced by" close) is on it, and no count.
  defp added_refusal(entry, %{record: record, brink: brink} = facts) do
    cond do
      record.status == "voided" ->
        "That harvest was un-checked, so its record can't change."

      Enum.any?(facts.entries, &(&1.id != entry.id and not replaced_closing?(&1))) ->
        "Only the latest entry on #{brink.name} can be removed."

      facts.counts != [] ->
        "#{brink.name} has been counted since, so this can't be removed."

      true ->
        nil
    end
  end

  @doc false
  def entry_later?(%Entry{} = other, %Entry{} = entry),
    do:
      other.id != entry.id and
        Backdating.later?({other.occurred_on, other.id}, {entry.occurred_on, entry.id})

  @doc false
  def count_since?(%Count{} = count, %Entry{} = entry),
    do:
      Backdating.later?(
        {count.counted_on, count.inserted_at},
        {entry.occurred_on, entry.inserted_at}
      )

  @doc """
  D66 (LEAD 3): whether the brink has a record, not voided, that starts after
  `record` (`Backdating.record_start/2`: by date, the same date by id).
  `records` carry their `entries`.
  """
  def newer_record?(%Harvest{} = record, records) do
    mine = Backdating.record_start(record, entries_of(record, records))

    Enum.any?(records, fn r ->
      r.id != record.id and r.status != "voided" and
        Backdating.later?(Backdating.record_start(r, r.entries), mine)
    end)
  end

  defp entries_of(record, records),
    do: (Enum.find(records, &(&1.id == record.id)) || record).entries

  defp removal_facts(record) do
    records =
      Repo.all(
        from h in Harvest,
          where: h.brink_id == ^record.brink_id,
          preload: [entries: ^from(e in Entry, order_by: e.id)]
      )

    %{
      record: record,
      brink: record.brink,
      entries: Repo.all(from e in Entry, where: e.harvest_id == ^record.id),
      counts: Repo.all(from c in Count, where: c.harvest_id == ^record.id),
      newer: newer_record?(record, records)
    }
  end

  # "Emptied when the 11/22 harvest went in" (A6): written with a harvest,
  # never by a person.
  defp harvest_emptying?(%Entry{note: note}) when is_binary(note),
    do: Regex.match?(~r|^Emptied when the \d{1,2}/\d{1,2} harvest went in$|, note)

  defp harvest_emptying?(_), do: false

  defp replaced_closing?(%Entry{note: note}) when is_binary(note),
    do: Regex.match?(~r|^Replaced by the \d{1,2}/\d{1,2} record$|, note)

  defp replaced_closing?(_), do: false

  defp refuse(sentence), do: Repo.rollback({:conflict, sentence})

  ## For the Yeast harvest step's dialog (Stop 3, §5.2)

  @doc """
  The brink a batch's earlier harvest went into, while that brink still
  holds the record (and is active); nil otherwise. The dialog's default for
  a second pull (decision 16). A split's part: its own, else its parent's.
  """
  def default_brink_id(nil), do: nil

  def default_brink_id(batch_id),
    do: Enum.find_value(Generations.family(batch_id), &brink_of_last_harvest/1)

  defp brink_of_last_harvest(batch_id) do
    Repo.one(
      from e in Entry,
        join: h in assoc(e, :harvest),
        join: b in assoc(h, :brink),
        where:
          e.batch_id == ^batch_id and e.kind in ["harvested"] and h.status == "in_brink" and
            b.active,
        order_by: [desc: e.id],
        limit: 1,
        select: b.id
    )
  end

  @doc "Yeast products for the dialog's strain picker: `%{id, code, label}`, by label."
  def yeast_products do
    yeast = Catalog.category_ids(["yeast"])

    Repo.all(
      from p in Product,
        join: i in assoc(p, :ingredient),
        where: i.category_id in ^yeast and p.active,
        preload: [:manufacturer, ingredient: :category]
    )
    |> Enum.map(fn p ->
      %{
        id: p.id,
        code: p.name || RockcutApi.Ingredients.Products.short_name(p),
        label: RockcutApi.Ingredients.Products.display_name(p)
      }
    end)
    |> Enum.sort_by(&String.downcase(&1.label || ""))
  end

  ## Input

  defp write(fun) do
    case Repo.transaction(fun, mode: :immediate) do
      {:ok, result} -> {:ok, result}
      {:error, reason} -> {:error, reason}
    end
  end

  @doc false
  def has(brink, left), do: {:invalid, %{base: ["#{brink.name} has #{lb_text(left)}"]}}

  @doc ~S|"18 lb", "42.5 lb".|
  def lb_text(d), do: "#{d |> Decimal.normalize() |> Decimal.to_string(:normal)} lb"

  @doc ~S|"11/22"|
  def short(%Date{month: m, day: d}), do: "#{m}/#{d}"

  defp lb(v) do
    case decimal(v) do
      {:ok, d} ->
        cond do
          not Decimal.gt?(d, 0) ->
            {:error, invalid(:lb, "Enter more than 0 lb")}

          Decimal.gt?(d, @max_lb) ->
            {:error, invalid(:lb, "At most 10,000 lb")}

          not Decimal.eq?(Decimal.round(d, 2), d) ->
            {:error, invalid(:lb, "Use at most 2 decimals")}

          true ->
            {:ok, d}
        end

      :error ->
        {:error, invalid(:lb, "Enter the weight in lb")}
    end
  end

  defp weight(v) do
    case decimal(v) do
      {:ok, d} ->
        cond do
          Decimal.negative?(d) ->
            {:error, invalid(:weight_lb, "Enter 0 or more")}

          Decimal.gt?(d, @max_lb) ->
            {:error, invalid(:weight_lb, "At most 10,000 lb")}

          not Decimal.eq?(Decimal.round(d, 2), d) ->
            {:error, invalid(:weight_lb, "Use at most 2 decimals")}

          true ->
            {:ok, d}
        end

      :error ->
        {:error, invalid(:weight_lb, "Enter the yeast weight now in lb")}
    end
  end

  @doc false
  def date(v) do
    case Ecto.Type.cast(:date, v) do
      {:ok, %Date{} = d} ->
        if Date.after?(d, Tasks.today()),
          do: {:error, {:invalid, %{base: ["The date can't be in the future"]}}},
          else: {:ok, d}

      _ ->
        {:error, invalid(:occurred_on, "Pick the date")}
    end
  end

  @doc false
  def batch(id) do
    case id do
      blank when blank in [nil, ""] ->
        {:error, invalid(:batch_id, "Pick the batch")}

      id ->
        case RockcutApi.Ids.parse(to_string(id)) do
          nil ->
            {:error, invalid(:batch_id, "does not exist")}

          id ->
            if Repo.exists?(from b in Batch, where: b.id == ^id),
              do: {:ok, id},
              else: {:error, invalid(:batch_id, "does not exist")}
        end
    end
  end

  defp strains(ids) when is_list(ids) and ids != [] do
    parsed = Enum.map(ids, &RockcutApi.Ids.parse(to_string(&1)))
    yeast = Catalog.category_ids(["yeast"])

    found =
      Repo.all(
        from p in Product,
          join: i in assoc(p, :ingredient),
          where: p.id in ^Enum.reject(parsed, &is_nil/1) and i.category_id in ^yeast,
          select: p.id
      )

    if Enum.all?(parsed, &(&1 in found)),
      do: {:ok, parsed |> Enum.uniq() |> Enum.sort()},
      else: {:error, invalid(:product_ids, "must be yeast products")}
  end

  defp strains(_), do: {:error, invalid(:product_ids, "Pick the strain")}

  # Add yeast: the strains picked, else the source batch's (blank Strain, as
  # the dialog's help says); a batch with nothing recorded as pitched says so.
  defp add_strains(nil, %{batch_id: _}, nil),
    do:
      {:error,
       invalid(
         :base,
         "No yeast is recorded as pitched into that batch, so pick the strain."
       )}

  defp add_strains(nil, _source, %{product_ids: ids}), do: strains(ids)
  defp add_strains(ids, _source, _defaults), do: strains(ids)

  defp generation(v) do
    case Integer.parse(to_string(v || "")) do
      {n, ""} when n >= 1 and n <= 999 -> {:ok, n}
      {n, ""} when n > 999 -> {:error, invalid(:generation, "must be 999 or less")}
      _ -> {:error, invalid(:generation, "must be 1 or more")}
    end
  end

  defp version(v) when v in [nil, ""], do: nil

  defp version(v) do
    case Integer.parse(to_string(v)) do
      {n, ""} -> n
      _ -> -1
    end
  end

  defp decimal(v) when is_binary(v) or is_number(v) do
    case Ecto.Type.cast(:decimal, v) do
      {:ok, d} -> {:ok, d}
      :error -> :error
    end
  end

  defp decimal(_), do: :error

  defp note(v) when v in [nil, ""], do: nil
  defp note(v) when is_binary(v), do: v |> String.trim() |> String.slice(0, 2_000)
  defp note(_), do: nil

  defp truthy?(v), do: v in [true, "true", "1", 1]

  defp invalid(field, message), do: {:invalid, %{field => [message]}}
end
