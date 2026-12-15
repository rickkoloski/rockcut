defmodule RockcutApiWeb.BatchEditNumberTest do
  # 6285 (D67 Stop 0): the old Edit Batch saves a planned batch and a split's
  # part with no batch number; a brewed batch with none is a 422 with a sentence.
  use RockcutApiWeb.ConnCase

  alias RockcutApi.{Brewing, Repo}
  alias RockcutApi.Brewing.Batch

  setup %{conn: conn} do
    owner = RockcutApi.AccountsFixtures.owner_fixture()
    token = RockcutApi.AccountsFixtures.session_token_fixture(owner)

    conn =
      conn
      |> put_req_header("authorization", "Bearer #{token}")
      |> put_req_header("content-type", "application/json")

    {:ok, brand} = Brewing.create_brand(%{name: "[TEST-TEMP] 6285 Pale"})
    parent = Repo.insert!(%Batch{brand_id: brand.id, status: "fermenting", batch_number: "6285"})
    %{conn: conn, brand: brand, parent: parent}
  end

  defp put_batch(conn, id, attrs), do: put(conn, "/api/batches/#{id}", Jason.encode!(attrs))

  test "a planned batch saves with no number", %{conn: conn, brand: brand} do
    planned = Repo.insert!(%Batch{brand_id: brand.id, status: "planned"})
    res = put_batch(conn, planned.id, %{brand_id: brand.id, status: "planned", notes: "edited"})
    assert %{"batch_number" => nil, "notes" => "edited"} = json_response(res, 200)["data"]
  end

  test "a split's part saves with no number, whatever its status", c do
    part =
      Repo.insert!(%Batch{
        brand_id: c.brand.id,
        status: "planned",
        split_parent_id: c.parent.id,
        part_number: 1
      })

    res = put_batch(c.conn, part.id, %{brand_id: c.brand.id, status: "fermenting", notes: "part"})

    assert %{"batch_number" => nil, "status" => "fermenting", "split_parent_id" => parent_id} =
             json_response(res, 200)["data"]

    assert parent_id == c.parent.id
  end

  test "a brewed batch with no number is a 422 that says so", %{conn: conn, brand: brand} do
    planned = Repo.insert!(%Batch{brand_id: brand.id, status: "planned"})
    res = put_batch(conn, planned.id, %{brand_id: brand.id, status: "brewing", batch_number: nil})

    assert json_response(res, 422)["errors"]["batch_number"] == [
             "A brewed batch needs a batch number."
           ]

    assert Repo.get!(Batch, planned.id).status == "planned"

    numbered =
      Repo.insert!(%Batch{brand_id: brand.id, status: "fermenting", batch_number: "6286"})

    res = put_batch(conn, numbered.id, %{batch_number: ""})

    assert json_response(res, 422)["errors"]["batch_number"] == [
             "A brewed batch needs a batch number."
           ]
  end
end
