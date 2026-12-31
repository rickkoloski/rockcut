defmodule RockcutApi.Repo.Migrations.D73ListedAbvTolerance do
  @moduledoc """
  D73 (spec §5.4): how far a listed ABV can be from the actual one before it
  is flagged, in % ABV. 0.3 on the row there is; `down` drops the column.
  """
  use Ecto.Migration

  def change do
    alter table(:brewery_settings) do
      add :listed_abv_tolerance, :decimal, null: false, default: "0.3"
    end
  end
end
