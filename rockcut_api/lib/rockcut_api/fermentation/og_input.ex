defmodule RockcutApi.Fermentation.OgInput do
  @moduledoc """
  D69 Stop 5 (§7): the one loader of `Fermentation.Og.compute/1`'s input.

    * **Turns:** the brewed turns of the batch's root (a split part's
      parent): each turn started with a knockout gravity (D72's `og`
      reading) or finished. Its gravity is the `og` reading's (°P; nil when
      none was typed), its volume the turn's fermenter volume as
      `BatchPage` works it (the measured knockout volume when typed, with
      the water to fermenter), its time D72's Knockout end (else Knockout
      start) when typed, else the start of its brew day (the turn's Brew
      date, else the root's first Brew day; `timed: false`, QA fix 4 gap
      27), else when the OG was entered, else the turn's finish.
    * **Additions:** the batch's checked fermenter Sugars and Fruits
      (`fermentation_checks`, recipe or + Add addition lines alike), at
      their Added at, with the specs `Recipes.CalcInput.sugar_specs/2`
      gives the drawn lots (weighted by what each gave; the product's when
      none was drawn).
    * **A split part** (lead decisions 5_2 #4): its parent's checked
      fermentables up to the split (the parent's Split step's check-off;
      all of them while it isn't checked off) come first, as the whole
      tank's (`whole_tank`), then its own.
    * **Share:** a split part's share of its parent's volume.
  """
  import Ecto.Query

  alias RockcutApi.Repo
  alias RockcutApi.Brewing.{Batch, BrewTurn}
  alias RockcutApi.Fermentation.{Check, Lines, Links}
  alias RockcutApi.Ingredients.{Catalog, Products}
  alias RockcutApi.Production.{BatchPage, BatchRecipe, BrewTurnReading}
  alias RockcutApi.Recipes.{Calc, CalcInput}
  alias RockcutApi.Scheduling.Recurrence

  @fermentables ~w(sugars fruits)

  @doc "`Og.compute/1`'s input for `batch` (`page`: its root's `BatchPage`, built when nil)."
  def build(%Batch{} = batch, page \\ nil) do
    root = Lines.root(batch)

    %{
      turns: turns(root, page),
      additions: parent_additions(batch, root) ++ additions(batch, Links.first_brew_on(batch)),
      share: share(batch, root)
    }
  end

  ## Turns

  defp turns(%Batch{} = root, page) do
    turns =
      Repo.all(
        from(t in BrewTurn,
          where: t.batch_id == ^root.id and t.status != "not_started",
          order_by: t.turn_number
        )
      )

    ids = Enum.map(turns, & &1.id)

    readings =
      Repo.all(
        from(r in BrewTurnReading,
          where:
            r.brew_turn_id in ^ids and
              r.key in ["og", "knockout_volume", "knockout_end", "knockout_start"]
        )
      )
      |> Enum.group_by(& &1.brew_turn_id)
      |> Map.new(fn {id, rs} -> {id, Map.new(rs, &{&1.key, &1})} end)

    brew_on = if turns == [], do: nil, else: Links.first_brew_on(root)

    rows =
      if turns == [] do
        %{}
      else
        page = page || BatchPage.build(root)
        Map.new(page.turns, &{&1.number, &1})
      end

    Enum.flat_map(turns, fn t ->
      r = Map.get(readings, t.id, %{})
      og = r["og"]
      og = if og && og.value, do: og

      if og != nil or t.status == "finished" do
        calc = rows[t.turn_number] && rows[t.turn_number].calc

        {at, timed} = knockout_at(r, og, t, brew_on)

        [
          %{
            turn: t.turn_number,
            at: at,
            timed: timed,
            plato: og && Calc.plato(Decimal.to_float(og.value)),
            typed_unit: og && og.typed_unit,
            gravity_measured: og != nil,
            volume: volume(calc, r["knockout_volume"]),
            volume_measured: r["knockout_volume"] != nil
          }
        ]
      else
        []
      end
    end)
  end

  @doc """
  `{at, timed}`: a turn's knockout time for the ledger. D72's Knockout end
  (else start) when typed (`timed`). Else the start of its brew day in
  Colorado, untimed (QA fix 4 gap 27): turn 1's is `brew_on` (the root's
  first Brew day, the screen's day 0, gap 25's), a later turn's its own
  Brew date (it may be brewed the next day); each falls back on the
  other. The OG may be
  typed days later (a backdated brew), and its entered time put the
  knockout after the readings it comes before. Else, with no brew day at
  all, when the OG was entered, else the turn's finish (untimed). `r` is
  the turn's knockout readings by key, `og` its `og` reading or nil.
  """
  def knockout_at(r, og, %BrewTurn{} = t, brew_on) do
    time = fn key -> r[key] && r[key].at end

    case time.("knockout_end") || time.("knockout_start") do
      %DateTime{} = at ->
        {at, true}

      nil ->
        day = if t.turn_number == 1, do: brew_on || t.brew_date, else: t.brew_date || brew_on

        case day do
          %Date{} = day ->
            {day
             |> DateTime.new!(~T[00:00:00], Recurrence.zone())
             |> DateTime.shift_zone!("Etc/UTC"), false}

          nil ->
            {(og && og.entered_at) || t.finished_at, false}
        end
    end
  end

  defp volume(%{volume: v}, _reading) when is_number(v), do: v
  defp volume(_calc, %{value: %Decimal{} = v}), do: Decimal.to_float(v)
  defp volume(_calc, _reading), do: nil

  ## Additions

  defp additions(%Batch{} = batch, brew_on) do
    checks =
      Repo.all(
        from(c in Check,
          # authz-boundary: data invariant
          where: c.batch_id == ^batch.id and c.kind == "other" and not is_nil(c.product_id),
          order_by: [c.added_at, c.id],
          preload: [
            product: [:ingredient, feature_values: :feature_type],
            movements: [lot: [feature_values: :feature_type]]
          ]
        )
      )

    for c <- checks, Catalog.product_key(c.product_id) in @fermentables do
      at = c.added_at || c.checked_at
      local = at && DateTime.shift_zone!(at, Recurrence.zone())

      %{
        check_id: c.id,
        # QA fix 2: one group Check's fermentables make one eOG Log line.
        group_key: c.group_key,
        key: Lines.key(c.kind, c.recipe_day, {:product, c.product_id}),
        product_id: c.product_id,
        name:
          (c.product.ingredient && c.product.ingredient.name) || Products.display_name(c.product),
        at: at,
        day: brew_on && local && Date.diff(DateTime.to_date(local), brew_on),
        amount: c.amount,
        unit: c.unit,
        lb: Calc.to_lb(c.amount, c.unit)
      }
      |> Map.merge(specs(c))
    end
  end

  # The drawn lots' specs weighted by what each gave; the product's when none.
  defp specs(%Check{product: p, movements: ms}) do
    parts =
      for m <- ms, m.lot, q = abs(Decimal.to_float(m.quantity)), q > 0 do
        {CalcInput.sugar_specs(p, m.lot), q}
      end

    base = CalcInput.sugar_specs(p, nil)

    if parts == [] do
      Map.take(base, [:kind, :extract_pct, :brix])
    else
      %{
        kind: base.kind,
        extract_pct: weighted(parts, :extract_pct) || base.extract_pct,
        brix: weighted(parts, :brix) || base.brix
      }
    end
  end

  defp weighted(parts, key) do
    with_value = for {s, q} <- parts, v = s[key], is_number(v), do: {v, q}
    total = Enum.reduce(with_value, 0.0, fn {_, q}, acc -> acc + q end)

    if with_value != [] and total > 0,
      do: Enum.reduce(with_value, 0.0, fn {v, q}, acc -> acc + v * q end) / total
  end

  # A part's beer holds what went into its parent before the split.
  defp parent_additions(%Batch{split_parent_id: nil}, _root), do: []

  defp parent_additions(%Batch{}, %Batch{} = root) do
    split_at = split_at(root.id)

    root
    |> additions(Links.first_brew_on(root))
    |> Enum.filter(fn a ->
      split_at == nil or a.at == nil or DateTime.compare(a.at, split_at) != :gt
    end)
    |> Enum.map(&Map.put(&1, :whole_tank, true))
  end

  # The parent's Split check-off (its done day's end when no time was kept); nil until checked off.
  defp split_at(root_id) do
    Repo.all(
      from(s in RockcutApi.Production.Step,
        where: s.batch_id == ^root_id and not is_nil(s.done_on),
        preload: :step_type
      )
    )
    |> Enum.filter(&(RockcutApi.Production.Steps.behavior(&1) == "split"))
    |> Enum.map(fn s ->
      s.completed_at ||
        s.done_on
        |> Date.add(1)
        |> DateTime.new!(~T[00:00:00], Recurrence.zone())
        |> DateTime.shift_zone!("Etc/UTC")
    end)
    |> Enum.min(DateTime, fn -> nil end)
  end

  ## Share

  defp share(%Batch{split_parent_id: nil}, _root), do: 1.0

  defp share(%Batch{} = batch, root) do
    case BatchRecipe.share(batch.volume_bbl, root.volume_bbl) do
      %Decimal{} = d -> Decimal.to_float(d)
      _ -> 1.0
    end
  end
end
