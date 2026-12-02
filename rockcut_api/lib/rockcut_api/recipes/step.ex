defmodule RockcutApi.Recipes.Step do
  @moduledoc """
  D68 spec §4.4: one step of a version's brew-day routing (UDM Work Effort
  Type). `infusion_rest`, `mash_step`, `vorlauf` and `lauter` are typed in
  the Mash table, in any order; `boil`, `whirlpool` and `hop_stand` are kept
  by the app from the version's values and hop uses (Stop 2).
  """
  use Ecto.Schema
  import Ecto.Changeset
  import RockcutApi.Brewing.Ranges

  @mash ~w(infusion_rest mash_step vorlauf lauter)
  @kept ~w(boil whirlpool hop_stand)

  schema "recipe_steps" do
    field :position, :integer, default: 0
    field :type, :string
    field :temp_f, :decimal
    field :minutes, :decimal
    field :note, :string

    belongs_to :version, RockcutApi.Recipes.Version

    timestamps(type: :utc_datetime)
  end

  def mash_types, do: @mash
  def kept_types, do: @kept

  def changeset(step, attrs) do
    step
    |> cast(attrs, [:version_id, :position, :type, :temp_f, :minutes, :note])
    |> validate_required([:version_id, :type])
    |> validate_inclusion(:type, @mash ++ @kept)
    |> validate_range(:temp_f, 32, 212)
    |> validate_places(:temp_f, 1)
    |> validate_range(:minutes, 0, 600)
    |> validate_places(:minutes, 1)
    |> validate_number(:position, greater_than_or_equal_to: 0)
    |> validate_length(:note, max: 500)
    |> foreign_key_constraint(:version_id)
    |> RockcutApi.Changeset.validate_parents([:version_id])
  end
end
