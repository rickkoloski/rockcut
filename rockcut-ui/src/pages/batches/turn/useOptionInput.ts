import { useState } from 'react'
import type { AutocompleteInputChangeReason } from '@mui/material'

/**
 * D72 Stop 6d gap 31: the text of a product search (Change… and Add line). The catalog's options are new
 * objects on every render (`useRecipeCatalog`), so an Autocomplete's value is never the same object twice and
 * MUI puts the value's label back into the field ("reset") as each key is typed. What the person types is
 * kept here until they pick, close the list or leave the field; then the field shows the chosen label again.
 */
export default function useOptionInput(label: string) {
  const [typed, setTyped] = useState<string | null>(null)
  return {
    inputValue: typed ?? label,
    onInputChange: (_e: unknown, value: string, reason: AutocompleteInputChangeReason) => {
      if (reason === 'input' || reason === 'clear') setTyped(value)
    },
    onClose: () => setTyped(null),
  }
}
