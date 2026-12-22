defmodule RockcutApi.Production.TurnEvent do
  @moduledoc """
  D66 §6.3 (L18): one line of a turn's History: `kind` (`started`,
  `checked`, `unchecked`, `corrected`, `changed`, `finished`,
  `handed_over`, `reopened`; Stop 3 adds readings), `payload` (old and new
  values, the line, the lots), who, on which device, when.
  """
  use Ecto.Schema

  schema "turn_events" do
    field :kind, :string
    field :payload, :map, default: %{}
    field :at, :utc_datetime

    belongs_to :brew_turn, RockcutApi.Brewing.BrewTurn
    belongs_to :by, RockcutApi.Accounts.User
    belongs_to :device, RockcutApi.Accounts.User

    timestamps(type: :utc_datetime, updated_at: false)
  end
end
