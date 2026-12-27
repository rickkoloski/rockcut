defmodule RockcutApi.Repo.Migrations.D69StepTypeBehaviors do
  @moduledoc """
  D69 Stop 1 (spec §6.4, §12, L3, L14; decision 41): the seeded step types
  get the four new behaviors, and the new **FG check** type is added.

    * By `lower(name)`, on the not-retired types that are still `plain`:
      PDH, FDH, Dry hop, Addition, Amylo and Fining → `addition`; Gravity
      check → `gravity_check` with `has_result` off; Plug dump →
      `plug_dump`. Each becomes built in (renamed, never retired), as every
      type with a behavior but `plain` is (D46, D64).
    * **FG check** (`fg_check`, `has_result` on, on the task list, built in,
      no phase, no full name) goes right after Gravity check in the list
      (the types after it move down one), or last when there is none. A
      type already named "FG check" that is `plain` gets the behavior
      instead.
    * It logs each name it set and each it didn't find (prod may have
      renamed one; the lead checks prod's names before the release and sets
      a renamed one by id).

  `down` puts the four behaviors back to `plain` (not built in), Gravity
  check's `has_result` back on, and removes FG check when no step or
  template step uses it (else it stays as a `plain` type).
  """
  use Ecto.Migration
  require Logger

  @set [
    {"pdh", "addition"},
    {"fdh", "addition"},
    {"dry hop", "addition"},
    {"addition", "addition"},
    {"amylo", "addition"},
    {"fining", "addition"},
    {"gravity check", "gravity_check"},
    {"plug dump", "plug_dump"}
  ]

  def up do
    for {name, behavior} <- @set do
      case repo().query!(
             "SELECT id, name FROM production_step_types " <>
               "WHERE lower(name) = ? AND behavior = 'plain' AND retired_at IS NULL",
             [name]
           ).rows do
        [[id, found]] ->
          repo().query!(
            "UPDATE production_step_types SET behavior = ?, built_in = 1" <>
              if(behavior == "gravity_check", do: ", has_result = 0", else: "") <>
              " WHERE id = ?",
            [behavior, id]
          )

          Logger.info("D69: step type ##{id} \"#{found}\" → #{behavior}")

        _ ->
          Logger.warning(
            "D69: no not-retired plain step type named \"#{name}\"; #{behavior} not set on it"
          )
      end
    end

    fg_check!()
  end

  defp fg_check! do
    case repo().query!(
           "SELECT id, behavior FROM production_step_types WHERE lower(name) = 'fg check'"
         ).rows do
      [[id, "plain"]] ->
        repo().query!(
          "UPDATE production_step_types SET behavior = 'fg_check', has_result = 1, built_in = 1 " <>
            "WHERE id = ?",
          [id]
        )

        Logger.info("D69: step type ##{id} \"FG check\" (already there) → fg_check")

      [[id, behavior]] ->
        Logger.warning("D69: step type ##{id} \"FG check\" is #{behavior}; left as it is")

      [] ->
        position =
          case repo().query!(
                 "SELECT position FROM production_step_types WHERE behavior = 'gravity_check' " <>
                   "ORDER BY id LIMIT 1"
               ).rows do
            [[p]] ->
              repo().query!(
                "UPDATE production_step_types SET position = position + 1 WHERE position > ?",
                [p]
              )

              p + 1

            [] ->
              [[max]] =
                repo().query!("SELECT COALESCE(MAX(position), 0) FROM production_step_types").rows

              max + 1
          end

        now = DateTime.utc_now() |> DateTime.truncate(:second) |> DateTime.to_iso8601()

        repo().query!(
          "INSERT INTO production_step_types " <>
            "(name, full_name, behavior, starts_phase_id, on_task_list, has_result, built_in, " <>
            "position, inserted_at, updated_at) " <>
            "VALUES ('FG check', NULL, 'fg_check', NULL, 1, 1, 1, ?, ?, ?)",
          [position, now, now]
        )

        Logger.info("D69: step type \"FG check\" added (fg_check), position #{position}")
    end
  end

  def down do
    [[id]] =
      case repo().query!(
             "SELECT id FROM production_step_types WHERE behavior = 'fg_check' ORDER BY id LIMIT 1"
           ).rows do
        [] -> [[nil]]
        rows -> rows
      end

    if id do
      used? =
        repo().query!(
          "SELECT 1 FROM production_steps WHERE step_type_id = ? UNION ALL " <>
            "SELECT 1 FROM template_steps WHERE step_type_id = ? LIMIT 1",
          [id, id]
        ).rows != []

      if used? do
        repo().query!(
          "UPDATE production_step_types SET behavior = 'plain', built_in = 0 WHERE id = ?",
          [id]
        )
      else
        [[p]] =
          repo().query!("SELECT position FROM production_step_types WHERE id = ?", [id]).rows

        repo().query!("DELETE FROM production_step_types WHERE id = ?", [id])

        repo().query!(
          "UPDATE production_step_types SET position = position - 1 WHERE position > ?",
          [p]
        )
      end
    end

    execute("UPDATE production_step_types SET has_result = 1 WHERE behavior = 'gravity_check'")

    execute(
      "UPDATE production_step_types SET behavior = 'plain', built_in = 0 " <>
        "WHERE behavior IN ('addition', 'gravity_check', 'plug_dump')"
    )
  end
end
