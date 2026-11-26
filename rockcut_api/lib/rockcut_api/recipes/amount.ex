defmodule RockcutApi.Recipes.Amount do
  @moduledoc """
  D68 spec §2.9, §6.3 (Stop 2 lead decisions 5): a recipe line's amount as
  typed. The API reads `amount_text` itself and never trusts a client's
  `amount`. Numbers with `+ − x × * / ( )` (`-` and `−` both subtract; `x`,
  `X`, `×` and `*` multiply), then an optional unit, converted to the line's
  unit. The result is kept to 4 decimals (half up) in the line's unit.

  Units (any case): `lb` (lbs, pound, pounds), `oz` (ounce, ounces), `g`
  (gram, grams), `kg`, `mL` (ml), `L` (l), `fl oz`, `gal`, and for a line
  counted in `each`: each, ea, tablet, tablets, and the product's own label
  (bricks, pitchables). Weights convert among themselves, volumes among
  themselves; nothing converts between the two or to and from `each`.

  Stop 3's `amountExpr.ts` must agree with this table (line unit → result):

  | Typed | Line unit | Result |
  |---|---|---|
  | `55` | lb | 55 |
  | `55 x 1.5` | lb | 82.5 |
  | `55 X 1.5`, `55 × 1.5`, `55*1.5` | lb | 82.5 |
  | `(10 + 5) / 2` | lb | 7.5 |
  | `10 − 2` (U+2212), `10 - 2` | lb | 8 |
  | `.5` | lb | 0.5 |
  | `8 oz` | lb | 0.5 |
  | `2 x 8 oz` | lb | 1 |
  | `100 g` | lb | 0.2205 |
  | `1 kg` | lb | 2.2046 |
  | `1 lb` | oz | 16 |
  | `250 mL` | L | 0.25 |
  | `1 L` | mL | 1000 |
  | `16 fl oz` | mL | 473.1765 |
  | `3 tablets` | each (Tablet) | 3 |
  | `55 / 7` | lb | 7.8571 |
  | `` (blank) | any | nil (cleared) |
  | `5 x`, `abc`, `1,5`, `5.`, `2 lb` on an each line, `8 mL` on a lb line, `5 / 0`, `(5` | | "Use numbers with + − x / ( ), such as 55 x 1.5" |
  | `-5`, `2 - 5` | | "Amounts can't be negative." |
  """

  alias RockcutApi.Recipes.Calc

  @bad "Use numbers with + − x / ( ), such as 55 x 1.5"
  @negative "Amounts can't be negative."

  def bad_message, do: @bad
  def negative_message, do: @negative

  @aliases %{
    "lb" => "lb",
    "lbs" => "lb",
    "pound" => "lb",
    "pounds" => "lb",
    "oz" => "oz",
    "ounce" => "oz",
    "ounces" => "oz",
    "g" => "g",
    "gram" => "g",
    "grams" => "g",
    "kg" => "kg",
    "ml" => "mL",
    "l" => "L",
    "fl oz" => "fl oz",
    "gal" => "gal",
    "each" => "each",
    "ea" => "each",
    "tablet" => "each",
    "tablets" => "each"
  }

  @doc """
  `text` as an amount in `line_unit`: `{:ok, Decimal}`, `{:ok, nil}` for a
  blank, or `{:error, sentence}`. `label` is the product's own unit word
  ("tablets", "bricks"), read as `each`.
  """
  def parse(text, line_unit, label \\ nil)
  def parse(nil, _line_unit, _label), do: {:ok, nil}

  def parse(text, line_unit, label) when is_binary(text) do
    text = String.trim(text)

    cond do
      text == "" ->
        {:ok, nil}

      String.contains?(text, ",") ->
        {:error, @bad}

      true ->
        with {:ok, expr, unit} <- split_unit(text),
             {:ok, unit} <- unit(unit, line_unit, label),
             {:ok, tokens} <- tokenize(expr),
             {:ok, value} <- evaluate(tokens),
             :ok <- not_negative(value),
             {:ok, value} <- convert(value, unit, line_unit) do
          {:ok, Decimal.round(value, 4) |> Decimal.normalize() |> zero_scale()}
        end
    end
  end

  def parse(_text, _line_unit, _label), do: {:error, @bad}

  # "55 x 1.5 lb" → {"55 x 1.5", "lb"}: the expression ends with its last
  # digit or ")"; what follows is the unit.
  defp split_unit(text) do
    case Regex.run(~r/\A(.*[\d\)])\s*([^\d\)]*)\z/su, text) do
      [_, expr, unit] -> {:ok, expr, String.trim(unit)}
      _ -> {:error, @bad}
    end
  end

  defp unit("", line_unit, _label), do: {:ok, line_unit}

  defp unit(word, line_unit, label) do
    word = word |> String.downcase() |> String.replace(~r/\s+/, " ")
    label = label && String.downcase(label)

    case Map.get(@aliases, word) do
      nil when word == label -> {:ok, "each"}
      nil -> {:error, @bad}
      "each" when line_unit != "each" -> {:error, @bad}
      unit -> {:ok, unit}
    end
  end

  ## Tokens

  defp tokenize(expr), do: do_tokenize(expr, [])

  defp do_tokenize("", acc), do: {:ok, Enum.reverse(acc)}

  # Spaces separate tokens: "5 5" is two numbers (refused), never 55.
  defp do_tokenize(<<c::utf8, rest::binary>>, acc) when c in [?\s, ?\t, 0x00A0],
    do: do_tokenize(rest, acc)

  defp do_tokenize(<<c::utf8, rest::binary>>, acc) when c in [?+, ?-, 0x2212] do
    do_tokenize(rest, [if(c == ?+, do: :plus, else: :minus) | acc])
  end

  defp do_tokenize(<<c::utf8, rest::binary>>, acc) when c in [?x, ?X, ?*, 0x00D7],
    do: do_tokenize(rest, [:times | acc])

  defp do_tokenize("/" <> rest, acc), do: do_tokenize(rest, [:divide | acc])
  defp do_tokenize("(" <> rest, acc), do: do_tokenize(rest, [:open | acc])
  defp do_tokenize(")" <> rest, acc), do: do_tokenize(rest, [:close | acc])

  defp do_tokenize(text, acc) do
    case Regex.run(~r/\A(\d+(?:\.\d*)?|\.\d+)(.*)\z/s, text) do
      [_, number, rest] -> do_tokenize(rest, [{:number, decimal(number)} | acc])
      _ -> {:error, @bad}
    end
  end

  defp decimal(text) do
    text = if String.ends_with?(text, "."), do: text <> "0", else: text
    text = if String.starts_with?(text, "."), do: "0" <> text, else: text
    Decimal.new(text)
  end

  ## Evaluation (recursive descent: sum of products of signed factors)

  defp evaluate(tokens) do
    case sum(tokens) do
      {:ok, value, []} -> {:ok, value}
      _ -> {:error, @bad}
    end
  catch
    :bad -> {:error, @bad}
  end

  defp sum(tokens) do
    with {:ok, left, rest} <- product(tokens), do: sum_rest(left, rest)
  end

  defp sum_rest(left, [op | rest]) when op in [:plus, :minus] do
    with {:ok, right, rest} <- product(rest) do
      sum_rest(
        if(op == :plus, do: Decimal.add(left, right), else: Decimal.sub(left, right)),
        rest
      )
    end
  end

  defp sum_rest(left, rest), do: {:ok, left, rest}

  defp product(tokens) do
    with {:ok, left, rest} <- factor(tokens), do: product_rest(left, rest)
  end

  defp product_rest(left, [op | rest]) when op in [:times, :divide] do
    with {:ok, right, rest} <- factor(rest) do
      cond do
        op == :times -> product_rest(Decimal.mult(left, right), rest)
        Decimal.eq?(right, 0) -> throw(:bad)
        true -> product_rest(Decimal.div(left, right), rest)
      end
    end
  end

  defp product_rest(left, rest), do: {:ok, left, rest}

  defp factor([:minus | rest]) do
    with {:ok, value, rest} <- factor(rest), do: {:ok, Decimal.negate(value), rest}
  end

  defp factor([:plus | rest]), do: factor(rest)
  defp factor([{:number, n} | rest]), do: {:ok, n, rest}

  defp factor([:open | rest]) do
    case sum(rest) do
      {:ok, value, [:close | rest]} -> {:ok, value, rest}
      _ -> throw(:bad)
    end
  end

  defp factor(_), do: throw(:bad)

  defp not_negative(value),
    do: if(Decimal.negative?(value), do: {:error, @negative}, else: :ok)

  defp convert(value, unit, unit), do: {:ok, value}

  defp convert(value, from, to) do
    case Calc.convert(Decimal.to_float(value), from, to) do
      nil -> {:error, @bad}
      n -> {:ok, Decimal.from_float(n)}
    end
  end

  # 8E+1 → 80 (no exponent when stored).
  defp zero_scale(%Decimal{exp: exp} = d) when exp > 0, do: Decimal.round(d, 0)
  defp zero_scale(d), do: d
end
