defmodule RockcutApi.Ingredients.Movement do
  @moduledoc """
  D60 §3.7: stock into or out of a lot, signed, in the product's unit (D62
  §3.5; lb for grain). A lot's on hand is the
  sum of its movements. Movements aren't edited: a wrong one is undone by an
  opposite movement or a count. Signs, partner breweries for trades and
  loans, and the below-zero refusal are the context's rules.

  D67 §8.1: every movement names its location (`location_id`, required); a
  lot's on hand at a location is the sum of its movements there. `moved`
  rows come in pairs (out of one location, into another, same date and
  note) and net to 0 on the lot.
  """
  use Ecto.Schema
  import Ecto.Changeset
  import RockcutApi.Brewing.Ranges

  @kinds ~w(opening received used traded_out traded_in loaned_out loaned_in count moved)

  schema "inventory_movements" do
    field :kind, :string
    field :quantity, :decimal
    field :occurred_on, :date
    field :note, :string
    # D61 §3.4: a Received movement from an order carries its cost per unit.
    field :unit_cost, :decimal

    belongs_to :lot, RockcutApi.Brewing.IngredientLot
    belongs_to :partner, RockcutApi.Ingredients.Party, foreign_key: :partner_party_id
    belongs_to :entered_by, RockcutApi.Accounts.User
    belongs_to :purchase_order_line, RockcutApi.Ingredients.PurchaseOrderLine
    # D64 §4.6: the batch a pitch of purchased yeast went into (D63: every brew-day draw).
    belongs_to :batch, RockcutApi.Brewing.Batch
    # D67 §8.1: where the stock went in or came out.
    belongs_to :location, RockcutApi.Ingredients.StockLocation
    # D66 §5.3: the brew-day check-off that wrote it, and the device it was
    # entered on (beside `entered_by`, the person).
    belongs_to :brew_turn_check, RockcutApi.Production.BrewTurnCheck
    belongs_to :entered_on_device, RockcutApi.Accounts.User
    # D66 Stop 4 (§7.1): the turn's pitch of purchased yeast that wrote it.
    belongs_to :brew_turn_pitch, RockcutApi.Production.BrewTurnPitch
    # D69 §5.2: the fermentation check-off (dry hop or fermenter line) that wrote it.
    belongs_to :fermentation_check, RockcutApi.Fermentation.Check

    timestamps(type: :utc_datetime)
  end

  def kinds, do: @kinds

  def changeset(movement, attrs) do
    movement
    |> cast(attrs, [
      :lot_id,
      :kind,
      :quantity,
      :occurred_on,
      :partner_party_id,
      :note,
      :entered_by_id,
      :purchase_order_line_id,
      :unit_cost,
      :batch_id,
      :location_id,
      :brew_turn_check_id,
      :entered_on_device_id,
      :brew_turn_pitch_id,
      :fermentation_check_id
    ])
    |> validate_required([:lot_id, :kind, :quantity, :occurred_on, :location_id])
    |> validate_inclusion(:kind, @kinds)
    |> validate_range(:quantity, -1_000_000, 1_000_000)
    |> validate_range(:unit_cost, 0, 100_000)
    |> foreign_key_constraint(:lot_id)
    |> foreign_key_constraint(:partner_party_id)
    |> foreign_key_constraint(:purchase_order_line_id)
    |> foreign_key_constraint(:batch_id)
    |> foreign_key_constraint(:location_id)
    |> RockcutApi.Changeset.validate_parents([
      :location_id,
      :lot_id,
      :partner_party_id,
      :entered_by_id,
      :purchase_order_line_id,
      :batch_id,
      :brew_turn_check_id,
      :entered_on_device_id,
      :brew_turn_pitch_id,
      :fermentation_check_id
    ])
  end
end
