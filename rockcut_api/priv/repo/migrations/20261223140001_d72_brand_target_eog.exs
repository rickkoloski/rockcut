defmodule RockcutApi.Repo.Migrations.D72BrandTargetEog do
  @moduledoc """
  D72 Stop 6e §3 (Matt, 2026-12-23): a brand's Effective OG target in °P
  (`brands.target_eog`), beside its ABV, IBU and SRM targets. Nullable: a
  brand without one shows "no brand target". The range (0–40 °P) is the
  changeset's (`Brewing.Ranges`), not the table's.

  Reversible: `down` drops the column.
  """
  use Ecto.Migration

  def up do
    alter table(:brands) do
      add :target_eog, :decimal
    end
  end

  def down do
    alter table(:brands) do
      remove :target_eog
    end
  end
end
