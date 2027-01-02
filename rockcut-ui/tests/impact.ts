// D70 (spec §3.12, decision 8): recorded test knowledge.
//
// What we learn about how the app and the suite interact is written down once,
// here, and `pnpm e2e --changed [range]` (scripts/e2e.mjs) uses it to pick the
// specs a change needs. Nobody re-derives it by judgment on each run.
//
// How the runner reads it (D70 plan, Stop 2; narrower since D73 Stop 1b):
//   1. The changed paths: the range given, else from the last passed run or the
//      merge base with origin/develop, plus the working tree (scripts/e2e-base.mjs).
//   2. A path in NO_TESTS needs nothing (checked first: a Vitest file under
//      src/lib is not shared code). A path in SHARED → the full suite. A TRACED
//      file whose compiled code is the same at both ends (types or comments
//      only) needs nothing either: `pnpm typecheck` covers it.
//   2a. Any other file in src/lib, src/components or src/hooks (TRACED) that no
//      entry lists by name → the files that import it at run time, and theirs,
//      up to the files an entry covers; those entries apply. The full suite when
//      that trail reaches SHARED code or a file no entry covers, reaches more
//      than MAX_TRAIL_AREAS areas, or can't be followed.
//   2b. A new migration that only adds (a table, an index, a column that is
//      nullable or has a default) → the entries that cover its tables' Ecto
//      schemas. Any other migration → the full suite.
//   3. A changed spec → that spec. A changed helper under tests/ → the specs
//      that import it (directly or through other helpers), else its folder.
//   4. Every other path must match an entry's `when.paths`. A path no entry
//      covers → the full suite, printed as "no entry: add one".
//   5. Entries whose `when.projects` names a selected project are applied
//      until nothing new is added (production → brewery-board → d58, …). A
//      changed spec counts as its project, except the OWN_DATA_SPECS.
//   6. (Stop 6) the @smoke tests.
//
// Globs are from the repo root: `**` any depth, `*` within one folder,
// `{a,b}` either; `!glob` in a list takes paths out of it. Every glob must match
// a tracked file (`pnpm e2e --dry-run` fails loudly on one that doesn't).
//
// Area files (Matt, 2026-12-03): a file in src/lib, src/components or src/hooks
// that an entry lists by name runs those entries, and its importers aren't
// followed: the list says more exactly what it affects. The runner's self-check
// fails when an area file is imported from code outside the entries that list
// it: take it out of the entry, or list it under that area too.
//
// Brew day and fermentation are their own area (BREW_DAY_CODE, D73 Stop 1b).
// Before moving a file into it, check who else calls it, and name the specs for
// each coupling (`brew-day-writes-the-schedule` is the model).
//
// KNOWN_FLAKES (Matt, 2026-12-03): tests that have failed and passed on the
// same code, with what they depend on. The summary marks a failed or flaky
// test that matches one ("known flake: …"); it still counts as failed.
//
// A miss is a discovery (spec §3.12, "How it learns"): when a full or DEV run
// fails a spec a fix loop's `--changed` didn't select, add or fix the entry
// that would have selected it, with its why and source, on the same branch.
// See tests/RUNNING.md.

export type Entry = {
  /** Short and stable: 'production-steps-are-board-tasks'. */
  id: string
  kind: 'coupling' | 'area'
  /** Paths (globs from the repo root), or "this project is selected". */
  when: { paths?: string[]; projects?: string[] }
  /** What to add: whole projects, or specs (globs from the repo root). */
  run: { projects?: string[]; specs?: string[] }
  /** One line. */
  why: string
  /** Where it was learned: a deliverable, a run, a task ('D49', '5911', …). */
  source: string
}

export type Flake = {
  /** The spec, from the repo root. */
  spec: string
  /** The test's line (test(...) or test.describe(...)), or a title prefix; neither = the whole file. */
  line?: number
  title?: string
  dependsOn: 'timing' | 'touch drag' | 'DEV load' | 'shared data' | 'clock or date' | 'order'
  /** Deliverable, run, or 5911. */
  source: string
  note: string
}

const API = 'rockcut_api/lib/rockcut_api'
const WEB = 'rockcut_api/lib/rockcut_api_web'
const CTL = `${WEB}/controllers`
const UI = 'rockcut-ui/src'
const T = 'rockcut-ui/tests/regression'

// Paths used by more than one entry.
const TASK_BOARD_CODE = [
  `${API}/tasks.ex`,
  `${API}/tasks/**`,
  `${CTL}/{task_board_controller,daily_controller,task_errors}.ex`,
  `${WEB}/plugs/task_board.ex`,
  `${UI}/pages/tasks/**`,
]
const IDEA_BOARD_CODE = [
  `${API}/idea_boards.ex`,
  `${API}/idea_boards/**`,
  `${CTL}/idea_*.ex`,
  `${WEB}/plugs/idea_board.ex`,
  `${UI}/pages/ideas/**`,
  `${UI}/components/dnd/DropTarget.tsx`, // area file
]

// The production, ingredients and recipe areas' code (D67: coupled to each other below).

// D73 Stop 1b: brew day and fermentation: the turn (its lines, readings, checks, pitches and
// Brew Log), the batch page, and the Fermentation screen. They run the brew-day specs and the ones
// they really affect elsewhere (area-brew-day and the couplings by file), not all of `production`.
// Out of this list on purpose, so still PRODUCTION_CODE: what the schedule uses too (steps, task_link,
// undo, batches, brew_turns, batch_copy, batch_recipe, planned_pitch, …), and `fermentation/links.ex`
// with `link.ex`, which sync after every schedule write and Undo.
const BREW_DAY_CODE = [
  `${API}/production/{brew_day,brew_queue,bittering_answers,brew_turn_bittering_answer,brew_turn_check,brew_turn_pitch,brew_turn_reading,draw}.ex`,
  `${API}/production/turn_{brew_log,calc,event,pitches,presence,sentences,times}.ex`,
  `${API}/production/{batch_page,batch_log}.ex`,
  `${API}/brewing/batch_log_entry.ex`,
  `${API}/fermentation.ex`,
  `${API}/fermentation/{abv,added,added_line,batch_section,check,checks,fg,lines,list_values,og,og_input,reading,readings,removed_line,screen,warnings,yeast}.ex`,
  `${CTL}/{brew_day,batch_page,brew_log,fermentation}_controller.ex`,
  `${WEB}/ferm_numbers.ex`,
  `${UI}/pages/batches/**`,
]
const PRODUCTION_CODE = [
  `${API}/production.ex`,
  `${API}/production/**`,
  `${API}/fermentation/{link,links}.ex`,
  ...BREW_DAY_CODE.map((g) => `!${g}`),
  `${CTL}/production_*.ex`,
  `${UI}/pages/production/**`,
  // Area files. lib/production.ts, gantt.ts, testResults.ts, harvest.ts and
  // yeast.ts are imported from other areas too (brands, the boards, View
  // Schedule, batches, hooks/useAuth), so they aren't listed: they're traced.
  `${UI}/lib/undoSnack.ts`,
  `${UI}/hooks/useRefusal.ts`,
]
const INGREDIENTS_CODE = [
  `${API}/ingredients.ex`,
  `${API}/ingredients/**`,
  `${API}/brewing/{ingredient,ingredient_lot,ingredient_category,category_field_definition}.ex`,
  `${CTL}/{ingredient_category,ingredient,ingredient_lot,ingredient_product,ingredient_reorder,ingredient_totals}_controller.ex`,
  `${CTL}/{contract,purchase_order,supplier_offer,party,feature_type,category_field_definition,hop_use_list,inventory_movement}_controller.ex`,
  // D67 Stop 3: locations (the Locations list, Ready to use, on hand per location).
  `${CTL}/{stock_location,location_readiness}_controller.ex`,
  `${UI}/lib/locations.ts`,
  `${UI}/pages/brewery/ReadyToUseSection.tsx`,
  `${UI}/pages/ingredients/**`,
  `${UI}/pages/settings/**`,
  // Area files.
  `${UI}/lib/{libraryView,purchasing,saveQueue,tsv}.ts`,
  `${UI}/components/{ConvertButton,CopyTableButton,HideUsedUpSwitch,QuantityInput,QuantityToggle}.tsx`,
  `${UI}/hooks/useStrainTypes.ts`,
]
// D67 Stop 4: planned need (`Planning.Need`, one pure module, and its input),
// read by the schedule, the batch Need section, the product and Use order
// pages, To order and Totals.
const PLANNING_CODE = [`${API}/planning.ex`, `${API}/planning/**`]
const RECIPES_CODE = [
  `${API}/recipes.ex`,
  `${API}/recipes/**`,
  `${CTL}/{recipe_controller,recipe_json,recipe_version_controller}.ex`,
  'rockcut_api/lib/mix/tasks/rockcut.import_recipes.ex',
  `${UI}/pages/recipes/**`,
  // Area files (lib/recipes.ts is shared: brands and the Brewery dashboard import it).
  `${UI}/lib/{amountExpr,brewLogFit,cellRules,draftQueue,recipeFormat}.ts`,
]

/**
 * D73 Stop 1b: the src/lib, src/components and src/hooks files whose change is always a full run:
 * sign-in and the acting person, the API client and its cache, errors, the theme, the app shell, the
 * layout and nav, and the building blocks nearly every page uses. Every other file there is TRACED.
 */
const ALWAYS_FULL_UI: string[] = [
  `${UI}/lib/{api,queryClient,parseApiError,colorMode,device,acting,staffCode,lazyPage,meRefresh,startup,updatePrompt}.ts`,
  `${UI}/lib/codedApi.ts`, // device writes in any area (the lead's call, D70)
  `${UI}/hooks/{useAuth,useAuthStorageSync,useActing,useApiQuery,useApiMutation,useReconnect,useBackCloses}.ts`,
  `${UI}/components/{AppErrorBoundary,EnvBanner,InstallPrompt,NavIcons,NotificationBell,PageHeader,PageTitle,UpdatePrompt}.tsx`,
  `${UI}/components/{ActingCode,StaffCodeField,ConfirmDialog,FormDialog}.tsx`,
  `${UI}/pages/batches/turn/touchTheme.ts`, // the shared ActingCode's theme on the device
]

/** Followed by who imports them (`trail` in scripts/e2e-select.mjs), unless an entry lists the file by name or SHARED does. */
export const TRACED: string[] = [`${UI}/lib/**`, `${UI}/components/**`, `${UI}/hooks/**`]

/**
 * A traced file that reaches more areas than this is a full run. From the tree of 2026-12-31 (1,451
 * tests): files that reach 1 to 3 areas select 265 to 1,159 tests; at 4 or 5 they select 1,159 to
 * 1,194 (the drag layer, StatusChip, useIsDevice), at 7 1,273 or more, at 11 or 12 about 1,400. Past
 * 3, leaving out the last fifth saves about ten minutes and only skips areas the file is one import away from.
 */
export const MAX_TRAIL_AREAS = 3

/** Migrations: one that only adds runs its tables' entries (scripts/e2e-migration.mjs); any other is a full run. */
export const MIGRATIONS: string[] = ['rockcut_api/priv/repo/migrations/*.exs']

/**
 * Specs whose own change doesn't set off their project's couplings (step 5): the brew-day and
 * fermentation specs brew their own [TEST-TEMP] batches and remove them, and what they put on the
 * Brewery board is checked by area-brew-day's board specs. A changed spec of any other file in
 * `production` still runs `brewery-board`.
 */
export const OWN_DATA_SPECS: string[] = [`${T}/production/d{66,67,69,72,73}-*.spec.ts`]

/** Shared code (spec §2 decision 2): any change runs the full suite. Shared UI files that aren't here are TRACED. */
export const SHARED: string[] = [
  // UI: shared code, app shell, routing, auth screens, build and deps.
  ...ALWAYS_FULL_UI,
  `${UI}/{App.tsx,main.tsx,ThemeRoot.tsx,theme.ts,App.css,index.css,datagrid-extended.d.ts}`,
  `${UI}/assets/**`,
  `${UI}/pages/{Login,Splash}.tsx`,
  `${UI}/pages/auth/**`,
  'rockcut-ui/vendor/**',
  'rockcut-ui/public/**',
  'rockcut-ui/{index.html,vite.config.ts,postcss.config.js,package.json,pnpm-lock.yaml,pnpm-workspace.yaml,.npmrc}',
  'rockcut-ui/{tsconfig.json,tsconfig.app.json,tsconfig.node.json,tsconfig.e2e.json}',
  // Tests: the harness every spec runs on.
  'rockcut-ui/playwright.config.ts',
  'rockcut-ui/tests/auth.setup.ts',
  'rockcut-ui/tests/config/**',
  'rockcut-ui/scripts/e2e.mjs',
  // API: auth, sessions, staff codes, access, routing, plumbing.
  `${API}/{accounts,authz,sessions,tokens,staff_codes}.ex`,
  `${API}/{accounts,authz,sessions,staff_codes}/**`,
  `${API}/{application,repo,changeset,ids,release}.ex`,
  `${WEB}/{router,endpoint,telemetry,gettext}.ex`,
  // D74: the request timing log sees every request (on in dev and DEV).
  `${WEB}/request_timing.ex`,
  `${WEB}/request_timing/**`,
  'rockcut_api/lib/{rockcut_api,rockcut_api_web}.ex',
  `${WEB}/plugs/{auth_plug,device_gate,module_access_plug,param_ids,parsers,password_reset_gate,path_ids}.ex`,
  `${CTL}/{fallback_controller,error_json,json_helpers,staff_code_acting,staff_code_controller,session_controller,me_controller,health_controller}.ex`,
  // API: data every spec stands on.
  'rockcut_api/priv/repo/seeds.exs',
  'rockcut_api/priv/repo/seeds/**',
  `${API}/seeds/**`,
  'rockcut_api/lib/mix/tasks/rockcut.synthetic.ex',
  'rockcut_api/priv/gettext/**',
  'rockcut_api/config/**',
  'rockcut_api/{mix.exs,mix.lock,package.json,package-lock.json}',
]

/** Changes that need no Playwright run. */
export const NO_TESTS: string[] = [
  '**/*.md',
  'docs/**',
  'rockcut_api/test/**', // ExUnit
  `${UI}/**/*.test.ts`, // Vitest
  'rockcut-ui/{vitest.config.ts,eslint.config.js}',
  'rockcut_api/.formatter.exs',
  '**/{.gitignore,.dockerignore}',
  // Deploy-only: the DEV gate's full run covers these (workflow §4).
  '**/{Dockerfile,Dockerfile.dev,fly.toml,fly.dev.toml}',
  'docker-compose.yml',
  'rockcut_api/docker-entrypoint.sh',
  'rockcut_api/rel/**',
  'rockcut-ui/nginx.conf',
  // Tooling with no tests of its own: a bundle check, the icon generator, the
  // selector log (tests/SELECTOR_LOG.md), the request timing report (D74). The runner itself
  // (e2e.mjs) is in SHARED: a change to it runs the full suite.
  'rockcut-ui/scripts/{check-bundle-versions.mjs,gen-pwa-icons.cjs,selector-log.mjs,request-timing-report.mjs}',
  // What --changed picks and where it starts (D73 Stop 1b): Vitest covers these.
  'rockcut-ui/scripts/{e2e-select,e2e-base,e2e-migration}.mjs',
  'rockcut-ui/scripts/*.test.mjs',
  'rockcut_api/priv/static/**',
  // The mix test wrapper that prints the seed and the failing names (D74).
  'rockcut_api/scripts/{d74_turn_golden.exs,d74_turn_golden.sh,test_summary.sh}',
  // This file: a change to it is checked by `pnpm e2e --dry-run` (the D-check).
  'rockcut-ui/tests/impact.ts',
  // Not routed (a developer page).
  `${UI}/pages/{ComponentShowcase.tsx,componentSections.ts}`,
]

export const ENTRIES: Entry[] = [
  // ── Couplings: shared data and cross-area behavior ──────────────────────
  {
    id: 'production-steps-are-board-tasks',
    kind: 'coupling',
    when: { projects: ['production'] },
    run: { projects: ['brewery-board'] },
    why: 'production steps are tasks on the Brewery board, so a schedule change shows on the board specs',
    source: 'D49 (playwright.config.ts, RUNNING.md)',
  },
  {
    id: 'ingredients-solo-with-ingredients',
    kind: 'coupling',
    when: { projects: ['ingredients'] },
    run: { projects: ['ingredients-solo'] },
    why: "d63-stop-3 and d67-locations were ingredients specs until 6711 moved them to ingredients-solo (one worker, alone: the one Brewery settings row and Ready to use set); they go with any ingredients run",
    source: 'D66 Stop 0 (6711)',
  },
  {
    id: 'ingredients-brew-batches-and-make-board-tasks',
    kind: 'coupling',
    when: { projects: ['ingredients'] },
    run: { projects: ['production', 'brewery-board'] },
    why: "ingredients specs brew batches and make Brewery board tasks, which the schedule and board specs' seed checks see (costly: all of production, ~20 min; kept whole, Matt 2026-12-03)",
    source: 'D64 (playwright.config.ts; fix 70b8944 "D64 specs leave no tasks on the Brewery board")',
  },
  {
    id: 'd58-shares-the-brewery-board',
    kind: 'coupling',
    when: { projects: ['brewery-board'] },
    run: { projects: ['d58'] },
    why: "d58 changes the personas' own board settings and the Brewery board, as brewery-board does",
    source: 'D58 (playwright.config.ts, RUNNING.md)',
  },
  {
    id: 'brewery-solo-with-brewery-board',
    kind: 'coupling',
    when: { projects: ['brewery-board'] },
    run: { projects: ['brewery-solo'] },
    why: "brewery-solo's S20/S21, S23h and S23i (moved from task-board-range and -future) act on a whole shared Brewery board list (every overdue or Future task); they run alone in stage 7 and go with any brewery-board run",
    source: 'D71 Stop 5 (lead)',
  },
  {
    id: 'production-solo-with-production',
    kind: 'coupling',
    when: { projects: ['production'] },
    run: { projects: ['production-solo'] },
    why: "production-solo's P13 (moved from production/lists.spec) renames the shared built-in Transfer step type; it runs in stage 6 (not beside production), and goes with any production run",
    source: 'D71 Stop 3 (lead)',
  },
  {
    id: 'recipes-change-brewery-settings',
    kind: 'coupling',
    when: { projects: ['recipes'] },
    run: { specs: [`${T}/ingredients-solo/d63-stop-3.spec.ts`] },
    why: "recipes specs change the shared Brewery settings (IBU equation), Ale's knockout and [SEED] brand targets, which d63-stop-3 reads",
    source: 'D68 Stop 3 (playwright.config.ts)',
  },
  {
    id: 'brewery-settings',
    kind: 'coupling',
    when: {
      paths: [
        `${API}/brewery_settings.ex`,
        `${API}/brewery_settings/**`,
        `${CTL}/brewery_settings_controller.ex`,
        `${UI}/pages/brewery/{BrewerySettingsPage,BrewerySettingsDialog,AleLagerSection}.tsx`,
        `${UI}/pages/brewery/brewerySettingsKey.ts`,
        `${UI}/lib/brewerySettings.ts`, // area file
      ],
    },
    run: { projects: ['recipes'], specs: [`${T}/ingredients-solo/d63-stop-3.spec.ts`] },
    why: 'the Brewery settings page (D63) feeds the recipe math (D68); d63-stop-3 and the recipes specs read it',
    source: 'D63, D68 (playwright.config.ts recipes comment)',
  },
  {
    id: 'ready-to-use-on-brewery-settings',
    kind: 'coupling',
    when: {
      paths: [
        `${UI}/pages/brewery/{BrewerySettingsPage,ReadyToUseSection}.tsx`,
        `${CTL}/brewery_settings_controller.ex`,
        `${API}/ingredients/locations.ex`,
      ],
    },
    run: { specs: [`${T}/ingredients-solo/d67-locations.spec.ts`] },
    why: 'Ready to use (D67 §8.3) is a section of the Brewery settings page; d67-locations edits and views it',
    source: 'D67 Stop 3',
  },
  {
    id: 'beer-board-replace-clears-the-board',
    kind: 'coupling',
    when: { paths: [`${API}/beer_board.ex`, `${API}/beer_board/**`, `${CTL}/beer_board*_controller.ex`, `${UI}/pages/taproom/**`, `${UI}/lib/beerBoard.ts`, `${T}/taproom/**`] },
    run: { projects: ['board-replace'] },
    why: 'Import → Replace clears the whole shared Buy-a-Beer board; it runs alone after chromium',
    source: 'D37 (playwright.config.ts, RUNNING.md)',
  },
  {
    id: 'owners-department-boards',
    kind: 'coupling',
    when: { paths: [...TASK_BOARD_CODE, ...IDEA_BOARD_CODE] },
    run: { projects: ['owners'] },
    why: 'the Owners department has its own task board and Idea Board, which every owners file uses (and O2 puts office1 in Owners for a while)',
    source: 'D59 (playwright.config.ts owners comment, CLAUDE.md D59)',
  },
  {
    id: 'yeast-harvest-on-the-gantt-and-board',
    kind: 'coupling',
    when: {
      paths: [
        `${API}/yeast/**`,
        `${CTL}/yeast_*.ex`,
        `${UI}/pages/production/HarvestDialog.tsx`,
        `${UI}/pages/batches/BatchYeastSection.tsx`,
        `${UI}/pages/ingredients/{AddYeastDialog,BrinkDialogs,BrinkSettings,BrinksPage,PitchDialog,YeastSettingsDialog}.tsx`,
      ],
    },
    run: {
      projects: ['ingredients'],
      specs: [`${T}/production/d64-harvest*.spec.ts`, `${T}/tasks/task-board-d64-harvest.spec.ts`],
    },
    why: 'the yeast_harvest step has its Harvest dialog on the Gantt, the board and the brewhouse device; brinks make Count and Clean board tasks',
    source: 'D64',
  },

  // D67 (spec §3.4): batches carry a recipe version (Stop 2) and planned need
  // reads stock, lots and the use list (Stop 4). Path-based, both directions;
  // couplings for D67's new spec folders come in the stops that add them.
  // Stop 2 narrowed recipes ↔ production to the specs that read recipes on
  // batches (the Stop 0 entries ran the whole other project).
  {
    id: 'recipes-on-batches',
    kind: 'coupling',
    when: { paths: RECIPES_CODE },
    run: {
      specs: [
        `${T}/production/d67-batch-recipe.spec.ts`,
        `${T}/production/d67-move-batches.spec.ts`,
        // D66 Stop 1: the batch's own recipe is edited in the recipe editor's sections (pages/recipes/RecipeBody).
        `${T}/production/d66-own-recipe.spec.ts`,
        `${T}/production/d66-unsaved.spec.ts`,
      ],
    },
    why: "a planned batch carries a recipe version (the Recipe picker reads the recipes list; Publish moves batches), and its own recipe is edited in the recipe editor's sections, so a recipe change runs the production specs that read the batch's recipe",
    source: 'D67 Stop 2, D66 Stop 1',
  },
  {
    id: 'batches-in-recipes',
    kind: 'coupling',
    when: { paths: PRODUCTION_CODE },
    run: { specs: [`${T}/recipes/d67-additions.spec.ts`] },
    why: 'a used version cannot be deleted and is renamed after a batch uses it, so a production change runs the recipes spec that puts batches on versions',
    source: 'D67 Stop 2',
  },
  {
    id: 'recipe-editor-reads-the-product-list',
    kind: 'coupling',
    when: { paths: INGREDIENTS_CODE },
    run: { specs: [`${T}/recipes/d67-product-fetches.spec.ts`] },
    why: "the recipe editor's pull-downs are the whole product list (one request, cached under ['ingredient_products'] with the ingredients pages), so an ingredients change runs the spec that counts the editor's product-list requests",
    source: 'D67 Stop 3 item 0',
  },
  {
    id: 'planned-need-module',
    kind: 'coupling',
    when: { paths: PLANNING_CODE },
    run: {
      specs: [
        `${T}/production/d67-planned-need.spec.ts`,
        `${T}/production/d67-batch-recipe.spec.ts`,
        `${T}/ingredients/d67-planned-need.spec.ts`,
        // Stop 5: the flags read need (shortage, not ready to use, volume mismatch).
        `${T}/production/d67-fixes.spec.ts`,
        `${T}/ingredients-solo/d67-locations.spec.ts`,
      ],
    },
    why: 'planned need is one module read by the Gantt (the Need section, the bar summary), the product and Use order pages, To order and Totals, so a change to it runs the specs that show it in each',
    source: 'D67 Stop 4',
  },
  {
    id: 'planned-need-reads-stock',
    kind: 'coupling',
    when: { paths: INGREDIENTS_CODE },
    run: { projects: ['production'] },
    why: "planned need and the shortage flags read stock, lots, locations and the use list, so an ingredients change runs the production specs that show them",
    source: 'D67',
  },
  // D67 Stop 5: the planned-need flags and their fix buttons. The flags are
  // worked out in the schedule read (production) from stock, locations and
  // Ready to use (ingredients, Brewery settings); the fix buttons open the
  // ingredients' Order and Move dialogs and the product page's substitutes.
  // The Ready to use flag tests live in d67-locations (ingredients-solo since 6711: one worker, after
  // production: they change the shared settings).
  {
    id: 'need-flags-read-ready-to-use',
    kind: 'coupling',
    when: {
      paths: [
        `${API}/production/{flags,schedule,substitutions}.ex`,
        `${UI}/pages/production/Gantt/{FlagFixes,FlagsDialog,BatchNeedSection}.tsx`,
        `${UI}/pages/production/Gantt/flagFixContext.ts`,
      ],
    },
    run: { specs: [`${T}/ingredients-solo/d67-locations.spec.ts`, `${T}/production/d67-fixes.spec.ts`] },
    why: 'the not_ready_to_use flag reads the Ready to use settings and lot locations, and its Move opens the lot Move dialog; d67-locations tests it, d67-fixes the shortage fixes',
    source: 'D67 Stop 5',
  },
  {
    id: 'fix-buttons-open-ingredient-dialogs',
    kind: 'coupling',
    when: {
      paths: [
        `${UI}/pages/ingredients/{OrderDialog,MoveDialog,SubstitutesSection,ProductPage}.tsx`,
        `${API}/ingredients/{substitutes,reorder,locations,orders,products}.ex`,
        `${CTL}/{ingredient_product,ingredient_reorder,location_readiness,stock_location}_controller.ex`,
        `${UI}/pages/brewery/ReadyToUseSection.tsx`,
      ],
    },
    run: { specs: [`${T}/production/d67-fixes.spec.ts`, `${T}/production/d67-planned-need.spec.ts`] },
    why: "Add to an order opens the Order dialog on the supplier's open order (Reorder's offer), Use a substitute reads the product's substitutes, and the shortage text counts open orders",
    source: 'D67 Stop 5',
  },
  {
    id: 'stock-shows-planned-need',
    kind: 'coupling',
    when: { paths: PRODUCTION_CODE },
    run: { projects: ['ingredients'] },
    why: 'To order and the product and Use order pages count every planned batch, so a production change runs the ingredients specs that show planned need',
    source: 'D67',
  },

  // D66 (brew day): brewing a batch takes its recipe's ingredients out of
  // stock, pitches yeast from a lot or a brink, and checks off the brew-day
  // steps on the schedule. D66's specs live in production/d66-*.spec.ts
  // (the production project, 4 workers); the stops that add brew-day code
  // narrow these if they run too much.
  {
    id: 'brew-day-uses-stock',
    kind: 'coupling',
    when: {
      paths: [
        `${API}/ingredients/{inventory,movement,locations,location_readiness,stock_location,lot_feature_value}.ex`,
        `${API}/brewing/ingredient_lot.ex`,
        `${CTL}/{inventory_movement,ingredient_lot,stock_location,location_readiness}_controller.ex`,
      ],
    },
    run: { specs: [`${T}/production/d66-*.spec.ts`] },
    why: "a brew takes the recipe's ingredients out of stock as movements, from the lots the draw order picks, so a stock change runs the brew-day specs",
    source: 'D66',
  },
  {
    id: 'brew-day-pitches-yeast',
    kind: 'coupling',
    when: { paths: [`${API}/yeast/**`, `${CTL}/yeast_*.ex`, `${UI}/pages/ingredients/{BrinksPage,PitchDialog}.tsx`] },
    run: { specs: [`${T}/production/d66-*.spec.ts`] },
    why: 'a brew pitches yeast from a lot or a brink (a pitch with no record is marked "Yeast source needed"), so a yeast change runs the brew-day specs',
    source: 'D66',
  },
  {
    id: 'brew-day-on-the-schedule',
    kind: 'coupling',
    when: { paths: [...PRODUCTION_CODE, `${API}/brewing/{batch,brew_turn}.ex`] },
    run: { specs: [`${T}/production/d66-*.spec.ts`, `${T}/ingredients/{lots,d64,d64-stop2,d67-planned-need}.spec.ts`] },
    why: 'brew day is checked off on the schedule and the batch page, and its stock movements and pitches show on the lots, brinks and planned need',
    source: 'D66',
  },

  {
    id: 'brew-turn-screen',
    kind: 'coupling',
    when: {
      paths: [
        // lib/brewDay.ts and hooks/useTurnHold.ts stay shared (the Gantt imports brewDay.ts too).
        `${UI}/pages/tasks/TaskMenu.tsx`,
        `${CTL}/brew_day_controller.ex`,
        `${API}/planning/**`,
        // Stop 3: the readings, the ledger, IBU per lot and the swap (the gravity field follows turn/Readings.tsx's imports).
        `${API}/production/turn_calc.ex`,
        `${API}/production/brew_turn_reading.ex`,
        `${API}/recipes/ledger.ex`,
        `${API}/recipes/hop_swap.ex`,
      ],
    },
    run: { specs: [`${T}/production/d66-brew-turn.spec.ts`, `${T}/production/d66-readings.spec.ts`] },
    why: "the turn screen (Stops 2 and 3): its writes and readings, the board's Brew turn N, and planned need, which stops counting a checked line",
    source: 'D66',
  },

  {
    id: 'brew-day-yeast',
    kind: 'coupling',
    when: {
      paths: [
        `${UI}/pages/batches/{turn/TurnPitch,BatchYeastSection,BatchDetail}.tsx`,
        `${UI}/pages/ingredients/{AddYeastDialog,BrinksPage}.tsx`,
        `${API}/production/{turn_pitches,brew_turn_pitch}.ex`,
        `${API}/yeast/**`,
        `${CTL}/{brew_day,yeast_brink}_controller.ex`,
      ],
    },
    // d68-stop-0: the brewhouse device's brink menu (History and Add yeast).
    run: { specs: [`${T}/production/d66-yeast.spec.ts`, `${T}/ingredients/{d68-stop-0,d64-stop3,d64-scenarios}.spec.ts`] },
    why: 'the pitch on a turn (a brink, a lot or no record), Link a source, Add yeast with its backdating and draw-down questions, and the Yeast source needed flag on the batch page and the bar (Stop 4); a brink\'s and a harvest\'s generation and History count the turns\' pitches (yeast/generations.ex, harvests.ex)',
    source: 'D66',
  },

  {
    id: 'batch-page-and-brew-log',
    kind: 'coupling',
    when: {
      paths: [
        `${UI}/pages/batches/{BatchDetail,BatchesList,BatchFormDialog,BatchPageSections,BatchRecipeSection,BatchYeastSection}.tsx`,
        `${UI}/pages/batches/{batchRecipeSummary,batchFerm}.ts`,
        `${API}/production/{batch_page,batch_log}.ex`,
        `${API}/read_memo.ex`,
        `${CTL}/batch_page_controller.ex`,
      ],
    },
    run: {
      specs: [
        `${T}/production/d66-batch-page.spec.ts`,
        // D72 Stop 6e: a turn's Brew Log as checked (header calc, ✓ marks, salts, hops Calc / Act, steps).
        `${T}/production/d72-brew-log.spec.ts`,
        `${T}/production/d66-deleted-batch.spec.ts`,
        `${T}/production/d66-batch-form.spec.ts`,
        // d63-fix-1: Back after deleting a batch counts the page's one read.
        `${T}/ingredients/{d63-stop-0,d63-fix-1,d64-local-qa,d64-stop3}.spec.ts`,
        // The /batches addresses, by role and on the Taproom tablet.
        `${T}/{brewery/route_gating,devices/d66-taproom-brewery-urls}.spec.ts`,
        `${T}/recipes/brew-log.spec.ts`,
      ],
    },
    why: "the batch page is one read (its Summary, Recipe, Turns, Yeast, Log with Add note, and Need), so a change to it runs the specs that open the batch page (Stop 5). The Brew Log's own files are under brew-log-of-a-version",
    source: 'D66 Stop 5; D73 Stop 1b (the Brew Log split out)',
  },

  {
    id: 'turn-sentences',
    kind: 'coupling',
    when: { paths: [`${API}/production/{turn_sentences,turn_event}.ex`] },
    run: { specs: [`${T}/production/{d66-batch-page,d66-brew-turn,d66-readings,d72-carry-ins}.spec.ts`] },
    why: "one writer of every turn event's sentence, read by the turn's History and the batch page's Log",
    source: 'D72',
  },
  {
    id: 'pitch-weight',
    kind: 'coupling',
    when: { paths: [`${API}/recipes/{ledger,brew_log}.ex`, `${API}/production/{turn_pitches,turn_brew_log}.ex`] },
    run: { specs: [`${T}/production/{d66-yeast,d66-brew-turn,d66-batch-page,d72-pitch-flow}.spec.ts`, `${T}/recipes/brew-log.spec.ts`] },
    why: 'one pitch weight (Ledger.pitch_for_planned) for the Pitch form, the turn screen target row and the Brew Log',
    source: 'D72',
  },
  {
    id: 'board-warnings',
    kind: 'coupling',
    when: {
      paths: [
        `${API}/fermentation/warnings.ex`,
        `${API}/production/{flags,schedule}.ex`,
        `${API}/tasks.ex`,
        `${UI}/pages/production/Gantt/FlagFixes.tsx`,
        `${UI}/pages/tasks/{WarningCard,DayColumn,TaskBoard}.tsx`,
        `${UI}/lib/boardWarnings.ts`,
      ],
    },
    run: { specs: [`${T}/tasks/task-board-d69-warnings.spec.ts`, `${T}/production/d67-fixes.spec.ts`] },
    why: "D69 Stop 7: the Brewery board's warning cards are D67's Short and Not ready to use flags (Flags.compute over the schedule read's need) and open the Gantt flag's fix dialogs (FlagFixes.tsx)",
    source: 'D69',
  },
  {
    id: 'fermentation-links-and-checks',
    kind: 'coupling',
    when: { paths: [`${API}/fermentation/{link,links}.ex`] },
    run: { projects: ['production', 'brewery-board'], specs: [`${T}/ingredients/d67-planned-need.spec.ts`] },
    why: "links sync after every schedule write and Undo, and the need reads them (what the check-off and move previews show of a step's lines is brew-day-writes-the-schedule's)",
    source: 'D69; D73 Stop 1b (narrowed from all of fermentation/)',
  },
  {
    id: 'brew-day-writes-the-schedule',
    kind: 'coupling',
    when: {
      paths: [
        `${API}/production/brew_day.ex`,
        `${API}/fermentation.ex`,
        `${API}/fermentation/{checks,readings}.ex`,
        `${CTL}/{brew_day,fermentation}_controller.ex`,
      ],
    },
    run: {
      specs: [
        `${T}/production/{steps,batches,pre-brew,test-results,d47-qa-fixes,d49-undo-retry,d50-brewhouse-device}.spec.ts`,
        `${T}/tasks/{task-board-linked,task-board-d64-harvest}.spec.ts`,
      ],
    },
    why: "steps.ex and undo.ex call these: Brew day's check-off asks brew_day.ex for a brew record, every check-off and move preview asks checks.ex for the step's lines, a Gravity or FG check writes a reading, and Undo names the checks that stay; a check also checks its step and board task off. These specs check off, move and undo steps from the Gantt, the board and the device",
    source: 'D73 Stop 1b (read in steps.ex, undo.ex); D69 Stop 3 (P34)',
  },
  {
    id: 'brew-log-of-a-version',
    kind: 'coupling',
    when: {
      paths: [
        `${API}/production/turn_brew_log.ex`,
        `${API}/recipes/brew_log.ex`,
        `${CTL}/brew_log_controller.ex`,
        `${UI}/pages/recipes/BrewLogPage.tsx`,
      ],
    },
    run: {
      specs: [
        `${T}/recipes/{brew-log,brands-settings,carry-ins,refusals,stop7,versions}.spec.ts`,
        // A turn's, as checked (D72 Stop 6e).
        `${T}/production/{d66-batch-page,d69-batch-page,d72-brew-log,d72-carry-ins,d72-pitch-flow,d72-stop7b,d73-turn-times}.spec.ts`,
      ],
    },
    why: "a version's and a batch turn's Brew Log are one sheet from one controller, with the same number formats; these are the specs that open it",
    source: 'D66 Stop 5, D72; D73 Stop 1b (specs found by grep)',
  },
  {
    id: 'fermentation-screen',
    kind: 'coupling',
    when: {
      paths: [
        `${UI}/pages/batches/fermentation/**`,
        `${UI}/lib/fermentationApi.ts`,
        // D69 Stop 4: the Yeast stage shows the planned pitch source (also under planned-pitch-source).
        `${UI}/components/PlannedSourcePicker.tsx`,
        // D72's blocks the screen reuses (also under turn-screen-shell).
        `${UI}/components/{Stage,LineRow}.tsx`,
        `${UI}/hooks/{useLayout,useLiveRefresh,useSessionState,useCheckOff}.ts`,
        `${UI}/pages/production/Gantt/FermLinesPrompt.tsx`,
        `${UI}/pages/tasks/TaskMenu.tsx`,
        `${API}/fermentation/screen.ex`,
      ],
    },
    run: { specs: [`${T}/production/{d69-ferm-screen,d69-readings,d69-yeast,d69-dev-fix-3,d73-ferm-chart,d73-stop7b-ferm}.spec.ts`] },
    why: "D69 Stop 2: the Fermentation screen's one read, its stages and groups, the Gantt's Open the Fermentation screen and the board task's Open Fermentation. Stop 3: the Readings stage, Set FG, the chart and + Add addition on the same screen. Stop 4: the Yeast stage. D73 7248: the chart's hover and tap (FermChart, fermReadings)",
    source: 'D69, D73',
  },
  {
    id: 'fermentation-readings',
    kind: 'coupling',
    when: {
      paths: [
        `${API}/fermentation/{abv,readings,reading,fg,og,added,added_line,lines,links}.ex`,
        `${API}/production/{steps,turn_sentences,batch_log}.ex`,
        `${API}_web/controllers/fermentation_controller.ex`,
        `${UI}/pages/production/Gantt/flows.tsx`,
        `${UI}/pages/batches/turn/AddLineDialog.tsx`,
        // An area file of fermentation-screen; flows.tsx imports it for the reading prompt (fetchReadings).
        `${UI}/lib/fermentationApi.ts`,
      ],
    },
    run: { specs: [`${T}/production/d69-readings.spec.ts`] },
    why: "D69 Stop 3: readings, Set FG, the Gravity check / FG check check-off (flows.tsx's reading prompt), the Crash reminder, the Log's step check-offs and + Add addition (AddLineDialog's fermentation mode)",
    source: 'D69',
  },
  {
    id: 'fermentation-batch-page',
    kind: 'coupling',
    when: {
      paths: [
        `${UI}/pages/batches/{BatchDetail,BatchPageSections,BatchFermentationSection,BatchFormDialog}.tsx`,
        `${UI}/pages/batches/batchFerm.ts`,
        // Lead decisions 6_1 #1: the list's and the Dashboard's OG, FG, ABV and Ferm Start.
        `${UI}/pages/batches/BatchesList.tsx`,
        `${UI}/pages/brewery/BreweryDashboard.tsx`,
        `${UI}/lib/batchListValues.ts`,
        `${API}/fermentation/list_values.ex`,
        `${UI}/pages/batches/fermentation/{FermLog,FermentationScreen,OgLedgerTable}.tsx`,
        `${API}/fermentation/{abv,batch_section,screen,og,og_input,fg}.ex`,
        `${CTL}/batch_controller.ex`,
        `${API}/production/{batch_page,batch_log,turn_sentences}.ex`,
        `${API}/brewing/batch.ex`,
        `${CTL}/batch_page_controller.ex`,
      ],
    },
    run: { specs: [`${T}/production/{d69-batch-page,d66-batch-page,d66-batch-form,d66-batch-dialog,d69-ferm-screen,d69-og}.spec.ts`] },
    why: "D69 Stop 6: the batch page's Summary (the OG ledger, Phase, eOG, FG / ABV, Attenuation, Next) and Fermentation section come from the Fermentation screen's reads; Edit Batch lost the seven typed fields (the Batch changeset refuses them); + Add note on the Log stage is the batch page's Add note; the Log stage and the batch page's Log say the same sentences (L19). D73 Stop 3: the actual and listed ABV (abv.ex) on the list, the Summary, and the Fermentation screen",
    source: 'D69, D73',
  },
  {
    id: 'listed-abv',
    kind: 'coupling',
    when: {
      paths: [
        `${API}/fermentation/{abv,batch_section,list_values,screen}.ex`,
        `${CTL}/fermentation_controller.ex`,
        `${UI}/pages/batches/fermentation/{AbvBox,AbvDialogs,DialogSave,FermentationScreen,ReadingsStage}.tsx`,
        `${UI}/pages/batches/fermentation/{fermAbv,fermReadings,fermTargets}.ts`,
        `${UI}/pages/batches/{BatchesList,BatchPageSections,BatchFermentationSection,ListedAbvCell}.tsx`,
        `${UI}/pages/batches/batchFerm.ts`,
        `${UI}/lib/{batchListValues,fermentationApi}.ts`,
        `${UI}/pages/brands/BrandFormDialog.tsx`,
        `${API}/brewery_settings.ex`,
        `${API}/brewery_settings/**`,
        `${UI}/lib/brewerySettings.ts`,
        `${UI}/pages/brewery/BrewerySettingsDialog.tsx`,
        `${T}/production/abv.ts`,
        // Stop 7b: the two ABV dialogs held open while they save.
        `${T}/production/saving.ts`,
      ],
    },
    run: { specs: [`${T}/production/{d73-abv,d73-stop7b-ferm,d73-stop7d}.spec.ts`, `${T}/ingredients-solo/d73-abv-tolerance.spec.ts`] },
    why: 'the actual and the listed ABV: the box and its dialogs on the Fermentation screen, the batch page Summary, the Batches list, and what they read (Set FG, the brand target, the tolerance in the Brewery settings)',
    source: 'D73 Stop 4',
  },
  {
    id: 'fermentation-removed-lines',
    kind: 'coupling',
    when: {
      paths: [
        `${API}/fermentation/{added,checks,lines,removed_line,screen}.ex`,
        `${API}/planning/{need,need_input}.ex`,
        `${API}/production/{batch_copy,splits,undo}.ex`,
        `${CTL}/fermentation_controller.ex`,
        `${UI}/pages/batches/fermentation/{AdditionGroup,FermentationScreen}.tsx`,
        `${UI}/pages/batches/fermentation/fermStages.ts`,
        `${UI}/lib/fermentationApi.ts`,
        `${T}/production/abv.ts`,
      ],
    },
    run: { specs: [`${T}/production/{d73-part-removal,d73-stop7b-ferm}.spec.ts`] },
    why: "Remove from this batch (or part) and its Undo: a part's removed lines leave its lines and its planned need, and nobody else's; an unsplit batch's are skipped in its own recipe (batch_copy.ex)",
    source: 'D73 Stop 5',
  },
  {
    id: 'fermentation-og',
    kind: 'coupling',
    when: {
      paths: [
        `${API}/fermentation/{og,og_input}.ex`,
        `${API}/recipes/{calc,calc_input,ledger}.ex`,
        `${API}/production/{batch_page,turn_calc,brew_turn_reading}.ex`,
        `${UI}/pages/batches/fermentation/fermTargets.ts`,
        `${UI}/pages/batches/fermentation/{OgLedgerTable,FermHeader}.tsx`,
        `${UI}/pages/batches/turn/TargetsTable.tsx`,
      ],
    },
    run: { specs: [`${T}/production/{d69-og,d69-readings,d69-dev-fix-3}.spec.ts`, `${T}/recipes/{editor,carry-ins}.spec.ts`] },
    why: "D69 Stop 5: the OG / eOG ledger (each turn's knockout and the checked sugars and fruit, Calc's extract) sets every reading's ABV and attenuation, Set FG's ABV and Targets This batch; Calc's math is the recipe editor's too",
    source: 'D69',
  },
  {
    id: 'fermentation-yeast',
    kind: 'coupling',
    when: {
      paths: [
        `${API}/fermentation/yeast.ex`,
        `${API}/production/{turn_pitches,brew_turn_pitch,turn_sentences}.ex`,
        `${API}/yeast/**`,
        `${API}/production/batch_changes.ex`,
        `${CTL}/fermentation_controller.ex`,
        `${UI}/pages/batches/turn/{TurnPitch,usePitchForm,PitchStrainSelect}.tsx`,
        `${UI}/lib/pitchSource.ts`,
        `${UI}/pages/production/HarvestDialog.tsx`,
        `${UI}/pages/production/Gantt/flows.tsx`,
      ],
    },
    run: { specs: [`${T}/production/{d69-yeast,d66-yeast,d72-pitch-flow,d64-harvest,d64-harvest-touch}.spec.ts`] },
    why: "D69 Stop 4: Add to pitch reuses D66's Pitch form and pitch writer (pitches saved on the batch), the Yeast stage's harvests open D64's Harvest dialog through the shared check-off, and + Plug dump / + Yeast harvest use D48's add step",
    source: 'D69',
  },
  {
    id: 'step-check-off-prompts',
    kind: 'coupling',
    when: {
      paths: [
        // The dialogs flows.tsx opens from the Fermentation screen's folder.
        `${UI}/pages/batches/fermentation/{ReadingDialog,SetFgDialog}.tsx`,
        `${UI}/pages/batches/fermentation/fermReadings.ts`,
        // The one check-off flow (flows.checkOff) and the step dialog's Check off.
        `${UI}/pages/production/Gantt/{flows,StepDialog}.tsx`,
        `${UI}/hooks/useCheckOff.ts`,
        // The check-off preview's prompts: the Crash rule (fg_missing), takes_reading / needs_reading, results.
        `${API}/production/steps.ex`,
        `${API}/fermentation/{checks,screen}.ex`,
      ],
    },
    run: {
      specs: [
        `${T}/production/{steps,d50-brewhouse-device,d50-brewhouse-touch,test-results,d69-readings,d69-ferm-screen}.spec.ts`,
        `${T}/tasks/task-board-linked.spec.ts`,
      ],
    },
    why: "a new prompt in the check-off (D69 Stop 3's Crash reminder) changes every UI check-off of that step: the Gantt's step dialog (steps P34 was a Miss, lead decisions 3_3), the board's linked task, the brewhouse device, and D56's result prompt",
    source: 'D69 Stop 3',
  },
  {
    id: 'batch-copy-names',
    kind: 'coupling',
    when: { paths: [`${API}/production/{batch_copy,batch_turn_override,repair_line_names}.ex`, `${API}/planning/need_input.ex`] },
    run: { specs: [`${T}/production/{d72-carry-ins,d66-own-recipe,d66-brew-turn,d66-batch-page}.spec.ts`, `${T}/ingredients/d67-planned-need.spec.ts`] },
    why: "a turn's swapped hop is named by its id on the turn, the batch page, planned need and the Gantt's flags (7092)",
    source: 'D72',
  },

  {
    id: 'turn-screen-shell',
    kind: 'coupling',
    when: {
      paths: [
        `${UI}/pages/batches/turn/**`,
        // Shared building blocks (D69 reuses them). Stop 5: useLayout is here since the `?w=1`
        // readout is gone (only the turn screen and LineRow import it).
        `${UI}/hooks/{useLiveRefresh,useSessionState,useLayout}.ts`,
        // D72 Stop 7b gap 8: the device's held staff code (sessionStorage; only the turn screen imports it).
        `${UI}/hooks/useTurnHold.ts`,
        `${UI}/components/Stage.tsx`,
        `${UI}/components/stageChip.ts`,
        // Stop 2: the line row (turn/ and D69's fermentation/ import it).
        `${UI}/components/LineRow.tsx`,
        // Stop 3: the timers, the alarm, the bell and the wake lock (D69's fermentation screen reuses them).
        `${UI}/lib/{timers,alarmBell}.ts`,
        `${UI}/hooks/{useTurnTimers,useAlarm}.ts`,
        `${UI}/components/{AlarmBell,AlarmBanner}.tsx`,
        // D73 Stop 7d: a reading's gravity, and a row's reason brought into view (the Fermentation screen's lines too).
        `${UI}/components/GravityField.tsx`,
        `${UI}/lib/keepInView.ts`,
      ],
    },
    run: {
      specs: [
        `${T}/production/{d66-brew-turn,d66-readings,d66-yeast,d66-batch-page,d66-brew-entry,d72-carry-ins,d72-shell,d72-lines,d72-timers,d72-pitch-flow,d72-finished,d72-stop7b,d73-turn-times,d73-entered-later,d73-stop7b-turn,d73-stop7d,d73-stop7e,d73-stop7f,d73-stop7g,d69-ferm-screen}.spec.ts`,
      ],
    },
    why: "the turn screen split into turn/ with three layouts, the stages, the targets table, the live refresh, and (Stop 3) the timers and the alarm; every D66 turn spec opens it. D69 Stop 2: the Fermentation screen reuses Stage, LineRow, the targets frame, the black boxes, CorrectDialog and the live refresh",
    source: 'D72',
  },
  {
    id: 'turn-hold-salts-and-brew-log-fit',
    kind: 'coupling',
    when: {
      paths: [
        `${UI}/lib/brewLogFit.ts`,
        `${UI}/pages/recipes/BrewLogPage.tsx`,
        `${API}/production/{batch_copy,turn_pitches}.ex`,
      ],
    },
    run: { specs: [`${T}/production/d72-stop7b.spec.ts`, `${T}/recipes/brew-log.spec.ts`] },
    why: "a not-started turn's salts read from the version, Link a source's linked by, and the Brew Log's split boxes and Hop cells (the name shortens, never the form); the device's held code is under the turn screen's coupling",
    source: 'D72 Stop 7b',
  },
  {
    id: 'turn-times-two-days',
    kind: 'coupling',
    when: {
      paths: [
        `${API}/production/{turn_times,turn_calc,brew_day,turn_sentences,turn_brew_log,brew_turn_reading}.ex`,
        `${CTL}/brew_day_controller.ex`,
      ],
    },
    run: { specs: [`${T}/production/{d73-turn-times,d73-entered-later,d73-stop7b-turn,d73-stop7d,d73-stop7e,d73-stop7f,d66-readings,d72-lines,d72-timers,d72-brew-log}.spec.ts`, `${T}/recipes/brew-log.spec.ts`] },
    why: "a turn's typed time falls on its brew date or the day after (readings and Added at), and On schedule saves a planned time: the turn screen, its timers and hop minutes, History, and the Brew Log's +1",
    source: 'D73 Stop 1',
  },
  {
    id: 'added-at-and-ibu-by-minutes',
    kind: 'coupling',
    when: { paths: [`${API}/production/{turn_calc,brew_day,brew_turn_check}.ex`] },
    run: { specs: [`${T}/production/{d72-lines,d72-timers,d73-entered-later,d73-stop7g,d66-brew-turn,d66-readings,d66-batch-page,d72-brew-log}.spec.ts`, `${T}/recipes/brew-log.spec.ts`] },
    why: "a check's Added at sets a boil hop's minutes, so its IBU on the turn's lines and targets, the batch page and the Brew Log; none on a turn entered later",
    source: 'D72; D73 Stop 2',
  },
  {
    id: 'brew-day-check-off',
    kind: 'coupling',
    when: {
      paths: [
        // The one check-off (hooks/useCheckOff.ts, an area file of these importers) and the flows it runs.
        `${UI}/hooks/useCheckOff.ts`,
        `${UI}/pages/production/Gantt/{flows,StepDialog}.tsx`,
        `${UI}/pages/production/Gantt/flowsContext.ts`,
        `${UI}/pages/batches/{BatchPageSections,turn/TurnScreen,turn/TurnHeader}.tsx`,
      ],
    },
    run: {
      specs: [
        `${T}/production/{d72-pitch-flow,d73-stop7g,steps,batches,d49-undo-retry,d50-brewhouse-device,pre-brew,d66-brew-turn,d66-batch-page}.spec.ts`,
        `${T}/tasks/task-board-linked.spec.ts`,
      ],
    },
    why: "the Gantt's brew-day check-off (early or late question, move prompt, Undo) is one hook the step dialog, the board, the turn screen's Check off now and the batch page all run; the last two on the brew date (D73 Stop 7g)",
    source: 'D72',
  },
  {
    id: 'planned-pitch-source',
    kind: 'coupling',
    when: {
      paths: [
        `${UI}/components/PlannedSourcePicker.tsx`,
        `${UI}/pages/batches/{BatchDetail,BatchFormDialog,BatchYeastSection,turn/TurnPitch}.tsx`,
        `${UI}/pages/production/Gantt/BatchDialog.tsx`,
        `${API}/production/planned_pitch.ex`,
      ],
    },
    // Stop 5: d47-qa-fixes M1 clicks a step date in the Gantt batch dialog; the field's height moved it (lead decision 4).
    run: { specs: [`${T}/production/{d72-pitch-flow,d66-yeast,d66-batch-page,d66-batch-form,d66-batch-dialog,d47-qa-fixes,d69-yeast}.spec.ts`, `${T}/recipes/brew-log.spec.ts`] },
    why: "one planned pitch source, picked in one picker on the batch page, Edit Batch, the Gantt batch dialog and the Post Boil line, gives the one pitch weight everywhere; the dialog's layout must not move under a click",
    source: 'D72',
  },
  {
    id: 'finished-turn-edit',
    kind: 'coupling',
    when: {
      paths: [
        `${UI}/pages/batches/turn/{TurnHeader,TurnScreen}.tsx`,
        `${UI}/pages/batches/turn/stages.ts`,
        `${UI}/components/Stage.tsx`,
        `${API}/production/brew_day.ex`,
        `${CTL}/brew_day_controller.ex`,
      ],
    },
    run: { specs: [`${T}/production/{d72-finished,d66-brew-turn,d66-readings}.spec.ts`] },
    why: "the finished turn (Brewed …, stage tags, Turn 2 → / Batch page) and Edit, whose corrections go through D66's correct route (a staff code per correction on the device)",
    source: 'D72',
  },
  {
    id: 'undo-start-no-record',
    kind: 'coupling',
    when: { paths: [`${API}/production/{brew_day,turn_sentences}.ex`] },
    run: { specs: [`${T}/production/{d72-pitch-flow,d66-brew-turn,d50-brewhouse-device}.spec.ts`] },
    why: "Undo start puts back the No brew record marks its Start cleared, so a batch's clean-up (un-check Brew day, delete) works in either order",
    source: 'D72',
  },
  {
    id: 'turn-also-here',
    kind: 'coupling',
    when: { paths: [`${API}/production/turn_presence.ex`] },
    run: { specs: [`${T}/production/d72-shell.spec.ts`] },
    why: '"also here" on the turn screen: the turn GET records each reader for 60 s',
    source: 'D72',
  },
  {
    id: 'brew-entry-points',
    kind: 'coupling',
    when: {
      paths: [
        // App.tsx (the nav), hooks/useOpenBrew.ts and lib/brewDay.ts stay shared.
        `${UI}/pages/brewery/{BrewCard,BreweryDashboard}.tsx`,
        `${UI}/pages/tasks/TaskCard.tsx`,
        `${UI}/pages/production/Gantt/BatchDialog.tsx`,
        `${UI}/pages/batches/{BatchesList,turn/TurnScreen}.tsx`,
        `${API}/production/brew_queue.ex`,
        `${CTL}/{brew_day,batch}_controller.ex`,
      ],
    },
    run: { specs: [`${T}/production/d66-brew-entry.spec.ts`, `${T}/production/d66-brew-turn.spec.ts`] },
    why: "the ways into brew day added at the gate (spec §5.1): Brewery → Batches, the Brew buttons on the Gantt batch dialog and the board's brew-day card (± 1 day), the Dashboard's Brew card, the batch-page links, for people and the brewhouse device",
    source: 'D66 Stop 6 (at the gate, Matt)',
  },

  // ── Areas: app code → the specs that exercise it ────────────────────────
  {
    id: 'area-brew-day',
    kind: 'area',
    when: { paths: BREW_DAY_CODE },
    run: {
      specs: [
        `${T}/production/d{66,67,69,72,73}-*.spec.ts`,
        `${T}/recipes/brew-log.spec.ts`,
        `${T}/ingredients/{lots,d64,d64-stop2,d67-planned-need}.spec.ts`,
        `${T}/tasks/{task-board-linked,task-board-d69-warnings}.spec.ts`,
      ],
    },
    why: "the turn, the batch page and the Fermentation screen: a check moves stock (the lot's page, the brinks, planned need, the board's Short cards) and checks its step off (the board's linked task); a turn prints on the Brew Log",
    source: 'D66, D69, D72; D73 Stop 1b',
  },
  {
    id: 'area-production',
    kind: 'area',
    when: {
      paths: PRODUCTION_CODE,
    },
    run: { projects: ['production'], specs: [`${T}/devices/brewhouse_show_planned.spec.ts`] },
    why: 'the production schedule and setup; tanks, phases, step types and templates are shared lists and a reorder names every active row (D71: parallel, each worker as its own copies; tests read their own rows; the tank order under withTankOrderLock; P13 in production-solo)',
    source: 'D46–D50 (playwright.config.ts production comment); D71 Stop 5',
  },
  {
    id: 'area-task-boards',
    kind: 'area',
    when: {
      paths: [...TASK_BOARD_CODE, `${UI}/pages/brewery/{BreweryDashboard,TodaysTasksCard}.tsx`],
    },
    run: { projects: ['brewery-board'] },
    why: 'department task boards, one shared board each (D71: parallel, each worker as its own copies; "Move all to today" and the other whole-list tests in brewery-solo, coupled; the Daily card under BREWERY_DAILY)',
    source: 'D38–D42, D53 (playwright.config.ts brewery-board comment); D71 Stop 5',
  },
  {
    id: 'area-idea-boards',
    kind: 'area',
    when: { paths: IDEA_BOARD_CODE },
    run: { projects: ['idea-boards'] },
    why: "Idea Boards are shared, and a list's position counts every list on its board",
    source: 'D53 (playwright.config.ts idea-boards comment)',
  },
  {
    id: 'area-ingredients',
    kind: 'area',
    when: {
      paths: INGREDIENTS_CODE,
    },
    run: { projects: ['ingredients'] },
    why: 'the ingredient library, lots, purchasing, contracts and totals; the packs/lb toggle is per account',
    source: 'D60–D65 (playwright.config.ts ingredients comment)',
  },
  {
    id: 'area-recipes',
    kind: 'area',
    when: {
      paths: RECIPES_CODE,
    },
    run: { projects: ['recipes'] },
    why: 'the recipe editor, versions and the Brew Log',
    source: 'D68',
  },
  {
    id: 'area-brands-and-batches',
    kind: 'area',
    when: {
      paths: [
        `${API}/brewing.ex`,
        `${API}/brewing/{brand,brand_category,batch,brew_turn,ranges}.ex`,
        `${API}/formulas/**`,
        `${CTL}/{brand_controller,brand_category_controller,batch_controller,formula_controller}.ex`,
        `${UI}/pages/brands/**`,
      ],
    },
    run: {
      projects: ['production', 'ingredients', 'recipes'],
      // D72 Stop 6e: the brand's Effective OG target (dialog, page, recipe summary).
      specs: [`${T}/brewery/{brand-ranges,route_gating}.spec.ts`, `${T}/production/d72-brew-log.spec.ts`],
    },
    why: "brands and the batch record: production batches, recipes (brand categories and targets) and the yeast/ingredient batch pages use them; range checks on every brewing number. The batch pages are area-brew-day's",
    source: 'D47, D51, D64, D68 (the specs that read /brands and /batches); D73 Stop 1b',
  },
  {
    id: 'area-scheduling',
    kind: 'area',
    when: {
      paths: [
        `${API}/{scheduling,availability,calendar_feeds}.ex`,
        `${API}/{scheduling,availability,calendar_feeds}/**`,
        `${CTL}/{shift,shift_template,schedule_template,schedule_event,position,roster,calendar,calendar_feed,availability}_controller.ex`,
        `${UI}/pages/schedule/**`,
        `${UI}/pages/availability/**`,
        `${UI}/lib/{conflicts,positions}.ts`, // area files
      ],
    },
    run: {
      projects: ['brewery-board', 'timeoff'],
      specs: [
        `${T}/scheduler/**/*.spec.ts`,
        `${T}/ui/{schedule,position-menu,d52,layout}.spec.ts`,
        `${T}/devices/availability_errors.spec.ts`,
      ],
    },
    why: "the Scheduler and View Schedule; the boards' day header shows the published schedule; time off is reviewed from the Scheduler",
    source: 'D11–D17, D25, D32, D38 (board schedule header), D44',
  },
  {
    id: 'area-time-off',
    kind: 'area',
    when: { paths: [`${API}/time_off.ex`, `${API}/time_off/**`, `${CTL}/time_off_controller.ex`, `${UI}/pages/timeoff/**`] },
    run: {
      projects: ['timeoff'],
      specs: [`${T}/scheduler/time_off_*.spec.ts`, `${T}/brewery/task-board-header.spec.ts`],
    },
    why: 'time off requests; badge counts are every pending request a person sees (one worker)',
    source: 'D16, D44 (playwright.config.ts timeoff comment)',
  },
  {
    id: 'area-taproom',
    kind: 'area',
    when: { paths: [`${API}/beer_board.ex`, `${API}/beer_board/**`, `${CTL}/beer_board*_controller.ex`, `${UI}/pages/taproom/**`, `${UI}/lib/beerBoard.ts`] },
    run: { specs: [`${T}/taproom/*.spec.ts`] },
    why: 'the Buy-a-Beer board and its tablet',
    source: 'D37',
  },
  {
    id: 'area-devices',
    kind: 'area',
    when: { paths: [`${API}/devices.ex`, `${API}/devices/**`, `${CTL}/{device_controller,device_token_controller}.ex`, `${UI}/pages/devices/**`] },
    run: { specs: [`${T}/devices/*.spec.ts`] },
    why: 'shared devices: pairing, tokens, the read-only tablet',
    source: 'D33, D54, D55',
  },
  {
    id: 'area-messaging',
    kind: 'area',
    when: { paths: [`${API}/messaging.ex`, `${API}/messaging/**`, `${CTL}/message_controller.ex`, `${UI}/pages/messages/**`, `${UI}/lib/channels.ts`] },
    run: { projects: ['owners'], specs: [`${T}/messaging/*.spec.ts`] },
    why: 'team channels; the Owners channel is checked by the owners specs',
    source: 'D23, D59',
  },
  {
    id: 'area-notifications',
    kind: 'area',
    when: {
      paths: [
        `${API}/{notifications,reminders,mailer,mailer_noop}.ex`,
        `${API}/{notifications,reminders}/**`,
        `${CTL}/{notification_controller,notification_preference_controller,push_controller}.ex`,
      ],
    },
    run: {
      projects: ['timeoff', 'owners'],
      specs: [
        `${T}/ui/notification-prefs.spec.ts`,
        `${T}/brewery/task-board-tasks.spec.ts`,
        `${T}/scheduler/{events_manager,calendar_feed_rotation}.spec.ts`,
      ],
    },
    why: 'notifications and reminders; these are the specs that read /api/notifications (reminders have no Playwright spec)',
    source: 'D18, D21, D22 (specs found by grep, 2026-12-03)',
  },
  {
    id: 'area-people',
    kind: 'area',
    when: {
      paths: [
        `${CTL}/{user_controller,membership_controller,department_controller,owner_activity_controller}.ex`,
        `${UI}/pages/users/**`,
        `${UI}/pages/activity/**`,
        `${UI}/pages/profile/**`,
        `${UI}/lib/{activity,userRoles}.ts`, // area files
      ],
    },
    run: {
      projects: ['d58', 'owners'],
      specs: [`${T}/auth/*.spec.ts`, `${T}/taproom/staff-codes.spec.ts`, `${T}/devices/shared_devices_admin.spec.ts`, `${T}/ui/theme.spec.ts`],
    },
    why: 'Users & Roles, departments, profile and owner activity; d58 covers who manages whom',
    source: 'D10, D34, D58, D59',
  },
  {
    id: 'area-home-and-not-found',
    kind: 'area',
    when: { paths: [`${UI}/pages/{Home,NotFound}.tsx`] },
    run: { specs: [`${T}/ui/layout.spec.ts`, `${T}/devices/unknown_url.spec.ts`, 'rockcut-ui/tests/smoke/*.spec.ts'] },
    why: 'the landing page and "not found" pages',
    source: 'D26, D55',
  },
  {
    id: 'area-service-worker',
    kind: 'area',
    when: { paths: [`${UI}/sw.ts`, `${UI}/lib/swNavigation.ts`] },
    run: { projects: ['pwa-update'], specs: [`${T}/devices/sw_navigation.spec.ts`] },
    why: 'the service worker; pwa-update runs only with PWA_UPDATE=1',
    source: 'D19, D45',
  },
]


// ── Known flakes (Matt, 2026-12-03) ─────────────────────────────────────────
// Not recorded, with why: T9 (`brewery/recipe_sort_order`, D63; its spec went
// in D68 9748523 and the wait race was fixed in D68 Stop 0); O9 (owners, cause
// found and fixed: `settingsMenu.ts` `choiceOptions` waits, COVERAGE.md 5911);
// S183 (fixed, 258ea0f). S185, P4 and P79–P82 (handoffs 2026-11-19, 2026-11-23)
// can't be pinned to one test: the IDs name several specs or none.
// D74 (48 at the start, 63 after Stop 2, 56 after Stop 5, 35 after Stop 8). Stop 8 took
// out what D74 fixed: S123 (Stop 5), M5 (Stop 6d's one retry on a dropped
// connection) and the 23 turn-screen "DEV load" entries (d66-readings, d66-yeast,
// d72-*): Stop 3 found the turn page's ~600 queries were the load, Stop 4 cut them,
// and none failed at 2 workers on DEV after it. "DEV load" is the wait for the
// API's one database connection (Stop 3). Failures seen only at 3 workers (Stop 7)
// aren't listed: the DEV gate runs at 2.
export const KNOWN_FLAKES: Flake[] = [
  {
    spec: `${T}/brewery/task-board-phone.spec.ts`,
    line: 573,
    dependsOn: 'touch drag',
    source: 'D68 local final run; 5911; fails every time on DEV with planned batches on today (DEV 2026-12-06); D71',
    note: "S73's touch-drag timing (passed alone). Not D64's S73 failure: that was a real regression ([SEED] yeast tasks on the board, fix 70b8944). D74: not seen in its 9 full local and 5 full DEV runs; S74 (Stop 5) had another cause, the board's length",
  },
  {
    spec: `${T}/d58/managers.spec.ts`,
    dependsOn: 'DEV load',
    source: '5911 (D64 DEV "managers 12/13"); D68 DEV; D70 DEV run 1 (gaps 12, 13 at line 165: password changes 4.6–5.1 s, the 30 s timeout; passed on retry)',
    note: 'the record names the file, not one test; passed alone. D74: not seen in DEV gates 1–3 (2 workers) or the 3-worker trial; likely S123\'s cause (Stop 5): a password hash takes about 2.6 s on DEV',
  },
  {
    spec: `${T}/owners/owner.spec.ts`,
    line: 287,
    dependsOn: 'DEV load',
    source: 'D68 DEV run; 5911',
    note: 'O13: passed alone. D74: not seen in DEV gates 1–3 (2 workers) or the 3-worker trial',
  },
  {
    spec: `${T}/ingredients/refusals.spec.ts`,
    line: 38,
    dependsOn: 'DEV load',
    source: 'D68 DEV run; 5911',
    note: 'R2: the record says "R2" and two specs have one; recorded on both. D74: not seen in DEV gates 1–3 (2 workers) or the 3-worker trial',
  },
  {
    spec: `${T}/production/d48-fix-cycle-3.spec.ts`,
    title: 'R2',
    dependsOn: 'DEV load',
    source: 'D68 DEV run; 5911',
    note: 'R2: the record says "R2" and two specs have one; recorded on both. D74: not seen in DEV gates 1–3 (2 workers) or the 3-worker trial',
  },
  {
    spec: `${T}/ingredients/d63-fix-2.spec.ts`,
    line: 76,
    dependsOn: 'DEV load',
    source: 'D63 DEV run; 5911',
    note: '"an offer": still fails now and then on DEV. D74: not seen in DEV gates 1–3 (2 workers) or the 3-worker trial',
  },
  {
    spec: `${T}/ingredients/d63-stop-2.spec.ts`,
    dependsOn: 'DEV load',
    source: 'D63 DEV run; 5911',
    note: 'timed out on DEV; 18 of 18 with a longer limit (D68 Stop 0 cleanup limit). D74: not seen in DEV gates 1–3 (2 workers) or the 3-worker trial',
  },
  {
    spec: `${T}/production/steps.spec.ts`,
    line: 53,
    dependsOn: 'DEV load',
    source: 'D63 DEV run; 5911',
    note: "P26: 5 of 5 rested; its wait fixed in D68 Stop 0. D74: not seen in DEV gates 1–3 (2 workers) or the 3-worker trial",
  },
  {
    spec: `${T}/ingredients/d65-stop2.spec.ts`,
    line: 181,
    dependsOn: 'DEV load',
    source: 'D65 DEV run (db7595e); 5911',
    note: 'one of the three long D65 tests timed out (the record doesn\'t say which); test.slow() added, 5e7029f. D74: not seen in DEV gates 1–3 (2 workers) or the 3-worker trial',
  },
  {
    spec: `${T}/ingredients/d65-stop2.spec.ts`,
    line: 299,
    dependsOn: 'DEV load',
    source: 'D65 DEV run (db7595e); 5911',
    note: 'as above. D74: not seen in DEV gates 1–3 (2 workers) or the 3-worker trial',
  },
  {
    spec: `${T}/ingredients/d65.spec.ts`,
    line: 70,
    dependsOn: 'DEV load',
    source: 'D65 DEV run (db7595e); 5911',
    note: 'as above. D74: not seen in DEV gates 1–3 (2 workers) or the 3-worker trial',
  },
  {
    spec: `${T}/tasks/task-board-d56.spec.ts`,
    line: 103,
    dependsOn: 'timing',
    source: '5911 (2026-11-17 handoff)',
    note: 'S19: the click-then-reload race pattern. D74: not seen in DEV gates 1–3 (2 workers) or the 3-worker trial; not looked into in D74',
  },
  {
    spec: `${T}/production/d48-fix-cycle-1.spec.ts`,
    title: 'a phone',
    dependsOn: 'shared data',
    source: '5911 (2026-11-23 handoff)',
    note: 'phone scroll fails with leftover QA batches, passes after a reseed (cause not proven). D74: not seen in DEV gates 1–3 (2 workers) or the 3-worker trial',
  },
  {
    spec: `${T}/production/d49-undo-retry.spec.ts`,
    line: 34,
    dependsOn: 'DEV load',
    source: 'D70 DEV run 1 (20261204-105207, API 1 shared CPU, 512 MB); 5911',
    note: 'BB1: failed twice; 2–5 s API writes, 23 s before the Gantt opened, then the 30 s timeout; the 422 un-check was the cleanup running beside the timed-out test, not the test\'s own un-check (200). Passed in run 2. D74: not seen in DEV gates 1–3 (2 workers) or the 3-worker trial',
  },
  {
    spec: `${T}/taproom/staff-codes.spec.ts`,
    line: 174,
    dependsOn: 'DEV load',
    source: 'D70 DEV run 1 (20261204-105207, API 1 shared CPU, 512 MB); 5911',
    note: 'S48: Save waits on PUT memberships (4.1 s) and the staff code, past the 5 s wait; passed on retry. D74: not seen in DEV gates 1–3 (2 workers) or the 3-worker trial',
  },
  {
    spec: `${T}/recipes/brands-settings.spec.ts`,
    line: 83,
    dependsOn: 'DEV load',
    source: 'D70 DEV run 1 (20261204-105207, API 1 shared CPU, 512 MB); 5911',
    note: 'failed twice: the Brew Log waits on /api/me (2.3 s), then the recipe (2.7 s), then brew_log, past 5 s; passed alone (run 1b). D74: not seen in DEV gates 1–3 (2 workers) or the 3-worker trial',
  },
  {
    spec: `${T}/recipes/brew-log.spec.ts`,
    line: 65,
    dependsOn: 'DEV load',
    source: 'D70 DEV run 1 (20261204-105207, API 1 shared CPU, 512 MB); 5911',
    note: 'failed twice: recipe_versions 3.4 s, then the Brew Log chain past 5 s; passed alone (run 1b) and in run 2. D74: not seen in DEV gates 1–3 (2 workers) or the 3-worker trial',
  },
  {
    spec: `${T}/recipes/brew-log.spec.ts`,
    line: 163,
    dependsOn: 'DEV load',
    source: 'D70 DEV run 1 (20261204-105207, API 1 shared CPU, 512 MB); 5911',
    note: 'the Brew Log chain (/api/me 1.5 s, recipe 1.4 s, brew_log) past 5 s; passed on retry. D74: not seen in DEV gates 1–3 (2 workers) or the 3-worker trial',
  },
  {
    spec: `${T}/recipes/brew-log.spec.ts`,
    line: 173,
    dependsOn: 'DEV load',
    source: 'D70 DEV run 1 (20261204-105207, API 1 shared CPU, 512 MB); 5911',
    note: 'failed twice: adding a line took 7.4 s, past the 5 s "Saved" wait; passed alone (run 1b) and in run 2. D74: not seen in DEV gates 1–3 (2 workers) or the 3-worker trial',
  },
  {
    spec: `${T}/recipes/brew-log.spec.ts`,
    line: 222,
    dependsOn: 'DEV load',
    source: 'D70 DEV run 1 (20261204-105207, API 1 shared CPU, 512 MB); 5911',
    note: 'the Brew Log chain (/api/me 2.8 s, then the recipe) past 5 s; passed on retry. D74: not seen in DEV gates 1–3 (2 workers) or the 3-worker trial',
  },
  {
    spec: `${T}/recipes/carry-ins.spec.ts`,
    line: 18,
    dependsOn: 'DEV load',
    source: 'D70 DEV run 1 (20261204-105207, API 1 shared CPU, 512 MB); 5911',
    note: 'PATCH of the version 5.05 s, past the 5 s "Saved" wait; passed on retry. D74: not seen in DEV gates 1–3 (2 workers) or the 3-worker trial',
  },
  {
    spec: `${T}/recipes/editor.spec.ts`,
    line: 43,
    dependsOn: 'DEV load',
    source: 'D70 DEV run 1 (20261204-105207, API 1 shared CPU, 512 MB); 5911',
    note: 'failed twice: 500s from DEV at 19:06:20–24Z (a line PATCH and the product reads), then a reload past 5 s; passed alone (run 1b) and in run 2. D74: not seen in DEV gates 1–3 (2 workers) or the 3-worker trial',
  },
  {
    spec: `${T}/recipes/editor.spec.ts`,
    line: 106,
    dependsOn: 'DEV load',
    source: 'D70 DEV run 1 (20261204-105207, API 1 shared CPU, 512 MB); 5911',
    note: 'a line PATCH still going at 5 s; passed on retry. D74: not seen in DEV gates 1–3 (2 workers) or the 3-worker trial',
  },
  {
    spec: `${T}/recipes/editor.spec.ts`,
    line: 139,
    dependsOn: 'DEV load',
    source: 'D70 DEV run 1 (20261204-105207, API 1 shared CPU, 512 MB); D70 DEV run 2 (20261204-160523, API shared-cpu-2x, 2 GB); 5911',
    note: 'run 1 failed twice (the yield PATCH still going at 5 s); run 2 flaky: Scale saves each line in turn (5 PATCHes, 0.2–1.8 s each), past the 5 s "Saved" wait. Passed alone (run 1b). D74: not seen in DEV gates 1–3 (2 workers) or the 3-worker trial',
  },
  {
    spec: `${T}/recipes/editor.spec.ts`,
    line: 186,
    dependsOn: 'DEV load',
    source: 'D70 DEV run 1 (20261204-105207, API 1 shared CPU, 512 MB); 5911',
    note: 'the line DELETE still going at 5 s (ingredient_categories 4.8 s); passed on retry. D74: not seen in DEV gates 1–3 (2 workers) or the 3-worker trial',
  },
  {
    spec: `${T}/production/d69-readings.spec.ts`,
    line: 265,
    dependsOn: 'DEV load',
    source: 'D69 DEV run (20261226-113732, API shared-cpu-2x, 2 GB, 2 workers); 5911',
    note: 'Gravity check; FG check Pass offers Set FG…: flaky (passed on retry) under 2-worker DEV load; passed alone (--workers=1 --retries=0). D74: the step still "due" at 5 s in the DEV production run (2 workers, 2026-12-29) and failed at 3 workers (Stop 7); gate 2\'s failure was a dropped connection (Stop 6d). The Fermentation page wasn\'t in Stop 4\'s fix',
  },
  {
    spec: `${T}/tasks/task-board-linked.spec.ts`,
    line: 239,
    dependsOn: 'DEV load',
    source: 'D69 DEV run (20261226-113732, API shared-cpu-2x, 2 GB, 2 workers); 5911',
    note: 'P99, P100: Delete takes it off the task list: failed on the run and its retry under 2-worker DEV load; passed alone (--workers=1 --retries=0). D74: passed DEV gates 1–3 (2 workers), failed at 3 workers (Stop 7)',
  },
  {
    spec: `${T}/production/d69-ferm-screen.spec.ts`,
    line: 333,
    dependsOn: 'DEV load',
    source: '7268 (v2026.12.27-2 DEV gate, c1701d82); 5911',
    note: 'the Gantt PDH prompt → Fermentation screen: failed on the run and its retry (text not found) under 2-worker DEV load. D74: passed DEV gates 1–3 (2 workers), failed at 3 workers (Stop 7). The Fermentation page wasn\'t in Stop 4\'s fix',
  },
  {
    spec: `${T}/production/d69-ferm-screen.spec.ts`,
    line: 387,
    dependsOn: 'DEV load',
    source: '7268 (v2026.12.27-2 DEV gate, c1701d82); 5911',
    note: 'staff codes on the Fermentation screen: flaky (passed on retry; text not found) under 2-worker DEV load. D74: gate 2\'s flaky try was a dropped connection (Stop 6d); passed gates 1 and 3, failed at 3 workers (Stop 7). The Fermentation page wasn\'t in Stop 4\'s fix',
  },
  {
    spec: `${T}/tasks/task-board-follow-ups.spec.ts`,
    line: 336,
    dependsOn: 'DEV load',
    source: '7268 (v2026.12.27-2 DEV gate, c1701d82); 5911',
    note: 'S131/S132 Ends wording: flaky (passed on retry; 34 s test timeout) under 2-worker DEV load. D74: passed DEV gates 1–3 (2 workers), failed at 3 workers (Stop 7)',
  },
  {
    spec: `${T}/ingredients/d64.spec.ts`,
    line: 80,
    dependsOn: 'DEV load',
    source: '7268 (v2026.12.27-2 DEV gate, c1701d82); 5911',
    note: 'the seeded strains in bricks: flaky (passed on retry; text not found) under 2-worker DEV load. D74: not seen in DEV gates 1–3 (2 workers) or the 3-worker trial',
  },
  {
    spec: `${T}/production/d67-fixes.spec.ts`,
    line: 140,
    dependsOn: 'DEV load',
    source: 'D74 DEV gate 3 (20261230-205423, 162eaa24, 2 workers)',
    note: 'Use a substitute: the Need line not there at 5 s; the first try\'s GET …/need took 6.2 s, 5.5 s of it queued, during the pitch_sources burst. Passed on retry',
  },
  {
    spec: `${T}/production/d69-readings.spec.ts`,
    line: 180,
    dependsOn: 'DEV load',
    source: 'D74 DEV gate 3 (20261230-205423, 162eaa24, 2 workers)',
    note: 'readings: the reading dialog still open at 5 s; its PATCH took 2.5 s (1.8 s queued), then the Fermentation read 5.6 s (3.7 s queued). Passed on retry',
  },
  {
    spec: `${T}/ingredients/d63-stop-1.spec.ts`,
    line: 116,
    dependsOn: 'clock or date',
    source: 'D74 DEV gate 3 (20261230-205423, 162eaa24, 2 workers)',
    note: 'a test bug: Playwright trims not.toContainText(\' lb\') to \'lb\', and the [TEST-TEMP] name\'s Date.now() base-36 suffix (myb4lb6bmuta) held \'lb\'; the dialog said g. Passed on retry. Fix the check (D74 Stop 8 changes no tests)',
  },
  {
    spec: `${T}/production/d69-ferm-screen.spec.ts`,
    line: 205,
    dependsOn: 'DEV load',
    source: 'D74 DEV production run (20261229-225430, 83d2d32a, 2 workers)',
    note: 'additions: the Correct dialog still open at 5 s on the run and its retry (as :196); no timing report for that run. Flaky at 3 workers (Stop 7)',
  },
]

// ── Shared state a spec changes and puts back (D70 Stop 3, spec §3.3, §3.12) ──
// Each spec whose tests change shared (not [TEST-TEMP]) state, and how a failed
// attempt is undone before a DEV retry: (b) restored per test (afterEach or
// try/finally), (c) a serial group, which Playwright 1.63 reruns as a whole
// after the group's afterAll (checked in Stop 3). Not KNOWN_FLAKES: a failure
// here is a real failure. The other 68 spec files with an afterAll only remove
// their own [TEST-TEMP] rows, or set what each test needs in beforeEach (a).
export type SharedState = {
  spec: string
  /**
   * b: put back per test; c: a serial group; expires: not put back, it runs out by itself;
   * reads: changes nothing, but reads a value other workers' tests change (D70 Stop 5);
   * lock: takes turns with the other specs that change it, across workers (D71 Stop 3).
   */
  outcome: 'b' | 'c' | 'expires' | 'reads' | 'lock'
  dependsOn: 'shared data' | 'order'
  /** What the spec changes. */
  what: string
  /** Where it's put back. */
  restore: string
  source: string
}

export const SHARED_STATE: SharedState[] = [
  {
    spec: `${T}/owners/owner.spec.ts`,
    outcome: 'b',
    dependsOn: 'shared data',
    what: "O2 puts office1 in Owners (other owners files assert office1 isn't)",
    restore: "the O2 group's afterEach (was afterAll, D70 Stop 3)",
    source: 'D59; D70 Stop 3',
  },
  {
    spec: `${T}/d58/settings.spec.ts`,
    outcome: 'b',
    dependsOn: 'shared data',
    what: "the personas' board settings (brewer1, bartender1, owner, breweryMgr, both tablets)",
    restore: 'resetBoardSettingsAroundEach(), and afterAll',
    source: 'D58',
  },
  {
    spec: `${T}/brewery/task-board-hide-shifts.spec.ts`,
    outcome: 'b',
    dependsOn: 'shared data',
    what: "Hide shifts in the Taproom tablet's board settings (brewer1's is the worker's own copy since D71)",
    restore: 'resetBoardSettingsAroundEach()',
    source: 'D45, D58; D71 Stop 3',
  },
  {
    spec: `${T}/recipes/brands-settings.spec.ts`,
    outcome: 'b',
    dependsOn: 'shared data',
    what: "the IBU equation (Brewery settings), Ale's knockout, [SEED] brand attenuation and knockout",
    restore: 'afterEach runs the restores each test registers before its change',
    source: 'D68 Stop 3',
  },
  {
    spec: `${T}/recipes/d67-additions.spec.ts`,
    outcome: 'b',
    dependsOn: 'shared data',
    what: 'the First Wort factor (Brewery settings)',
    restore: 'the factor test registers setFactor(1.1) in afterEach before its change',
    source: 'D67 Stop 1',
  },
  {
    spec: `${T}/ingredients-solo/d67-locations.spec.ts`,
    outcome: 'b',
    dependsOn: 'shared data',
    what: 'the Ready to use settings (one set for the brewery), the Locations list ([TEST-TEMP] locations), and brewer1\'s packs/total (lb); Stop 5\'s RF1–RF3 change Ready to use (Hops lead time, Grains unticked, a [TEST-TEMP] Cold room ticked) to see the not_ready_to_use flag',
    restore: "R1's and RF1–RF3's afterEach put the Ready to use rows they read back (RF2 also deactivates its location after moving its stock out); L5's afterAll deactivates its location (setup deletes it); afterAll puts brewer1's quantity display back on packs (as brewer.spec does). Since 6711 it is in `ingredients-solo` (one worker, alone, after `production` and `ingredients`), so no other worker reads the changed settings",
    source: 'D67 Stop 3, Stop 5',
  },
  {
    spec: `${T}/ingredients/d67-planned-need.spec.ts`,
    outcome: 'b',
    dependsOn: 'shared data',
    what: "brewer1's packs/total (lb)",
    restore: "afterAll puts brewer1's quantity display back on packs (as brewer.spec and d67-locations do); its products, lots, recipes and batches are its own [TEST-TEMP] ones",
    source: 'D67 Stop 4',
  },
  {
    spec: `${T}/ingredients-solo/d63-stop-3.spec.ts`,
    outcome: 'b',
    dependsOn: 'shared data',
    what: 'the one Brewery settings row',
    restore: 'beforeEach and afterEach save the starting values',
    source: 'D63 Stop 3, D68',
  },
  {
    spec: `${T}/ingredients-solo/d73-abv-tolerance.spec.ts`,
    outcome: 'b',
    dependsOn: 'shared data',
    what: 'the Listed ABV tolerance (the one Brewery settings row)',
    restore: 'beforeEach and afterEach save 0.3; its batch and brand are its own [TEST-TEMP] ones',
    source: 'D73 Stop 4',
  },
  {
    spec: `${T}/taproom/beer-board-replace.spec.ts`,
    outcome: 'c',
    dependsOn: 'shared data',
    what: 'Import → Replace clears the whole Buy-a-Beer board',
    restore: 'serial; each test snapshots the board in beforeEach and replaces it back in afterEach',
    source: 'D37',
  },
  {
    spec: `${T}/ui/position-menu.spec.ts`,
    outcome: 'c',
    dependsOn: 'shared data',
    what: "the owner's color mode",
    restore: 'serial; afterAll sets it back to light',
    source: 'D43',
  },
  {
    spec: `${T}/ui/schedule.spec.ts`,
    outcome: 'c',
    dependsOn: 'shared data',
    what: 'S160–S161 Move mode: the roster order',
    restore: 'serial group; beforeAll saves the order, afterAll puts it back',
    source: 'D43',
  },
  {
    spec: `${T}/ui/task-board-ui.spec.ts`,
    outcome: 'c',
    dependsOn: 'shared data',
    what: "the Daily card's ticks today and yesterday (breweryMgr's color mode is the worker's own copy's since D71)",
    restore: "serial group holding BREWERY_DAILY (workerLock.ts) from its beforeAll to its afterAll; afterEach and afterAll put them back (the seed's ticks as the original people, apiAsOriginal)",
    source: 'D43; D71 Stop 3, Stop 5',
  },
  {
    spec: `${T}/ui/theme.spec.ts`,
    outcome: 'c',
    dependsOn: 'shared data',
    what: "the owner's, a [TEST-TEMP] person's and the brewhouse tablet's color mode",
    restore: 'serial; beforeEach and afterAll set light',
    source: 'D43',
  },
  {
    spec: `${T}/taproom/beer-board-device.spec.ts`,
    outcome: 'expires',
    dependsOn: 'shared data',
    what: "S9's wrong code counts toward the Taproom tablet's lockout (5 wrong codes in 10 min, StaffCodes.RateLimiter, kept in the API's memory); a retry adds another",
    restore: 'none: no API resets it; the count runs out after 10 minutes',
    source: 'D37; D70 Stop 3 and 4',
  },
  // D71 Stop 3 resolved and removed: d49-task-list (brewer1's Show planned batches: the worker's
  // copy), task-board-linked (the same), batches P36–P39 (the suggestion against the check-off
  // preview the prompt used), d49-pencilled P131 (the chip against the schedule the page drew).
  {
    spec: `${T}/production/tanks.spec.ts`,
    outcome: 'lock',
    dependsOn: 'order',
    what: 'P2 reorders the active tanks (a reorder saves the whole list, so two at once undo each other); its tank is first until it retires it',
    restore: "withTankOrderLock() with followups-4650 item 10; the test retires its tank inside the lock (no order snapshot put back: it moves only its own tank). A save refused as stale (invalid_order) is retried from a fresh page",
    source: 'D71 Stop 3',
  },
  {
    spec: `${T}/production/followups-4650.spec.ts`,
    outcome: 'lock',
    dependsOn: 'order',
    what: 'item 10 moves its tank up one with the keyboard (a reorder saves the whole list)',
    restore: 'withTankOrderLock() with tanks.spec P2; retires its tank inside the lock; a stale save is retried',
    source: 'D71 Stop 3',
  },
  {
    spec: `${T}/production/batches.spec.ts`,
    outcome: 'lock',
    dependsOn: 'order',
    what: "P32 puts its two tanks at the top of the order (tanksFirst) so a mid-drag refetch can change no row above its target (other workers' rows above slid it from under the pointer: probes 1 and 2)",
    restore: 'withTankOrderLock() with tanks.spec P2 and followups-4650 item 10; retires both tanks (and its batch) inside the lock, which leaves the order as before',
    source: 'D71 Stop 3 (probe 2)',
  },
  // D71 Stop 5: the Brewery board's Daily card (items, order, the 12-item cap, each day's ticks)
  // is one per board; these change it or count it, and take turns across workers.
  ...[
    ['brewery/task-board-daily.spec.ts', 'every test: ticks today and past days, counts the card', 'lockBeforeEach / unlockAfterEach (after the restores)'],
    ['brewery/task-board-daily-items.spec.ts', 'every test: adds, reorders, renames, retires Daily items (up to the 12-item cap)', 'lockBeforeEach / unlockAfterEach (after the restores)'],
    ['tasks/task-board-follow-ups.spec.ts', 'the breweryMgr describe (S127, S128, S133, …): Daily items, the cap', 'lockBeforeEach / unlockAfterEach in the describe'],
    ['brewery/task-board-history.spec.ts', "S10: a Daily tick and untick, and the newest Daily History entries", 'withWorkerLock'],
    ['tasks/task-board-tablets.spec.ts', 'S43: ticks Temps and Pressures on the brewhouse tablet', 'withWorkerLock'],
    ['tasks/task-board-dashboard.spec.ts', "S50: the Today's tasks card's Daily count", 'withWorkerLock'],
  ].map(([spec, what, how]): SharedState => ({
    spec: `${T}/${spec}`,
    outcome: 'lock',
    dependsOn: 'shared data',
    what,
    restore: `BREWERY_DAILY (tests/regression/workerLock.ts), ${how}; each test puts its own changes back`,
    source: 'D71 Stop 5',
  })),
  // D71 Stop 5 (probe 1): the brewhouse tablet is one shared device (its staff-code acting window
  // and its wrong-code limit); its tests take turns across workers.
  ...[
    ['brewery/task-board-d52.spec.ts', "the 'breweryDevice (a shared tablet)' describe"],
    ['brewery/task-board-multi-assignee.spec.ts', "the 'the brewhouse tablet' describe (S222, a staff code)"],
    ['tasks/task-board-d64-harvest.spec.ts', "the 'the brewhouse device' describe (staff codes, a refused code)"],
    ['tasks/task-board-linked.spec.ts', "the 'the brewhouse tablet' describe (a staff code)"],
    ['tasks/task-board-tablets.spec.ts', 'the brewhouse tablet describes: staff codes, the acting window, wrong codes (S45, S46)'],
  ].map(([spec, what]): SharedState => ({
    spec: `${T}/${spec}`,
    outcome: 'lock',
    dependsOn: 'shared data',
    what,
    restore: 'BREWERY_DEVICE (tests/regression/workerLock.ts), lockBeforeEach / unlockAfterEach in the describe',
    source: 'D71 Stop 5 (probe 1)',
  })),
  // D71 Stop 5 (probe 6): a persona that isn't copied per worker (owner, floater, bartender1, …) has
  // one set of board settings in every worker; resetBoardSettingsAroundEach holds them under a lock
  // keyed by the account's token from its beforeEach reset to its afterEach reset.
  ...[
    'tasks/task-board-departments.spec.ts',
    'tasks/task-board-follow-ups.spec.ts',
    'brewery/task-board-multi-assignee.spec.ts',
    'brewery/task-board-tasks.spec.ts',
    'brewery/task-board-phone.spec.ts',
    'brewery/task-board-range.spec.ts',
    'brewery/task-board-hide-shifts.spec.ts',
  ].map((spec): SharedState => ({
    spec: `${T}/${spec}`,
    outcome: 'lock',
    dependsOn: 'shared data',
    what: "the signed-in persona's board settings (S119 at phone width: owner's One day reset by S118's beforeEach in another worker)",
    restore: 'resetBoardSettingsAroundEach (tests/regression/boardSettings.ts): board-settings-<token hash> lock from its beforeEach to its afterEach, defaults put back at both ends',
    source: 'D71 Stop 5 (probe 6)',
  })),
  {
    spec: `${T}/brewery-solo/unfinished-and-future.spec.ts`,
    outcome: 'b',
    dependsOn: 'shared data',
    what: 'S20/S21 move every overdue task to today; S23h moves every overdue task away; S23i moves every Future task away',
    restore: 'afterEach (and the S20 describe) moves them back; runs alone: project brewery-solo, one worker, runner stage 7 (lead)',
    source: 'D71 Stop 5',
  },
]

/**
 * The KNOWN_FLAKES entry for a test, if any. D72: a 'DEV load' entry only
 * matches on a DEV run (`target`, E2E_TARGET), so a real local failure isn't
 * labelled a flake.
 */
export function knownFlake(spec: string, line: number, titlePath: string[], target = 'local'): Flake | undefined {
  return KNOWN_FLAKES.find(
    (f) =>
      f.spec === spec &&
      (f.dependsOn !== 'DEV load' || target === 'dev') &&
      (f.line !== undefined ? f.line === line : f.title !== undefined ? titlePath.some((t) => t.startsWith(f.title as string)) : true),
  )
}

// ── Glob matching (shared with scripts/e2e.mjs) ───────────────────────────
function expand(glob: string): string[] {
  const m = glob.match(/\{([^{}]*)\}/)
  if (!m || m.index === undefined) return [glob]
  const [head, tail] = [glob.slice(0, m.index), glob.slice(m.index + m[0].length)]
  return m[1].split(',').flatMap((alt) => expand(head + alt + tail))
}

function toRegExp(glob: string): RegExp {
  let re = ''
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i]
    if (c === '*' && glob[i + 1] === '*') {
      // `**/` = any folders (or none); `**` at the end = anything.
      if (glob[i + 2] === '/') {
        re += '(?:.*/)?'
        i += 2
      } else {
        re += '.*'
        i += 1
      }
    } else if (c === '*') re += '[^/]*'
    else if (c === '?') re += '[^/]'
    else re += c.replace(/[.+^${}()|[\]\\]/g, '\\$&')
  }
  return new RegExp(`^${re}$`)
}

const cache = new Map<string, RegExp[]>()
function hits(path: string, glob: string): boolean {
  let res = cache.get(glob)
  if (!res) cache.set(glob, (res = expand(glob).map(toRegExp)))
  return res.some((r) => r.test(path))
}
/** Does a glob match, and no `!glob` in the list (anywhere in it) take the path out? */
export function matches(path: string, globs: string[]): boolean {
  return globs.some((g) => !g.startsWith('!') && hits(path, g)) && !globs.some((g) => g.startsWith('!') && hits(path, g.slice(1)))
}

/** Every glob (each `{a,b}` alternative too) must match a file in the tree
 * (tracked, or new and not ignored). */
export function unmatchedGlobs(files: string[]): string[] {
  const all: [string, string][] = [
    ...SHARED.map((g) => ['SHARED', g] as [string, string]),
    ...NO_TESTS.map((g) => ['NO_TESTS', g] as [string, string]),
    ...TRACED.map((g) => ['TRACED', g] as [string, string]),
    ...MIGRATIONS.map((g) => ['MIGRATIONS', g] as [string, string]),
    ...OWN_DATA_SPECS.map((g) => ['OWN_DATA_SPECS', g] as [string, string]),
    ...ENTRIES.flatMap((e) => [...(e.when.paths || []), ...(e.run.specs || [])].map((g) => [e.id, g.replace(/^!/, '')] as [string, string])),
  ]
  const bad: string[] = []
  for (const [where, g] of all) {
    for (const alt of expand(g)) {
      const re = toRegExp(alt)
      if (!files.some((f) => re.test(f))) bad.push(`${where}: ${alt}${alt === g ? '' : ` (from ${g})`} matches no file`)
    }
  }
  return bad
}
