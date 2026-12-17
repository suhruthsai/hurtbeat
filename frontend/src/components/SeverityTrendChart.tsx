import { useState } from 'react'
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceArea,
  Tooltip,
  XAxis,
  YAxis,
  type TooltipContentProps,
} from 'recharts'
import type { NameType, ValueType } from 'recharts/types/component/DefaultTooltipContent'

import { useElementWidth } from '../hooks/useElementWidth'
import { useCurrentTheme } from '../hooks/useTheme'
import { toChartData, type ChartDatum } from '../lib/chart'
import { formatLongDay } from '../lib/format'
import { BAND_LABEL, severityBand } from '../lib/severity'
import type { TrendPoint } from '../types'

/**
 * SVG presentation attributes can't use CSS variables, so read the current
 * theme's values once per render. The theme context makes the chart re-render
 * when the user switches theme.
 */
function chartColors() {
  const css = getComputedStyle(document.documentElement)
  const read = (name: string) => css.getPropertyValue(name).trim()
  const bandOpacity = Number(read('--chart-band-opacity')) || 0.07
  return {
    line: read('--accent') || '#0d5c63',
    daily: read('--ink-3') || '#5c6470',
    grid: read('--line') || '#e3e6ea',
    axis: read('--ink-3') || '#5c6470',
    mild: read('--mild') || '#2a7347',
    moderate: read('--moderate') || '#9a6206',
    severe: read('--severe') || '#b42318',
    bandOpacity,
  }
}

const one = (n: number) => n.toFixed(1)
const entries = (n: number) => `${n} ${n === 1 ? 'entry' : 'entries'}`

function TrendTooltip({ active, payload }: TooltipContentProps<ValueType, NameType>) {
  const datum = active ? (payload?.[0]?.payload as ChartDatum | undefined) : undefined
  if (!datum) return null
  return (
    <div className="chart-tooltip">
      <p className="chart-tooltip__date">{formatLongDay(datum.date)}</p>
      {datum.average === null ? (
        <p className="chart-tooltip__muted">No entries logged</p>
      ) : (
        <>
          <p>
            <strong>{one(datum.average)}</strong> avg · {BAND_LABEL[severityBand(datum.average)]}
            <span className="chart-tooltip__muted"> ({entries(datum.entries)})</span>
          </p>
          {datum.min !== null && datum.max !== null && datum.min !== datum.max && (
            <p className="chart-tooltip__muted">
              Ranged {datum.min}–{datum.max}
            </p>
          )}
        </>
      )}
      {datum.rolling !== null && <p className="chart-tooltip__muted">7-day average {one(datum.rolling)}</p>}
    </div>
  )
}

function TrendTable({ data }: { data: ChartDatum[] }) {
  return (
    <div className="table-scroll trend-table" tabIndex={0} aria-label="Severity by day">
      <table className="log-table">
        <caption className="visually-hidden">Severity by day, oldest first</caption>
        <thead>
          <tr>
            <th scope="col">Day</th>
            <th scope="col" className="num">Entries</th>
            <th scope="col" className="num">Average</th>
            <th scope="col" className="num">Range</th>
            <th scope="col" className="num">7-day avg</th>
          </tr>
        </thead>
        <tbody>
          {data.map((d) => (
            <tr key={d.date}>
              <th scope="row">{formatLongDay(d.date)}</th>
              <td className="num">{d.entries}</td>
              <td className="num">{d.average === null ? '—' : one(d.average)}</td>
              <td className="num">{d.min === null || d.max === null ? '—' : d.min === d.max ? d.min : `${d.min}–${d.max}`}</td>
              <td className="num">{d.rolling === null ? '—' : one(d.rolling)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

const CHART_HEIGHT = 260

/**
 * Three layers, each answering a clinical question:
 * - shaded band (lowest–highest each day): how variable was the day?
 * - dots on a thin line (daily average): what was logged? Days without
 *   entries are gaps in the data, not zeros, so only real days get a dot.
 * - bold line (7-day average): which way is it heading, through the noise?
 * A table view gives the same numbers to screen readers and to people who
 * prefer them.
 */
export default function SeverityTrendChart({ points }: { points: TrendPoint[] }) {
  useCurrentTheme() // subscribe: re-read colours when the theme changes
  const COLORS = chartColors()
  const [boxRef, width] = useElementWidth<HTMLDivElement>()
  const [asTable, setAsTable] = useState(false)
  const data = toChartData(points)
  const logged = data.filter((d) => d.average !== null)
  const latestRolling = [...data].reverse().find((d) => d.rolling !== null)?.rolling ?? null
  const summary = logged.length
    ? `Average daily severity over ${data.length} days, ${logged.length} days with entries` +
      (latestRolling !== null ? `; latest 7-day average ${one(latestRolling)}.` : '.')
    : 'No entries in this period.'

  return (
    <figure className="trend-chart" aria-label={summary}>
      <div className="trend-chart__toolbar no-print">
        <button type="button" className="link-button" aria-pressed={asTable} onClick={() => setAsTable((v) => !v)}>
          {asTable ? 'View as chart' : 'View as table'}
        </button>
      </div>
      {asTable ? (
        <TrendTable data={data} />
      ) : (
        <div ref={boxRef} className="trend-chart__box">
          {width > 0 && (
            <ComposedChart width={width} height={CHART_HEIGHT} data={data} margin={{ top: 8, right: 12, bottom: 0, left: -18 }}>
              <ReferenceArea y1={0} y2={3.5} fill={COLORS.mild} fillOpacity={COLORS.bandOpacity} ifOverflow="hidden" />
              <ReferenceArea y1={3.5} y2={6.5} fill={COLORS.moderate} fillOpacity={COLORS.bandOpacity} ifOverflow="hidden" />
              <ReferenceArea y1={6.5} y2={10} fill={COLORS.severe} fillOpacity={COLORS.bandOpacity} ifOverflow="hidden" />
              <CartesianGrid stroke={COLORS.grid} vertical={false} />
              <XAxis
                dataKey="label"
                tick={{ fill: COLORS.axis, fontSize: 12 }}
                tickLine={false}
                axisLine={{ stroke: COLORS.grid }}
                interval="preserveStartEnd"
                minTickGap={24}
              />
              <YAxis
                domain={[0, 10]}
                ticks={[0, 2, 4, 6, 8, 10]}
                tick={{ fill: COLORS.axis, fontSize: 12 }}
                tickLine={false}
                axisLine={false}
                allowDecimals={false}
              />
              <Tooltip content={TrendTooltip} cursor={{ stroke: COLORS.axis, strokeDasharray: '3 3' }} />
              <Area
                type="linear"
                dataKey="range"
                stroke="none"
                fill={COLORS.line}
                fillOpacity={0.14}
                activeDot={false}
                isAnimationActive={false}
              />
              <Line
                type="linear"
                dataKey="average"
                stroke={COLORS.daily}
                strokeWidth={1.25}
                strokeOpacity={0.7}
                connectNulls
                dot={{ r: 3, fill: COLORS.line, strokeWidth: 0 }}
                activeDot={{ r: 5 }}
                isAnimationActive={false}
              />
              <Line
                type="monotone"
                dataKey="rolling"
                stroke={COLORS.line}
                strokeWidth={2.75}
                dot={false}
                activeDot={false}
                connectNulls={false}
                isAnimationActive={false}
              />
            </ComposedChart>
          )}
        </div>
      )}
      <figcaption className="trend-chart__legend">
        <span className="legend-key legend-key--dot" /> Daily average
        <span className="legend-key legend-key--line" /> 7-day average
        <span className="legend-key legend-key--range" /> Daily range
        <span className="trend-chart__sep" aria-hidden="true" />
        <span className="legend-swatch legend-swatch--mild" /> Mild 1–3
        <span className="legend-swatch legend-swatch--moderate" /> Moderate 4–6
        <span className="legend-swatch legend-swatch--severe" /> Severe 7–10
        <span className="trend-chart__note">Unlogged days are skipped, not counted as 0</span>
      </figcaption>
    </figure>
  )
}
