defmodule RockcutApi.Fermentation.Og do
  @moduledoc """
  D69 §6.2, §7 (decisions 11–13, 16, 19–20; L12): the batch's **OG and
  eOG** and the ABV and attenuation of a reading on the eOG in force then.

  `compute/1` is pure (no Repo, no clock; floats, °P, nothing rounded);
  `Fermentation.OgInput` gathers its input. `ledger/2` is the one entry the
  callers use (the screen, the readings read, Set FG): input, then compute.

    * **OG** (decision 20): each brewed turn's measured knockout gravity
      and volume blended by extract, "as if nothing had fermented" (a
      gravity measured in the tank later never replaces it). A turn joins
      the blend at its knockout time (a turn added during fermentation, a
      double brew into a tank already fermenting, lowers the OG from then
      on). A turn brewed with no knockout gravity leaves the OG unknown
      from its knockout on.
    * **eOG**: the OG plus the extract of each checked fermentable addition
      (sugar and fruit, `Recipes.Calc.extract_lb/2`), from its Added at; by
      weight, as Calc's eOG counts the fermenter sugars (the addition's lb
      joins the wort's).
    * **A split part** (L13): its parent's turns (the gravity is the
      tank's), its own additions scaled to the whole tank (`share`), and
      its share of the volume. Lead decisions 5_2 #4: the parent's
      additions up to the split (`whole_tank: true`, already the whole
      tank's) count too, so the part's eOG starts from the parent's eOG at
      the split, then its own additions.

  Input:

      %{turns: [%{turn, at, plato, typed_unit, volume, gravity_measured,
                  volume_measured}],          # plato nil: no knockout gravity
        additions: [%{check_id, key, name, at, day, amount, unit, lb,
                      kind, extract_pct, brix, whole_tank}],  # whole_tank: the parent's, before the split
        share}                                # 1.0 unless a split part

  Output (`ledger`): `og`, `eog`, `volume` (bbl in the fermenter, the
  part's share), `turns` (the turn numbers blended), `measured` (every
  blended turn's gravity measured), `additions` (`[%{name, day, amount, unit}]`, those
  in the eOG), `timeline` (each change, oldest first: `at`, `og`, `eog`,
  `volume`, `cause` `%{kind: "turn", turn}` or `%{kind: "addition", name,
  day, check_id}`) and `rows` / `blend` / `eog_row`: the ledger table
  (each turn's knockout and each addition: gravity, volume, lb and
  extract; the blend; the eOG with its additions) for the batch page's
  Summary and the Targets OG note.
  """

  alias RockcutApi.Brewing.Batch
  alias RockcutApi.Fermentation.OgInput
  alias RockcutApi.Recipes.{Calc, Ledger}

  @gal_per_bbl 31
  @lb_per_gal 8.3304

  @doc "The batch's ledger (`OgInput.build/2`, then `compute/1`). `page` is its `BatchPage` when the caller has it."
  def ledger(%Batch{} = batch, page \\ nil), do: batch |> OgInput.build(page) |> compute()

  @doc "The ledger from its input (see the moduledoc). Pure."
  def compute(input) do
    share = num(Map.get(input, :share)) || 1.0
    share = if share > 0, do: share, else: 1.0

    turns = Enum.map(Map.get(input, :turns, []), &turn_row/1)
    rows = Enum.map(Map.get(input, :additions, []), &addition_row(&1, share))
    # DEV fix 3 (gap 1): an addition whose extract (fruit: Brix) isn't set is
    # unknown, not zero: it adds neither extract nor weight, so the eOG
    # stays; `no_extract` names it for the screen, the Targets and the Log.
    {additions, unknown} = Enum.split_with(rows, & &1.extract_known)

    events =
      (Enum.map(turns, &{:turn, &1}) ++ Enum.map(additions, &{:addition, &1}))
      |> Enum.with_index()
      |> Enum.sort_by(fn {{kind, r}, i} ->
        {sort_at(r.at), if(kind == :turn, do: 0, else: 1), i}
      end)
      |> Enum.map(&elem(&1, 0))

    start = %{e: 0.0, m: 0.0, vol: 0.0, add_e: 0.0, add_lb: 0.0, known: true, turns: [], adds: []}

    {state, timeline} =
      Enum.reduce(events, {start, []}, fn event, {s, tl} ->
        s = step(s, event)
        entry = Map.merge(%{at: elem(event, 1).at, cause: cause(event)}, values(s, share))
        {s, [entry | tl]}
      end)

    now = values(state, share)
    blended = Enum.filter(turns, &(&1.turn in state.turns))
    counted = Enum.filter(additions, &(&1.check_id in state.adds))

    %{
      og: now.og,
      eog: now.eog,
      volume: now.volume,
      turns: Enum.sort(state.turns),
      measured: blended != [] and Enum.all?(blended, & &1.gravity_measured),
      additions: Enum.map(counted, &Map.take(&1, [:name, :day, :amount, :unit])),
      no_extract:
        Enum.map(
          unknown,
          &Map.take(&1, [
            :check_id,
            :group_key,
            :product_id,
            :kind,
            :name,
            :at,
            :day,
            :amount,
            :unit
          ])
        ),
      timeline: Enum.reverse(timeline),
      rows: Enum.map(events, fn {kind, r} -> Map.put(r, :kind, to_string(kind)) end),
      blend:
        now.og &&
          %{plato: now.og, volume: now.volume, extract: state.e * share, turns: length(blended)},
      eog_row:
        if now.eog && counted != [] do
          %{
            plato: now.eog,
            extract: (state.e + state.add_e) * share,
            added_extract: state.add_e * share,
            added_lb: state.add_lb * share
          }
        end
    }
  end

  @doc """
  The ledger as the API sends it (the screen's `og_ledger`, the batch
  page's Summary → OG in Stop 6): `og`, `eog`, `volume`, `turns`,
  `measured`, `additions`, `rows` (oldest first; a turn's `turn`, `plato`,
  `typed_unit`, `volume`, `extract`, `gravity_measured`, `volume_measured`;
  an addition's `name`, `day`, `amount`, `unit`, `lb`, `extract`; each with
  `at` and its Colorado `date` and `time`), `blend` (`plato`, `volume`,
  `extract`, `turns`), `eog_row` (`plato`, `extract`, `added_extract`,
  `added_lb`; nil with no addition) and `timeline` (`at`, `og`, `eog`,
  `volume`, `cause`). Gravities in °P, extract and lb in lb, volume in bbl.
  """
  def json(ledger, zone \\ RockcutApi.Scheduling.Recurrence.zone()) do
    ledger
    |> Map.take([
      :og,
      :eog,
      :volume,
      :turns,
      :measured,
      :additions,
      :blend,
      :eog_row,
      :timeline,
      :no_extract
    ])
    |> Map.put(:rows, Enum.map(ledger.rows, &row_json(&1, zone)))
  end

  defp row_json(%{kind: "turn"} = r, zone) do
    r
    |> Map.take([
      :kind,
      :turn,
      :at,
      :plato,
      :typed_unit,
      :volume,
      :extract,
      :gravity_measured,
      :volume_measured
    ])
    |> Map.merge(local(r.at, zone))
    |> then(&if(Map.get(r, :timed, true), do: &1, else: %{&1 | time: nil}))
  end

  defp row_json(r, zone) do
    r
    |> Map.take([
      :kind,
      :check_id,
      :key,
      :name,
      :at,
      :day,
      :amount,
      :unit,
      :lb,
      :extract,
      :before_split
    ])
    |> Map.merge(local(r.at, zone))
  end

  defp local(nil, _zone), do: %{date: nil, time: nil}

  defp local(%DateTime{} = at, zone) do
    l = DateTime.shift_zone!(at, zone)
    %{date: DateTime.to_date(l), time: Calendar.strftime(l, "%H:%M")}
  end

  @doc """
  The eOG in force at `at` (°P, float; nil when unknown): the timeline's
  last change at or before `at`; nil before the first knockout. `at` nil
  is the latest.
  """
  def eog_at(%{eog: eog}, nil), do: eog

  def eog_at(%{timeline: timeline}, %DateTime{} = at) do
    timeline
    |> Enum.take_while(&(&1.at != nil and DateTime.compare(&1.at, at) != :gt))
    |> List.last()
    |> case do
      nil -> nil
      entry -> entry.eog
    end
  end

  def eog_at(_ledger, _at), do: nil

  # Lead decisions 5_2 #1: an OG of "—" says why, never an expected stand-in.
  @doc "Why the OG is unknown (\"Turn 2 has no knockout gravity\"), nil when it's known or nothing is brewed."
  def og_reason(%{og: og}) when not is_nil(og), do: nil

  def og_reason(ledger) do
    # authz-boundary: data invariant
    case for(r <- ledger.rows, r.kind == "turn", is_nil(r.plato), do: r.turn) do
      [] -> nil
      [one] -> "Turn #{one} has no knockout gravity"
      many -> "Turns #{join(many)} have no knockout gravity"
    end
  end

  defp join([a, b]), do: "#{a} and #{b}"
  defp join(list), do: Enum.join(Enum.drop(list, -1), ", ") <> ", and #{List.last(list)}"

  @doc "ABV (%) from the eOG and a gravity (°P), `Recipes.Calc.abv/2`, 1 decimal; nil without both."
  # QA fix 1 (GAP 5): a gravity above the eOG gives no ABV (never a negative one).
  def abv(eog, fg) when is_number(eog) and is_number(fg) and eog > 0 and fg <= eog,
    do: Float.round(Calc.abv(eog, fg), 1)

  def abv(_eog, _fg), do: nil

  @doc "% attenuation, 1 − gravity ÷ eOG (°P), a whole % (decision 13); nil without both."
  def attenuation(eog, g) when is_number(eog) and is_number(g) and eog > 0 and g <= eog,
    do: round((1 - g / eog) * 100)

  def attenuation(_eog, _g), do: nil

  ## Rows

  defp turn_row(t) do
    plato = num(t[:plato])
    volume = num(t[:volume])
    known = is_number(plato) and is_number(volume) and volume > 0

    %{
      turn: t.turn,
      at: t[:at],
      # QA fix 4 gap 27: false when no knockout time was typed (`at` is the
      # start of its brew day): the date shows without a time.
      timed: Map.get(t, :timed, true),
      plato: plato,
      typed_unit: t[:typed_unit],
      volume: volume,
      gravity_measured: Map.get(t, :gravity_measured, plato != nil),
      volume_measured: Map.get(t, :volume_measured, false),
      extract: if(known, do: Ledger.extract_of(plato, volume)),
      mass: if(known, do: volume * @gal_per_bbl * @lb_per_gal * Calc.sg(plato))
    }
  end

  # An addition's extract by Calc's rule (sugar lb × extract %, fruit lb ×
  # Brix ÷ 100); a part's scaled to the whole tank (÷ share) in the sums,
  # but not its parent's from before the split (already the whole tank's).
  defp addition_row(a, share) do
    lb = num(a[:lb])
    known = extract_known?(a)

    extract =
      if lb,
        do:
          Calc.extract_lb(
            %{
              section: "sugar",
              lb: lb,
              kind: a[:kind],
              extract_pct: a[:extract_pct],
              brix: a[:brix]
            },
            0
          ),
        else: 0.0

    scale = if a[:whole_tank], do: 1.0, else: share

    %{
      check_id: a[:check_id],
      group_key: a[:group_key],
      key: a[:key],
      name: a[:name],
      at: a[:at],
      day: a[:day],
      amount: a[:amount],
      unit: a[:unit],
      lb: lb,
      product_id: a[:product_id],
      kind: a[:kind],
      extract: extract,
      extract_known: known,
      before_split: a[:whole_tank] == true,
      tank_extract: extract / scale,
      tank_lb: (lb || 0.0) / scale
    }
  end

  # A typed 0 counts as typed; nil is unknown (fruit by its Brix, a sugar by its extract %).
  defp extract_known?(%{kind: "fruit"} = a), do: not is_nil(a[:brix])
  defp extract_known?(a), do: not is_nil(a[:extract_pct])

  ## The running blend

  # No knockout gravity: the OG is unknown from here; its volume still counts.
  defp step(s, {:turn, %{extract: nil} = r}),
    do: %{s | known: false, vol: s.vol + (r.volume || 0.0), turns: [r.turn | s.turns]}

  defp step(s, {:turn, r}) do
    %{s | e: s.e + r.extract, m: s.m + r.mass, vol: s.vol + r.volume, turns: [r.turn | s.turns]}
  end

  defp step(s, {:addition, r}) do
    %{
      s
      | add_e: s.add_e + r.tank_extract,
        add_lb: s.add_lb + r.tank_lb,
        adds: [r.check_id | s.adds]
    }
  end

  defp values(%{known: false} = s, share),
    do: %{og: nil, eog: nil, volume: if(s.vol > 0, do: s.vol * share)}

  defp values(%{m: m} = s, share) when m > 0 do
    %{
      og: 100 * s.e / m,
      eog: 100 * (s.e + s.add_e) / (m + s.add_lb),
      volume: s.vol * share
    }
  end

  defp values(_s, _share), do: %{og: nil, eog: nil, volume: nil}

  defp cause({:turn, r}), do: %{kind: "turn", turn: r.turn}

  defp cause({:addition, r}),
    do: %{
      kind: "addition",
      name: r.name,
      day: r.day,
      check_id: r.check_id,
      group_key: r[:group_key]
    }

  defp sort_at(nil), do: {1, 0}
  defp sort_at(%DateTime{} = at), do: {0, DateTime.to_unix(at, :microsecond)}

  defp num(nil), do: nil
  defp num(%Decimal{} = d), do: Decimal.to_float(d)
  defp num(n) when is_integer(n), do: n * 1.0
  defp num(n) when is_float(n), do: n
end
