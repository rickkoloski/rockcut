import { useState } from 'react'
import useAuth from './useAuth'
import { INGREDIENTS_BOARD, gravityUnit } from '../lib/brewingUnits'
import type { GravityUnit } from '../lib/gravity'

const DEVICE_KEY = 'rockcut.gravityUnit'

function deviceUnit(): GravityUnit {
  try {
    return localStorage.getItem(DEVICE_KEY) === 'sg' ? 'sg' : 'plato'
  } catch {
    return 'plato'
  }
}

/**
 * D66 §8 (4987): the unit brew-day gravity fields open in. A person's is on
 * the account (`board_settings.ingredients.gravity_unit`, as the packs/total
 * toggle); the brewhouse device keeps its own on the device, so one
 * brewer's choice doesn't follow everyone using it. A failed save keeps the
 * choice for this page.
 */
export default function useGravityUnit(): { unit: GravityUnit; setUnit: (u: GravityUnit) => void } {
  const isDevice = useAuth((s) => s.user?.kind === 'device')
  const stored = useAuth((s) => s.boardSettings[INGREDIENTS_BOARD])
  const save = useAuth((s) => s.saveBoardSettings)
  const [local, setLocal] = useState<GravityUnit | null>(isDevice ? deviceUnit() : null)
  return {
    unit: local ?? gravityUnit(stored),
    setUnit: (u) => {
      setLocal(u)
      if (isDevice) {
        try {
          localStorage.setItem(DEVICE_KEY, u)
        } catch {
          // Private mode: kept for this page.
        }
      } else save(INGREDIENTS_BOARD, { gravity_unit: u }).catch(() => undefined)
    },
  }
}
