import { useContext, useMemo, useRef, useState, type FocusEvent, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react'
import { Autocomplete, Box, Checkbox, TextField, Tooltip, Typography, createFilterOptions } from '@mui/material'
import { EMPTY_AMOUNT, parseAmount } from '../../lib/amountExpr'
import { checkNumber, type NumberRule } from '../../lib/cellRules'
import { splitDecimal } from '../../lib/recipeFormat'
import { CellContext, NOT_SAVED } from './cellContext'
import { nextTyped } from './pickerTyped'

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


/** Gap 12: entering a cell (click, tap or Tab) selects its text, so typing replaces it. */
function useSelectOnEnter() {
  const entered = useRef(false)
  return {
    onFocus: (e: FocusEvent<HTMLInputElement>) => {
      entered.current = true
      e.target.select()
    },
    // The click that focused it would put the caret back: keep the selection.
    onMouseUp: (e: MouseEvent<HTMLInputElement>) => {
      if (entered.current) e.preventDefault()
      entered.current = false
    },
  }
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
  // shows in full on hover. Stop 7 gap 5: read-only text is not a tab stop.
  if (tip && value)
    return (
      <Tooltip title={value} describeChild>
        <Typography data-testid={testId} variant="body2" noWrap sx={{ px: 0.75, textAlign: align, fontVariantNumeric: 'tabular-nums', color: muted ? 'text.secondary' : undefined }}>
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
  /** Stop 7 gap 4: checked before anything is sent. */
  rule?: NumberRule
}

/** A typed cell (minutes, temperatures, notes, names). */
export function TextCell({ value, onCommit, testId, label, placeholder, align = 'left', inputMode = 'text', rule }: TextCellProps) {
  const cells = useContext(CellContext)
  const pending = cells.get(testId)
  // What's typed while the cell is being edited (or refused); otherwise
  // what was sent and not yet saved; otherwise the stored value.
  const start = pending?.text ?? value ?? ''
  const [edit, setEdit] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const cancelled = useRef(false)
  const select = useSelectOnEnter()
  const text = edit ?? start
  const shownError = error ?? (pending?.status === 'refused' ? (pending.error ?? null) : null)
  const notSaved = !shownError && !!pending && cells.failed

  const finish = () => {
    if (cancelled.current) {
      cancelled.current = false
      setEdit(null)
      setError(null)
      if (pending) cells.drop(testId)
      return
    }
    if (edit === null) return
    const t = edit.trim()
    if (t === start.trim() && !error) return setEdit(null)
    const refusal = rule ? checkNumber(t, rule) : null
    if (refusal) return setError(refusal)
    setError(null)
    setEdit(null)
    onCommit(t)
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
    <Box>
      <TextField
        value={text}
        onChange={(e) => {
          setEdit(e.target.value)
          setError(null)
        }}
        onFocus={(e) => {
          setEdit((v) => v ?? start)
          select.onFocus(e as FocusEvent<HTMLInputElement>)
        }}
        onBlur={finish}
        onKeyDown={onKeyDown}
        placeholder={placeholder}
        size="small"
        fullWidth
        error={!!shownError}
        sx={cellSx}
        slotProps={{ htmlInput: { 'aria-label': label, 'aria-invalid': !!shownError, 'data-testid': testId, 'data-pending': pending ? pending.status : undefined, inputMode, style: { textAlign: align }, onMouseUp: select.onMouseUp } }}
      />
      {(shownError || notSaved) && (
        <Typography variant="caption" color="error" sx={{ display: 'block', px: 0.75, whiteSpace: 'normal', lineHeight: 1.2 }} data-testid={`${testId}-error`}>
          {shownError ?? NOT_SAVED}
        </Typography>
      )}
    </Box>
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
  /** Stop 7 gap 3: blank is allowed (an auto process aid goes back to auto). */
  clearable?: boolean
}

/**
 * §2.9, §6.3: an amount with math and units. While typing, the parsed value
 * shows under it; a bad entry turns it red with the sentence and isn't
 * saved. Shown decimal-aligned when not being edited.
 */
export function AmountCell({ amount, typed, shown, unit, label, onCommit, testId, ariaLabel, auto, clearable }: AmountCellProps) {
  const cells = useContext(CellContext)
  const pending = cells.get(testId)
  const stored = typed ?? amount ?? ''
  // Stop 7 gap 13: what was sent and not yet saved shows, never the old value.
  const start = pending?.text ?? stored
  // What's typed (kept while refused, red); null shows the stored value.
  const [edit, setEdit] = useState<string | null>(null)
  const [focused, setFocused] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const cancelled = useRef(false)
  const select = useSelectOnEnter()
  const text = edit ?? start
  const parsed = parseAmount(text, unit, label)
  const refused = pending?.status === 'refused' ? (pending.error ?? null) : null
  const shownError = error ?? refused
  const notSaved = !shownError && !!pending && cells.failed

  const finish = () => {
    setFocused(false)
    if (cancelled.current) {
      cancelled.current = false
      setError(null)
      setEdit(null)
      if (pending) cells.drop(testId)
      return
    }
    if (edit === null || (edit.trim() === start.trim() && !shownError)) {
      setError(null)
      setEdit(null)
      return
    }
    // Gap 3: clearing an amount isn't how a line goes.
    if (edit.trim() === '' && stored !== '' && !clearable) return setError(EMPTY_AMOUNT)
    if (!parsed.ok) return setError(parsed.error)
    setError(null)
    setEdit(null)
    onCommit(edit.trim())
  }

  return (
    <Box sx={{ position: 'relative' }}>
      {focused || shownError ? (
        <TextField
          value={text}
          autoFocus={focused}
          onChange={(e) => {
            setEdit(e.target.value)
            setError(null)
          }}
          onFocus={(e) => {
            setFocused(true)
            setEdit((v) => v ?? start)
            select.onFocus(e as FocusEvent<HTMLInputElement>)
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
          error={!!shownError}
          size="small"
          fullWidth
          sx={cellSx}
          slotProps={{ htmlInput: { 'aria-label': ariaLabel, 'aria-invalid': !!shownError, 'data-testid': testId, 'data-pending': pending ? pending.status : undefined, inputMode: 'text', style: { textAlign: 'right' }, onMouseUp: select.onMouseUp } }}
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
          data-pending={pending ? pending.status : undefined}
          sx={{ bgcolor: 'action.hover', py: 0.5, minHeight: 30, cursor: 'text', '&:focus': { outline: 2, outlineColor: 'primary.main' } }}
        >
          <Shown text={pending ? pending.text : shown} align="decimal" muted={auto && !pending} testId={`${testId}-shown`} />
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
      {(shownError || notSaved) && !focused && (
        <Typography variant="caption" color="error" sx={{ display: 'block', px: 0.75, whiteSpace: 'normal' }} data-testid={`${testId}-error`}>
          {shownError ?? NOT_SAVED}
        </Typography>
      )}
    </Box>
  )
}

/** Stop 9 (gap 35): a choice's cell entry: what it shows, its sentence, and Esc. */
function useChoice(testId: string, stored: string | null) {
  const cells = useContext(CellContext)
  const pending = cells.get(testId)
  const error = pending?.status === 'refused' ? (pending.error ?? null) : null
  return {
    pending,
    // The choice just made, while Saving, queued, failed or refused.
    shown: pending ? pending.text : stored,
    error,
    notSaved: !error && !!pending && cells.failed,
    // A refused or failed choice: Esc puts the stored one back.
    onKeyDown: (e: KeyboardEvent) => {
      if (e.key === 'Escape' && pending && (pending.status === 'refused' || cells.failed)) cells.drop(testId)
    },
  }
}

function CellNote({ testId, text }: { testId: string; text: string }) {
  return (
    <Typography variant="caption" color="error" sx={{ display: 'block', px: 0.75, whiteSpace: 'normal', lineHeight: 1.2 }} data-testid={`${testId}-error`}>
      {text}
    </Typography>
  )
}

/**
 * A choice (use, step type, equation): native select, so Tab and the
 * keyboard work as usual. Stop 9 (gap 35): with `onChange`'s write keyed by
 * `testId`, the choice shows at once while it saves (as gap 30 did for
 * picks); choosing what it shows sends nothing.
 */
export function SelectCell({ value, options, onChange, testId, label, blank }: { value: string | null; options: { value: string; label: string }[]; onChange: (v: string) => void; testId: string; label: string; blank?: string }) {
  const c = useChoice(testId, value)
  const select = (
    <Box
      component="select"
      value={c.shown ?? ''}
      aria-label={label}
      aria-invalid={!!c.error}
      data-testid={testId}
      data-pending={c.pending ? c.pending.status : undefined}
      onChange={(e: { target: { value: string } }) => {
        if (e.target.value !== (c.shown ?? '')) onChange(e.target.value)
      }}
      onKeyDown={c.onKeyDown}
      sx={{ width: '100%', border: 'none', bgcolor: 'action.hover', color: c.error ? 'error.main' : 'text.primary', font: 'inherit', fontSize: 14, py: 0.6, px: 0.5, outline: c.error ? '1px solid' : undefined, outlineColor: 'error.main' }}
    >
      {blank !== undefined && <option value="">{blank}</option>}
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </Box>
  )
  if (!c.error && !c.notSaved) return select
  return (
    <Box>
      {select}
      <CellNote testId={testId} text={c.error ?? NOT_SAVED} />
    </Box>
  )
}

/** Stop 9 (gap 35): a tick (Bittering), shown at once while it saves, like a choice. */
export function CheckCell({ checked, disabled, onChange, testId, label }: { checked: boolean; disabled?: boolean; onChange: (checked: boolean) => void; testId: string; label: string }) {
  const c = useChoice(testId, checked ? 'true' : 'false')
  const on = c.shown === 'true'
  return (
    <Box sx={{ textAlign: 'center' }}>
      <Checkbox
        size="small"
        checked={on}
        disabled={disabled && !on}
        onChange={() => onChange(!on)}
        onKeyDown={c.onKeyDown}
        color={c.error ? 'error' : 'primary'}
        slotProps={{ input: { 'aria-label': label, 'aria-invalid': !!c.error, 'data-testid': testId, 'data-pending': c.pending ? c.pending.status : undefined } as object }}
      />
      {(c.error || c.notSaved) && <CellNote testId={testId} text={c.error ?? NOT_SAVED} />}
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
// Stop 7 gap 6: what was typed, anywhere in the name or the maker, any case.
const filterPicks = createFilterOptions<PickOption>({ ignoreCase: true, matchFrom: 'any', stringify: (o) => `${o.label} ${o.detail ?? ''}`, trim: true })

export function PickerCell({ value, options, onPick, testId, label, labelFor, placeholder }: { value: PickOption | null; options: PickOption[]; onPick: (o: PickOption) => void; testId: string; label: string; /** A line's accessible name for the product it shows (a pending pick's too). */ labelFor?: (name: string) => string; placeholder?: string }) {
  // Gap 6: the typed text, so Esc can clear it (the first Esc also closes
  // the list). Stop 7c (gap 26): on a line, `null` shows its name, and Esc
  // puts the name back, selected, so the next key starts fresh.
  const [typed, setTyped] = useState<string | null>(null)
  const empty = !value
  // D74 (Stop 6e): whether the box has focus, and whether the last change was a pick (see `nextTyped`).
  const focused = useRef(false)
  const picked = useRef(false)
  // Stop 7d (gap 30): a line's pick that hasn't saved (its cell entry's text
  // is the option's key) shows at once, while Saving, after a failure ("Not
  // saved yet.", Retry sends it) and when refused (the API's sentence).
  const cells = useContext(CellContext)
  const pending = value ? cells.get(testId) : undefined
  const shown = (pending && options.find((o) => o.key === pending.text)) || value
  const error = pending?.status === 'refused' ? (pending.error ?? null) : null
  const notSaved = !error && !!pending && cells.failed
  // The accessible name follows what the box shows (a pending pick's product).
  const name = labelFor && shown ? labelFor(shown.label) : label
  // Stop 8 (gap 33): the box's value is the same object until it names
  // another product. The options are rebuilt on every editor render (a
  // save's answer, Saving…), and MUI resets the typed text whenever its
  // value changes, focused or not: a search typed while a pick saved was
  // wiped key by key, and ↓ Enter took the next row of the old list.
  const shownKey = shown?.key
  const shownLabel = shown?.label
  const current = useMemo<PickOption | null>(() => (shownKey == null ? null : { key: shownKey, label: shownLabel ?? '' }), [shownKey, shownLabel])
  const picker = (
    <Autocomplete
      size="small"
      options={options}
      value={current}
      filterOptions={filterPicks}
      inputValue={typed ?? current?.label ?? ''}
      // A line's name comes back when MUI resets the box (a pick, leaving it).
      onInputChange={(_, v, reason) => {
        const flags = { empty, focused: focused.current, picked: picked.current }
        if (reason === 'reset') picked.current = false
        setTyped((t) => nextTyped({ reason, value: v, typed: t, ...flags }))
      }}
      onFocus={() => (focused.current = true)}
      onBlur={() => (focused.current = false)}
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return
        setTyped(null)
        // A refused pick, or one that failed (Stop 8, gap 32): Esc puts the
        // stored product back (and its details on the row).
        if (pending && (pending.status === 'refused' || cells.failed)) cells.drop(testId)
        const input = e.target as HTMLInputElement
        if (!empty && input instanceof HTMLInputElement) requestAnimationFrame(() => input.select())
      }}
      getOptionLabel={(o) => o.label}
      // Stop 7b (gap 6): one name from several makers (Pilsner, say) is
      // several options with one label. MUI keys its rows by label unless
      // told otherwise, and React's repeated keys left rows behind that
      // didn't match what was typed.
      getOptionKey={(o) => o.key}
      isOptionEqualToValue={(a, b) => a.key === b.key}
      onChange={(_, o) => {
        if (o && o.key !== current?.key) {
          picked.current = true
          onPick(o)
        }
      }}
      disableClearable={!!value}
      autoHighlight
      openOnFocus={false}
      renderInput={(params) => (
        <TextField
          {...params}
          placeholder={placeholder}
          sx={cellSx}
          error={!!error}
          slotProps={{ htmlInput: { ...params.inputProps, 'aria-label': name, 'aria-invalid': !!error, 'data-testid': testId, 'data-pending': pending ? pending.status : undefined } }}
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
  if (!error && !notSaved) return picker
  return (
    <Box>
      {picker}
      <Typography variant="caption" color="error" sx={{ display: 'block', px: 0.75, whiteSpace: 'normal', lineHeight: 1.2 }} data-testid={`${testId}-error`}>
        {error ?? NOT_SAVED}
      </Typography>
    </Box>
  )
}

/** A section's header row of column titles. */
export function HeaderCell({ children, align = 'left', tip, testId }: { children: ReactNode; align?: 'left' | 'right' | 'center'; tip?: string; testId?: string }) {
  const cell = (
    <Typography variant="caption" color="text.secondary" noWrap sx={{ px: 0.75, textAlign: align }} data-testid={testId}>
      {children}
    </Typography>
  )
  // D72 Stop 4 (C9): a header with a tooltip ("At 1.0 billion cells/mL (Brewery settings)").
  return tip ? <Tooltip title={tip}>{cell}</Tooltip> : cell
}
