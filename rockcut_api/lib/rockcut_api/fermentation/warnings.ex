defmodule RockcutApi.Fermentation.Warnings do
  @moduledoc """
  D69 Stop 7 (spec §10, decisions 31–32, L17, L18): D67's two ingredient
  flags, **Short** (`ingredient_short`) and **Not ready to use**
  (`not_ready_to_use`), as amber warning cards on the **Brewery** board.

  Nothing is worked out again here: the flags are `Flags.compute/2`'s over
  the same planned need the Gantt reads (`Planning.need/1`, readiness and
  on order included), so a card is there exactly while its Gantt flag is.
  A signed-off flag has no card; a muted one (a pencilled batch's) has none
  either.

  **The day** (`day/2`, pure): one card per flag, on the day before its use
  day (the flag's `fix.use_day`; brew days, dry hop and fermenter days);
  once that day has passed it shows on today with `since` (the day before
  the use day: "Showing since Tue 12/22"). That covers the use day itself
  and a past use day still flagged (L17). Never on two days.

  `for_board/4` reads in a fixed number of queries (need's, on order's and
  the sign-offs'), whatever the batches or the range.
  """
  alias RockcutApi.Ingredients.Locations
  alias RockcutApi.Planning
  alias RockcutApi.Production.{Flags, Schedule, Signoffs}

  @kinds ~w(ingredient_short not_ready_to_use)

  @doc """
  The warning cards of department `dept`'s board for `from..to` as seen on
  `today`: `[]` for every board but the Brewery's. Each card:
  `%{key, kind, day, use_day, since, batch_id, number, brand, use, text,
  note, fix, planned}` (`use`: `"brew_day"`, `"dry_hop"` or `"fermenter"`;
  `text`: the second line, "Citra T90 Pellet short 4 lb"; `note`: the
  flag's sentence; `fix`: the flag's own, for its fix buttons; `planned`:
  the batch is planned, for the board's Show planned batches).
  """
  def for_board(%{key: "brewery"}, %Date{} = from, %Date{} = to, %Date{} = today) do
    need = Planning.need(today: today, readiness: true)

    world = %{
      parts: [],
      cips: [],
      marks: [],
      tanks: [],
      today: today,
      need: need,
      on_order: Schedule.short_on_order(need)
    }

    world
    |> Flags.compute(Signoffs.list())
    |> cards(need, from, to, today)
  end

  def for_board(_dept, _from, _to, _today), do: []

  @doc """
  The cards (see `for_board/4`) of `flags` (`Flags.compute/2`'s) shown in
  `from..to` on `today`. Pure.
  """
  def cards(flags, need, %Date{} = from, %Date{} = to, %Date{} = today) do
    names = location_names(need)

    for f <- flags,
        f.kind in @kinds,
        not f.muted,
        not f.signed_off,
        %{use_day: %Date{} = use_day} = fix <- [f.fix],
        [batch_id | _] = f.batch_ids,
        {day, since} = day(use_day, today),
        Date.compare(day, from) != :lt and Date.compare(day, to) != :gt do
      b = Map.get(need.batches, batch_id, %{})

      %{
        key: f.key,
        kind: f.kind,
        day: day,
        use_day: use_day,
        since: since,
        batch_id: batch_id,
        number: Map.get(b, :number),
        brand: Map.get(b, :brand),
        use: use_of(f, Map.get(need.by_batch, batch_id, [])),
        text: text(f, names),
        note: f.message,
        fix: fix,
        planned: Map.get(b, :status) == "planned"
      }
    end
    |> Enum.sort_by(&{Date.to_gregorian_days(&1.day), Date.to_gregorian_days(&1.use_day), &1.key})
  end

  @doc """
  `{day, since}`: the day a card for `use_day` shows on `today`, and the day
  it first showed when that's earlier (else nil). The day before the use
  day while that's today or later; otherwise today, "since" that day before.
  """
  def day(%Date{} = use_day, %Date{} = today) do
    before = Date.add(use_day, -1)

    if Date.compare(before, today) == :lt,
      do: {today, before},
      else: {before, nil}
  end

  # Which use the day is, from the flag's own need entries (its batch, its
  # day, and its item or ingredient type).
  defp use_of(%{kind: kind, fix: fix}, entries) do
    mine =
      Enum.filter(entries, fn e ->
        e.use_day == fix.use_day and
          if(kind == "ingredient_short",
            do: Planning.item_key(e.item) == fix.item,
            else: e.type_key == fix.type_key
          )
      end)

    cond do
      # authz-boundary: data invariant (a need entry's kind, not a user's)
      Enum.any?(mine, &(&1.kind == :brew_day)) -> "brew_day"
      Enum.any?(mine, &(&1.section == "hop_dry")) -> "dry_hop"
      true -> "fermenter"
    end
  end

  # The card's second line: "Citra T90 Pellet short 4 lb"; "Mosaic T90
  # Pellet not On-site" (more than one: each name, then "not On-site").
  defp text(%{kind: "ingredient_short", fix: fix}, _names),
    do: "#{fix.name || "An ingredient"} short #{fix.short} #{fix.unit}"

  defp text(%{kind: "not_ready_to_use", fix: fix}, names) do
    items = fix.moves |> Enum.map(& &1.name) |> Enum.uniq() |> Locations.oxford()

    case fix.moves |> Enum.map(& &1.to_location_id) |> Enum.find(& &1) do
      nil -> "#{items} not ready to use"
      to -> "#{items} not #{names[to] || "ready to use"}"
    end
  end

  defp location_names(%{readiness: %{locations: locations}}),
    do: Map.new(locations, &{&1.id, &1.name})

  defp location_names(_need), do: %{}
end
