import { useEffect, useState, type FormEvent } from 'react'
import { Alert, Box, Button, Checkbox, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, Link, TextField, Typography } from '@mui/material'
import LineRow, { type LineRowMenuItem } from '../../../components/LineRow'
import type { Layout } from '../../../hooks/useLayout'
import { usePhoneBackCloses } from '../../../hooks/useBackCloses'
import { num, numEntry, type ItemLot } from '../../../lib/brewDay'
import type { FermLine, FermRemovedLine, FermStep } from '../../../lib/fermentation'
import { AUTO, LotSelect } from '../turn/TurnLines'
import { SaveLine, type SaveState } from '../turn/common'
import { Link as RouterLink } from 'react-router-dom'
import { addedText, beforeSplitText, checkButtonText, drawLotsText, groupCountText, groupDoneText, noExtractText, notReadyText, perTurnText, removedWords, removeLabel, shortDate, type FermGroupBlock } from './fermStages'

// D69 Stop 2 (spec §5.2, decisions 4–7, L5, L7): one group of a day stage
// (a day's dry hops, fermentables or spices) and a process aid on its own.
// Every open line starts ticked, with its lot and amount as planned; untick
// any that didn't go in, or ⋮ → Change amount or lot… first; one Added at
// and one Check ("Check all 3 · 6.5 lb", counting down as lines are
// unticked). Once in: "✓ All 3 added 12/18 09:10 · Staff 2 on Brewhouse",
// with ✓ by each line, and ⋮ → Correct amount, lot, or time added… or
// Un-check. Lines are D72's `LineRow`.

/** Before Check: an amount or lot the person changed (sent with the Check). */
export interface LineEdit {
  amount?: string
  lotId?: number
}

export interface GroupHandlers {
  /** One Check for the ticked lines. Null: saved; else the refusal. */
  onCheck: (lines: { line: FermLine; edit?: LineEdit }[], addedAt: string, groupKey: string) => Promise<string | null>
  onCorrect: (line: FermLine) => void
  onUncheck: (line: FermLine) => void
  onRemove: (line: FermLine) => void
  /** D73 §6: the screen is a split's part ("Remove from this part"). */
  part: boolean
  /** L5: + Add to the Gantt, for a group or aid not on it. */
  onAddToGantt: ((lines: FermLine[]) => void) | null
  /** D72's guard: a dialog of the group's own (⋮ Change amount or lot…) is open, so the live refresh waits. */
  onDialog: (open: boolean) => void
}

/** Tells the screen while `open` (and on unmount), so its live refresh holds back. */
function useHoldWhile(open: boolean, onDialog: (open: boolean) => void) {
  useEffect(() => {
    if (!open) return
    onDialog(true)
    return () => onDialog(false)
  }, [open, onDialog])
}

/** "Fri 12/18 09:10" → "2026-12-18 09:10" for the API; "HH:MM" stays today's. */
const ADDED_HELPER = 'HH:MM today, or YYYY-MM-DD HH:MM'

function lotText(line: FermLine, edit: LineEdit | undefined, lots: ItemLot[]): string {
  if (line.check) return line.check.lots.map((l) => l.lot_number).join(' + ') || 'No lot'
  if (edit?.lotId != null) return lots.find((l) => l.id === edit.lotId)?.lot_number ?? 'Lot'
  if (line.draws.length > 0) return drawLotsText(line.draws)
  return line.item ? 'Source needed' : 'No lot'
}

function amountText(line: FermLine, edit: LineEdit | undefined): string {
  const a = line.check ? line.check.amount : (edit?.amount ?? line.amount)
  const u = line.check ? line.check.unit : line.unit
  return a == null ? '—' : `${num(a)}${u ? ` ${u}` : ''}`
}

function detailText(line: FermLine): string | null {
  const parts = [addedText(line) || perTurnText(line) || null, line.short && Number(line.short) > 0 && !line.check ? `${num(line.short)} ${line.unit ?? ''} not in stock`.trim() : null, notReadyText(line) || null]
  return parts.filter(Boolean).join(' · ') || null
}

/** DEV fix 3 (gap 1): "No extract set, so eOG is unchanged · Set it on the product" (null: it has one). */
export function NoExtract({ line, testId }: { line: FermLine; testId: string }) {
  if (!line.no_extract) return null
  return (
    <Typography variant="body2" sx={{ color: 'warning.dark', fontWeight: 600 }} data-testid={`${testId}-no-extract`}>
      {noExtractText(line)} ·{' '}
      <Link component={RouterLink} to={`/ingredients/products/${line.no_extract.product_id}`} data-testid={`${testId}-no-extract-link`}>
        Set it on the product
      </Link>
    </Typography>
  )
}

function menuFor(line: FermLine, readOnly: boolean, h: GroupHandlers, onChange: (() => void) | null): LineRowMenuItem[] {
  if (readOnly || line.read_only) return []
  if (line.check)
    return [
      { label: 'Correct amount, lot, or time added…', onClick: () => h.onCorrect(line), testId: `ferm-line-correct-${line.key}` },
      { label: 'Un-check', onClick: () => h.onUncheck(line), testId: `ferm-line-uncheck-${line.key}` },
    ]
  return [
    ...(onChange ? [{ label: 'Change amount or lot…', onClick: onChange, testId: `ferm-line-change-${line.key}` }] : []),
    { label: removeLabel(line, h.part), onClick: () => h.onRemove(line), danger: true, testId: `ferm-line-remove-${line.key}` },
  ]
}

function NotOnGantt({ step, onAdd, testId, lines }: { step: FermStep | null; onAdd: (() => void) | null; testId: string; lines: FermLine[] }) {
  if (step) return null
  // QA fix 4: dated before the split, a part can't add the step (it stayed on the parent): say so instead.
  const before = lines.find((l) => l.before_split)?.before_split
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
      <Typography component="span" sx={{ fontSize: 12, fontWeight: 600, color: 'warning.dark', border: '1px solid', borderColor: 'warning.main', borderRadius: 4, px: 1, py: 0.125 }} data-testid={`${testId}-not-on-gantt`}>
        Not on the Gantt
      </Typography>
      {before && (
        <Typography component="span" variant="body2" color="text.secondary" data-testid={`${testId}-before-split`}>
          {beforeSplitText(before)}
        </Typography>
      )}
      {onAdd && !before && (
        <Link component="button" type="button" onClick={onAdd} sx={{ fontSize: 13, fontWeight: 600, minHeight: 32 }} data-testid={`${testId}-add-to-gantt`}>
          + Add to the Gantt
        </Link>
      )}
    </Box>
  )
}

function AddedAtCheck({ label, disabled, busy, onCheck, testId, full, size }: { label: string; disabled: boolean; busy: boolean; onCheck: (addedAt: string) => void; testId: string; full: boolean; size: number }) {
  const [addedAt, setAddedAt] = useState('')
  return (
    <Box
      component="form"
      noValidate
      onSubmit={(e: FormEvent) => {
        e.preventDefault()
        if (!disabled && !busy) onCheck(addedAt.trim())
      }}
      // The phone: Added at above a full-width Check (the button's words need the width).
      sx={{ display: 'flex', flexDirection: full ? 'column' : 'row', gap: 0.75, alignItems: full ? 'stretch' : 'flex-end', width: full ? '100%' : undefined }}
    >
      <TextField
        size="small"
        label="Added at"
        placeholder="Now"
        value={addedAt}
        onChange={(e) => setAddedAt(e.target.value)}
        sx={{ width: full ? '100%' : 150, flexShrink: 0, '& .MuiInputBase-root': { height: size } }}
        slotProps={{ inputLabel: { shrink: true }, htmlInput: { 'aria-label': 'Time added', title: ADDED_HELPER, 'data-testid': `${testId}-added-at` } }}
      />
      <Button type="submit" variant="contained" disabled={disabled || busy} data-testid={`${testId}-check`} sx={{ minHeight: size, height: size, flex: '0 0 auto', fontWeight: 600, whiteSpace: 'nowrap' }}>
        {busy ? <CircularProgress size={18} /> : label}
      </Button>
    </Box>
  )
}

export function AdditionGroup({ group, lots, layout, readOnly: screenReadOnly, handlers, save, held }: { group: FermGroupBlock; lots: Record<string, ItemLot[]>; layout: Layout; readOnly: boolean; handlers: GroupHandlers; save?: SaveState; held?: string | null }) {
  // QA fix 3 (GAP 24): a split parent's group of lines checked before the split is read-only.
  const readOnly = screenReadOnly || group.lines.every((l) => l.read_only)
  const testId = `ferm-group-${group.key.replace(':', '-')}`
  const open = group.lines.filter((l) => !l.check)
  const [unticked, setUnticked] = useState<Set<string>>(new Set())
  const [edits, setEdits] = useState<Record<string, LineEdit>>({})
  const [changing, setChanging] = useState<FermLine | null>(null)
  const [busy, setBusy] = useState(false)
  // QA fix 3 (GAP 22): a Check's error is for the lines it sent; once they show checked (an answer lost after the
  // save, then the live refresh), it no longer applies.
  const [failed, setFailed] = useState<{ keys: string[]; message: string } | null>(null)
  const error = failed && failed.keys.some((k) => group.lines.some((l) => l.key === k && !l.check)) ? failed.message : null
  const ticked = open.filter((l) => !unticked.has(l.key))
  useHoldWhile(changing != null, handlers.onDialog)
  const done = groupDoneText(group.lines)
  const size = layout === 'tablet' ? 48 : layout === 'phone' ? 44 : 36
  const amounts = ticked.map((l) => ({ amount: edits[l.key]?.amount ?? l.amount, unit: l.unit }))

  const check = async (addedAt: string) => {
    setBusy(true)
    setFailed(null)
    const sent = ticked
    const err = await handlers.onCheck(
      sent.map((l) => ({ line: l, edit: edits[l.key] })),
      addedAt,
      group.key,
    )
    setBusy(false)
    if (err) setFailed({ keys: sent.map((l) => l.key), message: err })
    else {
      setUnticked(new Set())
      setEdits({})
    }
  }

  return (
    <Box sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 2, overflow: 'hidden' }} data-testid={testId} data-group={group.group}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25, px: 1.5, py: 1, bgcolor: 'action.hover', flexWrap: 'wrap' }}>
        <Typography sx={{ fontWeight: 700 }} data-testid={`${testId}-title`}>
          {group.title}
        </Typography>
        <Typography variant="body2" color="text.secondary" data-testid={`${testId}-count`}>
          {groupCountText(group)}
        </Typography>
        <Box sx={{ ml: 'auto' }}>
          <NotOnGantt step={group.step} lines={group.lines} onAdd={readOnly || !handlers.onAddToGantt ? null : () => handlers.onAddToGantt!(group.lines)} testId={testId} />
        </Box>
      </Box>
      <Box sx={{ px: layout === 'phone' ? 1 : 0.5, py: layout === 'phone' ? 1 : 0, display: 'flex', flexDirection: 'column', gap: layout === 'phone' ? 0.75 : 0 }}>
        {group.lines.map((l) => {
          const lineId = `ferm-line-${l.key}`
          const isTicked = !l.check && !unticked.has(l.key)
          const lead = l.check ? (
            <Typography component="span" sx={{ color: 'success.dark', fontWeight: 700, width: size, textAlign: 'center' }} data-testid={`${lineId}-done`}>
              ✓
            </Typography>
          ) : (
            <Checkbox
              checked={isTicked}
              disabled={readOnly}
              onChange={(e) =>
                setUnticked((u) => {
                  const n = new Set(u)
                  if (e.target.checked) n.delete(l.key)
                  else n.add(l.key)
                  return n
                })
              }
              slotProps={{ input: { 'aria-label': `${l.name} went in` } }}
              sx={{ width: size, height: size }}
              data-testid={`${lineId}-tick`}
            />
          )
          return (
            <LineRow
              key={l.key}
              testId={lineId}
              layout={layout}
              when=""
              lead={lead}
              name={l.name}
              detail={detailText(l)}
              lot={{ text: lotText(l, edits[l.key], lots[l.item ?? ''] ?? []) }}
              amount={amountText(l, edits[l.key])}
              done={l.check && !done ? `✓ Added ${[shortDate(l.check.added_on), l.check.added_time].filter(Boolean).join(' ')}${l.check.by ? ` · ${l.check.by.name}` : ''}` : null}
              menu={menuFor(l, readOnly, handlers, () => setChanging(l))}
              below={l.no_extract ? <NoExtract line={l} testId={lineId} /> : undefined}
            />
          )
        })}
      </Box>
      {!readOnly && open.length > 0 && (
        <Box sx={{ borderTop: '1px solid', borderColor: 'divider', px: 1.5, py: 1, display: 'flex', alignItems: 'center', gap: 1.5, flexWrap: 'wrap', justifyContent: 'space-between' }}>
          <Typography variant="caption" color="text.secondary" sx={{ flex: '1 1 220px' }} data-testid={`${testId}-hint`}>
            {ticked.length < open.length
              ? `${open.length - ticked.length} unticked: stays to do, still counts as need; ${group.step ? 'the step stays open until it’s in' : 'it stays on this day'}.`
              : 'Untick any that didn’t go in · ⋮ to change an amount or lot first'}
          </Typography>
          <AddedAtCheck label={checkButtonText(amounts, open.length)} disabled={ticked.length === 0} busy={busy} onCheck={(a) => void check(a)} testId={testId} full={layout === 'phone'} size={size} />
        </Box>
      )}
      {done && (
        <Typography variant="body2" sx={{ px: 1.5, py: 1, color: 'success.dark', fontWeight: 600, borderTop: '1px solid', borderColor: 'divider' }} data-testid={`${testId}-done`}>
          {done}
        </Typography>
      )}
      {(error || held || save) && (
        <Box sx={{ px: 1.5, pb: 1, display: 'flex', flexDirection: 'column', gap: 0.5 }}>
          {error && (
            <Alert severity="error" data-testid={`${testId}-error`}>
              {error}
            </Alert>
          )}
          {held && (
            <Alert severity="info" data-testid={`${testId}-held`}>
              {held}
            </Alert>
          )}
          <SaveLine save={save} />
        </Box>
      )}
      {changing && (
        <ChangeBeforeCheck
          line={changing}
          lots={lots[changing.item ?? ''] ?? []}
          edit={edits[changing.key]}
          onClose={() => setChanging(null)}
          onSave={(e) => {
            setEdits((x) => ({ ...x, [changing.key]: e }))
            setUnticked((u) => {
              const n = new Set(u)
              n.delete(changing.key)
              return n
            })
            setChanging(null)
          }}
        />
      )}
    </Box>
  )
}

/**
 * D73 §6: a day's removed lines, after its open and checked ones. The line and its amount are struck through; the
 * words and Undo aren't. Undo asks nothing (a shared device asks for a staff code), and a lost one keeps Retry.
 */
export function RemovedLines({ lines, part, layout, onUndo, saves }: { lines: FermRemovedLine[]; part: boolean; layout: Layout; onUndo: ((line: FermRemovedLine) => void) | null; saves: Record<string, SaveState> }) {
  const size = layout === 'tablet' ? 48 : layout === 'phone' ? 44 : 36
  return (
    <Box sx={{ border: '1px dashed', borderColor: 'divider', borderRadius: 2, px: 1.5, py: 0.5 }} data-testid="ferm-removed">
      {lines.map((l) => {
        const id = `ferm-removed-${l.key}`
        const words = removedWords(l, part)
        const save = saves[`back:${l.key}`]
        return (
          <Box key={l.key} sx={{ display: 'flex', alignItems: 'center', columnGap: 1.5, flexWrap: 'wrap', py: 0.5 }} data-testid={id}>
            <Box sx={{ flex: '1 1 200px', minWidth: 0 }}>
              <Typography component="s" sx={{ display: 'block', color: 'text.secondary', overflowWrap: 'anywhere' }} data-testid={`${id}-line`}>
                {words.line}
              </Typography>
              <Typography variant="caption" color="text.secondary" data-testid={`${id}-who`}>
                {words.who}
              </Typography>
            </Box>
            <Box sx={{ display: 'flex', alignItems: 'center', minHeight: size }}>
              <Typography variant="body2" component="span" color="text.secondary" data-testid={`${id}-what`}>
                {words.what}
                {onUndo ? ' ·' : ''}
              </Typography>
              {onUndo && (
                <Button onClick={() => onUndo(l)} disabled={save?.state === 'saving'} aria-label={`Undo: put back ${l.name}`} sx={{ minHeight: size, minWidth: size, fontWeight: 700 }} data-testid={`${id}-undo`}>
                  Undo
                </Button>
              )}
            </Box>
            {save && (
              <Box sx={{ flexBasis: '100%' }}>
                <SaveLine save={save} />
              </Box>
            )}
          </Box>
        )
      })}
    </Box>
  )
}

/** A process aid: one row, its own Added at and Check (decision 5). */
export function ProcessAidRow({ line, lots, layout, readOnly: screenReadOnly, handlers, step, save, held }: { line: FermLine; lots: Record<string, ItemLot[]>; layout: Layout; readOnly: boolean; handlers: GroupHandlers; step: FermStep | null; save?: SaveState; held?: string | null }) {
  const readOnly = screenReadOnly || !!line.read_only
  const lineId = `ferm-line-${line.key}`
  const [edit, setEdit] = useState<LineEdit | undefined>(undefined)
  const [changing, setChanging] = useState(false)
  useHoldWhile(changing, handlers.onDialog)
  const [addedAt, setAddedAt] = useState('')
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState<string | null>(null)
  // QA fix 3 (GAP 22): once the line shows checked, its Check's error no longer applies.
  const error = line.check ? null : failed
  const check = async () => {
    setBusy(true)
    setFailed(null)
    const err = await handlers.onCheck([{ line, edit }], addedAt.trim(), `aid:${line.key}`)
    setBusy(false)
    if (err) setFailed(err)
    else setEdit(undefined)
  }
  return (
    <Box sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 2, px: 0.5, pb: 0.5 }} data-testid={`ferm-aid-${line.key}`}>
      <LineRow
        testId={lineId}
        layout={layout}
        when="Process aid"
        name={line.name}
        detail={detailText(line)}
        lot={{ text: lotText(line, edit, lots[line.item ?? ''] ?? []) }}
        amount={amountText(line, edit)}
        done={line.check ? `✓ Added ${[shortDate(line.check.added_on), line.check.added_time].filter(Boolean).join(' ')}${line.check.by ? ` · ${line.check.by.name}` : ''}` : null}
        check={readOnly || line.check ? null : { addedAt, onAddedAt: setAddedAt, onCheck: () => void check(), busy }}
        menu={menuFor(line, readOnly, handlers, () => setChanging(true))}
        below={
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.5 }}>
            <NotOnGantt step={step} lines={[line]} onAdd={readOnly || !handlers.onAddToGantt ? null : () => handlers.onAddToGantt!([line])} testId={lineId} />
            {error && (
              <Alert severity="error" data-testid={`${lineId}-error`}>
                {error}
              </Alert>
            )}
            {held && (
              <Alert severity="info" data-testid={`${lineId}-held`}>
                {held}
              </Alert>
            )}
            <SaveLine save={save} />
          </Box>
        }
      />
      {changing && (
        <ChangeBeforeCheck
          line={line}
          lots={lots[line.item ?? ''] ?? []}
          edit={edit}
          onClose={() => setChanging(false)}
          onSave={(e) => {
            setEdit(e)
            setChanging(false)
          }}
        />
      )}
    </Box>
  )
}

/** ⋮ → Change amount or lot… before Check: kept on this screen and sent with the Check. */
function ChangeBeforeCheck({ line, lots, edit, onClose, onSave }: { line: FermLine; lots: ItemLot[]; edit?: LineEdit; onClose: () => void; onSave: (e: LineEdit) => void }) {
  const [amount, setAmount] = useState(numEntry(edit?.amount ?? line.amount ?? '', 4))
  const [lot, setLot] = useState(edit?.lotId != null ? String(edit.lotId) : AUTO)
  const valid = amount.trim() !== '' && Number.isFinite(Number(amount)) && Number(amount) > 0
  usePhoneBackCloses(true, onClose)
  return (
    <Dialog open onClose={onClose} maxWidth="xs" fullWidth data-testid="ferm-change-dialog">
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault()
          if (!valid) return
          onSave({ amount: Number(amount) === Number(line.amount) ? undefined : amount.trim(), lotId: lot === AUTO ? undefined : Number(lot) })
        }}
      >
        <DialogTitle>Change {line.name}</DialogTitle>
        <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 2, pt: '8px !important' }}>
          <Typography variant="body2" color="text.secondary">
            Planned: {line.amount == null ? '—' : `${num(line.amount)} ${line.unit ?? ''}`}. The change is used when you press Check.
          </Typography>
          <TextField label={`Amount (${line.unit ?? ''})`} value={amount} onChange={(e) => setAmount(e.target.value)} error={amount.trim() !== '' && !valid} slotProps={{ htmlInput: { inputMode: 'decimal', 'data-testid': 'ferm-change-amount' } }} />
          {lots.length > 0 && <LotSelect lots={lots} value={lot} onChange={setLot} testId="ferm-change-lot" unit={line.unit} />}
        </DialogContent>
        <DialogActions>
          <Button onClick={onClose} data-testid="ferm-change-cancel">
            Cancel
          </Button>
          <Button type="submit" variant="contained" disabled={!valid} data-testid="ferm-change-save">
            Use this
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  )
}
