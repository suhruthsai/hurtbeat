import { describeInsights, type InsightTone } from '../lib/insights'
import type { Insights } from '../types'

const MARKER: Record<InsightTone, string> = {
  positive: 'Good sign',
  negative: 'Needs attention',
  neutral: 'Note',
}

export function InsightList({ insights }: { insights: Insights }) {
  const statements = describeInsights(insights)
  if (statements.length === 0) {
    return (
      <div className="empty-state">
        <p className="empty-state__title">No insights yet</p>
        <p className="empty-state__text">Patterns appear here once you have logged a few symptoms.</p>
      </div>
    )
  }
  return (
    <ul className="insight-list">
      {statements.map((s) => (
        <li key={s.id} className={`insight insight--${s.tone}`}>
          <span className="insight__marker" aria-hidden="true" />
          <div>
            <p className="insight__title">
              <span className="visually-hidden">{MARKER[s.tone]}: </span>
              {s.title}
            </p>
            <p className="insight__detail">{s.detail}</p>
          </div>
        </li>
      ))}
    </ul>
  )
}
