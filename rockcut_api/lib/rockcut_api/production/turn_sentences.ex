defmodule RockcutApi.Production.TurnSentences do
  @moduledoc """
  D72 Stop 0 (tasks 7097, 7098, 7101; spec §8, decisions 26–30): **the one
  writer of a turn event's sentence**. The turn's History (`BrewDay` via the
  turn screen), the batch page's Log (`BatchLog`) and the 409 stale
  sentences read it (Stop 1's Turn log stage will too); the UI shows the
  `text` it gets.

    * **Changes say only what changed** (decision 27): a corrected check names
      its lots, its amount, or both ("Changed Hop A lot: HA1 + HA2 → HA2
      (1.5 lb)", "Changed Hop A: 1.5 → 2 lb (HA2)", "Changed Hop A: 1.5 lb
      HA1 + HA2 → 2 lb HA2"); a turn screen Change… names each field's
      before and after. A save that changes nothing writes no event (the
      writers check `changed?/2`). Events written before D72 keep the
      sentence they had.
    * **Readings as typed** (decision 28, L10): a reading event carries the
      decimals typed (`decimals`, `old_decimals`); °P shows that many
      (14.22 stays 14.22, 14.2 stays 14.2). Without them, as before (one
      decimal for °P).
    * **The stale sentence** (decision 29, `stale/1`): the line's newest event
      of any kind and its time: "Jake Brewer changed this line at 22:00. It
      shows what it is now."
  """

  alias RockcutApi.NumberText
  import Ecto.Query

  alias RockcutApi.Repo
  alias RockcutApi.Brewing.BrewTurn
  alias RockcutApi.Production.{BrewTurnCheck, TurnEvent, TurnTimes}
  alias RockcutApi.Recipes.Calc
  alias RockcutApi.Scheduling.Recurrence

  @doc "A turn event's sentence (`%TurnEvent{}`, or its kind and payload); D69: a batch event's too."
  def text(%TurnEvent{kind: kind, payload: payload}), do: text(kind, payload)

  def text(%RockcutApi.Production.BatchEvent{kind: kind, payload: payload}),
    do: text(kind, payload)

  def text(kind, payload) when is_map(payload), do: sentence(kind, stringify(payload))
  def text(kind, _), do: sentence(kind, %{})

  # D69 Stop 3 (decision 17): the batch events that carry a gravity, said in
  # either unit; the screen shows the viewer's.
  @gravity_kinds ~w(ferm_reading_added ferm_reading_changed ferm_reading_removed fg_set fg_changed fg_check
                    eog_changed turn_joined)

  @doc "Whether a batch event's sentence carries a gravity (it has an SG form too)."
  def gravity_kind?(kind), do: kind in @gravity_kinds

  @doc """
  D69 (decision 17): a batch event's sentence with its gravities in `unit`
  (`:plato` or `:sg`); `text/2` is the °P one.
  """
  def text(kind, payload, unit) when kind in @gravity_kinds and is_map(payload),
    do: ferm_sentence(kind, stringify(payload), unit)

  def text(kind, payload, _unit), do: text(kind, payload)

  @doc """
  The batch History's words for an event that has its own there (Stop 5):
  `start_undone` is "start undone", plus the No brew record marks it put
  back.
  """
  def batch_text("start_undone", payload),
    do: "start undone" <> restored_text(stringify(payload))

  # Stop 5 (lead decision 3): Undo start put a No brew record approval's
  # marks back.
  defp restored_text(%{"marks_restored" => n}) when is_integer(n) and n > 0,
    do: "; No brew record marks restored"

  defp restored_text(_), do: ""

  defp sentence("started", p),
    do: "Started turn" <> if(p["recipe"], do: " on #{p["recipe"]}", else: "")

  defp sentence("checked", p) do
    lots = lots_text(p["lots"])

    short =
      if positive?(p["source_needed"]), do: ", Source needed #{num(p["source_needed"])}", else: ""

    "Checked #{p["line"]}: #{amount(p["amount"], p["unit"])}" <>
      if(lots != "", do: " (#{lots})", else: "") <> short
  end

  defp sentence("unchecked", p),
    do: "Un-checked #{p["line"]} (was #{amount(p["amount"], p["unit"])})"

  defp sentence("corrected", p), do: corrected(p["line"], p["old"] || %{}, p["new"] || %{})

  defp sentence("changed", %{"before" => b, "after" => a} = p) when is_map(b) and is_map(a),
    do: "Changed #{p["line"] || "a line"}: #{change_parts(b, a)} (#{scope(p["scope"])})"

  defp sentence("changed", p) do
    # Before D72: the line and the D66 words, when there were any.
    if p["line"],
      do:
        "Changed #{p["line"]}#{if p["text"], do: ": #{p["text"]}", else: ""} (#{scope(p["scope"])})",
      else: "Changed a line (#{scope(p["scope"])})"
  end

  defp sentence("finished", _p), do: "Finished the turn"

  defp sentence("start_undone", p),
    do: "Undid the start" <> restored_text(p)

  defp sentence("reading", p) do
    {old_day, new_day} = days(p["old_on"], p["new_on"], p["brew_date"])

    old =
      if p["old"] not in [nil, ""],
        do:
          "#{old_day}#{reading_word(p["old"], p["unit"], p["old_decimals"], p["old_typed_unit"])} → ",
        else: ""

    "#{reading_name(p["key"])}: #{old}#{new_day}#{reading_word(p["new"], p["unit"], p["decimals"], p["typed_unit"])}" <>
      if(p["on_schedule"] == true, do: " · on schedule", else: "")
  end

  defp sentence("reading_cleared", p),
    do:
      "Cleared #{reading_name(p["key"])} (was #{elem(days(p["old_on"], nil, p["brew_date"]), 0)}#{reading_word(p["old"], p["unit"], p["old_decimals"], p["old_typed_unit"])})"

  defp sentence("line_added", p), do: "Added #{p["line"]}: #{amount(p["amount"], p["unit"])}"
  defp sentence("line_removed", p), do: "Removed #{p["line"]}"

  # D72 Stop 4: a brew-day salt taken back ("Removed Gypsum (0.5 oz, kettle fill)").
  defp sentence("salt_removed", p) do
    what = [p["amount"] && amount(p["amount"], p["unit"]), salt_when(p["timing"])]
    "Removed #{p["line"] || "a salt"} (#{what |> Enum.filter(& &1) |> Enum.join(", ")})"
  end

  defp sentence("handed_over", p),
    do: "Handed over" <> if(p["from"], do: " from #{p["from"]}", else: "") <> " to #{p["to"]}"

  # D72 Stop 3: Join on a device ("Joined on Brewhouse", "Took over from Ana on Brewhouse").
  defp sentence("joined", p) do
    where = if p["device"], do: " on #{p["device"]}", else: ""
    if p["from"], do: "Took over from #{p["from"]}#{where}", else: "Joined#{where}"
  end

  defp sentence("pitched", p), do: "Pitched #{pitch_text(p)}"
  defp sentence("pitch_removed", p), do: "Removed the pitch: #{pitch_text(p)}"

  defp sentence("pitch_corrected", p),
    do: "Changed the pitch: #{pitch_text(p["old"])} → #{pitch_text(p["new"])}"

  # D72 Stop 4 (decision 36): "Staff 2 linked the source: YB4 (49 lb)"; before Stop 4, no name.
  defp sentence("source_linked", %{"linked_by" => by} = p) when is_binary(by),
    do: "#{by} linked the source: #{linked_text(p)}"

  defp sentence("source_linked", p), do: "Linked a source: #{pitch_text(p)}"

  # D72 Stop 4 (§7.1): "Ana changed the planned pitch source: YB2 → WLP001 lot 4417".
  defp sentence("planned_source", p) do
    who = if p["by"], do: "#{p["by"]} changed", else: "Changed"
    "#{who} the planned pitch source: #{p["from"] || "none"} → #{p["to"] || "none"}"
  end

  # D72 Stop 4: No brew record, then a turn brewed after all (decision 32).
  defp sentence("no_record_cleared", p) do
    by = if p["approved_by"], do: " by #{p["approved_by"]}", else: ""
    on = if p["approved_on"], do: " on #{p["approved_on"]}", else: ""
    "No brew record approved#{by}#{on}, later brewed turn #{p["turn"]}"
  end

  defp sentence("notes", p),
    do: if(p["new"] not in [nil, ""], do: "Notes: #{p["new"]}", else: "Cleared the notes")

  # D72 7094 (decision 26).
  defp sentence("bittering", %{"answer" => "yes"} = p) do
    draft = to_string(p["draft"])
    made = if String.starts_with?(draft, "Draft "), do: draft, else: "draft #{draft}"
    "Bittering default: made #{made} (#{p["line"]} #{p["lb"]} lb, was #{p["was"]} lb)"
  end

  defp sentence("bittering", p), do: "Bittering default: kept #{p["was"]} lb"

  # D69 Stop 1 (§5.2): fermentation checks, on the batch. One line:
  # "Checked Citra T90: 6 lb (CT-24-02)"; a group: "Checked FDH: Citra T90
  # 6 lb (CT-24-02), Mosaic T90 4 lb (MO-24-03)".
  defp sentence("ferm_checked", %{"lines" => [one]} = p) when is_map(one) do
    one = stringify(one)
    "Checked #{one["line"] || p["group"]}: #{ferm_line(one)}"
  end

  defp sentence("ferm_checked", %{"lines" => lines} = p) when is_list(lines) do
    "Checked #{p["group"] || "additions"}: " <>
      Enum.map_join(lines, ", ", fn l ->
        l = stringify(l)
        "#{l["line"]} #{ferm_line(l)}"
      end)
  end

  defp sentence("ferm_corrected", p), do: corrected(p["line"], p["old"] || %{}, p["new"] || %{})

  defp sentence("ferm_unchecked", p),
    do: "Un-checked #{p["line"]} (was #{amount(p["amount"], p["unit"])})"

  # D69 Stop 2 (§5.2): ⋮ → Remove from this batch on the Fermentation screen.
  defp sentence("ferm_removed", %{"added" => true} = p),
    do: "Removed the #{amount(p["amount"], p["unit"])} of #{p["line"]} added (day #{p["day"]})"

  defp sentence("ferm_removed", p) do
    what = if p["amount"], do: " #{amount(p["amount"], p["unit"])}", else: ""
    from = if p["part"], do: "part", else: "batch"
    "Removed #{p["line"]}#{what} from this #{from} (day #{p["day"]})"
  end

  # D73 (§6): Undo of a removal.
  defp sentence("ferm_put_back", p) do
    what = if p["amount"], do: " #{amount(p["amount"], p["unit"])}", else: ""
    "Put back #{p["line"]}#{what} (day #{p["day"]})"
  end

  # D69 Stop 3 (decision 43): + Add addition, and Remove of its part.
  defp sentence("ferm_added", p) do
    where = Enum.reject(["day #{p["day"]}", p["step"]], &is_nil/1) |> Enum.join(", ")
    "Added #{p["line"]} #{amount(p["amount"], p["unit"])} to this batch (#{where})"
  end

  # D69 Stop 4 (§8, L15): Add to pitch, on the batch ("Added to the pitch:
  # 12 lb US-05 from YB4"), its changes, its removal and its source linked.
  defp sentence("pitch_added", p),
    do: "Added to the pitch: #{pitch_text(p)}" <> note_text(p["note"])

  defp sentence("pitch_added_corrected", p),
    do: "Changed the added pitch: #{pitch_text(p["old"])} → #{pitch_text(p["new"])}"

  defp sentence("pitch_added_removed", p), do: "Removed the added pitch: #{pitch_text(p)}"

  defp sentence("pitch_added_linked", %{"linked_by" => by} = p) when is_binary(by),
    do: "#{by} linked the added pitch's source: #{linked_text(p)}"

  defp sentence("pitch_added_linked", p), do: "Linked the added pitch's source: #{pitch_text(p)}"

  # D69 Stop 4 (§8, decision 26): a Yeast harvest step checked off, read
  # from the step and its D64 entry ("Yeast harvest: 38 lb US-05 gen 4 into
  # YB3"; "Yeast harvest: yeast dumped").
  defp sentence("yeast_harvest", %{"outcome" => "dumped"} = p),
    do: "#{p["step"] || "Yeast harvest"}: yeast dumped" <> note_text(p["note"])

  defp sentence("yeast_harvest", p) do
    what =
      [
        p["lb"] && "#{num(p["lb"])} lb",
        p["strains"] |> List.wrap() |> Enum.reject(&is_nil/1) |> Enum.join(" + ") |> blank_nil(),
        p["generation"] && "gen #{p["generation"]}"
      ]
      |> Enum.reject(&is_nil/1)
      |> Enum.join(" ")

    into = if p["brink"], do: " into #{p["brink"]}", else: ""
    "#{p["step"] || "Yeast harvest"}: #{if what == "", do: "harvested", else: what}#{into}"
  end

  # D69 Stop 3 (lead decision 2_1 #2): a Gantt step checked off in the
  # fermentation period, read from the step ("Checked off Crash"; an old
  # Gravity check's result, "Checked off Gravity check · Pass").
  # DEV fix 3 (gap 1): a checked fermentable whose extract (fruit: Brix) isn't set.
  defp sentence("eog_no_extract", p) do
    what = Enum.reject([p["name"], p["day"] && "day #{p["day"]}"], &is_nil/1) |> Enum.join(" ")
    spec = if p["kind"] == "fruit", do: "no Brix set", else: "no extract set"
    "eOG unchanged · #{what}: #{spec}, so it isn't counted"
  end

  # D73 (§5.3): the actual and listed ABV ("Recorded actual ABV 4.2 %
  # (calculated 7.4 %) · Blended", "Changed listed ABV 5.2 % → 5.0 % (actual
  # 5.5 %)", "Saved listed ABV 5.0 % at packaging (actual 5.2 %)").
  defp sentence("abv_recorded", %{"old" => old, "new" => new} = p) do
    said =
      cond do
        old["source"] != "recorded" -> "Recorded actual ABV #{abv(new["abv"])} %"
        old["abv"] == new["abv"] -> "Changed the note on actual ABV #{abv(new["abv"])} %"
        true -> "Changed actual ABV #{abv(old["abv"])} % → #{abv(new["abv"])} %"
      end

    said <> abv_aside("calculated", p["calculated"]) <> note_text(new["note"])
  end

  # On a split's part, which starts with its parent's recorded ABV.
  defp sentence("abv_carried_over", p),
    do:
      "Actual ABV #{abv(p["abv"])} % carried over from the batch at the split" <>
        note_text(p["note"])

  defp sentence("abv_cleared", p) do
    now = if p["calculated"], do: "calculated #{abv(p["calculated"])} %", else: "none calculated"
    "Cleared actual ABV #{abv(p["old"]["abv"])} %: #{now}"
  end

  defp sentence("abv_listed", %{"old" => old, "new" => new} = p) do
    number = "#{abv(new["abv"])} %"

    said =
      cond do
        new["source"] == "packaged" and old["abv"] == nil ->
          "Set listed ABV #{number}, as suggested"

        new["source"] == "packaged" ->
          "Changed listed ABV #{abv(old["abv"])} % → #{number}, as suggested"

        old["abv"] == nil ->
          "Set listed ABV #{number}"

        old["abv"] != new["abv"] ->
          "Changed listed ABV #{abv(old["abv"])} % → #{number}"

        old["source"] == "brewer" and old["actual"] == p["actual"] ->
          "Changed the note on listed ABV #{number}"

        true ->
          "Kept listed ABV #{number}"
      end

    said <> abv_aside("actual", p["actual"]) <> note_text(new["note"])
  end

  defp sentence("abv_listed_cleared", %{"unpackaged" => true} = p),
    do: "Cleared listed ABV #{abv(p["old"]["abv"])} %: no longer packaged"

  defp sentence("abv_listed_cleared", p) do
    now = if p["suggested"], do: "suggested #{abv(p["suggested"])} %", else: "none suggested"
    "Cleared listed ABV #{abv(p["old"]["abv"])} %: #{now}"
  end

  defp sentence("abv_listed_packaged", p),
    do:
      "Saved listed ABV #{abv(p["new"]["abv"])} % at packaging" <>
        abv_aside("actual", p["actual"])

  defp sentence("step_checked", p) do
    result =
      if p["result"] in ["pass", "fail"], do: " · #{String.capitalize(p["result"])}", else: ""

    "Checked off #{p["step"]}#{result}"
  end

  defp sentence(kind, p) when kind in @gravity_kinds, do: ferm_sentence(kind, p, :plato)

  defp sentence(kind, _p), do: to_string(kind)

  ## D69 Stop 3: readings, FG and FG check (decisions 8, 17, 41)

  defp ferm_sentence("ferm_reading_added", p, unit) do
    "#{p["step"] || "Reading"}: #{reading_text(p, unit)}" <> note_text(p["note"])
  end

  defp ferm_sentence("ferm_reading_changed", p, unit) do
    old = p["old"] || %{}
    new = p["new"] || %{}

    changes =
      [
        old["gravity_plato"] != new["gravity_plato"] &&
          "#{grav(old, unit) || "no gravity"} → #{grav(new, unit) || "no gravity"}",
        old["temp_f"] != new["temp_f"] &&
          "#{temp(old["temp_f"]) || "no temperature"} → #{temp(new["temp_f"]) || "no temperature"}",
        old["ph"] != new["ph"] && "pH #{old["ph"] || "—"} → #{new["ph"] || "—"}",
        (old["date"] != new["date"] or old["time"] != new["time"]) &&
          "taken #{when_text(old)} → #{when_text(new)}",
        old["note"] != new["note"] && "note changed"
      ]
      |> Enum.filter(&is_binary/1)

    "Changed the reading of #{when_text(old)}: " <>
      if(changes == [], do: "no change", else: Enum.join(changes, "; "))
  end

  defp ferm_sentence("ferm_reading_removed", p, unit),
    do: "Removed the reading of #{when_text(p)} (#{reading_text(p, unit)})"

  defp ferm_sentence("fg_set", p, unit) do
    "Set FG #{fg_text(p, unit)}" <> from_text(p) <> note_text(p["note"])
  end

  defp ferm_sentence("fg_changed", p, unit) do
    old = p["old"] || %{}
    new = p["new"] || %{}

    "Changed FG #{fg_text(old, unit)} → #{fg_text(new, unit)}" <>
      from_text(new) <> note_text(new["note"])
  end

  defp ferm_sentence("fg_check", p, unit) do
    result =
      case p["result"] do
        "pass" ->
          "Pass"

        "fail" ->
          if p["retest_days"], do: "Fail · retest in #{p["retest_days"]} days", else: "Fail"

        _ ->
          "checked"
      end

    reading =
      case {p["reading"], p["latest"]} do
        {%{} = r, _} ->
          reading_text(r, unit)

        {_, %{} = l} ->
          "no new reading (latest #{grav(l, unit) || reading_text(l, unit)}, #{short_date(l["date"])})"

        _ ->
          "no new reading"
      end

    "#{p["step"] || "FG check"} · #{result} · #{reading}"
  end

  # D69 Stop 6 (§4.3): the eOG's changes, from the OG ledger (not stored:
  # an un-checked addition takes its line away). "eOG 15.2 → 15.6 °P ·
  # Dextrose day 6"; a turn into a tank already fermenting: "Turn 3 into
  # FV4 · OG 15.2 → 15.0 °P (turns 1–3) · 29.6 → 44.6 bbl".
  defp ferm_sentence("eog_changed", p, unit) do
    # QA fix 2: a group Check's fermentables are named together ("Dextrose
    # day 6, Mango day 6").
    what =
      (p["names"] || [p])
      |> Enum.map(fn n ->
        Enum.reject([n["name"], n["day"] && "day #{n["day"]}"], &is_nil/1) |> Enum.join(" ")
      end)
      |> Enum.reject(&(&1 == ""))
      |> Enum.join(", ")

    "eOG #{pair(p["old"], p["new"], unit)}" <> if(what == "", do: "", else: " · #{what}")
  end

  defp ferm_sentence("turn_joined", p, unit) do
    into = if p["tank"], do: " into #{p["tank"]}", else: ""
    turns = p["turns"] |> List.wrap()

    turns_text =
      case turns do
        [] -> ""
        [one] -> " (turn #{one})"
        list -> " (turns #{List.first(list)}–#{List.last(list)})"
      end

    og =
      if p["old_og"] && p["new_og"],
        do: " · OG #{pair(p["old_og"], p["new_og"], unit)}#{turns_text}",
        else: " · OG unknown#{turns_text}"

    eog =
      if p["old_eog"] && p["new_eog"] && p["old_eog"] != p["old_og"],
        do: " · eOG #{pair(p["old_eog"], p["new_eog"], unit)}",
        else: ""

    volume =
      if p["old_volume"] && p["new_volume"],
        do: " · #{bbl(p["old_volume"])} → #{bbl(p["new_volume"])} bbl",
        else: ""

    "Turn #{p["turn"]}#{into}#{og}#{eog}#{volume}"
  end

  defp pair(old, new, :sg),
    do: "#{sg3(old)} → #{sg3(new)} SG"

  defp pair(old, new, _plato), do: "#{p1(old)} → #{p1(new)} °P"

  defp p1(v), do: :erlang.float_to_binary(parse(v) / 1, decimals: 1)
  defp sg3(v), do: :erlang.float_to_binary(Calc.sg(parse(v) / 1), decimals: 3)
  defp bbl(v), do: :erlang.float_to_binary(parse(v) / 1, decimals: 1)

  defp reading_text(p, unit) do
    [grav(p, unit), temp(p["temp_f"]), p["ph"] && "pH #{p["ph"]}"]
    |> Enum.reject(&(&1 in [nil, false]))
    |> Enum.join(", ")
  end

  defp fg_text(p, unit) do
    g =
      grav(
        %{
          "gravity_plato" => p["fg_plato"],
          "typed_unit" => p["typed_unit"],
          "typed_text" => p["typed_text"]
        },
        unit
      )

    if p["abv"], do: "#{g} · #{abv(p["abv"])} % ABV", else: g || "—"
  end

  # QA fix 2: ABV with one decimal everywhere ("6.0 %"), as the screens.
  defp abv(v) do
    case Decimal.cast(v) do
      {:ok, d} -> d |> Decimal.round(1, :half_up) |> Decimal.to_string(:normal)
      :error -> to_string(v)
    end
  end

  defp abv_aside(_word, nil), do: ""
  defp abv_aside(word, value), do: " (#{word} #{abv(value)} %)"

  defp from_text(%{"reading_date" => d}) when is_binary(d), do: " (reading #{short_date(d)})"
  defp from_text(_), do: ""

  defp note_text(n) when is_binary(n) and n != "", do: " · #{n}"
  defp note_text(_), do: ""

  @doc """
  D69 (decision 17, D72 gap 12): a gravity in `unit`: as typed when typed
  in that unit ("3.05 °P", "1.0121 SG"), else converted ("3.0 °P" to 1
  decimal, "1.012 SG" to 3). `p` has `gravity_plato`, `typed_unit`,
  `typed_text`. Nil without a gravity.
  """
  def grav(%{} = p, unit) do
    case parse(p["gravity_plato"]) do
      nil ->
        nil

      plato ->
        typed = p["typed_text"]

        case {unit, p["typed_unit"]} do
          {:plato, "plato"} when is_binary(typed) -> "#{typed} °P"
          {:sg, "sg"} when is_binary(typed) -> "#{typed} SG"
          {:plato, _} -> "#{:erlang.float_to_binary(plato / 1, decimals: 1)} °P"
          {:sg, _} -> "#{:erlang.float_to_binary(Calc.sg(plato / 1), decimals: 3)} SG"
        end
    end
  end

  defp temp(nil), do: nil
  defp temp(v), do: "#{num(v)}°F"

  defp when_text(p), do: String.trim("#{short_date(p["date"])} #{p["time"]}")

  defp short_date(nil), do: ""

  defp short_date(iso) when is_binary(iso) do
    case Date.from_iso8601(iso) do
      {:ok, d} -> "#{d.month}/#{d.day}"
      _ -> iso
    end
  end

  defp ferm_line(l) do
    lots = lots_with_amounts(l["lots"])
    lots = if lots == "no lot", do: "", else: " (#{lots})"

    short =
      if positive?(l["source_needed"]),
        do: ", Source needed #{amount(l["source_needed"], l["unit"])}",
        else: ""

    amount(l["amount"], l["unit"]) <> lots <> short
  end

  ## Corrections (decision 27)

  # D72 §5.1 (decision 27): Added at alone: "Changed Columbus added at: 09:50
  # → 09:55"; with other changes, the time follows their sentence.
  defp corrected(line, old, new) do
    time_changed? = added_changed?(old, new)

    rest = &Map.drop(&1, ["added_at", "added_on"])
    {was, now} = added_texts(old, new)

    if time_changed? and not changed?(rest.(old), rest.(new)),
      do: "Changed #{line} added at: #{was} → #{now}",
      else:
        corrected_amounts(line, old, new) <>
          if(time_changed?,
            do: "; added at #{was} → #{now}",
            else: ""
          )
  end

  # Events written before Stop 2 have no `added_at` key: nothing to compare.
  # D73 §4.4: the key with nil is a turn entered later's check with no time.
  # DEV fix 3 (gap 3): a moved day counts (`added_on`, D69's events).
  defp added_changed?(old, new),
    do:
      (old["added_at"] not in [nil, ""] or no_added_time?(old, new)) and
        new["added_at"] not in [nil, ""] and
        (old["added_at"] != new["added_at"] or added_day_changed?(old, new))

  defp no_added_time?(old, new),
    do: is_map_key(old, "added_at") and is_binary(new["brew_date"])

  defp added_day_changed?(old, new),
    do:
      is_binary(old["added_on"]) and is_binary(new["added_on"]) and
        old["added_on"] != new["added_on"]

  # "17:04 → 10:00" on the same day; "12/26 17:04 → 12/19 10:00" when the day moved.
  # D73 §4.2: a turn's (it names its brew date): "Fri 1/8 00:20" on the day after.
  defp added_texts(old, new) do
    cond do
      new["brew_date"] ->
        {was, now} = days(old["added_on"], new["added_on"], new["brew_date"])
        {"#{was}#{old["added_at"] || "no time"}", "#{now}#{new["added_at"]}"}

      added_day_changed?(old, new) ->
        {"#{short_date(old["added_on"])} #{old["added_at"]}",
         "#{short_date(new["added_on"])} #{new["added_at"]}"}

      true ->
        {old["added_at"], new["added_at"]}
    end
  end

  # D73 §4.2: the day before a turn's old and new time ("Fri 1/8 "): both when they differ,
  # each when it isn't the brew date, else none. Events before D73 name no day.
  defp days(old, new, brew_date) do
    moved? = is_binary(old) and is_binary(new) and old != new

    word = fn on ->
      if on && (moved? or (brew_date && on != brew_date)), do: day_word(on), else: ""
    end

    {word.(old), word.(new)}
  end

  defp day_word(iso) do
    case Date.from_iso8601(iso) do
      {:ok, d} -> TurnTimes.day_text(d) <> " "
      _ -> ""
    end
  end

  defp corrected_amounts(line, old, new) do
    amount_changed? = num(old["amount"]) != num(new["amount"])

    # With a new amount, the lots changed when other lots drew; with the same
    # amount, also when the same lots drew in other shares.
    lots_changed? =
      if amount_changed?,
        do: lot_set(old["lots"]) != lot_set(new["lots"]),
        else: lot_key(old["lots"]) != lot_key(new["lots"])

    unit = new["unit"] || old["unit"]
    old_lots = lot_numbers(old["lots"])
    new_lots = lot_numbers(new["lots"])

    cond do
      # D72 Stop 6c gap 25: a split kept and scaled: "1 lb HA1 + HA2 → 1.1 lb HA1 + HA2".
      amount_changed? and (lots_changed? or length(List.wrap(new["lots"])) > 1) ->
        "Changed #{line}: #{amount(old["amount"], unit)} #{old_lots} → #{amount(new["amount"], unit)} #{new_lots}"
        |> String.replace(~r/ +/, " ")

      amount_changed? ->
        "Changed #{line}: #{num(old["amount"])} → #{amount(new["amount"], unit)}" <>
          if(new_lots != "", do: " (#{new_lots})", else: "")

      # QA fix 1 (GAP 16): the same one lot, another share of it: the amount drawn changed.
      lots_changed? and lot_set(old["lots"]) == lot_set(new["lots"]) and
          length(List.wrap(new["lots"])) == 1 ->
        [o] = old["lots"]
        [n] = new["lots"]

        "Changed #{line}: #{num(o["amount"])} → #{amount(n["amount"], unit)} (#{n["lot_number"]})"

      lots_changed? ->
        "Changed #{line} lot: #{lots_with_amounts(old["lots"])} → #{lots_with_amounts(new["lots"])} (#{amount(new["amount"], unit)})"

      old["salt_timing"] != new["salt_timing"] and new["salt_timing"] != nil ->
        "Changed #{line} timing: #{timing(old["salt_timing"])} → #{timing(new["salt_timing"])}"

      true ->
        # Before D72 a correction that changed nothing was still written.
        "Changed #{line}: #{num(old["amount"])} → #{amount(new["amount"], unit)}"
    end
  end

  @doc """
  Whether a correction (`old`, `new`: `BrewDay`'s check values) changes
  anything a sentence would name: the amount, the lots and their amounts, a
  salt's timing, or Added at (D72 Stop 2). A correction that doesn't writes no event (decision 27).
  """
  def changed?(old, new) do
    old = stringify(old)
    new = stringify(new)

    num(old["amount"]) != num(new["amount"]) or lot_key(old["lots"]) != lot_key(new["lots"]) or
      old["salt_timing"] != new["salt_timing"] or added_changed?(old, new)
  end

  # The lots and their amounts, in lot number order (the draw order may differ).
  defp lot_key(lots) when is_list(lots),
    do: lots |> Enum.map(&{&1["lot_number"], num(&1["amount"])}) |> Enum.sort()

  defp lot_key(_), do: []

  defp lot_set(lots) when is_list(lots), do: lots |> Enum.map(& &1["lot_number"]) |> Enum.sort()
  defp lot_set(_), do: []

  defp lot_numbers(lots) when is_list(lots),
    do: Enum.map_join(lots, " + ", & &1["lot_number"])

  defp lot_numbers(_), do: ""

  # One lot: its number; several: each with its amount ("HA1 1 + HA2 0.5").
  defp lots_with_amounts([_] = lots), do: lot_numbers(lots)

  defp lots_with_amounts(lots) when is_list(lots) and lots != [],
    do: Enum.map_join(lots, " + ", &"#{&1["lot_number"]} #{num(&1["amount"])}")

  defp lots_with_amounts(_), do: "no lot"

  defp salt_when("kettle_fill"), do: "kettle fill"
  defp salt_when("flame_out"), do: "flame out"
  defp salt_when(nil), do: nil
  defp salt_when(other), do: other

  defp timing("kettle_fill"), do: "Kettle fill"
  defp timing("flame_out"), do: "Flame out"
  defp timing(nil), do: "—"
  defp timing(other), do: other

  ## Change… on the turn screen (7097)

  @change_fields ~w(item amount lot use minutes)

  @doc """
  What a turn screen Change… changed, for its event: `{before, after}` maps
  of only the fields that differ between the line as shown before and as it
  is after (`item` name, `amount` with `unit`, `lot`, `use`, `minutes`);
  `nil` when nothing did (no event).
  """
  def change_fields(before, after_) do
    b = shown_fields(before)
    a = shown_fields(after_)
    keys = for k <- @change_fields, Map.get(b, k) != Map.get(a, k), do: k

    case keys do
      [] ->
        nil

      keys ->
        unit = fn m -> if "amount" in keys, do: %{"unit" => m["unit"]}, else: %{} end
        {Map.take(b, keys) |> Map.merge(unit.(b)), Map.take(a, keys) |> Map.merge(unit.(a))}
    end
  end

  defp shown_fields(nil), do: %{}

  defp shown_fields(l) do
    %{
      "item" => Map.get(l, :name),
      # D72 Stop 6c gap 21: stored in the event as plain numbers ("1250"),
      # grouped only when the sentence is written.
      "amount" => bare(Map.get(l, :planned) || Map.get(l, :amount)),
      "unit" => Map.get(l, :unit),
      "lot" => Map.get(l, :lot_number),
      "use" => Map.get(l, :use),
      "minutes" => bare(Map.get(l, :minutes))
    }
  end

  defp change_parts(b, a) do
    [
      a["item"] && "now #{a["item"]}",
      Map.has_key?(a, "amount") &&
        "#{blank(num(b["amount"]))} → #{amount(a["amount"], a["unit"])}",
      Map.has_key?(a, "lot") &&
        if(b["lot"], do: "lot #{b["lot"]} → #{a["lot"] || "none"}", else: "lot #{a["lot"]}"),
      Map.has_key?(a, "use") && "#{use_word(b["use"])} → #{use_word(a["use"])}",
      Map.has_key?(a, "minutes") &&
        "#{blank(num(b["minutes"]))} → #{blank(num(a["minutes"]))} min"
    ]
    |> Enum.filter(&is_binary/1)
    |> Enum.join(", ")
  end

  @use_words %{
    "first_wort" => "First Wort",
    "boil" => "Boil",
    "kettle" => "Kettle",
    "flame_out" => "Flame out",
    "whirlpool" => "Whirlpool",
    "hop_stand" => "Hop stand",
    "mash" => "Mash",
    "fermenter" => "Fermenter"
  }

  defp use_word(nil), do: "—"
  defp use_word(u), do: Map.get(@use_words, u, u)

  defp scope("remaining"), do: "all remaining turns"
  defp scope(_), do: "this turn"

  ## Readings (7098)

  @reading_words %{
    "mash_in" => "Mash-in",
    "strike_temp" => "Strike temp",
    "strike_ph" => "Strike pH",
    "vorlauf" => "Vorlauf",
    "lauter_start" => "Lauter start",
    "mash_temp" => "Mash temp",
    "first_gravity" => "First gravity",
    "first_ph" => "First pH",
    "lauter_end" => "Lauter end",
    "max_temp" => "Max temp",
    "last_gravity" => "Last gravity",
    "last_ph" => "Last pH",
    "kettle_temp" => "Kettle temp",
    "boil" => "Boil",
    "preboil_volume" => "Pre-boil volume",
    "preboil_gravity" => "Pre-boil gravity",
    "preboil_ph" => "Pre-boil pH",
    "flame_out" => "Flame out",
    "kettle_volume" => "Kettle volume",
    "flame_out_gravity" => "End-of-boil gravity",
    "post_boil_ph" => "Post-boil pH",
    "hop_stand" => "Hop stand",
    "hop_stand_temp" => "Hop stand temp",
    "whirlpool" => "Whirlpool",
    "whirl_rest" => "Whirl rest",
    "knockout_start" => "Knockout start",
    "og" => "OG",
    "knockout_ph" => "Knockout pH",
    "knockout_end" => "Knockout end",
    "knockout_volume" => "Knockout volume",
    "pitch" => "Pitch",
    "heatx_temp" => "HeatX temp",
    "ferm_temp" => "Ferm temp",
    "set_temp" => "Set temp"
  }

  @fill_words %{
    "grant_ph" => "Grant pH",
    "grant_gravity" => "Grant gravity",
    "kettle_ph" => "Kettle pH",
    "kettle_gravity" => "Kettle gravity"
  }

  @doc "A reading key in words: \"Strike pH\", \"Rest 2 temp\", \"6 bbl · Grant gravity\"."
  def reading_name(key) when is_binary(key) do
    cond do
      w = @reading_words[key] ->
        w

      m = Regex.run(~r/\Arest_(\d+)(_temp|_ph)?\z/, key) ->
        case m do
          [_, n, "_temp"] -> "Rest #{n} temp"
          [_, n, "_ph"] -> "Rest #{n} pH"
          [_, n | _] -> "Rest #{n}"
        end

      (m = Regex.run(~r/\Afill_(\d+)_(.+)\z/, key)) && @fill_words[Enum.at(m, 2)] ->
        "#{Enum.at(m, 1)} bbl · #{@fill_words[Enum.at(m, 2)]}"

      true ->
        String.replace(key, "_", " ")
    end
  end

  def reading_name(_), do: "A reading"

  @doc """
  A reading's value in words: gravity as °P (with the decimals typed, else
  one) and SG ("14.22 °P (1.058)"), °F, bbl; others as typed. D72 Stop 6b
  gap 12: a gravity typed in SG (`typed_unit` "sg") shows in SG as typed,
  its °P after it ("1.0577 (14.2 °P)").
  """
  def reading_word(v, unit, decimals, typed_unit \\ nil)
  def reading_word(v, _unit, _decimals, _typed) when v in [nil, ""], do: "—"

  def reading_word(v, "sg", decimals, "sg") do
    case Float.parse(to_string(v)) do
      {sg, _} ->
        places = if is_integer(decimals), do: max(decimals, 3), else: 3
        "#{fixed(sg, places)} (#{fixed(Calc.plato(sg), 1)} °P)"

      :error ->
        to_string(v)
    end
  end

  def reading_word(v, "sg", decimals, _typed) do
    case Float.parse(to_string(v)) do
      {sg, _} ->
        places = if is_integer(decimals), do: decimals, else: 1
        "#{fixed(Calc.plato(sg), places)} °P (#{fixed(sg, 3)})"

      :error ->
        to_string(v)
    end
  end

  def reading_word(v, unit, decimals, _typed) do
    text = as_typed(v, decimals)

    case unit do
      "f" -> "#{text} °F"
      "bbl" -> "#{text} bbl"
      _ -> text
    end
  end

  defp as_typed(v, decimals) when is_integer(decimals) do
    case Float.parse(to_string(v)) do
      {n, _} -> fixed(n, decimals)
      :error -> to_string(v)
    end
  end

  defp as_typed(v, _), do: to_string(v)

  @doc """
  D72 7098 (L10): the digits typed after the point in `value` ("14.22" → 2,
  "14" → 0); nil for a value that isn't typed text.
  """
  def decimals(value) when is_binary(value) do
    case String.split(String.trim(value), ".") do
      [_whole] -> 0
      [_whole, frac] -> String.length(frac)
      _ -> nil
    end
  end

  def decimals(value) when is_integer(value), do: 0
  def decimals(value) when is_float(value), do: value |> Float.to_string() |> decimals()
  def decimals(_), do: nil

  ## The stale sentence (7101)

  @doc """
  Decision 29: the 409 sentence for a line someone else changed: its newest
  event of any kind (a check, a correction, a change, an un-check) and that
  event's time. `target`: a batch copy line id, or a `%BrewTurnCheck{}`
  (its line or salt part). Events written before D72 name no line; then the
  check's own time stands in.
  """
  def stale(%BrewTurnCheck{} = check) do
    check = Repo.preload(check, :checked_by)
    newest = newest_event(check)

    case newest do
      %TurnEvent{} = e ->
        who_did(e)

      nil ->
        who = (check.checked_by && check.checked_by.name) || "Someone"
        "#{who} checked this line at #{clock(check.checked_at)}. It shows what it is now."
    end
  end

  def stale(line_id) do
    case line_id && newest_line_event(line_id) do
      %TurnEvent{} = e -> who_did(e)
      _ -> "Someone changed this line since you opened it. It shows what it is now."
    end
  end

  defp who_did(%TurnEvent{} = e) do
    e = Repo.preload(e, :by)
    who = (e.by && e.by.name) || "Someone"

    "#{who} #{verb(e.kind)} this line at #{clock(e.at || e.inserted_at)}. It shows what it is now."
  end

  defp verb("checked"), do: "checked"
  defp verb("unchecked"), do: "un-checked"
  defp verb("line_added"), do: "added"
  defp verb(_), do: "changed"

  defp newest_event(%BrewTurnCheck{batch_recipe_line_id: id}) when not is_nil(id),
    do: newest_line_event(id)

  defp newest_event(%BrewTurnCheck{
         brew_turn_id: turn_id,
         batch_recipe_salt_id: sid,
         salt_part: part
       })
       when not is_nil(sid) do
    Repo.one(
      from(e in TurnEvent,
        where:
          e.brew_turn_id == ^turn_id and
            fragment("json_extract(?, '$.salt_id') = ?", e.payload, ^sid) and
            fragment("json_extract(?, '$.salt_part') = ?", e.payload, ^part),
        order_by: [desc: e.at, desc: e.id],
        limit: 1
      )
    )
  end

  defp newest_event(_), do: nil

  # The line's newest event on any of the batch's turns.
  defp newest_line_event(line_id) do
    case Repo.get(RockcutApi.Production.BatchRecipeLine, line_id) do
      nil ->
        nil

      line ->
        Repo.one(
          from(e in TurnEvent,
            join: t in BrewTurn,
            on: t.id == e.brew_turn_id,
            where:
              t.batch_id == ^line.batch_id and
                (fragment("json_extract(?, '$.line_id') = ?", e.payload, ^line_id) or
                   fragment("json_extract(?, '$.line_id') = ?", e.payload, ^to_string(line_id))),
            order_by: [desc: e.at, desc: e.id],
            limit: 1
          )
        )
    end
  end

  ## Words

  defp pitch_text(p) when is_map(p) do
    p = stringify(p)

    amount =
      if p["quantity"] != nil and p["lb"] == nil,
        do:
          "#{num(p["quantity"], 0)} #{RockcutApi.Ingredients.Catalog.count_unit(num(p["quantity"], 0), p["unit"] || "each")}",
        else: "#{num(p["lb"])} lb"

    from =
      case p["source"] do
        "brink" -> " from #{p["brink"]}"
        "lot" -> " from #{p["lot"]}"
        _ -> " (Yeast source needed)"
      end

    "#{amount} #{p["strain"] || "yeast"}#{from}"
  end

  defp pitch_text(_), do: ""

  defp blank_nil(""), do: nil
  defp blank_nil(v), do: v

  # "YB4 (49 lb)", "WLP001 lot 4417 (3 bricks)".
  defp linked_text(p) do
    source = p["brink"] || p["lot"] || "a source"

    amount =
      cond do
        p["lb"] not in [nil, ""] -> "#{num(p["lb"])} lb"
        p["quantity"] not in [nil, ""] -> String.trim("#{num(p["quantity"])} #{p["unit"]}")
        true -> nil
      end

    if amount, do: "#{source} (#{amount})", else: source
  end

  defp lots_text(lots) when is_list(lots),
    do: Enum.map_join(lots, ", ", &"#{num(&1["amount"])} from #{&1["lot_number"]}")

  defp lots_text(_), do: ""

  defp amount(v, unit), do: String.trim("#{num(v)} #{unit}")

  defp positive?(v) do
    case parse(v) do
      nil -> false
      n -> n > 0
    end
  end

  # The UI's `num/2`: rounded to `places`, no trailing zeros ("1.50" → "1.5").
  defp num(v, places \\ 2)
  defp num(nil, _), do: ""
  defp num("", _), do: ""

  defp num(v, places) do
    case parse(v) do
      nil -> to_string(v)
      _ -> v |> bare(places) |> NumberText.group()
    end
  end

  # `num/2` without the grouping: what an event stores (D72 Stop 6c gap 21).
  defp bare(v, places \\ 2)
  defp bare(nil, _), do: ""
  defp bare("", _), do: ""

  defp bare(v, places) do
    case parse(v) do
      nil ->
        to_string(v)

      n ->
        n
        |> Float.round(places)
        |> Decimal.from_float()
        |> Decimal.normalize()
        |> Decimal.to_string(:normal)
    end
  end

  defp blank(""), do: "—"
  defp blank(nil), do: "—"
  defp blank(v), do: v

  defp parse(%Decimal{} = d), do: Decimal.to_float(d)
  defp parse(n) when is_number(n), do: n * 1.0

  # Events written between Stop 6b and 6c stored "1,250": the commas are grouping.
  defp parse(s) when is_binary(s) do
    case s |> String.trim() |> String.replace(",", "") |> Float.parse() do
      {n, _} -> n
      :error -> nil
    end
  end

  defp parse(_), do: nil

  defp fixed(n, places) when places <= 0,
    do: n |> Float.round(0) |> trunc() |> Integer.to_string() |> NumberText.group()

  defp fixed(n, places),
    do: :erlang.float_to_binary(n * 1.0, decimals: places) |> NumberText.group()

  defp clock(nil), do: "—"

  defp clock(%DateTime{} = at),
    do: at |> DateTime.shift_zone!(Recurrence.zone()) |> Calendar.strftime("%H:%M")

  defp clock(%NaiveDateTime{} = at), do: clock(DateTime.from_naive!(at, "Etc/UTC"))

  defp stringify(m) when is_map(m) and not is_struct(m),
    do: Map.new(m, fn {k, v} -> line_name(to_string(k), stringify(v)) end)

  defp stringify(l) when is_list(l), do: Enum.map(l, &stringify/1)
  defp stringify(v), do: v

  # D69 lead decisions 6_1 #3: a product with no manufacturer is "… · None"
  # in the library (D65 decision 8); a sentence names it without the maker
  # ("Checked Dextrose Dry: 40 lb", not "Dextrose Dry · None: 40 lb"). Read
  # here, so events saved before say it the same way.
  defp line_name("line", v) when is_binary(v),
    do: {"line", RockcutApi.Ingredients.Products.line_name(v)}

  defp line_name(k, v), do: {k, v}
end
