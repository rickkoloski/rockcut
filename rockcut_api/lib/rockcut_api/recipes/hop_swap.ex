defmodule RockcutApi.Recipes.HopSwap do
  @moduledoc """
  D66 §5.6 (decisions 19, 20): the **hop swap** suggestions for a turn whose
  IBU is outside its target ± the IBU tolerance. Pure: the turn screen
  shows them and changes only what the brewer picks; nothing here is ever
  applied by itself, no amount is ever negative, and inside the tolerance
  there is nothing to suggest.

  ## Input

      %{lines: [%{id, name, checked, bittering, lb, ibu, ibu_per_lb,
                  planned_ibu}],   # brew-day hop lines, in the order they go in
        target: ibu | nil,          # the recipe's (brand's) target
        tolerance: 2.0,             # Brewery setting
        turn: 1,                    # the turn's number
        aim: "recipe" | "batch_average",
        batch: %{turns: k, average: ibu} | nil}  # the batch's other turns so far

  `ibu` is the line's IBU now (at its lots' alpha), `ibu_per_lb` the IBU of
  one lb of it, `planned_ibu` its IBU at the recipe's expected lot.

  ## Output

  `%{status, total, aim_target, phase, suggestions}`:

    * `status`: `"no_target"`, `"within"`, `"over"` or `"under"`;
    * `aim_target`: what the turn aims for. Turn 1, or `aim: "recipe"`: the
      target. Turn 2+ with `aim: "batch_average"`: the IBU that brings the
      batch's average back to the target (never below 0);
    * `phase`: `"before_bittering"` (a bittering line that isn't checked)
      or `"after_bittering"`;
    * `suggestions`, each a separate choice:
      - before the bittering, over: `%{kind: "bittering", line_id, lb}` (the
        bittering at the amount that hits the target, 0 at the least) and,
        when even 0 isn't enough, `%{kind: "reduce_line", line_id, lb}` for
        the line that took the turn over (the most IBU above its plan);
      - before the bittering, under: `"bittering"` raised to hit the target;
      - after the bittering, over: `%{kind: "current_addition", line_id,
        lb, choices}` for the next hop not yet in, `choices` skip (0), keep
        (the amount) and portion (the amount that hits the target, when it's
        between them);
      - after the bittering, under: nothing (the brewer is told).
  """

  @doc "Decision 19's suggestions for a turn (see the moduledoc)."
  def suggest(input) do
    lines = input.lines
    total = sum(lines, & &1.ibu)
    target = num_or_nil(input[:target])
    tolerance = num_or_nil(input[:tolerance]) || 2.0
    bittering = Enum.find(lines, & &1.bittering)

    phase =
      if bittering && not bittering.checked, do: "before_bittering", else: "after_bittering"

    aim = aim_target(target, input)

    base = %{status: nil, total: total, aim_target: aim, phase: phase, suggestions: []}

    cond do
      is_nil(aim) ->
        %{base | status: "no_target"}

      abs(total - aim) <= tolerance + 1.0e-9 ->
        %{base | status: "within"}

      total > aim and phase == "before_bittering" ->
        %{base | status: "over", suggestions: over_before(lines, bittering, total - aim)}

      total > aim ->
        %{base | status: "over", suggestions: over_after(lines, total - aim)}

      phase == "before_bittering" ->
        %{base | status: "under", suggestions: under_before(bittering, aim - total)}

      true ->
        %{base | status: "under"}
    end
  end

  # Turn 2+ may aim to bring the batch's average back: with k turns before
  # it at an average A, this turn's T = target × (k + 1) − A × k.
  defp aim_target(nil, _input), do: nil

  defp aim_target(target, input) do
    case {input[:aim], input[:turn], input[:batch]} do
      {"batch_average", n, %{turns: k, average: avg}}
      when is_integer(n) and n > 1 and is_integer(k) and k > 0 and is_number(avg) ->
        max(target * (k + 1) - avg * k, 0.0)

      _ ->
        target
    end
  end

  defp over_before(lines, bittering, drop) do
    per_lb = num(bittering.ibu_per_lb)

    cond do
      per_lb > 0 and num(bittering.ibu) >= drop - 1.0e-9 ->
        [suggestion("bittering", bittering, num(bittering.lb) - drop / per_lb)]

      true ->
        left = drop - num(bittering.ibu)
        reduce = over_line(lines)

        [suggestion("bittering", bittering, 0.0)] ++
          if reduce && num(reduce.ibu_per_lb) > 0,
            do: [
              suggestion("reduce_line", reduce, num(reduce.lb) - left / num(reduce.ibu_per_lb))
            ],
            else: []
    end
  end

  # The line that took the turn over: the most IBU above its plan (else the
  # most IBU), never the bittering.
  defp over_line(lines) do
    candidates = Enum.reject(lines, & &1.bittering)

    above =
      candidates
      |> Enum.filter(&(num(&1.ibu) - num(Map.get(&1, :planned_ibu) || &1.ibu) > 1.0e-9))
      |> Enum.max_by(&(num(&1.ibu) - num(&1.planned_ibu)), fn -> nil end)

    above || Enum.max_by(candidates, &num(&1.ibu), fn -> nil end)
  end

  defp over_after(lines, drop) do
    case Enum.find(lines, &(not &1.checked and not &1.bittering and num(&1.lb) > 0)) do
      nil ->
        []

      line ->
        per_lb = num(line.ibu_per_lb)
        keep = num(line.lb)
        portion = if per_lb > 0, do: max(keep - drop / per_lb, 0.0), else: keep

        choices =
          [%{kind: "skip", lb: 0.0}, %{kind: "keep", lb: keep}] ++
            if(portion > 1.0e-9 and portion < keep - 1.0e-9,
              do: [%{kind: "portion", lb: portion}],
              else: []
            )

        [
          %{
            kind: "current_addition",
            line_id: line.id,
            name: line[:name],
            from_lb: keep,
            lb: portion,
            choices: choices
          }
        ]
    end
  end

  defp under_before(bittering, rise) do
    per_lb = num(bittering.ibu_per_lb)

    if per_lb > 0,
      do: [suggestion("bittering", bittering, num(bittering.lb) + rise / per_lb)],
      else: []
  end

  defp suggestion(kind, line, lb),
    do: %{
      kind: kind,
      line_id: line.id,
      name: line[:name],
      from_lb: num(line.lb),
      lb: max(lb, 0.0)
    }

  defp sum(list, fun), do: Enum.reduce(list, 0.0, &(num(fun.(&1)) + &2))

  defp num_or_nil(nil), do: nil
  defp num_or_nil(v), do: num(v)

  defp num(%Decimal{} = d), do: Decimal.to_float(d)
  defp num(n) when is_integer(n), do: n * 1.0
  defp num(n) when is_float(n), do: n
  defp num(nil), do: 0.0
end
