import type { Insights } from '../types'

/** Safety prompts from the API. Urgent ones are announced immediately. */
export function InsightAlerts({ alerts }: { alerts: Insights['alerts'] }) {
  if (alerts.length === 0) return null
  return (
    <div className="insight-alerts">
      {alerts.map((alert) => (
        <div
          key={alert.code}
          className={`alert ${alert.level === 'urgent' ? 'alert--error' : 'alert--warning'}`}
          role={alert.level === 'urgent' ? 'alert' : 'status'}
        >
          <div className="alert__body">
            <p className="alert__title">{alert.level === 'urgent' ? 'Seek care if this is happening now' : 'Worth discussing with your care team'}</p>
            <div className="alert__text">{alert.message}</div>
          </div>
        </div>
      ))}
    </div>
  )
}
