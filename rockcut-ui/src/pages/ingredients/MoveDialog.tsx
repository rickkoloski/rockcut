import { useState } from 'react'
import { FormControl, FormHelperText, InputLabel, MenuItem, Select, TextField } from '@mui/material'
import FormDialog from '../../components/FormDialog'
import QuantityInput, { type QuantityValue } from '../../components/QuantityInput'
import { useApiCreate } from '../../hooks/useApiMutation'
import { useQuantityDisplay } from '../../hooks/useQuantityDisplay'
import parseApiError from '../../lib/parseApiError'
import { formatQuantity, lotPack, minQuantity, productShortName } from '../../lib/brewingUnits'
import { FUTURE_DATE, GRAIN_KEYS } from '../../lib/inventory'
import { unitLabel } from '../../lib/ingredientFeatures'
import { mostLocationId, onHandAt, useStockLocations } from '../../lib/locations'
import { coloradoToday } from '../../lib/tasks'
import type { IngredientLot, IngredientProduct, InventoryMovement } from '../../lib/types'

interface MoveDialogProps {
  open: boolean
  onClose: () => void
  product: IngredientProduct
  lots: IngredientLot[]
  /** The lot to start on (the lot dialog's Move); else the first lot with stock. */
  lotId?: number | null
  /** D67 Stop 5 (a Not ready to use flag's Move): where from and to, and the amount, filled in. */
  fromId?: number | null
  toId?: number | null
  amount?: number | null
  /** After a move is saved (the flag's caller refetches the schedule). */
  onMoved?: () => void
}

/**
 * D67 §8.2: Move stock of a lot from one location to another (from, to,
 * amount, date, note). The API writes a `moved` pair; the lot's total
 * doesn't change. More than the lot has in "from" is refused with a
 * sentence. From starts on the location with the most of the lot; To on the
 * first other active location.
 */
export default function MoveDialog(props: MoveDialogProps) {
  return props.open ? <MoveForm {...props} /> : null
}

function MoveForm({ onClose, product, lots, lotId, fromId, toId, amount, onMoved }: MoveDialogProps) {
  const { mode } = useQuantityDisplay()
  const { active, isLoading } = useStockLocations()
  const stocked = lots.filter((l) => Number(l.on_hand ?? 0) > 0)
  const [lotChoice, setLotChoice] = useState<number | ''>(lotId ?? stocked[0]?.id ?? '')
  const lot = lots.find((l) => l.id === lotChoice) ?? null
  const [fromChoice, setFromChoice] = useState<number | ''>(fromId ?? mostLocationId(lot) ?? '')
  const [toChoice, setToChoice] = useState<number | ''>(toId ?? '')
  const [quantity, setQuantity] = useState<QuantityValue>({ quantity: amount != null ? String(amount) : null, valid: true })
  const [date, setDate] = useState(coloradoToday())
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)
  const unit = unitLabel(product)
  const pack = lotPack(lot)

  // From: the lot's locations with stock. To: any other active location.
  const fromOptions = lot?.on_hand_by_location ?? []
  const from = fromChoice === '' ? null : fromChoice
  const toOptions = active.filter((l) => l.id !== from)
  // `at(0)` types the no-other-location case (`toOptions[0]` was typed as always there, so TS held `to` a
  // number and called the `to === ''` check impossible; at runtime it was `''` and the check fired).
  const to: number | '' = toChoice !== '' && toChoice !== from ? toChoice : (toOptions.at(0)?.id ?? '')

  const create = useApiCreate<{ data: InventoryMovement[] }>(`/api/ingredient_lots/${lot?.id ?? 0}/move`, { invalidateKeys: GRAIN_KEYS })

  const pickLot = (id: number) => {
    setLotChoice(id)
    setFromChoice(mostLocationId(lots.find((l) => l.id === id)) ?? '')
    setToChoice('')
  }

  const submit = async () => {
    if (!lot) return setError('Pick the lot')
    if (from == null) return setError("Pick where it's moving from")
    if (to === '') return setError("Pick where it's moving to")
    if (!quantity.valid || !quantity.quantity) return setError('Enter the quantity')
    if (Number(quantity.quantity) <= 0) return setError(minQuantity(unit))
    if (date > coloradoToday()) return setError(FUTURE_DATE)
    try {
      await create.mutateAsync({ from_location_id: from, to_location_id: to, quantity: quantity.quantity, occurred_on: date, note: note.trim() || null })
      onMoved?.()
      onClose()
    } catch (err) {
      setError(parseApiError(err))
    }
  }

  const qty = (q: string | number | null | undefined) => formatQuantity(q, lot?.pack_name ?? null, lot?.pack_size ?? null, unit, mode)

  return (
    <FormDialog
      open
      phone
      onClose={onClose}
      title={`Move · ${product.display_name}`}
      onSubmit={submit}
      loading={create.isPending}
      error={error}
      submitDisabled={isLoading || !quantity.valid}
      submitLabel="Move"
      testId="move-dialog"
    >
      <FormControl fullWidth>
        <InputLabel id="move-lot-label">Lot</InputLabel>
        <Select labelId="move-lot-label" id="move-lot" label="Lot" value={lot ? lot.id : ''} onChange={(e) => pickLot(Number(e.target.value))} data-testid="move-lot">
          {stocked.map((l) => (
            <MenuItem key={l.id} value={l.id}>
              {`${l.lot_number ?? `#${l.id}`} · ${formatQuantity(l.on_hand, l.pack_name, l.pack_size, unit, mode)}`}
            </MenuItem>
          ))}
        </Select>
        {stocked.length === 0 && <FormHelperText>No lot has stock to move.</FormHelperText>}
      </FormControl>
      <FormControl fullWidth>
        <InputLabel id="move-from-label">From</InputLabel>
        <Select labelId="move-from-label" id="move-from" label="From" value={fromOptions.some((r) => r.location_id === from) ? from! : ''} onChange={(e) => setFromChoice(Number(e.target.value))} data-testid="move-from">
          {fromOptions.map((r) => (
            <MenuItem key={r.location_id} value={r.location_id}>
              {`${r.name} · ${qty(r.on_hand)}`}
            </MenuItem>
          ))}
        </Select>
      </FormControl>
      <FormControl fullWidth>
        <InputLabel id="move-to-label">To</InputLabel>
        <Select labelId="move-to-label" id="move-to" label="To" value={toOptions.some((l) => l.id === to) ? to : ''} onChange={(e) => setToChoice(Number(e.target.value))} data-testid="move-to">
          {toOptions.map((l) => (
            <MenuItem key={l.id} value={l.id}>
              {`${l.name}${onHandAt(lot, l.id) > 0 ? ` · has ${qty(onHandAt(lot, l.id))}` : ''}`}
            </MenuItem>
          ))}
        </Select>
      </FormControl>
      <QuantityInput
        key={`${mode}-${pack?.size}-${lot?.id}`}
        mode={mode}
        initial={lot?.id === lotId ? (amount ?? null) : null}
        packSize={pack?.size ?? null}
        packName={pack?.name}
        unit={unit}
        productName={productShortName(product)}
        positive
        label="Amount"
        onChange={setQuantity}
        testId="move-quantity"
        helperText={lot && from != null ? `${fromOptions.find((r) => r.location_id === from)?.name ?? 'That location'} has ${qty(onHandAt(lot, from))} of this lot` : undefined}
      />
      <TextField
        label="Date"
        type="date"
        value={date}
        onChange={(e) => setDate(e.target.value)}
        required
        fullWidth
        slotProps={{ inputLabel: { shrink: true }, htmlInput: { max: coloradoToday(), 'data-testid': 'move-date' } }}
      />
      <TextField label="Note" value={note} onChange={(e) => setNote(e.target.value)} fullWidth slotProps={{ htmlInput: { 'data-testid': 'move-note' } }} />
    </FormDialog>
  )
}
