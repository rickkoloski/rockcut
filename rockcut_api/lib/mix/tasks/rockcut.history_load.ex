defmodule Mix.Tasks.Rockcut.HistoryLoad do
  @shortdoc "Build a local 'years of history' database (D74 Stop 4; dev only)"
  @moduledoc """
  D74 Stop 4 (brief step 8): a copy of the local dev database with about 8
  years of brewing history added, for measuring the turn page at size.

      DATABASE_PATH=tmp/history_load.db mix rockcut.history_load [--batches 2000] [--years 8]

  It copies `rockcut_api_dev.db` (read only, with `sqlite3 .backup`) into
  `DATABASE_PATH`, which must be set and must not be the dev database, then
  adds, before the seed's own dates:

    * deliveries (`received` movements, a lot each) of the products and hops
      the seed's recipe versions use, about 50 a year for a base malt and
      fewer for the rest, so a base malt has hundreds of lots, most of them
      `depleted`;
    * `--batches` completed batches over `--years`, each of 1–3 finished
      turns on one of those versions, with the batch's recipe lines, a check
      per brew-day line drawing its stock oldest lot first (`used`
      movements, hops to 3 decimals), and readings (OG, knockout volume,
      strike temperature);
    * at the end, through the app's own functions, a 1-turn and a 3-turn
      batch planned today and started, with two lines checked: the pages to
      measure (their ids are printed).

  Realistic, not exact. Refuses to run on Fly (`FLY_APP_NAME`), with
  `ROCKCUT_ENV` set to `dev` or `prod`, or outside `MIX_ENV=dev`.
  """
  use Mix.Task

  import Ecto.Query

  @versions [4, 5, 6, 7]
  @start ~D[2018-12-01]

  @impl true
  def run(args) do
    {opts, _, _} = OptionParser.parse(args, strict: [batches: :integer, years: :integer])
    n_batches = opts[:batches] || 2000
    years = opts[:years] || 8
    target = guard!()

    t0 = System.monotonic_time(:millisecond)
    dev_db = Path.expand("rockcut_api_dev.db")
    for suffix <- ["", "-wal", "-shm"], do: File.rm(target <> suffix)
    {_, 0} = System.cmd("sqlite3", [dev_db, ".backup '#{target}'"])

    Mix.Task.run("app.start")
    Logger.configure(level: :warning)

    first = Date.add(@start, -365 * (years - 8))
    last = ~D[2026-11-30]
    build(first, last, n_batches)
    current = current_turns()

    secs = (System.monotonic_time(:millisecond) - t0) / 1000

    size =
      File.stat!(target).size + (File.stat(target <> "-wal") |> elem(1) |> Map.get(:size) || 0)

    Mix.shell().info(
      "History load: #{n_batches} batches over #{years} years in #{Float.round(secs, 1)} s, " <>
        "#{Float.round(size / 1_048_576, 1)} MB (#{target}). Measure: #{inspect(current)}"
    )
  end

  defp guard! do
    cond do
      System.get_env("FLY_APP_NAME") ->
        Mix.raise("Refusing: this is a Fly machine.")

      System.get_env("ROCKCUT_ENV") in ["dev", "prod"] ->
        Mix.raise("Refusing: ROCKCUT_ENV is set.")

      Mix.env() != :dev ->
        Mix.raise("Refusing: MIX_ENV must be dev.")

      true ->
        :ok
    end

    case System.get_env("DATABASE_PATH") do
      blank when blank in [nil, ""] ->
        Mix.raise("Set DATABASE_PATH to the new file, e.g. DATABASE_PATH=tmp/history_load.db")

      path ->
        path = Path.expand(path)

        if path == Path.expand("rockcut_api_dev.db"),
          do: Mix.raise("Refusing: DATABASE_PATH is the dev database.")

        File.mkdir_p!(Path.dirname(path))
        path
    end
  end

  ## The history

  alias RockcutApi.Repo
  alias RockcutApi.Brewing.{Batch, BrewTurn, IngredientLot}
  alias RockcutApi.Ingredients.{FeatureType, LotFeatureValue, Movement}
  alias RockcutApi.Production.{BatchRecipeLine, BrewTurnCheck, BrewTurnReading}

  defp build(first, last, n_batches) do
    :rand.seed(:exsss, {74, 4, 2026})
    brewer = Repo.get_by!(RockcutApi.Accounts.User, email: "brewer1@rockcut-test.com")
    now = DateTime.utc_now() |> DateTime.truncate(:second)
    versions = Map.new(@versions, &{&1, version(&1)})
    days = Date.diff(last, first)

    # The batches: dates spread over the years, a version and 1–3 turns each.
    plan =
      for i <- 1..n_batches do
        on = Date.add(first, div(days * (i - 1), n_batches))
        v = Enum.at(@versions, rem(i, length(@versions)))
        %{i: i, on: on, version: v, turns: Enum.random([1, 1, 2, 2, 2, 3])}
      end

    # What each product will use, to size its deliveries.
    usage =
      Enum.reduce(plan, %{}, fn b, acc ->
        Enum.reduce(versions[b.version].lines, acc, fn l, acc ->
          Map.update(acc, l.product_id, l.amount * b.turns, &(&1 + l.amount * b.turns))
        end)
      end)

    lots = deliver!(usage, first, last, now)

    Repo.transaction(
      fn -> brew!(plan, versions, lots, brewer, now) end,
      timeout: :infinity
    )
  end

  # A version's brew-day lines that draw stock, with their product.
  defp version(vid) do
    v = Repo.get!(RockcutApi.Recipes.Version, vid)
    recipe = Repo.get!(RockcutApi.Recipes.Recipe, v.recipe_id)

    lines =
      Repo.all(
        from(l in RockcutApi.Recipes.Line, where: l.version_id == ^vid, order_by: l.position)
      )

    drawn =
      for l <- lines,
          l.section in ~w(grist hop_brew_day sugar),
          l.use not in ~w(fermenter),
          l.amount,
          pid = product_of(l),
          do: %{line: l, product_id: pid, amount: Decimal.to_float(l.amount)}

    %{brand_id: recipe.brand_id, all: lines, lines: drawn}
  end

  defp product_of(%{product_id: pid}) when not is_nil(pid), do: pid

  defp product_of(%{ingredient_id: iid, form: form}) when not is_nil(iid) do
    Repo.one(
      from(p in RockcutApi.Ingredients.Product,
        where: p.ingredient_id == ^iid and p.form == ^form,
        order_by: p.id,
        limit: 1,
        select: p.id
      )
    )
  end

  defp product_of(_), do: nil

  # Deliveries: a base malt about 50 a year, other grain 15, hops 12, sugar 8.
  defp deliver!(usage, first, last, now) do
    years = Date.diff(last, first) / 365
    alpha = Repo.get_by!(FeatureType, key: "alpha_acid_pct")

    Map.new(usage, fn {pid, total} ->
      product = Repo.get!(RockcutApi.Ingredients.Product, pid)
      key = RockcutApi.Ingredients.Catalog.product_key(pid)
      like = Repo.one(from(l in IngredientLot, where: l.product_id == ^pid, limit: 1))

      per_year =
        cond do
          key == "hops" -> 12
          key == "grains" and total > 100_000 -> 50
          key == "grains" -> 15
          true -> 8
        end

      n = max(round(per_year * years), 1)
      size = total / n * 1.01
      hop? = key == "hops"
      location = RockcutApi.Ingredients.Locations.default_id_for_product(pid)

      rows =
        for k <- 1..n do
          on = Date.add(first, div(Date.diff(last, first) * (k - 1), n) - 20)

          %{
            ingredient_id: product.ingredient_id,
            product_id: pid,
            lot_number: "HL-#{pid}-#{k}",
            received_date: on,
            status: "available",
            pack_name: (like && like.pack_name) || "sack",
            pack_size: (like && like.pack_size) || Decimal.new(55),
            crop_year: if(hop?, do: on.year - 1),
            inserted_at: now,
            updated_at: now
          }
        end

      ids =
        rows
        |> Enum.chunk_every(500)
        |> Enum.flat_map(fn chunk ->
          {_, ret} = Repo.insert_all(IngredientLot, chunk, returning: [:id])
          Enum.map(ret, & &1.id)
        end)

      qty = fn -> if hop?, do: round3(size), else: Float.round(size) end

      movements =
        for {id, row} <- Enum.zip(ids, rows) do
          %{
            lot_id: id,
            kind: "received",
            quantity: Decimal.from_float(qty.() * 1.0),
            occurred_on: row.received_date,
            location_id: location,
            inserted_at: now,
            updated_at: now
          }
        end

      insert_chunks(Movement, movements)

      if hop? do
        insert_chunks(
          LotFeatureValue,
          for(
            id <- ids,
            do: %{
              lot_id: id,
              feature_type_id: alpha.id,
              value: Decimal.from_float(Float.round(10 + :rand.uniform() * 5, 1)),
              inserted_at: now,
              updated_at: now
            }
          )
        )
      end

      queue =
        for {id, row} <- Enum.zip(ids, rows), do: %{id: id, on: row.received_date, left: nil}

      {pid, %{queue: queue, size: qty, location: location, hop?: hop?}}
    end)
    |> Map.new(fn {pid, p} ->
      size = p.size.()
      {pid, %{p | queue: Enum.map(p.queue, &%{&1 | left: size})}}
    end)
  end

  defp brew!(plan, versions, lots, brewer, now) do
    # History numbers from 10,001 (apart from the seed's).
    next_number = 10_000

    {lots, _} =
      Enum.reduce(plan, {lots, 0}, fn b, {lots, k} ->
        v = versions[b.version]

        batch =
          Repo.insert!(%Batch{
            brand_id: v.brand_id,
            batch_number: to_string(next_number + b.i),
            status: "completed",
            volume_bbl: Decimal.new(7 * b.turns),
            template_id: 2,
            brew_two_days: false,
            split_stays: false,
            pencilled: false,
            recipe_version_id: b.version,
            turns: b.turns,
            lock_version: 1,
            package_date: Date.add(b.on, 21)
          })

        copies =
          for l <- v.all do
            %{
              batch_id: batch.id,
              recipe_version_id: b.version,
              source_line_id: l.id,
              section: l.section,
              position: l.position,
              product_id: l.product_id,
              ingredient_id: l.ingredient_id,
              form: l.form,
              amount: l.amount,
              unit: l.unit,
              amount_text: l.amount_text,
              use: l.use,
              minutes: l.minutes,
              day: l.day,
              auto: l.auto || false,
              skipped: false,
              added_on_brew_day: false,
              inserted_at: now,
              updated_at: now
            }
          end

        {_, ret} = Repo.insert_all(BatchRecipeLine, copies, returning: [:id, :source_line_id])
        copy_of = Map.new(ret, &{&1.source_line_id, &1.id})

        Enum.reduce(1..b.turns, {lots, k}, fn n, {lots, k} ->
          at = DateTime.new!(b.on, ~T[13:00:00]) |> DateTime.add(n * 3 * 3600)

          turn =
            Repo.insert!(%BrewTurn{
              batch_id: batch.id,
              turn_number: n,
              status: "finished",
              brew_date: b.on,
              started_at: at,
              started_by_id: brewer.id,
              finished_at: DateTime.add(at, 9000),
              finished_by_id: brewer.id,
              lock_version: 3
            })

          lots =
            Enum.reduce(v.lines, lots, fn l, lots ->
              amount = l.amount * (0.97 + :rand.uniform() * 0.06)
              p = lots[l.product_id]
              amount = if p.hop?, do: round3(amount), else: Float.round(amount, 1)
              {taken, queue} = take(p.queue, b.on, amount)

              check =
                Repo.insert!(%BrewTurnCheck{
                  brew_turn_id: turn.id,
                  batch_recipe_line_id: copy_of[l.line.id],
                  amount: Decimal.from_float(amount * 1.0),
                  unit: l.line.unit || "lb",
                  source_needed: Decimal.new(0),
                  checked_by_id: brewer.id,
                  checked_at: at,
                  lock_version: 1
                })

              insert_chunks(
                Movement,
                for {lot_id, got} <- taken do
                  %{
                    lot_id: lot_id,
                    kind: "used",
                    quantity:
                      Decimal.from_float(-got * 1.0) |> Decimal.round(if(p.hop?, do: 3, else: 1)),
                    occurred_on: b.on,
                    location_id: p.location,
                    batch_id: batch.id,
                    brew_turn_check_id: check.id,
                    entered_by_id: brewer.id,
                    note: "Brew day: #{batch.batch_number} turn #{n}",
                    inserted_at: now,
                    updated_at: now
                  }
                end
              )

              Map.put(lots, l.product_id, %{p | queue: queue})
            end)

          readings = [
            {"og", Decimal.from_float(Float.round(1.050 + :rand.uniform() * 0.02, 6)), "sg"},
            {"knockout_volume", Decimal.new(7), "bbl"},
            {"strike_temp", Decimal.new(150 + :rand.uniform(6)), "f"}
          ]

          insert_chunks(
            BrewTurnReading,
            for {key, value, unit} <- readings do
              %{
                brew_turn_id: turn.id,
                key: key,
                value: value,
                at: at,
                unit: unit,
                entered_by_id: brewer.id,
                entered_at: at,
                lock_version: 1,
                inserted_at: now,
                updated_at: now
              }
            end
          )

          {lots, k + 1}
        end)
      end)

    # Lots with nothing left are used up.
    empty = for {_pid, p} <- lots, l <- p.queue, l.left <= 1.0e-9, do: l.id

    empty
    |> Enum.chunk_every(500)
    |> Enum.each(
      &Repo.update_all(from(l in IngredientLot, where: l.id in ^&1), set: [status: "depleted"])
    )
  end

  # Oldest lot first, from the lots received by `on`; what's short is left out.
  defp take(queue, on, amount) do
    {taken, queue, _} =
      Enum.reduce(queue, {[], [], amount}, fn l, {taken, acc, need} ->
        if need > 1.0e-9 and l.left > 1.0e-9 and Date.compare(l.on, on) != :gt do
          got = min(l.left, need)
          {[{l.id, got} | taken], [%{l | left: l.left - got} | acc], need - got}
        else
          {taken, [l | acc], need}
        end
      end)

    {Enum.reverse(taken), Enum.reverse(queue)}
  end

  defp round3(x), do: Float.round(x * 1.0, 3)

  defp insert_chunks(_schema, []), do: :ok

  defp insert_chunks(schema, rows),
    do: rows |> Enum.chunk_every(500) |> Enum.each(&Repo.insert_all(schema, &1))

  ## The pages to measure

  alias RockcutApi.Production.{Batches, BrewDay}

  defp current_turns do
    brewer =
      RockcutApi.Accounts.get_user(
        Repo.get_by!(RockcutApi.Accounts.User, email: "brewer1@rockcut-test.com").id
      )

    today = RockcutApi.Tasks.today()

    for turns <- [1, 3] do
      {:ok, {batch, _}} =
        Batches.plan(%{
          "brand_id" => "3",
          "template_id" => "2",
          "brew_on" => Date.to_iso8601(Date.add(today, 30 + turns)),
          "volume_bbl" => "#{7 * turns}",
          "recipe_version_id" => "7",
          "turns" => "#{turns}"
        })

      {:ok, _} = BrewDay.start_turn(Repo.get!(Batch, batch.id), 1, %{}, brewer)
      batch = Repo.get!(Batch, batch.id)
      {_read, lines, _} = BrewDay.turn_lines(batch, BrewDay.get_turn(batch, 1))

      for l <- lines |> Enum.filter(&(&1.section in ~w(grist hop_brew_day))) |> Enum.take(2) do
        {:ok, _} =
          BrewDay.check(
            batch,
            1,
            %{"line_id" => l.batch_line_id, "amount" => to_string(l.planned)},
            brewer
          )
      end

      %{turns: turns, batch_id: batch.id}
    end
  end
end
