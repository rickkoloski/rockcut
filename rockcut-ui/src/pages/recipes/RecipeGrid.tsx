import { Fragment, useMemo, type KeyboardEvent, type ReactNode } from 'react'
import { Box, IconButton, Tooltip } from '@mui/material'
import { ArrowDownward, ArrowUpward, Close, DragIndicator } from '@mui/icons-material'
import SortableLists, { type DragHandleProps } from '../../components/dnd/SortableLists'
import { applyMove, type ListContainer, type Move } from '../../components/dnd/moveModel'
import { useOptimisticLists } from '../../components/dnd/useOptimisticLists'
import { HeaderCell } from './cells'

// D68 Stop 3 (lead decisions 4): the one grid every section of the editor
// uses (and the mash). A section's config is its columns; the grid gives
// the rest: the empty line at the bottom (§2.7), reorder by the drag handle
// (the shared `components/dnd` layer), ▲/▼ and Alt+↑/↓ (§2.11), ✕ (§6.3),
// and the read-only view (published versions, the brewhouse device: no
// cells, handles, arrows or ✕). The grid scrolls sideways inside its own
// box; the page doesn't (§6.2).

export interface GridColumn<R> {
  key: string
  header: string
  /** D72 Stop 4 (C9): a tooltip on the header. */
  headerTip?: string
  /** A CSS grid track ("minmax(180px, 2fr)", "90px"). */
  width: string
  align?: 'left' | 'right' | 'center'
  /** The cell for a row, or for the empty line (`row` null; omit to leave it blank). */
  cell: (row: R) => ReactNode
  empty?: () => ReactNode
}

interface Props<R extends { id: number }> {
  testId: string
  rows: R[]
  columns: GridColumn<R>[]
  readOnly: boolean
  /** Plain words for the row ("Sample Pilsner"), for the handle and arrows. */
  label: (row: R) => string
  onReorder: (ids: number[]) => Promise<unknown>
  onRemove: (row: R) => void
  /** Without it there is no empty line (the water salts). */
  emptyLine?: boolean
  /** Rows under a row (the bittering suggestion). */
  after?: (row: R) => ReactNode
  /** D66: a row shown dimmed (a line skipped on a batch). */
  muted?: (row: R) => boolean
}

const LIST = 'rows'
const EDGE = '64px'
const END = '36px'

export default function RecipeGrid<R extends { id: number }>({ testId, rows, columns, readOnly, label, onReorder, onRemove, emptyLine = true, after, muted }: Props<R>) {
  const template = [readOnly ? null : EDGE, ...columns.map((c) => c.width), readOnly ? null : END].filter(Boolean).join(' ')
  const byKey = useMemo(() => new Map(rows.map((r) => [String(r.id), r])), [rows])
  const source = useMemo<ListContainer[]>(() => [{ id: LIST, itemIds: rows.map((r) => String(r.id)) }], [rows])
  const { containers, move } = useOptimisticLists(source)
  const ids = containers[0].itemIds

  const reorder = (m: Move) => {
    const next = applyMove(containers, m)
    if (next === containers) return
    move(m, () => onReorder(next[0].itemIds.map(Number))).catch(() => {})
  }

  const step = (key: string, direction: -1 | 1) => {
    const i = ids.indexOf(key)
    if ((direction === -1 && i <= 0) || (direction === 1 && i >= ids.length - 1)) return
    reorder({ itemId: key, fromContainer: LIST, toContainer: LIST, beforeId: direction === -1 ? ids[i - 1] : (ids[i + 2] ?? null) })
  }

  const rowSx = { display: 'grid', gridTemplateColumns: template, alignItems: 'center', gap: '1px', borderBottom: '1px solid', borderColor: 'divider', minHeight: 34 }

  const header = (
    <Box sx={{ ...rowSx, bgcolor: 'background.default' }} data-testid={`${testId}-header`}>
      {!readOnly && <span />}
      {columns.map((c) => (
        <HeaderCell key={c.key} align={c.align}>
          {c.headerTip ? (
            <Tooltip title={c.headerTip}>
              <span data-testid={`${testId}-header-${c.key}`}>{c.header}</span>
            </Tooltip>
          ) : (
            c.header
          )}
        </HeaderCell>
      ))}
      {!readOnly && <span />}
    </Box>
  )

  const row = (key: string, dragging: boolean, handle?: DragHandleProps) => {
    const r = byKey.get(key)
    if (!r) return null
    const i = ids.indexOf(key)
    const name = label(r)
    const onKeyDown = (e: KeyboardEvent) => {
      if (!e.altKey || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return
      e.preventDefault()
      step(key, e.key === 'ArrowUp' ? -1 : 1)
    }
    return (
      <Fragment key={key}>
        <Box
          sx={{ ...rowSx, opacity: dragging ? 0.4 : muted?.(r) ? 0.55 : 1, bgcolor: 'background.paper' }}
          data-testid={`${testId}-row-${r.id}`}
          data-label={name}
          data-muted={muted?.(r) ? 'true' : undefined}
          onKeyDown={readOnly ? undefined : onKeyDown}>
          {!readOnly && (
            <Box sx={{ display: 'flex', alignItems: 'center' }}>
              <Box
                {...handle}
                tabIndex={-1}
                aria-label={`Drag ${name}`}
                data-testid={`${testId}-handle-${r.id}`}
                sx={{ display: 'flex', cursor: 'grab', touchAction: 'manipulation', userSelect: 'none', WebkitTouchCallout: 'none' }}
              >
                <DragIndicator fontSize="small" color="action" />
              </Box>
              <IconButton size="small" tabIndex={-1} aria-label={`Move ${name} up`} disabled={i <= 0} onClick={() => step(key, -1)} data-testid={`${testId}-up-${r.id}`} sx={{ p: 0.25 }}>
                <ArrowUpward sx={{ fontSize: 16 }} />
              </IconButton>
              <IconButton
                size="small"
                tabIndex={-1}
                aria-label={`Move ${name} down`}
                disabled={i >= ids.length - 1}
                onClick={() => step(key, 1)}
                data-testid={`${testId}-down-${r.id}`}
                sx={{ p: 0.25 }}
              >
                <ArrowDownward sx={{ fontSize: 16 }} />
              </IconButton>
            </Box>
          )}
          {columns.map((c) => (
            <Box key={c.key} sx={{ minWidth: 0 }}>
              {c.cell(r)}
            </Box>
          ))}
          {!readOnly && (
            <Tooltip title={`Remove ${name}`}>
              <IconButton size="small" tabIndex={-1} aria-label={`Remove ${name}`} onClick={() => onRemove(r)} data-testid={`${testId}-remove-${r.id}`}>
                <Close fontSize="small" />
              </IconButton>
            </Tooltip>
          )}
        </Box>
        {after?.(r)}
      </Fragment>
    )
  }

  const empty = !readOnly && emptyLine && (
    <Box sx={{ ...rowSx, bgcolor: 'background.paper' }} data-testid={`${testId}-empty`}>
      <span />
      {columns.map((c) => (
        <Box key={c.key} sx={{ minWidth: 0 }}>
          {c.empty?.()}
        </Box>
      ))}
      <span />
    </Box>
  )

  return (
    <Box sx={{ overflowX: 'auto', maxWidth: '100%' }} data-testid={testId}>
      <Box sx={{ minWidth: 'max-content' }}>
        {header}
        {readOnly ? (
          rows.map((r) => row(String(r.id), false))
        ) : (
          <SortableLists
            containers={containers}
            onMove={reorder}
            itemLabel={(key) => (byKey.get(key) ? label(byKey.get(key)!) : 'line')}
            containerLabel={() => 'section'}
            handle
            renderItem={(key, state) => (state.overlay ? <Box sx={{ ...rowSx, bgcolor: 'background.paper', boxShadow: 3 }}>{label(byKey.get(key)!)}</Box> : row(key, state.dragging, state.handle))}
            renderContainer={(_, slot) => (
              <Box ref={slot.setNodeRef} sx={{ minHeight: 4 }}>
                {slot.items}
              </Box>
            )}
          />
        )}
        {empty}
      </Box>
    </Box>
  )
}
