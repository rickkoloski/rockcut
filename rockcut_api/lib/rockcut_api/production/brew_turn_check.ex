defmodule RockcutApi.Production.BrewTurnCheck do
  @moduledoc """
  D66 §5.3 (decisions 6–9, 11): one line checked off on a turn. It names a
  copy line (`batch_recipe_line_id`) or one part of a copy salt
  (`batch_recipe_salt_id` + `salt_part`), the amount recorded in the
  product's unit, `source_needed` (the part that couldn't be drawn), who and
  on which device, and when. Its `used` movements name it
  (`inventory_movements.brew_turn_check_id`). Written only by
  `Production.BrewDay`.
  """
  use Ecto.Schema

  @salt_parts ~w(mash lauter kettle)
  @salt_timings ~w(kettle_fill flame_out)

  schema "brew_turn_checks" do
    field :salt_part, :string
    field :amount, :decimal
    field :unit, :string
    field :source_needed, :decimal, default: Decimal.new(0)
    field :salt_timing, :string
    field :checked_at, :utc_datetime
    # D72 §5.1: when it went in (default: when it was checked). Hops' IBU follows it.
    field :added_at, :utc_datetime
    field :client_id, :string
    field :lock_version, :integer, default: 1

    belongs_to :brew_turn, RockcutApi.Brewing.BrewTurn
    belongs_to :batch_recipe_line, RockcutApi.Production.BatchRecipeLine
    belongs_to :batch_recipe_salt, RockcutApi.Production.BatchRecipeSalt
    belongs_to :checked_by, RockcutApi.Accounts.User
    belongs_to :device, RockcutApi.Accounts.User

    has_many :movements, RockcutApi.Ingredients.Movement, foreign_key: :brew_turn_check_id

    timestamps(type: :utc_datetime)
  end

  def salt_parts, do: @salt_parts
  def salt_timings, do: @salt_timings
end
