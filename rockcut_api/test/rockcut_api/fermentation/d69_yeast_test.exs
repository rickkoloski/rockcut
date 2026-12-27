defmodule RockcutApi.Fermentation.D69YeastTest do
  @moduledoc """
  D69 Stop 4 (spec §8, §11, §14 "Yeast"; decisions 21–26, 37; L1, L13,
  L15): Add to pitch (saved on the batch with no turn, drawn from a brink or
  a lot as a brew-day pitch is, several, D64's generation, the brew-day
  pitches read by turn as before, change and remove, refused before Brew
  day, once packaged and on a parent with parts; a split part's own),
  + Plug dump (the step added today and checked, one Undo), + Yeast
  harvest (the step added today, left unchecked when the dialog is
  cancelled, then harvested), the Yeast stage's rows, the Log's sentences
  with no doubled step entry, and the routes (Brewery members, the
  brewhouse device with a staff code; not others).

  Made-up `[TEST]` strains, brinks, lots and recipes only.
  """
  use RockcutApiWeb.ConnCase, async: false

  import Ecto.Query
  import RockcutApi.PersonaFixtures, except: [reload: 1]
  import RockcutApi.ProductionFixtures, except: [reload: 1]

  alias RockcutApi.{AccountsFixtures, IngredientFixtures, RecipeFixtures, Recipes, Repo}
  alias RockcutApi.{StaffCodes, Tasks}
  alias RockcutApi.Brewing.Batch
  alias RockcutApi.Fermentation.{Screen, Yeast}
  alias RockcutApi.Ingredients.{Inventory, Movement}
  alias RockcutApi.Production.{BatchChanges, BatchEvent, BrewDay, BrewTurnPitch, Step, Steps}
  alias RockcutApi.Production.{TurnPitches, Undo}
  alias RockcutApi.Yeast.{Entry, Generations, Harvests}

  setup do
    p = personas(~w(owner breweryMgr brewer1 brewer2 bartender1))
    c = IngredientFixtures.grain_catalog!()
    y = IngredientFixtures.yeast_catalog!()
    us05 = IngredientFixtures.yeast_product!(y.chico, y.fermentis, "[TEST] US-05")
    IngredientFixtures.stocked_lot!(c.product, ~D[2026-01-05], "2000", "G-1")

    brand = brand!("[TEST] Add to pitch brand")
    recipe = RecipeFixtures.recipe!(brand, %{name: "[TEST] Add to pitch A"})
    draft = RecipeFixtures.version!(recipe)

    RecipeFixtures.line!(draft, %{
      section: "grist",
      product_id: c.product.id,
      amount: 315,
      amount_text: "315",
      unit: "lb",
      use: "mash"
    })

    RecipeFixtures.line!(draft, %{
      section: "yeast",
      product_id: us05.id,
      use: "pitch",
      pitch_rate: Decimal.new("1.5")
    })

    {:ok, v} = Recipes.publish(draft.id, "minor", p["owner"])

    mgr = p["breweryMgr"]
    {:ok, _} = StaffCodes.set(p["brewer1"], "1111", mgr)
    {:ok, _} = StaffCodes.set(p["brewer2"], "2222", mgr)
    {:ok, _} = StaffCodes.set(p["bartender1"], "3333", p["owner"])

    %{p: p, user: p["brewer1"], y: y, us05: us05, brand: brand, v: v, today: Tasks.today()}
  end

  # A brink with `lb` of US-05 at `generation`, harvested `days_ago`.
  defp filled_brink!(ctx, name, lb, days_ago, generation) do
    brink = IngredientFixtures.brink!(name)
    source = IngredientFixtures.batch!("T#{System.unique_integer([:positive])}", "completed")

    {:ok, _} =
      Harvests.harvest(
        %{
          "brink_id" => brink.id,
          "lb" => "#{lb}",
          "occurred_on" => Date.to_iso8601(Date.add(ctx.today, -days_ago)),
          "batch_id" => source.id,
          "product_ids" => [ctx.us05.id],
          "generation" => generation
        },
        ctx.user
      )

    brink
  end

  defp on_hand(brink), do: Harvests.open_record(brink.id) |> Harvests.on_hand()

  # Two turns brewed today, turn 1 pitched 30 lb from `brink`, Brew day checked off.
  defp brewed!(ctx, brink) do
    batch =
      plan!(
        ctx.brand,
        ale_template!("Ale #{System.unique_integer([:positive])}"),
        ctx.today,
        %{"recipe_version_id" => ctx.v.id, "turns" => "2", "volume_bbl" => "14"}
      )

    for n <- 1..2 do
      {:ok, _} = BrewDay.start_turn(reload(batch), n, %{}, ctx.user)

      if n == 1 and brink do
        {:ok, _} =
          BrewDay.pitch(
            reload(batch),
            1,
            %{source: "brink", brink_id: brink.id, product_id: ctx.us05.id, lb: "30"},
            ctx.user
          )
      end

      {:ok, _} = BrewDay.finish_turn(reload(batch), n, %{}, ctx.user)
    end

    {:ok, _} = Steps.complete(hd(BrewDay.brew_steps(batch.id)).id, %{}, ctx.user)
    reload(batch)
  end

  defp reload(%Batch{id: id}), do: Repo.get!(Batch, id)

  defp sentence!(result) do
    {:error, {:invalid, %{base: [s]}}} = result
    s
  end

  defp events(batch, kind),
    do: Repo.all(from(e in BatchEvent, where: e.batch_id == ^batch.id and e.kind == ^kind))

  defp add!(batch, attrs, user) do
    {:ok, %{pitch: p, repeat: false}} = Yeast.add_pitch(batch, attrs, user)
    p
  end

  describe "Add to pitch (§8, decision 21, L15)" do
    test "from a brink: on the batch with no turn, drawn as a brew-day pitch, several allowed",
         ctx do
      yb2 = filled_brink!(ctx, "[TEST] YB2", 60, 6, 2)
      yb4 = filled_brink!(ctx, "[TEST] YB4", 52, 3, 4)
      batch = brewed!(ctx, yb2)

      p =
        add!(
          batch,
          %{
            "source" => "brink",
            "brink_id" => yb4.id,
            "lb" => "12",
            "note" => "slow start",
            "client_id" => "a1"
          },
          ctx.user
        )

      assert is_nil(p.brew_turn_id) and p.batch_id == batch.id
      assert p.source == "brink" and Decimal.equal?(p.lb, 12) and p.pitched_on == ctx.today
      # The strain comes from the brink's record.
      assert p.product_id == ctx.us05.id
      assert Decimal.equal?(on_hand(yb4), 40)

      entry = Repo.get!(Entry, p.yeast_entry_id)
      assert entry.kind == "pitched" and entry.batch_id == batch.id

      # A repeat answers the first; a second one is its own.
      assert {:ok, %{repeat: true, pitch: %{id: same}}} =
               Yeast.add_pitch(
                 batch,
                 %{"source" => "brink", "brink_id" => yb4.id, "lb" => "12", "client_id" => "a1"},
                 ctx.user
               )

      assert same == p.id
      add!(batch, %{"source" => "brink", "brink_id" => yb4.id, "lb" => "4"}, ctx.user)
      assert Decimal.equal?(on_hand(yb4), 36)

      # The brew-day pitches read by turn exactly as before; the adds apart.
      assert [%{brew_turn_id: t1}] = TurnPitches.for_batch(batch.id)
      assert t1 != nil
      assert length(TurnPitches.added_for_batch(batch.id)) == 2

      # D64's generation: the harvest defaults from every pitch into the batch (YB2 gen 2, YB4 gen 4 → 5).
      assert %{generation: 5} = Generations.for_batch(batch.id)

      # The event and its sentence.
      [e1, _e2] = events(batch, "pitch_added") |> Enum.sort_by(& &1.id)

      assert RockcutApi.Production.TurnSentences.text(e1) ==
               "Added to the pitch: 12 lb [TEST] US-05 from [TEST] YB4 · slow start"
    end

    test "from a lot; No record is Yeast source needed; the amount is required", ctx do
      batch = brewed!(ctx, nil)
      lot = IngredientFixtures.stocked_lot!(ctx.us05, ~D[2026-01-05], "6", "Y-9")

      p = add!(batch, %{"source" => "lot", "lot_id" => lot.id, "quantity" => "2"}, ctx.user)
      assert Inventory.on_hand_by_lot([lot.id])[lot.id] |> Decimal.equal?(4)
      [m] = Repo.all(from(m in Movement, where: m.brew_turn_pitch_id == ^p.id))
      assert m.batch_id == batch.id and m.kind == "used"

      none =
        add!(batch, %{"source" => "none", "product_id" => ctx.us05.id, "lb" => "5"}, ctx.user)

      assert none.source == "none"
      assert MapSet.member?(TurnPitches.source_needed_ids([batch.id]), batch.id)

      # Nothing filled in for the brewer: an empty amount is refused.
      assert sentence!(
               Yeast.add_pitch(
                 batch,
                 %{"source" => "brink", "brink_id" => "", "lb" => ""},
                 ctx.user
               )
             ) == "Enter the weight in lb."
    end

    test "the pitch day: not in the future, not before brew day", ctx do
      batch = brewed!(ctx, nil)
      body = %{"source" => "none", "product_id" => ctx.us05.id, "lb" => "5"}

      assert sentence!(
               Yeast.add_pitch(
                 batch,
                 Map.put(body, "pitched_on", Date.to_iso8601(Date.add(ctx.today, 1))),
                 ctx.user
               )
             ) == "The pitch day can't be in the future."

      assert sentence!(
               Yeast.add_pitch(
                 batch,
                 Map.put(body, "pitched_on", Date.to_iso8601(Date.add(ctx.today, -1))),
                 ctx.user
               )
             ) =~ "can't be before brew day"
    end

    test "change and remove: the draw follows; the brink's History refuses it; the turn routes don't take it",
         ctx do
      yb4 = filled_brink!(ctx, "[TEST] YB4c", 50, 3, 3)
      batch = brewed!(ctx, nil)
      p = add!(batch, %{"source" => "brink", "brink_id" => yb4.id, "lb" => "10"}, ctx.user)

      {:ok, %{pitch: p2}} =
        Yeast.correct_pitch(p.id, %{"lb" => "8", "lock_version" => p.lock_version}, ctx.user)

      assert p2.id == p.id and Decimal.equal?(p2.lb, 8)
      assert Decimal.equal?(on_hand(yb4), 42)
      assert [%{}] = events(batch, "pitch_added_corrected")

      # The brink's History sends it to the Fermentation screen.
      assert {:error,
              {:conflict, "This pitch was added on the Fermentation screen. Remove it there."}} =
               Harvests.remove_entry(p2.yeast_entry_id, ctx.p["breweryMgr"])

      # The turn screen's routes don't know it.
      assert TurnPitches.turn_of(p.id) == nil

      assert {:error, {:stale_pitch, _}} =
               Yeast.remove_pitch(p.id, %{"lock_version" => p.lock_version}, ctx.user)

      {:ok, _} = Yeast.remove_pitch(p.id, %{"lock_version" => p2.lock_version}, ctx.user)
      assert Decimal.equal?(on_hand(yb4), 50)
      assert Repo.get(BrewTurnPitch, p.id) == nil
      assert [%{}] = events(batch, "pitch_added_removed")

      # A brew-day pitch isn't one of these.
      yb2 = filled_brink!(ctx, "[TEST] YB2c", 50, 3, 2)
      other = brewed!(ctx, yb2)
      [brew] = TurnPitches.for_batch(other.id)
      assert Yeast.remove_pitch(brew.id, %{}, ctx.user) == {:error, :not_found}
    end

    test "refused before Brew day, once packaged, and on a parent with parts", ctx do
      body = %{"source" => "none", "product_id" => ctx.us05.id, "lb" => "5"}

      planned =
        plan!(ctx.brand, ale_template!("Ale planned"), ctx.today, %{
          "recipe_version_id" => ctx.v.id,
          "turns" => "1",
          "volume_bbl" => "7"
        })

      assert sentence!(Yeast.add_pitch(planned, body, ctx.user)) ==
               "Add to the pitch after Brew day is checked off."

      batch = brewed!(ctx, nil)
      p = add!(batch, body, ctx.user)

      reload(batch) |> Ecto.Changeset.change(status: "completed") |> Repo.update!()
      assert sentence!(Yeast.add_pitch(reload(batch), body, ctx.user)) =~ "packaged"

      assert sentence!(Yeast.remove_pitch(p.id, %{}, ctx.user)) ==
               "This batch is packaged, so its yeast can't change."

      parent = brewed!(ctx, nil)

      Repo.insert!(%Batch{
        brand_id: ctx.brand.id,
        status: "planned",
        split_parent_id: parent.id,
        part_number: 1,
        volume_bbl: Decimal.new(3)
      })

      assert sentence!(Yeast.add_pitch(parent, body, ctx.user)) =~
               ~r/^Add it on a part \(#.+\.1\)\.$/
    end

    test "a split part: its own pitch; its harvest counts the parent's pitches too (L13)", ctx do
      yb2 = filled_brink!(ctx, "[TEST] YB2p", 60, 6, 2)
      yb4 = filled_brink!(ctx, "[TEST] YB4p", 52, 3, 6)
      parent = brewed!(ctx, yb2)

      part =
        Repo.insert!(%Batch{
          brand_id: ctx.brand.id,
          status: "planned",
          split_parent_id: parent.id,
          part_number: 1,
          volume_bbl: Decimal.new(7)
        })

      p = add!(part, %{"source" => "brink", "brink_id" => yb4.id, "lb" => "6"}, ctx.user)
      assert p.batch_id == part.id and is_nil(p.brew_turn_id)
      assert Repo.get!(Entry, p.yeast_entry_id).batch_id == part.id

      # The part's harvest: parent's gen 2 and its own gen 6 → 7; the parent's own: 3.
      assert %{generation: 7} = Generations.for_batch(part.id)
      assert %{generation: 3} = Generations.for_batch(parent.id)

      # The part's screen: the parent's brew-day pitch, its own add.
      yeast = Screen.build(reload(part)).yeast
      assert [%{turn: 1}] = yeast.pitches
      assert [%{id: id}] = yeast.added
      assert id == p.id
      assert Screen.build(reload(parent)).yeast.added == []
    end
  end

  describe "the synthetic clean-up" do
    test "a [TEST-TEMP] batch with an Add to pitch from a lot goes; the lot gets its stock back",
         ctx do
      # The setup's brand, renamed: cleanup_temp takes a [TEST-TEMP] brand's batches.
      ctx.brand
      |> Ecto.Changeset.change(name: "[TEST-TEMP] D69 Add to pitch clean-up")
      |> Repo.update!()

      batch = brewed!(ctx, nil)
      lot = IngredientFixtures.stocked_lot!(ctx.us05, ~D[2026-01-05], "6", "Y-CLEAN")
      p = add!(batch, %{"source" => "lot", "lot_id" => lot.id, "quantity" => "2"}, ctx.user)
      assert Repo.exists?(from(m in Movement, where: m.brew_turn_pitch_id == ^p.id))

      :ok = RockcutApi.Seeds.Synthetic.cleanup_temp()

      refute Repo.get(Batch, batch.id)
      refute Repo.get(BrewTurnPitch, p.id)
      assert Inventory.on_hand_by_lot([lot.id])[lot.id] |> Decimal.equal?(6)
    end
  end

  describe "plug dumps and harvests (§8, decisions 23–26, 37)" do
    test "+ Plug dump: a step added today and checked off, in one write; one Undo takes both back",
         ctx do
      batch = brewed!(ctx, nil)
      before = Repo.aggregate(from(s in Step, where: s.batch_id == ^batch.id), :count)

      {:ok, {result, token}} =
        Undo.track(ctx.user, %{batches: [batch.id]}, fn ->
          Yeast.add_plug_dump(batch, ctx.user)
        end)

      step = Repo.get!(Step, result.step_id) |> Repo.preload(:step_type)
      assert step.step_type.behavior == "plug_dump" and step.added
      assert step.due_on == ctx.today and step.done_on == ctx.today
      assert step.done_by_id == ctx.user.id

      yeast = Screen.build(reload(batch)).yeast
      assert [%{name: "Plug dump", state: "done", day: 0}] = yeast.steps

      # The Log says it once, from the step.
      log = Screen.build(reload(batch)).log
      assert Enum.count(log, &(&1.text == "Checked off Plug dump")) == 1

      assert is_binary(token)
      {:ok, _} = Undo.undo(ctx.user, token)
      assert Repo.aggregate(from(s in Step, where: s.batch_id == ^batch.id), :count) == before
    end

    test "+ Plug dump is refused before Brew day and once packaged", ctx do
      planned =
        plan!(ctx.brand, ale_template!("Ale pd"), ctx.today, %{
          "recipe_version_id" => ctx.v.id,
          "turns" => "1",
          "volume_bbl" => "7"
        })

      assert sentence!(Yeast.add_plug_dump(planned, ctx.user)) =~ "after Brew day"
      batch = brewed!(ctx, nil)
      reload(batch) |> Ecto.Changeset.change(status: "completed") |> Repo.update!()
      assert sentence!(Yeast.add_plug_dump(reload(batch), ctx.user)) =~ "packaged"
    end

    test "+ Yeast harvest: the step added today stays unchecked when the dialog is cancelled; Harvest… then fills the row",
         ctx do
      yb2 = filled_brink!(ctx, "[TEST] YB2h", 60, 6, 3)
      batch = brewed!(ctx, yb2)
      yb3 = IngredientFixtures.brink!("[TEST] YB3h")
      type_id = Screen.build(reload(batch)).yeast.types.yeast_harvest

      # D48's add step, dated today; the Harvest dialog is cancelled: nothing more.
      {:ok, %{step_ids: [id]}} =
        BatchChanges.add_step(batch, %{
          "step_type_id" => type_id,
          "due_on" => Date.to_iso8601(ctx.today)
        })

      assert [%{id: ^id, state: "due", harvest: nil}] = Screen.build(reload(batch)).yeast.steps
      assert Repo.get!(Step, id).done_on == nil

      {:ok, _} =
        Steps.complete(
          id,
          %{
            "yeast_outcome" => "harvested",
            "yeast_brink_id" => yb3.id,
            "yeast_lb" => "38"
          },
          ctx.p["breweryMgr"]
        )

      [row] = Screen.build(reload(batch)).yeast.steps
      assert row.state == "done" and row.done_by.id == ctx.p["breweryMgr"].id

      assert %{brink: "[TEST] YB3h", lb: "38", strains: ["[TEST] US-05"], generation: 4} =
               row.harvest

      # One Log sentence for it, not a "Checked off" too.
      texts = Screen.build(reload(batch)).log |> Enum.map(& &1.text)
      assert "Yeast harvest: 38 lb [TEST] US-05 gen 4 into [TEST] YB3h" in texts
      refute "Checked off Yeast harvest" in texts
    end

    test "steps in day order, several of each; day stages leave them out", ctx do
      batch = brewed!(ctx, nil)
      types = Screen.build(reload(batch)).yeast.types

      for {type, day} <- [{types.yeast_harvest, 6}, {types.plug_dump, 4}, {types.plug_dump, 2}] do
        {:ok, _} =
          BatchChanges.add_step(batch, %{
            "step_type_id" => type,
            "due_on" => Date.to_iso8601(Date.add(ctx.today, day))
          })
      end

      screen = Screen.build(reload(batch))

      assert Enum.map(screen.yeast.steps, &{&1.behavior, &1.day}) ==
               [{"plug_dump", 2}, {"plug_dump", 4}, {"yeast_harvest", 6}]

      refute Enum.any?(screen.steps, &(&1.behavior in ["plug_dump", "yeast_harvest"]))
    end
  end

  describe "the routes (§11)" do
    test "Brewery members add, change and remove; others are 403", ctx do
      batch = brewed!(ctx, nil)
      base = "/api/production/batches/#{batch.id}/fermentation"
      body = %{source: "none", product_id: ctx.us05.id, lb: "5"}

      reply = post_as(ctx.p["brewer2"], base <> "/pitches", body) |> json_response(200)
      id = reply["data"]["pitch"]["id"]
      assert reply["data"]["pitch"]["turn"] == nil

      assert status(ctx.p["bartender1"], :post, base <> "/pitches", body) == 403
      assert status(ctx.p["bartender1"], :get, base <> "/pitch_form") == 403
      assert status(ctx.p["bartender1"], :post, base <> "/plug_dumps", %{}) == 403

      form = get_as(ctx.user, base <> "/pitch_form") |> json_response(200)
      assert form["data"]["pitches"] == [] and is_list(form["data"]["brinks"])

      assert status(ctx.user, :patch, "/api/production/fermentation_pitches/#{id}", %{
               lb: "6",
               lock_version: 1
             }) == 200

      assert status(ctx.user, :delete, "/api/production/fermentation_pitches/#{id}", %{
               lock_version: 2
             }) == 200

      plug = post_as(ctx.user, base <> "/plug_dumps", %{}) |> json_response(200)
      assert is_binary(plug["undo_token"]) and is_integer(plug["data"]["step_id"])
    end

    test "the brewhouse device with a staff code; a Taproom person's code can't; a Taproom tablet can't",
         ctx do
      device = AccountsFixtures.device_fixture(%{home: "brewery", name: "Brewhouse"})
      token = AccountsFixtures.device_token_fixture(device, "Brewhouse Tab")
      {_tap, tap_token} = taproom_device()
      batch = brewed!(ctx, nil)
      base = "/api/production/batches/#{batch.id}/fermentation"
      body = %{source: "none", product_id: ctx.us05.id, lb: "4"}

      assert call_device(token, :get, base <> "/pitch_form").status == 200

      assert %{"error" => "staff_code_required"} =
               call_device(token, :post, base <> "/pitches", body) |> json_response(422)

      assert %{"error" => "staff_code_not_allowed"} =
               call_device(token, :post, base <> "/pitches", Map.put(body, :staff_code, "3333"))
               |> json_response(422)

      reply =
        call_device(token, :post, base <> "/pitches", Map.put(body, :staff_code, "2222"))
        |> json_response(200)

      assert reply["recorded_as"] == ctx.p["brewer2"].name
      assert reply["data"]["pitch"]["device"] == "Brewhouse"
      p = Repo.get!(BrewTurnPitch, reply["data"]["pitch"]["id"])
      assert p.pitched_by_id == ctx.p["brewer2"].id and p.device_id == device.id

      plug =
        call_device(token, :post, base <> "/plug_dumps", %{staff_code: "1111"})
        |> json_response(200)

      step = Repo.get!(Step, plug["data"]["step_id"])
      assert step.done_by_id == ctx.user.id and step.done_on_device_id == device.id

      assert call_device(tap_token, :post, base <> "/pitches", Map.put(body, :staff_code, "1111")).status ==
               403

      assert call_device(tap_token, :get, base <> "/pitch_form").status == 403
    end
  end

  defp post_as(user, path, body), do: call(user, :post, path, body)
  defp get_as(user, path), do: call(user, :get, path, %{})
end
