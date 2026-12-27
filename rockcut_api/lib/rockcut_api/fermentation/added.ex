defmodule RockcutApi.Fermentation.Added do
  @moduledoc """
  D69 decision 43 (spec §5.2; lead decisions 3_1): **+ Add addition** at the
  bottom of a day stage. `add/3` puts an unplanned dry hop or fermenter
  line on **this batch only** (`fermentation_added_lines`; the recipe and
  the batch's copy sets are unchanged), the amount being **the batch's
  total**. It joins its group on that day, ties to the day's addition step
  (`Links.link_day!/3`; else "Not on the Gantt"), counts as planned need
  until checked, and is checked, corrected and removed like any other line.

    * `day` is the stage's day (from the first brew day). When a recipe
      line of that kind already shows on that day through a moved step, the
      added line takes that line's recipe day, so they're one stage.
    * The same item, day and kind as an unchecked recipe line: summed into
      it (Remove from this batch then takes only the added part away). The
      same as a **checked** line: refused, pointing to ⋮ → Correct. A second
      + Add addition of an item already added that day adds to its amount.
    * Refused on a parent with split parts ("Add it on a part (#57.1 or
      #57.2)."), once packaged (L1), and before Brew day is checked off.

  `remove!/3` (inside `Checks.remove/3`'s transaction) deletes the added
  part; its `batch_events` row says so.
  """
  import Ecto.Query

  alias RockcutApi.Repo
  alias RockcutApi.Accounts.User
  alias RockcutApi.Brewing.{Batch, Ingredient}
  alias RockcutApi.Fermentation.{AddedLine, Checks, Lines, Links}
  alias RockcutApi.Ingredients.{Product, Products}
  alias RockcutApi.Production.{BatchRecipe, Batches, Steps}
  alias RockcutApi.Recipes.Amount

  @open ~w(fermenting conditioning)
  @sections ~w(hop_dry sugar spice process_aid)

  @doc """
  Add a line (`day`, `section`, `product_id` or a hop's `ingredient_id` +
  `form`, `amount_text`, `preferred_lot_id`, `client_id`). `{:ok, %{added,
  key, repeat}}`.
  """
  def add(%Batch{} = batch, attrs, %User{} = actor) do
    attrs = Map.new(attrs, fn {k, v} -> {to_string(k), v} end)

    Repo.transaction(
      fn ->
        batch = writable!(batch)

        case repeat(batch, attrs["client_id"]) do
          %AddedLine{} = a ->
            %{added: a, key: Lines.key(a.kind, a.recipe_day, AddedLine.item(a)), repeat: true}

          nil ->
            insert!(batch, attrs, actor)
        end
      end,
      mode: :immediate
    )
    |> case do
      {:ok, %{repeat: false} = result} ->
        Links.sync!(batch.id)
        {:ok, result}

      other ->
        other
    end
  end

  defp insert!(batch, attrs, actor) do
    section = attrs["section"]
    unless section in @sections, do: invalid!("Pick what kind of addition it is.")
    kind = if section == "hop_dry", do: "dry_hop", else: "other"
    item = item!(section, attrs)
    {name, unit} = name_unit(item)
    day = day!(attrs["day"])
    brew_on = Links.first_brew_on(batch)
    links = Map.get(Links.by_batch([batch.id]), batch.id, %{})
    lines = Checks.lines(batch)

    # A recipe line of this kind showing on `day` (its step moved there): one stage.
    recipe_day =
      Enum.find_value(lines, day, fn l ->
        # authz-boundary: data invariant
        l.kind == kind and Links.effective_day(links, brew_on, l.recipe_day, kind) == day and
          l.recipe_day
      end)

    key = Lines.key(kind, recipe_day, item)

    case Enum.find(lines, &(&1.key == key)) do
      %{check: %{}} = l ->
        invalid!(
          "#{l.name} is already checked on day #{day}. To record more, use its ⋮ → Correct amount, lot, or time added…"
        )

      _ ->
        :ok
    end

    amount = amount!(attrs["amount_text"], unit)
    lot_id = lot!(attrs["preferred_lot_id"], item)

    existing =
      Repo.one(
        from(a in AddedLine,
          # authz-boundary: data invariant
          where: a.batch_id == ^batch.id and a.recipe_day == ^recipe_day and a.kind == ^kind
        )
        |> item_where(item)
      )

    added =
      case existing do
        nil ->
          Repo.insert!(%AddedLine{
            batch_id: batch.id,
            recipe_day: recipe_day,
            kind: kind,
            section: section,
            use: if(kind == "other", do: "fermenter"),
            ingredient_id: elem_ingredient(item),
            product_id: elem_product(item),
            form: elem_form(item),
            amount: amount,
            amount_text: String.trim(attrs["amount_text"]),
            unit: unit,
            preferred_lot_id: lot_id,
            by_id: actor.id,
            device_id: actor.on_device_id,
            client_id: blank(attrs["client_id"])
          })

        a ->
          a
          |> Ecto.Changeset.change(
            amount: Decimal.add(a.amount, amount),
            amount_text: fmt(Decimal.add(a.amount, amount))
          )
          |> Repo.update!()
      end

    Links.link_day!(batch, recipe_day, kind)
    Batches.bump_versions!([batch.id])

    Checks.event!(batch, "ferm_added", actor, %{
      line: name,
      amount: fmt(amount),
      unit: unit,
      day: day,
      step: step_name(batch, recipe_day, kind)
    })

    %{added: added, key: key, repeat: false}
  end

  @doc "Remove the added part of `line` (a summed line with `added`) inside a transaction."
  def remove!(%Batch{} = batch, %{added: %{id: id}} = line, %User{} = actor) do
    case Repo.get(AddedLine, id) do
      nil -> Repo.rollback({:invalid, %{base: ["That line isn't on this batch any more."]}})
      a -> Repo.delete!(a)
    end

    Checks.event!(batch, "ferm_removed", actor, %{
      line: line.name,
      amount: fmt(line.added.amount),
      unit: line.unit,
      day: line.recipe_day,
      added: true
    })

    :ok
  end

  ## Values

  defp item!("hop_dry", attrs) do
    iid = RockcutApi.Ids.parse(to_string(attrs["ingredient_id"] || ""))
    form = attrs["form"]

    cond do
      is_nil(iid) or form in [nil, ""] ->
        invalid!("Pick the hop.")

      not Repo.exists?(
        from(p in Product, where: p.ingredient_id == ^iid and p.form == ^form and p.active)
      ) ->
        invalid!("That hop isn't in the catalog.")

      true ->
        {:hop, iid, form}
    end
  end

  defp item!(_section, attrs) do
    pid = RockcutApi.Ids.parse(to_string(attrs["product_id"] || ""))

    case pid && Repo.get(Product, pid) do
      %Product{} -> {:product, pid}
      _ -> invalid!("Pick what to add.")
    end
  end

  defp name_unit({:hop, iid, form}) do
    name = Repo.one(from(i in Ingredient, where: i.id == ^iid, select: i.name))
    {"#{name} #{form}", "lb"}
  end

  defp name_unit({:product, pid}) do
    p = Product |> Repo.get!(pid) |> Repo.preload([:ingredient, :manufacturer])
    {Products.display_name(p) || p.name, p.unit || "lb"}
  end

  defp day!(v) do
    case v do
      n when is_integer(n) and n >= 0 and n <= 365 ->
        n

      t when is_binary(t) ->
        case Integer.parse(t) do
          {n, ""} when n >= 0 and n <= 365 -> n
          _ -> invalid!("Pick the day.")
        end

      _ ->
        invalid!("Pick the day.")
    end
  end

  defp amount!(text, unit) when is_binary(text) do
    case Amount.parse(text, unit) do
      {:ok, nil} -> invalid!("Enter the amount.")
      {:ok, a} -> if Decimal.gt?(a, 0), do: a, else: invalid!("Enter an amount more than 0.")
      {:error, sentence} -> invalid!(sentence)
    end
  end

  defp amount!(_text, _unit), do: invalid!("Enter the amount.")

  defp lot!(v, _item) when v in [nil, ""], do: nil

  defp lot!(v, item) do
    id = RockcutApi.Ids.parse(to_string(v))
    lots = RockcutApi.Production.Draw.item_lots(item)

    if id && Enum.any?(lots, &(&1.id == id)),
      do: id,
      else: invalid!("That lot isn't one of this item's.")
  end

  defp item_where(q, {:hop, iid, form}),
    do: from(a in q, where: a.ingredient_id == ^iid and a.form == ^form)

  defp item_where(q, {:product, pid}), do: from(a in q, where: a.product_id == ^pid)

  defp step_name(batch, recipe_day, kind) do
    case Map.get(Map.get(Links.by_batch([batch.id]), batch.id, %{}), {recipe_day, kind}) do
      %{step_id: id} ->
        case Repo.get(RockcutApi.Production.Step, id) do
          nil -> nil
          s -> s |> Repo.preload([:step_type, :phase]) |> Steps.name()
        end

      nil ->
        nil
    end
  end

  defp writable!(%Batch{} = batch) do
    batch = Repo.get(Batch, batch.id) || Repo.rollback(:not_found)

    cond do
      batch.status in ["completed", "dumped"] and
          not Repo.exists?(from(b in Batch, where: b.split_parent_id == ^batch.id)) ->
        invalid!("This batch is packaged, so its additions can't change.")

      is_nil(batch.split_parent_id) and
          Repo.exists?(from(b in Batch, where: b.split_parent_id == ^batch.id)) ->
        invalid!(parts_sentence(batch))

      Checks.status(batch) not in @open ->
        invalid!("Add additions after Brew day is checked off.")

      true ->
        batch
    end
  end

  ## Splits (QA fix 2, GAP 19)

  @split_mark "split:"

  @doc """
  QA fix 2 (GAP 19, decision 43): on a split (inside `Splits.split/2`'s
  transaction), each of `parent`'s added lines that isn't checked goes onto
  every part at the part's share, as the recipe lines do (`Lines.lines/1`:
  amount × share, 4 dp). The parent keeps its lines (a parent with parts has
  no lines of its own and no need: its parts carry them), so Undo split
  can put the parent back as it was. A checked one stays on the parent's
  record (its check, the Log) and goes nowhere: nothing of it is left to
  do. Each copy's `client_id` is `"split:<parent line id>"` (no client sends
  that), which `unsplit!/2` reads.
  """
  def split!(%Batch{} = parent, part_ids) do
    checked = checked_keys(parent.id)
    parts = Repo.all(from(b in Batch, where: b.id in ^part_ids, order_by: b.part_number))

    for a <- Repo.all(from(a in AddedLine, where: a.batch_id == ^parent.id, order_by: a.id)),
        not MapSet.member?(checked, key_of(a)),
        part <- parts do
      amount = share_of(a.amount, part, parent)

      a
      |> copy(%{
        batch_id: part.id,
        amount: amount,
        amount_text: fmt(amount),
        client_id: @split_mark <> to_string(a.id)
      })
      |> Repo.insert!()
    end

    :ok
  end

  @doc """
  QA fix 2 (GAP 19): Undo split (inside `Splits.undo_split/1`'s
  transaction, before the parts go): the parts' added lines are summed back
  onto the parent. Per line (day, kind, item): the parent's own amount, less
  the shares the split gave the parts, plus what the parts hold now. So a
  line added on a part comes back on the parent, a part's line removed
  takes its share off, and a split then undone with nothing changed leaves
  the parent exactly as it was. A line that comes to nothing is removed.
  """
  def unsplit!(%Batch{} = parent, parts) do
    part_ids = Enum.map(parts, & &1.id)
    checked = checked_keys(parent.id)
    own = Repo.all(from(a in AddedLine, where: a.batch_id == ^parent.id, order_by: a.id))
    held = Repo.all(from(a in AddedLine, where: a.batch_id in ^part_ids, order_by: a.id))
    own_by_key = Map.new(own, &{key_of(&1), &1})
    held_by_key = Enum.group_by(held, &key_of/1)

    keys =
      Enum.uniq(
        for(a <- own, not MapSet.member?(checked, key_of(a)), do: key_of(a)) ++
          Map.keys(held_by_key)
      )

    for key <- keys do
      original = own_by_key[key]
      now = held_by_key |> Map.get(key, []) |> Enum.map(& &1.amount) |> sum()

      given =
        if original && not MapSet.member?(checked, key),
          do: parts |> Enum.map(&share_of(original.amount, &1, parent)) |> sum(),
          else: Decimal.new(0)

      total = (original && original.amount) || Decimal.new(0)
      total = total |> Decimal.sub(given) |> Decimal.add(now) |> Decimal.round(4)

      cond do
        original && Decimal.eq?(total, original.amount) ->
          :ok

        not Decimal.gt?(total, 0) ->
          if original, do: Repo.delete!(original)

        original ->
          original
          |> Ecto.Changeset.change(amount: total, amount_text: fmt(total))
          |> Repo.update!()

        true ->
          first = hd(held_by_key[key])

          first
          |> copy(%{batch_id: parent.id, amount: total, amount_text: fmt(total), client_id: nil})
          |> Repo.insert!()
      end
    end

    :ok
  end

  defp copy(%AddedLine{} = a, values),
    do:
      struct(
        AddedLine,
        a
        |> Map.take([
          :recipe_day,
          :kind,
          :section,
          :use,
          :form,
          :unit,
          :ingredient_id,
          :product_id,
          :preferred_lot_id,
          :by_id,
          :device_id
        ])
        |> Map.merge(values)
      )

  defp share_of(amount, part, parent) do
    share = BatchRecipe.share(part.volume_bbl, parent.volume_bbl) || Decimal.new(1)
    amount |> Decimal.mult(share) |> Decimal.round(4)
  end

  defp sum(list), do: Enum.reduce(list, Decimal.new(0), &Decimal.add/2)

  defp key_of(%AddedLine{} = a), do: Lines.key(a.kind, a.recipe_day, AddedLine.item(a))

  defp checked_keys(batch_id) do
    Repo.all(from(c in RockcutApi.Fermentation.Check, where: c.batch_id == ^batch_id))
    |> MapSet.new(&Lines.key(&1.kind, &1.recipe_day, RockcutApi.Fermentation.Check.item(&1)))
  end

  @doc "Lead decisions 3_1 #3: \"Add it on a part (#57.1 or #57.2).\""
  def parts_sentence(%Batch{} = batch) do
    pnums = Batches.p_numbers()

    labels =
      Repo.all(from(b in Batch, where: b.split_parent_id == ^batch.id, order_by: b.part_number))
      |> Enum.map(&Batches.number_label(&1, pnums))

    "Add it on a part (#{or_join(labels)})."
  end

  defp or_join([one]), do: one
  defp or_join([a, b]), do: "#{a} or #{b}"
  defp or_join(list), do: Enum.join(Enum.drop(list, -1), ", ") <> ", or " <> List.last(list)

  defp repeat(_batch, blank) when blank in [nil, ""], do: nil

  defp repeat(batch, client_id),
    do:
      Repo.one(
        from(a in AddedLine,
          where: a.batch_id == ^batch.id and a.client_id == ^to_string(client_id)
        )
      )

  defp elem_product({:product, p}), do: p
  defp elem_product(_), do: nil
  defp elem_ingredient({:hop, i, _}), do: i
  defp elem_ingredient(_), do: nil
  defp elem_form({:hop, _, f}), do: f
  defp elem_form(_), do: nil

  defp fmt(nil), do: nil
  defp fmt(%Decimal{} = d), do: d |> Decimal.normalize() |> Decimal.to_string(:normal)

  defp invalid!(sentence), do: Repo.rollback({:invalid, %{base: [sentence]}})

  defp blank(v) when v in [nil, ""], do: nil
  defp blank(v), do: v
end
