/**
 * Loads a patient's symptom logs and severity trend, and exposes `addSymptom`.
 *
 * - Each response is stored with the request key it answers. "Loading" is
 *   derived during render (stored key !== current key), so a slow response for
 *   patient A can never be shown while patient B is selected, and effects only
 *   set state from async callbacks.
 * - In-flight requests are aborted when the patient changes or on unmount.
 * - After a successful submit the new log is inserted locally (no full table
 *   reload) and only the summaries (trend + insights) are refetched, because
 *   the server owns the timezone-aware calculations. The previous summaries
 *   stay visible while they refresh.
 */
import { useCallback, useEffect, useState } from 'react'

import { ApiError, MESSAGES } from '../api/client'
import { symptomsApi } from '../api/symptoms'
import { browserTimeZone } from '../lib/format'
import { insertChronologically } from '../lib/logs'
import type { Insights, NewSymptom, SeverityTrend, SymptomLog } from '../types'

export type Resource<T> =
  | { status: 'loading' }
  | { status: 'success'; data: T }
  | { status: 'error'; error: ApiError }

interface Keyed<T> {
  key: string
  patientId: string
  resource: Resource<T>
}

export const TREND_DAYS = 30
const LOADING = { status: 'loading' } as const

function asApiError(error: unknown): ApiError {
  return error instanceof ApiError ? error : new ApiError('unknown', MESSAGES.unknown)
}

/** Runs `load` for `key`, storing the outcome tagged with that key. */
function useKeyedRequest<T>(
  key: string,
  patientId: string,
  load: (signal: AbortSignal) => Promise<T>,
  setState: (state: Keyed<T>) => void,
) {
  useEffect(() => {
    const controller = new AbortController()
    load(controller.signal).then(
      (data) => setState({ key, patientId, resource: { status: 'success', data } }),
      (error: unknown) => {
        if (!controller.signal.aborted) {
          setState({ key, patientId, resource: { status: 'error', error: asApiError(error) } })
        }
      },
    )
    return () => controller.abort()
    // `load` is rebuilt every render; `key` captures everything it depends on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
}

/** Current result for `key`, or the same patient's last good result while refreshing. */
function currentOrStale<T>(state: Keyed<T> | null, key: string, patientId: string): Resource<T> {
  if (state?.key === key) return state.resource
  if (state?.patientId === patientId && state.resource.status === 'success') return state.resource
  return LOADING
}

export function usePatientData(patientId: string) {
  const [logsVersion, setLogsVersion] = useState(0)
  const [summaryVersion, setSummaryVersion] = useState(0)
  const [logsState, setLogsState] = useState<Keyed<SymptomLog[]> | null>(null)
  const [trendState, setTrendState] = useState<Keyed<SeverityTrend> | null>(null)
  const [insightsState, setInsightsState] = useState<Keyed<Insights> | null>(null)

  const logsKey = `${patientId}#${logsVersion}`
  const summaryKey = `${patientId}#${summaryVersion}`

  useKeyedRequest(
    logsKey,
    patientId,
    (signal) => symptomsApi.list(patientId, signal).then((res) => res.data),
    setLogsState,
  )
  useKeyedRequest(
    summaryKey,
    patientId,
    (signal) => symptomsApi.trend(patientId, { days: TREND_DAYS, timeZone: browserTimeZone() }, signal),
    setTrendState,
  )
  useKeyedRequest(
    summaryKey,
    patientId,
    (signal) => symptomsApi.insights(patientId, { timeZone: browserTimeZone() }, signal),
    setInsightsState,
  )

  const logs: Resource<SymptomLog[]> = logsState?.key === logsKey ? logsState.resource : LOADING
  const trend = currentOrStale(trendState, summaryKey, patientId)
  const insights = currentOrStale(insightsState, summaryKey, patientId)

  /** Show a log the server has confirmed (from the form or the outbox) and refresh summaries. */
  const acceptSaved = useCallback((created: SymptomLog) => {
    setLogsState((previous) =>
      previous?.resource.status === 'success' && previous.patientId === created.patient_id
        ? { ...previous, resource: { status: 'success', data: insertChronologically(previous.resource.data, created) } }
        : previous,
    )
    setSummaryVersion((v) => v + 1)
  }, [])

  const addSymptom = useCallback(
    async (entry: NewSymptom, idempotencyKey?: string): Promise<SymptomLog> => {
      const { data: created } = await symptomsApi.create(entry, { idempotencyKey })
      acceptSaved(created)
      return created
    },
    [acceptSaved],
  )

  const reload = useCallback(() => {
    setLogsVersion((v) => v + 1)
    setSummaryVersion((v) => v + 1)
  }, [])

  return { logs, trend, insights, addSymptom, acceptSaved, reload }
}
