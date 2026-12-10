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
end
