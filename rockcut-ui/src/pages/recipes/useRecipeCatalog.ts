import { useQuery } from '@tanstack/react-query'
import api from '../../lib/api'
import type { IngredientCategory, IngredientProduct } from '../../lib/types'
import type { Section } from '../../lib/recipes'
import { productShortName } from '../../lib/brewingUnits'
import type { PickOption } from './cells'

// D68 §6.3 (Stop 3): what each section's pull-down lists: the section's
// catalog, active products only; hops as variety + form ("Citra T90
// Pellet", one entry across makers). And every active water-salt
// ingredient (one with an active product; Stop 4 carry-in f), a row each in
// Water (§4.4).

export interface CatalogOption extends PickOption {
  /** The maker, shown under the name in the pull-down. */
  detail?: string | null
  productId?: number
  ingredientId?: number
  form?: string | null
}

export interface RecipeCatalog {
  options: Record<Section, CatalogOption[]>
  salts: { id: number; name: string }[]
  loading: boolean
}

const SECTION_KEYS: Record<Exclude<Section, 'hop_brew_day' | 'hop_dry' | 'process_aid'>, string[]> = {
  grist: ['grains'],
  sugar: ['sugars', 'fruits'],
  spice: ['spices'],
  yeast: ['yeast'],
}

const get = async <T,>(path: string) => (await api.get<{ data: T }>(path)).data.data

// D67 Stop 3 item 0 (lead decisions 1 item 4): the catalog is one request for
// the whole product list, cached under the same key as the other product-list
// readers (`['ingredient_products']`, which every product write invalidates
// through GRAIN_KEYS). It was eight (a list per category, then the salts'
// ingredients), each a full product read, on every open of the editor: 634
// product-list requests in one 7-minute DEV run of the recipe specs.
export default function useRecipeCatalog(): RecipeCatalog {
  const categories = useQuery({ queryKey: ['ingredient_categories'], queryFn: () => get<IngredientCategory[]>('/api/ingredient_categories') })
  const products = useQuery({
    queryKey: ['ingredient_products'],
    queryFn: async () => {
      const data = await get<IngredientProduct[]>('/api/ingredient_products')
      return Array.isArray(data) ? data : []
    },
  })

  // Process Aids and Water Salts are children of Other Consumables (no key of
  // their own); the rest by the top-level key.
  const child = (name: string) => {
    const consumables = categories.data?.find((c) => c.key === 'consumables')
    return categories.data?.find((c) => c.parent_id === consumables?.id && c.name.toLowerCase() === name)?.id
  }
  const aidsId = child('process aids')
  const saltsId = child('water salts')
  const all = products.data ?? []
  const lists: Record<string, IngredientProduct[]> = {}
  for (const k of ['grains', 'sugars', 'fruits', 'spices', 'yeast', 'hops']) lists[k] = all.filter((p) => p.category_key === k)
  lists.aids = aidsId ? all.filter((p) => p.ingredient?.category?.id === aidsId) : []
  // Stop 4 carry-in f: a salt is listed when it has an active product.
  const salts = new Map<number, string>()
  if (saltsId) for (const p of all) if (p.active && p.ingredient && p.ingredient.category?.id === saltsId) salts.set(p.ingredient.id, p.ingredient.name)

  const productOptions = (keys: string[]): CatalogOption[] =>
    keys
      .flatMap((k) => lists[k] ?? [])
      .filter((p) => p.active)
      .map((p) => ({ key: `p${p.id}`, label: productShortName(p) ?? p.display_name, detail: p.manufacturer?.name ?? null, productId: p.id }))

  const hopOptions: CatalogOption[] = []
  const seen = new Set<string>()
  for (const p of (lists.hops ?? []).filter((x) => x.active && x.ingredient && x.form)) {
    const key = `h${p.ingredient_id}:${p.form}`
    if (seen.has(key)) continue
    seen.add(key)
    hopOptions.push({ key, label: `${p.ingredient!.name} ${p.form}`, ingredientId: p.ingredient_id, form: p.form })
  }
  hopOptions.sort((a, b) => a.label.localeCompare(b.label))

  return {
    options: {
      grist: productOptions(SECTION_KEYS.grist),
      sugar: productOptions(SECTION_KEYS.sugar),
      hop_brew_day: hopOptions,
      hop_dry: hopOptions,
      process_aid: productOptions(['aids']),
      spice: productOptions(SECTION_KEYS.spice),
      yeast: productOptions(SECTION_KEYS.yeast),
    },
    salts: [...salts].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name)),
    loading: categories.isLoading || products.isLoading,
  }
}
