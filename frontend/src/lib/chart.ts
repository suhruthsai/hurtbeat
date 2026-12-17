import type { TrendPoint } from '../types'
import { formatDay } from './format'

export interface ChartDatum {
  date: string
  label: string
  /** null keeps "nothing logged" distinct from a real score. */
  average: number | null
  entries: number
  min: number | null
  max: number | null
  /** [lowest, highest] for the range band; null on days without entries. */
  range: [number, number] | null
  /** Mean of the 7 days ending this day. */
  rolling: number | null
}

export function toChartData(points: TrendPoint[]): ChartDatum[] {
  return points.map((p) => {
    const min = p.min_severity ?? null
    const max = p.max_severity ?? null
    return {
      date: p.date,
      label: formatDay(p.date),
      average: p.average_severity,
      entries: p.entry_count,
      min,
      max,
      range: min !== null && max !== null ? [min, max] : null,
      rolling: p.rolling_average_7d ?? null,
    }
  })
}
