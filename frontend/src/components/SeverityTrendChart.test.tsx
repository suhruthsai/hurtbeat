import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import type { TrendPoint } from '../types'
import SeverityTrendChart from './SeverityTrendChart'

const points: TrendPoint[] = [
  { date: '2026-12-14', average_severity: null, entry_count: 0, min_severity: null, max_severity: null, rolling_average_7d: null },
  { date: '2026-12-15', average_severity: 4, entry_count: 1, min_severity: 4, max_severity: 4, rolling_average_7d: 4 },
  { date: '2026-12-16', average_severity: 6, entry_count: 2, min_severity: 3, max_severity: 9, rolling_average_7d: 5.3 },
]

describe('SeverityTrendChart', () => {
  it('summarises the data, including the latest 7-day average, for assistive technology', () => {
    render(<SeverityTrendChart points={points} />)

    expect(screen.getByRole('figure')).toHaveAccessibleName(
      'Average daily severity over 3 days, 2 days with entries; latest 7-day average 5.3.',
    )
    expect(screen.getByText(/not counted as 0/i)).toBeInTheDocument()
    expect(screen.getByRole('figure').querySelector('figcaption')).toHaveTextContent('Daily average 7-day average Daily range')
  })

  it('says so when the period has no entries', () => {
    render(<SeverityTrendChart points={[points[0]!]} />)

    expect(screen.getByRole('figure')).toHaveAccessibleName('No entries in this period.')
  })

  it('offers the same numbers as a table', async () => {
    const user = userEvent.setup()
    render(<SeverityTrendChart points={points} />)

    await user.click(screen.getByRole('button', { name: 'View as table' }))

    const rows = within(screen.getByRole('table')).getAllByRole('row').slice(1)
    expect(rows.map((r) => within(r).getAllByRole('cell').map((c) => c.textContent))).toEqual([
      ['0', '—', '—', '—'],
      ['1', '4.0', '4', '4.0'],
      ['2', '6.0', '3–9', '5.3'],
    ])
    expect(screen.getByRole('button', { name: 'View as chart' })).toHaveAttribute('aria-pressed', 'true')

    await user.click(screen.getByRole('button', { name: 'View as chart' }))
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
  })
})
