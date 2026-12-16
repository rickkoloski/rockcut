defmodule RockcutApi.Production.Substitutions do
  @moduledoc """
  D67 §6.2 item 2 (decision 7, L10, L13): **Use a substitute** on a batch.
  A planned batch's grain line (Grist) uses one of the line's product's
  substitutes (`Ingredients.Substitutes`) instead: that batch's need moves
  to the substitute (`Planning.NeedInput` reads `batch_substitutions`); the
  recipe isn't changed. The amount is per turn in the line's unit, the
  line's own unless the brewer changes it (L10: no extract adjustment).

  A schedule write: the controller runs it in `Production.Undo.track/4`
  (the rows follow their batch), so the snackbar's Undo takes it back; the
  Need section's **Remove** is the later way back. Each change writes a
  History line. Any Brewery member, and the brewhouse device with a staff
  code (L13).

  Refused with a sentence: a batch that's brewed, a split's part (the
  parent brews the grain), a line that isn't one of the batch's recipe's
  grain lines, a product that isn't on the line's product's list, an
  amount that isn't more than 0.

  Changing a batch's recipe or version removes its substitutions
  (`clear!/2`): they name the old version's lines.
  """
  import Ecto.Query

  alias RockcutApi.Repo
  alias RockcutApi.Brewing.Batch
  alias RockcutApi.Ingredients.{Products, Substitutes}
  alias RockcutApi.Production.{BatchHistory, BatchSubstitution}
  alias RockcutApi.Recipes.Line

  @max_amount Decimal.new(100_000)

  @doc """
  Use `attrs["product_id"]` for `attrs["line_id"]` on `batch` (replacing a
  substitution the line already has), `attrs["amount"]` per turn (default:
  the line's). `{:ok, substitution}` or `{:error, {:invalid, …}}`.
  """
  def put(%Batch{} = batch, attrs, actor) do
    Repo.transaction(fn ->
      line = line!(batch, attrs["line_id"])
      product_id = RockcutApi.Ids.parse(attrs["product_id"])

      unless product_id && product_id in Substitutes.ids(line.product_id),
        do: rollback("Pick one of #{name(line.product_id)}'s substitutes.")

      amount = amount!(attrs["amount"], line)
      existing = Repo.get_by(BatchSubstitution, batch_id: batch.id, recipe_line_id: line.id)
      now = DateTime.utc_now(:second)

      sub =
        case existing do
          nil ->
            Repo.insert!(%BatchSubstitution{
              batch_id: batch.id,
              recipe_line_id: line.id,
              product_id: product_id,
              amount: amount,
              inserted_at: now,
              updated_at: now
            })

          s ->
            s |> Ecto.Changeset.change(product_id: product_id, amount: amount) |> Repo.update!()
        end

      BatchHistory.add!(
        batch.id,
        [
          "Substitute: #{name(line.product_id)} → #{name(product_id)} (#{per_turn(amount, line)})"
        ],
        actor
      )

      sub
    end)
  end

  @doc "Remove `batch`'s substitution for `line_id` (back to the recipe's product). `{:ok, :removed}`."
  def remove(%Batch{} = batch, line_id, actor) do
    Repo.transaction(fn ->
      planned!(batch)
      id = RockcutApi.Ids.parse(line_id)

      case id && Repo.get_by(BatchSubstitution, batch_id: batch.id, recipe_line_id: id) do
        nil ->
          rollback("That line has no substitute.")

        s ->
          line = Repo.get!(Line, s.recipe_line_id)
          Repo.delete!(s)

          BatchHistory.add!(
            batch.id,
            ["Substitute removed: #{name(s.product_id)} (back to #{name(line.product_id)})"],
            actor
          )

          :removed
      end
    end)
  end

  @doc """
  Remove every substitution of `batch_id` (its recipe or version changed),
  with a History line naming them. Inside the caller's transaction.
  """
  def clear!(batch_id, actor) do
    subs =
      Repo.all(
        from(s in BatchSubstitution,
          join: l in Line,
          on: l.id == s.recipe_line_id,
          where: s.batch_id == ^batch_id,
          order_by: s.id,
          select: {s.product_id, l.product_id}
        )
      )

    if subs != [] do
      Repo.delete_all(from(s in BatchSubstitution, where: s.batch_id == ^batch_id))

      text =
        subs
        |> Enum.map(fn {sub, orig} -> "#{name(orig)} → #{name(sub)}" end)
        |> Enum.join(", ")

      BatchHistory.add!(batch_id, ["Substitutes removed with the recipe change: #{text}"], actor)
    end

    :ok
  end

  @doc false
  def own_recipe_sentence,
    do:
      "This batch has its own recipe: replace the line there (batch page → Recipe), not with a substitute."

  @doc "`%{line_id => substitute product id}` for `batch_id`."
  def for_batch(batch_id) do
    Repo.all(
      from(s in BatchSubstitution,
        where: s.batch_id == ^batch_id,
        select: {s.recipe_line_id, s.product_id}
      )
    )
    |> Map.new()
  end

  ## Checks

  defp planned!(%Batch{} = batch) do
    cond do
      batch.split_parent_id ->
        rollback("The grain is brewed with the parent batch. Use the substitute there.")

      batch.status != "planned" ->
        rollback("This batch is brewed. A substitute changes only a planned batch.")

      true ->
        :ok
    end
  end

  # The batch's recipe's grain line `line_id`.
  defp line!(batch, line_id) do
    planned!(batch)

    # D66 §4.1: a batch with its own recipe changes the line there.
    if RockcutApi.Production.BatchCopy.copied?(batch.id, batch.recipe_version_id),
      do: rollback(own_recipe_sentence())

    id = RockcutApi.Ids.parse(line_id)

    line =
      batch.recipe_version_id && id &&
        Repo.one(
          from(l in Line,
            where:
              l.id == ^id and l.version_id == ^batch.recipe_version_id and
                l.section == "grist" and not is_nil(l.product_id)
          )
        )

    cond do
      is_nil(line) ->
        rollback("Pick a grain line of this batch's recipe.")

      not Substitutes.grain?(
        Repo.preload(Repo.get!(RockcutApi.Ingredients.Product, line.product_id),
          ingredient: [category: :parent]
        )
      ) ->
        rollback("Only grain has substitutes.")

      true ->
        line
    end
  end

  defp amount!(nil, %Line{amount: %Decimal{} = a}), do: a
  defp amount!("", line), do: amount!(nil, line)

  defp amount!(raw, _line) do
    case parse(raw) do
      %Decimal{} = d ->
        if Decimal.gt?(d, 0) and Decimal.compare(d, @max_amount) != :gt,
          do: d,
          else: rollback("The amount must be more than 0 and at most 100,000.")

      nil ->
        rollback("The amount must be a number, like 12.5.")
    end
  end

  defp parse(n) when is_integer(n), do: Decimal.new(n)
  defp parse(n) when is_float(n), do: Decimal.from_float(n)

  defp parse(s) when is_binary(s) do
    case Decimal.parse(String.trim(s)) do
      {d, ""} -> d
      _ -> nil
    end
  end

  defp parse(_), do: nil

  defp per_turn(amount, line) do
    "#{amount |> Decimal.normalize() |> Decimal.to_string(:normal)} #{line.unit || "lb"} per turn"
  end

  defp name(nil), do: "the recipe's product"

  defp name(product_id) do
    case Products.get(product_id) do
      nil -> "a removed product"
      p -> Products.display_name(p)
    end
  end

  defp rollback(sentence), do: Repo.rollback({:invalid, %{base: [sentence]}})
end
