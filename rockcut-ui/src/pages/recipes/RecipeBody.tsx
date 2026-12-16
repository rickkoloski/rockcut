import { useEffect, useState, type ReactNode } from 'react'
import { Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, Menu, MenuItem, Snackbar, TextField, Typography } from '@mui/material'
import MoreVertIcon from '@mui/icons-material/MoreVert'
import parseApiError from '../../lib/parseApiError'
import { SECTIONS, ionSummary, recipeError, type Equation, type Line, type RecipeCalls, type Section, type Step } from '../../lib/recipes'
import { fmtWeight } from '../../lib/recipeFormat'
import RecipeGrid from './RecipeGrid'
import Fold from './Fold'
import { CellContext } from './cellContext'
import SummaryBar from './SummaryBar'
import TopBar from './TopBar'
import WaterSection from './WaterSection'
import { lineLabel, sectionColumns, sectionSummary, shownName } from './sectionColumns'
import type useRecipeCatalog from './useRecipeCatalog'
import type { RecipeWrites } from './useRecipeWrites'

// D66 Stop 1 (brief item 8): the recipe editor's body (summary, top bar,
// ingredient sections, water, Undo), shared by the version editor
// (RecipeEditorPage) and the batch's own recipe (BatchRecipeEditorPage).
// `source` says which:
//   * version: ✕ removes a line with Undo for 10 s (D68 Stop 7d);
//   * batch: ✕ on a line from the recipe skips it (kept, dimmed, Put back);
//     ✕ on a line added on the batch removes it with Undo; each line's ⋮ has
//     Split line…; the product cell replaces the line's product; the top bar
//     (values and mash steps) is read only (Stop 5).

const GOLD = '#b8860b'

/** ✕ removes a line, with Undo for 10 s. */
const UNDO_MS = 10_000

/** The time, for the Undo deadlines (read in event handlers and timers only). */
const clock = () => Date.now()

interface Props {
  source: 'version' | 'batch'
  w: RecipeWrites
  calls: RecipeCalls
  readOnly: boolean
  catalog: ReturnType<typeof useRecipeCatalog>
  /** Shown under the conflict and refusal (the version editor's Scale bar). */
  notice?: ReactNode
  /** The top bar's yield write (the version editor offers to scale after it). */
  setValue?: (attrs: Record<string, unknown>, cell?: { key: string; text: string }) => void
}

export default function RecipeBody({ source, w, calls, readOnly, catalog, notice, setValue }: Props) {
  const { draft, cells } = w
  const batch = source === 'batch'
  const [equation, setEquation] = useState<Equation>(draft.calc.ibu.equation)
  const [folded, setFolded] = useState<Record<string, boolean>>({})
  // Stop 7d (gap 31): every removal is undoable for its own 10 s; those
  // still undoable share one Undo bar, and Undo brings them all back.
  const [removed, setRemoved] = useState<{ line: Line; order: number[]; until: number }[]>([])
  const [menu, setMenu] = useState<{ el: HTMLElement; line: Line } | null>(null)
  const [splitting, setSplitting] = useState<Line | null>(null)
  const toggle = (key: string) => setFolded((f) => ({ ...f, [key]: !f[key] }))

  /** A line from the recipe on a batch: ✕ skips it (kept, shown dimmed). */
  const fromRecipe = (l: Line) => batch && (l.batch_line_id == null || l.source_line_id != null)

  const remove = (line: Line) => {
    if (fromRecipe(line)) return w.commit(calls.removeLine(line))
    const order = draft.lines.filter((l) => l.section === line.section).map((l) => l.id)
    w.commit(calls.removeLine(line))
    const now = clock()
    setRemoved((r) => [...r.filter((x) => x.until > now), { line, order, until: now + UNDO_MS }])
  }

  const restore = () => {
    const now = clock()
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
    w.setRefusal(null)
    w.queue.push({
      key,
      // Stop 9 (gap 34): kept as refused, so the save line says so (not Saved).
      onRefused: (err) => w.setRefusal(recipeError(err, parseApiError)),
      send: async (lock) => {
        const added = await calls.addLine({
          ...(batch ? {} : { restore_of: line.id }),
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
        return calls.orderLines(line.section, ids, added.lines)(added.lock_version)
      },
    })
  }

  useEffect(() => {
    if (removed.length === 0) return
    // Each removal leaves the bar at its own deadline.
    const next = Math.min(...removed.map((x) => x.until))
    const t = setTimeout(() => setRemoved((r) => r.filter((x) => x.until > clock())), Math.max(0, next - clock()))
    return () => clearTimeout(t)
  }, [removed])

  const step = {
    add: (attrs: Record<string, unknown>) => w.commit(calls.addStep(attrs)),
    update: (s: Step, attrs: Record<string, unknown>, cell?: { key: string; text: string }) => w.send(calls.updateStep(s, attrs), cell),
    remove: (s: Step) => w.commit(calls.removeStep(s)),
    order: (ids: number[]) => w.commitAndWait(calls.orderSteps(ids, draft.steps)),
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
          <Button size="small" variant="outlined" onClick={() => w.commit(calls.updateLine(line, { amount_text: b.suggested_lb!.toFixed(2) }))} data-testid="bittering-use">
            Use {b.suggested_lb!.toFixed(2)} lb
          </Button>
        )}
      </Box>
    )
  }

  // The batch's own line: skipped (Put back), or changed from the recipe's amount.
  const batchRow = (line: Line) => {
    if (!batch) return null
    const changed = !line.skipped && line.planned_amount != null && line.planned_amount !== line.amount
    if (!line.skipped && !changed && line.source_line_id !== null) return null
    const added = line.batch_line_id != null && line.source_line_id == null
    return (
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, px: 2, py: 0.25, bgcolor: 'action.hover', borderBottom: '1px solid', borderColor: 'divider' }} data-testid="own-line-note" data-line={line.id}>
        <Typography variant="caption" color="text.secondary">
          {line.skipped ? 'Skipped on this batch.' : added ? 'Added on this batch.' : `The recipe has ${fmtWeight(line.planned_amount!)} ${line.unit ?? ''}`.trim() + '.'}
        </Typography>
        {line.skipped && !readOnly && (
          <Button size="small" onClick={() => w.commit(calls.updateLine(line, { skipped: false }))} data-testid="own-line-put-back">
            Put back
          </Button>
        )}
      </Box>
    )
  }

  const after = (line: Line) => {
    const rows = [line.section === 'hop_brew_day' ? bitteringRow(line) : null, batchRow(line)].filter(Boolean)
    return rows.length ? <>{rows}</> : null
  }

  return (
    <>
      {w.conflict && (
        <Alert severity="warning" sx={{ mb: 2 }} onClose={() => w.setConflict(null)} data-testid="recipe-conflict">
          {w.conflict}
        </Alert>
      )}
      {w.refusal && (
        <Alert severity="error" sx={{ mb: 2 }} onClose={() => w.setRefusal(null)} data-testid="recipe-error">
          {w.refusal}
        </Alert>
      )}
      {notice}

      <CellContext.Provider value={w.cellCtx}>
        <SummaryBar version={draft} equation={equation} onEquation={setEquation} />

        <TopBar version={draft} readOnly={readOnly || batch} stepsReadOnly={readOnly} open={!folded.top} onToggle={() => toggle('top')} setValue={setValue ?? ((attrs, cell) => w.send(calls.values(attrs), cell))} step={step} />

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
            update: (l: Line, attrs: Record<string, unknown>, cell?: { key: string; text: string }) => w.send(calls.updateLine(l, attrs), cell),
            add: (attrs: Record<string, unknown>) => w.commit(calls.addLine(attrs)),
            picking: readOnly ? undefined : picking,
            sent: (cell: string) => cells[cell]?.text,
          }
          const columns = sectionColumns(ctx)
          if (batch && !readOnly && calls.splitLine)
            columns.push({
              key: 'more',
              header: '',
              width: '36px',
              align: 'center',
              cell: (l: Line) => (
                <IconButton size="small" aria-label={`More for ${name(l)}`} onClick={(e) => setMenu({ el: e.currentTarget, line: l })} data-testid={`own-line-menu-${l.id}`}>
                  <MoreVertIcon fontSize="small" />
                </IconButton>
              ),
            })
          return (
            <Fold key={key} title={title} summary={sectionSummary(lines.filter((l) => !l.skipped), name)} open={!folded[key]} onToggle={() => toggle(key)} testId={`section-${key}`}>
              <RecipeGrid<Line>
                testId={`grid-${key}`}
                rows={lines}
                columns={columns}
                readOnly={readOnly}
                label={name}
                onReorder={(ids) => w.commitAndWait(calls.orderLines(key, ids, lines))}
                onRemove={remove}
                after={after}
                muted={batch ? (l) => !!l.skipped : undefined}
              />
            </Fold>
          )
        })}

        <Fold title="Water" summary={ionSummary(draft)} open={!folded.water} onToggle={() => toggle('water')} testId="section-water">
          <WaterSection version={draft} salts={catalog.salts} readOnly={readOnly} onSalts={(rows, cell) => w.send(calls.salts(rows), cell)} />
        </Fold>
      </CellContext.Provider>

      <Menu anchorEl={menu?.el} open={!!menu} onClose={() => setMenu(null)}>
        <MenuItem
          disabled={!menu?.line.amount || !!menu?.line.skipped || !!menu?.line.auto}
          onClick={() => {
            setSplitting(menu!.line)
            setMenu(null)
          }}
          data-testid="own-line-split"
        >
          Split line…
        </MenuItem>
        {menu && fromRecipe(menu.line) && (
          <MenuItem
            onClick={() => {
              const l = menu.line
              setMenu(null)
              w.commit(l.skipped ? calls.updateLine(l, { skipped: false }) : calls.removeLine(l))
            }}
            data-testid="own-line-skip"
          >
            {menu.line.skipped ? 'Put back' : 'Skip on this batch'}
          </MenuItem>
        )}
      </Menu>
      {splitting && calls.splitLine && (
        <SplitDialog
          line={splitting}
          onClose={() => setSplitting(null)}
          onSplit={(amount) => w.commitAndWait(calls.splitLine!(splitting, { amount_text: amount }), `split-${splitting.id}`)}
        />
      )}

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

/** Split line…: part of the line's amount goes to a new line under it (pick its product there). */
function SplitDialog({ line, onClose, onSplit }: { line: Line; onClose: () => void; onSplit: (amount: string) => Promise<unknown> }) {
  const [amount, setAmount] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const unit = line.unit ?? ''
  const go = async () => {
    setBusy(true)
    setError(null)
    try {
      await onSplit(amount.trim())
      onClose()
    } catch (err) {
      setError(recipeError(err, parseApiError))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Dialog open onClose={onClose} data-testid="own-split-dialog" fullWidth maxWidth="xs">
      <DialogTitle>Split {lineLabel(line)}</DialogTitle>
      <DialogContent>
        <Typography variant="body2" sx={{ mb: 2 }}>
          Move part of its {fmtWeight(line.amount ?? '0')} {unit} to a new line under it. Then pick the new line's product, if it's another one.
        </Typography>
        <TextField
          autoFocus
          fullWidth
          size="small"
          label={`New line's amount${unit ? ` (${unit})` : ''}`}
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && amount.trim() && !busy) {
              e.preventDefault()
              void go()
            }
          }}
          slotProps={{ htmlInput: { inputMode: 'decimal', 'data-testid': 'own-split-amount' } }}
        />
        {error && (
          <Alert severity="error" sx={{ mt: 2 }} data-testid="own-split-error">
            {error}
          </Alert>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="contained" disabled={!amount.trim() || busy} onClick={() => void go()} data-testid="own-split-save">
          Split
        </Button>
      </DialogActions>
    </Dialog>
  )
}
