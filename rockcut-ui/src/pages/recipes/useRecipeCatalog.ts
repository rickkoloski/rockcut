import { useQuery } from '@tanstack/react-query'
import api from '../../lib/api'
import type { Ingredient, IngredientCategory, IngredientProduct } from '../../lib/types'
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

const get = async <T,>(path: string, params?: Record<string, string | number>) => (await api.get<{ data: T }>(path, { params })).data.data

export default function useRecipeCatalog(): RecipeCatalog {
  const categories = useQuery({ queryKey: ['ingredient_categories'], queryFn: () => get<IngredientCategory[]>('/api/ingredient_categories') })

  const byKey = (key: string) => categories.data?.find((c) => c.key === key)
  const child = (name: string) => {
    const consumables = byKey('consumables')
    return categories.data?.find((c) => c.parent_id === consumables?.id && c.name.toLowerCase() === name)
  }

  const ids = {
    grains: byKey('grains')?.id,
    sugars: byKey('sugars')?.id,
    fruits: byKey('fruits')?.id,
    spices: byKey('spices')?.id,
    yeast: byKey('yeast')?.id,
    hops: byKey('hops')?.id,
    aids: child('process aids')?.id,
    salts: child('water salts')?.id,
  }

  const products = useQuery({
    queryKey: ['recipe_catalog', ids],
    enabled: !!categories.data,
    queryFn: async () => {
      const lists = await Promise.all(
        (['grains', 'sugars', 'fruits', 'spices', 'yeast', 'hops', 'aids'] as const).map(async (k) => [k, ids[k] ? await get<IngredientProduct[]>('/api/ingredient_products', { category_id: ids[k]! }) : []] as const),
      )
      const salts = ids.salts ? await get<Ingredient[]>('/api/ingredients', { category_id: ids.salts }) : []
      // Stop 4 carry-in f: a salt is active when it has an active product.
      const saltProducts = ids.salts ? await get<IngredientProduct[]>('/api/ingredient_products', { category_id: ids.salts }) : []
      const activeSalts = new Set(saltProducts.filter((p) => p.active).map((p) => p.ingredient_id))
      return { lists: Object.fromEntries(lists) as Record<string, IngredientProduct[]>, salts: salts.filter((i) => activeSalts.has(i.id)) }
    },
  })

  const lists = products.data?.lists ?? {}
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
    salts: (products.data?.salts ?? []).map((i) => ({ id: i.id, name: i.name })).sort((a, b) => a.name.localeCompare(b.name)),
    loading: categories.isLoading || products.isLoading,
  }
}
