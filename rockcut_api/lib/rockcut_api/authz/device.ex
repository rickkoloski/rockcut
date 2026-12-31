defmodule RockcutApi.Authz.Device do
  @moduledoc """
  The shared-device allowlist (D33 §3.4). `RockcutApi.Authz.can?/3` sends
  every decision about a device here from its **first** clause, above the
  owner shortcut, so nothing written for people can grant a device anything.
  Anything not listed below is denied by the catch-all at the bottom.

  A device may:
    * read published shifts and events, positions, departments and the roster
      (never an owners-only department, D59);
    * view (and mark read) the All-staff channel and its home department's channel;
    * access its home department's module;
    * read the Buy-a-Beer Board, if it's a Taproom tablet (D37);
    * read and write its home department's task board (D40): tasks, moves
      and Daily ticks. Never another board, the All departments view, History
      or the Daily items list's changes. Every write also needs a person's
      staff code and is decided for that person (`StaffCodeActing`);
    * save its own settings for its home board (D58), with no staff code;
    * read its home department's Idea Board and the Company board (D53),
      nothing else there;
    * if it's the brewhouse device (home: Brewery), read and work the
      production schedule (D50): `:read` and `:write` on `:production`, each
      write with a person's staff code. Never `:setup` (tanks, phases, step
      types, templates). It also reads the brewery's settings (D63), with no
      staff code, and never changes them;
    * if it's the brewhouse device, read the Ingredient Library (D68 Stop 0b):
      ingredients, products, lots, movements, offers, prices, the use order,
      brinks, Strain Types and purchasing, view only, with no staff code; and
      save its own packs/total and Hide used-up lots settings;
    * if it's the brewhouse device, read recipes, versions and the Brew Log
      (D68 §9), view only, and the brand categories (as the settings);
    * if it's the brewhouse device, read a batch's own recipe and its turns'
      recipes (D66 Stop 1), view only;
    * if it's the brewhouse device, open a batch's turns and work them (D66
      Stop 2): start, check off, un-check, correct, finish, hand over, the
      turn screen's Change, "No brew record" and Undo start, each write with
      a staff code (Undo start: the code's person holds the turn or manages
      the Brewery).
    * if it's the brewhouse device, set its own turn alarm (D72 §6.4, L8),
      with no staff code;
    * if it's the brewhouse device, change a batch's planned pitch source
      from the turn screen (D72 §7.1), with a staff code.

  When roles become data (RBAC roadmap Phases 2–6), this list becomes the
  system role for device accounts; `authz_device_test.exs` pins it.
  """
  alias RockcutApi.Repo
  alias RockcutApi.Accounts.{Department, User}
  alias RockcutApi.Scheduling.{Position, ScheduleEvent, Shift}

  def can?(%User{} = _device, :read, %Shift{status: "published"}), do: true
  def can?(%User{} = _device, :read, %ScheduleEvent{status: "published"}), do: true
  def can?(%User{} = _device, :read, %Position{}), do: true
  def can?(%User{} = _device, :read, %Department{}), do: true
  # D59 decision 9: a device is never in an owners-only department (Owners).
  def can?(%User{} = _device, :see, {:department, %Department{owners_only: owners_only}}),
    do: not owners_only

  def can?(%User{} = _device, :read, :roster), do: true

  # No anonymous posting from a shared screen, in any channel. The catch-all
  # would deny it too; this clause keeps the intent on record (spec §3.4).
  def can?(%User{} = _device, :post, {:channel, _key}), do: false

  def can?(%User{} = _device, action, {:channel, "all"}) when action in [:view, :mark_read],
    do: true

  def can?(%User{} = device, action, {:channel, "dept:" <> key})
      when action in [:view, :mark_read],
      do: key == home_key(device)

  def can?(%User{} = device, :access, {:module, key}) when is_atom(key),
    do: Atom.to_string(key) == home_key(device)

  # D37: a Taproom tablet reads the Buy-a-Beer Board. Writes need a person's
  # staff code and are decided for that person; history, import and export
  # never reach a device (people-only routes).
  def can?(%User{} = device, :read, :beer_board), do: home_key(device) == "bar"

  # D40: a tablet's home board, and no other. `:history`, `{:daily_items, _}`
  # and `{:tasks, :all}` fall through to the catch-all.
  def can?(%User{} = device, action, {:tasks, %Department{key: key}})
      when action in [:read, :write],
      do: key == home_key(device)

  # D58 §3.1: the tablet's own settings for its home board, and no other
  # board or All departments. No staff code: it's the tablet's view, not a
  # write anyone is recorded for.
  def can?(%User{} = device, :save, {:board_settings, %Department{key: key}}),
    do: key == home_key(device)

  # D56 decision 18: the brewhouse device's own Gantt view (expanded tanks,
  # "Label by"), as it reads the schedule.
  def can?(%User{} = device, :save, {:board_settings, :production}),
    do: can?(device, :read, :production)

  # D72 §6.4 (L8): the brewhouse device sets its own turn alarm from the bell,
  # with no staff code (a screen setting, not a turn write). Another account's
  # falls through to the catch-all; so does the Taproom tablet's own, as its
  # theme (no turn screen there; a manager sets a tablet's theme).
  def can?(%User{id: id} = device, :set_turn_alarm, %User{id: id}),
    do: home_key(device) == "brewery"

  # D53 Part 2 §4.2: a tablet reads its home department's Idea Board and the
  # Company board, view only. Every write, Watch, History and every other
  # board fall through to the catch-all.
  def can?(%User{} = _device, :read, {:idea_board, :company}), do: true

  def can?(%User{} = device, :read, {:idea_board, {:department, %Department{key: key}}}),
    do: key == home_key(device)

  # D50 decision 1: the brewhouse device reads the schedule and its setup and
  # works the schedule; `:setup` falls through to the catch-all.
  def can?(%User{} = device, action, :production) when action in [:read, :write],
    do: home_key(device) == "brewery"

  # D63 §6.2 (A7): the brewhouse device reads the brewery's settings, view
  # only: `:manage` falls through to the catch-all.
  def can?(%User{} = device, :read, :brewery_settings), do: home_key(device) == "brewery"

  # D68 Stop 0b (Matt): the brewhouse device sees the Ingredient Library,
  # view only: the library, ingredient and product pages, lots, movements,
  # offers and prices, the use order, brinks, the Strain Type list and
  # purchasing. `:write` on `:ingredients` and `:contracts` and `:manage` on
  # `:yeast_settings` fall through to the catch-all.
  def can?(%User{} = device, :read, resource)
      when resource in [:ingredients, :contracts, :yeast_settings],
      do: home_key(device) == "brewery"

  # D68 Stop 0b: its own packs/total and Hide used-up lots, as its Gantt view.
  def can?(%User{} = device, :save, {:board_settings, :ingredients}),
    do: can?(device, :read, :ingredients)

  # D68 §9: the brewhouse device sees recipes, versions and the Brew Log,
  # view only; `:write` falls through to the catch-all.
  def can?(%User{} = device, :read, :recipes), do: home_key(device) == "brewery"

  # D66 §11 (Stop 1): the brewhouse device reads a batch's own recipe and its
  # turns' picks; `:write`, `:pick_turn_recipe` and `:make_draft` fall through
  # to the catch-all (Stop 2: the turn screen's Change with a staff code).
  def can?(%User{} = device, :read, :batch_recipe), do: home_key(device) == "brewery"

  # D66 §11 (Stop 2): the brewhouse device opens a batch's turns and works
  # them: start, check off, un-check, correct, finish, hand over, the turn
  # screen's Change and "No brew record", each write with a person's staff
  # code (`StaffCodeActing`). Any other device: the catch-all. Stop 3:
  # readings and Add line too; the bittering default's draft is people only.
  # Stop 4: the pitch, Remove and Link a source, and the turn's notes.
  # D72 Stop 4 (§11): the planned pitch source, from the turn screen only
  # (its own route; the batch dialogs' writes refuse it from a device).
  def can?(%User{} = device, action, {:brew_turn, _})
      when action in [
             :read,
             :start,
             :check,
             :uncheck,
             :correct,
             :finish,
             :hand_over,
             :change_line,
             :no_record,
             :undo_start,
             :reading,
             :add_line,
             :pitch,
             :remove_pitch,
             :link_source,
             :notes,
             :planned_source
           ],
      do: home_key(device) == "brewery"

  # D69 §11 (Stop 1): a batch's fermentation lines; checking them off,
  # correcting and un-checking them with a person's staff code. Stop 3:
  # readings, Set FG and + Add addition, with a code too. Stop 4: Add to
  # pitch and + Plug dump, with a code. D73: the actual and listed ABV, with a code.
  def can?(%User{} = device, action, :fermentation)
      when action in [
             :read,
             :check,
             :correct,
             :uncheck,
             :remove,
             :reading,
             :set_fg,
             :record_abv,
             :list_abv,
             :add_line,
             :pitch,
             :yeast_step
           ],
      do: home_key(device) == "brewery"

  # D66 §11 (Stop 5): the batch page, and Add note with a person's staff code.
  def can?(%User{} = device, action, :batch_page) when action in [:read, :add_note],
    do: home_key(device) == "brewery"

  # D66 §5.1 (at the gate, Matt): Brewery → Batches on the brewhouse device,
  # view only (the list's writes stay people-only).
  def can?(%User{} = device, :read, :batches), do: home_key(device) == "brewery"

  # D66 §11 (Stop 4): Add yeast to a brink, with a person's staff code.
  def can?(%User{} = device, :add_yeast, :yeast_brinks), do: home_key(device) == "brewery"

  def can?(_device, _action, _resource), do: false

  @doc "The `/api/me` capabilities for a device (D33 §3.4): the schedule and its home department."
  def capabilities(%User{} = device) do
    home = home_key(device)

    %{
      kind: "device",
      home_department: home,
      modules: [home, "schedule"],
      manages_departments: [],
      can_manage_users: false,
      pending_owner_reviews: 0,
      pending_time_off: 0
    }
  end

  @doc "The device's home department key (e.g. \"bar\")."
  def home_key(%User{home_department: %Department{key: key}}), do: key

  def home_key(%User{home_department_id: id}) when is_integer(id) do
    case Repo.get(Department, id) do
      %Department{key: key} -> key
      nil -> nil
    end
  end

  def home_key(_), do: nil
end
