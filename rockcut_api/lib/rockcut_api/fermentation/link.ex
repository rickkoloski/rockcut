defmodule RockcutApi.Fermentation.Link do
  @moduledoc """
  D69 §5.1 (decision 3, L4–L6): a batch's dry hop (`kind` `dry_hop`) or
  fermenter (`other`) lines of one recipe day, tied to an addition step.
  The lines' effective day is the step's due day. Written only by
  `Fermentation.Links`.
  """
  use Ecto.Schema

  @kinds ~w(dry_hop other)

  schema "fermentation_links" do
    field :recipe_day, :integer
    field :kind, :string

    belongs_to :batch, RockcutApi.Brewing.Batch
    belongs_to :production_step, RockcutApi.Production.Step

    timestamps(type: :utc_datetime)
  end

  def kinds, do: @kinds
end
