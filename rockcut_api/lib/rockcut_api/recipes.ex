defmodule RockcutApi.Recipes do
  @moduledoc """
  D68: recipes, their versions (drafts and published), lines, steps and
  salts (spec §4). Stop 1 has the data and the publish rule; the routes and
  the draft writes come in Stop 2. The numbers are `Recipes.Calc`'s, from
  `Recipes.CalcInput`.
  """
  import Ecto.Query

  alias RockcutApi.Repo
  alias RockcutApi.Accounts.User
  alias RockcutApi.Recipes.{Calc, CalcInput, Version}

  @doc "Every number in spec §5 for a version (an id or a `%Version{}`)."
  def calc(version), do: version |> CalcInput.build() |> Calc.calculate()

  @doc """
  §4.1: publish a draft as `"minor"` or `"major"`, as `user`. The number is
  taken at that moment from the recipe's highest published x.y: x.(y+1) or
  (x+1).0; a recipe's first is 1.0 either way. It's read and written in one
  `BEGIN IMMEDIATE` transaction, so two publishes at once take different
  numbers. The draft's name goes (a published version has none); the other
  drafts stay drafts.

  `{:ok, version}`; `{:error, :not_found}`; `{:error, {:invalid, errors}}`
  for a published version or another kind.
  """
  def publish(version_id, kind, %User{} = user) do
    Repo.transaction(
      fn ->
        with {:ok, kind} <- kind(kind),
             %Version{status: "draft"} = draft <- Repo.get(Version, version_id) do
          {major, minor} = next_number(draft.recipe_id, kind)

          draft
          |> Ecto.Changeset.change(
            status: "published",
            major: major,
            minor: minor,
            name: nil,
            published_at: DateTime.utc_now(:second),
            published_by_id: user.id,
            lock_version: draft.lock_version + 1
          )
          |> Repo.update!()
        else
          nil -> Repo.rollback(:not_found)
          %Version{} -> Repo.rollback({:invalid, %{base: ["This version is published already"]}})
          {:error, errors} -> Repo.rollback({:invalid, errors})
        end
      end,
      mode: :immediate
    )
  end

  defp kind(kind) when kind in ["minor", "major"], do: {:ok, kind}
  defp kind(_), do: {:error, %{kind: ["must be minor or major"]}}

  @doc "The number a `kind` publish takes now in `recipe_id`."
  def next_number(recipe_id, kind) do
    highest =
      from(v in Version,
        where: v.recipe_id == ^recipe_id and v.status == "published",
        order_by: [desc: v.major, desc: v.minor],
        limit: 1,
        select: {v.major, v.minor}
      )
      |> Repo.one()

    case {highest, kind} do
      {nil, _} -> {1, 0}
      {{major, minor}, "minor"} -> {major, minor + 1}
      {{major, _}, "major"} -> {major + 1, 0}
    end
  end
end
