defmodule RockcutApi.Fermentation.ListValues do
  @moduledoc """
  D69 lead decisions 6_1 #1 (Matt, 2026-12-25): the Batches list's and the
  Brewery Dashboard's OG, FG, ABV and Ferm Start columns, from the ledger
  and Set FG, for a whole page of batches in a fixed number of queries
  (never one per row; the Dashboard is a hot screen).

    * **OG:** the blended OG of the batch's root's brewed turns
      (`Fermentation.Og.compute/1`, as the Summary's OG). Each turn's
      measured knockout volume when typed; otherwise the root's planned
      volume ÷ its turns (the Summary's volume comes from the recipe's
      math, which a list can't afford; with equal turns the blend is the
      same). Unknown when a brewed turn has no knockout gravity.
    * **FG:** Set FG's (`fg_plato`), blank until set.
    * **ABV:** the actual one (`abv`, with `abv_source` `recorded` /
      `calculated`) and the listed one (`listed_abv`, `listed_abv_text` when
      there is none, `listed_abv_flag`), from `Fermentation.Abv` (D73).
    * **Ferm Start:** day 0, the root's first Brew day
      (`Links.first_brew_on_by_root/1`, the Fermentation screen's day 0,
      QA fix 3 gap 25), once a turn has started or the batch is past
      planned. It was the first knockout's time, which with no knockout
      start typed fell back to when the OG was typed.
    * **Before D69:** a value the above can't give falls back to the
      batch's typed `actual_og`, `actual_fg` (SG), `actual_abv` and
      `ferm_start_date`.

  Gravities in °P with their SG (`og_plato`, `og_sg`, `fg_plato`, `fg_sg`);
  the UI shows the viewer's unit.
  """
  import Ecto.Query

  alias RockcutApi.Repo
  alias RockcutApi.Brewing.{Batch, BrewTurn}
  alias RockcutApi.Fermentation.{Abv, Links, Og, OgInput}
  alias RockcutApi.Production.BrewTurnReading
  alias RockcutApi.Recipes.Calc

  @keys ["og", "knockout_volume", "knockout_end", "knockout_start"]

  @doc "`%{batch_id => %{og_plato, og_sg, fg_plato, fg_sg, abv, abv_source, listed_abv, listed_abv_text, listed_abv_flag, ferm_start}}` for `batches` (their roots in the list or not)."
  def for_batches([]), do: %{}

  def for_batches(batches) do
    by_id = Map.new(batches, &{&1.id, &1})
    root_ids = batches |> Enum.map(&(&1.split_parent_id || &1.id)) |> Enum.uniq()

    # A part's root may be off the page (filtered by status): one query for those.
    roots =
      case Enum.reject(root_ids, &Map.has_key?(by_id, &1)) do
        [] ->
          by_id

        missing ->
          Map.merge(
            by_id,
            Map.new(Repo.all(from(b in Batch, where: b.id in ^missing)), &{&1.id, &1})
          )
      end

    # One query for the turns and their knockout readings (a left join), one
    # for the roots' first brew days (`Links.first_brew_on_by_root/1`, the
    # screen's day 0): two whatever the page.
    rows =
      Repo.all(
        from(t in BrewTurn,
          left_join: r in BrewTurnReading,
          on: r.brew_turn_id == t.id and r.key in ^@keys,
          where: t.batch_id in ^root_ids,
          select: {t, r}
        )
      )

    turns = rows |> Enum.map(&elem(&1, 0)) |> Enum.uniq_by(& &1.id)

    readings =
      rows
      |> Enum.reject(&is_nil(elem(&1, 1)))
      |> Enum.group_by(&elem(&1, 0).id, &elem(&1, 1))
      |> Map.new(fn {id, rs} -> {id, Map.new(rs, &{&1.key, &1})} end)

    brew_on = Links.first_brew_on_by_root(root_ids)

    turns_by_root = Enum.group_by(turns, & &1.batch_id)

    by_root =
      Map.new(root_ids, fn id ->
        {id, root_values(roots[id], Map.get(turns_by_root, id, []), readings, brew_on[id])}
      end)

    listed = Abv.listed_for(batches)

    Map.new(batches, fn b ->
      {b.id, values(b, by_root[b.split_parent_id || b.id], listed[b.id])}
    end)
  end

  defp root_values(nil, _turns, _readings, _brew_on), do: %{og: nil, start: nil}

  defp root_values(%Batch{} = root, turns, readings, brew_on) do
    planned = length(turns)
    fallback = planned > 0 && root.volume_bbl && Decimal.to_float(root.volume_bbl) / planned

    input =
      for t <- Enum.sort_by(turns, & &1.turn_number),
          t.status != "not_started",
          r = Map.get(readings, t.id, %{}),
          og = (r["og"] && r["og"].value && r["og"]) || nil,
          og != nil or t.status == "finished" do
        vol = r["knockout_volume"] && r["knockout_volume"].value

        %{
          turn: t.turn_number,
          at: elem(OgInput.knockout_at(r, og, t, brew_on), 0),
          plato: og && Calc.plato(Decimal.to_float(og.value)),
          volume: if(vol, do: Decimal.to_float(vol), else: fallback || nil)
        }
      end

    ledger = Og.compute(%{turns: input, additions: []})

    # Ferm Start is the screen's day 0 (Matt, QA fix 3 gap 25): the root's
    # first Brew day, once a turn has started or the batch is past planned
    # (a planned batch has no Ferm Start yet).
    started = root.status != "planned" or Enum.any?(turns, &(&1.status != "not_started"))

    %{og: ledger.og, start: if(started, do: brew_on)}
  end

  defp values(%Batch{} = b, root, listed) do
    actual = Abv.actual(b)
    og = root.og || sg_to_plato(b.actual_og)
    fg = num(b.fg_plato) || sg_to_plato(b.actual_fg)

    %{
      og_plato: round1(og),
      og_sg: sg3(og),
      fg_plato: round1(fg),
      fg_sg: sg3(fg),
      abv: actual.value,
      abv_source: actual.source,
      listed_abv: listed.value,
      listed_abv_text: listed.text,
      listed_abv_flag: listed.flag,
      ferm_start: root.start || b.ferm_start_date
    }
  end

  defp sg_to_plato(nil), do: nil
  defp sg_to_plato(sg), do: Calc.plato(num(sg))

  defp num(nil), do: nil
  defp num(%Decimal{} = d), do: Decimal.to_float(d)
  defp num(n) when is_number(n), do: n * 1.0

  defp round1(nil), do: nil
  defp round1(x), do: Float.round(x, 1)

  defp sg3(nil), do: nil
  defp sg3(p), do: Float.round(Calc.sg(p), 3)
end
