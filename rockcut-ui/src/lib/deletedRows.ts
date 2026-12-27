import { hashKey } from '@tanstack/react-query'

// D66 Stop 0 (D63 carry-in, 6302): the rows this tab deleted, by their detail
// query's key, so their page says "This batch was deleted" (the row's own
// word) when Back or Forward lands on it, instead of "not found" or the
// cached row. In memory: a reload asks the API, which says "not found".
const deleted = new Set<string>()

export const markDeleted = (rowKey: unknown[]) => void deleted.add(hashKey(rowKey))

export const wasDeleted = (rowKey: unknown[] | undefined) => !!rowKey && deleted.has(hashKey(rowKey))
