defmodule RockcutApi.Ingredients.Product do
  @moduledoc """
  D60 §3.3: a product ("Rahr 2-Row", "Weyermann Rauch Malt"): an
  ingredient from one manufacturer (D62 §3.2; the maltster, for grain),
  with an optional product name of the manufacturer's own. D62 §3.3: it's
  kept in one `unit` (lb for grain), and may have a `form` and an `origin`
  (not used for grain). Its feature values are the standard specs a new
  lot copies (decision 7).
  """
  use Ecto.Schema
  import Ecto.Changeset
  import Ecto.Query, only: [from: 2, where: 3]
  import RockcutApi.Brewing.Ranges

  schema "ingredient_products" do
    field :name, :string
    field :notes, :string
    field :active, :boolean, default: true
    field :unit, :string, default: "lb"
    field :form, :string
    field :origin, :string
    # D61 §3.5: the reorder point in whole packs (nil = no minimum).
    field :min_on_hand_packs, :integer
    # D62 lead decisions 1, gap 9: bumped on every save (`Versions`).
    field :lock_version, :integer, default: 1
    # The sum of its lots' movements, in `unit` (`Ingredients.Products`).
    field :on_hand, :decimal, virtual: true
    # The part of it in expired lots.
    field :expired, :decimal, virtual: true
    # D67 §8.2: `[%{location_id, name, on_hand}]`, the locations with stock, by position.
    field :on_hand_by_location, {:array, :map}, virtual: true, default: []
    # D61 §3.5: on hand (not expired) under the minimum (`Ingredients.Reorder`).
    field :below_minimum, :boolean, virtual: true, default: false
    # D65: its ingredient's ion values (`Ingredients.Ions`), read-only here.
    field :ions, :map, virtual: true, default: %{}

    belongs_to :ingredient, RockcutApi.Brewing.Ingredient
    belongs_to :manufacturer, RockcutApi.Ingredients.Party, foreign_key: :manufacturer_party_id
    # D61 lead decisions 1 (gap 4): the offer To order uses (nil = default).
    belongs_to :reorder_offer, RockcutApi.Ingredients.SupplierOffer
    has_many :feature_values, RockcutApi.Ingredients.ProductFeatureValue
    has_many :offers, RockcutApi.Ingredients.SupplierOffer
    has_many :lots, RockcutApi.Brewing.IngredientLot

    timestamps(type: :utc_datetime)
  end

  @doc """
  The product's fields. `Products` decides `form` and `unit` by the
  category (`Ingredients.Catalog`); `key` is that category's key, for the
  duplicate's wording.
  """
  def changeset(product, attrs, key \\ "grains") do
    product
    |> cast(attrs, [
      :ingredient_id,
      :manufacturer_party_id,
      :name,
      :notes,
      :active,
      :form,
      :unit,
      :origin,
      :min_on_hand_packs,
      :reorder_offer_id
    ])
    |> update_change(:name, &blank_to_nil/1)
    |> update_change(:origin, &blank_to_nil/1)
    |> validate_required(required(key))
    |> validate_length(:name, max: 100)
    |> validate_not_none()
    |> validate_length(:origin, max: 100)
    |> validate_range(:min_on_hand_packs, 0, 100_000)
    |> unique_product(key)
    |> foreign_key_constraint(:ingredient_id)
    |> foreign_key_constraint(:manufacturer_party_id)
    |> foreign_key_constraint(:reorder_offer_id)
    |> validate_reorder_offer()
    |> RockcutApi.Changeset.validate_parents([
      :ingredient_id,
      :manufacturer_party_id,
      :reorder_offer_id
    ])
  end

  # D65 decision 8: the manufacturer is optional on every D65 product (shown
  # as "None"); grain and hops still need one.
  defp required(key) do
    if RockcutApi.Ingredients.Catalog.manufacturer_required?(key),
      do: [:ingredient_id, :manufacturer_party_id, :unit],
      else: [:ingredient_id, :unit]
  end

  # D65 lead decisions 1 (gap 12): "None" is how a product with no
  # manufacturer reads, so it isn't a product name (any case). Under
  # `base`, as the duplicate is, so the dialog shows the sentence alone.
  defp validate_not_none(changeset) do
    case get_change(changeset, :name) do
      name when is_binary(name) ->
        if String.downcase(name) == "none",
          do:
            add_error(changeset, :base, "'None' means no manufacturer; pick another product name"),
          else: changeset

      _ ->
        changeset
    end
  end

  # Gap 4: one of this product's active offers (one that doesn't exist is
  # `validate_parents`' "does not exist").
  defp validate_reorder_offer(changeset) do
    validate_change(changeset, :reorder_offer_id, fn _, id ->
      case RockcutApi.Repo.get(RockcutApi.Ingredients.SupplierOffer, id) do
        nil -> []
        %{product_id: pid, active: true} when pid == changeset.data.id -> []
        _ -> [reorder_offer_id: "must be one of this product's active offers"]
      end
    end)
  end

  # Stage 4 (lead): grain keeps D60's sentence; every other category names
  # them, "Yakima Chief Hops already has T90 Pellet Citra."
  # D62 lead decisions 1, gap 1: under `base`, so the dialog shows the
  # sentence alone, not "ingredient id: …".
  defp unique_product(changeset, key) do
    unique_constraint(changeset, [:ingredient_id, :manufacturer_party_id, :name],
      name: :ingredient_products_ingredient_manufacturer_form_name_index,
      error_key: :base,
      message: duplicate(changeset, key)
    )
  end

  defp duplicate(_changeset, "grains"),
    do: "This maltster already has that product for this grain."

  defp duplicate(changeset, key) do
    manufacturer = name_of(RockcutApi.Ingredients.Party, changeset, :manufacturer_party_id)
    ingredient = name_of(RockcutApi.Brewing.Ingredient, changeset, :ingredient_id)
    none? = is_nil(get_field(changeset, :manufacturer_party_id))
    changeset = put_existing_name(changeset)

    cond do
      ingredient && none? && not RockcutApi.Ingredients.Catalog.manufacturer_required?(key) ->
        # D65: a missing manufacturer is one value, "None"; the product reads
        # as its name does ("Calcium Sulfate (Gypsum) Powder", "Whirlfloc T").
        short =
          Enum.join(
            Enum.reject(
              [ingredient, get_field(changeset, :name) || get_field(changeset, :form)],
              &is_nil/1
            ),
            " "
          )

        "There's already a #{short} with manufacturer None."

      manufacturer && ingredient ->
        "#{manufacturer} already has #{what(changeset, ingredient)}."

      true ->
        "This manufacturer already has that product."
    end
  end

  # "T90 Pellet Citra", "Powder Calcium Sulfate (Gypsum)" reads form first
  # as D62 did; a product name follows in parentheses.
  defp what(changeset, ingredient) do
    what = Enum.join(Enum.reject([get_field(changeset, :form), ingredient], &is_nil/1), " ")

    case get_field(changeset, :name) do
      nil -> what
      name -> "#{what} (#{name})"
    end
  end

  # D65 lead decisions 2 (gap 15): names are unique in any case, so the
  # sentence names the product that's there in its stored spelling
  # ("KT-872" when "kt-872" was typed). Only for the message: the changeset
  # it returns isn't saved.
  defp put_existing_name(changeset) do
    with name when is_binary(name) <- get_field(changeset, :name),
         ingredient_id when is_integer(ingredient_id) <- get_field(changeset, :ingredient_id),
         stored when is_binary(stored) <- existing_name(changeset, ingredient_id, name) do
      put_change(changeset, :name, stored)
    else
      _ -> changeset
    end
  end

  defp existing_name(changeset, ingredient_id, name) do
    manufacturer = get_field(changeset, :manufacturer_party_id) || 0
    form = get_field(changeset, :form) || ""

    query =
      from p in __MODULE__,
        where:
          p.ingredient_id == ^ingredient_id and
            coalesce(p.manufacturer_party_id, 0) == ^manufacturer and
            coalesce(p.form, "") == ^form and
            fragment("lower(coalesce(?, ''))", p.name) == fragment("lower(?)", ^name),
        select: p.name,
        limit: 1

    query
    |> then(fn q -> if id = changeset.data.id, do: where(q, [p], p.id != ^id), else: q end)
    |> RockcutApi.Repo.one()
  end

  # nil for a blank or missing id (`validate_parents` says which).
  defp name_of(schema, changeset, field) do
    with id when is_integer(id) <- get_field(changeset, field),
         %{name: name} <- RockcutApi.Repo.get(schema, id) do
      name
    else
      _ -> nil
    end
  end

  defp blank_to_nil(nil), do: nil

  defp blank_to_nil(name) do
    case String.trim(name) do
      "" -> nil
      trimmed -> trimmed
    end
  end
end
