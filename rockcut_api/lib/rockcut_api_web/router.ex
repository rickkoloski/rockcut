defmodule RockcutApiWeb.Router do
  use RockcutApiWeb, :router

  pipeline :api do
    plug :accepts, ["json"]
  end

  # Both signed-in pipelines end with D55's id checks: a URL id that isn't a
  # usable id is 404 (PathIds), an out-of-range body or query id 422 (ParamIds).

  # Signed-in people only: shared devices get 403 here (D33 gate 1, deny by default).
  # Both people pipelines refuse all but the reset flow while a password reset
  # is required (D42, PasswordResetGate).
  pipeline :authenticated do
    plug RockcutApiWeb.AuthPlug
    plug RockcutApiWeb.PasswordResetGate
    plug RockcutApiWeb.DeviceGate
    plug RockcutApiWeb.Plugs.PathIds
    plug RockcutApiWeb.Plugs.ParamIds
  end

  # Signed-in people and shared devices. Only the D33 allowlist routes use it;
  # what a device may do on them is decided by Authz.Device (gate 2).
  pipeline :device_allowed do
    plug RockcutApiWeb.AuthPlug
    plug RockcutApiWeb.PasswordResetGate
    plug RockcutApiWeb.Plugs.PathIds
    plug RockcutApiWeb.Plugs.ParamIds
  end

  pipeline :brewery do
    plug RockcutApiWeb.ModuleAccessPlug, module: :brewery
  end

  # D41: the board's department, from `:dept` (404 unless it's assignable).
  pipeline :task_board do
    plug RockcutApiWeb.Plugs.TaskBoard
  end

  # D53 Part 2: the Idea Board from `:board` (404 unless it's an assignable
  # department's key or `company`).
  pipeline :idea_board do
    plug RockcutApiWeb.Plugs.IdeaBoard
  end

  # D37: Taproom pages (members and owners; a Taproom tablet by its home module).
  pipeline :taproom do
    plug RockcutApiWeb.ModuleAccessPlug, module: :bar
  end

  # Public routes (no auth required)
  scope "/api", RockcutApiWeb do
    pipe_through :api

    get "/health", HealthController, :index
    post "/session", SessionController, :create

    # A tablet exchanges a pairing code for its token (D33; rate-limited per IP)
    post "/device_tokens", DeviceTokenController, :create

    # Public ICS calendar feed (token in the URL is the credential)
    get "/calendar/:token", CalendarController, :feed
  end

  # Routes a shared device may use as well as people (D33 §3.3 allowlist).
  # Each path+verb here is in no other scope. Adding a route here opens it to
  # devices: add its Authz.Device entry and classify it in
  # device_route_matrix_test.exs.
  scope "/api", RockcutApiWeb do
    pipe_through [:api, :device_allowed]

    get "/session", SessionController, :show
    delete "/session", SessionController, :delete
    get "/me", MeController, :show
    # D72 §6.4 (L8): the account's own turn alarm. A device: its own, no
    # staff code, the brewhouse device only (`Authz.Device` `:set_turn_alarm`).
    patch "/me", MeController, :update
    # D58: the account's own board settings (a device: its home board only).
    put "/me/board_settings/:board", MeController, :update_board_settings
    get "/departments", DepartmentController, :index
    get "/positions", PositionController, :index
    get "/roster", RosterController, :index
    get "/shifts", ShiftController, :index
    get "/shifts/:id", ShiftController, :show
    get "/schedule_events", ScheduleEventController, :index
    get "/channels", MessageController, :channels
    get "/channels/:key/messages", MessageController, :index
    post "/channels/:key/read", MessageController, :read
    get "/messages/unread_count", MessageController, :unread_count
  end

  # D37 Buy-a-Beer Board: Taproom staff and the Taproom tablet. Writes from a
  # tablet need a staff code (BeerBoardController); see the route matrix test.
  scope "/api", RockcutApiWeb do
    pipe_through [:api, :device_allowed, :taproom]

    get "/beer_board", BeerBoardController, :index
    post "/beer_board", BeerBoardController, :create
    post "/beer_board/:id/redeem", BeerBoardController, :redeem
    patch "/beer_board/:id", BeerBoardController, :update
    delete "/beer_board/:id", BeerBoardController, :delete
  end

  # D37: board history, CSV export and import. People only.
  scope "/api", RockcutApiWeb do
    pipe_through [:api, :authenticated, :taproom]

    get "/beer_board/history", BeerBoardAdminController, :history
    get "/beer_board/history/export.csv", BeerBoardAdminController, :history_csv
    get "/beer_board/export.csv", BeerBoardAdminController, :export_csv
    post "/beer_board/import/preview", BeerBoardAdminController, :import_preview
    post "/beer_board/import", BeerBoardAdminController, :import
  end

  # Authenticated routes (signed-in people; closed to shared devices)
  scope "/api", RockcutApiWeb do
    pipe_through [:api, :authenticated]

    post "/session/password", SessionController, :password
    delete "/sessions/others", SessionController, :delete_others
    # D43: the person's own theme. Not for devices (a manager sets a tablet's
    # on Shared devices).
    put "/me/color_mode", MeController, :update_color_mode
    # D49: the Brewery board's "Show planned batches", per person.
    put "/me/show_planned_batches", MeController, :update_show_planned_batches

    # Departments (update) and roster order; reads are in the scope above
    patch "/departments/:id", DepartmentController, :update
    post "/roster/order", RosterController, :order

    # User & role management (authorization enforced per-action in the controllers)
    resources "/users", UserController, only: [:index, :create, :update]
    put "/users/:user_id/memberships", MembershipController, :update
    post "/users/:id/reset_password", UserController, :reset_password
    get "/users/:id/future_shifts", UserController, :future_shifts
    # Staff codes (D37; every department since D40): the user edit dialog
    get "/users/:id/staff_code", StaffCodeController, :show
    put "/users/:id/staff_code", StaffCodeController, :update
    delete "/users/:id/staff_code", StaffCodeController, :delete
    get "/staff_codes/suggest", StaffCodeController, :suggest

    # Shared devices (D33): owners + managers of a device's home department
    get "/devices", DeviceController, :index
    post "/devices", DeviceController, :create
    patch "/devices/:id", DeviceController, :update
    delete "/devices/:id", DeviceController, :delete
    post "/devices/:id/pairing_code", DeviceController, :pairing_code
    delete "/device_tokens/:id", DeviceTokenController, :delete

    # Owner activity feed (in-app notification of manager actions)
    get "/owner/activity", OwnerActivityController, :index
    post "/owner/activity/seen", OwnerActivityController, :seen

    # Scheduling (shared module — global read; writes authorized in controllers)
    resources "/positions", PositionController, only: [:create, :update, :delete]
    post "/shifts", ShiftController, :create
    post "/shifts/publish", ShiftController, :publish_batch
    patch "/shifts/:id", ShiftController, :update
    delete "/shifts/:id", ShiftController, :delete
    post "/shifts/:id/publish", ShiftController, :publish
    post "/shifts/:id/unpublish", ShiftController, :unpublish
    post "/shifts/:id/claim", ShiftController, :claim

    # Scheduling templates (D14)
    post "/schedule_events", ScheduleEventController, :create
    post "/schedule_events/publish", ScheduleEventController, :publish_batch
    get "/schedule_events/:id", ScheduleEventController, :show
    patch "/schedule_events/:id", ScheduleEventController, :update
    delete "/schedule_events/:id", ScheduleEventController, :delete
    post "/schedule_events/:id/publish", ScheduleEventController, :publish
    post "/schedule_events/:id/unpublish", ScheduleEventController, :unpublish
    post "/schedule_event_series/:id/extend", ScheduleEventController, :extend_series

    resources "/shift_templates", ShiftTemplateController,
      only: [:index, :create, :update, :delete]

    resources "/schedule_templates", ScheduleTemplateController, only: [:index, :create, :delete]

    # Time off (D16)
    get "/time_off", TimeOffController, :index
    post "/time_off", TimeOffController, :create
    post "/time_off/:id/review", TimeOffController, :review
    post "/time_off/:id/cancel", TimeOffController, :cancel

    # Availability (D25) — recurring weekly, self-declared
    get "/availability", AvailabilityController, :index
    post "/availability", AvailabilityController, :create
    delete "/availability/:id", AvailabilityController, :delete

    # Calendar feed management (D17)
    get "/calendar_feeds", CalendarFeedController, :index
    post "/calendar_feeds/rotate", CalendarFeedController, :rotate

    # Notifications (D18)
    get "/notifications", NotificationController, :index
    get "/notifications/unread_count", NotificationController, :unread_count
    post "/notifications/read_all", NotificationController, :read_all
    post "/notifications/:id/read", NotificationController, :read
    get "/notification_preferences", NotificationPreferenceController, :show
    put "/notification_preferences", NotificationPreferenceController, :update

    # Web push (D21)
    get "/push/public_key", PushController, :public_key
    post "/push/subscriptions", PushController, :subscribe
    delete "/push/subscriptions", PushController, :unsubscribe

    # Messaging (D23)
    post "/channels/:key/messages", MessageController, :create
  end

  # Brewery module — the existing brewing app (gated by Brewery membership)
  scope "/api", RockcutApiWeb do
    pipe_through [:api, :authenticated, :brewery]

    # Ingredient library
    resources "/ingredient_categories", IngredientCategoryController,
      only: [:create, :update, :delete]

    resources "/category_field_definitions", CategoryFieldDefinitionController,
      except: [:new, :edit]

    resources "/ingredients", IngredientController, only: [:create, :update, :delete]
    # D65 (salts amendment): a Water Salts ingredient's ion values.
    put "/ingredients/:id/ions", IngredientController, :put_ions
    resources "/ingredient_lots", IngredientLotController, only: [:create, :update, :delete]
    # D67 §8.2: Move stock between locations; the Locations list (owners and
    # Brewery managers) and Ready to use (§8.3), people only.
    post "/ingredient_lots/:id/move", IngredientLotController, :move
    post "/stock_locations", StockLocationController, :create
    put "/stock_locations/order", StockLocationController, :order
    patch "/stock_locations/:id", StockLocationController, :update
    put "/location_readiness", LocationReadinessController, :update
    # D63 §4.2: which hop lot is used next.
    put "/hop_use_lists/order", HopUseListController, :order

    # D60 grain catalog and inventory
    resources "/parties", PartyController, only: [:create, :update, :delete]

    resources "/ingredient_products", IngredientProductController,
      only: [:create, :update, :delete]

    post "/ingredient_products/:id/count", IngredientProductController, :count
    # D67 §6.3: a grain product's substitutes (owners and Brewery managers).
    put "/ingredient_products/:id/substitutes", IngredientProductController, :substitutes
    # D67 §6.2 item 1: Add to an order, where a shortage goes (people only, L8).
    get "/ingredient_reorder/target", IngredientReorderController, :target
    resources "/supplier_offers", SupplierOfferController, only: [:create, :update, :delete]
    post "/supplier_offers/:id/prices", SupplierOfferController, :create_price
    resources "/inventory_movements", InventoryMovementController, only: [:create]

    # D63 §6.2: the brewery's settings (the GET is the brewhouse device's too, below).
    put "/brewery_settings", BrewerySettingsController, :update

    # D64 yeast: the Strain Type list (yeast settings) and a pitch of purchased yeast
    resources "/yeast/strain_types", YeastStrainTypeController, only: [:create, :update, :delete]

    # D64 Stop 3: a batch page's Yeast section (spec §6.6)
    get "/yeast/batches/:id", YeastController, :batch

    # D64 Stop 2: brinks (settings, stock actions, history) and cell counts
    resources "/yeast/brinks", YeastBrinkController, only: [:create, :update, :delete]
    post "/yeast/brinks/:id/pitch", YeastBrinkController, :pitch
    post "/yeast/brinks/:id/dump", YeastBrinkController, :dump
    post "/yeast/brinks/:id/adjust", YeastBrinkController, :adjust
    post "/yeast/brinks/:id/clean", YeastBrinkController, :clean
    resources "/yeast/counts", YeastCountController, only: [:create, :update, :delete]
    # D64 Stop 3: Remove a mistaken pitch, dump or adjustment (spec §8, A8)
    delete "/yeast/entries/:id", YeastBrinkController, :remove_entry
    delete "/yeast/pitches/:id", YeastController, :remove_pitch
    post "/ingredient_products/:id/pitch", IngredientProductController, :pitch

    # D61 purchasing, malt contracts, reorder and totals
    resources "/contracts", ContractController, only: [:create, :update, :delete]
    resources "/purchase_orders", PurchaseOrderController, only: [:create, :update]
    post "/purchase_orders/:id/cancel", PurchaseOrderController, :cancel
    post "/purchase_orders/:id/receive", PurchaseOrderController, :receive

    # Brands (D50: the list is in the scope below). D68 Stop 1: the old
    # recipe routes are gone; the new ones come in Stop 2.
    resources "/brands", BrandController, except: [:new, :edit, :index]

    # D68 Stop 2: recipe writes, people only (`Authz` `:recipes` :write).
    post "/recipes", RecipeController, :create
    patch "/recipes/:id", RecipeController, :update
    patch "/recipe_versions/:id", RecipeVersionController, :update
    delete "/recipe_versions/:id", RecipeVersionController, :delete
    # D67 §9.2–9.3: rename any version; delete a published one no batch uses.
    put "/recipe_versions/:id/name", RecipeVersionController, :rename
    delete "/recipe_versions/:id/published", RecipeVersionController, :delete_published
    post "/recipe_versions/:id/drafts", RecipeVersionController, :draft
    post "/recipe_versions/:id/publish", RecipeVersionController, :publish
    post "/recipe_versions/:id/lines", RecipeVersionController, :create_line
    put "/recipe_versions/:id/lines/order", RecipeVersionController, :order_lines
    patch "/recipe_versions/:id/lines/:line_id", RecipeVersionController, :update_line
    delete "/recipe_versions/:id/lines/:line_id", RecipeVersionController, :delete_line
    post "/recipe_versions/:id/steps", RecipeVersionController, :create_step
    put "/recipe_versions/:id/steps/order", RecipeVersionController, :order_steps
    patch "/recipe_versions/:id/steps/:step_id", RecipeVersionController, :update_step
    delete "/recipe_versions/:id/steps/:step_id", RecipeVersionController, :delete_step
    put "/recipe_versions/:id/salts", RecipeVersionController, :salts
    # D66 Stop 5 (6712.2): Scale ingredients in one write.
    post "/recipe_versions/:id/scale", RecipeVersionController, :scale
    # D68 §4.5: a category's knockout default (`:brewery_settings` :manage).
    patch "/brand_categories/:id", BrandCategoryController, :update

    # D66 Stop 1: a batch's own recipe and its turns' recipes, people only
    # (`Authz` `:batch_recipe`; the read is in the production scope).
    post "/batches/:id/recipe/lines", BatchRecipeController, :create_line
    put "/batches/:id/recipe/lines/order", BatchRecipeController, :order_lines
    patch "/batches/:id/recipe/lines/:line_id", BatchRecipeController, :update_line
    delete "/batches/:id/recipe/lines/:line_id", BatchRecipeController, :delete_line
    post "/batches/:id/recipe/lines/:line_id/split", BatchRecipeController, :split_line
    put "/batches/:id/recipe/salts", BatchRecipeController, :salts
    # D66 Stop 5 (Stop 1 lead answer 4): the batch copy's mash steps.
    post "/batches/:id/recipe/steps", BatchRecipeController, :create_step
    put "/batches/:id/recipe/steps/order", BatchRecipeController, :order_steps
    patch "/batches/:id/recipe/steps/:step_id", BatchRecipeController, :update_step
    delete "/batches/:id/recipe/steps/:step_id", BatchRecipeController, :delete_step
    post "/batches/:id/recipe/draft", BatchRecipeController, :draft
    # D66 Stop 3 (decision 20): the bittering default's draft, people only.
    post "/batches/:id/turns/:number/bittering_draft", BrewDayController, :bittering_draft
    put "/batches/:id/turns/:number/recipe", BatchRecipeController, :turn_recipe

    # Batch tracking
    # D66 §5.1 (at the gate): the list is in the device scope below.
    resources "/batches", BatchController, except: [:new, :edit, :index]
    # D66 Stop 5: the old Brew Turn and Log Entry routes are gone (§16); a
    # turn is the turn screen's, the log is the batch page's
    # (`/api/production/batches/:id/page`, `…/log_entries`).

    # Formula execution
    get "/formulas/catalog", FormulaController, :catalog
    post "/formulas/execute", FormulaController, :execute
  end

  # D41 §3.6: the All departments view, owners only and read-only. Declared
  # before the boards so it wins over `:dept`; every other `/api/boards/all/...`
  # route reaches the `TaskBoard` plug, which 404s `all` (no writes here).
  scope "/api/boards/all", RockcutApiWeb do
    pipe_through [:api, :authenticated]

    get "/tasks", TaskBoardController, :all
  end

  # D38 task boards, one per assignable department since D41
  # (`/api/boards/:dept`): the department's members and owners. Not tied to a
  # module: each action asks Authz about the board's department.
  #
  # D40: what a department's shared tablet uses on its home board (Authz.Device
  # refuses every other board): the board, a task's series for the dialog,
  # the Daily items list (the board needs it), task writes and Daily ticks.
  # Writes from a tablet need a staff code (StaffCodeActing); see the route
  # matrix test.
  scope "/api/boards/:dept", RockcutApiWeb do
    pipe_through [:api, :device_allowed, :task_board]

    get "/tasks", TaskBoardController, :index
    post "/tasks", TaskBoardController, :create
    post "/tasks/move_overdue_to_today", TaskBoardController, :move_overdue_to_today
    patch "/tasks/:id", TaskBoardController, :update
    delete "/tasks/:id", TaskBoardController, :delete
    post "/tasks/:id/move", TaskBoardController, :move
    post "/tasks/:id/complete", TaskBoardController, :complete
    post "/tasks/:id/uncomplete", TaskBoardController, :uncomplete
    get "/tasks/:id/series", TaskBoardController, :series
    post "/tasks/:id/stop_repeating", TaskBoardController, :stop_repeating

    put "/daily_checks/:on_date/:daily_item_id", DailyController, :tick
    delete "/daily_checks/:on_date/:daily_item_id", DailyController, :untick
    get "/daily_items", DailyController, :items
  end

  # A board's History and its Daily items list changes: people only.
  scope "/api/boards/:dept", RockcutApiWeb do
    pipe_through [:api, :authenticated, :task_board]

    get "/tasks/history", TaskBoardController, :history

    post "/daily_items", DailyController, :create_item
    put "/daily_items/order", DailyController, :order_items
    patch "/daily_items/:id", DailyController, :update_item
    post "/daily_items/:id/restore", DailyController, :restore_item
    delete "/daily_items/:id", DailyController, :delete_item
  end

  # D53 Part 2 Idea Boards (spec §4.3): the boards I can open, and each
  # board's reads. A shared tablet reads its home department's board and the
  # Company board (Authz.Device); every write is in the people-only scope
  # below, so DeviceGate refuses it before any Idea Board code runs.
  scope "/api", RockcutApiWeb do
    pipe_through [:api, :device_allowed]

    get "/idea_boards", IdeaBoardController, :index
  end

  scope "/api/idea_boards/:board", RockcutApiWeb do
    pipe_through [:api, :device_allowed, :idea_board]

    get "/lists", IdeaBoardController, :lists
    get "/labels", IdeaBoardController, :labels
    get "/cards/:id", IdeaBoardController, :card
  end

  # A board's History, Archived, the people picker and every write: people
  # only.
  scope "/api/idea_boards/:board", RockcutApiWeb do
    pipe_through [:api, :authenticated, :idea_board]

    get "/history", IdeaBoardController, :history
    get "/archived", IdeaBoardController, :archived
    get "/people", IdeaBoardController, :people

    post "/lists", IdeaListController, :create
    patch "/lists/:id", IdeaListController, :update
    delete "/lists/:id", IdeaListController, :delete
    post "/lists/:id/move", IdeaListController, :move
    post "/lists/:id/lock", IdeaListController, :lock
    post "/lists/:id/unlock", IdeaListController, :unlock
    post "/lists/:id/archive", IdeaListController, :archive
    post "/lists/:id/restore", IdeaListController, :restore

    post "/cards", IdeaCardController, :create
    patch "/cards/:id", IdeaCardController, :update
    delete "/cards/:id", IdeaCardController, :delete
    post "/cards/:id/move", IdeaCardController, :move
    post "/cards/:id/lock", IdeaCardController, :lock
    post "/cards/:id/unlock", IdeaCardController, :unlock
    post "/cards/:id/archive", IdeaCardController, :archive
    post "/cards/:id/restore", IdeaCardController, :restore

    post "/cards/:id/checklist", IdeaCardController, :add_item
    put "/cards/:id/checklist/order", IdeaCardController, :order_items
    patch "/cards/:id/checklist/:item_id", IdeaCardController, :update_item
    delete "/cards/:id/checklist/:item_id", IdeaCardController, :delete_item

    post "/cards/:id/notes", IdeaCardController, :add_note
    patch "/cards/:id/notes/:note_id", IdeaCardController, :update_note
    delete "/cards/:id/notes/:note_id", IdeaCardController, :delete_note

    get "/cards/:id/send_to_tasks", IdeaCardController, :send_options
    post "/cards/:id/send_to_tasks", IdeaCardController, :send_to_tasks

    put "/cards/:id/watch", IdeaCardController, :watch
    delete "/cards/:id/watch", IdeaCardController, :unwatch

    post "/labels", IdeaLabelController, :create
    patch "/labels/:id", IdeaLabelController, :update
    delete "/labels/:id", IdeaLabelController, :delete
  end

  # D46 production (spec §3.2–§3.4, D47–D49): Brewery members and owners
  # (`Authz` `:production`; each action asks). D50: the brewhouse device too
  # (a shared device at home in the Brewery, `Authz.Device`): every read, and
  # every schedule write with a person's staff code (`StaffCodeActing`). The
  # `:brewery` module plug refuses any other device (403). See the route
  # matrix test.
  scope "/api/production", RockcutApiWeb do
    pipe_through [:api, :device_allowed, :brewery]

    get "/tanks", ProductionTankController, :index
    get "/phases", ProductionListController, :phases
    get "/step_types", ProductionListController, :step_types
    get "/templates", ProductionTemplateController, :index
    get "/templates/:id", ProductionTemplateController, :show

    # Out-of-service periods are schedule changes (spec §5.4).
    post "/tanks/:id/outages", ProductionTankController, :create_outage
    patch "/outages/:id", ProductionTankController, :update_outage
    delete "/outages/:id", ProductionTankController, :delete_outage
    post "/outages/:id/end_today", ProductionTankController, :end_outage_today

    # D47: the schedule, batches and their steps.
    get "/schedule", ProductionScheduleController, :show
    post "/batches", ProductionScheduleController, :create_batch
    patch "/batches/:id", ProductionScheduleController, :update_batch
    # D67: a batch's History lines (recipe, turns, Publish → Move).
    get "/batches/:id/history", ProductionScheduleController, :batch_history
    # D67 §5.3: a batch's Need tab.
    get "/batches/:id/need", ProductionScheduleController, :batch_need
    # D72 Stop 4 (§7.1, L9): the planned pitch source and the picker's options.
    get "/batches/:id/pitch_sources", ProductionScheduleController, :pitch_sources
    # D66 Stop 5: the batch page in one read, and Add note to its log (the
    # brewhouse device with a staff code; `Authz` `:batch_page`).
    get "/batches/:id/page", BatchPageController, :show
    post "/batches/:id/log_entries", BatchPageController, :add_note
    # D66 Stop 1: a batch's own recipe and its turns' recipes (read only on
    # the brewhouse device).
    get "/batches/:id/recipe", BatchRecipeController, :show
    # D66 Stop 2: a batch's turn screen (the brewhouse device works it with
    # a staff code: `Authz` `{:brew_turn, _}`).
    get "/batches/:id/turns/:number", BrewDayController, :show
    # D66 §5.1 (at the gate): the Brew buttons' turn and the Dashboard's Brew card.
    get "/batches/:id/next_turn", BrewDayController, :next_turn
    get "/brew_queue", BrewDayController, :brew_queue
    post "/batches/:id/turns/:number/start", BrewDayController, :start
    post "/batches/:id/turns/:number/checks", BrewDayController, :check
    post "/batches/:id/turns/:number/finish", BrewDayController, :finish
    post "/batches/:id/turns/:number/hand_over", BrewDayController, :hand_over
    post "/batches/:id/turns/:number/undo_start", BrewDayController, :undo_start
    patch "/batches/:id/turns/:number/lines/:line_id", BrewDayController, :change_line
    # D66 Stop 3: readings, lines added on brew day, the bittering draft.
    post "/batches/:id/turns/:number/readings", BrewDayController, :reading
    delete "/batches/:id/turns/:number/readings/:key", BrewDayController, :clear_reading
    post "/batches/:id/turns/:number/lines", BrewDayController, :add_line
    delete "/batches/:id/turns/:number/lines/:line_id", BrewDayController, :remove_line
    # D72 Stop 4: a brew-day salt taken back while unchecked.
    delete "/batches/:id/turns/:number/salts/:salt_id", BrewDayController, :remove_salt
    patch "/turn_checks/:id", BrewDayController, :correct
    delete "/turn_checks/:id", BrewDayController, :uncheck
    # D66 Stop 4: the yeast pitch (§7.1), Link a source, the turn's notes, and
    # Add yeast to a brink by hand (§7.2; brink in the body).
    post "/batches/:id/turns/:number/pitches", BrewDayController, :pitch
    patch "/turn_pitches/:id", BrewDayController, :correct_pitch
    delete "/turn_pitches/:id", BrewDayController, :remove_pitch
    post "/turn_pitches/:id/link", BrewDayController, :link_source
    post "/batches/:id/turns/:number/notes", BrewDayController, :notes
    # D72 Stop 4 (§7.1): the planned pitch source from the turn screen (the
    # brewhouse device with a staff code).
    put "/batches/:id/turns/:number/planned_pitch_source", BrewDayController, :planned_source
    # D69 Stop 1 (§5, §11): a batch's dry hop and fermenter lines, checked off
    # with their stock (the brewhouse device with a staff code; `Authz`
    # `:fermentation`).
    get "/batches/:id/fermentation/lines", FermentationController, :lines
    # D69 Stop 2 (§4, §5): the Fermentation screen in one read, and ⋮ → Remove
    # from this batch (a staff code on the brewhouse device).
    get "/batches/:id/fermentation", FermentationController, :screen
    delete "/batches/:id/fermentation/lines/:key", FermentationController, :remove_line
    # D73 (§6): Undo of a removal.
    post "/batches/:id/fermentation/lines/:key/put_back", FermentationController, :put_back_line
    post "/batches/:id/fermentation/checks", FermentationController, :check
    patch "/fermentation_checks/:id", FermentationController, :correct
    delete "/fermentation_checks/:id", FermentationController, :uncheck
    # D69 Stop 3 (§6, decision 43): readings, Set FG and + Add addition (a
    # staff code on the brewhouse device).
    get "/batches/:id/fermentation/readings", FermentationController, :readings
    post "/batches/:id/fermentation/readings", FermentationController, :add_reading
    patch "/fermentation_readings/:id", FermentationController, :change_reading
    delete "/fermentation_readings/:id", FermentationController, :remove_reading
    post "/batches/:id/fermentation/fg", FermentationController, :set_fg
    post "/batches/:id/fermentation/added_lines", FermentationController, :add_line
    # D73 (§5): the actual and listed ABV (a staff code on the brewhouse device).
    put "/batches/:id/fermentation/recorded_abv", FermentationController, :record_abv
    put "/batches/:id/fermentation/listed_abv", FermentationController, :list_abv
    # D69 Stop 4 (§8, decision 37): the Yeast stage: Add to pitch (the
    # Pitch form's sources, add, change, remove, link a source) and + Plug
    # dump (a staff code on the brewhouse device).
    get "/batches/:id/fermentation/pitch_form", FermentationController, :pitch_form
    post "/batches/:id/fermentation/pitches", FermentationController, :add_pitch
    patch "/fermentation_pitches/:id", FermentationController, :correct_pitch
    delete "/fermentation_pitches/:id", FermentationController, :remove_pitch
    post "/fermentation_pitches/:id/link", FermentationController, :link_pitch
    post "/batches/:id/fermentation/plug_dumps", FermentationController, :add_plug_dump
    post "/yeast/add", YeastBrinkController, :add_yeast
    # D67 Stop 5: Use a substitute (a schedule write) and Move the batch's date.
    post "/batches/:id/substitutions", ProductionScheduleController, :use_substitute
    delete "/batches/:id/substitutions/:line_id", ProductionScheduleController, :remove_substitute
    get "/batches/:id/cover_day", ProductionScheduleController, :cover_day
    delete "/batches/:id", ProductionScheduleController, :delete_batch
    post "/batches/:id/shift", ProductionScheduleController, :shift_batch
    post "/batches/:id/schedule", ProductionScheduleController, :schedule_batch
    post "/batches/:id/pencil", ProductionScheduleController, :pencil_batch
    patch "/batches/:id/vessels/:index", ProductionScheduleController, :update_vessel
    # D48: changing a batch (§3.11).
    post "/batches/:id/steps", ProductionScheduleController, :add_step
    post "/batches/:id/ramp", ProductionScheduleController, :add_ramp
    post "/batches/:id/transfers", ProductionScheduleController, :add_transfer
    delete "/batches/:id/transfers/:step_id", ProductionScheduleController, :remove_transfer
    post "/batches/:id/split", ProductionScheduleController, :split
    delete "/batches/:id/split", ProductionScheduleController, :undo_split
    post "/tanks/:id/condition", ProductionScheduleController, :mark_condition
    delete "/condition_marks/:id", ProductionScheduleController, :remove_condition_mark
    post "/steps/move", ProductionScheduleController, :move_steps
    post "/steps/assign", ProductionScheduleController, :assign_steps
    post "/steps/:id/complete", ProductionScheduleController, :complete_step
    post "/steps/:id/uncomplete", ProductionScheduleController, :uncomplete_step
    patch "/steps/:id/result", ProductionScheduleController, :change_result
    patch "/steps/:id", ProductionScheduleController, :update_step
    delete "/steps/:id", ProductionScheduleController, :remove_step
    post "/steps/:id/ramp", ProductionScheduleController, :change_ramp
    # D50 §2.7: links on an existing batch's steps.
    post "/steps/:id/links", ProductionScheduleController, :add_link
    patch "/step_links/:id", ProductionScheduleController, :update_link
    delete "/step_links/:id", ProductionScheduleController, :remove_link
    post "/cips", ProductionScheduleController, :create_cip
    patch "/cips/:id", ProductionScheduleController, :update_cip
    delete "/cips/:id", ProductionScheduleController, :delete_cip
    post "/cips/:id/complete", ProductionScheduleController, :complete_cip
    post "/cips/:id/uncomplete", ProductionScheduleController, :uncomplete_cip
    post "/flags/signoff", ProductionScheduleController, :sign_off
    delete "/flags/signoff/:key", ProductionScheduleController, :remove_signoff
    post "/undo/:token", ProductionScheduleController, :undo
  end

  # D50: the brands list for the brewhouse device's Plan batch and batch
  # dialogs (read only; brands are changed on a personal account).
  scope "/api", RockcutApiWeb do
    pipe_through [:api, :device_allowed, :brewery]

    get "/brands", BrandController, :index
    # D66 §5.1 (at the gate, Matt): Brewery → Batches, view only on the
    # brewhouse device (`Authz` `:batches` `:read`).
    get "/batches", BatchController, :index
    # D63 §6.2: the brewery's settings, view only there (the PUT is people's).
    get "/brewery_settings", BrewerySettingsController, :show

    # D68 §9: recipes, versions and the Brew Log, view only for the
    # brewhouse device (`Authz.Device` :read on `:recipes`); the brand
    # categories as the settings. Every write is in the people-only scope.
    get "/recipes", RecipeController, :index
    get "/recipes/:id", RecipeController, :show
    get "/recipe_versions/:id", RecipeVersionController, :show
    # D66 Stop 5 (6712.1): the Brew Log in one read, of a version or of a
    # batch's turn (`?version_id=` or `?batch_id=&turn=`).
    get "/brew_log", BrewLogController, :show
    # D67 §4.3: Publish → Move batches, a schedule write (the brewhouse
    # device with a staff code, `StaffCodeActing` on `:production`).
    post "/recipe_versions/:id/move_batches", RecipeVersionController, :move_batches
    get "/brand_categories", BrandCategoryController, :index

    # D68 Stop 0b (Matt): the brewhouse device sees the Ingredient Library,
    # view only. Every read here is a Brewery member's too; every write is in
    # the people-only Brewery scope above (`DeviceGate`). `Authz.Device`
    # grants `:read` on `:ingredients`, `:contracts` and `:yeast_settings`.
    get "/ingredient_categories", IngredientCategoryController, :index
    get "/ingredient_categories/:id", IngredientCategoryController, :show
    get "/ingredients", IngredientController, :index
    get "/ingredients/:id", IngredientController, :show
    get "/ingredients/:id/ions", IngredientController, :ions
    get "/ingredient_lots", IngredientLotController, :index
    get "/ingredient_lots/:id", IngredientLotController, :show
    # D67 §8: the Locations list and Ready to use, view only for the device.
    get "/stock_locations", StockLocationController, :index
    get "/location_readiness", LocationReadinessController, :show
    get "/hop_use_lists", HopUseListController, :index
    get "/parties", PartyController, :index
    get "/parties/:id", PartyController, :show
    get "/ingredient_products", IngredientProductController, :index
    get "/ingredient_products/:id", IngredientProductController, :show
    get "/feature_types", FeatureTypeController, :index
    get "/supplier_offers", SupplierOfferController, :index
    get "/supplier_offers/:id", SupplierOfferController, :show
    get "/supplier_offers/:id/prices", SupplierOfferController, :prices
    get "/inventory_movements", InventoryMovementController, :index
    get "/yeast/strain_types", YeastStrainTypeController, :index
    get "/yeast/batches", YeastController, :batches
    get "/yeast/brinks", YeastBrinkController, :index
    get "/yeast/brinks/:id/history", YeastBrinkController, :history
    # D61 purchasing, read only for the device too.
    get "/contracts/shortfall", ContractController, :shortfall
    get "/contracts", ContractController, :index
    get "/contracts/:id", ContractController, :show
    get "/purchase_orders", PurchaseOrderController, :index
    get "/purchase_orders/:id", PurchaseOrderController, :show
    get "/ingredient_totals/inventory", IngredientTotalsController, :inventory
    get "/ingredient_totals/orders", IngredientTotalsController, :orders
    get "/ingredient_reorder", IngredientReorderController, :index
  end

  # D46 setup changes (tanks, phases, step types, templates): people only
  # (Matt, 2026-10-20: the brewhouse device sets nothing up).
  scope "/api/production", RockcutApiWeb do
    pipe_through [:api, :authenticated]

    post "/tanks", ProductionTankController, :create
    post "/tanks/reorder", ProductionTankController, :reorder
    patch "/tanks/:id", ProductionTankController, :update
    delete "/tanks/:id", ProductionTankController, :retire
    post "/tanks/:id/restore", ProductionTankController, :restore

    post "/phases", ProductionListController, :create_phase
    post "/phases/reorder", ProductionListController, :reorder_phases
    patch "/phases/:id", ProductionListController, :update_phase
    delete "/phases/:id", ProductionListController, :retire_phase
    post "/phases/:id/restore", ProductionListController, :restore_phase

    post "/step_types", ProductionListController, :create_step_type
    post "/step_types/reorder", ProductionListController, :reorder_step_types
    patch "/step_types/:id", ProductionListController, :update_step_type
    delete "/step_types/:id", ProductionListController, :retire_step_type
    post "/step_types/:id/restore", ProductionListController, :restore_step_type

    post "/templates", ProductionTemplateController, :create
    post "/templates/reorder", ProductionTemplateController, :reorder
    patch "/templates/:id", ProductionTemplateController, :update
    delete "/templates/:id", ProductionTemplateController, :retire
    post "/templates/:id/restore", ProductionTemplateController, :restore
    post "/templates/:id/duplicate", ProductionTemplateController, :duplicate
    post "/templates/:id/steps", ProductionTemplateController, :add_step
    patch "/templates/:id/steps/:step_id", ProductionTemplateController, :update_step
    delete "/templates/:id/steps/:step_id", ProductionTemplateController, :remove_step
    post "/templates/:id/links", ProductionTemplateController, :add_link
    patch "/templates/:id/links/:link_id", ProductionTemplateController, :update_link
    delete "/templates/:id/links/:link_id", ProductionTemplateController, :remove_link
    post "/templates/:id/ramp", ProductionTemplateController, :add_ramp
  end

  # Enable LiveDashboard and Swoosh mailbox preview in development
  if Application.compile_env(:rockcut_api, :dev_routes) do
    # If you want to use the LiveDashboard in production, you should put
    # it behind authentication and allow only admins to access it.
    # If your application does not have an admins-only section yet,
    # you can use Plug.BasicAuth to set up some basic authentication
    # as long as you are also using SSL (which you should anyway).
    import Phoenix.LiveDashboard.Router

    scope "/dev" do
      pipe_through [:fetch_session, :protect_from_forgery]

      live_dashboard "/dashboard", metrics: RockcutApiWeb.Telemetry
      forward "/mailbox", Plug.Swoosh.MailboxPreview
    end
  end
end
