defmodule RockcutApi.Fermentation do
  @moduledoc """
  D69: fermentation after brew day. Stop 1: a batch's dry hop and fermenter
  lines tied to its addition steps (`Fermentation.Links`), summed per item
  and day across the brewed turns (`Fermentation.Lines`), and checked off
  with their stock (`Fermentation.Checks`). The screen, readings, FG, yeast
  and OG come in later stops.
  """

  alias RockcutApi.Accounts.User
  alias RockcutApi.Production.Steps

  @doc """
  The Gantt's **Check all N as planned** (spec §5.1, Dialogs panel 3): check
  off addition step `step_id` and every open line tied to it, as planned, in
  one transaction (`Steps.complete/4` with `lines: "all"`; `attrs` as a
  check-off's). `Steps.complete/4`'s result.
  """
  def check_step(step_id, attrs, %User{} = actor, opts \\ []),
    do: Steps.complete(step_id, Map.put(stringify(attrs), "lines", "all"), actor, opts)

  defp stringify(attrs), do: Map.new(attrs, fn {k, v} -> {to_string(k), v} end)
end
