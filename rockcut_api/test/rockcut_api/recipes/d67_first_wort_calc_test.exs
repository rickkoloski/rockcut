defmodule RockcutApi.Recipes.D67FirstWortCalcTest do
  @moduledoc """
  D67 Stop 1 (spec §9.1, L1): a First Wort hop in `Recipes.Calc`. It is a
  boil addition for the whole boil (t = boil minutes) in all three
  equations, × the First Wort factor; the pellet / Cryo factor applies as
  for any pellet hop. The recipe is **made up** in the Enos Pils shape (a
  pale lager, a 120-minute boil, 2 lb of a 3.5 % alpha T90 hop as First
  Wort beside a bittering boil hop); none of the workbook's numbers.
  """
  use ExUnit.Case, async: true

  alias RockcutApi.Recipes.{Calc, Samples}

  @eqs [:rc_2026, :tinseth, :modified_tinseth]

  defp input(fw, opts \\ []) do
    settings = Map.merge(Samples.settings(), Map.new(Keyword.get(opts, :settings, [])))

    %{
      version: %{
        target_yield_bbl: 7,
        fermenter_loss_bbl: 0.5,
        water_to_fermenter_bbl: 0,
        kettle_loss_bbl: 0.21,
        mash_efficiency_pct: 76.0,
        boil_min: 120
      },
      brand: %{target_ibu: 36, attenuation_typical_pct: 80},
      settings: settings,
      lines: [
        %{
          id: 1,
          section: "grist",
          amount: 395,
          unit: "lb",
          use: "mash",
          extract_fgdb: 80.5,
          moisture_pct: 4.2,
          color_lovibond: 1.7
        },
        %{
          id: 2,
          section: "hop_brew_day",
          amount: 1.25,
          unit: "lb",
          use: "boil",
          minutes: 70,
          form: "T90 Pellet",
          alpha_pct: 13.0,
          bittering: Keyword.get(opts, :boil_bittering, true)
        },
        Map.merge(
          %{
            id: 3,
            section: "hop_brew_day",
            amount: 2,
            unit: "lb",
            form: "T90 Pellet",
            alpha_pct: 3.5
          },
          fw
        )
      ],
      salts: []
    }
  end

  defp line_ibu(out, id), do: Enum.find(out.lines, &(&1.id == id)).ibu

  @first_wort %{use: "first_wort"}
  @full_boil %{use: "boil", minutes: 120}

  test "each equation: First Wort = the same hop boiled the whole boil × 1.1" do
    fw = line_ibu(Calc.calculate(input(@first_wort)), 3)
    boil = line_ibu(Calc.calculate(input(@full_boil)), 3)

    for eq <- @eqs do
      assert boil[eq] > 0, "#{eq}"
      assert_in_delta fw[eq], boil[eq] * 1.1, 1.0e-9, "#{eq}"
    end

    # The made-up recipe's figures (Calc's, rounded to 2 places), pinned so a
    # change to any equation shows here. The line: full boil → × 1.1; the
    # recipe's totals (with the 70-minute bittering hop) in brackets.
    #   Modified Tinseth  6.77 → 7.45  (22.19 → 22.87)
    #   Tinseth           9.99 → 10.99 (31.79 → 32.79)
    #   RC 2026          12.67 → 13.94 (37.80 → 39.06)
    pinned = %{modified_tinseth: {6.77, 7.45}, tinseth: {9.99, 10.99}, rc_2026: {12.67, 13.94}}

    for {eq, {full, times}} <- pinned do
      assert Float.round(boil[eq], 2) == full, "#{eq}"
      assert Float.round(fw[eq], 2) == times, "#{eq}"
    end

    totals = Calc.calculate(input(@first_wort)).ibu
    assert Float.round(totals.modified_tinseth, 2) == 22.87
    assert Float.round(totals.tinseth, 2) == 32.79
    assert Float.round(totals.rc_2026, 2) == 39.06
  end

  test "a First Wort line's minutes don't matter: always the whole boil" do
    a = line_ibu(Calc.calculate(input(%{use: "first_wort", minutes: 15})), 3)
    b = line_ibu(Calc.calculate(input(@first_wort)), 3)
    for eq <- @eqs, do: assert_in_delta(a[eq], b[eq], 1.0e-12)
  end

  test "factor 1.0: First Wort equals the full boil" do
    fw = line_ibu(Calc.calculate(input(@first_wort, settings: [first_wort_factor: 1.0])), 3)
    boil = line_ibu(Calc.calculate(input(@full_boil)), 3)
    for eq <- @eqs, do: assert_in_delta(fw[eq], boil[eq], 1.0e-12)
  end

  test "factor 1.5 (the limit) scales all three" do
    fw =
      line_ibu(
        Calc.calculate(input(@first_wort, settings: [first_wort_factor: Decimal.new("1.5")])),
        3
      )

    boil = line_ibu(Calc.calculate(input(@full_boil)), 3)
    for eq <- @eqs, do: assert_in_delta(fw[eq], boil[eq] * 1.5, 1.0e-9)
  end

  test "the pellet / Cryo factor applies; a whole hop has none" do
    pellet = line_ibu(Calc.calculate(input(@first_wort)), 3)
    cryo = line_ibu(Calc.calculate(input(Map.put(@first_wort, :form, "Cryo"))), 3)
    whole = line_ibu(Calc.calculate(input(Map.put(@first_wort, :form, "Whole Leaf"))), 3)

    for eq <- @eqs do
      assert_in_delta pellet[eq], cryo[eq], 1.0e-12
      assert_in_delta pellet[eq], whole[eq] * 1.1, 1.0e-9
    end
  end

  test "the totals include it; a caller's settings without the factor use 1.10" do
    with_fw = Calc.calculate(input(@first_wort))
    no_key = Calc.calculate(input(@first_wort, settings: [first_wort_factor: nil]))
    assert_in_delta with_fw.ibu.default, no_key.ibu.default, 1.0e-12

    boil_only =
      Calc.calculate(%{input(@first_wort) | lines: Enum.take(input(@first_wort).lines, 2)})

    fw = line_ibu(with_fw, 3)

    for eq <- @eqs,
        do: assert_in_delta(with_fw.ibu[eq], boil_only.ibu[eq] + fw[eq], 1.0e-9)
  end

  test "hop_line_ibu (the hand checks) agrees" do
    out = Calc.calculate(input(@first_wort))
    s = Map.put(Samples.settings(), :first_wort_factor, 1.1)

    grav = %{
      preboil: out.gravity.preboil,
      end_of_boil: out.gravity.end_of_boil,
      og_kettle: out.gravity.og_kettle
    }

    v = %{boil_min: 120, whirlpool_min: nil, hop_stand_min: nil}
    b = %{whirlpool_min: nil, hop_stand_min: nil}
    line = %{use: "first_wort", minutes: nil, alpha_pct: 3.5, form: "T90 Pellet", lb: 2.0}
    hand = Calc.hop_line_ibu(line, grav, out.volumes, s, v, b, false)
    shown = line_ibu(out, 3)
    for eq <- @eqs, do: assert_in_delta(hand[eq], shown[eq], 1.0e-9)
  end

  describe "as the bittering hop" do
    test "the suggestion solves through the factor" do
      fw = Map.put(@first_wort, :bittering, true)
      out = Calc.calculate(input(fw, boil_bittering: false))
      assert %{line_id: 3, status: "suggest", suggested_lb: lb} = out.bittering

      # Its suggested pounds bring the default equation to the target.
      again =
        Calc.calculate(input(Map.put(fw, :amount, lb), boil_bittering: false))

      assert_in_delta again.ibu.default, 36.0, 1.0e-6

      # Per lb at 1.0 differs from 1.1 by exactly the factor.
      one = Calc.calculate(input(fw, boil_bittering: false, settings: [first_wort_factor: 1.0]))
      own = fn o -> line_ibu(o, 3).modified_tinseth / 2 end
      assert_in_delta own.(out), own.(one) * 1.1, 1.0e-9
      assert one.bittering.suggested_lb != lb
    end
  end
end
