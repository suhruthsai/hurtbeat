/**
 * Sends outbox entries to the server and keeps the list current.
 *
 * - Syncs on load, when the browser comes back online, when the tab becomes
 *   visible again, and on a back-off timer (5s → 60s) while items wait.
 * - One sync at a time; items are sent oldest first.
 * - Network problems and timeouts retry indefinitely; server errors (5xx)
 *   retry up to MAX_SERVER_ATTEMPTS, then wait for the patient; validation
 *   errors mark the item failed (it would never succeed).
 * - Other tabs' changes arrive through the storage event. Two tabs sending
 *   the same item is harmless: the idempotency key makes the second a replay.
 */
import { useCallback, useEffect, useRef, useState } from 'react'

import { ApiError } from '../api/client'
import { symptomsApi } from '../api/symptoms'
import { enqueue, isOutboxKey, readOutbox, remove, retryDelayMs, update, type OutboxItem } from '../lib/outbox'
import type { SymptomLog } from '../types'

export const MAX_SERVER_ATTEMPTS = 5

export function useOutbox(patientId: string, onSaved: (log: SymptomLog) => void) {
  const [items, setItems] = useState<OutboxItem[]>(() => readOutbox(patientId))
  const [syncing, setSyncing] = useState(false)
  const busy = useRef(false)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  // The retry timer calls the latest sync through this ref (sync can't
  // reference itself while it is being defined).
  const syncRef = useRef<() => Promise<void>>(async () => {})
  const onSavedRef = useRef(onSaved)
  useEffect(() => {
    onSavedRef.current = onSaved
  }, [onSaved])

  const [loadedFor, setLoadedFor] = useState(patientId)
  if (loadedFor !== patientId) {
    // Switching patient: show that patient's outbox (derived during render).
    setLoadedFor(patientId)
    setItems(readOutbox(patientId))
  }

  const sync = useCallback(async () => {
    if (busy.current) return
    busy.current = true
    setSyncing(true)
    if (timer.current) clearTimeout(timer.current)
    let retryIn: number | null = null
    try {
      for (const item of readOutbox(patientId).filter((i) => i.status === 'pending')) {
        try {
          const { data } = await symptomsApi.create(item.entry, { idempotencyKey: item.key })
          setItems(remove(patientId, item.key))
          onSavedRef.current(data)
        } catch (error) {
          const apiError = error instanceof ApiError ? error : null
          const attempts = item.attempts + 1
          if (apiError && (apiError.kind === 'network' || apiError.kind === 'timeout')) {
            setItems(update(patientId, item.key, (i) => ({ ...i, attempts })))
            retryIn = retryDelayMs(attempts)
            break // still unreachable: no point trying the rest now
          }
          if (apiError?.kind === 'server' && attempts < MAX_SERVER_ATTEMPTS) {
            setItems(update(patientId, item.key, (i) => ({ ...i, attempts })))
            retryIn = retryDelayMs(attempts)
            break
          }
          const message =
            apiError?.kind === 'server'
              ? 'The server kept failing to save this entry.'
              : Object.values(apiError?.fieldErrors ?? {})[0] ?? apiError?.message ?? 'The server rejected this entry.'
          setItems(update(patientId, item.key, (i) => ({ ...i, attempts, status: 'failed', error: message })))
        }
      }
    } finally {
      busy.current = false
      setSyncing(false)
      if (retryIn !== null) timer.current = setTimeout(() => void syncRef.current(), retryIn)
    }
  }, [patientId])

  useEffect(() => {
    syncRef.current = sync
  }, [sync])

  useEffect(() => {
    // Start on the next tick: keeps state updates out of the effect itself, and
    // the cleanup below cancels it if React mounts twice in development.
    if (readOutbox(patientId).some((i) => i.status === 'pending')) {
      timer.current = setTimeout(() => void syncRef.current(), 0)
    }
    const onOnline = () => void sync()
    const onVisible = () => document.visibilityState === 'visible' && void sync()
    const onStorage = (event: StorageEvent) => {
      if (isOutboxKey(patientId, event.key)) setItems(readOutbox(patientId))
    }
    window.addEventListener('online', onOnline)
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('storage', onStorage)
    return () => {
      window.removeEventListener('online', onOnline)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('storage', onStorage)
      if (timer.current) clearTimeout(timer.current)
    }
  }, [patientId, sync])

  /** Keep an entry on the device. Throws if storage is unavailable. */
  const add = useCallback(
    (key: string, entry: OutboxItem['entry']) => {
      setItems(enqueue(patientId, key, entry))
      if (timer.current) clearTimeout(timer.current)
      timer.current = setTimeout(() => void sync(), retryDelayMs(1))
    },
    [patientId, sync],
  )

  const discard = useCallback((key: string) => setItems(remove(patientId, key)), [patientId])

  const retry = useCallback(
    (key: string) => {
      setItems(update(patientId, key, (i) => ({ ...i, status: 'pending', attempts: 0, error: undefined })))
      void sync()
    },
    [patientId, sync],
  )

  return { items, syncing, add, discard, retry, syncNow: sync }
}
