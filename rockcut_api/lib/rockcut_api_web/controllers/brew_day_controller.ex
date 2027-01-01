defmodule RockcutApiWeb.BrewDayController do
  @moduledoc """
  D66 Stop 2 (spec §5.1–5.3, §5.8, §6, §11): a batch's turn screen
  (`Production.BrewDay`).

  `GET /api/production/batches/:id/turns/:number`: the turn (status, brew
  date, holder, recipe), its lines in Brew Log groups with their checks, the
  water salts by part, the lots each line can draw from, the History and,
  after a day's last turn, the brew-day step to check off.

  Writes (Brewery members and owners; the brewhouse device with a person's
  staff code, decided for that person with the same action,
  `Authz` `{:brew_turn, batch}`):

    * `POST …/turns/:number/start` `{recipe_version_id, brew_date,
      batch_number, lock_version, preview}`;
    * `POST …/turns/:number/checks` `{line_id | salt_id + salt_part, amount |
      sacks + loose, lots, salt_timing, client_id}`;
    * `PATCH /api/production/turn_checks/:id` `{amount | sacks + loose, lots,
      salt_timing, lock_version}` (a correction) and `DELETE` (un-check,
      `lock_version` in the body);
    * `POST …/turns/:number/finish` `{lock_version, preview}`;
    * `POST …/turns/:number/hand_over` `{lock_version}`;
    * `PATCH …/turns/:number/lines/:line_id` `{scope: turn | remaining,
      amount_text, preferred_lot_id, product_id, use, minutes, of}` (the turn
      screen's Change, `BatchCopy.change_line/4`).

  Stop 3 (§5.4–5.7, §8; L8):

    * `POST …/turns/:number/readings` `{key, value, unit (sg | plato), at
      (now | HH:MM | ISO), day, on_schedule, lock_version, client_id}` sets a reading (blank
      clears it); `DELETE …/turns/:number/readings/:key` `{lock_version}`
      clears one (`BrewDay.set_reading/4`, `clear_reading/5`);
    * `POST …/turns/:number/lines` `{section, product_id | ingredient_id +
      form, amount_text, use, minutes}` adds a brew-day line to the turn
      (Add line, the sugar calculator); `DELETE …/turns/:number/lines/:line_id`
      takes back one not checked;
    * `POST /api/batches/:id/turns/:number/bittering_draft` `{lb}` (people
      only, in the people-only Brewery scope): a draft
      of the turn's recipe with its bittering hop at `lb` (decision 20).

  Stop 4 (§7, decision 15; §5.2 item 12): `POST …/turns/:number/pitches`,
  `PATCH`/`DELETE /api/production/turn_pitches/:id` (correct, remove),
  `POST /api/production/turn_pitches/:id/link` (Link a source) and
  `POST …/turns/:number/notes`. The screen adds `yeast` (the Pitch section,
  `TurnPitches.screen/3`) and `notes`.

  The screen adds `readings` (by key), `rows` (the reading rows in Brew Log
  order with their targets), `targets`, `ledger`, `hops` (IBU per line),
  `swap` (`?aim=recipe | batch_average` on turn 2+), `sugar` and
  `bittering_default` (`Production.TurnCalc`).

  Each write answers with the screen (`show`'s body), plus `check`,
  `switched` and `repeat` for a check, `check_off` for a finish. A line
  someone else checked, or a check changed since, is 409 `stale_check` with
  the sentence; a turn changed since is 409 `stale_turn`.
  """
  use RockcutApiWeb, :controller

  import Ecto.Query

  alias RockcutApi.{Authz, ReadMemo, Repo}
  alias RockcutApi.Brewing.{Batch, BrewTurn, IngredientLot}
  alias RockcutApi.Ingredients.{LotPool, Products}

  alias RockcutApi.Production.{
    BatchCopy,
    BatchRecipe,
    Batches,
    BitteringAnswers,
    BrewDay,
    BrewTurnCheck,
    BrewTurnReading,
    BrewTurns,
    PlannedPitch,
    TurnCalc,
    TurnPitches,
    TurnPresence,
    TurnSentences,
    TurnTimes
  }

  alias RockcutApi.Recipes.Version
  alias RockcutApi.Scheduling.Recurrence
  alias RockcutApiWeb.{ProductionErrors, StaffCodeActing}

  action_fallback RockcutApiWeb.FallbackController

  @doc """
  §5.1 (at the gate): the Brewery Dashboard's Brew card,
  `GET /api/production/brew_queue` (`Production.BrewQueue.list/1`).
  """
  def brew_queue(conn, _params) do
    with :ok <- allow(conn, :read) do
      json(conn, %{data: RockcutApi.Production.BrewQueue.list()})
    end
    |> ProductionErrors.handle(conn)
  end

  @doc """
  §5.1 (at the gate): the turn a Brew button opens,
  `GET /api/production/batches/:id/next_turn`: `%{number, status}`, or
  `null` when every turn is finished.
  """
  def next_turn(conn, %{"id" => id}) do
    with :ok <- allow(conn, :read),
         {:ok, batch} <- fetch(id) do
      json(conn, %{data: RockcutApi.Production.BrewQueue.next_turn(batch)})
    end
    |> ProductionErrors.handle(conn)
  end

  def show(conn, %{"id" => id, "number" => number}) do
    with :ok <- allow(conn, :read),
         {:ok, batch} <- fetch(id),
         {:ok, turn} <- fetch_turn(batch, number) do
      json(conn, screen(batch, turn, conn.assigns.current_user, conn.params))
    end
    |> ProductionErrors.handle(conn)
  end

  def start(conn, %{"id" => id, "number" => number} = params) do
    preview? = params["preview"] in [true, "true"]

    with :ok <- allow(conn, :start),
         {:ok, actor} <- actor(conn, :start, preview?),
         {:ok, batch} <- fetch(id) do
      case BrewDay.start_turn(batch, number, params, actor) do
        {:ok, %{} = preview} when preview? ->
          json(conn, %{data: %{preview: preview}})

        {:ok, {turn, renumbered}} ->
          reply(conn, batch, turn, actor, %{renumbered: renumbered})

        other ->
          other
      end
    end
    |> errors(conn)
  end

  def check(conn, %{"id" => id, "number" => number} = params) do
    with :ok <- allow(conn, :check),
         {:ok, actor} <- actor(conn, :check),
         {:ok, batch} <- fetch(id),
         {:ok, result} <- BrewDay.check(batch, number, params, actor) do
      turn = Repo.get!(BrewTurn, result.check.brew_turn_id)

      reply(conn, batch, turn, actor, %{
        check: check_json(result.check, turn),
        switched: Enum.map(result.switched, &%{&1 | amount: fmt(&1.amount)}),
        repeat: result.repeat
      })
    end
    |> errors(conn)
  end

  def correct(conn, %{"id" => check_id} = params) do
    with :ok <- allow(conn, :correct),
         {:ok, actor} <- actor(conn, :correct),
         {:ok, batch, turn} <- check_turn(check_id),
         {:ok, result} <- BrewDay.correct(check_id, params, actor) do
      reply(conn, batch, turn, actor, %{
        check: check_json(result.check, turn),
        switched: Enum.map(result.switched, &%{&1 | amount: fmt(&1.amount)})
      })
    end
    |> errors(conn)
  end

  def uncheck(conn, %{"id" => check_id} = params) do
    with :ok <- allow(conn, :uncheck),
         {:ok, actor} <- actor(conn, :uncheck),
         {:ok, batch, turn} <- check_turn(check_id),
         {:ok, _} <- BrewDay.uncheck(check_id, params, actor) do
      reply(conn, batch, turn, actor, %{})
    end
    |> errors(conn)
  end

  def finish(conn, %{"id" => id, "number" => number} = params) do
    preview? = params["preview"] in [true, "true"]

    with :ok <- allow(conn, :finish),
         {:ok, actor} <- actor(conn, :finish, preview?),
         {:ok, batch} <- fetch(id) do
      case BrewDay.finish_turn(batch, number, params, actor) do
        {:ok, %{missing_lines: _} = preview} ->
          json(conn, %{data: %{preview: preview}})

        {:ok, %{turn: turn, check_off: check_off}} ->
          reply(conn, batch, turn, actor, %{check_off: check_off})

        other ->
          other
      end
    end
    |> errors(conn)
  end

  @doc """
  POST …/turns/:number/undo_start (LEAD 4): the turn is Not started again
  (`BrewDay.undo_start/4`: its holder or a Brewery manager; refused once
  anything is recorded on it). The answer is the turn screen as it is now,
  with `renumbered`.
  """
  def undo_start(conn, %{"id" => id, "number" => number} = params) do
    with :ok <- allow(conn, :undo_start),
         {:ok, actor} <- actor(conn, :undo_start),
         {:ok, batch} <- fetch(id),
         {:ok, {_turn, renumbered}} <- BrewDay.undo_start(batch, number, params, actor),
         {:ok, batch} <- fetch(id),
         {:ok, turn} <- fetch_turn(batch, number) do
      reply(conn, batch, turn, actor, %{renumbered: renumbered})
    end
    |> errors(conn)
  end

  ## The pitch and the notes (Stop 4)

  @doc """
  POST …/turns/:number/pitches `{source (brink | lot | none), product_id,
  brink_id, lb, lot_id, quantity, pitched_on, note, lock_version (the
  brink's record), client_id}` (§7.1, `TurnPitches.pitch/4`). The answer is
  the screen with `pitch` and `repeat`.
  """
  def pitch(conn, %{"id" => id, "number" => number} = params) do
    with :ok <- allow(conn, :pitch),
         {:ok, actor} <- actor(conn, :pitch),
         {:ok, batch} <- fetch(id),
         {:ok, result} <- BrewDay.pitch(batch, number, params, actor),
         {:ok, turn} <- fetch_turn(batch, number) do
      reply(conn, batch, turn, actor, %{
        pitch: TurnPitches.pitch_json(result.pitch),
        repeat: result.repeat
      })
    end
    |> errors(conn)
  end

  @doc "PATCH /api/production/turn_pitches/:id `{lb | quantity, note, pitched_on, lock_version}`."
  def correct_pitch(conn, %{"id" => pitch_id} = params) do
    with :ok <- allow(conn, :pitch),
         {:ok, actor} <- actor(conn, :pitch),
         {batch, turn} <- TurnPitches.turn_of(pitch_id) || {:error, :not_found},
         {:ok, result} <- TurnPitches.correct(pitch_id, params, actor) do
      reply(conn, batch, turn, actor, %{pitch: TurnPitches.pitch_json(result.pitch)})
    end
    |> errors(conn)
  end

  @doc "DELETE /api/production/turn_pitches/:id `{lock_version}` (D64's rules)."
  def remove_pitch(conn, %{"id" => pitch_id} = params) do
    with :ok <- allow(conn, :remove_pitch),
         {:ok, actor} <- actor(conn, :remove_pitch),
         {batch, turn} <- TurnPitches.turn_of(pitch_id) || {:error, :not_found},
         {:ok, _turn} <- TurnPitches.remove(pitch_id, params, actor) do
      reply(conn, batch, turn, actor, %{})
    end
    |> errors(conn)
  end

  @doc """
  POST /api/production/turn_pitches/:id/link `{source (brink | lot),
  brink_id, record_lock_version, lot_id, quantity, lb, lock_version}`
  (§7.1): a Yeast source needed pitch gets its source, the draw dated the
  pitch day.
  """
  def link_source(conn, %{"id" => pitch_id} = params) do
    with :ok <- allow(conn, :link_source),
         {:ok, actor} <- actor(conn, :link_source),
         {batch, turn} <- TurnPitches.turn_of(pitch_id) || {:error, :not_found},
         {:ok, result} <- TurnPitches.link(pitch_id, params, actor) do
      reply(conn, batch, turn, actor, %{pitch: TurnPitches.pitch_json(result.pitch)})
    end
    |> errors(conn)
  end

  @doc """
  PUT …/turns/:number/planned_pitch_source `{planned_pitch_source,
  lock_version?}` (D72 Stop 4, §7.1): change the batch's planned pitch
  source from the turn screen's Post Boil pitch line ("brink:3", "lot:7",
  or blank for none). Any Brewery member; the brewhouse device with a staff
  code (`Authz` `:planned_source`), logged with the person and "on <device>".
  Answers the turn screen.
  """
  def planned_source(conn, %{"id" => id, "number" => number} = params) do
    with :ok <- allow(conn, :planned_source),
         {:ok, actor} <- actor(conn, :planned_source),
         {:ok, batch} <- fetch(id),
         {:ok, turn} <- fetch_turn(batch, number),
         {:ok, batch} <- PlannedPitch.set_from_turn(batch, number, params, actor) do
      reply(conn, batch, turn, actor, %{})
    end
    |> errors(conn)
  end

  @doc "POST …/turns/:number/notes `{notes, previous}` (saved like a reading)."
  def notes(conn, %{"id" => id, "number" => number} = params) do
    with :ok <- allow(conn, :notes),
         {:ok, actor} <- actor(conn, :notes),
         {:ok, batch} <- fetch(id),
         {:ok, turn} <- BrewDay.set_notes(batch, number, params, actor) do
      reply(conn, batch, turn, actor, %{})
    end
    |> errors(conn)
  end

  ## Readings, added lines, the bittering draft (Stop 3)

  def reading(conn, %{"id" => id, "number" => number} = params) do
    with :ok <- allow(conn, :reading),
         {:ok, actor} <- actor(conn, :reading),
         {:ok, batch} <- fetch(id),
         {:ok, result} <- BrewDay.set_reading(batch, number, params, actor),
         {:ok, turn} <- fetch_turn(batch, number) do
      reply(conn, batch, turn, actor, %{
        reading: result.reading && reading_json(BrewDay.load_reading(result.reading.id)),
        repeat: result.repeat
      })
    end
    |> errors(conn)
  end

  def clear_reading(conn, %{"id" => id, "number" => number, "key" => key} = params) do
    with :ok <- allow(conn, :reading),
         {:ok, actor} <- actor(conn, :reading),
         {:ok, batch} <- fetch(id),
         {:ok, turn} <- BrewDay.clear_reading(batch, number, key, params, actor) do
      reply(conn, batch, turn, actor, %{})
    end
    |> errors(conn)
  end

  def add_line(conn, %{"id" => id, "number" => number} = params) do
    with :ok <- allow(conn, :add_line),
         {:ok, actor} <- actor(conn, :add_line),
         {:ok, batch} <- fetch(id),
         {:ok, line} <- BrewDay.add_line(batch, number, params, actor),
         {:ok, turn} <- fetch_turn(batch, number) do
      added =
        case line do
          %RockcutApi.Production.BatchRecipeSalt{id: id} -> %{added_salt_id: id}
          %{id: id} -> %{added_line_id: id}
        end

      reply(conn, batch, turn, actor, added)
    end
    |> errors(conn)
  end

  def remove_line(conn, %{"id" => id, "number" => number, "line_id" => line_id}) do
    with :ok <- allow(conn, :add_line),
         {:ok, actor} <- actor(conn, :add_line),
         {:ok, batch} <- fetch(id),
         {:ok, turn} <- BrewDay.remove_added_line(batch, number, line_id, actor) do
      reply(conn, batch, turn, actor, %{})
    end
    |> errors(conn)
  end

  @doc """
  DELETE …/turns/:number/salts/:salt_id (D72 Stop 4): take back a water salt
  added on brew day, while unchecked (`BrewDay.remove_added_salt/4`; the
  same permission as Add line).
  """
  def remove_salt(conn, %{"id" => id, "number" => number, "salt_id" => salt_id}) do
    with :ok <- allow(conn, :add_line),
         {:ok, actor} <- actor(conn, :add_line),
         {:ok, batch} <- fetch(id),
         {:ok, turn} <- BrewDay.remove_added_salt(batch, number, salt_id, actor) do
      reply(conn, batch, turn, actor, %{})
    end
    |> errors(conn)
  end

  @doc """
  POST …/turns/:number/bittering_draft `{lb, answer}` (decision 20; D72
  7094, decisions 25–26): the turn's answer to the bittering default's
  question. `answer` `"yes"` (default): a new draft of the turn's recipe
  version with its bittering hop at `lb`, once per turn and line (a repeat
  answers the first draft); `"no"`: kept, not asked again. The published
  version never changes. People only (`Authz` `:bittering_draft`). Answers
  `{data: {answer, version_id, recipe_id, name, label, repeat}}`.
  """
  def bittering_draft(conn, %{"id" => id, "number" => number} = params) do
    with :ok <- allow(conn, :bittering_draft),
         {:ok, batch} <- fetch(id),
         {:ok, %{answer: answer, draft: draft, repeat: repeat}} <-
           BitteringAnswers.answer(
             batch,
             number,
             Map.take(params, ["lb", "answer"]),
             conn.assigns.current_user
           ) do
      json(conn, %{
        data: %{
          answer: answer,
          version_id: draft && draft.id,
          recipe_id: draft && draft.recipe_id,
          name: draft && draft.name,
          label: draft && Version.display_label(draft),
          repeat: repeat
        }
      })
    end
    |> errors(conn)
  end

  def hand_over(conn, %{"id" => id, "number" => number} = params) do
    with :ok <- allow(conn, :hand_over),
         {:ok, actor} <- actor(conn, :hand_over),
         {:ok, batch} <- fetch(id),
         {:ok, turn} <- BrewDay.hand_over(batch, number, params, actor) do
      reply(conn, batch, turn, actor, %{})
    end
    |> errors(conn)
  end

  @change_keys ~w(amount_text preferred_lot_id product_id ingredient_id form use minutes skipped)

  def change_line(conn, %{"id" => id, "number" => number, "line_id" => line_id} = params) do
    with :ok <- allow(conn, :change_line),
         {:ok, actor} <- actor(conn, :change_line),
         {:ok, batch} <- fetch(id),
         {:ok, turn} <- fetch_turn(batch, number),
         :ok <- not_checked(turn, line_id, params["of"]),
         # D72 Stop 2 (decision 12): a change before Start is logged on the turn too.
         shown = turn.id != nil && shown_line(batch, turn, line_id, params["of"]),
         {:ok, _} <-
           BatchCopy.change_line(batch, line_id, Map.take(params, @change_keys),
             scope: scope(params["scope"]),
             turn: turn.turn_number,
             actor: actor,
             of: params["of"],
             previous: params["previous"]
           ) do
      if turn.id != nil do
        changes = Map.take(params, @change_keys)
        after_ = shown_line(Repo.get!(Batch, batch.id), turn, line_id, params["of"])

        # D66 local QA gap 14: the History and the batch Log name the line and
        # say what changed. D72 7097 (decision 27): each changed field's
        # before and after; a save that changes nothing writes no line.
        case shown && TurnSentences.change_fields(with_lot(shown), with_lot(after_)) do
          {before, after_fields} ->
            BrewDay.event!(turn, "changed", actor, %{
              line_id:
                (after_ && after_.batch_line_id) || RockcutApi.Ids.parse(to_string(line_id)),
              scope: params["scope"] || "turn",
              changes: changes,
              line: BrewDay.line_name(shown),
              text: BrewDay.change_text(shown, changes),
              before: before,
              after: after_fields
            })

          _ ->
            :ok
        end
      end

      reply(conn, batch, Repo.get!(BrewTurn, turn.id), actor, %{})
    end
    |> errors(conn)
  end

  ## The screen

  # D74 Stop 4: the screen is a read; inside `ReadMemo.run/1` its lookups by
  # the same arguments (a version, a turn's checks, a product's lots …) are
  # read once, as on the batch page. Writes answer with it after they commit.
  defp screen(%Batch{} = batch, %BrewTurn{} = turn, viewer, params),
    do: ReadMemo.run(fn -> do_screen(batch, turn, viewer, params) end)

  defp do_screen(%Batch{} = batch, %BrewTurn{} = turn, viewer, params) do
    batch = Repo.get!(Batch, batch.id) |> Repo.preload(:brand)

    turn =
      if(turn.id, do: Repo.get!(BrewTurn, turn.id), else: turn)
      |> Repo.preload([:holder, :started_by, :finished_by])

    LotPool.prefill_batch(batch)
    {read, lines, salts} = BrewDay.turn_lines(batch, turn)
    prefill_lots(lines, salts)
    pnums = Batches.p_numbers()
    lots = item_lots(lines, salts)
    continued = continued(batch, turn, lots)
    version = read.version_id && Repo.get(Version, read.version_id)
    readings = TurnCalc.readings(turn.id)
    now = DateTime.utc_now(:second)

    calc =
      if turn.id do
        others = TurnCalc.turn_summaries(batch, turn)
        TurnCalc.build(batch, turn, lines, readings, aim: aim(params["aim"]), others: others)
      else
        TurnCalc.build(batch, turn, lines, readings, aim: aim(params["aim"]))
      end

    %{
      data: %{
        batch: %{
          id: batch.id,
          label: Batches.label(batch, pnums),
          number: Batches.number_label(batch, pnums),
          brand: batch.brand && batch.brand.name,
          status: batch.status,
          turns: batch.turns,
          packaged: batch.status in ["completed", "dumped"],
          no_brew_record: BrewDay.no_record?(batch.id),
          lock_version: batch.lock_version
        },
        turn: %{
          id: turn.id,
          number: turn.turn_number,
          of: batch.turns,
          day: BrewDay.turn_day(batch, turn.turn_number),
          status: turn.status,
          brew_date: turn.brew_date,
          # D73 §4.1: the two days its times fall on, and whether Start was pressed after the first.
          days: if(turn.brew_date || turn.started_at, do: TurnTimes.days(turn, now), else: []),
          entered_later: TurnTimes.entered_later?(turn),
          started_at: turn.started_at,
          started_by: person(turn.started_by),
          finished_at: turn.finished_at,
          finished_by: person(turn.finished_by),
          holder: person(turn.holder),
          # D72 Stop 2: "Brewing: Ana on Brewhouse".
          holder_device: BrewDay.holder_device(turn),
          lock_version: turn.lock_version,
          recipe_version_id: read.version_id,
          recipe_label: version && BatchRecipe.label(version),
          own_recipe: read.source == :copy,
          fixed: BrewTurns.fixed?(turn),
          recipe_less: is_nil(read.version_id)
        },
        editable: batch.status not in ["completed", "dumped"],
        lines:
          Enum.map(lines, fn l ->
            planned =
              TurnTimes.planned_added_at(
                l,
                turn,
                TurnCalc.times(readings),
                calc.clock.minutes.boil,
                now
              )

            l |> line_json(turn, lots, continued) |> Map.put(:planned_added_at, planned)
          end),
        salts: Enum.map(salts, &salt_json(&1, turn)),
        # D74 Stop 4 (step 6, Matt): the lot lists leave out used-up lots
        # the batch doesn't use or point to (`LotPool.listed?/1`); the
        # line's expected lot and pack still read the whole list.
        lots:
          Map.new(lots, fn {key, ls} ->
            {item_key(key), ls |> Enum.filter(&LotPool.listed?/1) |> Enum.map(&lot_json/1)}
          end),
        readings: Map.new(readings, fn {k, r} -> {k, reading_json(r)} end),
        rows: calc.rows,
        targets: calc.targets,
        ledger: calc.ledger,
        hops: calc.hops,
        swap: calc.swap,
        sugar: calc.sugar,
        bittering_default: calc.bittering_default,
        batch_ibu: calc.batch,
        # D72 Stop 3: the timers' step minutes and the boil clock.
        clock: calc.clock,
        # D73 §4.3: what each time row's On schedule enters.
        planned_times:
          TurnTimes.planned_times(
            turn,
            calc.schedule.rows,
            TurnCalc.times(readings),
            calc.schedule.minutes,
            now
          ),
        check_off: if(turn.status == "finished", do: BrewDay.check_off(batch, turn)),
        # D72 Stop 4 (§10, L15): the day's Brew day step for Check off now and
        # "Brew day not checked off · Check off".
        brew_day_step: if(turn.id, do: BrewDay.brew_day_step(batch, turn)),
        # Undo start's refusal once Brew day is checked off (D72 Stop 6f gap 37) or yeast is pitched (D73 Stop 7c).
        undo_start_refused: BrewDay.undo_start_refused(batch, turn),
        history: if(turn.id, do: Enum.map(BrewDay.events(turn.id), &event_json/1), else: []),
        # D72 7094: the drafts a Yes made on this turn ("Draft 2 made · Open").
        bittering_drafts: BitteringAnswers.drafts(turn.id),
        # Stop 4: the Pitch section and the turn's notes.
        yeast: TurnPitches.screen(batch, turn, read.lines),
        notes: turn.notes,
        viewer: %{
          id: viewer.id,
          device: Authz.device?(viewer),
          # D72 Stop 6a gap 13 (LEAD 4): Undo start shows only for whom the API
          # allows it (the holder or a Brewery manager); on the brewhouse
          # device the staff code's person decides, so it shows there.
          can_undo_start:
            Authz.device?(viewer) or
              (turn.id != nil and Authz.can?(viewer, :undo_start, {:brew_turn, turn}))
        },
        # D72 Stop 1 (L12): the others who read this turn in the last 60 s.
        also_here: TurnPresence.seen({batch.id, turn.turn_number}, viewer)
      }
    }
  end

  defp reply(conn, batch, turn, actor, extra) do
    body = screen(batch, turn, conn.assigns.current_user, conn.params)
    body = %{body | data: Map.merge(body.data, extra)}

    body =
      if actor.on_device_id, do: Map.put(body, :recorded_as, actor.name), else: body

    json(conn, body)
  end

  defp line_json(l, turn, lots, continued) do
    item_lots = Map.get(lots, l.item, [])

    expected =
      cond do
        l.check -> nil
        true -> expected_lot(l, item_lots, continued)
      end

    %{
      key: if(l.batch_line_id, do: "line:#{l.batch_line_id}", else: "vline:#{l.id}"),
      id: l.batch_line_id,
      version_line_id: if(is_nil(l.batch_line_id), do: l.id),
      group: l.group,
      section: l.section,
      use: l.use,
      minutes: l.minutes,
      day: l.day,
      name: BrewDay.line_name(l),
      item: l.item && item_key(l.item),
      product_id: l.product_id,
      ingredient_id: l.ingredient_id,
      form: l.form,
      unit: l.unit,
      planned: l.planned,
      line_amount: l.amount,
      line_unit: l.unit && Map.get(l, :unit),
      amount_text: l.amount_text,
      skipped: l.skipped,
      added_on_brew_day: l.added_on_brew_day,
      overridden: Map.get(l, :overridden, []),
      preferred_lot_id: l.preferred_lot_id,
      expected_lot_id: expected && expected.id,
      pack_size: pack_size(l, item_lots, expected),
      pack_name: pack_name(item_lots, expected),
      bittering: l.bittering,
      check: l.check && check_json(l.check, turn)
    }
  end

  defp salt_json(s, turn) do
    %{
      key: "salt:#{s.salt_id}:#{s.salt_part}",
      salt_id: s.salt_id,
      salt_part: s.salt_part,
      name: s.name,
      item: item_key(s.item),
      unit: s.unit,
      planned: s.planned,
      # D72 Stop 3: added on this turn; a kettle salt's planned timing (L3).
      added_on_brew_day: Map.get(s, :added_on_brew_day, false),
      kettle_timing: Map.get(s, :kettle_timing),
      check: s.check && check_json(s.check, turn)
    }
  end

  defp check_json(%BrewTurnCheck{} = c, turn) do
    # D73 §4.4: nil when nobody said (a turn entered later); `time` is still when it was checked.
    added = TurnTimes.added_at(c, turn)

    %{
      id: c.id,
      amount: c.amount,
      unit: c.unit,
      source_needed: c.source_needed,
      salt_timing: c.salt_timing,
      checked_at: c.checked_at,
      time: clock(c.checked_at),
      # D72 §5.1: when it went in ("Added 09:50").
      added_at: added,
      added_time: clock(added),
      # D73: its Colorado day, shown when it isn't the brew date.
      added_date: added && TurnTimes.date(added),
      by: person(c.checked_by),
      device: c.device && c.device.name,
      lock_version: c.lock_version,
      lots:
        c.movements
        |> Enum.sort_by(& &1.id)
        |> Enum.map(fn m ->
          %{
            movement_id: m.id,
            lot_id: m.lot_id,
            lot_number: BrewDay.lot_label(m.lot),
            location_id: m.location_id,
            # D72 Stop 6d gap 27: in the check's unit (a salt's oz, drawn in lb).
            amount: m |> BrewDay.drawn(c.unit) |> Decimal.round(4)
          }
        end)
    }
  end

  defp reading_json(%BrewTurnReading{} = r) do
    %{
      key: r.key,
      value: r.value,
      at: r.at,
      time: clock(r.at),
      # D73: a time's Colorado day, and whether On schedule entered it.
      date: r.at && TurnTimes.date(r.at),
      on_schedule: r.on_schedule,
      unit: r.unit,
      entered_at: r.entered_at,
      by: person(r.entered_by),
      device: r.device && r.device.name,
      lock_version: r.lock_version
    }
  end

  defp aim("batch_average"), do: "batch_average"
  defp aim(_), do: "recipe"

  defp event_json(e) do
    %{
      id: e.id,
      kind: e.kind,
      payload: e.payload,
      # D72 (decision 30): the one sentence (`TurnSentences`).
      text: TurnSentences.text(e),
      at: e.at,
      # Local QA gap 10: the Denver date beside the Denver time (`at` is UTC).
      date: e.at && e.at |> DateTime.shift_zone!(Recurrence.zone()) |> DateTime.to_date(),
      time: clock(e.at),
      by: person(e.by),
      device: e.device && e.device.name
    }
  end

  defp lot_json(lot) do
    %{
      id: lot.id,
      lot_number: BrewDay.lot_label(lot),
      on_hand: lot.on_hand,
      product_id: lot.product_id,
      product: lot.product && Products.display_name(lot.product),
      pack_size: lot.pack_size,
      pack_name: lot.pack_name,
      alpha: alpha(lot)
    }
  end

  # Each item's lots (in draw order's age order), with on hand and alpha.
  defp item_lots(lines, salts) do
    items =
      (Enum.map(lines, & &1.item) ++ Enum.map(salts, & &1.item))
      |> Enum.reject(&is_nil/1)
      |> Enum.uniq()

    # D74 Stop 4: from the lot pool (`prefill_lots/2`), loaded with on hand.
    Map.new(items, &{&1, pooled_item_lots(&1)})
  end

  # D74 Stop 4: every lot the page's lines and salts can name, loaded once
  # (`LotPool`): the line lists below, the recipe's expected lots and hop
  # use orders (`TurnCalc`, `CalcInput`) read from it.
  defp prefill_lots(lines, salts) do
    items = Enum.map(lines, & &1.item) ++ Enum.map(salts, & &1.item)
    products = for {:product, pid} <- items, do: pid
    by_product = LotPool.ingredients_of(products)

    items
    |> Enum.map(fn
      {:product, pid} -> by_product[pid]
      {:hop, iid, _form} -> iid
      {:salt, iid} -> iid
      _ -> nil
    end)
    |> LotPool.prefill()
  end

  # `Draw.item_lots/1`'s lots (the same lots, in the same order), from the pool.
  defp pooled_item_lots({:product, pid}),
    do:
      pid
      |> LotPool.by_product()
      |> Enum.reject(&(&1.status == "expired"))
      |> LotPool.received_order()

  defp pooled_item_lots({:hop, _iid, _form} = item), do: BrewDay.item_lots(item)

  defp pooled_item_lots({:salt, iid}),
    do:
      iid
      |> LotPool.by_product_ingredient()
      |> Enum.reject(&(&1.status == "expired"))
      |> LotPool.received_order()

  defp pooled_item_lots(item), do: BrewDay.item_lots(item)

  # The lot the previous turn ended on, per item (later turns continue it).
  defp continued(batch, turn, lots),
    do:
      BrewDay.continued_lots(
        batch,
        turn,
        Map.new(lots, fn {item, ls} -> {item, Enum.map(ls, & &1.id)} end)
      )

  # The lot a check would start from (as `BrewDay.check/4` picks it), if it has stock.
  defp expected_lot(l, item_lots, continued) do
    stocked = Enum.filter(item_lots, &Decimal.gt?(&1.on_hand || Decimal.new(0), 0))
    own = if :preferred_lot_id in Map.get(l, :overridden, []), do: l.preferred_lot_id

    [own, Map.get(continued, l.item), l.preferred_lot_id]
    |> Enum.reject(&is_nil/1)
    |> Enum.find_value(fn id -> Enum.find(stocked, &(&1.id == id)) end)
    |> Kernel.||(List.first(stocked))
  end

  defp pack_size(%{item: {:product, _}} = l, item_lots, expected) do
    (expected && expected.pack_size) ||
      Enum.find_value(Enum.reverse(item_lots), & &1.pack_size) ||
      BrewDay.pack_size(l)
  end

  defp pack_size(_l, _lots, _expected), do: nil

  defp pack_name(item_lots, expected),
    do: (expected && expected.pack_name) || Enum.find_value(item_lots, & &1.pack_name)

  defp alpha(%IngredientLot{feature_values: values}) when is_list(values) do
    Enum.find_value(values, fn v ->
      v.feature_type && v.feature_type.key == "alpha_acid_pct" && v.value
    end)
  end

  defp alpha(_), do: nil

  defp item_key({:product, id}), do: "product:#{id}"
  defp item_key({:hop, id, form}), do: "hop:#{id}:#{form}"
  defp item_key({:salt, id}), do: "salt:#{id}"

  defp person(nil), do: nil
  defp person(%{id: id, name: name}), do: %{id: id, name: name}

  defp clock(nil), do: nil

  defp clock(%DateTime{} = at),
    do: at |> DateTime.shift_zone!(Recurrence.zone()) |> Calendar.strftime("%H:%M")

  defp fmt(%Decimal{} = d), do: d |> Decimal.normalize() |> Decimal.to_string(:normal)
  defp fmt(other), do: other

  ## Helpers

  # `{:brew_turn, _}`: the rule is the same for every batch; the batch's own
  # rules (packaged, a part) are `BrewDay`'s. Asked before the batch is read,
  # as the schedule's writes ask for the staff code first.
  defp allow(conn, action) do
    if Authz.can?(conn.assigns.current_user, action, {:brew_turn, :any}),
      do: :ok,
      else: {:error, :forbidden}
  end

  # The person a write is for (on the device, the staff code's). A preview
  # writes nothing, so it needs no code.
  defp actor(conn, _action, true), do: {:ok, conn.assigns.current_user}
  defp actor(conn, action, false), do: actor(conn, action)

  defp actor(conn, action), do: StaffCodeActing.actor(conn, {:brew_turn, :any}, action)

  defp fetch(id) do
    case RockcutApi.Ids.parse(to_string(id)) do
      nil ->
        {:error, :not_found}

      bid ->
        case Repo.get(Batch, bid) do
          %Batch{} = b -> {:ok, b}
          nil -> {:error, :not_found}
        end
    end
  end

  # L8: a batch with no recipe shows turn 1 before it has a row.
  defp fetch_turn(batch, number) do
    case BrewDay.get_turn(batch, number) do
      %BrewTurn{} = t ->
        {:ok, t}

      nil ->
        if batch.turns == nil and batch.recipe_version_id == nil and number in ["1", 1] and
             is_nil(batch.split_parent_id),
           do: {:ok, %BrewTurn{batch_id: batch.id, turn_number: 1, status: "not_started"}},
           else: {:error, :not_found}
    end
  end

  defp check_turn(check_id) do
    with id when is_integer(id) <- RockcutApi.Ids.parse(to_string(check_id)),
         %BrewTurnCheck{} = c <- Repo.get(BrewTurnCheck, id) do
      turn = Repo.get!(BrewTurn, c.brew_turn_id)
      {:ok, Repo.get!(Batch, turn.batch_id), turn}
    else
      _ -> {:error, :not_found}
    end
  end

  # D72 7097: the line with its name and preferred lot's number, for the change's before/after.
  defp with_lot(nil), do: nil

  defp with_lot(line) do
    lot =
      line.preferred_lot_id &&
        Repo.get(RockcutApi.Brewing.IngredientLot, line.preferred_lot_id)

    line
    |> Map.put(:name, BrewDay.line_name(line))
    |> Map.put(:lot_number, lot && BrewDay.lot_label(lot))
  end

  # The line as this turn shows it before a change (gap 14's History words).
  defp shown_line(batch, turn, line_id, of) do
    lid = RockcutApi.Ids.parse(to_string(line_id))
    {_read, lines, _salts} = BrewDay.turn_lines(batch, turn)

    # D72 Stop 2: a version's line before the copy; once copied (a change
    # before Start makes the copy), the copy line made from it.
    if of == "version",
      do:
        Enum.find(lines, &(&1.id == lid and is_nil(&1.batch_line_id))) ||
          Enum.find(lines, &(&1.batch_line_id != nil and &1[:source_line_id] == lid)),
      else: Enum.find(lines, &(&1.batch_line_id == lid))
  end

  defp not_checked(_turn, _line_id, "version"), do: :ok

  defp not_checked(%BrewTurn{id: nil}, _line_id, _of), do: :ok

  defp not_checked(turn, line_id, _of) do
    case RockcutApi.Ids.parse(to_string(line_id)) do
      nil ->
        :ok

      lid ->
        if Repo.exists?(
             from(c in BrewTurnCheck,
               where: c.brew_turn_id == ^turn.id and c.batch_recipe_line_id == ^lid
             )
           ),
           do:
             {:error,
              {:invalid, %{base: ["This line is checked off. Change the check instead."]}}},
           else: :ok
    end
  end

  defp scope("remaining"), do: :remaining
  defp scope(_), do: :turn

  defp errors(result, conn) do
    case result do
      {:error, {:stale_check, check}} ->
        conn
        |> put_status(:conflict)
        |> json(%{error: "stale_check", message: stale_check_message(check)})

      {:error, {:stale_line, line_id}} ->
        conn
        |> put_status(409)
        |> json(%{error: "stale_line", message: stale_line_message(line_id)})

      {:error, {:stale_reading, reading}} ->
        conn
        |> put_status(:conflict)
        |> json(%{error: "stale_reading", message: stale_reading_message(reading)})

      # D73 §4.3: the step before (or its minutes) changed since the screen showed the planned time.
      {:error, {:stale_schedule, key, planned}} ->
        conn
        |> put_status(:conflict)
        |> json(%{
          error: "stale_schedule",
          message: stale_schedule_message(TurnSentences.reading_name(key), planned),
          planned_at: planned && elem(planned, 0)
        })

      {:error, {:stale_pitch, _pitch}} ->
        conn
        |> put_status(:conflict)
        |> json(%{
          error: "stale_pitch",
          message: "Someone changed this pitch since you opened it. It shows what it is now."
        })

      {:error, {:stale_notes, _turn}} ->
        conn
        |> put_status(:conflict)
        |> json(%{
          error: "stale_notes",
          message: "Someone changed the notes since you opened them. They show what they are now."
        })

      {:error, {:stale_turn, _turn}} ->
        conn
        |> put_status(:conflict)
        |> json(%{
          error: "stale_turn",
          message: "Someone changed this turn since you opened it. It shows what it is now."
        })

      {:error, {:undo_start_not_yours, turn}} ->
        conn
        |> put_status(:forbidden)
        |> json(%{error: "undo_start_not_yours", message: undo_start_message(turn)})

      {:error, {:stale, _batch_id}} ->
        conn
        |> put_status(:conflict)
        |> json(%{error: "stale_turn", message: Batches.stale_message()})

      other ->
        ProductionErrors.handle(other, conn)
    end
  end

  defp stale_schedule_message(name, nil),
    do:
      "Not saved: a step before #{name} changed, so it has no planned time now. Type the time instead."

  defp stale_schedule_message(name, {at, brew_date}) do
    time = TurnTimes.text(at, brew_date)

    "Not saved: a step before #{name} changed, so its planned time is now #{time}. Press On schedule again to save #{time}."
  end

  # D72 Stop 6a gap 13 (LEAD 4): who may undo a start, in a sentence.
  defp undo_start_message(%BrewTurn{} = turn) do
    case Repo.preload(turn, :holder).holder do
      %{name: name} when is_binary(name) ->
        "Only #{name}, who is brewing this turn, or a Brewery manager can undo its start."

      _ ->
        "Only the person brewing this turn or a Brewery manager can undo its start."
    end
  end

  defp stale_reading_message(%BrewTurnReading{} = r) do
    who = (r.entered_by && r.entered_by.name) || "Someone"
    "#{who} changed this reading at #{clock(r.entered_at)}. It shows what it is now."
  end

  defp stale_reading_message(_),
    do: "Someone cleared this reading since you opened it. It shows what it is now."

  # D72 7101 (decision 29): the line's newest event of any kind and its time.
  defp stale_line_message(line_id), do: TurnSentences.stale(line_id)

  defp stale_check_message(nil),
    do: "That line changed since you opened it. It shows what it is now."

  defp stale_check_message(%BrewTurnCheck{} = c), do: TurnSentences.stale(c)
end
