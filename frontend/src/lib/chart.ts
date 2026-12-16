import type { TrendPoint } from '../types'
import { formatDay } from './format'

export interface ChartDatum {
  date: string
  label: string
  /** null keeps "nothing logged" distinct from a real score. */
  average: number | null
  entries: number
}

export function toChartData(points: TrendPoint[]): ChartDatum[] {
  return points.map((p) => ({
    date: p.date,
    label: formatDay(p.date),
    average: p.average_severity,
    entries: p.entry_count,
  }))
}
