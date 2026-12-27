defmodule RockcutApi.Repo.Migrations.D69FermentationReadings do
  @moduledoc """
  D69 Stop 3 (spec §6, decisions 8–18, 41, L10–L12): a batch's readings in
  the tank after brew day, and the brewer's FG.

  `fermentation_readings`: one row per reading on the batch (a split part
  has its own, L13). `at` (when it was taken, L10), the gravity in °P
  (`gravity_plato`, nil when only a temperature was taken) with the unit and
  digits as typed (`typed_unit` "plato" / "sg", `typed_text`; D72 gap 12),
  `temp_f`, `ph`, `note`, the Gravity check or FG check step it was taken
  for (`production_step_id`; the step's own Pass / Fail stays on the step),
  who (`by_id`), on which device (`device_id`), the screen's `client_id`
  (a repeat answers the first) and `lock_version`. A reading needs a
  gravity or a temperature (L11): a CHECK.

  `batches.fg_*`: the FG the brewer set (Set FG…, decision 8) in °P, the
  ABV it saved (L12), the reading it came from (nil: typed), as typed
  (`fg_typed_unit`, `fg_typed_text`), when, who, on which device, and a
  note. Every set or change is a `batch_events` row (the history).

  Old `batch_log_entries` gravity rows are left as they are (not readings).
  Reversible: `down` drops the columns, then the table.
  """
  use Ecto.Migration

  def change do
    create table(:fermentation_readings) do
      add :batch_id, references(:batches, on_delete: :delete_all), null: false
      add :at, :utc_datetime, null: false
      add :gravity_plato, :decimal
      add :typed_unit, :string
      add :typed_text, :string

      add :temp_f, :decimal,
        check: %{
          name: "fermentation_readings_gravity_or_temp",
          expr: "gravity_plato IS NOT NULL OR temp_f IS NOT NULL"
        }

      add :ph, :decimal
      add :note, :text
      add :production_step_id, references(:production_steps, on_delete: :nilify_all)
      add :by_id, references(:users, on_delete: :nilify_all)
      add :device_id, references(:users, on_delete: :nilify_all)
      add :client_id, :string
      add :lock_version, :integer, null: false, default: 1
      timestamps(type: :utc_datetime)
    end

    create index(:fermentation_readings, [:batch_id, :at])
    create index(:fermentation_readings, [:production_step_id])
    create index(:fermentation_readings, [:by_id])
    create index(:fermentation_readings, [:device_id])

    create unique_index(:fermentation_readings, [:batch_id, :client_id],
             where: "client_id IS NOT NULL",
             name: :fermentation_readings_client_id_index
           )

    alter table(:batches) do
      add :fg_plato, :decimal
      add :fg_abv, :decimal
      add :fg_reading_id, references(:fermentation_readings, on_delete: :nilify_all)
      add :fg_typed_unit, :string
      add :fg_typed_text, :string
      add :fg_set_at, :utc_datetime
      add :fg_set_by_id, references(:users, on_delete: :nilify_all)
      add :fg_device_id, references(:users, on_delete: :nilify_all)
      add :fg_note, :text
    end

    create index(:batches, [:fg_reading_id])
    create index(:batches, [:fg_set_by_id])
    create index(:batches, [:fg_device_id])
  end
end
