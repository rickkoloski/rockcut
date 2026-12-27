defmodule RockcutApi.Planning do
  @moduledoc """
  D67 §5, §7: planned need. `need/1` is the one computation every caller
  runs once per request (`Planning.NeedInput` then `Planning.Need`); the
  helpers below read a product's, a hop's or a batch's part of it.
  """
  alias RockcutApi.Planning.{Need, NeedInput}

  @doc """
  Planned need as of `today` (Colorado's today by default). Options as
  `NeedInput.build/1`. Read-only; call it inside the caller's transaction
  when the caller reads other things that must agree with it.
  """
  def need(opts \\ []) do
    opts
    |> Keyword.put_new_lazy(:today, &RockcutApi.Tasks.today/0)
    |> NeedInput.build()
    |> Need.compute()
  end

  @doc "A product's planned need (`%{total, unit, batch_count, batches}`), or nil when none."
  def for_product(need, product_id), do: Map.get(need.by_product, product_id)

  @doc "A hop variety + form's planned need, or nil when none."
  def for_hop(need, ingredient_id, form), do: Map.get(need.items, {:hop, ingredient_id, form})

  @doc "A batch's entries in draw order ([] without a recipe)."
  def for_batch(need, batch_id), do: Map.get(need.by_batch, batch_id, [])

  @doc """
  D67 Stop 5, "Move the batch" (§6.2 item 4): the brew day on which stock
  first covers batch `batch_id`'s need of `item_key` (`"p12"`, `"h5:T90"`,
  `"s7"`, as the flag's `fix.item`), or nil.

  On hand doesn't change from planning and on order never counts (L7), so
  the only stock a move can free is what batches drawing before it would
  take: moving it **later** puts more batches ahead of it and never helps;
  moving it **earlier** puts it ahead of them. So the answer is the latest
  day before its brew day (the smallest move), never before `today`, on
  which none of its entries of that item (its split parts' too) is short,
  found by bisection over that range with the whole batch shifted (two-day
  brews and dry hop days keep their gaps). Nil when even `today` doesn't
  cover it, or it isn't short now. Read-only: one `NeedInput` read, then
  `Need.compute/1` a few times on shifted copies.
  """
  def cover_day(batch_id, item_key, opts \\ []) do
    input =
      opts
      |> Keyword.put_new_lazy(:today, &RockcutApi.Tasks.today/0)
      |> NeedInput.build()

    tree =
      for b <- input.batches,
          b.id == batch_id or b.parent_id == batch_id,
          into: MapSet.new(),
          do: b.id

    root = Enum.find(input.batches, &(&1.id == batch_id and is_nil(&1.parent_id)))

    with %{brew_days: [first | _]} <- root,
         true <- short?(input, tree, item_key, 0) do
      latest = Date.add(first, -1)

      if Date.compare(latest, input.today) == :lt or
           short?(input, tree, item_key, Date.diff(input.today, first)) do
        nil
      else
        bisect(input, tree, item_key, first, Date.diff(input.today, first), -1)
      end
    else
      _ -> nil
    end
  end

  # `lo` (days from the brew day, ≤ 0) covers, `hi` might not: the latest covering shift.
  defp bisect(_input, _tree, _key, first, lo, hi) when lo >= hi, do: Date.add(first, lo)

  defp bisect(input, tree, key, first, lo, hi) do
    mid = lo + div(hi - lo + 1, 2)

    if short?(input, tree, key, mid),
      do: bisect(input, tree, key, first, lo, mid - 1),
      else: bisect(input, tree, key, first, mid, hi)
  end

  defp short?(input, tree, item_key, shift) do
    batches =
      Enum.map(input.batches, fn b ->
        if MapSet.member?(tree, b.id),
          do: %{b | brew_days: Enum.map(b.brew_days, &Date.add(&1, shift))},
          else: b
      end)

    %{input | batches: batches}
    |> Need.compute()
    |> Map.fetch!(:entries)
    |> Enum.any?(fn e ->
      MapSet.member?(tree, e.batch_id) and item_key(e.item) == item_key and
        Decimal.gt?(e.short, 0) and (e.counted or e.reason == "pencilled")
    end)
  end

  @doc "A need item as the flags write it: `\"p12\"`, `\"h5:T90\"`, `\"s7\"`."
  def item_key({:product, id}), do: "p#{id}"
  def item_key({:hop, iid, form}), do: "h#{iid}:#{form}"
  def item_key({:salt, iid}), do: "s#{iid}"
end
