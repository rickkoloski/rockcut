defmodule RockcutApiWeb.ProductionErrors do
  @moduledoc """
  D46: how the production controllers answer a refused action. A rule the
  setup enforces is a 422 `{error, message}`; a missing row 404; a
  changeset goes to `FallbackController`. An overlapping out-of-service
  period names the other one (`other_id`, `message`). D50: a staff-code
  refusal on the brewhouse device answers as on the task board
  (`StaffCodeActing.render_error/2`).
  """
  import Plug.Conn, only: [put_status: 2]
  import Phoenix.Controller, only: [json: 2]

  alias RockcutApi.Production
  alias RockcutApi.Production.Steps
  alias RockcutApiWeb.StaffCodeActing

  @messages %{
    invalid_order: "The list changed. Reload and try again.",
    outage_not_current: "That period isn't going on today.",
    built_in: "Built-in step types can't be retired.",
    retired: "That was retired. Restore it first.",
    one_brew_day: "A template has exactly one Brew day.",
    brew_day_fixed: "Brew day stays on day 0 in the first tank and can't be removed.",
    transfer_not_new_tank: "A transfer moves the beer into a new tank.",
    no_such_tank: "That tank doesn't exist yet. Add the Transfer or Filter into it first.",
    link_cycle: "That link would go in a circle.",
    link_order: "A step can't come before the step it follows.",
    link_exists: "Those steps are already linked.",
    link_invalid: "That link can't be added.",
    # D50 §2.7: links on a batch's steps.
    link_pick: "Pick one step to link.",
    link_other_batch: "A step links only to steps of its own batch (or its split).",
    ramp_invalid: "Start and target are whole degrees from 28 to 80°F.",
    ramp_days: "The first day is 0 or later, and the ramp ends by day 365.",
    ramp_flat: "The start and target temperatures are the same.",
    # D47: batches and steps.
    range_invalid: "Pick a range of 7 to 730 days.",
    template_incomplete: "That template is incomplete. Finish it under Set up → Templates first.",
    tank_invalid: "That tank isn't available. Pick another or leave it unassigned.",
    volume_invalid: "Enter a volume more than 0 and under 10,000 bbl.",
    not_planned: "Only a planned batch can be changed that way.",
    not_brewed: "A planned batch gets its number when brew day is checked off.",
    batch_number_required: "Enter the batch number.",
    batch_number_invalid: "A batch number is 1 to 20 characters.",
    days_invalid: "Move by whole days, up to a year.",
    answer_invalid: "Answer “move all” or “move only”.",
    step_done: "That step is already done. Mark it not done first.",
    not_done: "That step isn't done.",
    done_on_invalid: "Enter the day it was done.",
    done_on_future: "A step can't be done in the future.",
    assignee_invalid: "Steps can be assigned to Brewery members only.",
    undo_expired: "It's too late to undo that.",
    # D48: changing a batch.
    name_required: "Give the step a name.",
    name_too_long: "A step name is up to 40 characters.",
    due_on_invalid: "Pick the day.",
    brew_day: "Brew day can't be added or removed.",
    use_split: "Use Split… to split the batch.",
    not_ramp: "That step isn't part of a ramp.",
    step_done_after: "Some steps after that date are already done. Pick a later date.",
    split: "Undo the split first.",
    brand_invalid: "Pick a brand.",
    # D48: splits and clean / dirty marks.
    split_part: "That's a part of a split. Undo the split to change it that way.",
    split_fill: "The Split fills the parts. Use Undo split to take it out.",
    split_method_invalid: "Pick Transfer or Filter.",
    cip_method_invalid: "Pick CIP & Sanitize, CIP - no sani or Sanitize.",
    parts_required: "Split into two parts or more.",
    one_stays: "Only one part can stay in the tank.",
    same_tank: "Two parts can’t go into the same tank.",
    not_split: "That batch isn't split.",
    part_step_done: "Some steps on the parts are already done, so the split can't be undone.",
    tank_in_use: "There's beer in this tank: its state comes from the batch.",
    date_invalid: "Pick a day from the tank's last emptying through today.",
    # D48 DEV QA fix cycle 1.
    before_fill: "The beer isn't in that tank on that day.",
    after_exit: "The beer isn't in that tank on that day.",
    split_before_brew: "The split has to be after brew day.",
    # D48 DEV QA fix cycle 2.
    before_split: "A step can't come before the split.",
    # D49 §3.12b: pencilled batches.
    schedule_first: "Schedule this batch first.",
    flag_muted: "This flag is on a pencilled batch. Schedule the batch to sign it off.",
    # D49 decision 6.1 (QA 8).
    marker_task_list: "A phase marker can't go on the Brewery task list.",
    # D48 DEV QA Z3: the step PATCH doesn't change dates.
    date_not_here: "To change a step's date, move it (or check it off on the day it was done).",
    # D56 §3.2: test results and retests.
    result_required: "Record Pass or Fail.",
    reading_required: "A Gravity check takes a reading: enter a gravity or a temperature.",
    result_invalid: "Pick Pass or Fail.",
    result_not_here: "That step doesn't record a result.",
    fail_action_required: "Choose Retest or Continue as planned.",
    fail_action_invalid: "Choose Retest or Continue as planned.",
    retest_days_invalid: "Retest in 1 to 30 days.",
    retest_not_here: "That step can't be retested. Continue as planned instead.",
    retest_done: "Mark the retest not done first.",
    # D64 §5: the Yeast harvest step.
    yeast_required: "Choose Harvest yeast or Yeast dumped.",
    yeast_outcome_invalid: "Choose Harvest yeast or Yeast dumped.",
    # D66 decision 14 (§6.1): a Brew day with no turn started.
    needs_no_record_approval: "No brew record for this batch. Check off anyway?"
  }

  @doc "The sentence of a refusal code."
  def message(code), do: Map.fetch!(@messages, code)

  @doc """
  D69 lead decision 1.1 #3: the sentence `handle/2` would answer for a
  refusal `reason`, for a reply that succeeded otherwise (a line checked
  whose step stays open). Falls back to a plain sentence.
  """
  def sentence(reason) do
    conn = Plug.Adapters.Test.Conn.conn(%Plug.Conn{}, :post, "/", nil)

    case handle({:error, reason}, conn) do
      %Plug.Conn{resp_body: body} when is_binary(body) ->
        case Jason.decode(body) do
          {:ok, %{"message" => m}} when is_binary(m) -> m
          _ -> "It can't be checked off yet."
        end

      {:error, {:invalid, %{base: [m | _]}}} ->
        m

      _ ->
        "It can't be checked off yet."
    end
  end

  def handle(%Plug.Conn{} = conn, _conn), do: conn
  def handle({:error, %Ecto.Changeset{}} = error, _conn), do: error

  def handle({:error, code} = refusal, conn)
      when code in [:staff_code_required, :staff_code_invalid, :staff_code_not_allowed],
      do: StaffCodeActing.render_error(refusal, conn)

  def handle({:locked, _seconds} = refusal, conn), do: StaffCodeActing.render_error(refusal, conn)

  # D64 §5.2: a question the Harvest dialog asks, then resends with the
  # answer (`yeast_dirty_ok`, `yeast_brink_answer`); one at a time, dirty first.
  def handle({:error, {:yeast_question, kind, brink}}, conn) do
    message =
      case kind do
        :dirty ->
          "#{brink.name} is marked as dirty, record harvest anyway?"

        :has_yeast ->
          "#{brink.name} shows yeast in brink. Do you want to harvest on top or is this brink empty?"
      end

    conn
    |> put_status(:conflict)
    |> json(%{
      error: "yeast_question",
      code: "yeast_question",
      question: if(kind == :dirty, do: "dirty", else: "has_yeast"),
      brink_id: brink.id,
      brink: brink.name,
      # Lead decisions 7 (gap 19): the brink now; a has-yeast answer carries
      # its `yeast.harvest_id` and `yeast.lock_version` back.
      state: Enum.find(RockcutApi.Yeast.Brinks.list(), &(&1.id == brink.id)),
      message: message
    })
  end

  # D66 §7.2 (decision 24): Add yeast asks before recording into a dirty
  # brink, or before dumping the yeast in it for the new record ("dumped and
  # replaced"); the answer carries `record_id` and `record_lock_version`.
  def handle({:error, {:add_yeast_question, kind, brink, record}}, conn) do
    message =
      case kind do
        :dirty ->
          "#{brink.name} is marked as dirty. Add the yeast anyway?"

        :replace ->
          "#{brink.name} has yeast in it with nothing recorded after this date. " <>
            "Was it dumped and replaced with this yeast?"
      end

    conn
    |> put_status(:conflict)
    |> json(%{
      error: "add_yeast_question",
      code: "add_yeast_question",
      question: Atom.to_string(kind),
      brink_id: brink.id,
      brink: brink.name,
      record_id: record && record.id,
      record_lock_version: record && record.lock_version,
      message: message
    })
  end

  # D66 §4.1: a recipe change on a batch with its own copy asks first; the
  # batch dialog resends with `replace_copy: true`.
  def handle({:error, :replace_own_recipe}, conn) do
    conn
    |> put_status(:unprocessable_entity)
    |> json(%{
      error: "replace_own_recipe",
      code: "replace_own_recipe",
      message: Production.Batches.replace_own_recipe_sentence()
    })
  end

  # D64 Stop 4: a batch that yeast was pitched into or harvested from isn't deleted.
  def handle({:error, {:batch_yeast_source, _, _, _} = reason}, conn),
    do: handle_yeast_block(reason, conn)

  def handle({:error, {kind, _} = reason}, conn)
      when kind in [:batch_has_yeast, :batch_has_checks, :batch_has_stock],
      do: handle_yeast_block(reason, conn)

  # D64 §5.4 (decision 12): un-check and Undo of a harvest something followed.
  def handle({:error, {:yeast_locked, brink}}, conn) do
    conn
    |> put_status(:conflict)
    |> json(%{
      error: "yeast_locked",
      message:
        "#{brink.name} has been pitched from or counted since this harvest. The harvest can't be un-checked."
    })
  end

  # D64 §5.4: an Undo that would check a harvest off again.
  def handle({:error, :yeast_recheck}, conn) do
    conn
    |> put_status(:conflict)
    |> json(%{error: "yeast_recheck", message: "Check it off again to record the harvest."})
  end

  # D64: the harvest's own refusals (`Yeast.Harvests`: a weight, the brink,
  # "YB2 has 18 lb") answer as on the yeast routes (`FallbackController`).
  def handle({:error, {:invalid, errors}} = error, _conn) when is_map(errors), do: error
  def handle({:error, {:conflict, message}} = error, _conn) when is_binary(message), do: error

  def handle({:error, :forbidden}, conn),
    do: conn |> put_status(:forbidden) |> json(%{error: "Forbidden"})

  def handle({:error, :not_found}, conn),
    do: conn |> put_status(:not_found) |> json(%{error: "not_found", message: "Not found"})

  def handle({:error, :outage_overlap, other}, conn) do
    conn
    |> put_status(:unprocessable_entity)
    |> json(%{
      error: "outage_overlap",
      message:
        "That overlaps another period (#{Production.period_label(other)}). Change that one instead.",
      other_id: other.id
    })
  end

  def handle({:error, :tank_in_use, batches}, conn) do
    conn
    |> put_status(:unprocessable_entity)
    |> json(%{
      error: "tank_in_use",
      message:
        "Unfinished steps are planned in this tank: #{Enum.map_join(batches, ", ", & &1.label)}. Move them first.",
      batches: batches
    })
  end

  # D47 task 0 (N1): transfers stay in day order.
  def handle({:error, {:transfer_order, side, day}}, conn) do
    conn
    |> put_status(:unprocessable_entity)
    |> json(%{
      error: "transfer_order",
      message:
        "Transfers stay in day order: this one would come #{side} the transfer on day #{day}.",
      day: day
    })
  end

  # D56 §3.5 (5210): a link refused in a template step's Save names the link.
  def handle({:error, {:link_refused, code, label}}, conn) do
    conn
    |> put_status(:unprocessable_entity)
    |> json(%{
      error: Atom.to_string(code),
      message: "#{label}: #{Map.get(@messages, code, "That link can't be added.")}",
      link: label
    })
  end

  # D47 task 0 (N3): the most a ramp can change per day is the whole gap.
  def handle({:error, {:ramp_change, gap}}, conn) do
    conn
    |> put_status(:unprocessable_entity)
    |> json(%{
      error: "ramp_change",
      message:
        "The change per day is a whole number of degrees from 1 to #{gap}° (the gap between start and target).",
      max: gap
    })
  end

  # D47: "#40 is already Galactic #40."
  def handle({:error, {:batch_number_taken, number, other}}, conn) do
    conn
    |> put_status(:unprocessable_entity)
    |> json(%{error: "batch_number_taken", message: "##{number} is already #{other}."})
  end

  # D47: an off-plan move or check-off with steps following needs an answer;
  # the preview is what the prompt shows.
  def handle({:error, {:answer_required, preview}}, conn) do
    conn
    |> put_status(:unprocessable_entity)
    |> json(%{
      error: "answer_required",
      message: "Choose whether the following steps move too.",
      preview: preview
    })
  end

  # D48 DEV QA M3, N1: a transfer or a part into the tank the beer is
  # already in, or goes into next ("…next, on Fri Dec 18."). R3: a split
  # names the part ("Part 1: …").
  # Fix cycle 4: on a split's tree, "Part 2 can't go into Q1TA: part 1 stays
  # there." / "… part 2 goes there."
  def handle({:error, {:part, n, {:stays_there, name, m}}}, conn),
    do: same_tank(conn, "Part #{n} can't go into #{name}: part #{m} stays there.")

  def handle({:error, {:part, n, {:goes_there, name, m}}}, conn),
    do: same_tank(conn, "Part #{n} can't go into #{name}: part #{m} goes there.")

  def handle({:error, {:part, n, reason}}, conn)
      when is_tuple(reason) and elem(reason, 0) == :same_tank,
      do: same_tank(conn, "Part #{n}: " <> same_tank_message(reason))

  def handle({:error, {:same_tank, name}}, conn),
    do: same_tank(conn, same_tank_message({:same_tank, name}))

  def handle({:error, {:same_tank, _, _} = reason}, conn),
    do: same_tank(conn, same_tank_message(reason))

  # D48 (P76): "The parts add up to 18 bbl, but Galactic #40 is 20 bbl."
  def handle({:error, {:volumes_must_add_up, total, volume, label}}, conn) do
    conn
    |> put_status(:unprocessable_entity)
    |> json(%{
      error: "volumes_must_add_up",
      message: "The parts add up to #{bbl(total)} bbl, but #{label} is #{bbl(volume)} bbl."
    })
  end

  # D48 DEV QA Y2: a Split, Transfer/Filter or Package waits for brew day,
  # and brew day stays done while one of them is.
  def handle({:error, {:before_brew_day, :check_off}}, conn),
    do: refused(conn, "before_brew_day", "Check off brew day first.")

  # D56 §3.1: a pre-brew step stays before its batch's first Brew day.
  def handle({:error, {:before_brew_day, :pre_brew} = reason}, conn),
    do: refused(conn, Steps.refusal(reason))

  # D56 decision 21: brew day not before a finished pre-brew step.
  def handle({:error, {:before_brew_day, {:pre_brew_done, _, _}} = reason}, conn),
    do: refused(conn, Steps.refusal(reason))

  # D56 §3.1 (decision 7): only a plain step goes before brew day.
  # D56 decision 23.
  def handle({:error, {:after_done_step, _, _} = reason}, conn),
    do: refused(conn, Steps.refusal(reason))

  # D56 decision 26 (DEV gap 13).
  def handle({:error, {:brew_first, name}}, conn),
    do: refused(conn, "brew_first", "Brew day comes first. #{name} can't be done before it.")

  # D56 decision 26, the lead's mirror: brew day stays done while a later step is.
  def handle({:error, {:done_after_brew, name}}, conn),
    do: refused(conn, "done_after_brew", "Mark #{name} not done first.")

  # D56 decision 24 (DEV gap 12): Mark not done on a brew day a finished
  # pre-brew step holds in place.
  def handle({:error, {:pre_brew_done, name}}, conn),
    do: refused(conn, "pre_brew_done", "Mark #{name} not done first.")

  def handle({:error, {:not_before_brew, _} = reason}, conn),
    do: refused(conn, Steps.refusal(reason))

  def handle({:error, {:exit_done, name}}, conn),
    do: refused(conn, "exit_done", "Mark #{name} not done first.")

  # D48 DEV QA Z1: a part's exit waits for its parent's Split, and the Split
  # stays done while a part's exit is.
  def handle({:error, {:before_split, :check_off, name}}, conn),
    do: refused(conn, "before_split", "Check off #{name} first.")

  def handle({:error, {:part_exit_done, label, name}}, conn),
    do: refused(conn, "part_exit_done", "Mark #{label}: #{name} not done first.")

  # D48 DEV QA Y1: a split moves with its parts, so not while a part's step is done.
  def handle({:error, {:part_done, label, name}}, conn),
    do:
      refused(
        conn,
        "part_step_done",
        "#{label}: #{name} is already done, so the split can't move. Mark it not done first."
      )

  # D50 decision 3: someone else's change, people and the device alike.
  def handle({:error, {:undo_not_yours, name}}, conn) do
    conn
    |> put_status(:forbidden)
    |> json(%{
      error: "undo_not_yours",
      message: "Only #{name || "the person who made it"} can undo this."
    })
  end

  # D47 plan decision 5.
  def handle({:error, :undo_stale}, conn) do
    conn
    |> put_status(:conflict)
    |> json(%{error: "undo_stale", message: "Something changed since. Nothing was undone."})
  end

  def handle({:error, code}, conn) when is_map_key(@messages, code) do
    conn
    |> put_status(:unprocessable_entity)
    |> json(%{error: Atom.to_string(code), message: Map.fetch!(@messages, code)})
  end

  defp refused(conn, %{error: code, message: message}), do: refused(conn, code, message)

  defp refused(conn, code, message) do
    conn
    |> put_status(:unprocessable_entity)
    |> json(%{error: code, message: message})
  end

  defp same_tank(conn, message) do
    conn
    |> put_status(:unprocessable_entity)
    |> json(%{error: "same_tank", message: message})
  end

  defp same_tank_message({:same_tank, name}), do: "The beer is already in #{name}."
  defp same_tank_message({:same_tank, name, nil}), do: "The beer goes into #{name} next."

  defp same_tank_message({:same_tank, name, day}),
    do: "The beer goes into #{name} next, on #{Calendar.strftime(day, "%a %b %-d")}."

  defp bbl(nil), do: "0"
  defp bbl(%Decimal{} = d), do: d |> Decimal.normalize() |> Decimal.to_string(:normal)

  # D64 Stop 4, D66 (LEAD 2): the batch delete's yeast refusal, one sentence.
  defp handle_yeast_block(reason, conn) do
    conn
    |> put_status(:unprocessable_entity)
    |> json(%{
      error: "batch_has_yeast",
      message: RockcutApi.Production.Batches.yeast_message(reason)
    })
  end
end
