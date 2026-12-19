import type { Insights, SeverityTrend, SummaryResponse, SymptomLog } from '../types'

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

export function makeSummary(overrides: Partial<SummaryResponse> = {}): SummaryResponse {
  return {
    patient_id: 'patient-001',
    timezone: 'UTC',
    days: 30,
    start_date: '2026-11-17',
    end_date: '2026-12-16',
    total_entries: 6,
    source: 'ai',
    model: 'openai/gpt-oss-120b',
    notice: null,
    summary: {
      overview: 'Headaches on most days, mostly moderate, easing over the last two weeks.',
      patterns: ['Headache is the most frequent symptom.'],
      notable_episodes: ['10 Dec, 21:00: throbbing headache (9/10)'],
      questions_for_doctor: ['Should I keep taking the new medication?', 'Is the evening pattern important?'],
    },
    alerts: [],
    ...overrides,
  }
}
