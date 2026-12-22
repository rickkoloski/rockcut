defmodule RockcutApi.Repo.Migrations.D66BrewTurnPitches do
  @moduledoc """
  D66 Stop 4 (spec §7.1, decisions 22, 23; L10): a yeast pitch on a turn.

  `brew_turn_pitches`: the turn, the strain (a yeast product; the brink
  record's strains are on its entry), the amount (`lb` for a brink or no
  record, `quantity` in whole bricks or pitchables for a lot), the source
  (`brink`, `lot` or `none`: **Yeast source needed**, decision 23), the
  brink (`yeast_brink_id`) and the D64 entry it wrote (`yeast_entry_id`), or
  the lot (`lot_id`; its `used` movements name the pitch,
  `inventory_movements.brew_turn_pitch_id`, since one lot can draw from two
  locations); `cells_billions` (the cells the pitch gave, for "what is still
  needed", L10: a brink's count on or before the day, a pitchable's pitch
  size); the pitch day (`pitched_on`), who and on which device, a note, the
  screen's `client_id` (a repeat for the same turn answers the first) and
  `lock_version`.

  `yeast_harvests` (decision 24): where yeast added by hand came from:
  `source_kind` (`lab`, `brewery`, `starter`, `batch`; nil for a harvest from
  a Yeast harvest step), `source_batch_id`, `source_name` (another brewery),
  `source_lot_id` (a purchased lot) and `source_note`; `replaced_by_id`, the
  record a backdated one closed for (24b, "replaced by").

  Reversible: `down` drops the table and the columns.
  """
  use Ecto.Migration

  def change do
    create table(:brew_turn_pitches) do
      add :brew_turn_id, references(:brew_turns, on_delete: :delete_all), null: false

      add :source, :string,
        null: false,
        check: %{name: "brew_turn_pitches_source", expr: "source IN ('brink', 'lot', 'none')"}

      add :product_id, references(:ingredient_products, on_delete: :restrict)
      add :lb, :decimal
      add :quantity, :decimal
      add :yeast_brink_id, references(:yeast_brinks, on_delete: :restrict)
      add :yeast_entry_id, references(:yeast_harvest_entries, on_delete: :nilify_all)
      add :lot_id, references(:ingredient_lots, on_delete: :restrict)
      add :cells_billions, :decimal
      add :pitched_on, :date, null: false
      add :pitched_by_id, references(:users, on_delete: :nilify_all)
      add :device_id, references(:users, on_delete: :nilify_all)
      add :note, :string
      add :client_id, :string
      add :lock_version, :integer, null: false, default: 1
      timestamps(type: :utc_datetime)
    end

    create index(:brew_turn_pitches, [:brew_turn_id])
    create index(:brew_turn_pitches, [:product_id])
    create index(:brew_turn_pitches, [:yeast_brink_id])
    create index(:brew_turn_pitches, [:yeast_entry_id])
    create index(:brew_turn_pitches, [:lot_id])
    create index(:brew_turn_pitches, [:pitched_by_id])
    create index(:brew_turn_pitches, [:device_id])
    # The schedule's Yeast source needed flag reads this.
    create index(:brew_turn_pitches, [:source])

    create unique_index(:brew_turn_pitches, [:brew_turn_id, :client_id],
             where: "client_id IS NOT NULL",
             name: :brew_turn_pitches_turn_client
           )

    alter table(:inventory_movements) do
      add :brew_turn_pitch_id, references(:brew_turn_pitches, on_delete: :nilify_all)
    end

    create index(:inventory_movements, [:brew_turn_pitch_id])

    alter table(:yeast_harvests) do
      add :source_kind, :string
      add :source_batch_id, references(:batches, on_delete: :restrict)
      add :source_name, :string
      add :source_lot_id, references(:ingredient_lots, on_delete: :restrict)
      add :source_note, :string
      add :replaced_by_id, references(:yeast_harvests, on_delete: :nilify_all)
    end

    create index(:yeast_harvests, [:source_batch_id])
    create index(:yeast_harvests, [:source_lot_id])
    create index(:yeast_harvests, [:replaced_by_id])
  end
end
