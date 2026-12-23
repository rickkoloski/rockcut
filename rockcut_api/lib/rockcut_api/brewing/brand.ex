defmodule RockcutApi.Brewing.Brand do
  use Ecto.Schema
  import Ecto.Changeset
  import RockcutApi.Brewing.Ranges

  schema "brands" do
    field :name, :string
    field :style, :string
    field :description, :string
    field :target_abv, :decimal
    field :target_ibu, :decimal
    field :target_srm, :decimal
    # D72 Stop 6e §3: the Effective OG target, °P.
    field :target_eog, :decimal
    field :status, :string, default: "active"
    # D68 §4.5: attenuation (may pass 100), overrides, the default template.
    field :attenuation_low_pct, :decimal
    field :attenuation_typical_pct, :decimal
    field :attenuation_high_pct, :decimal
    field :knockout_temp_f, :decimal
    field :whirlpool_min, :integer
    field :hop_stand_min, :integer

    belongs_to :category, RockcutApi.Brewing.BrandCategory
    belongs_to :process_template, RockcutApi.Production.Template
    has_many :recipes, RockcutApi.Recipes.Recipe
    has_many :batches, RockcutApi.Brewing.Batch

    timestamps(type: :utc_datetime)
  end

  @valid_statuses ~w(active seasonal retired)

  @attenuation [:attenuation_low_pct, :attenuation_typical_pct, :attenuation_high_pct]

  def changeset(brand, attrs) do
    brand
    |> cast(attrs, [
      :name,
      :style,
      :description,
      :target_abv,
      :target_ibu,
      :target_srm,
      :target_eog,
      :status,
      :category_id,
      :knockout_temp_f,
      :whirlpool_min,
      :hop_stand_min,
      :process_template_id
      | @attenuation
    ])
    |> validate_required([:name, :category_id])
    |> validate_inclusion(:status, @valid_statuses)
    |> validate_range(:target_abv, 0, 100)
    |> validate_range(:target_ibu, 0, 300)
    |> validate_range(:target_srm, 0, 200)
    # D72 Stop 6e §3: °P; 40 °P (SG 1.179) is past any beer's.
    |> validate_range(:target_eog, 0, 40)
    |> validate_range(@attenuation, 0, 150)
    |> validate_places(@attenuation, 1)
    |> validate_attenuation_order()
    |> validate_range(:knockout_temp_f, 32, 100)
    |> validate_places(:knockout_temp_f, 1)
    |> validate_range([:whirlpool_min, :hop_stand_min], 0, 600)
    |> unique_constraint(:name)
    |> foreign_key_constraint(:category_id)
    |> foreign_key_constraint(:process_template_id)
    |> RockcutApi.Changeset.validate_parents([:category_id, :process_template_id])
    |> validate_active_template()
  end

  # D68 Stop 2: a brand's default process template is an active one.
  defp validate_active_template(changeset) do
    validate_change(changeset, :process_template_id, fn _, id ->
      case RockcutApi.Repo.get(RockcutApi.Production.Template, id) do
        %{retired_at: nil} -> []
        nil -> []
        _ -> [process_template_id: "must be an active process template"]
      end
    end)
  end

  # Low ≤ typical ≤ high, where given.
  defp validate_attenuation_order(changeset) do
    [low, typical, high] = Enum.map(@attenuation, &get_field(changeset, &1))

    pairs = [
      {low, typical, :attenuation_low_pct},
      {typical, high, :attenuation_high_pct},
      {low, high, :attenuation_high_pct}
    ]

    Enum.reduce(pairs, changeset, fn
      {%Decimal{} = a, %Decimal{} = b, field}, cs ->
        if Decimal.gt?(a, b) and not Keyword.has_key?(cs.errors, field),
          do: add_error(cs, field, "Attenuation must be low ≤ typical ≤ high"),
          else: cs

      _, cs ->
        cs
    end)
  end
end
