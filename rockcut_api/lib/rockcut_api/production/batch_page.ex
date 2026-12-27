defmodule RockcutApi.Production.BatchPage do
  @moduledoc """
  D66 Stop 5 (spec §9, decision 25; L13): the batch page's own numbers, in
  one read whose query count doesn't grow with the batch's turns.

    * `summary/2`: tanks, brew dates, the blended OG and volume of the
      finished turns (`Recipes.Ledger.blend/1`, L13), the batch's IBU (its
      started turns' IBU so far, by volume) and the Source needed flag.
    * `turns`: a row per turn (status, brew date, brewer, OG, volume, IBU):
      each through `Production.TurnCalc.build/5` as the turn screen works it
      out, measured readings first.
    * `recipe`: planned against used per line, turn by turn; skipped and
      added lines marked. Every turn's lines come from
      `BatchCopy.lines_for_turn/2` (through `BrewDay.turn_lines/2`), the one
      reader the turn screen, the Brew Log and planned need share.

  Everything runs inside `RockcutApi.ReadMemo.run/1`: the turns' checks,
  readings and drawn lots are read once for all turns, and the lookups the
  turns share (the version, the lots, the settings) once per page.
  """
  import Ecto.Query

  alias RockcutApi.{ReadMemo, Repo}
  alias RockcutApi.Brewing.{Batch, BrewTurn}
  alias RockcutApi.Planning.NeedInput
  alias RockcutApi.Production.{BatchVessel, BrewDay, BrewTurns, Tank, TurnCalc}
  alias RockcutApi.Recipes.Ledger

  @zero Decimal.new(0)

  @doc """
  The page's batch numbers and lines: `%{turns, recipe, summary,
  checked_turn_ids}`. Call inside `ReadMemo.run/1` (`build/1` does).
  """
  def build(%Batch{} = batch) do
    ReadMemo.run(fn -> do_build(batch) end)
  end

  defp do_build(batch) do
    turns = BrewTurns.list(batch.id) |> Repo.preload([:started_by, :finished_by, :holder])

    for t <- turns, do: ReadMemo.put({:turn_pick, batch.id, t.turn_number}, t.recipe_version_id)

    ids = for t <- turns, t.id, do: t.id
    checks = BrewDay.checks_of(ids)
    for {id, cs} <- checks, do: ReadMemo.put({:checks, id}, cs)
    readings = TurnCalc.readings_of(ids)
    # Local QA gap 12: the finished turns' kept lot specs, in the same read.
    TurnCalc.put_finished_specs(ids)
    for {id, rs} <- readings, do: ReadMemo.put({:readings, id}, rs)

    lot_ids =
      for {_, cs} <- checks, c <- cs, m <- c.movements, uniq: true, do: m.lot_id

    ReadMemo.put(:drawn_lots, TurnCalc.lots_by_id(lot_ids))

    # A recipe-less batch shows turn 1 once it has started (L8); its row is
    # made then.
    worked =
      Enum.map(turns, fn t ->
        {_read, lines, salts} = BrewDay.turn_lines(batch, t)
        calc = if BrewTurn.started?(t), do: calc(batch, t, lines, readings[t.id] || %{})
        %{turn: t, lines: lines, salts: salts, calc: calc, readings: readings[t.id] || %{}}
      end)

    rows = Enum.map(worked, &turn_row/1)

    %{
      turns: rows,
      recipe: worked |> recipe_rows() |> with_ferm(batch),
      summary: summary(batch, rows, checks),
      checked_turn_ids: for({id, cs} <- checks, cs != [], into: MapSet.new(), do: id)
    }
  end

  defp calc(batch, turn, lines, readings) do
    case TurnCalc.build(batch, turn, lines, readings, summary: true) do
      %{targets: %{} = t, ledger: %{} = l} ->
        %{
          og: t.expected_og,
          og_target: t.og,
          og_measured: t.og_measured,
          volume: t.volume_expected,
          volume_measured: t.volume_measured,
          ibu: t.ibu_turn,
          ibu_target: t.ibu_target,
          hop_checked: Enum.any?(lines, &(&1.section == "hop_brew_day" and &1.check != nil)),
          extract: l.knockout_extract
        }

      _ ->
        # A recipe-less turn: its OG and volume readings only.
        og = reading_value(readings["og"])
        vol = reading_value(readings["knockout_volume"])

        %{
          og: og && RockcutApi.Recipes.Calc.plato(og),
          og_target: nil,
          og_measured: og != nil,
          volume: vol,
          volume_measured: vol != nil,
          ibu: nil,
          ibu_target: nil,
          hop_checked: false,
          extract: nil
        }
    end
  end

  defp reading_value(%{value: %Decimal{} = v}), do: Decimal.to_float(v)
  defp reading_value(_), do: nil

  ## Turns

  defp turn_row(%{turn: t, calc: c, lines: lines, salts: salts}) do
    brew_day = Enum.filter(lines ++ salts, &brew_day_line?/1)

    %{
      number: t.turn_number,
      status: t.status,
      brew_date: t.brew_date,
      brewer: person(t.holder || t.finished_by || t.started_by),
      started_by: person(t.started_by),
      finished_by: person(t.finished_by),
      og: c && c.og,
      og_sg: c && c.og && RockcutApi.Recipes.Calc.sg(c.og),
      og_measured: (c && c.og_measured) || false,
      volume: c && c.volume,
      volume_measured: (c && c.volume_measured) || false,
      ibu: if(c && c.hop_checked, do: c.ibu),
      lines_checked: Enum.count(brew_day, & &1.check),
      lines_total: Enum.count(brew_day, &(not Map.get(&1, :skipped, false))),
      source_needed:
        Enum.any?(brew_day, fn l -> l.check && Decimal.gt?(l.check.source_needed || @zero, 0) end),
      calc: c
    }
  end

  defp brew_day_line?(%{salt_part: _}), do: true
  defp brew_day_line?(l), do: BrewDay.brew_day?(l)

  ## The summary

  defp summary(batch, rows, checks) do
    finished =
      for r <- rows, r.status == "finished", c = r.calc, c.extract, c.volume, c.volume > 0 do
        %{extract: c.extract, volume: c.volume}
      end

    ibu_turns = for r <- rows, c = r.calc, c.hop_checked, c.volume, do: {c.ibu, c.volume}
    vol = Enum.reduce(ibu_turns, 0.0, fn {_, v}, acc -> acc + v end)

    ibu =
      cond do
        ibu_turns == [] -> nil
        vol > 0 -> Enum.reduce(ibu_turns, 0.0, fn {i, v}, acc -> acc + i * v end) / vol
        true -> nil
      end

    blend = Ledger.blend(finished)

    %{
      tanks: tanks(batch.id),
      brew_dates: rows |> Enum.map(& &1.brew_date) |> Enum.reject(&is_nil/1) |> Enum.uniq(),
      og: blend && blend.og,
      og_sg: blend && RockcutApi.Recipes.Calc.sg(blend.og),
      volume: blend && blend.volume,
      blended_turns: length(finished),
      ibu: ibu,
      source_needed:
        Enum.any?(checks, fn {_, cs} ->
          Enum.any?(cs, &Decimal.gt?(&1.source_needed || @zero, 0))
        end)
    }
  end

  defp tanks(batch_id) do
    Repo.all(
      from(v in BatchVessel,
        join: t in Tank,
        on: t.id == v.tank_id,
        where: v.batch_id == ^batch_id,
        order_by: v.vessel_index,
        select: %{id: t.id, name: t.name, abbreviation: t.abbreviation}
      )
    )
  end

  ## Recipe: planned against used

  # One row per recipe line (by the turn's version and the line), with each
  # turn's planned and used amounts in the line's unit.
  defp recipe_rows(worked) do
    worked
    |> Enum.flat_map(fn %{turn: t, lines: lines, salts: salts} ->
      Enum.map(lines, &line_part(&1, t)) ++ Enum.map(salts, &salt_part(&1, t))
    end)
    |> Enum.group_by(& &1.key)
    |> Enum.map(fn {key, parts} ->
      first = hd(parts)
      turns = Enum.sort_by(parts, & &1.turn.number) |> Enum.map(& &1.turn)

      %{
        key: key,
        name: first.name,
        section: first.section,
        group: first.group,
        unit: first.unit,
        order: first.order,
        brew_day: first.brew_day,
        planned: sum(turns, & &1.planned),
        used: if(Enum.any?(turns, & &1.checked), do: sum(turns, & &1.used)),
        skipped: Enum.all?(turns, & &1.skipped),
        added: Enum.any?(turns, & &1.added),
        source_needed: sum(turns, & &1.source_needed),
        turns: turns,
        ferm: first.ferm
      }
    end)
    |> Enum.sort_by(& &1.order)
    |> Enum.map(&Map.delete(&1, :order))
  end

  # QA fix 1 (GAP 7): dry hop and fermenter lines are checked on the
  # Fermentation screen, once for the batch (the turns summed): their Used is
  # the Fermentation check's amount (corrections included; a part's lines on
  # its parent's page summed over the parts). A + Add addition of an item the
  # recipe doesn't have is a row of its own, marked added.
  defp with_ferm(rows, batch) do
    alias RockcutApi.Fermentation.Checks

    batches =
      case Repo.all(from(b in Batch, where: b.split_parent_id == ^batch.id)) do
        [] -> [batch]
        parts -> parts
      end

    # QA fix 3 (GAP 24): a split parent's page also lists what the parent
    # checked before the split (the parts have none of it).
    by =
      batches
      |> Enum.flat_map(&Checks.lines/1)
      |> Kernel.++(Checks.parent_checked(batch))
      |> Enum.group_by(&{&1.recipe_day, &1.kind, &1.item})

    {rows, left} =
      Enum.map_reduce(rows, by, fn row, left ->
        case row.ferm && Map.pop(left, row.ferm) do
          {[_ | _] = ls, left} -> {ferm_used(row, ls), left}
          _ -> {row, left}
        end
      end)

    extra =
      for {_key, [l | _] = ls} <- Enum.sort_by(left, &elem(&1, 0)),
          Enum.any?(ls, &(&1.check != nil or Map.get(&1, :added) != nil)) do
        ferm_used(
          %{
            key: "ferm:#{l.key}",
            name: l.name,
            section: l.section,
            group: "later",
            unit: l.unit,
            brew_day: false,
            planned: ls |> Enum.map(&(&1.amount || @zero)) |> Enum.reduce(@zero, &Decimal.add/2),
            used: nil,
            skipped: false,
            added: true,
            source_needed: @zero,
            turns: []
          },
          ls
        )
      end

    Enum.map(rows ++ extra, &Map.delete(&1, :ferm))
  end

  defp ferm_used(row, lines) do
    case for(l <- lines, l.check, do: l.check) do
      [] ->
        row

      checks ->
        in_unit = &(NeedInput.convert(&1, &2, row.unit) || &1)

        %{
          row
          | used: Enum.reduce(checks, @zero, &Decimal.add(in_unit.(&1.amount, &1.unit), &2)),
            source_needed:
              Enum.reduce(checks, row.source_needed || @zero, &Decimal.add(&1.source_needed, &2))
        }
    end
  end

  @sections ~w(grist sugar hop_brew_day process_aid spice hop_dry yeast)

  defp line_part(l, t) do
    check = l.check
    unit = l.unit

    %{
      # D72 7092: by the line and what it draws, so a turn that swapped the
      # line's hop or product is its own row, named and counted by its item.
      key: "line:#{l.batch_line_id || "v#{l.id}"}#{item_key(l.item)}",
      name: BrewDay.line_name(l),
      section: l.section,
      group: to_string(l.group),
      unit: unit,
      brew_day: BrewDay.brew_day?(l),
      # QA fix 1 (GAP 7): a dry hop or fermenter line's summed-line key.
      ferm:
        RockcutApi.Fermentation.Lines.kind(l) &&
          {RockcutApi.Fermentation.Lines.recipe_day(l), RockcutApi.Fermentation.Lines.kind(l),
           l.item},
      order:
        {Enum.find_index(@sections, &(&1 == l.section)) || 99, l[:position] || 0,
         l.source_line_id || l.id},
      turn: %{
        number: t.turn_number,
        planned: if(l.skipped, do: @zero, else: l.planned),
        used: check && (NeedInput.convert(check.amount, check.unit, unit) || check.amount),
        checked: check != nil,
        lots: lots(check),
        skipped: l.skipped == true,
        added: l.added_on_brew_day == true,
        overridden: Map.get(l, :overridden, []) != [],
        source_needed: (check && check.source_needed) || @zero
      }
    }
  end

  defp salt_part(s, t) do
    check = s.check

    %{
      key: "salt:#{s.ingredient_id}:#{s.salt_part}",
      name: BrewDay.line_name(s),
      section: "salt",
      group: "salt",
      unit: s.unit,
      brew_day: true,
      ferm: nil,
      order: {-1, s.ingredient_id, s.salt_part},
      turn: %{
        number: t.turn_number,
        planned: s.planned,
        used: check && (NeedInput.convert(check.amount, check.unit, s.unit) || check.amount),
        checked: check != nil,
        lots: lots(check),
        skipped: false,
        added: false,
        overridden: false,
        source_needed: (check && check.source_needed) || @zero
      }
    }
  end

  defp item_key({:hop, iid, form}), do: ":hop:#{iid}:#{form}"
  defp item_key({:product, pid}), do: ":product:#{pid}"
  defp item_key(_), do: ""

  defp lots(nil), do: []

  defp lots(check) do
    for m <- check.movements, m.lot do
      # D72 Stop 6d gap 27: in the check's unit (a salt's oz, drawn in lb).
      %{
        lot_id: m.lot_id,
        lot_number: m.lot.lot_number,
        amount: m |> BrewDay.drawn(check.unit) |> Decimal.round(4)
      }
    end
  end

  defp sum(list, fun) do
    Enum.reduce(list, @zero, fn x, acc ->
      case fun.(x) do
        %Decimal{} = d -> Decimal.add(acc, d)
        _ -> acc
      end
    end)
  end

  defp person(%{id: id, name: name}), do: %{id: id, name: name}
  defp person(_), do: nil
end
