defmodule RockcutApi.Repo.Migrations.D73BatchAbv do
  @moduledoc """
  D73 (spec §5, §8): a batch's recorded ABV (`recorded_abv*`: the number, a
  note, when, who, and on which device) and its listed ABV (`listed_abv*`:
  the number, where it came from (`packaged` / `brewer`), the actual ABV it
  was saved against, a note, when, who, and on which device). Nil on every
  batch there is: nothing is filled in. `down` drops the columns.
  """
  use Ecto.Migration

  def change do
    alter table(:batches) do
      add :recorded_abv, :decimal
      add :recorded_abv_note, :text
      add :recorded_abv_at, :utc_datetime
      add :recorded_abv_by_id, references(:users, on_delete: :nilify_all)
      add :recorded_abv_device_id, references(:users, on_delete: :nilify_all)
      add :listed_abv, :decimal
      add :listed_abv_source, :string
      add :listed_abv_actual, :decimal
      add :listed_abv_note, :text
      add :listed_abv_at, :utc_datetime
      add :listed_abv_by_id, references(:users, on_delete: :nilify_all)
      add :listed_abv_device_id, references(:users, on_delete: :nilify_all)
    end

    create index(:batches, [:recorded_abv_by_id])
    create index(:batches, [:recorded_abv_device_id])
    create index(:batches, [:listed_abv_by_id])
    create index(:batches, [:listed_abv_device_id])
  end
end
