defmodule RockcutApi.Fermentation.BatchSection do
  @moduledoc """
  D69 Stop 6 (spec §9, decisions 33, 34, 36; L16; lead decisions 5_2 #1):
  what the batch page shows of fermentation, from the same reads as the
  Fermentation screen (`Fermentation.Screen`, `Fermentation.Og`), so the
  two never disagree.

    * `summary`: the Summary's fermentation fields. **OG, eOG and volume**
      from the OG ledger (`og_reason` when the OG is "—": "Turn 2 has no
      knockout gravity"); **Phase** (the Gantt's, with the day); **FG** and
      **ABV** from Set FG, else the latest reading's (`fg_latest`);
      **Attenuation** (the FG's, else the latest reading's); **Next** (the
      steps due today, then the next one). D73: the ABV is the actual one
      (`abv_source` `recorded` / `calculated` / `latest`), and `listed_abv` with
      its `listed_abv_source`, `_text`, `_flag`, and `_accepted`.
    * `fermentation`: the Fermentation section after Turns: `state`
      (`not_yet` before Brew day is checked off, `fermenting`, `packaged`:
      read-only), the phase and "day N of M", the latest reading, the FG
      and the expected FG, what's due (steps and lines due or overdue), and
      one line of counts per stage.
    * `og_ledger`: the ledger as the Targets' OG note shows it (the Summary
      OG cell opens it).
    * `typed`: Edit Batch's old typed values (L16), only those set.
  """
  import Ecto.Query

  alias RockcutApi.{Repo, Tasks}
  alias RockcutApi.Brewing.Batch
  alias RockcutApi.Fermentation.{Abv, Lines, Og, Screen}
  alias RockcutApi.Production.{BatchPage, Phase, Step, Steps}

  @typed ~w(actual_og actual_fg actual_abv actual_volume ferm_start_date ferm_end_date ferm_temp)a

  @doc """
  The batch page's fermentation parts for `batch` (`page`: its own
  `BatchPage`, reused for a batch that isn't a split part).
  """
  def build(%Batch{} = batch, page, today \\ Tasks.today()) do
    root = Lines.root(batch)
    root_page = if root.id == batch.id, do: page, else: BatchPage.build(root)
    screen = Screen.build(batch, today, page: root_page, lots: false)
    ledger = Map.get(screen, :ledger) || Og.ledger(batch, root_page)
    own = own_steps(batch)
    phase = phase(screen, batch, today)
    readings = Map.get(screen, :readings, [])
    latest = readings |> Enum.filter(& &1.gravity_plato) |> List.last()
    latest_any = List.last(readings)

    %{
      summary: summary(batch, screen, ledger, phase, latest, own, today),
      fermentation: section(batch, screen, phase, latest_any, own),
      og_ledger: Og.json(ledger),
      typed: typed(batch)
    }
  end

  ## The Summary

  defp summary(batch, screen, ledger, phase, latest, own, today) do
    fg = fg(batch, ledger, latest)
    abv = Abv.shown(batch, latest && latest.abv)
    listed = Abv.listed_of(batch)

    %{
      og: ledger.og,
      og_sg: ledger.og && RockcutApi.Recipes.Calc.sg(ledger.og),
      og_measured: ledger.og != nil and ledger.measured,
      og_turns: ledger.turns,
      og_reason: Og.og_reason(ledger),
      blended_turns: if(ledger.og, do: length(ledger.turns), else: 0),
      eog: ledger.eog,
      eog_additions: ledger.additions,
      # DEV fix 3 (gap 1): checked fermentables with no extract set.
      eog_no_extract: RockcutApi.Fermentation.Screen.no_extract_json(ledger),
      volume: ledger.volume,
      phase: phase,
      day: screen.day,
      fg: fg.fg,
      fg_typed_unit: fg.typed_unit,
      fg_typed_text: fg.typed_text,
      abv: abv.value,
      abv_source: abv.source,
      listed_abv: listed.value,
      listed_abv_source: listed.source,
      listed_abv_text: listed.text,
      listed_abv_flag: listed.flag,
      listed_abv_accepted: listed.accepted,
      listed_abv_accepted_text: Abv.accepted_text(batch, listed),
      # QA fix 1 (GAP 6): the FG box's "ABV now" on the Summary too.
      abv_now: screen |> Map.get(:fg) |> then(&(&1 && &1.abv_now)),
      attenuation: fg.attenuation,
      fg_latest: fg.latest,
      next: next(screen, own, today)
    }
  end

  # The FG from Set FG; else the latest reading's, marked latest. The
  # attenuation is the FG's on the eOG its ABV used, else the latest's.
  defp fg(%Batch{fg_plato: %Decimal{} = fg} = batch, ledger, _latest) do
    plato = Decimal.to_float(fg)

    # L12 as amended (QA fix 1): the ABV was stored on the eOG in force when FG was set.
    at = batch.fg_set_at

    %{
      fg: plato,
      typed_unit: batch.fg_typed_unit,
      typed_text: batch.fg_typed_text,
      attenuation: Og.attenuation(Og.eog_at(ledger, at), plato),
      latest: false
    }
  end

  defp fg(_batch, _ledger, nil),
    do: %{fg: nil, typed_unit: nil, typed_text: nil, attenuation: nil, latest: false}

  defp fg(_batch, _ledger, r) do
    %{
      fg: Decimal.to_float(Decimal.new(r.gravity_plato)),
      typed_unit: r.typed_unit,
      typed_text: r.typed_text,
      attenuation: r.attenuation,
      latest: true
    }
  end

  # Next: the steps due today ("FDH today"), then the next one after today.
  # Fermenting: the screen's day stages and NEXT; before that, the batch's
  # own steps (Brew day included).
  defp next(%{available: true, steps: steps} = screen, _own, _today) do
    today = for s <- steps, s.state == "due", do: %{name: title(s), due_on: s.due_on, today: true}

    later =
      if screen.next, do: [%{name: title(screen.next), due_on: screen.next.due_on, today: false}]

    today ++ (later || [])
  end

  defp next(_screen, own, today) do
    open = Enum.filter(own, &(is_nil(&1.done_on) and not Step.marker?(&1)))
    due = for s <- open, Date.compare(s.due_on, today) == :eq, do: item(s, true)

    later =
      open
      |> Enum.filter(&(Date.compare(&1.due_on, today) == :gt))
      |> Enum.min_by(&{Date.to_gregorian_days(&1.due_on), &1.position, &1.id}, fn -> nil end)

    due ++ if(later, do: [item(later, false)], else: [])
  end

  defp item(s, today?), do: %{name: Steps.name(s), due_on: s.due_on, today: today?}

  # The screen's name for a step: a Set temp that starts a phase by the phase ("Crash").
  defp title(%{behavior: "set_temp", phase: phase}) when is_binary(phase), do: phase
  defp title(s), do: s.name

  ## The section

  defp section(batch, screen, phase, latest, own) do
    state =
      cond do
        not screen.available -> "not_yet"
        screen.read_only -> "packaged"
        true -> "fermenting"
      end

    if state == "not_yet" do
      %{state: state}
    else
      lines = Map.get(screen, :lines, [])
      steps = Map.get(screen, :steps, [])
      due = &(&1.state in ["due", "overdue"])

      %{
        state: state,
        phase: phase,
        day: screen.day,
        of_days: of_days(own, screen.batch.brewed_on),
        latest_reading:
          latest &&
            Map.take(
              latest,
              ~w(id date time day gravity_plato typed_unit typed_text temp_f ph abv attenuation)a
            ),
        fg: Map.get(screen, :fg) && Map.drop(screen.fg, [:history]),
        expected_fg: Map.get(screen, :expected_fg),
        due_steps: if(state == "fermenting", do: Enum.filter(steps, due), else: []),
        due_lines:
          if(state == "fermenting",
            do: lines |> Enum.filter(due) |> Enum.map(&Map.drop(&1, [:draws])),
            else: []
          ),
        counts: counts(batch, screen, lines)
      }
    end
  end

  # The planned length: the first brew day to the batch's last step.
  defp of_days(_own, nil), do: nil

  defp of_days(own, brew_on) do
    case own
         |> Enum.reject(&Step.marker?/1)
         |> Enum.map(& &1.due_on)
         |> Enum.max(Date, fn -> nil end) do
      nil -> nil
      last -> max(Date.diff(last, brew_on), 0)
    end
  end

  # One line per stage: addition days done, readings, pitches, plug dumps and harvests.
  defp counts(_batch, screen, lines) do
    days = Enum.group_by(lines, & &1.day)
    yeast = Map.get(screen, :yeast) || %{pitches: [], added: [], steps: []}
    by = fn behavior -> Enum.filter(yeast.steps, &(&1.behavior == behavior)) end
    done = fn list -> Enum.count(list, &(&1.state == "done")) end

    %{
      addition_days: map_size(days),
      addition_days_done: Enum.count(days, fn {_, ls} -> Enum.all?(ls, & &1.check) end),
      readings: Enum.count(Map.get(screen, :readings, []), & &1.gravity_plato),
      pitches: length(yeast.pitches) + length(yeast.added),
      plug_dumps: length(by.("plug_dump")),
      plug_dumps_done: done.(by.("plug_dump")),
      harvests: length(by.("yeast_harvest")),
      harvests_done: done.(by.("yeast_harvest"))
    }
  end

  ## The phase

  defp phase(%{phase: %{name: name}}, _batch, _today), do: name
  defp phase(%{available: true}, _batch, _today), do: nil

  defp phase(_screen, batch, today) do
    case Screen.phase_id(batch, today) do
      nil -> nil
      id -> Repo.one(from(p in Phase, where: p.id == ^id, select: p.name))
    end
  end

  defp own_steps(batch) do
    Repo.all(
      from(s in Step,
        where: s.batch_id == ^batch.id,
        order_by: [s.due_on, s.position, s.id],
        preload: :step_type
      )
    )
  end

  ## Typed before D69 (L16)

  defp typed(batch) do
    for f <- @typed, v = Map.get(batch, f), not is_nil(v), into: %{}, do: {f, v}
  end
end
