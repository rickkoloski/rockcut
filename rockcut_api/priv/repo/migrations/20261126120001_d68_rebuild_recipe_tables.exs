defmodule RockcutApi.Repo.Migrations.D68RebuildRecipeTables do
  @moduledoc """
  D68 plan "Data", migration 1 (spec §4.1–4.4, §11). The recipe tables are
  rebuilt; nothing is migrated (prod has none of these rows, 2026-11-24):

    * refused, with a sentence naming the table, while `recipe_ingredients`,
      `mash_steps`, `recipe_process_steps`, `water_profiles`, `recipes` or
      `brew_turns` (every one has a recipe) has a row;
    * the old tables go; `brew_turns` is made again with a nullable
      `recipe_version_id` in place of `recipe_id` (D66 fills it);
    * `recipes`, `recipe_versions`, `recipe_lines`, `recipe_steps` and
      `recipe_salts` are created with the database's own checks: section and
      use values, bittering only on a `hop_brew_day` Boil line and at most
      one per version, a published version numbered and unnamed and a draft
      named and unnumbered, unique (recipe, major, minor), draft names and
      recipe names unique ignoring case.

  `down` puts the D1 tables back, empty, under the same rule.
  """
  use Ecto.Migration

  @old ~w(recipe_ingredients mash_steps recipe_process_steps water_profiles recipes brew_turns)
  @new ~w(brew_turns recipe_salts recipe_steps recipe_lines recipe_versions recipes)

  @sections ~w(grist sugar hop_brew_day hop_dry process_aid spice yeast)
  @step_types ~w(infusion_rest mash_step vorlauf lauter boil whirlpool hop_stand)

  # Which `use` each section takes; a section not listed takes none.
  @uses [
    {"grist", ~w(mash)},
    {"sugar", ~w(kettle flame_out whirlpool fermenter)},
    {"hop_brew_day", ~w(boil whirlpool hop_stand)},
    {"process_aid", ~w(mash kettle whirlpool fermenter)},
    {"spice", ~w(mash kettle flame_out whirlpool fermenter)},
    {"yeast", ~w(pitch)}
  ]

  def up do
    execute(fn -> refuse_rows(@old, "rebuild the recipe tables") end)

    drop table(:brew_turns)
    drop table(:recipe_ingredients)
    drop table(:mash_steps)
    drop table(:recipe_process_steps)
    drop table(:water_profiles)
    drop table(:recipes)

    create table(:recipes) do
      add :brand_id, references(:brands, on_delete: :restrict), null: false
      add :name, :string, null: false

      add :status, :string,
        null: false,
        default: "in_use",
        check: %{name: "recipes_status", expr: "status IN ('in_use', 'retired')"}

      add :position, :integer, null: false, default: 0
      timestamps(type: :utc_datetime)
    end

    execute ~s|CREATE UNIQUE INDEX "recipes_brand_id_lower_name_index" ON "recipes" ("brand_id", lower("name"))|

    create table(:recipe_versions) do
      add :recipe_id, references(:recipes, on_delete: :delete_all), null: false
      add :major, :integer
      add :minor, :integer

      add :status, :string,
        null: false,
        default: "draft",
        check: %{
          name: "recipe_versions_status",
          expr:
            "(status = 'draft' AND major IS NULL AND minor IS NULL AND name IS NOT NULL) OR " <>
              "(status = 'published' AND major >= 0 AND minor >= 0 AND name IS NULL)"
        }

      add :name, :string
      add :based_on_version_id, references(:recipe_versions, on_delete: :nilify_all)
      add :published_at, :utc_datetime
      add :published_by_id, references(:users, on_delete: :nilify_all)
      add :lock_version, :integer, null: false, default: 1
      add :target_yield_bbl, :decimal, null: false
      add :fermenter_loss_bbl, :decimal, null: false
      add :water_to_fermenter_bbl, :decimal, null: false, default: 0
      add :kettle_loss_bbl, :decimal, null: false
      add :mash_efficiency_pct, :decimal, null: false
      add :boil_min, :integer, null: false
      add :ferm_temp_f, :decimal
      add :knockout_temp_f, :decimal
      add :whirlpool_min, :integer
      add :hop_stand_min, :integer
      add :notes, :text
      timestamps(type: :utc_datetime)
    end

    create unique_index(:recipe_versions, [:recipe_id, :major, :minor])
    create index(:recipe_versions, [:based_on_version_id])

    # Published versions have no name, so this binds drafts only.
    execute ~s|CREATE UNIQUE INDEX "recipe_versions_recipe_id_lower_name_index" ON "recipe_versions" ("recipe_id", lower("name"))|

    create table(:recipe_lines) do
      add :version_id, references(:recipe_versions, on_delete: :delete_all), null: false

      add :section, :string,
        null: false,
        check: %{name: "recipe_lines_section_use", expr: section_use_check()}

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

      add :bittering, :boolean,
        null: false,
        default: false,
        check: %{
          name: "recipe_lines_bittering_boil",
          expr: "bittering = 0 OR (section = 'hop_brew_day' AND use = 'boil')"
        }

      add :auto, :boolean, null: false, default: false
      add :pitch_rate, :decimal
      add :preferred_lot_id, references(:ingredient_lots, on_delete: :restrict)
      timestamps(type: :utc_datetime)
    end

    create index(:recipe_lines, [:version_id, :section, :position])
    create index(:recipe_lines, [:product_id])
    create index(:recipe_lines, [:ingredient_id])
    create index(:recipe_lines, [:preferred_lot_id])

    create unique_index(:recipe_lines, [:version_id],
             where: "bittering = 1",
             name: :recipe_lines_one_bittering_index
           )

    create table(:recipe_steps) do
      add :version_id, references(:recipe_versions, on_delete: :delete_all), null: false
      add :position, :integer, null: false, default: 0

      add :type, :string,
        null: false,
        check: %{name: "recipe_steps_type", expr: "type IN (#{quoted(@step_types)})"}

      add :temp_f, :decimal
      add :minutes, :decimal
      add :note, :text
      timestamps(type: :utc_datetime)
    end

    create index(:recipe_steps, [:version_id, :position])

    create table(:recipe_salts) do
      add :version_id, references(:recipe_versions, on_delete: :delete_all), null: false
      add :ingredient_id, references(:ingredients, on_delete: :restrict), null: false
      add :mash_oz, :decimal, null: false, default: 0
      add :lauter_oz, :decimal, null: false, default: 0
      add :kettle_oz, :decimal, null: false, default: 0
      timestamps(type: :utc_datetime)
    end

    create unique_index(:recipe_salts, [:version_id, :ingredient_id])
    create index(:recipe_salts, [:ingredient_id])

    create table(:brew_turns) do
      add :batch_id, references(:batches, on_delete: :delete_all), null: false
      add :recipe_version_id, references(:recipe_versions, on_delete: :restrict)
      add :turn_number, :integer, null: false
      add :brew_date, :date
      add :actual_og, :decimal
      add :actual_volume, :decimal
      add :actual_efficiency, :decimal
      add :notes, :text
      timestamps(type: :utc_datetime)
    end

    create index(:brew_turns, [:batch_id])
    create index(:brew_turns, [:recipe_version_id])
    create unique_index(:brew_turns, [:batch_id, :turn_number])
  end

  def down do
    execute(fn -> refuse_rows(@new, "put the old recipe tables back") end)

    for table <- @new, do: drop(table(String.to_atom(table)))

    # The D1 tables (20260212000006–13), as they were.
    create table(:recipes) do
      add :brand_id, references(:brands, on_delete: :restrict), null: false
      add :version_major, :integer, null: false, default: 1
      add :version_minor, :integer, null: false, default: 0
      add :batch_size, :decimal, null: false
      add :batch_size_unit, :string, null: false, default: "gallons"
      add :boil_time, :integer, null: false, default: 60
      add :efficiency_target, :decimal
      add :status, :string, null: false, default: "draft"
      add :notes, :text
      timestamps(type: :utc_datetime)
    end

    create index(:recipes, [:brand_id])
    create unique_index(:recipes, [:brand_id, :version_major, :version_minor])

    create table(:recipe_ingredients) do
      add :recipe_id, references(:recipes, on_delete: :delete_all), null: false
      add :lot_id, references(:ingredient_lots, on_delete: :restrict), null: false
      add :amount, :decimal, null: false
      add :unit, :string, null: false
      add :use, :string
      add :time_minutes, :integer
      add :sort_order, :integer, null: false, default: 0
      add :notes, :text
      timestamps(type: :utc_datetime)
    end

    create index(:recipe_ingredients, [:recipe_id])
    create index(:recipe_ingredients, [:lot_id])

    create table(:mash_steps) do
      add :recipe_id, references(:recipes, on_delete: :delete_all), null: false
      add :step_number, :integer, null: false
      add :name, :string, null: false
      add :temperature, :decimal, null: false
      add :duration, :integer, null: false
      add :type, :string, null: false, default: "infusion"
      add :notes, :text
      timestamps(type: :utc_datetime)
    end

    create index(:mash_steps, [:recipe_id])
    create unique_index(:mash_steps, [:recipe_id, :step_number])

    create table(:water_profiles) do
      add :recipe_id, references(:recipes, on_delete: :delete_all), null: false
      add :calcium, :decimal
      add :magnesium, :decimal
      add :sodium, :decimal
      add :sulfate, :decimal
      add :chloride, :decimal
      add :bicarbonate, :decimal
      add :ph_target, :decimal
      add :notes, :text
      timestamps(type: :utc_datetime)
    end

    create unique_index(:water_profiles, [:recipe_id])

    create table(:recipe_process_steps) do
      add :recipe_id, references(:recipes, on_delete: :delete_all), null: false
      add :step_number, :integer, null: false
      add :name, :string, null: false
      add :day, :integer
      add :temperature, :decimal
      add :duration, :integer
      add :duration_unit, :string, null: false, default: "minutes"
      add :notes, :text
      timestamps(type: :utc_datetime)
    end

    create index(:recipe_process_steps, [:recipe_id])
    create unique_index(:recipe_process_steps, [:recipe_id, :step_number])

    create table(:brew_turns) do
      add :batch_id, references(:batches, on_delete: :delete_all), null: false
      add :recipe_id, references(:recipes, on_delete: :restrict), null: false
      add :turn_number, :integer, null: false
      add :brew_date, :date
      add :actual_og, :decimal
      add :actual_volume, :decimal
      add :actual_efficiency, :decimal
      add :notes, :text
      timestamps(type: :utc_datetime)
    end

    create index(:brew_turns, [:batch_id])
    create index(:brew_turns, [:recipe_id])
    create unique_index(:brew_turns, [:batch_id, :turn_number])
  end

  # "Can't rebuild the recipe tables: recipes has 2 rows. …" naming the first
  # table with any.
  defp refuse_rows(tables, what) do
    Enum.each(tables, fn table ->
      %{rows: [[n]]} = repo().query!(~s|SELECT count(*) FROM "#{table}"|)

      if n > 0 do
        raise "Can't #{what}: #{table} has #{n} #{if n == 1, do: "row", else: "rows"}. " <>
                "D68 expects it empty (spec §11); restore the snapshot or empty it first."
      end
    end)
  end

  defp section_use_check do
    by_section =
      Enum.map_join(@uses, " ", fn {section, uses} ->
        "WHEN '#{section}' THEN use IS NULL OR use IN (#{quoted(uses)})"
      end)

    "section IN (#{quoted(@sections)}) AND (CASE section #{by_section} ELSE use IS NULL END)"
  end

  defp quoted(values), do: Enum.map_join(values, ", ", &"'#{&1}'")
end
