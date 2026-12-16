/** Shapes returned by the HealthTrack API (mirrors backend/app/schemas.py). */

export interface SymptomLog {
  id: number
  patient_id: string
  description: string
  severity: number
  /** ISO 8601, always UTC ("...Z"). */
  timestamp: string
}

export interface NewSymptom {
  patient_id: string
  description: string
  severity: number
  /** ISO 8601 with timezone. Omit to let the server use "now". */
  timestamp?: string
}

export interface SymptomListResponse {
  patient_id: string
  count: number
  data: SymptomLog[]
}

export interface SymptomCreatedResponse {
  message: string
  data: SymptomLog
}

export interface TrendPoint {
  /** Calendar day in the patient's timezone, "YYYY-MM-DD". */
  date: string
  /** null = nothing logged that day (not the same as "no symptoms"). */
  average_severity: number | null
  entry_count: number
}

export interface SeverityTrend {
  patient_id: string
  timezone: string
  days: number
  start_date: string
  end_date: string
  overall_average: number | null
  total_entries: number
  points: TrendPoint[]
}

export interface ApiErrorEnvelope {
  error: {
    code: string
    message: string
    details: { field: string | null; message: string }[]
  }
}
