import { Suspense, useEffect, useRef, useState, type ReactNode } from 'react'
import { lazyPage } from './lib/lazyPage'
import { Routes, Route, Navigate, useParams, createRoutesFromChildren, matchRoutes } from 'react-router-dom'
import {
  Alert,
  AppBar,
  Badge,
  Box,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  Collapse,
  Drawer,
  IconButton,
  List,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Toolbar,
  Tooltip,
  Typography,
  Divider,
  Menu,
  MenuItem,
  ListSubheader,
  Snackbar,
  useMediaQuery,
  useTheme,
  alpha,
} from '@mui/material'
import MenuIcon from '@mui/icons-material/Menu'
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft'
import ExpandLess from '@mui/icons-material/ExpandLess'
import ExpandMore from '@mui/icons-material/ExpandMore'
import HomeIcon from '@mui/icons-material/HomeOutlined'
import DashboardIcon from '@mui/icons-material/DashboardOutlined'
import ChecklistIcon from '@mui/icons-material/ChecklistOutlined'
import ViewKanbanIcon from '@mui/icons-material/ViewKanbanOutlined'
import ScienceIcon from '@mui/icons-material/ScienceOutlined'
import RecipeIcon from '@mui/icons-material/MenuBookOutlined'
import PeopleIcon from '@mui/icons-material/PeopleOutlined'
import CalendarMonthIcon from '@mui/icons-material/CalendarMonthOutlined'
import EventBusyIcon from '@mui/icons-material/EventBusyOutlined'
import EventAvailableIcon from '@mui/icons-material/EventAvailableOutlined'
import ViewAgendaIcon from '@mui/icons-material/ViewAgendaOutlined'
import GridViewIcon from '@mui/icons-material/GridViewOutlined'
import SportsBarOutlinedIcon from '@mui/icons-material/SportsBarOutlined'
import BusinessIcon from '@mui/icons-material/BusinessOutlined'
import AdminPanelSettingsIcon from '@mui/icons-material/AdminPanelSettingsOutlined'
import ForumIcon from '@mui/icons-material/ForumOutlined'
import TuneIcon from '@mui/icons-material/TuneOutlined'
import BatchesIcon from '@mui/icons-material/ListAltOutlined'
import TagIcon from '@mui/icons-material/TagOutlined'
import HistoryIcon from '@mui/icons-material/HistoryOutlined'
import LogoutIcon from '@mui/icons-material/Logout'
import TabletIcon from '@mui/icons-material/TabletMacOutlined'
import AccountCircle from '@mui/icons-material/AccountCircle'
import PersonIcon from '@mui/icons-material/Person'
import { BarleyIcon, DeliveryVanIcon, FermenterIcon, FermentersIcon, GiftMugIcon } from './components/NavIcons'
import { PageTitleProvider, PageTitleSlot } from './components/PageTitle'
import Check from '@mui/icons-material/Check'
import { loadingNotice, watchSlowStart } from './lib/startup'
import { COLOR_MODES, type ColorMode } from './lib/colorMode'
import { useNavigate, useLocation, Link as RouterLink } from 'react-router-dom'
import Login from './pages/Login'
import ForcePasswordReset from './pages/auth/ForcePasswordReset'
const Profile = lazyPage(() => import('./pages/profile/Profile'))
import useAuth from './hooks/useAuth'
import useAuthStorageSync from './hooks/useAuthStorageSync'
import useReconnect from './hooks/useReconnect'
import { flushSignOuts } from './lib/device'
import { recheckServer } from './lib/api'
import parseApiError, { endSentence } from './lib/parseApiError'
import { realBoards } from './lib/tasks'
import { useApiQuery } from './hooks/useApiQuery'
import type { Channel, Department } from './lib/types'

// Pages
import Home from './pages/Home'
const BreweryDashboard = lazyPage(() => import('./pages/brewery/BreweryDashboard'))
const BrewerySettingsPage = lazyPage(() => import('./pages/brewery/BrewerySettingsPage'))
const GanttPage = lazyPage(() => import('./pages/production/Gantt/GanttPage'))
const TanksPage = lazyPage(() => import('./pages/production/TanksPage'))
const ListsPage = lazyPage(() => import('./pages/production/ListsPage'))
const TemplatesPage = lazyPage(() => import('./pages/production/TemplatesPage'))
const TemplateEditor = lazyPage(() => import('./pages/production/TemplateEditor'))
const OldTaskBoardRedirect = lazyPage(() => import('./pages/tasks/TaskBoardRoutes').then((m) => ({ default: m.OldTaskBoardRedirect })))
const TaskBoardPage = lazyPage(() => import('./pages/tasks/TaskBoardRoutes').then((m) => ({ default: m.TaskBoardPage })))
const TasksIndex = lazyPage(() => import('./pages/tasks/TaskBoardRoutes').then((m) => ({ default: m.TasksIndex })))
const IdeaBoardPage = lazyPage(() => import('./pages/ideas/IdeaBoardRoutes').then((m) => ({ default: m.IdeaBoardPage })))
const IdeasIndex = lazyPage(() => import('./pages/ideas/IdeaBoardRoutes').then((m) => ({ default: m.IdeasIndex })))
const BrandsList = lazyPage(() => import('./pages/brands/BrandsList'))
const BrandDetail = lazyPage(() => import('./pages/brands/BrandDetail'))
const RecipesPage = lazyPage(() => import('./pages/recipes/RecipesPage'))
const RecipeEditorPage = lazyPage(() => import('./pages/recipes/RecipeEditorPage'))
const BrewLogPage = lazyPage(() => import('./pages/recipes/BrewLogPage'))
const IngredientsList = lazyPage(() => import('./pages/ingredients/IngredientsList'))
const IngredientDetail = lazyPage(() => import('./pages/ingredients/IngredientDetail'))
const ProductPage = lazyPage(() => import('./pages/ingredients/ProductPage'))
const CompaniesPage = lazyPage(() => import('./pages/ingredients/CompaniesPage'))
const OrdersPage = lazyPage(() => import('./pages/ingredients/OrdersPage'))
const OrderPage = lazyPage(() => import('./pages/ingredients/OrderPage'))
const ContractsPage = lazyPage(() => import('./pages/ingredients/ContractsPage'))
const ToOrderPage = lazyPage(() => import('./pages/ingredients/ToOrderPage'))
const TotalsPage = lazyPage(() => import('./pages/ingredients/TotalsPage'))
const BrinksPage = lazyPage(() => import('./pages/ingredients/BrinksPage'))
const BatchesList = lazyPage(() => import('./pages/batches/BatchesList'))
const BatchDetail = lazyPage(() => import('./pages/batches/BatchDetail'))
// D66 Stop 1: a batch's own recipe.
const BatchRecipeEditorPage = lazyPage(() => import('./pages/batches/BatchRecipeEditorPage'))
// D66 Stop 2: a batch's turn screen (brew day check-off).
const TurnPage = lazyPage(() => import('./pages/batches/turn/TurnScreen'))
// D69 Stop 2: the Fermentation screen.
const FermentationPage = lazyPage(() => import('./pages/batches/fermentation/FermentationScreen'))
const SettingsPage = lazyPage(() => import('./pages/settings/SettingsPage'))
const CategoryDetail = lazyPage(() => import('./pages/settings/CategoryDetail'))
const BeerBoard = lazyPage(() => import('./pages/taproom/BeerBoard'))
const UserManagement = lazyPage(() => import('./pages/users/UserManagement'))
const OwnerActivity = lazyPage(() => import('./pages/activity/OwnerActivity'))
const ViewSchedule = lazyPage(() => import('./pages/schedule/ViewSchedule'))
const Scheduler = lazyPage(() => import('./pages/schedule/Scheduler'))
const TimeOff = lazyPage(() => import('./pages/timeoff/TimeOff'))
const Availability = lazyPage(() => import('./pages/availability/Availability'))
const Messages = lazyPage(() => import('./pages/messages/Messages'))
const SharedDevices = lazyPage(() => import('./pages/devices/SharedDevices'))
import DeviceNotAvailable from './pages/devices/DeviceNotAvailable'
import NotFound from './pages/NotFound'
import SharedDeviceLoginRefused from './pages/devices/SharedDeviceLoginRefused'
import NotificationBell from './components/NotificationBell'
import InstallPrompt from './components/InstallPrompt'
import { ActingCodeDialog } from './components/ActingCode'

const DRAWER_WIDTH = 240
const DRAWER_COLLAPSED_WIDTH = 64

interface NavLeaf {
  label: string
  path: string
  icon: ReactNode
  /** D52: the collapsed rail's icon, where the label isn't beside it. */
  railIcon?: ReactNode
}

// D52: a short word in place of an icon in the collapsed rail (the "all" and "mngr" channels).
const railWord = (word: string) => (
  <Box component="span" sx={{ fontSize: 10, fontWeight: 700, lineHeight: '20px', width: 24, textAlign: 'center', display: 'block' }}>
    {word}
  </Box>
)

// The Messages entry for a channel: its department's icon, else #.
const channelIcon = (c: Channel) =>
  (c.kind === 'department' && DEPT_META[c.key.replace(/^dept:/, '')]?.icon) || <TagIcon />

interface NavSection {
  key: string
  label: string
  icon: ReactNode
  children: NavLeaf[]
  // A top-level link instead of a collapsible heading (D41: Tasks).
  path?: string
  // Optional count shown on the section's icon (e.g. total unread).
  badge?: number
  // Shown (disabled) when the section has no children yet.
  emptyLabel?: string
}

// Brewery and (since D37) Taproom have app pages; Office and Sales show as
// headings with a "coming soon" placeholder until they get pages.
const BREWERY_PAGES: NavLeaf[] = [
  { label: 'Dashboard', path: '/brewery', icon: <DashboardIcon /> },
  { label: 'Production', path: '/brewery/production', icon: <FermentersIcon /> },
  // D66 §5.1 (at the gate, Matt): Batches after Production (4989's last item).
  { label: 'Batches', path: '/batches', icon: <BatchesIcon /> },
  // D68 Stop 3 (lead decisions 1): Recipes after Production; Brands keeps its page.
  { label: 'Recipes', path: '/recipes', icon: <RecipeIcon /> },
  { label: 'Brands', path: '/brands', icon: <ScienceIcon /> },
  { label: 'Ingredient Library', path: '/ingredients', icon: <BarleyIcon /> },
  { label: 'Settings', path: '/brewery/settings', icon: <TuneIcon /> },
]

// Per-department heading metadata, keyed by the department key from capabilities.modules.
// The label shown is the department's name from /api/departments (D32: an owner's
// rename, e.g. Bar → Taproom, needs no code change); `label` is only the fallback.
const TAPROOM_PAGES: NavLeaf[] = [
  { label: 'Buy-a-Beer Board', path: '/taproom/beer-board', icon: <GiftMugIcon /> },
]

// D40: the department pages a shared tablet can open (its Tasks board is the
// top-level Tasks). D50: the brewhouse device's Production (D63: and Settings,
// view only; D68 Stop 0b: and the Ingredient Library, view only); only a device
// at home in the Brewery has the Brewery heading at all. D68 Stop 3: and
// Recipes, view only.
// D66 §5.1 (at the gate, Matt): the Dashboard (its Brew card) and Batches, view only.
const DEVICE_PAGES = ['/taproom/beer-board', '/brewery', '/brewery/production', '/batches', '/recipes', '/ingredients', '/brewery/settings']

// No `owners` entry on purpose (D59 §4.4): Owners has no nav heading; its board
// and channel are reached through Tasks, Boards and Messages.
const DEPT_META: Record<string, { label: string; icon: ReactNode; children: NavLeaf[] }> = {
  bar: { label: 'Taproom', icon: <SportsBarOutlinedIcon />, children: TAPROOM_PAGES },
  brewery: { label: 'Brewery', icon: <FermenterIcon />, children: BREWERY_PAGES },
  office: { label: 'Office', icon: <BusinessIcon />, children: [] },
  sales: { label: 'Sales', icon: <DeliveryVanIcon />, children: [] },
}

/** D52: `/settings/categories/:id` (before the move) → `/ingredients/categories/:id`. */
function OldCategoryRedirect() {
  const { id } = useParams()
  return <Navigate to={`/ingredients/categories/${id}`} replace />
}

/**
 * Start-up, while `/api/me` is pending. D58 §3.10 (5205): it shows at once,
 * and after 4 seconds adds "Still connecting…" with Retry (which starts the
 * 4 seconds again); a failure or timeout shows "Can't reach the server" as before.
 */
/** D66 Stop 0: a page's chunk on its way (the pages' own loading look). */
function PageLoading() {
  return (
    <Box sx={{ display: 'flex', justifyContent: 'center', mt: 6 }} data-testid="page-loading">
      <CircularProgress aria-label="Loading" />
    </Box>
  )
}

function LoadingScreen({ unreachable, onRetry }: { unreachable?: boolean; onRetry?: () => void }) {
  const [attempt, setAttempt] = useState(0)
  // The attempt that has been slow; a Retry is a new attempt, not yet slow.
  const [slowAttempt, setSlowAttempt] = useState<number | null>(null)
  useEffect(() => watchSlowStart(() => setSlowAttempt(attempt)), [attempt])
  const retry = () => {
    setAttempt((a) => a + 1)
    onRetry?.()
  }
  const notice = loadingNotice(slowAttempt === attempt, !!unreachable)
  return (
    <Box
      sx={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', gap: 2, alignItems: 'center', justifyContent: 'center', px: 2 }}
      data-testid="loading-screen"
    >
      <CircularProgress aria-label="Loading" />
      <Typography color="text.secondary">Rock Cut Brewing</Typography>
      {notice === 'unreachable' && (
        <>
          <Typography color="text.secondary" textAlign="center" data-testid="server-unreachable">
            Can’t reach the server, retrying…
          </Typography>
          <Button variant="outlined" onClick={onRetry}>
            Try now
          </Button>
        </>
      )}
      {notice === 'slow' && (
        <>
          <Typography color="text.secondary" textAlign="center" data-testid="still-connecting">
            Still connecting…
          </Typography>
          <Button variant="outlined" onClick={retry} data-testid="still-connecting-retry">
            Retry
          </Button>
        </>
      )}
    </Box>
  )
}

/** D43: the account menu's Theme choices (an array: MUI menus don't take fragments). */
function themeMenuItems(current: ColorMode | null, onPick: (mode: ColorMode) => void) {
  return [
    <Divider key="theme-divider" />,
    <ListSubheader key="theme-heading" sx={{ lineHeight: '28px', fontSize: 12, bgcolor: 'transparent' }}>
      Theme
    </ListSubheader>,
    ...COLOR_MODES.map((m) => (
      <MenuItem key={m.key} selected={m.key === current} data-testid={`theme-${m.key}`} onClick={() => onPick(m.key)}>
        <ListItemIcon>{m.key === current ? <Check fontSize="small" /> : null}</ListItemIcon>
        {m.label}
      </MenuItem>
    )),
  ]
}

/** Which gated pages a person's routes include. */
interface PersonRouteFlags {
  hasBrewery: boolean
  hasTaproom: boolean
  canManageSchedule: boolean
  canManageUsers: boolean
  isOwner: boolean
  sharedDevices: boolean
}

/** A person's routes. A shared tablet has its own (in App). */
function personRoutes({ hasBrewery, hasTaproom, canManageSchedule, canManageUsers, isOwner, sharedDevices }: PersonRouteFlags) {
  return (
    <Routes>
      <Route path="/" element={<Home />} />
      {/* Brewery pages exist only for Brewery members (and owners); anyone
          else falls through to the catch-all redirect to Home (D31). */}
      {hasBrewery && (
        <>
          <Route path="/brewery" element={<BreweryDashboard />} />
          <Route path="/brewery/production" element={<GanttPage />} />
          <Route path="/brewery/production/tanks" element={<TanksPage />} />
          <Route path="/brewery/production/lists" element={<ListsPage />} />
          <Route path="/brewery/production/templates" element={<TemplatesPage />} />
          <Route path="/brewery/production/templates/:id" element={<TemplateEditor />} />
          <Route path="/brewery/settings" element={<BrewerySettingsPage />} />
          <Route path="/recipes" element={<RecipesPage />} />
          <Route path="/recipes/:id" element={<RecipeEditorPage />} />
          <Route path="/recipes/:id/versions/:vid" element={<RecipeEditorPage />} />
          <Route path="/recipes/:id/versions/:vid/brew-log" element={<BrewLogPage />} />
          <Route path="/brands" element={<BrandsList />} />
          <Route path="/brands/:id" element={<BrandDetail />} />
          <Route path="/ingredients" element={<IngredientsList />} />
          {/* D52: the categories moved from Brewery → Settings into the library's settings menu. */}
          <Route path="/ingredients/categories" element={<SettingsPage />} />
          <Route path="/ingredients/categories/:id" element={<CategoryDetail />} />
          {/* D60: maltster products and the companies. */}
          <Route path="/ingredients/products/:id" element={<ProductPage />} />
          <Route path="/ingredients/companies" element={<CompaniesPage />} />
          {/* D61: purchasing (orders and receiving). */}
          <Route path="/ingredients/orders" element={<OrdersPage />} />
          <Route path="/ingredients/orders/:id" element={<OrderPage />} />
          <Route path="/ingredients/contracts" element={<ContractsPage />} />
          <Route path="/ingredients/to-order" element={<ToOrderPage />} />
          <Route path="/ingredients/totals" element={<TotalsPage />} />
          <Route path="/ingredients/brinks" element={<BrinksPage />} />
          <Route path="/ingredients/:id" element={<IngredientDetail />} />
          <Route path="/batches" element={<BatchesList />} />
          <Route path="/batches/:id" element={<BatchDetail />} />
          <Route path="/batches/:id/recipe" element={<BatchRecipeEditorPage />} />
          <Route path="/batches/:id/turns/:n" element={<TurnPage />} />
          <Route path="/brewery/batches/:id/fermentation" element={<FermentationPage />} />
          <Route path="/batches/:id/turns/:n/brew-log" element={<BrewLogPage />} />
          {/* Old Settings bookmarks. */}
          <Route path="/settings" element={<Navigate to="/ingredients/categories" replace />} />
          <Route path="/settings/categories" element={<Navigate to="/ingredients/categories" replace />} />
          <Route path="/settings/categories/:id" element={<OldCategoryRedirect />} />
        </>
      )}
      {hasTaproom && <Route path="/taproom/beer-board" element={<BeerBoard />} />}
      {/* D41: a board per department; each page sends a person who can't
          open it to their own board, or Home. */}
      <Route path="/tasks" element={<TasksIndex />} />
      <Route path="/tasks/:dept" element={<TaskBoardPage />} />
      <Route path="/brewery/tasks" element={<OldTaskBoardRedirect />} />
      <Route path="/boards" element={<IdeasIndex />} />
      <Route path="/boards/:board" element={<IdeaBoardPage />} />
      <Route path="/boards/:board/cards/:cardId" element={<IdeaBoardPage />} />
      <Route path="/schedule" element={<ViewSchedule />} />
      {canManageSchedule && <Route path="/scheduler" element={<Scheduler />} />}
      <Route path="/time_off" element={<TimeOff />} />
      <Route path="/availability" element={<Availability />} />
      <Route path="/profile" element={<Profile />} />
      <Route path="/messages" element={<Messages />} />
      <Route path="/messages/:key" element={<Messages />} />
      {canManageUsers && <Route path="/users" element={<UserManagement />} />}
      {isOwner && <Route path="/activity" element={<OwnerActivity />} />}
      {sharedDevices && <Route path="/devices" element={<SharedDevices />} />}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}

// D55 §2.2 (task 5119): every page a person can have, read from the route table
// above with all gates open (the catch-all left out).
const PERSON_PAGES = createRoutesFromChildren(
  personRoutes({
    hasBrewery: true,
    hasTaproom: true,
    canManageSchedule: true,
    canManageUsers: true,
    isOwner: true,
    sharedDevices: true,
  }).props.children,
).filter((r) => r.path !== '*')

/** D55 gap 2: ask GET /api/me again while the server is down (stable, for useReconnect). */
const recheckNow = () => void recheckServer()

/**
 * The Brewery's pages (6898): the Dashboard, production, settings and the
 * Ingredient Library. D66 local QA gap 11: and Batches (a batch, its turns
 * and Brew Logs).
 */
const BREWERY_AREA = /^\/(brewery|ingredients|batches)(\/|$)/

/** A shared tablet's catch-all: a real page it can't use, or no page at all. */
function TabletFallback({ brewery }: { brewery: boolean }) {
  const location = useLocation()
  // D68 Stop 7 gap 2: recipes (the brewhouse device's alone) go Home, as people do.
  if (/^\/recipes(\/|$)/.test(location.pathname)) return <Navigate to="/" replace />
  // D66 Stop 0 (6898): so do the Brewery's pages (production, settings, the
  // Ingredient Library) on a device whose home isn't the Brewery, as they do
  // for people outside the Brewery.
  if (!brewery && BREWERY_AREA.test(location.pathname)) return <Navigate to="/" replace />
  return matchRoutes(PERSON_PAGES, location) ? <DeviceNotAvailable /> : <NotFound />
}

/** DEV fix cycle 1, G1: the least time between capability re-reads on navigation. */
const CAPABILITIES_REREAD_MS = 30_000

function App() {
  // Black logo on light themes, white on dark.
  const logoSrc = useTheme().palette.mode === 'dark' ? '/rockcut-logo-light.png' : '/rockcut-logo.png'
  const [mobileOpen, setMobileOpen] = useState(false)
  const [accountAnchor, setAccountAnchor] = useState<HTMLElement | null>(null)
  const [collapsed, setCollapsed] = useState(false)
  const [openOverride, setOpenOverride] = useState<Record<string, boolean>>({})
  const navigate = useNavigate()
  const location = useLocation()
  const {
    isAuthenticated,
    bootstrapped,
    unreachable,
    serverDown,
    user,
    capabilities,
    sharedDevices,
    taskBoards,
    ideaBoards,
    colorMode,
    setColorMode,
    loadMe,
    logout,
    signOutDevice,
    refreshCapabilities,
  } = useAuth()
  const [confirmDeviceSignOut, setConfirmDeviceSignOut] = useState(false)
  // D58 §3.11 (4061): a shared device's header below 412 px.
  const narrowHeader = useMediaQuery('(max-width: 411.98px)', { noSsr: true })
  const [themeError, setThemeError] = useState<string | null>(null)
  // D43: the theme changes at once; the save follows and is undone if refused.
  const pickTheme = (mode: ColorMode) => {
    setAccountAnchor(null)
    if (mode === colorMode) return
    setColorMode(mode).catch(() => setThemeError('Couldn’t save your theme. Try again.'))
  }
  const [deviceSignOutError, setDeviceSignOutError] = useState<string | null>(null)
  const [deviceSigningOut, setDeviceSigningOut] = useState(false)
  // DEV G3: another tab changed the session (sign-in, sign-out, paired, unpaired).
  useAuthStorageSync()
  // D36-H (task 4051): sign-outs that couldn't reach the server, retried at
  // start-up and whenever the device comes back online.
  useEffect(() => {
    void flushSignOuts()
    const retry = () => void flushSignOuts()
    window.addEventListener('online', retry)
    return () => window.removeEventListener('online', retry)
  }, [])

  useEffect(() => {
    if (isAuthenticated && !bootstrapped) loadMe()
  }, [isAuthenticated, bootstrapped, loadMe])
  // DEV pass 1 G1: offline at start-up keeps the token and tries again.
  useReconnect(isAuthenticated && !bootstrapped && unreachable, loadMe)
  // D55 gap 2: the same, mid-session, after a 401's /api/me recheck failed.
  useReconnect(isAuthenticated && bootstrapped && serverDown, recheckNow)

  // Channels the user can see — listed individually under Messages in the nav.
  // D36-J (task 4053): a malformed reply (`data: null`) is an empty list, not a crash.
  // D42: not while a new password is required (the API refuses everything but the reset).
  const signedInFully = isAuthenticated && !!user && !user.must_reset_password
  const { data: channelsData } = useApiQuery<Channel[]>(['channels'], '/api/channels', undefined, {
    enabled: signedInFully,
    refetchInterval: 20000,
  })
  const channels = Array.isArray(channelsData) ? channelsData : []

  const { data: departmentsData } = useApiQuery<Department[]>(['departments'], '/api/departments', undefined, {
    enabled: signedInFully,
  })
  const departments = Array.isArray(departmentsData) ? departmentsData : []

  // DEV fix cycle 1, G1: the badges catch up on in-app navigation. A route
  // change re-reads the capabilities, at most once every 30 s; no polling.
  const capabilitiesReadAt = useRef(Date.now())
  const rereadCapabilities = signedInFully && user?.kind !== 'device'
  useEffect(() => {
    if (!rereadCapabilities || Date.now() - capabilitiesReadAt.current < CAPABILITIES_REREAD_MS) return
    capabilitiesReadAt.current = Date.now()
    void refreshCapabilities()
  }, [location.pathname, rereadCapabilities, refreshCapabilities])

  if (!isAuthenticated) return <Login />
  if (!bootstrapped || !user || !capabilities)
    return <LoadingScreen unreachable={unreachable} onRetry={() => void loadMe({ force: true })} />
  if (user.must_reset_password) return <ForcePasswordReset />

  // D33: a shared tablet account (read-only schedule + its channels).
  const isDevice = user.kind === 'device'
  // D72 Stop 6c gap 20: a shared device's app-bar controls are touch targets of 48 px or more.
  const deviceTarget = isDevice ? { minWidth: 48, minHeight: 48 } : {}
  const modules = capabilities.modules
  const hasBrewery = modules.includes('brewery')
  // D37: Taproom members and owners; a Taproom tablet (its home module).
  const hasTaproom = modules.includes('bar')
  const canManageUsers = capabilities.can_manage_users
  const canManageSchedule = user.is_owner || (capabilities.manages_departments?.length ?? 0) > 0
  const isOwner = user.is_owner
  const pending = capabilities.pending_owner_reviews ?? 0
  // D44 §2.6: pending time off of one's own or to review; never on a shared device.
  const pendingTimeOff = isDevice ? 0 : capabilities.pending_time_off ?? 0

  // Department headings the user may see: their department keys (owners get all),
  // sorted alphabetically by name. Taproom/Office/Sales appear even with no pages yet.
  const deptSections: NavSection[] = modules
    .filter((key) => key !== 'schedule' && DEPT_META[key])
    .map((key) => ({
      key,
      meta: DEPT_META[key],
      label: departments.find((d) => d.key === key)?.name ?? DEPT_META[key].label,
    }))
    .sort((a, b) => a.label.localeCompare(b.label))
    .map(({ key, meta, label }) => ({
      key: `dept:${key}`,
      label,
      icon: meta.icon,
      // D40: a shared tablet lists only the pages it can open (the Taproom's
      // Buy-a-Beer Board; D50: the Brewery's Production).
      children: isDevice ? meta.children.filter((c) => DEVICE_PAGES.includes(c.path)) : meta.children,
      emptyLabel: 'Coming soon',
    }))
    .filter((s) => !isDevice || s.children.length > 0)

  const sections: NavSection[] = [
    // D41: Tasks opens the person's own board (a switcher when there are more).
    // D43: first, beside Home, so the plain links sit above the expandable headings.
    ...(realBoards(taskBoards).length > 0 ? [{ key: 'tasks', label: 'Tasks', icon: <ChecklistIcon />, children: [], path: '/tasks' }] : []),
    // D53 §4.4: Boards (the Idea Boards), after Tasks (everyone has at least the Company board).
    ...(ideaBoards.length > 0 ? [{ key: 'ideas', label: 'Boards', icon: <ViewKanbanIcon />, children: [], path: '/boards' }] : []),
    {
      key: 'schedule',
      label: 'Schedule',
      icon: <CalendarMonthIcon />,
      badge: pendingTimeOff,
      children: [
        { label: 'View Schedule', path: '/schedule', icon: <ViewAgendaIcon /> },
        ...(canManageSchedule
          ? [{ label: 'Scheduler', path: '/scheduler', icon: <GridViewIcon /> }]
          : []),
        ...(isDevice
          ? []
          : [
              {
                label: 'Time off',
                path: '/time_off',
                // Only above zero: a hidden "0" would still be in the item's name.
                icon:
                  pendingTimeOff > 0 ? (
                    <Badge badgeContent={pendingTimeOff} color="error" data-testid="time-off-badge">
                      <EventBusyIcon />
                    </Badge>
                  ) : (
                    <EventBusyIcon />
                  ),
              },
              { label: 'Availability', path: '/availability', icon: <EventAvailableIcon /> },
            ]),
      ],
    },
    ...deptSections,
    ...(canManageUsers || sharedDevices
      ? [
          {
            key: 'admin',
            label: 'Admin',
            icon: <AdminPanelSettingsIcon />,
            children: [
              ...(canManageUsers ? [{ label: 'Users & Roles', path: '/users', icon: <PeopleIcon /> }] : []),
              ...(sharedDevices ? [{ label: 'Shared devices', path: '/devices', icon: <TabletIcon /> }] : []),
              ...(isOwner
                ? [
                    {
                      label: 'User change log',
                      path: '/activity',
                      icon: (
                        <Badge badgeContent={pending} color="error">
                          <HistoryIcon />
                        </Badge>
                      ),
                    },
                  ]
                : []),
            ],
          },
        ]
      : []),
    {
      key: 'messages',
      label: 'Messages',
      icon: <ForumIcon />,
      badge: channels.reduce((n, c) => n + c.unread, 0),
      children: channels.map((c) => ({
        label: c.name,
        path: `/messages/${c.key}`,
        icon: (
          <Badge badgeContent={c.unread} color="error">
            {channelIcon(c)}
          </Badge>
        ),
        railIcon:
          c.kind === 'department' ? undefined : (
            <Badge badgeContent={c.unread} color="error">
              {railWord(c.kind === 'all' ? 'all' : 'mngr')}
            </Badge>
          ),
      })),
      emptyLabel: 'No channels',
    },
  ]

  // Non-brewery users land on the schedule (available to everyone signed in).

  const currentWidth = collapsed ? DRAWER_COLLAPSED_WIDTH : DRAWER_WIDTH

  // `/brewery` (the Dashboard) is exact, so Brewery's other pages don't light it too.
  const isSelected = (path: string) =>
    path === '/' || path === '/brewery'
      ? location.pathname === path
      : location.pathname === path || location.pathname.startsWith(path + '/')

  // A section is open if the user toggled it, else auto-open when it holds the
  // active route (and the Schedule section defaults open).
  const sectionOpen = (s: NavSection) =>
    openOverride[s.key] ?? (s.key === 'schedule' || s.children.some((c) => isSelected(c.path)))

  const toggleSection = (s: NavSection) =>
    setOpenOverride((o) => ({ ...o, [s.key]: !sectionOpen(s) }))

  const go = (path: string, isMobile: boolean) => {
    navigate(path)
    if (isMobile) setMobileOpen(false)
  }

  const sectionIcon = (s: NavSection) =>
    s.badge ? (
      <Badge badgeContent={s.badge} color="error">
        {s.icon}
      </Badge>
    ) : (
      s.icon
    )

  const drawerContent = (isMobile: boolean) => {
    const rail = collapsed && !isMobile
    return (
      <Box sx={{ pt: 1, height: '100%', display: 'flex', flexDirection: 'column' }}>
        <Box
          sx={{
            position: 'relative',
            px: rail ? 0.5 : 2,
            py: 1.5,
            mb: 1,
            display: 'flex',
            justifyContent: 'center',
          }}
        >
          {!isMobile && !collapsed && (
            <IconButton
              size="small"
              aria-label="Collapse navigation"
              onClick={() => setCollapsed(true)}
              sx={{ position: 'absolute', top: '10px', right: 8 }}
            >
              <ChevronLeftIcon fontSize="small" />
            </IconButton>
          )}
          <Box
            sx={{ cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', marginLeft: rail ? 0 : '-10px' }}
            onClick={() => go('/', isMobile)}
          >
            <img
              src={logoSrc}
              alt="Rockcut Brewing Co"
              style={{
                width: rail ? 40 : 120,
                transition: 'width 0.2s ease',
              }}
            />
          </Box>
        </Box>

        {rail ? (
          // Collapsed rail: section icons only. D52: a click opens the section's
          // pages as icons right below it, and the rail stays narrow.
          <List sx={{ flexGrow: 1 }}>
            <Tooltip title="Home" placement="right" arrow>
              <ListItemButton
                selected={isSelected('/')}
                onClick={() => go('/', isMobile)}
                sx={{ mx: 0.5, borderRadius: 1, justifyContent: 'center', px: 1.5 }}
              >
                <ListItemIcon sx={{ minWidth: 0, justifyContent: 'center' }}><HomeIcon /></ListItemIcon>
              </ListItemButton>
            </Tooltip>
            {sections.map((s) => {
              if (s.path)
                return (
                  <Tooltip key={s.key} title={s.label} placement="right" arrow>
                    <ListItemButton
                      selected={isSelected(s.path)}
                      onClick={() => go(s.path!, isMobile)}
                      sx={{ mx: 0.5, borderRadius: 1, justifyContent: 'center', px: 1.5 }}
                    >
                      <ListItemIcon sx={{ minWidth: 0, justifyContent: 'center' }}>{sectionIcon(s)}</ListItemIcon>
                    </ListItemButton>
                  </Tooltip>
                )
              const open = sectionOpen(s)
              const Caret = open ? ExpandLess : ExpandMore
              return (
                <Box key={s.key}>
                  <Tooltip title={s.label} placement="right" arrow>
                    <ListItemButton
                      // A closed section holding the current page stays lit.
                      selected={!open && s.children.some((c) => isSelected(c.path))}
                      onClick={() => toggleSection(s)}
                      aria-expanded={open}
                      sx={{ mx: 0.5, borderRadius: 1, justifyContent: 'center', px: 1.5, position: 'relative' }}
                    >
                      <ListItemIcon sx={{ minWidth: 0, justifyContent: 'center' }}>{sectionIcon(s)}</ListItemIcon>
                      <Caret sx={{ position: 'absolute', right: 0, bottom: 2, fontSize: 14, opacity: 0.7 }} />
                    </ListItemButton>
                  </Tooltip>
                  <Collapse in={open} timeout="auto" unmountOnExit>
                    <List
                      disablePadding
                      sx={{
                        mx: 0.5,
                        mb: 0.5,
                        py: 0.25,
                        bgcolor: (t) => alpha(t.palette.primary.main, 0.08),
                        borderLeft: 3,
                        borderColor: 'primary.main',
                        borderRadius: '0 8px 8px 0',
                      }}
                    >
                      {s.children.length === 0 ? (
                        <Tooltip title={s.emptyLabel ?? 'Nothing here yet'} placement="right" arrow>
                          <Typography variant="caption" color="text.secondary" sx={{ display: 'block', textAlign: 'center', py: 0.5 }}>
                            —
                          </Typography>
                        </Tooltip>
                      ) : (
                        s.children.map((c) => (
                          <Tooltip key={c.path} title={c.label} placement="right" arrow>
                            <ListItemButton
                              selected={isSelected(c.path)}
                              onClick={() => go(c.path, isMobile)}
                              sx={{ mx: 0.25, borderRadius: 1, justifyContent: 'center', px: 1, py: 0.75 }}
                            >
                              <ListItemIcon sx={{ minWidth: 0, justifyContent: 'center', '& svg': { fontSize: 20 } }}>
                                {c.railIcon ?? c.icon}
                              </ListItemIcon>
                            </ListItemButton>
                          </Tooltip>
                        ))
                      )}
                    </List>
                  </Collapse>
                </Box>
              )
            })}
          </List>
        ) : (
          <List sx={{ flexGrow: 1 }}>
            <ListItemButton
              selected={isSelected('/')}
              onClick={() => go('/', isMobile)}
              sx={{ mx: 1, borderRadius: 1 }}
            >
              <ListItemIcon sx={{ minWidth: 36 }}><HomeIcon /></ListItemIcon>
              <ListItemText primary="Home" primaryTypographyProps={{ fontWeight: 600 }} />
            </ListItemButton>
            {sections.map((s) => {
              if (s.path)
                return (
                  <ListItemButton
                    key={s.key}
                    selected={isSelected(s.path)}
                    onClick={() => go(s.path!, isMobile)}
                    sx={{ mx: 1, borderRadius: 1 }}
                  >
                    <ListItemIcon sx={{ minWidth: 36 }}>{sectionIcon(s)}</ListItemIcon>
                    <ListItemText primary={s.label} primaryTypographyProps={{ fontWeight: 600 }} />
                  </ListItemButton>
                )
              const open = sectionOpen(s)
              return (
                <Box key={s.key}>
                  <ListItemButton onClick={() => toggleSection(s)} sx={{ mx: 1, borderRadius: 1 }}>
                    <ListItemIcon sx={{ minWidth: 36 }}>{sectionIcon(s)}</ListItemIcon>
                    <ListItemText primary={s.label} primaryTypographyProps={{ fontWeight: 600 }} />
                    {open ? <ExpandLess fontSize="small" /> : <ExpandMore fontSize="small" />}
                  </ListItemButton>
                  <Collapse in={open} timeout="auto" unmountOnExit>
                    <List disablePadding>
                      {s.children.length === 0 ? (
                        <ListItemButton disabled sx={{ pl: 4, mx: 1, borderRadius: 1 }}>
                          <ListItemText
                            primary={s.emptyLabel ?? '—'}
                            primaryTypographyProps={{ variant: 'body2', fontStyle: 'italic' }}
                          />
                        </ListItemButton>
                      ) : (
                        s.children.map((c) => (
                          <ListItemButton
                            key={c.path}
                            selected={isSelected(c.path)}
                            onClick={() => go(c.path, isMobile)}
                            sx={{ pl: 3, mx: 1, borderRadius: 1 }}
                          >
                            <ListItemIcon sx={{ minWidth: 32 }}>{c.icon}</ListItemIcon>
                            <ListItemText primary={c.label} />
                          </ListItemButton>
                        ))
                      )}
                    </List>
                  </Collapse>
                </Box>
              )
            })}
          </List>
        )}
      </Box>
    )
  }

  return (
    <PageTitleProvider>
    <Box sx={{ display: 'flex', minHeight: '100vh' }}>
      <Drawer
        variant="permanent"
        sx={{
          display: { xs: 'none', md: 'block' },
          width: currentWidth,
          flexShrink: 0,
          '& .MuiDrawer-paper': {
            width: currentWidth,
            boxSizing: 'border-box',
            transition: 'width 0.2s ease',
            overflowX: 'hidden',
          },
        }}
      >
        {drawerContent(false)}
      </Drawer>

      <Drawer
        variant="temporary"
        open={mobileOpen}
        onClose={() => setMobileOpen(false)}
        sx={{
          display: { xs: 'block', md: 'none' },
          '& .MuiDrawer-paper': { width: DRAWER_WIDTH },
        }}
      >
        {drawerContent(true)}
      </Drawer>

      <Box sx={{ flexGrow: 1, display: 'flex', flexDirection: 'column', minWidth: 0 }}>
        <AppBar
          position="static"
          elevation={0}
          sx={{
            bgcolor: 'background.paper',
            borderBottom: '1px solid',
            borderColor: 'divider',
          }}
        >
          <Toolbar
            variant="dense"
            // D43: at phone width the page title replaces the small logo.
            sx={{ gap: 1, '&:has(.page-title-slot:not(:empty)) .phone-logo': { display: 'none' } }}
          >
            <IconButton
              edge="start"
              aria-label="Open navigation"
              onClick={() => setMobileOpen(true)}
              sx={{ display: { md: 'none' }, mr: 1, ...deviceTarget }}
            >
              {/* DEV fix cycle 1, G5 (Matt): pending time off, while the drawer is closed. */}
              <Badge variant="dot" color="error" invisible={pendingTimeOff === 0 || mobileOpen} data-testid="nav-menu-dot">
                <MenuIcon />
              </Badge>
            </IconButton>

            {collapsed && (
              <IconButton
                edge="start"
                aria-label="Expand navigation"
                onClick={() => setCollapsed(false)}
                sx={{ display: { xs: 'none', md: 'flex' }, mr: 1, ...deviceTarget }}
              >
                <MenuIcon />
              </IconButton>
            )}

            <Box className="phone-logo" sx={{ display: { xs: 'flex', md: 'none' }, flexShrink: 0 }}>
              <img src={logoSrc} alt="Rockcut Brewing Co" style={{ height: 32 }} />
            </Box>

            <PageTitleSlot />

            <Box sx={{ flexGrow: 1 }} />

            {isDevice ? (
              <>
                {/* D36-C (task 4002): at phone width the pill drops the
                    department, so the header stays on one line and nothing
                    overlaps the logo. D58 §3.11 (4061): below 412 px it shows
                    the device's name, cut with an ellipsis, and Sign out is
                    an icon. */}
                <Chip
                  data-testid="device-chip"
                  icon={<TabletIcon />}
                  label={
                    narrowHeader ? (
                      user.name || 'Shared device'
                    ) : (
                      <>
                        Shared device
                        <Box component="span" sx={{ display: { xs: 'none', sm: 'inline' } }}>
                          {` · ${departments.find((d) => d.key === capabilities.home_department)?.name ?? DEPT_META[capabilities.home_department ?? '']?.label ?? ''}`}
                        </Box>
                      </>
                    )
                  }
                  title={narrowHeader ? `Shared device: ${user.name}` : undefined}
                  size="small"
                  variant="outlined"
                  sx={{ mr: narrowHeader ? 0 : 1, minWidth: 0, flexShrink: 1 }}
                />
                {narrowHeader ? (
                  <IconButton
                    data-testid="device-signout"
                    aria-label="Sign out"
                    size="small"
                    edge="end"
                    onClick={() => {
                      setDeviceSignOutError(null)
                      setConfirmDeviceSignOut(true)
                    }}
                    sx={{ color: 'text.secondary', flexShrink: 0, ...deviceTarget }}
                  >
                    <LogoutIcon fontSize="small" />
                  </IconButton>
                ) : (
                  <Button
                    data-testid="device-signout"
                    size="small"
                    color="inherit"
                    onClick={() => {
                      setDeviceSignOutError(null)
                      setConfirmDeviceSignOut(true)
                    }}
                    sx={{ color: 'text.secondary', ...deviceTarget }}
                  >
                    Sign out
                  </Button>
                )}
              </>
            ) : (
              <>
                <NotificationBell />

                {/* D43: your account, Profile and Log out in one menu. */}
                <IconButton
                  aria-label="Account"
                  data-testid="account-menu"
                  size="small"
                  onClick={(e) => setAccountAnchor(e.currentTarget)}
                >
                  <AccountCircle />
                </IconButton>
                <Menu
                  anchorEl={accountAnchor}
                  open={!!accountAnchor}
                  onClose={() => setAccountAnchor(null)}
                  anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
                  transformOrigin={{ vertical: 'top', horizontal: 'right' }}
                >
                  <Box sx={{ px: 2, py: 1, maxWidth: 280 }}>
                    <Typography variant="subtitle2" noWrap>{user.name || user.email}</Typography>
                    <Typography variant="body2" color="text.secondary" noWrap>
                      {user.email}
                      {isOwner ? ' · Owner' : ''}
                    </Typography>
                  </Box>
                  <Divider />
                  <MenuItem component={RouterLink} to="/profile" data-testid="profile-link" onClick={() => setAccountAnchor(null)}>
                    <ListItemIcon><PersonIcon fontSize="small" /></ListItemIcon>
                    Profile
                  </MenuItem>
                  {themeMenuItems(colorMode, pickTheme)}
                  <Divider />
                  <MenuItem
                    data-testid="logout-button"
                    onClick={() => {
                      setAccountAnchor(null)
                      logout()
                    }}
                  >
                    <ListItemIcon><LogoutIcon fontSize="small" /></ListItemIcon>
                    Log out
                  </MenuItem>
                </Menu>
              </>
            )}
          </Toolbar>
        </AppBar>

        {/* D40: the staff-code dialog (the task board's and, D50, the schedule's; each shows its own "Acting as" banner). */}
        {isDevice && <ActingCodeDialog />}

        <Box component="main" sx={{ flexGrow: 1, p: 3 }}>
          {serverDown && (
            <Alert
              severity="warning"
              sx={{ mb: 2 }}
              data-testid="server-unreachable"
              action={
                <Button color="inherit" size="small" onClick={() => recheckNow()}>
                  Try now
                </Button>
              }
            >
              Can’t reach the server, retrying…
            </Alert>
          )}
          {/* D66 Stop 0: pages load as chunks; the page area spins until one is in. */}
          <Suspense fallback={<PageLoading />}>
            {isDevice ? (
              // D33: a shared tablet's routes. Any other real page shows the
              // device-only "Not available" page (lead decision 1), an unknown URL
              // "Page not found" (D55); people keep the redirect to Home.
              <Routes>
                {/* D40: the brewhouse tablet opens to its board; the Taproom's keeps Home. */}
                <Route
                  path="/"
                  element={capabilities.home_department === 'brewery' ? <Navigate to="/tasks/brewery" replace /> : <Home />}
                />
                <Route path="/schedule" element={<ViewSchedule />} />
                <Route path="/messages" element={<Messages />} />
                <Route path="/messages/:key" element={<Messages />} />
                {hasTaproom && <Route path="/taproom/beer-board" element={<BeerBoard />} />}
                {/* D50: the brewhouse device works the schedule; its setup pages are read-only. */}
                {capabilities.home_department === 'brewery' && (
                  <>
                    <Route path="/brewery/production" element={<GanttPage />} />
                    <Route path="/brewery/production/tanks" element={<TanksPage />} />
                    <Route path="/brewery/production/lists" element={<ListsPage />} />
                    <Route path="/brewery/production/templates" element={<TemplatesPage />} />
                    <Route path="/brewery/production/templates/:id" element={<TemplateEditor />} />
                    {/* D66 Stop 2: the turn screen, worked with a staff code. Stop 5 (§11): the
                        batch page, view only with Add note (a staff code), and a turn's Brew Log. */}
                    <Route path="/batches/:id" element={<BatchDetail />} />
                    <Route path="/batches/:id/turns/:n" element={<TurnPage />} />
                    {/* D69 Stop 2: the Fermentation screen, with the boards' staff-code session. */}
                    <Route path="/brewery/batches/:id/fermentation" element={<FermentationPage />} />
                    <Route path="/batches/:id/turns/:n/brew-log" element={<BrewLogPage />} />
                    {/* D66 §5.1 (at the gate, Matt): the Dashboard with its Brew card, and
                        Batches, view only. */}
                    <Route path="/brewery" element={<BreweryDashboard />} />
                    <Route path="/batches" element={<BatchesList />} />
                    {/* D68 Stop 3: recipes and versions, view only. */}
                    <Route path="/recipes" element={<RecipesPage />} />
                    <Route path="/recipes/:id" element={<RecipeEditorPage />} />
                    <Route path="/recipes/:id/versions/:vid" element={<RecipeEditorPage />} />
                    <Route path="/recipes/:id/versions/:vid/brew-log" element={<BrewLogPage />} />
                    {/* D63: the brewery's settings, view only. */}
                    <Route path="/brewery/settings" element={<BrewerySettingsPage />} />
                    {/* D68 Stop 0b: the Ingredient Library, view only (no categories or companies setup). */}
                    <Route path="/ingredients" element={<IngredientsList />} />
                    <Route path="/ingredients/products/:id" element={<ProductPage />} />
                    <Route path="/ingredients/orders" element={<OrdersPage />} />
                    <Route path="/ingredients/orders/:id" element={<OrderPage />} />
                    <Route path="/ingredients/contracts" element={<ContractsPage />} />
                    <Route path="/ingredients/to-order" element={<ToOrderPage />} />
                    <Route path="/ingredients/totals" element={<TotalsPage />} />
                    <Route path="/ingredients/brinks" element={<BrinksPage />} />
                    {/* People's setup pages: "Not available", not an ingredient called "categories". */}
                    <Route path="/ingredients/categories/*" element={<DeviceNotAvailable />} />
                    <Route path="/ingredients/companies" element={<DeviceNotAvailable />} />
                    <Route path="/ingredients/:id" element={<IngredientDetail />} />
                  </>
                )}
                {/* D40: its home board only (/api/me lists just that one; any other goes there). */}
                <Route path="/tasks" element={<TasksIndex />} />
                <Route path="/tasks/:dept" element={<TaskBoardPage />} />
                {/* D53: its home department's board and Company, view only. */}
                <Route path="/boards" element={<IdeasIndex />} />
                <Route path="/boards/:board" element={<IdeaBoardPage />} />
                <Route path="/boards/:board/cards/:cardId" element={<IdeaBoardPage />} />
                {/* D54: no personal logins on a shared tablet. */}
                <Route path="/login" element={<SharedDeviceLoginRefused />} />
                <Route path="*" element={<TabletFallback brewery={capabilities.home_department === 'brewery'} />} />
              </Routes>
            ) : (
            personRoutes({ hasBrewery, hasTaproom, canManageSchedule, canManageUsers, isOwner, sharedDevices })
            )}
          </Suspense>
        </Box>
      </Box>

      <InstallPrompt />

      <Dialog open={confirmDeviceSignOut} onClose={() => setConfirmDeviceSignOut(false)} maxWidth="xs" fullWidth>
        <DialogTitle>Sign out this tablet?</DialogTitle>
        <DialogContent>
          <DialogContentText>A manager will need to pair this tablet again.</DialogContentText>
          {deviceSignOutError && (
            <Alert data-testid="device-signout-error" severity="error" sx={{ mt: 2 }}>
              Couldn't sign this tablet out: {endSentence(deviceSignOutError)} It's still paired; try again.
            </Alert>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setConfirmDeviceSignOut(false)} disabled={deviceSigningOut}>
            Cancel
          </Button>
          <Button
            data-testid="device-signout-confirm"
            color="error"
            variant="contained"
            disabled={deviceSigningOut}
            onClick={async () => {
              setDeviceSigningOut(true)
              setDeviceSignOutError(null)
              try {
                await signOutDevice()
              } catch (err) {
                setDeviceSignOutError(parseApiError(err))
              } finally {
                setDeviceSigningOut(false)
              }
            }}
          >
            {deviceSignOutError ? 'Try again' : 'Sign out'}
          </Button>
        </DialogActions>
      </Dialog>

      <Snackbar
        open={!!themeError}
        autoHideDuration={6000}
        // Only time ends it: Escape or a click elsewhere (closing the menu) mustn't hide it unread (DEV QA G5).
        onClose={(_e, reason) => {
          if (reason === 'timeout') setThemeError(null)
        }}
        message={themeError ?? ''}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      />
    </Box>
    </PageTitleProvider>
  )
}

export default App
