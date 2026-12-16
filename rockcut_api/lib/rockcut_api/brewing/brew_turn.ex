defmodule RockcutApi.Brewing.BrewTurn do
  @moduledoc """
  D66 (spec decision 26, §4.1a, §6.1): one turn of a batch. A batch with
  turns has a row for each (`Production.BrewTurns.sync!/1` keeps them in
  step with `batches.turns`). `recipe_version_id` nil = the batch's recipe;
  set = the turn's own pick (`Production.BrewTurns.set_recipe/4`), which
  can change until the turn's first check-off. `status` is `not_started`
  until Stop 2 starts turns.

  The old Brew Turn dialog's `actual_og`, `actual_volume` and
  `actual_efficiency` stay until Stop 5 removes it; `changeset/2` is that
  dialog's and casts only its fields and `recipe_version_id` (the old
  route's tests set it); status, holder and the rest are written by D66's
  own functions.
  """
  use Ecto.Schema
  import Ecto.Changeset
  import RockcutApi.Brewing.Ranges

  @statuses ~w(not_started in_progress finished)

  schema "brew_turns" do
    field :turn_number, :integer
    field :status, :string, default: "not_started"
    field :brew_date, :date
    field :started_at, :utc_datetime
    field :finished_at, :utc_datetime
    field :knockout_volume_bbl, :decimal
    field :lock_version, :integer, default: 1

    # The old dialog's actuals (Stop 5 removes them).
    field :actual_og, :decimal
    field :actual_volume, :decimal
    field :actual_efficiency, :decimal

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

  def changeset(brew_turn, attrs) do
    brew_turn
    |> cast(attrs, [
      :batch_id,
      :recipe_version_id,
      :turn_number,
      :brew_date,
      :actual_og,
      :actual_volume,
      :actual_efficiency,
      :notes
    ])
    |> validate_required([:batch_id, :turn_number])
    |> validate_number(:turn_number, greater_than: 0)
    |> validate_gravity(:actual_og)
    |> validate_range(:actual_volume, 0, 10_000)
    |> validate_range(:actual_efficiency, 0, 100)
    |> unique_constraint([:batch_id, :turn_number])
    |> foreign_key_constraint(:batch_id)
    |> foreign_key_constraint(:recipe_version_id)
    |> RockcutApi.Changeset.validate_parents([:batch_id, :recipe_version_id])
  end
end
