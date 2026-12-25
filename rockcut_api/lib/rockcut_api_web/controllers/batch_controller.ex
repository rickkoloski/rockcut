defmodule RockcutApiWeb.BatchController do
  use RockcutApiWeb, :controller

  alias RockcutApi.Brewing
  alias RockcutApi.Production.Batches
  alias RockcutApiWeb.ProductionErrors
  import RockcutApiWeb.JSONHelpers, only: [batch: 1]

  action_fallback RockcutApiWeb.FallbackController

  def index(conn, params) do
    if RockcutApi.Authz.can?(conn.assigns.current_user, :read, :batches),
      do: list(conn, params),
      else: {:error, :forbidden}
  end

  defp list(conn, params) do
    batches = Brewing.list_batches(params)
    # D67 QA gap 2: "#40", "P3", "X1" or "#40.1", as the batch page shows it.
    pnums = Batches.p_numbers()

    # D69 lead decisions 6_1 #1: OG, FG, ABV and Ferm Start from the ledger and Set FG (typed before D69 as the fallback), two queries a page.
    values = RockcutApi.Fermentation.ListValues.for_batches(batches)

    json(conn, %{
      data:
        Enum.map(batches, fn b ->
          b
          |> batch()
          |> Map.put(:label, Batches.number_label(b, pnums))
          |> Map.put(:list_values, values[b.id])
        end)
    })
  end

  def create(conn, params) do
    with {:ok, b} <- Brewing.create_batch(params) do
      conn
      |> put_status(:created)
      |> json(%{data: batch(b)})
    end
  end

  def show(conn, %{"id" => id}) do
    b = Brewing.get_batch!(id)
    # D64 gap 22: "#44.1" or "P3" for a batch with no number of its own ("" when unscheduled).
    label = Batches.number_label(b, Batches.p_numbers())
    # D66 Stop 4 (§9, L3): the summary's flags.
    data =
      batch(b)
      |> Map.merge(%{
        label: label,
        yeast_source_needed:
          MapSet.member?(RockcutApi.Production.TurnPitches.source_needed_ids([b.id]), b.id),
        no_brew_record: RockcutApi.Production.BrewDay.no_record?(b.id),
        # D72 §7.1: Edit Batch's "Planned pitch source".
        planned_pitch_source: RockcutApi.Production.PlannedPitch.json(b)
      })

    json(conn, %{data: data})
  end

  def update(conn, %{"id" => id} = params) do
    b = Brewing.get_batch!(id)

    case Brewing.update_batch(b, params, actor: conn.assigns.current_user) do
      {:ok, b} -> json(conn, %{data: batch(b)})
      # D66 §4.1: the Batches page's dialog asks, then resends with `replace_copy`.
      {:error, :replace_own_recipe} = error -> ProductionErrors.handle(error, conn)
      {:error, %Ecto.Changeset{} = cs} -> {:error, number_taken(cs) || cs}
      error -> error
    end
  end

  # D66 local QA gap 17 (4989): a batch number already in use is a sentence,
  # not "batch number: has already been taken".
  defp number_taken(%Ecto.Changeset{errors: errors} = cs) do
    case errors[:batch_number] do
      {_msg, opts} ->
        if opts[:constraint] == :unique do
          n = Ecto.Changeset.get_field(cs, :batch_number)

          {:invalid,
           %{base: ["Batch ##{n} is already another batch's number. Pick another number."]}}
        end

      _ ->
        nil
    end
  end

  def delete(conn, %{"id" => id}) do
    b = Brewing.get_batch!(id)

    case Brewing.delete_batch(b) do
      {:ok, _} ->
        send_resp(conn, :no_content, "")

      # Production's sentence, in the shape the batch page shows.
      {:error, code} when code in [:split_part, :split] ->
        {:error, {:invalid, %{base: [ProductionErrors.message(code)]}}}

      error ->
        error
    end
  end
end
