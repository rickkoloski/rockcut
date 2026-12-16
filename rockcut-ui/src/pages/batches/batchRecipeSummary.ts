import { useQuery } from '@tanstack/react-query'
import { getBatchRecipe } from '../../lib/recipes'

// D66 Stop 1: the batch page's recipe summary (no version), shared by its sections.
export const batchRecipeKey = (batchId: number) => ['batch-recipe-summary', batchId]

export function useBatchRecipeSummary(batchId: number) {
  return useQuery({ queryKey: batchRecipeKey(batchId), queryFn: () => getBatchRecipe(batchId, true), staleTime: 0 })
}
