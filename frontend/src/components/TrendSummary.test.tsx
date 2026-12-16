import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { makeTrend } from '../test/fixtures'
import { TrendSummary } from './TrendSummary'

const stat = (label: string) => screen.getByText(label).closest('div')!

describe('TrendSummary', () => {
  it('summarises the period', () => {
    render(
      <TrendSummary
        trend={makeTrend({
          overall_average: 5.6,
          total_entries: 4,
          points: [
            { date: '2026-12-14', average_severity: null, entry_count: 0 },
            { date: '2026-12-15', average_severity: 3, entry_count: 1 },
            { date: '2026-12-16', average_severity: 7.5, entry_count: 3 },
          ],
        })}
      />,
    )

    expect(stat('30-day average')).toHaveTextContent('5.6Moderate')
    expect(stat('Highest daily average')).toHaveTextContent('7.5Severe')
    expect(stat('Entries')).toHaveTextContent('4')
    expect(stat('Days logged')).toHaveTextContent('2/30')
  })

  it('shows placeholders when nothing was logged', () => {
    render(<TrendSummary trend={makeTrend()} />)

    expect(stat('30-day average')).toHaveTextContent('—No data')
    expect(stat('Highest daily average')).toHaveTextContent('—No data')
    expect(stat('Days logged')).toHaveTextContent('0/30')
  })
})
