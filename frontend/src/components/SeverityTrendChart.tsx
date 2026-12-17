import {
  CartesianGrid,
  Line,
  LineChart,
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
    grid: read('--line') || '#e3e6ea',
    axis: read('--ink-3') || '#5c6470',
    mild: read('--mild') || '#2a7347',
    moderate: read('--moderate') || '#9a6206',
    severe: read('--severe') || '#b42318',
    bandOpacity,
  }
}

function TrendTooltip({ active, payload }: TooltipContentProps<ValueType, NameType>) {
  const datum = active ? (payload?.[0]?.payload as ChartDatum | undefined) : undefined
  if (!datum) return null
  return (
    <div className="chart-tooltip">
      <p className="chart-tooltip__date">{formatLongDay(datum.date)}</p>
      {datum.average === null ? (
        <p className="chart-tooltip__muted">No entries logged</p>
      ) : (
        <p>
          <strong>{datum.average.toFixed(1)}</strong> avg · {BAND_LABEL[severityBand(datum.average)]}
          <span className="chart-tooltip__muted">
            {' '}
            ({datum.entries} {datum.entries === 1 ? 'entry' : 'entries'})
          </span>
        </p>
      )}
    </div>
  )
}

/**
 * Daily average severity. Days without entries are gaps in the data (null),
 * not zeros; the line connects logged days and only those days get a dot, so
 * it is visible which values are real measurements.
 */
const CHART_HEIGHT = 260

export default function SeverityTrendChart({ points }: { points: TrendPoint[] }) {
  useCurrentTheme() // subscribe: re-read colours when the theme changes
  const COLORS = chartColors()
  const [boxRef, width] = useElementWidth<HTMLDivElement>()
  const data = toChartData(points)
  const logged = data.filter((d) => d.average !== null)
  const summary = logged.length
    ? `Average daily severity over ${data.length} days, ${logged.length} days with entries.`
    : 'No entries in this period.'

  return (
    <figure className="trend-chart" aria-label={summary}>
      <div ref={boxRef} className="trend-chart__box">
        {width > 0 && (
          <LineChart width={width} height={CHART_HEIGHT} data={data} margin={{ top: 8, right: 12, bottom: 0, left: -18 }}>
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
            <Line
              type="linear"
              dataKey="average"
              stroke={COLORS.line}
              strokeWidth={2}
              connectNulls
              dot={{ r: 3, fill: COLORS.line, strokeWidth: 0 }}
              activeDot={{ r: 5 }}
              isAnimationActive={false}
            />
          </LineChart>
        )}
      </div>
      <figcaption className="trend-chart__legend">
        <span className="legend-swatch legend-swatch--mild" /> Mild 1–3
        <span className="legend-swatch legend-swatch--moderate" /> Moderate 4–6
        <span className="legend-swatch legend-swatch--severe" /> Severe 7–10
        <span className="trend-chart__note">Dots mark days with entries; unlogged days are skipped, not counted as 0</span>
      </figcaption>
    </figure>
  )
}
