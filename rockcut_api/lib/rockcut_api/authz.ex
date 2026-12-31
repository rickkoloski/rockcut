defmodule RockcutApi.Authz do
  @moduledoc """
  Central authorization decisions for Rockcut.

  Tiers:
    * owner    — global; sees all departments, may assign any role
    * manager  — per-department; manages users within that department
    * employee — per-department; limited authority

  `role_in/2`, `member_of?/2`, and `can_manage_users_in?/2` answer
  department-scoped questions. `can?/3` is the action-aware entry point used to
  authorize operations on a resource; it takes the resource struct so per-item
  policy (e.g. D11 schedule `employee_write_scope`) can be consulted.

  A department may be given as a `%Department{}`, its integer id, or its string
  key (e.g. "brewery"). Key matching requires the user's memberships to be
  preloaded with `:department` (as `Accounts.get_user!/1` does).
  """
  import Ecto.Query, only: [from: 2]
  alias RockcutApi.Repo
  alias RockcutApi.Accounts.{User, Membership, Department}

  alias RockcutApi.Scheduling.{
    Shift,
    ScheduleEvent,
    ScheduleEventSeries,
    Position,
    ShiftTemplate,
    ScheduleTemplate
  }

  alias RockcutApi.TimeOff.Request
  alias RockcutApi.Availability.Slot
  alias RockcutApi.IdeaBoards.{Card, IdeaList, Note}

  # Changing a person's account in Users & Roles (D58 lead decisions 1).
  @account_actions [:update, :reset_password, :deactivate, :set_staff_code, :reveal_staff_code]

  @doc "True if the account is a shared device (D33), not a person."
  def device?(%User{kind: "device"}), do: true
  def device?(_), do: false

  @doc """
  True if `user` may hold a staff code (D37; every department since D40): an
  active person (not a device) with at least one department. Owners count, as
  everywhere (`member_of?/2`). Expects memberships preloaded.
  """
  def can_hold_staff_code?(%User{kind: "person", active: true} = user),
    do: owner?(user) or memberships(user) != []

  def can_hold_staff_code?(_), do: false

  @doc """
  True if `user` may be assigned a task on `department`'s board (D38, D41):
  an active person (not a device) in that department (owners count, as
  everywhere). `department` as in `role_in/2`. Expects memberships preloaded
  with departments.
  """
  def can_take_task?(%User{kind: "person", active: true} = user, department),
    do: member_of?(user, department)

  def can_take_task?(_, _department), do: false

  @doc """
  True if `user` may be on a card on this Idea Board (D53 §4.1): an active
  person in that department (owners count); on the Company board, any active
  person. Never a device. Expects memberships preloaded with departments.
  """
  def can_take_idea_card?(%User{kind: "person", active: true}, :company), do: true

  def can_take_idea_card?(%User{kind: "person", active: true} = user, {:department, dept}),
    do: member_of?(user, dept)

  def can_take_idea_card?(_, _board), do: false

  @doc "True if the user is a global owner."
  def owner?(%User{is_owner: owner}), do: owner == true

  @doc """
  The user's role in a department: `:owner` (global), `:manager`, `:employee`,
  or `nil` when the user has no membership there.
  """
  def role_in(%User{is_owner: true}, _department), do: :owner

  def role_in(%User{} = user, department) do
    case Enum.find(memberships(user), &matches_department?(&1, department)) do
      %Membership{role: "manager"} -> :manager
      %Membership{role: "employee"} -> :employee
      _ -> nil
    end
  end

  @doc "True if the user is an owner or has any membership in the department."
  def member_of?(%User{} = user, department) do
    role_in(user, department) != nil
  end

  @doc "True if the user may manage users within the department (owner or its manager)."
  def can_manage_users_in?(%User{} = user, department) do
    role_in(user, department) in [:owner, :manager]
  end

  @doc "Department ids the user manages (managers only; owners are handled separately by callers)."
  def managed_department_ids(%User{} = user) do
    user
    |> memberships()
    |> Enum.filter(&(&1.role == "manager"))
    |> Enum.map(& &1.department_id)
  end

  @doc """
  True if `user` may act on behalf of `target_user_id`: an owner may manage
  anyone; a manager may manage a user who is a member of a department they
  manage. (Self is decided by callers.)
  """
  def can_manage_user?(%User{kind: "device"}, _target), do: false
  def can_manage_user?(%User{is_owner: true}, _target), do: true

  def can_manage_user?(%User{} = user, %User{memberships: target_memberships})
      when is_list(target_memberships) do
    managed = managed_department_ids(user)
    Enum.any?(target_memberships, &(&1.department_id in managed))
  end

  def can_manage_user?(%User{} = user, target_user_id) do
    case managed_department_ids(user) do
      [] ->
        false

      dept_ids ->
        Repo.exists?(
          from(m in Membership,
            where: m.user_id == ^target_user_id and m.department_id in ^dept_ids
          )
        )
    end
  end

  @doc """
  True if the user counts as a manager: an owner, or a manager of any
  department. Decides the Managers channel and every "any manager" rule
  (D29 §3.7 `counts_as_manager`).
  """
  def counts_as_manager?(%User{kind: "device"}), do: false
  def counts_as_manager?(%User{is_owner: true}), do: true

  def counts_as_manager?(%User{} = user),
    do: Enum.any?(memberships(user), &(&1.role == "manager"))

  @doc "Active users in the Managers audience: manager memberships plus owners (D29 §3.7)."
  def managers_audience_query do
    from(u in User,
      left_join: m in Membership,
      on: m.user_id == u.id and m.role == "manager",
      where: u.active == true and (u.is_owner == true or not is_nil(m.id)),
      distinct: true
    )
  end

  @doc """
  Active people who may review time off for a member of `dept_ids`: owners and
  managers of any of those departments (D44 §2.5). A cheap candidate set; the
  caller keeps those for whom `can?(_, :review, req)` holds.
  """
  def time_off_reviewers_query(dept_ids) do
    from(u in User,
      left_join: m in Membership,
      on: m.user_id == u.id and m.role == "manager" and m.department_id in ^dept_ids,
      where: u.active == true and u.kind == "person" and (u.is_owner == true or not is_nil(m.id)),
      distinct: true
    )
  end

  @doc "Active owners: D59 notifies them about an owners-only department's channel."
  def owners_audience_query do
    from(u in User, where: u.active == true and u.is_owner == true)
  end

  @doc """
  The departments whose records `user` may act on at `level` in `module`
  (D29 §3.5), for scoping list queries. `:all` = no department restriction
  (owners); callers still apply baseline rows (own records, published
  shifts) and data rules (assignable departments) themselves.

    * `:manage` — managed departments (any module)
    * `:edit` on `:messaging` — member departments
  """
  # A device (D33): its home department's channel for messaging; nothing
  # department-scoped anywhere else, so lists show published records only.
  def scope(%User{kind: "device", home_department_id: home}, :messaging, _level),
    do: {:departments, [home]}

  def scope(%User{kind: "device"}, _module, _level), do: :none

  def scope(%User{is_owner: true}, _module, _level), do: :all

  def scope(%User{} = user, _module, :manage),
    do: departments_or_none(managed_department_ids(user))

  def scope(%User{} = user, :messaging, :edit),
    do: departments_or_none(member_department_ids(user))

  def scope(_user, _module, _level), do: :none

  @doc "User ids with a membership in `scope`'s departments: `:all`, or a list."
  def member_ids_in(:all), do: :all
  def member_ids_in(:none), do: []

  def member_ids_in({:departments, ids}) do
    from(m in Membership, where: m.department_id in ^ids, select: m.user_id, distinct: true)
    |> Repo.all()
  end

  @doc """
  Authorize `action` (a verb atom such as `:read`, `:create`, `:update`,
  `:delete`) on `resource`. Owners may do anything, except the few rules that
  bind owners too (time-off cancel, non-assignable channels); otherwise the
  resource's policy decides. `resource` is a struct for a record, a tagged
  tuple when there is no record (`{:channel, key}`, `{:calendar_feed, type, id}`,
  `{:memberships, dept_id}`, `{:user_for, user_id}`, `{:module, key}`), or an
  atom for a company-level surface (`:roster`, `:owner_activity`, `:memberships`).
  """
  # Shared devices (D33 §3.4) come first, above everything that binds owners:
  # every decision about a device goes to its own allowlist, which denies by
  # default.
  def can?(%User{kind: "device"} = device, action, resource),
    do: RockcutApi.Authz.Device.can?(device, action, resource)

  # Rules that bind owners too come before the owner clause.

  # Time off: only the requester may cancel, owners included (was time_off.ex:143-146).
  def can?(%User{id: id}, :cancel, %Request{user_id: uid}), do: id == uid

  # Channels exist only for assignable departments, owners included (was messaging.ex:37-45).
  def can?(%User{} = user, action, {:channel, key}) when action in [:view, :post],
    do: channel_access?(user, key)

  # Only the three feed kinds exist, owners included (was calendar_feeds.ex:69).
  def can?(%User{}, :rotate, {:calendar_feed, type, _id})
      when type not in ["user", "department", "all"],
      do: false

  # Acting on behalf of a user binds owners too (D33 review item 2): nobody acts
  # on behalf of a shared device (time off, availability). People: owners may
  # act for anyone, managers for their departments' members.
  def can?(%User{} = user, action, {:user_for, target_id}) do
    cond do
      device_account?(target_id) -> false
      owner?(user) -> true
      action == :manage -> can_manage_user?(user, target_id)
      true -> false
    end
  end

  # A personal calendar feed: your own, or any person's for an owner; never a
  # device's, owners included (D33 review item 2).
  def can?(%User{} = user, :rotate, {:calendar_feed, "user", subject_id}) do
    cond do
      device_account?(subject_id) -> false
      owner?(user) -> true
      true -> user.id == subject_id
    end
  end

  # D53 §4.2: a note is edited only by its author, owners included, and only
  # while they can still write on the board. Its author deletes it too, and
  # so does whoever manages the board.
  def can?(%User{} = user, :edit, {:idea_note, board, %Note{author_id: author_id}}),
    do: user.id == author_id and can?(user, :write, {:idea_board, board})

  def can?(%User{} = user, :delete, {:idea_note, board, %Note{} = note}),
    do:
      can?(user, :edit, {:idea_note, board, note}) or
        can?(user, :manage, {:idea_board, board})

  def can?(%User{is_owner: true}, _action, _resource), do: true

  # D59 decision 9: an owners-only department (Owners) exists, in any list or
  # person's departments, only for owners (above) and its members. Every other
  # department is seen by everyone.
  def can?(%User{} = user, :see, {:department, %Department{owners_only: true} = dept}),
    do: member_of?(user, dept)

  def can?(%User{}, :see, {:department, %Department{}}), do: true

  # Scheduling — shifts: global read of published; department-scoped write;
  # employees may claim open published shifts in their own department.
  def can?(%User{} = user, action, %Shift{} = shift) do
    manager? = role_in(user, shift.department_id) == :manager

    case action do
      :read ->
        shift.status == "published" or manager?

      a when a in [:create, :update, :assign, :delete, :publish, :unpublish] ->
        manager?

      :claim ->
        shift.status == "published" and is_nil(shift.assignee_id) and
          member_of?(user, shift.department_id)

      _ ->
        false
    end
  end

  # Schedule events (D32): published events are readable by everyone; drafts and
  # every write belong to the department's managers (owners pass above).
  def can?(%User{} = user, action, %ScheduleEvent{} = event) do
    manager? = role_in(user, event.department_id) == :manager

    case action do
      :read -> event.status == "published" or manager?
      a when a in [:create, :update, :delete, :publish, :unpublish] -> manager?
      _ -> false
    end
  end

  # A repeating event's series: only the department's managers extend or change it.
  def can?(%User{} = user, action, %ScheduleEventSeries{} = series)
      when action in [:update, :delete, :extend],
      do: role_in(user, series.department_id) == :manager

  # Scheduling — positions are company-wide: anyone reads. D58 (5769, D29 §6 C):
  # only the managers of a position's department write it (owners pass above);
  # moving one to another department is asked of both (`PositionController`).
  # No department yet (a create without one) is "any manager", so the
  # changeset answers 422.
  def can?(%User{} = user, action, %Position{department_id: dept_id}) do
    case action do
      :read -> true
      a when a in [:create, :update, :delete] -> manages_department?(user, dept_id)
      _ -> false
    end
  end

  # Shift templates and schedule templates: anyone reads. D58: a manager writes
  # only those whose positions are all in departments they manage (positions
  # preloaded; an unloaded one refuses). A position id that names nothing
  # leaves the changeset to answer 422.
  def can?(%User{} = user, action, resource)
      when is_struct(resource, ShiftTemplate) or is_struct(resource, ScheduleTemplate) do
    case action do
      :read ->
        true

      a when a in [:create, :update, :delete] ->
        case template_department_ids(resource) do
          :unknown -> false
          ids -> counts_as_manager?(user) and Enum.all?(ids, &manages_department?(user, &1))
        end

      _ ->
        false
    end
  end

  # Roster order: anyone reads; any manager writes (was roster_controller:14).
  def can?(%User{} = user, action, :roster) do
    case action do
      :read -> true
      a when a in [:create, :update, :delete, :reorder] -> counts_as_manager?(user)
      _ -> false
    end
  end

  # Time off review: a manager of one of the requester's departments; a manager
  # (of anything) may review their own request (was time_off.ex:165-175). Needs
  # `req.user.memberships` preloaded, as `TimeOff.get/1` does.
  def can?(%User{id: id} = user, :review, %Request{user_id: uid}) when id == uid,
    do: counts_as_manager?(user)

  def can?(%User{} = user, :review, %Request{user: %{memberships: memberships}})
      when is_list(memberships),
      do: Enum.any?(memberships, &(role_in(user, &1.department_id) == :manager))

  # Acting on behalf of a user by id (time off, availability; was time_off.ex:102,
  # availability.ex:89) is decided above the owner clause.

  # Availability: own slots, or a managed user's (was availability.ex:80-82).
  def can?(%User{id: id}, :delete, %Slot{user_id: uid}) when id == uid, do: true
  def can?(%User{} = user, :delete, %Slot{user_id: uid}), do: can_manage_user?(user, uid)

  # Calendar feed tokens (was calendar_feeds.ex:63-69). Personal feeds are
  # decided above the owner clause.
  def can?(%User{} = user, :rotate, {:calendar_feed, "department", sid}),
    do: role_in(user, sid) == :manager

  # Shared devices (D33 Q2): managers of a device's home department see it, pair
  # tablets to it, revoke them and (D43) set its theme. Creating, renaming,
  # deactivating and deleting the device account is owner-only (owners pass
  # above; `:manage_device` falls through to false for everyone else).
  def can?(%User{} = user, action, %User{kind: "device"} = device)
      when action in [:view_device, :pair, :revoke_token, :set_color_mode],
      do: role_in(user, device.home_department_id) == :manager

  # People: listing and creating users is "any manager" (was
  # user_controller:12,22); changing one is below.
  def can?(%User{} = user, action, %User{}) when action in [:list, :create],
    do: counts_as_manager?(user)

  # D58 §3.3 (decisions 3, 5) and lead decisions 1 (gaps 12, 13): a manager
  # changes a person's account (details, password reset, Active, and the
  # staff code, set, removed or shown) only when they manage every department
  # the person is in (Owners included, which nobody manages), so any manager
  # may for someone with none. Never an owner (owners pass above; the
  # last-owner guard is Accounts'). Needs the target's memberships preloaded.
  def can?(%User{} = user, action, %User{memberships: memberships} = target)
      when action in @account_actions and is_list(memberships),
      do: manages_all_departments_of?(user, target)

  # Memberships: set in a department only by its manager. Whether the department
  # is assignable at all is a data rule left in Accounts (was membership_controller:18,
  # accounts.ex:413-414).
  def can?(%User{} = user, :set, :memberships), do: counts_as_manager?(user)

  def can?(%User{} = user, :assign, {:memberships, dept_id}),
    do: role_in(user, dept_id) == :manager

  # D37 Buy-a-Beer Board: any Taproom member reads and writes (add, redeem,
  # edit, delete); the change log, import and export are for Taproom managers.
  # Owners pass above.
  def can?(%User{} = user, action, :beer_board) when action in [:read, :write],
    do: member_of?(user, "bar")

  def can?(%User{} = user, action, :beer_board) when action in [:history, :import, :export],
    do: role_in(user, "bar") == :manager

  # D38 task boards, one per department since D41: the department's members
  # read and write its board (tasks, moves, Daily checks); its change log and
  # Daily items list are for its managers. Not tied to a module (a
  # Taproom-only person uses the Taproom's board). Owners pass above; a
  # shared tablet's home board is `Authz.Device`'s (D40).
  def can?(%User{} = user, action, {:tasks, %Department{} = dept})
      when action in [:read, :write],
      do: member_of?(user, dept)

  # D41 §3.6: the All departments view is owners' only (they pass above).
  def can?(%User{}, :read, {:tasks, :all}), do: false

  # D72 §6.4 (decision 21): a person's own turn alarm, whoever they are.
  # A device's own is `Authz.Device`'s.
  def can?(%User{id: id}, :set_turn_alarm, %User{id: id}), do: true

  # D58 §3.1: a person saves their own settings for any board they can read
  # (All departments: owners, who pass above). A device's are `Authz.Device`'s.
  # D56 decision 18: the production Gantt's view, for anyone who reads the
  # schedule.
  def can?(%User{} = user, :save, {:board_settings, :production}),
    do: can?(user, :read, :production)

  # D60 §3.9: the ingredient screens' quantity display, for whoever uses them.
  def can?(%User{} = user, :save, {:board_settings, :ingredients}),
    do: can?(user, :read, :ingredients)

  def can?(%User{} = user, :save, {:board_settings, board}),
    do: can?(user, :read, {:tasks, board})

  def can?(%User{} = user, :history, {:tasks, %Department{} = dept}),
    do: role_in(user, dept) == :manager

  def can?(%User{} = user, :manage, {:daily_items, %Department{} = dept}),
    do: role_in(user, dept) == :manager

  # D53 Part 2 Idea Boards (spec §4.2). A board is `{:department, dept}` or
  # `:company`. A department's members, of any role, read and write its board;
  # its managers also `:manage` it (lock and unlock, change locked things,
  # delete archived things, rename and delete labels) and see `:history`.
  # The Company board is every active person's, and only owners manage it or
  # see its history (they pass above). Shared tablets are `Authz.Device`'s.
  def can?(%User{} = user, action, {:idea_board, :company}) when action in [:read, :write],
    do: user.active == true

  def can?(%User{} = user, action, {:idea_board, {:department, %Department{} = dept}})
      when action in [:read, :write],
      do: member_of?(user, dept)

  def can?(%User{} = user, action, {:idea_board, {:department, %Department{} = dept}})
      when action in [:manage, :history],
      do: role_in(user, dept) == :manager

  # §4.5: changing a list or card is `:write`, and, while it's locked, also
  # `:manage` (a lock binds non-managers only). A card is locked on its own or
  # through its list (preloaded).
  def can?(%User{} = user, :change, {:idea_board, board, thing}),
    do:
      can?(user, :write, {:idea_board, board}) and
        (not idea_locked?(thing) or can?(user, :manage, {:idea_board, board}))

  # §4.5: archiving a list also hides its cards, so a non-manager can't
  # archive one that holds a locked card (archived cards don't count).
  # Restoring brings them back, so the same rule (fix cycle 1, gap 4).
  def can?(%User{} = user, action, {:idea_board, board, %IdeaList{id: id} = list})
      when action in [:archive, :restore],
      do:
        can?(user, :change, {:idea_board, board, list}) and
          (can?(user, :manage, {:idea_board, board}) or
             not Repo.exists?(
               from(c in Card,
                 where: c.list_id == ^id and is_nil(c.archived_at) and not is_nil(c.locked_at)
               )
             ))

  # D46 production scheduling (spec §3.13): Brewery members of any role read
  # the setup and the schedule, work the schedule (`:write`: out-of-service
  # periods now, batches from D47) and change the setup (`:setup`: tanks,
  # phases, step types, templates). Owners pass above; the brewhouse device
  # is `Authz.Device`'s (D50: read and write, never setup).
  def can?(%User{} = user, action, :production) when action in [:read, :write, :setup],
    do: member_of?(user, "brewery")

  # D60 grain catalog and inventory (spec decision 12): parties, manufacturer
  # products, feature types, supplier offers and prices, lots, movements and
  # counts are any Brewery member's, of any role (the `:brewery` module plug
  # on their routes). Owners pass above; no device does any of it
  # (`Authz.Device` denies by default).
  def can?(%User{} = user, action, :ingredients) when action in [:read, :write],
    do: member_of?(user, "brewery")

  # D68 §9 recipes: any Brewery member, of any role, reads recipes, versions
  # and the Brew Log, and writes them (drafts, publish, discard, new recipe,
  # retire, and a brand's recipe fields). Owners pass above; the brewhouse
  # device reads (`Authz.Device`), never writes. Category knockout defaults
  # are `:brewery_settings` (`:manage` to change).
  def can?(%User{} = user, action, :recipes) when action in [:read, :write],
    do: member_of?(user, "brewery")

  # D66 §11 (Stop 1): a batch's own recipe (read it, change its lines and
  # salts), a turn's recipe pick and Make a draft recipe from a batch: any
  # Brewery member, of any role. Owners pass above; the brewhouse device
  # reads the batch's recipe (`Authz.Device`) and changes nothing this stop.
  def can?(%User{} = user, action, :batch_recipe)
      when action in [:read, :write, :pick_turn_recipe, :make_draft],
      do: member_of?(user, "brewery")

  # D66 §11 (Stop 2): a batch's turns. See a turn; start it, check its lines
  # off, un-check and correct them (L6: any member, not only who checked),
  # finish it, hand the screen over, Change a line from the turn screen
  # (`:change_line`) and approve "No brew record" on the brew-day step. Any
  # Brewery member, of any role; owners pass above. The brewhouse device does
  # each with a staff code (`Authz.Device`; `StaffCodeActing` decides for the
  # code's person with the same action). The batch's own rules (packaged,
  # a split's part) are `Production.BrewDay`'s.
  # Stop 3: readings (`:reading`), a line added on brew day (`:add_line`)
  # and the bittering default's draft (`:bittering_draft`, decision 20: a
  # draft on the recipe; people only, as Make a draft is).
  # Stop 4: the yeast pitch (`:pitch`, `:remove_pitch`, `:link_source`) and
  # the turn's notes (`:notes`). D72 Stop 4 (§11): the planned pitch source
  # from the turn screen (`:planned_source`).
  # LEAD 4 (Matt): Undo start, by the turn's holder or a Brewery manager.
  # `{:brew_turn, :any}` is the route's gate before the turn is read (any
  # member); `BrewDay.undo_start/4` asks again with the turn.
  def can?(%User{id: id} = user, :undo_start, {:brew_turn, %RockcutApi.Brewing.BrewTurn{} = t}),
    do:
      (member_of?(user, "brewery") and t.holder_id == id) or role_in(user, "brewery") == :manager

  def can?(%User{} = user, :undo_start, {:brew_turn, :any}), do: member_of?(user, "brewery")

  def can?(%User{} = user, action, {:brew_turn, _})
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
             :reading,
             :add_line,
             :bittering_draft,
             :pitch,
             :remove_pitch,
             :link_source,
             :notes,
             :planned_source
           ],
      do: member_of?(user, "brewery")

  # D69 §11 (Stop 1; Stop 2: Remove from this batch, `:remove`): a batch's dry hop and fermenter lines after brew day:
  # see them, check them off (one or a group), correct and un-check them.
  # Any Brewery member, of any role; owners pass above. The brewhouse device
  # does each with a staff code (`Authz.Device`; `StaffCodeActing` decides
  # for the code's person with the same action). The batch's own rules
  # (brewed, not packaged) are `Fermentation.Checks`'. Stop 3: readings
  # (add, change, remove: `:reading`), Set FG (`:set_fg`) and + Add addition
  # (`:add_line`), the same people. Stop 4: Add to pitch (`:pitch`: add,
  # change, remove, link a source) and + Plug dump (`:yeast_step`). D73:
  # Record actual ABV (`:record_abv`) and Change listed ABV (`:list_abv`),
  # after packaging too (`Fermentation.Abv`).
  def can?(%User{} = user, action, :fermentation)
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
      do: member_of?(user, "brewery")

  # D66 §11 (Stop 5): the batch page (see it, in one read) and Add note to
  # its log: any Brewery member, of any role; owners pass above. The
  # brewhouse device with a staff code for the note (`Authz.Device`).
  def can?(%User{} = user, action, :batch_page) when action in [:read, :add_note],
    do: member_of?(user, "brewery")

  # D66 §5.1 (at the gate, Matt): the Batches list (Brewery → Batches), any
  # Brewery member, as the `:brewery` module plug had it; owners pass above.
  # The brewhouse device reads it too (`Authz.Device`, view only).
  def can?(%User{} = user, :read, :batches), do: member_of?(user, "brewery")

  # D66 §11 (Stop 4): Add yeast to a brink by hand (decision 24), any
  # Brewery member; owners pass above. The brewhouse device with a staff
  # code (`Authz.Device`). Pitch, Remove a pitch, Link a source and the turn's
  # notes are `{:brew_turn, _}` actions above (L6: any member).
  def can?(%User{} = user, :add_yeast, :yeast_brinks), do: member_of?(user, "brewery")

  # D64 yeast settings (spec §6.5, A7, A13): the Strain Type list (and, from
  # Stop 2, the brinks). Any Brewery member reads it; owners (above) and
  # Brewery managers change it. No device (`Authz.Device` denies by default).
  def can?(%User{} = user, :read, :yeast_settings), do: member_of?(user, "brewery")
  def can?(%User{} = user, :manage, :yeast_settings), do: role_in(user, "brewery") == :manager

  # D63 §6.2 the brewery's settings, the same rule as the yeast settings. The
  # brewhouse device reads them (`Authz.Device`).
  def can?(%User{} = user, :read, :brewery_settings), do: member_of?(user, "brewery")
  def can?(%User{} = user, :manage, :brewery_settings), do: role_in(user, "brewery") == :manager

  # D64 §8 (A8): a yeast count (and, from Stop 3, an entry) is changed or
  # deleted by the person who entered it or a Brewery manager; owners pass
  # above. The record's own rules (a later pitch locks a count) are
  # `Yeast.Counts`'.
  def can?(%User{id: id} = user, :change, {:yeast_record, %{entered_by_id: by}}),
    do: (member_of?(user, "brewery") and id == by) or role_in(user, "brewery") == :manager

  # D61 malt contracts (spec decision 25): any Brewery member reads them;
  # owners (above) and Brewery managers create, change and delete them. No
  # device (`Authz.Device` denies by default).
  def can?(%User{} = user, :read, :contracts), do: member_of?(user, "brewery")
  def can?(%User{} = user, :write, :contracts), do: role_in(user, "brewery") == :manager

  # Staff codes (D37; every department since D40): owners (above) and, since
  # D58 lead decisions 1, a manager of every department the person is in set,
  # remove and see a person's code (`@account_actions`, above). Whether the
  # target may hold one is StaffCodes' check (can_hold_staff_code?/1).
  # `:staff_codes`: whether someone sets codes at all (the suggest route,
  # `/api/me`).
  def can?(%User{} = user, :manage, :staff_codes), do: counts_as_manager?(user)

  # Departments: anyone reads; only owners (handled above) change them.
  def can?(%User{}, :read, %Department{}), do: true

  # Modules gated by department membership, e.g. the Brewery routes
  # (was module_access_plug.ex:26,40; replaces the unused Brewing struct clause).
  def can?(%User{} = user, :access, {:module, key}) when is_atom(key),
    do: member_of?(user, Atom.to_string(key))

  def can?(_user, _action, _resource), do: false

  ## Helpers

  # A manager of every department `target` is in (none counts), and `target`
  # isn't an owner: who may change a person's account (`@account_actions`).
  defp manages_all_departments_of?(user, %User{memberships: memberships} = target),
    do:
      counts_as_manager?(user) and not owner?(target) and not device?(target) and
        Enum.all?(memberships, &(role_in(user, &1.department_id) == :manager))

  # A manager of this department; with none yet, any manager (see positions).
  defp manages_department?(user, nil), do: counts_as_manager?(user)
  defp manages_department?(user, dept_id), do: role_in(user, dept_id) == :manager

  # The departments of a template's positions; nil positions name nothing.
  defp template_department_ids(%ShiftTemplate{position: %Position{department_id: id}}), do: [id]
  defp template_department_ids(%ShiftTemplate{position: nil}), do: []

  defp template_department_ids(%ScheduleTemplate{items: items}) when is_list(items) do
    if Enum.all?(items, &(is_nil(&1.position) or is_struct(&1.position, Position))),
      do: for(%{position: %Position{department_id: id}} <- items, uniq: true, do: id),
      else: :unknown
  end

  defp template_department_ids(_), do: :unknown

  defp departments_or_none([]), do: :none
  defp departments_or_none(ids), do: {:departments, ids}

  defp member_department_ids(%User{id: id}) do
    from(m in Membership, where: m.user_id == ^id, select: m.department_id) |> Repo.all()
  end

  # A shared-device account id (D33): used where owners are bound too.
  defp device_account?(id) when is_integer(id),
    do: Repo.exists?(from(u in User, where: u.id == ^id and u.kind == "device"))

  defp device_account?(_), do: false

  defp channel_access?(%User{} = user, "all"), do: user.active
  defp channel_access?(%User{} = user, "managers"), do: counts_as_manager?(user)

  defp channel_access?(%User{} = user, "dept:" <> key) do
    Repo.exists?(from(d in Department, where: d.key == ^key and d.assignable == true)) and
      (owner?(user) or
         Repo.exists?(
           from(m in Membership,
             join: d in Department,
             on: d.id == m.department_id,
             where: m.user_id == ^user.id and d.key == ^key
           )
         ))
  end

  defp channel_access?(_user, _key), do: false

  @doc "D53 §4.5: locked on its own, or (a card) through its list."
  def idea_locked?(%IdeaList{locked_at: at}), do: not is_nil(at)

  def idea_locked?(%Card{locked_at: at, list: %IdeaList{} = list}),
    do: not is_nil(at) or idea_locked?(list)

  defp memberships(%User{memberships: m}) when is_list(m), do: m
  defp memberships(_), do: []

  defp matches_department?(%Membership{department_id: id}, %Department{id: id}), do: true
  defp matches_department?(%Membership{department_id: id}, id) when is_integer(id), do: true

  defp matches_department?(%Membership{department: %Department{key: key}}, key)
       when is_binary(key),
       do: true

  defp matches_department?(%Membership{}, _), do: false
end
