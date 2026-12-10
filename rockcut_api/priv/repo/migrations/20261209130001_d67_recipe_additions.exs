defmodule RockcutApi.Repo.Migrations.D67RecipeAdditions do
  @moduledoc """
  D67 plan "Data (migrations)" item 1 (spec §9, §13):

    * **First Wort**: `recipe_lines`' own checks take the Use `first_wort`
      in `hop_brew_day`, and a First Wort line may be the bittering hop
      (`recipe_lines_section_use`, `recipe_lines_bittering_boil`). No column
      changes.
    * **Version names kept on publish**: `recipe_versions_status` no longer
      requires a published version to have no name. The unique index
      `recipe_versions_recipe_id_lower_name_index` is already on
      `(recipe_id, lower(name))` over every row; it bound drafts only because
      published names were NULL (SQLite's NULLs are distinct). Kept as it is,
      it now binds drafts and published versions together. Existing data
      can't break it: every published row has a NULL name (the old check).
    * `recipe_notes` (recipe_id, text, user_id, inserted_at): "1.2 deleted
      by …".
    * `brewery_settings.first_wort_factor` (1.10).

  SQLite can't change a CHECK in place, so the two tables are rebuilt as
  D65's `20261121120002`: foreign keys off, the table's own SQL from
  `sqlite_master` with only the check text replaced (each replacement must
  match exactly once), every row copied with its id, its indexes made again,
  and `foreign_key_check` empty before the commit.

  `down` refuses while a line is First Wort or a published version has a
  name (rollback on prod needs the pre-release snapshot).
  """
  use Ecto.Migration

  @disable_ddl_transaction true
  @disable_migration_lock true

  @hop_uses_old "WHEN 'hop_brew_day' THEN use IS NULL OR use IN ('boil', 'whirlpool', 'hop_stand')"
  @hop_uses_new "WHEN 'hop_brew_day' THEN use IS NULL OR use IN ('first_wort', 'boil', 'whirlpool', 'hop_stand')"
  @bittering_old "CHECK (bittering = 0 OR (section = 'hop_brew_day' AND use = 'boil'))"
  @bittering_new "CHECK (bittering = 0 OR (section = 'hop_brew_day' AND use IN ('boil', 'first_wort')))"
  @published_old "(status = 'published' AND major >= 0 AND minor >= 0 AND name IS NULL)"
  @published_new "(status = 'published' AND major >= 0 AND minor >= 0)"

  def up do
    in_transaction_without_fks(fn ->
      rebuild!("recipe_lines", [{@hop_uses_old, @hop_uses_new}, {@bittering_old, @bittering_new}])
      rebuild!("recipe_versions", [{@published_old, @published_new}])
    end)

    alter table(:brewery_settings) do
      add :first_wort_factor, :decimal, null: false, default: "1.1"
    end

    create table(:recipe_notes) do
      add :recipe_id, references(:recipes, on_delete: :delete_all), null: false
      add :user_id, references(:users, on_delete: :nilify_all)
      add :text, :string, null: false
      timestamps(type: :utc_datetime, updated_at: false)
    end

    create index(:recipe_notes, [:recipe_id])
    create index(:recipe_notes, [:user_id])
  end

  def down do
    refuse!(
      "SELECT id FROM recipe_lines WHERE use = 'first_wort' ORDER BY id",
      "Recipe lines %s are First Wort"
    )

    refuse!(
      "SELECT id FROM recipe_versions WHERE status = 'published' AND name IS NOT NULL ORDER BY id",
      "Published versions %s have names"
    )

    drop table(:recipe_notes)

    alter table(:brewery_settings) do
      remove :first_wort_factor
    end

    in_transaction_without_fks(fn ->
      rebuild!("recipe_lines", [{@hop_uses_new, @hop_uses_old}, {@bittering_new, @bittering_old}])
      rebuild!("recipe_versions", [{@published_new, @published_old}])
    end)
  end

  defp refuse!(sql, sentence) do
    case repo().query!(sql) do
      %{rows: []} ->
        :ok

      %{rows: rows} ->
        raise String.replace(sentence, "%s", Enum.map_join(rows, ", ", &hd/1)) <>
                "; D68 can't read them. Change them, or restore the pre-release snapshot."
    end
  end

  # The table made again from its own SQL with `replacements` (each found
  # exactly once), its rows copied with their ids, its indexes made again.
  defp rebuild!(table, replacements) do
    %{rows: [[sql]]} =
      repo().query!("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ?", [table])

    %{rows: index_rows} =
      repo().query!(
        "SELECT sql FROM sqlite_master WHERE type = 'index' AND tbl_name = ? AND sql IS NOT NULL",
        [table]
      )

    sql =
      Enum.reduce(replacements, sql, fn {old, new}, acc ->
        case length(String.split(acc, old)) - 1 do
          1 -> String.replace(acc, old, new)
          n -> raise "#{table}: expected one #{inspect(old)}, found #{n}"
        end
      end)

    new_table = "#{table}_new"
    create = String.replace(sql, ~s|CREATE TABLE "#{table}"|, ~s|CREATE TABLE "#{new_table}"|)
    if create == sql, do: raise("#{table}: unexpected CREATE TABLE text")

    %{rows: columns} = repo().query!(~s|PRAGMA table_info("#{table}")|)
    cols = Enum.map_join(columns, ", ", fn [_cid, name | _] -> ~s|"#{name}"| end)

    repo().query!(create)
    repo().query!(~s|INSERT INTO "#{new_table}" (#{cols}) SELECT #{cols} FROM "#{table}"|)
    repo().query!(~s|DROP TABLE "#{table}"|)
    repo().query!(~s|ALTER TABLE "#{new_table}" RENAME TO "#{table}"|)
    for [index] <- index_rows, do: repo().query!(index)
  end

  defp in_transaction_without_fks(fun) do
    repo().checkout(fn ->
      repo().query!("PRAGMA foreign_keys = OFF")

      try do
        {:ok, _} =
          repo().transaction(fn ->
            fun.()

            case repo().query!("PRAGMA foreign_key_check") do
              %{rows: []} -> :ok
              %{rows: rows} -> raise "foreign_key_check failed: #{inspect(rows)}"
            end
          end)
      after
        repo().query!("PRAGMA foreign_keys = ON")
      end
    end)
  end
end
