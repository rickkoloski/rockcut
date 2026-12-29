# D74 Stop 4 (brief step A): the turn page's saved output, and the check
# against it. Run through scripts/d74_turn_golden.sh, which points
# DATABASE_PATH at a copy (never the dev DB):
#
#   build  — on a copy of the dev DB, make the turn states the seed lacks
#            (started, checks with a spill, a correction, Source needed,
#            readings, Change… this turn, an added line, notes, pitches by
#            brink, lot and No record, finished turns);
#   save   — render every case below and write tmp/d74_turn_golden/<case>.json;
#   check  — render every case again and diff it against the saved files,
#            with the entries step 6 drops removed from them (listed).
#
# Volatile fields skipped by check: none (see @volatile).
Logger.configure(level: :warning)

defmodule D74Golden do
  import Ecto.Query
  alias RockcutApi.Repo
  alias RockcutApi.Accounts.User
  alias RockcutApi.Brewing.{BrewTurn, IngredientLot}
  alias RockcutApi.Ingredients.Movement
  alias RockcutApiWeb.BrewDayController, as: C

  @dir Path.expand("../tmp/d74_turn_golden", __DIR__)
  # JSON paths (lists of keys) ignored by `check`.
  @volatile []

  def dir, do: @dir

  def user(email),
    do: RockcutApi.Accounts.get_user(Repo.get_by!(User, email: email).id)

  def brewer, do: user("brewer1@rockcut-test.com")
  def mgr, do: user("brewery.manager@rockcut-test.com")
  def device, do: user("brewery.device@rockcut-test.com")

  defp conn(user, params) do
    Phoenix.ConnTest.build_conn()
    |> Plug.Conn.assign(:current_user, user)
    |> Map.put(:params, params)
    |> Map.put(:body_params, params)
  end

  @doc "Call a controller action; the decoded body (or raise with the error)."
  def act(action, params, user \\ brewer()) do
    case apply(C, action, [conn(user, params), params]) do
      %Plug.Conn{status: s, resp_body: body} when s in 200..299 ->
        Jason.decode!(body)

      %Plug.Conn{status: s, resp_body: body} ->
        raise "#{action} #{inspect(params)} -> #{s} #{body}"

      other ->
        raise "#{action} #{inspect(params)} -> #{inspect(other)}"
    end
  end

  def screen(bid, n, user \\ brewer(), extra \\ %{}),
    do: act(:show, Map.merge(%{"id" => "#{bid}", "number" => "#{n}"}, extra), user)["data"]

  defp line(d, pred),
    do:
      Enum.find(d["lines"], pred) ||
        raise("no line in #{inspect(Enum.map(d["lines"], & &1["key"]))}")

  defp tn(bid, n), do: %{"id" => "#{bid}", "number" => "#{n}"}

  ## build

  def build do
    today = RockcutApi.Tasks.today()
    # Extra lots, so draws spill and lists hold more than one lot: an older
    # 2-row lot (100 lb), a used-up 2-row lot, an older hop lot (0.5 lb).
    lot!(132, 129, "D74-OLD", ~D[2026-01-02], "100", "sack", "55")
    used = lot!(132, 129, "D74-USED", ~D[2025-12-01], "0", "sack", "55")
    Repo.update_all(from(l in IngredientLot, where: l.id == ^used.id), set: [status: "depleted"])
    hop = lot!(135, 132, "D74-HOP-OLD", ~D[2026-01-03], "0.5", "box", "11")
    alpha!(hop, "13.5")

    # Batch 6 (3 turns, brink planned): turn 1 in progress with most of the screen's states.
    d = start!(6, 1)
    grist = line(d, &(&1["item"] == "product:132"))
    act(:check, Map.merge(tn(6, 1), %{"line_id" => grist["id"], "amount" => "380"}))
    hop1 = line(d, &(&1["item"] == "hop:132:T90 Pellet"))
    act(:check, Map.merge(tn(6, 1), %{"line_id" => hop1["id"], "amount" => "1.5"}))
    crystal = line(d, &(&1["item"] == "product:133"))
    r = act(:check, Map.merge(tn(6, 1), %{"line_id" => crystal["id"], "amount" => "20"}))
    c = r["data"]["check"]
    act(:correct, %{"id" => "#{c["id"]}", "amount" => "22", "lock_version" => c["lock_version"]})
    sugar = line(d, &(&1["item"] == "product:134"))
    act(:check, Map.merge(tn(6, 1), %{"line_id" => sugar["id"], "amount" => "5000"}))
    [salt | _] = d["salts"]

    act(
      :check,
      Map.merge(tn(6, 1), %{
        "salt_id" => salt["salt_id"],
        "salt_part" => salt["salt_part"],
        "amount" => to_string(salt["planned"])
      })
    )

    d = reading!(6, 1, "strike_temp", %{"value" => "152"})
    d = reading!(6, 1, "first_gravity", %{"value" => "1.062", "unit" => "sg"}, d)
    d = reading!(6, 1, "mash_in", %{"at" => "07:30"}, d)
    _ = reading!(6, 1, "preboil_gravity", %{"value" => "14.2", "unit" => "plato"}, d)
    hop2 = line(screen(6, 1), &(&1["item"] == "hop:133:T90 Pellet"))

    act(
      :change_line,
      Map.merge(tn(6, 1), %{
        "line_id" => "#{hop2["id"]}",
        "scope" => "turn",
        "amount_text" => "2.5"
      })
    )

    act(
      :add_line,
      Map.merge(tn(6, 1), %{
        "section" => "hop_brew_day",
        "ingredient_id" => "133",
        "form" => "T90 Pellet",
        "amount_text" => "1",
        "use" => "whirlpool",
        "minutes" => "20"
      })
    )

    d = screen(6, 1)
    brink = hd(d["yeast"]["brinks"])

    act(
      :pitch,
      Map.merge(tn(6, 1), %{
        "source" => "brink",
        "brink_id" => "#{brink["id"]}",
        "lb" => "10",
        "lock_version" => brink["lock_version"]
      })
    )

    t = screen(6, 1)["turn"]

    act(
      :notes,
      Map.merge(tn(6, 1), %{"notes" => "D74 golden notes", "lock_version" => t["lock_version"]})
    )

    # Batch 7 (3 turns, lot planned): turn 1 checked and finished; turn 2
    # started with a No record pitch; turn 3 not started.
    d = start!(7, 1)

    for l <- d["lines"],
        l["id"] && l["section"] not in ~w(yeast hop_dry) && is_nil(l["check"]),
        l["planned"] && is_nil(l["day"]) && l["use"] not in ~w(fermenter dry_hop) do
      act(
        :check,
        Map.merge(tn(7, 1), %{"line_id" => l["id"], "amount" => to_string(l["planned"])})
      )
    end

    for s <- d["salts"] do
      act(
        :check,
        Map.merge(tn(7, 1), %{
          "salt_id" => s["salt_id"],
          "salt_part" => s["salt_part"],
          "amount" => to_string(s["planned"])
        })
      )
    end

    d = reading!(7, 1, "og", %{"value" => "1.058", "unit" => "sg"})
    _ = reading!(7, 1, "knockout_volume", %{"value" => "15"}, d)
    lot = hd(screen(7, 1)["yeast"]["lots"])

    act(
      :pitch,
      Map.merge(tn(7, 1), %{"source" => "lot", "lot_id" => "#{lot["id"]}", "quantity" => "1"})
    )

    t = screen(7, 1)["turn"]
    act(:finish, Map.merge(tn(7, 1), %{"lock_version" => t["lock_version"]}))

    d = start!(7, 2)
    strain = d["yeast"]["strain_id"] || hd(d["yeast"]["strains"])["id"]

    act(
      :pitch,
      Map.merge(tn(7, 2), %{"source" => "none", "product_id" => "#{strain}", "lb" => "8"})
    )

    # Batch 12 (3 turns): turn 1 just started.
    start!(12, 1)
    IO.puts("built (today #{today})")
  end

  defp start!(bid, n) do
    d = screen(bid, n)
    act(:start, Map.merge(tn(bid, n), %{"lock_version" => d["turn"]["lock_version"]}))
    screen(bid, n)
  end

  defp reading!(bid, n, key, attrs, d \\ nil) do
    d = d || screen(bid, n)
    lv = get_in(d, ["readings", key, "lock_version"])

    act(:reading, Map.merge(tn(bid, n), Map.merge(%{"key" => key, "lock_version" => lv}, attrs)))[
      "data"
    ]
  end

  defp lot!(pid, iid, number, received, qty, pack, size) do
    lot =
      Repo.insert!(%IngredientLot{
        ingredient_id: iid,
        product_id: pid,
        lot_number: number,
        received_date: received,
        pack_name: pack,
        pack_size: Decimal.new(size)
      })

    Repo.insert!(%Movement{
      lot_id: lot.id,
      location_id: RockcutApi.Ingredients.Locations.default_id_for_lot(lot.id),
      kind: "opening",
      quantity: Decimal.new(qty),
      occurred_on: received
    })

    lot
  end

  defp alpha!(lot, value) do
    ft = Repo.get_by!(RockcutApi.Ingredients.FeatureType, key: "alpha_acid_pct")

    Repo.insert!(%RockcutApi.Ingredients.LotFeatureValue{
      lot_id: lot.id,
      feature_type_id: ft.id,
      value: Decimal.new(value)
    })
  end

  ## The cases

  def cases do
    turns =
      Repo.all(
        from(t in BrewTurn,
          order_by: [t.batch_id, t.turn_number],
          select: {t.batch_id, t.turn_number}
        )
      )

    base = for {b, n} <- turns, do: {"b#{b}_t#{n}", b, n, brewer(), %{}}

    base ++
      [
        # Recipe-less: a batch with no recipe (turn 1 before its row), a packaged one.
        {"b1_t1_recipe_less", 1, 1, brewer(), %{}},
        {"b5_t1_recipe_less_completed", 5, 1, brewer(), %{}},
        # A split's parent (recipe-less; its parts have no turns: 404).
        {"b9_t1_split_parent", 9, 1, brewer(), %{}},
        {"b10_t1_split_part", 10, 1, brewer(), %{}},
        # The brewhouse device and a Brewery manager as the viewer.
        {"b6_t1_device", 6, 1, device(), %{}},
        {"b7_t2_device", 7, 2, device(), %{}},
        {"b6_t1_mgr", 6, 1, mgr(), %{}},
        {"b12_t1_mgr", 12, 1, mgr(), %{}},
        # ?aim= on turn 2+.
        {"b15_t2_aim_avg", 15, 2, brewer(), %{"aim" => "batch_average"}},
        {"b13_t2_aim_avg", 13, 2, brewer(), %{"aim" => "batch_average"}},
        {"b7_t2_aim_avg", 7, 2, brewer(), %{"aim" => "batch_average"}},
        {"b6_t2_aim_avg", 6, 2, brewer(), %{"aim" => "batch_average"}}
      ]
  end

  def render({_name, b, n, user, extra}) do
    params = Map.merge(%{"id" => "#{b}", "number" => "#{n}"}, extra)

    case C.show(conn(user, params), params) do
      %Plug.Conn{status: s, resp_body: body} -> %{"status" => s, "body" => Jason.decode!(body)}
      other -> %{"status" => "error", "body" => inspect(other)}
    end
  end

  def save do
    File.mkdir_p!(@dir)

    for {name, _, _, _, _} = c <- cases() do
      File.write!(
        Path.join(@dir, name <> ".json"),
        Jason.encode_to_iodata!(render(c), pretty: true)
      )
    end

    IO.puts("saved #{length(cases())} cases in #{@dir}")
  end

  # Step 6 (Matt, 2026-12-29): the saved files were made before it, so
  # `check` compares against them with only the entries it drops removed:
  # in each `lots` list, a `depleted` lot the batch doesn't use or point to.
  # Written apart from the code's rule (`LotPool.kept/0`), in SQL.
  @kept_sql """
  SELECT m.lot_id FROM inventory_movements m
    LEFT JOIN brew_turn_checks c ON c.id = m.brew_turn_check_id
    LEFT JOIN brew_turns t ON t.id = c.brew_turn_id
    WHERE m.batch_id = ?1 OR t.batch_id = ?1
  UNION SELECT preferred_lot_id FROM batch_recipe_lines WHERE batch_id = ?1
  UNION SELECT rl.preferred_lot_id FROM recipe_lines rl WHERE rl.version_id IN (
    SELECT recipe_version_id FROM batches WHERE id = ?1
    UNION SELECT recipe_version_id FROM brew_turns WHERE batch_id = ?1
    UNION SELECT recipe_version_id FROM batch_recipe_lines WHERE batch_id = ?1)
  UNION SELECT p.lot_id FROM brew_turn_pitches p LEFT JOIN brew_turns t ON t.id = p.brew_turn_id
    WHERE p.batch_id = ?1 OR t.batch_id = ?1
  UNION SELECT planned_yeast_lot_id FROM batches WHERE id = ?1
  """

  defp step6(
         %{"status" => 200, "body" => %{"data" => %{"lots" => lots} = d} = body} = saved,
         b,
         name
       ) do
    depleted =
      Repo.query!("SELECT id FROM ingredient_lots WHERE status = 'depleted'").rows
      |> List.flatten()
      |> MapSet.new()

    kept = Repo.query!(@kept_sql, [b]).rows |> List.flatten() |> MapSet.new()

    lots =
      Map.new(lots, fn {item, ls} ->
        {drop, keep} =
          Enum.split_with(
            ls,
            &(MapSet.member?(depleted, &1["id"]) and not MapSet.member?(kept, &1["id"]))
          )

        for l <- drop,
            do:
              Process.put(:d74_dropped, [
                {name, item, l["id"], l["lot_number"]} | Process.get(:d74_dropped, [])
              ])

        {item, keep}
      end)

    %{saved | "body" => %{body | "data" => %{d | "lots" => lots}}}
  end

  defp step6(saved, _b, _name), do: saved

  def check do
    results =
      for {name, b, _, _, _} = c <- cases() do
        saved =
          @dir
          |> Path.join(name <> ".json")
          |> File.read!()
          |> Jason.decode!()
          |> step6(b, name)

        now = c |> render() |> Jason.encode!() |> Jason.decode!()
        {name, diff(drop(saved), drop(now), [])}
      end

    bad = Enum.reject(results, fn {_, d} -> d == [] end)

    for {name, d} <- bad do
      IO.puts("DIFF #{name}:")
      d |> Enum.take(15) |> Enum.each(&IO.puts("  " <> &1))
    end

    dropped = Process.get(:d74_dropped, []) |> Enum.reverse()
    IO.puts("step 6: #{length(dropped)} used-up lot entries removed from the saved lists:")

    dropped
    |> Enum.group_by(fn {_, item, id, number} -> {item, id, number} end, &elem(&1, 0))
    |> Enum.each(fn {{item, id, number}, names} ->
      IO.puts("  #{item} lot #{id} #{number}: #{length(names)} cases (#{Enum.join(names, ", ")})")
    end)

    IO.puts("#{length(results) - length(bad)}/#{length(results)} cases match")
    if bad != [], do: System.halt(1)
  end

  defp drop(v), do: Enum.reduce(@volatile, v, fn path, acc -> pop_in(acc, path) |> elem(1) end)

  defp diff(a, b, path) when is_map(a) and is_map(b) do
    keys = Enum.uniq(Map.keys(a) ++ Map.keys(b))
    Enum.flat_map(keys, &diff(Map.get(a, &1, :missing), Map.get(b, &1, :missing), path ++ [&1]))
  end

  defp diff(a, b, path) when is_list(a) and is_list(b) and length(a) == length(b),
    do:
      a
      |> Enum.zip(b)
      |> Enum.with_index()
      |> Enum.flat_map(fn {{x, y}, i} -> diff(x, y, path ++ [i]) end)

  defp diff(a, a, _), do: []
  defp diff(a, b, path), do: ["#{Enum.join(path, ".")}: #{short(a)} -> #{short(b)}"]

  defp short(v), do: v |> inspect(limit: 8, printable_limit: 120)
end

case System.argv() do
  ["build"] -> D74Golden.build()
  ["save"] -> D74Golden.save()
  ["check"] -> D74Golden.check()
  _ -> IO.puts("usage: scripts/d74_turn_golden.sh build | save | check")
end
