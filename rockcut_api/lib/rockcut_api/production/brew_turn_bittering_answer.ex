defmodule RockcutApi.Production.BrewTurnBitteringAnswer do
  @moduledoc """
  D72 7094 (spec decisions 25–26): a turn's answer to the bittering
  default's question for one bittering line: `yes` (the draft it made) or
  `no`. One per turn and recipe line (`Production.BitteringAnswers`).
  """
  use Ecto.Schema

  schema "brew_turn_bittering_answers" do
    field :answer, :string
    field :at, :utc_datetime

    belongs_to :brew_turn, RockcutApi.Brewing.BrewTurn
    belongs_to :recipe_line, RockcutApi.Recipes.Line
    belongs_to :batch_recipe_line, RockcutApi.Production.BatchRecipeLine
    belongs_to :recipe_version, RockcutApi.Recipes.Version
    belongs_to :by, RockcutApi.Accounts.User
    belongs_to :device, RockcutApi.Accounts.User

    timestamps(type: :utc_datetime)
  end
end
