import type { Insights, NewSymptom, SeverityTrend, SymptomCreatedResponse, SymptomListResponse } from '../types'
import { request } from './client'

const patientPath = (patientId: string) => `/api/patients/${encodeURIComponent(patientId)}`

export const symptomsApi = {
  list(patientId: string, signal?: AbortSignal): Promise<SymptomListResponse> {
    return request(`${patientPath(patientId)}/symptoms`, { signal })
  },

  create(entry: NewSymptom): Promise<SymptomCreatedResponse> {
    return request('/api/symptoms', { method: 'POST', json: entry })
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

  insights(patientId: string, { timeZone }: { timeZone?: string } = {}, signal?: AbortSignal): Promise<Insights> {
    const query = timeZone ? `?${new URLSearchParams({ tz: timeZone })}` : ''
    return request(`${patientPath(patientId)}/insights${query}`, { signal })
  },
}
