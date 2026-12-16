defmodule RockcutApi.Repo.HealthTest do
  @moduledoc "D66 Stop 0 (3856): the repo health window and its log line."
  use RockcutApi.DataCase, async: false

  alias RockcutApi.Repo.Health

  describe "the rolling window" do
    test "keeps samples at or after the cutoff, by source and command, busiest first" do
      samples =
        [{1_000, {"batches", "select"}, 100, 900}, {5_000, {"batches", "select"}, 300, 2_000}] ++
          for(n <- 1..100, do: {6_000, {"tanks", "select"}, n, n * 10}) ++
          [{7_000, {"batches", "update"}, nil, 5_000}]

      s = Health.stats(samples, [500, 6_500], 2_000)

      # The 1_000 sample and the 500 busy mark are outside the window.
      assert s.queries == 102
      assert s.busy == 1

      assert [
               %{source: "tanks", command: "select", count: 100} = tanks,
               %{source: "batches", command: "select", count: 1} = batches,
               %{source: "batches", command: "update", count: 1, queue_p95: nil, total_p95: 5_000}
             ] = s.by

      assert {tanks.queue_p95, tanks.queue_p99, tanks.total_p95, tanks.total_p99} ==
               {95, 99, 950, 990}

      assert {batches.queue_p99, batches.total_p99} == {300, 2_000}
    end

    test "at most `top` rows; the nearest-rank percentile" do
      samples = for n <- 1..5, do: {0, {"t#{n}", "select"}, 1, 1}
      assert length(Health.stats(samples, [], 0, 3).by) == 3
      assert Health.percentile([], 95) == nil
      assert Health.percentile([7], 99) == 7
      assert Health.percentile(Enum.to_list(1..20), 95) == 19
    end

    test "the handler records a query; prune drops what's older than the cutoff" do
      Health.new_table()

      Health.handle_query(
        [:rockcut_api, :repo, :query],
        %{queue_time: System.convert_time_unit(2, :millisecond, :native), total_time: 10},
        %{source: "batches", result: {:ok, %{command: :select}}, params: ["secret"]},
        nil
      )

      Health.handle_query(
        [:rockcut_api, :repo, :query],
        %{total_time: 10},
        %{
          source: nil,
          query: "BEGIN IMMEDIATE",
          result: {:error, %{message: "database is locked"}}
        },
        nil
      )

      r = Health.report()
      assert r.busy == 1

      assert Enum.map(r.by, &{&1.source, &1.command}) |> Enum.sort() == [
               {"-", "begin"},
               {"batches", "select"}
             ]

      assert Enum.find(r.by, &(&1.source == "batches")).queue_p95 == 2_000
      # No params or SQL text kept.
      refute inspect(:ets.tab2list(:rockcut_repo_health)) =~ "secret"
      refute inspect(:ets.tab2list(:rockcut_repo_health)) =~ "IMMEDIATE"

      Health.prune(System.monotonic_time(:millisecond) + 1)
      assert :ets.tab2list(:rockcut_repo_health) == []
    after
      if :ets.whereis(:rockcut_repo_health) != :undefined, do: :ets.delete(:rockcut_repo_health)
    end

    test "busy?: SQLite's busy refusal only" do
      assert Health.busy?({:error, %{message: "Database busy"}}) == false
      assert Health.busy?({:error, %{message: "database is locked"}})
      refute Health.busy?({:ok, %{}})
      refute Health.busy?({:error, %{message: "UNIQUE constraint failed"}})
    end
  end

  describe "the log line" do
    test "its shape: sizes, busy_timeout, the passive checkpoint, busy, queries, then each row" do
      line =
        Health.line(%{
          db_bytes: 4_096_000,
          wal_bytes: 8_192,
          busy_timeout_ms: 10_000,
          checkpoint: %{busy: 0, log: 4, checkpointed: 4},
          busy: 2,
          queries: 3,
          by: [
            %{
              source: "batches",
              command: "select",
              count: 3,
              queue_p95: 140,
              queue_p99: 151,
              total_p95: 2_500,
              total_p99: nil
            }
          ]
        })

      assert line ==
               "repo_health db_bytes=4096000 wal_bytes=8192 busy_timeout_ms=10000 " <>
                 "checkpoint=busy:0,log:4,checkpointed:4 busy=2 queries=3 | " <>
                 "batches select n=3 queue_p95=0.1 queue_p99=0.2 total_p95=2.5 total_p99=-"
    end

    test "the SQLite side reads sizes and busy_timeout, and runs a passive checkpoint" do
      s = Health.sqlite()
      assert is_integer(s.db_bytes) and s.db_bytes > 0
      assert is_integer(s.wal_bytes)
      assert is_integer(s.busy_timeout_ms)
      assert line = Health.line(Map.merge(s, %{busy: 0, queries: 0, by: []}))

      assert line =~
               ~r/^repo_health db_bytes=\d+ wal_bytes=\d+ busy_timeout_ms=\d+ checkpoint=\S+ busy=0 queries=0$/
    end
  end
end
