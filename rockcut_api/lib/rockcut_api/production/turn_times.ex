defmodule RockcutApi.Production.TurnTimes do
  @moduledoc """
  D73 (spec §4.1–4.3, L1, L2): which day a turn's times fall on, and the
  planned time **On schedule** enters. Pure: `now`, the turn's times, its
  time rows, and the minutes are arguments, so every case runs without the
  real clock.

  ## The day rule

  A turn's times fall on its brew date or the day after (`days/2`), in
  Colorado wall-clock time. An HH:MM with no day goes to whichever of the two
  is closest to **the step before it** (`previous/2`, `anchor/2`); a day that
  puts it in the future is never picked, and a tie goes to the brew date. A
  day given with it always wins. Every form (HH:MM, `now`, ISO 8601) is held
  to the two days and to 2 minutes ahead of `now`. The guess itself never
  refuses a time.

  `rockcut-ui/src/lib/turnTimes.ts` mirrors the guess for the day picker; both
  run `test/fixtures/turn_times.json`.

  **Clock changes:** an HH:MM that happens twice (November) is the first of
  the two; one that doesn't happen (March) is the moment the clocks jump
  (03:00). The same as before D73.

  ## Planned times

  `planned/4`: the actual time of the step before + that step's planned
  minutes, over the rows the turn has. Nil when the step before has no time,
  or its minutes aren't known. `planned_added_at/5` is a boil or flame out
  line's, which the Check off dialog of a turn entered later starts from.

  ## Entered later (§4.4)

  A check on such a turn (`entered_later?/1`) may have no Added at, since the
  time it was checked isn't when it went in. `added_at/2` is the one place
  that decides; every reader of a turn check's added time goes through it.
  """
  alias RockcutApi.Brewing.BrewTurn
  alias RockcutApi.Scheduling.Recurrence

  @grace 120
  @max_rests 20

  # The sheet's order (`Recipes.BrewLog`'s steps).
  @order ["mash_in"] ++
           Enum.map(1..@max_rests, &"rest_#{&1}") ++
           ~w(vorlauf lauter_start lauter_end boil flame_out hop_stand whirlpool whirl_rest
              knockout_start knockout_end pitch)

  @doc "Every time key, in the sheet's order."
  def order, do: @order

  ## Days

  @doc "The turn's two days: its brew date and the day after."
  def days(%{} = turn, %DateTime{} = now) do
    first = turn.brew_date || (turn.started_at && date(turn.started_at)) || date(now)
    [first, Date.add(first, 1)]
  end

  @doc "Spec §4.4: Start was pressed on a day after the turn's brew date."
  def entered_later?(%{brew_date: %Date{} = brewed, started_at: %DateTime{} = at}),
    do: Date.compare(date(at), brewed) == :gt

  def entered_later?(_turn), do: false

  @doc """
  When a turn check's line went in: its Added at, else when it was checked,
  else (on a turn entered later) nil: nobody said.
  """
  def added_at(%{added_at: %DateTime{} = at}, _turn), do: at

  def added_at(%{checked_at: checked_at}, turn),
    do: if(entered_later?(turn), do: nil, else: checked_at)

  @doc "The Colorado date of a UTC time."
  def date(%DateTime{} = at), do: at |> local() |> DateTime.to_date()

  @doc "\"Fri 1/8\"."
  def day_text(%Date{} = d), do: Calendar.strftime(d, "%a %-m/%-d")

  @doc "\"23:50\", Colorado."
  def clock_text(%DateTime{} = at), do: at |> local() |> Calendar.strftime("%H:%M")

  @doc "\"23:50\" on the brew date, \"Fri 1/8 00:50\" on another day."
  def text(%DateTime{} = at, brew_date) do
    d = date(at)
    if brew_date in [nil, d], do: clock_text(at), else: "#{day_text(d)} #{clock_text(at)}"
  end

  ## The step before

  @doc "The latest earlier step with a time: `times` is `%{key => %DateTime{}}`. Nil: none."
  def previous(key, times) do
    @order
    |> Enum.take_while(&(&1 != key))
    |> Enum.reverse()
    |> Enum.find_value(&times[&1])
  end

  @doc "What Added at is measured from: the start of the line's stage, else the step before it."
  def anchor(stage, times), do: times[stage] || previous(stage, times)

  @doc """
  The time row that starts a line's stage. A line: its `group`
  (`BrewDay.group/1`) and `use`; a salt: its `salt_part`, and for a kettle
  salt `timing`. First Wort hops go in as the lauter starts.
  """
  def stage(line, timing \\ nil)
  def stage(%{salt_part: "mash"}, _timing), do: "mash_in"
  def stage(%{salt_part: "kettle"}, "flame_out"), do: "flame_out"
  def stage(%{salt_part: part}, _timing) when is_binary(part), do: "lauter_start"
  def stage(%{group: :mash}, _timing), do: "mash_in"
  def stage(%{use: "first_wort"}, _timing), do: "lauter_start"
  def stage(%{group: :flame_out}, _timing), do: "flame_out"
  def stage(%{use: "hop_stand"}, _timing), do: "hop_stand"
  def stage(%{group: :whirlpool}, _timing), do: "whirlpool"
  def stage(_line, _timing), do: "boil"

  ## Resolving a time

  @doc """
  The UTC time for `at` ("now", "HH:MM", or ISO 8601) with `day` (an ISO
  date, or blank for the guess), on `turn`. `anchor` is the step before's time
  (`previous/2`, `anchor/2`), nil when there's none. `{:ok, at}`, or `{:error,
  sentence}` naming `label`.
  """
  def resolve(at, day, turn, anchor, %DateTime{} = now, label) do
    days = days(turn, now)

    case parse(at) do
      :now -> resolve_now(days, now)
      {:clock, time} -> resolve_clock(time, day, days, turn, anchor, now, label)
      {:instant, instant} -> check(instant, days, now, label)
      :error -> {:error, "Enter the time as HH:MM."}
    end
  end

  defp resolve_now(days, now) do
    today = date(now)

    if today in days,
      do: {:ok, now},
      else:
        {:error,
         "Today is #{day_text(today)}, and this turn's times are on #{days_text(days)}. Type the time instead."}
  end

  defp resolve_clock(time, day, days, turn, anchor, now, label) do
    case parse_day(day) do
      nil ->
        days |> guess(time, turn, anchor, now) |> instant(time) |> check(days, now, label)

      %Date{} = d ->
        if d in days, do: d |> instant(time) |> check(days, now, label), else: wrong_day(days)

      :error ->
        wrong_day(days)
    end
  end

  defp wrong_day(days),
    do: {:error, "Pick one of this turn's two days: #{days_text(days)}."}

  # Spec §4.1. Both days in the future: the brew date, which `check/4` refuses.
  defp guess([brewed | _] = days, time, turn, anchor, now) do
    from = anchor || started_on_brew_date(turn, brewed)
    open = Enum.reject(days, &future?(instant(&1, time), now))

    cond do
      open == [] -> brewed
      is_nil(from) -> if brewed in open, do: brewed, else: hd(open)
      # `min_by` keeps the first of a tie: the brew date.
      true -> Enum.min_by(open, &abs(DateTime.diff(instant(&1, time), from, :second)))
    end
  end

  defp started_on_brew_date(%{started_at: %DateTime{} = at}, brewed),
    do: if(date(at) == brewed, do: at)

  defp started_on_brew_date(_turn, _brewed), do: nil

  defp check(at, days, now, label) do
    cond do
      future?(at, now) ->
        {:error, "#{label} can't be in the future. It's #{now_text(at, now)} now."}

      date(at) not in days ->
        {:error,
         "#{label} can't be on #{day_text(date(at))}. This turn's times are on #{days_text(days)}."}

      true ->
        {:ok, at}
    end
  end

  defp now_text(at, now),
    do:
      if(date(at) == date(now),
        do: clock_text(now),
        else: "#{day_text(date(now))} #{clock_text(now)}"
      )

  defp days_text([a, b]), do: "#{day_text(a)} or #{day_text(b)}"

  defp future?(at, now, grace \\ @grace),
    do: DateTime.compare(at, DateTime.add(now, grace)) == :gt

  defp parse("now"), do: :now

  defp parse(value) when is_binary(value) do
    value = String.trim(value)

    case Regex.run(~r/\A(\d{1,2}):(\d{2})\z/, value) do
      [_, h, m] ->
        case Time.new(String.to_integer(h), String.to_integer(m), 0) do
          {:ok, time} -> {:clock, time}
          _ -> :error
        end

      nil ->
        case DateTime.from_iso8601(value) do
          {:ok, at, _} -> {:instant, utc(at)}
          _ -> :error
        end
    end
  end

  defp parse(_), do: :error

  defp parse_day(blank) when blank in [nil, ""], do: nil
  defp parse_day(%Date{} = d), do: d

  defp parse_day(value) when is_binary(value) do
    case Date.from_iso8601(value) do
      {:ok, d} -> d
      _ -> :error
    end
  end

  defp parse_day(_), do: :error

  @doc "The UTC time of a Colorado wall-clock time on a day (clock changes: see the module)."
  def instant(%Date{} = day, %Time{} = time) do
    case DateTime.new(day, time, Recurrence.zone()) do
      {:ok, dt} -> dt
      {:ambiguous, first, _second} -> first
      {:gap, _before, after_gap} -> after_gap
    end
    |> utc()
  end

  defp utc(dt), do: dt |> DateTime.shift_zone!("Etc/UTC") |> DateTime.truncate(:second)
  defp local(at), do: DateTime.shift_zone!(at, Recurrence.zone())

  ## On schedule (§4.3)

  @doc """
  Row `key`'s planned time, or nil. `rows`: the turn's time keys, in order;
  `times`: `%{key => %DateTime{}}`; `minutes`: `%{"mash", "rest_1", …,
  "vorlauf", "lauter", "boil", "cooling", "whirlpool", "whirl_rest"}`
  (`TurnCalc.schedule/3`), nil where not known.
  """
  def planned(key, rows, times, minutes) do
    if key in rows, do: from_step(key, rows, times, minutes)
  end

  @doc "Every row's planned time that falls on one of the turn's two days (L1): `%{key => at}`."
  def planned_times(%BrewTurn{} = turn, rows, times, minutes, now) do
    days = days(turn, now)

    for key <- rows,
        at = planned(key, rows, times, minutes),
        date(at) in days,
        into: %{},
        do: {key, at}
  end

  @doc """
  When a boil or flame out line (`BrewDay.group/1`; not First Wort) was due
  to go in, from the times recorded: a boil line the Boil + `boil_minutes` −
  its own minutes; a flame out line at Flame out, else the Boil +
  `boil_minutes`. Nil with no such time, for a boil line with no minutes, and
  when it's still ahead or not on one of the turn's two days.
  """
  def planned_added_at(line, turn, times, boil_minutes, now) do
    at = from_boil(line, times, add(times["boil"], boil_minutes))
    if at && not future?(at, now, 0) && date(at) in days(turn, now), do: at
  end

  defp from_boil(%{use: "first_wort"}, _times, _boil_end), do: nil

  defp from_boil(%{group: :boil, minutes: minutes}, _times, boil_end)
       when not is_nil(minutes),
       do: add(boil_end, -to_number(minutes))

  defp from_boil(%{group: :flame_out}, times, boil_end), do: times["flame_out"] || boil_end
  defp from_boil(_line, _times, _boil_end), do: nil

  defp to_number(%Decimal{} = d), do: Decimal.to_float(d)
  defp to_number(n), do: n

  defp from_step(key, _rows, _times, _m) when key in ~w(mash_in knockout_end pitch), do: nil
  defp from_step("rest_1", _rows, t, _m), do: t["mash_in"]

  defp from_step("rest_" <> n, _rows, t, m) do
    before = "rest_#{String.to_integer(n) - 1}"
    add(t[before], m[before])
  end

  defp from_step("vorlauf", rows, t, m), do: mash_end(rows, t, m)

  defp from_step("lauter_start", rows, t, m) do
    if "vorlauf" in rows, do: add(t["vorlauf"], m["vorlauf"]), else: mash_end(rows, t, m)
  end

  defp from_step("lauter_end", _rows, t, m), do: add(t["lauter_start"], m["lauter"])
  defp from_step("boil", _rows, t, _m), do: t["lauter_end"]
  defp from_step("flame_out", _rows, t, m), do: add(t["boil"], m["boil"])
  defp from_step("hop_stand", _rows, t, _m), do: t["flame_out"]

  defp from_step("whirlpool", rows, t, m) do
    if "hop_stand" in rows, do: add(t["hop_stand"], m["cooling"]), else: t["flame_out"]
  end

  defp from_step("whirl_rest", _rows, t, m), do: add(t["whirlpool"], m["whirlpool"])
  defp from_step("knockout_start", _rows, t, m), do: add(t["whirl_rest"], m["whirl_rest"])
  defp from_step(_key, _rows, _times, _minutes), do: nil

  # The last rest's end once it has a time, else Mash in + the mash minutes. A
  # single rest with no minutes of its own takes the mash minutes.
  defp mash_end(rows, t, m) do
    case Enum.filter(rows, &String.starts_with?(&1, "rest_")) do
      [only] -> if t[only], do: add(t[only], m[only] || m["mash"]), else: from_mash_in(t, m)
      [] -> from_mash_in(t, m)
      rests -> last_rest(List.last(rests), t, m)
    end
  end

  defp last_rest(rest, t, m), do: if(t[rest], do: add(t[rest], m[rest]), else: from_mash_in(t, m))
  defp from_mash_in(t, m), do: add(t["mash_in"], m["mash"])

  defp add(%DateTime{} = at, minutes) when is_number(minutes),
    do: DateTime.add(at, round(minutes * 60), :second)

  defp add(_at, _minutes), do: nil
end
