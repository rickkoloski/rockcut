defmodule RockcutApi.AuthzParity.BrewTurnTest do
  @moduledoc """
  D31 parity for D66 §11 (Stop 2): `Authz` `{:brew_turn, _}`. Any Brewery
  member, of any role, or an owner sees a turn, starts it, checks a line off,
  corrects and un-checks it (L6: not only who checked it), finishes it, hands
  it over, Changes a line from the turn screen, approves "No brew record",
  enters readings and adds a line on brew day (Stop 3), pitches yeast,
  corrects, removes and links a pitch's source, writes the turn's notes and
  adds yeast to a brink by hand (Stop 4, `:add_yeast` on `:yeast_brinks`),
  and (D72 Stop 4) changes the planned pitch source from the turn screen;
  everyone else is 403. Undo start (LEAD 4): the turn's holder or a Brewery
  manager. The brewhouse device does each with a staff code
  (`Authz.Device`); another device gets the `:brewery` plug's 403
  (`device_route_matrix_test`).
  """
  use RockcutApiWeb.ConnCase, async: false

  import RockcutApi.PersonaFixtures
  import RockcutApi.ProductionFixtures, except: [reload: 1]

  alias RockcutApi.{AccountsFixtures, Authz, IngredientFixtures, RecipeFixtures, Recipes, Repo}
  alias RockcutApi.Production.BrewTurnCheck

  @actions [
    :read,
    :start,
    :check,
    :uncheck,
    :correct,
    :finish,
    :hand_over,
    :change_line,
    :no_record,
    :reading,
    :add_line,
    :pitch,
    :remove_pitch,
    :link_source,
    :notes,
    :planned_source
  ]

  setup do
    p = personas()
    c = IngredientFixtures.grain_catalog!()
    IngredientFixtures.stocked_lot!(c.product, ~D[2026-01-05], "5000", "G-1")
    brand = brand!("[TEST] Parity turns")
    recipe = RecipeFixtures.recipe!(brand)
    v = RecipeFixtures.version!(recipe)

    RecipeFixtures.line!(v, %{
      section: "grist",
      product_id: c.product.id,
      amount: 55,
      unit: "lb",
      use: "mash"
    })

    {:ok, v} = Recipes.publish(v.id, "minor", p["owner"])
    y = IngredientFixtures.yeast_catalog!()
    strain = IngredientFixtures.yeast_product!(y.chico, y.fermentis, "[TEST] P-05")
    %{p: p, v: v, brand: brand, product: c.product, strain: strain}
  end

  defp batch!(ctx) do
    plan!(ctx.brand, ale_template!(), RockcutApi.Tasks.today(), %{
      "recipe_version_id" => ctx.v.id,
      "turns" => "1",
      "volume_bbl" => "14"
    })
  end

  @members ~w(owner owner2 breweryMgr brewer1 floater splitRole)
  @others ~w(barMgr dualMgr bartender1 office1 sales1 noDept)

  for {who, code} <- Enum.map(@members, &{&1, 200}) ++ Enum.map(@others, &{&1, 403}) do
    test "#{who} opens, starts, checks, corrects, un-checks, hands over, finishes a turn → #{code}",
         ctx do
      user = ctx.p[unquote(who)]
      batch = batch!(ctx)
      base = "/api/production/batches/#{batch.id}/turns/1"
      assert status(user, :get, base) == unquote(code)
      assert status(user, :post, base <> "/start", %{}) == unquote(code)

      if unquote(code) == 403 do
        # A turn someone else started, so every later write has a row to refuse.
        call(ctx.p["brewer1"], :post, base <> "/start", %{}) |> json_response(200)
      end

      body = call(ctx.p["brewer1"], :get, base) |> json_response(200)
      line = hd(body["data"]["lines"])["id"]

      assert status(user, :patch, base <> "/lines/#{line}", %{scope: "turn", amount_text: "50"}) ==
               unquote(code)

      assert status(user, :post, base <> "/checks", %{line_id: line, amount: "10"}) ==
               unquote(code)

      if unquote(code) == 403 do
        call(ctx.p["brewer1"], :post, base <> "/checks", %{line_id: line, amount: "10"})
        |> json_response(200)
      end

      check = Repo.one!(BrewTurnCheck)

      assert status(user, :patch, "/api/production/turn_checks/#{check.id}", %{amount: "9"}) ==
               unquote(code)

      assert status(user, :delete, "/api/production/turn_checks/#{check.id}", %{}) ==
               unquote(code)

      # Stop 3: a reading, its clear, and a line added on brew day (and taken back).
      assert status(user, :post, base <> "/readings", %{key: "og", value: "1.050"}) ==
               unquote(code)

      assert status(user, :delete, base <> "/readings/og", %{}) == unquote(code)

      added =
        call(ctx.p["brewer1"], :post, base <> "/lines", %{
          section: "grist",
          product_id: ctx.product.id,
          amount_text: "5",
          use: "mash"
        })
        |> json_response(200)

      assert status(user, :delete, base <> "/lines/#{added["data"]["added_line_id"]}", %{}) ==
               unquote(code)

      assert status(user, :post, base <> "/lines", %{
               section: "grist",
               product_id: ctx.product.id,
               amount_text: "5",
               use: "mash"
             }) == unquote(code)

      # Stop 4: a pitch (no record), its correction, Link a source (a member
      # gets past the gate to the 422 for no source), its removal, the notes
      # and Add yeast (a member gets the 422 for no brink).
      pitch = %{source: "none", product_id: ctx.strain.id, lb: "2"}
      assert status(user, :post, base <> "/pitches", pitch) == unquote(code)

      pitch_id =
        call(ctx.p["brewer1"], :post, base <> "/pitches", pitch)
        |> json_response(200)
        |> get_in(["data", "pitch", "id"])

      pitch_path = "/api/production/turn_pitches/#{pitch_id}"
      assert status(user, :patch, pitch_path, %{lb: "3"}) == unquote(code)

      assert status(user, :post, pitch_path <> "/link", %{}) ==
               if(unquote(code) == 200, do: 422, else: 403)

      assert status(user, :delete, pitch_path, %{}) == unquote(code)
      assert status(user, :post, base <> "/notes", %{notes: "x"}) == unquote(code)

      # D72 Stop 4: the planned pitch source from the turn screen, and a
      # brew-day salt taken back (a member gets past the gate to the 404).
      assert status(user, :put, base <> "/planned_pitch_source", %{planned_pitch_source: ""}) ==
               unquote(code)

      assert status(user, :delete, base <> "/salts/999999", %{}) ==
               if(unquote(code) == 200, do: 404, else: 403)

      assert status(user, :post, "/api/production/yeast/add", %{}) ==
               if(unquote(code) == 200, do: 422, else: 403)

      assert Authz.can?(user, :add_yeast, :yeast_brinks) == (unquote(code) == 200)

      # Decision 20's draft: Brewery members (people only).
      assert Authz.can?(user, :bittering_draft, {:brew_turn, batch}) == (unquote(code) == 200)

      assert status(user, :post, base <> "/hand_over", %{}) == unquote(code)
      assert status(user, :post, base <> "/finish", %{}) == unquote(code)

      for action <- @actions,
          do: assert(Authz.can?(user, action, {:brew_turn, batch}) == (unquote(code) == 200))
    end
  end

  test "the brewhouse device may, with a code; a Taproom tablet may not", ctx do
    brewhouse = AccountsFixtures.device_fixture(%{home: "brewery", name: "Brewhouse"})
    token = AccountsFixtures.device_token_fixture(brewhouse, "Brewhouse Tab")
    {taproom, tap_token} = taproom_device()
    batch = batch!(ctx)
    base = "/api/production/batches/#{batch.id}/turns/1"

    assert call_device(token, :get, base).status == 200
    assert call_device(tap_token, :get, base).status == 403

    for action <- @actions do
      assert Authz.can?(brewhouse, action, {:brew_turn, batch})
      refute Authz.can?(taproom, action, {:brew_turn, batch})
    end

    # Stop 4: Add yeast to a brink, with a code.
    assert Authz.can?(brewhouse, :add_yeast, :yeast_brinks)
    refute Authz.can?(taproom, :add_yeast, :yeast_brinks)

    # Stop 3 (decision 20): the bittering default's draft is people only.
    refute Authz.can?(brewhouse, :bittering_draft, {:brew_turn, batch})

    assert call_device(token, :post, "/api/batches/#{batch.id}/turns/1/bittering_draft", %{
             lb: "1"
           }).status == 403
  end

  # LEAD 4 (Matt): Undo start, by the turn's holder or a Brewery manager
  # (owners pass above). `{:brew_turn, :any}`: the route's gate, any member.
  test "undo_start: the holder, a Brewery manager or an owner; another member or anyone else no",
       ctx do
    holder = ctx.p["brewer1"]
    turn = %RockcutApi.Brewing.BrewTurn{holder_id: holder.id}

    for {who, ok} <- [
          {"brewer1", true},
          {"breweryMgr", true},
          {"owner", true},
          {"floater", false},
          {"barMgr", false},
          {"bartender1", false},
          {"noDept", false}
        ] do
      assert Authz.can?(ctx.p[who], :undo_start, {:brew_turn, turn}) == ok, who
    end

    for {who, ok} <- [{"floater", true}, {"brewer1", true}, {"barMgr", false}, {"noDept", false}],
        do: assert(Authz.can?(ctx.p[who], :undo_start, {:brew_turn, :any}) == ok, who)
  end

  # D72 Stop 6a gap 13: UI/API parity for Undo start. The screen's
  # `viewer.can_undo_start` says what the route answers for each person on a
  # turn brewer1 holds; a refusal is a sentence, never a bare "Forbidden".
  # The brewhouse device always shows it (the staff code's person decides).
  test "undo_start parity: the screen offers it to whom the route allows; refused with a sentence",
       ctx do
    template = ale_template!()

    plan = fn ->
      plan!(ctx.brand, template, RockcutApi.Tasks.today(), %{
        "recipe_version_id" => ctx.v.id,
        "turns" => "1",
        "volume_bbl" => "14"
      })
    end

    for {who, shown} <- [
          {"brewer1", true},
          {"breweryMgr", true},
          {"owner", true},
          {"floater", false},
          {"splitRole", false}
        ] do
      batch = plan.()
      base = "/api/production/batches/#{batch.id}/turns/1"
      body = call(ctx.p["brewer1"], :post, base <> "/start", %{}) |> json_response(200)
      lock = body["data"]["turn"]["lock_version"]

      screen = call(ctx.p[who], :get, base) |> json_response(200)
      assert screen["data"]["viewer"]["can_undo_start"] == shown, who

      res = call(ctx.p[who], :post, base <> "/undo_start", %{lock_version: lock})

      if shown do
        assert res.status == 200, who
      else
        assert %{"error" => "undo_start_not_yours", "message" => message} =
                 json_response(res, 403)

        assert message =~ "who is brewing this turn, or a Brewery manager can undo its start."
        assert message =~ ctx.p["brewer1"].name
      end
    end

    brewhouse = AccountsFixtures.device_fixture(%{home: "brewery", name: "Brewhouse"})
    token = AccountsFixtures.device_token_fixture(brewhouse, "Brewhouse Tab")
    batch = plan.()
    base = "/api/production/batches/#{batch.id}/turns/1"
    call(ctx.p["brewer1"], :post, base <> "/start", %{}) |> json_response(200)
    screen = call_device(token, :get, base) |> json_response(200)
    assert screen["data"]["viewer"]["can_undo_start"] == true
  end
end
