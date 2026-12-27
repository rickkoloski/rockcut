defmodule RockcutApi.Repo.Migrations.D66BrewTurnChecks do
  @moduledoc """
  D66 Stop 2 (spec §5.3, decisions 6–9, 11, 15): a line checked off on a
  turn, and the movements it wrote.

  `brew_turn_checks`: the turn, the line it checks (a copy line,
  `batch_recipe_line_id`, or one part of a copy salt, `batch_recipe_salt_id`
  + `salt_part` mash / lauter / kettle; exactly one of the two), the amount
  recorded and its unit (the product's), `source_needed` (what couldn't be
  drawn, decision 9), `salt_timing` (a kettle salt's kettle fill or flame
  out, decision 12), who checked it and on which device, when, the screen's
  `client_id` (a repeat for the same turn returns the first check), and
  `lock_version` (a correction or un-check of a changed check is refused).
  Turn 1's start makes the batch's copy (L5), so every line checked is a copy
  line; the version-line form of the plan isn't needed.

  `inventory_movements` gains `brew_turn_check_id` (the check that wrote it;
  `SET NULL` keeps the stock history if a check row ever goes another way)
  and `entered_on_device_id` (the device it was entered on, beside the
  person).
  """
  use Ecto.Migration

  def change do
    create table(:brew_turn_checks) do
      add :brew_turn_id, references(:brew_turns, on_delete: :delete_all), null: false
      add :batch_recipe_line_id, references(:batch_recipe_lines, on_delete: :restrict)
      add :batch_recipe_salt_id, references(:batch_recipe_salts, on_delete: :restrict)
      # Exactly one of a line or a salt part (a column CHECK may name other columns in SQLite).
      add :salt_part, :string,
        check: %{
          name: "brew_turn_checks_one_line",
          expr:
            "(batch_recipe_line_id IS NOT NULL AND batch_recipe_salt_id IS NULL AND salt_part IS NULL) OR " <>
              "(batch_recipe_line_id IS NULL AND batch_recipe_salt_id IS NOT NULL AND " <>
              "salt_part IN ('mash', 'lauter', 'kettle'))"
        }

      add :amount, :decimal, null: false
      add :unit, :string, null: false
      add :source_needed, :decimal, null: false, default: 0
      add :salt_timing, :string
      add :checked_by_id, references(:users, on_delete: :nilify_all)
      add :device_id, references(:users, on_delete: :nilify_all)
      add :checked_at, :utc_datetime, null: false
      add :client_id, :string
      add :lock_version, :integer, null: false, default: 1
      timestamps(type: :utc_datetime)
    end

    create unique_index(:brew_turn_checks, [:brew_turn_id, :batch_recipe_line_id],
             where: "batch_recipe_line_id IS NOT NULL",
             name: :brew_turn_checks_turn_line
           )

    create unique_index(:brew_turn_checks, [:brew_turn_id, :batch_recipe_salt_id, :salt_part],
             where: "batch_recipe_salt_id IS NOT NULL",
             name: :brew_turn_checks_turn_salt
           )

    create unique_index(:brew_turn_checks, [:brew_turn_id, :client_id],
             where: "client_id IS NOT NULL",
             name: :brew_turn_checks_turn_client
           )

    create index(:brew_turn_checks, [:batch_recipe_line_id])
    create index(:brew_turn_checks, [:batch_recipe_salt_id])
    create index(:brew_turn_checks, [:checked_by_id])
    create index(:brew_turn_checks, [:device_id])

    alter table(:inventory_movements) do
      add :brew_turn_check_id, references(:brew_turn_checks, on_delete: :nilify_all)
      add :entered_on_device_id, references(:users, on_delete: :nilify_all)
    end

    create index(:inventory_movements, [:brew_turn_check_id])
    create index(:inventory_movements, [:entered_on_device_id])
  end
end
