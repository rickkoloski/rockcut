import { useQuery } from '@tanstack/react-query'
import { batchPageKey, getBatchPage } from '../../lib/batchPage'

// D66 Stop 1: the batch page's recipe summary (no version), shared by its
// sections. Stop 5 (decision 25): part of the page's one read, so every
// section reads the same answer and no section makes a request of its own.
export const batchRecipeKey = (batchId: number) => batchPageKey(batchId)

export function useBatchRecipeSummary(batchId: number) {
  return useQuery({ queryKey: batchPageKey(batchId), queryFn: () => getBatchPage(batchId), staleTime: 0, select: (d) => d.recipe })
}
