import { formatScore } from '../lib/format'
import { BAND_LABEL, severityBand } from '../lib/severity'
import type { SeverityTrend } from '../types'

/** Headline numbers a clinician reads first, above the chart. */
export function TrendSummary({ trend }: { trend: SeverityTrend }) {
  const logged = trend.points.filter((p) => p.average_severity !== null)
  const peak = logged.reduce<number | null>((max, p) => Math.max(max ?? 0, p.average_severity ?? 0), null)

  const stats = [
    {
      label: '30-day average',
      value: formatScore(trend.overall_average),
      note: trend.overall_average === null ? 'No data' : BAND_LABEL[severityBand(trend.overall_average)],
    },
    { label: 'Worst day', value: formatScore(peak), note: peak === null ? 'No data' : `${BAND_LABEL[severityBand(peak)]} · daily avg` },
    { label: 'Entries', value: String(trend.total_entries), note: `last ${trend.days} days` },
    { label: 'Days logged', value: `${logged.length}/${trend.days}`, note: 'adherence' },
  ]

  return (
    <dl className="stats">
      {stats.map((stat) => (
        <div key={stat.label} className="stats__item">
          <dt>{stat.label}</dt>
          <dd>
            <span className="stats__value">{stat.value}</span>
            <span className="stats__note">{stat.note}</span>
          </dd>
        </div>
      ))}
    </dl>
  )
}
