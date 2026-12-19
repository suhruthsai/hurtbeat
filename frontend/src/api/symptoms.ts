import type {
  Insights,
  NewSymptom,
  SeverityTrend,
  SummaryResponse,
  SymptomCreatedResponse,
  SymptomListResponse,
  SymptomLog,
} from '../types'
import { request } from './client'

/*
 * Normalisers: fields added in later API versions get safe defaults, so a
 * new frontend talking to an older backend (e.g. mid-deploy) degrades
 * gracefully instead of crashing on `undefined`.
 */
export const normalizeLog = (log: SymptomLog): SymptomLog => ({ ...log, body_area: log.body_area ?? null })

export const normalizeInsights = (insights: Insights): Insights => ({
  ...insights,
  top_symptoms: insights.top_symptoms ?? [],
  body_areas: insights.body_areas ?? [],
  severe_episodes: (insights.severe_episodes ?? []).map(normalizeLog),
  alerts: insights.alerts ?? [],
  time_of_day: insights.time_of_day ?? null,
})

/** The AI summary can take up to ~25 s server-side; allow for that plus the network. */
export const SUMMARY_TIMEOUT_MS = 45_000

export const normalizeSummary = (res: SummaryResponse): SummaryResponse => ({
  ...res,
  notice: res.notice ?? null,
  model: res.model ?? null,
  alerts: res.alerts ?? [],
  summary: {
    overview: res.summary?.overview ?? '',
    patterns: res.summary?.patterns ?? [],
    notable_episodes: res.summary?.notable_episodes ?? [],
    questions_for_doctor: res.summary?.questions_for_doctor ?? [],
  },
})

const patientPath = (patientId: string) => `/api/patients/${encodeURIComponent(patientId)}`

export const symptomsApi = {
  async list(patientId: string, signal?: AbortSignal): Promise<SymptomListResponse> {
    const res = await request<SymptomListResponse>(`${patientPath(patientId)}/symptoms`, { signal })
    return { ...res, data: res.data.map(normalizeLog) }
  },

  /** `idempotencyKey` makes retries safe: the server returns the original entry instead of a duplicate. */
  async create(entry: NewSymptom, { idempotencyKey }: { idempotencyKey?: string } = {}): Promise<SymptomCreatedResponse> {
    const res = await request<SymptomCreatedResponse>('/api/symptoms', {
      method: 'POST',
      json: entry,
      headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : undefined,
    })
    return { ...res, data: normalizeLog(res.data) }
  },

  trend(
    patientId: string,
    { days = 30, timeZone }: { days?: number; timeZone?: string } = {},
    signal?: AbortSignal,
  ): Promise<SeverityTrend> {
    const params = new URLSearchParams({ days: String(days) })
    if (timeZone) params.set('tz', timeZone)
    return request(`${patientPath(patientId)}/symptoms/trend?${params}`, { signal })
  },

  async insights(patientId: string, { timeZone }: { timeZone?: string } = {}, signal?: AbortSignal): Promise<Insights> {
    const query = timeZone ? `?${new URLSearchParams({ tz: timeZone })}` : ''
    return normalizeInsights(await request<Insights>(`${patientPath(patientId)}/insights${query}`, { signal }))
  },

  /** POST: it may call a paid AI service, so it only runs when the patient asks. */
  async summary(patientId: string, { timeZone }: { timeZone?: string } = {}): Promise<SummaryResponse> {
    const query = timeZone ? `?${new URLSearchParams({ tz: timeZone })}` : ''
    const res = await request<SummaryResponse>(`${patientPath(patientId)}/summary${query}`, {
      method: 'POST',
      timeoutMs: SUMMARY_TIMEOUT_MS,
    })
    return normalizeSummary(res)
  },
}
