defmodule RockcutApi.Ingredients.Substitutes do
  @moduledoc """
  D67 §6.3 (decision 8): a **grain** product's ordered list of substitutes,
  other grain products a batch can use instead (`Production.Substitutions`).
  One-way. Anyone in Brewery and the brewhouse device see it (on the
  product page); owners and Brewery managers set it (`Authz`
  `:brewery_settings` `:manage`, people only). Not offered on other
  categories: a non-grain product, or a non-grain substitute, is a 422
  sentence.
  """
  import Ecto.Query

  alias RockcutApi.Repo
  alias RockcutApi.Ingredients.{Catalog, Product, Products, ProductSubstitute}

  @doc "Whether `product` (with `ingredient: [category: :parent]`) is grain."
  def grain?(%Product{ingredient: %{category: %{} = c}}), do: Catalog.key(c) == "grains"
  def grain?(_), do: false

  @doc "The substitute product ids of `product_id`, in order."
  def ids(product_id) do
    Repo.all(
      from(s in ProductSubstitute,
        where: s.product_id == ^product_id,
        order_by: [s.position, s.id],
        select: s.substitute_product_id
      )
    )
  end

  @doc """
  `product_id`'s substitutes, in order, each a filled product (on hand in
  every location, `on_hand_by_location`).
  """
  def list(product_id), do: product_id |> ids() |> Products.by_ids()

  @doc """
  Replace `product`'s list with `ids` (other grain products, each once, in
  order), in one write. `{:ok, [product]}` or a 422 sentence.
  """
  def put(%Product{} = product, ids) when is_list(ids) do
    parsed = Enum.map(ids, &RockcutApi.Ids.parse/1)

    cond do
      not grain?(product) ->
        refuse("Only a grain product has substitutes.")

      Enum.any?(parsed, &is_nil/1) ->
        refuse("Pick the substitutes from the list.")

      product.id in parsed ->
        refuse("A product can't be its own substitute.")

      length(Enum.uniq(parsed)) != length(parsed) ->
        refuse("Each substitute can be listed once.")

      true ->
        products = Products.by_ids(parsed)

        case Enum.reject(products, &grain?/1) do
          _ when length(products) != length(parsed) ->
            refuse("Pick the substitutes from the list.")

          [] ->
            write(product, parsed)

          [p | _] ->
            refuse("#{Products.display_name(p)} isn't grain. Only grain can be a substitute.")
        end
    end
  end

  def put(_product, _ids), do: refuse("Pick the substitutes from the list.")

  defp write(product, ids) do
    now = DateTime.utc_now(:second)

    Repo.transaction(
      fn ->
        Repo.delete_all(from(s in ProductSubstitute, where: s.product_id == ^product.id))

        rows =
          ids
          |> Enum.with_index()
          |> Enum.map(fn {id, i} ->
            %{
              product_id: product.id,
              substitute_product_id: id,
              position: i,
              inserted_at: now,
              updated_at: now
            }
          end)

        if rows != [], do: Repo.insert_all(ProductSubstitute, rows)
        list(product.id)
      end,
      mode: :immediate
    )
  end

  defp refuse(sentence), do: {:error, {:invalid, %{base: [sentence]}}}
end
