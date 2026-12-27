defmodule RockcutApi.Repo.Migrations.D72BrewTurnBitteringAnswers do
  @moduledoc """
  D72 Stop 0, task 7094 (spec decisions 25–26): the bittering default's
  question is answered once per turn and bittering line.

  `brew_turn_bittering_answers`: the turn, the recipe's bittering line
  (`recipe_line_id`, the turn's version's line the question is about) and
  the batch's copy of it (`batch_recipe_line_id`, nullable), the answer
  (`yes` / `no`), the draft a Yes made (`recipe_version_id`), who, on which
  device, when. Unique on turn + recipe line: a second Yes (a double tap, two
  people) answers with the first draft.

  Reversible: `down` drops the table.
  """
  use Ecto.Migration

  def change do
    create table(:brew_turn_bittering_answers) do
      add :brew_turn_id, references(:brew_turns, on_delete: :delete_all), null: false
      add :recipe_line_id, references(:recipe_lines, on_delete: :delete_all), null: false
      add :batch_recipe_line_id, references(:batch_recipe_lines, on_delete: :nilify_all)

      add :answer, :string,
        null: false,
        check: %{name: "brew_turn_bittering_answers_answer", expr: "answer IN ('yes', 'no')"}

      add :recipe_version_id, references(:recipe_versions, on_delete: :nilify_all)
      add :by_id, references(:users, on_delete: :nilify_all)
      add :device_id, references(:users, on_delete: :nilify_all)
      add :at, :utc_datetime, null: false
      timestamps(type: :utc_datetime)
    end

    create unique_index(:brew_turn_bittering_answers, [:brew_turn_id, :recipe_line_id])
    create index(:brew_turn_bittering_answers, [:recipe_line_id])
    create index(:brew_turn_bittering_answers, [:batch_recipe_line_id])
    create index(:brew_turn_bittering_answers, [:recipe_version_id])
    create index(:brew_turn_bittering_answers, [:by_id])
    create index(:brew_turn_bittering_answers, [:device_id])
  end
end
