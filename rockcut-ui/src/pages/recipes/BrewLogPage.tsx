import { cloneElement, useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactElement, type ReactNode } from 'react'
import { Link as RouterLink, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Alert, Box, Button, CircularProgress, MenuItem, TextField, Typography } from '@mui/material'
import PrintIcon from '@mui/icons-material/PrintOutlined'
import parseApiError from '../../lib/parseApiError'
import PageHeader from '../../components/PageHeader'
import ItemNotFound from '../../components/ItemNotFound'
import { httpStatus, retryUnless404 } from '../../lib/notFound'
import { basedOnText, getBrewLog, refBasedOn, type BrewLog } from '../../lib/recipes'
import { fillValues, hopTotal, ibuText, lotText, notesText, ogText, saltText, srmText, stepValues, usedText, yieldText } from '../../lib/brewLogFill'
import { HOP_FONT_MIN, ROW_MIN, domSheet, fitAt, fitSheet, paginate, type FitResult, type Piece } from '../../lib/brewLogFit'

// D68 §7, §2.34–2.37 (Stop 4): the Brew Log, one US Letter page per turn,
// layout B: left 57 % the recipe (header, salts with Water ppm beside them,
// grist, kettle / fermenter additions, hops, notes), right 43 % the kettle
// fill readings and the brew steps (time rows bold at the left, reading
// rows indented, the target at the right, split boxes for gravity / pH; no
// column headers). Everything printed is the `brew_log` answer as it comes:
// no math here. Blank boxes stay blank (D66 fills them later).
//
// The sheet is the Letter page's printable box (7.5 × 10 in at 0.5 in
// margins: 720 × 958 px, a pixel short of 960 so rounding never spills onto
// a second page). The fit (`lib/brewLogFit`) runs on load and before print.
// Printing hides everything but the sheet.
//
// Stop 7 gap 14 (Matt: option a), Stop 7b gap 23: when it still doesn't fit
// at the smallest rows, it continues onto a second page (more only if it
// must). Every page is a sheet of its own with both columns: each column's
// rows go on in order, a table continued on a new page repeats its title
// and header row, and the header, the salts and the Notes box are never
// split. Rows stay at the smallest size. What's on screen is what prints,
// page for page; the notice says how many pages print.

const SHEET_W = 720
const SHEET_H = 958
const TURNS = [1, 2, 3]
/** Gap 23: the Notes box's least height when it's placed on a page. */
const NOTES_MIN = 96

const css = `
@page { size: letter portrait; margin: 0.5in; }
.brewlog-sheet { --rh: 24px; width: ${SHEET_W}px; height: ${SHEET_H}px; overflow: hidden; box-sizing: border-box;
  background: #fff; color: #111; font: 12px/1.1 Roboto, Helvetica, Arial, sans-serif;
  display: grid; grid-template-columns: minmax(0, 57fr) minmax(0, 43fr); column-gap: 14px; }
.brewlog-sheet .col { display: flex; flex-direction: column; gap: 8px; min-width: 0; min-height: 0; }
.brewlog-sheet h3 { font-size: 11px; font-weight: 700; margin: 0 0 2px; color: #111; }
.brewlog-sheet table { table-layout: fixed; width: 100%; border-collapse: collapse; }
.brewlog-sheet td, .brewlog-sheet th { border: 1px solid #999; padding: 0 4px; height: var(--rh); line-height: 1.1;
  white-space: nowrap; overflow: hidden; color: #111; font-size: 12px; text-align: left; font-weight: 400; box-sizing: border-box; }
.brewlog-sheet th { font-size: 11px; font-weight: 600; background: #f2f2f2; }
.brewlog-sheet .num { text-align: right; font-variant-numeric: tabular-nums; }
.brewlog-sheet .kv td:first-child { width: 40%; }
.brewlog-sheet .sub { font-size: 10px; color: #444; font-style: italic; margin-left: 6px; }
.brewlog-sheet .saltrow { display: grid; grid-template-columns: minmax(0, 74fr) minmax(0, 26fr); column-gap: 8px; }
.brewlog-sheet .bbl td:first-child { text-align: center; font-weight: 600; }
.brewlog-sheet .steps td:nth-child(1) { width: 46%; }
.brewlog-sheet .steps td:nth-child(2) { width: 32%; }
.brewlog-sheet .steps td:nth-child(3) { width: 22%; text-align: right; color: #333; }
.brewlog-sheet .steps tr.time td:first-child { font-weight: 700; }
.brewlog-sheet .steps tr.reading td:first-child { padding-left: 16px; }
/* D72 Stop 7b gap 5: the gravity (or temp) half is the wide one: "16.25 °P" and "1.0577 SG" fit; the pH half "5.25". */
.brewlog-sheet .steps td.split { padding: 0; background: linear-gradient(to right, transparent calc(66% - .5px), #999 calc(66% - .5px), #999 calc(66% + .5px), transparent calc(66% + .5px)); }
.brewlog-sheet .halves { display: grid; grid-template-columns: minmax(0, 66fr) minmax(0, 34fr); }
.brewlog-sheet .halves > span { text-align: center; overflow: hidden; padding: 0 2px; }
.brewlog-sheet .notes { flex: 1; display: flex; flex-direction: column; min-height: 0; }
.brewlog-sheet .notes > div { flex: 1; border: 1px solid #999; padding: 2px 4px; font-size: 11px; white-space: pre-wrap; overflow: hidden; }
.brewlog-sheet + .brewlog-sheet { margin-top: 0.5in; }
.brewlog-sheet.measure { height: auto; overflow: visible; }
.brewlog-sheet.measure .notes { flex: none; }
.brewlog-sheet.measure .notes > div { flex: none; height: ${NOTES_MIN}px; }
.brewlog-sheet tr.h2 th { height: calc(var(--rh) / 2); line-height: 1; }
.brewlog-sheet th.ibu-group, .brewlog-sheet th.ibu-sub { font-size: 9px; text-align: center; padding: 0; }
.brewlog-sheet td.ibu { padding: 0 3px; }
.brewlog-sheet .ck { float: left; margin-right: 4px; }
.brewlog-sheet .hopline { display: inline-flex; }
.brewlog-sheet .hopname, .brewlog-sheet .hopform { white-space: pre; }
.brewlog-sheet .hopform { flex-shrink: 0; }
.brewlog-sheet td.fit-clip .hopline { display: flex; }
.brewlog-sheet td.fit-clip .hopname { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
@media print {
  html, body { background: #fff !important; }
  body > *:not(#root) { display: none !important; }
  #root *:not(:has(.brewlog-sheet)):not(.brewlog-sheet):not(.brewlog-sheet *) { display: none !important; }
  #root *:has(.brewlog-sheet) { display: block !important; margin: 0 !important; padding: 0 !important; border: 0 !important;
    box-shadow: none !important; position: static !important; width: auto !important; min-width: 0 !important; max-width: none !important;
    height: auto !important; min-height: 0 !important; overflow: visible !important; transform: none !important; background: none !important; }
  .brewlog-sheet { break-inside: avoid; }
  .brewlog-sheet + .brewlog-sheet { margin-top: 0 !important; break-before: page; }
}
`

export default function BrewLogPage() {
  const { id, vid, n } = useParams<{ id: string; vid?: string; n?: string }>()
  const [params, setParams] = useSearchParams()
  const navigate = useNavigate()
  // D66 Stop 5: a batch's turn (`/batches/:id/turns/:n/brew-log`) or a recipe version.
  const batchId = vid == null ? Number(id) : null
  const turnParam = batchId != null ? Number(n) : Number(params.get('turn'))
  const turn = batchId != null ? (Number.isInteger(turnParam) && turnParam >= 1 ? turnParam : 1) : TURNS.includes(turnParam) ? turnParam : 1
  const versionId = Number(vid)

  // 6712.1: one request for everything on the page.
  const q = useQuery({
    queryKey: batchId != null ? ['brew_log', 'batch', batchId, turn] : ['brew_log', versionId, turn],
    queryFn: () => getBrewLog(batchId != null ? { batchId, turn } : { versionId, turn }),
    retry: retryUnless404,
    staleTime: 0,
    gcTime: 0,
  })

  if (httpStatus(q.error) === 404)
    return batchId != null ? (
      <ItemNotFound what="Batch" backTo="/batches" backLabel="Back to Batches" testId="batch-not-found" />
    ) : (
      <ItemNotFound what="Recipe" backTo="/recipes" backLabel="Back to Recipes" testId="recipe-not-found" />
    )
  const read = q.data
  const recipe = read?.recipe
  const versions = recipe ? [...recipe.drafts.map((d) => ({ id: d.id, label: `${d.name}${d.based_on ? ` · ${refBasedOn(d)}` : ''}` })), ...recipe.published.map((p) => ({ id: p.id, label: `Version ${p.label}` }))] : []
  const batch = read?.batch
  const turns = batchId != null ? (batch?.turns.map((t) => t.number) ?? [turn]) : TURNS
  const back = batchId != null ? `/batches/${batchId}` : `/recipes/${id}/versions/${vid}`
  const crumbs =
    batchId != null
      ? [{ label: 'Home', to: '/' }, { label: 'Batches', to: '/batches' }, { label: batch?.label ?? 'Batch', to: back }, { label: `Turn ${turn}`, to: `/batches/${batchId}/turns/${turn}` }, { label: 'Brew Log' }]
      : [{ label: 'Home', to: '/' }, { label: 'Recipes', to: '/recipes' }, { label: recipe?.name ?? 'Recipe', to: back }, { label: 'Brew Log' }]

  return (
    <>
      <style>{css}</style>
      <Box sx={{ displayPrint: 'none' }}>
        <PageHeader breadcrumbs={crumbs} title={batchId != null ? `Brew Log · ${batch?.label ?? ''} turn ${turn}` : 'Brew Log'} />
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1.5, alignItems: 'center', mb: 2 }} data-testid="brew-log-controls">
          {batchId == null && (
            <TextField
              select
              size="small"
              label="Version"
              value={versions.some((v) => v.id === versionId) ? versionId : ''}
              onChange={(e) => navigate(`/recipes/${id}/versions/${e.target.value}/brew-log?turn=${turn}`)}
              sx={{ minWidth: 220 }}
              slotProps={{ htmlInput: { 'data-testid': 'brew-log-version' } }}
            >
              {versions.map((v) => (
                <MenuItem key={v.id} value={v.id}>
                  {v.label}
                </MenuItem>
              ))}
            </TextField>
          )}
          {batchId != null && read?.version && (
            <Typography variant="body2" data-testid="brew-log-batch-recipe">
              {read.version.own_recipe ? `Own recipe · from ${read.version.label}` : read.version.label}
            </Typography>
          )}
          <TextField
            select
            size="small"
            label="Turn"
            value={turns.includes(turn) ? turn : ''}
            onChange={(e) =>
              batchId != null
                ? navigate(`/batches/${batchId}/turns/${e.target.value}/brew-log`, { replace: true })
                : setParams({ turn: String(e.target.value) }, { replace: true })
            }
            sx={{ minWidth: 100 }}
            slotProps={{ htmlInput: { 'data-testid': 'brew-log-turn' } }}
          >
            {turns.map((t) => (
              <MenuItem key={t} value={t}>
                Turn {t}
              </MenuItem>
            ))}
          </TextField>
          <Button variant="contained" startIcon={<PrintIcon />} onClick={() => window.print()} disabled={!read?.data} data-testid="brew-log-print">
            Print
          </Button>
          <Button component={RouterLink} to={back} data-testid="brew-log-back">
            {batchId != null ? 'Back to the batch' : 'Back to the recipe'}
          </Button>
        </Box>
        {read && batchId != null && read.data && (
          <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }} data-testid="brew-log-recorded-note">
            {read.turn.recorded ? 'Filled in from what was recorded on this turn. Blank boxes weren’t recorded.' : 'This turn hasn’t started, so the sheet is blank.'}
          </Typography>
        )}
      </Box>
      {q.error && <Alert severity="error">{parseApiError(q.error)}</Alert>}
      {!read && !q.error && <CircularProgress />}
      {read?.data && <Sheet log={read.data} />}
    </>
  )
}

/** D72 Stop 6e §5: an amount that went in (checked) gets a ✓ at the left edge of its box. */
function Used({ used, children }: { used: boolean; children: ReactNode }) {
  return (
    <>
      {used && (
        <span className="ck" data-testid="brew-log-check">
          ✓
        </span>
      )}
      {children}
    </>
  )
}

/** Stop 7b gap 6: a hop's name and its form ("Citra T90"); only the name may be shortened. */
function HopName({ hop, form }: { hop: string; form?: string | null }) {
  const name = form && hop.endsWith(` ${form}`) ? hop.slice(0, -form.length - 1) : null
  if (name == null) return <>{hop}</>
  return (
    <span className="hopline">
      <span className="hopname" data-testid="brew-log-hop-name">
        {name}
      </span>
      <span className="hopform" data-testid="brew-log-hop-form">{` ${form}`}</span>
    </span>
  )
}

/** A cell whose text shrinks to fit (never wraps). */
function C({ children, className, testId, th }: { children?: ReactNode; className?: string; testId?: string; th?: boolean }) {
  const Tag = th ? 'th' : 'td'
  return (
    <Tag data-fit-cell="" className={className} data-testid={testId}>
      {children}
    </Tag>
  )
}

function Table({ head, headRows, children, className, testId, widths }: { head?: string[]; headRows?: ReactNode; children: ReactNode; className?: string; testId?: string; widths?: string[] }) {
  return (
    <table className={className} data-testid={testId}>
      {widths && (
        <colgroup>
          {widths.map((w, i) => (
            <col key={i} style={{ width: w }} />
          ))}
        </colgroup>
      )}
      <tbody>
        {head && (
          <tr>
            {head.map((h, i) => (
              <C key={i} th className={i > 0 && /Lb|Mash|Lauter|Kettle|Amount|%/.test(h) ? 'num' : undefined}>
                {h}
              </C>
            ))}
          </tr>
        )}
        {headRows}
        {children}
      </tbody>
    </table>
  )
}

/** A column's block: a table whose rows can go on separate pages, or something kept whole. */
type Block =
  | { key: string; whole: ReactNode; className?: string }
  | { key: string; title?: string; head?: string[]; headRows?: ReactNode; widths?: string[]; className?: string; testId: string; rows: ReactElement[] }

/** Gap 23: each piece's page; `null` while everything is on one. */
type Placement = { log: BrewLog; epoch: number; pages: number; page: Record<string, number> } | null

/** Gap 23: the pieces of each column, measured on one long sheet at `rowHeight`. */
function measure(el: HTMLElement, rowHeight: number): Piece[][] {
  el.classList.add('measure')
  el.style.setProperty('--rh', `${rowHeight}px`)
  const top0 = el.getBoundingClientRect().top
  const y = (e: Element) => e.getBoundingClientRect()
  const columns = Array.from(el.querySelectorAll<HTMLElement>(':scope > .col')).map((col) =>
    Array.from(col.querySelectorAll<HTMLElement>('[data-piece]')).map((piece) => {
      const r = y(piece)
      const block = piece.closest<HTMLElement>('[data-block]')
      const blockTop = block ? y(block).top - top0 : r.top - top0
      const firstRow = block?.querySelector('[data-first]')
      return {
        key: piece.dataset.piece!,
        top: r.top - top0,
        bottom: r.bottom - top0,
        first: piece.dataset.first != null,
        blockTop,
        headHeight: firstRow ? y(firstRow).top - top0 - blockTop : 0,
      }
    }),
  )
  el.classList.remove('measure')
  return columns
}

/** A column's blocks that have something on page `p`. */
function Column({ blocks, on }: { blocks: Block[]; on: (key: string) => boolean }) {
  return (
    <div className="col">
      {blocks.map((b) => {
        if ('whole' in b)
          return (
            on(b.key) && (
              <div key={b.key} className={b.className} data-piece={b.key} data-first="">
                {b.whole}
              </div>
            )
          )
        const rows = b.rows.map((row, i) => ({ row, i, key: `${b.key}:${i}` })).filter((r) => on(r.key))
        if (rows.length === 0) return null
        const continued = !on(`${b.key}:0`)
        return (
          <div key={b.key} data-block="">
            {b.title && <h3>{continued ? `${b.title} (continued)` : b.title}</h3>}
            <Table head={b.head} headRows={b.headRows} widths={b.widths} className={b.className} testId={b.testId}>
              {rows.map(({ row, i, key }) => cloneElement(row, { 'data-piece': key, 'data-first': i === 0 ? '' : undefined } as object))}
            </Table>
          </div>
        )
      })}
    </div>
  )
}

function Sheet({ log }: { log: BrewLog }) {
  const ref = useRef<HTMLDivElement>(null)
  const [fit, setFit] = useState<FitResult | null>(null)
  const [placed, setPlaced] = useState<Placement>(null)
  // Bumped when the fonts arrive: everything is fitted and placed again.
  const [epoch, setEpoch] = useState(0)
  // The pieces as measured, and what a page may hold when placing them: a
  // row less after a placement that spilled (never expected).
  const measured = useRef<Piece[][]>([])
  const budget = useRef(SHEET_H)
  const placement = placed?.log === log && placed.epoch === epoch ? placed : null
  const h = log.header

  const run = useCallback(() => {
    const el = ref.current
    if (!el) return
    const sheets = Array.from(el.querySelectorAll<HTMLElement>('.brewlog-sheet'))
    if (!placement) {
      const result = fitSheet(domSheet(sheets[0]))
      if (result.fits) return setFit({ ...result, pages: 1 })
      // Gap 23: too long at the smallest rows: place each column's pieces on pages.
      measured.current = measure(sheets[0], ROW_MIN)
      budget.current = SHEET_H
      return setPlaced({ log, epoch, ...paginate(measured.current, budget.current) })
    }
    const results = sheets.map((sheet) => fitAt(domSheet(sheet), ROW_MIN))
    if (results.some((r) => !r.fits) && budget.current > SHEET_H / 2) {
      budget.current -= ROW_MIN
      return setPlaced({ log, epoch, ...paginate(measured.current, budget.current) })
    }
    setFit({ rowHeight: ROW_MIN, fits: false, shrunk: results.reduce((n, r) => n + r.shrunk, 0), pages: sheets.length })
  }, [log, epoch, placement])

  useLayoutEffect(run, [run])
  useEffect(() => {
    // Fonts can arrive after the first layout; fit and place again then.
    let live = true
    document.fonts?.ready
      .then(() => live && setEpoch((e) => e + 1))
      .catch(() => {})
    return () => {
      live = false
    }
  }, [])
  useEffect(() => {
    window.addEventListener('beforeprint', run)
    return () => window.removeEventListener('beforeprint', run)
  }, [run])

  const based = basedOnText(h.based_on, !!h.based_on_draft, h.based_on_published, { basedOn: h.based_on_recipe, published: h.based_on_published_recipe })
  const title = h.recipe_less ? `No recipe · Turn ${h.turn}` : h.draft ? `${h.version}${based ? ` · ${based}` : ''} · Turn ${h.turn}` : `Version ${h.version} · Turn ${h.turn}`

  const left: Block[] = [
    {
      key: 'header',
      whole: (
        <Table className="kv" testId="brew-log-header">
          <tr>
            <C>
              <b data-testid="brew-log-recipe">{h.recipe}</b>
            </C>
            <C testId="brew-log-title">{title}</C>
          </tr>
          {/* D66 Stop 5: a batch turn's own Batch #, Date and Brewer; blank on a recipe's sheet. */}
          {(
            [
              ['Batch #', h.batch_number, 'brew-log-batch-number'],
              ['Date', h.date, 'brew-log-date'],
              ['Brewer', h.brewer, 'brew-log-brewer'],
            ] as const
          ).map(([label, value, testId]) => (
            <tr key={label}>
              <C>{label}</C>
              <C testId={testId}>{value ?? ''}</C>
            </tr>
          ))}
          <tr>
            <C>Batch yield &amp; Efficiency</C>
            <C testId="brew-log-yield">{yieldText(h)}</C>
          </tr>
          {/* D72 Stop 6e §1–2 (Matt): the turn as planned, on the brand's Effective OG target. */}
          <tr>
            <C>Calc OG &amp; Effective OG (°P)</C>
            <C testId="brew-log-og">{ogText(h)}</C>
          </tr>
          <tr>
            <C>
              IBU<span className="sub">{h.ibu_equation}</span>
            </C>
            <C testId="brew-log-ibu">{ibuText(h)}</C>
          </tr>
          <tr>
            <C>Calc Color (SRM)</C>
            <C testId="brew-log-srm">{srmText(h)}</C>
          </tr>
        </Table>
      ),
    },
    {
      key: 'salts',
      className: 'saltrow',
      whole: (
        <>
          <div>
            <h3>Salts (oz)</h3>
            <Table head={['Salt', 'Mash', 'Lauter', 'Kettle']} widths={['37%', '21%', '21%', '21%']} testId="brew-log-salts">
              {log.salts.map((s, i) => (
                <tr key={i} data-testid={`brew-log-salt-${i}`}>
                  <C>{s.name}</C>
                  {(['mash', 'lauter', 'kettle'] as const).map((part) => (
                    <C key={part} className="num" testId={`brew-log-salt-${i}-${part}`}>
                      {/* D72 Stop 6e gap 33: what was checked, with its ✓. */}
                      <Used used={s.recorded?.[part] != null}>{saltText(s[part], s.recorded?.[part])}</Used>
                    </C>
                  ))}
                </tr>
              ))}
            </Table>
          </div>
          <div>
            <h3>Water (ppm)</h3>
            <Table widths={['50%', '50%']} testId="brew-log-water">
              {log.water.map((w) => (
                <tr key={w.ion}>
                  <C>{w.ion}</C>
                  <C className="num">{w.ppm}</C>
                </tr>
              ))}
            </Table>
          </div>
        </>
      ),
    },
    {
      key: 'grist',
      title: 'Grist',
      head: ['Malt', 'Lot', 'Lb', '% extract'],
      widths: ['40%', '28%', '16%', '16%'],
      testId: 'brew-log-grist',
      rows: [
        ...log.grist.map((g, i) => (
          <tr key={i} data-testid={`brew-log-grist-${i}`}>
            <C>{g.malt}</C>
            <C testId={`brew-log-grist-${i}-lot`}>{lotText(g.lot, g.recorded)}</C>
            <C className="num" testId={`brew-log-grist-${i}-lb`}>
              <Used used={!!g.recorded}>{usedText(g.lb, g.recorded)}</Used>
            </C>
            <C className="num">{g.extract}</C>
          </tr>
        )),
        <tr key="total">
          <C>
            <b>Total grist</b>
          </C>
          <C />
          <C className="num" testId="brew-log-total-grist">
            <b>{log.total_grist}</b>
          </C>
          <C />
        </tr>,
      ],
    },
    {
      key: 'additions',
      title: 'Kettle / fermenter additions',
      head: ['Item', 'Unit', 'Amount', 'When'],
      widths: ['36%', '14%', '28%', '22%'],
      testId: 'brew-log-additions',
      rows: log.additions.map((a, i) => (
        <tr key={i} data-testid={`brew-log-addition-${i}`}>
          <C>{a.item}</C>
          <C>{a.unit}</C>
          <C className="num" testId={`brew-log-addition-${i}-amount`}>
            <Used used={!!a.recorded}>{usedText(a.amount, a.recorded, 'amount')}</Used>
          </C>
          <C testId={`brew-log-addition-${i}-when`}>{a.when}</C>
        </tr>
      )),
    },
    // D72 Stop 6e §4 (Matt): IBU in two columns, Calc (as planned) and Act (once checked), under one
    // two-row header the height of one row; a Totals row (lb, the header's calc and actual).
    {
      key: 'hops',
      title: 'Hops',
      headRows: (
        <>
          <tr className="h2">
            <th data-fit-cell="" rowSpan={2}>
              Lot / AA
            </th>
            <th data-fit-cell="" rowSpan={2}>
              Hop
            </th>
            <th data-fit-cell="" rowSpan={2} className="num">
              Lb
            </th>
            <th data-fit-cell="" rowSpan={2}>
              When
            </th>
            <th colSpan={2} className="ibu-group" data-testid="brew-log-hops-ibu-head">
              IBU
            </th>
          </tr>
          <tr className="h2">
            <th className="ibu-sub">Calc</th>
            <th className="ibu-sub">Act</th>
          </tr>
        </>
      ),
      widths: ['26%', '23%', '20%', '15%', '8%', '8%'],
      testId: 'brew-log-hops',
      rows: [
        ...log.hops.map((hop, i) => (
          <tr key={i} data-testid={`brew-log-hop-${i}`}>
            <C testId={`brew-log-hop-${i}-lot`}>{lotText(hop.lot, hop.recorded)}</C>
            {/* Stop 7b gap 6: down to 7 px, then a long name is shortened (…); the form always shows. */}
            <td data-fit-cell="" data-fit-min={HOP_FONT_MIN} data-fit-clip="" data-testid={`brew-log-hop-${i}-hop`}>
              <HopName hop={hop.hop} form={hop.hop_form} />
            </td>
            <C className="num" testId={`brew-log-hop-${i}-lb`}>
              <Used used={!!hop.recorded}>{usedText(hop.lb, hop.recorded)}</Used>
            </C>
            <C>{hop.when}</C>
            <C className="num ibu" testId={`brew-log-hop-${i}-calc`}>
              {hop.calc_ibu ?? ''}
            </C>
            <C className="num ibu" testId={`brew-log-hop-${i}-ibu`}>
              {hop.recorded?.ibu ?? ''}
            </C>
          </tr>
        )),
        <tr key="total">
          <C>
            <b>Totals</b>
          </C>
          <C />
          <C className="num" testId="brew-log-hop-total-lb">
            <b>{log.hop_total_lb ?? ''}</b>
          </C>
          <C />
          <C className="num ibu" testId="brew-log-hop-total-calc">
            <b>{log.hops.length > 0 ? (h.ibu ?? '') : ''}</b>
          </C>
          <C className="num ibu" testId="brew-log-hop-total">
            <b>{hopTotal(log) ?? ''}</b>
          </C>
        </tr>,
      ],
    },
    {
      key: 'notes',
      className: 'notes',
      whole: (
        <>
          <h3>Notes</h3>
          <div data-fit-notes="" data-testid="brew-log-notes">
            {notesText(log)}
          </div>
        </>
      ),
    },
  ]

  const right: Block[] = [
    {
      key: 'fill',
      // D72 Stop 6e §6: gravity first, pH second, as every "gravity / pH" row.
      head: ['bbl', 'G-grav', 'G-pH', 'K-grav', 'K-pH'],
      className: 'bbl',
      widths: ['12%', '22%', '22%', '22%', '22%'],
      testId: 'brew-log-kettle-fill',
      rows: log.kettle_fill.map((b) => (
        <tr key={b} data-testid={`brew-log-fill-${b}`}>
          <C>{b}</C>
          {fillValues(log, b).map((v, i) => (
            <C key={i} className="num">
              {v}
            </C>
          ))}
        </tr>
      )),
    },
    {
      key: 'steps',
      className: 'steps',
      testId: 'brew-log-steps',
      rows: log.steps.map((s, i) => {
        const [a, b] = stepValues(s)
        return (
          <tr key={i} className={s.kind} data-testid={`brew-log-step-${i}`} data-kind={s.kind} data-split={s.split ? 'true' : 'false'}>
            <C testId={`brew-log-step-${i}-label`}>{s.label}</C>
            <C className={s.split ? 'split' : undefined} testId={`brew-log-step-${i}-value`}>
              {/* D66 Stop 5: a batch turn's recorded time or reading; a split box's two halves. */}
              {s.split ? (
                <span className="halves">
                  <span>{a}</span>
                  <span>{b}</span>
                </span>
              ) : (
                a
              )}
            </C>
            <C testId={`brew-log-step-${i}-target`}>{s.target}</C>
          </tr>
        )
      }),
    },
  ]

  const pageOf = (key: string) => placement?.page[key] ?? 0
  const pages = placement?.pages ?? 1

  return (
    <Box sx={{ overflowX: 'auto', maxWidth: '100%', '@media print': { overflow: 'visible' } }}>
      {fit && !fit.fits && (
        <Alert severity="warning" sx={{ mb: 1, displayPrint: 'none' }} data-testid="brew-log-overflow">
          This recipe doesn't fit one page even at the smallest rows, so it prints on {fit.pages ?? 2} pages. Nothing is cut off.
        </Alert>
      )}
      <Box ref={ref} sx={{ border: '1px solid', borderColor: 'divider', width: 'fit-content', p: '0.5in', bgcolor: '#fff', '@media print': { p: 0, border: 0 } }}>
        {Array.from({ length: pages }, (_, p) => (
          <div
            key={p}
            className="brewlog-sheet"
            data-testid={p === 0 ? 'brew-log-sheet' : `brew-log-sheet-${p + 1}`}
            data-row-height={p === 0 ? fit?.rowHeight : undefined}
            data-fits={p === 0 && fit ? String(fit.fits) : undefined}
            data-pages={p === 0 ? fit?.pages : undefined}
          >
            <Column blocks={left} on={(key) => pageOf(key) === p} />
            <Column blocks={right} on={(key) => pageOf(key) === p} />
          </div>
        ))}
      </Box>
      {fit && (
        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.5, displayPrint: 'none' }} data-testid="brew-log-fit">
          {fit.fits ? `Fits one Letter page (rows ${fit.rowHeight} px).` : `Rows at ${fit.rowHeight} px, on ${fit.pages ?? 2} pages.`}
        </Typography>
      )}
    </Box>
  )
}
