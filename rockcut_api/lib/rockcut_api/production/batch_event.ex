defmodule RockcutApi.Production.BatchEvent do
  @moduledoc """
  D69 (plan "Log, History, notes"): one line of a batch's fermentation
  History, as `TurnEvent` is a turn's: `kind` (Stop 1: `ferm_checked`,
  `ferm_corrected`, `ferm_unchecked`), `payload` (the line, amounts, lots,
  old and new values), who, on which device, when. `TurnSentences` says it.
  """
  use Ecto.Schema

  schema "batch_events" do
    field :kind, :string
    field :payload, :map, default: %{}
    field :at, :utc_datetime

    belongs_to :batch, RockcutApi.Brewing.Batch
    belongs_to :by, RockcutApi.Accounts.User
    belongs_to :device, RockcutApi.Accounts.User

    timestamps(type: :utc_datetime, updated_at: false)
  end
end
