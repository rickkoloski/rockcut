defmodule RockcutApi.Production.TurnBrewLog do
  @moduledoc """
  D66 Stop 5 (spec decision 13, §10; task 6712): the Brew Log of a batch's
  turn. The same one-page sheet as D68's (`Recipes.BrewLog.build/2`), built
  from the turn's own lines (`BatchCopy.view/2`: its copy, its values, the
  lines added on brew day), with what was recorded in the blanks:

    * the header's Batch #, Date and Brewer, and the turn's actual IBU;
    * grist and hops: the lots drawn (hops with their weighted alpha), the
      lb used, each hop line's actual IBU and the turn's total; the hops'
      Totals weight (D72 Stop 6e §4);
    * additions: the amount used; salts: the oz checked by step (gap 33);
    * the brew steps: times (Denver) and readings in their boxes, the
      kettle fill readings, end-of-boil gravity and post-boil pH at flame
      out, the knockout volume, and the pitch (strain, brink or lot, lb).

  Nothing recorded, nothing filled: before brewing it is the blank sheet.
  Two rows are D66's own (end-of-boil gravity / pH, knockout volume) and a
  "Pitched" row once there's a pitch. Every value is already worded.
  """

  alias RockcutApi.NumberText
  alias RockcutApi.Repo
  alias RockcutApi.Brewing.{Batch, BrewTurn}
  alias RockcutApi.Planning.NeedInput

  alias RockcutApi.Production.{
    BatchCopy,
    BatchRecipe,
    Batches,
    BrewDay,
    TurnCalc,
    TurnPitches,
    TurnTimes
  }

  alias RockcutApi.Recipes.{BrewLog, Calc, Ledger}

  @doc """
  `%{sheet, version_id, version_label, recipe_less}` for turn `turn` of
  `batch`. A turn with no recipe gets `BrewLog.recipe_less/1`'s sheet with
  its added lines (Matt, LEAD 3).
  """
  def build(%Batch{} = batch, %BrewTurn{} = turn) do
    case BatchCopy.view(batch, turn: turn.turn_number) do
      # Matt (LEAD 3): a turn with no recipe prints the same sheet, the
      # recipe's targets blank, its added lines and record filled in.
      {nil, _} ->
        sheet = BrewLog.recipe_less(turn.turn_number)

        sheet =
          if turn.id && BrewTurn.started?(turn),
            do: sheet |> with_added_lines(batch, turn) |> fill(batch, turn),
            else: add_rows(sheet, %{})

        %{sheet: sheet, version_id: nil, version_label: nil, recipe_less: true}

      # Local QA gap 15: the targets and pitch without the lines added on brew day.
      {version, extras} ->
        sheet =
          BrewLog.build(version, turn.turn_number,
            target_exclude: TurnCalc.added_ids(extras),
            # D72 Stop 6e §1 (Matt, 2026-12-23): the header's calc (OG, Effective OG, IBU, SRM,
            # ABV) and each hop's Calc are the turn as planned: its Changes and added lines, the
            # lots drawn on a checked line, else the expected lot (open or finished: gap 32).
            # This replaces Stop 6b's header at the recipe; the turn screen's Recipe expected
            # row stays the recipe.
            input: &TurnCalc.with_drawn(&1, turn),
            # D72 Stop 6b gap 14: the steps' targets, the water and the kettle fill stay the
            # recipe's: not moved by a Change… "this turn".
            recipe: recipe_view(batch, turn, extras),
            # D72 Stop 6d gap 29: at the recipe's lots, never the lots drawn (finished turns too).
            recipe_input: &TurnCalc.with_recipe_lots(&1, turn),
            # D72 7093: the weight the Pitch form and the turn screen show. Stop 6b gap 16: named
            # by what will be pitched (the planned source's strain) and where from, as the turn says.
            pitch: pitch_target(TurnPitches.planned(batch, turn))
          )

        sheet =
          if turn.id && BrewTurn.started?(turn),
            do: fill(sheet, batch, turn),
            else: add_rows(sheet, %{})

        %{
          sheet: sheet,
          version_id: version.id,
          version_label: BatchRecipe.label(version),
          recipe_less: false
        }
    end
  end

  ## Filling in

  defp fill(sheet, batch, turn) do
    {_read, lines, salts} = BrewDay.turn_lines(batch, turn)
    readings = TurnCalc.readings(turn.id)
    by_id = Map.new(lines, &{&1.id, &1})

    calc =
      if BrewTurn.started?(turn),
        do: TurnCalc.build(batch, turn, lines, readings, summary: true),
        else: %{hops: %{}, targets: nil}

    hops = Map.get(calc, :hops) || %{}
    turn = Repo.preload(turn, [:started_by, :holder])
    pitches = Enum.filter(TurnPitches.for_batch(batch.id), &(&1.brew_turn_id == turn.id))
    values = Map.new(readings, fn {k, r} -> {k, value_text(k, r) |> next_day(r, turn)} end)
    any_hop? = Enum.any?(lines, &(&1.section == "hop_brew_day" and &1.check))

    sheet
    |> Map.update!(:header, fn h ->
      Map.merge(h, %{
        batch_number: Batches.number_label(batch, Batches.p_numbers()),
        date: turn.brew_date && Calendar.strftime(turn.brew_date, "%-m/%-d/%Y"),
        brewer: name(turn.started_by || turn.holder),
        ibu_actual: if(any_hop? && calc.targets, do: fixed(calc.targets.ibu_turn, 1))
      })
    end)
    |> Map.update!(:grist, fn rows -> Enum.map(rows, &fill_line(&1, by_id, nil)) end)
    |> then(&Map.put(&1, :total_grist, total_grist(&1.grist, by_id, &1.total_grist)))
    |> Map.update!(:hops, fn rows -> Enum.map(rows, &fill_line(&1, by_id, hops)) end)
    |> then(&Map.put(&1, :hop_total_lb, hop_total(&1.hops, by_id, &1[:hop_total_lb])))
    |> Map.update!(:additions, fn rows -> Enum.map(rows, &fill_addition(&1, by_id)) end)
    |> Map.update!(:salts, fn rows -> Enum.map(rows, &fill_salt(&1, salts)) end)
    |> Map.put(:kettle_fill, fill_bbls(sheet.kettle_fill, readings))
    |> Map.put(:kettle_fill_values, kettle_fill_values(sheet.kettle_fill, readings, values))
    |> Map.put(:turn_notes, turn.notes)
    |> Map.put(:recorded, true)
    |> add_rows(values)
    |> Map.update!(:steps, fn steps ->
      steps
      |> Enum.map(&fill_step(&1, values, by_id))
      |> add_pitch(pitches)
    end)
  end

  # Matt (LEAD 3): a recipe-less turn's lines (all added on brew day) as the
  # sheet's grist, hop and addition rows, planned amounts in the Lb/Amount
  # cells; `fill/3` then puts in what was used.
  defp with_added_lines(sheet, batch, turn) do
    {_read, lines, _salts} = BrewDay.turn_lines(batch, turn)
    amount = fn l -> l.planned && plain(Decimal.to_float(l.planned), 4) end
    lb = fn l -> l.planned && fixed(Decimal.to_float(l.planned), 1) end

    %{
      sheet
      | grist:
          for(
            l <- lines,
            l.section == "grist",
            do: %{line_id: l.id, malt: BrewDay.line_name(l), lot: nil, lb: lb.(l), extract: nil}
          ),
        hops:
          for(
            l <- lines,
            l.section in ["hop_brew_day", "hop_dry"],
            do: %{
              line_id: l.id,
              lot: nil,
              hop: hop_name(l),
              hop_form: Map.get(l, :form) && BrewLog.short_form(l.form),
              lb: lb.(l),
              when: use_word(l)
            }
          ),
        additions:
          for(
            l <- lines,
            l.section in ["sugar", "process_aid", "spice"],
            do: %{
              line_id: l.id,
              item: BrewDay.line_name(l),
              unit: l.unit,
              amount: amount.(l),
              when: BrewLog.addition_when(l) || use_word(l)
            }
          ),
        total_grist:
          lines
          |> Enum.filter(&(&1.section == "grist" and &1.planned))
          |> Enum.map(&Decimal.to_float(&1.planned))
          |> then(fn
            [] -> nil
            lbs -> fixed(Enum.sum(lbs), 1)
          end)
    }
  end

  # D72 Stop 6e lead decisions 1: the short form on the sheet ("Citra T90").
  defp hop_name(%{ingredient_name: name, form: form}) when is_binary(name),
    do: BrewLog.hop_name(name, form)

  defp hop_name(l), do: BrewDay.line_name(l)

  defp use_word(%{section: "hop_dry"}), do: "DH"

  defp use_word(%{use: "boil", minutes: %Decimal{} = m}),
    do: "#{plain(Decimal.to_float(m), 1)} min"

  defp use_word(%{use: use}) when is_binary(use),
    do: use |> String.replace("_", " ") |> String.capitalize()

  defp use_word(_), do: nil

  # A grist or hop row: the lots drawn and the lb used, a hop's actual IBU.
  defp fill_line(%{line_id: id} = row, by_id, hops) do
    case by_id[id] do
      %{check: %{} = check} = line ->
        used = used(check, line)
        alpha = if hops, do: get_in(hops, [id, :alpha])

        # D72 Stop 6e lead decisions 1: no "AA" (the header says it).
        lot_text =
          [lot_numbers(check), alpha && "#{fixed(alpha, 1)}%"]
          |> Enum.reject(&(&1 in [nil, ""]))
          |> Enum.join(" · ")

        recorded =
          %{
            lot: lot_text,
            lb: used && fixed(Decimal.to_float(used), 1),
            source_needed:
              Decimal.gt?(check.source_needed || Decimal.new(0), 0) &&
                fixed(Decimal.to_float(check.source_needed), 1)
          }
          |> then(fn r ->
            if hops, do: Map.put(r, :ibu, fixed(get_in(hops, [id, :ibu]), 1)), else: r
          end)

        Map.put(row, :recorded, recorded)

      _ ->
        Map.put(row, :recorded, nil)
    end
  end

  defp fill_line(row, _by_id, _hops), do: Map.put(row, :recorded, nil)

  defp fill_addition(%{line_id: id} = row, by_id) do
    case by_id[id] do
      %{check: %{} = check} = line ->
        used = used(check, line)
        Map.put(row, :recorded, %{amount: used && amount_text(used, line)})

      _ ->
        Map.put(row, :recorded, nil)
    end
  end

  defp fill_addition(row, _by_id), do: Map.put(row, :recorded, nil)

  # D72 Stop 6e §5: a sugar's amount used reads as its plan does (lb, at least 1
  # decimal: "22.0 (plan 20.0)"); every other addition as typed ("16", "0.25").
  defp amount_text(used, %{section: "sugar"}), do: fixed(Decimal.to_float(used), places(used))
  defp amount_text(used, _line), do: plain(Decimal.to_float(used), 4)

  defp places(%Decimal{exp: e}), do: max(1, min(4, -e))

  # D72 Stop 6e gap 33: a salt row's amounts checked, by step (`recorded`:
  # `%{"mash" => "2.5"}`, in oz), as the other tables show what went in.
  defp fill_salt(%{salt_id: id} = row, salts) do
    recorded =
      for s <- salts,
          s.salt_id == id,
          %{} = check <- [s.check],
          into: %{} do
        oz = NeedInput.convert(check.amount, check.unit || "oz", "oz") || check.amount
        {s.salt_part, oz && fixed(Decimal.to_float(oz), places(oz))}
      end

    Map.put(row, :recorded, recorded)
  end

  defp fill_salt(row, _salts), do: Map.put(row, :recorded, %{})

  # A steps row: each key's recorded value; an addition's row the amount used.
  defp fill_step(%{keys: keys} = row, values, _by_id) when is_list(keys),
    do: Map.put(row, :values, Enum.map(keys, &values[&1]))

  defp fill_step(row, _values, _by_id), do: Map.put(row, :values, [nil])

  # D72 Stop 6c gap 23: the total follows the rows: what went in where a line
  # is checked, the plan where it isn't. A row whose line isn't on the turn
  # keeps the sheet's own total.
  defp total_grist([], _by_id, total), do: total

  defp total_grist(rows, by_id, total) do
    lbs =
      for %{line_id: id} <- rows do
        case by_id[id] do
          %{check: %{} = check} = line ->
            in_lb(used(check, line), line.unit)

          %{planned: %Decimal{} = planned} = line ->
            in_lb(planned, line.unit)

          _ ->
            nil
        end
      end

    if Enum.any?(lbs, &is_nil/1),
      do: total,
      else: lbs |> Enum.map(&Decimal.to_float/1) |> Enum.sum() |> fixed(1)
  end

  # D72 Stop 6e §4: the hops' Totals Lb, by the Total grist rule (used where
  # checked, the plan where not), dry hops included.
  defp hop_total([], _by_id, total), do: total

  defp hop_total(rows, by_id, total) do
    lbs =
      for %{line_id: id} <- rows do
        case by_id[id] do
          %{check: %{} = check} = line -> in_lb(used(check, line), "lb")
          %{planned: %Decimal{} = planned} = line -> in_lb(planned, line.unit)
          _ -> nil
        end
      end

    if Enum.any?(lbs, &is_nil/1),
      do: total,
      else:
        lbs
        |> Enum.map(&Decimal.to_float/1)
        |> Enum.sum()
        |> fixed(BrewLog.text_places(Enum.map(rows, &(get_in(&1, [:recorded, :lb]) || &1.lb))))
  end

  defp in_lb(amount, unit), do: NeedInput.convert(amount, unit || "lb", "lb") || amount

  # The check's amount in the line's unit (hops and sugar in lb).
  defp used(check, line) do
    unit = if line.section in ["hop_brew_day", "sugar"], do: "lb", else: line.unit
    NeedInput.convert(check.amount, check.unit, unit) || check.amount
  end

  defp lot_numbers(check) do
    check.movements
    |> Enum.map(&(&1.lot && &1.lot.lot_number))
    |> Enum.reject(&is_nil/1)
    |> Enum.uniq()
    |> Enum.join(", ")
  end

  ## D66's rows

  # End-of-boil gravity / pH after the flame-out kettle volume, and the
  # knockout volume after knockout end (blank or filled).
  defp add_rows(sheet, values) do
    Map.update!(sheet, :steps, fn steps ->
      Enum.flat_map(steps, fn
        %{keys: ["kettle_volume"]} = row ->
          [
            row,
            step_row(
              ["flame_out_gravity", "post_boil_ph"],
              "End-of-boil gravity / pH",
              true,
              values
            )
          ]

        %{keys: ["knockout_end"]} = row ->
          [row, step_row(["knockout_volume"], "Knockout vol", false, values)]

        row ->
          [row]
      end)
    end)
  end

  defp step_row(keys, label, split, values) do
    row = %{kind: "reading", label: label, target: nil, split: split, keys: keys}
    if values == %{}, do: row, else: Map.put(row, :values, Enum.map(keys, &values[&1]))
  end

  defp recipe_view(batch, turn, extras) do
    overridden? =
      Enum.any?(Map.values(extras[:lines] || %{}), &(Map.get(&1, :overridden, []) != []))

    case overridden? && BatchCopy.view(batch, turn: turn.turn_number, overrides: false) do
      {%RockcutApi.Recipes.Version{} = v, _} -> v
      _ -> nil
    end
  end

  defp pitch_target({:weight, _, %{brink: brink} = info} = planned),
    do: %{text: "#{Ledger.pitch_text(planned)} from #{brink}", name: info[:strain]}

  defp pitch_target({:units, _, %{lot: lot} = info} = planned),
    do: %{text: "#{Ledger.pitch_text(planned)} from #{lot}", name: info[:strain]}

  defp pitch_target(planned), do: %{text: Ledger.pitch_text(planned), name: nil}

  defp add_pitch(steps, []), do: steps

  defp add_pitch(steps, pitches) do
    text = pitches |> Enum.map(&pitch_text/1) |> Enum.join("; ")

    row = %{
      kind: "reading",
      label: "Pitched",
      target: nil,
      split: false,
      keys: nil,
      values: [text]
    }

    case Enum.find_index(steps, &(&1[:keys] == ["pitch"])) do
      nil -> steps ++ [row]
      i -> List.insert_at(steps, i + 1, row)
    end
  end

  defp pitch_text(p) do
    j = TurnPitches.pitch_json(p)

    amount =
      cond do
        j.lb ->
          "#{plain(Decimal.to_float(j.lb), 1)} lb"

        j.quantity ->
          "#{j.quantity} #{RockcutApi.Ingredients.Catalog.count_unit(j.quantity, j.unit || "each")}"

        true ->
          nil
      end

    from =
      case j.source do
        "brink" -> j.brink
        "lot" -> j.lot_number && "lot #{j.lot_number}"
        _ -> "Yeast source needed"
      end

    [amount, j.strain, from] |> Enum.reject(&is_nil/1) |> Enum.join(" · ")
  end

  ## Kettle fill (L11)

  defp fill_bbls(bbls, readings) do
    recorded =
      for key <- Map.keys(readings),
          [_, n] <- [Regex.run(~r/\Afill_(\d+)_/, key) || [nil, nil]],
          n,
          do: String.to_integer(n)

    preboil =
      case readings["preboil_volume"] do
        %{value: %Decimal{} = v} -> BrewLog.kettle_fill_bbls(Decimal.to_float(v))
        _ -> []
      end

    (bbls ++ recorded ++ preboil) |> Enum.uniq() |> Enum.sort()
  end

  defp kettle_fill_values(bbls, readings, values) do
    for b <- fill_bbls(bbls, readings), into: %{} do
      {to_string(b),
       Enum.map(
         # D72 Stop 6e §6: gravity first, pH second (G-grav, G-pH, K-grav, K-pH).
         ~w(grant_gravity grant_ph kettle_gravity kettle_ph),
         &values["fill_#{b}_#{&1}"]
       )}
    end
  end

  ## Values as the sheet prints them

  # D73 §4.2 (L5): a time on the day after the brew date: "00:50 +1".
  defp next_day(text, %{at: %DateTime{} = at}, %BrewTurn{brew_date: %Date{} = brewed}) do
    case Date.diff(TurnTimes.date(at), brewed) do
      n when n > 0 -> "#{text} +#{n}"
      _ -> text
    end
  end

  defp next_day(text, _reading, _turn), do: text

  defp value_text(key, reading) do
    case BrewLog.reading_spec(key) do
      {:ok, %{kind: :time}} ->
        reading.at && TurnTimes.clock_text(reading.at)

      {:ok, %{kind: kind}} ->
        reading.value &&
          number_text(
            kind,
            Decimal.to_float(reading.value),
            key,
            Map.get(reading, :decimals),
            Map.get(reading, :typed_unit)
          )

      _ ->
        nil
    end
  end

  # D72 Stop 6b gap 12: typed in SG, it prints in SG as typed ("1.0577 SG"), in the fill rows too.
  defp number_text(:gravity, v, _key, decimals, "sg"),
    do: "#{fixed(v, if(is_integer(decimals), do: max(decimals, 3), else: 3))} SG"

  defp number_text(kind, v, key, decimals, _typed), do: number_text(kind, v, key, decimals)

  # D72 7098: °P with the decimals typed (else one, as before).
  defp number_text(kind, v, key, decimals) when kind == :gravity do
    places = if is_integer(decimals), do: decimals, else: 1

    case key do
      "fill_" <> _ -> fixed(Calc.plato(v), places)
      _ -> "#{fixed(Calc.plato(v), places)} °P"
    end
  end

  defp number_text(kind, v, key, _decimals), do: number_text(kind, v, key)

  defp number_text(:temp, v, _key), do: "#{plain(v, 1)} °F"
  defp number_text(:ph, v, _key), do: fixed(v, 2)
  defp number_text(:volume, v, _key), do: "#{fixed(v, 2)} bbl"

  defp name(%{name: n}), do: n
  defp name(_), do: nil

  defp fixed(nil, _), do: nil
  # D72 Stop 6b gap 17: grouped ("2,610").
  defp fixed(n, places),
    do: :erlang.float_to_binary(n * 1.0, decimals: places) |> NumberText.group()

  defp plain(n, places) do
    t = :erlang.float_to_binary(Float.round(n * 1.0, places), decimals: places)
    t = if t =~ ".", do: t |> String.trim_trailing("0") |> String.trim_trailing("."), else: t
    NumberText.group(t)
  end
end
