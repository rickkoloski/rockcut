defmodule RockcutApi.Fermentation.Reading do
  @moduledoc """
  D69 §6 (decisions 17, 18, L10, L11): one reading in the tank after brew
  day, on a batch (a split part has its own, L13): `at`, the gravity in °P
  (`gravity_plato`) with the unit and digits typed (`typed_unit`,
  `typed_text`; D72 gap 12), `temp_f`, `ph`, `note`, the Gravity check or
  FG check step it was taken for (`production_step_id`), who, on which
  device, `client_id` and `lock_version`. Written only by
  `Fermentation.Readings`.
  """
  use Ecto.Schema

  schema "fermentation_readings" do
    field :at, :utc_datetime
    field :gravity_plato, :decimal
    field :typed_unit, :string
    field :typed_text, :string
    field :temp_f, :decimal
    field :ph, :decimal
    field :note, :string
    field :client_id, :string
    field :lock_version, :integer, default: 1

    belongs_to :batch, RockcutApi.Brewing.Batch
    belongs_to :production_step, RockcutApi.Production.Step
    belongs_to :by, RockcutApi.Accounts.User
    belongs_to :device, RockcutApi.Accounts.User

    timestamps(type: :utc_datetime)
  end
end
