defmodule RockcutApi.Brewing do
  import Ecto.Query
  alias RockcutApi.Repo
  alias RockcutApi.Ingredients.UseOrder

  alias RockcutApi.Brewing.{
    IngredientCategory,
    CategoryFieldDefinition,
    Ingredient,
    IngredientLot,
    Brand,
    Batch,
    BrewTurn,
    BatchLogEntry
  }

  # D60: a lot's specs are feature values, rendered as a map by feature key;
  # its product names it ("Rahr · lot #").
  @lot_features [feature_values: :feature_type, product: [:manufacturer, :ingredient]]
  @lot_with_category [{:ingredient, :category} | @lot_features]

  # ── Ingredient Categories ──────────────────────────────────────────

  def list_ingredient_categories do
    IngredientCategory
    |> order_by(:sort_order)
    |> Repo.all()
    |> put_category_delete_blocked()
  end

  def get_ingredient_category!(id) do
    IngredientCategory
    |> Repo.get!(id)
    |> Repo.preload(field_definitions: from(d in CategoryFieldDefinition, order_by: d.sort_order))
    |> put_category_delete_blocked()
  end

  # D55 lead decisions 6 (gap 8): a `sort_order` that is null or "" (or
  # missing on create) puts the category at the end, as for fields (§2.10).
  # D60 lead decisions 2: the end among its siblings (a new Grains child after
  # Grains' other children; a top-level category after the top level).
  def create_ingredient_category(attrs) do
    %IngredientCategory{sort_order: nil}
    |> IngredientCategory.changeset(attrs)
    |> put_end_category_order()
    |> Repo.insert()
  end

  def update_ingredient_category(%IngredientCategory{} = category, attrs) do
    category
    |> IngredientCategory.changeset(attrs)
    |> put_end_category_order()
    |> Repo.update()
    |> case do
      {:ok, category} -> {:ok, put_category_delete_blocked(category)}
      error -> error
    end
  end

  @doc """
  Delete a category with no ingredients and no sub-categories; otherwise a
  422 saying what to move first (D60 lead decisions 2, gap 12: was a 500).
  """
  def delete_ingredient_category(%IngredientCategory{} = category) do
    case put_category_delete_blocked(category).delete_blocked do
      nil -> Repo.delete(category)
      refusal -> {:error, {:invalid, %{base: [refusal]}}}
    end
  end

  @doc """
  Fill each category's virtual `delete_blocked` (D61 carry-over 2): the
  refusal `delete_ingredient_category/1` would give, or nil. Two queries.
  """
  def put_category_delete_blocked(categories) when is_list(categories) do
    ids = Enum.map(categories, & &1.id)

    parents =
      from(c in IngredientCategory,
        where: c.parent_id in ^ids,
        distinct: true,
        select: c.parent_id
      )
      |> Repo.all()
      |> MapSet.new()

    with_ingredients =
      from(i in Ingredient, where: i.category_id in ^ids, distinct: true, select: i.category_id)
      |> Repo.all()
      |> MapSet.new()

    Enum.map(categories, fn category ->
      blocked =
        cond do
          MapSet.member?(parents, category.id) ->
            "This category has sub-categories; move or delete them first"

          MapSet.member?(with_ingredients, category.id) ->
            "This category has #{category_contents(category)}; move them first"

          true ->
            nil
        end

      %{category | delete_blocked: blocked}
    end)
  end

  def put_category_delete_blocked(%IngredientCategory{} = category),
    do: hd(put_category_delete_blocked([category]))

  defp category_contents(category) do
    category = Repo.preload(category, :parent)

    if RockcutApi.Ingredients.Catalog.key(category) == "grains",
      do: "grains",
      else: "ingredients"
  end

  defp put_end_category_order(changeset) do
    if is_nil(Ecto.Changeset.get_field(changeset, :sort_order)) do
      parent_id = Ecto.Changeset.get_field(changeset, :parent_id)
      id = Ecto.Changeset.get_field(changeset, :id)

      last =
        IngredientCategory
        |> then(fn q ->
          if parent_id,
            do: where(q, [c], c.parent_id == ^parent_id),
            else: where(q, [c], is_nil(c.parent_id))
        end)
        |> then(fn q -> if id, do: where(q, [c], c.id != ^id), else: q end)
        |> select([c], max(c.sort_order))
        |> Repo.one()

      Ecto.Changeset.put_change(changeset, :sort_order, if(last, do: last + 1, else: 0))
    else
      changeset
    end
  end

  # ── Category Field Definitions ─────────────────────────────────────

  def list_category_field_definitions(category_id) do
    CategoryFieldDefinition
    |> where(category_id: ^category_id)
    |> order_by(:sort_order)
    |> Repo.all()
  end

  def get_category_field_definition!(id) do
    Repo.get!(CategoryFieldDefinition, id)
  end

  # D55 §2.10: a `sort_order` that is null (or missing on create) puts the
  # field at the end of its category's list.
  def create_category_field_definition(attrs) do
    %CategoryFieldDefinition{sort_order: nil}
    |> CategoryFieldDefinition.changeset(attrs)
    |> put_end_sort_order(CategoryFieldDefinition, :category_id)
    |> Repo.insert()
  end

  def update_category_field_definition(%CategoryFieldDefinition{} = definition, attrs) do
    definition
    |> CategoryFieldDefinition.changeset(attrs)
    |> put_end_sort_order(CategoryFieldDefinition, :category_id)
    |> Repo.update()
  end

  def delete_category_field_definition(%CategoryFieldDefinition{} = definition) do
    Repo.delete(definition)
  end

  # ── Ingredients ────────────────────────────────────────────────────

  def list_ingredients(params \\ %{}) do
    Ingredient
    |> filter_category(params["category_id"] || params[:category_id])
    |> order_by(:name)
    |> preload([
      :category,
      lots: ^from(l in IngredientLot, order_by: [desc: l.received_date], preload: ^@lot_features)
    ])
    |> Repo.all()
    |> put_ingredient_delete_blocked()
  end

  def get_ingredient!(id) do
    Ingredient
    |> Repo.get!(id)
    |> Repo.preload([
      :category,
      lots: from(l in IngredientLot, order_by: [desc: l.received_date], preload: ^@lot_features)
    ])
    |> put_ingredient_delete_blocked()
  end

  def create_ingredient(attrs) do
    %Ingredient{}
    |> Ingredient.changeset(attrs)
    |> Repo.insert()
    |> preload_on_ok(:category)
  end

  def update_ingredient(%Ingredient{} = ingredient, attrs) do
    # D63 §4.1: moved into or out of Hops, its lots join or leave a use list.
    ingredient
    |> UseOrder.lot_ids()
    |> keep_use_order(fn -> ingredient |> Ingredient.changeset(attrs) |> Repo.update() end)
    |> preload_on_ok(:category)
  end

  @doc """
  D65 lead decisions 1 (gap 13): an ingredient with products (or lots) is
  refused with a sentence, never the foreign key's 500.
  """
  def delete_ingredient(%Ingredient{} = ingredient) do
    case put_ingredient_delete_blocked(ingredient).delete_blocked do
      nil -> Repo.delete(ingredient)
      refusal -> {:error, {:invalid, %{base: [refusal]}}}
    end
  end

  @doc """
  Fill each ingredient's virtual `delete_blocked`: the refusal
  `delete_ingredient/1` would give, or nil. Five queries (products, lots, and the recipe lines and salts: `Recipes.used_in/2`).
  """
  def put_ingredient_delete_blocked(ingredients) when is_list(ingredients) do
    ids = Enum.map(ingredients, & &1.id)
    used = fn query -> query |> distinct(true) |> Repo.all() |> MapSet.new() end

    with_products =
      used.(
        from(p in RockcutApi.Ingredients.Product,
          where: p.ingredient_id in ^ids,
          select: p.ingredient_id
        )
      )

    with_lots =
      used.(from(l in IngredientLot, where: l.ingredient_id in ^ids, select: l.ingredient_id))

    # D67 QA fix: a hop or salt on a recipe (`ON DELETE RESTRICT`, D68) was a 500.
    in_recipes = RockcutApi.Recipes.used_in(:ingredient_id, ids)

    Enum.map(ingredients, fn ing ->
      blocked =
        cond do
          MapSet.member?(with_products, ing.id) ->
            "#{ing.name} has products; deactivate them instead"

          MapSet.member?(with_lots, ing.id) ->
            "#{ing.name} has lots; it can't be deleted"

          recipes = in_recipes[ing.id] ->
            RockcutApi.Recipes.used_in_sentence(recipes)

          true ->
            nil
        end

      %{ing | delete_blocked: blocked}
    end)
  end

  def put_ingredient_delete_blocked(%Ingredient{} = ingredient),
    do: hd(put_ingredient_delete_blocked([ingredient]))

  # ── Ingredient Lots ────────────────────────────────────────────────

  def list_ingredient_lots(params \\ %{}) do
    IngredientLot
    |> maybe_filter_by(:ingredient_id, params)
    |> maybe_filter_by(:status, params)
    |> order_by([l], desc: l.received_date)
    |> preload(^@lot_with_category)
    |> Repo.all()
  end

  def get_ingredient_lot!(id) do
    IngredientLot
    |> Repo.get!(id)
    |> Repo.preload(@lot_with_category)
  end

  def create_ingredient_lot(attrs) do
    %IngredientLot{}
    |> IngredientLot.changeset(attrs)
    |> UseOrder.insert_lot()
    |> preload_on_ok(@lot_with_category)
  end

  def update_ingredient_lot(%IngredientLot{} = lot, attrs) do
    [lot.id]
    |> keep_use_order(fn -> lot |> IngredientLot.changeset(attrs) |> Repo.update() end)
    |> preload_on_ok(@lot_with_category)
  end

  defp keep_use_order(lot_ids, fun) do
    {:ok, result} =
      Repo.transaction(fn -> UseOrder.keep(lot_ids, fun) end, mode: :immediate)

    result
  end

  def delete_ingredient_lot(%IngredientLot{} = lot) do
    Repo.delete(lot)
  end

  # ── Brands ─────────────────────────────────────────────────────────

  def list_brands do
    Brand
    |> order_by(:name)
    |> Repo.all()
  end

  def get_brand!(id) do
    Repo.get!(Brand, id)
  end

  @doc """
  D68 Stop 1: a brand made without a category goes in Ale, as the migration
  put every brand (the brand page chooses one from Stop 3).
  """
  def create_brand(attrs) do
    %Brand{category_id: default_category_id(attrs)}
    |> Brand.changeset(attrs)
    |> Repo.insert()
  end

  defp default_category_id(attrs) do
    if is_nil(attrs[:category_id] || attrs["category_id"]), do: ale_id()
  end

  @doc "The Ale brand category's id (D68 §4.5): where a brand goes unless told otherwise."
  def ale_id,
    do:
      Repo.one(from(c in RockcutApi.Brewing.BrandCategory, where: c.name == "Ale", select: c.id))

  def update_brand(%Brand{} = brand, attrs) do
    # D49: a rename retitles its batches' Brewery board tasks.
    RockcutApi.Production.TaskLink.with_sync(fn ->
      brand
      |> Brand.changeset(attrs)
      |> Repo.update()
    end)
  end

  @doc """
  Delete a brand. One with batches or recipes is refused (422): they
  restrict the delete (since Feb; a 500 until D64 lead decisions 3, gap 13).
  """
  def delete_brand(%Brand{} = brand) do
    uses =
      for {schema, word} <- [{Batch, "batch"}, {RockcutApi.Recipes.Recipe, "recipe"}],
          n = Repo.aggregate(from(x in schema, where: x.brand_id == ^brand.id), :count),
          n > 0,
          do: "#{n} #{plural(word, n)}"

    case uses do
      [] ->
        Repo.delete(brand)

      uses ->
        {:error,
         {:invalid,
          %{base: ["#{brand.name} has #{Enum.join(uses, " and ")}, so it can't be deleted."]}}}
    end
  end

  defp plural(word, 1), do: word
  defp plural("batch", _), do: "batches"
  defp plural(word, _), do: word <> "s"

  # A nil `sort_order` becomes one after the last row with the same `parent`
  # (not counting the row itself), or 0 for the first. A nil `parent` means
  # every row of `schema` (ingredient categories have no parent).
  defp put_end_sort_order(changeset, schema, parent) do
    parent_id = if parent, do: Ecto.Changeset.get_field(changeset, parent)

    if is_nil(Ecto.Changeset.get_field(changeset, :sort_order)) and (parent_id || !parent) do
      id = Ecto.Changeset.get_field(changeset, :id)

      last =
        schema
        |> then(fn q ->
          if parent, do: where(q, [r], field(r, ^parent) == ^parent_id), else: q
        end)
        |> then(fn q -> if id, do: where(q, [r], r.id != ^id), else: q end)
        |> select([r], max(r.sort_order))
        |> Repo.one()

      Ecto.Changeset.put_change(changeset, :sort_order, if(last, do: last + 1, else: 0))
    else
      changeset
    end
  end

  # ── Batches ────────────────────────────────────────────────────────

  @batch_preloads [
    :brand,
    brew_turns: from(t in BrewTurn, order_by: t.turn_number),
    # D67 §4: the recipe it will brew (a part: its parent's).
    recipe_version: :recipe,
    split_parent: [recipe_version: :recipe]
  ]

  @doc """
  The batches for the old Batches page and the Brewery Dashboard: every
  batch, newest first. D47 (lead decisions 2) left out the batches on the
  production schedule; since D47 every batch is one, so the list was always
  empty and Edit batch (6285) couldn't be reached by tapping (D67 QA gap 2).
  """
  def list_batches(params \\ %{}) do
    Batch
    |> maybe_filter_by(:brand_id, params)
    |> maybe_filter_by(:status, params)
    |> order_by([b], desc: b.inserted_at)
    |> preload(^@batch_preloads)
    |> Repo.all()
  end

  def get_batch!(id) do
    Batch
    |> Repo.get!(id)
    |> Repo.preload(@batch_preloads)
  end

  def create_batch(attrs) do
    %Batch{}
    |> Batch.changeset(attrs)
    |> Repo.insert()
    |> preload_on_ok(@batch_preloads)
  end

  @doc """
  The old Edit Batch. D67 §4.2: `recipe_version_id`, `turns` and
  `day_one_turns` go through `Production.BatchRecipe` (the Gantt's rules
  and History lines, as `actor`), judged on the batch as it was (a batch
  marked brewed in the same save is still planned for its recipe); a new
  brand takes its default recipe unless one is named.
  """
  def update_batch(%Batch{} = batch, attrs, opts \\ []) do
    attrs = Map.new(attrs, fn {k, v} -> {to_string(k), v} end)
    recipe_attrs = Map.take(attrs, RockcutApi.Production.BatchRecipe.fields())

    Repo.transaction(fn ->
      # D67 QA gap 8: Edit Batch sends the version it opened; every save bumps it.
      case RockcutApi.Production.Batches.check_version(batch.id, attrs["lock_version"]) do
        :ok -> RockcutApi.Production.Batches.bump_versions!([batch.id])
        {:error, reason} -> Repo.rollback(reason)
      end

      updated =
        case batch |> Batch.changeset(Map.drop(attrs, Map.keys(recipe_attrs))) |> Repo.update() do
          {:ok, b} -> b
          {:error, cs} -> Repo.rollback(cs)
        end

      brand_changed = updated.brand_id != batch.brand_id

      if brand_changed or recipe_attrs != %{} do
        case RockcutApi.Production.Batches.set_recipe(
               %{updated | status: batch.status},
               recipe_attrs,
               brand_changed: brand_changed,
               actor: opts[:actor],
               # D66 §4.1: the answer to "Replace this batch's own recipe?".
               replace_copy: attrs["replace_copy"] in [true, "true"]
             ) do
          {:ok, _} -> :ok
          {:error, reason} -> Repo.rollback(reason)
        end
      end

      get_batch!(batch.id)
    end)
  end

  @doc """
  The batches page's delete, on Production's split rules (lead decisions 7,
  gaps 20, 21): `:split_part` for a part, `:split` for a batch with parts.
  D64 Stop 4: refused (422) while the batch has yeast pitched into it or
  harvested from it. Those are every row that holds a batch (its other rows
  go with it).
  """
  def delete_batch(%Batch{} = batch) do
    alias RockcutApi.Production.Batches

    Repo.transaction(
      fn ->
        cond do
          batch.split_parent_id ->
            Repo.rollback(:split_part)

          Batches.split_parent?(batch) ->
            Repo.rollback(:split)

          reason = Batches.yeast_blocked([batch.id]) ->
            Repo.rollback({:invalid, %{base: [Batches.yeast_message(reason)]}})

          true ->
            Repo.delete!(batch)
        end
      end,
      mode: :immediate
    )
  end

  # ── Brew Turns ─────────────────────────────────────────────────────

  def list_brew_turns(batch_id) do
    BrewTurn
    |> where(batch_id: ^batch_id)
    |> order_by(:turn_number)
    |> Repo.all()
  end

  def get_brew_turn!(id) do
    Repo.get!(BrewTurn, id)
  end

  def create_brew_turn(attrs) do
    %BrewTurn{}
    |> BrewTurn.changeset(attrs)
    |> Repo.insert()
  end

  def update_brew_turn(%BrewTurn{} = turn, attrs) do
    turn
    |> BrewTurn.changeset(attrs)
    |> Repo.update()
  end

  def delete_brew_turn(%BrewTurn{} = turn), do: Repo.delete(turn)

  # ── Batch Log Entries ──────────────────────────────────────────────

  def list_batch_log_entries(batch_id) do
    BatchLogEntry
    |> where(batch_id: ^batch_id)
    |> order_by(:timestamp)
    |> Repo.all()
  end

  def get_batch_log_entry!(id), do: Repo.get!(BatchLogEntry, id)

  def create_batch_log_entry(attrs) do
    %BatchLogEntry{}
    |> BatchLogEntry.changeset(attrs)
    |> Repo.insert()
  end

  def update_batch_log_entry(%BatchLogEntry{} = entry, attrs) do
    entry
    |> BatchLogEntry.changeset(attrs)
    |> Repo.update()
  end

  def delete_batch_log_entry(%BatchLogEntry{} = entry), do: Repo.delete(entry)

  # ── Helpers ────────────────────────────────────────────────────────

  # D60 §3.1: a parent category includes its children's ingredients.
  defp filter_category(query, value) when value in [nil, ""], do: query

  defp filter_category(query, id) do
    children = from(c in IngredientCategory, where: c.parent_id == ^id, select: c.id)
    where(query, [i], i.category_id == ^id or i.category_id in subquery(children))
  end

  defp maybe_filter_by(query, field, params) do
    key = to_string(field)

    case Map.get(params, key) || Map.get(params, field) do
      nil -> query
      "" -> query
      value -> where(query, ^[{field, value}])
    end
  end

  defp preload_on_ok({:ok, record}, preloads), do: {:ok, Repo.preload(record, preloads)}
  defp preload_on_ok(error, _preloads), do: error
end
