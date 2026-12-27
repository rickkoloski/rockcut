defmodule RockcutApi.Ingredients.CategorySetting do
  @moduledoc "D67 §8.3: an ingredient type's Ready to use lead time, in days (0–14)."
  use Ecto.Schema

  schema "category_settings" do
    field :category_key, :string
    field :lead_days, :integer, default: 1

    timestamps(type: :utc_datetime)
  end
end
