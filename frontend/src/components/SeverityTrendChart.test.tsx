import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import SeverityTrendChart from './SeverityTrendChart'

describe('SeverityTrendChart', () => {
  it('describes the data for assistive technology and shows the legend', () => {
    render(
      <SeverityTrendChart
        points={[
          { date: '2026-12-14', average_severity: null, entry_count: 0 },
          { date: '2026-12-15', average_severity: 4, entry_count: 1 },
          { date: '2026-12-16', average_severity: 6, entry_count: 2 },
        ]}
      />,
    )

    expect(screen.getByRole('figure')).toHaveAccessibleName(
      'Average daily severity over 3 days, 2 days with entries.',
    )
    expect(screen.getByText(/not counted as 0/i)).toBeInTheDocument()
  })

  it('says so when the period has no entries', () => {
    render(<SeverityTrendChart points={[{ date: '2026-12-16', average_severity: null, entry_count: 0 }]} />)

    expect(screen.getByRole('figure')).toHaveAccessibleName('No entries in this period.')
  })
})
