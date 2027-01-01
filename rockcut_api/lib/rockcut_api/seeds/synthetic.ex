defmodule RockcutApi.Seeds.Synthetic do
  @moduledoc """
  Fictional `@rockcut-test.com` personas + scenario data for local dev and the
  DEV server (D30). Never runs in prod — every write and every token mint goes
  through `RockcutApi.Seeds.Guard.guard!/0` first.

    * `setup/0`        — idempotent: cleans `[TEST-TEMP]` rows, restores every
                          persona to its canonical state, rebuilds `[SEED]`
                          scenario data relative to the current week.
    * `status/0`       — per-persona existence / active / password check.
    * `reset/0`        — deletes the synthetic users and everything they own,
                          then `setup/0`.
    * `cleanup_temp/0` — deletes rows agents created with a `[TEST-TEMP]` prefix.

  D37: `setup/0` also restores the staff codes of the personas listed in
  `SYNTHETIC_STAFF_CODES` (a secret, like `SEED_PASSWORD`) and clears every
  other persona's code; with the variable unset it leaves codes alone. The
  `[SEED]` Buy-a-Beer Board entries carry the tag on Bought by.

  D38: `[SEED]` Brewery board tasks (tag on the title) relative to today,
  Daily checks for yesterday (3) and today (1), and a `[SEED]` all-day Brewery
  event this week (tag on its notes). `reset/0` also deletes every Daily check
  and restores the four default Daily items. D39: three `[SEED]` recurring
  tasks (Keg Wash weekly, Glycol check monthly, Calibrate pH meter
  quarterly); `[SEED]` and `[TEST-TEMP]` series go with their occurrences.
  D41: `[SEED]` Taproom tasks (two for `bartender1`, one unassigned, one open
  2 days ago, one on Future) and one Office task; Sales starts empty, and only
  the Brewery has Daily items. Tagged tasks, series and Daily items go from
  every board; `reset/0` also deletes the other boards' Daily items.
  D59: persona `ownersAsst` (Office + Owners employee), a `[SEED]` Owners
  task for `owner` and a `[SEED]` Owners Idea Board card.
  D71: four per-worker copies each of `brewer1`, `brewer2` and `breweryMgr`
  (`brewer1W1`… `Jake Brewer W1`, `brewer1.w1@…`; see `worker_copies/0`):
  the original's memberships, not schedulable, no staff code, no scenario rows.
  D46: tanks FV1–FV7 and Serving 1–2 (restored to their canonical fields and
  order, each setup; D52: Serving 1–4 abbreviated SV1–SV4), their out-of-service periods rebuilt (Serving 2: one
  coming up and one past), and three `[SEED]` process templates.
  `[TEST-TEMP]` tanks, templates, step types and phases are cleaned up.
  D48: tanks FV8–FV9 and Serving 3–4 for a `[SEED]` batch with an added
  filter and a `[SEED]` split batch (one part stays), a clean mark on
  Serving 3 and a dirty one on Serving 4; `[TEST-TEMP]` parts and marks
  are cleaned up.
  D49: a Clean not sanitized mark on FV1 (Enos fills it later: the soft
  flag), a `[SEED]` CIP - no sani on FV7 tomorrow, a pencilled Oktoberfest
  (X1) in Unassigned, and the Brewery board's linked tasks for every seeded
  step (`TaskLink.sync!/1`), Altruism P1's with the Planned batch pill.
  D60: a partner brewery `[SEED] Mountain Brewing` and two `[SEED]` lots of
  Rahr 2-Row from BSG (older: 3 sacks received 30 days ago; newer: 10
  sacks, 7 days ago), each with its Opening amount, for the oldest-first
  scenarios. Needs the grain reference data (`seeds/grain_reference.exs`);
  skipped without it. D65: a `[SEED] Peach` Purée (gal), a `[SEED] Rice
  Syrup Solids` Dry sugar (lb) and `[SEED] Fining Tablets` (Tablet, each),
  each with a BSG offer and price, a minimum of 2 packs and one lot, so To
  order and Totals have mixed units (their own ingredients: no clash with
  the D65 reference data).
  D64: `[SEED] Dry Ale` (Dry, Fermentis, bricks from BSG) and `[SEED] Liquid
  Ale` (Liquid, White Labs, a 7 bbl pitchable), each with an offer and
  price, a minimum and one lot; Galactic #40 gets a Yeast harvest due today
  (not done), and Enos #41 one done 3 days ago that pulled 42 lb of `[SEED]
  Dry Ale` gen 2 into YB2, counted the same day; YB3 is empty and dirty with
  its open "Clean YB3" task. Their records and tasks are tagged on `notes`
  and go first on the next setup; yeast rows of anything else that point at
  a `[SEED]` batch lose the link before the batch is rebuilt. Needs the D64
  reference data (Fermentis, White Labs, BSG) and YB2/YB3; skipped without.
  D63: `[SEED] Summit Cone` (a hop, T90 Pellet) from Yakima Chief Hops and
  BSG, three lots in use order: one used up, one Expired with stock and one
  with stock ("In use"), for the read-only use order spec. Expired is a status
  set by hand, not a date, so the dates don't change it. Needs the hop
  reference data; skipped without it.
  D73: tanks FV13–FV17 and six `[SEED]` batches: turns past midnight and
  entered later, actual and listed ABV, and a dry hop removed on one part of a
  split (`SyntheticD73`). Each setup puts the listed ABV tolerance back to 0.3.
    * `mint_token/1`   — short-lived session token for a persona (the default
                          way agents log in; see the credentials policy).

  Requires the reference seed (`priv/repo/seeds.exs`: departments + positions).
  """
  import Ecto.Query
  require Logger
  alias RockcutApi.{Repo, StaffCodes}
  alias RockcutApi.Accounts.{User, Department, Membership}
  alias RockcutApi.Scheduling.{Shift, Position}
  alias RockcutApi.TimeOff.Request
  alias RockcutApi.Availability.Slot
  alias RockcutApi.Messaging.Message
  alias RockcutApi.Notifications.Notification
  alias RockcutApi.Seeds.{Credentials, Guard}
  alias RockcutApi.Devices.DeviceToken
  alias RockcutApi.Scheduling.{Recurrence, ScheduleEvent, ScheduleEventSeries}

  alias RockcutApi.Brewing.{
    Batch,
    Brand,
    BrewTurn,
    Ingredient,
    IngredientCategory,
    IngredientLot
  }

  alias RockcutApi.Recipes
  alias RockcutApi.Recipes.{Line, Recipe, Salt, Version}

  alias RockcutApi.Ingredients.{
    Contract,
    ContractLine,
    LotFeatureValue,
    Movement,
    OfferPrice,
    Party,
    PartyRole,
    Product,
    PurchaseOrder,
    PurchaseOrderLine,
    SupplierOffer,
    UseOrder
  }

  alias RockcutApi.BeerBoard.Entry
  alias RockcutApi.Tasks
  alias RockcutApi.Tasks.{Assignees, DailyCheck, DailyItem, Task, TaskSeries}
  alias RockcutApi.IdeaBoards

  alias RockcutApi.IdeaBoards.{
    Card,
    CardTask,
    Cards,
    Checklist,
    IdeaList,
    Label,
    Labels,
    Lists,
    Notes,
    Send
  }

  alias RockcutApi.Production

  alias RockcutApi.Production.{
    BatchChanges,
    BatchRecipe,
    BatchVessel,
    Batches,
    Cips,
    ConditionMark,
    ConditionMarks,
    FlagSignoff,
    Outage,
    Phase,
    Schedule,
    Signoffs,
    Splits,
    Step,
    StepType,
    Tank,
    TaskLink,
    Template,
    TemplateStep,
    UndoRecord
  }

  @domain "@rockcut-test.com"
  @seed_tag "[SEED]"
  @temp_tag "[TEST-TEMP]"

  @token_max_age 8 * 60 * 60

  # {key, email local part, name, memberships [{dept_key, role}], user flags}
  @personas [
    {"owner", "owner", "Olivia Owner", [], %{is_owner: true}},
    {"breweryMgr", "brewery.manager", "Morgan Mash", [{"brewery", "manager"}], %{}},
    {"barMgr", "bar.manager", "Casey Tap", [{"bar", "manager"}], %{}},
    {"brewer1", "brewer1", "Jake Brewer", [{"brewery", "employee"}], %{}},
    {"brewer2", "brewer2", "Riley Wort", [{"brewery", "employee"}], %{}},
    {"bartender1", "bartender1", "Sam Pour", [{"bar", "employee"}], %{}},
    {"bartender2", "bartender2", "Alex Draft", [{"bar", "employee"}], %{}},
    {"office1", "office1", "Pat Ledger", [{"office", "employee"}], %{}},
    {"floater", "floater", "Jordan Float", [{"bar", "employee"}, {"brewery", "employee"}], %{}},
    {"newhire", "newhire", "Taylor New", [{"bar", "employee"}], %{must_reset_password: true}},
    {"inactive", "inactive", "Drew Gone", [], %{active: false}},
    {"hidden", "hidden", "Quinn Hidden", [{"office", "employee"}], %{schedulable: false}},
    {"dualMgr", "dual.manager", "Dana Dual", [{"bar", "manager"}, {"office", "manager"}], %{}},
    {"splitRole", "split.role", "Rowan Split", [{"bar", "manager"}, {"brewery", "employee"}],
     %{}},
    {"noDept", "nodept", "Nico None", [], %{}},
    {"owner2", "owner2", "Avery Owner", [], %{is_owner: true}},
    {"sales1", "sales1", "Robin Pitch", [{"sales", "employee"}], %{}},
    # D59: an Office employee the owners added to Owners.
    {"ownersAsst", "owners.asst", "Ellis Assist",
     [{"office", "employee"}, {"owners", "employee"}], %{}}
  ]

  # Shared-device personas (D33): {key, email local part, name, home department key}.
  # Kept apart from @personas: a device has no password, no memberships, and
  # logs in only with a `dev_` tablet token (see `mint_token/1`).
  @devices [
    {"taproomDevice", "taproom.device", "Taproom tablets", "bar"},
    # D40: the brewhouse tablet, on the Brewery's task board.
    {"breweryDevice", "brewery.device", "Brewhouse tablet", "brewery"}
  ]

  @device_token_name "#{"[SEED]"} Playwright tablet"

  @default_flags %{
    is_owner: false,
    active: true,
    must_reset_password: false,
    schedulable: true
  }

  # D71: the people whose settings the parallel Playwright lanes change get one
  # copy per worker (Playwright parallelIndex 0–3 → W1–W4).
  @worker_copy_of ~w(brewer1 brewer2 breweryMgr)
  @worker_count 4

  @doc """
  Persona definitions as maps (key, email, name, memberships, flags): the
  named personas, then the D71 worker copies (`worker_copies/0`).
  """
  def personas do
    base_personas() ++ Enum.map(worker_copies(), &Map.drop(&1, [:original, :worker]))
  end

  @doc "The named personas only, without the D71 worker copies."
  def base_personas do
    Enum.map(@personas, fn {key, local, name, memberships, flags} ->
      %{
        key: key,
        email: local <> @domain,
        name: name,
        memberships: memberships,
        flags: Map.merge(@default_flags, flags)
      }
    end)
  end

  @doc """
  D71: the per-worker copies, as persona maps plus `original` (the copied
  persona's key) and `worker` (1–#{@worker_count}). A copy has its original's
  memberships and roles, the default flags with `schedulable: false` (off the
  roster and the Scheduler), and ` W<n>` / `.w<n>` on its name and email.
  The Playwright suite mirrors this list (`tests/config/test-env.ts`).
  """
  def worker_copies do
    for key <- @worker_copy_of, n <- 1..@worker_count do
      {^key, local, name, memberships, _flags} = List.keyfind(@personas, key, 0)

      %{
        key: "#{key}W#{n}",
        original: key,
        worker: n,
        email: "#{local}.w#{n}" <> @domain,
        name: "#{name} W#{n}",
        memberships: memberships,
        flags: Map.put(@default_flags, :schedulable, false)
      }
    end
  end

  @doc "D71: true for a worker copy's key (`brewer1W1`…)."
  def worker_copy?(key), do: Enum.any?(worker_copies(), &(&1.key == key))

  @doc "Shared-device persona definitions (D33) as maps (key, email, name, home)."
  def device_personas do
    Enum.map(@devices, fn {key, local, name, home} ->
      %{key: key, email: local <> @domain, name: name, home: home}
    end)
  end

  def device_persona?(key), do: Enum.any?(device_personas(), &(&1.key == key))

  def persona!(key) do
    Enum.find(personas(), &(&1.key == key)) ||
      raise ArgumentError,
            "unknown persona #{inspect(key)}; known: #{Enum.map_join(personas(), ", ", & &1.key)}"
  end

  def synthetic_email?(email) when is_binary(email), do: String.ends_with?(email, @domain)
  def synthetic_email?(_), do: false

  ## Setup / reset

  @doc """
  Upserts the personas and rebuilds the scenario data around `today`'s week.
  `today` defaults to the Colorado date (Fly runs in UTC), so an evening setup
  in Colorado doesn't seed next week.

  D67 Stop 0 (task 6710): in stages (`stages/0`), each in its own transaction
  and logged with its time, so none runs into DEV's 15 s limit after a full
  DEV run. A stage that fails rolls back alone and its error is raised (the
  log names the stage): the stages before it stay committed, the DB stays
  usable, and running setup again finishes it (each stage clears what it
  rebuilds first). A rolled-back stage without a raise returns
  `{:error, {stage, reason}}`.

  `opts[:fail_at]` (tests only) makes that stage raise after its work.
  """
  def setup(today \\ Tasks.today(), opts \\ []) do
    Guard.guard!()
    hash = Argon2.hash_pwd_salt(Credentials.password())
    depts = departments!()
    ctx = %{today: today, hash: hash, depts: depts, now: now()}

    Enum.reduce_while(stages(), {:ok, ctx}, fn {name, fun}, {:ok, ctx} ->
      case stage(name, fn -> fun.(ctx) end, opts[:fail_at]) do
        {:ok, more} -> {:cont, {:ok, Map.merge(ctx, more)}}
        {:error, reason} -> {:halt, {:error, {name, reason}}}
      end
    end)
    |> case do
      {:ok, ctx} -> {:ok, map_size(ctx.users) + map_size(ctx.devices)}
      other -> other
    end
  end

  @doc "The setup stages, in order (D67 Stop 0): `{name, fun(ctx) -> map merged into ctx}`."
  def stages do
    [
      {:cleanup,
       fn _ ->
         cleanup_temp_rows()
         heal_default_daily_items()
         %{}
       end},
      {:temp_people,
       fn _ ->
         delete_temp_people()
         %{}
       end},
      {:people,
       fn c ->
         %{
           users: Map.new(personas(), fn p -> {p.key, upsert_persona(p, c.hash, c.depts)} end),
           devices: Map.new(device_personas(), fn d -> {d.key, upsert_device(d, c.depts)} end)
         }
       end},
      {:access,
       fn c ->
         sync_staff_codes(c.users)
         prune_device_tokens()
         reset_board_settings()
         %{}
       end},
      # The scenario: the first part clears every [SEED] row, the rest rebuild.
      {:scenario_people,
       fn c ->
         seed_scenario(c.users, c.today)
         %{}
       end},
      {:scenario_boards,
       fn c ->
         monday = Date.beginning_of_week(c.today)
         seed_brewery_board(c.users, monday, c.today, c.now)
         seed_other_boards(c.users, c.today, c.now)
         seed_idea_boards(c.users, c.today)
         %{}
       end},
      {:scenario_production,
       fn c ->
         seed_production(c.users, c.today)
         %{}
       end},
      {:scenario_inventory,
       fn c ->
         seed_inventory(c.users, c.today)
         seed_d65_inventory(c.users, c.today)
         seed_d64_yeast(c.users, c.today)
         seed_d63_hop(c.users, c.today)
         %{}
       end},
      {:scenario_recipes,
       fn c ->
         seed_recipes(c.users)
         heal_added_at()
         seed_welcome_notifications(c.users, c.now)
         %{}
       end},
      # D69 Stop 8: fermenting batches (`RockcutApi.Seeds.SyntheticD69`).
      {:scenario_fermentation,
       fn c ->
         RockcutApi.Seeds.SyntheticD69.seed(c.users, c.today)
         %{}
       end},
      # D73 Stop 6: turn times, listed ABV, a split part's removed line (`SyntheticD73`).
      {:scenario_d73,
       fn c ->
         RockcutApi.Seeds.SyntheticD73.seed(c.users, c.today)
         %{}
       end}
    ]
  end

  # One stage in its own transaction, timed. A failure is logged with the
  # stage's name and raised as it was (its transaction rolled back alone).
  defp stage(name, fun, fail_at) do
    t = System.monotonic_time(:millisecond)
    ms = fn -> System.monotonic_time(:millisecond) - t end

    result =
      try do
        Repo.transaction(fn ->
          more = fun.()
          if name == fail_at, do: raise("injected failure in stage #{name}")
          more
        end)
      rescue
        e ->
          Logger.error("Synthetic setup stage #{name} failed after #{ms.()} ms; rerun the setup")
          reraise e, __STACKTRACE__
      end

    case result do
      {:ok, _} -> Logger.info("Synthetic setup stage #{name}: #{ms.()} ms")
      {:error, reason} -> Logger.error("Synthetic setup stage #{name} failed: #{inspect(reason)}")
    end

    result
  end

  def reset do
    Guard.guard!()

    Repo.transaction(fn ->
      ids = synthetic_user_ids()

      # Shifts reference users with nilify_all; delete the ones synthetic users
      # created or work so they don't linger as orphaned open shifts.
      Repo.delete_all(from(s in Shift, where: s.assignee_id in ^ids or s.created_by_id in ^ids))
      delete_tagged(@seed_tag)
      # D38: every Daily check, and the Daily card back to its four items.
      # D41: the other boards start with none.
      Repo.delete_all(DailyCheck)
      restore_daily_items()
      Repo.delete_all(from(i in DailyItem, where: i.department_id != ^brewery_id()))
      # Memberships, messages, time off, availability, notifications and push
      # subscriptions cascade (on_delete: :delete_all).
      Repo.delete_all(from(u in User, where: u.id in ^ids))
    end)

    setup()
  end

  def cleanup_temp do
    Guard.guard!()
    cleanup_temp_rows()
    delete_temp_people()
  end

  @doc """
  D69 Stop 8 (the D72 water-salt leak): how many `[TEST-TEMP]` rows a run
  left behind, for `pnpm e2e`'s before-and-after line (`mix
  rockcut.synthetic.leftovers`): products (by their own name or their
  ingredient's), ingredients, the water salts among them, and recipes.
  Read-only.
  """
  def leftovers do
    Guard.guard!()
    tag = "#{@temp_tag}%"
    tagged = from(i in Ingredient, where: like(i.name, ^tag))

    salts =
      from(i in tagged,
        join: c in IngredientCategory,
        on: c.id == i.category_id,
        where: fragment("lower(?)", c.name) == "water salts"
      )

    products =
      from(p in Product,
        join: i in Ingredient,
        on: i.id == p.ingredient_id,
        where: like(p.name, ^tag) or like(i.name, ^tag)
      )

    %{
      products: Repo.aggregate(products, :count),
      ingredients: Repo.aggregate(tagged, :count),
      water_salts: Repo.aggregate(salts, :count),
      recipes: Repo.aggregate(from(r in Recipe, where: like(r.name, ^tag)), :count)
    }
  end

  # Everything cleanup_temp/0 removes but the throwaway people.
  defp cleanup_temp_rows do
    reset_abv_tolerance()
    delete_temp_brew_days()
    delete_tagged(@temp_tag)
    Repo.delete_all(from(p in Position, where: like(p.name, ^"#{@temp_tag}%")))
    # D33: devices and tablet tokens agents created (tokens, codes and channel
    # reads cascade with the device).
    Repo.delete_all(from(t in DeviceToken, where: like(t.name, ^"#{@temp_tag}%")))

    Repo.delete_all(from(u in User, where: u.kind == "device" and like(u.name, ^"#{@temp_tag}%")))

    # D36-F (task 3941): schedule events and series (D32) agents created, with
    # the "[TEST-TEMP]" or bare "TEST-TEMP" title prefix seen on DEV.
    tag = "#{@temp_tag}%"

    series_ids =
      Repo.all(
        from(s in ScheduleEventSeries,
          where: like(s.title, ^tag) or like(s.title, "TEST-TEMP%"),
          select: s.id
        )
      )

    Repo.delete_all(
      from(e in ScheduleEvent,
        where: like(e.title, ^tag) or like(e.title, "TEST-TEMP%") or e.series_id in ^series_ids
      )
    )

    Repo.delete_all(from(s in ScheduleEventSeries, where: s.id in ^series_ids))

    # Brands agents created, with what hangs off them (recipes and batches
    # restrict a brand's delete; brew turns restrict a recipe version's, and
    # a recipe's versions, lines, steps and salts cascade with it, D68).
    brand_ids = Repo.all(from(b in Brand, where: like(b.name, ^"#{@temp_tag}%"), select: b.id))
    # D68 Stop 2: and [TEST-TEMP] recipes on any brand.
    recipe_ids =
      Repo.all(
        from(r in Recipe,
          where: r.brand_id in ^brand_ids or like(r.name, ^"#{@temp_tag}%"),
          select: r.id
        )
      )

    version_ids = from(v in Version, where: v.recipe_id in ^recipe_ids, select: v.id)
    # D67: batches on a [TEST-TEMP] recipe lose it (the version restricts its delete).
    clear_batch_recipes(version_ids)

    # D64 Stop 4: yeast rows outside the tagged ones (a pitch from a reference
    # lot, a harvest into a seeded brink) that name a tagged batch lose the
    # link, so the batch can go (`Batches.yeast_blocked/1` keeps the API from it).
    release_yeast_links(
      from(b in Batch,
        where: b.brand_id in ^brand_ids or like(b.notes, ^tag),
        select: b.id
      )
    )

    # D48: split parts first (the parent restricts, row by row in SQLite).
    Repo.delete_all(
      from(b in Batch,
        where:
          b.split_parent_id in subquery(
            from(p in Batch, where: p.brand_id in ^brand_ids, select: p.id)
          )
      )
    )

    Repo.delete_all(from(b in Batch, where: b.brand_id in ^brand_ids))
    Repo.delete_all(from(r in Recipe, where: r.id in ^recipe_ids))
    Repo.delete_all(from(b in Brand, where: b.id in ^brand_ids))

    # D46: production setup rows agents created. Entries that use a
    # temporary step type or phase go first (template steps restrict both);
    # a step type's starts phase nilifies itself.
    temp_types = from(t in StepType, where: like(t.name, ^tag), select: t.id)
    temp_phases = from(p in Phase, where: like(p.name, ^tag), select: p.id)
    Repo.delete_all(from(t in Template, where: like(t.name, ^tag)))

    Repo.delete_all(
      from(s in TemplateStep,
        where: s.step_type_id in subquery(temp_types) or s.phase_id in subquery(temp_phases)
      )
    )

    Repo.delete_all(from(t in StepType, where: like(t.name, ^tag)))
    Repo.delete_all(from(p in Phase, where: like(p.name, ^tag)))

    # D47: schedule rows agents made: batches tagged on notes (brands tagged
    # went above; steps, vessels and links cascade), standalone CIPs on
    # temporary tanks or tagged, and the sign-offs of flags about them.
    temp_batch_ids = Repo.all(from(b in Batch, where: like(b.notes, ^tag), select: b.id))

    # D48: parts first (the parent restricts), then tagged clean / dirty marks.
    Repo.delete_all(from(b in Batch, where: b.split_parent_id in ^temp_batch_ids))
    Repo.delete_all(from(b in Batch, where: b.id in ^temp_batch_ids))
    Repo.delete_all(from(m in ConditionMark, where: like(m.note, ^tag)))
    temp_tanks = from(t in Tank, where: like(t.name, ^tag), select: t.id)

    Repo.delete_all(
      from(s in Step,
        where: is_nil(s.batch_id) and (s.tank_id in subquery(temp_tanks) or like(s.notes, ^tag))
      )
    )

    delete_orphan_signoffs()
    Repo.delete_all(from(t in Tank, where: like(t.name, ^tag)))

    # D49: the Brewery board's linked tasks went with their steps; the rest
    # may have changed P-numbers.
    TaskLink.sync!()
    :ok
  end

  # D73 Stop 6: the listed ABV tolerance back to its starting 0.3, whatever a
  # test or QA left it at (the [SEED] batches are within and outside of it).
  defp reset_abv_tolerance do
    alias RockcutApi.BrewerySettings.Settings
    start = Decimal.new("0.3")

    Repo.update_all(from(s in Settings, where: s.listed_abv_tolerance != ^start),
      set: [listed_abv_tolerance: start],
      inc: [lock_version: 1]
    )
  end

  # D66 local QA gap 20: a [TEST-TEMP] batch's brew day (by brand or notes,
  # and its split parts) goes before anything it names: the movements its
  # check-offs and pitches made (test stock, so the lots get it back), then
  # its turns (checks, readings, pitches and turn events cascade). Checks
  # restrict the copy lines and salts they name, and pitches restrict their
  # product, lot and brink, so neither may outlive this step.
  defp delete_temp_brew_days do
    tag = "#{@temp_tag}%"

    tagged =
      from(b in Batch,
        left_join: br in Brand,
        on: br.id == b.brand_id,
        where: like(br.name, ^tag) or like(b.notes, ^tag),
        select: b.id
      )

    batch_ids =
      from(b in Batch,
        where: b.id in subquery(tagged) or b.split_parent_id in subquery(tagged),
        select: b.id
      )

    turn_ids = from(t in BrewTurn, where: t.batch_id in subquery(batch_ids), select: t.id)

    delete_checks(
      from(c in RockcutApi.Production.BrewTurnCheck,
        where: c.brew_turn_id in subquery(turn_ids),
        select: c.id
      )
    )

    # D72 Stop 5: the rows D72 adds to a brew day, after the checks that
    # restrict them: the brew-day salts (a turn's own `batch_recipe_salts`)
    # and the bittering answers (both would cascade with the batch and the
    # turn; deleted here so the order doesn't hang on it). A pitch's linked
    # by goes with its pitch (below, with the turn).
    Repo.delete_all(
      from(s in RockcutApi.Production.BatchRecipeSalt,
        where: s.batch_id in subquery(batch_ids) and not is_nil(s.brew_turn_number)
      )
    )

    Repo.delete_all(
      from(a in RockcutApi.Production.BrewTurnBitteringAnswer,
        where: a.brew_turn_id in subquery(turn_ids)
      )
    )

    Repo.delete_all(
      from(m in Movement,
        where:
          m.brew_turn_pitch_id in subquery(
            # D69 Stop 4: and an Add to pitch's (no turn, the batch's own).
            from(p in RockcutApi.Production.BrewTurnPitch,
              where: p.brew_turn_id in subquery(turn_ids) or p.batch_id in subquery(batch_ids),
              select: p.id
            )
          )
      )
    )

    Repo.delete_all(from(t in BrewTurn, where: t.id in subquery(turn_ids)))
    delete_fermentation_rows(batch_ids)
    :ok
  end

  # D69 Stop 8 (spec §12): what a batch's fermentation wrote, for the batches
  # `batch_ids` (a query of ids). Each would cascade with its batch, but a
  # check's movements only lose the check (`fermentation_check_id` nilifies),
  # leaving the draw on the lot, and checks and added lines restrict their
  # product: so the movements and checks go first, then the added lines,
  # readings (the batch's FG reading id nilifies), links and events. A
  # pitch saved on the batch (Add to pitch) went with the turns above.
  defp delete_fermentation_rows(batch_ids) do
    alias RockcutApi.Fermentation.{AddedLine, Check, Link, Reading, RemovedLine}

    delete_ferm_checks(from(c in Check, where: c.batch_id in subquery(batch_ids), select: c.id))
    Repo.delete_all(from(l in AddedLine, where: l.batch_id in subquery(batch_ids)))
    Repo.delete_all(from(l in RemovedLine, where: l.batch_id in subquery(batch_ids)))
    Repo.delete_all(from(r in Reading, where: r.batch_id in subquery(batch_ids)))
    Repo.delete_all(from(l in Link, where: l.batch_id in subquery(batch_ids)))

    Repo.delete_all(
      from(e in RockcutApi.Production.BatchEvent, where: e.batch_id in subquery(batch_ids))
    )

    :ok
  end

  # D69: fermentation checks (a query of ids) and the movements they made.
  defp delete_ferm_checks(check_ids) do
    Repo.delete_all(from(m in Movement, where: m.fermentation_check_id in subquery(check_ids)))
    Repo.delete_all(from(c in RockcutApi.Fermentation.Check, where: c.id in subquery(check_ids)))
  end

  # D66: check-offs and the movements they made (`brew_turn_check_id` would
  # only nilify, leaving the draw on the lot).
  defp delete_checks(check_ids) do
    Repo.delete_all(from(m in Movement, where: m.brew_turn_check_id in subquery(check_ids)))

    Repo.delete_all(
      from(c in RockcutApi.Production.BrewTurnCheck, where: c.id in subquery(check_ids))
    )
  end

  # D34: throwaway people a spec created to change or reset a password
  # without touching a persona (sessions, memberships, audit rows cascade).
  # D67 Stop 0: a setup stage of its own (`stages/0`); the slow part on DEV
  # before the user-reference indexes (migration 20261209120001).
  defp delete_temp_people do
    Repo.delete_all(
      from(u in User,
        where:
          u.kind == "person" and like(u.name, ^"#{@temp_tag}%") and
            like(u.email, ^"%#{@domain}")
      )
    )

    :ok
  end

  @doc """
  D58: every synthetic account's task board settings (`users.board_settings`)
  back to none, people and devices alike, so each board starts from its
  defaults and the browser carry-over can run again.
  """
  def reset_board_settings do
    Guard.guard!()

    Repo.update_all(from(u in User, where: like(u.email, ^"%#{@domain}")),
      set: [board_settings: %{}]
    )

    :ok
  end

  # A sign-off whose flag names a batch that's gone (keys hold "batchId.vessel").
  defp delete_orphan_signoffs do
    live = MapSet.new(Repo.all(from(b in Batch, select: b.id)))

    for s <- Repo.all(FlagSignoff),
        ids =
          Regex.scan(~r/(?:^|:)(\d+)\.\d+/, s.flag_key)
          |> Enum.map(fn [_, id] -> String.to_integer(id) end),
        Enum.any?(ids, &(not MapSet.member?(live, &1))),
        do: Repo.delete!(s)

    :ok
  end

  def status do
    password =
      case Credentials.fetch() do
        {:ok, pw} -> pw
        :error -> nil
      end

    devices =
      Enum.map(device_personas(), fn d ->
        user = Repo.get_by(User, email: d.email)

        # A device never authenticates with a password (D33).
        %{
          key: d.key,
          email: d.email,
          exists: not is_nil(user),
          active: !!(user && user.active),
          authenticates: false
        }
      end)

    persons =
      Enum.map(personas(), fn p ->
        user = Repo.get_by(User, email: p.email)

        %{
          key: p.key,
          email: p.email,
          exists: not is_nil(user),
          active: !!(user && user.active),
          authenticates:
            !!(user && password && user.active && Argon2.verify_pass(password, user.password_hash))
        }
      end)

    persons ++ devices
  end

  ## Tokens

  @doc """
  A sign-in token for the persona, valid for #{div(@token_max_age, 3600)} hours. A person
  gets a real revocable `ses_` session (D34), so specs exercise the same path
  as a password sign-in; minting runs only where the guard allows.
  """
  def mint_token(key) do
    if device_persona?(key), do: mint_device_token(key), else: mint_person_token(key)
  end

  defp mint_person_token(key) do
    Guard.guard!()
    persona = persona!(key)

    case Repo.get_by(User, email: persona.email) do
      %User{active: true, email: email} = user ->
        true = synthetic_email?(email)
        {token, _row} = RockcutApi.Sessions.create(user, max_age: @token_max_age)
        token

      %User{} ->
        raise "persona #{key} is inactive; tokens are only minted for active personas"

      nil ->
        raise "persona #{key} does not exist yet; run the synthetic setup first"
    end
  end

  @spares_persona "bartender2"
  @spare_count 40

  @doc """
  Tokens for every active persona: `%{key => %{email, token}}` (one call for
  test setup), plus `"spares"`: #{@spare_count} extra sessions of `#{@spares_persona}`
  for specs that sign a session out (D34). Each spec claims its own, so
  revoking it never signs a shared persona token out, and no password hash
  is spent (Argon2 on DEV's one vCPU starved the suite; DEV fix cycle 2).
  """
  def mint_tokens do
    Guard.guard!()
    # D58: a test run starts from the default board settings (they're on the
    # server now, so they would otherwise carry over from the last run).
    reset_board_settings()

    persons =
      for p <- personas(), p.flags.active, into: %{} do
        {p.key, %{email: p.email, token: mint_token(p.key)}}
      end

    devices =
      for d <- device_personas(), into: %{} do
        {d.key, %{email: d.email, token: mint_token(d.key)}}
      end

    spares = %{
      email: persona!(@spares_persona).email,
      tokens: for(_ <- 1..@spare_count, do: mint_token(@spares_persona))
    }

    persons |> Map.merge(devices) |> Map.put("spares", spares)
  end

  # A device persona logs in like a real tablet: a `dev_` token row named
  # "[SEED] Playwright tablet" (lead decision 2). No expiry of its own, so
  # rows older than #{div(@token_max_age, 3600)} hours are deleted at each mint and setup.
  @doc """
  A real pairing code for a device persona, generated as the `owner` persona,
  so a human can try "Set up as a shared device" on DEV or locally. 10 minutes, single use.
  """
  def pairing_code(key \\ "taproomDevice") do
    Guard.guard!()

    d =
      Enum.find(device_personas(), &(&1.key == key)) ||
        raise ArgumentError, "unknown device persona #{inspect(key)}"

    device = Repo.get_by!(User, email: d.email)
    owner = Repo.get_by!(User, email: persona!("owner").email)
    {:ok, code, _expires_at} = RockcutApi.Devices.create_pairing_code(device, owner)
    code
  end

  defp mint_device_token(key) do
    Guard.guard!()
    d = Enum.find(device_personas(), &(&1.key == key))

    case Repo.get_by(User, email: d.email) do
      %User{active: true, email: email} = device ->
        true = synthetic_email?(email)
        prune_device_tokens()
        {token, _row} = RockcutApi.Devices.issue_token(device, @device_token_name, nil)
        token

      %User{} ->
        raise "device persona #{key} is inactive; run the synthetic setup first"

      nil ->
        raise "device persona #{key} does not exist yet; run the synthetic setup first"
    end
  end

  defp prune_device_tokens do
    cutoff = DateTime.add(now(), -@token_max_age)
    device_ids = from(u in User, where: like(u.email, ^"%#{@domain}"), select: u.id)

    Repo.delete_all(
      from(t in DeviceToken,
        where:
          t.name == ^@device_token_name and t.inserted_at < ^cutoff and
            t.user_id in subquery(device_ids)
      )
    )
  end

  defp upsert_device(d, depts) do
    home = Map.fetch!(depts, d.home)

    case Repo.get_by(User, email: d.email) do
      nil ->
        device =
          %{"name" => d.name, "home_department_id" => home.id}
          |> User.device_create_changeset()
          |> Ecto.Changeset.put_change(:email, d.email)
          |> Repo.insert!()

        device

      %User{} = existing ->
        # Heal drift: canonical name, home and active; never a person's fields.
        existing
        |> Ecto.Changeset.change(%{
          name: d.name,
          home_department_id: home.id,
          active: true,
          is_owner: false,
          schedulable: false,
          must_reset_password: false,
          kind: "device"
        })
        |> Repo.update!()
        |> tap(fn u -> Repo.delete_all(from(m in Membership, where: m.user_id == ^u.id)) end)
    end
  end

  ## Personas

  defp upsert_persona(p, hash, depts) do
    now = now()
    attrs = Map.merge(p.flags, %{name: p.name, password_hash: hash})

    user =
      case Repo.get_by(User, email: p.email) do
        nil ->
          Repo.insert!(
            struct(User, Map.merge(attrs, %{email: p.email, inserted_at: now, updated_at: now}))
          )

        %User{} = existing ->
          existing |> Ecto.Changeset.change(attrs) |> Repo.update!()
      end

    sync_memberships(user, p.memberships, depts)
    user
  end

  defp sync_memberships(user, wanted, depts) do
    wanted_by_dept = Map.new(wanted, fn {key, role} -> {Map.fetch!(depts, key).id, role} end)
    current = Repo.all(from(m in Membership, where: m.user_id == ^user.id))

    for m <- current do
      case Map.fetch(wanted_by_dept, m.department_id) do
        :error -> Repo.delete!(m)
        {:ok, role} when role == m.role -> :ok
        {:ok, role} -> m |> Ecto.Changeset.change(role: role) |> Repo.update!()
      end
    end

    have = MapSet.new(current, & &1.department_id)
    now = now()

    for {dept_id, role} <- wanted_by_dept, not MapSet.member?(have, dept_id) do
      Repo.insert!(%Membership{
        user_id: user.id,
        department_id: dept_id,
        role: role,
        inserted_at: now,
        updated_at: now
      })
    end
  end

  defp departments! do
    depts = Repo.all(Department) |> Map.new(&{&1.key, &1})

    needed =
      (personas() |> Enum.flat_map(& &1.memberships) |> Enum.map(&elem(&1, 0))) ++
        Enum.map(device_personas(), & &1.home)

    case Enum.reject(Enum.uniq(needed), &Map.has_key?(depts, &1)) do
      [] -> depts
      missing -> raise "missing departments #{inspect(missing)}; run the reference seed first"
    end
  end

  # D37: each listed persona gets its code back; every other persona's code is
  # cleared (leftovers from manual testing). All persona codes are cleared
  # first, so swapping two personas' codes doesn't collide.
  defp sync_staff_codes(users) do
    case Credentials.staff_codes() do
      :unset ->
        Logger.warning("SYNTHETIC_STAFF_CODES is not set: persona staff codes left as they are")
        :skipped

      {:ok, codes} ->
        unknown = Map.keys(codes) -- Map.keys(users)

        if unknown != [],
          do:
            raise(
              ArgumentError,
              "SYNTHETIC_STAFF_CODES names unknown personas: #{Enum.join(unknown, ", ")}"
            )

        ineligible = for {key, _} <- codes, not StaffCodes.eligible?(users[key]), do: key

        if ineligible != [],
          do:
            raise(
              ArgumentError,
              "SYNTHETIC_STAFF_CODES lists personas who can't hold a staff code " <>
                "(inactive, or in no department): #{Enum.join(ineligible, ", ")}"
            )

        for {_key, user} <- users, do: StaffCodes.seed_clear!(user)

        for {key, code} <- codes do
          case StaffCodes.seed_put(users[key], code) do
            {:ok, _} ->
              :ok

            {:error, :code_in_use} ->
              raise ArgumentError,
                    "SYNTHETIC_STAFF_CODES: #{key}'s code is already held by someone who isn't a persona"
          end
        end

        :ok
    end
  end

  defp synthetic_user_ids do
    Repo.all(from(u in User, where: like(u.email, ^"%#{@domain}"), select: u.id))
  end

  ## Scenario data (rebuilt each setup, relative to the current week)

  defp seed_scenario(u, today) do
    delete_tagged(@seed_tag)
    Repo.delete_all(from(n in Notification, where: n.event == "seed.welcome"))

    pos = Repo.all(Position) |> Map.new(&{&1.name, &1})
    monday = Date.beginning_of_week(today)
    owner = u["owner"]

    # {week offset, day offset, position, assignee key | nil, start hour UTC, hours, status}
    shifts = [
      {0, 0, "Brewer", "brewer1", 13, 8, "published"},
      {0, 2, "Brewer", "brewer1", 13, 8, "published"},
      {0, 4, "Brewer", "brewer1", 13, 8, "published"},
      {0, 1, "Brewer", "brewer2", 13, 8, "published"},
      {0, 3, "Brewer", "brewer2", 13, 8, "published"},
      {0, 0, "Bar-open", "bartender1", 14, 8, "published"},
      {0, 1, "Bar-open", "bartender1", 14, 8, "published"},
      {0, 2, "Bar-open", "bartender1", 14, 8, "published"},
      {0, 3, "Bar-close", "bartender2", 23, 8, "published"},
      {0, 4, "Bar-close", "bartender2", 23, 8, "published"},
      {0, 5, "Bar-close", "bartender2", 23, 8, "published"},
      # floater double-booked on Tuesday (D24 conflict warning)
      {0, 1, "Brewer", "floater", 13, 8, "published"},
      {0, 1, "Bar-mid", "floater", 18, 8, "published"},
      {0, 0, "Office", "office1", 15, 8, "published"},
      {0, 2, "Office", "office1", 15, 8, "published"},
      {0, 2, "Sales", "sales1", 15, 8, "published"},
      # two open shifts (published, unassigned)
      {0, 5, "Bar-mid", nil, 18, 8, "published"},
      {0, 5, "Brewer", nil, 13, 8, "published"},
      # next week: draft
      {1, 0, "Brewer", "brewer1", 13, 8, "draft"},
      {1, 1, "Brewer", "brewer2", 13, 8, "draft"},
      {1, 0, "Bar-open", "bartender1", 14, 8, "draft"},
      {1, 3, "Bar-close", "bartender2", 23, 8, "draft"}
    ]

    now = now()

    for {week, day, pos_name, who, hour, hours, status} <- shifts do
      position = Map.fetch!(pos, pos_name)
      starts = at(monday, week * 7 + day, hour)

      Repo.insert!(%Shift{
        department_id: position.department_id,
        position_id: position.id,
        assignee_id: who && u[who].id,
        created_by_id: owner.id,
        starts_at: starts,
        ends_at: DateTime.add(starts, hours * 3600),
        status: status,
        notes: "#{@seed_tag} #{pos_name}",
        inserted_at: now,
        updated_at: now
      })
    end

    # brewer1: one pending all-day request next Friday, one approved partial-day
    # this Thursday. Colorado times, as the app stores them: all day is 00:00 →
    # 23:59 on its day (D44 lead decision 4).
    Repo.insert!(%Request{
      user_id: u["brewer1"].id,
      type: "pto",
      all_day: true,
      starts_at: local_at(monday, 11, ~T[00:00:00]),
      ends_at: local_at(monday, 11, ~T[23:59:00]),
      status: "pending",
      note: "#{@seed_tag} Long weekend",
      inserted_at: now,
      updated_at: now
    })

    Repo.insert!(%Request{
      user_id: u["brewer1"].id,
      type: "personal",
      all_day: false,
      starts_at: local_at(monday, 3, ~T[13:00:00]),
      ends_at: local_at(monday, 3, ~T[16:00:00]),
      status: "approved",
      reviewed_by_id: u["breweryMgr"].id,
      reviewed_at: now,
      note: "#{@seed_tag} Appointment",
      inserted_at: now,
      updated_at: now
    })

    # brewer1: one past approved day off, Friday two and a half weeks back, so the
    # Archive has seeded data (D44 DEV fix cycle 1, G4). Clear of the days the
    # time off specs enter for brewer1.
    Repo.insert!(%Request{
      user_id: u["brewer1"].id,
      type: "pto",
      all_day: true,
      starts_at: local_at(monday, -17, ~T[00:00:00]),
      ends_at: local_at(monday, -17, ~T[23:59:00]),
      status: "approved",
      reviewed_by_id: u["breweryMgr"].id,
      reviewed_at: now,
      note: "#{@seed_tag} Day off",
      inserted_at: now,
      updated_at: now
    })

    # bartender1: unavailable Sundays, prefers Monday afternoons (Denver wall clock)
    Repo.insert!(%Slot{
      user_id: u["bartender1"].id,
      weekday: 0,
      kind: "unavailable",
      all_day: true,
      note: "#{@seed_tag} Family day",
      inserted_at: now,
      updated_at: now
    })

    Repo.insert!(%Slot{
      user_id: u["bartender1"].id,
      weekday: 1,
      kind: "preferred",
      all_day: false,
      start_time: ~T[12:00:00],
      end_time: ~T[18:00:00],
      note: "#{@seed_tag} Afternoons",
      inserted_at: now,
      updated_at: now
    })

    for {channel, who, body} <- [
          {"all", "owner", "Welcome to the DEV server — everything here is fictional."},
          {"all", "breweryMgr", "Brew day schedule for this week is published."},
          {"dept:bar", "barMgr", "Reminder: close checklist is on the back bar."},
          {"dept:bar", "bartender1", "Can someone cover Saturday mid?"}
        ] do
      Repo.insert!(%Message{
        channel_key: channel,
        user_id: u[who].id,
        body: "#{@seed_tag} #{body}",
        inserted_at: now,
        updated_at: now
      })
    end

    # D37 Buy-a-Beer Board: one entry with 1 beer left, a For-name pair (an
    # import duplicate group), and a few ordinary lines. The [SEED] tag is on
    # Bought by. No change-log rows: events are history and never cleaned up.
    # {for, bought by, beers, days since moved off, imported?}
    board = [
      {"Morgan Hill", "Lee", 1, 20, false},
      {"Riley Stone", "Chris", 3, 12, false},
      {"Riley Stone", "Dana", 2, 5, false},
      {"Avery Lake", "Kim", 5, 9, true},
      {"Jesse Park", "Bo", 4, 2, false}
    ]

    for {recipient, purchaser, beers, days_ago, imported?} <- board do
      moved_off = DateTime.add(now, -days_ago * 86_400)

      Repo.insert!(%Entry{
        recipient_name: recipient,
        purchaser_name: "#{@seed_tag} #{purchaser}",
        beers_remaining: beers,
        moved_off_board_at: moved_off,
        imported_at: if(imported?, do: DateTime.add(moved_off, 3_600)),
        created_by_id: u["barMgr"].id
      })
    end

    # D67 Stop 0: the boards, production, inventory and recipes follow in
    # stages of their own (`stages/0`).
    :ok
  end

  # One notification per persona so the bell has something in it (no push/email).
  # D71: not the worker copies, which start with no scenario rows.
  defp seed_welcome_notifications(u, now) do
    for {key, user} <- u, not worker_copy?(key) do
      Repo.insert!(%Notification{
        user_id: user.id,
        event: "seed.welcome",
        title: "Welcome to Rockcut DEV",
        body: "You're signed in as a fictional test persona.",
        data: %{},
        inserted_at: now,
        updated_at: now
      })
    end

    :ok
  end

  defp delete_tagged(tag) do
    pattern = "#{tag}%"
    Repo.delete_all(from(s in Shift, where: like(s.notes, ^pattern)))
    Repo.delete_all(from(r in Request, where: like(r.note, ^pattern)))
    Repo.delete_all(from(s in Slot, where: like(s.note, ^pattern)))
    Repo.delete_all(from(m in Message, where: like(m.body, ^pattern)))

    # D37: board entries tagged on For or Bought by. Their change-log rows stay
    # (history, harmless).
    Repo.delete_all(
      from(e in Entry,
        where: like(e.recipient_name, ^pattern) or like(e.purchaser_name, ^pattern)
      )
    )

    # D38: board tasks tagged on the title and Daily items on the name (their
    # checks cascade), then the lists close up. Change-log rows stay, as D37.
    # The [SEED] event is tagged on its notes.
    Repo.delete_all(from(e in ScheduleEvent, where: like(e.notes, ^pattern)))
    # D39: recurring task series tagged on the title, with every occurrence
    # (including ones since retitled).
    series_ids = Repo.all(from(s in TaskSeries, where: like(s.title, ^pattern), select: s.id))

    Repo.delete_all(from(t in Task, where: like(t.title, ^pattern) or t.series_id in ^series_ids))

    Repo.delete_all(from(s in TaskSeries, where: s.id in ^series_ids))
    Repo.delete_all(from(i in DailyItem, where: like(i.name, ^pattern)))
    for dept <- Repo.all(Department), do: Tasks.compact_lists(dept)

    # D53 Part 2 (lead decisions 1.6): Idea Board lists (with their cards),
    # cards and labels tagged on their name or title, on every board; then
    # the lists and cards close up. Tasks sent from them went above.
    # A tagged card's sent-task rows go with it (the tasks went above).
    Repo.delete_all(from(t in CardTask, where: like(t.card_title, ^pattern)))
    Repo.delete_all(from(c in Card, where: like(c.title, ^pattern)))
    Repo.delete_all(from(l in IdeaList, where: like(l.name, ^pattern)))
    Repo.delete_all(from(l in Label, where: like(l.name, ^pattern)))
    compact_idea_boards()

    # D64 Stop 3: tagged brinks go with their records (entries, counts and
    # strains cascade) and their Count / Clean tasks, before the products
    # their records name. A brink with history can't be deleted through the
    # API (only retired), so the specs' brinks end up here.
    brink_ids = from(b in RockcutApi.Yeast.Brink, where: like(b.name, ^pattern), select: b.id)
    Repo.delete_all(from(t in Task, where: t.yeast_brink_id in subquery(brink_ids)))
    # D64 Stop 4: tagged records (notes) in any brink, and tagged brink tasks.
    Repo.delete_all(from(h in RockcutApi.Yeast.Harvest, where: like(h.notes, ^pattern)))

    Repo.delete_all(
      from(t in Task, where: not is_nil(t.yeast_brink_id) and like(t.notes, ^pattern))
    )

    # D66 Stop 4: a turn's pitch from a tagged brink goes too (the brink
    # restricts its delete); a record it replaced loses the link.
    Repo.delete_all(
      from(p in RockcutApi.Production.BrewTurnPitch,
        where: p.yeast_brink_id in subquery(brink_ids)
      )
    )

    Repo.delete_all(from(h in RockcutApi.Yeast.Harvest, where: h.brink_id in subquery(brink_ids)))

    # D72 Stop 5: a batch that planned a tagged brink keeps its row; the
    # planned source is cleared (as the column's ON DELETE SET NULL would).
    Repo.update_all(from(b in Batch, where: b.planned_yeast_brink_id in subquery(brink_ids)),
      set: [planned_yeast_brink_id: nil]
    )

    Repo.delete_all(from(b in RockcutApi.Yeast.Brink, where: like(b.name, ^pattern)))

    # D60: tagged grains, products (on the product name, or under a tagged
    # grain or manufacturer) and their offers (prices cascade); every lot
    # of those, or tagged on the lot number (feature values and movements
    # cascade: the API refuses to delete a lot with movements, this doesn't);
    # recipe lines and salts that name one of those go, and a line that
    # prefers such a lot loses the preference (D68); then tagged companies
    # nothing else points at (their roles cascade).
    grain_ids = from(i in Ingredient, where: like(i.name, ^pattern), select: i.id)
    party_ids = from(p in Party, where: like(p.name, ^pattern), select: p.id)

    product_ids =
      Repo.all(
        from(p in Product,
          where:
            like(p.name, ^pattern) or p.ingredient_id in subquery(grain_ids) or
              p.manufacturer_party_id in subquery(party_ids),
          select: p.id
        )
      )

    lot_ids =
      from(l in IngredientLot,
        where:
          like(l.lot_number, ^pattern) or l.product_id in ^product_ids or
            l.ingredient_id in subquery(grain_ids),
        select: l.id
      )

    Repo.delete_all(
      from(l in Line,
        where: l.product_id in ^product_ids or l.ingredient_id in subquery(grain_ids)
      )
    )

    Repo.delete_all(from(s in Salt, where: s.ingredient_id in subquery(grain_ids)))

    # D66: and a batch's own copy lines, salts and turn values that name them
    # (lot preferences are cleared by the database).
    alias RockcutApi.Production.{BatchRecipeLine, BatchRecipeSalt, BatchTurnOverride}

    # D66 local QA gap 20: a check on such a line or salt (any batch) goes
    # first, with its movements; checks restrict the lines and salts.
    temp_lines =
      from(l in BatchRecipeLine,
        where: l.product_id in ^product_ids or l.ingredient_id in subquery(grain_ids),
        select: l.id
      )

    temp_salts =
      from(s in BatchRecipeSalt, where: s.ingredient_id in subquery(grain_ids), select: s.id)

    delete_checks(
      from(c in RockcutApi.Production.BrewTurnCheck,
        where:
          c.batch_recipe_line_id in subquery(temp_lines) or
            c.batch_recipe_salt_id in subquery(temp_salts),
        select: c.id
      )
    )

    # D69 Stop 8: fermentation checks and + Add addition lines of those
    # (any batch) go too: both restrict the product and the ingredient.
    delete_ferm_checks(
      from(c in RockcutApi.Fermentation.Check,
        where: c.product_id in ^product_ids or c.ingredient_id in subquery(grain_ids),
        select: c.id
      )
    )

    Repo.delete_all(
      from(l in RockcutApi.Fermentation.AddedLine,
        where: l.product_id in ^product_ids or l.ingredient_id in subquery(grain_ids)
      )
    )

    Repo.delete_all(
      from(l in RockcutApi.Fermentation.RemovedLine,
        where: l.product_id in ^product_ids or l.ingredient_id in subquery(grain_ids)
      )
    )

    Repo.delete_all(
      from(o in BatchTurnOverride,
        where: o.product_id in ^product_ids or o.ingredient_id in subquery(grain_ids)
      )
    )

    Repo.delete_all(
      from(l in BatchRecipeLine,
        where: l.product_id in ^product_ids or l.ingredient_id in subquery(grain_ids)
      )
    )

    Repo.delete_all(from(s in BatchRecipeSalt, where: s.ingredient_id in subquery(grain_ids)))

    Repo.update_all(from(l in Line, where: l.preferred_lot_id in subquery(lot_ids)),
      set: [preferred_lot_id: nil]
    )

    # D66 Stop 4: turn pitches of those products or lots, and yeast added by
    # hand from such a lot loses the lot (the record stays).
    Repo.delete_all(
      from(p in RockcutApi.Production.BrewTurnPitch,
        where: p.product_id in ^product_ids or p.lot_id in subquery(lot_ids)
      )
    )

    Repo.update_all(
      from(h in RockcutApi.Yeast.Harvest, where: h.source_lot_id in subquery(lot_ids)),
      set: [source_lot_id: nil]
    )

    # D72 Stop 5: and one that planned a tagged lot, the same way.
    Repo.update_all(from(b in Batch, where: b.planned_yeast_lot_id in subquery(lot_ids)),
      set: [planned_yeast_lot_id: nil]
    )

    Repo.delete_all(from(l in IngredientLot, where: l.id in subquery(lot_ids)))

    # D61: orders and contracts of a tagged supplier or with a line of a
    # tagged product or offer go too (their lines cascade); a receipt they
    # put on another lot goes with them (it's test stock).
    offer_ids =
      Repo.all(
        from(o in SupplierOffer,
          where:
            o.product_id in ^product_ids or like(o.order_name, ^pattern) or
              o.supplier_party_id in subquery(party_ids),
          select: o.id
        )
      )

    order_ids =
      from(o in PurchaseOrder,
        where:
          o.supplier_party_id in subquery(party_ids) or
            o.id in subquery(
              from(l in PurchaseOrderLine, where: l.offer_id in ^offer_ids, select: l.order_id)
            ),
        select: o.id
      )

    Repo.delete_all(
      from(m in Movement,
        where:
          m.purchase_order_line_id in subquery(
            from(l in PurchaseOrderLine, where: l.order_id in subquery(order_ids), select: l.id)
          )
      )
    )

    Repo.delete_all(from(o in PurchaseOrder, where: o.id in subquery(order_ids)))

    Repo.delete_all(
      from(c in Contract,
        where:
          c.supplier_party_id in subquery(party_ids) or
            c.id in subquery(
              from(l in ContractLine,
                where: l.product_id in ^product_ids or l.offer_id in ^offer_ids,
                select: l.contract_id
              )
            )
      )
    )

    Repo.delete_all(from(o in SupplierOffer, where: o.id in ^offer_ids))

    release_yeast_strains(product_ids)
    Repo.delete_all(from(p in Product, where: p.id in ^product_ids))
    Repo.delete_all(from(i in Ingredient, where: i.id in subquery(grain_ids)))

    # D64 lead decisions 3: tagged strain types nothing else uses any more.
    Repo.delete_all(
      from(t in RockcutApi.Yeast.StrainType,
        where:
          like(t.name, ^pattern) and
            t.id not in subquery(
              from(i in Ingredient,
                where: not is_nil(i.yeast_strain_type_id),
                select: i.yeast_strain_type_id
              )
            )
      )
    )

    # D65: tagged subcategories (Other Consumables takes new ones) that hold
    # no ingredients any more, children before parents.
    tagged_categories =
      from(c in IngredientCategory,
        where:
          like(c.name, ^pattern) and
            c.id not in subquery(from(i in Ingredient, select: i.category_id)),
        order_by: [desc: c.parent_id]
      )

    for category <- Repo.all(tagged_categories),
        not Repo.exists?(from(c in IngredientCategory, where: c.parent_id == ^category.id)) do
      Repo.delete!(category)
    end

    Repo.delete_all(
      from(p in Party,
        # D65: a product may have no manufacturer; a NULL in NOT IN would keep every party.
        where:
          like(p.name, ^pattern) and
            p.id not in subquery(
              from(m in Movement,
                where: not is_nil(m.partner_party_id),
                select: m.partner_party_id
              )
            ) and
            p.id not in subquery(
              from(l in IngredientLot,
                where: not is_nil(l.supplier_party_id),
                select: l.supplier_party_id
              )
            ) and
            p.id not in subquery(
              from(r in Product,
                where: not is_nil(r.manufacturer_party_id),
                select: r.manufacturer_party_id
              )
            ) and
            p.id not in subquery(from(o in SupplierOffer, select: o.supplier_party_id))
      )
    )

    # D67 Stop 3: tagged stock locations no movement names (their Ready to
    # use rows cascade). Tagged lots went above (their movements cascade), so
    # a location holding only those goes too (QA recheck 1); one still
    # holding other stock stays as it is.
    used = from(m in Movement, where: not is_nil(m.location_id), select: m.location_id)

    Repo.delete_all(
      from(l in RockcutApi.Ingredients.StockLocation,
        where: like(l.name, ^pattern) and l.id not in subquery(used)
      )
    )
  end

  # Every board's lists, and every list's cards, numbered 1, 2, 3, … again.
  defp compact_idea_boards do
    for board <- IdeaBoards.all_boards() do
      key = IdeaBoards.board_key(board)
      lists = Lists.active_ids(key)
      IdeaBoards.Log.renumber!(IdeaList, lists)
      for id <- lists, do: IdeaBoards.Log.renumber!(Card, Cards.active_ids(id))
    end
  end

  ## Production setup (D46)

  # {name, kind, capacity bbl, location}, in display order.
  @tanks [
    {"FV1", "unitank", 30, "brewhouse"},
    {"FV2", "unitank", 20, "brewhouse"},
    {"FV3", "unitank", 20, "brewhouse"},
    {"FV4", "unitank", 30, "brewhouse"},
    {"FV5", "unitank", 20, "brewhouse"},
    {"FV6", "unitank", 20, "brewhouse"},
    {"FV7", "unitank", 30, "brewhouse"},
    # D48: the split and added-filter batches and the marks use these.
    {"FV8", "unitank", 20, "brewhouse"},
    {"FV9", "unitank", 20, "brewhouse"},
    # D69 Stop 8: the fermenting batches (`SyntheticD69`).
    {"FV10", "unitank", 30, "brewhouse"},
    {"FV11", "unitank", 20, "brewhouse"},
    {"FV12", "unitank", 30, "brewhouse"},
    # D73 Stop 6: turn times, listed ABV, and the split (`SyntheticD73`).
    {"FV13", "unitank", 20, "brewhouse"},
    {"FV14", "unitank", 20, "brewhouse"},
    {"FV15", "unitank", 20, "brewhouse"},
    {"FV16", "unitank", 20, "brewhouse"},
    {"FV17", "unitank", 20, "brewhouse"},
    {"Serving 1", "serving", 30, "walk_in"},
    {"Serving 2", "serving", 30, "walk_in"},
    {"Serving 3", "serving", 30, "walk_in"},
    {"Serving 4", "serving", 30, "walk_in"}
  ]

  # D52: the Gantt's names-only column shows these; the FV tanks are short already.
  @tank_abbreviations %{
    "Serving 1" => "SV1",
    "Serving 2" => "SV2",
    "Serving 3" => "SV3",
    "Serving 4" => "SV4"
  }

  # {tank, first day, last day (offsets from today), reason}
  @outages [
    {"Serving 2", 7, 13, "Replace door gasket"},
    {"Serving 2", -30, -28, "Pressure relief valve"}
  ]

  @diacetyl_notes "Forced test: hold a sample at 140°F for 20 minutes, cool it, then smell for butter. Crash only if clean."

  # The mockup's templates. Each entry: {key, type name | {:marker, phase},
  # day, opts}; opts: vessel, temperature, phase, notes, after
  # ([{key, answer}]). `{:ramp, key, first day, start, target, change, after}`
  # adds a Set temp ramp whose steps are `key1`, `key2`, … and `key` (the
  # last). Brew day comes with the template; `{:brew, temperature}` sets its
  # starting temperature.
  defp seed_templates do
    ale = fn pdh, amylo, fdh, ramp, cond ->
      [
        {:brew, 68},
        {:lag, {:marker, "Lag"}, 1, after: [brew: "move_all"]},
        {:ferm, {:marker, "Fermentation"}, 2, after: [lag: "move_all"]},
        {:pdh, "PDH", pdh, after: [brew: "move_all"]}
      ] ++
        if(amylo, do: [{:amylo, "Amylo", amylo, after: [brew: "move_all"]}], else: []) ++
        [
          {:fdh, "FDH", fdh, after: [brew: "move_all"]},
          # D69 Stop 8: the last check before Crash.
          {:fg, "FG check", ramp - 1, after: [fdh: "move_all"]},
          {:ramp, :crash, ramp, 58, 32, 10, [fdh: "move_all"]},
          {:cond, {:marker, "Conditioning"}, cond, after: [crash: "move_all"]},
          {:carb, "Carb", cond + 1, after: [cond: "move_all"]},
          {:pack, "Package", cond + 3, after: [carb: "move_only"]},
          {:cip, "CIP & Sanitize", cond + 3, after: [pack: "move_all"]}
        ]
    end

    lager = [
      {:brew, 50},
      {:lag, {:marker, "Lag"}, 1, after: [brew: "move_all"]},
      {:ferm, {:marker, "Fermentation"}, 2, after: [lag: "move_all"]},
      {:dr, "Set temp", 12, temperature: 65, phase: "Diacetyl rest", after: [brew: "move_all"]},
      {:dt, "Diacetyl test", 15, notes: @diacetyl_notes, after: [dr: "move_all"]},
      # D69 Stop 8: the last check before Crash.
      {:fg, "FG check", 15, after: [dr: "move_all"]},
      {:c1, "Set temp", 16, temperature: 40, phase: "Crash", after: [dt: "move_all"]},
      {:lagm, {:marker, "Lagering"}, 17, after: [c1: "move_all"]},
      {:c2, "Set temp", 31, temperature: 30, phase: "Crash", after: [lagm: "move_all"]},
      {:cond, {:marker, "Conditioning"}, 33, after: [c2: "move_all"]},
      {:xfer, "Transfer", 35, vessel: 1, after: [cond: "move_all"]},
      {:carb, "Carb", 36, vessel: 1, after: [xfer: "move_all"]},
      {:cond2, {:marker, "Conditioning"}, 38, vessel: 1, after: [carb: "move_all"]},
      {:pack, "Package", 40, vessel: 1, after: [cond2: "move_only"]},
      {:cip, "CIP & Sanitize", 40, vessel: 1, after: [pack: "move_all"]}
    ]

    [
      {"#{@seed_tag} Standard ale", ale.(7, nil, 13, 18, 22)},
      {"#{@seed_tag} Hazy with AMG", ale.(5, 9, 11, 16, 20)},
      {"#{@seed_tag} Lager with transfer", lager}
    ]
  end

  defp seed_production(u, today) do
    seed_tanks(today)

    Repo.delete_all(from(t in Template, where: like(t.name, ^"#{@seed_tag}%")))
    ids = for {name, entries} <- seed_templates(), do: build_template(name, entries).id

    # The [SEED] templates first, then whatever else is active.
    others =
      Production.list_templates()
      |> Enum.filter(&(is_nil(&1.retired_at) and &1.id not in ids))
      |> Enum.map(& &1.id)

    {:ok, _} = Production.reorder_templates(ids ++ others)
    seed_batches(u, today)
    :ok
  end

  ## Grain inventory (D60)

  # {lot number, received (days ago), sacks}
  @seed_lots [{"Rahr 2-Row A", 30, 3}, {"Rahr 2-Row B", 7, 10}]

  defp seed_inventory(u, today) do
    seed_party!("#{@seed_tag} Mountain Brewing", "partner_brewery")
    bsg = Repo.get_by(Party, name: "BSG")

    product =
      Repo.one(
        from(p in Product,
          join: i in assoc(p, :ingredient),
          join: m in assoc(p, :manufacturer),
          where: i.name == "2-Row" and m.name == "Rahr" and is_nil(p.name),
          preload: :feature_values
        )
      )

    if product && bsg do
      for {number, days_ago, sacks} <- @seed_lots do
        received = Date.add(today, -days_ago)
        size = Decimal.new(55)

        lot =
          UseOrder.insert_lot!(%IngredientLot{
            ingredient_id: product.ingredient_id,
            product_id: product.id,
            supplier_party_id: bsg.id,
            pack_name: "sack",
            pack_size: size,
            lot_number: "#{@seed_tag} #{number}",
            received_date: received,
            status: "available"
          })

        for v <- product.feature_values do
          Repo.insert!(%LotFeatureValue{
            lot_id: lot.id,
            feature_type_id: v.feature_type_id,
            value: v.value
          })
        end

        Repo.insert!(%Movement{
          lot_id: lot.id,
          location_id: RockcutApi.Ingredients.Locations.default_id_for_lot(lot.id),
          kind: "opening",
          quantity: Decimal.mult(size, sacks),
          occurred_on: received,
          note: "#{@seed_tag} Opening amount",
          entered_by_id: u["brewer1"].id
        })

        # D67 Stop 3: a grain lot in both locations, for specs and QA.
        if number == "Rahr 2-Row B",
          do: seed_split!(lot, Decimal.mult(size, 3), received, u)
      end
    else
      Logger.info("Synthetic setup: no Rahr 2-Row or BSG (grain reference data); no [SEED] lots.")
    end
  end

  # D65 §7: {ingredient, category key or Other Consumables child, form, unit,
  # pack, pack size, price, on hand (in the unit)}. Manufacturer None.
  @d65_seed [
    {"Peach", "fruits", "Purée", "gal", "pail", "5", "45.00", "12.5"},
    {"Rice Syrup Solids", "sugars", "Dry", "lb", "bag", "50", "62.50", "75"},
    {"Fining Tablets", "Process Aids", "Tablet", "each", "tub", "872", "92.00", "600"}
  ]

  defp seed_d65_inventory(u, today) do
    bsg = Repo.get_by(Party, name: "BSG")
    consumables = Repo.one(from(c in IngredientCategory, where: c.key == "consumables"))

    if bsg && consumables do
      for {name, where, form, unit, pack, size, price, on_hand} <- @d65_seed do
        category_id =
          case where do
            "Process Aids" ->
              Repo.one(
                from(c in IngredientCategory,
                  where:
                    c.parent_id == ^consumables.id and
                      fragment("lower(?)", c.name) == "process aids",
                  select: c.id
                )
              )

            key ->
              Repo.one(from(c in IngredientCategory, where: c.key == ^key, select: c.id))
          end

        if category_id do
          ingredient =
            Repo.insert!(%Ingredient{name: "#{@seed_tag} #{name}", category_id: category_id})

          product =
            Repo.insert!(%Product{
              ingredient_id: ingredient.id,
              form: form,
              unit: unit,
              min_on_hand_packs: 2
            })

          offer =
            Repo.insert!(%SupplierOffer{
              product_id: product.id,
              supplier_party_id: bsg.id,
              pack_name: pack,
              pack_size: Decimal.new(size),
              form: nil
            })

          Repo.insert!(%OfferPrice{
            offer_id: offer.id,
            price_per_pack: Decimal.new(price),
            effective_on: Date.add(today, -30)
          })

          received = Date.add(today, -10)

          lot =
            UseOrder.insert_lot!(%IngredientLot{
              ingredient_id: ingredient.id,
              product_id: product.id,
              supplier_party_id: bsg.id,
              pack_name: pack,
              pack_size: Decimal.new(size),
              lot_number: "#{@seed_tag} #{name}",
              received_date: received,
              status: "available"
            })

          Repo.insert!(%Movement{
            lot_id: lot.id,
            location_id: RockcutApi.Ingredients.Locations.default_id_for_lot(lot.id),
            kind: "opening",
            quantity: Decimal.new(on_hand),
            occurred_on: received,
            note: "#{@seed_tag} Opening amount",
            entered_by_id: u["brewer1"].id
          })
        end
      end
    else
      Logger.info("Synthetic setup: no BSG or Other Consumables; no D65 [SEED] products.")
    end
  end

  # D63 §9: {maker, lot number, received (days ago), alpha, opening lb,
  # used lb, status}, in use order (each insert goes to the end).
  @d63_hop [
    {"Yakima Chief Hops", "Summit Cone A", 300, "11.2", "11", "11", "depleted"},
    {"BSG", "Summit Cone B", 200, "10.8", "22", nil, "expired"},
    {"Yakima Chief Hops", "Summit Cone C", 100, "11.5", "33", nil, "available"}
  ]

  defp seed_d63_hop(u, today) do
    hops = Repo.one(from(c in IngredientCategory, where: c.key == "hops", select: c.id))

    parties =
      Map.new(
        Repo.all(from(p in Party, where: p.name in ["Yakima Chief Hops", "BSG"])),
        &{&1.name, &1}
      )

    alpha = Repo.get_by(RockcutApi.Ingredients.FeatureType, key: "alpha_acid_pct")

    if hops && map_size(parties) == 2 && alpha do
      hop = Repo.insert!(%Ingredient{name: "#{@seed_tag} Summit Cone", category_id: hops})

      products =
        Map.new(parties, fn {name, party} ->
          product = %Product{
            ingredient_id: hop.id,
            manufacturer_party_id: party.id,
            form: "T90 Pellet",
            unit: "lb"
          }

          {name, Repo.insert!(product)}
        end)

      {pack_name, pack_size} = RockcutApi.Ingredients.Catalog.fixed_pack("hops")

      for {maker, number, days_ago, aa, opening, used, status} <- @d63_hop do
        received = Date.add(today, -days_ago)

        lot =
          UseOrder.insert_lot!(%IngredientLot{
            ingredient_id: hop.id,
            product_id: products[maker].id,
            supplier_party_id: parties[maker].id,
            pack_name: pack_name,
            pack_size: pack_size,
            lot_number: "#{@seed_tag} #{number}",
            crop_year: received.year,
            received_date: received,
            status: status
          })

        Repo.insert!(%LotFeatureValue{
          lot_id: lot.id,
          feature_type_id: alpha.id,
          value: Decimal.new(aa)
        })

        movements =
          [{"opening", Decimal.new(opening), "Opening amount"}] ++
            if(used, do: [{"used", Decimal.negate(Decimal.new(used)), "Used"}], else: [])

        for {kind, quantity, note} <- movements do
          Repo.insert!(%Movement{
            lot_id: lot.id,
            location_id: RockcutApi.Ingredients.Locations.default_id_for_lot(lot.id),
            kind: kind,
            quantity: quantity,
            occurred_on: received,
            note: "#{@seed_tag} #{note}",
            entered_by_id: u["brewer1"].id
          })
        end

        # D67 Stop 3: a hop lot in both locations, for specs and QA.
        if number == "Summit Cone C", do: seed_split!(lot, Decimal.new(11), received, u)
      end
    else
      Logger.info("Synthetic setup: no Hops, Yakima Chief Hops or BSG; no [SEED] hop.")
    end

    :ok
  end

  # D67 §8.1: `quantity` of a seeded lot moved from its default location to
  # the other one (a `moved` pair, as Move writes), on its received date.
  defp seed_split!(lot, quantity, on, u) do
    alias RockcutApi.Ingredients.Locations
    from = Locations.default_id_for_lot(lot.id)
    to = Enum.find(Locations.active(), &(&1.id != from))

    if to do
      for {location, q} <- [{from, Decimal.negate(quantity)}, {to.id, quantity}] do
        Repo.insert!(%Movement{
          lot_id: lot.id,
          location_id: location,
          kind: "moved",
          quantity: q,
          occurred_on: on,
          note: "#{@seed_tag} Moved for the split-lot scenario",
          entered_by_id: u["brewer1"].id
        })
      end
    end
  end

  ## Yeast (D64 Stop 4)

  # D64 lead decisions 1, item 5: a tagged yeast product in an untagged
  # brink's record (DEV QA harvests `[SEED] Dry Ale` into YB1–YB4) would hold
  # the product's delete (`yeast_harvest_products` restricts it). Its strain
  # rows go; a record left with no strain is voided, its entries kept (the
  # brink reads empty). One log line per brink touched.
  defp release_yeast_strains([]), do: :ok

  defp release_yeast_strains(product_ids) do
    alias RockcutApi.Yeast.{Harvest, HarvestProduct}

    harvest_ids =
      Repo.all(
        from(l in HarvestProduct,
          where: l.product_id in ^product_ids,
          distinct: true,
          select: l.harvest_id
        )
      )

    Repo.delete_all(from(l in HarvestProduct, where: l.product_id in ^product_ids))

    records =
      Repo.all(from(h in Harvest, where: h.id in ^harvest_ids, preload: :brink))

    for {brink, rs} <- Enum.group_by(records, & &1.brink) do
      emptied =
        for h <- rs,
            not Repo.exists?(from(l in HarvestProduct, where: l.harvest_id == ^h.id)) do
          h |> Ecto.Changeset.change(status: "voided") |> Repo.update!()
        end

      Logger.warning(
        "Synthetic setup: #{brink.name} held tagged yeast; its strains were removed from " <>
          "#{length(rs)} record(s), #{length(emptied)} voided (entries kept)."
      )
    end

    :ok
  end

  # Movements and brink entries naming one of `batches` (a query of ids) drop
  # the batch; the stock they record stays as it is.
  defp release_yeast_links(batches) do
    Repo.update_all(from(m in Movement, where: m.batch_id in subquery(batches)),
      set: [batch_id: nil]
    )

    Repo.update_all(
      from(e in RockcutApi.Yeast.Entry, where: e.batch_id in subquery(batches)),
      set: [batch_id: nil]
    )

    # D66 Stop 4: yeast added by hand "from a batch" keeps its record and
    # loses the batch (the turns' pitches cascade with the turns).
    Repo.update_all(
      from(h in RockcutApi.Yeast.Harvest, where: h.source_batch_id in subquery(batches)),
      set: [source_batch_id: nil]
    )

    # D66: a brewed turn's check-offs (their movements keep the stock and lose
    # the check), so the copy lines they name can go with the batch.
    Repo.delete_all(
      from(c in RockcutApi.Production.BrewTurnCheck,
        where:
          c.brew_turn_id in subquery(
            from(t in RockcutApi.Brewing.BrewTurn,
              where: t.batch_id in subquery(batches),
              select: t.id
            )
          )
      )
    )
  end

  # {ingredient, lab, supplier, code, form, pack, price, lot quantity}
  @d64_seed [
    {"Dry Ale", "Fermentis", "BSG", "SD-1", "Dry", "brick", "76.99", "6"},
    {"Liquid Ale", "White Labs", "White Labs", "SL-1", "Liquid", "pitchable", "165.00", "2"}
  ]

  defp seed_d64_yeast(u, today) do
    yeast = Repo.one(from(c in IngredientCategory, where: c.key == "yeast", select: c.id))

    parties =
      Map.new(
        Repo.all(from(p in Party, where: p.name in ["Fermentis", "White Labs", "BSG"])),
        &{&1.name, &1}
      )

    brinks =
      Map.new(
        Repo.all(from(b in RockcutApi.Yeast.Brink, where: b.name in ["YB2", "YB3"])),
        &{&1.name, &1}
      )

    pitch_bbl = Repo.get_by(RockcutApi.Ingredients.FeatureType, key: "pitch_bbl")

    if yeast && map_size(parties) == 3 && map_size(brinks) == 2 && pitch_bbl do
      products =
        for {name, lab, supplier, code, form, pack, price, quantity} <- @d64_seed, into: %{} do
          ingredient =
            Repo.insert!(%Ingredient{name: "#{@seed_tag} #{name}", category_id: yeast})

          product =
            Repo.insert!(%Product{
              ingredient_id: ingredient.id,
              manufacturer_party_id: parties[lab].id,
              name: code,
              form: form,
              unit: "each",
              min_on_hand_packs: 2
            })

          if form == "Liquid" do
            Repo.insert!(%RockcutApi.Ingredients.ProductFeatureValue{
              product_id: product.id,
              feature_type_id: pitch_bbl.id,
              value: Decimal.new(7)
            })
          end

          offer =
            Repo.insert!(%SupplierOffer{
              product_id: product.id,
              supplier_party_id: parties[supplier].id,
              pack_name: pack,
              pack_size: Decimal.new(1),
              pack_note: if(form == "Dry", do: "500 g")
            })

          Repo.insert!(%OfferPrice{
            offer_id: offer.id,
            price_per_pack: Decimal.new(price),
            effective_on: Date.add(today, -30)
          })

          received = Date.add(today, -10)

          lot =
            UseOrder.insert_lot!(%IngredientLot{
              ingredient_id: ingredient.id,
              product_id: product.id,
              supplier_party_id: parties[supplier].id,
              pack_name: pack,
              pack_size: Decimal.new(1),
              lot_number: "#{@seed_tag} #{code}",
              received_date: received,
              status: "available"
            })

          if form == "Liquid" do
            Repo.insert!(%LotFeatureValue{
              lot_id: lot.id,
              feature_type_id: pitch_bbl.id,
              value: Decimal.new(7)
            })
          end

          Repo.insert!(%Movement{
            lot_id: lot.id,
            location_id: RockcutApi.Ingredients.Locations.default_id_for_lot(lot.id),
            kind: "opening",
            quantity: Decimal.new(quantity),
            occurred_on: received,
            note: "#{@seed_tag} Opening amount",
            entered_by_id: u["brewer1"].id
          })

          {form, product}
        end

      seed_d64_harvests(u, today, products["Dry"], brinks)
    else
      Logger.info("Synthetic setup: no D64 reference data or YB2/YB3; no D64 [SEED] yeast.")
    end
  end

  # Galactic #40: a Yeast harvest due today. Enos #41: one done 3 days ago,
  # 42 lb of [SEED] Dry Ale gen 2 into YB2, counted that day. YB3: dirty,
  # with its Clean task. Records and tasks tagged on notes.
  defp seed_d64_harvests(u, today, dry, brinks) do
    type = Repo.get_by!(StepType, behavior: "yeast_harvest")

    batch = fn number ->
      Repo.one(
        from(b in Batch, where: like(b.notes, ^"#{@seed_tag}%") and b.batch_number == ^number)
      )
    end

    brewer = %{u["brewer1"] | on_device_id: nil}
    first_task = Repo.one(from(t in Task, select: max(t.id))) || 0

    with %Batch{} = galactic <- batch.("40"), %Batch{} = enos <- batch.("41") do
      {:ok, _} = BatchChanges.add_step(galactic, %{"step_type_id" => type.id, "due_on" => today})
      on = Date.add(today, -3)

      {:ok, %{step_ids: [step_id]}} =
        BatchChanges.add_step(enos, %{"step_type_id" => type.id, "due_on" => on})

      yb2 = brinks["YB2"]

      if RockcutApi.Yeast.Harvests.open_record(yb2.id) do
        Logger.info("Synthetic setup: YB2 holds yeast already; no [SEED] harvest into it.")
      else
        yb2 |> Ecto.Changeset.change(dirty: false, dirty_since: nil) |> Repo.update!()

        Repo.update_all(from(s in Step, where: s.id == ^step_id),
          set: [
            done_on: on,
            done_by_id: brewer.id,
            completed_at: now(),
            yeast_outcome: "harvested",
            yeast_note: "#{@seed_tag} good slurry"
          ]
        )

        {:ok, record} =
          RockcutApi.Yeast.Harvests.harvest(
            %{
              "brink_id" => yb2.id,
              "lb" => "42",
              "occurred_on" => Date.to_iso8601(on),
              "batch_id" => enos.id,
              "product_ids" => [dry.id],
              "generation" => 2,
              "note" => "good slurry",
              "production_step_id" => step_id
            },
            brewer
          )

        record |> Ecto.Changeset.change(notes: "#{@seed_tag} YB2") |> Repo.update!()

        {:ok, _} =
          RockcutApi.Yeast.Counts.create(
            %{
              "brink_id" => yb2.id,
              "counted_on" => Date.to_iso8601(on),
              "viable_millions_per_ml" => "1200",
              "viability_pct" => "92"
            },
            brewer
          )
      end

      TaskLink.sync!(
        Repo.all(from(s in Step, where: s.batch_id in ^[galactic.id, enos.id], select: s.id))
      )
    end

    yb3 = brinks["YB3"]
    dirty_on = Date.add(today, -1)
    yb3 |> Ecto.Changeset.change(dirty: true, dirty_since: dirty_on) |> Repo.update!()

    unless RockcutApi.Yeast.BoardTasks.open_task(yb3.id, "clean"),
      do: RockcutApi.Yeast.BoardTasks.open!(yb3, "clean", dirty_on, brewer)

    # The brink tasks this setup made are [SEED]'s, for the next setup to take.
    Repo.update_all(
      from(t in Task, where: t.id > ^first_task and not is_nil(t.yeast_brink_id)),
      set: [notes: "#{@seed_tag} yeast"]
    )

    Tasks.compact_lists(Repo.get_by!(Department, key: "brewery"))
  end

  ## Recipes (D68 Stop 2)

  # Rebuilt on every setup, as the other [SEED] rows: the [SEED] brands go
  # with their recipes (versions, lines, steps and salts cascade), the
  # [SEED] ingredients they name are made again, and recipes A and B
  # (`Recipes.Samples`, made up) are built through `Recipes` (the API's
  # code path) and published 1.0; A also gets a draft "Draft 1". Products
  # carry the samples' specs as standards, and each grain and hop product
  # one stocked [SEED] lot with the same specs (a hop's alpha range is
  # low = high), so Calc gives the samples' numbers and the Brew Log names
  # a lot.
  defp seed_recipes(u) do
    alias RockcutApi.Recipes.Samples

    brand_ids =
      Repo.all(from(b in Brand, where: like(b.name, ^"#{@seed_tag}%"), select: b.id))

    # D67 Stop 2: and the "[SEED] <brand>" recipes this setup puts on the
    # seeded batches' brands. D66 Stop 1: only those, by their exact name on
    # those brands; a real brand's recipe copied from a [SEED] one (named
    # "[SEED] … 1.0" by default) stays.
    seeded_names = seeded_batch_recipe_names()

    recipe_ids =
      from(r in Recipe,
        where:
          r.brand_id in ^brand_ids or
            fragment("? || char(31) || ?", r.brand_id, r.name) in ^seeded_names,
        select: r.id
      )

    version_ids = from(v in Version, where: v.recipe_id in subquery(recipe_ids), select: v.id)
    # D67: a version with a batch on it restricts its delete; the batches lose it first.
    clear_batch_recipes(version_ids)
    Repo.delete_all(from(r in Recipe, where: r.id in subquery(recipe_ids)))
    Repo.delete_all(from(b in Brand, where: b.id in ^brand_ids))

    if Samples.categories_ready?() do
      maker = seed_party!("#{@seed_tag} Sample Maltster", "manufacturer")

      built =
        for which <- [:a, :b],
            into: %{},
            do: {which, Samples.build!(which, u["breweryMgr"], tag: @seed_tag, maker: maker)}

      seed_batch_recipes(u, built)
    else
      Logger.info("Synthetic setup: a recipe category is missing; no [SEED] recipes.")
    end
  end

  # "<brand id>\x1f[SEED] <brand name>" for each brand a [SEED] batch is on:
  # the recipes `seed_batch_recipes/2` makes (D66 Stop 1).
  defp seeded_batch_recipe_names do
    Repo.all(
      from(b in Batch,
        join: br in Brand,
        on: br.id == b.brand_id,
        where: like(b.notes, ^"#{@seed_tag}%"),
        distinct: true,
        select: {br.id, br.name}
      )
    )
    |> Enum.map(fn {id, name} -> "#{id}\x1f#{@seed_tag} #{name}" end)
  end

  # D67 §4: batches on the versions `version_ids` (a query) lose their recipe.
  # D66: their own copies of those versions go (a copy restricts its
  # version's delete), and so do their turns that haven't started and have no
  # pick of their own; a turn's pick of one of those versions goes back to
  # the batch's.
  defp clear_batch_recipes(version_ids) do
    alias RockcutApi.Production.{BatchRecipeLine, BatchRecipeSalt, BatchRecipeStep}

    # D66 local QA gap 20: checks restrict the copy lines and salts they name.
    delete_checks(
      from(c in RockcutApi.Production.BrewTurnCheck,
        where:
          c.batch_recipe_line_id in subquery(
            from(l in BatchRecipeLine,
              where: l.recipe_version_id in subquery(version_ids),
              select: l.id
            )
          ) or
            c.batch_recipe_salt_id in subquery(
              from(s in BatchRecipeSalt,
                where: s.recipe_version_id in subquery(version_ids),
                select: s.id
              )
            ),
        select: c.id
      )
    )

    for schema <- [BatchRecipeLine, BatchRecipeSalt, BatchRecipeStep] do
      Repo.delete_all(from(x in schema, where: x.recipe_version_id in subquery(version_ids)))
    end

    Repo.update_all(from(t in BrewTurn, where: t.recipe_version_id in subquery(version_ids)),
      set: [recipe_version_id: nil]
    )

    batch_ids =
      from(b in Batch, where: b.recipe_version_id in subquery(version_ids), select: b.id)

    Repo.delete_all(
      from(t in BrewTurn, where: t.batch_id in subquery(batch_ids) and t.status == "not_started")
    )

    Repo.update_all(from(b in Batch, where: b.recipe_version_id in subquery(version_ids)),
      set: [recipe_version_id: nil, turns: nil, day_one_turns: nil]
    )
  end

  # D67 Stop 2: each unbrewed [SEED] batch (Altruism P1, Enos, Oktoberfest
  # X1) on a made-up "[SEED] <brand>" recipe of its own brand, copied from
  # sample A (B for a lager template) and published 1.0, with default turns.
  # Written straight to the rows: no History lines on seeded batches.
  defp seed_batch_recipes(u, built) do
    batches =
      Repo.all(
        from(b in Batch,
          where:
            like(b.notes, ^"#{@seed_tag}%") and b.status == "planned" and
              is_nil(b.split_parent_id),
          order_by: b.id,
          preload: [:brand, :template]
        )
      )

    versions =
      batches
      |> Enum.uniq_by(& &1.brand_id)
      |> Map.new(fn b ->
        which = if b.template && b.template.name =~ "Lager", do: :b, else: :a

        {:ok, recipe} =
          Recipes.create_recipe(
            %{
              "brand_id" => b.brand_id,
              "from_version_id" => built[which].published.id,
              "name" => "#{@seed_tag} #{b.brand.name}"
            },
            u["breweryMgr"]
          )

        [draft] = recipe.versions
        {:ok, v} = Recipes.publish(draft.id, "minor", u["breweryMgr"])
        {b.brand_id, v}
      end)

    for b <- batches do
      v = versions[b.brand_id]

      b
      |> Ecto.Changeset.change(
        recipe_version_id: v.id,
        turns: BatchRecipe.default_turns(b.volume_bbl, v.target_yield_bbl),
        day_one_turns: nil
      )
      |> Repo.update!()
      # D66: a row per turn.
      |> RockcutApi.Production.BrewTurns.sync!()
    end

    seed_planned_sources(batches)
  end

  # D72 Stop 5 (spec §14): planned pitch sources on the [SEED] batches with a
  # recipe, one of each kind: the first a brink with a count (YB2, D64's
  # harvest counted at 1,200 M/mL), the second the [SEED] Liquid Ale lot of
  # pitchables, the rest none. A source that isn't there (no D64 reference
  # data) is skipped with a log line.
  defp seed_planned_sources(batches) do
    yb2 = Repo.get_by(RockcutApi.Yeast.Brink, name: "YB2")

    counted? =
      yb2 &&
        Repo.exists?(
          from(c in RockcutApi.Yeast.Count,
            join: h in assoc(c, :harvest),
            where: h.brink_id == ^yb2.id
          )
        )

    lot =
      Repo.one(
        from(l in IngredientLot,
          where: l.lot_number == ^"#{@seed_tag} SL-1",
          order_by: [desc: l.id],
          limit: 1
        )
      )

    sources = [
      if(counted?, do: %{planned_yeast_brink_id: yb2.id}),
      if(lot, do: %{planned_yeast_lot_id: lot.id})
    ]

    batches
    |> Enum.zip(sources)
    |> Enum.each(fn
      {_batch, nil} ->
        Logger.info(
          "Synthetic setup: a planned pitch source is missing (YB2's count or the SL-1 lot)."
        )

      {batch, attrs} ->
        Repo.get!(Batch, batch.id) |> Batch.planned_source_changeset(attrs) |> Repo.update!()
    end)
  end

  # D72 Stop 5 (spec §14): a check-off without Added at gets its checked at,
  # as the Stop 2 migration filled them (brewed turns from before it, or
  # restored from an old snapshot). Idempotent. Public for its test.
  # D73 §4.4: not on a turn entered later, where no Added at is the answer.
  @doc false
  def heal_added_at do
    turn_ids =
      Repo.all(
        from(t in BrewTurn,
          join: c in RockcutApi.Production.BrewTurnCheck,
          on: c.brew_turn_id == t.id,
          where: is_nil(c.added_at),
          distinct: true
        )
      )
      |> Enum.reject(&RockcutApi.Production.TurnTimes.entered_later?/1)
      |> Enum.map(& &1.id)

    Repo.update_all(
      from(c in RockcutApi.Production.BrewTurnCheck,
        where: is_nil(c.added_at) and c.brew_turn_id in ^turn_ids,
        update: [set: [added_at: c.checked_at]]
      ),
      []
    )
  end

  defp seed_party!(name, role) do
    party =
      case Repo.get_by(Party, name: name) do
        nil -> Repo.insert!(%Party{name: name})
        %Party{active: true} = party -> party
        party -> party |> Ecto.Changeset.change(active: true) |> Repo.update!()
      end

    Repo.insert!(%PartyRole{party_id: party.id, role: role},
      on_conflict: :nothing,
      conflict_target: [:party_id, :role]
    )

    party
  end

  ## Production schedule (D47)

  # {key, brand, template, brew day (offset from today), tanks per vessel,
  # number | nil (planned), steps done through (offset), opts}. Every typed
  # step due on or before "done through" is checked off on its day.
  @batches [
    # P49: brewed 18 days ago, Fermentation, 68°, "Set temp - 58°" due today.
    {:crusher, "Crusher", "Standard ale", -18, ["FV4"], "42", -1,
     assign: [{"Set temp - 58°", "brewer1"}]},
    # P50: its 32° step was due yesterday.
    {:enos41, "Enos", "Standard ale", -22, ["FV5"], "41", -2, []},
    {:galactic, "Galactic", "Hazy with AMG", -12, ["FV2"], "40", -1,
     assign: [{"Set temp - 58°", "brewer2"}]},
    # Transferred from FV7 into Serving 2 two days ago.
    {:fest, "Fest", "Lager with transfer", -37, ["FV7", "Serving 2"], "38", -1, []},
    # P51: emptied (packaged) 8 days ago from Serving 1, its CIP removed: dirty, no CIP planned.
    {:crusher43, "Crusher", "Lager with transfer", -48, ["FV6", "Serving 1"], "43", -1,
     drop_cip: 1},
    # P36: Altruism P1, then a later planned batch.
    {:altruism, "Altruism", "Standard ale", 2, ["FV3"], nil, nil,
     assign: [{"Brew day", "brewer2"}]},
    {:enos, "Enos", "Lager with transfer", 9, ["FV1", nil], nil, nil, volume: 35},
    # D48: a Filter added in 3 days into Serving 4 (marked dirty: flagged).
    {:fest37, "Fest", "Standard ale", -14, ["FV9"], "37", -1, filter: {3, "Serving 4"}},
    # D48: split in 4 days, #39.1 stays in FV8, #39.2 to Serving 3 (marked clean).
    {:altruism39, "Altruism", "Standard ale", -10, ["FV8"], "39", -1,
     split: {4, [{:stays, 10}, {"Serving 3", 10}]}},
    # D49 (P130): pencilled in, Unassigned: X1, no board tasks.
    {:oktoberfest, "Oktoberfest", "Lager with transfer", 20, [nil, nil], nil, nil,
     pencilled: true}
  ]

  # D48: {tank, state, day (offset from today), note}, marked by brewer1.
  @condition_marks [
    {"Serving 3", "clean", -2, "Hosed and sanitized after the gasket job"},
    {"Serving 4", "dirty", -1, "Valve leaked; needs a CIP"},
    # D49 §3.12a: CIP'd, not sanitized (Enos fills FV1 later: the soft flag).
    {"FV1", "cleaned", -1, "CIP'd after the gasket job, not sanitized yet"}
  ]

  # D49 §3.12a: standalone CIPs {tank, variant, day (offset from today)}.
  @cips [
    {"FV7", "no_sani", 1}
  ]

  # Plan decision 2: batches not on the schedule (the D1-era rows) go, with
  # their brew turns and log entries (cascade), so DEV matches prod after
  # the clean-up. Then the [SEED] batches (tagged on notes), rebuilt around
  # today, and one signed-off flag (Enos is bigger than FV1).
  defp seed_batches(u, today) do
    # D64 Stop 4: yeast rows of anything else (a QA pitch, a harvest) that
    # name a batch about to go lose the link, so the batch can go.
    release_yeast_links(
      from(b in Batch,
        where:
          like(b.notes, ^"#{@seed_tag}%") or
            b.id not in subquery(from(v in BatchVessel, select: v.batch_id)),
        select: b.id
      )
    )

    Repo.delete_all(
      from(b in Batch, where: b.id not in subquery(from(v in BatchVessel, select: v.batch_id)))
    )

    # Parts before their parents (D48: the parent restricts).
    seeded = from(b in Batch, where: like(b.notes, ^"#{@seed_tag}%"))
    Repo.delete_all(from(b in seeded, where: not is_nil(b.split_parent_id)))
    Repo.delete_all(from(b in seeded, where: is_nil(b.split_parent_id)))

    Repo.delete_all(
      from(s in Step, where: is_nil(s.batch_id) and like(s.notes, ^"#{@seed_tag}%"))
    )

    Repo.delete_all(FlagSignoff)
    Repo.delete_all(UndoRecord)

    tanks = Map.new(Repo.all(from(t in Tank, where: is_nil(t.retired_at))), &{&1.name, &1.id})
    templates = Map.new(Repo.all(Template), &{&1.name, &1.id})

    batches =
      for {key, brand, template, brew, vessels, number, done_through, opts} <- @batches,
          into: %{} do
        batch =
          seed_batch(
            brand!(brand),
            templates["#{@seed_tag} #{template}"],
            Date.add(today, brew),
            Enum.map(vessels, &(&1 && tanks[&1])),
            opts
          )

        if done_through, do: check_off_through(batch, Date.add(today, done_through), u["brewer1"])

        if number do
          last_exit_done =
            Repo.exists?(
              from(s in Step,
                join: t in StepType,
                on: t.id == s.step_type_id,
                where:
                  s.batch_id == ^batch.id and t.behavior == "package" and not is_nil(s.done_on)
              )
            )

          batch
          |> Ecto.Changeset.change(
            batch_number: number,
            status: if(last_exit_done, do: "completed", else: "fermenting")
          )
          |> Repo.update!()
        end

        if k = opts[:drop_cip] do
          cip_types = from(t in StepType, where: t.behavior == "cip", select: t.id)

          Repo.delete_all(
            from(s in Step,
              where:
                s.batch_id == ^batch.id and s.vessel_index == ^k and
                  s.step_type_id in subquery(cip_types)
            )
          )
        end

        for {name, persona} <- Keyword.get(opts, :assign, []) do
          step = batch |> batch_steps() |> Enum.find(&(Production.Steps.name(&1) == name))
          step |> Ecto.Changeset.change(assignee_id: u[persona].id) |> Repo.update!()
        end

        with {day, tank} <- opts[:filter] do
          {:ok, _} =
            BatchChanges.add_transfer(Repo.get!(Batch, batch.id), %{
              "step_type_id" => Repo.get_by!(StepType, name: "Filter").id,
              "due_on" => Date.add(today, day),
              "tank_id" => tanks[tank]
            })
        end

        with {day, parts} <- opts[:split] do
          {:ok, _} =
            Splits.split(Repo.get!(Batch, batch.id), %{
              "due_on" => Date.add(today, day),
              "parts" =>
                Enum.map(parts, fn
                  {:stays, v} -> %{"stays" => true, "volume_bbl" => v}
                  {tank, v} -> %{"tank_id" => tanks[tank], "volume_bbl" => v}
                end)
            })
        end

        {key, batch}
      end

    seed_condition_marks(u, today, tanks)

    for {tank, method, day} <- @cips do
      {:ok, _} =
        Cips.create(
          %{
            "tank_id" => tanks[tank],
            "due_on" => Date.to_iso8601(Date.add(today, day)),
            "cip_method" => method,
            "notes" => "#{@seed_tag} Rinse and caustic only"
          },
          u["brewer1"],
          today
        )
    end

    # One signed-off flag: Enos (35 bbl) is bigger than FV1 (30 bbl).
    {:ok, sched} = Schedule.load(Date.add(today, -7), Date.add(today, 84), today)
    enos = batches[:enos]

    case Enum.find(sched.flags, &(&1.kind == "too_big" and enos.id in &1.batch_ids)) do
      nil ->
        :ok

      flag ->
        {:ok, _} =
          Signoffs.sign_off(
            %{
              "key" => flag.key,
              "signature" => flag.signature,
              "note" => "We'll top up FV1 from the second turn."
            },
            u["brewer1"]
          )
    end

    # D49 §3.12: every seeded step's task on the Brewery board, the done
    # ones too (as if they'd been on the board all along).
    TaskLink.sync!(Repo.all(from(s in Step, select: s.id)))
    # D69 Stop 1: every seeded batch's later lines find their addition steps.
    RockcutApi.Fermentation.Links.sync!(
      Repo.all(from(s in Step, where: not is_nil(s.batch_id), distinct: true, select: s.batch_id))
    )

    # The last setup's linked tasks went with their batches (a cascade, so
    # their days didn't close up): the same positions every setup.
    Tasks.compact_lists(Repo.get_by!(Department, key: "brewery"))
    :ok
  end

  # D48: the seeded tanks' marks start over each setup.
  defp seed_condition_marks(u, today, tanks) do
    seeded_tanks = for {name, _, _, _} <- @tanks, do: tanks[name]
    Repo.delete_all(from(m in ConditionMark, where: m.tank_id in ^seeded_tanks))

    for {tank, state, day, note} <- @condition_marks do
      {:ok, _} =
        ConditionMarks.create(
          Repo.get!(Tank, tanks[tank]),
          %{
            "state" => state,
            "marked_on" => Date.add(today, day),
            "note" => "#{@seed_tag} #{note}"
          },
          u["brewer1"],
          today
        )
    end
  end

  defp seed_batch(brand, template_id, brew_on, tank_ids, opts) do
    {:ok, {batch, _}} =
      Batches.plan(%{
        "brand_id" => brand.id,
        "template_id" => template_id,
        "brew_on" => brew_on,
        "volume_bbl" => Keyword.get(opts, :volume, 20),
        "tank_ids" => tank_ids,
        "pencilled" => Keyword.get(opts, :pencilled, false)
      })

    batch |> Ecto.Changeset.change(notes: "#{@seed_tag} #{brand.name}") |> Repo.update!()
  end

  # Typed steps due on or before `through` are checked off on their day.
  defp check_off_through(batch, through, by) do
    now = now()

    Repo.update_all(
      from(s in Step,
        where: s.batch_id == ^batch.id and not is_nil(s.step_type_id) and s.due_on <= ^through,
        update: [set: [done_on: s.due_on, done_by_id: ^by.id, completed_at: ^now]]
      ),
      []
    )
  end

  defp batch_steps(batch),
    do: Repo.all(from(s in Step, where: s.batch_id == ^batch.id, preload: [:step_type, :phase]))

  # A real brand by name (case-insensitive), made if it's missing.
  defp brand!(name) do
    lowered = String.downcase(name)

    Repo.one(from(b in Brand, where: fragment("lower(?)", b.name) == ^lowered, limit: 1)) ||
      Repo.insert!(%Brand{category_id: RockcutApi.Brewing.ale_id(), name: name, status: "active"})
  end

  # The seeded tanks with their canonical fields, first in display order and
  # active; their out-of-service periods rebuilt around today.
  defp seed_tanks(today) do
    now = now()

    seeded =
      for {name, kind, capacity, location} <- @tanks do
        fields = %{
          abbreviation: @tank_abbreviations[name],
          kind: kind,
          capacity_bbl: Decimal.new(capacity),
          location: location,
          notes: nil,
          retired_at: nil
        }

        lowered = String.downcase(name)

        case Repo.one(from(t in Tank, where: fragment("lower(?)", t.name) == ^lowered)) do
          nil ->
            Repo.insert!(struct(Tank, Map.merge(fields, %{name: name, position: 0})))

          tank ->
            tank |> Ecto.Changeset.change(Map.put(fields, :name, name)) |> Repo.update!()
        end
      end

    seeded_ids = Enum.map(seeded, & &1.id)

    others =
      Repo.all(
        from(t in Tank,
          where: is_nil(t.retired_at) and t.id not in ^seeded_ids,
          order_by: [t.position, t.id],
          select: t.id
        )
      )

    {:ok, _} = Production.reorder_tanks(seeded_ids ++ others)

    by_name = Map.new(seeded, &{&1.name, &1})
    Repo.delete_all(from(o in Outage, where: o.tank_id in ^seeded_ids))

    for {tank, from, to, reason} <- @outages do
      Repo.insert!(%Outage{
        tank_id: by_name[tank].id,
        starts_on: Date.add(today, from),
        ends_on: Date.add(today, to),
        reason: reason,
        inserted_at: now,
        updated_at: now
      })
    end

    :ok
  end

  defp build_template(name, entries) do
    {:ok, template} = Production.create_template(%{"name" => name})
    [brew] = template.steps
    types = Map.new(Production.list_step_types(), &{&1.name, &1})
    phases = Map.new(Production.list_phases(), &{&1.name, &1.id})

    Enum.reduce(entries, {template, %{brew: brew.id}}, fn
      {:brew, temperature}, {t, keys} ->
        {:ok, t} = Production.update_step(t, brew, %{"temperature" => temperature})
        {t, keys}

      {:ramp, key, first_day, start, target, change, [{after_key, answer}]}, {t, keys} ->
        before = MapSet.new(t.steps, & &1.id)

        {:ok, t} =
          Production.add_ramp(t, %{
            "start" => start,
            "target" => target,
            "change_per_day" => change,
            "first_day" => first_day,
            "comes_after_id" => keys[after_key],
            "comes_after_answer" => answer
          })

        new =
          t.steps |> Enum.reject(&MapSet.member?(before, &1.id)) |> Enum.sort_by(& &1.day_offset)

        {t, Map.put(keys, key, List.last(new).id)}

      {key, what, day, opts}, {t, keys} ->
        before = MapSet.new(t.steps, & &1.id)
        [{after_key, answer} | more] = Keyword.get(opts, :after, [])

        attrs =
          %{
            "day_offset" => day,
            "vessel_index" => Keyword.get(opts, :vessel, 0),
            "temperature" => opts[:temperature],
            "notes" => opts[:notes],
            "comes_after_id" => keys[after_key],
            "comes_after_answer" => answer
          }
          |> Map.merge(
            case what do
              {:marker, phase} -> %{"phase_id" => phases[phase]}
              type -> %{"step_type_id" => types[type].id}
            end
          )
          |> Map.merge(if opts[:phase], do: %{"phase_id" => phases[opts[:phase]]}, else: %{})

        {:ok, t} = Production.add_step(t, attrs)

        # A Transfer adds its CIP too: the new entry is the one of this kind.
        step =
          Enum.find(t.steps, fn s ->
            not MapSet.member?(before, s.id) and
              case what do
                {:marker, _} -> is_nil(s.step_type_id)
                type -> s.step_type_id == types[type].id
              end
          end)

        t =
          Enum.reduce(more, t, fn {k, a}, t ->
            {:ok, t} =
              Production.add_link(t, %{
                "from_step_id" => keys[k],
                "to_step_id" => step.id,
                "default_answer" => a
              })

            t
          end)

        {t, Map.put(keys, key, step.id)}
    end)
    |> elem(0)
  end

  ## Brewery task board (D38)

  # {title, day offset from today | nil (Future), assignee key(s) | nil, done}
  # where done is nil (open) or {display, completed day offset, completer key}.
  @board_tasks [
    {"Carb FV3", -3, "brewer1", nil},
    {"Dry hop FV1", -2, nil, nil},
    {"Transfer BBT2 to the keg line", -2, "brewer2", {"planned_day", -1, "brewer2"}},
    {"Clean FV4", -3, nil, {"both", -1, "brewer1"}},
    {"Cold crash FV5", -1, "brewer1", {"completed_day", 0, "brewer1"}},
    {"Filter FV2 > FV3", 0, "brewer1", nil},
    {"Package FV6", 0, nil, nil},
    {"Brew Hazy IPA into FV4", 0, "brewer2", {"planned_day", 0, "brewer2"}},
    {"Yeast pitch FV4", 1, "brewer2", nil},
    {"CIP the brite tanks", 1, nil, nil},
    {"Keg BBT1", 2, "brewer1", nil},
    # D53: a job two people share.
    {"Scrub the cold room floor", 3, ["brewer1", "brewer2"], nil},
    {"Gravity check FV1", 4, nil, nil},
    {"Package FV3", 7, "brewer1", nil},
    {"Brew Pale Ale into FV2", 9, "brewer2", nil},
    {"Order CO2", 12, nil, nil},
    {"Replace the glycol pump seal", nil, nil, nil},
    {"Recalibrate the pH meter", nil, "brewer2", nil}
  ]

  # D41: the other boards, in the same shape (none done). No Daily items.
  @taproom_tasks [
    {"Restock the walk-in cooler", -2, nil, nil},
    {"Clean lines", 0, "bartender1", nil},
    {"Restock glassware", 1, "bartender1", nil},
    {"Change the tap list board", 2, nil, nil},
    {"Deep clean the back bar", 3, ["bartender1", "bartender2"], nil},
    {"Order more coasters", nil, nil, nil}
  ]

  @office_tasks [
    {"Run payroll", 1, "office1", nil}
  ]

  # D59: Olivia's task on the Owners board.
  @owners_tasks [
    {"Review the quarterly numbers", 2, "owner", nil}
  ]

  ## Idea Boards (D53 Part 2)

  # `[SEED]` lists, cards and labels on the Brewery, Taproom and Company
  # boards (and one card on Owners, D59), around the starter lists: labels, a checklist, notes, people, a
  # locked list and card, a watched card, and a card sent to the Taproom
  # task list. Rebuilt on every setup (delete_tagged takes the old ones and
  # their sent task).
  defp seed_idea_boards(u, today) do
    bar = IdeaBoards.board_for_key("bar")
    brewery = IdeaBoards.board_for_key("brewery")
    company = IdeaBoards.board_for_key("company")

    if bar && brewery do
      starter = fn board, name ->
        key = IdeaBoards.board_key(board)

        Repo.one!(
          from(l in IdeaList,
            where: l.board == ^key and l.name == ^name and is_nil(l.archived_at),
            limit: 1
          )
        )
      end

      ok = fn {:ok, value} -> value end

      label = fn board, name, color, by ->
        ok.(Labels.create(board, %{"name" => "#{@seed_tag} #{name}", "color" => color}, by))
      end

      card = fn board, list, title, attrs, by ->
        ok.(Cards.create(board, list, Map.put(attrs, "title", "#{@seed_tag} #{title}"), by))
      end

      items = fn board, c, texts, by ->
        for {text, done?} <- texts do
          item = ok.(Checklist.add(board, c, %{"text" => text}, by))
          if done?, do: ok.(Checklist.update(board, c, item, %{"done" => true}, by))
        end
      end

      note = fn board, c, body, by -> ok.(Notes.add(board, c, %{"body" => body}, by)) end
      ids = fn keys -> Enum.map(keys, &u[&1].id) end

      # Taproom: a list of its own (locked), cards with everything, a locked
      # card, and one sent to the task list.
      b1 = u["bartender1"]
      big = label.(bar, "Big job", "red", b1)
      quick = label.(bar, "Quick win", "green", b1)

      remodel = ok.(Lists.create(bar, %{"name" => "#{@seed_tag} Taproom remodel"}, b1))

      top =
        card.(
          bar,
          remodel,
          "New bar top",
          %{
            "description" => "Walnut instead of the laminate. Seats 14 instead of 10.",
            "due_on" => Date.add(today, 10),
            "assignee_ids" => ids.(~w(bartender1 bartender2)),
            "label_ids" => [big.id]
          },
          b1
        )

      items.(
        bar,
        top,
        [{"Measure the bar", true}, {"Get three quotes", false}, {"Book the closure", false}],
        b1
      )

      note.(bar, top, "Quote 1 came in at $8,400.", b1)
      note.(bar, top, "Let's decide at Thursday's meeting.", u["barMgr"])
      IdeaBoards.Watches.watch(top, b1)
      card.(bar, remodel, "Paint the back wall", %{}, b1)
      ok.(Lists.set_locked(remodel, true, u["barMgr"]))

      prices =
        card.(
          bar,
          starter.(bar, "Planned"),
          "Raise tap prices",
          %{"label_ids" => [big.id]},
          u["barMgr"]
        )

      ok.(Cards.set_locked(bar, prices, true, u["barMgr"]))

      card.(
        bar,
        starter.(bar, "Ideas"),
        "Patio heaters for fall",
        %{"due_on" => Date.add(today, -3), "label_ids" => [quick.id]},
        b1
      )

      lines =
        card.(
          bar,
          starter.(bar, "Doing"),
          "Deep clean the lines",
          %{"assignee_ids" => ids.(~w(bartender2))},
          b1
        )

      items.(bar, lines, [{"Order cleaner", false}, {"Pull the kegs", false}], b1)
      {:ok, lines} = IdeaBoards.fetch_card(bar, lines.id)

      ok.(
        Send.send(
          bar,
          lines,
          Repo.get_by!(Department, key: "bar"),
          %{"due_on" => Date.to_iso8601(Date.add(today, 2))},
          nil,
          b1,
          today
        )
      )

      # Brewery: a card with a label, people, a checklist and a note.
      equipment = label.(brewery, "Equipment", "blue", u["breweryMgr"])

      canning =
        card.(
          brewery,
          starter.(brewery, "Ideas"),
          "New canning line",
          %{
            "description" => "A two-head filler for 16 oz cans.",
            "assignee_ids" => ids.(~w(breweryMgr brewer1)),
            "label_ids" => [equipment.id]
          },
          u["breweryMgr"]
        )

      items.(
        brewery,
        canning,
        [{"Get quotes", true}, {"Check the power", false}],
        u["breweryMgr"]
      )

      note.(brewery, canning, "The Wild Goose rep can visit in December.", u["brewer1"])

      # Company: a card for everyone.
      events = label.(company, "Events", "purple", u["owner"])

      party =
        card.(
          company,
          starter.(company, "Planned"),
          "Holiday party",
          %{
            "due_on" => Date.add(today, 30),
            "assignee_ids" => ids.(~w(office1 bartender1)),
            "label_ids" => [events.id]
          },
          u["owner"]
        )

      note.(company, party, "The back room holds 40.", u["office1"])

      # Owners (D59): one card, if the migration made the board.
      if owners = IdeaBoards.board_for_key("owners") do
        card.(
          owners,
          starter.(owners, "Ideas"),
          "Second taproom location",
          %{"assignee_ids" => ids.(~w(owner ownersAsst))},
          u["owner"]
        )
      end
    end

    :ok
  end

  defp seed_other_boards(u, today, now) do
    seed_board_tasks("bar", @taproom_tasks, u["barMgr"], u, today, now)
    seed_board_tasks("office", @office_tasks, u["dualMgr"], u, today, now)
    seed_board_tasks("owners", @owners_tasks, u["owner"], u, today, now)
  end

  defp brewery_id do
    case Repo.get_by(Department, key: "brewery") do
      nil -> -1
      dept -> dept.id
    end
  end

  defp seed_brewery_board(u, monday, today, now) do
    dept = seed_board_tasks("brewery", @board_tasks, u["breweryMgr"], u, today, now)
    mgr = u["breweryMgr"]
    seed_recurring_tasks(mgr, today)

    # Daily card: yesterday 3 of the first 4 ticked, today 1. A past day only
    # counts items that existed then, and the migration may have added the
    # defaults today: date them two weeks back so the seeded days show x/4.
    items = Tasks.list_items(dept)
    yesterday = Date.add(today, -1)
    since = Recurrence.local_midnight(Date.add(today, -14))
    default_ids = for i <- items, i.name in DailyItem.defaults(), do: i.id

    Repo.update_all(
      from(i in DailyItem, where: i.id in ^default_ids and i.inserted_at > ^since),
      set: [inserted_at: since]
    )

    Repo.delete_all(from(c in DailyCheck, where: c.on_date in ^[yesterday, today]))

    for {on_date, count, who} <- [{yesterday, 3, "brewer1"}, {today, 1, "brewer2"}],
        item <- Enum.take(items, count) do
      Repo.insert!(%DailyCheck{
        department_id: dept.id,
        on_date: on_date,
        daily_item_id: item.id,
        completed_by_id: u[who].id,
        completed_at: Recurrence.local_to_utc(on_date, ~T[09:00:00])
      })
    end

    # One published all-day Brewery event on this week's Wednesday.
    wednesday = Date.add(monday, 2)

    Repo.insert!(%ScheduleEvent{
      department_id: dept.id,
      created_by_id: mgr.id,
      title: "Brew day: Hazy IPA",
      notes: "#{@seed_tag} Brew day",
      all_day: true,
      starts_at: Recurrence.local_midnight(wednesday),
      ends_at: Recurrence.local_midnight(Date.add(wednesday, 1)),
      status: "published",
      inserted_at: now,
      updated_at: now
    })
  end

  # A board's one-off [SEED] tasks, after whatever is on each day, then the
  # lists close up. Returns the department.
  defp seed_board_tasks(key, tasks, mgr, u, today, now) do
    dept = Repo.get_by!(Department, key: key)

    for {{title, offset, who, done}, index} <- Enum.with_index(tasks) do
      due_on = offset && Date.add(today, offset)

      completion =
        case done do
          nil ->
            %{}

          {display, done_offset, by} ->
            on = Date.add(today, done_offset)

            %{
              completed_at: Recurrence.local_to_utc(on, ~T[14:00:00]),
              completed_by_id: u[by].id,
              completed_on: on,
              completed_display: display
            }
        end

      task =
        Repo.insert!(
          struct(
            %Task{
              department_id: dept.id,
              title: "#{@seed_tag} #{title}",
              due_on: due_on,
              # After whatever is already on the day; compacted below.
              position: 1_000 + index,
              created_by_id: mgr.id,
              inserted_at: now,
              updated_at: now
            },
            completion
          )
        )

      if who, do: Assignees.put!(task, who |> List.wrap() |> Enum.map(&u[&1].id))
    end

    Tasks.compact_lists(dept)
    dept
  end

  # D39: three recurring tasks, made through the context (12 months ahead,
  # like a real one). Keg Wash starts on the first Wednesday on or after 14
  # days ago, so its two past Wednesdays are open on the Unfinished card.
  defp seed_recurring_tasks(mgr, today) do
    brewery = Repo.get_by!(Department, key: "brewery")
    from = Date.add(today, -14)
    first_wed = Date.add(from, rem(3 - Date.day_of_week(from) + 7, 7))

    for attrs <- [
          %{
            title: "Keg Wash",
            due_on: first_wed,
            repeat: "weekly",
            repeat_weekdays: [3]
          },
          %{
            title: "Glycol check",
            due_on: today,
            repeat: "monthly",
            repeat_month_rule: "weekday",
            repeat_week_of_month: -1,
            repeat_weekday: 5
          },
          %{
            title: "Calibrate pH meter",
            due_on: today,
            repeat: "quarterly",
            repeat_month_rule: "day",
            repeat_day_of_month: 15
          }
        ] do
      {:ok, _} =
        Tasks.create(brewery, %{attrs | title: "#{@seed_tag} #{attrs.title}"}, mgr, today)
    end
  end

  # D71 (Stop 5, probe 2): setup puts the four default Brewery Daily items back,
  # active and first in their order (the oldest of each name), deleting nothing:
  # a run that died mid-test can leave them retired or reordered, and only
  # reset/0 restored them before. [TEST-TEMP] items went in cleanup_temp/0.
  defp heal_default_daily_items do
    case Repo.get_by(Department, key: "brewery") do
      nil ->
        :ok

      dept ->
        defaults = DailyItem.defaults()

        Repo.all(from(i in DailyItem, where: i.department_id == ^dept.id and i.name in ^defaults))
        |> Enum.sort_by(& &1.id)
        |> Enum.uniq_by(& &1.name)
        |> Enum.each(fn item ->
          position = Enum.find_index(defaults, &(&1 == item.name)) + 1
          item |> Ecto.Changeset.change(position: position, active: true) |> Repo.update!()
        end)
    end
  end

  # The four default Daily items, active and in order; any other item goes
  # (reset/0 has already deleted every check).
  defp restore_daily_items do
    case Repo.get_by(Department, key: "brewery") do
      nil ->
        :ok

      dept ->
        defaults = DailyItem.defaults()
        existing = Repo.all(from(i in DailyItem, where: i.department_id == ^dept.id))

        # The first (oldest) item of each default name stays; the rest go.
        keep =
          existing
          |> Enum.filter(&(&1.name in defaults))
          |> Enum.sort_by(& &1.id)
          |> Enum.uniq_by(& &1.name)

        drop_ids = Enum.map(existing -- keep, & &1.id)
        Repo.delete_all(from(i in DailyItem, where: i.id in ^drop_ids))

        for {name, position} <- Enum.with_index(defaults, 1) do
          case Enum.find(keep, &(&1.name == name)) do
            nil ->
              Repo.insert!(%DailyItem{
                department_id: dept.id,
                name: name,
                position: position,
                active: true
              })

            item ->
              item |> Ecto.Changeset.change(position: position, active: true) |> Repo.update!()
          end
        end

        :ok
    end
  end

  defp at(monday, day_offset, hour) do
    date = Date.add(monday, day_offset)
    {:ok, dt} = DateTime.new(date, Time.new!(rem(hour, 24), 0, 0), "Etc/UTC")
    if hour >= 24, do: DateTime.add(dt, 86_400), else: dt
  end

  # Colorado wall-clock time on `monday + day_offset`, as UTC.
  defp local_at(monday, day_offset, time),
    do: Recurrence.local_to_utc(Date.add(monday, day_offset), time)

  defp now, do: DateTime.utc_now() |> DateTime.truncate(:second)
end
