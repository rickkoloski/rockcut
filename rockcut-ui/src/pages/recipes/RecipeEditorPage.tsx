import { useEffect, useMemo, useRef, useState } from 'react'
import { Link as RouterLink, useNavigate, useParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert, Box, Button, Chip, CircularProgress, MenuItem, Paper, Snackbar, TextField, Typography } from '@mui/material'
import api from '../../lib/api'
import parseApiError from '../../lib/parseApiError'
import useIsDevice from '../../hooks/useIsDevice'
import PageHeader from '../../components/PageHeader'
import ItemNotFound from '../../components/ItemNotFound'
import { httpStatus, retryUnless404 } from '../../lib/notFound'
import { draftQueue, type QueueState } from '../../lib/draftQueue'
import {
  SECTIONS,
  discardDraft,
  draftCalls,
  getVersion,
  ionSummary,
  newDraft,
  nextDraftName,
  nextNumbers,
  publish,
  recipeError,
  staleBase,
  type DraftCall,
  type Equation,
  type Line,
  type Recipe,
  type Section,
  type Step,
  type Version,
} from '../../lib/recipes'
import { fmtVolume, fmtWeight } from '../../lib/recipeFormat'
import RecipeGrid from './RecipeGrid'
import Fold from './Fold'
import SummaryBar from './SummaryBar'
import TopBar from './TopBar'
import WaterSection from './WaterSection'
import { lineLabel, sectionColumns, sectionSummary } from './sectionColumns'
import useRecipeCatalog from './useRecipeCatalog'

// D68 §6 (Stop 3): the recipe editor. `/recipes/:id` opens the version in
// use (the latest published; a never-published recipe: its draft),
// `/recipes/:id/versions/:vid` any version. A draft saves each committed
// cell through one queue (lead decisions 6); every number shown is the last
// answer's `calc` (§6.6). Published versions, and the brewhouse device, are
// read-only: no cells, no Publish / New draft / Discard, no handles.

const GOLD = '#b8860b'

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
  const readOnly = isDevice || draft.status === 'published'
  const [saveState, setSaveState] = useState<QueueState | 'saved' | null>(null)
  const [conflict, setConflict] = useState<string | null>(null)
  const [refusal, setRefusal] = useState<string | null>(null)
  const [equation, setEquation] = useState<Equation>(initial.calc.ibu.equation)
  const [folded, setFolded] = useState<Record<string, boolean>>({})
  const [bar, setBar] = useState<null | 'publish' | 'new' | 'discard'>(null)
  const [draftName, setDraftName] = useState('')
  const [barError, setBarError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [scale, setScale] = useState<null | { from: number; to: number; ratio: number }>(null)
  const [undo, setUndo] = useState<null | { line: Line; order: number[] }>(null)
  const draftRef = useRef(draft)
  draftRef.current = draft

  const queue = useMemo(
    () =>
      draftQueue<Version>({
        lockVersion: () => draftRef.current.lock_version,
        saved: (v) => {
          setDraft(v)
          setConflict(null)
        },
        conflict: (v, sentence) => {
          setDraft(v)
          setConflict(sentence)
        },
        refused: (err) => setRefusal(recipeError(err, parseApiError)),
        state: (s) => setSaveState(s === 'idle' ? 'saved' : s),
      }),
    [],
  )

  const commit = (call: DraftCall) => {
    setRefusal(null)
    queue.push({ send: call })
  }
  const commitAndWait = (call: DraftCall) =>
    new Promise<Version>((resolve, reject) =>
      queue.push({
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
  const setValue = (attrs: Record<string, unknown>) => {
    if (!('target_yield_bbl' in attrs)) return commit(draftCalls.values(vid, attrs))
    // §6.5: a yield change keeps the amounts; the bar offers to scale them.
    const before = draftRef.current.calc.volumes
    commit(async (lock) => {
      const v = await draftCalls.values(vid, attrs)(lock)
      if (v.calc.volumes.target_yield !== before.target_yield)
        // §6.5: the wort's ratio at knockout (7 → 3.5 bbl: ×0.546), so OG comes back.
        setScale({ from: before.target_yield, to: v.calc.volumes.target_yield, ratio: v.calc.volumes.knockout / before.knockout })
      return v
    })
  }

  const remove = (line: Line) => {
    const order = draft.lines.filter((l) => l.section === line.section).map((l) => l.id)
    commit(draftCalls.removeLine(vid, line.id))
    setUndo({ line, order })
  }

  const restore = () => {
    if (!undo) return
    const { line, order } = undo
    setUndo(null)
    commit(async (lock) => {
      const added = await draftCalls.addLine(vid, {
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
      const known = new Set(order)
      const fresh = added.lines.find((l) => l.section === line.section && !known.has(l.id))
      const present = new Set(added.lines.filter((l) => l.section === line.section).map((l) => l.id))
      if (!fresh) return added
      const ids = order.map((i) => (i === line.id ? fresh.id : i)).filter((i) => present.has(i))
      return draftCalls.orderLines(vid, line.section, ids)(added.lock_version)
    })
  }

  useEffect(() => {
    if (!undo) return
    const t = setTimeout(() => setUndo(null), 10_000)
    return () => clearTimeout(t)
  }, [undo])

  const doScale = () => {
    if (!scale) return
    const r = scale.ratio
    const scaled = (v: string) => String(Number((Number(v) * r).toFixed(4)))
    for (const l of draft.lines) {
      if (!l.amount || l.auto || l.section === 'yeast') continue
      commit(draftCalls.updateLine(vid, l.id, { amount_text: scaled(l.amount) }))
    }
    if (draft.salts.length)
      commit(
        draftCalls.salts(
          vid,
          draft.salts.map((s) => ({ ingredient_id: s.ingredient.id, mash_oz: scaled(s.mash_oz), lauter_oz: scaled(s.lauter_oz), kettle_oz: scaled(s.kettle_oz) })),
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
  const numbers = nextNumbers(draft.latest_published)
  const stale = staleBase(draft)
  const toggle = (key: string) => setFolded((f) => ({ ...f, [key]: !f[key] }))

  const step = {
    add: (attrs: Record<string, unknown>) => commit(draftCalls.addStep(vid, attrs)),
    update: (s: Step, attrs: Record<string, unknown>) => commit(draftCalls.updateStep(vid, s.id, attrs)),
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
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, px: 2, py: 0.5, bgcolor: gold ? 'rgba(184,134,11,0.12)' : 'action.hover', borderBottom: '1px solid', borderColor: 'divider' }} data-testid="bittering-row" data-off={gold ? 'true' : 'false'}>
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

  const versionLabel = draft.status === 'draft' ? `${draft.name}${draft.based_on ? ` · based on ${draft.based_on.label}` : ''}` : `Version ${draft.label}`

  return (
    <>
      <PageHeader breadcrumbs={[{ label: 'Home', to: '/' }, { label: 'Recipes', to: '/recipes' }, { label: recipe.name }]} title={recipe.name} />

      <Paper variant="outlined" sx={{ p: 1.5, mb: 2 }} data-testid="recipe-titlebar">
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, alignItems: 'center' }}>
          <Typography variant="h6" component="h1" sx={{ mr: 1 }} data-testid="recipe-name">
            {recipe.name}
          </Typography>
          <Chip label={versionLabel} size="small" color={draft.status === 'draft' ? 'warning' : 'default'} data-testid="recipe-version-label" />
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
                {d.based_on ? ` · based on ${d.based_on.label}` : ''}
                {d.updated_by ? ` · ${d.updated_by.name}` : ''}
              </MenuItem>
            ))}
            {recipe.published.map((p) => (
              <MenuItem key={p.id} value={p.id} data-testid={`version-option-${p.id}`}>
                Version {p.label}
              </MenuItem>
            ))}
          </TextField>
          <Box sx={{ ml: 'auto', display: 'flex', gap: 1, flexWrap: 'wrap' }}>
            <Button variant="outlined" component={RouterLink} to={`/recipes/${recipe.id}/versions/${draft.id}/brew-log?turn=1`} data-testid="recipe-show-brew-log">
              Show Brew Log
            </Button>
            {!isDevice && draft.status === 'draft' && (
              <>
                <Button variant="text" color="error" onClick={() => (setBar('discard'), setBarError(null))} data-testid="recipe-discard">
                  Discard draft
                </Button>
                <Button variant="contained" onClick={() => (setBar('publish'), setBarError(null))} data-testid="recipe-publish">
                  Publish
                </Button>
              </>
            )}
            {!isDevice && (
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
        {stale && (
          <Typography variant="body2" sx={{ mt: 1, color: GOLD }} data-testid="recipe-stale-base">
            {stale}
          </Typography>
        )}
        {draft.status === 'draft' && !isDevice && (
          <Typography variant="caption" color={saveState === 'failed' ? 'error' : 'text.secondary'} sx={{ display: 'block', mt: 0.5 }} data-testid="recipe-save-state">
            {saveState === 'saving' ? 'Saving…' : saveState === 'saved' ? 'Saved' : saveState === 'failed' ? 'Not saved.' : 'Changes save as you go.'}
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
                    const v = await publish(draft.id, kind, draftRef.current.lock_version)
                    await refresh()
                    await qc.invalidateQueries({ queryKey: ['recipe_version', v.id] })
                    setDraft(v)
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

      <SummaryBar version={draft} equation={equation} onEquation={setEquation} />

      <TopBar version={draft} readOnly={readOnly} open={!folded.top} onToggle={() => toggle('top')} setValue={setValue} step={step} />

      {SECTIONS.map(({ key, title }) => {
        const lines = draft.lines.filter((l) => l.section === key)
        const ctx = {
          section: key as Section,
          readOnly,
          options: catalog.options[key],
          calc: draft.calc,
          equation,
          fermTempF: draft.ferm_temp_f,
          update: (l: Line, attrs: Record<string, unknown>) => commit(draftCalls.updateLine(vid, l.id, attrs)),
          add: (attrs: Record<string, unknown>) => commit(draftCalls.addLine(vid, attrs)),
        }
        return (
          <Fold key={key} title={title} summary={sectionSummary(lines)} open={!folded[key]} onToggle={() => toggle(key)} testId={`section-${key}`}>
            <RecipeGrid<Line>
              testId={`grid-${key}`}
              rows={lines}
              columns={sectionColumns(ctx)}
              readOnly={readOnly}
              label={lineLabel}
              onReorder={(ids) => commitAndWait(draftCalls.orderLines(vid, key, ids))}
              onRemove={remove}
              after={key === 'hop_brew_day' ? bitteringRow : undefined}
            />
          </Fold>
        )
      })}

      <Fold title="Water" summary={ionSummary(draft)} open={!folded.water} onToggle={() => toggle('water')} testId="section-water">
        <WaterSection version={draft} salts={catalog.salts} readOnly={readOnly} onSalts={(rows) => commit(draftCalls.salts(vid, rows))} />
      </Fold>

      <Snackbar
        open={!!undo}
        message={undo ? `Removed ${lineLabel(undo.line)}` : ''}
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
