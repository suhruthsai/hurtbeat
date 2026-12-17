import { describe, expect, it } from 'vitest'

import { toChartData } from './chart'

describe('toChartData', () => {
  it('keeps days without entries as null instead of zero', () => {
    const data = toChartData([
      { date: '2026-12-15', average_severity: null, entry_count: 0, min_severity: null, max_severity: null, rolling_average_7d: 4 },
      { date: '2026-12-16', average_severity: 6.5, entry_count: 2, min_severity: 4, max_severity: 9, rolling_average_7d: 5.5 },
    ])

    expect(data.map((d) => d.average)).toEqual([null, 6.5])
    expect(data[1]).toMatchObject({ date: '2026-12-16', entries: 2, min: 4, max: 9, range: [4, 9], rolling: 5.5 })
    expect(data[0]).toMatchObject({ range: null, rolling: 4 }) // the 7-day line continues through a quiet day
  })

  it('tolerates an older API without range or rolling fields', () => {
    const [datum] = toChartData([{ date: '2026-12-16', average_severity: 5, entry_count: 1 }])

    expect(datum).toMatchObject({ min: null, max: null, range: null, rolling: null })
  })
})
