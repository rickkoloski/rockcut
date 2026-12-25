defmodule RockcutApi.Recipes do
  @moduledoc """
  D68: recipes, their versions (drafts and published), lines, steps and
  salts (spec §4). The numbers are `Recipes.Calc`'s, from `Recipes.CalcInput`.
  Who may do what is `Authz`'s (`:recipes`); the controllers ask.

  **Draft writes** (Stop 2): every change to a draft names the
  `lock_version` its screen opened. It is checked, the change made, the
  app-kept steps rewritten and the version's `lock_version` bumped in one
  `BEGIN IMMEDIATE` transaction. Answers:

    * `{:ok, version}`;
    * `{:error, {:stale, version_id}}`: someone changed it since (409 with
      the current draft);
    * `{:error, {:invalid, errors}}` or `{:error, changeset}`: a refusal
      (422), including a published version ("Version 1.0 is published. Make
      a new draft to change it.");
    * `{:error, :not_found}`.

  **App-kept steps** (spec §4.4, §2.31): `boil` (boil minutes at the boil
  temperature), then with a hop stand line `hop_stand` (the cooling minutes,
  at the hop stand temperature) and `whirlpool` (the hop stand's whirl +
  rest, at the hop stand temperature), else `whirlpool` (the whirlpool's
  whirl + rest at the boil temperature). Rest minutes: the version's
  override, then the brand's, then the settings'. They sit after the mash
  steps (positions from 1000) and are rewritten whenever they'd differ.

  **"Version in use"** (lead decisions 1) is the recipe's latest published
  version.
  """
  import Ecto.Query

  alias Ecto.Changeset
  alias RockcutApi.{BrewerySettings, Repo}
  alias RockcutApi.Accounts.User
  alias RockcutApi.Brewing.{Brand, IngredientLot}
  alias RockcutApi.Ingredients.{Catalog, Product, Products}

  alias RockcutApi.Recipes.{
    Amount,
    Calc,
    CalcInput,
    Line,
    Note,
    Recipe,
    RemovedLines,
    Salt,
    Step,
    Version
  }

  @changed "Someone else changed this draft. Here is the current one."
  # D68 Stop 7 (gap 17): a retired recipe is read only until it's put back.
  @retired "This recipe is retired. Put it back in use to change it."
  # Gap 3: clearing an amount isn't how a line goes.
  @empty_amount "Enter an amount. To remove the line, use ✕."
  @kept_from 1000

  def stale_message, do: @changed
  def retired_message, do: @retired
  def empty_amount_message, do: @empty_amount

  defp refuse_if_retired!(recipe_id) do
    if Repo.exists?(from(r in Recipe, where: r.id == ^recipe_id and r.status == "retired")),
      do: Repo.rollback({:invalid, %{base: [@retired]}})
  end

  @doc "Every number in spec §5 for a version (an id or a `%Version{}`)."
  def calc(version), do: version |> CalcInput.build() |> Calc.calculate()

  ## Recipes

  @doc """
  The recipes (of `brand_id` when given), by brand name then position:
  `[%{recipe, in_use, published, drafts, last_changed_at}]`. `in_use` is
  the latest published version or nil; `published` every published version,
  newest first; `drafts` how many drafts it has.
  """
  def list_recipes(params \\ %{}) do
    recipes =
      Recipe
      |> then(fn q ->
        case params["brand_id"] do
          nil -> q
          "" -> q
          id -> where(q, [r], r.brand_id == ^id)
        end
      end)
      |> join(:inner, [r], b in assoc(r, :brand))
      |> order_by([r, b], [b.name, r.position, r.id])
      |> preload([r, b], brand: b)
      |> Repo.all()

    versions =
      from(v in Version, where: v.recipe_id in ^Enum.map(recipes, & &1.id))
      |> Repo.all()
      |> Enum.group_by(& &1.recipe_id)

    Enum.map(recipes, fn r ->
      vs = Map.get(versions, r.id, [])

      %{
        recipe: r,
        in_use: in_use(vs),
        # D67 §4.2: the batch dialogs' Recipe picker (newest first, no drafts).
        published:
          vs
          |> Enum.filter(&(&1.status == "published"))
          |> Enum.sort_by(&{&1.major, &1.minor}, :desc),
        drafts: Enum.count(vs, &(&1.status == "draft")),
        last_changed_at: Enum.max([r.updated_at | Enum.map(vs, & &1.updated_at)], DateTime)
      }
    end)
  end

  @doc "A recipe with its brand and versions (drafts first, then published newest first); nil when missing."
  def get_recipe(id) do
    case Repo.get(Recipe, id) do
      nil ->
        nil

      r ->
        r =
          Repo.preload(r, [
            :brand,
            versions: [:based_on, :updated_by, :published_by],
            notes: from(n in Note, order_by: [desc: n.inserted_at, desc: n.id])
          ])

        %{r | versions: sort_versions(r.versions)}
    end
  end

  defp sort_versions(versions) do
    {drafts, published} = Enum.split_with(versions, &(&1.status == "draft"))

    Enum.sort_by(drafts, &{&1.updated_at, &1.id}, :desc) ++
      Enum.sort_by(published, &{&1.major, &1.minor}, :desc)
  end

  @doc """
  Stop 2 fixes (2): the nearest published version up the `based_on` chain
  of `version` (itself excluded): a draft copied from a draft copied from
  1.0 answers 1.0. nil when the chain reaches no published version (a
  blank recipe, or a base since discarded). A draft is stale when this
  isn't the recipe's latest published version.
  """
  def based_on_published(%Version{based_on_version_id: nil}), do: nil
  def based_on_published(%Version{based_on_version_id: id}), do: nearest_published(id, 0)

  defp nearest_published(_id, 100), do: nil

  defp nearest_published(id, depth) do
    case Repo.get(Version, id) do
      nil -> nil
      %Version{status: "published"} = v -> v
      %Version{based_on_version_id: nil} -> nil
      %Version{based_on_version_id: next} -> nearest_published(next, depth + 1)
    end
  end

  @doc "Stop 7c (gap 28): a recipe's name by id (a copy's base names its recipe)."
  def recipe_name(id), do: Repo.one(from(r in Recipe, where: r.id == ^id, select: r.name))

  @doc "The latest published version among `versions`, or nil."
  def in_use(versions) do
    versions
    |> Enum.filter(&(&1.status == "published"))
    |> Enum.max_by(&{&1.major, &1.minor}, fn -> nil end)
  end

  @doc """
  §6.1, §14 A5: a new recipe of `brand_id`, blank (one draft "Draft 1") or a
  copy of `from_version_id` (its draft based on that version). The name is
  the brand's for its first recipe, "<recipe> <x.y>" for a copy, else
  required; unique within the brand, ignoring case.
  """
  def create_recipe(attrs, %User{} = user) do
    Repo.transaction(
      fn ->
        brand =
          brand(attrs["brand_id"]) || Repo.rollback({:invalid, %{brand_id: ["does not exist"]}})

        source = source(attrs["from_version_id"])
        name = recipe_name(attrs["name"], brand, source)

        recipe =
          %Recipe{}
          |> Recipe.changeset(%{
            "brand_id" => brand.id,
            "name" => name,
            "position" => next_recipe_position(brand.id)
          })
          |> unique_name(brand.id, nil)
          |> insert_or_rollback()

        draft =
          case source do
            nil -> blank_draft(recipe, user)
            source -> copy_version!(source, recipe, "Draft 1", user)
          end

        sync_kept_steps!(draft)
        get_recipe(recipe.id)
      end,
      mode: :immediate
    )
  end

  defp brand(id) do
    case RockcutApi.Ids.parse(id) do
      nil -> nil
      id -> Repo.get(Brand, id)
    end
  end

  defp source(nil), do: nil

  defp source(id) do
    case RockcutApi.Ids.parse(id) && Repo.get(Version, RockcutApi.Ids.parse(id)) do
      nil -> Repo.rollback({:invalid, %{from_version_id: ["does not exist"]}})
      v -> Repo.preload(v, :recipe)
    end
  end

  defp recipe_name(name, brand, source) do
    case {blank(name), source} do
      {nil, %Version{} = v} ->
        "#{v.recipe.name} #{Version.label(v)}"

      {nil, nil} ->
        if Repo.exists?(from(r in Recipe, where: r.brand_id == ^brand.id)),
          do:
            Repo.rollback(
              {:invalid, %{name: ["#{brand.name} has a recipe already. Give this one a name."]}}
            ),
          else: brand.name

      {name, _} ->
        name
    end
  end

  defp next_recipe_position(brand_id),
    do:
      (Repo.one(from(r in Recipe, where: r.brand_id == ^brand_id, select: max(r.position))) || -1) +
        1

  @doc "§4.1: a recipe's name and status (in use / retired)."
  def update_recipe(%Recipe{} = recipe, attrs) do
    recipe
    |> Recipe.changeset(Map.take(attrs, ["name", "status"]))
    |> refuse_retired_rename()
    |> unique_name(recipe.brand_id, recipe.id)
    |> Repo.update()
    |> case do
      {:ok, r} -> {:ok, get_recipe(r.id)}
      error -> error
    end
  end

  # Stop 7b (gap 25): a retired recipe keeps its name until it's put back
  # in use (putting it back and renaming in one request is fine).
  defp refuse_retired_rename(cs) do
    if cs.data.status == "retired" and Changeset.get_field(cs, :status) == "retired" and
         Changeset.changed?(cs, :name),
       do: Changeset.add_error(cs, :base, @retired),
       else: cs
  end

  defp unique_name(%Changeset{valid?: false} = cs, _brand_id, _id), do: cs

  defp unique_name(cs, brand_id, id) do
    name = Changeset.get_field(cs, :name)

    taken =
      from(r in Recipe,
        where: r.brand_id == ^brand_id and fragment("lower(?)", r.name) == ^String.downcase(name)
      )
      |> then(fn q -> if id, do: where(q, [r], r.id != ^id), else: q end)
      |> Repo.exists?()

    if taken,
      do: Changeset.add_error(cs, :name, "This brand already has a recipe with that name"),
      else: cs
  end

  ## Versions

  @doc "A version with its recipe (and brand), lines, steps and salts; nil when missing."
  def get_version(id) do
    # D66 Stop 5: once per batch page (`ReadMemo`; no-op elsewhere).
    RockcutApi.ReadMemo.fetch({:version, RockcutApi.Ids.parse(id)}, fn ->
      case RockcutApi.Ids.parse(id) && Repo.get(Version, RockcutApi.Ids.parse(id)) do
        nil -> nil
        v -> preload_version(v)
      end
    end)
  end

  defp preload_version(v) do
    Repo.preload(
      v,
      [
        :based_on,
        :updated_by,
        :published_by,
        recipe: [brand: :category, versions: []],
        lines:
          {from(l in Line, order_by: [l.section, l.position, l.id]),
           [
             :ingredient,
             product: [:manufacturer, feature_values: :feature_type, ingredient: :category]
           ]},
        steps: from(s in Step, order_by: [s.position, s.id]),
        salts: {from(s in Salt, order_by: s.id), [:ingredient]}
      ],
      force: true
    )
  end

  @doc "§4.2: a draft's own values and its name."
  def update_version(id, attrs, user) do
    draft_write(id, attrs, user, fn v ->
      v
      |> Version.changeset(Map.take(attrs, ["name" | Enum.map(Version.values(), &to_string/1)]))
      |> unique_version_name(v.recipe_id, v.id)
      |> update_or_rollback()
    end)
  end

  # D67 §9.2: names are unique per recipe across drafts and published
  # versions, ignoring case (the index is the backstop).
  defp unique_version_name(%Changeset{valid?: false} = cs, _recipe_id, _id), do: cs

  defp unique_version_name(cs, recipe_id, id) do
    case Changeset.get_field(cs, :name) do
      nil ->
        cs

      name ->
        taken =
          from(v in Version,
            where:
              v.recipe_id == ^recipe_id and
                fragment("lower(?)", v.name) == ^String.downcase(name)
          )
          |> then(fn q -> if id, do: where(q, [v], v.id != ^id), else: q end)
          |> Repo.exists?()

        if taken, do: Changeset.add_error(cs, :name, Version.name_taken()), else: cs
    end
  end

  @doc """
  D67 §9.2: rename any version (a draft or a published one, used or not),
  as any Brewery member. A retired recipe's versions keep their names (as
  recipe names, D68 gap 25). A published version's name may be cleared; a
  draft's may not. No `lock_version`: the name isn't part of a draft's
  content, and an open editor keeps its place.

  `{:ok, version}`; `{:error, :not_found}`; `{:error, {:invalid, _}}` or
  `{:error, changeset}`.
  """
  def rename_version(id, attrs, %User{} = _user) do
    Repo.transaction(
      fn ->
        v = (RockcutApi.Ids.parse(id) && Repo.get(Version, id)) || Repo.rollback(:not_found)
        refuse_if_retired!(v.recipe_id)

        v
        |> Version.name_changeset(Map.take(attrs, ["name"]))
        |> unique_version_name(v.recipe_id, v.id)
        |> update_or_rollback()
      end,
      mode: :immediate
    )
  end

  @doc """
  §4.1: a new draft copied from any version (lines, steps, salts and
  values), named `name` or the first free "Draft n". No `lock_version`: it
  changes nothing that exists.
  """
  def new_draft(id, attrs, %User{} = user) do
    Repo.transaction(
      fn ->
        source = Repo.get(Version, id) || Repo.rollback(:not_found)
        source = Repo.preload(source, :recipe)
        refuse_if_retired!(source.recipe_id)
        name = blank(attrs["name"]) || next_draft_name(source.recipe_id)
        draft = copy_version!(source, source.recipe, name, user)
        sync_kept_steps!(draft)
        draft
      end,
      mode: :immediate
    )
  end

  @doc """
  D66 decision 20: a new draft of version `id` (as `new_draft/3`) with its
  bittering hop at `lb` (in the line's unit). The source version doesn't
  change. Refused with a sentence when the version has no bittering hop.
  D72 Stop 6b gap 18: `lots` (`%{line id of version id => lot id}`) are the
  lots the weight was sized for; the draft's copies of those lines prefer
  them, so its own calc reads on target.
  """
  def bittering_draft(id, lb, %User{} = user, lots \\ %{}) do
    Repo.transaction(
      fn ->
        lb =
          case lb do
            n when is_number(n) and n >= 0 ->
              n * 1.0

            t when is_binary(t) ->
              case Float.parse(String.trim(t)) do
                {n, ""} when n >= 0 -> n
                _ -> Repo.rollback({:invalid, %{lb: ["Enter the lb as a number."]}})
              end

            _ ->
              Repo.rollback({:invalid, %{lb: ["Enter the lb as a number."]}})
          end

        draft =
          case new_draft(id, %{}, user) do
            {:ok, draft} -> draft
            {:error, reason} -> Repo.rollback(reason)
          end

        line =
          Repo.one(from(l in Line, where: l.version_id == ^draft.id and l.bittering == true)) ||
            Repo.rollback({:invalid, %{base: ["This recipe has no bittering hop."]}})

        amount =
          (Calc.convert(lb, "lb", line.unit || "lb") || lb)
          |> Decimal.from_float()
          |> Decimal.round(2)

        line
        |> Changeset.change(
          amount: amount,
          amount_text: Decimal.to_string(Decimal.normalize(amount), :normal)
        )
        |> Repo.update!()

        prefer_lots!(id, draft.id, lots)
        draft
      end,
      mode: :immediate
    )
  end

  # The draft's lines are copied in the source's id order (`copy_version!`).
  defp prefer_lots!(_source_id, _draft_id, lots) when map_size(lots) == 0, do: :ok

  defp prefer_lots!(source_id, draft_id, lots) do
    ids = fn vid ->
      Repo.all(from(l in Line, where: l.version_id == ^vid, order_by: l.id, select: l.id))
    end

    for {from, to} <- Enum.zip(ids.(source_id), ids.(draft_id)), lot = lots[from] do
      from(l in Line, where: l.id == ^to) |> Repo.update_all(set: [preferred_lot_id: lot])
    end

    :ok
  end

  @doc "The first \"Draft n\" (n from 1) no version of the recipe has (D67: names span published ones)."
  def next_draft_name(recipe_id) do
    names =
      from(v in Version,
        where: v.recipe_id == ^recipe_id and not is_nil(v.name),
        select: fragment("lower(?)", v.name)
      )
      |> Repo.all()
      |> MapSet.new()

    n = Enum.find(Stream.iterate(1, &(&1 + 1)), &(not MapSet.member?(names, "draft #{&1}")))
    "Draft #{n}"
  end

  defp blank_draft(recipe, user) do
    s = BrewerySettings.get()

    draft =
      %Version{}
      |> Version.changeset(%{
        "recipe_id" => recipe.id,
        "name" => "Draft 1",
        "target_yield_bbl" => "7",
        "fermenter_loss_bbl" => s.fermenter_loss_bbl,
        "kettle_loss_bbl" => s.kettle_loss_bbl,
        "water_to_fermenter_bbl" => "0",
        "mash_efficiency_pct" => "75",
        "boil_min" => 60
      })
      |> Changeset.put_change(:updated_by_id, user.id)
      |> insert_or_rollback()

    # §2.26: the mash starts with a rest, vorlauf and lauter at the settings' minutes.
    for {type, minutes, i} <- [
          {"infusion_rest", s.mash_rest_min, 0},
          {"vorlauf", s.vorlauf_min, 1},
          {"lauter", s.lauter_min, 2}
        ] do
      %Step{}
      |> Step.changeset(%{
        "version_id" => draft.id,
        "type" => type,
        "minutes" => minutes,
        "position" => i
      })
      |> insert_or_rollback()
    end

    draft
  end

  @doc """
  D66 §4.2 (Make a draft recipe from this batch): a new draft of `source`'s
  recipe named `name` (the first free "Draft n" when blank), with `source`'s
  values and the given `rows` (`%{lines:, steps:, salts:}`, maps with the
  line, step and salt fields) in place of its own, based on `source`. Inside
  the caller's transaction; the kept steps follow (`sync_kept_steps!/1`).
  """
  def draft_from_rows!(%Version{} = source, name, %User{} = user, rows) do
    source = Repo.preload(source, :recipe)
    refuse_if_retired!(source.recipe_id)
    name = blank(name) || next_draft_name(source.recipe_id)

    draft =
      copy_version!(
        %{source | lines: rows.lines, steps: rows.steps, salts: rows.salts},
        source.recipe,
        name,
        user
      )

    sync_kept_steps!(draft)
    draft
  end

  defp copy_version!(source, recipe, name, user) do
    source = Repo.preload(source, [:lines, :steps, :salts])

    values =
      source
      |> Map.take(Version.values())
      |> Map.new(fn {k, v} -> {to_string(k), v} end)

    draft =
      %Version{}
      |> Version.changeset(
        Map.merge(values, %{
          "recipe_id" => recipe.id,
          "name" => name,
          "based_on_version_id" => source.id
        })
      )
      |> unique_version_name(recipe.id, nil)
      |> Changeset.put_change(:updated_by_id, user.id)
      |> insert_or_rollback()

    copy = fn rows, schema, fields ->
      now = DateTime.utc_now(:second)

      entries =
        for row <- rows,
            do:
              row
              |> Map.take(fields)
              |> Map.merge(%{version_id: draft.id, inserted_at: now, updated_at: now})

      if entries != [], do: Repo.insert_all(schema, entries)
    end

    # Copied in id order: `prefer_lots!/3` pairs the copies with their sources by it.
    copy.(
      Enum.sort_by(source.lines, &(Map.get(&1, :id) || 0)),
      Line,
      ~w(section position product_id ingredient_id form amount unit
      amount_text use minutes day note bittering auto pitch_rate preferred_lot_id)a
    )

    copy.(source.steps, Step, ~w(position type temp_f minutes note)a)
    copy.(source.salts, Salt, ~w(ingredient_id mash_oz lauter_oz kettle_oz)a)
    draft
  end

  @doc """
  §4.1: publish a draft as `"minor"` or `"major"`, as `user`. The number is
  taken at that moment from the recipe's highest published x.y: x.(y+1) or
  (x+1).0; a recipe's first is 1.0 either way. It's read and written in one
  `BEGIN IMMEDIATE` transaction, so two publishes at once take different
  numbers. D67 §9.2: the draft's name stays on the published version,
  unless it's a default "Draft n" (that name only says it was a draft); the
  other drafts stay drafts. With `lock_version` (the API always sends it) a
  stale draft is `{:error, {:stale, id}}`.

  Numbers come from the highest **existing** published version, so after
  `delete_published/2` removes the latest its number is taken again, and
  removing an older one leaves a gap (D67 §9.3, L14).

  `{:ok, version}`; `{:error, :not_found}`; `{:error, {:invalid, errors}}`
  for a published version or another kind.
  """
  def publish(version_id, kind, %User{} = user, lock_version \\ :any) do
    Repo.transaction(
      fn ->
        with {:ok, kind} <- kind(kind),
             %Version{status: "draft"} = draft <- Repo.get(Version, version_id) do
          refuse_if_retired!(draft.recipe_id)

          if lock_version != :any and draft.lock_version != lock_version,
            do: Repo.rollback({:stale, draft.id})

          {major, minor} = next_number(draft.recipe_id, kind)

          draft
          |> Changeset.change(
            status: "published",
            major: major,
            minor: minor,
            name: published_name(draft.name),
            published_at: DateTime.utc_now(:second),
            published_by_id: user.id,
            updated_by_id: user.id,
            lock_version: draft.lock_version + 1
          )
          |> Repo.update!()
        else
          nil -> Repo.rollback(:not_found)
          %Version{} = v -> Repo.rollback({:invalid, %{base: [published(v)]}})
          {:error, errors} -> Repo.rollback({:invalid, errors})
        end
      end,
      mode: :immediate
    )
  end

  defp published_name(name) do
    if name && !Regex.match?(~r/\Adraft \d+\z/i, name), do: name
  end

  defp kind(kind) when kind in ["minor", "major"], do: {:ok, kind}
  defp kind(_), do: {:error, %{kind: ["must be minor or major"]}}

  @doc "The number a `kind` publish takes now in `recipe_id`."
  def next_number(recipe_id, kind) do
    highest =
      from(v in Version,
        where: v.recipe_id == ^recipe_id and v.status == "published",
        order_by: [desc: v.major, desc: v.minor],
        limit: 1,
        select: {v.major, v.minor}
      )
      |> Repo.one()

    case {highest, kind} do
      {nil, _} -> {1, 0}
      {{major, minor}, "minor"} -> {major, minor + 1}
      {{major, _}, "major"} -> {major + 1, 0}
    end
  end

  @doc """
  §4.1: discard a draft. Lead decisions 3: a recipe that has never been
  published keeps its only version ("Retire the recipe instead").
  """
  def discard(id, attrs, user) do
    draft_write(id, attrs, user, fn v ->
      others = Repo.aggregate(from(x in Version, where: x.recipe_id == ^v.recipe_id), :count) - 1

      published =
        Repo.exists?(
          from(x in Version, where: x.recipe_id == ^v.recipe_id and x.status == "published")
        )

      if others == 0 and not published,
        do:
          Repo.rollback(
            {:invalid,
             %{
               base: [
                 "This recipe has no published version yet. Retire the recipe instead."
               ]
             }}
          )

      # D67 QA fix: an old brew turn can name a draft (`ON DELETE RESTRICT`); a sentence, not a 500.
      case used_by(v.id) do
        [] -> :ok
        labels -> refuse!("Used by #{Enum.join(labels, ", ")}: change their recipe to discard it")
      end

      # Gap 10: drafts copied from this one keep a base: its own (so their
      # nearest published version, and the stale-base notice, stay).
      Repo.update_all(from(x in Version, where: x.based_on_version_id == ^v.id),
        set: [based_on_version_id: v.based_on_version_id]
      )

      Repo.delete!(v)
      :deleted
    end)
  end

  defp published(v),
    do: "Version #{Version.label(v)} is published. Make a new draft to change it."

  @doc """
  D67 §9.3 (L14 option b): delete a **published** version no batch uses,
  completely (its lines, steps and salts go with it), as `user`. In one
  `BEGIN IMMEDIATE` write with the recipe's note "1.2 deleted by Jake
  Brewer, Dec 9, 2026" (Colorado date). Drafts based on it keep its base
  (D68 gap 10). Refused (422 sentences): a draft ("Discard"), a retired
  recipe, the recipe's only version ("Retire the recipe instead"), a used
  version ("Used by #41, P2: change their recipe to delete it").

  `{:ok, :deleted}`; `{:error, :not_found}`; `{:error, {:invalid, _}}`.
  """
  def delete_published(id, %User{} = user) do
    Repo.transaction(
      fn ->
        v = (RockcutApi.Ids.parse(id) && Repo.get(Version, id)) || Repo.rollback(:not_found)

        if v.status != "published",
          do: refuse!("#{v.name} is a draft. Use Discard draft to remove it.")

        refuse_if_retired!(v.recipe_id)

        if Repo.aggregate(from(x in Version, where: x.recipe_id == ^v.recipe_id), :count) == 1,
          do: refuse!("This is the recipe's only version. Retire the recipe instead.")

        case used_by(v.id) do
          [] ->
            :ok

          labels ->
            refuse!("Used by #{Enum.join(labels, ", ")}: change their recipe to delete it")
        end

        Repo.update_all(from(x in Version, where: x.based_on_version_id == ^v.id),
          set: [based_on_version_id: v.based_on_version_id]
        )

        Repo.delete!(v)

        Repo.insert!(%Note{
          recipe_id: v.recipe_id,
          user_id: user.id,
          text: "#{Version.label(v)} deleted by #{user.name}, #{colorado_date()}"
        })

        :deleted
      end,
      mode: :immediate
    )
  end

  defp refuse!(sentence), do: Repo.rollback({:invalid, %{base: [sentence]}})

  defp colorado_date do
    d = RockcutApi.Tasks.today()
    "#{Calendar.strftime(d, "%b")} #{d.day}, #{d.year}"
  end

  @doc """
  D67 §9.3: the batches that use version `version_id`, as their labels
  ("#41", or "P2" / "X1" for an unbrewed one), by label. A used version
  can't be deleted.

  The batches on it (`batches.recipe_version_id`: planned, pencilled or
  brewed; D67 Stop 2) and the old brew turns (`brew_turns.recipe_version_id`).
  The one place "used" is decided.
  """
  def used_by(version_id) do
    on_turns =
      from(t in RockcutApi.Brewing.BrewTurn,
        where: t.recipe_version_id == ^version_id,
        select: t.batch_id
      )

    # D66: and a batch's own copy of it.
    copies =
      from(l in RockcutApi.Production.BatchRecipeLine,
        where: l.recipe_version_id == ^version_id,
        select: l.batch_id
      )

    copy_salts =
      from(s in RockcutApi.Production.BatchRecipeSalt,
        where: s.recipe_version_id == ^version_id,
        select: s.batch_id
      )

    batches =
      from(b in RockcutApi.Brewing.Batch,
        where:
          b.recipe_version_id == ^version_id or b.id in subquery(on_turns) or
            b.id in subquery(copies) or b.id in subquery(copy_salts),
        preload: :split_parent
      )
      |> Repo.all()

    pnums =
      if Enum.any?(batches, &is_nil(&1.batch_number)),
        do: RockcutApi.Production.Batches.p_numbers(),
        else: %{}

    batches
    |> Enum.map(fn b ->
      case RockcutApi.Production.Batches.number_label(b, pnums) do
        "" -> "batch #{b.id}"
        label -> label
      end
    end)
    |> Enum.uniq()
    |> Enum.sort()
  end

  @doc """
  D67 QA fix (a D68 delete's 500): the recipes whose lines (or, for
  `:ingredient_id`, salts) use each of `ids` in `field` (`:product_id`,
  `:ingredient_id`), any version, retired recipes too:
  `%{id => ["Enos Pils 1.2", "Enos Pils Draft 2"]}` (sorted, unique). Three
  queries. A delete refuses with these names instead of the foreign key's
  ConstraintError.
  """
  def used_in(_field, []), do: %{}

  def used_in(field, ids) when field in [:product_id, :ingredient_id] do
    lines =
      from(l in Line,
        where: field(l, ^field) in ^ids,
        distinct: true,
        select: {field(l, ^field), l.version_id}
      )
      |> Repo.all()

    salts =
      if field == :ingredient_id,
        do:
          Repo.all(
            from(s in Salt,
              where: s.ingredient_id in ^ids,
              distinct: true,
              select: {s.ingredient_id, s.version_id}
            )
          ),
        else: []

    pairs = lines ++ salts
    version_ids = pairs |> Enum.map(&elem(&1, 1)) |> Enum.uniq()

    names =
      from(v in Version, where: v.id in ^version_ids, preload: :recipe)
      |> Repo.all()
      |> Map.new(&{&1.id, "#{&1.recipe.name} #{Version.label(&1)}"})

    pairs
    |> Enum.group_by(&elem(&1, 0), &Map.fetch!(names, elem(&1, 1)))
    |> Map.new(fn {id, list} -> {id, list |> Enum.uniq() |> Enum.sort()} end)
  end

  @doc """
  "Used in recipe Enos Pils 1.2: remove it from the recipe first", or with
  several, "Used in recipes A 1.0 and B 1.2: remove it from the recipes
  first" (Oxford comma).
  """
  def used_in_sentence([one]), do: "Used in recipe #{one}: remove it from the recipe first"

  def used_in_sentence(list),
    do:
      "Used in recipes #{RockcutApi.Ingredients.Locations.oxford(list)}: remove it from the recipes first"

  @doc """
  D67 QA gap 10: the planned (unbrewed) batches on any version of recipe
  `recipe_id`, pencilled ones included, as their labels ("P7", "X3"), in
  number order. Retire names them first: they keep the recipe until someone
  changes them.
  """
  def planned_batches(recipe_id) do
    versions = from(v in Version, where: v.recipe_id == ^recipe_id, select: v.id)

    batches =
      from(b in RockcutApi.Brewing.Batch,
        where: b.recipe_version_id in subquery(versions) and b.status == "planned",
        preload: :split_parent
      )
      |> Repo.all()

    pnums = if batches == [], do: %{}, else: RockcutApi.Production.Batches.p_numbers()

    batches
    |> Enum.map(fn b ->
      case RockcutApi.Production.Batches.number_label(b, pnums) do
        "" -> "batch #{b.id}"
        label -> label
      end
    end)
    |> Enum.uniq()
    |> Enum.sort_by(&label_order/1)
  end

  # "P7" before "P10", P before X, then anything else.
  defp label_order(label) do
    case Regex.run(~r/^([PX#])(\d+)/, label) do
      [_, letter, n] ->
        {Map.get(%{"#" => 0, "P" => 1, "X" => 2}, letter), String.to_integer(n), label}

      _ ->
        {3, 0, label}
    end
  end

  ## Lines

  @doc "§4.3: a new line (its section's end), with its defaults (lead decisions 4)."
  #
  # Stop 7b (gap 24), 7c (gap 27): `"restore_of" => <line id>` is Undo
  # putting back the line just removed, as it was: its product (or hop +
  # form) isn't being chosen, so an inactive one doesn't refuse it. Only
  # that same line, on this draft, in its section, with its product, within
  # `RemovedLines.window_ms/0`, and once; anything else is a plain add.
  def create_line(id, attrs, user) do
    restore_of = RockcutApi.Ids.parse(attrs["restore_of"])
    attrs = Map.drop(attrs, ["amount", "auto", "version_id", "position", "restore"])
    body = Map.delete(attrs, "restore_of")
    version_id = RockcutApi.Ids.parse(id)
    restore? = !!(restore_of && version_id && RemovedLines.match?(version_id, restore_of, body))

    result =
      draft_write(id, attrs, user, fn v ->
        %Line{version_id: v.id, position: next_line_position(v.id, body["section"])}
        |> line_changeset(body, v, if(restore?, do: :restore, else: :create))
        |> insert_or_rollback()
      end)

    # Gap 29: only a restore that's saved uses the record up.
    with {:ok, _} <- result, true <- restore?, do: RemovedLines.forget(version_id, restore_of)
    result
  end

  @doc "§4.3: change a line; its section never changes."
  def update_line(id, line_id, attrs, user) do
    draft_write(id, attrs, user, fn v ->
      line = Repo.get_by(Line, id: line_id, version_id: v.id) || Repo.rollback(:not_found)
      move_bittering!(v, line, attrs)
      attrs = drop_bittering_on_use(line, attrs)

      line
      |> line_changeset(
        Map.drop(attrs, ["amount", "auto", "version_id", "section", "position", "move_bittering"]),
        v,
        :update
      )
      |> update_or_rollback()
    end)
  end

  # D68 Stop 8 (DEV gap 1): `"move_bittering" => true` with `"bittering" =>
  # true` moves the mark: the draft's other bittering line is cleared in the
  # same transaction, so the editor's tick on a second Boil hop is one write
  # that's accepted. Without it the rule stands (at most one; a second is
  # refused). A refusal of this line (not a Boil hop) rolls the clear back.
  defp move_bittering!(v, line, attrs) do
    if truthy?(attrs["move_bittering"]) and truthy?(attrs["bittering"]) do
      from(l in Line, where: l.version_id == ^v.id and l.bittering and l.id != ^line.id)
      |> Repo.update_all(set: [bittering: false])
    end
  end

  defp truthy?(v), do: v in [true, "true"]

  # D66 Stop 0 (6507): the bittering hop's Use changed to one that can't
  # bitter (Whirlpool, Hop stand) clears the mark in the same write, so the
  # editor's Use change is accepted and stored, never refused. An explicit
  # `"bittering" => true` with such a Use is still refused.
  defp drop_bittering_on_use(%Line{bittering: true}, %{"use" => use} = attrs)
       when is_binary(use) do
    if use in Line.bittering_uses() or truthy?(attrs["bittering"]),
      do: attrs,
      else: Map.put(attrs, "bittering", false)
  end

  defp drop_bittering_on_use(_line, attrs), do: attrs

  @doc "Remove a line; Stop 7c (gap 27): remembered for Undo (`RemovedLines`)."
  def delete_line(id, line_id, attrs, user) do
    # Read first: after the commit it's gone. A line changed in between
    # (another writer) is remembered as it was, so its Undo is a plain add.
    before = Repo.get_by(Line, id: line_id, version_id: id)

    with {:ok, v} <-
           draft_write(id, attrs, user, fn v ->
             line = Repo.get_by(Line, id: line_id, version_id: v.id) || Repo.rollback(:not_found)
             Repo.delete!(line)
           end) do
      # Only once the removal is committed.
      if before, do: RemovedLines.remember(before)
      {:ok, v}
    end
  end

  @doc "A section's lines in a new order: `ids` must be exactly that section's lines."
  def order_lines(id, attrs, user) do
    draft_write(id, attrs, user, fn v ->
      section = attrs["section"]

      current =
        Repo.all(
          from(l in Line,
            where: l.version_id == ^v.id and l.section == ^to_string(section),
            select: l.id
          )
        )

      reorder!(Line, current, attrs["ids"])
    end)
  end

  defp reorder!(schema, current, ids) do
    ids = if is_list(ids), do: Enum.map(ids, &RockcutApi.Ids.parse/1), else: nil

    if is_nil(ids) or Enum.sort(ids) != Enum.sort(current) do
      Repo.rollback({:invalid, %{ids: ["must be every line of the section, each once"]}})
    end

    ids
    |> Enum.with_index()
    |> Enum.each(fn {id, i} ->
      Repo.update_all(from(x in schema, where: x.id == ^id), set: [position: i])
    end)
  end

  defp next_line_position(version_id, section) do
    (Repo.one(
       from(l in Line,
         where: l.version_id == ^version_id and l.section == ^to_string(section),
         select: max(l.position)
       )
     ) || -1) + 1
  end

  @doc """
  D66 §4.1: a batch copy line's change, checked as a recipe line's
  (`Production.BatchCopy`): `line` is the copy line as a `%Line{}` of
  version `v` (its own id kept), `mode` `:create` or `:update`. Every rule
  but the one-bittering-line check, which the copy set makes itself.
  """
  def copy_line_changeset(%Line{} = line, attrs, %Version{} = v, mode),
    do: line_checks(line, attrs, v, mode)

  # The line's unit, amount, auto flag and defaults, and the rules a
  # changeset can't see alone (the product's section, the hop's products,
  # the lot preference, one bittering line).
  defp line_changeset(line, attrs, v, mode) do
    line
    |> line_checks(attrs, v, mode)
    |> check_bittering(v, mode)
  end

  defp line_checks(line, attrs, v, mode) do
    cs = Line.changeset(line, attrs)
    section = Changeset.get_field(cs, :section)
    product = product(Changeset.get_field(cs, :product_id))

    cs
    |> put_unit(section, product)
    |> put_amount(attrs, product, mode)
    |> put_minutes_default(attrs, v, mode)
    |> check_product(section, product, mode)
    |> check_hop(section, mode)
    |> check_lot(section)
  end

  defp product(nil), do: nil

  defp product(id),
    do: Repo.one(from(p in Product, where: p.id == ^id, preload: [ingredient: :category]))

  @weighed ~w(grist sugar hop_brew_day hop_dry)

  defp line_unit(section, _product) when section in @weighed, do: "lb"
  defp line_unit(section, %Product{unit: unit}) when section in ["spice", "process_aid"], do: unit
  defp line_unit(_section, _product), do: nil

  defp put_unit(cs, section, product),
    do: Changeset.put_change(cs, :unit, line_unit(section, product))

  # Lead decisions 5: the amount is read from `amount_text`; an auto process
  # aid (decision 4) is auto while its amount is blank.
  defp put_amount(%Changeset{valid?: false} = cs, _attrs, _product, _mode), do: cs

  defp put_amount(cs, attrs, product, mode) do
    aid? = (Changeset.get_field(cs, :section) == "process_aid" and product) && aid(product)

    case Map.fetch(attrs, "amount_text") do
      :error ->
        if aid? && cs.data.id == nil,
          do: Changeset.put_change(cs, :auto, true),
          else: cs

      {:ok, text} ->
        label = product && Products.unit_label(product)

        case Amount.parse(text, Changeset.get_field(cs, :unit) || "lb", label) do
          # Gap 3: an amount can't be cleared (an auto process aid's can:
          # it goes back to auto).
          {:ok, nil} when mode == :update and not aid? ->
            Changeset.add_error(cs, :amount_text, @empty_amount)

          {:ok, nil} ->
            cs
            |> Changeset.put_change(:amount, nil)
            |> Changeset.put_change(:amount_text, nil)
            |> Changeset.put_change(:auto, !!aid?)

          {:ok, amount} ->
            cs
            |> Changeset.put_change(:amount, amount)
            |> Changeset.put_change(:amount_text, String.trim(text))
            |> Changeset.put_change(:auto, false)

          {:error, sentence} ->
            Changeset.add_error(cs, :amount_text, sentence)
        end
    end
  end

  defp aid(%Product{ingredient: %{name: name}}), do: CalcInput.aid(name)
  defp aid(_), do: nil

  # Lead decisions 4: a whirlpool or hop stand hop's minutes start at the
  # rest minutes (the version's, the brand's, the settings').
  defp put_minutes_default(cs, attrs, v, mode) do
    use = Changeset.get_field(cs, :use)
    changed_use = mode in [:create, :restore] or Map.has_key?(attrs, "use")

    if Changeset.get_field(cs, :section) == "hop_brew_day" and use in ["whirlpool", "hop_stand"] and
         changed_use and not Map.has_key?(attrs, "minutes") do
      Changeset.put_change(cs, :minutes, rest_minutes(v, use))
    else
      cs
    end
  end

  defp rest_minutes(v, use) do
    brand = Repo.preload(v, recipe: :brand).recipe.brand
    s = BrewerySettings.get()

    case use do
      "whirlpool" -> v.whirlpool_min || brand.whirlpool_min || s.whirlpool_rest_min
      "hop_stand" -> v.hop_stand_min || brand.hop_stand_min || s.hop_stand_rest_min
    end
    |> to_decimal()
  end

  defp to_decimal(%Decimal{} = d), do: d
  defp to_decimal(n) when is_integer(n), do: Decimal.new(n)

  @section_keys %{
    "grist" => ["grains"],
    "sugar" => ["sugars", "fruits"],
    "spice" => ["spices"],
    "yeast" => ["yeast"]
  }

  defp check_product(%Changeset{valid?: false} = cs, _section, _product, _mode), do: cs

  defp check_product(cs, section, _product, _mode) when section in ["hop_brew_day", "hop_dry"],
    do: cs

  defp check_product(cs, section, %Product{} = product, mode) do
    category = product.ingredient && product.ingredient.category

    fits =
      case section do
        "process_aid" ->
          Catalog.key(category) == "consumables" and
            String.downcase(category.name) in ["process aids", "finings"]

        _ ->
          Catalog.key(category) in Map.get(@section_keys, section, [])
      end

    cond do
      not fits ->
        Changeset.add_error(cs, :product_id, "That product doesn't go in this section")

      # Gap 18: only when the line is given this product; an existing
      # line whose product went inactive keeps working.
      not product.active and picked?(cs, mode, [:product_id]) ->
        Changeset.add_error(cs, :product_id, "That product isn't active")

      true ->
        cs
    end
  end

  defp check_product(cs, _section, nil, _mode), do: cs

  defp picked?(_cs, :create, _fields), do: true
  defp picked?(_cs, :restore, _fields), do: false
  defp picked?(cs, :update, fields), do: Enum.any?(fields, &Changeset.changed?(cs, &1))

  # A hop names an ingredient + form some active hop product has.
  defp check_hop(%Changeset{valid?: false} = cs, _section, _mode), do: cs

  defp check_hop(cs, section, mode) when section in ["hop_brew_day", "hop_dry"] do
    ingredient_id = Changeset.get_field(cs, :ingredient_id)
    form = Changeset.get_field(cs, :form)

    hop? = Catalog.ingredient_key(ingredient_id) == "hops"
    products = from(p in Product, where: p.ingredient_id == ^ingredient_id and p.form == ^form)

    # Gap 18: only when the line is given this hop and form. Gap 24: a
    # restored line's hop + form needs a product, active or not.
    ok =
      cond do
        mode == :restore -> hop? and Repo.exists?(products)
        not picked?(cs, mode, [:ingredient_id, :form]) -> true
        true -> hop? and Repo.exists?(where(products, [p], p.active))
      end

    if ok,
      do: cs,
      else: Changeset.add_error(cs, :form, "No active hop product has that variety and form")
  end

  defp check_hop(cs, _section, _mode), do: cs

  # §14 A6: a lot preference is a lot of the line's product (grain and the
  # other product sections) or of its hop + form.
  defp check_lot(%Changeset{valid?: false} = cs, _section), do: cs

  defp check_lot(cs, section) do
    case Changeset.get_field(cs, :preferred_lot_id) do
      nil ->
        cs

      lot_id ->
        lot = Repo.one(from(l in IngredientLot, where: l.id == ^lot_id, preload: :product))

        fits =
          case {lot, section} do
            {nil, _} ->
              false

            {lot, s} when s in ["hop_brew_day", "hop_dry"] ->
              lot.ingredient_id == Changeset.get_field(cs, :ingredient_id) and
                lot.product != nil and lot.product.form == Changeset.get_field(cs, :form)

            {lot, _} ->
              lot.product_id != nil and lot.product_id == Changeset.get_field(cs, :product_id)
          end

        if fits,
          do: cs,
          else: Changeset.add_error(cs, :preferred_lot_id, "That lot isn't one of this line's")
    end
  end

  defp check_bittering(%Changeset{valid?: false} = cs, _v, _mode), do: cs

  # D68 Stop 9 (gap 34): Undo puts a removed bittering line back without the
  # mark when another line has it now; the restore isn't refused for that.
  defp check_bittering(cs, v, mode) do
    if Changeset.get_field(cs, :bittering) do
      id = cs.data.id

      other =
        from(l in Line, where: l.version_id == ^v.id and l.bittering)
        |> then(fn q -> if id, do: where(q, [l], l.id != ^id), else: q end)
        |> Repo.exists?()

      cond do
        not other -> cs
        mode == :restore -> Changeset.put_change(cs, :bittering, false)
        true -> Changeset.add_error(cs, :bittering, "Only one hop can be the bittering hop")
      end
    else
      cs
    end
  end

  ## Steps

  @doc "§4.4: a mash step (infusion rest, mash step, vorlauf, lauter) at the end of the mash."
  def create_step(id, attrs, user) do
    draft_write(id, attrs, user, fn v ->
      type = attrs["type"]

      unless type in Step.mash_types(),
        do: Repo.rollback({:invalid, %{type: [kept_or_bad(type)]}})

      position =
        (Repo.one(
           from(s in Step,
             where: s.version_id == ^v.id and s.type in ^Step.mash_types(),
             select: max(s.position)
           )
         ) || -1) + 1

      attrs =
        if Map.has_key?(attrs, "minutes"),
          do: attrs,
          else: Map.put(attrs, "minutes", default_minutes(type))

      %Step{version_id: v.id, position: position}
      |> Step.changeset(Map.drop(attrs, ["version_id", "position"]))
      |> insert_or_rollback()
    end)
  end

  defp kept_or_bad(type) when type in ["boil", "whirlpool", "hop_stand"],
    do: "Boil, whirlpool and hop stand follow the recipe's values"

  defp kept_or_bad(_), do: "must be infusion_rest, mash_step, vorlauf or lauter"

  # Lead decisions 4: mash minutes from the settings by type; Mash Step none.
  defp default_minutes(type) do
    s = BrewerySettings.get()

    case type do
      "infusion_rest" -> s.mash_rest_min
      "vorlauf" -> s.vorlauf_min
      "lauter" -> s.lauter_min
      _ -> nil
    end
  end

  @doc "Change a mash step (never a kept one)."
  def update_step(id, step_id, attrs, user) do
    draft_write(id, attrs, user, fn v ->
      step = mash_step!(v, step_id)

      if Map.has_key?(attrs, "type") and attrs["type"] not in Step.mash_types(),
        do: Repo.rollback({:invalid, %{type: [kept_or_bad(attrs["type"])]}})

      step
      |> Step.changeset(Map.drop(attrs, ["version_id", "position"]))
      |> update_or_rollback()
    end)
  end

  @doc "Remove a mash step."
  def delete_step(id, step_id, attrs, user) do
    draft_write(id, attrs, user, fn v -> Repo.delete!(mash_step!(v, step_id)) end)
  end

  @doc "The mash steps in a new order (`ids`: every mash step, each once)."
  def order_steps(id, attrs, user) do
    draft_write(id, attrs, user, fn v ->
      current =
        Repo.all(
          from(s in Step,
            where: s.version_id == ^v.id and s.type in ^Step.mash_types(),
            select: s.id
          )
        )

      reorder!(Step, current, attrs["ids"])
    end)
  end

  defp mash_step!(v, step_id) do
    case Repo.get_by(Step, id: step_id, version_id: v.id) do
      nil ->
        Repo.rollback(:not_found)

      %Step{type: type} when type not in ["infusion_rest", "mash_step", "vorlauf", "lauter"] ->
        Repo.rollback({:invalid, %{type: [kept_or_bad(type)]}})

      step ->
        step
    end
  end

  ## Salts

  @doc """
  §4.4: the version's salts, all at once: `salts` is a list of
  `%{ingredient_id, mash_oz, lauter_oz, kettle_oz}` of water-salt
  ingredients; rows with nothing in them aren't kept.
  """
  def put_salts(id, attrs, user) do
    draft_write(id, attrs, user, fn v ->
      rows = attrs["salts"]

      unless is_list(rows) and Enum.all?(rows, &is_map/1),
        do: Repo.rollback({:invalid, %{salts: ["must be a list of salts"]}})

      ids = Enum.map(rows, &RockcutApi.Ids.parse(&1["ingredient_id"]))

      if length(Enum.uniq(ids)) != length(ids),
        do: Repo.rollback({:invalid, %{salts: ["Each salt can be listed once"]}})

      Repo.delete_all(from(s in Salt, where: s.version_id == ^v.id))

      for row <- rows do
        cs =
          %Salt{}
          |> Salt.changeset(
            Map.merge(%{"mash_oz" => "0", "lauter_oz" => "0", "kettle_oz" => "0"}, row)
            |> Map.put("version_id", v.id)
          )
          |> check_salt()

        cond do
          not cs.valid? -> Repo.rollback(cs)
          empty_salt?(cs) -> :skip
          true -> Repo.insert!(cs)
        end
      end
    end)
  end

  @doc """
  D66 Stop 5 (6712.2, D68 §6.5): Scale ingredients in one write. Every line
  with an amount (not an automatic one, not yeast) and every salt part times
  `ratio`, each to the places it's stored at (lines 4, salts 3), as the
  editor's Scale bar did line by line. `attrs`: `ratio` (a number above 0, at
  most 100) and the draft's `lock_version`. `{:ok, version}`.
  """
  def scale(id, attrs, user) do
    with {:ok, ratio} <- scale_ratio(attrs["ratio"]) do
      draft_write(id, attrs, user, fn v ->
        lines =
          Repo.all(
            from(l in Line,
              where:
                l.version_id == ^v.id and not is_nil(l.amount) and l.auto == false and
                  l.section != "yeast"
            )
          )

        for line <- lines do
          text = scaled_text(line.amount, ratio, 4)

          line
          |> line_changeset(%{"amount_text" => text}, v, :update)
          |> update_or_rollback()
        end

        for salt <- Repo.all(from(s in Salt, where: s.version_id == ^v.id)) do
          salt
          |> Salt.changeset(%{
            "mash_oz" => scaled_text(salt.mash_oz, ratio, 3),
            "lauter_oz" => scaled_text(salt.lauter_oz, ratio, 3),
            "kettle_oz" => scaled_text(salt.kettle_oz, ratio, 3)
          })
          |> update_or_rollback()
        end

        v
      end)
    end
  end

  defp scale_ratio(r) do
    d =
      case r do
        n when is_integer(n) -> Decimal.new(n)
        n when is_float(n) -> Decimal.from_float(n)
        s when is_binary(s) -> Decimal.parse(s) |> then(&if(match?({_, ""}, &1), do: elem(&1, 0)))
        _ -> nil
      end

    if d && Decimal.gt?(d, 0) && Decimal.lte?(d, 100),
      do: {:ok, d},
      else: {:error, {:invalid, %{ratio: ["must be a number above 0 and at most 100"]}}}
  end

  defp scaled_text(nil, _ratio, _places), do: nil

  defp scaled_text(%Decimal{} = amount, ratio, places) do
    amount
    |> Decimal.mult(ratio)
    |> Decimal.round(places)
    |> Decimal.normalize()
    |> Decimal.to_string(:normal)
  end

  defp check_salt(%Changeset{valid?: false} = cs), do: cs

  defp check_salt(cs) do
    id = Changeset.get_field(cs, :ingredient_id)

    salt? =
      Repo.one(
        from(i in RockcutApi.Brewing.Ingredient,
          where: i.id == ^id,
          preload: [category: :parent],
          select: i
        )
      )
      |> case do
        %{category: category} -> Catalog.water_salts?(category)
        _ -> false
      end

    if salt?,
      do: cs,
      else: Changeset.add_error(cs, :ingredient_id, "must be a water salt")
  end

  defp empty_salt?(cs),
    do:
      Enum.all?([:mash_oz, :lauter_oz, :kettle_oz], &Decimal.eq?(Changeset.get_field(cs, &1), 0))

  ## The draft-write transaction

  @doc false
  def draft_write(id, attrs, %User{} = user, fun) do
    with {:ok, lock} <- lock_version(attrs["lock_version"]) do
      Repo.transaction(
        fn ->
          v = Repo.get(Version, id) || Repo.rollback(:not_found)
          if v.status == "published", do: Repo.rollback({:invalid, %{base: [published(v)]}})
          refuse_if_retired!(v.recipe_id)
          if v.lock_version != lock, do: Repo.rollback({:stale, v.id})

          case fun.(v) do
            :deleted ->
              :deleted

            _ ->
              v = Repo.get!(Version, v.id)
              sync_kept_steps!(v)

              v
              |> Changeset.change(lock_version: v.lock_version + 1, updated_by_id: user.id)
              |> Changeset.force_change(:updated_at, DateTime.utc_now(:second))
              |> Repo.update!()
          end
        end,
        mode: :immediate
      )
    end
  end

  defp lock_version(v) when is_integer(v), do: {:ok, v}
  defp lock_version(nil), do: {:error, {:invalid, %{lock_version: ["can't be blank"]}}}

  defp lock_version(v) when is_binary(v) do
    case Integer.parse(v) do
      {n, ""} -> {:ok, n}
      _ -> lock_version(:bad)
    end
  end

  defp lock_version(_), do: {:error, {:invalid, %{lock_version: ["is invalid"]}}}

  defp insert_or_rollback(cs) do
    case Repo.insert(cs) do
      {:ok, row} -> row
      {:error, cs} -> Repo.rollback(cs)
    end
  end

  defp update_or_rollback(cs) do
    case Repo.update(cs) do
      {:ok, row} -> row
      {:error, cs} -> Repo.rollback(cs)
    end
  end

  ## App-kept steps

  @doc false
  def sync_kept_steps!(%Version{} = v) do
    v = Repo.preload(v, [recipe: :brand], force: true)
    s = BrewerySettings.get()
    brand = v.recipe.brand

    hop_stand? =
      Repo.exists?(
        from(l in Line,
          where: l.version_id == ^v.id and l.section == "hop_brew_day" and l.use == "hop_stand"
        )
      )

    rest = fn own, brand_value, setting -> to_decimal(own || brand_value || setting) end

    wanted =
      [{"boil", Decimal.new(v.boil_min), s.boil_temp_f}] ++
        if hop_stand?,
          do: [
            {"hop_stand", s.hop_stand_cooling_min, s.hop_stand_temp_f},
            {"whirlpool",
             Decimal.add(
               s.hop_stand_whirl_min,
               rest.(v.hop_stand_min, brand.hop_stand_min, s.hop_stand_rest_min)
             ), s.hop_stand_temp_f}
          ],
          else: [
            {"whirlpool",
             Decimal.add(
               s.whirlpool_whirl_min,
               rest.(v.whirlpool_min, brand.whirlpool_min, s.whirlpool_rest_min)
             ), s.boil_temp_f}
          ]

    have =
      from(x in Step,
        where: x.version_id == ^v.id and x.type in ^Step.kept_types(),
        order_by: x.position
      )
      |> Repo.all()

    same? =
      length(have) == length(wanted) and
        Enum.all?(Enum.zip(have, wanted), fn {h, {type, minutes, temp}} ->
          h.type == type and h.minutes != nil and Decimal.eq?(h.minutes, minutes) and
            h.temp_f != nil and Decimal.eq?(h.temp_f, temp)
        end)

    unless same? do
      Repo.delete_all(
        from(x in Step, where: x.version_id == ^v.id and x.type in ^Step.kept_types())
      )

      now = DateTime.utc_now(:second)

      Repo.insert_all(
        Step,
        for {{type, minutes, temp}, i} <- Enum.with_index(wanted) do
          %{
            version_id: v.id,
            type: type,
            minutes: minutes,
            temp_f: temp,
            position: @kept_from + i,
            inserted_at: now,
            updated_at: now
          }
        end
      )
    end

    :ok
  end

  defp blank(nil), do: nil

  defp blank(text) when is_binary(text) do
    case String.trim(text) do
      "" -> nil
      t -> t
    end
  end

  defp blank(_), do: nil
end
