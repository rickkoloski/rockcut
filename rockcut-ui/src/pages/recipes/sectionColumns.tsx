import { Box, Typography } from '@mui/material'
import { RULES } from '../../lib/cellRules'
import { DEFAULT_USE, USES, type Calc, type CalcLine, type Equation, type Line, type Section } from '../../lib/recipes'
import { fmtOne, fmtPlain, fmtWeight } from '../../lib/recipeFormat'
import { AmountCell, CheckCell, PickerCell, SelectCell, Shown, TextCell } from './cells'
import type { CatalogOption } from './useRecipeCatalog'
import type { GridColumn } from './RecipeGrid'

// D68 §2.12, §4.3 (Stop 3): each section's columns for `RecipeGrid`. The
// key stats beside a line (maker, extract, °L, °Lintner; lots and alpha;
// sugar content; fermentation temperature) are the line's `stats`; IBU and
// slurry are `calc`'s. Nothing here calculates.

export interface SectionCtx {
  section: Section
  readOnly: boolean
  options: CatalogOption[]
  calc: Calc
  equation: Equation
  /** The version's fermentation temp, for a yeast without its own range. */
  fermTempF: string | null
  /** `cell`: the cell it came from and what was typed (Stop 7 gaps 4, 13). */
  update: (line: Line, attrs: Record<string, unknown>, cell?: { key: string; text: string }) => void
  add: (attrs: Record<string, unknown>) => void
  /**
   * Stop 8 (gap 32): a line's pick that hasn't saved (Saving, failed or
   * refused). The row reads as it: its name, the picked maker, and "…" for
   * what only the saved line can say (its lot, extract, alpha…), never the
   * old product's.
   */
  picking?: (line: Line) => CatalogOption | undefined
  /** Stop 9 (gap 35): what a cell sent and hasn't saved (by its test id). */
  sent?: (key: string) => string | undefined
}

/** A line's name as the row shows it: a pending pick's (gap 32), else its own. */
export const shownName = (l: Line, picking?: (line: Line) => CatalogOption | undefined) => picking?.(l)?.label ?? lineName(l)

const PENDING = '…'

const lineName = (l: Line) => (l.product ? (l.product.short_name ?? l.product.name) : l.ingredient ? `${l.ingredient.name} ${l.form ?? ''}`.trim() : '')

export const lineLabel = lineName

const calcLine = (c: SectionCtx, l: Line): CalcLine | undefined => c.calc.lines.find((x) => x.id === l.id)

const optionFor = (l: Line, options: CatalogOption[]): CatalogOption | null => {
  const o = options.find((x) => (l.product ? x.productId === l.product.id : x.ingredientId === l.ingredient?.id && x.form === l.form))
  return o ? { ...o, label: lineName(l) } : ({ key: `x${l.id}`, label: lineName(l) } as CatalogOption)
}

const pickAttrs = (o: CatalogOption) => (o.productId ? { product_id: o.productId } : { ingredient_id: o.ingredientId, form: o.form })

const tid = (c: SectionCtx, l: Line | null, field: string) => `${c.section}-${l ? l.id : 'new'}-${field}`

/** Gap 35: the Use as shown: one just chosen and not saved, else the line's. */
const shownUse = (c: SectionCtx, l: Line) => c.sent?.(tid(c, l, 'use')) ?? l.use

function nameColumn(c: SectionCtx, header: string, width = 'minmax(200px, 2fr)'): GridColumn<Line> {
  return {
    key: 'name',
    header,
    width,
    cell: (l) => {
      const name = c.readOnly ? (
        <Shown text={lineName(l)} testId={tid(c, l, 'name')} />
      ) : (
        <PickerCell value={optionFor(l, c.options)} options={c.options} onPick={(o) => c.update(l, pickAttrs(o as CatalogOption), { key: tid(c, l, 'name'), text: o.key })} testId={tid(c, l, 'name')} label={`${header}, ${shownName(l, c.picking)}`} labelFor={(n) => `${header}, ${n}`} />
      )
      if (!l.inactive) return name
      // Stop 7 gap 18: kept, editable and removable, marked as salts are.
      return (
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, minWidth: 0 }}>
          <Box sx={{ flex: 1, minWidth: 0 }}>{name}</Box>
          <Typography component="span" variant="caption" color="text.secondary" sx={{ pr: 0.5 }} data-testid={tid(c, l, 'inactive')}>
            inactive
          </Typography>
        </Box>
      )
    },
    empty: () => (
      <PickerCell
        value={null}
        options={c.options}
        placeholder={`Add ${header.toLowerCase()}`}
        onPick={(o) =>
          c.add({
            section: c.section,
            use: DEFAULT_USE[c.section],
            ...pickAttrs(o as CatalogOption),
          })
        }
        testId={tid(c, null, 'name')}
        label={`Add ${header.toLowerCase()}`}
      />
    ),
  }
}

function amountColumn(c: SectionCtx, header: string, weight: boolean): GridColumn<Line> {
  return {
    key: 'amount',
    header,
    width: '110px',
    align: 'right',
    cell: (l) => {
      const auto = l.auto && calcLine(c, l)?.auto_amount != null
      const shown = auto ? fmtPlain(calcLine(c, l)!.auto_amount) : weight ? fmtWeight(l.amount) : fmtPlain(l.amount)
      return c.readOnly ? (
        <Shown text={shown} align="decimal" muted={auto} testId={`${tid(c, l, 'amount')}-shown`} />
      ) : (
        <AmountCell
          amount={l.amount}
          typed={l.amount_text}
          shown={shown}
          auto={auto}
          unit={l.unit ?? 'lb'}
          label={l.product?.unit_label}
          onCommit={(text) => c.update(l, { amount_text: text }, { key: tid(c, l, 'amount'), text })}
          testId={tid(c, l, 'amount')}
          ariaLabel={`${header}, ${shownName(l, c.picking)}`}
          clearable={c.section === 'process_aid'}
        />
      )
    },
  }
}

function whenColumn(c: SectionCtx, header = 'When'): GridColumn<Line> {
  return {
    key: 'use',
    header,
    width: '120px',
    cell: (l) =>
      c.readOnly ? (
        <Shown text={USES[c.section].find((u) => u.value === l.use)?.label} testId={tid(c, l, 'use')} />
      ) : (
        <SelectCell value={l.use} options={USES[c.section]} onChange={(use) => c.update(l, { use }, { key: tid(c, l, 'use'), text: use })} testId={tid(c, l, 'use')} label={`${header}, ${shownName(l, c.picking)}`} />
      ),
  }
}

function textColumn(c: SectionCtx, key: 'minutes' | 'day' | 'note' | 'pitch_rate', header: string, width: string, align: 'left' | 'right' = 'right', inherited?: (l: Line) => string | undefined): GridColumn<Line> {
  return {
    key,
    header,
    width,
    align,
    cell: (l) =>
      c.readOnly ? (
        l[key] == null && inherited?.(l) ? (
          <Shown text={inherited(l)} align={align} muted testId={tid(c, l, key)} />
        ) : (
          <Shown text={l[key] == null ? '' : String(l[key])} align={align} testId={tid(c, l, key)} />
        )
      ) : (
        <TextCell
          value={l[key] == null ? '' : String(l[key])}
          placeholder={inherited?.(l)}
          onCommit={(text) => c.update(l, { [key]: text === '' ? null : text }, { key: tid(c, l, key), text })}
          testId={tid(c, l, key)}
          label={`${header}, ${shownName(l, c.picking)}`}
          align={align}
          inputMode={key === 'note' ? 'text' : 'decimal'}
          rule={key === 'minutes' ? RULES.minutes : key === 'day' ? RULES.day : key === 'pitch_rate' ? RULES.pitchRate : undefined}
        />
      ),
  }
}

/** Minutes, or the day for a fermenter addition (§4.3 "minutes or day"). */
function minOrDayColumn(c: SectionCtx): GridColumn<Line> {
  const minutes = textColumn(c, 'minutes', 'Min or day', '90px')
  const day = textColumn(c, 'day', 'Min or day', '90px')
  return {
    ...minutes,
    cell: (l) => (shownUse(c, l) === 'fermenter' ? day.cell(l) : minutes.cell(l)),
  }
}

const stat = (c: SectionCtx, key: string, header: string, width: string, value: (l: Line) => string | null | undefined, align: 'left' | 'right' | 'decimal' = 'right', tip = false): GridColumn<Line> => ({
  key,
  header,
  width,
  align: align === 'decimal' ? 'right' : align,
  cell: (l) => <Shown text={pendingStat(c, l, key) ?? value(l)} align={align} muted tip={tip} testId={tid(c, l, key)} />,
})

/** Gap 32: a stat while the line's pick is pending: the picked maker, else "…". */
function pendingStat(c: SectionCtx, l: Line, key: string): string | undefined {
  const p = c.picking?.(l)
  if (!p) return undefined
  if (key === 'maker') return p.detail ?? (c.section === 'sugar' ? 'None' : '')
  return PENDING
}

const lots = (l: Line) => {
  const s = l.stats
  const parts = [(s.lots ?? []).filter(Boolean).join(', ')]
  if (s.preference === 'used_up') parts.push('preferred lot used up')
  if (s.short) parts.push('short')
  return parts.filter(Boolean).join(' · ')
}

const num1 = (v: number | string | null | undefined) => (v == null ? '' : String(Number(Number(v).toFixed(2))))

export function sectionColumns(c: SectionCtx): GridColumn<Line>[] {
  switch (c.section) {
    case 'grist':
      return [
        nameColumn(c, 'Malt'),
        amountColumn(c, 'lb', true),
        stat(c, 'maker', 'Maltster', 'minmax(110px, 1fr)', (l) => l.stats.maker, 'left'),
        stat(c, 'extract', 'Extract %', '80px', (l) => num1(l.stats.extract_pct)),
        stat(c, 'lovibond', '°L', '64px', (l) => num1(l.stats.lovibond)),
        stat(c, 'lintner', '°Lintner', '74px', (l) => num1(l.stats.lintner)),
        stat(c, 'lot', 'Lot', 'minmax(140px, 1fr)', lots, 'left', true),
      ]
    case 'sugar':
      return [
        nameColumn(c, 'Ingredient'),
        amountColumn(c, 'lb', true),
        whenColumn(c),
        minOrDayColumn(c),
        stat(c, 'maker', 'Manufacturer', 'minmax(110px, 1fr)', (l) => l.stats.maker ?? 'None', 'left'),
        stat(c, 'content', 'Sugar content', '130px', (l) =>
          l.stats.kind === 'fruit'
            ? l.stats.brix == null
              ? ''
              : `${num1(l.stats.brix)} °Bx${l.stats.brix_typical ? ' (typical)' : ''}`
            : l.stats.extract_pct == null
              ? ''
              : `${num1(l.stats.extract_pct)}% extract`,
        ),
      ]
    case 'hop_brew_day':
      return [
        nameColumn(c, 'Hop'),
        amountColumn(c, 'lb', true),
        whenColumn(c, 'Use'),
        textColumn(c, 'minutes', 'Min', '70px'),
        {
          key: 'bittering',
          header: 'Bittering',
          width: '74px',
          align: 'center',
          cell: (l) =>
            c.readOnly ? (
              <Shown text={l.bittering ? 'Bittering' : ''} testId={tid(c, l, 'bittering')} />
            ) : (
              <CheckCell
                checked={l.bittering}
                // D67 §9.1: a Boil or First Wort hop can be the bittering hop.
                disabled={!['boil', 'first_wort'].includes(shownUse(c, l) ?? '')}
                // Stop 8 (DEV gap 1): ticking another Boil hop moves the mark (one write).
                onChange={(on) => c.update(l, on ? { bittering: true, move_bittering: true } : { bittering: false }, { key: tid(c, l, 'bittering'), text: String(on) })}
                testId={tid(c, l, 'bittering')}
                label={`Bittering, ${shownName(l, c.picking)}`}
              />
            ),
        },
        stat(c, 'ibu', 'IBU', '64px', (l) => {
          const ibu = calcLine(c, l)?.ibu
          return ibu ? fmtOne(ibu[c.equation]) : ''
        }),
        stat(c, 'lot', 'Lot', 'minmax(220px, 2fr)', lots, 'left', true),
        stat(c, 'alpha', 'Alpha %', '70px', (l) => num1(l.stats.alpha_pct)),
      ]
    case 'hop_dry':
      return [
        nameColumn(c, 'Hop'),
        amountColumn(c, 'lb', true),
        textColumn(c, 'day', 'Day', '64px'),
        textColumn(c, 'note', 'When, in words', 'minmax(140px, 1fr)', 'left'),
        stat(c, 'lot', 'Lot', 'minmax(220px, 2fr)', lots, 'left', true),
        stat(c, 'alpha', 'Alpha %', '70px', (l) => num1(l.stats.alpha_pct)),
      ]
    case 'process_aid':
      return [
        nameColumn(c, 'Process aid'),
        amountColumn(c, 'Amount', false),
        stat(c, 'unit', 'Unit', '70px', (l) => (l.auto ? `${l.product?.unit_label ?? l.unit ?? ''} · auto` : (l.product?.unit_label ?? l.unit)), 'left'),
        whenColumn(c),
        minOrDayColumn(c),
        textColumn(c, 'note', 'Note', 'minmax(120px, 1fr)', 'left'),
      ]
    case 'spice':
      return [
        nameColumn(c, 'Spice'),
        amountColumn(c, 'Amount', true),
        stat(c, 'unit', 'Unit', '60px', (l) => l.product?.unit_label ?? l.unit, 'left'),
        whenColumn(c),
        minOrDayColumn(c),
        textColumn(c, 'note', 'Note', 'minmax(120px, 1fr)', 'left'),
      ]
    case 'yeast':
      return [
        nameColumn(c, 'Strain', 'minmax(220px, 2fr)'),
        // Stop 4 carry-in c: each value under its header (right-aligned
        // with it); the pitch rate in effect (the line's, else the
        // settings' default, greyed); the product's fermentation range,
        // else the recipe's fermentation temp, greyed.
        textColumn(c, 'pitch_rate', 'M cells/mL/°P', '120px', 'right', () => (c.calc.yeast.pitch_rate == null ? undefined : `${fmtPlain(c.calc.yeast.pitch_rate)} · settings`)),
        // D72 Stop 4 (C9, §7.2): an estimate from the settings' cell count; the turn's pitch weight comes from the planned source's count.
        {
          ...stat(c, 'slurry', 'Est. slurry lb', '110px', () => fmtOne(c.calc.yeast.slurry_lb)),
          headerTip: `At ${cellsText(c.calc.yeast.slurry_billion_cells_per_ml ?? 1)} billion cells/mL (Brewery settings)`,
        },
        {
          key: 'ferm',
          header: 'Ferm temp',
          width: '130px',
          align: 'right',
          cell: (l) => {
            const t = l.stats.ferm_temp_f
            if (c.picking?.(l)) return <Shown text={PENDING} align="right" muted testId={tid(c, l, 'ferm')} />
            if (t && (t.low != null || t.high != null)) {
              const text = t.low && t.high ? `${fmtPlain(t.low)}–${fmtPlain(t.high)} °F` : `${fmtPlain(t.low ?? t.high)} °F`
              return <Shown text={text} align="right" testId={tid(c, l, 'ferm')} />
            }
            return <Shown text={c.fermTempF ? `${fmtPlain(c.fermTempF)} °F · recipe` : ''} align="right" muted testId={tid(c, l, 'ferm')} />
          },
        },
      ]
  }
}

/** A folded section's one line (§2.14): how many lines and their names. */
export function sectionSummary(lines: Line[], name: (l: Line) => string = lineName): string {
  if (lines.length === 0) return 'none'
  const names = lines.map(name).join(', ')
  return `${lines.length} ${lines.length === 1 ? 'line' : 'lines'}: ${names}`
}

/** The slurry cell count as the settings show it, one decimal at least: "1.0", "1.25". */
const cellsText = (n: number) => (Number.isInteger(n) ? n.toFixed(1) : String(n))
