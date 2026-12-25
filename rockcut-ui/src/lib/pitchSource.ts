// D66 Stop 4 / D69 Stop 4: a Pitch form source, as its radio value ("brink:3", "lot:7", "none").

export type PitchSource = { kind: 'brink'; id: number } | { kind: 'lot'; id: number } | { kind: 'none' }

export const sourceKey = (s: PitchSource | null) => (s == null ? '' : s.kind === 'none' ? 'none' : `${s.kind}:${s.id}`)

export const parseSource = (k: string): PitchSource | null => {
  if (k === 'none') return { kind: 'none' }
  const [kind, id] = k.split(':')
  return kind === 'brink' || kind === 'lot' ? { kind, id: Number(id) } : null
}
