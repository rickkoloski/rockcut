defmodule RockcutApi.Repo.Migrations.D72BrewTurnPitchLinkedBy do
  @moduledoc """
  D72 Stop 4 (decision 36, task 7113): Link a source keeps who pitched and
  records who linked it, when someone else does.

    * `brew_turn_pitches.linked_by_id`: the person who linked the source (on
      the brewhouse device, the staff code's person); nil when the pitcher
      linked it, or it was never a Yeast source needed pitch;
    * `brew_turn_pitches.linked_by_device_id`: the device it was linked on;
    * `brew_turn_pitches.linked_at`: when.

  Nullable, `ON DELETE SET NULL` (as `pitched_by_id`). `down` drops them.
  """
  use Ecto.Migration

  def change do
    alter table(:brew_turn_pitches) do
      add :linked_by_id, references(:users, on_delete: :nilify_all)
      add :linked_by_device_id, references(:users, on_delete: :nilify_all)
      add :linked_at, :utc_datetime
    end
  end
end
