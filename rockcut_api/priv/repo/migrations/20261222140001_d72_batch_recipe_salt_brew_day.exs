defmodule RockcutApi.Repo.Migrations.D72BatchRecipeSaltBrewDay do
  @moduledoc """
  D72 Stop 3 (lead decision 4, L3): a water salt added on brew day.

    * `batch_recipe_salts.brew_turn_number`: nil for the version's salts
      (every turn); a turn's number for a salt added on that turn (it shows
      on that turn only, as a line added on brew day does).
    * `batch_recipe_salts.kettle_timing`: a kettle salt's planned timing
      (`kettle_fill` or `flame_out`, the check's `salt_timing` values); nil
      for the version's salts, which the brewer times at the check.
    * The one-row-per-ingredient index now covers the version's salts only,
      so a turn can add a salt the version already has.

  Reversible: `down` drops both columns and restores the full unique index.
  It refuses while a brew-day salt exists (its checks drew stock; restore the
  pre-release snapshot instead).
  """
  use Ecto.Migration

  def up do
    alter table(:batch_recipe_salts) do
      add :brew_turn_number, :integer
      add :kettle_timing, :string
    end

    drop unique_index(:batch_recipe_salts, [:batch_id, :recipe_version_id, :ingredient_id])

    create unique_index(:batch_recipe_salts, [:batch_id, :recipe_version_id, :ingredient_id],
             where: "brew_turn_number IS NULL",
             name: :batch_recipe_salts_version_salt_index
           )
  end

  def down do
    %{rows: [[count]]} =
      repo().query!("SELECT count(*) FROM batch_recipe_salts WHERE brew_turn_number IS NOT NULL")

    if count > 0,
      do: raise("#{count} salt(s) were added on brew day; restore the snapshot to go back.")

    drop index(:batch_recipe_salts, [], name: :batch_recipe_salts_version_salt_index)

    alter table(:batch_recipe_salts) do
      remove :brew_turn_number
      remove :kettle_timing
    end

    create unique_index(:batch_recipe_salts, [:batch_id, :recipe_version_id, :ingredient_id])
  end
end
