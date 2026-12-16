import { useEffect, useMemo, useRef, useState } from 'react'
import { Link as RouterLink, useNavigate, useParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert, Box, Button, Chip, CircularProgress, IconButton, Link, Menu, MenuItem, Paper, Snackbar, TextField, Typography } from '@mui/material'
import MoreVertIcon from '@mui/icons-material/MoreVert'
import api from '../../lib/api'
import parseApiError from '../../lib/parseApiError'
import useIsDevice from '../../hooks/useIsDevice'
import PageHeader from '../../components/PageHeader'
import ItemNotFound from '../../components/ItemNotFound'
import ConfirmDialog from '../../components/ConfirmDialog'
import { httpStatus, retryUnless404 } from '../../lib/notFound'
import { draftQueue, type QueueState } from '../../lib/draftQueue'
import {
  SECTIONS,
  deletePublished,
  discardDraft,
  draftCalls,
  getVersion,
  ionSummary,
  newDraft,
  nextDraftName,
  nextNumbers,
  publish,
  recipeError,
  refBasedOn,
  renameVersion,
  retireUsedText,
  setRecipeStatus,
  staleBase,
  type DraftCall,
  type Equation,
  type Line,
  type MoveCandidate,
  type Recipe,
  type Section,
  type Step,
  type Version,
} from '../../lib/recipes'
import { fmtVolume, fmtWeight } from '../../lib/recipeFormat'
import RecipeGrid from './RecipeGrid'
import Fold from './Fold'
import { CellContext, type CellStatus } from './cellContext'
import SummaryBar from './SummaryBar'
import TopBar from './TopBar'
import WaterSection from './WaterSection'
import { lineLabel, sectionColumns, sectionSummary, shownName } from './sectionColumns'
import useRecipeCatalog from './useRecipeCatalog'
import MoveBatchesDialog from './MoveBatchesDialog'

// D68 §6 (Stop 3): the recipe editor. `/recipes/:id` opens the version in
// use (the latest published; a never-published recipe: its draft),
// `/recipes/:id/versions/:vid` any version. A draft saves each committed
// cell through one queue (lead decisions 6); every number shown is the last
// answer's `calc` (§6.6). Published versions, and the brewhouse device, are
// read-only: no cells, no Publish / New draft / Discard, no handles.
//
// Stop 7: a retired recipe is read only too, with a Retired mark and Put
// back in use (gaps 16, 17); a draft is renamed in place (gap 9); Discard
// draft only once the recipe has a published version, Retire recipe always
// (gap 21); each cell keeps what was typed until its save answers (gaps 4,
// 13); a draft discarded by someone else says so and stops (gap 11).
//
// D67 §9.2–9.3: the version menu (⋮) has Rename on any version and Delete
// version on a published one (a confirm; the API refuses a used one or the
// recipe's only one with a sentence). Published versions show their names
// ("Version 1.2 · Citra short"), and the recipe's notes ("1.1 deleted by …")
// sit under the version picker.

const GOLD = '#b8860b'

const omit = <T,>(o: Record<string, T>, key: string): Record<string, T> => Object.fromEntries(Object.entries(o).filter(([k]) => k !== key))

/** ✕ removes a line, with Undo for 10 s. */
const UNDO_MS = 10_000

export default function RecipeEditorPage() {
  const { id, vid } = useParams<{ id: string; vid?: string }>()
  const recipeQ = useQuery({
    queryKey: ['recipe', Number(id)],
    queryFn: async () => (await api.get<{ data: Recipe }>(`/api/recipes/${id}`)).data.data,
    retry: retryUnless404,
    staleTime: 0,
  })
  const recipe = recipeQ.data
  const versionId = vid ? Number(vid) : (recipe?.in_use?.id ?? recipe?.drafts[0]?.id)
  const versionQ = useQuery({
    queryKey: ['recipe_version', versionId],
    queryFn: () => getVersion(versionId!),
    enabled: !!versionId,
    // Read fresh whenever a version opens: the editor starts from it, and a
    // cached copy would show an old "based on" (lead decisions 2).
    gcTime: 0,
    retry: retryUnless404,
    staleTime: 0,
  })

  if (httpStatus(recipeQ.error) === 404 || httpStatus(versionQ.error) === 404)
    return <ItemNotFound what="Recipe" backTo="/recipes" backLabel="Back to Recipes" testId="recipe-not-found" />
  if (recipeQ.error || versionQ.error) return <Alert severity="error">{parseApiError(recipeQ.error ?? versionQ.error)}</Alert>
  if (!recipe || !versionQ.data) return <CircularProgress />
  return <Editor key={versionQ.data.id} recipe={recipe} initial={versionQ.data} />
}

function Editor({ recipe, initial }: { recipe: Recipe; initial: Version }) {
  const navigate = useNavigate()
  const qc = useQueryClient()
  const isDevice = useIsDevice()
  const catalog = useRecipeCatalog()
  const [draft, setDraft] = useState(initial)
  const [gone, setGone] = useState(false)
  const retired = recipe.status === 'retired'
  const readOnly = isDevice || draft.status === 'published' || retired || gone
  const [saveState, setSaveState] = useState<QueueState | 'saved' | null>(null)
  const [cells, setCells] = useState<Record<string, CellStatus>>({})
  const [conflict, setConflict] = useState<string | null>(null)
  const [refusal, setRefusal] = useState<string | null>(null)
  const [equation, setEquation] = useState<Equation>(initial.calc.ibu.equation)
  const [folded, setFolded] = useState<Record<string, boolean>>({})
  const [bar, setBar] = useState<null | 'publish' | 'new' | 'discard' | 'rename' | 'retire'>(null)
  // D67 §4.3: Move batches to x.y? after a publish that returned batches.
  const [moving, setMoving] = useState<{ id: number; label: string; batches: MoveCandidate[] } | null>(null)
  const [moved, setMoved] = useState<string | null>(null)
  const [draftName, setDraftName] = useState('')
  const [barError, setBarError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [menu, setMenu] = useState<HTMLElement | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  // D67: the Rename bar opens from the version menu; its field takes focus
  // (name selected) once the menu has let go of it.
  const renameInput = useRef<HTMLInputElement | null>(null)
  useEffect(() => {
    if (bar !== 'rename' || menu) return
    const id = requestAnimationFrame(() => {
      renameInput.current?.focus()
      renameInput.current?.select()
    })
    return () => cancelAnimationFrame(id)
  }, [bar, menu])
  const [scale, setScale] = useState<null | { from: number; to: number; ratio: number }>(null)
  // Stop 7d (gap 31): every removal is undoable for its own 10 s; those
  // still undoable share one Undo bar, and Undo brings them all back.
  const [removed, setRemoved] = useState<{ line: Line; order: number[]; until: number }[]>([])
  const draftRef = useRef(draft)
  draftRef.current = draft

  // Stop 8 (DEV gap 3): a refusal of the whole draft (not a value) may mean
  // it was published, or the recipe retired, elsewhere. Then the editor
  // shows the sentence and the version as it is now, read only, and sends
  // nothing more: no "Not saved · Retry" that can't succeed.
  const settle = async (err: unknown, q: { halt: () => void }) => {
    const base = (err as { response?: { data?: { errors?: { base?: unknown } } } }).response?.data?.errors?.base
    if (!Array.isArray(base)) return
    const sentence = recipeError(err, parseApiError)
    let now: [Version, Recipe]
    try {
      now = await Promise.all([getVersion(initial.id), api.get<{ data: Recipe }>(`/api/recipes/${recipe.id}`).then((r) => r.data.data)])
    } catch {
      return
    }
    const [v, r] = now
    if (v.status !== 'published' && r.status !== 'retired') return
    q.halt()
    setCells({})
    setRefusal(null)
    setDraft(v)
    setConflict(sentence)
    qc.setQueryData(['recipe', recipe.id], r)
    void qc.invalidateQueries({ queryKey: ['recipes'] })
  }
  const settleRef = useRef(settle)
  settleRef.current = settle

  const queue = useMemo(
    () => {
      const q = draftQueue<Version>({
        lockVersion: () => draftRef.current.lock_version,
        saved: (v) => {
          setDraft(v)
          setConflict(null)
        },
        conflict: (v, sentence) => {
          setDraft(v)
          setConflict(sentence)
          // The server's draft wins: what cells were sending is dropped.
          setCells({})
        },
        refused: (err) => {
          setRefusal(recipeError(err, parseApiError))
          void settleRef.current(err, q)
        },
        state: (s) => setSaveState(s === 'idle' ? 'saved' : s),
        gone: () => {
          setGone(true)
          setCells({})
        },
      })
      return q
    },
    [],
  )

  // Gaps 4, 13: a cell's write; the cell shows `text` until it's saved, and
  // the API's sentence on it if refused.
  const commitCell = (key: string, text: string, call: DraftCall) => {
    setRefusal(null)
    setCells((c) => ({ ...c, [key]: { text, status: 'saving' } }))
    queue.push({
      key,
      send: call,
      // D66 Stop 0 (6507): a save on the row also clears its other cells'
      // refusals: the stored line has changed, so a refused cell shows the
      // stored value again (never a stale choice with an old sentence).
      onSaved: () =>
        setCells((c) => {
          const row = key.slice(0, key.lastIndexOf('-') + 1)
          const next = c[key]?.text === text ? omit(c, key) : { ...c }
          for (const k of Object.keys(next)) if (k !== key && k.startsWith(row) && next[k].status === 'refused') delete next[k]
          return next
        }),
      onRefused: (err) => {
        setCells((c) => ({ ...c, [key]: { text, status: 'refused', error: recipeError(err, parseApiError) } }))
        void settle(err, queue)
      },
    })
  }
  const cellCtx = useMemo(
    () => ({
      get: (key: string) => cells[key],
      failed: saveState === 'failed',
      drop: (key: string) => {
        queue.drop(key)
        setCells((c) => omit(c, key))
      },
    }),
    [cells, saveState, queue],
  )
  const send = (call: DraftCall, cell?: { key: string; text: string }) => (cell ? commitCell(cell.key, cell.text, call) : commit(call))

  const commit = (call: DraftCall) => {
    setRefusal(null)
    queue.push({ send: call })
  }
  const commitAndWait = (call: DraftCall, key?: string) =>
    new Promise<Version>((resolve, reject) =>
      queue.push({
        key,
        // A bar's write (rename) says why in its bar; nothing is kept to retry.
        onRefused: key ? () => queue.drop(key) : undefined,
        send: async (lock) => {
          try {
            const v = await call(lock)
            resolve(v)
            return v
          } catch (e) {
            reject(e)
            throw e
          }
        },
      }),
    )

  const vid = draft.id
  const setValue = (attrs: Record<string, unknown>, cell?: { key: string; text: string }) => {
    if (!('target_yield_bbl' in attrs)) return send(draftCalls.values(vid, attrs), cell)
    // §6.5: a yield change keeps the amounts; the bar offers to scale them.
    const before = draftRef.current.calc.volumes
    send(async (lock) => {
      const v = await draftCalls.values(vid, attrs)(lock)
      if (v.calc.volumes.target_yield !== before.target_yield)
        // §6.5: the wort's ratio at knockout (7 → 3.5 bbl: ×0.546), so OG comes back.
        setScale({ from: before.target_yield, to: v.calc.volumes.target_yield, ratio: v.calc.volumes.knockout / before.knockout })
      return v
    }, cell)
  }

  const remove = (line: Line) => {
    const order = draft.lines.filter((l) => l.section === line.section).map((l) => l.id)
    commit(draftCalls.removeLine(vid, line.id))
    const now = Date.now()
    setRemoved((r) => [...r.filter((x) => x.until > now), { line, order, until: now + UNDO_MS }])
  }

  const restore = () => {
    const now = Date.now()
    const lines = removed.filter((x) => x.until > now)
    setRemoved([])
    // Newest first, so each line's order (taken when it was removed) holds
    // the ones put back before it, by their new ids.
    const fresh = new Map<number, number>()
    for (const r of [...lines].reverse()) restoreOne(r.line, r.order, fresh)
  }

  const restoreOne = (line: Line, order: number[], fresh: Map<number, number>) => {
    // Stop 7b (gap 24): the line comes back as it was (an inactive product
    // too). If it's refused anyway, the page says why and nothing is kept for
    // a Retry that would only send it again.
    const key = `restore-${line.id}`
    setRefusal(null)
    queue.push({
      key,
      // Stop 9 (gap 34): kept as refused, so the save line says so (not Saved).
      onRefused: (err) => setRefusal(recipeError(err, parseApiError)),
      send: async (lock) => {
        const added = await draftCalls.addLine(vid, {
          restore_of: line.id,
          section: line.section,
          product_id: line.product?.id,
          ingredient_id: line.ingredient?.id,
          form: line.form,
          amount_text: line.auto ? undefined : (line.amount_text ?? line.amount ?? undefined),
          use: line.use,
          minutes: line.minutes,
          day: line.day,
          note: line.note,
          bittering: line.bittering,
          pitch_rate: line.pitch_rate,
          preferred_lot_id: line.preferred_lot_id,
        })(lock)
        const now = (i: number) => fresh.get(i) ?? i
        const known = new Set(order.map(now))
        const back = added.lines.find((l) => l.section === line.section && !known.has(l.id))
        const present = new Set(added.lines.filter((l) => l.section === line.section).map((l) => l.id))
        if (!back) return added
        fresh.set(line.id, back.id)
        const ids = order.map(now).filter((i) => present.has(i))
        return draftCalls.orderLines(vid, line.section, ids)(added.lock_version)
      },
    })
  }

  useEffect(() => {
    if (removed.length === 0) return
    // Each removal leaves the bar at its own deadline.
    const next = Math.min(...removed.map((x) => x.until))
    const t = setTimeout(() => setRemoved((r) => r.filter((x) => x.until > Date.now())), Math.max(0, next - Date.now()))
    return () => clearTimeout(t)
  }, [removed])

  const doScale = () => {
    if (!scale) return
    const r = scale.ratio
    // Stop 7 gap 7: each to the precision it's stored at (lines 4 decimals,
    // salts 3), so nothing is refused.
    const scaled = (v: string, places: number) => String(Number((Number(v) * r).toFixed(places)))
    for (const l of draft.lines) {
      if (!l.amount || l.auto || l.section === 'yeast') continue
      commit(draftCalls.updateLine(vid, l.id, { amount_text: scaled(l.amount, 4) }))
    }
    if (draft.salts.length)
      commit(
        draftCalls.salts(
          vid,
          draft.salts.map((s) => ({ ingredient_id: s.ingredient.id, mash_oz: scaled(s.mash_oz, 3), lauter_oz: scaled(s.lauter_oz, 3), kettle_oz: scaled(s.kettle_oz, 3) })),
        ),
      )
    setScale(null)
  }

  const go = (versionId: number) => navigate(`/recipes/${recipe.id}/versions/${versionId}`)

  const refresh = async () => {
    await qc.invalidateQueries({ queryKey: ['recipe', recipe.id] })
    await qc.invalidateQueries({ queryKey: ['recipes'] })
  }

  const runBar = async (fn: () => Promise<void>) => {
    setBusy(true)
    setBarError(null)
    try {
      await fn()
      setBar(null)
    } catch (err) {
      setBarError(recipeError(err, parseApiError))
    } finally {
      setBusy(false)
    }
  }

  const pending = saveState === 'saving' || saveState === 'failed'
  const published = draft.status === 'published'
  // D67 §9.2: a published version's name may be cleared; a draft's may not.
  const canRename = !busy && !pending && (published || !!draftName.trim())
  const rename = () =>
    runBar(async () => {
      const v = published ? await renameVersion(vid, draftName.trim()) : await commitAndWait(draftCalls.values(vid, { name: draftName.trim() }), 'rename')
      setDraft(v)
      await refresh()
    })
  const doDelete = async () => {
    setDeleteError(null)
    try {
      await deletePublished(vid)
    } catch (err) {
      setDeleteError(recipeError(err, parseApiError))
      return
    }
    setConfirmDelete(false)
    await refresh()
    navigate(`/recipes/${recipe.id}`)
  }
  const numbers = nextNumbers(draft.latest_published)
  const stale = staleBase(draft)
  const toggle = (key: string) => setFolded((f) => ({ ...f, [key]: !f[key] }))

  const step = {
    add: (attrs: Record<string, unknown>) => commit(draftCalls.addStep(vid, attrs)),
    update: (s: Step, attrs: Record<string, unknown>, cell?: { key: string; text: string }) => send(draftCalls.updateStep(vid, s.id, attrs), cell),
    remove: (s: Step) => commit(draftCalls.removeStep(vid, s.id)),
    order: (ids: number[]) => commitAndWait(draftCalls.orderSteps(vid, ids)),
  }

  const bitteringRow = (line: Line) => {
    const b = draft.calc.bittering
    if (!line.bittering || !b || b.line_id !== line.id) return null
    const tol = b.tolerance
    let text = ''
    let gold = false
    if (b.status === 'within') text = `IBU is within ${tol} of the ${b.target} target.`
    else if (b.status === 'suggest') {
      gold = true
      text = `IBU is off the ${b.target} target: ${fmtWeight(b.suggested_lb!.toFixed(2))} lb brings it there.`
    } else if (b.status === 'still_over') {
      gold = true
      text = `Still over the ${b.target} target with none of this hop.`
    } else if (b.status === 'no_target') text = 'The brand has no IBU target.'
    else text = 'This hop has no alpha yet.'
    const use = b.status === 'suggest' && b.suggested_lb != null && !readOnly
    return (
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, px: 2, py: 0.5, bgcolor: gold ? 'rgba(184,134,11,0.12)' : 'action.hover', borderBottom: '1px solid', borderColor: 'divider' }} data-testid="bittering-row" data-line={line.id} data-off={gold ? 'true' : 'false'}>
        <Typography variant="body2" sx={{ color: gold ? GOLD : undefined, fontWeight: 600 }}>
          {text}
        </Typography>
        {use && (
          <Button size="small" variant="outlined" onClick={() => commit(draftCalls.updateLine(vid, line.id, { amount_text: b.suggested_lb!.toFixed(2) }))} data-testid="bittering-use">
            Use {b.suggested_lb!.toFixed(2)} lb
          </Button>
        )}
      </Box>
    )
  }

  // Gap 15: a draft copied from a draft names it and its published base.
  const based = refBasedOn(draft)
  const versionLabel = draft.status === 'draft' ? `${draft.name}${based ? ` · ${based}` : ''}` : `Version ${draft.display_label ?? draft.label}`
  const canDiscard = recipe.published.length > 0

  return (
    <>
      <PageHeader breadcrumbs={[{ label: 'Home', to: '/' }, { label: 'Recipes', to: '/recipes' }, { label: recipe.name }]} title={recipe.name} />

      <Paper variant="outlined" sx={{ p: 1.5, mb: 2 }} data-testid="recipe-titlebar">
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, alignItems: 'center' }}>
          <Typography variant="h6" component="h1" sx={{ mr: 1 }} data-testid="recipe-name">
            {recipe.name}
          </Typography>
          <Chip label={versionLabel} size="small" color={draft.status === 'draft' ? 'warning' : 'default'} data-testid="recipe-version-label" />
          {retired && <Chip label="Retired" size="small" variant="outlined" data-testid="recipe-retired" />}
          {/* D67: the version menu. Rename any version (not on a retired recipe); Delete a published one. */}
          {!isDevice && !retired && !gone && (
            <>
              <IconButton size="small" aria-label="Version menu" onClick={(e) => setMenu(e.currentTarget)} data-testid="recipe-version-menu">
                <MoreVertIcon fontSize="small" />
              </IconButton>
              {/* The Rename bar's field takes focus: the menu doesn't hand it back to ⋮. */}
              <Menu anchorEl={menu} open={!!menu} onClose={() => setMenu(null)} disableRestoreFocus>
                <MenuItem
                  onClick={() => {
                    setMenu(null)
                    setDraftName(draft.name ?? '')
                    setBarError(null)
                    setBar('rename')
                  }}
                  data-testid="recipe-rename"
                >
                  Rename
                </MenuItem>
                {published && (
                  <MenuItem
                    onClick={() => {
                      setMenu(null)
                      setDeleteError(null)
                      setConfirmDelete(true)
                    }}
                    sx={{ color: 'error.main' }}
                    data-testid="recipe-delete-version"
                  >
                    Delete version
                  </MenuItem>
                )}
              </Menu>
            </>
          )}
          <TextField
            select
            size="small"
            label="Version"
            value={draft.id}
            onChange={(e) => go(Number(e.target.value))}
            sx={{ minWidth: 200 }}
            slotProps={{ htmlInput: { 'data-testid': 'recipe-version-picker' } }}
          >
            {recipe.drafts.map((d) => (
              <MenuItem key={d.id} value={d.id} data-testid={`version-option-${d.id}`}>
                {d.name}
                {d.based_on ? ` · ${refBasedOn(d)}` : ''}
                {d.updated_by ? ` · ${d.updated_by.name}` : ''}
              </MenuItem>
            ))}
            {recipe.published.map((p) => (
              <MenuItem key={p.id} value={p.id} data-testid={`version-option-${p.id}`}>
                Version {p.display_label ?? p.label}
              </MenuItem>
            ))}
          </TextField>
          <Box sx={{ ml: 'auto', display: 'flex', gap: 1, flexWrap: 'wrap' }}>
            {/* Gap 1: the Brew Log in its own tab. */}
            <Button variant="outlined" component="a" href={`/recipes/${recipe.id}/versions/${draft.id}/brew-log?turn=1`} target="_blank" rel="noopener" data-testid="recipe-show-brew-log">
              Show Brew Log
            </Button>
            {!isDevice && !retired && !gone && (
              <Button variant="text" color="error" onClick={() => (setBar('retire'), setBarError(null), qc.invalidateQueries({ queryKey: ['recipe', recipe.id] }))} data-testid="recipe-retire">
                Retire recipe
              </Button>
            )}
            {!isDevice && retired && (
              <Button
                variant="outlined"
                disabled={busy}
                onClick={() =>
                  runBar(async () => {
                    await setRecipeStatus(recipe.id, 'in_use')
                    await refresh()
                  })
                }
                data-testid="recipe-unretire"
              >
                Put back in use
              </Button>
            )}
            {!readOnly && draft.status === 'draft' && (
              <>
                {canDiscard && (
                  <Button variant="text" color="error" onClick={() => (setBar('discard'), setBarError(null))} data-testid="recipe-discard">
                    Discard draft
                  </Button>
                )}
                <Button variant="contained" onClick={() => (setBar('publish'), setBarError(null))} data-testid="recipe-publish">
                  Publish
                </Button>
              </>
            )}
            {!isDevice && !retired && !gone && (
              <Button
                variant={draft.status === 'published' ? 'contained' : 'outlined'}
                onClick={() => {
                  setDraftName(nextDraftName(recipe.drafts))
                  setBarError(null)
                  setBar('new')
                }}
                data-testid="recipe-new-draft"
              >
                New draft
              </Button>
            )}
          </Box>
        </Box>
        {!!recipe.notes?.length && (
          <Box sx={{ mt: 0.5 }} data-testid="recipe-notes">
            {recipe.notes.map((n) => (
              <Typography key={n.id} variant="caption" color="text.secondary" sx={{ display: 'block' }} data-testid="recipe-note">
                {n.text}
              </Typography>
            ))}
          </Box>
        )}
        {stale && (
          <Typography variant="body2" sx={{ mt: 1, color: GOLD }} data-testid="recipe-stale-base">
            {stale}
          </Typography>
        )}
        {gone && (
          <Alert severity="warning" sx={{ mt: 1 }} data-testid="recipe-gone">
            This draft was discarded by someone else.{' '}
            <Link component={RouterLink} to={`/recipes/${recipe.id}`} data-testid="recipe-gone-back">
              Back to the recipe
            </Link>
          </Alert>
        )}
        {draft.status === 'draft' && !isDevice && !retired && !gone && (
          <Typography variant="caption" color={saveState === 'failed' || saveState === 'refused' ? 'error' : 'text.secondary'} sx={{ display: 'block', mt: 0.5 }} data-testid="recipe-save-state">
            {saveState === 'saving' ? 'Saving…' : saveState === 'saved' ? 'Saved' : saveState === 'failed' ? 'Not saved.' : saveState === 'refused' ? 'Not saved: see why in red.' : 'Changes save as you go.'}
            {saveState === 'failed' && (
              <Button size="small" onClick={() => queue.retry()} data-testid="recipe-save-retry">
                Retry
              </Button>
            )}
          </Typography>
        )}

        {bar === 'publish' && (
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, alignItems: 'center', mt: 1 }} data-testid="recipe-publish-bar">
            <Typography variant="body2">Publish as</Typography>
            {(['minor', 'major'] as const).map((kind) => (
              <Button
                key={kind}
                variant="outlined"
                disabled={busy || pending}
                onClick={() =>
                  runBar(async () => {
                    const { version: v, moveBatches } = await publish(draft.id, kind, draftRef.current.lock_version)
                    await refresh()
                    await qc.invalidateQueries({ queryKey: ['recipe_version', v.id] })
                    setDraft(v)
                    // D67 §4.3: unbrewed batches on an earlier version: offer to move them.
                    if (moveBatches.length) setMoving({ id: v.id, label: v.label, batches: moveBatches })
                  })
                }
                data-testid={`recipe-publish-${kind}`}
              >
                {kind === 'minor' ? `Minor ${numbers.minor}` : `Major ${numbers.major}`}
              </Button>
            ))}
            <Button onClick={() => setBar(null)} data-testid="recipe-bar-cancel">
              Cancel
            </Button>
          </Box>
        )}
        {bar === 'new' && (
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, alignItems: 'center', mt: 1 }} data-testid="recipe-new-draft-bar">
            <TextField size="small" label="Draft name" value={draftName} onChange={(e) => setDraftName(e.target.value)} slotProps={{ htmlInput: { 'data-testid': 'recipe-new-draft-name' } }} />
            <Button
              variant="contained"
              disabled={busy || !draftName.trim()}
              onClick={() =>
                runBar(async () => {
                  const v = await newDraft(draft.id, draftName.trim())
                  await refresh()
                  go(v.id)
                })
              }
              data-testid="recipe-new-draft-make"
            >
              Make draft
            </Button>
            <Button onClick={() => setBar(null)} data-testid="recipe-bar-cancel">
              Cancel
            </Button>
          </Box>
        )}
        {bar === 'rename' && (
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, alignItems: 'center', mt: 1 }} data-testid="recipe-rename-bar">
            {/* Stop 7b (gap 22): opens with the name selected; Enter saves, Esc cancels. */}
            <TextField
              size="small"
              label={published ? 'Version name' : 'Draft name'}
              value={draftName}
              inputRef={renameInput}
              onFocus={(e) => e.target.select()}
              onChange={(e) => setDraftName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  if (canRename) rename()
                } else if (e.key === 'Escape') {
                  e.preventDefault()
                  setBar(null)
                }
              }}
              slotProps={{ htmlInput: { 'data-testid': 'recipe-rename-name' } }}
            />
            <Button variant="contained" disabled={!canRename} onClick={rename} data-testid="recipe-rename-save">
              Rename
            </Button>
            <Button onClick={() => setBar(null)} data-testid="recipe-bar-cancel">
              Cancel
            </Button>
          </Box>
        )}
        {bar === 'retire' && (
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, alignItems: 'center', mt: 1 }} data-testid="recipe-retire-bar">
            <Typography variant="body2">Retire {recipe.name}? It leaves the recipe lists and can't be changed until it's put back in use.</Typography>
            {retireUsedText(recipe.planned_batches) && (
              <Typography variant="body2" sx={{ width: '100%' }} data-testid="recipe-retire-used">
                {retireUsedText(recipe.planned_batches)}
              </Typography>
            )}
            <Button
              color="error"
              variant="contained"
              disabled={busy || pending}
              onClick={() =>
                runBar(async () => {
                  await setRecipeStatus(recipe.id, 'retired')
                  await refresh()
                })
              }
              data-testid="recipe-retire-confirm"
            >
              Retire
            </Button>
            <Button onClick={() => setBar(null)} data-testid="recipe-bar-cancel">
              Cancel
            </Button>
          </Box>
        )}
        {bar === 'discard' && (
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, alignItems: 'center', mt: 1 }} data-testid="recipe-discard-bar">
            <Typography variant="body2">Discard {draft.name}? Its changes go; published versions stay.</Typography>
            <Button
              color="error"
              variant="contained"
              disabled={busy || pending}
              onClick={() =>
                runBar(async () => {
                  await discardDraft(draft.id, draftRef.current.lock_version)
                  await refresh()
                  navigate(`/recipes/${recipe.id}`)
                })
              }
              data-testid="recipe-discard-confirm"
            >
              Discard
            </Button>
            <Button onClick={() => setBar(null)} data-testid="recipe-bar-cancel">
              Cancel
            </Button>
          </Box>
        )}
        {barError && (
          <Alert severity="error" sx={{ mt: 1 }} data-testid="recipe-bar-error">
            {barError}
          </Alert>
        )}
      </Paper>

      {moving && (
        <MoveBatchesDialog
          versionId={moving.id}
          versionLabel={moving.label}
          batches={moving.batches}
          onClose={(moved) => {
            setMoving(null)
            if (moved) {
              setMoved(`${moved} ${moved === 1 ? 'batch' : 'batches'} moved to ${moving.label}.`)
              void qc.invalidateQueries({ queryKey: ['production'] })
            }
          }}
        />
      )}
      <Snackbar open={!!moved} autoHideDuration={5000} onClose={() => setMoved(null)} message={moved} data-testid="move-batches-done" />

      <ConfirmDialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        onConfirm={doDelete}
        title={`Delete version ${draft.label}?`}
        message={`Version ${draft.label} and its lines are deleted for good. The recipe keeps a note that you deleted it.`}
        confirmLabel="Delete version"
        testId="recipe-delete-confirm"
      >
        {deleteError && (
          <Alert severity="error" sx={{ mt: 2 }} data-testid="recipe-delete-error">
            {deleteError}
          </Alert>
        )}
      </ConfirmDialog>

      {conflict && (
        <Alert severity="warning" sx={{ mb: 2 }} onClose={() => setConflict(null)} data-testid="recipe-conflict">
          {conflict}
        </Alert>
      )}
      {refusal && (
        <Alert severity="error" sx={{ mb: 2 }} onClose={() => setRefusal(null)} data-testid="recipe-error">
          {refusal}
        </Alert>
      )}
      {scale && !readOnly && (
        <Alert
          severity="info"
          sx={{ mb: 2 }}
          data-testid="recipe-scale-bar"
          action={
            <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
              <Button size="small" variant="contained" onClick={doScale} data-testid="recipe-scale">
                Scale ingredients (×{scale.ratio.toFixed(3)})
              </Button>
              <Button size="small" onClick={() => setScale(null)} data-testid="recipe-keep">
                Keep amounts
              </Button>
            </Box>
          }
        >
          Yield changed from {fmtVolume(scale.from)} to {fmtVolume(scale.to)} bbl. Ingredient amounts stay the same, so OG, IBU, and color were recalculated.
        </Alert>
      )}

      <CellContext.Provider value={cellCtx}>
      <SummaryBar version={draft} equation={equation} onEquation={setEquation} />

      <TopBar version={draft} readOnly={readOnly} open={!folded.top} onToggle={() => toggle('top')} setValue={setValue} step={step} />

      {SECTIONS.map(({ key, title }) => {
        const lines = draft.lines.filter((l) => l.section === key)
        // Stop 8 (gap 32): a line whose pick hasn't saved reads as the pick.
        const picking = (l: Line) => {
          const p = cells[`${key}-${l.id}-name`]
          return p ? catalog.options[key].find((o) => o.key === p.text) : undefined
        }
        const name = (l: Line) => shownName(l, picking)
        const ctx = {
          section: key as Section,
          readOnly,
          options: catalog.options[key],
          calc: draft.calc,
          equation,
          fermTempF: draft.ferm_temp_f,
          update: (l: Line, attrs: Record<string, unknown>, cell?: { key: string; text: string }) => send(draftCalls.updateLine(vid, l.id, attrs), cell),
          add: (attrs: Record<string, unknown>) => commit(draftCalls.addLine(vid, attrs)),
          picking: readOnly ? undefined : picking,
          sent: (cell: string) => cells[cell]?.text,
        }
        return (
          <Fold key={key} title={title} summary={sectionSummary(lines, name)} open={!folded[key]} onToggle={() => toggle(key)} testId={`section-${key}`}>
            <RecipeGrid<Line>
              testId={`grid-${key}`}
              rows={lines}
              columns={sectionColumns(ctx)}
              readOnly={readOnly}
              label={name}
              onReorder={(ids) => commitAndWait(draftCalls.orderLines(vid, key, ids))}
              onRemove={remove}
              after={key === 'hop_brew_day' ? bitteringRow : undefined}
            />
          </Fold>
        )
      })}

      <Fold title="Water" summary={ionSummary(draft)} open={!folded.water} onToggle={() => toggle('water')} testId="section-water">
        <WaterSection version={draft} salts={catalog.salts} readOnly={readOnly} onSalts={(rows, cell) => send(draftCalls.salts(vid, rows), cell)} />
      </Fold>
      </CellContext.Provider>

      <Snackbar
        open={removed.length > 0}
        message={removed.length === 1 ? `Removed ${lineLabel(removed[0].line)}` : removed.length > 1 ? `Removed ${removed.length} lines` : ''}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
        action={
          <Button color="inherit" size="small" onClick={restore} data-testid="recipe-undo">
            Undo
          </Button>
        }
        slotProps={{ content: { 'data-testid': 'recipe-undo-bar' } as object }}
      />
    </>
  )
}
