defmodule RockcutApi.Recipes.Line do
  @moduledoc """
  D68 spec §4.3: one line of a version, in a `section`, at a `position`
  within it. Grist, sugar, process aid, spice and yeast lines name a
  **product**; hop lines name an **ingredient + form** (a variety, never a
  maker or lot). `amount` is in the line's `unit`; `amount_text` is what
  was typed ("55 x 1.5", "8 oz"; Stop 2 parses it). `use` is one of the
  section's (`uses/1`); `bittering` only on a Boil or First Wort hop (D67) and at most one per
  version (the database checks both too); `auto` on a process aid whose
  amount is calculated (§5.10); `preferred_lot_id` is the lot preference
  (§14 A6): a planning preference, never stock held.
  """
  use Ecto.Schema
  import Ecto.Changeset
  import RockcutApi.Brewing.Ranges

  @uses %{
    "grist" => ~w(mash),
    "sugar" => ~w(kettle flame_out whirlpool fermenter),
    "hop_brew_day" => ~w(first_wort boil whirlpool hop_stand),
    "hop_dry" => [],
    "process_aid" => ~w(mash kettle whirlpool fermenter),
    "spice" => ~w(mash kettle flame_out whirlpool fermenter),
    "yeast" => ~w(pitch)
  }

  # D67 §9.1: a First Wort hop can be the bittering hop too.
  @bittering_uses ~w(boil first_wort)

  @doc "The Uses a bittering hop may have (D67 §9.1)."
  def bittering_uses, do: @bittering_uses

  @sections ~w(grist sugar hop_brew_day hop_dry process_aid spice yeast)
  @hop_sections ~w(hop_brew_day hop_dry)
  @units ["lb", "oz", "g", "kg", "mL", "L", "fl oz", "gal", "each"]

  schema "recipe_lines" do
    field :section, :string
    field :position, :integer, default: 0
    field :form, :string
    field :amount, :decimal
    field :unit, :string
    field :amount_text, :string
    field :use, :string
    field :minutes, :decimal
    field :day, :integer
    field :note, :string
    field :bittering, :boolean, default: false
    field :auto, :boolean, default: false
    field :pitch_rate, :decimal

    belongs_to :version, RockcutApi.Recipes.Version
    belongs_to :product, RockcutApi.Ingredients.Product
    belongs_to :ingredient, RockcutApi.Brewing.Ingredient
    belongs_to :preferred_lot, RockcutApi.Brewing.IngredientLot

    timestamps(type: :utc_datetime)
  end

  def sections, do: @sections
  def uses(section), do: Map.fetch!(@uses, section)

  def changeset(line, attrs) do
    line
    |> cast(attrs, [
      :version_id,
      :section,
      :position,
      :product_id,
      :ingredient_id,
      :form,
      :amount,
      :unit,
      :amount_text,
      :use,
      :minutes,
      :day,
      :note,
      :bittering,
      :auto,
      :pitch_rate,
      :preferred_lot_id
    ])
    |> validate_required([:version_id, :section])
    |> validate_inclusion(:section, @sections)
    |> validate_use()
    |> validate_names()
    |> validate_bittering()
    |> validate_inclusion(:unit, @units)
    |> validate_range(:amount, 0, 5_000_000)
    |> validate_places(:amount, 4)
    |> validate_range(:minutes, 0, 600)
    |> validate_places(:minutes, 1)
    |> validate_range(:day, 0, 365)
    |> validate_number(:pitch_rate,
      greater_than_or_equal_to: Decimal.new("0.1"),
      less_than_or_equal_to: 5,
      message: "must be between 0.1 and 5"
    )
    |> validate_places(:pitch_rate, 2)
    |> validate_number(:position, greater_than_or_equal_to: 0)
    |> validate_length(:amount_text, max: 60)
    |> validate_length(:note, max: 500)
    |> unique_constraint(:bittering,
      name: :recipe_lines_one_bittering_index,
      message: "Only one hop can be the bittering hop"
    )
    |> foreign_key_constraint(:version_id)
    |> RockcutApi.Changeset.validate_parents([
      :version_id,
      :product_id,
      :ingredient_id,
      :preferred_lot_id
    ])
  end

  defp validate_use(changeset) do
    section = get_field(changeset, :section)

    validate_change(changeset, :use, fn _, use ->
      allowed = Map.get(@uses, section, [])

      if use in allowed,
        do: [],
        else: [use: "must be one of #{Enum.join(allowed, ", ")} for this section"]
    end)
  end

  # A hop names an ingredient and form; every other section a product.
  defp validate_names(changeset) do
    if get_field(changeset, :section) in @hop_sections do
      changeset
      |> validate_required([:ingredient_id, :form])
      |> put_change(:product_id, nil)
    else
      changeset
      |> validate_required([:product_id])
      |> put_change(:ingredient_id, nil)
      |> put_change(:form, nil)
    end
  end

  defp validate_bittering(changeset) do
    if get_field(changeset, :bittering) and
         not (get_field(changeset, :section) == "hop_brew_day" and
                get_field(changeset, :use) in @bittering_uses),
       do:
         add_error(
           changeset,
           :bittering,
           "Only a Boil or First Wort hop can be the bittering hop"
         ),
       else: changeset
  end
end
