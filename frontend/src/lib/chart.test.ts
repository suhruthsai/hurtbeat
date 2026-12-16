import { describe, expect, it } from 'vitest'

import { toChartData } from './chart'

describe('toChartData', () => {
  it('keeps days without entries as null instead of zero', () => {
    const data = toChartData([
      { date: '2026-12-15', average_severity: null, entry_count: 0 },
      { date: '2026-12-16', average_severity: 6.5, entry_count: 2 },
    ])

    expect(data.map((d) => d.average)).toEqual([null, 6.5])
    expect(data[1]).toMatchObject({ date: '2026-12-16', entries: 2 })
  })
})
