import { newClientId } from './brewDay'

/**
 * D69 QA fix 1 (GAP 10): one `client_id` per open write (a dialog, a
 * group's Check), kept across Save again and Retry until the write saves or
 * the dialog closes, so a save whose answer was lost and is sent again is
 * answered with the first (the API's repeat) instead of stored twice.
 */
export interface ClientIds {
  /** The id for `key`: the same one until `drop(key)`. */
  get: (key: string) => string
  /** Forget `key`'s id (saved, or the dialog closed): the next `get` makes a new one. */
  drop: (key: string) => void
}

export function createClientIds(make: () => string = newClientId): ClientIds {
  const ids = new Map<string, string>()
  return {
    get: (key) => {
      let id = ids.get(key)
      if (!id) {
        id = make()
        ids.set(key, id)
      }
      return id
    },
    drop: (key) => {
      ids.delete(key)
    },
  }
}
