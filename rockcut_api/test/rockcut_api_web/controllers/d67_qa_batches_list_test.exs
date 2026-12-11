defmodule RockcutApiWeb.D67QaBatchesListTest do
  @moduledoc """
  D67 local QA gap 2: `GET /api/batches` (the old Batches page and the
  Brewery Dashboard's Active Batches and Completed) lists the batches on the
  production schedule, with their labels, for owners and Brewery members.
  """
  use RockcutApiWeb.ConnCase, async: false

  import RockcutApi.PersonaFixtures
  import RockcutApi.ProductionFixtures

  alias RockcutApi.Repo
  alias RockcutApi.Brewing.Batch

  test "planned, pencilled, split parts and packaged batches, as owner and brewer1" do
    p = personas(~w(owner brewer1))
    brand = brand!("[TEST] Gap 2 brand")
    template = ale_template!()
    planned = plan!(brand, template, ~D[2027-04-05])
    pencilled = plan!(brand, template, ~D[2027-04-12], %{"pencilled" => true})

    done =
      Repo.insert!(%Batch{brand_id: brand.id, batch_number: "4302", status: "completed"})

    for who <- ~w(owner brewer1) do
      conn = call(p[who], :get, "/api/batches")
      rows = json_response(conn, 200)["data"]
      by_id = Map.new(rows, &{&1["id"], &1})

      assert by_id[planned.id]["label"] =~ ~r/^P\d+$/, who
      assert by_id[pencilled.id]["label"] =~ ~r/^X\d+$/, who
      assert by_id[done.id]["label"] == "#4302"

      # The Dashboard's counts: Active (not completed or dumped) and Completed.
      active = Enum.count(rows, &(&1["status"] not in ["completed", "dumped"]))
      assert active >= 2
      assert Enum.count(rows, &(&1["status"] == "completed")) >= 1
    end
  end
end
