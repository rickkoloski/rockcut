import { useEffect, useMemo, useRef, useState } from 'react'
import { Link as RouterLink, useLocation } from 'react-router-dom'
import { Alert, Box, Button, Chip, CircularProgress, Link, Paper, Typography } from '@mui/material'
import { useQueryClient } from '@tanstack/react-query'
import api from '../../lib/api'
import HideUsedUpSwitch from '../../components/HideUsedUpSwitch'
import QuantityToggle from '../../components/QuantityToggle'
import StatusChip from '../../components/StatusChip'
import { useApiList } from '../../hooks/useApiQuery'
import { useHideUsedUpLots } from '../../hooks/useHideUsedUpLots'
import { useQuantityDisplay } from '../../hooks/useQuantityDisplay'
import { formatFeature, formatQuantity, type QuantityDisplay } from '../../lib/brewingUnits'
import { toggleLabels } from '../../lib/ingredientFeatures'
import { inUseId, reorderError, splitUsedUp } from '../../lib/inventory'
import { byLocationText } from '../../lib/locations'
import parseApiError from '../../lib/parseApiError'
import { saveQueue } from '../../lib/saveQueue'
import type { ApiResponse, HopUseList, HopUseLot } from '../../lib/types'
import OrderedList from '../production/OrderedList'
import PlannedNeedButton from './PlannedNeedButton'

/** D68 Stop 0: the hop page's anchor for the product page's Use order button. */
const USE_ORDER_ANCHOR = 'use-order'

const lotName = (l: HopUseLot) => `Lot ${l.lot_number ?? `#${l.id}`}`

/**
 * D63 §4.4: a hop's use order, one list per form that has lots, across
 * makers. Brewing takes the first lot with stock that isn't expired ("In
 * use"). Drag by the handle, or the arrows; saved at once.
 */
export default function UseOrderSection({ ingredientId, ready = true, readOnly = false }: { ingredientId: number; ready?: boolean; readOnly?: boolean }) {
  const key = ['hop_use_lists', ingredientId]
  // Read again each time the page opens: an order someone changed is a 409 to move.
  const { data: lists = [], isLoading, error, refetch } = useApiList<HopUseList>(key, '/api/hop_use_lists', { ingredient_id: ingredientId }, { staleTime: 0 })
  // D68 Stop 0: a product page's Use order button opens `#use-order`. Scroll
  // here once the lists (and, through `ready`, what's above) are in, so
  // nothing loading later pushes the section away; once per visit.
  const { hash, key: visit } = useLocation()
  const box = useRef<HTMLDivElement>(null)
  const scrolled = useRef<string | null>(null)
  useEffect(() => {
    if (hash !== `#${USE_ORDER_ANCHOR}` || isLoading || !ready || scrolled.current === visit) return
    scrolled.current = visit
    box.current?.scrollIntoView({ block: 'start' })
  }, [hash, isLoading, ready, visit])
  return (
    <Box ref={box} id={USE_ORDER_ANCHOR} sx={{ mb: 3, scrollMarginTop: 72 }} data-testid="use-order">
      <Box sx={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 1, mb: 1 }}>
        <Typography variant="h6">Use order</Typography>
        <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: 2, rowGap: 1 }}>
          <QuantityToggle {...toggleLabels('box', 'lb')} />
          <HideUsedUpSwitch />
        </Box>
      </Box>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
        Brewing takes the first lot with stock. New lots go to the end.
      </Typography>
      {error ? (
        <Alert severity="error" action={<Button color="inherit" size="small" onClick={() => refetch()}>Retry</Button>} data-testid="use-order-failed">
          {parseApiError(error)}
        </Alert>
      ) : isLoading ? (
        <CircularProgress size={24} />
      ) : lists.length === 0 ? (
        <Typography variant="body2" color="text.secondary" data-testid="use-order-empty">
          No lots yet.
        </Typography>
      ) : (
        lists.map((list) => <UseList key={list.form ?? ''} ingredientId={ingredientId} list={list} readOnly={readOnly} />)
      )}
    </Box>
  )
}

// D68 Stop 0b: `readOnly` (the brewhouse device): the order shown, no handles or arrows.
function UseList({ ingredientId, list, readOnly }: { ingredientId: number; list: HopUseList; readOnly: boolean }) {
  const qc = useQueryClient()
  const { mode } = useQuantityDisplay()
  const { hide } = useHideUsedUpLots()
  // While saves are out, the list stays as it was when the first began (the
  // moves are shown on top of it), so one answer can't undo the next move.
  const [held, setHeld] = useState<HopUseList | null>(null)
  const [settled, setSettled] = useState(0)
  const shown = held ?? list
  const { stocked, usedUp } = useMemo(() => splitUsedUp(shown.lots), [shown])
  // A settled save (or failure) starts again from the list, even one that reads the same.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const items = useMemo(() => [...stocked], [stocked, settled])

  const form = list.form
  const [queue] = useState(() =>
    saveQueue<HopUseList>(
      async (lotIds, version) => {
        const { data } = await api.put<ApiResponse<HopUseList>>('/api/hop_use_lists/order', { ingredient_id: ingredientId, form, lot_ids: lotIds, version })
        // Only this form's list: the other's may be saving.
        // D67: the write's answer has no planned need; keep the list's.
        qc.setQueryData<HopUseList[]>(['hop_use_lists', ingredientId], (lists) => lists?.map((l) => (l.form === form ? { ...data.data, planned_need: l.planned_need } : l)))
        return data.data
      },
      () => {
        setHeld(null)
        setSettled((n) => n + 1)
        qc.invalidateQueries({ queryKey: ['hop_use_lists'] })
        qc.invalidateQueries({ queryKey: ['ingredient_lots'] })
      },
    ),
  )

  const reorder = (ids: number[]) => {
    setHeld((h) => h ?? list)
    return queue.push(ids, shown.version)
  }

  const testId = `use-order-${(form ?? 'none').replace(/\W+/g, '-').toLowerCase()}`
  return (
    <Box sx={{ mb: 2 }} data-testid={`${testId}-section`}>
      <Typography variant="subtitle1" sx={{ mb: 0.75 }}>
        {form ?? 'No form'}
      </Typography>
      {/* D67 §5.3: this variety + form's planned need, opening the batches. */}
      <PlannedNeedButton need={list.planned_need} title={form ?? 'this hop'} testId={`${testId}-planned-need`} />
      <OrderedList
        items={items}
        onReorder={reorder}
        label={lotName}
        render={(lot, ids) => <LotRow lot={lot} place={ids.indexOf(lot.id) + 1} inUse={inUseId(ids, items) === lot.id} mode={mode} />}
        errorText={reorderError}
        testId={testId}
        readOnly={readOnly}
      />
      {items.length === 0 && (
        <Typography variant="body2" color="text.secondary">
          No lots with stock.
        </Typography>
      )}
      {!hide && usedUp.length > 0 && (
        <Box data-testid={`${testId}-used-up`}>
          <Typography variant="subtitle2" color="text.secondary" sx={{ mt: 1, mb: 0.75 }}>
            Used up
          </Typography>
          {usedUp.map((lot) => (
            <Paper key={lot.id} variant="outlined" sx={{ px: 2, py: 0.75, mb: 0.75 }} data-testid={`${testId}-used-up-${lot.id}`}>
              <LotRow lot={lot} place={null} inUse={false} mode={mode} />
            </Paper>
          ))}
        </Box>
      )}
    </Box>
  )
}

function LotRow({ lot, place, inUse, mode }: { lot: HopUseLot; place: number | null; inUse: boolean; mode: QuantityDisplay }) {
  const details = [
    lot.crop_year,
    lot.alpha != null ? `${formatFeature(lot.alpha, { key: 'alpha_acid_pct', decimals: 2 })}% AA` : null,
    formatQuantity(lot.on_hand, lot.pack_name, lot.pack_size, lot.unit, mode),
  ].filter(Boolean)
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, minWidth: 0 }}>
      {place != null && (
        <Typography variant="body2" color="text.secondary" sx={{ minWidth: 20 }} data-testid={`use-order-place-${lot.id}`}>
          {place}
        </Typography>
      )}
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography variant="body2" sx={{ overflowWrap: 'anywhere' }}>
          {lot.maker ?? 'None'} ·{' '}
          {lot.product_id ? (
            <Link component={RouterLink} to={`/ingredients/products/${lot.product_id}`}>
              {lotName(lot)}
            </Link>
          ) : (
            lotName(lot)
          )}
        </Typography>
        <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: 1, rowGap: 0.5 }}>
          <Typography variant="body2" color="text.secondary">
            {details.join(' · ')}
          </Typography>
          {inUse && <Chip size="small" color="primary" label="In use" data-testid={`use-order-in-use-${lot.id}`} />}
          {lot.status === 'expired' && <StatusChip status="expired" domain="lot" />}
        </Box>
        {/* D67 §8.2: where the lot is. */}
        {(lot.on_hand_by_location ?? []).length > 0 && (
          <Typography variant="caption" color="text.secondary" component="div" data-testid={`use-order-locations-${lot.id}`}>
            {byLocationText(lot, { name: lot.pack_name, size: lot.pack_size }, lot.unit ?? 'lb', mode)}
          </Typography>
        )}
      </Box>
    </Box>
  )
}
