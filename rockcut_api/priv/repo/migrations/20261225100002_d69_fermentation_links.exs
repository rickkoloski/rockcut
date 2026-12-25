defmodule RockcutApi.Repo.Migrations.D69FermentationLinks do
  @moduledoc """
  D69 Stop 1 (spec §5.1, decision 3, L4–L6): a batch's dry hop and
  fermenter lines tied to its addition step. One row per batch, recipe day
  (`recipe_day`, the line's `day`) and `kind` (`dry_hop` for the `hop_dry`
  section, `other` for `use: "fermenter"` lines): it covers every turn,
  version set and turn value at once, so a planned batch needs no copy. The
  line's effective day is its step's due day; moving the step moves it
  (the link follows the step). Deleting the step deletes its links, and the
  lines fall back to their recipe day. Written only by
  `Fermentation.Links`.
  """
  use Ecto.Migration

  def change do
    create table(:fermentation_links) do
      add :batch_id, references(:batches, on_delete: :delete_all), null: false
      add :recipe_day, :integer, null: false
      add :kind, :string, null: false

      add :production_step_id, references(:production_steps, on_delete: :delete_all), null: false

      timestamps(type: :utc_datetime)
    end

    create unique_index(:fermentation_links, [:batch_id, :recipe_day, :kind])
    create index(:fermentation_links, [:production_step_id])
  end
end
