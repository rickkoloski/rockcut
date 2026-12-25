defmodule RockcutApi.Production.BitteringAnswers do
  @moduledoc """
  D72 Stop 0, task 7094 (D66 DEV QA GAP 1; spec decisions 25–26): the
  bittering default's question is answered **once** per turn and bittering
  line, and the answer is kept on the server.

    * **Yes** makes one draft (`Recipes.bittering_draft/3`) in the same
      `BEGIN IMMEDIATE` transaction and stores its id; a repeated Yes (a
      double tap, two people) answers with the stored draft, no new one.
    * **No** is stored; the question isn't asked again on that turn and line,
      also after a reload (`TurnCalc`'s `bittering_default` reads
      `answered?/2`).

  Both write a turn event (`bittering`): "Bittering default: made Draft 2
  (Hop A 2 lb, was 1.5 lb)" / "Bittering default: kept 1.5 lb". People only
  (`Authz` `:bittering_draft`, as D66).
  """
  import Ecto.Query

  alias RockcutApi.Repo
  alias RockcutApi.Accounts.User
  alias RockcutApi.Brewing.Batch

  alias RockcutApi.Production.{
    BatchCopy,
    BatchRecipeLine,
    BrewDay,
    BrewTurnBitteringAnswer,
    TurnCalc
  }

  alias RockcutApi.Recipes
  alias RockcutApi.Recipes.{Calc, Line, Version}

  @doc """
  Answer turn `n`'s bittering question as `actor`: `attrs["answer"]` `"yes"`
  (default; `attrs["lb"]`, the suggested amount) or `"no"`. `{:ok, %{answer,
  draft, repeat}}` (`draft` the Version a Yes made, nil for No; `repeat`
  true when the turn and line were answered already).
  """
  def answer(%Batch{} = batch, n, attrs, %User{} = actor) do
    attrs = Map.new(attrs, fn {k, v} -> {to_string(k), v} end)

    # Answered in the meantime by someone else: answer with theirs.
    case once(batch, n, attrs, actor) do
      {:error, :answered} -> once(batch, n, attrs, actor)
      other -> other
    end
  end

  defp once(batch, n, attrs, actor) do
    Repo.transaction(
      fn ->
        {batch, turn} = BrewDay.writable_turn!(batch, n)
        vid = BatchCopy.turn_version(batch, turn.turn_number) || Repo.rollback(:not_found)
        line = bittering_line(vid) || invalid!("This recipe has no bittering hop.")

        case Repo.get_by(BrewTurnBitteringAnswer, brew_turn_id: turn.id, recipe_line_id: line.id) do
          %BrewTurnBitteringAnswer{} = a ->
            %{
              answer: a.answer,
              draft: a.recipe_version_id && Repo.get(Version, a.recipe_version_id),
              repeat: true
            }

          nil ->
            write!(batch, turn, vid, line, answer!(attrs["answer"]), attrs["lb"], actor)
        end
      end,
      mode: :immediate
    )
  end

  defp write!(batch, turn, vid, line, answer, lb, actor) do
    draft =
      if answer == "yes" do
        # D72 Stop 6b gap 18: the draft keeps the lots its weight was sized for.
        {_read, lines, _salts} = BrewDay.turn_lines(batch, turn)

        case Recipes.bittering_draft(vid, lb, actor, TurnCalc.bittering_lots(vid, lines)) do
          {:ok, d} -> d
          {:error, reason} -> Repo.rollback(reason)
        end
      end

    batch_line =
      Repo.one(
        from(l in BatchRecipeLine,
          where:
            l.batch_id == ^batch.id and l.recipe_version_id == ^vid and
              l.source_line_id == ^line.id,
          order_by: l.id,
          limit: 1,
          select: l.id
        )
      )

    %BrewTurnBitteringAnswer{
      brew_turn_id: turn.id,
      recipe_line_id: line.id,
      batch_recipe_line_id: batch_line,
      answer: answer,
      recipe_version_id: draft && draft.id,
      by_id: actor.id,
      device_id: actor.on_device_id,
      at: DateTime.utc_now(:second)
    }
    |> Ecto.Changeset.change()
    |> Ecto.Changeset.unique_constraint([:brew_turn_id, :recipe_line_id])
    |> Repo.insert()
    |> case do
      {:ok, _} -> :ok
      # Answered in the meantime: nothing of this one stays.
      {:error, _} -> Repo.rollback(:answered)
    end

    BrewDay.event!(turn, "bittering", actor, %{
      answer: answer,
      line: hop_name(line),
      was:
        lb_text(
          Calc.convert(Decimal.to_float(line.amount || Decimal.new(0)), line.unit || "lb", "lb")
        ),
      lb: draft && draft_lb(draft),
      draft_id: draft && draft.id,
      draft: draft && Version.display_label(draft)
    })

    %{answer: answer, draft: draft, repeat: false}
  end

  @doc "Whether turn `turn_id` answered the question for recipe line `line_id`."
  def answered?(nil, _line_id), do: false

  def answered?(turn_id, line_id),
    do:
      Repo.exists?(
        from(a in BrewTurnBitteringAnswer,
          where: a.brew_turn_id == ^turn_id and a.recipe_line_id == ^line_id
        )
      )

  @doc "Turn `turn_id`'s Yes answers with their drafts, for the screen: `[%{line_id, version_id, recipe_id, label, status}]`."
  def drafts(nil), do: []

  def drafts(turn_id) do
    Repo.all(
      from(a in BrewTurnBitteringAnswer,
        join: v in Version,
        on: v.id == a.recipe_version_id,
        where: a.brew_turn_id == ^turn_id and a.answer == "yes",
        order_by: a.id,
        select: {a.recipe_line_id, v}
      )
    )
    |> Enum.map(fn {line_id, v} ->
      %{
        line_id: line_id,
        version_id: v.id,
        recipe_id: v.recipe_id,
        label: Version.display_label(v),
        # D69 Stop 0 (D72 gap 13): a draft has no number until it's published.
        status: v.status
      }
    end)
  end

  defp answer!(nil), do: "yes"
  defp answer!(a) when a in ["yes", "no"], do: a
  defp answer!(_), do: invalid!("Answer Yes or No.")

  defp bittering_line(vid),
    do:
      Repo.one(
        from(l in Line,
          where: l.version_id == ^vid and l.bittering == true,
          order_by: l.id,
          limit: 1,
          preload: :ingredient
        )
      )

  defp draft_lb(%Version{id: id}) do
    case Repo.one(from(l in Line, where: l.version_id == ^id and l.bittering == true, limit: 1)) do
      nil -> nil
      l -> lb_text(Calc.convert(Decimal.to_float(l.amount), l.unit || "lb", "lb"))
    end
  end

  defp hop_name(%Line{ingredient: %{name: name}, form: form}),
    do: Enum.join(Enum.reject([name, form], &is_nil/1), " ")

  defp hop_name(_), do: "the bittering hop"

  defp lb_text(nil), do: nil

  defp lb_text(n),
    do:
      n
      |> Kernel.*(1.0)
      |> Float.round(2)
      |> Decimal.from_float()
      |> Decimal.normalize()
      |> Decimal.to_string(:normal)

  defp invalid!(sentence), do: Repo.rollback({:invalid, %{base: [sentence]}})
end
