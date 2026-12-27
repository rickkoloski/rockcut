defmodule RockcutApi.Recipes.Note do
  @moduledoc """
  D67 §9.3: a one-line note on a recipe ("1.2 deleted by Jake Brewer, Dec 9,
  2026"), shown under the version list. Written by `Recipes` only.
  """
  use Ecto.Schema

  schema "recipe_notes" do
    field :text, :string

    belongs_to :recipe, RockcutApi.Recipes.Recipe
    belongs_to :user, RockcutApi.Accounts.User

    timestamps(type: :utc_datetime, updated_at: false)
  end
end
