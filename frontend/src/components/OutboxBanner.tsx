import type { OutboxItem } from '../lib/outbox'

interface OutboxBannerProps {
  online: boolean
  items: OutboxItem[]
  syncing: boolean
  onSyncNow: () => void
}

const entries = (n: number) => `${n} ${n === 1 ? 'entry' : 'entries'}`

/** Connection and sync status, shown only when there is something to say. */
export function OutboxBanner({ online, items, syncing, onSyncNow }: OutboxBannerProps) {
  const waiting = items.filter((i) => i.status === 'pending').length
  const failed = items.length - waiting
  if (online && items.length === 0) return null

  let message: string
  if (!online) {
    message = waiting
      ? `You’re offline. ${entries(waiting)} saved on this device will be sent automatically when you’re back online.`
      : 'You’re offline. You can keep logging; entries will be sent when you’re back online.'
  } else if (syncing) {
    message = `Sending ${entries(waiting)} saved on this device…`
  } else if (waiting) {
    message = `${entries(waiting)} saved on this device ${waiting === 1 ? 'is' : 'are'} waiting to be sent.`
  } else {
    message = `${entries(failed)} could not be saved. See your symptom log.`
  }

  return (
    <div className={`sync-banner${online ? '' : ' sync-banner--offline'}`} role="status">
      <span className="sync-banner__dot" aria-hidden="true" />
      <span>{message}</span>
      {online && waiting > 0 && !syncing && (
        <button type="button" className="button button--secondary button--small" onClick={onSyncNow}>
          Send now
        </button>
      )}
    </div>
  )
}
