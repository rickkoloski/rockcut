defmodule RockcutApi.Brewing.BrewTurn do
  @moduledoc """
  D66 (spec decision 26, §4.1a, §6.1): one turn of a batch. A batch with
  turns has a row for each (`Production.BrewTurns.sync!/1` keeps them in
  step with `batches.turns`). `recipe_version_id` nil = the batch's recipe;
  set = the turn's own pick (`Production.BrewTurns.set_recipe/4`), which
  can change until the turn's first check-off. `status` is `not_started`
  until Stop 2 starts turns.

  Stop 5 removed the old Brew Turn dialog, its route and its columns
  (`actual_og`, `actual_volume`, `actual_efficiency`, `knockout_volume_bbl`):
  a turn's OG and knockout volume are readings (`brew_turn_readings`). Every
  field is written by D66's own functions (`Production.BrewTurns`,
  `Production.BrewDay`).
  """
  use Ecto.Schema

  @statuses ~w(not_started in_progress finished)

  schema "brew_turns" do
    field :turn_number, :integer
    field :status, :string, default: "not_started"
    field :brew_date, :date
    field :started_at, :utc_datetime
    field :finished_at, :utc_datetime
    field :lock_version, :integer, default: 1
    field :notes, :string

    belongs_to :batch, RockcutApi.Brewing.Batch
    belongs_to :recipe_version, RockcutApi.Recipes.Version
    belongs_to :started_by, RockcutApi.Accounts.User
    belongs_to :finished_by, RockcutApi.Accounts.User
    belongs_to :holder, RockcutApi.Accounts.User

    timestamps(type: :utc_datetime)
  end

  def statuses, do: @statuses

  @doc "Whether the turn has started (Stop 2 adds check-offs)."
  def started?(%__MODULE__{status: status}), do: status != "not_started"
end
