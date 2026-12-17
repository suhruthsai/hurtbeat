/**
 * The outbox: entries the patient saved while the server was unreachable,
 * kept on the device until they can be sent.
 *
 * Stored per patient in localStorage. Each item keeps the idempotency key of
 * its first attempt, so sending it again can never create a duplicate even if
 * that first attempt actually reached the server. Entries leave the device as
 * soon as the server confirms them.
 */
import type { NewSymptom } from '../types'

export interface OutboxItem {
  /** Idempotency key; also identifies the item. */
  key: string
  /** Always carries a timestamp: when the patient pressed Save. */
  entry: NewSymptom & { timestamp: string }
  queuedAt: string
  attempts: number
  /** 'failed' items were rejected by the server and will not be retried. */
  status: 'pending' | 'failed'
  error?: string
}

const storageKey = (patientId: string) => `hurtbeat.outbox.${patientId}`

function isItem(value: unknown): value is OutboxItem {
  if (typeof value !== 'object' || value === null) return false
  const item = value as Partial<OutboxItem>
  return (
    typeof item.key === 'string' &&
    typeof item.queuedAt === 'string' &&
    typeof item.attempts === 'number' &&
    (item.status === 'pending' || item.status === 'failed') &&
    typeof item.entry === 'object' &&
    item.entry !== null &&
    typeof item.entry.description === 'string' &&
    typeof item.entry.timestamp === 'string'
  )
}

/** Never throws: corrupt or unavailable storage reads as an empty outbox. */
export function readOutbox(patientId: string): OutboxItem[] {
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(storageKey(patientId)) ?? '[]')
    return Array.isArray(parsed) ? parsed.filter(isItem) : []
  } catch {
    return []
  }
}

/** Throws if storage is unavailable or full, so callers can fall back. */
export function writeOutbox(patientId: string, items: OutboxItem[]): void {
  if (items.length === 0) window.localStorage.removeItem(storageKey(patientId))
  else window.localStorage.setItem(storageKey(patientId), JSON.stringify(items))
}

export function enqueue(patientId: string, key: string, entry: OutboxItem['entry'], now = new Date()): OutboxItem[] {
  const items = readOutbox(patientId).filter((item) => item.key !== key)
  const next = [...items, { key, entry, queuedAt: now.toISOString(), attempts: 0, status: 'pending' as const }]
  writeOutbox(patientId, next)
  return next
}

export function update(patientId: string, key: string, change: (item: OutboxItem) => OutboxItem | null): OutboxItem[] {
  const next = readOutbox(patientId).flatMap((item) => {
    if (item.key !== key) return [item]
    const changed = change(item)
    return changed ? [changed] : []
  })
  writeOutbox(patientId, next)
  return next
}

export const remove = (patientId: string, key: string) => update(patientId, key, () => null)

export const isOutboxKey = (patientId: string, storageEventKey: string | null) =>
  storageEventKey === storageKey(patientId)

/** Delay before the next automatic retry: 5s, 10s, 20s … capped at 60s. */
export function retryDelayMs(attempts: number): number {
  return Math.min(60_000, 5_000 * 2 ** Math.max(0, attempts - 1))
}
