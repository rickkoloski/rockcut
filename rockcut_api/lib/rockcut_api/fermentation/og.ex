defmodule RockcutApi.Fermentation.Og do
  @moduledoc """
  D69 §6.2, §7 (decisions 11–13, 16, 19–20): the eOG a reading's ABV and
  attenuation are worked from, and the two numbers.

  **Until Stop 5** the eOG in force at any time is the batch's OG from the
  brewed turns' knockouts (what Targets "This batch" shows: `BatchPage`'s
  blend of the finished turns). `eog_at/2` is the one place Stop 5's ledger
  (checked fermentable additions and turns added later, each from its
  time) replaces.
  """

  alias RockcutApi.Brewing.Batch
  alias RockcutApi.Fermentation.Lines
  alias RockcutApi.Production.BatchPage
  alias RockcutApi.Recipes.Calc

  @doc """
  The eOG source for `batch`: `%{og}` (°P, float; nil until a turn is
  finished). A split part's is its parent's brew.
  """
  def ledger(%Batch{} = batch, page \\ nil) do
    page = page || BatchPage.build(Lines.root(batch))
    %{og: page.summary.og}
  end

  @doc """
  The eOG in force at `at` (°P, float; nil when unknown).
  TODO(D69 Stop 5): from the `Og` ledger (OG, checked fermentables and
  turns added later, each from its time); today the OG for every time.
  """
  def eog_at(%{og: og}, _at), do: og

  @doc "ABV (%) from the eOG and a gravity (°P), `Recipes.Calc.abv/2`, 1 decimal; nil without both."
  def abv(eog, fg) when is_number(eog) and is_number(fg) and eog > 0,
    do: Float.round(Calc.abv(eog, fg), 1)

  def abv(_eog, _fg), do: nil

  @doc "% attenuation, 1 − gravity ÷ eOG (°P), a whole % (decision 13); nil without both."
  def attenuation(eog, g) when is_number(eog) and is_number(g) and eog > 0,
    do: round((1 - g / eog) * 100)

  def attenuation(_eog, _g), do: nil
end
