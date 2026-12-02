defmodule RockcutApi.Repo.Migrations.D68RecipeVersionUpdatedBy do
  @moduledoc """
  D68 Stop 2 (spec §6.1): who last changed a version ("last changed by" in
  the version picker), set on every draft write. Nullable; a deleted user
  leaves it blank. Additive.
  """
  use Ecto.Migration

  def change do
    alter table(:recipe_versions) do
      add :updated_by_id, references(:users, on_delete: :nilify_all)
    end
  end
end
