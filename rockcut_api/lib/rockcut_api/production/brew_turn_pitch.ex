defmodule RockcutApi.Production.BrewTurnPitch do
  @moduledoc """
  D66 §7.1 (decisions 22, 23; L10): a yeast pitch on a turn. `source`
  `brink` (a D64 `pitched` entry, `yeast_entry_id`), `lot` (purchased bricks
  or pitchables; its `used` movements name the pitch) or `none` (**Yeast
  source needed**: saved with the strain and amount, nothing drawn, until
  Link a source). `cells_billions` is what the pitch gave toward the batch's
  need (L10). Written only by `Production.TurnPitches`.

  D69 Stop 4 (§8, L15): every pitch names its `batch`. A brew-day pitch has
  its turn too; an **Add to pitch** (the Fermentation screen's Yeast stage)
  has the batch only (`brew_turn_id` nil).
  """
  use Ecto.Schema

  @sources ~w(brink lot none)

  schema "brew_turn_pitches" do
    field :source, :string
    field :lb, :decimal
    field :quantity, :decimal
    field :cells_billions, :decimal
    field :pitched_on, :date
    field :note, :string
    field :client_id, :string
    field :lock_version, :integer, default: 1

    belongs_to :brew_turn, RockcutApi.Brewing.BrewTurn
    belongs_to :batch, RockcutApi.Brewing.Batch
    belongs_to :product, RockcutApi.Ingredients.Product
    belongs_to :yeast_brink, RockcutApi.Yeast.Brink
    belongs_to :yeast_entry, RockcutApi.Yeast.Entry
    belongs_to :lot, RockcutApi.Brewing.IngredientLot
    belongs_to :pitched_by, RockcutApi.Accounts.User
    belongs_to :device, RockcutApi.Accounts.User
    # D72 Stop 4 (decision 36, 7113): who linked the source (and on which
    # device, and when), when someone other than the pitcher did.
    belongs_to :linked_by, RockcutApi.Accounts.User
    belongs_to :linked_by_device, RockcutApi.Accounts.User
    field :linked_at, :utc_datetime

    has_many :movements, RockcutApi.Ingredients.Movement, foreign_key: :brew_turn_pitch_id

    timestamps(type: :utc_datetime)
  end

  def sources, do: @sources
end
