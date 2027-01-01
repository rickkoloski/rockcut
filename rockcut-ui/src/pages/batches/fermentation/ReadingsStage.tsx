import { useState, type ReactNode } from 'react'
import { Box, Button, Chip, IconButton, Menu, MenuItem, Paper, Table, TableBody, TableCell, TableHead, TableRow, Typography } from '@mui/material'
import MoreVertIcon from '@mui/icons-material/MoreVert'
import type { Layout } from '../../../hooks/useLayout'
import { abvText, type GravityUnit } from '../../../lib/gravity'
import type { FermReading, FermScreen } from '../../../lib/fermentation'
import { firstName } from '../../../lib/tasks'
import FermChart from './FermChart'
import FermLog from './FermLog'
import { abvNowText, chartData, fgBoxText, gravityShown, knockoutDay, knockoutWhen, md, platoShown, readingGravity, stepMark, tableRows, type Knockout } from './fermReadings'

// D69 Stop 3 (spec §6.2–6.3; decisions 11–15, 19, L20): the Readings
// stage's body: the chart, with the FG box and the ABV box in one column
// beside it (stacked on the phone and the tablet), + Add reading, then the readings and the turns'
// knockouts newest first, as a table (cards on the phone). Knockout rows
// come from the turns: not editable, "—" for ABV and attenuation. A
// reading's ⋮ changes or removes it (both logged).

export interface ReadingsHandlers {
  onAdd: (() => void) | null
  onChange: ((r: FermReading) => void) | null
  onRemove: ((r: FermReading) => void) | null
  onSetFg: (() => void) | null
}

const CHART_W: Record<Layout, number> = { phone: 330, tablet: 740, desktop: 640 }

export default function ReadingsStage({ screen, unit, layout, handlers, abvBox }: { screen: FermScreen; unit: GravityUnit; layout: Layout; handlers: ReadingsHandlers; /** D73: the ABV box, under the FG box. */ abvBox?: ReactNode }) {
  const phone = layout === 'phone'
  const readings = screen.readings ?? []
  const knockouts: Knockout[] = (screen.knockouts ?? []).map((k) => ({ turn: k.turn, brew_date: k.brew_date, date: k.date, time: k.time, og: k.og, og_measured: k.og_measured, volume: k.volume }))
  const [menu, setMenu] = useState<{ el: HTMLElement; r: FermReading } | null>(null)
  const [history, setHistory] = useState(false)
  const data = chartData({ readings, knockouts, steps: screen.steps ?? [], brewedOn: screen.batch.brewed_on, today: screen.today, expectedFg: screen.expected_fg, eog: screen.eog, unit })
  const rows = tableRows(readings, knockouts)
  const fg = screen.fg
  const latest = readings.filter((r) => r.gravity_plato != null).at(-1)
  const dayText = (d: number | null) => (d == null ? '—' : d === 0 ? 'Brew' : String(d))

  const fgBox = (
    <Paper variant="outlined" sx={{ p: 1.5, display: 'flex', flexDirection: 'column', gap: 0.75, minWidth: phone ? undefined : 240 }} data-testid="ferm-fg-box" data-set={fg ? 'yes' : 'no'}>
      <Typography variant="overline" sx={{ lineHeight: 1.4, color: 'text.secondary' }}>
        FG
      </Typography>
      <Typography sx={{ fontWeight: 700, fontSize: 18 }} data-testid="ferm-fg-text">
        {fgBoxText(fg, screen.expected_fg, unit, screen.abv?.actual.source === 'recorded')}
      </Typography>
      {abvNowText(fg, !!handlers.onSetFg) && (
        <Typography variant="body2" sx={{ color: 'warning.dark', fontWeight: 600 }} data-testid="ferm-fg-abv-now">
          {abvNowText(fg, !!handlers.onSetFg)}
        </Typography>
      )}
      {fg?.note && (
        <Typography variant="body2" color="text.secondary" data-testid="ferm-fg-note">
          &ldquo;{fg.note}&rdquo;
        </Typography>
      )}
      {!fg && latest && (
        <Typography variant="body2" color="text.secondary" data-testid="ferm-fg-latest">
          Latest {gravityShown(readingGravity(latest), unit)} on {md(latest.date)}
          {latest.day != null ? ` (day ${latest.day})` : ''}
          {latest.abv != null ? ` · ${latest.abv.toFixed(1)} % ABV on the latest reading` : ''}
        </Typography>
      )}
      <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
        {handlers.onSetFg && (
          <Button variant="outlined" onClick={handlers.onSetFg} data-testid="ferm-set-fg">
            {fg ? 'Change…' : 'Set FG…'}
          </Button>
        )}
        {fg && fg.history.length > 0 && (
          <Button onClick={() => setHistory((h) => !h)} aria-expanded={history} data-testid="ferm-fg-history-toggle">
            History
          </Button>
        )}
      </Box>
      {history && fg && <FermLog entries={fg.history} unit={unit} />}
    </Paper>
  )

  const menuButton = (r: FermReading) =>
    handlers.onChange || handlers.onRemove ? (
      <IconButton size="small" aria-label={`Reading ${md(r.date)} ${r.time} menu`} onClick={(e) => setMenu({ el: e.currentTarget, r })} data-testid={`ferm-reading-${r.id}-menu`}>
        <MoreVertIcon fontSize="small" />
      </IconButton>
    ) : null

  // The tablet's table fits its width (lead decisions 3_2 #1): By shortened to
  // the first name and the device's first word (the full one on hover), the
  // knockout note on one line without its chip, tighter cells.
  const tablet = layout === 'tablet'
  const byText = (r: FermReading) =>
    tablet ? [firstName((r.by?.name ?? '').replace(/^\[[^\]]*\]\s*/, '')) || null, r.device?.split(/\s+/)[0]].filter(Boolean).join(' · ') : [r.by?.name, r.device ? `on ${r.device}` : null].filter(Boolean).join(' ')
  const note = (r: FermReading) => [stepMark(r), r.note].filter(Boolean).join(' · ')
  const temp = (t: string | null) => (t == null ? '—' : `${Number(t)}°F`)

  const list = phone ? (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.75 }} data-testid="ferm-readings-cards">
      {rows.map((row) =>
        row.kind === 'reading' ? (
          <Paper key={`r${row.reading.id}`} variant="outlined" sx={{ p: 1, display: 'grid', gridTemplateColumns: 'minmax(0,1fr) auto', columnGap: 1 }} data-testid={`ferm-reading-${row.reading.id}`}>
            <Typography variant="body2" sx={{ fontWeight: 700 }}>
              Day {dayText(row.reading.day)} · {gravityShown(readingGravity(row.reading), unit)}
              {row.reading.abv != null ? ` · ${abvText(row.reading.abv)} · ${row.reading.attenuation} % att.` : ''}
            </Typography>
            <Box sx={{ gridRow: 'span 2' }}>{menuButton(row.reading)}</Box>
            <Typography variant="caption" color="text.secondary">
              {[`${md(row.reading.date)} ${row.reading.time}`, row.reading.temp_f != null ? temp(row.reading.temp_f) : null, row.reading.ph ? `pH ${row.reading.ph}` : null, row.reading.by?.name ?? row.reading.device].filter(Boolean).join(' · ')}
            </Typography>
            {note(row.reading) && (
              <Typography variant="caption" sx={{ gridColumn: '1 / 3' }}>
                {note(row.reading)}
              </Typography>
            )}
          </Paper>
        ) : (
          <Paper key={`k${row.knockout.turn}`} variant="outlined" sx={{ p: 1 }} data-testid={`ferm-knockout-${row.knockout.turn}`}>
            <Typography variant="body2" sx={{ fontWeight: 700 }}>
              Day {dayText(knockoutDay(row.knockout, screen.batch.brewed_on) ?? 0)} · {platoShown(row.knockout.og, unit)}
            </Typography>
            <Typography variant="caption" color="text.secondary">
              Turn {row.knockout.turn} knockout{row.knockout.og_measured ? '' : ' (expected)'} · {knockoutWhen(row.knockout)} · from the turns
            </Typography>
          </Paper>
        ),
      )}
    </Box>
  ) : (
    <Box sx={{ overflowX: 'auto' }}>
      <Table size="small" data-testid="ferm-readings-table" sx={{ '& td, & th': { whiteSpace: 'nowrap', ...(tablet ? { px: 0.75 } : {}) }, '& td.wrap': { whiteSpace: 'normal' } }}>
        <TableHead>
          <TableRow>
            <TableCell>Day</TableCell>
            <TableCell>When</TableCell>
            <TableCell align="right">Gravity</TableCell>
            <TableCell align="right">ABV</TableCell>
            <TableCell align="right">{tablet ? 'Att.' : 'Atten.'}</TableCell>
            <TableCell align="right">Temp</TableCell>
            <TableCell align="right">pH</TableCell>
            <TableCell>By</TableCell>
            <TableCell>Note</TableCell>
            <TableCell padding="checkbox" />
          </TableRow>
        </TableHead>
        <TableBody>
          {rows.map((row) =>
            row.kind === 'reading' ? (
              <TableRow key={`r${row.reading.id}`} data-testid={`ferm-reading-${row.reading.id}`}>
                <TableCell sx={{ fontWeight: 700 }}>{dayText(row.reading.day)}</TableCell>
                <TableCell sx={{ whiteSpace: 'nowrap' }}>
                  {md(row.reading.date)} {row.reading.time}
                </TableCell>
                <TableCell align="right" sx={{ fontWeight: 700 }} data-testid={`ferm-reading-${row.reading.id}-gravity`}>
                  {gravityShown(readingGravity(row.reading), unit)}
                </TableCell>
                <TableCell align="right" sx={{ fontWeight: 700 }}>
                  {abvText(row.reading.abv)}
                </TableCell>
                <TableCell align="right">{row.reading.attenuation != null ? `${row.reading.attenuation} %` : '—'}</TableCell>
                <TableCell align="right">{temp(row.reading.temp_f)}</TableCell>
                <TableCell align="right">{row.reading.ph ?? '—'}</TableCell>
                <TableCell className="wrap" sx={{ minWidth: tablet ? 0 : 120 }} title={tablet ? [row.reading.by?.name, row.reading.device ? `on ${row.reading.device}` : null].filter(Boolean).join(' ') : undefined}>
                  {byText(row.reading)}
                </TableCell>
                <TableCell className="wrap" sx={{ minWidth: tablet ? 120 : 160, maxWidth: 280, overflowWrap: 'anywhere' }}>
                  {note(row.reading)}
                </TableCell>
                <TableCell padding="checkbox">{menuButton(row.reading)}</TableCell>
              </TableRow>
            ) : (
              <TableRow key={`k${row.knockout.turn}`} data-testid={`ferm-knockout-${row.knockout.turn}`}>
                <TableCell sx={{ fontWeight: 700 }}>{dayText(knockoutDay(row.knockout, screen.batch.brewed_on) ?? 0)}</TableCell>
                <TableCell>{knockoutWhen(row.knockout)}</TableCell>
                <TableCell align="right" sx={{ fontWeight: 700 }}>
                  {platoShown(row.knockout.og, unit)}
                </TableCell>
                <TableCell align="right">—</TableCell>
                <TableCell align="right">—</TableCell>
                <TableCell align="right">—</TableCell>
                <TableCell align="right">—</TableCell>
                <TableCell />
                <TableCell className={tablet ? undefined : 'wrap'} data-testid={`ferm-knockout-${row.knockout.turn}-note`}>
                  Turn {row.knockout.turn} knockout{row.knockout.og_measured ? '' : ' (expected)'}
                  {!tablet && <Chip size="small" label="from the turns" sx={{ height: 20, ml: 0.5 }} />}
                </TableCell>
                <TableCell padding="checkbox" />
              </TableRow>
            ),
          )}
        </TableBody>
      </Table>
    </Box>
  )

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }} data-testid="ferm-readings">
      <Box sx={{ display: 'flex', gap: 1.5, flexDirection: layout === 'desktop' ? 'row' : 'column', alignItems: layout === 'desktop' ? 'flex-start' : 'stretch' }}>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <FermChart data={data} unit={unit} width={CHART_W[layout]} />
        </Box>
        {/* Matt, 2026-12-31: one column beside the chart, so the chart keeps its width. */}
        {layout === 'desktop' ? (
          <Box sx={{ flex: '0 0 350px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 1.5 }}>
            {fgBox}
            {abvBox}
          </Box>
        ) : (
          <>
            {fgBox}
            {abvBox}
          </>
        )}
      </Box>
      {handlers.onAdd && (
        <Box>
          <Button variant="outlined" sx={{ borderStyle: 'dashed' }} onClick={handlers.onAdd} data-testid="ferm-readings-add">
            + Add reading
          </Button>
        </Box>
      )}
      {rows.length > 0 ? list : null}
      <Menu anchorEl={menu?.el} open={!!menu} onClose={() => setMenu(null)}>
        {handlers.onChange && (
          <MenuItem
            onClick={() => {
              const r = menu!.r
              setMenu(null)
              handlers.onChange!(r)
            }}
            data-testid="ferm-reading-change"
          >
            Change…
          </MenuItem>
        )}
        {handlers.onRemove && (
          <MenuItem
            onClick={() => {
              const r = menu!.r
              setMenu(null)
              handlers.onRemove!(r)
            }}
            data-testid="ferm-reading-remove"
          >
            Remove…
          </MenuItem>
        )}
      </Menu>
    </Box>
  )
}
