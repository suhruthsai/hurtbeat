import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { makeLog } from '../test/fixtures'
import { SymptomTable } from './SymptomTable'

describe('SymptomTable', () => {
  it('renders logs in the given chronological order with the latest at the bottom', () => {
    render(
      <SymptomTable
        logs={[
          makeLog({ id: 1, description: 'Oldest', timestamp: '2026-12-01T08:00:00Z', severity: 2 }),
          makeLog({ id: 2, description: 'Middle', timestamp: '2026-12-05T08:00:00Z', severity: 5 }),
          makeLog({ id: 3, description: 'Latest', timestamp: '2026-12-09T08:00:00Z', severity: 9 }),
        ]}
      />,
    )

    const rows = within(screen.getByRole('table')).getAllByRole('row').slice(1) // skip header
    expect(rows.map((row) => within(row).getAllByRole('cell')[2]!.textContent)).toEqual(['Oldest', 'Middle', 'Latest'])
    expect(within(rows[2]!).getByText('Severe')).toBeInTheDocument()
  })

  it('shows an empty state when there are no logs', () => {
    render(<SymptomTable logs={[]} />)

    expect(screen.getByText(/no symptoms logged yet/i)).toBeInTheDocument()
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
  })
})
