import { useEffect, useRef } from 'react'

import { BODY_AREA_LABEL } from '../lib/bodyAreas'
import { formatDate, formatTime } from '../lib/format'
import type { OutboxItem } from '../lib/outbox'
import type { SymptomLog } from '../types'
import { SeverityBadge } from './SeverityBadge'

interface SymptomTableProps {
  logs: SymptomLog[]
  /** Row to highlight briefly, e.g. the entry just saved. */
  highlightId?: number
  /** Entries kept on the device, not yet confirmed by the server. */
  pending?: OutboxItem[]
  onRetry?: (key: string) => void
  onDiscard?: (key: string) => void
}

type Row = { kind: 'saved'; log: SymptomLog; at: number } | { kind: 'pending'; item: OutboxItem; at: number }

/**
 * Chronological table, oldest first, so the newest entry is at the bottom.
 * The scroll area follows new entries so a just-saved row is always visible.
 */
export function SymptomTable({ logs, highlightId, pending = [], onRetry, onDiscard }: SymptomTableProps) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const highlightedRow = useRef<HTMLTableRowElement>(null)

  useEffect(() => {
    if (highlightedRow.current) {
      highlightedRow.current.scrollIntoView?.({ block: 'nearest' })
    } else if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight
    }
  }, [logs.length, pending.length, highlightId])

  // Saved and waiting entries share one chronological order (oldest first).
  const rows: Row[] = [
    ...logs.map((log): Row => ({ kind: 'saved', log, at: Date.parse(log.timestamp) })),
    ...pending.map((item): Row => ({ kind: 'pending', item, at: Date.parse(item.entry.timestamp) })),
  ].sort((a, b) => a.at - b.at)

  if (rows.length === 0) {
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
          Symptom log, {rows.length} entries, oldest first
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
          {rows.map((row) => {
            if (row.kind === 'pending') {
              const { item } = row
              return (
                <tr key={item.key} className={`is-pending${item.status === 'failed' ? ' is-failed' : ''}`}>
                  <td className="log-table__date">
                    <time dateTime={item.entry.timestamp}>{formatDate(item.entry.timestamp)}</time>
                  </td>
                  <td className="log-table__time">{formatTime(item.entry.timestamp)}</td>
                  <td className="log-table__desc">
                    {item.entry.description}
                    {item.entry.body_area && <span className="log-table__area">{BODY_AREA_LABEL[item.entry.body_area]}</span>}
                    {item.status === 'pending' ? (
                      <span className="sync-chip">Waiting to send</span>
                    ) : (
                      <span className="sync-chip sync-chip--failed">
                        Not saved: {item.error}
                        {onRetry && (
                          <button type="button" className="link-button" onClick={() => onRetry(item.key)}>
                            Retry
                          </button>
                        )}
                        {onDiscard && (
                          <button type="button" className="link-button" onClick={() => onDiscard(item.key)}>
                            Discard
                          </button>
                        )}
                      </span>
                    )}
                  </td>
                  <td className="log-table__severity">
                    <SeverityBadge score={item.entry.severity} />
                  </td>
                </tr>
              )
            }
            const { log } = row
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
