import { formatDay, formatLongDay } from '../lib/format'
import { BAND_LABEL, severityBand } from '../lib/severity'
import type { TrendPoint } from '../types'

interface RhythmStripProps {
  points: TrendPoint[]
  /** "YYYY-MM-DD" of the selected day, if any. */
  selectedDay?: string | null
  /** Omit to render a static strip (e.g. in the printed report). */
  onSelectDay?: (day: string | null) => void
}

function describeDay(point: TrendPoint): string {
  if (point.average_severity === null) return `${formatLongDay(point.date)}: nothing logged`
  const entries = `${point.entry_count} ${point.entry_count === 1 ? 'entry' : 'entries'}`
  return `${formatLongDay(point.date)}: average ${point.average_severity.toFixed(1)}, ${BAND_LABEL[severityBand(point.average_severity)].toLowerCase()}, ${entries}`
}

/**
 * Hurtbeat's signature view: the last 30 days as a rhythm strip, one bar per
 * day. Height and colour show that day's average severity; a flat dotted
 * baseline means nothing was logged, which is different from "no symptoms".
 */
export function RhythmStrip({ points, selectedDay = null, onSelectDay }: RhythmStripProps) {
  const interactive = Boolean(onSelectDay)
  const first = points[0]
  const last = points.at(-1)

  return (
    <div className="rhythm">
      <div
        className="rhythm__strip"
        role="group"
        aria-label={interactive ? 'Daily rhythm: choose a day to filter the symptom log' : 'Daily rhythm'}
      >
        {points.map((point) => {
          const logged = point.average_severity !== null
          const height = logged ? Math.max(12, ((point.average_severity ?? 0) / 10) * 100) : 0
          const band = logged ? severityBand(point.average_severity ?? 0) : 'none'
          const selected = point.date === selectedDay
          const label = describeDay(point)
          const bar = <span className="rhythm__bar" style={{ height: `${height}%` }} />

          if (!interactive) {
            return (
              <span key={point.date} className={`rhythm__day rhythm__day--${band}`} title={label}>
                {bar}
                <span className="visually-hidden">{label}</span>
              </span>
            )
          }
          return (
            <button
              key={point.date}
              type="button"
              className={`rhythm__day rhythm__day--${band}${selected ? ' is-selected' : ''}`}
              aria-pressed={selected}
              aria-label={label}
              title={label}
              disabled={!logged}
              onClick={() => onSelectDay?.(selected ? null : point.date)}
            >
              {bar}
            </button>
          )
        })}
      </div>
      {first && last && (
        <div className="rhythm__axis" aria-hidden="true">
          <span>{formatDay(first.date)}</span>
          <span>{interactive ? 'Tap a day to see its entries' : ''}</span>
          <span>{formatDay(last.date)}</span>
        </div>
      )}
    </div>
  )
}
