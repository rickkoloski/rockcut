defmodule RockcutApiWeb.DeviceRouteMatrixTest do
  @moduledoc """
  D33 §3.7: every route in the router × `taproomDevice`. The allowlist passes;
  everything else is refused by `DeviceGate` (403). D40: the tablet's home
  board (bar here) is on the allowlist; another board is `Authz.Device`'s
  403 (task_board_device_test). D50: the production routes are the
  brewhouse device's (`breweryDevice`), the Taproom tablet's 403. Generated from the router:
  a new route fails "every route is classified" until someone puts it in one
  of the lists below. Put it in `@device_ok` only together with its
  `Authz.Device` entry and a scope change in the router.
  """
  use RockcutApiWeb.ConnCase, async: false

  import RockcutApi.PersonaFixtures
  import RockcutApi.SchedulingFixtures

  @public [
    {:get, "/api/health"},
    {:post, "/api/session"},
    {:get, "/api/calendar/:token"},
    {:post, "/api/device_tokens"}
  ]

  @device_ok [
    {:get, "/api/session"},
    {:delete, "/api/session"},
    {:get, "/api/me"},
    # D58: the tablet's own settings for its home board (`:board` = bar here).
    {:put, "/api/me/board_settings/:board"},
    {:get, "/api/departments"},
    {:get, "/api/positions"},
    {:get, "/api/roster"},
    {:get, "/api/shifts"},
    {:get, "/api/shifts/:id"},
    {:get, "/api/schedule_events"},
    {:get, "/api/channels"},
    {:get, "/api/channels/:key/messages"},
    {:post, "/api/channels/:key/read"},
    {:get, "/api/messages/unread_count"},
    # D37: a Taproom tablet reads the Buy-a-Beer Board.
    {:get, "/api/beer_board"},
    # D40: a tablet reads its home department's board (`:dept` = bar here).
    {:get, "/api/boards/:dept/tasks"},
    {:get, "/api/boards/:dept/tasks/:id/series"},
    {:get, "/api/boards/:dept/daily_items"},
    # D53 Part 2: a tablet reads its home department's Idea Board (`:board` =
    # bar here) and the Company board, view only.
    {:get, "/api/idea_boards"},
    {:get, "/api/idea_boards/:board/lists"},
    {:get, "/api/idea_boards/:board/labels"},
    {:get, "/api/idea_boards/:board/cards/:id"}
  ]

  # D72 §6.4 (L8): the account's own turn alarm. Device-allowed by the router;
  # `Authz.Device` allows the brewhouse device its own (no staff code) and
  # refuses the Taproom tablet (403, as its theme). d72_turn_alarm_test.
  @device_own_setting [
    {:patch, "/api/me"}
  ]

  # D37: device-allowed writes that need a person's staff code. Without one
  # they answer 422 `staff_code_required` (with one: beer_board_controller_test).
  @device_with_code [
    {:post, "/api/beer_board"},
    {:post, "/api/beer_board/:id/redeem"},
    {:patch, "/api/beer_board/:id"},
    {:delete, "/api/beer_board/:id"},
    # D40: writes on the tablet's home board (task_board_device_test with a code).
    {:post, "/api/boards/:dept/tasks"},
    {:post, "/api/boards/:dept/tasks/move_overdue_to_today"},
    {:patch, "/api/boards/:dept/tasks/:id"},
    {:delete, "/api/boards/:dept/tasks/:id"},
    {:post, "/api/boards/:dept/tasks/:id/move"},
    {:post, "/api/boards/:dept/tasks/:id/complete"},
    {:post, "/api/boards/:dept/tasks/:id/uncomplete"},
    {:post, "/api/boards/:dept/tasks/:id/stop_repeating"},
    {:put, "/api/boards/:dept/daily_checks/:on_date/:daily_item_id"},
    {:delete, "/api/boards/:dept/daily_checks/:on_date/:daily_item_id"}
  ]

  @denied [
    {:post, "/api/session/password"},
    {:delete, "/api/sessions/others"},
    {:put, "/api/me/color_mode"},
    {:put, "/api/me/show_planned_batches"},
    {:patch, "/api/departments/:id"},
    {:post, "/api/roster/order"},
    {:get, "/api/users"},
    {:post, "/api/users"},
    {:patch, "/api/users/:id"},
    {:put, "/api/users/:id"},
    {:put, "/api/users/:user_id/memberships"},
    {:post, "/api/users/:id/reset_password"},
    # D58 lead decisions 1: what a deactivate would leave open.
    {:get, "/api/users/:id/future_shifts"},
    {:get, "/api/beer_board/history"},
    {:get, "/api/beer_board/history/export.csv"},
    {:get, "/api/beer_board/export.csv"},
    {:post, "/api/beer_board/import/preview"},
    {:post, "/api/beer_board/import"},
    {:get, "/api/users/:id/staff_code"},
    {:put, "/api/users/:id/staff_code"},
    {:delete, "/api/users/:id/staff_code"},
    {:get, "/api/staff_codes/suggest"},
    {:get, "/api/devices"},
    {:post, "/api/devices"},
    {:patch, "/api/devices/:id"},
    {:delete, "/api/devices/:id"},
    {:post, "/api/devices/:id/pairing_code"},
    {:delete, "/api/device_tokens/:id"},
    {:get, "/api/owner/activity"},
    {:post, "/api/owner/activity/seen"},
    {:post, "/api/positions"},
    {:patch, "/api/positions/:id"},
    {:put, "/api/positions/:id"},
    {:delete, "/api/positions/:id"},
    {:post, "/api/shifts"},
    {:post, "/api/shifts/publish"},
    {:patch, "/api/shifts/:id"},
    {:delete, "/api/shifts/:id"},
    {:post, "/api/shifts/:id/publish"},
    {:post, "/api/shifts/:id/unpublish"},
    {:post, "/api/shifts/:id/claim"},
    {:post, "/api/schedule_events"},
    {:post, "/api/schedule_events/publish"},
    {:get, "/api/schedule_events/:id"},
    {:patch, "/api/schedule_events/:id"},
    {:delete, "/api/schedule_events/:id"},
    {:post, "/api/schedule_events/:id/publish"},
    {:post, "/api/schedule_events/:id/unpublish"},
    {:post, "/api/schedule_event_series/:id/extend"},
    {:get, "/api/shift_templates"},
    {:post, "/api/shift_templates"},
    {:patch, "/api/shift_templates/:id"},
    {:put, "/api/shift_templates/:id"},
    {:delete, "/api/shift_templates/:id"},
    {:get, "/api/schedule_templates"},
    {:post, "/api/schedule_templates"},
    {:delete, "/api/schedule_templates/:id"},
    {:get, "/api/time_off"},
    {:post, "/api/time_off"},
    {:post, "/api/time_off/:id/review"},
    {:post, "/api/time_off/:id/cancel"},
    {:get, "/api/availability"},
    {:post, "/api/availability"},
    {:delete, "/api/availability/:id"},
    {:get, "/api/calendar_feeds"},
    {:post, "/api/calendar_feeds/rotate"},
    {:get, "/api/notifications"},
    {:get, "/api/notifications/unread_count"},
    {:post, "/api/notifications/read_all"},
    {:post, "/api/notifications/:id/read"},
    {:get, "/api/notification_preferences"},
    {:put, "/api/notification_preferences"},
    {:get, "/api/push/public_key"},
    {:post, "/api/push/subscriptions"},
    {:delete, "/api/push/subscriptions"},
    {:post, "/api/channels/:key/messages"},
    {:post, "/api/ingredient_categories"},
    {:patch, "/api/ingredient_categories/:id"},
    {:put, "/api/ingredient_categories/:id"},
    {:delete, "/api/ingredient_categories/:id"},
    {:get, "/api/category_field_definitions"},
    {:get, "/api/category_field_definitions/:id"},
    {:post, "/api/category_field_definitions"},
    {:patch, "/api/category_field_definitions/:id"},
    {:put, "/api/category_field_definitions/:id"},
    {:delete, "/api/category_field_definitions/:id"},
    {:post, "/api/ingredients"},
    {:patch, "/api/ingredients/:id"},
    {:put, "/api/ingredients/:id"},
    {:delete, "/api/ingredients/:id"},
    # D65: a Water Salts ingredient's ions.
    {:put, "/api/ingredients/:id/ions"},
    {:post, "/api/ingredient_lots"},
    {:patch, "/api/ingredient_lots/:id"},
    {:put, "/api/ingredient_lots/:id"},
    {:delete, "/api/ingredient_lots/:id"},
    # D67 §8.2, §11: Move, the Locations list and Ready to use are changed on
    # a personal account (the device views them).
    {:post, "/api/ingredient_lots/:id/move"},
    {:post, "/api/stock_locations"},
    {:put, "/api/stock_locations/order"},
    {:patch, "/api/stock_locations/:id"},
    {:put, "/api/location_readiness"},
    # D63 §4.2: a hop's use order: no device.
    {:put, "/api/hop_use_lists/order"},
    # D63 §6.2: the brewery's settings are changed on a personal account.
    {:put, "/api/brewery_settings"},
    # D60 grain catalog and inventory: no device (spec decision 12).
    {:post, "/api/parties"},
    {:patch, "/api/parties/:id"},
    {:put, "/api/parties/:id"},
    {:delete, "/api/parties/:id"},
    {:post, "/api/ingredient_products"},
    {:patch, "/api/ingredient_products/:id"},
    {:put, "/api/ingredient_products/:id"},
    {:delete, "/api/ingredient_products/:id"},
    {:post, "/api/ingredient_products/:id/count"},
    # D67 Stop 5: a product's substitutes and Add to an order, people only.
    {:put, "/api/ingredient_products/:id/substitutes"},
    {:get, "/api/ingredient_reorder/target"},
    {:post, "/api/supplier_offers"},
    {:patch, "/api/supplier_offers/:id"},
    {:put, "/api/supplier_offers/:id"},
    {:delete, "/api/supplier_offers/:id"},
    {:post, "/api/supplier_offers/:id/prices"},
    {:post, "/api/inventory_movements"},
    # D64: yeast (spec §8: every yeast route refuses a device).
    {:post, "/api/yeast/strain_types"},
    {:patch, "/api/yeast/strain_types/:id"},
    {:put, "/api/yeast/strain_types/:id"},
    {:delete, "/api/yeast/strain_types/:id"},
    {:post, "/api/ingredient_products/:id/pitch"},
    # D64 Stop 2: brinks and counts (spec §8: every yeast route refuses a device).
    {:post, "/api/yeast/brinks"},
    {:patch, "/api/yeast/brinks/:id"},
    {:put, "/api/yeast/brinks/:id"},
    {:delete, "/api/yeast/brinks/:id"},
    {:post, "/api/yeast/brinks/:id/pitch"},
    {:post, "/api/yeast/brinks/:id/dump"},
    {:post, "/api/yeast/brinks/:id/adjust"},
    {:post, "/api/yeast/brinks/:id/clean"},
    {:post, "/api/yeast/counts"},
    {:patch, "/api/yeast/counts/:id"},
    {:put, "/api/yeast/counts/:id"},
    {:delete, "/api/yeast/counts/:id"},
    # D64 Stop 3: the batch page's Yeast section and History's Remove.
    {:get, "/api/yeast/batches/:id"},
    {:delete, "/api/yeast/entries/:id"},
    {:delete, "/api/yeast/pitches/:id"},
    # D61 purchasing, contracts, reorder and totals: no device (decision 26).
    {:post, "/api/contracts"},
    {:patch, "/api/contracts/:id"},
    {:put, "/api/contracts/:id"},
    {:delete, "/api/contracts/:id"},
    {:post, "/api/purchase_orders"},
    {:patch, "/api/purchase_orders/:id"},
    {:put, "/api/purchase_orders/:id"},
    {:post, "/api/purchase_orders/:id/cancel"},
    {:post, "/api/purchase_orders/:id/receive"},
    {:get, "/api/brands/:id"},
    # D66 Stop 1: a batch's own recipe, its turns' recipe picks and Make a
    # draft are people's this stop (Stop 2: the turn screen's Change).
    {:post, "/api/batches/:id/recipe/lines"},
    {:put, "/api/batches/:id/recipe/lines/order"},
    {:patch, "/api/batches/:id/recipe/lines/:line_id"},
    {:delete, "/api/batches/:id/recipe/lines/:line_id"},
    {:post, "/api/batches/:id/recipe/lines/:line_id/split"},
    {:put, "/api/batches/:id/recipe/salts"},
    {:post, "/api/batches/:id/recipe/draft"},
    # D66 Stop 5: the batch copy's mash steps.
    {:post, "/api/batches/:id/recipe/steps"},
    {:put, "/api/batches/:id/recipe/steps/order"},
    {:patch, "/api/batches/:id/recipe/steps/:step_id"},
    {:delete, "/api/batches/:id/recipe/steps/:step_id"},
    # D66 Stop 3 (decision 20): the bittering default's draft, people only.
    {:post, "/api/batches/:id/turns/:number/bittering_draft"},
    {:put, "/api/batches/:id/turns/:number/recipe"},
    # D68 Stop 2: recipe writes are people's.
    {:post, "/api/recipes"},
    {:patch, "/api/recipes/:id"},
    {:patch, "/api/recipe_versions/:id"},
    {:delete, "/api/recipe_versions/:id"},
    {:post, "/api/recipe_versions/:id/drafts"},
    {:post, "/api/recipe_versions/:id/publish"},
    {:post, "/api/recipe_versions/:id/lines"},
    {:put, "/api/recipe_versions/:id/lines/order"},
    {:patch, "/api/recipe_versions/:id/lines/:line_id"},
    {:delete, "/api/recipe_versions/:id/lines/:line_id"},
    {:post, "/api/recipe_versions/:id/steps"},
    {:put, "/api/recipe_versions/:id/steps/order"},
    {:patch, "/api/recipe_versions/:id/steps/:step_id"},
    {:delete, "/api/recipe_versions/:id/steps/:step_id"},
    {:put, "/api/recipe_versions/:id/salts"},
    # D66 Stop 5 (6712.2): Scale in one write.
    {:post, "/api/recipe_versions/:id/scale"},
    # D67 Stop 1: rename any version, delete a published one (§11: people only).
    {:put, "/api/recipe_versions/:id/name"},
    {:delete, "/api/recipe_versions/:id/published"},
    {:patch, "/api/brand_categories/:id"},
    {:post, "/api/brands"},
    {:patch, "/api/brands/:id"},
    {:put, "/api/brands/:id"},
    {:delete, "/api/brands/:id"},
    {:get, "/api/batches/:id"},
    {:post, "/api/batches"},
    {:patch, "/api/batches/:id"},
    {:put, "/api/batches/:id"},
    {:delete, "/api/batches/:id"},
    {:get, "/api/formulas/catalog"},
    {:post, "/api/formulas/execute"},
    # D41 §3.6: the All departments view, owners only. D40: a board's History
    # and its Daily items changes stay people-only.
    {:get, "/api/boards/all/tasks"},
    {:get, "/api/boards/:dept/tasks/history"},
    {:post, "/api/boards/:dept/daily_items"},
    {:put, "/api/boards/:dept/daily_items/order"},
    {:patch, "/api/boards/:dept/daily_items/:id"},
    {:post, "/api/boards/:dept/daily_items/:id/restore"},
    {:delete, "/api/boards/:dept/daily_items/:id"},
    # D53 Part 2: an Idea Board's History, Archived, the picker and every
    # write are people only.
    {:get, "/api/idea_boards/:board/history"},
    {:get, "/api/idea_boards/:board/archived"},
    {:get, "/api/idea_boards/:board/people"},
    {:post, "/api/idea_boards/:board/lists"},
    {:patch, "/api/idea_boards/:board/lists/:id"},
    {:delete, "/api/idea_boards/:board/lists/:id"},
    {:post, "/api/idea_boards/:board/lists/:id/move"},
    {:post, "/api/idea_boards/:board/lists/:id/lock"},
    {:post, "/api/idea_boards/:board/lists/:id/unlock"},
    {:post, "/api/idea_boards/:board/lists/:id/archive"},
    {:post, "/api/idea_boards/:board/lists/:id/restore"},
    {:post, "/api/idea_boards/:board/cards"},
    {:patch, "/api/idea_boards/:board/cards/:id"},
    {:delete, "/api/idea_boards/:board/cards/:id"},
    {:post, "/api/idea_boards/:board/cards/:id/move"},
    {:post, "/api/idea_boards/:board/cards/:id/lock"},
    {:post, "/api/idea_boards/:board/cards/:id/unlock"},
    {:post, "/api/idea_boards/:board/cards/:id/archive"},
    {:post, "/api/idea_boards/:board/cards/:id/restore"},
    {:post, "/api/idea_boards/:board/cards/:id/checklist"},
    {:put, "/api/idea_boards/:board/cards/:id/checklist/order"},
    {:patch, "/api/idea_boards/:board/cards/:id/checklist/:item_id"},
    {:delete, "/api/idea_boards/:board/cards/:id/checklist/:item_id"},
    {:post, "/api/idea_boards/:board/cards/:id/notes"},
    {:patch, "/api/idea_boards/:board/cards/:id/notes/:note_id"},
    {:delete, "/api/idea_boards/:board/cards/:id/notes/:note_id"},
    {:get, "/api/idea_boards/:board/cards/:id/send_to_tasks"},
    {:post, "/api/idea_boards/:board/cards/:id/send_to_tasks"},
    {:put, "/api/idea_boards/:board/cards/:id/watch"},
    {:delete, "/api/idea_boards/:board/cards/:id/watch"},
    {:post, "/api/idea_boards/:board/labels"},
    {:patch, "/api/idea_boards/:board/labels/:id"},
    {:delete, "/api/idea_boards/:board/labels/:id"},
    # D46 production setup changes: people only (D50: the brewhouse device
    # reads the setup, never changes it; P106).
    {:post, "/api/production/tanks"},
    {:post, "/api/production/tanks/reorder"},
    {:patch, "/api/production/tanks/:id"},
    {:delete, "/api/production/tanks/:id"},
    {:post, "/api/production/tanks/:id/restore"},
    {:post, "/api/production/phases"},
    {:post, "/api/production/phases/reorder"},
    {:patch, "/api/production/phases/:id"},
    {:delete, "/api/production/phases/:id"},
    {:post, "/api/production/phases/:id/restore"},
    {:post, "/api/production/step_types"},
    {:post, "/api/production/step_types/reorder"},
    {:patch, "/api/production/step_types/:id"},
    {:delete, "/api/production/step_types/:id"},
    {:post, "/api/production/step_types/:id/restore"},
    {:post, "/api/production/templates"},
    {:post, "/api/production/templates/reorder"},
    {:patch, "/api/production/templates/:id"},
    {:delete, "/api/production/templates/:id"},
    {:post, "/api/production/templates/:id/restore"},
    {:post, "/api/production/templates/:id/duplicate"},
    {:post, "/api/production/templates/:id/steps"},
    {:patch, "/api/production/templates/:id/steps/:step_id"},
    {:delete, "/api/production/templates/:id/steps/:step_id"},
    {:post, "/api/production/templates/:id/links"},
    {:patch, "/api/production/templates/:id/links/:link_id"},
    {:delete, "/api/production/templates/:id/links/:link_id"},
    {:post, "/api/production/templates/:id/ramp"}
  ]

  # D50: the production schedule and its setup, read by the brewhouse device
  # (home: Brewery). Any other device gets the `:brewery` module plug's 403.
  @brewery_device_ok [
    # D50: the Plan batch and batch dialogs' brand list.
    {:get, "/api/brands"},
    # D63 §6.2: the brewery's settings, view only (the PUT is in `@denied`).
    {:get, "/api/brewery_settings"},
    {:get, "/api/production/tanks"},
    {:get, "/api/production/phases"},
    {:get, "/api/production/step_types"},
    {:get, "/api/production/templates"},
    {:get, "/api/production/templates/:id"},
    {:get, "/api/production/schedule"},
    # D67: a batch's History lines.
    {:get, "/api/production/batches/:id/history"},
    # D67 Stop 4: a batch's Need tab (read-only on the device).
    {:get, "/api/production/batches/:id/need"},
    # D72 Stop 4 (§7.1): the planned pitch source and the picker's options.
    {:get, "/api/production/batches/:id/pitch_sources"},
    # D66 Stop 1: a batch's own recipe and its turns' recipes, view only.
    {:get, "/api/production/batches/:id/recipe"},
    # D67 Stop 5: Move the batch's date (§6.2 item 4).
    {:get, "/api/production/batches/:id/cover_day"},
    # D66 Stop 2: a batch's turn screen.
    {:get, "/api/production/batches/:id/turns/:number"},
    # D66 Stop 5 (§9, §11): the batch page in one read.
    {:get, "/api/production/batches/:id/page"},
    # D69 Stop 1: a batch's fermentation lines.
    {:get, "/api/production/batches/:id/fermentation/lines"},
    # D69 Stop 2: the Fermentation screen in one read.
    {:get, "/api/production/batches/:id/fermentation"},
    # D69 Stop 3: the readings and FG for the dialogs off the screen.
    {:get, "/api/production/batches/:id/fermentation/readings"},
    # D69 Stop 4: the Pitch form's sources for Add to pitch.
    {:get, "/api/production/batches/:id/fermentation/pitch_form"},
    # D66 §5.1 (at the gate, Matt): Brewery → Batches, the Brew buttons' turn
    # and the Dashboard's Brew card, view only.
    {:get, "/api/batches"},
    {:get, "/api/production/batches/:id/next_turn"},
    {:get, "/api/production/brew_queue"}
  ]

  # D68 Stop 0b (Matt): the Ingredient Library, view only, for the brewhouse
  # device: every GET a Brewery member's ingredient and purchasing pages
  # make. Their writes stay in `@denied` (the router gate's 403, for the
  # brewhouse device too); any other device gets the `:brewery` plug's 403.
  @brewery_device_ingredient_reads [
    {:get, "/api/ingredient_categories"},
    {:get, "/api/ingredient_categories/:id"},
    {:get, "/api/ingredients"},
    {:get, "/api/ingredients/:id"},
    {:get, "/api/ingredients/:id/ions"},
    {:get, "/api/ingredient_lots"},
    {:get, "/api/ingredient_lots/:id"},
    {:get, "/api/hop_use_lists"},
    {:get, "/api/parties"},
    {:get, "/api/parties/:id"},
    {:get, "/api/ingredient_products"},
    {:get, "/api/ingredient_products/:id"},
    {:get, "/api/feature_types"},
    {:get, "/api/supplier_offers"},
    {:get, "/api/supplier_offers/:id"},
    {:get, "/api/supplier_offers/:id/prices"},
    {:get, "/api/inventory_movements"},
    {:get, "/api/yeast/strain_types"},
    {:get, "/api/yeast/batches"},
    {:get, "/api/yeast/brinks"},
    {:get, "/api/yeast/brinks/:id/history"},
    {:get, "/api/contracts/shortfall"},
    {:get, "/api/contracts"},
    {:get, "/api/contracts/:id"},
    {:get, "/api/purchase_orders"},
    {:get, "/api/purchase_orders/:id"},
    {:get, "/api/ingredient_totals/inventory"},
    {:get, "/api/ingredient_totals/orders"},
    {:get, "/api/ingredient_reorder"},
    # D67 §8, §11: the Locations list and Ready to use, view only.
    {:get, "/api/stock_locations"},
    {:get, "/api/location_readiness"}
  ]

  # D68 §9 (Stop 2): recipes, versions, the Brew Log and the brand
  # categories, view only for the brewhouse device; any other device gets
  # the `:brewery` plug's 403. Their writes are in `@denied`.
  @brewery_device_recipe_reads [
    {:get, "/api/recipes"},
    {:get, "/api/recipes/:id"},
    {:get, "/api/recipe_versions/:id"},
    # D66 Stop 5 (6712.1): the Brew Log in one read (`?version_id=`).
    {:get, "/api/brew_log"},
    {:get, "/api/brand_categories"}
  ]

  # D50: every schedule write, from the brewhouse device with a person's staff
  # code (production_device_test with one). Without one: 422
  # `staff_code_required`; any other device: 403.
  @brewery_device_with_code [
    {:post, "/api/production/tanks/:id/outages"},
    {:patch, "/api/production/outages/:id"},
    {:delete, "/api/production/outages/:id"},
    {:post, "/api/production/outages/:id/end_today"},
    {:post, "/api/production/batches"},
    {:patch, "/api/production/batches/:id"},
    {:delete, "/api/production/batches/:id"},
    {:post, "/api/production/batches/:id/shift"},
    {:post, "/api/production/batches/:id/schedule"},
    {:post, "/api/production/batches/:id/pencil"},
    {:patch, "/api/production/batches/:id/vessels/:index"},
    {:post, "/api/production/batches/:id/steps"},
    {:post, "/api/production/batches/:id/ramp"},
    {:post, "/api/production/batches/:id/transfers"},
    {:delete, "/api/production/batches/:id/transfers/:step_id"},
    {:post, "/api/production/batches/:id/split"},
    {:delete, "/api/production/batches/:id/split"},
    {:post, "/api/production/tanks/:id/condition"},
    {:delete, "/api/production/condition_marks/:id"},
    {:post, "/api/production/steps/move"},
    {:post, "/api/production/steps/assign"},
    {:post, "/api/production/steps/:id/complete"},
    {:post, "/api/production/steps/:id/uncomplete"},
    {:patch, "/api/production/steps/:id/result"},
    {:patch, "/api/production/steps/:id"},
    {:delete, "/api/production/steps/:id"},
    {:post, "/api/production/steps/:id/ramp"},
    {:post, "/api/production/steps/:id/links"},
    {:patch, "/api/production/step_links/:id"},
    {:delete, "/api/production/step_links/:id"},
    {:post, "/api/production/cips"},
    {:patch, "/api/production/cips/:id"},
    {:delete, "/api/production/cips/:id"},
    {:post, "/api/production/cips/:id/complete"},
    {:post, "/api/production/cips/:id/uncomplete"},
    {:post, "/api/production/flags/signoff"},
    {:delete, "/api/production/flags/signoff/:key"},
    {:post, "/api/production/undo/:token"},
    # D67 §4.3, L13: Publish → Move batches.
    {:post, "/api/recipe_versions/:id/move_batches"},
    # D67 Stop 5, L13: Use a substitute (and Remove).
    {:post, "/api/production/batches/:id/substitutions"},
    {:delete, "/api/production/batches/:id/substitutions/:line_id"},
    # D66 Stop 2: a turn's writes (start, check off, finish, hand over, the
    # turn screen's Change, a correction and an un-check).
    {:post, "/api/production/batches/:id/turns/:number/start"},
    {:post, "/api/production/batches/:id/turns/:number/checks"},
    {:post, "/api/production/batches/:id/turns/:number/finish"},
    {:post, "/api/production/batches/:id/turns/:number/hand_over"},
    # LEAD 4: Undo start (the code's person holds the turn or manages the Brewery).
    {:post, "/api/production/batches/:id/turns/:number/undo_start"},
    {:patch, "/api/production/batches/:id/turns/:number/lines/:line_id"},
    {:patch, "/api/production/turn_checks/:id"},
    {:delete, "/api/production/turn_checks/:id"},
    # D66 Stop 5 (§11): Add note on the batch page's log.
    {:post, "/api/production/batches/:id/log_entries"},
    # D66 Stop 3: readings and lines added on brew day.
    {:post, "/api/production/batches/:id/turns/:number/readings"},
    {:delete, "/api/production/batches/:id/turns/:number/readings/:key"},
    {:post, "/api/production/batches/:id/turns/:number/lines"},
    {:delete, "/api/production/batches/:id/turns/:number/lines/:line_id"},
    # D72 Stop 4: a brew-day salt taken back.
    {:delete, "/api/production/batches/:id/turns/:number/salts/:salt_id"},
    # D66 Stop 4: the pitch, its correction, removal and Link a source, the
    # turn's notes, and Add yeast to a brink by hand.
    {:post, "/api/production/batches/:id/turns/:number/pitches"},
    {:patch, "/api/production/turn_pitches/:id"},
    {:delete, "/api/production/turn_pitches/:id"},
    {:post, "/api/production/turn_pitches/:id/link"},
    {:post, "/api/production/batches/:id/turns/:number/notes"},
    {:post, "/api/production/yeast/add"},
    # D72 Stop 4 (§7.1, §11): the planned pitch source from the turn screen.
    {:put, "/api/production/batches/:id/turns/:number/planned_pitch_source"},
    # D69 Stop 1 (§11): checking fermentation lines off, correcting, un-checking.
    {:post, "/api/production/batches/:id/fermentation/checks"},
    {:patch, "/api/production/fermentation_checks/:id"},
    {:delete, "/api/production/fermentation_checks/:id"},
    # D69 Stop 2: ⋮ → Remove from this batch.
    {:delete, "/api/production/batches/:id/fermentation/lines/:key"},
    # D73 Stop 5: its Undo.
    {:post, "/api/production/batches/:id/fermentation/lines/:key/put_back"},
    # D69 Stop 3: readings, Set FG and + Add addition.
    {:post, "/api/production/batches/:id/fermentation/readings"},
    {:patch, "/api/production/fermentation_readings/:id"},
    {:delete, "/api/production/fermentation_readings/:id"},
    {:post, "/api/production/batches/:id/fermentation/fg"},
    {:post, "/api/production/batches/:id/fermentation/added_lines"},
    # D73: the actual and listed ABV.
    {:put, "/api/production/batches/:id/fermentation/recorded_abv"},
    {:put, "/api/production/batches/:id/fermentation/listed_abv"},
    # D69 Stop 4: Add to pitch (add, change, remove, link a source) and + Plug dump.
    {:post, "/api/production/batches/:id/fermentation/pitches"},
    {:patch, "/api/production/fermentation_pitches/:id"},
    {:delete, "/api/production/fermentation_pitches/:id"},
    {:post, "/api/production/fermentation_pitches/:id/link"},
    {:post, "/api/production/batches/:id/fermentation/plug_dumps"}
  ]

  defp app_routes do
    RockcutApiWeb.Router.__routes__()
    |> Enum.reject(&String.starts_with?(&1.path, "/dev"))
    |> Enum.map(&{&1.verb, &1.path})
  end

  test "every route is classified exactly once" do
    routes = app_routes()
    assert length(routes) == length(Enum.uniq(routes)), "a path+verb is declared twice"

    classified =
      @public ++
        @device_ok ++
        @device_own_setting ++
        @device_with_code ++
        @brewery_device_ok ++
        @brewery_device_ingredient_reads ++
        @brewery_device_recipe_reads ++ @brewery_device_with_code ++ @denied

    assert length(classified) == length(Enum.uniq(classified))

    unclassified = routes -- classified
    stale = classified -- routes

    assert unclassified == [],
           "Classify these routes for shared devices (D33) in device_route_matrix_test.exs: " <>
             inspect(unclassified)

    assert stale == [], "Routes listed here but no longer in the router: #{inspect(stale)}"
  end

  describe "as taproomDevice" do
    setup do
      {device, token} = taproom_device()
      shift = shift_fixture(%{status: "published"})
      %{device: device, token: token, shift: shift, task: repeating_task()}
    end

    test "every denied route is refused by the router gate (403)", %{token: token} do
      failures =
        for {verb, path} <- @denied,
            conn = call_device(token, verb, fill(path)),
            conn.status != 403 or
              Jason.decode!(conn.resp_body)["error"] != "Not available on a shared device" do
          {verb, path, conn.status}
        end

      assert failures == []
    end

    test "board writes without a staff code answer 422 staff_code_required (D37)", %{
      token: token
    } do
      failures =
        for {verb, path} <- @device_with_code,
            conn = call_device(token, verb, fill(path)),
            conn.status != 422 or
              Jason.decode!(conn.resp_body)["error"] != "staff_code_required" do
          {verb, path, conn.status}
        end

      assert failures == []
    end

    test "every production route is the module plug's 403 (D50, P107)", %{token: token} do
      failures =
        for {verb, path} <-
              @brewery_device_ok ++
                @brewery_device_ingredient_reads ++
                @brewery_device_recipe_reads ++ @brewery_device_with_code,
            conn = call_device(token, verb, fill(path), %{staff_code: "1111"}),
            conn.status != 403 or Jason.decode!(conn.resp_body)["error"] != "Forbidden" do
          {verb, path, conn.status}
        end

      assert failures == []
    end

    test "its own turn alarm is Authz's 403, not the router gate's (D72)", %{token: token} do
      for {verb, path} <- @device_own_setting do
        conn = call_device(token, verb, path, %{turn_alarm: "off"})
        assert conn.status == 403
        assert Jason.decode!(conn.resp_body)["error"] == "Forbidden"
      end
    end

    test "every allowlisted route answers 2xx", %{device: device, shift: shift, task: task} do
      failures =
        for {verb, path} <- @device_ok,
            # A fresh token per call: DELETE /api/session revokes the one it uses.
            token = RockcutApi.AccountsFixtures.device_token_fixture(device, "matrix"),
            conn = call_device(token, verb, fill(path, shift, task), query(path)),
            conn.status not in 200..299 do
          {verb, path, conn.status}
        end

      assert failures == []
    end
  end

  # D50: the brewhouse device (home: Brewery) on the production routes.
  describe "as breweryDevice (D50)" do
    setup do
      p = personas(~w(breweryMgr brewer1))
      {:ok, _} = RockcutApi.StaffCodes.set(p["brewer1"], "1111", p["breweryMgr"])
      device = RockcutApi.AccountsFixtures.device_fixture(%{home: "brewery", name: "Brewhouse"})
      token = RockcutApi.AccountsFixtures.device_token_fixture(device, "Brewhouse Tab")
      template = RockcutApi.ProductionFixtures.ale_template!()

      batch =
        RockcutApi.ProductionFixtures.plan!(
          RockcutApi.ProductionFixtures.brand!("Matrix"),
          template,
          RockcutApi.Tasks.today()
        )

      RockcutApi.Production.TaskLink.sync!()
      fdh = RockcutApi.ProductionFixtures.named(batch, "FDH")
      task = RockcutApi.Repo.get_by!(RockcutApi.Tasks.Task, production_step_id: fdh.id)
      %{device: device, token: token, template: template, task: task, mgr: p["breweryMgr"]}
    end

    test "every production read answers 2xx, without an email anywhere (P104)", %{
      token: token,
      template: template
    } do
      results =
        for {verb, path} <- @brewery_device_ok do
          path = path |> String.replace(":id", "#{template.id}") |> String.replace(":number", "1")
          conn = call_device(token, verb, path)
          {verb, path, conn.status, conn.resp_body}
        end

      assert for({v, p, status, _} <- results, status not in 200..299, do: {v, p, status}) == []

      assert for(
               {_, p, _, body} <- results,
               key_paths(Jason.decode!(body), "email") != [],
               do: p
             ) == []
    end

    # D68 Stop 0b: real rows, so each read is a 2xx and not a 404.
    test "every Ingredient Library read answers 2xx (D68 Stop 0b)", %{token: token, mgr: mgr} do
      ids = ingredient_rows(mgr)

      failures =
        for {verb, path} <- @brewery_device_ingredient_reads,
            conn =
              call_device(token, verb, fill_ingredient(path, ids), ingredient_query(path, ids)),
            conn.status not in 200..299 do
          {verb, path, conn.status}
        end

      assert failures == []
    end

    # D68 Stop 2: real rows (a draft of a recipe), so each read is a 2xx.
    test "every recipe read answers 2xx (D68 Stop 2)", %{token: token, mgr: mgr} do
      version = RockcutApi.RecipeFixtures.version!()
      RockcutApi.Recipes.sync_kept_steps!(version)
      _ = mgr

      failures =
        for {verb, path} <- @brewery_device_recipe_reads,
            path = fill_recipe(path, version),
            conn = call_device(token, verb, path),
            conn.status not in 200..299 do
          {verb, path, conn.status}
        end

      assert failures == []
    end

    test "every denied route, the ingredient writes among them, is the router gate's 403 (D68 Stop 0b)",
         %{token: token} do
      failures =
        for {verb, path} <- @denied,
            params <- [%{}, %{staff_code: "1111"}],
            conn = call_device(token, verb, fill(path), params),
            conn.status != 403 or
              Jason.decode!(conn.resp_body)["error"] != "Not available on a shared device" do
          {verb, path, conn.status}
        end

      assert failures == []
    end

    test "its own turn alarm, with no staff code (D72 L8)", %{token: token} do
      for {verb, path} <- @device_own_setting,
          do: assert(call_device(token, verb, path, %{turn_alarm: "alarm"}).status == 200)
    end

    test "every schedule write without a code is 422 staff_code_required", %{token: token} do
      failures =
        for {verb, path} <- @brewery_device_with_code,
            conn = call_device(token, verb, fill(path)),
            conn.status != 422 or
              Jason.decode!(conn.resp_body)["error"] != "staff_code_required" do
          {verb, path, conn.status}
        end

      assert failures == []
    end

    test "every setup change is the router gate's 403, with a code or without (P106)", %{
      token: token
    } do
      setup_routes = Enum.filter(@denied, fn {_, path} -> path =~ "/api/production/" end)
      assert length(setup_routes) == 28

      failures =
        for {verb, path} <- setup_routes,
            params <- [%{}, %{staff_code: "1111"}],
            conn = call_device(token, verb, fill(path), params),
            conn.status != 403 or
              Jason.decode!(conn.resp_body)["error"] != "Not available on a shared device" do
          {verb, path, conn.status}
        end

      assert failures == []
    end

    test "a linked task's writes need a code (D49's refusal ends); its series is linked_task",
         %{token: token, task: task} do
      routes = Enum.filter(@device_with_code, fn {_, path} -> path =~ "/tasks/:id" end)
      # update, delete, move, complete, uncomplete, stop_repeating
      assert length(routes) == 6

      failures =
        for {verb, path} <- routes,
            conn = call_device(token, verb, fill_linked(path, task)),
            conn.status != 422 or
              Jason.decode!(conn.resp_body)["error"] != "staff_code_required" do
          {verb, path, conn.status}
        end

      assert failures == []

      today = Date.to_iso8601(RockcutApi.Tasks.today())

      assert call_device(token, :get, "/api/boards/brewery/tasks", %{from: today, to: today}).status ==
               200

      conn = call_device(token, :get, "/api/boards/brewery/tasks/#{task.id}/series")
      assert conn.status == 422
      assert Jason.decode!(conn.resp_body)["error"] == "linked_task"
    end
  end

  test "the ingredient reads still work for people; someone outside the Brewery gets 403 (D68 Stop 0b)" do
    p = personas(~w(brewer1 bartender1 breweryMgr))
    ids = ingredient_rows(p["breweryMgr"])

    for {verb, path} <- @brewery_device_ingredient_reads,
        filled = fill_ingredient(path, ids),
        query = ingredient_query(path, ids) do
      assert call(p["brewer1"], verb, filled, query).status in 200..299, "#{verb} #{path}"
      assert call(p["bartender1"], verb, filled, query).status == 403, "#{verb} #{path}"
    end
  end

  test "the recipe reads still work for people; someone outside the Brewery gets 403 (D68 Stop 2)" do
    p = personas(~w(brewer1 bartender1))
    version = RockcutApi.RecipeFixtures.version!()

    for {verb, path} <- @brewery_device_recipe_reads, filled = fill_recipe(path, version) do
      assert call(p["brewer1"], verb, filled).status in 200..299, "#{verb} #{path}"
      assert call(p["bartender1"], verb, filled).status == 403, "#{verb} #{path}"
    end
  end

  defp fill_recipe("/api/brew_log", version), do: "/api/brew_log?version_id=#{version.id}"

  defp fill_recipe(path, version) do
    id = if path =~ "/recipes/", do: version.recipe_id, else: version.id
    String.replace(path, ":id", to_string(id))
  end

  # D68 Stop 0b: one row of each kind the ingredient reads name by id.
  defp ingredient_rows(mgr) do
    import RockcutApi.IngredientFixtures
    c = grain_catalog!()
    today = RockcutApi.Tasks.today()
    lot = stocked_lot!(c.product, ~D[2026-01-05], "110")
    price!(c.offer, "42.00")

    contract =
      call(mgr, :post, "/api/contracts", %{
        "supplier_party_id" => c.bsg.id,
        "year" => today.year + 1,
        "lines" => [%{"product_id" => c.product.id, "quantity" => 5, "price" => "41.00"}]
      })

    order =
      call(mgr, :post, "/api/purchase_orders", %{
        "supplier_party_id" => c.bsg.id,
        "ordered_on" => Date.to_iso8601(today),
        "lines" => [%{"offer_id" => c.offer.id, "packs_ordered" => 2}]
      })

    data = fn conn ->
      assert conn.status == 201, conn.resp_body
      Jason.decode!(conn.resp_body)["data"]["id"]
    end

    %{
      category: c.grains.id,
      ingredient: c.two_row.id,
      hop: c.two_row.id,
      lot: lot.id,
      party: c.bsg.id,
      product: c.product.id,
      offer: c.offer.id,
      brink: brink!("YB9").id,
      contract: data.(contract),
      order: data.(order)
    }
  end

  defp fill_ingredient(path, ids) do
    key =
      Enum.find_value(
        [
          {"/ingredient_categories/", :category},
          {"/ingredients/", :ingredient},
          {"/ingredient_lots/", :lot},
          {"/parties/", :party},
          {"/ingredient_products/", :product},
          {"/supplier_offers/", :offer},
          {"/yeast/brinks/", :brink},
          {"/contracts/", :contract},
          {"/purchase_orders/", :order}
        ],
        fn {prefix, key} -> if String.contains?(path, prefix), do: key end
      )

    if key, do: String.replace(path, ":id", to_string(ids[key])), else: path
  end

  defp ingredient_query("/api/hop_use_lists", ids), do: %{ingredient_id: ids.hop}
  defp ingredient_query("/api/inventory_movements", ids), do: %{product_id: ids.product}
  defp ingredient_query(_path, _ids), do: %{}

  test "the production routes still work for people; someone outside the Brewery gets 403" do
    p = personas(~w(brewer1 bartender1))
    template = RockcutApi.ProductionFixtures.ale_template!()

    batch =
      RockcutApi.ProductionFixtures.plan!(
        RockcutApi.ProductionFixtures.brand!("Matrix brand"),
        template,
        ~D[2026-12-01]
      )

    for {verb, path} <- @brewery_device_ok do
      id = if path =~ "/batches/", do: batch.id, else: template.id
      path = path |> String.replace(":id", "#{id}") |> String.replace(":number", "1")
      assert call(p["brewer1"], verb, path).status in 200..299, "#{verb} #{path}"
      assert call(p["bartender1"], verb, path).status == 403, "#{verb} #{path}"
    end
  end

  defp fill_linked(path, task),
    do:
      path
      |> String.replace(":dept", "brewery")
      |> String.replace(":id", to_string(task.id))

  describe "no staff email or other personal fields (DEV G8, Q6)" do
    setup do
      p = personas(~w(owner barMgr bartender1))
      {device, token} = taproom_device()
      bar = departments()["bar"]

      shift =
        shift_fixture(%{
          status: "published",
          department: bar,
          assignee_id: p["bartender1"].id,
          created_by_id: p["barMgr"].id
        })

      RockcutApi.SchedulingFixtures.event_fixture(%{
        status: "published",
        department: bar,
        created_by_id: p["barMgr"].id
      })

      for key <- ["all", "dept:bar"],
          do: call(p["bartender1"], :post, "/api/channels/#{key}/messages", %{body: "hi #{key}"})

      %{device: device, token: token, shift: shift, p: p, task: repeating_task(p["bartender1"])}
    end

    test "every allowlisted route answers without an email anywhere", %{
      device: device,
      shift: shift,
      task: task
    } do
      bodies =
        for {verb, path} <- @device_ok, {verb, path} != {:delete, "/api/session"} do
          token = RockcutApi.AccountsFixtures.device_token_fixture(device, "privacy")
          conn = call_device(token, verb, fill(path, shift, task), query(path))
          assert conn.status in 200..299, "#{verb} #{path}"
          {path, if(conn.resp_body == "", do: nil, else: Jason.decode!(conn.resp_body))}
        end

      leaks =
        for {path, body} <- bodies,
            key_paths(body, "email") != [],
            do: {path, key_paths(body, "email")}

      assert leaks == []

      # The data is there, just without emails: names still show.
      shifts = Map.new(bodies)["/api/shifts"]["data"]
      assert Enum.any?(shifts, &(&1["assignee"]["name"] == "Sam Pour"))
      [msg | _] = Map.new(bodies)["/api/channels/:key/messages"]["data"]
      assert msg["user"]["name"] == "Sam Pour"
    end

    test "people still get emails where they had them", %{shift: shift, p: p} do
      body = call(p["barMgr"], :get, "/api/shifts/#{shift.id}").resp_body |> Jason.decode!()
      assert body["data"]["assignee"]["email"] == "bartender1@rockcut-test.com"
    end
  end

  defp key_paths(value, key, at \\ [])

  defp key_paths(map, key, at) when is_map(map) do
    Enum.flat_map(map, fn {k, v} ->
      here = if k == key, do: [Enum.reverse([k | at])], else: []
      here ++ key_paths(v, key, [k | at])
    end)
  end

  defp key_paths(list, key, at) when is_list(list),
    do: list |> Enum.with_index() |> Enum.flat_map(fn {v, i} -> key_paths(v, key, [i | at]) end)

  defp key_paths(_, _, _), do: []

  test "the allowlisted routes still work for people", %{} do
    p = personas(~w(bartender1))["bartender1"]
    shift = shift_fixture(%{status: "published"})
    task = repeating_task(p)

    for {verb, path} <- @device_ok, {verb, path} != {:delete, "/api/session"} do
      assert call(p, verb, fill(path, shift, task), query(path)).status in 200..299,
             "#{verb} #{path}"
    end
  end

  # A repeating task on the Taproom board (taproomDevice's home), for the
  # series read.
  defp repeating_task(person \\ nil) do
    person = person || personas(~w(bartender1))["bartender1"]
    today = RockcutApi.Tasks.today()

    {:ok, task} =
      RockcutApi.Tasks.create(
        RockcutApi.TaskFixtures.task_board("bar"),
        %{
          "title" => "Matrix weekly",
          "due_on" => Date.to_iso8601(today),
          "repeat" => "weekly",
          "repeat_weekdays" => [Date.day_of_week(today)]
        },
        person
      )

    task
  end

  # D53: a card on the Taproom Idea Board, made when a path needs one.
  defp fill_idea_card(path) do
    if String.contains?(path, "/cards/:id") do
      card =
        RockcutApi.IdeaBoardFixtures.card!(
          RockcutApi.IdeaBoardFixtures.starter("bar", "Ideas"),
          "Matrix idea"
        )

      String.replace(path, "/cards/:id", "/cards/#{card.id}")
    else
      path
    end
  end

  defp query("/api/boards/:dept/tasks") do
    today = Date.to_iso8601(RockcutApi.Tasks.today())
    %{from: today, to: today}
  end

  defp query(_path), do: %{}

  # `:dept` and `:board` are the device's home (bar): another board is 403
  # for a device.
  defp fill(path, shift \\ nil, task \\ nil) do
    path
    |> String.replace(":key", "all")
    |> String.replace(":dept", "bar")
    |> String.replace(":board", "bar")
    |> fill_idea_card()
    |> String.replace("/tasks/:id", "/tasks/#{(task && task.id) || 1}")
    |> String.replace(":id", to_string((shift && shift.id) || 1))
    |> String.replace(~r/:[a-z_]+/, "1")
  end
end
