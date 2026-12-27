defmodule RockcutApi.Repo.Migrations.D66NoBrewRecord do
  @moduledoc """
  D66 Stop 2 (decision 14, §6.1, L4): the brew-day step checked off with no
  turn started records the brewer's "No brew record" approval: who and when.
  The batch then shows "No brew record" and its brew-day lines stop counting
  as planned need. Un-checking the step clears it.
  """
  use Ecto.Migration

  def change do
    alter table(:production_steps) do
      add :no_brew_record, :boolean, null: false, default: false
      add :no_brew_record_by_id, references(:users, on_delete: :nilify_all)
      add :no_brew_record_at, :utc_datetime
    end

    create index(:production_steps, [:no_brew_record_by_id])
  end
end
