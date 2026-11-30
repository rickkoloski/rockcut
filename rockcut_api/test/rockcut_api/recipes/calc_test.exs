defmodule RockcutApi.Recipes.CalcTest do
  @moduledoc """
  D68 Stop 1 (spec §5, §11): `Recipes.Calc` against numbers worked by hand,
  not by running Calc. The spec's published checks first (the 7 bbl volume
  chain, the Calcs-tab ABV pairs, the °P cubic both ways, Malowicki's
  factors), then the made-up recipes A and B (`Recipes.Samples`), step by
  step. The arithmetic is in the comments (worked with a calculator,
  6 decimals kept; constants: 31 gal/bbl, 8.3304 lb/gal, 453,592.37 mg/lb,
  3.785411784 L/gal, 28.349523125 g/oz).
  """
  use ExUnit.Case, async: true

  alias RockcutApi.Recipes.{Calc, Samples}

  # Hand-worked values are kept to 6 decimals.
  @d 1.0e-5
  # Stop 5 fixes: the clock-time Modified Tinseth values, worked from the
  # 6-decimal intermediates in the comments (mg/L, gravities), agree to 1e-4.
  @dm 1.0e-4

  describe "the spec's published checks" do
    test "°P ↔ SG: the workbook's cubic, both ways" do
      # P(1.050) = −616.868 + 1111.14·1.05 − 630.272·1.1025 + 135.997·1.157625
      #          = −616.868 + 1166.697 − 694.874880 + 157.433527 = 12.387647
      assert_in_delta Calc.plato(1.050), 12.387647, @d
      # SG(12.387647) is 1.050 again; SG(12.0): P(1.048369) = 12.000000.
      assert_in_delta Calc.sg(12.387647), 1.050, @d
      assert_in_delta Calc.sg(12.0), 1.048369, @d
      assert_in_delta Calc.plato(Calc.sg(0.0)), 0.0, 1.0e-9
    end

    test "ABV, the Calcs tab: 21.44 / 2.5 °P → 10.63 %, 12.45 / 2.4 → 5.36 %" do
      # RE = 0.1886·21.44 + 0.8114·2.5 = 4.043584 + 2.0285 = 6.072084
      # ABW = (21.44 − 6.072084) ÷ (2.0665 − 0.010665·21.44) = 15.367916 ÷ 1.837842 = 8.361934
      # SG(2.5 °P) = 1.009761; ABV = 8.361934 × 1.009761 ÷ 0.794 = 10.634199
      assert_in_delta Calc.abv(21.44, 2.5), 10.634199, @d
      assert Float.round(Calc.abv(21.44, 2.5), 2) == 10.63
      # RE = 2.348070 + 1.947360 = 4.295430; ABW = 8.154570 ÷ 1.932779 = 4.217036
      # SG(2.4) = 1.009368; ABV = 4.217036 × 1.009368 ÷ 0.794 = 5.360882
      assert_in_delta Calc.abv(12.45, 2.4), 5.360882, @d
      assert Float.round(Calc.abv(12.45, 2.4), 2) == 5.36
    end

    test "Malowicki: 0.673 at 202 °F, 0.174 at 170 °F" do
      # 202 °F = 94.444 °C = 367.594 K: exp(−9773·(1/367.594 − 1/373.15)) = exp(−0.395838) = 0.673125
      assert_in_delta Calc.malowicki(202), 0.673125, @d
      # 170 °F = 349.817 K: exp(−9773·(1/349.817 − 1/373.15)) = exp(−1.746997) = 0.174305
      assert_in_delta Calc.malowicki(170), 0.174305, @d
      assert_in_delta Calc.malowicki(212), 1.0, 1.0e-9
    end

    test "Modified Tinseth in clock time: the lead's check (Stop 5 fixes)" do
      # 1 lb at 10.0 % alpha, T90 Pellet (× 1.1), 60-minute boil; preboil 11.0 °P,
      # end of boil 12.0 °P; 8.00 bbl hot (248 gal); no water to fermenter;
      # settings as seeded (boil 202 °F, hop stand 170 °F, cooling 15, whirl
      # 20 + rest 20 for both). util = bigness(G) ÷ 4.15 × ∫ 0.04·e^(−0.04t)·M dt:
      # the boil at its averaged gravity, then after flame out, the clock going
      # on, at the end-of-boil gravity. E.g. boil 0 min, no hop stand:
      # 0.673125 × (1 − e^(−1.6)) = 0.537228 at SG(12.0) → 7.3501 IBU.
      s = Samples.settings()
      v = %{boil_min: 60, whirlpool_min: nil, hop_stand_min: nil}
      b = %{whirlpool_min: nil, hop_stand_min: nil}
      grav = %{preboil: 11.0, end_of_boil: 12.0, og_kettle: 12.0}
      vol = %{end_of_boil: 8.0, wort_to_fermenter: 7.5, water_to_fermenter: 0}

      ibu = fn use, minutes, hop_stand? ->
        line = %{use: use, minutes: minutes, alpha_pct: 10.0, form: "T90 Pellet", lb: 1.0}
        Calc.hop_line_ibu(line, grav, vol, s, v, b, hop_stand?).modified_tinseth
      end

      for {use, minutes, no_stand, with_stand} <- [
            {"boil", 60, 9.1998, 8.8505},
            {"boil", 15, 8.2086, 6.0955},
            {"boil", 0, 7.3501, 3.4997},
            # A whirlpool hop goes in at flame out (decision 31): with a hop
            # stand it cools and stands with it, as a 0-minute boil hop does.
            {"whirlpool", nil, 7.3501, 3.4997}
          ] do
        assert_in_delta ibu.(use, minutes, false), no_stand, 0.001
        assert_in_delta ibu.(use, minutes, true), with_stand, 0.001
      end

      assert_in_delta ibu.("hop_stand", nil, true), 1.9033, 0.001
    end

    test "RC 2026: 1.0 lb, alpha 0.154, pellet, 90 min, V 8.00, evap 0.23, OG SG 1.058954396 → 22.685" do
      # G = ½ × 1.058954396 × (1 + 8 ÷ (8 + 0.23 × 1.5)) = 1.037065
      # util = 1.1 × ((1 − e^−3.6) ÷ 4.15) × 1.65 × 0.000125^0.037065 = 0.304881
      # IBU = 7489 × 16 × 1.0 × 0.154 × 0.304881 ÷ (8 × 31) = 22.685215
      assert_in_delta Calc.rc_2026_ibu(1.0, 0.154, 90, 8.0, 0.23, 1.058954396, 1.1), 22.685215, @d

      assert Float.round(Calc.rc_2026_ibu(1.0, 0.154, 90, 8.0, 0.23, 1.058954396, 1.1), 3) ==
               22.685
    end

    test "the 7 bbl chain: 7.50 → 7.71 → shrinkage 0.29 → 8.00 → 8.34" do
      # Wort to fermenter = 7 + 0.5 − 0 = 7.50; knockout = 7.50 + 0.21 = 7.71
      # shrink = ρ(202 °F) ÷ ρ(68 °F) = 0.962084 ÷ 0.998234 = 0.963786 (0.964)
      # end of boil = 7.71 ÷ 0.963786 = 7.999698; shrinkage = 0.289698
      # preboil = 7.999698 + 0.23 × 90/60 = 8.344698
      input = Samples.calc_input(:a) |> put_in([:version, :boil_min], 90)
      v = Calc.calculate(input).volumes

      assert_in_delta v.shrink, 0.963786, @d

      assert Enum.map(
               [v.wort_to_fermenter, v.knockout, v.shrinkage, v.end_of_boil, v.preboil],
               &Float.round(&1, 2)
             ) ==
               [7.50, 7.71, 0.29, 8.00, 8.34]

      assert_in_delta v.end_of_boil, 7.999698, @d
      assert_in_delta v.preboil, 8.344698, @d
    end
  end

  describe "recipe A (single infusion, boil hops, a kettle sugar)" do
    setup do
      %{c: Calc.calculate(Samples.calc_input(:a))}
    end

    test "volumes", %{c: c} do
      # 7.50 / 7.71 / end of boil 7.999698 / preboil 7.999698 + 0.23 × 1 = 8.229698
      assert_in_delta c.volumes.wort_to_fermenter, 7.5, @d
      assert_in_delta c.volumes.knockout, 7.71, @d
      assert_in_delta c.volumes.end_of_boil, 7.999698, @d
      assert_in_delta c.volumes.preboil, 8.229698, @d
    end

    test "extract, OG, preboil, eOG, FG and ABV", %{c: c} do
      # Grain: 2-Row 380 × 0.80 × 0.96 × 0.75 = 218.880000 lb
      #        Crystal 40 20 × 0.75 × 0.95 × 0.75 = 10.687500 lb   → grain 229.567500
      # Kettle dextrose 20 × 0.913 = 18.260000 → kettle extract 247.827500
      # OG: P = 100 × 247.8275 ÷ (7.71 × 31 gal × 8.3304 × SG(P)), solved: 11.878581 °P (SG 1.047859)
      # Preboil: 229.5675 lb at 8.229698 bbl (255.120638 gal): 10.370812 °P
      # No fermenter additions, no water: eOG = OG
      # FG = 11.878581 × (1 − 0.78) = 2.613288
      # RE = 0.1886·11.878581 + 0.8114·2.613288 = 2.240300 + 2.120422 = 4.360722
      # ABW = (11.878581 − 4.360722) ÷ (2.0665 − 0.126685) = 7.517859 ÷ 1.939815 = 3.875555
      # ABV = 3.875555 × SG(2.613288) 1.010207 ÷ 0.794 = 4.930870
      assert_in_delta c.gravity.og, 11.878581, @d
      assert_in_delta c.gravity.og_sg, 1.047859, @d
      # No water to fermenter: the kettle OG is the OG.
      assert c.gravity.og_kettle == c.gravity.og
      assert_in_delta c.gravity.preboil, 10.370812, @d
      assert_in_delta c.gravity.eog, 11.878581, @d
      assert_in_delta c.gravity.fg, 2.613288, @d
      assert_in_delta c.abv, 4.930870, @d
      assert c.attenuation_pct == 78.0
      assert_in_delta Enum.find(c.lines, &(&1.id == 3)).extract_lb, 18.26, @d
    end

    test "IBU: each line in the three equations, and the totals", %{c: c} do
      # V = 7.999698 bbl × 31 = 247.990640 gal (938.746691 L)
      # Columbus 1.5 lb 15 %: mg/L = 0.15 × 1.5 × 453,592.37 ÷ 938.746691 = 108.717596
      #   gravity over its 60 min (all the boil): (SG pre 1.041565 + SG end 1.047859) ÷ 2 = 1.044712
      #   bigness = 1.65 × 0.000125^0.044712 = 1.104000; time (1 − e^−2.4) ÷ 4.15 = 0.219104
      #   Tinseth U = 1.104000 × 0.219104 = 0.241891 × 1.1 pellet = 0.266080 → 108.717596 × 0.266080 = 28.927580
      #   RC 2026 (the workbook's; OG SG 1.047859, evaporation 0.23):
      #     G = ½ × 1.047859 × (1 + 7.999698 ÷ (7.999698 + 0.23 × 60/60)) = 1.033217
      #     util = 1.1 × 0.219104 × 1.65 × 0.000125^0.033217 = 0.295039
      #     IBU = 7489 × 16 × 1.5 × 0.15 × 0.295039 ÷ (7.999698 × 31) = 32.075244
      #   Modified (clock time, Stop 5 fixes): ∫ 0.04·e^(−0.04t)·M dt, M(202) = 0.673125
      #     boil 0 → 60 at its averaged gravity: 1.104000 × 0.673125 × (1 − e^−2.4) = 0.675714
      #     then whirl 20 + rest 20 at 202 °F, clock 60 → 100, end-of-boil SG 1.047859
      #     (bigness 1.073213): 1.073213 × 0.673125 × (e^−2.4 − e^−4.0) = 0.052304
      #     U = (0.675714 + 0.052304) ÷ 4.15 × 1.1 = 0.192969 → 20.979089
      # Cascade 2 lb 6 % at 10 min: mg/L 57.982718; gravity at addition
      #   1.047859 − (1.047859 − 1.041565) × 10/60 = 1.046810, average with 1.047859 = 1.047335
      #   Tinseth U 0.094226 → 5.463458
      #   RC: G = ½ × 1.047859 × (1 + 7.999698 ÷ (7.999698 + 0.23 × 10/60)) = 1.045361,
      #     util = 1.1 × 0.079441 × 1.65 × 0.000125^0.045361 = 0.095912,
      #     IBU = 7489 × 16 × 2 × 0.06 × 0.095912 ÷ 247.990640 = 5.561139
      #   Modified: boil 0 → 10 at 1.047335 + whirl and rest 10 → 50 at 1.047859:
      #     (1.078279 × 0.673125 × (1 − e^−0.4) + 1.073213 × 0.673125 ×
      #     (e^−0.4 − e^−2.0)) ÷ 4.15 × 1.1 = 0.165865 → 9.617302
      # Totals: RC 37.636383, Tinseth 34.391038, Modified 30.596391 (the default)
      lines = Map.new(c.lines, &{&1.id, &1.ibu})
      assert_in_delta lines[4].tinseth, 28.927580, @d
      assert_in_delta lines[4].rc_2026, 32.075244, @d
      assert_in_delta lines[4].modified_tinseth, 20.979089, @dm
      assert_in_delta lines[5].tinseth, 5.463458, @d
      assert_in_delta lines[5].rc_2026, 5.561139, @d
      assert_in_delta lines[5].modified_tinseth, 9.617302, @dm
      assert_in_delta c.ibu.rc_2026, 37.636383, @d
      assert_in_delta c.ibu.tinseth, 34.391038, @d
      assert_in_delta c.ibu.modified_tinseth, 30.596391, @dm
      assert c.ibu.equation == "modified_tinseth"
      assert c.ibu.default == c.ibu.modified_tinseth
      # No bittering line, so no suggestion; 30.60 vs 40 is outside ±2.
      assert c.bittering == nil
      assert c.targets.off == ["ibu"]
      assert c.lines |> Enum.find(&(&1.id == 1)) |> Map.fetch!(:ibu) == nil
    end

    test "SRM, ions and yeast", %{c: c} do
      # MCU = (380 × 1.8 + 20 × 40 + 20 × 0) ÷ 247.990640 = 1484 ÷ 247.990640 = 5.984097
      # SRM = 1.4922 × 5.984097^0.6859 = 5.090617
      assert_in_delta c.mcu, 5.984097, @d
      assert_in_delta c.srm, 5.090617, @d
      # Ca: 20 + (4 oz × 28.349523 × 61.5 + 2 × 28.349523 × 72.0) ÷ 247.990640
      #   = 20 + (6974.002 + 4082.331) ÷ 247.990640 = 20 + 44.583594 = 64.583594
      # SO₄: 2 + 4 × 28.349523 × 147.4 ÷ 247.990640 = 2 + 67.401249 = 69.401249
      # Cl: 3 + 2 × 28.349523 × 127.4 ÷ 247.990640 = 3 + 29.127948 = 32.127948
      assert_in_delta c.ions["ca"], 64.583594, @d
      assert_in_delta c.ions["so4"], 69.401249, @d
      assert_in_delta c.ions["cl"], 32.127948, @d
      assert_in_delta c.ions["mg"], 3.0, @d
      assert_in_delta c.ions["hco3"], 18.0, @d

      # Cells = 1.5 (settings) × 10⁶ × 11.878581 × (7.5 × 31 × 3.785411784 × 1000 mL = 880,108.239)
      #       = 1.568166e13; slurry = ÷ 1.0e9 = 15,681.655619 mL = 4.142655 gal × 8.8 = 36.455365 lb
      assert c.yeast.pitch_rate == 1.5
      assert_in_delta c.yeast.cells / 1.0e13, 1.568166, @d
      assert_in_delta c.yeast.slurry_ml, 15_681.655619, 1.0e-3
      assert_in_delta c.yeast.slurry_lb, 36.455365, @d
    end

    test "knockout: the brand's category (Ale 68 °F) with no override", %{c: c} do
      assert c.knockout_temp_f == 68.0
      assert c.hop_stand == false
    end
  end

  describe "recipe B (three-step mash, whirlpool, hop stand, fermenter fruit, bittering)" do
    setup do
      %{c: Calc.calculate(Samples.calc_input(:b))}
    end

    test "volumes with water to fermenter", %{c: c} do
      # Wort to fermenter = 7 + 0.5 − 0.2 = 7.30; knockout 7.51
      # End of boil = 7.51 ÷ 0.963786 = 7.792183; preboil = 7.792183 + 0.23 × 1.5 = 8.137183
      assert_in_delta c.volumes.wort_to_fermenter, 7.3, @d
      assert_in_delta c.volumes.knockout, 7.51, @d
      assert_in_delta c.volumes.end_of_boil, 7.792183, @d
      assert_in_delta c.volumes.preboil, 8.137183, @d
    end

    test "OG diluted by the water, eOG with the fruit, FG and ABV", %{c: c} do
      # Grain: 360 × 0.81 × 0.955 × 0.725 = 201.896550; 30 × 0.79 × 0.96 × 0.725 = 16.495200
      #   → 218.391750 lb, all kettle (the fruit is in the fermenter)
      # Knockout: 218.39175 at 7.51 bbl solved: 10.793211 °P (SG 1.043321)
      # Wort to fermenter by weight: 7.3 × 31 × 8.3304 × 1.043321 = 1966.837451 lb, extract 212.284923
      # Water: 0.2 × 31 × 8.3304 = 51.648480 lb
      # OG = 100 × 212.284923 ÷ (1966.837451 + 51.648480) = 10.517038
      # Fruit: 50 lb × 10 °Bx (typical) ÷ 100 = 5.0 lb extract
      # eOG = 100 × 217.284923 ÷ (2018.485931 + 50) = 10.504540 (below OG: weaker than the wort)
      # FG = 10.504540 × 0.20 = 2.100908
      # RE = 1.981156 + 1.704677 = 3.685833; ABW = 6.818707 ÷ 1.954469 = 3.488777
      # ABV = 3.488777 × 1.008194 ÷ 0.794 = 4.429928
      assert_in_delta c.gravity.end_of_boil, 10.793211, @d
      assert_in_delta c.gravity.og, 10.517038, @d
      assert_in_delta c.gravity.eog, 10.504540, @d
      assert c.gravity.eog < c.gravity.og
      assert_in_delta c.gravity.preboil, 9.993139, @d
      assert_in_delta c.gravity.fg, 2.100908, @d
      assert_in_delta c.abv, 4.429928, @d

      fruit = Enum.find(c.lines, &(&1.id == 3))
      assert fruit.notes == ["typical_brix"]
      assert_in_delta fruit.extract_lb, 5.0, @d
    end

    test "IBU: boil, whirlpool and hop stand; the dilution", %{c: c} do
      # V = 7.792183 × 31 = 241.557679 gal; dilution 7.3 ÷ 7.5 = 0.973333
      # Modified Tinseth in clock time (Stop 5 fixes): ∫ 0.04·e^(−0.04t)·M(T(t)) dt,
      # t from the hop's addition. With a hop stand, after flame out (boil and
      # whirlpool hops): the cooling ramp 202 → 170 °F over 15 min (numeric),
      # then the hop stand whirl + rest, 40 min at M(170) = 0.174305.
      #   From flame out (t0 = 0): cooling 0.179449 + 0.174305 × (e^−0.6 − e^−2.2)
      #     = 0.179449 + 0.076347 = 0.255796
      #   From t0 = 60: cooling 0.016279 + 0.174305 × (e^−3.0 − e^−4.6) = 0.023205
      # Magnum 1 lb 13 % pellet, 60 of 90 min: mg/L 64.487437
      #   gravity at addition 1.043321 − (1.043321 − 1.039998) × 60/90 = 1.041106,
      #   average (1.041106 + 1.043321) ÷ 2 = 1.042214
      #   Tinseth U 0.272122 × 0.973333 → 17.080487
      #   RC (the kettle OG, undiluted: 10.793211 °P, SG 1.043321; the water
      #   dilutes the IBU once, after):
      #     G = ½ × 1.043321 × (1 + 7.792183 ÷ (7.792183 + 0.23)) = 1.028365
      #     util = 1.1 × 0.219104 × 1.65 × 0.000125^0.028365 = 0.308188
      #     IBU = 7489 × 16 × 0.13 × 0.308188 ÷ (7.792183 × 31) = 19.873865
      #         × 0.973333 = 19.343896
      #   Modified: (1.129065 × 0.673125 × (1 − e^−2.4) + 1.117888
      #     × 0.023205) ÷ 4.15 × 1.1 = 0.190047 × 0.973333 → 11.928843
      # Citra Cryo 1.5 lb 24 % whirlpool (in at flame out, decision 31): mg/L
      #   178.580594, 1.117888 × 0.255796 ÷ 4.15 × 1.1 = 0.075794
      #   × 0.973333 → 13.174434; RC and Tinseth 0
      # Mosaic whole leaf 2 lb 12 % hop stand: mg/L 119.053729,
      #   1.117888 × 0.174305 × (1 − e^−1.6) ÷ 4.15 = 0.037473 (no pellet
      #   factor) × 0.973333 → 4.342329
      # Modified total 29.445606; Tinseth 17.080487; RC 19.343896
      lines = Map.new(c.lines, &{&1.id, &1.ibu})
      assert_in_delta lines[4].tinseth, 17.080487, @d
      assert_in_delta lines[4].rc_2026, 19.343896, @d
      assert_in_delta lines[4].modified_tinseth, 11.928843, @dm
      assert_in_delta lines[5].modified_tinseth, 13.174434, @dm
      assert lines[5].tinseth == 0.0 and lines[5].rc_2026 == 0.0
      assert_in_delta lines[6].modified_tinseth, 4.342329, @dm
      assert_in_delta c.ibu.modified_tinseth, 29.445606, @dm
      assert_in_delta c.ibu.tinseth, 17.080487, @d
      assert_in_delta c.ibu.rc_2026, 19.343896, @d
      # The kettle OG, before the water: RC's gravity.
      assert_in_delta c.gravity.og_kettle, 10.793211, @d
      assert_in_delta c.gravity.og_kettle_sg, 1.043321, @d
      assert c.hop_stand
      # The dry hop has no IBU.
      assert Enum.find(c.lines, &(&1.id == 7)).ibu == nil
    end

    test "the bittering suggestion", %{c: c} do
      # Target 55, Modified total 29.445606 (off by −25.55, outside ±2).
      # Others = 13.174434 + 4.342329 = 17.516763; Magnum at 1 lb gives 11.928843
      # (55 − 17.516763) ÷ 11.928843 = 3.142236 lb
      assert %{status: "suggest", line_id: 4, target: 55.0, current_lb: 1.0} = c.bittering
      assert_in_delta c.bittering.suggested_lb, 3.142236, @dm
      assert c.targets.off == ["ibu"]
    end

    test "SRM, yeast, auto process aids and the knockout override", %{c: c} do
      # MCU = (360 × 1.6 + 30 × 9) ÷ 241.557679 × 0.973333 = 846 ÷ 241.557679 × 0.973333 = 3.408875
      # SRM = 1.4922 × 3.408875^0.6859 = 3.460549
      assert_in_delta c.mcu, 3.408875, @d
      assert_in_delta c.srm, 3.460549, @d

      # Cells = 1.0 (the line's) × 10⁶ × 10.504540 × 7.3 × 31 × 3785.411784 mL = 8.998595e12
      # Slurry 8,998.594993 mL = 2.377177 gal × 8.8 = 20.919160 lb
      assert c.yeast.pitch_rate == 1.0
      assert_in_delta c.yeast.slurry_lb, 20.919160, @d
      # Whirlfloc 2 × 7.792183 kettle bbl = 15.584366 → 16 tablets
      # Clarity Ferm 1.3333 × 10.517038 °P × 7.3 bbl = 102.363273 mL
      aids = Map.new(c.lines, &{&1.id, &1.auto_amount})
      assert aids[8] == 16.0
      assert_in_delta aids[9], 102.363273, @d
      # The recipe's 64 °F wins over Ale's 68.
      assert c.knockout_temp_f == 64.0
    end
  end

  describe "rules" do
    test "bittering: within the tolerance, still over, no target" do
      input = Samples.calc_input(:b)
      # The total is 29.445606; a target 1.82 above it is within ±2
      within = put_in(input, [:brand, :target_ibu], 31.27)
      assert %{status: "within", suggested_lb: nil} = Calc.calculate(within).bittering

      # Target 15: others alone are 17.52, so 0 lb isn't enough
      over = put_in(input, [:brand, :target_ibu], 15)
      assert %{status: "still_over", suggested_lb: +0.0} = Calc.calculate(over).bittering

      none = put_in(input, [:brand, :target_ibu], nil)
      assert %{status: "no_target", suggested_lb: nil} = Calc.calculate(none).bittering
    end

    test "the default equation follows the settings; the suggestion uses it" do
      input = put_in(Samples.calc_input(:b), [:settings, :ibu_equation], "tinseth")
      c = Calc.calculate(input)
      assert c.ibu.default == c.ibu.tinseth
      # Tinseth: only Magnum counts, 17.080487 at 1 lb → 55 ÷ 17.080487 = 3.220049 lb
      assert_in_delta c.bittering.suggested_lb, 3.220049, @d
    end

    test "knockout: a brand override wins over the category, a recipe's over the brand" do
      input = Samples.calc_input(:a) |> put_in([:brand, :knockout_temp_f], 66)
      assert Calc.calculate(input).knockout_temp_f == 66.0
      input = put_in(input, [:version, :knockout_temp_f], 62)
      assert Calc.calculate(input).knockout_temp_f == 62.0
    end

    test "inherited: where a value the version doesn't set comes from (Stop 4 carry-in a)" do
      input =
        Samples.calc_input(:a)
        |> put_in([:brand, :category_name], "Ale")
        |> put_in([:brand, :knockout_temp_f], nil)
        |> put_in([:brand, :whirlpool_min], nil)
        |> put_in([:version, :knockout_temp_f], nil)
        |> put_in([:version, :whirlpool_min], nil)
        |> put_in([:version, :hop_stand_min], nil)

      assert Calc.calculate(input).inherited == %{
               knockout_temp_f: "Ale",
               whirlpool_min: "settings",
               hop_stand_min: "settings"
             }

      input =
        input |> put_in([:brand, :knockout_temp_f], 66) |> put_in([:brand, :whirlpool_min], 15)

      assert %{knockout_temp_f: "brand", whirlpool_min: "brand"} = Calc.calculate(input).inherited

      input =
        input
        |> put_in([:version, :knockout_temp_f], 62)
        |> put_in([:version, :whirlpool_min], 10)

      assert %{knockout_temp_f: nil, whirlpool_min: nil} = Calc.calculate(input).inherited
    end

    test "attenuation above 100 % gives a negative FG" do
      input = put_in(Samples.calc_input(:a), [:brand, :attenuation_typical_pct], 102)
      c = Calc.calculate(input)
      # 11.878581 × (1 − 1.02) = −0.237572
      assert_in_delta c.gravity.fg, -0.237572, @d
      assert c.gravity.fg_sg < 1.0
    end

    test "targets: ABV ± 0.3 and SRM ± 1 are off only outside" do
      input =
        Samples.calc_input(:a)
        |> put_in([:brand, :target_abv], 5.2)
        |> put_in([:brand, :target_srm], 6.0)
        |> put_in([:brand, :target_ibu], 31)

      # ABV 4.93 vs 5.2 (0.27 in); SRM 5.09 vs 6.0 (0.91 in); IBU 30.60 vs 31 in
      assert Calc.calculate(input).targets.off == []
      input = input |> put_in([:brand, :target_abv], 5.3) |> put_in([:brand, :target_srm], 6.2)
      assert Calc.calculate(input).targets.off == ["abv", "srm"]
    end

    test "a whirlpool rest override replaces the settings' rest minutes" do
      # A has no hop stand: boil hops get 0.673125 × (20 whirl + 40 rest) after flame out.
      input = put_in(Samples.calc_input(:a), [:version, :whirlpool_min], 40)
      c = Calc.calculate(input)
      assert c.whirlpool_rest_min == 40.0
      assert c.ibu.modified_tinseth > Calc.calculate(Samples.calc_input(:a)).ibu.modified_tinseth
    end

    test "units: weights to lb, mL ↔ L, nothing across kinds" do
      assert Calc.to_lb(8, "oz") == 0.5
      assert_in_delta Calc.to_lb(1000, "g"), 2.204623, @d
      assert_in_delta Calc.to_lb(1, "kg"), 2.204623, @d
      assert Calc.to_lb(3, "lb") == 3.0
      assert Calc.to_lb(3, "mL") == nil
      assert Calc.convert(1500, "mL", "L") == 1.5
      assert Calc.convert(0.25, "L", "mL") == 250.0
      assert_in_delta Calc.convert(1, "lb", "g"), 453.59237, @d
      assert Calc.convert(1, "lb", "mL") == nil
      assert Calc.convert(4, "each", "each") == 4.0
      # A line's amount in oz counts as lb: 24 oz Cascade = the 1.5 lb's IBU.
      input =
        update_in(Samples.calc_input(:a), [:lines], fn lines ->
          Enum.map(lines, &if(&1.id == 4, do: %{&1 | amount: 24, unit: "oz"}, else: &1))
        end)

      assert_in_delta Calc.calculate(input).ibu.tinseth, 34.391038, @d
    end

    test "a blank amount or alpha counts nothing" do
      input =
        update_in(Samples.calc_input(:a), [:lines], fn lines ->
          Enum.map(lines, fn
            %{id: 4} = l -> %{l | alpha_pct: nil}
            %{id: 1} = l -> %{l | amount: nil}
            l -> l
          end)
        end)

      c = Calc.calculate(input)
      assert Enum.find(c.lines, &(&1.id == 4)).ibu.tinseth == 0.0
      # Only Cascade is left: 5.463458 (its gravity changes with the 2-Row gone)
      assert_in_delta c.ibu.tinseth, Enum.find(c.lines, &(&1.id == 5)).ibu.tinseth, @d
      assert c.gravity.og < 11.878581
    end

    test "Amylo300 and zinc: 35 g per 7 bbl of yield, 0.09375 g per kettle bbl" do
      input =
        update_in(Samples.calc_input(:a), [:lines], fn lines ->
          lines ++
            [
              %{
                id: 20,
                section: "process_aid",
                unit: "g",
                use: "fermenter",
                auto: true,
                aid: "amylo"
              },
              %{id: 21, section: "process_aid", unit: "g", use: "kettle", auto: true, aid: "zinc"}
            ]
        end)

      aids = Map.new(Calc.calculate(input).lines, &{&1.id, &1.auto_amount})
      # 35 ÷ 7 × 7 = 35.0; 0.09375 × 7.999698 = 0.749972
      assert_in_delta aids[20], 35.0, @d
      assert_in_delta aids[21], 0.749972, @d
    end
  end
end
