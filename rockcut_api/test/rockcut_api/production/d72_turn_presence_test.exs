defmodule RockcutApi.Production.D72TurnPresenceTest do
  @moduledoc """
  D72 Stop 1 (spec §9, L12): "also here" on the turn screen. Each read of a
  turn records the reader; the answer lists the others who read it in the
  last 60 s, never the reader, and only for that turn.
  """
  use RockcutApiWeb.ConnCase, async: false

  import RockcutApi.PersonaFixtures, except: [reload: 1]
  import RockcutApi.ProductionFixtures

  alias RockcutApi.Accounts.User
  alias RockcutApi.Production.TurnPresence
  alias RockcutApi.Tasks

  # Made-up turn keys, far from any real batch id.
  defp key, do: {System.unique_integer([:positive]) + 900_000_000, 1}

  defp person(id, name), do: %User{id: id, name: name, kind: "person"}
  defp device(id, name), do: %User{id: id, name: name, kind: "device"}

  describe "TurnPresence.seen/3" do
    test "two readers see each other, never themselves" do
      k = key()
      ana = person(1, "Ana")
      brewhouse = device(2, "Brewhouse")

      assert TurnPresence.seen(k, ana, 1_000) == []
      assert TurnPresence.seen(k, brewhouse, 2_000) == [%{id: 1, name: "Ana", kind: "person"}]
      assert TurnPresence.seen(k, ana, 3_000) == [%{id: 2, name: "Brewhouse", kind: "device"}]
    end

    test "a reader gone 61 s drops out; one seen 59 s ago stays" do
      k = key()
      TurnPresence.seen(k, person(1, "Ana"), 0)
      TurnPresence.seen(k, person(2, "Ben"), 2_000)

      assert TurnPresence.seen(k, person(3, "Cal"), 61_000) == [
               %{id: 2, name: "Ben", kind: "person"}
             ]
    end

    test "one turn's readers don't show on another turn" do
      k1 = key()
      k2 = key()
      TurnPresence.seen(k1, person(1, "Ana"), 1_000)

      assert TurnPresence.seen(k2, person(2, "Ben"), 1_500) == []

      assert TurnPresence.seen(k1, person(2, "Ben"), 1_600) == [
               %{id: 1, name: "Ana", kind: "person"}
             ]
    end

    test "a person and a device with the same id are two readers" do
      k = key()
      TurnPresence.seen(k, person(7, "Ana"), 1_000)

      assert TurnPresence.seen(k, device(7, "Brewhouse"), 1_100) == [
               %{id: 7, name: "Ana", kind: "person"}
             ]
    end
  end

  describe "the turn GET" do
    setup do
      # The table is the app's own: batch ids come back after a sandbox rollback,
      # so an earlier test's reads of "turn 1 of batch N" could still be there.
      :ets.delete_all_objects(TurnPresence)
      p = personas(~w(brewer1 brewer2))
      batch = plan!(brand!("[TEST] Presence brand"), ale_template!(), Tasks.today())
      %{p: p, batch: batch}
    end

    test "lists the others on the turn, not the reader, and not another turn's", %{
      p: p,
      batch: batch
    } do
      path = "/api/production/batches/#{batch.id}/turns/1"
      b1 = p["brewer1"]
      b2 = p["brewer2"]

      assert %{"data" => %{"also_here" => []}} = call(b1, :get, path) |> json_response(200)

      assert %{"data" => %{"also_here" => [%{"id" => id1, "name" => _, "kind" => "person"}]}} =
               call(b2, :get, path) |> json_response(200)

      assert id1 == b1.id

      assert %{"data" => %{"also_here" => [%{"id" => id2}]}} =
               call(b1, :get, path) |> json_response(200)

      assert id2 == b2.id

      other = plan!(brand!("[TEST] Presence brand 2"), ale_template!("Other ale"), Tasks.today())

      assert %{"data" => %{"also_here" => []}} =
               call(b1, :get, "/api/production/batches/#{other.id}/turns/1") |> json_response(200)
    end
  end
end
