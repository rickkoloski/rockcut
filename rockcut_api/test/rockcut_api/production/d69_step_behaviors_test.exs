defmodule RockcutApi.Production.D69StepBehaviorsTest do
  @moduledoc """
  D69 Stop 1 §A (spec §6.4, §12, L3, L14; decisions 10, 38, 41): the four
  new behaviors (`addition`, `gravity_check`, `fg_check`, `plug_dump`)
  schedule as `plain` did; the migration's types; the `has_result` lock;
  Gravity check without Pass / Fail (old results kept, the failed-tests
  flag no longer counting it); FG check with Pass / Fail and retests.
  """
  use RockcutApi.DataCase

  import RockcutApi.AccountsFixtures
  import RockcutApi.ProductionFixtures

  alias RockcutApi.Production
  alias RockcutApi.Production.{Schedule, Splits, Step, StepType, Steps, Undo}

  @brew ~D[2026-12-02]

  setup do
    %{brewer: user_with_role("employee", "brewery")}
  end

  defp behaviors do
    Repo.all(from(t in StepType, where: is_nil(t.retired_at), select: {t.name, t.behavior}))
    |> Map.new()
  end

  describe "the migration's types" do
    test "behaviors, has_result and built in, FG check after Gravity check" do
      b = behaviors()

      for name <- ~w(PDH FDH Addition Amylo Fining) ++ ["Dry hop"],
          do: assert(b[name] == "addition", name)

      assert b["Gravity check"] == "gravity_check"
      assert b["Plug dump"] == "plug_dump"
      assert b["FG check"] == "fg_check"
      assert b["Diacetyl test"] == "plain"
      assert b["Rouse"] == "plain"

      gc = type!("Gravity check")
      fg = type!("FG check")
      refute gc.has_result
      assert fg.has_result and fg.built_in and fg.on_task_list
      assert is_nil(fg.full_name) and is_nil(fg.starts_phase_id)
      assert fg.position == gc.position + 1
      assert type!("PDH").built_in and type!("Plug dump").built_in and gc.built_in
    end
  end

  describe "plain_like? (they schedule as plain did)" do
    # Dry hop before brew day (a plain-like step may go there), PDH day 3,
    # Gravity check day 6, Plug dump day 8, Set temp day 10, Package day 20.
    defp scenario(ctx, tag) do
      {:ok, t} = Production.create_template(%{"name" => "D69 plain-like #{tag}"})
      [brew] = t.steps
      t = add!(t, "Dry hop", -2, [])
      t = add!(t, "PDH", 3, after: brew)
      t = add!(t, "Gravity check", 6, after: entry(t, "PDH"))
      t = add!(t, "Plug dump", 8, after: entry(t, "Gravity check"))
      t = add!(t, "Set temp", 10, after: entry(t, "Plug dump"), temperature: 34)
      t = add!(t, "Package", 20, after: entry(t, "Set temp - 34°"))
      [] = t.issues

      batch =
        plan!(brand!("Plain-like #{tag}"), t, @brew, %{"tank_ids" => [tank!("FV#{tag}").id]})

      before = rel(layout(batch))

      {:ok, _} =
        Steps.complete(
          named(batch, "Brew day").id,
          %{"no_brew_record" => true, "batch_number" => "#{tag}"},
          ctx.brewer,
          today: @brew
        )

      pdh = named(batch, "PDH")
      {:ok, _} = Steps.move([pdh.id], 1, answer: "move_all")
      moved = rel(layout(batch))

      # A plain-like step can be added before brew day on a batch too.
      {:ok, _} =
        Production.BatchChanges.add_step(reload(batch), %{
          "step_type_id" => type!("Plug dump").id,
          "due_on" => Date.to_iso8601(Date.add(@brew, -1))
        })

      {:ok, %{part_ids: [p1, p2]}} =
        Splits.split(reload(batch), %{
          "due_on" => Date.to_iso8601(Date.add(@brew, 12)),
          "parts" => [
            %{"stays" => true, "volume_bbl" => "12"},
            %{"tank_id" => tank!("FV#{tag}b").id, "volume_bbl" => "8"}
          ]
        })

      # A plain-like step's check-off (D69 Stop 3: a Gravity check now takes a reading, so PDH here).
      pdh = named(batch, "PDH")
      {:ok, _} = Steps.complete(pdh.id, %{}, ctx.brewer, today: pdh.due_on)

      parts =
        for id <- [p1, p2], do: rel(layout(Repo.get!(RockcutApi.Brewing.Batch, id)))

      %{before: before, moved: moved, after: rel(layout(batch)), parts: parts}
    end

    defp rel(rows), do: Enum.map(rows, fn {n, d, v} -> {n, Date.diff(d, @brew), v} end)

    test "a template with PDH, Dry hop, Gravity check and Plug dump schedules, moves and splits the same as plain",
         ctx do
      now = scenario(ctx, "41")

      # The same with every D69 behavior put back to plain.
      Repo.update_all(
        from(t in StepType, where: t.behavior in ~w(addition gravity_check fg_check plug_dump)),
        set: [behavior: "plain"]
      )

      plain = scenario(ctx, "42")
      assert now == plain
      assert {"Dry hop", -2, 0} in now.before
      assert {"Plug dump", -1, 0} in now.after
    end

    test "Steps.plain_like?/1 and StepType.plain_like?/1" do
      for b <- ~w(plain addition gravity_check fg_check plug_dump),
          do: assert(StepType.plain_like?(b))

      for b <- ~w(brew set_temp transfer split cip package yeast_harvest),
          do: refute(StepType.plain_like?(b))

      refute StepType.plain_like?(nil)
      assert Steps.plain_like?(%Step{step_type: type!("FG check")})
      refute Steps.plain_like?(%Step{step_type: nil})
    end
  end

  describe "the has_result lock (L14)" do
    test "Gravity check stays off and FG check on; a change is refused with a sentence" do
      assert {:error, cs} =
               Production.update_step_type(type!("Gravity check"), %{"has_result" => true})

      assert {"Gravity check takes a reading, not Pass / Fail; that can't be changed.", _} =
               cs.errors[:has_result]

      assert {:error, cs} =
               Production.update_step_type(type!("FG check"), %{"has_result" => false})

      assert {"FG check always takes Pass / Fail; that can't be changed.", _} =
               cs.errors[:has_result]

      # Sending the value it has is fine, and so is a rename.
      assert {:ok, gc} =
               Production.update_step_type(type!("Gravity check"), %{
                 "has_result" => false,
                 "name" => "Gravity"
               })

      assert gc.name == "Gravity" and not gc.has_result

      assert {:ok, %{has_result: true}} =
               Production.update_step_type(type!("FG check"), %{"has_result" => "true"})
    end

    test "Diacetyl test and every other type keep the checkbox" do
      assert {:ok, %{has_result: false}} =
               Production.update_step_type(type!("Diacetyl test"), %{"has_result" => false})

      assert {:ok, %{has_result: true}} =
               Production.update_step_type(type!("PDH"), %{"has_result" => true})
    end
  end

  describe "Gravity check without Pass / Fail; FG check with it" do
    setup ctx do
      {:ok, t} = Production.create_template(%{"name" => "D69 checks"})
      [brew] = t.steps
      t = add!(t, "Gravity check", 6, after: brew)
      t = add!(t, "FG check", 9, after: entry(t, "Gravity check"))
      t = add!(t, "Package", 20, after: entry(t, "FG check"))
      [] = t.issues
      batch = plan!(brand!("Checks"), t, @brew, %{"tank_ids" => [tank!("FV51").id]})

      {:ok, _} =
        Steps.complete(
          named(batch, "Brew day").id,
          %{"no_brew_record" => true, "batch_number" => "51"},
          ctx.brewer,
          today: @brew
        )

      Map.put(ctx, :batch, batch)
    end

    defp failed_flags(today) do
      {:ok, s} = Schedule.load(Date.add(today, -30), Date.add(today, 30), today)
      Enum.filter(s.flags, &(&1.kind == "failed_tests"))
    end

    test "a Gravity check checks off with no result needed (D69 Stop 3: with a reading)", ctx do
      gc = named(ctx.batch, "Gravity check")

      {:ok, _} =
        Steps.complete(gc.id, %{"reading" => %{"temp_f" => "68"}}, ctx.brewer, today: gc.due_on)

      assert %{done_on: d, result: nil} = Repo.get!(Step, gc.id)
      assert d == gc.due_on
    end

    test "an old Gravity check with a Pass and a Fail chain still reads right, and no longer flags",
         ctx do
      gc = named(ctx.batch, "Gravity check")
      # Recorded before D69 (has_result was on): a chain of three Fails, then a Pass.
      day = gc.due_on

      r =
        Enum.reduce(1..3, gc, fn i, prev ->
          prev
          |> Ecto.Changeset.change(done_on: Date.add(day, i - 1), result: "fail")
          |> Repo.update!()

          %Step{}
          |> Ecto.Changeset.change(
            Map.take(prev, [:batch_id, :step_type_id, :vessel_index, :phase_id, :on_task_list])
            |> Map.merge(%{due_on: Date.add(day, i), retest_of_id: prev.id, retest_days: 1})
          )
          |> Repo.insert!()
        end)

      r |> Ecto.Changeset.change(done_on: r.due_on, result: "pass") |> Repo.update!()

      results =
        Repo.all(
          from(s in Step,
            where: s.batch_id == ^ctx.batch.id and s.step_type_id == ^gc.step_type_id,
            order_by: s.due_on,
            select: s.result
          )
        )

      assert results == ~w(fail fail fail pass)
      assert failed_flags(day) == []
      # Its type has no result now, so a result can't be changed on it.
      assert {:error, :result_not_here} = Steps.change_result(r.id, %{"result" => "fail"})
    end

    test "an FG check needs Pass / Fail; a Fail adds a retest FG check", ctx do
      fg = named(ctx.batch, "FG check")
      assert {:error, :result_required} = Steps.complete(fg.id, %{}, ctx.brewer, today: fg.due_on)

      {:ok, {%{retest_id: retest}, _}} =
        Undo.track(ctx.brewer, Undo.step_scope([fg.id]), fn ->
          Steps.complete(
            fg.id,
            %{
              "result" => "fail",
              "fail_action" => "retest",
              "retest_days" => 2,
              "answer" => "move_all"
            },
            ctx.brewer,
            today: fg.due_on
          )
        end)

      retest = Repo.get!(Step, retest) |> Repo.preload(:step_type)
      assert retest.step_type.behavior == "fg_check"
      assert retest.retest_of_id == fg.id
      assert retest.due_on == Date.add(fg.due_on, 2)
      assert Repo.get!(Step, fg.id).result == "fail"
    end
  end
end
