defmodule RockcutApi.Production.AttachRecipes do
  @moduledoc """
  D67 L15: the one-time release step. Each unbrewed batch on the schedule
  (planned or pencilled, not a split's part) with no recipe gets its brand's
  default (`BatchRecipe.default_version/1`), default turns and the default
  day split (blank); a brand with no recipe in use leaves its batches
  without one. Each batch gets a History line ("Recipe: none → … (release)").

  **Dry run by default** (`dry_run: false` writes, in one `BEGIN IMMEDIATE`
  transaction). The summary has counts per brand and the version label
  given, never recipe contents.
  """
  import Ecto.Query, only: [from: 2]

  alias RockcutApi.Repo
  alias RockcutApi.Brewing.Batch
  alias RockcutApi.Production.{BatchHistory, BatchRecipe, BatchVessel}

  @doc """
  `{:ok, %{dry_run, brands: [%{brand, recipe, planned, pencilled}], attached,
  without}}`: per brand the version label it gets (nil: none) and how many
  planned and pencilled batches; `attached` and `without` in all.
  """
  def run(opts \\ []) do
    dry_run = Keyword.get(opts, :dry_run, true)

    Repo.transaction(
      fn ->
        batches =
          Repo.all(
            from(b in Batch,
              where:
                b.status == "planned" and is_nil(b.recipe_version_id) and
                  is_nil(b.split_parent_id) and
                  b.id in subquery(from(v in BatchVessel, select: v.batch_id)),
              order_by: b.id,
              preload: :brand
            )
          )

        defaults =
          batches
          |> Enum.map(& &1.brand_id)
          |> Enum.uniq()
          |> Map.new(&{&1, BatchRecipe.default_version(&1)})

        unless dry_run do
          for b <- batches, v = defaults[b.brand_id] do
            turns = BatchRecipe.default_turns(b.volume_bbl, v.target_yield_bbl)

            b
            |> Ecto.Changeset.change(recipe_version_id: v.id, turns: turns, day_one_turns: nil)
            |> Repo.update!()
            # D66: a row per turn.
            |> RockcutApi.Production.BrewTurns.sync!()

            BatchHistory.add!(b.id, ["Recipe: none → #{BatchRecipe.label(v)} (release)"], nil)
          end
        end

        brands =
          batches
          |> Enum.group_by(&{&1.brand && &1.brand.name, &1.brand_id})
          |> Enum.map(fn {{name, brand_id}, list} ->
            %{
              brand: name,
              recipe: BatchRecipe.label(defaults[brand_id]),
              planned: Enum.count(list, &(!&1.pencilled)),
              pencilled: Enum.count(list, & &1.pencilled)
            }
          end)
          |> Enum.sort_by(&(&1.brand || ""))

        %{
          dry_run: dry_run,
          brands: brands,
          attached: Enum.count(batches, &defaults[&1.brand_id]),
          without: Enum.count(batches, &is_nil(defaults[&1.brand_id]))
        }
      end,
      mode: :immediate
    )
  end

  @doc "The summary as lines to print."
  def format({:ok, s}) do
    head =
      if s.dry_run,
        do: "DRY RUN (nothing written). Pass dry_run: false to attach.",
        else: "Attached."

    rows =
      for b <- s.brands do
        "  #{b.brand}: #{b.planned} planned, #{b.pencilled} pencilled → #{b.recipe || "no recipe in use (left without)"}"
      end

    Enum.join(
      [head | rows] ++ ["#{s.attached} batches get a recipe; #{s.without} stay without one."],
      "\n"
    )
  end

  def format(other), do: "Failed: #{inspect(other)}"
end
