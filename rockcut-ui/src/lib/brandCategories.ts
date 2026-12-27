import { useQuery } from '@tanstack/react-query'
import api from './api'

// D68 §4.5 (Stop 3): the brand categories (Ale, Lager) and their knockout defaults.

export interface BrandCategory {
  id: number
  name: string
  knockout_temp_f: string
  position: number
}

export const BRAND_CATEGORIES_KEY = ['brand_categories']

export function useBrandCategories() {
  return useQuery({ queryKey: BRAND_CATEGORIES_KEY, queryFn: async () => (await api.get<{ data: BrandCategory[] }>('/api/brand_categories')).data.data })
}
