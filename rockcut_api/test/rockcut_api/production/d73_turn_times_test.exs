defmodule RockcutApi.Production.D73TurnTimesTest do
  @moduledoc """
  D73 Stop 1 (spec §4.1–4.3): `Production.TurnTimes`, with `now` passed in.

    * the shared cases (`test/fixtures/turn_times.json`), which
      `rockcut-ui/src/lib/turnTimes.test.ts` runs too;
    * the other forms (`now`, ISO 8601) and the refusals' sentences;
    * every row's planned time: a turn with mash steps, one with no Vorlauf,
      and one with a hop stand.
  """
  use ExUnit.Case, async: true

  alias RockcutApi.Brewing.BrewTurn
  alias RockcutApi.Production.TurnTimes

  @cases "test/fixtures/turn_times.json" |> File.read!() |> Jason.decode!() |> Map.fetch!("cases")

  defp utc(nil), do: nil

  defp utc(iso) do
    {:ok, at, _} = DateTime.from_iso8601(iso)
    at
  end

  defp turn(brew_date, started_at),
    do: %BrewTurn{
      brew_date: brew_date && Date.from_iso8601!(brew_date),
      started_at: utc(started_at)
    }

  @groups %{
    "mash" => :mash,
    "boil" => :boil,
    "flame_out" => :flame_out,
    "whirlpool" => :whirlpool
  }

  defp anchors(%{"keys" => keys}, times), do: Enum.map(keys, &{&1, TurnTimes.previous(&1, times)})

  defp anchors(%{"line" => %{"salt_part" => part}, "timing" => timing}, times),
    do: [{part, TurnTimes.anchor(TurnTimes.stage(%{salt_part: part}, timing), times)}]

  defp anchors(%{"line" => %{"group" => g, "use" => use}}, times),
    do: [{g, TurnTimes.anchor(TurnTimes.stage(%{group: @groups[g], use: use}), times)}]

  describe "the day rule (the shared cases)" do
    for {c, i} <- Enum.with_index(@cases) do
      @c c
      test "#{i}: #{c["name"]}" do
        c = @c
        times = Map.new(c["times"], fn {k, v} -> {k, utc(v)} end)
        turn = turn(c["brew_date"], c["started_at"])

        for {what, from} <- anchors(c, times) do
          got = TurnTimes.resolve(c["at"], c["day"], turn, from, utc(c["now"]), "Boil")

          case c["expect"] do
            %{"error" => kind} ->
              assert {:error, sentence} = got, "#{what}: #{inspect(got)}"
              assert sentence =~ error_words(kind)

            %{"at" => at, "day" => day} ->
              assert {what, got} == {what, {:ok, utc(at)}}
              assert TurnTimes.date(utc(at)) == Date.from_iso8601!(day)
          end
        end
      end
    end

    defp error_words("future"), do: "can't be in the future"
    defp error_words("day"), do: "Pick one of this turn's two days: Thu 1/7 or Fri 1/8."
    defp error_words("format"), do: "Enter the time as HH:MM."
  end

  describe "the other forms and the sentences" do
    @turn %{brew_date: "2027-01-07", started_at: "2027-01-07T20:10:00-07:00"}
    defp late, do: turn(@turn.brew_date, @turn.started_at)

    test "now: as it is on either of the two days, refused on another" do
      now = utc("2027-01-08T00:55:12-07:00")
      assert TurnTimes.resolve("now", nil, late(), nil, now, "Boil") == {:ok, now}

      assert TurnTimes.resolve("now", nil, late(), nil, utc("2027-01-09T00:01:00-07:00"), "Boil") ==
               {:error,
                "Today is Sat 1/9, and this turn's times are on Thu 1/7 or Fri 1/8. Type the time instead."}
    end

    test "ISO 8601: held to the two days and the 2 minutes" do
      now = utc("2027-01-10T08:00:00-07:00")
      at = "2027-01-08T00:50:00-07:00"
      assert TurnTimes.resolve(at, nil, late(), nil, now, "Boil") == {:ok, utc(at)}

      assert TurnTimes.resolve("2027-01-09T00:50:00-07:00", nil, late(), nil, now, "Boil") ==
               {:error, "Boil can't be on Sat 1/9. This turn's times are on Thu 1/7 or Fri 1/8."}

      assert {:error, "Boil can't be in the future. It's 08:00 now."} =
               TurnTimes.resolve("2027-01-10T09:00:00-07:00", nil, late(), nil, now, "Boil")
    end

    test "a future time on tomorrow's day names today" do
      now = utc("2027-01-07T23:00:00-07:00")

      assert TurnTimes.resolve("00:30", "2027-01-08", late(), nil, now, "Flame out") ==
               {:error, "Flame out can't be in the future. It's Thu 1/7 23:00 now."}
    end

    test "not a time at all" do
      for bad <- ["7", "24:00", "10:60", "noon", nil, 1030],
          do:
            assert(
              TurnTimes.resolve(bad, nil, late(), nil, DateTime.utc_now(), "Boil") ==
                {:error, "Enter the time as HH:MM."}
            )
    end

    test "days: the brew date and the day after; entered later: Start on a later day" do
      assert TurnTimes.days(late(), DateTime.utc_now()) == [~D[2027-01-07], ~D[2027-01-08]]
      refute TurnTimes.entered_later?(late())
      # L3: just after midnight with yesterday's brew date.
      assert TurnTimes.entered_later?(turn("2027-01-07", "2027-01-08T00:05:00-07:00"))
      # 23:30 on the brew date is already the next day in UTC.
      refute TurnTimes.entered_later?(turn("2027-01-07", "2027-01-07T23:30:00-07:00"))
      refute TurnTimes.entered_later?(turn(nil, "2027-01-07T23:30:00-07:00"))
      refute TurnTimes.entered_later?(turn("2027-01-07", nil))
    end
  end

  describe "planned times (§4.3)" do
    @minutes %{
      "mash" => 75.0,
      "rest_1" => 15.0,
      "rest_2" => 60.0,
      "vorlauf" => 20.0,
      "lauter" => 75.0,
      "boil" => 60.0,
      "cooling" => 10.0,
      "whirlpool" => 12.0,
      "whirl_rest" => 18.0
    }
    @after_mash ~w(lauter_start lauter_end boil flame_out)
    @to_knockout ~w(whirlpool whirl_rest knockout_start knockout_end pitch)
    @stepped ~w(mash_in rest_1 rest_2 vorlauf) ++ @after_mash ++ @to_knockout
    @no_vorlauf ~w(mash_in rest_1) ++ @after_mash ++ @to_knockout
    @hop_stand ~w(mash_in rest_1 vorlauf) ++ @after_mash ++ ["hop_stand"] ++ @to_knockout

    # Each recorded time at 10:00; the plan is so many minutes after it.
    defp after_ten(key, rows, recorded, minutes \\ @minutes) do
      ten = ~U[2027-01-07 17:00:00Z]
      # Every other row's time is an hour off, so only the right one gives the answer.
      times = rows |> Map.new(&{&1, ~U[2027-01-07 05:00:00Z]}) |> Map.put(recorded, ten)
      at = TurnTimes.planned(key, rows, times, minutes)
      at && DateTime.diff(at, ten, :second) / 60
    end

    test "mash steps: each rest after the one before, Vorlauf after the last" do
      assert after_ten("rest_1", @stepped, "mash_in") == 0
      assert after_ten("rest_2", @stepped, "rest_1") == 15
      assert after_ten("vorlauf", @stepped, "rest_2") == 60
      assert after_ten("lauter_start", @stepped, "vorlauf") == 20
      assert after_ten("lauter_end", @stepped, "lauter_start") == 75
      assert after_ten("boil", @stepped, "lauter_end") == 0
      assert after_ten("flame_out", @stepped, "boil") == 60
      assert after_ten("whirlpool", @stepped, "flame_out") == 0
      assert after_ten("whirl_rest", @stepped, "whirlpool") == 12
      assert after_ten("knockout_start", @stepped, "whirl_rest") == 18
      assert after_ten("hop_stand", @stepped, "flame_out") == nil
    end

    test "Vorlauf without the last rest's time: Mash in + the mash minutes" do
      at = ~U[2027-01-07 15:05:00Z]
      times = %{"mash_in" => at, "rest_1" => at}

      assert TurnTimes.planned("vorlauf", @stepped, times, @minutes) ==
               DateTime.add(at, 75 * 60)
    end

    test "no Vorlauf row: Lauter start takes the mash's end" do
      assert after_ten("lauter_start", @no_vorlauf, "rest_1") == 15
      assert after_ten("vorlauf", @no_vorlauf, "rest_1") == nil
      at = ~U[2027-01-07 15:05:00Z]

      assert TurnTimes.planned("lauter_start", @no_vorlauf, %{"mash_in" => at}, @minutes) ==
               DateTime.add(at, 75 * 60)
    end

    test "a hop stand: at flame out, and Whirlpool after its cooling" do
      assert after_ten("hop_stand", @hop_stand, "flame_out") == 0
      assert after_ten("whirlpool", @hop_stand, "hop_stand") == 10
      assert after_ten("whirl_rest", @hop_stand, "whirlpool") == 12
    end

    test "one rest with no minutes of its own takes the mash minutes; of several, none" do
      minutes = %{@minutes | "rest_1" => nil, "rest_2" => nil}
      assert after_ten("vorlauf", @hop_stand, "rest_1", minutes) == 75
      assert after_ten("vorlauf", @stepped, "rest_2", minutes) == nil
    end

    test "none: Mash in, Knockout end, the pitch, no step before, and minutes not known" do
      for rows <- [@stepped, @no_vorlauf, @hop_stand], key <- ~w(mash_in knockout_end pitch) do
        times = Map.new(rows, &{&1, ~U[2027-01-07 17:00:00Z]})
        assert TurnTimes.planned(key, rows, times, @minutes) == nil
      end

      for key <- @hop_stand, do: assert(TurnTimes.planned(key, @hop_stand, %{}, @minutes) == nil)
      assert after_ten("flame_out", @stepped, "boil", %{@minutes | "boil" => nil}) == nil
    end

    test "past midnight it's the day after; past the second midnight there's none (L1)" do
      turn = late()
      now = utc("2027-01-10T08:00:00-07:00")
      times = %{"boil" => utc("2027-01-07T23:50:00-07:00")}

      assert TurnTimes.planned_times(turn, @stepped, times, @minutes, now) ==
               %{"flame_out" => utc("2027-01-08T00:50:00-07:00")}

      times = %{"boil" => utc("2027-01-08T23:50:00-07:00")}
      assert TurnTimes.planned_times(turn, @stepped, times, @minutes, now) == %{}
    end
  end
end
