import type { Insights, SeverityTrend, SymptomLog } from '../types'

export function makeLog(overrides: Partial<SymptomLog> = {}): SymptomLog {
  return {
    id: 1,
    patient_id: 'patient-001',
    description: 'Headache',
    severity: 5,
    timestamp: '2026-12-10T09:00:00Z',
    body_area: null,
    ...overrides,
  }
}

export function makeTrend(overrides: Partial<SeverityTrend> = {}): SeverityTrend {
  return {
    patient_id: 'patient-001',
    timezone: 'UTC',
    days: 30,
    start_date: '2026-11-17',
    end_date: '2026-12-16',
    overall_average: null,
    total_entries: 0,
    points: [],
    ...overrides,
  }
}

export function makeInsights(overrides: Partial<Insights> = {}): Insights {
  return {
    patient_id: 'patient-001',
    timezone: 'UTC',
    days: 30,
    start_date: '2026-11-17',
    end_date: '2026-12-16',
    total_entries: 0,
    days_logged: 0,
    average_severity: null,
    severe_count: 0,
    direction: { status: 'insufficient_data', recent_average: null, previous_average: null, change_percent: null },
    top_symptoms: [],
    body_areas: [],
    time_of_day: null,
    severe_episodes: [],
    alerts: [],
    ...overrides,
  }
}

export function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}
