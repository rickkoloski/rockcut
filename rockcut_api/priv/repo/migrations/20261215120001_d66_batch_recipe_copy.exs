defmodule RockcutApi.Repo.Migrations.D66BatchRecipeCopy do
  @moduledoc """
  D66 Stop 1 (spec §4.1, §4.1a; plan "One copy model"): a batch's **own
  copy** of a recipe version, made at the batch's first line change (L5).

  - `batch_recipe_lines`: one row per line of the copy. A **copy set** is
    the rows of one batch for one version (`recipe_version_id`); a batch has
    the set for its own version and one for each other version a turn
    picks. `source_line_id` is the version's line it came from (planned),
    nil for a line added on the batch; a split's second line keeps the
    source. The line's own fields as `recipe_lines` has them, plus
    `skipped` (kept, counts 0) and `added_on_brew_day` (Stop 2).
  - `batch_recipe_salts`, `batch_recipe_steps`: the version's salts and
    steps in the same set.
  - `batch_turn_overrides`: one turn's own values for one batch line (a
    column per field; nil = the batch line's value). `batch_id` too, so the
    schedule's Undo tracks the rows by batch.

  Deletes: the batch → its copy goes (`CASCADE`); the version can't go while
  a copy set names it (`RESTRICT`, `Recipes.used_by/1` says so first); a
  source line or step that goes leaves the copy (`SET NULL`); a product,
  ingredient or lot a copy line names can't go (`RESTRICT`), except a
  preferred lot (`SET NULL`, a preference only).

  Reversible: `down` drops the four tables.
  """
  use Ecto.Migration

  def change do
    create table(:batch_recipe_lines) do
      add :batch_id, references(:batches, on_delete: :delete_all), null: false
      add :recipe_version_id, references(:recipe_versions, on_delete: :restrict), null: false
      add :source_line_id, references(:recipe_lines, on_delete: :nilify_all)
      add :section, :string, null: false
      add :position, :integer, null: false, default: 0
      add :product_id, references(:ingredient_products, on_delete: :restrict)
      add :ingredient_id, references(:ingredients, on_delete: :restrict)
      add :form, :string
      add :amount, :decimal
      add :unit, :string
      add :amount_text, :string
      add :use, :string
      add :minutes, :decimal
      add :day, :integer
      add :note, :text
      add :bittering, :boolean, null: false, default: false
      add :auto, :boolean, null: false, default: false
      add :pitch_rate, :decimal
      add :preferred_lot_id, references(:ingredient_lots, on_delete: :nilify_all)
      add :skipped, :boolean, null: false, default: false
      add :added_on_brew_day, :boolean, null: false, default: false
      timestamps(type: :utc_datetime)
    end

    create index(:batch_recipe_lines, [:batch_id, :recipe_version_id])
    create index(:batch_recipe_lines, [:recipe_version_id])
    create index(:batch_recipe_lines, [:source_line_id])
    create index(:batch_recipe_lines, [:product_id])
    create index(:batch_recipe_lines, [:ingredient_id])
    create index(:batch_recipe_lines, [:preferred_lot_id])

    create table(:batch_recipe_salts) do
      add :batch_id, references(:batches, on_delete: :delete_all), null: false
      add :recipe_version_id, references(:recipe_versions, on_delete: :restrict), null: false
      add :ingredient_id, references(:ingredients, on_delete: :restrict), null: false
      add :mash_oz, :decimal, null: false, default: 0
      add :lauter_oz, :decimal, null: false, default: 0
      add :kettle_oz, :decimal, null: false, default: 0
      timestamps(type: :utc_datetime)
    end

    create unique_index(:batch_recipe_salts, [:batch_id, :recipe_version_id, :ingredient_id])
    create index(:batch_recipe_salts, [:recipe_version_id])
    create index(:batch_recipe_salts, [:ingredient_id])

    create table(:batch_recipe_steps) do
      add :batch_id, references(:batches, on_delete: :delete_all), null: false
      add :recipe_version_id, references(:recipe_versions, on_delete: :restrict), null: false
      add :source_step_id, references(:recipe_steps, on_delete: :nilify_all)
      add :position, :integer, null: false, default: 0
      add :type, :string, null: false
      add :temp_f, :decimal
      add :minutes, :decimal
      add :note, :text
      timestamps(type: :utc_datetime)
    end

    create index(:batch_recipe_steps, [:batch_id, :recipe_version_id])
    create index(:batch_recipe_steps, [:recipe_version_id])
    create index(:batch_recipe_steps, [:source_step_id])

    create table(:batch_turn_overrides) do
      add :batch_id, references(:batches, on_delete: :delete_all), null: false

      add :batch_recipe_line_id, references(:batch_recipe_lines, on_delete: :delete_all),
        null: false

      add :turn_number, :integer,
        null: false,
        check: %{name: "batch_turn_overrides_turn_positive", expr: "turn_number > 0"}

      add :amount, :decimal
      add :unit, :string
      add :amount_text, :string
      add :product_id, references(:ingredient_products, on_delete: :restrict)
      add :ingredient_id, references(:ingredients, on_delete: :restrict)
      add :form, :string
      add :use, :string
      add :minutes, :decimal
      add :preferred_lot_id, references(:ingredient_lots, on_delete: :nilify_all)
      add :skipped, :boolean
      timestamps(type: :utc_datetime)
    end

    create unique_index(:batch_turn_overrides, [:batch_recipe_line_id, :turn_number])
    create index(:batch_turn_overrides, [:batch_id])
    create index(:batch_turn_overrides, [:product_id])
    create index(:batch_turn_overrides, [:ingredient_id])
    create index(:batch_turn_overrides, [:preferred_lot_id])
  end
end
