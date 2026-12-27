defmodule RockcutApi.Yeast.Harvest do
  @moduledoc """
  D64 §4.5: the yeast in a brink, one record from the first harvest into an
  empty brink until it's emptied (`in_brink` → `emptied`; `voided` when an
  un-checked harvest leaves it with none, Stop 3). The generation, co-ferment
  mark and strains (`yeast_harvest_products`) are a cache of the fold over its
  `harvested` entries (`Yeast.Rules`). Only `Yeast.Harvests` writes it.
  """
  use Ecto.Schema

  schema "yeast_harvests" do
    field :status, :string, default: "in_brink"
    field :generation, :integer, default: 1
    field :coferment, :boolean, default: false
    field :emptied_on, :date
    field :notes, :string
    field :lock_version, :integer, default: 1
    # D66 decision 24: where yeast added by hand came from (nil: a harvest
    # from a Yeast harvest step), and the record a backdated one closed for.
    field :source_kind, :string
    field :source_name, :string
    field :source_note, :string

    belongs_to :brink, RockcutApi.Yeast.Brink
    belongs_to :source_batch, RockcutApi.Brewing.Batch
    belongs_to :source_lot, RockcutApi.Brewing.IngredientLot
    belongs_to :replaced_by, RockcutApi.Yeast.Harvest
    has_many :entries, RockcutApi.Yeast.Entry
    has_many :counts, RockcutApi.Yeast.Count
    has_many :product_links, RockcutApi.Yeast.HarvestProduct

    timestamps(type: :utc_datetime)
  end
end
