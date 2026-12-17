import { lazy, Suspense } from 'react'

import type { TrendPoint } from '../types'

// Recharts is the largest dependency; load it only once there is a chart to draw.
const SeverityTrendChart = lazy(() => import('./SeverityTrendChart'))

export function LazyTrendChart({ points }: { points: TrendPoint[] }) {
  return (
    <Suspense fallback={<div className="skeleton skeleton--chart" role="status" aria-label="Loading chart" />}>
      <SeverityTrendChart points={points} />
    </Suspense>
  )
}
