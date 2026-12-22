defmodule RockcutApi.Accounts.BoardSettings do
  @moduledoc """
  D58 §3.1: a task board's settings, per account (`users.board_settings`):
  `%{board_key => %{setting => value}}`, where `board_key` is a department's
  key or `"all"` (All departments). Only the settings someone changed are
  stored; `with_defaults/1` fills the rest.

  The set is closed: an unknown setting or value is a field error and nothing
  is saved.

    * `span` — 7 or 14 days;
    * `hide_completed`, `hide_shifts` — booleans;
    * `first_day` — "today", "sunday" or "monday";
    * `view` — "all", "mine" or "unassigned" ("mine" isn't on All departments,
      nor for a shared device, which has no tasks of its own);
    * `phone_view` — "vertical" (every day stacked) or "day" (one at a time).

  D56 decision 18: the production Gantt's view is kept here too, under the
  board key `"production"`, with its own closed set:

    * `expanded` — the expanded tanks' row keys (a tank id, or
      "unassigned");
    * `label_by` — each expanded tank's "Label by" batch (row key → batch id);
    * `mix` — the Tanks setting's "Your selection": the last mix of open tanks'
      row keys (decision 19).

  D60 §3.9: the ingredient screens' quantity display, under the board key
  `"ingredients"`:

    * `quantity_display` — "packs" (packs + loose quantity, e.g. "12 sacks
      22.5 lb"; D62 §3.5, was "sacks") or "lb" (the total in the product's
      unit; the toggle says Total);
    * `hide_used_up_lots` — whether a hop's use lists leave out the lots with
      no stock (D63 §4.4, default true);
    * `gravity_unit` — "plato" or "sg": the unit brew-day gravity fields open
      in (D66 §8, 4987, default "plato"; a device keeps its own).

  Who may save a board's settings is `Authz`'s (`{:board_settings, board}`).
  """
  import Ecto.Changeset

  @types %{
    span: :integer,
    hide_completed: :boolean,
    hide_shifts: :boolean,
    first_day: :string,
    view: :string,
    phone_view: :string
  }

  @defaults %{
    "span" => 14,
    "hide_completed" => false,
    "hide_shifts" => false,
    "first_day" => "today",
    "view" => "all",
    "phone_view" => "vertical"
  }

  @fields Map.keys(@types)
  @names Enum.map(@fields, &Atom.to_string/1)

  @gantt "production"
  @gantt_types %{expanded: {:array, :string}, label_by: :map, mix: {:array, :string}}
  @gantt_defaults %{"expanded" => [], "label_by" => %{}, "mix" => []}
  @gantt_fields Map.keys(@gantt_types)
  @gantt_names Enum.map(@gantt_fields, &Atom.to_string/1)
  # More tanks than any brewery has; keeps a stored list bounded.
  @max_rows 200
  @row_key ~r/\A(\d{1,18}|unassigned)\z/

  @ingredients "ingredients"
  @ingredients_types %{
    quantity_display: :string,
    hide_used_up_lots: :boolean,
    gravity_unit: :string
  }
  @ingredients_defaults %{
    "quantity_display" => "packs",
    "hide_used_up_lots" => true,
    "gravity_unit" => "plato"
  }
  @ingredients_names ["quantity_display", "hide_used_up_lots", "gravity_unit"]

  @doc "The board key the production Gantt's settings are kept under (D56 decision 18)."
  def gantt, do: @gantt

  @doc "The board key the ingredient screens' settings are kept under (D60 §3.9)."
  def ingredients, do: @ingredients

  @doc "The settings a board has before anyone changes them."
  def defaults(board_key \\ nil)
  def defaults(@gantt), do: @gantt_defaults
  def defaults(@ingredients), do: @ingredients_defaults
  def defaults(_board_key), do: @defaults

  @doc "A board's stored settings with the defaults filled in."
  def with_defaults(board_key, stored) when is_map(stored),
    do: Map.merge(defaults(board_key), stored)

  @doc """
  Validate the settings in `attrs` (string keys, as JSON sends them) for
  `board_key`, saved by an account of `kind` ("person" or "device").
  `{:ok, map}` holds only the given settings, string-keyed; otherwise
  `{:error, changeset}` with an error per bad field.
  """
  def validate(board_key, attrs, kind \\ "person")

  def validate(@gantt, attrs, _kind) when is_map(attrs) do
    unknown = Map.keys(attrs) -- @gantt_names

    {%{}, @gantt_types}
    |> cast(attrs, @gantt_fields, empty_values: [])
    |> validate_given(Map.keys(attrs) -- unknown)
    |> validate_rows(:expanded)
    |> validate_rows(:mix)
    |> validate_change(:label_by, fn :label_by, map -> label_by_errors(map) end)
    |> unknown_errors(unknown)
    |> answer()
  end

  def validate(@ingredients, attrs, _kind) when is_map(attrs) do
    unknown = Map.keys(attrs) -- @ingredients_names

    {%{}, @ingredients_types}
    |> cast(attrs, Map.keys(@ingredients_types), empty_values: [])
    |> validate_given(Map.keys(attrs) -- unknown)
    |> validate_inclusion(:quantity_display, ~w(packs lb))
    |> validate_inclusion(:gravity_unit, ~w(plato sg))
    |> unknown_errors(unknown)
    |> answer()
  end

  def validate(board_key, attrs, kind) when is_map(attrs) do
    unknown = Map.keys(attrs) -- @names

    {%{}, @types}
    |> cast(attrs, @fields, empty_values: [])
    |> validate_given(Map.keys(attrs) -- unknown)
    |> validate_inclusion(:span, [7, 14])
    |> validate_inclusion(:first_day, ~w(today sunday monday))
    |> validate_inclusion(:view, views(board_key, kind))
    |> validate_inclusion(:phone_view, ~w(vertical day))
    |> unknown_errors(unknown)
    |> answer()
  end

  defp answer(changeset) do
    if changeset.valid? do
      {:ok, Map.new(changeset.changes, fn {k, v} -> {Atom.to_string(k), v} end)}
    else
      {:error, changeset}
    end
  end

  # A bounded list of row keys.
  defp validate_rows(changeset, field) do
    changeset
    |> validate_length(field, max: @max_rows)
    |> validate_change(field, fn ^field, keys ->
      if Enum.all?(keys, &(&1 =~ @row_key)), do: [], else: [{field, "has an unknown row"}]
    end)
  end

  # Row key → batch id, a bounded map.
  defp label_by_errors(map) do
    valid =
      map_size(map) <= @max_rows and
        Enum.all?(map, fn {k, v} -> k =~ @row_key and is_integer(v) and v > 0 end)

    if valid, do: [], else: [label_by: "must map rows to batch ids"]
  end

  # D58 lead decisions 1 (DEV QA gap 3): a device has no tasks of its own.
  defp views("all", _kind), do: ~w(all unassigned)
  defp views(_board, "device"), do: ~w(all unassigned)
  defp views(_board, _kind), do: ~w(all mine unassigned)

  # A setting sent as null is refused, not stored.
  defp validate_given(changeset, names) do
    validate_required(changeset, Enum.map(names, &String.to_existing_atom/1))
  end

  defp unknown_errors(changeset, unknown) do
    Enum.reduce(unknown, changeset, fn name, cs ->
      %{cs | errors: [{name, {"is not a board setting", []}} | cs.errors], valid?: false}
    end)
  end
end
