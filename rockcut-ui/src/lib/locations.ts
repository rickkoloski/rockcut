// D67 §8 (Stop 3): stock locations on the screens. The API's rules are in
// `RockcutApi.Ingredients.Locations`; these read what it sends.
import { useQuery } from '@tanstack/react-query'
import api from './api'
import { formatQuantity, type QuantityDisplay } from './brewingUnits'
import type { LocationOnHand, ReadinessType, StockLocation } from './types'

export const LOCATIONS_KEY = ['stock_locations']

/** The Locations list (every location, by position) and whether the viewer may change it. */
export function useStockLocations() {
  const q = useQuery({
    queryKey: LOCATIONS_KEY,
    queryFn: async () => (await api.get<{ data: StockLocation[]; can_manage: boolean }>('/api/stock_locations')).data,
  })
  const locations = q.data?.data ?? []
  return {
    locations,
    active: locations.filter((l) => l.active),
    canManage: q.data?.can_manage ?? false,
    isLoading: q.isLoading,
    error: q.error,
  }
}

type Located = { on_hand_by_location?: LocationOnHand[] | null }

/** On hand at one location (0 when none). */
export const onHandAt = (x: Located | null | undefined, locationId: number | null | undefined): number =>
  Number(x?.on_hand_by_location?.find((r) => r.location_id === locationId)?.on_hand ?? 0)

/** The location with the most on hand (ties: the first by position, as the API sends them); null with none. */
export function mostLocationId(x: Located | null | undefined): number | null {
  let best: LocationOnHand | null = null
  for (const r of x?.on_hand_by_location ?? []) if (Number(r.on_hand) > 0 && (!best || Number(r.on_hand) > Number(best.on_hand))) best = r
  return best?.location_id ?? null
}

export const READINESS_KEY = ['location_readiness']

/** Ready to use (§8.3): the location ids available for an ingredient type key; empty until loaded. */
export function useReadyLocationIds(typeKey: string | null | undefined): number[] {
  const q = useQuery({
    queryKey: READINESS_KEY,
    queryFn: async () => (await api.get<{ data: { locations: StockLocation[]; types: ReadinessType[] } }>('/api/location_readiness')).data,
  })
  return q.data?.data.types.find((t) => t.key === typeKey)?.available ?? []
}

/**
 * D66 Stop 0 (6899): what an outgoing movement's default location does, in
 * words: `Locations.draw_order/5` (the API). One sentence, shared with the
 * brew-day draw (D66 Stop 2).
 */
/**
 * D66 Stop 0 (6898): how an outgoing movement with no location named draws.
 * `oldest` across the lots oldest first, `use` across a hop's lots in use
 * order (D63), `lot` from the one picked lot.
 */
export function drawOrderHelp(order: 'oldest' | 'use' | 'lot'): string {
  if (order === 'lot') return 'Takes from locations ready to use first, and the smaller share first.'
  const lots = order === 'use' ? 'the next lot in use order' : 'the oldest lot'
  return `Takes from locations ready to use first, then ${lots}, and within a lot the smaller share first.`
}

/** The locations an outgoing movement draws from, in `draw_order/5`'s order, each once. */
export function drawLocationIds(lots: Located[], readyIds: number[]): number[] {
  const pieces: { group: number; rank: number; q: number; at: number; id: number }[] = []
  lots.forEach((lot, rank) =>
    (lot.on_hand_by_location ?? []).forEach((r, at) => {
      const q = Number(r.on_hand)
      if (q > 0) pieces.push({ group: readyIds.includes(r.location_id) ? 0 : 1, rank, q, at, id: r.location_id })
    }),
  )
  pieces.sort((a, b) => a.group - b.group || a.rank - b.rank || a.q - b.q || a.at - b.at)
  return [...new Set(pieces.map((p) => p.id))]
}

/**
 * D67 lead decisions 1 item 7 (the API's `Locations.draw_order/5`): where a
 * draw from `lots` (already in age order, hops in use order) starts. Every
 * piece (lot × location) in a location ready to use goes before any that
 * isn't; then the oldest lot; within a lot the smallest share, ties the
 * location listed first (the API sends `on_hand_by_location` by position).
 * Null with no stock.
 */
export function firstDrawLocationId(lots: Located[], readyIds: number[]): number | null {
  return drawLocationIds(lots, readyIds)[0] ?? null
}

/** Decision 11, L11: grain and hops start in the Warehouse, everything else On-site (the API's rule, by name). */
export const defaultLocationName = (categoryKey: string | null | undefined) => (categoryKey === 'grains' || categoryKey === 'hops' ? 'Warehouse' : 'On-site')

/** The default location's id among `active` (a renamed default: the first active), as the API picks it. */
export function defaultLocationId(categoryKey: string | null | undefined, active: StockLocation[]): number | null {
  const name = defaultLocationName(categoryKey).toLowerCase()
  return (active.find((l) => l.name.toLowerCase() === name) ?? active[0])?.id ?? null
}

/** "Warehouse 7 sacks · On-site 3 sacks"; "" with no stock. */
export function byLocationText(
  x: Located | null | undefined,
  pack: { name?: string | null; size?: string | number | null } | null,
  unit: string,
  mode: QuantityDisplay,
): string {
  return (x?.on_hand_by_location ?? []).map((r) => `${r.name} ${formatQuantity(r.on_hand, pack?.name ?? null, pack?.size ?? null, unit, mode)}`).join(' · ')
}
