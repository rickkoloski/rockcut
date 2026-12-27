import { useState } from 'react'
import { Box, FormControl, FormControlLabel, FormHelperText, InputLabel, MenuItem, Select, Switch, TextField, Typography } from '@mui/material'
import FormDialog from '../../components/FormDialog'
import QuantityInput, { type QuantityValue } from '../../components/QuantityInput'
import { useApiCreate } from '../../hooks/useApiMutation'
import { useQuantityDisplay } from '../../hooks/useQuantityDisplay'
import parseApiError from '../../lib/parseApiError'
import { formatQuantity, productPack, productShortName } from '../../lib/brewingUnits'
import { FUTURE_DATE, GRAIN_KEYS, lotChoice } from '../../lib/inventory'
import { onHandText, unitLabel } from '../../lib/ingredientFeatures'
import { defaultLocationId, mostLocationId, onHandAt, useStockLocations } from '../../lib/locations'
import { coloradoToday } from '../../lib/tasks'
import type { IngredientLot, IngredientProduct, InventoryMovement } from '../../lib/types'

interface CountDialogProps {
  open: boolean
  onClose: () => void
  product: IngredientProduct
  lots: IngredientLot[]
}

/**
 * D60 §3.8: a count. One total by default: a shortfall comes off the oldest
 * lots that aren't expired, an overage goes onto the newest that isn't. **Count by
 * lot**: one box per lot with stock (expired lots included); a box left empty
 * isn't changed. A count that matches on-hand is still saved: the history
 * shows "Counted, no change" (gap 11).
 *
 * D67 §8.2 (lead, Stop 3 reading 2): a count is of one location. The
 * location starts on the one with the most of the product (none: its
 * category's default); the totals and each lot's box are that location's,
 * and only that location changes ("Counted, no change" there).
 */
export default function CountDialog(props: CountDialogProps) {
  return props.open ? <CountForm {...props} /> : null
}

function CountForm({ onClose, product, lots }: CountDialogProps) {
  const { mode } = useQuantityDisplay()
  const [byLot, setByLot] = useState(false)
  const [date, setDate] = useState(coloradoToday())
  const [total, setTotal] = useState<QuantityValue>({ quantity: null, valid: true })
  const [perLot, setPerLot] = useState<Record<number, QuantityValue>>({})
  const [error, setError] = useState<string | null>(null)
  const { active: locations, isLoading: locationsLoading } = useStockLocations()
  const [locationChoice, setLocationChoice] = useState<number | ''>('')
  const locationId = locationChoice !== '' ? locationChoice : (mostLocationId(product) ?? defaultLocationId(product.category_key, locations))
  const location = locations.find((x) => x.id === locationId) ?? null

  const pack = productPack(product.offers, lots)
  // D63 §4.4: a hop's shortfall comes off in use order.
  const auto = lotChoice(product.category_key)
  const counted = [...lots].filter((l) => onHandAt(l, locationId) > 0 || l.status === 'expired').sort(auto.sort)
  const here = onHandAt(product, locationId)
  const create = useApiCreate<InventoryMovement[]>(`/api/ingredient_products/${product.id}/count`, { invalidateKeys: GRAIN_KEYS })
  const valid = byLot ? Object.values(perLot).every((v) => v.valid) : total.valid

  const submit = async () => {
    if (date > coloradoToday()) return setError(FUTURE_DATE)
    let body: Record<string, unknown>
    if (byLot) {
      const entries = Object.entries(perLot).filter(([, v]) => v.quantity != null)
      if (entries.length === 0) return setError('Enter the count for at least one lot')
      body = { mode: 'by_lot', counted_on: date, location_id: locationId, lots: entries.map(([id, v]) => ({ lot_id: Number(id), counted: v.quantity })) }
    } else {
      if (total.quantity == null) return setError('Enter the total counted')
      body = { mode: 'total', counted_on: date, location_id: locationId, counted: total.quantity }
    }
    try {
      await create.mutateAsync(body)
      onClose()
    } catch (err) {
      setError(parseApiError(err))
    }
  }

  return (
    <FormDialog
      open
      phone
      onClose={onClose}
      title={`Count · ${product.display_name}`}
      onSubmit={submit}
      loading={create.isPending}
      error={error}
      submitDisabled={!valid || locationsLoading || locationId == null}
      testId="count-dialog"
      submitLabel="Save count"
    >
      <FormControl fullWidth>
        <InputLabel id="count-location-label">Location</InputLabel>
        <Select
          labelId="count-location-label"
          id="count-location"
          label="Location"
          value={location ? location.id : ''}
          onChange={(e) => {
            setLocationChoice(Number(e.target.value))
            setPerLot({})
          }}
          data-testid="count-location"
        >
          {locations.map((x) => (
            <MenuItem key={x.id} value={x.id}>
              {x.name}
            </MenuItem>
          ))}
        </Select>
        <FormHelperText>Only this location changes</FormHelperText>
      </FormControl>
      <Typography variant="body2">
        On hand{location ? ` in ${location.name}` : ''}:{' '}
        <strong data-testid="count-on-hand">
          {/* All of it in one place: the header's words (usable · expired); else this location's. */}
          {(product.on_hand_by_location ?? []).length <= 1 ? onHandText(product, mode, pack) : formatQuantity(here, pack?.name ?? null, pack?.size ?? null, unitLabel(product), mode)}
        </strong>
      </Typography>
      <FormControlLabel
        control={
          <Switch
            checked={byLot}
            onChange={(e) => {
              setByLot(e.target.checked)
              setError(null)
            }}
            data-testid="count-by-lot"
          />
        }
        label="Count by lot"
      />
      {!byLot && (
        <QuantityInput
          key={`total-${mode}`}
          mode={mode}
          packSize={pack?.size ?? null}
          packName={pack?.name}
          unit={unitLabel(product)}
          productName={productShortName(product)}
          label="Counted"
          onChange={setTotal}
          testId="count-total"
          helperText={auto.short}
        />
      )}
      {byLot &&
        counted.map((l) => (
          <Box key={l.id} data-testid={`count-lot-${l.id}`}>
            <QuantityInput
              key={`${l.id}-${mode}`}
              mode={mode}
              packSize={l.pack_size ? Number(l.pack_size) : null}
              packName={l.pack_name}
              unit={unitLabel(product)}
              productName={productShortName(product)}
              label={`Lot ${l.lot_number ?? `#${l.id}`}${l.status === 'expired' ? ' (Expired)' : ''}`}
              onChange={(v) => setPerLot((p) => ({ ...p, [l.id]: v }))}
              helperText={`On hand: ${formatQuantity(onHandAt(l, locationId), l.pack_name, l.pack_size, unitLabel(product), mode)}; leave empty if unchanged`}
              testId={`count-lot-${l.id}`}
            />
          </Box>
        ))}
      {byLot && counted.length === 0 && (
        <Typography variant="body2" color="text.secondary">
          No lots with stock{location ? ` in ${location.name}` : ''}.
        </Typography>
      )}
      <TextField
        label="Count date"
        type="date"
        value={date}
        onChange={(e) => setDate(e.target.value)}
        required
        fullWidth
        slotProps={{ inputLabel: { shrink: true }, htmlInput: { max: coloradoToday(), 'data-testid': 'count-date' } }}
      />
    </FormDialog>
  )
}
