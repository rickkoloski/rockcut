defmodule RockcutApi.Production.StepType do
  @moduledoc """
  D46 §3.3: a step type. `name` is the fixed part of every step's name; the
  `behavior` tells the schedule what the step does to the beer and the tank.
  Built-in types (any behavior but `plain`) can be renamed, never retired;
  brewer-added types are always `plain`.

  D69 (spec §6.4, §12, L3, L14): `addition` (dry hops and fermenter lines
  attach to it), `gravity_check` (takes a reading; never Pass / Fail),
  `fg_check` (Pass / Fail, reading optional) and `plug_dump` behave as
  `plain` wherever `plain` is tested (`plain_like?/1`). Gravity check's
  `has_result` is always off and FG check's always on: a request that
  tries to change either is refused with a sentence.
  """
  use Ecto.Schema
  import Ecto.Changeset

  @behaviors ~w(plain brew set_temp transfer split cip package yeast_harvest addition gravity_check fg_check plug_dump)
  # D69: these schedule as `plain` does (pre-brew, retests, names, add step).
  @plain_like ~w(plain addition gravity_check fg_check plug_dump)
  # D69 L14 (decision 41): `has_result` fixed by the behavior.
  @locked_result %{"gravity_check" => false, "fg_check" => true}
  @max_name 30

  schema "production_step_types" do
    field :name, :string
    field :full_name, :string
    field :behavior, :string, default: "plain"
    field :on_task_list, :boolean, default: true
    # D56 §3.2: its steps record Pass / Fail at check-off (any type, built-in too).
    field :has_result, :boolean, default: false
    field :built_in, :boolean, default: false
    field :position, :integer, default: 0
    field :retired_at, :utc_datetime

    belongs_to :starts_phase, RockcutApi.Production.Phase

    timestamps(type: :utc_datetime)
  end

  def behaviors, do: @behaviors

  @doc "D69: whether `behavior` schedules as `plain` (`plain` and the four D69 behaviors)."
  def plain_like?(behavior), do: behavior in @plain_like

  @doc "D69 L14: the `has_result` a behavior fixes (`nil`: the brewer's choice)."
  def locked_result(behavior), do: Map.get(@locked_result, behavior)

  @doc "What a brewer edits. `behavior` and `built_in` are never cast."
  def changeset(type, attrs) do
    type
    |> cast(attrs, [:name, :full_name, :starts_phase_id, :on_task_list, :has_result])
    |> update_change(:name, &RockcutApi.Production.normalize_name/1)
    |> update_change(:full_name, &blank_to_nil/1)
    |> validate_required([:name], message: "Give the step type a name.")
    |> validate_length(:name, max: @max_name)
    |> validate_length(:full_name, max: 60)
    |> foreign_key_constraint(:starts_phase_id)
    |> unique_constraint(:name,
      name: :production_step_types_lower_name_index,
      message: "A step type with that name already exists."
    )
    |> RockcutApi.Changeset.validate_parents([:starts_phase_id])
    |> lock_result(type)
  end

  # D69 L14: Gravity check takes a reading, never Pass / Fail; FG check
  # always takes Pass / Fail. A change to either is refused with a sentence.
  defp lock_result(changeset, %__MODULE__{behavior: behavior, name: name}) do
    case {locked_result(behavior), fetch_change(changeset, :has_result)} do
      {nil, _} ->
        changeset

      {locked, {:ok, value}} when value != locked ->
        add_error(
          changeset,
          :has_result,
          if(locked,
            do: "#{name || "FG check"} always takes Pass / Fail; that can't be changed.",
            else:
              "#{name || "Gravity check"} takes a reading, not Pass / Fail; that can't be changed."
          )
        )

      _ ->
        changeset
    end
  end

  defp blank_to_nil(nil), do: nil

  defp blank_to_nil(s) when is_binary(s) do
    case String.trim(s) do
      "" -> nil
      t -> t
    end
  end
end
