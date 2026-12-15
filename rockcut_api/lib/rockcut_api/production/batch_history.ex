defmodule RockcutApi.Production.BatchHistory do
  @moduledoc """
  D67 Stop 2: a batch's History, one line per change worth reading later
  ("Recipe A 1.0 → 1.1", "Turns 2 → 3", a Publish → Move). Who made it and,
  on a shared device, which device (D50). `Production.Undo` tracks the table
  by batch, so the Undo of the write that added a line removes it.
  """
  use Ecto.Schema
  import Ecto.Query, only: [from: 2]

  alias RockcutApi.Repo

  schema "batch_history" do
    field :text, :string

    belongs_to :batch, RockcutApi.Brewing.Batch
    belongs_to :user, RockcutApi.Accounts.User
    belongs_to :device, RockcutApi.Accounts.User

    timestamps(type: :utc_datetime, updated_at: false)
  end

  @doc "Add `lines` (sentences) to batch `batch_id`'s History as `actor` (nil: the system)."
  def add!(_batch_id, [], _actor), do: :ok

  def add!(batch_id, lines, actor) do
    now = DateTime.utc_now(:second)

    for text <- lines do
      Repo.insert!(%__MODULE__{
        batch_id: batch_id,
        user_id: actor && actor.id,
        device_id: actor && Map.get(actor, :on_device_id),
        text: text,
        inserted_at: now
      })
    end

    :ok
  end

  @doc "Batch `batch_id`'s History, newest first, with who and on which device."
  def list(batch_id) do
    Repo.all(
      from(h in __MODULE__,
        where: h.batch_id == ^batch_id,
        order_by: [desc: h.inserted_at, desc: h.id],
        preload: [:user, :device]
      )
    )
  end
end
