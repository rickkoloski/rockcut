defmodule RockcutApi.Brewing.BatchLogEntry do
  @moduledoc """
  One entry of a batch's log (spec decision 26): kept as the batch's log
  timeline, with the turns' brew-day events merged in by
  `Production.BatchLog`. D66 Stop 5 writes notes (Add note, who and on which
  device); D69 adds fermentation readings. `timestamp` is stored in UTC and
  entered and shown as Denver wall-clock time (4986).
  """
  use Ecto.Schema
  import Ecto.Changeset
  import RockcutApi.Brewing.Ranges

  schema "batch_log_entries" do
    field :timestamp, :utc_datetime
    field :event_type, :string
    field :gravity, :decimal
    field :temperature, :decimal
    field :ph, :decimal
    field :notes, :string
    # D69 QA fix 1 (GAP 10): a repeated + Add note answers the first.
    field :client_id, :string

    belongs_to :batch, RockcutApi.Brewing.Batch
    belongs_to :entered_by, RockcutApi.Accounts.User
    belongs_to :device, RockcutApi.Accounts.User

    timestamps(type: :utc_datetime)
  end

  @valid_event_types ~w(gravity_reading temp_reading dry_hop transfer note ph_reading other)

  @doc "The kinds of entry (D69 adds readings)."
  def event_types, do: @valid_event_types

  def changeset(log_entry, attrs) do
    log_entry
    |> cast(attrs, [
      :batch_id,
      :timestamp,
      :event_type,
      :gravity,
      :temperature,
      :ph,
      :notes,
      :client_id
    ])
    |> validate_required([:batch_id, :timestamp, :event_type])
    |> validate_inclusion(:event_type, @valid_event_types)
    |> validate_gravity(:gravity)
    |> validate_range(:temperature, 20, 220)
    |> validate_range(:ph, 0, 14)
    |> validate_length(:notes, max: 2000)
    |> foreign_key_constraint(:batch_id)
    |> RockcutApi.Changeset.validate_parents([:batch_id])
  end
end
