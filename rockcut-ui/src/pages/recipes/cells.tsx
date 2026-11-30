import { useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { Autocomplete, Box, TextField, Tooltip, Typography } from '@mui/material'
import { parseAmount } from '../../lib/amountExpr'
import { splitDecimal } from '../../lib/recipeFormat'

// D68 §2.8–2.10, §6.3 (Stop 3): the editor's cells. Every editable cell
// commits on Enter (and leaves), Tab or leaving it (keeping what's typed);
// Esc leaves it and puts back the value from before. A pick commits at once.

const cellSx = {
  '& .MuiInputBase-root': { fontSize: 14, borderRadius: 0, bgcolor: 'action.hover' },
  '& .MuiInputBase-input': { py: 0.5, px: 0.75 },
  // Stop 4 carry-in a: an inherited value reads greyed, not faint.
  '& .MuiInputBase-input::placeholder': { color: 'text.secondary', opacity: 1 },
  '& fieldset': { border: 'none' },
}

/** A number or text shown in a cell; `align` "decimal" lines it up on the point. */
export function Shown({ text, align = 'left', testId, muted, tip }: { text: string | null | undefined; align?: 'left' | 'right' | 'decimal'; testId?: string; muted?: boolean; tip?: boolean }) {
  const value = text ?? ''
  if (align === 'decimal') {
    const [whole, frac] = splitDecimal(value)
    return (
      <Box data-testid={testId} sx={{ display: 'flex', fontVariantNumeric: 'tabular-nums', px: 0.75, color: muted ? 'text.secondary' : undefined }}>
        <Box component="span" sx={{ flex: 1, textAlign: 'right' }}>
          {whole}
        </Box>
        <Box component="span" sx={{ width: '5ch', textAlign: 'left' }}>
          {frac}
        </Box>
      </Box>
    )
  }
  // Stop 4 carry-in b: a long value (a hop's lots) ends in an ellipsis and
  // shows in full on hover or focus.
  if (tip && value)
    return (
      <Tooltip title={value} describeChild>
        <Typography
          data-testid={testId}
          variant="body2"
          noWrap
          tabIndex={0}
          sx={{ px: 0.75, textAlign: align, fontVariantNumeric: 'tabular-nums', color: muted ? 'text.secondary' : undefined, '&:focus-visible': { outline: '2px solid', outlineColor: 'primary.main' } }}
        >
          {value}
        </Typography>
      </Tooltip>
    )
  return (
    <Typography
      data-testid={testId}
      variant="body2"
      noWrap
      sx={{ px: 0.75, textAlign: align, fontVariantNumeric: 'tabular-nums', color: muted ? 'text.secondary' : undefined }}
      title={value}
    >
      {value}
    </Typography>
  )
}

interface TextCellProps {
  value: string | null | undefined
  onCommit: (text: string) => void
  testId: string
  label: string
  placeholder?: string
  align?: 'left' | 'right'
  inputMode?: 'decimal' | 'numeric' | 'text'
}

/** A typed cell (minutes, temperatures, notes, names). */
export function TextCell({ value, onCommit, testId, label, placeholder, align = 'left', inputMode = 'text' }: TextCellProps) {
  const start = value ?? ''
  // What's typed while the cell is being edited; otherwise the stored value
  // (the server's answer wins).
  const [edit, setEdit] = useState<string | null>(null)
  const cancelled = useRef(false)
  const text = edit ?? start

  const finish = () => {
    if (!cancelled.current && edit !== null && edit.trim() !== start.trim()) onCommit(edit.trim())
    cancelled.current = false
    setEdit(null)
  }

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      ;(e.target as HTMLInputElement).blur()
    } else if (e.key === 'Escape') {
      e.preventDefault()
      cancelled.current = true
      ;(e.target as HTMLInputElement).blur()
    }
  }

  return (
    <TextField
      value={text}
      onChange={(e) => setEdit(e.target.value)}
      onFocus={() => setEdit(start)}
      onBlur={finish}
      onKeyDown={onKeyDown}
      placeholder={placeholder}
      size="small"
      fullWidth
      sx={cellSx}
      slotProps={{ htmlInput: { 'aria-label': label, 'data-testid': testId, inputMode, style: { textAlign: align } } }}
    />
  )
}

interface AmountCellProps {
  /** As stored (the line's unit). */
  amount: string | null
  /** As typed ("55 x 1.5"); shown while editing. */
  typed: string | null
  /** What the cell shows when not being edited (formatted). */
  shown: string
  unit: string
  label?: string | null
  onCommit: (text: string) => void
  testId: string
  ariaLabel: string
  /** An auto amount: shown muted with "auto". */
  auto?: boolean
}

/**
 * §2.9, §6.3: an amount with math and units. While typing, the parsed value
 * shows under it; a bad entry turns it red with the sentence and isn't
 * saved. Shown decimal-aligned when not being edited.
 */
export function AmountCell({ amount, typed, shown, unit, label, onCommit, testId, ariaLabel, auto }: AmountCellProps) {
  const start = typed ?? amount ?? ''
  // What's typed (kept while refused, red); null shows the stored value.
  const [edit, setEdit] = useState<string | null>(null)
  const [focused, setFocused] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const cancelled = useRef(false)
  const text = edit ?? start
  const parsed = parseAmount(text, unit, label)

  const finish = () => {
    setFocused(false)
    if (cancelled.current || edit === null || edit.trim() === start.trim()) {
      cancelled.current = false
      setError(null)
      setEdit(null)
      return
    }
    if (!parsed.ok) return setError(parsed.error)
    setError(null)
    setEdit(null)
    onCommit(edit.trim())
  }

  return (
    <Box sx={{ position: 'relative' }}>
      {focused || error ? (
        <TextField
          value={text}
          autoFocus={focused}
          onChange={(e) => {
            setEdit(e.target.value)
            setError(null)
          }}
          onFocus={() => {
            setFocused(true)
            setEdit((v) => v ?? start)
          }}
          onBlur={finish}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              ;(e.target as HTMLInputElement).blur()
            } else if (e.key === 'Escape') {
              e.preventDefault()
              cancelled.current = true
              ;(e.target as HTMLInputElement).blur()
            }
          }}
          error={!!error}
          size="small"
          fullWidth
          sx={cellSx}
          slotProps={{ htmlInput: { 'aria-label': ariaLabel, 'data-testid': testId, inputMode: 'text', style: { textAlign: 'right' } } }}
        />
      ) : (
        <Box
          tabIndex={0}
          role="textbox"
          aria-label={ariaLabel}
          data-testid={testId}
          onFocus={() => {
            setEdit(start)
            setFocused(true)
          }}
          sx={{ bgcolor: 'action.hover', py: 0.5, minHeight: 30, cursor: 'text', '&:focus': { outline: 2, outlineColor: 'primary.main' } }}
        >
          <Shown text={shown} align="decimal" muted={auto} testId={`${testId}-shown`} />
        </Box>
      )}
      {focused && text.trim() !== '' && (
        <Typography
          variant="caption"
          color={parsed.ok ? 'text.secondary' : 'error'}
          sx={{ position: 'absolute', right: 4, top: '100%', zIndex: 2, bgcolor: 'background.paper', px: 0.5, whiteSpace: 'nowrap' }}
          data-testid={`${testId}-preview`}
        >
          {parsed.ok ? `= ${parsed.value ?? ''} ${unit}` : parsed.error}
        </Typography>
      )}
      {error && !focused && (
        <Typography variant="caption" color="error" sx={{ display: 'block', px: 0.75, whiteSpace: 'normal' }} data-testid={`${testId}-error`}>
          {error}
        </Typography>
      )}
    </Box>
  )
}

/** A choice (use, step type, equation): native select, so Tab and the keyboard work as usual. */
export function SelectCell({ value, options, onChange, testId, label, blank }: { value: string | null; options: { value: string; label: string }[]; onChange: (v: string) => void; testId: string; label: string; blank?: string }) {
  return (
    <Box
      component="select"
      value={value ?? ''}
      aria-label={label}
      data-testid={testId}
      onChange={(e: { target: { value: string } }) => onChange(e.target.value)}
      sx={{ width: '100%', border: 'none', bgcolor: 'action.hover', color: 'text.primary', font: 'inherit', fontSize: 14, py: 0.6, px: 0.5 }}
    >
      {blank !== undefined && <option value="">{blank}</option>}
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </Box>
  )
}

export interface PickOption {
  key: string
  label: string
  /** A second line in the pull-down (the maker). */
  detail?: string | null
}

/**
 * §2.8, §6.3: the ingredient pull-down: it filters as you type; ↑/↓ move,
 * Enter picks, Esc keeps the old one.
 */
export function PickerCell({ value, options, onPick, testId, label, placeholder }: { value: PickOption | null; options: PickOption[]; onPick: (o: PickOption) => void; testId: string; label: string; placeholder?: string }) {
  return (
    <Autocomplete
      size="small"
      options={options}
      value={value}
      getOptionLabel={(o) => o.label}
      isOptionEqualToValue={(a, b) => a.key === b.key}
      onChange={(_, o) => {
        if (o && o.key !== value?.key) onPick(o)
      }}
      disableClearable={!!value}
      autoHighlight
      openOnFocus={false}
      renderInput={(params) => (
        <TextField
          {...params}
          placeholder={placeholder}
          sx={cellSx}
          slotProps={{ htmlInput: { ...params.inputProps, 'aria-label': label, 'data-testid': testId } }}
        />
      )}
      renderOption={(props, o) => {
        const { key, ...rest } = props as typeof props & { key: string }
        return (
          <li key={key} {...rest} data-testid={`${testId}-option`}>
            <Box>
              <Typography variant="body2">{o.label}</Typography>
              {o.detail && (
                <Typography variant="caption" color="text.secondary">
                  {o.detail}
                </Typography>
              )}
            </Box>
          </li>
        )
      }}
    />
  )
}

/** A section's header row of column titles. */
export function HeaderCell({ children, align = 'left' }: { children: ReactNode; align?: 'left' | 'right' | 'center' }) {
  return (
    <Typography variant="caption" color="text.secondary" noWrap sx={{ px: 0.75, textAlign: align }}>
      {children}
    </Typography>
  )
}
