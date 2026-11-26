defmodule RockcutApi.Repo.Migrations.D68BrewerySettings do
  @moduledoc """
  D68 plan "Data", migration 3 (spec §4.6, §2.26, §14 A3): the brewery's
  settings gain

    * one `ibu_equation` (hold and print are one default), set to
      `modified_tinseth`: D63's `ibu_equation_hold` and `ibu_equation_print`
      are dropped, nothing copied (Stop 1 brief);
    * mash defaults: rest 45, vorlauf 15, lauter 90 minutes;
    * yeast slurry cell count 1.0 (billion cells/mL) and slurry density 8.8
      (lb/gal).

  `down` puts D63's two equations back at `rc_2026` and drops the rest.
  """
  use Ecto.Migration

  @added [
    {:mash_rest_min, "45"},
    {:vorlauf_min, "15"},
    {:lauter_min, "90"},
    {:slurry_billion_cells_per_ml, "1.0"},
    {:slurry_density_lb_per_gal, "8.8"}
  ]

  def up do
    alter table(:brewery_settings) do
      add :ibu_equation, :string, null: false, default: "modified_tinseth"
      for {field, start} <- @added, do: add(field, :decimal, null: false, default: start)
    end

    execute "UPDATE brewery_settings SET ibu_equation = 'modified_tinseth'"

    alter table(:brewery_settings) do
      remove :ibu_equation_hold
      remove :ibu_equation_print
    end
  end

  def down do
    alter table(:brewery_settings) do
      add :ibu_equation_hold, :string, null: false, default: "rc_2026"
      add :ibu_equation_print, :string, null: false, default: "rc_2026"
    end

    alter table(:brewery_settings) do
      remove :ibu_equation
      for {field, _} <- @added, do: remove(field)
    end
  end
end
