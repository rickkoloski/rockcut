defmodule RockcutApi.Seeds.SyntheticD73 do
  @moduledoc """
  D73 Stop 6 (spec §8, Reseed): turn times, listed ABV, and a removal on a
  split part, one stage of `RockcutApi.Seeds.Synthetic.setup/2`
  (`:scenario_d73`, after the fermenting batches). Fail-closed like the rest
  (`Guard.guard!/0`); never called on its own.

  Six `[SEED]` batches, numbered on their first start (the next free
  numbers), on three `[SEED]` brands and the "[SEED] Standard ale" template,
  in the new tanks FV13–FV17. Each one's notes say what it shows:

    * **Ridge Pale, FV13, day 15:** its turn started at 20:10 and ran past
      midnight (Vorlauf with On schedule; Flame out and the 10 min hop the
      next day). FG set, 5.2 % calculated against a 5.0 % target: inside the
      tolerance.
    * **Ridge Pale, FV14, day 15:** its turn was entered two days after its
      brew date, its times typed in: the 60 min hop with its planned time,
      the 10 min hop and the rest with none. 5.5 % calculated: outside.
    * **Canyon Blend, FV15, day 15:** 7.4 % calculated, 4.2 % recorded with a
      note (no recipe).
    * **Cellar Pale, in FV13 before, packaged 20 days ago:** 5.2 % listed at
      packaging, changed to 5.3 % by a brewer.
    * **Cellar Pale, in FV14 before, packaged 21 days ago:** as before D73,
      with no listed ABV.
    * **Ridge Pale, FV16, day 8, split yesterday** (part 1 stays, part 2 in
      FV17): part 1's Mosaic dry hop is removed; part 2 still has it, and
      both still have the Magnum.

  **Dates.** Every step is made through the app's own functions, then its rows
  are dated back (`as_of!/3`): no function takes a past time for when something
  was entered. Written directly, since no function can: a turn's
  `started_at` and `finished_at`, those entry times, the steps checked off on
  their day (as D69's), and the packaging of the batch from before D73.
  Nothing is dated later than the start of `today`, so it holds just after
  midnight; wall-clock times go through `TurnTimes.instant/2`, which settles
  a clock change.

  **What it leaves alone.** Its stock is its own lots (`[SEED] RP-1`),
  received for the amounts the two turns use and used up by them, so what
  the other batches draw and need is as before (the split batch's open dry
  hops count 3 lb of need against the samples' hops). Its steps are off the
  Brewery's task list, and none is due today.
  """
  import Ecto.Query
  require Logger

  alias RockcutApi.{Recipes, Repo}
  alias RockcutApi.Brewing.{Batch, Brand, BrewTurn, IngredientLot}
  alias RockcutApi.Fermentation.{Abv, Checks, Fg, Lines, Readings, RemovedLine}
  alias RockcutApi.Ingredients.{Movement, Product}

  alias RockcutApi.Production.{
    BatchEvent,
    Batches,
    BatchHistory,
    BrewDay,
    BrewTurnCheck,
    BrewTurnReading,
    Splits,
    Step,
    Steps,
    Tank,
    TaskLink,
    Template,
    TurnCalc,
    TurnEvent,
    TurnTimes
  }

  alias RockcutApi.Recipes.{Recipe, Version}
  alias RockcutApi.Seeds.Guard

  @tag "[SEED]"
  @template "[SEED] Standard ale"
  @lot "#{@tag} RP-1"

  @doc false
  def seed(u, today) do
    Guard.guard!()

    with %Template{} = template <- Repo.get_by(Template, name: @template),
         %Version{} = sample <- sample_a(),
         %{} = hops <- dry_hops() do
      ridge = brand!("Ridge Pale", "5.0")
      canyon = brand!("Canyon Blend", "4.2")
      cellar = brand!("Cellar Pale", "5.0")
      v = recipe!(ridge, sample, hops, u["breweryMgr"])

      ctx = %{
        u: u,
        today: today,
        template: template,
        tanks: Map.new(Repo.all(from(t in Tank, where: is_nil(t.retired_at))), &{&1.name, &1.id}),
        hops: hops,
        lots: lots!(v, today, u["brewer1"])
      }

      batches = [
        before_d73!(ctx, cellar),
        overridden!(ctx, cellar),
        recorded!(ctx, canyon),
        past_midnight!(ctx, ridge, v),
        entered_later!(ctx, ridge, v),
        removed_on_a_part!(ctx, ridge, v)
      ]

      RockcutApi.Fermentation.Links.sync!(batches |> List.flatten() |> Enum.map(& &1.id))
      :ok
    else
      _ ->
        Logger.info(
          "Synthetic setup: no Standard ale template or sample recipes; no D73 batches."
        )

        :ok
    end
  end

  ## The batches

  # Row 7. Its Package step is checked off directly: before D73 packaging saved no listed ABV.
  defp before_d73!(ctx, brand) do
    batch =
      plan!(ctx, brand, nil, 46, ["FV14"], "Packaged before D73: no listed ABV (\"Not set\").")

    batch = plain_brew!(ctx, batch, "12.0")
    fermented!(ctx, batch, "12.0", "2.8", 24)
    done_through!(ctx, batch, 25)
    batch |> reload() |> Ecto.Changeset.change(status: "completed") |> Repo.update!()
  end

  # Row 6.
  defp overridden!(ctx, brand) do
    %{"brewer1" => brewer, "brewer2" => other} = ctx.u

    batch =
      plan!(
        ctx,
        brand,
        nil,
        45,
        ["FV13"],
        "Packaged at a listed ABV of 5.2 %, which a brewer changed to 5.3 %."
      )

    batch = plain_brew!(ctx, batch, "12.4")
    fermented!(ctx, batch, "12.4", "2.0", 24)
    done_through!(ctx, batch, 24)
    package = step!(batch, "Package")
    packaged_on = package.due_on

    as_of!(batch, at(packaged_on, 14, 0), fn ->
      {:ok, _} =
        Steps.complete(
          package.id,
          %{"done_on" => Date.to_iso8601(packaged_on), "answer" => "move_only"},
          brewer
        )
    end)

    done_through!(ctx, batch, 25)

    as_of!(batch, at(Date.add(packaged_on, 2), 9, 15), fn ->
      {:ok, _} =
        Abv.list(
          reload(batch),
          %{"abv" => "5.3", "note" => "#{@tag} Matches the label", "actual" => "5.5"},
          other
        )
    end)

    reload(batch)
  end

  # Row 5.
  defp recorded!(ctx, brand) do
    batch =
      plan!(
        ctx,
        brand,
        nil,
        15,
        ["FV15"],
        "Blended after fermentation: 7.4 % calculated, 4.2 % recorded with a note."
      )

    batch = plain_brew!(ctx, batch, "16.4")
    fermented!(ctx, batch, "16.4", "2.8", 14)
    done_through!(ctx, batch, 14)

    as_of!(batch, at(day(batch, 14), 11, 0), fn ->
      {:ok, _} =
        Abv.record(
          reload(batch),
          %{
            "abv" => "4.2",
            "note" => "#{@tag} Blended with water after fermentation; lab result"
          },
          ctx.u["brewer1"]
        )
    end)

    reload(batch)
  end

  # Rows 1 and 3.
  defp past_midnight!(ctx, brand, v) do
    brewer = ctx.u["brewer1"]

    batch =
      plan!(
        ctx,
        brand,
        v,
        15,
        ["FV13"],
        "Turn 1 started at 20:10 and ran past midnight. ABV within the tolerance of its target."
      )

    brewed = day(batch, 0)
    next = Date.add(brewed, 1)
    start!(batch, brewed, at(brewed, 20, 10), brewer)
    time!(batch, "mash_in", brewed, {20, 20}, brewer)
    time!(batch, "rest_1", brewed, {20, 20}, brewer)

    check!(ctx, batch, brewer, at(brewed, 20, 25), &(&1.group == :mash), fn _ ->
      {brewed, {20, 20}}
    end)

    on_schedule!(batch, "vorlauf", brewer)

    for {key, on, clock} <- [
          {"lauter_start", brewed, {21, 40}},
          {"lauter_end", brewed, {23, 15}},
          {"boil", brewed, {23, 50}}
        ],
        do: time!(batch, key, on, clock, brewer)

    # The 60 min hop as the boil starts, the 10 min hop ten minutes before its end.
    check!(ctx, batch, brewer, at(next, 0, 40), &(&1.group == :boil), fn line ->
      if Decimal.eq?(line.minutes, 60), do: {brewed, {23, 50}}, else: {next, {0, 40}}
    end)

    # Done before 02:00, when the clocks change.
    for {key, clock} <- [
          {"flame_out", {0, 50}},
          {"whirlpool", {0, 52}},
          {"whirl_rest", {1, 10}},
          {"knockout_start", {1, 25}},
          {"knockout_end", {1, 50}}
        ],
        do: time!(batch, key, next, clock, brewer)

    knockout!(batch, "12.0", at(next, 1, 52), brewer)
    finish!(batch, at(next, 1, 55), brewer)
    brew_day!(batch, at(next, 1, 56), brewer)
    fermented!(ctx, batch, "12.0", "2.2", 14)
    dry_hopped!(ctx, batch)
    done_through!(ctx, batch, 14)
    reload(batch)
  end

  # Rows 2 and 4.
  defp entered_later!(ctx, brand, v) do
    brewer = ctx.u["brewer1"]

    batch =
      plan!(
        ctx,
        brand,
        v,
        15,
        ["FV14"],
        "Turn 1 was entered two days after it was brewed. ABV outside the tolerance of its target."
      )

    brewed = day(batch, 0)
    entered = Date.add(brewed, 2)
    start!(batch, brewed, at(entered, 10, 0), brewer)

    for {{key, clock}, i} <-
          Enum.with_index([
            {"mash_in", {7, 0}},
            {"rest_1", {7, 0}},
            {"vorlauf", {8, 0}},
            {"lauter_start", {8, 15}},
            {"lauter_end", {9, 45}},
            {"boil", {10, 20}},
            {"flame_out", {11, 20}},
            {"whirlpool", {11, 25}},
            {"whirl_rest", {11, 45}},
            {"knockout_start", {12, 5}},
            {"knockout_end", {12, 50}}
          ]),
        do: time!(batch, key, brewed, clock, brewer, at(entered, 10, 1 + i))

    # The 60 min hop's planned time (Boil + 60 − 60); nobody said when the rest went in.
    check!(ctx, batch, brewer, at(entered, 10, 20), & &1, fn line ->
      if line.group == :boil and Decimal.eq?(line.minutes, 60), do: {brewed, {10, 20}}
    end)

    knockout!(batch, "12.4", at(entered, 10, 30), brewer)
    finish!(batch, at(entered, 10, 35), brewer)
    brew_day!(batch, at(entered, 10, 36), brewer)
    fermented!(ctx, batch, "12.4", "2.0", 14)
    dry_hopped!(ctx, batch)
    done_through!(ctx, batch, 14)
    reload(batch)
  end

  # Row 8: the batch and its two parts.
  defp removed_on_a_part!(ctx, brand, v) do
    %{"brewer1" => brewer, "brewer2" => other} = ctx.u

    batch =
      plan!(
        ctx,
        brand,
        v,
        8,
        ["FV16"],
        "Split in two: part 1's Mosaic dry hop is removed (Undo), part 2 still has it."
      )

    brewed = day(batch, 0)
    start!(batch, brewed, at(brewed, 8, 0), brewer)
    knockout!(batch, "12.2", at(brewed, 15, 0), brewer)
    finish!(batch, at(brewed, 15, 10), brewer)
    brew_day!(batch, at(brewed, 15, 15), brewer)
    readings!(batch, "12.2", "2.4", 1..6, brewer)
    done_through!(ctx, batch, 7)
    split_on = day(batch, 7)

    ids =
      as_of!(batch, at(split_on, 9, 0), fn ->
        {:ok, %{part_ids: ids}} =
          Splits.split(
            reload(batch),
            %{
              "due_on" => Date.to_iso8601(split_on),
              "parts" => [
                %{"stays" => true, "volume_bbl" => "3.5"},
                %{"tank_id" => ctx.tanks["FV17"], "volume_bbl" => "3.5"}
              ]
            },
            brewer
          )

        ids
      end)

    split =
      Repo.all(steps(batch)) |> Enum.find(&(&1.step_type && &1.step_type.behavior == "split"))

    as_of!(batch, at(split_on, 10, 0), fn ->
      {:ok, _} =
        Steps.complete(
          split.id,
          %{"done_on" => Date.to_iso8601(split_on), "answer" => "move_only"},
          brewer
        )
    end)

    parts = [one | _] = Enum.map(ids, &Repo.get!(Batch, &1))
    RockcutApi.Fermentation.Links.sync!([batch.id | ids])
    mosaic = ctx.hops.mosaic.id
    line = one |> Checks.lines() |> Enum.find(&(&1.ingredient_id == mosaic))

    as_of!(one, at(split_on, 11, 0), fn ->
      {:ok, %{stepped: []}} = Checks.remove(reload(one), line.key, other)
    end)

    [reload(batch) | parts]
  end

  ## The brands, the recipe, and its stock

  defp brand!(name, target) do
    {:ok, brand} =
      RockcutApi.Brewing.create_brand(%{
        "name" => "#{@tag} #{name}",
        "category_id" => RockcutApi.Brewing.ale_id(),
        "status" => "seasonal",
        "target_abv" => target
      })

    brand
  end

  # Sample A without its kettle sugar and salts, with two dry hops on FDH's day; published 1.0.
  defp recipe!(brand, sample, hops, mgr) do
    {:ok, recipe} =
      Recipes.create_recipe(
        %{"brand_id" => brand.id, "from_version_id" => sample.id, "name" => brand.name},
        mgr
      )

    [draft] = recipe.versions
    lock = fn -> %{"lock_version" => Repo.get!(Version, draft.id).lock_version} end

    for line <-
          Repo.all(
            from(l in Recipes.Line, where: l.version_id == ^draft.id and l.section == "sugar")
          ),
        do: {:ok, _} = Recipes.delete_line(draft.id, line.id, lock.(), mgr)

    # The samples' salts have no stock to draw.
    {:ok, _} = Recipes.put_salts(draft.id, Map.put(lock.(), "salts", []), mgr)

    for {hop, form, lb} <- [
          {hops.mosaic, "Whole leaf", "2"},
          {hops.magnum, "T90 Pellet", "1"}
        ] do
      {:ok, _} =
        Recipes.create_line(
          draft.id,
          Map.merge(lock.(), %{
            "section" => "hop_dry",
            "ingredient_id" => hop.id,
            "form" => form,
            "amount_text" => lb,
            "day" => 13
          }),
          mgr
        )
    end

    {:ok, v} = Recipes.publish(draft.id, "minor", mgr)
    v
  end

  # A lot of each grain and hop the recipe names, for two turns of it: `%{product_id => lot}`.
  defp lots!(v, today, by) do
    received = Date.add(today, -60)

    for line <- Repo.all(from(l in Recipes.Line, where: l.version_id == ^v.id)),
        line.section in ~w(grist hop_brew_day hop_dry),
        %Product{} = p = product_of(line),
        into: %{} do
      features =
        Repo.all(
          from(f in RockcutApi.Ingredients.LotFeatureValue,
            join: l in IngredientLot,
            on: l.id == f.lot_id,
            where: l.product_id == ^p.id,
            select: {f.feature_type_id, f.value}
          )
        )

      lot =
        RockcutApi.Ingredients.UseOrder.insert_lot!(%IngredientLot{
          ingredient_id: p.ingredient_id,
          product_id: p.id,
          lot_number: @lot,
          received_date: received,
          crop_year: if(line.section != "grist", do: received.year - 1),
          pack_name: if(line.section == "grist", do: "sack", else: "box"),
          pack_size: Decimal.new(if(line.section == "grist", do: 55, else: 11)),
          status: "available"
        })

      for {type, value} <- features,
          do:
            Repo.insert!(%RockcutApi.Ingredients.LotFeatureValue{
              lot_id: lot.id,
              feature_type_id: type,
              value: value
            })

      Repo.insert!(%Movement{
        lot_id: lot.id,
        location_id: RockcutApi.Ingredients.Locations.default_id_for_lot(lot.id),
        kind: "opening",
        quantity: Decimal.mult(line.amount, 2),
        occurred_on: received,
        note: "#{@tag} Opening amount",
        entered_by_id: by.id
      })

      {lot_key(line), lot}
    end
  end

  # As a turn's lines and the Fermentation screen's name theirs.
  defp lot_key(%{product_id: id}) when not is_nil(id), do: {:product, id}
  defp lot_key(%{ingredient_id: id, form: form}), do: {:hop, id, form}

  defp product_of(%{product_id: id}) when not is_nil(id), do: Repo.get(Product, id)

  defp product_of(line) do
    Repo.one(
      from(p in Product,
        where: p.ingredient_id == ^line.ingredient_id and p.form == ^line.form,
        order_by: [desc: p.id],
        limit: 1
      )
    )
  end

  defp sample_a do
    Repo.one(
      from(v in Version,
        join: r in Recipe,
        on: r.id == v.recipe_id,
        join: b in Brand,
        on: b.id == r.brand_id,
        where: b.name == ^"#{@tag} Sample Trail Pale" and v.status == "published",
        order_by: [desc: v.id],
        limit: 1
      )
    )
  end

  defp dry_hops do
    with %{} = mosaic <- hop("Mosaic"),
         %{} = magnum <- hop("Magnum"),
         do: %{mosaic: mosaic, magnum: magnum}
  end

  defp hop(name) do
    Repo.one(
      from(i in RockcutApi.Brewing.Ingredient,
        where: i.name == ^"#{@tag} Sample #{name}",
        order_by: [desc: i.id],
        limit: 1
      )
    )
  end

  ## Brewing

  # Planned on its past brew day, 7 bbl, off the Brewery's task list.
  defp plan!(ctx, brand, version, ago, tanks, note) do
    brew_on = Date.add(ctx.today, -ago)

    {:ok, {batch, _}} =
      Batches.plan(
        %{
          "brand_id" => brand.id,
          "template_id" => ctx.template.id,
          "brew_on" => brew_on,
          "volume_bbl" => 7,
          "tank_ids" => Enum.map(tanks, &ctx.tanks[&1])
        }
        |> Map.merge(
          if version, do: %{"recipe_version_id" => version.id, "turns" => 1}, else: %{}
        )
      )

    ids = Repo.all(from(s in Step, where: s.batch_id == ^batch.id, select: s.id))
    Repo.update_all(from(s in Step, where: s.id in ^ids), set: [on_task_list: false])
    TaskLink.sync!(ids)
    batch |> Ecto.Changeset.change(notes: "#{@tag} #{note}") |> Repo.update!()
  end

  # A turn with no recipe: started, its knockout, finished, Brew day done.
  defp plain_brew!(ctx, batch, og) do
    brewed = day(batch, 0)
    by = ctx.u["brewer1"]
    start!(batch, brewed, at(brewed, 7, 0), by)
    knockout!(batch, og, at(brewed, 13, 45), by)
    finish!(batch, at(brewed, 14, 0), by)
    brew_day!(batch, at(brewed, 14, 5), by)
    reload(batch)
  end

  # Start always records the present, so `started_at` is set here.
  defp start!(batch, brew_date, started, by) do
    as_of!(batch, started, fn ->
      {:ok, _} =
        BrewDay.start_turn(reload(batch), 1, %{"brew_date" => Date.to_iso8601(brew_date)}, by)
    end)

    turn(batch) |> Ecto.Changeset.change(started_at: started) |> Repo.update!()
  end

  defp time!(batch, key, on, {h, m}, by, entered \\ nil) do
    as_of!(batch, entered || at(on, h, m), fn ->
      {:ok, _} =
        BrewDay.set_reading(
          reload(batch),
          1,
          %{"key" => key, "at" => clock({h, m}), "day" => Date.to_iso8601(on)},
          by
        )
    end)
  end

  # On schedule, pressed at the time it shows.
  defp on_schedule!(batch, key, by) do
    turn = turn(batch)
    now = DateTime.utc_now(:second)
    planned = TurnCalc.planned_times(reload(batch), turn, TurnCalc.readings(turn.id), now)[key]

    as_of!(batch, planned, fn ->
      {:ok, _} =
        BrewDay.set_reading(
          reload(batch),
          1,
          %{"key" => key, "at" => DateTime.to_iso8601(planned), "on_schedule" => true},
          by
        )
    end)
  end

  defp knockout!(batch, og, at, by) do
    as_of!(batch, at, fn ->
      for attrs <- [
            %{"key" => "og", "value" => og, "unit" => "plato"},
            %{"key" => "knockout_volume", "value" => "7"}
          ],
          do: {:ok, _} = BrewDay.set_reading(reload(batch), 1, attrs, by)
    end)
  end

  defp finish!(batch, at, by) do
    as_of!(batch, at, fn -> {:ok, _} = BrewDay.finish_turn(reload(batch), 1, %{}, by) end)
    turn(batch) |> Ecto.Changeset.change(finished_at: at) |> Repo.update!()
  end

  defp brew_day!(batch, at, by) do
    step = hd(BrewDay.brew_steps(batch.id))

    as_of!(batch, at, fn ->
      {:ok, _} =
        Steps.complete(step.id, %{"done_on" => Date.to_iso8601(day(batch, 0))}, by)
    end)
  end

  # The turn's open brew-day lines that `pick` takes, as planned
  # from our lots, at `added`'s `{day, {h, m}}` (nil: no time given).
  defp check!(ctx, batch, by, checked, pick, added) do
    {_read, lines, _salts} = BrewDay.turn_lines(reload(batch), turn(batch))

    lines =
      for l <- lines, BrewDay.brew_day?(l), do: l |> Map.put(:group, BrewDay.group(l))

    as_of!(batch, checked, fn ->
      for l <- lines, is_nil(l.check), pick.(l) do
        {:ok, _} =
          BrewDay.check(
            reload(batch),
            1,
            %{"line_id" => l.batch_line_id, "amount" => l.amount}
            |> Map.merge(own_lot(ctx, Map.get(l, :item), l.amount))
            |> Map.merge(
              case added.(l) do
                nil -> %{}
                {on, clock} -> %{"added_at" => clock(clock), "added_day" => Date.to_iso8601(on)}
              end
            ),
            by
          )
      end
    end)
  end

  defp own_lot(ctx, item, amount) do
    case ctx.lots[item] do
      nil -> %{}
      lot -> %{"lots" => [%{"lot_id" => lot.id, "amount" => amount}]}
    end
  end

  ## Fermenting

  # Readings from day 1 to `last`, and the FG set from the last one.
  defp fermented!(ctx, batch, og, fg, last) do
    by = ctx.u["brewer1"]
    readings!(batch, og, fg, 1..last, by)
    reading = Readings.latest_gravity(batch.id)

    as_of!(batch, at(day(batch, last), 9, 0), fn ->
      {:ok, _} = Fg.set(reload(batch), %{"reading_id" => to_string(reading.id)}, by)
    end)
  end

  # One reading a day at 08:30: a falling curve, at the FG from day 12 on.
  defp readings!(batch, og, fg, days, by) do
    {og, fg} = {String.to_float(og), String.to_float(fg)}

    for n <- days do
      gravity = if n >= 12, do: fg, else: fg + (og - fg) * :math.pow(0.68, n)
      on = day(batch, n)

      as_of!(batch, at(on, 8, 30), fn ->
        {:ok, _} =
          Readings.add(
            reload(batch),
            %{
              "gravity" => :erlang.float_to_binary(gravity, decimals: 1),
              "gravity_unit" => "plato",
              "temp_f" => if(n < 3, do: "66", else: "68"),
              "ph" => if(n < 3, do: "4.9", else: "4.4"),
              "at" => "#{Date.to_iso8601(on)}T08:30"
            },
            by
          )
      end)
    end
  end

  # FDH's two hops on day 13, from our lots.
  defp dry_hopped!(ctx, batch) do
    lines =
      for l <- Lines.lines(reload(batch)), l.kind == "dry_hop" do
        Map.put(own_lot(ctx, {:hop, l.ingredient_id, l.form}, l.amount), "key", l.key)
      end

    on = day(batch, 13)

    as_of!(batch, at(on, 10, 0), fn ->
      {:ok, _} =
        Checks.check(
          reload(batch),
          %{"lines" => lines, "added_at" => "#{Date.to_iso8601(on)}T10:00"},
          ctx.u["brewer2"]
        )
    end)

    # The step checked itself off today; back to its day.
    Repo.update_all(from(s in Step, where: s.id == ^step!(batch, "FDH").id),
      set: [due_on: on, done_on: on]
    )
  end

  # Typed steps due up to day `n` checked off on their day, directly (as
  # D69's). On day 14, the FG check done early (Pass): nothing is due today.
  defp done_through!(ctx, batch, n) do
    by = ctx.u["brewer1"]
    until = day(batch, n)

    if n == 14,
      do:
        Repo.update_all(from(s in Step, where: s.id == ^step!(batch, "FG check").id),
          set: [due_on: until]
        )

    for s <- Repo.all(steps(batch)),
        s.step_type,
        is_nil(s.done_on),
        Date.compare(s.due_on, until) != :gt do
      s
      |> Ecto.Changeset.change(
        done_on: s.due_on,
        done_by_id: by.id,
        completed_at: at(s.due_on, 12, 0),
        result: if(Steps.name(s) == "FG check", do: "pass")
      )
      |> Repo.update!()
    end
  end

  ## Dating back

  # Runs `fun`, then dates what it wrote on `batch` at `at`: the events, the
  # History lines, and when each reading, check, removal, step, FG, and ABV
  # was entered.
  defp as_of!(batch, at, fun) do
    turns = from(t in BrewTurn, where: t.batch_id == ^batch.id, select: t.id)

    rows = [
      {from(e in TurnEvent, where: e.brew_turn_id in subquery(turns)), :at},
      {from(r in BrewTurnReading, where: r.brew_turn_id in subquery(turns)), :entered_at},
      {from(c in BrewTurnCheck, where: c.brew_turn_id in subquery(turns)), :checked_at},
      {from(e in BatchEvent, where: e.batch_id == ^batch.id), :at},
      {from(h in BatchHistory, where: h.batch_id == ^batch.id), :inserted_at},
      {from(c in RockcutApi.Fermentation.Check, where: c.batch_id == ^batch.id), :checked_at},
      {from(r in RemovedLine, where: r.batch_id == ^batch.id), :removed_at}
    ]

    ids = Enum.map(rows, fn {q, _} -> Repo.all(from(x in q, select: x.id)) end)

    open =
      Repo.all(
        from(s in Step, where: s.batch_id == ^batch.id and is_nil(s.completed_at), select: s.id)
      )

    stamps = ~w(fg_set_at recorded_abv_at listed_abv_at)a
    before = batch |> reload() |> Map.take(stamps)
    result = fun.()

    for {{q, field}, old} <- Enum.zip(rows, ids),
        do: Repo.update_all(from(x in q, where: x.id not in ^old), set: [{field, at}])

    Repo.update_all(
      from(s in Step, where: s.id in ^open and not is_nil(s.completed_at)),
      set: [completed_at: at]
    )

    now = reload(batch)
    changed = for k <- stamps, v = Map.get(now, k), v != before[k], do: {k, at}
    if changed != [], do: now |> Ecto.Changeset.change(changed) |> Repo.update!()
    result
  end

  ## Helpers

  defp steps(batch),
    do:
      from(s in Step,
        where: s.batch_id == ^batch.id,
        order_by: [s.due_on, s.id],
        preload: [:step_type, :phase]
      )

  defp step!(batch, name),
    do: batch |> steps() |> Repo.all() |> Enum.find(&(Steps.name(&1) == name))

  defp turn(batch), do: Repo.get_by!(BrewTurn, batch_id: batch.id, turn_number: 1)
  defp at(date, h, m), do: TurnTimes.instant(date, Time.new!(h, m, 0))

  defp clock({h, m}),
    do: Calendar.strftime(Time.new!(h, m, 0), "%H:%M")

  # Day `n` of the batch, from its Brew day step.
  defp day(batch, n),
    do: batch.id |> BrewDay.brew_steps() |> hd() |> Map.fetch!(:due_on) |> Date.add(n)

  defp reload(batch), do: Repo.get!(Batch, batch.id)
end
