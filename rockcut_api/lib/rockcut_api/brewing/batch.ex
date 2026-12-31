defmodule RockcutApi.Brewing.Batch do
  use Ecto.Schema
  import Ecto.Changeset
  require Ecto.Query

  schema "batches" do
    field :batch_number, :string
    field :status, :string, default: "planned"

    # Blended actuals (measured in fermenter after all turns)
    field :actual_og, :decimal
    field :actual_fg, :decimal
    field :actual_abv, :decimal
    field :actual_volume, :decimal

    # Fermentation
    field :ferm_start_date, :date
    field :ferm_end_date, :date
    field :ferm_temp, :decimal

    # Packaging
    field :package_date, :date
    field :package_type, :string

    # Tasting
    field :rating, :integer
    field :tasting_notes, :string
    field :notes, :string

    # D47 production schedule (spec §3.5). A scheduled batch has vessels; a
    # planned one has no number yet (its P-number is computed).
    field :volume_bbl, :decimal
    field :brew_two_days, :boolean, default: false
    # D48: a split's part (spec §3.11), numbered 1…n under its parent.
    field :part_number, :integer
    # D48 DEV QA fix cycle 4: the part that stays in the parent's tank (X1,
    # X2), and on the parent its links into and out of the moved steps (X3).
    field :split_stays, :boolean, default: false
    field :split_links, :map
    # D49 §3.12b: pencilled in, not scheduled yet (only while planned; a
    # split's parts carry their parent's value).
    field :pencilled, :boolean, default: false
    # D67 §4.1: the recipe version it will brew, its turns (1–3) and, brewed
    # over two days, the turns on day 1 (nil: the default split). Set through
    # `Production.BatchRecipe` only (never cast here); none on a split's part.
    field :turns, :integer
    field :day_one_turns, :integer
    # D67 QA gap 8: the batch dialog's writes send it back (`Batches.check_version/2`).
    field :lock_version, :integer, default: 1
    # D69 §6.3 (decisions 8, 9, L12): the brewer's FG (°P) and the ABV it
    # saved, as typed, when, who, on which device, a note. Set through
    # `Fermentation.Fg` only (never cast here); its history is `batch_events`.
    field :fg_plato, :decimal
    field :fg_abv, :decimal
    field :fg_typed_unit, :string
    field :fg_typed_text, :string
    field :fg_set_at, :utc_datetime
    field :fg_note, :string
    # D73 §5: the ABV a brewer recorded, and the listed ABV saved at packaging
    # or by a brewer (`listed_abv_source` "packaged" / "brewer";
    # `listed_abv_actual`: the actual ABV then). Set through
    # `Fermentation.Abv` only (never cast here); their history is `batch_events`.
    field :recorded_abv, :decimal
    field :recorded_abv_note, :string
    field :recorded_abv_at, :utc_datetime
    field :listed_abv, :decimal
    field :listed_abv_source, :string
    field :listed_abv_actual, :decimal
    field :listed_abv_note, :string
    field :listed_abv_at, :utc_datetime

    belongs_to :recorded_abv_by, RockcutApi.Accounts.User
    belongs_to :recorded_abv_device, RockcutApi.Accounts.User
    belongs_to :listed_abv_by, RockcutApi.Accounts.User
    belongs_to :listed_abv_device, RockcutApi.Accounts.User
    belongs_to :fg_reading, RockcutApi.Fermentation.Reading
    belongs_to :fg_set_by, RockcutApi.Accounts.User
    belongs_to :fg_device, RockcutApi.Accounts.User
    belongs_to :brand, RockcutApi.Brewing.Brand
    belongs_to :template, RockcutApi.Production.Template
    belongs_to :split_parent, RockcutApi.Brewing.Batch
    belongs_to :recipe_version, RockcutApi.Recipes.Version
    # D72 §7.1 (decisions 22–24): the one planned pitch source, a brink or a
    # yeast lot, or none (`batches_one_planned_source`: at most one). Set
    # through `planned_source_changeset/2` only (`Production.PlannedPitch`).
    belongs_to :planned_yeast_brink, RockcutApi.Yeast.Brink
    belongs_to :planned_yeast_lot, RockcutApi.Brewing.IngredientLot
    has_many :vessels, RockcutApi.Production.BatchVessel
    has_many :steps, RockcutApi.Production.Step
    has_many :brew_turns, RockcutApi.Brewing.BrewTurn
    has_many :log_entries, RockcutApi.Brewing.BatchLogEntry

    timestamps(type: :utc_datetime)
  end

  @valid_statuses ~w(planned brewing fermenting conditioning completed dumped)
  @valid_package_types ~w(keg bottle can)

  @rating "must be a whole number from 1 to 5"

  # D66 Stop 0 (4989): a value that isn't a number (a cast error) says the
  # field's range, as an out-of-range one does, never "is invalid".
  @ranges %{rating: @rating}

  # D69 Stop 6 (§9, decision 34, L16): Edit Batch's seven typed fields come
  # from the turns, Set FG and the Gantt now. They're never cast; a request
  # that would change one is refused with a sentence (422). An old cached UI
  # may still echo them on save until it reloads (D45): the stored value
  # sent back, or null over null, passes.
  @from_turns "comes from the turns' knockout readings now (the Fermentation screen's OG ledger), so it can't be typed here."
  @from_fg "comes from Set FG on the Fermentation screen now, so it can't be typed here."
  @from_abv "comes from Set FG or Record actual on the Fermentation screen now, so it can't be typed here."
  @from_gantt "comes from the Gantt now (Brew day, the phases and the Set temp steps), so it can't be typed here."
  @typed %{
    actual_og: {"Actual OG", @from_turns},
    actual_volume: {"Actual Volume", @from_turns},
    actual_fg: {"Actual FG", @from_fg},
    actual_abv: {"Actual ABV", @from_abv},
    ferm_start_date: {"Ferm Start Date", @from_gantt},
    ferm_end_date: {"Ferm End Date", @from_gantt},
    ferm_temp: {"Ferm Temp", @from_gantt}
  }

  @doc "D69 Stop 6: the seven fields Edit Batch no longer takes (L16), in the old dialog's order."
  def typed_fields, do: typed_order()

  defp typed_order,
    do: ~w(actual_og actual_fg actual_abv actual_volume ferm_start_date ferm_end_date ferm_temp)a

  def changeset(batch, attrs) do
    batch
    |> cast(attrs, [
      :brand_id,
      :batch_number,
      :status,
      :package_date,
      :package_type,
      :rating,
      :tasting_notes,
      :notes
    ])
    |> validate_required([:brand_id])
    |> validate_number_unless_planned()
    |> validate_inclusion(:status, @valid_statuses)
    |> validate_inclusion(:package_type, @valid_package_types)
    |> range_messages()
    |> validate_number(:rating,
      greater_than_or_equal_to: 1,
      less_than_or_equal_to: 5,
      message: @rating
    )
    |> refuse_typed(attrs)
    |> unique_constraint(:batch_number, name: :batches_lower_batch_number_index)
    |> foreign_key_constraint(:brand_id)
    |> RockcutApi.Changeset.validate_parents([:brand_id])
  end

  @both_sources "Pick a brink or a lot as the planned pitch source, not both."
  @not_yeast "Pick a yeast lot (bricks or pitchables) as the planned pitch source."

  @doc """
  D72 §7.1: the planned pitch source, `planned_yeast_brink_id` or
  `planned_yeast_lot_id` (or neither). Both given is a 422 sentence; a lot
  must be a yeast lot (bricks or pitchables); a missing brink or lot is
  "does not exist".
  """
  def planned_source_changeset(batch, attrs) do
    batch
    |> cast(attrs, [:planned_yeast_brink_id, :planned_yeast_lot_id])
    |> then(fn cs ->
      if get_field(cs, :planned_yeast_brink_id) && get_field(cs, :planned_yeast_lot_id),
        do: add_error(cs, :base, @both_sources),
        else: cs
    end)
    |> RockcutApi.Changeset.validate_parents([:planned_yeast_brink_id, :planned_yeast_lot_id])
    |> validate_yeast_lot()
    |> check_constraint(:base, name: :batches_one_planned_source, message: @both_sources)
    |> foreign_key_constraint(:planned_yeast_brink_id)
    |> foreign_key_constraint(:planned_yeast_lot_id)
  end

  defp validate_yeast_lot(cs) do
    with {:ok, id} when not is_nil(id) <- fetch_change(cs, :planned_yeast_lot_id),
         false <- Keyword.has_key?(cs.errors, :planned_yeast_lot_id) do
      yeast = RockcutApi.Ingredients.Catalog.category_ids(["yeast"])

      ok? =
        RockcutApi.Repo.exists?(
          Ecto.Query.from(l in RockcutApi.Brewing.IngredientLot,
            join: p in assoc(l, :product),
            join: i in assoc(p, :ingredient),
            where: l.id == ^id and i.category_id in ^yeast
          )
        )

      if ok?, do: cs, else: add_error(cs, :planned_yeast_lot_id, @not_yeast)
    else
      _ -> cs
    end
  end

  # The sentence is the whole record's (`base`): it names its field.
  defp refuse_typed(changeset, attrs) when is_map(attrs) do
    @typed
    |> Enum.sort_by(fn {f, _} -> Enum.find_index(typed_order(), &(&1 == f)) end)
    |> Enum.reduce(changeset, fn {field, {label, sentence}}, cs ->
      case fetch_attr(attrs, field) do
        :error ->
          cs

        {:ok, value} ->
          if same?(field, value, Map.get(cs.data, field)),
            do: cs,
            else: add_error(cs, :base, "#{label} #{sentence}")
      end
    end)
  end

  defp refuse_typed(changeset, _attrs), do: changeset

  defp fetch_attr(attrs, field) do
    case Map.fetch(attrs, field) do
      {:ok, v} -> {:ok, v}
      :error -> Map.fetch(attrs, Atom.to_string(field))
    end
  end

  # The value sent equals the stored one (blank is null; "1.050" is 1.05).
  defp same?(field, value, stored) do
    value = if is_binary(value) and String.trim(value) == "", do: nil, else: value
    type = __schema__(:type, field)

    case Ecto.Type.cast(type, value) do
      {:ok, cast} -> Ecto.Type.equal?(type, cast, stored)
      _ -> false
    end
  end

  defp range_messages(changeset) do
    errors =
      Enum.map(changeset.errors, fn
        {field, {_, opts}} = e ->
          if opts[:validation] == :cast and Map.has_key?(@ranges, field),
            do: {field, {@ranges[field], opts}},
            else: e
      end)

    %{changeset | errors: errors}
  end

  # D47: only a planned batch may be without a number. 6285 (D67 Stop 0): a
  # split's part never has one of its own (it reads "#40.1"), whatever its status.
  defp validate_number_unless_planned(changeset) do
    cond do
      get_field(changeset, :split_parent_id) ->
        changeset

      get_field(changeset, :status) == "planned" ->
        changeset

      true ->
        validate_required(changeset, [:batch_number],
          message: "A brewed batch needs a batch number."
        )
    end
  end
end
