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
import {
  deletePublished,
  discardDraft,
  draftCalls,
  getVersion,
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
  type MoveCandidate,
  type Recipe,
  type Version,
  versionCalls,
} from '../../lib/recipes'
import { fmtVolume } from '../../lib/recipeFormat'
import useRecipeCatalog from './useRecipeCatalog'
import useRecipeWrites from './useRecipeWrites'
import RecipeBody from './RecipeBody'
import useUnsavedWarning from '../../hooks/useUnsavedWarning'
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
  const retired = recipe.status === 'retired'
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
    w.setCells(() => ({}))
    w.setRefusal(null)
    w.setDraft(v)
    w.setConflict(sentence)
    qc.setQueryData(['recipe', recipe.id], r)
    void qc.invalidateQueries({ queryKey: ['recipes'] })
  }
  // D66 Stop 1: the saves, shared with the batch's own recipe.
  const w = useRecipeWrites(initial, settle)
  const { draft, setDraft, draftRef, saveState, gone, queue, send, commit, commitAndWait } = w
  const readOnly = isDevice || draft.status === 'published' || retired || gone
  // 6503: leaving with saves waiting or failed asks first.
  const unsavedWarning = useUnsavedWarning(w.unsaved)
  const calls = useMemo(() => versionCalls(initial.id), [initial.id])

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
  // Gap 15: a draft copied from a draft names it and its published base.
  const based = refBasedOn(draft)
  const versionLabel = draft.status === 'draft' ? `${draft.name}${based ? ` · ${based}` : ''}` : `Version ${draft.display_label ?? draft.label}`
  const canDiscard = recipe.published.length > 0

  const scaleNotice = scale && !readOnly && (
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
      )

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

      {unsavedWarning}
      <RecipeBody source="version" w={w} calls={calls} readOnly={readOnly} catalog={catalog} setValue={setValue} notice={scaleNotice} />
    </>
  )
}
