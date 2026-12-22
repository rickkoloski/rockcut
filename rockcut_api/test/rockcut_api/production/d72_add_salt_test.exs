defmodule RockcutApi.Production.D72AddSaltTest do
  @moduledoc """
  D72 Stop 3 (lead decision 4, L3): Add line's Salt section. A water salt
  added on brew day is a row of the turn's copy set on that turn only, with
  D66's salt part and kettle timing: kettle fill groups in Lauter and flame
  out in Post Boil (the turn's `kettle_timing`; `stages.ts` places it), the
  check takes the planned timing when none is sent, the Turn log names it,
  another turn doesn't list it, the batch recipe's salt save keeps it, and
  Make a draft folds it into the version's salt of the same ingredient.

  Made-up `[TEST]` recipes only.
  """
  use RockcutApiWeb.ConnCase, async: false

  import Ecto.Query
  import RockcutApi.PersonaFixtures, except: [reload: 1]
  import RockcutApi.ProductionFixtures

  alias RockcutApi.{IngredientFixtures, RecipeFixtures, Recipes, Repo, Tasks}
  alias RockcutApi.Brewing.BrewTurn
  alias RockcutApi.Production.{BatchCopy, BatchRecipeSalt, BrewDay}
  alias RockcutApi.Recipes.Salt

  setup do
    p = personas(~w(owner breweryMgr brewer1 bartender1))
    c = IngredientFixtures.grain_catalog!()
    d65 = IngredientFixtures.d65_catalog!()

    brand = brand!("[TEST] Salt brand")
    recipe = RecipeFixtures.recipe!(brand, %{name: "[TEST] Salt recipe"})
    draft = RecipeFixtures.version!(recipe)

    RecipeFixtures.line!(draft, %{
      section: "grist",
      product_id: c.product.id,
      amount: 100,
      amount_text: "100",
      unit: "lb",
      use: "mash"
    })

    RecipeFixtures.salt!(draft, %{
      ingredient_id: d65.gypsum.id,
      mash_oz: Decimal.new("1"),
      lauter_oz: Decimal.new(0),
      kettle_oz: Decimal.new(0)
    })

    {:ok, v} = Recipes.publish(draft.id, "minor", p["owner"])

    batch =
      plan!(brand, ale_template!(), Tasks.today(), %{
        "recipe_version_id" => v.id,
        "turns" => "2",
        "volume_bbl" => "14"
      })

    {:ok, _} = BrewDay.start_turn(batch, 1, %{}, p["brewer1"])
    %{p: p, user: p["brewer1"], batch: batch, d65: d65, version: v}
  end

  defp base(batch, n \\ 1), do: "/api/production/batches/#{batch.id}/turns/#{n}"
  defp salts(body), do: body["data"]["salts"]

  defp add(ctx, timing, amount) do
    call(ctx.user, :post, base(ctx.batch) <> "/lines", %{
      section: "salt",
      ingredient_id: ctx.d65.gypsum.id,
      amount_text: amount,
      timing: timing
    })
  end

  test "kettle fill (Lauter) and flame out (Post Boil), on this turn only", ctx do
    body = add(ctx, "kettle_fill", "2") |> json_response(200)
    assert is_integer(body["data"]["added_salt_id"])

    body = add(ctx, "flame_out", "0.5") |> json_response(200)
    added = Enum.filter(salts(body), & &1["added_on_brew_day"])

    assert Enum.map(added, &{&1["salt_part"], &1["kettle_timing"], &1["planned"]}) == [
             {"kettle", "kettle_fill", "2"},
             {"kettle", "flame_out", "0.5"}
           ]

    # The version's own mash salt stays as it was.
    assert [%{"salt_part" => "mash", "added_on_brew_day" => false, "kettle_timing" => nil}] =
             Enum.reject(salts(body), & &1["added_on_brew_day"])

    texts = Enum.map(body["data"]["history"], & &1["text"])
    assert "Added Calcium Sulfate (Gypsum) (Kettle): 2 oz" in texts
    assert "Added Calcium Sulfate (Gypsum) (Kettle): 0.5 oz" in texts

    # Turn 2 doesn't list them.
    two = call(ctx.user, :get, base(ctx.batch, 2)) |> json_response(200)
    refute Enum.any?(salts(two), & &1["added_on_brew_day"])
  end

  test "the check takes the planned timing; a sent one wins", ctx do
    add(ctx, "flame_out", "0.5") |> json_response(200)
    add(ctx, "kettle_fill", "1") |> json_response(200)

    [fo, kf] =
      Repo.all(
        from(s in BatchRecipeSalt,
          where: s.batch_id == ^ctx.batch.id and not is_nil(s.brew_turn_number),
          order_by: s.id
        )
      )

    body =
      call(ctx.user, :post, base(ctx.batch) <> "/checks", %{
        salt_id: fo.id,
        salt_part: "kettle",
        amount: "0.5"
      })
      |> json_response(200)

    salt = Enum.find(salts(body), &(&1["salt_id"] == fo.id))
    assert salt["check"]["salt_timing"] == "flame_out"

    body =
      call(ctx.user, :post, base(ctx.batch) <> "/checks", %{
        salt_id: kf.id,
        salt_part: "kettle",
        amount: "1",
        salt_timing: "flame_out"
      })
      |> json_response(200)

    assert Enum.find(salts(body), &(&1["salt_id"] == kf.id))["check"]["salt_timing"] ==
             "flame_out"
  end

  test "mash and lauter timings; refusals with sentences", ctx do
    call(ctx.user, :post, base(ctx.batch) <> "/lines", %{
      section: "salt",
      ingredient_id: ctx.d65.gypsum.id,
      amount_text: "1",
      timing: "lauter"
    })
    |> json_response(200)

    [row] =
      Repo.all(
        from(s in BatchRecipeSalt,
          where: s.batch_id == ^ctx.batch.id and not is_nil(s.brew_turn_number)
        )
      )

    assert Decimal.eq?(row.lauter_oz, 1) and Decimal.eq?(row.kettle_oz, 0)
    assert row.kettle_timing == nil

    assert json_response(add(ctx, "boil", "1"), 422)["errors"] != nil

    not_salt =
      call(ctx.user, :post, base(ctx.batch) <> "/lines", %{
        section: "salt",
        ingredient_id: ctx.d65.dextrose.id,
        amount_text: "1",
        timing: "mash"
      })

    assert inspect(json_response(not_salt, 422)) =~ "Pick a water salt."
    assert inspect(json_response(add(ctx, "mash", "x"), 422)) =~ "Enter the amount as a number."
    assert inspect(json_response(add(ctx, "mash", "0"), 422)) =~ "Enter an amount over 0."

    # Someone outside the Brewery can't.
    assert call(ctx.p["bartender1"], :post, base(ctx.batch) <> "/lines", %{
             section: "salt",
             ingredient_id: ctx.d65.gypsum.id,
             amount_text: "1",
             timing: "mash"
           }).status == 403
  end

  test "the batch recipe's salt save keeps them; Make a draft folds them in", ctx do
    add(ctx, "flame_out", "0.5") |> json_response(200)
    add(ctx, "mash", "2") |> json_response(200)

    {:ok, _} =
      BatchCopy.put_salts(reload(ctx.batch), %{
        "salts" => [%{"ingredient_id" => ctx.d65.gypsum.id, "mash_oz" => "1.5"}]
      })

    brew_day =
      Repo.aggregate(
        from(s in BatchRecipeSalt,
          where: s.batch_id == ^ctx.batch.id and not is_nil(s.brew_turn_number)
        ),
        :count
      )

    assert brew_day == 2

    {:ok, made} = BatchCopy.make_draft(reload(ctx.batch), 1, ctx.user)
    [salt] = Repo.all(from(s in Salt, where: s.version_id == ^made.id))
    assert Decimal.eq?(salt.mash_oz, "3.5")
    assert Decimal.eq?(salt.kettle_oz, "0.5")

    # Turn 2 (no brew-day salts) still reads the batch's own 1.5 oz.
    {_r, _lines, two} = BrewDay.turn_lines(reload(ctx.batch), turn_struct(ctx.batch, 2))
    assert [%{salt_part: "mash"}] = two
  end

  describe "D72 Stop 4: Remove a brew-day salt" do
    defp brew_day_salts(batch),
      do:
        Repo.all(
          from(s in BatchRecipeSalt,
            where: s.batch_id == ^batch.id and not is_nil(s.brew_turn_number),
            order_by: s.id
          )
        )

    test "an unchecked brew-day salt goes, with a Turn log line", ctx do
      add(ctx, "kettle_fill", "0.5") |> json_response(200)
      [row] = brew_day_salts(ctx.batch)

      body =
        call(ctx.user, :delete, base(ctx.batch) <> "/salts/#{row.id}") |> json_response(200)

      assert brew_day_salts(ctx.batch) == []
      refute Enum.any?(salts(body), & &1["added_on_brew_day"])
      texts = Enum.map(body["data"]["history"], & &1["text"])
      assert "Removed Calcium Sulfate (Gypsum) (0.5 oz, kettle fill)" in texts
    end

    test "a checked one is refused with a sentence; un-checked, it goes", ctx do
      add(ctx, "flame_out", "0.5") |> json_response(200)
      [row] = brew_day_salts(ctx.batch)

      checked =
        call(ctx.user, :post, base(ctx.batch) <> "/checks", %{
          salt_id: row.id,
          salt_part: "kettle",
          amount: "0.5"
        })
        |> json_response(200)

      check = Enum.find(salts(checked), &(&1["salt_id"] == row.id))["check"]

      refused = call(ctx.user, :delete, base(ctx.batch) <> "/salts/#{row.id}")

      assert inspect(json_response(refused, 422)) =~
               "That salt is checked off. Un-check it first."

      assert length(brew_day_salts(ctx.batch)) == 1

      call(ctx.user, :delete, "/api/production/turn_checks/#{check["id"]}", %{
        lock_version: check["lock_version"]
      })
      |> json_response(200)

      body =
        call(ctx.user, :delete, base(ctx.batch) <> "/salts/#{row.id}") |> json_response(200)

      assert brew_day_salts(ctx.batch) == []

      assert "Removed Calcium Sulfate (Gypsum) (0.5 oz, flame out)" in Enum.map(
               body["data"]["history"],
               & &1["text"]
             )
    end

    test "a recipe's salt can't be removed this way (404)", ctx do
      [recipe_salt] =
        Repo.all(
          from(s in BatchRecipeSalt,
            where: s.batch_id == ^ctx.batch.id and is_nil(s.brew_turn_number)
          )
        )

      assert call(ctx.user, :delete, base(ctx.batch) <> "/salts/#{recipe_salt.id}").status ==
               404

      assert Repo.get(BatchRecipeSalt, recipe_salt.id)

      # Nor by someone outside the Brewery.
      add(ctx, "mash", "1") |> json_response(200)
      [row] = brew_day_salts(ctx.batch)

      assert call(ctx.p["bartender1"], :delete, base(ctx.batch) <> "/salts/#{row.id}").status ==
               403
    end
  end

  defp turn_struct(batch, n),
    do:
      Repo.get_by(BrewTurn, batch_id: batch.id, turn_number: n) ||
        %BrewTurn{batch_id: batch.id, turn_number: n}
end
