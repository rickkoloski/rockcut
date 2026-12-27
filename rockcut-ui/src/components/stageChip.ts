// D72 Stop 1: the shared stage card's chip (Stage.tsx).

export type StageChipKind = 'done' | 'now' | 'next' | null

export const STAGE_CHIP_TEXT: Record<Exclude<StageChipKind, null>, string> = { done: 'Done', now: 'Now', next: 'Up next' }
