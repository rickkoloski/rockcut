// D67 §8 (Stop 3): stock locations on the screens. The API's rules are in
// `RockcutApi.Ingredients.Locations`; these read what it sends.
import { useQuery } from '@tanstack/react-query'
import api from './api'
import { formatQuantity, type QuantityDisplay } from './brewingUnits'
import type { LocationOnHand, StockLocation } from './types'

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
