defmodule RockcutApi.Production.BrewTurnReading do
  @moduledoc """
  D66 §5.4 (decision 12, L2, L12, L18): one reading of a turn, the current
  value of its key (`Recipes.BrewLog.reading_spec/1`). A time row keeps
  `at`; every other row `value` in `unit`: gravity as SG (`Brewing.Ranges`),
  °F, bbl or pH. Its History is in `turn_events`.
  """
  use Ecto.Schema

  schema "brew_turn_readings" do
    field :key, :string
    field :value, :decimal
    field :at, :utc_datetime
    field :unit, :string
    field :entered_at, :utc_datetime
    field :client_id, :string
    field :lock_version, :integer, default: 1
    # D72 7098 (L10): the digits typed after the point (nil: as stored).
    field :decimals, :integer

    # D72 Stop 6b gap 12: a gravity's unit as typed ("plato" or "sg"; nil: before it, shown in °P).
    field :typed_unit, :string

    # D73 §4.3: a time entered with On schedule (an edit, Now, or a clear takes it off).
    field :on_schedule, :boolean, default: false

    belongs_to :brew_turn, RockcutApi.Brewing.BrewTurn
    belongs_to :entered_by, RockcutApi.Accounts.User
    belongs_to :device, RockcutApi.Accounts.User

    timestamps(type: :utc_datetime)
  end
end
