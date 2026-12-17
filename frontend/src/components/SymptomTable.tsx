import { useEffect, useRef } from 'react'

import { BODY_AREA_LABEL } from '../lib/bodyAreas'
import { formatDate, formatTime } from '../lib/format'
import type { SymptomLog } from '../types'
import { SeverityBadge } from './SeverityBadge'

interface SymptomTableProps {
  logs: SymptomLog[]
  /** Row to highlight briefly, e.g. the entry just saved. */
  highlightId?: number
}

/**
 * Chronological table, oldest first, so the newest entry is at the bottom.
 * The scroll area follows new entries so a just-saved row is always visible.
 */
export function SymptomTable({ logs, highlightId }: SymptomTableProps) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const highlightedRow = useRef<HTMLTableRowElement>(null)

  useEffect(() => {
    if (highlightedRow.current) {
      highlightedRow.current.scrollIntoView?.({ block: 'nearest' })
    } else if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight
    }
  }, [logs.length, highlightId])

  if (logs.length === 0) {
    return (
      <div className="empty-state">
        <p className="empty-state__title">No symptoms logged yet</p>
        <p className="empty-state__text">Entries you save will appear here in the order they happened.</p>
      </div>
    )
  }

  return (
    <div className="table-scroll" ref={scrollRef} tabIndex={0} aria-label="Symptom log entries">
      <table className="log-table">
        <caption className="visually-hidden">
          Symptom log, {logs.length} entries, oldest first
        </caption>
        <thead>
          <tr>
            <th scope="col">Date</th>
            <th scope="col">Time</th>
            <th scope="col">Symptom</th>
            <th scope="col" className="log-table__severity">
              Severity
            </th>
          </tr>
        </thead>
        <tbody>
          {logs.map((log) => {
            const isNew = log.id === highlightId
            return (
              <tr key={log.id} ref={isNew ? highlightedRow : undefined} className={isNew ? 'is-new' : undefined}>
                <td className="log-table__date">
                  <time dateTime={log.timestamp}>{formatDate(log.timestamp)}</time>
                </td>
                <td className="log-table__time">{formatTime(log.timestamp)}</td>
                <td className="log-table__desc">
                  {log.description}
                  {log.body_area && <span className="log-table__area">{BODY_AREA_LABEL[log.body_area]}</span>}
                </td>
                <td className="log-table__severity">
                  <SeverityBadge score={log.severity} />
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
