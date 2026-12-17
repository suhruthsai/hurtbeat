/** Shapes returned by the Hurtbeat API (mirrors backend/app/schemas.py). */

/** Where a symptom is felt; left/right are the patient's own sides. */
export type BodyArea =
  | 'head'
  | 'neck'
  | 'chest'
  | 'abdomen'
  | 'pelvis'
  | 'upper_back'
  | 'lower_back'
  | 'left_arm'
  | 'right_arm'
  | 'left_leg'
  | 'right_leg'
  | 'general'

export interface SymptomLog {
  id: number
  patient_id: string
  description: string
  severity: number
  /** ISO 8601, always UTC ("...Z"). */
  timestamp: string
  /** null for entries logged without a location (or before the field existed). */
  body_area: BodyArea | null
}

export interface NewSymptom {
  patient_id: string
  description: string
  severity: number
  /** ISO 8601 with timezone. Omit to let the server use "now". */
  timestamp?: string
  body_area?: BodyArea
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
  /** Lowest / highest score that day (absent from APIs before this field existed). */
  min_severity?: number | null
  max_severity?: number | null
  /** Mean of all entries in the 7 days ending this day. */
  rolling_average_7d?: number | null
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

export type Direction = 'improving' | 'worsening' | 'stable' | 'insufficient_data'
export type TimeOfDay = 'morning' | 'afternoon' | 'evening' | 'night'

export interface Insights {
  patient_id: string
  timezone: string
  days: number
  start_date: string
  end_date: string
  total_entries: number
  days_logged: number
  average_severity: number | null
  severe_count: number
  direction: {
    status: Direction
    /** Mean severity of the last 14 days. */
    recent_average: number | null
    /** Mean severity of the 14 days before that. */
    previous_average: number | null
    change_percent: number | null
  }
  top_symptoms: { symptom: string; count: number; average_severity: number }[]
  body_areas: { area: BodyArea; count: number; average_severity: number }[]
  time_of_day: { period: TimeOfDay; average_severity: number; entry_count: number; overall_average: number } | null
  severe_episodes: SymptomLog[]
  alerts: { level: 'urgent' | 'warning'; code: string; message: string }[]
}

export interface ApiErrorEnvelope {
  error: {
    code: string
    message: string
    details: { field: string | null; message: string }[]
  }
}
