defmodule RockcutApi.Production.BatchRecipeLine do
  @moduledoc """
  D66 §4.1: one line of a batch's own copy of a recipe version
  (`Production.BatchCopy`). The fields of `Recipes.Line`, plus the version
  it was copied from (`recipe_version_id`: the copy set), its source line
  (planned; nil for a line added on the batch), `skipped` (kept, counts 0)
  and `added_on_brew_day` (Stop 2).
  """
  use Ecto.Schema
  import Ecto.Changeset
  import RockcutApi.Brewing.Ranges

  alias RockcutApi.Recipes.Line

  @fields ~w(section position product_id ingredient_id form amount unit amount_text use minutes
    day note bittering auto pitch_rate preferred_lot_id)a

  @doc "The line fields a copy line shares with `Recipes.Line`."
  def line_fields, do: @fields

  schema "batch_recipe_lines" do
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
    field :skipped, :boolean, default: false
    field :added_on_brew_day, :boolean, default: false
    # Stop 3: a line added on brew day belongs to the turn it was added on
    # (nil: every turn of the set); a recipe-less batch's has no version.
    field :brew_turn_number, :integer

    belongs_to :batch, RockcutApi.Brewing.Batch
    belongs_to :recipe_version, RockcutApi.Recipes.Version
    belongs_to :source_line, Line
    belongs_to :product, RockcutApi.Ingredients.Product
    belongs_to :ingredient, RockcutApi.Brewing.Ingredient
    belongs_to :preferred_lot, RockcutApi.Brewing.IngredientLot

    timestamps(type: :utc_datetime)
  end

  @doc """
  A change to a copy line. The checks are `Recipes.Line`'s (section, use,
  names, bittering, units and ranges), run on the line as it would be.
  """
  def changeset(line, attrs) do
    cs = cast(line, attrs, @fields ++ [:skipped])

    fields = Map.take(apply_changes(cs), @fields)

    as_line =
      Line.changeset(
        %Line{},
        fields
        |> Map.put(:version_id, line.recipe_version_id)
        |> Map.reject(fn {_, v} -> is_nil(v) end)
      )

    errors = Enum.reject(as_line.errors, fn {field, _} -> field == :version_id end)

    cs =
      Enum.reduce(errors, cs, fn {field, {msg, opts}}, acc -> add_error(acc, field, msg, opts) end)

    # A hop names an ingredient and form; every other section a product (as Line).
    cs =
      if line.section in ~w(hop_brew_day hop_dry) or
           get_field(cs, :section) in ~w(hop_brew_day hop_dry),
         do: put_change(cs, :product_id, nil),
         else: cs |> put_change(:ingredient_id, nil) |> put_change(:form, nil)

    cs
    |> validate_range(:amount, 0, 5_000_000)
    |> validate_number(:position, greater_than_or_equal_to: 0)
    |> RockcutApi.Changeset.validate_parents([:product_id, :ingredient_id, :preferred_lot_id])
  end
end
