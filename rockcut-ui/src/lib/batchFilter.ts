// D67 QA gap 13: the Batches list's Status filter, shared with the Brewery
// Dashboard's counts so a card opens the list with as many rows as it says.

export const BATCH_STATUSES = ['planned', 'brewing', 'fermenting', 'conditioning', 'completed', 'dumped'] as const

/** '' is every batch; 'active' is every batch not completed or dumped (the Dashboard's Active Batches). */
export type BatchFilter = '' | 'active' | (typeof BATCH_STATUSES)[number]

export const isActiveBatch = (b: { status: string }) => b.status !== 'completed' && b.status !== 'dumped'

/** The filter from a `?status=` value; anything else is every batch. */
export function parseBatchFilter(value: string | null): BatchFilter {
  if (value === 'active') return 'active'
  return (BATCH_STATUSES as readonly string[]).includes(value ?? '') ? (value as BatchFilter) : ''
}

export function filterBatches<T extends { status: string }>(batches: T[], filter: BatchFilter): T[] {
  if (filter === '') return batches
  if (filter === 'active') return batches.filter(isActiveBatch)
  return batches.filter((b) => b.status === filter)
}
