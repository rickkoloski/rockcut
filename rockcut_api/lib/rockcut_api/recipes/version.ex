defmodule RockcutApi.Recipes.Version do
  @moduledoc """
  D68 spec §4.1–4.2: one version of a recipe (UDM Engineering Change). A
  **draft** has a `name` ("Draft 1", "Citra short"; unique within the
  recipe ignoring case) and no number; a **published** version has
  `major.minor` and never changes. D67 §9.2: a published version keeps its
  draft's name (none when it was a default "Draft n"), names are unique
  per recipe across drafts and published versions, and any version can be
  renamed (`name_changeset/2`). `based_on_version_id` is
  the version a draft was copied from. `lock_version` guards every draft
  write (Stop 2). Publishing is `RockcutApi.Recipes.publish/3`.

  The version's own values (§4.2) are below; evaporation, boil temperature,
  pellet factor, hop stand temperature and source water are the Brewery
  settings'. `knockout_temp_f`, `whirlpool_min` and `hop_stand_min` override
  the brand's (blank: the brand's, then its category's or the settings').
  """
  use Ecto.Schema
  import Ecto.Changeset
  import RockcutApi.Brewing.Ranges

  schema "recipe_versions" do
    field :major, :integer
    field :minor, :integer
    field :status, :string, default: "draft"
    field :name, :string
    field :published_at, :utc_datetime
    field :lock_version, :integer, default: 1
    field :target_yield_bbl, :decimal
    field :fermenter_loss_bbl, :decimal
    field :water_to_fermenter_bbl, :decimal, default: Decimal.new(0)
    field :kettle_loss_bbl, :decimal
    field :mash_efficiency_pct, :decimal
    field :boil_min, :integer
    field :ferm_temp_f, :decimal
    field :knockout_temp_f, :decimal
    field :whirlpool_min, :integer
    field :hop_stand_min, :integer
    field :notes, :string

    belongs_to :recipe, RockcutApi.Recipes.Recipe
    belongs_to :based_on, __MODULE__, foreign_key: :based_on_version_id
    belongs_to :published_by, RockcutApi.Accounts.User
    # D68 Stop 2: who last changed it ("last changed by").
    belongs_to :updated_by, RockcutApi.Accounts.User
    has_many :lines, RockcutApi.Recipes.Line
    has_many :steps, RockcutApi.Recipes.Step
    has_many :salts, RockcutApi.Recipes.Salt

    timestamps(type: :utc_datetime)
  end

  @values ~w(target_yield_bbl fermenter_loss_bbl water_to_fermenter_bbl kettle_loss_bbl
             mash_efficiency_pct boil_min ferm_temp_f knockout_temp_f whirlpool_min
             hop_stand_min notes)a

  @doc "The version's own values (§4.2) that a draft write may change."
  def values, do: @values

  @doc "A draft's name and values. A published version is never changed through this."
  def changeset(version, attrs) do
    version
    |> cast(attrs, [:recipe_id, :name, :based_on_version_id | @values])
    |> update_change(:name, &String.trim/1)
    |> validate_required([
      :recipe_id,
      :name,
      :target_yield_bbl,
      :fermenter_loss_bbl,
      :kettle_loss_bbl,
      :mash_efficiency_pct,
      :boil_min
    ])
    |> validate_length(:name, max: 60)
    |> validate_positive_up_to(:target_yield_bbl, 100)
    |> validate_range([:fermenter_loss_bbl, :water_to_fermenter_bbl, :kettle_loss_bbl], 0, 20)
    |> validate_positive_up_to(:mash_efficiency_pct, 100)
    |> validate_range(:boil_min, 0, 600)
    |> validate_range([:ferm_temp_f, :knockout_temp_f], 32, 212)
    |> validate_range([:whirlpool_min, :hop_stand_min], 0, 600)
    |> validate_places(
      [:target_yield_bbl, :fermenter_loss_bbl, :water_to_fermenter_bbl, :kettle_loss_bbl],
      2
    )
    |> validate_places([:mash_efficiency_pct, :ferm_temp_f, :knockout_temp_f], 1)
    |> validate_length(:notes, max: 10_000)
    |> unique_name()
    |> foreign_key_constraint(:recipe_id)
    |> RockcutApi.Changeset.validate_parents([:recipe_id, :based_on_version_id])
  end

  @name_taken "This recipe already has a version with that name"
  def name_taken, do: @name_taken

  @doc """
  D67 §9.2: any version's name. A draft needs one; a published version's
  may be cleared (blank is no name).
  """
  def name_changeset(version, attrs) do
    version
    |> cast(attrs, [:name], empty_values: [])
    |> update_change(:name, fn
      nil -> nil
      name -> if String.trim(name) == "", do: nil, else: String.trim(name)
    end)
    |> then(fn cs ->
      if version.status == "draft", do: validate_required(cs, [:name]), else: cs
    end)
    |> validate_length(:name, max: 60)
    |> unique_name()
  end

  defp unique_name(cs),
    do:
      unique_constraint(cs, :name,
        name: :recipe_versions_recipe_id_lower_name_index,
        message: @name_taken
      )

  @doc "\"1.2\" for a published version, the draft's name for a draft."
  def label(%__MODULE__{status: "published", major: major, minor: minor}), do: "#{major}.#{minor}"
  def label(%__MODULE__{name: name}), do: name

  @doc """
  D67 §9.2: the label people read: "1.2 · Citra short" for a published
  version with a name, "1.2" without one, the name for a draft.
  """
  def display_label(%__MODULE__{status: "published", name: name} = v)
      when is_binary(name) and name != "",
      do: "#{label(v)} · #{name}"

  def display_label(%__MODULE__{} = v), do: label(v)
end
