/**
 * D74 (Stop 6e): the typed text after the box's input changes (`null`: show the
 * value's name). MUI resets the input whenever the value object changes
 * (`reason: 'reset'`): on a line, the catalog arriving swaps the placeholder
 * option (`x<line id>`) for the product's, and someone else's save changes it too.
 * While the box is focused and holds typed text, only a pick may reset it.
 */
export function nextTyped(p: { reason: string; value: string; typed: string | null; empty: boolean; focused: boolean; picked: boolean }): string | null {
  if (p.reason !== 'reset') return p.value
  if (p.empty) return p.value
  if (p.focused && p.typed !== null && !p.picked) return p.typed
  return null
}
