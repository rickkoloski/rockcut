defmodule RockcutApi.Seeds.SyntheticD69 do
  @moduledoc """
  D69 Stop 8 (spec §12, Reseed): the synthetic setup's fermenting batches,
  one stage of `RockcutApi.Seeds.Synthetic.setup/2` (`:scenario_fermentation`,
  after the recipes). Fail-closed like the rest (`Guard.guard!/0`); never
  called on its own.

  Three `[SEED]` Galactic batches on the "[SEED] Galactic" recipe (sample A
  plus dry hops, a fermenter sugar, a process aid and a line on a day with
  no addition step), on the "[SEED] Hazy with AMG" template (PDH day 5,
  Amylo day 9, FDH day 11, FG check day 15, Crash from day 16), in the new
  tanks FV10–FV12, each brewed through D66's own functions (turns started,
  knockout OG and volume, finished, Brew day checked off) and then dated
  back to its brew day:

    * **FV10, day 11 (FDH due today):** 2 turns. PDH's group checked on
      day 5; Amylo's dextrose and Clarity Ferm checked on day 9 (the eOG
      goes up from then); the day 3 dextrose not on the Gantt and not
      checked; FDH's group open today, its hops in the Warehouse (the Not
      ready card on the Brewery board, since yesterday); readings every day
      to yesterday; an Add to pitch with no record on day 2 (Yeast source
      needed); plug dumps on days 4 and 7 (+ Plug dump); no FG.
    * **FV11, day 16 (Crash due today):** 1 turn, every addition checked,
      readings to day 15, FG check Pass on day 15 and FG set from its
      reading with a note.
    * **FV12, day 3, a double brew:** turns 1 and 2 on brew day, turn 3 the
      next day (OG and volume change then); readings from day 1; PDH due
      on day 5.

  The batches are numbered on their first start (the next free numbers).
  They're `[SEED]` batches (tagged on notes), so the next setup's
  `seed_batches` takes them (their checks, readings, pitches and events go
  with them) and the recipe goes in `seed_recipes` (its name is the
  brand's "[SEED] Galactic"). Galactic #40's Yeast harvest due today is
  D64's (the harvest due).
  """
  import Ecto.Query
  require Logger

  alias RockcutApi.{Recipes, Repo}
  alias RockcutApi.Brewing.{Batch, Brand, BrewTurn, IngredientLot}
  alias RockcutApi.Fermentation.{Checks, Fg, Lines, Readings, Yeast}
  alias RockcutApi.Ingredients.Product
  alias RockcutApi.Production.{Batches, BrewDay, BrewTurnReading, Step, Steps}
  alias RockcutApi.Production.{Tank, Template, TurnEvent}
  alias RockcutApi.Recipes.{Recipe, Version}
  alias RockcutApi.Scheduling.Recurrence
  alias RockcutApi.Seeds.Guard

  @tag "[SEED]"
  @brand "Galactic"
  @template "[SEED] Hazy with AMG"

  # {key, tank, brewed (days before today), turns, volume}
  @batches [
    {:fdh_today, "FV10", 11, 2, 14},
    {:fg_set, "FV11", 16, 1, 7},
    {:double, "FV12", 3, 3, 21}
  ]

  # Knockout per turn: {°P, bbl}.
  @knockout %{1 => {"15.3", "7"}, 2 => {"15.1", "7"}, 3 => {"14.6", "7"}}

  # {day, °P, °F, pH}: one reading a day at 08:30, while the day is before today.
  @readings [
    {1, "14.2", "66", "5.1"},
    {2, "12.4", "67", "4.8"},
    {3, "10.1", "68", "4.6"},
    {4, "8.0", "68", "4.5"},
    {5, "6.2", "68", "4.5"},
    {6, "5.0", "69", "4.4"},
    {7, "4.1", "70", "4.4"},
    {8, "3.4", "70", "4.4"},
    {9, "3.6", "70", "4.4"},
    {10, "3.1", "70", "4.4"},
    {11, "2.9", "70", "4.4"},
    {12, "2.7", "70", "4.4"},
    {13, "2.6", "70", "4.4"},
    {14, "2.6", "70", "4.4"},
    {15, "2.5", "70", "4.4"}
  ]

  @doc false
  def seed(u, today) do
    Guard.guard!()

    with %Brand{} = brand <- Repo.get_by(Brand, name: @brand),
         %Template{} = template <- Repo.get_by(Template, name: @template),
         %Version{} = v <- recipe!(brand, u) do
      dextrose_lot!(today, u["brewer1"])
      tanks = Map.new(Repo.all(from(t in Tank, where: is_nil(t.retired_at))), &{&1.name, &1.id})

      batches =
        Map.new(@batches, fn {key, tank, ago, turns, volume} ->
          {key, brewed!(brand, template, v, tanks[tank], today, ago, turns, volume, u["brewer1"])}
        end)

      fdh_today!(batches.fdh_today, today, u)
      fg_set!(batches.fg_set, today, u)
      double!(batches.double, today, u)

      ids = batches |> Map.values() |> Enum.map(& &1.id)
      RockcutApi.Fermentation.Links.sync!(ids)

      RockcutApi.Production.TaskLink.sync!(
        Repo.all(from(s in Step, where: s.batch_id in ^ids, select: s.id))
      )

      :ok
    else
      _ ->
        Logger.info(
          "Synthetic setup: no Galactic brand, Hazy template or sample A; no D69 batches."
        )

        :ok
    end
  end

  ## The recipe

  # "[SEED] Galactic" from sample A, with the fermentation lines, published 1.0.
  defp recipe!(brand, u) do
    with %Version{} = a <- sample_a(),
         hops when map_size(hops) == 3 <- sample_hops(),
         %Product{} = dextrose <- product("Sample Dextrose"),
         %Product{} = clarity <- product("Sample Clarity Ferm") do
      {:ok, recipe} =
        Recipes.create_recipe(
          %{"brand_id" => brand.id, "from_version_id" => a.id, "name" => "#{@tag} #{@brand}"},
          u["breweryMgr"]
        )

      [draft] = recipe.versions

      lines = [
        # PDH, day 5.
        %{
          "section" => "hop_dry",
          "ingredient_id" => hops["Cascade"],
          "form" => "T90 Pellet",
          "amount_text" => "2",
          "day" => 5
        },
        %{
          "section" => "hop_dry",
          "ingredient_id" => hops["Columbus"],
          "form" => "T90 Pellet",
          "amount_text" => "1",
          "day" => 5
        },
        # Not on the Gantt: day 3 has no addition step.
        %{
          "section" => "sugar",
          "product_id" => dextrose.id,
          "amount_text" => "5",
          "use" => "fermenter",
          "day" => 3
        },
        # Amylo, day 9: a sugar (the eOG) and a process aid.
        %{
          "section" => "sugar",
          "product_id" => dextrose.id,
          "amount_text" => "20",
          "use" => "fermenter",
          "day" => 9
        },
        %{
          "section" => "process_aid",
          "product_id" => clarity.id,
          "amount_text" => "100",
          "use" => "fermenter",
          "day" => 9
        },
        # FDH, day 11.
        %{
          "section" => "hop_dry",
          "ingredient_id" => hops["Citra"],
          "form" => "T90 Pellet",
          "amount_text" => "3",
          "day" => 11
        },
        %{
          "section" => "hop_dry",
          "ingredient_id" => hops["Cascade"],
          "form" => "T90 Pellet",
          "amount_text" => "2",
          "day" => 11
        },
        %{
          "section" => "hop_dry",
          "ingredient_id" => hops["Columbus"],
          "form" => "T90 Pellet",
          "amount_text" => "1",
          "day" => 11
        }
      ]

      for attrs <- lines do
        lock = Repo.get!(Version, draft.id).lock_version

        {:ok, _} =
          Recipes.create_line(draft.id, Map.put(attrs, "lock_version", lock), u["breweryMgr"])
      end

      {:ok, v} = Recipes.publish(draft.id, "minor", u["breweryMgr"])
      v
    else
      _ -> nil
    end
  end

  # 250 lb of [SEED] Sample Dextrose on site, so the sugar lines draw a lot
  # (the samples stock only their grains and hops).
  defp dextrose_lot!(today, by) do
    case product("Sample Dextrose") do
      nil ->
        :ok

      p ->
        lot =
          RockcutApi.Ingredients.UseOrder.insert_lot!(%IngredientLot{
            ingredient_id: p.ingredient_id,
            product_id: p.id,
            pack_name: "bag",
            pack_size: Decimal.new(50),
            lot_number: "#{@tag} DX-1",
            received_date: Date.add(today, -30),
            status: "available"
          })

        Repo.insert!(%RockcutApi.Ingredients.Movement{
          lot_id: lot.id,
          location_id: RockcutApi.Ingredients.Locations.default_id_for_lot(lot.id),
          kind: "opening",
          quantity: Decimal.new(250),
          occurred_on: Date.add(today, -30),
          note: "#{@tag} Opening amount",
          entered_by_id: by.id
        })
    end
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

  defp sample_hops do
    for name <- ~w(Cascade Columbus Citra),
        id =
          Repo.one(
            from(i in RockcutApi.Brewing.Ingredient,
              where: i.name == ^"#{@tag} Sample #{name}",
              order_by: [desc: i.id],
              limit: 1,
              select: i.id
            )
          ),
        into: %{},
        do: {name, id}
  end

  defp product(name) do
    Repo.one(
      from(p in Product,
        join: i in assoc(p, :ingredient),
        where: i.name == ^"#{@tag} #{name}",
        order_by: [desc: p.id],
        limit: 1
      )
    )
  end

  ## Brewing

  defp brewed!(brand, template, v, tank_id, today, ago, turns, volume, by) do
    brew_on = Date.add(today, -ago)

    {:ok, {batch, _}} =
      Batches.plan(%{
        "brand_id" => brand.id,
        "template_id" => template.id,
        "brew_on" => brew_on,
        "volume_bbl" => volume,
        "tank_ids" => [tank_id],
        "recipe_version_id" => v.id,
        "turns" => turns
      })

    batch = batch |> Ecto.Changeset.change(notes: "#{@tag} #{brand.name}") |> Repo.update!()

    for n <- 1..turns do
      {og, bbl} = @knockout[n]
      {:ok, _} = BrewDay.start_turn(reload(batch), n, %{}, by)

      {:ok, _} =
        BrewDay.set_reading(
          reload(batch),
          n,
          %{"key" => "og", "value" => og, "unit" => "plato"},
          by
        )

      {:ok, _} =
        BrewDay.set_reading(reload(batch), n, %{"key" => "knockout_volume", "value" => bbl}, by)

      {:ok, _} = BrewDay.finish_turn(reload(batch), n, %{}, by)
    end

    brew = hd(BrewDay.brew_steps(batch.id))
    {:ok, _} = Steps.complete(brew.id, %{"done_on" => Date.to_iso8601(brew_on)}, by)

    # Back to the brew day: turn 1 at 06:00, each next one 3 h later (a
    # double brew's turn 3 the next morning); knockout at the turn's end.
    for t <- Repo.all(from(t in BrewTurn, where: t.batch_id == ^batch.id)) do
      {day, hour} = turn_time(t.turn_number, turns)
      started = at(brew_on, day, hour, 0)
      finished = at(brew_on, day, hour + 2, 30)

      t
      |> Ecto.Changeset.change(
        started_at: started,
        finished_at: finished,
        brew_date: Date.add(brew_on, day)
      )
      |> Repo.update!()

      Repo.update_all(from(r in BrewTurnReading, where: r.brew_turn_id == ^t.id),
        set: [at: finished, entered_at: finished]
      )

      Repo.update_all(from(e in TurnEvent, where: e.brew_turn_id == ^t.id), set: [at: started])
    end

    reload(batch)
  end

  defp turn_time(3, 3), do: {1, 6}
  defp turn_time(n, _), do: {0, 6 + 3 * (n - 1)}

  ## The three batches

  defp fdh_today!(batch, today, u) do
    brewer = u["brewer1"]
    done_through!(batch, today, except: ["PDH", "Amylo", "FDH", "FG check"])
    readings!(batch, today, 1..10, brewer)
    check_day!(batch, 5, "dry_hop", today, u["brewer2"])
    check_day!(batch, 9, "other", today, brewer)
    # Day 2: more yeast with no record (Yeast source needed), as the brewer typed it.
    {:ok, _} =
      Yeast.add_pitch(
        reload(batch),
        %{
          "source" => "none",
          "product_id" => (product("Sample Ale Yeast") || %{id: nil}).id,
          "lb" => "4",
          "pitched_on" => day_iso(batch, 2),
          "note" => "#{@tag} Topped up from a slurry jar"
        },
        brewer
      )

    for day <- [4, 7],
        do: {:ok, _} = Yeast.add_plug_dump(reload(batch), brewer, day_of(batch, day))

    # FDH's hops wait in the Warehouse (the Not ready card).
    warehouse_hops!(batch)
  end

  defp fg_set!(batch, today, u) do
    brewer = u["brewer1"]
    done_through!(batch, today, except: ["PDH", "Amylo", "FDH", "FG check"])
    readings!(batch, today, 1..15, brewer)

    for {day, kind} <- [{3, "other"}, {5, "dry_hop"}, {9, "other"}, {11, "dry_hop"}],
        do: check_day!(batch, day, kind, today, brewer)

    fg = step!(batch, "FG check")
    on = fg.due_on
    done = DateTime.utc_now(:second)

    Repo.update_all(from(s in Step, where: s.id == ^fg.id),
      set: [done_on: on, done_by_id: brewer.id, completed_at: done, result: "pass"]
    )

    last = Readings.latest_gravity(batch.id)

    {:ok, _} =
      Fg.set(
        reload(batch),
        %{"reading_id" => to_string(last.id), "note" => "#{@tag} Steady three days"},
        brewer
      )
  end

  defp double!(batch, today, u) do
    done_through!(batch, today, except: ["PDH", "Amylo", "FDH", "FG check"])
    readings!(batch, today, 1..2, u["brewer2"])
  end

  ## Helpers

  # Typed steps due before today checked off on their day (as `check_off_through`),
  # but Brew day and the named ones.
  defp done_through!(batch, today, except: names) do
    now = DateTime.utc_now(:second)
    by = Repo.get_by!(RockcutApi.Accounts.User, email: "brewer1@rockcut-test.com")

    for s <-
          Repo.all(
            from(s in Step,
              where: s.batch_id == ^batch.id and is_nil(s.done_on),
              preload: :step_type
            )
          ),
        s.step_type && s.step_type.behavior != "brew",
        Steps.name(s) not in names,
        Date.compare(s.due_on, today) == :lt do
      s
      |> Ecto.Changeset.change(done_on: s.due_on, done_by_id: by.id, completed_at: now)
      |> Repo.update!()
    end
  end

  defp readings!(batch, today, days, by) do
    for {day, plato, temp, ph} <- @readings,
        day in days,
        Date.compare(day_of(batch, day), today) == :lt do
      {:ok, _} =
        Readings.add(
          reload(batch),
          %{
            "gravity" => plato,
            "gravity_unit" => "plato",
            "temp_f" => temp,
            "ph" => ph,
            "at" => "#{day_iso(batch, day)}T08:30"
          },
          by
        )
    end
  end

  # Every open line of `kind` on recipe day `day`, checked as planned at 10:00
  # that day; the step that checks itself off keeps its own day.
  defp check_day!(batch, day, kind, _today, by) do
    keys =
      for l <- Lines.lines(reload(batch)),
          l.recipe_day == day,
          l.kind == kind,
          do: %{"key" => l.key}

    steps = Repo.all(from(s in Step, where: s.batch_id == ^batch.id, select: {s.id, s.due_on}))

    {:ok, _} =
      Checks.check(
        reload(batch),
        %{"lines" => keys, "added_at" => "#{day_iso(batch, day)}T10:00"},
        by
      )

    # The step's check-off moved it to today (move_only): back to its day.
    for {id, due} <- steps do
      s = Repo.get!(Step, id)

      if s.done_on && s.due_on != due do
        s |> Ecto.Changeset.change(due_on: due, done_on: due) |> Repo.update!()
      end
    end
  end

  defp warehouse_hops!(batch) do
    lines = for l <- Lines.lines(reload(batch)), l.recipe_day == 11, l.kind == "dry_hop", do: l
    ingredient_ids = Enum.map(lines, & &1.ingredient_id)
    warehouse = Enum.find(RockcutApi.Ingredients.Locations.active(), &(&1.name == "Warehouse"))

    if warehouse do
      Repo.update_all(
        from(m in RockcutApi.Ingredients.Movement,
          where:
            m.lot_id in subquery(
              from(l in IngredientLot, where: l.ingredient_id in ^ingredient_ids, select: l.id)
            )
        ),
        set: [location_id: warehouse.id]
      )
    end
  end

  defp step!(batch, name),
    do:
      Repo.all(from(s in Step, where: s.batch_id == ^batch.id, preload: [:step_type, :phase]))
      |> Enum.find(&(Steps.name(&1) == name))

  defp day_of(batch, day),
    do: Date.add(RockcutApi.Fermentation.Links.first_brew_on(reload(batch)), day)

  defp day_iso(batch, day), do: Date.to_iso8601(day_of(batch, day))

  defp at(date, day, hour, minute) do
    date
    |> Date.add(day)
    |> DateTime.new!(Time.new!(hour, minute, 0), Recurrence.zone())
    |> DateTime.shift_zone!("Etc/UTC")
  end

  defp reload(batch), do: Repo.get!(Batch, batch.id)
end
