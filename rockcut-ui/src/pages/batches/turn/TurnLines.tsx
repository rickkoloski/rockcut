import { useState, type ReactNode } from 'react'
import { Box, Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, MenuItem, Radio, RadioGroup, TextField, Typography } from '@mui/material'
import ConfirmDialog from '../../../components/ConfirmDialog'
import LineRow, { type LineRowMenuItem } from '../../../components/LineRow'
import { usePhoneBackCloses } from '../../../hooks/useBackCloses'
import { PART_WORDS, lbToSacks, num, numEntry, sacksToLb, sourceNeededText, weightedAlpha, type ItemLot, type TurnCheck, type TurnLine, type TurnSalt, type TurnScreen } from '../../../lib/brewDay'
import { RowNote, SaveLine, type SaveState } from './common'
import { checkedText, hopDetail, lineWhen } from './lineText'
import { anchorTime, lineStage, saltStage, type TurnClock } from '../../../lib/turnTimes'
import { DayPicker } from './TimeControls'
import { asksWhenAdded } from './addedAt'
import useAddedAt, { type AddedAt } from './useAddedAt'
import useRefusedCheck, { type OnEdited } from './useRefusedCheck'

// D72 Stop 2 (spec §4.4, decisions 10–12): the turn's lines and salts on the
// shared `LineRow`. This file holds what is brew-day specific: the amount
// inputs (sacks and loose lb for grain), the lot picker (D66's lot choice and
// Split lots, moved into a dialog the lot link opens), Added at, and the ⋮
// items, each opening D66's existing dialog (Change…, Correct, Un-check,
// Remove). Before Start the unchecked items work and Check waits (decision
// 12). `menuOn` is Stop 5's hook for Edit on a finished turn.

export const AUTO = ''

export function LotSelect({ lots, value, onChange, testId, unit, autoLabel = 'Use order' }: { lots: ItemLot[]; value: string; onChange: (v: string) => void; testId: string; unit: string | null; autoLabel?: string }) {
  return (
    <TextField
      select
      size="small"
      label="Lot"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      sx={{ minWidth: 150 }}
      // D72 Stop 6d gap 28: AUTO is '', which a select shows blank unless told to show it ("Same lots, scaled").
      slotProps={{ select: { displayEmpty: true, SelectDisplayProps: { 'data-testid': testId } as object }, inputLabel: { shrink: true } }}
    >
      <MenuItem value={AUTO}>{autoLabel}</MenuItem>
      {lots.map((l) => (
        <MenuItem key={l.id} value={String(l.id)}>
          {l.lot_number}
          {l.on_hand != null ? ` · ${num(l.on_hand)} ${unit ?? ''} on hand` : ''}
          {l.alpha != null ? ` · ${num(l.alpha, 1)}% AA` : ''}
        </MenuItem>
      ))}
    </TextField>
  )
}

/** The check's lot choice: one lot (or the use order), or a split with an amount per lot. */
interface LotPick {
  lot: string
  split: boolean
  parts: Record<number, string>
}

/** D72 decision 11: "Change lot or split lots…" (D66's lot choice and Split lots, in a dialog). */
function LotPickerDialog({ name, lots, unit, pick, onClose, onSave, testId }: { name: string; lots: ItemLot[]; unit: string | null; pick: LotPick; onClose: () => void; onSave: (p: LotPick) => void; testId: string }) {
  const [lot, setLot] = useState(pick.lot)
  const [split, setSplit] = useState(pick.split)
  const [parts, setParts] = useState<Record<number, string>>(pick.parts)
  usePhoneBackCloses(true, onClose)
  return (
    <Dialog open onClose={onClose} maxWidth="xs" fullWidth data-testid="turn-lot-dialog">
      <DialogTitle>Lot for {name}</DialogTitle>
      <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 1.5, pt: '8px !important' }}>
        {!split && <LotSelect lots={lots} value={lot} onChange={setLot} testId={`${testId}-lot`} unit={unit} />}
        {lots.length > 1 && (
          <Button size="small" sx={{ alignSelf: 'flex-start' }} onClick={() => setSplit((s) => !s)} data-testid={`${testId}-split`}>
            {split ? 'One lot' : 'Split lots'}
          </Button>
        )}
        {split && (
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }} data-testid={`${testId}-split-lots`}>
            {lots.map((l) => (
              <TextField
                key={l.id}
                size="small"
                label={`${l.lot_number} (${num(l.on_hand)} on hand)`}
                value={parts[l.id] ?? ''}
                onChange={(e) => setParts((p) => ({ ...p, [l.id]: e.target.value }))}
                slotProps={{ htmlInput: { inputMode: 'decimal', 'data-testid': `${testId}-split-${l.id}` } }}
              />
            ))}
          </Box>
        )}
        <Typography variant="caption" color="text.secondary">
          Used when you check the line off.
        </Typography>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} data-testid="turn-lot-cancel">
          Cancel
        </Button>
        <Button variant="contained" onClick={() => onSave({ lot, split, parts })} data-testid="turn-lot-save">
          Done
        </Button>
      </DialogActions>
    </Dialog>
  )
}

function lotLabel(l: ItemLot, unit: string | null): string {
  return l.alpha != null ? `${l.lot_number} · ${num(l.alpha, 1)}% AA` : l.on_hand != null ? `${l.lot_number} · ${num(l.on_hand)} ${unit ?? ''} on hand`.trim() : l.lot_number
}

/** The lot link's text for an unchecked line: the pick, else the line's lot, else the use order's first. */
function pickText(pick: LotPick, lots: ItemLot[], fallbackId: number | null, unit: string | null): string {
  if (pick.split) {
    const parts = lots.filter((l) => Number(pick.parts[l.id]) > 0).map((l) => `${l.lot_number} ${num(pick.parts[l.id])}`)
    return parts.length ? `Split: ${parts.join(' + ')}` : 'Split lots'
  }
  const chosen = lots.find((l) => String(l.id) === pick.lot) ?? lots.find((l) => l.id === fallbackId) ?? lots[0]
  return chosen ? lotLabel(chosen, unit) : 'Use order'
}

/** A checked line's lots ("H-12 + H-14 · 12.6% AA"). */
function checkedLots(check: TurnCheck, lots: ItemLot[]): string | null {
  const numbers = [...new Set(check.lots.map((l) => l.lot_number))]
  if (numbers.length === 0) return null
  const alpha = weightedAlpha(check, lots)
  const one = numbers.length === 1 ? lots.find((l) => l.lot_number === numbers[0]) : null
  const aa = numbers.length > 1 ? (alpha != null ? ` · ${alpha}% AA` : '') : one?.alpha != null ? ` · ${num(one.alpha, 1)}% AA` : ''
  return `${numbers.join(' + ')}${aa}`
}

export interface TurnLineRowProps {
  line: TurnLine
  lots: ItemLot[]
  hop?: NonNullable<TurnScreen['hops']>[string]
  /** The turn has started (Check waits until then, decision 12). */
  started: boolean
  /** Check and the checked line's items are on (in progress, or a finished turn under Edit). */
  canCheck: boolean
  /** The ⋮ menu shows (Stop 5 turns it on for a finished turn under Edit). */
  menuOn: boolean
  isDevice: boolean
  /** D73: the screen's running clock and the turn's times, for Added at's day. */
  clock: TurnClock
  save?: SaveState
  /** Stop 7b (gap 7): why the last save was refused (someone else's change), with what was typed. */
  note?: string
  switched: string | null
  /** D73 §4.4: a turn entered later: no "Now" (an empty Added at saves none), and `onAsk` for a boil or flame out line. */
  enteredLater: boolean
  /** Check on such a line: the row's amount and lot, for the Check off dialog. */
  onAsk: (body: Record<string, unknown>, amount: string) => void
  onCheck: (body: Record<string, unknown>) => void
  onUncheck: (c: TurnCheck) => void
  onCorrect: (c: TurnCheck) => void
  /** Change amount or time… (null: not offered). */
  onChange?: (() => void) | null
  /** L8: an unchecked line added on brew day can be taken off again. */
  onRemove?: (() => void) | null
  /** Decision 19: the hop swap's amount, set by its prompt. */
  suggested?: number
  /** Stop 7e: a refused check-off's line was changed. */
  onEdited: OnEdited
  /** Under the line (the bittering prompt, decision 25). */
  extra?: ReactNode
  /** D72 Stop 3: a timed line's countdown ("in 27:10") in place of its "when". */
  countdown?: string | null
}

/** Added at on a line's or a salt's row: its text, its day buttons once the brew date has passed, and what's wrong with it. */
function addedField(added: AddedAt, clock: TurnClock, testId: string, started: boolean, enteredLater: boolean) {
  return {
    addedAt: added.text,
    onAddedAt: added.setText,
    hint: enteredLater ? '' : undefined,
    day: started && added.dayOn ? <DayPicker days={clock.days} value={added.day} onPick={added.pressDay} testId={`${testId}-added`} /> : null,
    error: added.error,
  }
}

const STAFF_NOTE = 'Asks for a staff code'

export function TurnLineRow(props: TurnLineRowProps) {
  const { line, lots, save, started, canCheck } = props
  const testId = `turn-line-${line.id ?? line.version_line_id}`
  const grain = line.unit === 'lb' && Number(line.pack_size) > 0
  const planned = props.suggested ?? Number(line.planned ?? 0)
  const first = lbToSacks(planned, line.pack_size)
  const plannedEntry = props.suggested != null ? numEntry(props.suggested, 4) : line.planned != null ? numEntry(line.planned, 4) : ''
  const preferredPick = (): LotPick => ({ lot: line.preferred_lot_id && lots.some((l) => l.id === line.preferred_lot_id) ? String(line.preferred_lot_id) : AUTO, split: false, parts: {} })
  const [amount, setAmount] = useState(plannedEntry)
  const [sacks, setSacks] = useState(String(first.sacks))
  const [loose, setLoose] = useState(numEntry(first.loose, 2))
  const [pick, setPick] = useState<LotPick>(preferredPick)
  // D72 Stop 6c gap 22: a Change (this person's, or another's arriving by a refresh) moves the
  // planned amount or lot; the check fields follow it unless the person typed or picked there.
  const [touched, setTouched] = useState({ amount: false, grain: false, pick: false })
  const shownPlan = `${plannedEntry}|${line.pack_size ?? ''}|${line.preferred_lot_id ?? ''}`
  const [seenPlan, setSeenPlan] = useState(shownPlan)
  if (shownPlan !== seenPlan) {
    setSeenPlan(shownPlan)
    if (!touched.amount) setAmount(plannedEntry)
    // Sacks and loose lb are one amount: either typed keeps both.
    if (!touched.grain) {
      setSacks(String(first.sacks))
      setLoose(numEntry(first.loose, 2))
    }
    if (!touched.pick) setPick(preferredPick())
  }
  const touch = (k: keyof typeof touched) => setTouched((t) => (t[k] ? t : { ...t, [k]: true }))
  const added = useAddedAt(props.clock, anchorTime(lineStage(line), props.clock.times))
  const asks = props.enteredLater && asksWhenAdded(line)
  const [picking, setPicking] = useState(false)
  const [removing, setRemoving] = useState(false)
  const [unchecking, setUnchecking] = useState(false)
  const busy = save?.state === 'saving'
  const total = grain ? sacksToLb(sacks, loose, line.pack_size) : amount.trim() === '' ? null : Number(amount)
  const valid = total != null && Number.isFinite(total) && total >= 0
  const unit = line.unit ?? ''
  const check = line.check
  const entryOf = (amounts: string[], p: LotPick, when: object) => JSON.stringify([amounts, p, when])
  const sending = useRefusedCheck(save, check != null, entryOf([amount, sacks, loose], pick, added.body()), entryOf([plannedEntry, String(first.sacks), numEntry(first.loose, 2)], preferredPick(), {}), props.onEdited)

  const submit = () => {
    if (!valid || busy) return
    const body: Record<string, unknown> = grain ? { sacks: sacks || '0', loose: loose || '0' } : { amount: String(total) }
    if (pick.split) {
      const chosen = Object.entries(pick.parts).filter(([, v]) => v.trim() !== '' && Number(v) > 0)
      body.lots = chosen.map(([id, v]) => ({ lot_id: Number(id), amount: v }))
    } else if (pick.lot !== AUTO) body.lot_id = Number(pick.lot)
    if (asks) props.onAsk(body, `${num(total)} ${unit}`.trim())
    else if (added.ready()) {
      sending()
      props.onCheck({ ...body, ...added.body() })
    }
  }

  const menu: LineRowMenuItem[] = []
  if (props.menuOn && !check) {
    if (props.onChange) menu.push({ label: 'Change amount or time…', onClick: props.onChange, testId: `${testId}-change` })
    if (lots.length > 0) menu.push({ label: 'Change lot or split lots…', onClick: () => setPicking(true), testId: `${testId}-lot-pick` })
    if (props.onRemove) menu.push({ label: 'Remove', onClick: () => setRemoving(true), danger: true, testId: `${testId}-remove` })
  }
  if (props.menuOn && check && canCheck) {
    menu.push({ label: 'Correct amount, lot, or time added…', onClick: () => props.onCorrect(check), testId: `${testId}-correct` })
    menu.push({ label: 'Un-check', onClick: () => setUnchecking(true), danger: true, testId: `${testId}-uncheck` })
  }

  const inputs = canCheck && !check && line.id != null
  const amountCell = check ? (
    <span data-testid={`${testId}-amount-text`}>
      {num(check.amount)} {check.unit}
    </span>
  ) : inputs && grain ? (
    <>
      <TextField size="small" label={line.pack_name ?? 'Sacks'} value={sacks} onChange={(e) => (setSacks(e.target.value), touch('grain'))} sx={{ width: 76 }} slotProps={{ htmlInput: { inputMode: 'decimal', 'data-testid': `${testId}-sacks` } }} />
      <TextField size="small" label="Loose lb" value={loose} onChange={(e) => (setLoose(e.target.value), touch('grain'))} sx={{ width: 84 }} slotProps={{ htmlInput: { inputMode: 'decimal', 'data-testid': `${testId}-loose` } }} />
      <Typography variant="caption" color="text.secondary" data-testid={`${testId}-lb`}>
        {valid ? `= ${num(total)} lb` : ''}
      </Typography>
    </>
  ) : inputs ? (
    <TextField size="small" label={unit || 'Amount'} value={amount} onChange={(e) => (setAmount(e.target.value), touch('amount'))} sx={{ width: 90 }} slotProps={{ htmlInput: { inputMode: 'decimal', 'data-testid': `${testId}-amount` } }} />
  ) : (
    <span data-testid={`${testId}-amount-text`}>{line.planned != null ? `${num(props.suggested ?? line.planned)} ${unit}` : '—'}</span>
  )

  const lotText = check ? checkedLots(check, lots) : lots.length > 0 ? pickText(pick, lots, line.preferred_lot_id ?? line.expected_lot_id, line.unit) : null
  const lotClick = check ? (props.menuOn && canCheck ? () => props.onCorrect(check) : null) : props.menuOn && lots.length > 0 ? () => setPicking(true) : null

  // Before Start, Check shows (disabled, with its reason) on every line, a version's line too.
  const checkable = !check && (started ? canCheck && line.id != null : props.menuOn)
  const short = check ? sourceNeededText(check) : null

  return (
    <>
      <LineRow
        testId={testId}
        when={lineWhen(line)}
        countdown={check ? null : (props.countdown ?? null)}
        name={line.name}
        detail={hopDetail(line, props.hop, props.clock.days[0])}
        lot={lotText ? { text: lotText, onClick: lotClick } : null}
        amount={amountCell}
        done={check ? checkedText(check, props.clock.days[0]) : null}
        check={checkable ? { ...(asks ? { addedAt: null, onAddedAt: added.setText } : addedField(added, props.clock, testId, started, props.enteredLater)), onCheck: submit, disabledReason: started ? null : 'Start the turn to check lines off.', invalid: !valid, busy } : null}
        menu={menu}
        menuNote={props.isDevice && menu.length > 0 ? STAFF_NOTE : null}
        below={
          <>
            <Box sx={{ display: 'flex', gap: 0.75, flexWrap: 'wrap', '&:empty': { display: 'none' } }}>
              {line.added_on_brew_day && <Chip size="small" variant="outlined" label="Added on brew day" data-testid={`${testId}-added`} />}
              {props.suggested != null && !check && <Chip size="small" color="info" variant="outlined" label={`Swap: ${num(props.suggested, 2)} ${unit}`} data-testid={`${testId}-suggested`} />}
              {line.overridden.length > 0 && <Chip size="small" variant="outlined" label="Changed this turn" data-testid={`${testId}-overridden`} />}
              {short && <Chip size="small" color="warning" label={short} data-testid={`${testId}-source-needed`} />}
            </Box>
            {props.switched && (
              <Typography variant="caption" color="info.main" component="div" data-testid={`${testId}-switched`}>
                {props.switched}
              </Typography>
            )}
            <SaveLine save={save} />
            <RowNote text={props.note} testId={testId} />
            {props.extra}
          </>
        }
      />
      {picking && (
        <LotPickerDialog
          name={line.name}
          lots={lots}
          unit={line.unit}
          pick={pick}
          testId={testId}
          onClose={() => setPicking(false)}
          onSave={(p) => {
            setPick(p)
            touch('pick')
            setPicking(false)
          }}
        />
      )}
      <ConfirmDialog
        open={removing}
        onClose={() => setRemoving(false)}
        onConfirm={() => {
          setRemoving(false)
          props.onRemove?.()
        }}
        title="Remove line"
        message={`Remove ${line.name} from this turn?`}
        confirmLabel="Remove"
        testId={`${testId}-remove-confirm`}
      />
      {check && (
        <ConfirmDialog
          open={unchecking}
          onClose={() => setUnchecking(false)}
          onConfirm={() => {
            setUnchecking(false)
            props.onUncheck(check)
          }}
          title="Un-check"
          message={`Un-check ${num(check.amount)} ${unit}? What it took goes back into stock.`}
          confirmLabel="Un-check"
          testId={`${testId}-uncheck-confirm`}
        />
      )}
    </>
  )
}

export interface TurnSaltRowProps {
  salt: TurnSalt
  lots: ItemLot[]
  started: boolean
  canCheck: boolean
  menuOn: boolean
  isDevice: boolean
  /** D73: the screen's running clock and the turn's times, for Added at's day. */
  clock: TurnClock
  /** D73 §4.4: a turn entered later: no "Now", and an empty Added at saves none. */
  enteredLater: boolean
  save?: SaveState
  /** Stop 7b (gap 7): why the last save was refused (someone else's change), with what was typed. */
  note?: string
  onCheck: (body: Record<string, unknown>) => void
  onUncheck: (c: TurnCheck) => void
  onCorrect: (c: TurnCheck) => void
  /** Stop 7e: a refused check-off's line was changed. */
  onEdited: OnEdited
  /** D72 Stop 4: an unchecked salt added on brew day can be taken off again. */
  onRemove?: (() => void) | null
}

export function TurnSaltRow(props: TurnSaltRowProps) {
  const { salt, canCheck, save, started } = props
  const testId = `turn-salt-${salt.salt_id}-${salt.salt_part}`
  const plannedEntry = salt.planned != null ? numEntry(salt.planned, 4) : ''
  const [amount, setAmount] = useState(plannedEntry)
  // D72 Stop 6c gap 22: follows a new planned amount until the person types.
  const [typed, setTyped] = useState(false)
  const [seenPlan, setSeenPlan] = useState(plannedEntry)
  if (plannedEntry !== seenPlan) {
    setSeenPlan(plannedEntry)
    if (!typed) setAmount(plannedEntry)
  }
  const [timing, setTiming] = useState<'kettle_fill' | 'flame_out'>(salt.kettle_timing ?? 'kettle_fill')
  const added = useAddedAt(props.clock, anchorTime(saltStage(salt.salt_part, timing), props.clock.times))
  const [unchecking, setUnchecking] = useState(false)
  const [removing, setRemoving] = useState(false)
  const busy = save?.state === 'saving'
  const valid = amount.trim() !== '' && Number.isFinite(Number(amount)) && Number(amount) >= 0
  const check = salt.check
  const sending = useRefusedCheck(save, check != null, JSON.stringify([amount, timing, added.body()]), JSON.stringify([plannedEntry, salt.kettle_timing ?? 'kettle_fill', {}]), props.onEdited)

  const menu: LineRowMenuItem[] =
    props.menuOn && check && canCheck
      ? [
          { label: 'Correct amount, lot, or time added…', onClick: () => props.onCorrect(check), testId: `${testId}-correct` },
          { label: 'Un-check', onClick: () => setUnchecking(true), danger: true, testId: `${testId}-uncheck` },
        ]
      : props.menuOn && !check && props.onRemove
        ? [{ label: 'Remove', onClick: () => setRemoving(true), danger: true, testId: `${testId}-remove` }]
        : []

  const inputs = canCheck && !check
  const checkable = !check && (canCheck || (!started && props.menuOn))

  return (
    <>
      <LineRow
        testId={testId}
        when="Salt"
        name={`${salt.name} · ${PART_WORDS[salt.salt_part]}`}
        detail={[salt.planned != null ? `planned ${num(salt.planned)} ${salt.unit}` : null, (check?.salt_timing ?? salt.kettle_timing) ? ((check?.salt_timing ?? salt.kettle_timing) === 'kettle_fill' ? 'at kettle fill' : 'at flame out') : null, salt.added_on_brew_day ? 'added on brew day' : null].filter(Boolean).join(' · ') || null}
        lot={check ? (checkedLots(check, props.lots) ? { text: checkedLots(check, props.lots)!, onClick: menu.length ? () => props.onCorrect(check) : null } : null) : null}
        amount={
          check ? (
            <span data-testid={`${testId}-amount-text`}>
              {num(check.amount)} {check.unit}
            </span>
          ) : inputs ? (
            <TextField size="small" label={salt.unit} value={amount} onChange={(e) => (setAmount(e.target.value), setTyped(true))} sx={{ width: 90 }} slotProps={{ htmlInput: { inputMode: 'decimal', 'data-testid': `${testId}-amount` } }} />
          ) : (
            <span data-testid={`${testId}-amount-text`}>{salt.planned != null ? `${num(salt.planned)} ${salt.unit}` : '—'}</span>
          )
        }
        done={check ? checkedText(check, props.clock.days[0]) : null}
        check={
          checkable
            ? {
                ...addedField(added, props.clock, testId, started, props.enteredLater),
                onCheck: () => {
                  if (!valid || busy || !added.ready()) return
                  sending()
                  props.onCheck({ amount, ...(salt.salt_part === 'kettle' ? { salt_timing: timing } : {}), ...added.body() })
                },
                disabledReason: started ? null : 'Start the turn to check lines off.',
                invalid: !valid,
                busy,
              }
            : null
        }
        menu={menu}
        menuNote={props.isDevice && menu.length > 0 ? STAFF_NOTE : null}
        below={
          <>
            {inputs && salt.salt_part === 'kettle' && (
              <RadioGroup row value={timing} onChange={(e) => setTiming(e.target.value as 'kettle_fill' | 'flame_out')}>
                <FormControlLabel value="kettle_fill" control={<Radio size="small" />} label="Kettle fill" />
                <FormControlLabel value="flame_out" control={<Radio size="small" />} label="Flame out" />
              </RadioGroup>
            )}
            {check && sourceNeededText(check) && <Chip size="small" color="warning" label={sourceNeededText(check)} data-testid={`${testId}-source-needed`} />}
            <SaveLine save={save} />
            <RowNote text={props.note} testId={testId} />
          </>
        }
      />
      <ConfirmDialog
        open={removing}
        onClose={() => setRemoving(false)}
        onConfirm={() => {
          setRemoving(false)
          props.onRemove?.()
        }}
        title="Remove salt"
        message={`Remove ${salt.name} (${salt.planned != null ? `${num(salt.planned)} ${salt.unit}` : 'no amount'}) from this turn?`}
        confirmLabel="Remove"
        testId={`${testId}-remove-confirm`}
      />
      {check && (
        <ConfirmDialog
          open={unchecking}
          onClose={() => setUnchecking(false)}
          onConfirm={() => {
            setUnchecking(false)
            props.onUncheck(check)
          }}
          title="Un-check"
          message={`Un-check ${num(check.amount)} ${salt.unit}? What it took goes back into stock.`}
          confirmLabel="Un-check"
          testId={`${testId}-uncheck-confirm`}
        />
      )}
    </>
  )
}

