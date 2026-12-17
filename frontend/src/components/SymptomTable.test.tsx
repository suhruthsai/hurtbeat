import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import type { OutboxItem } from '../lib/outbox'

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

  it('shows entries waiting on the device in chronological place, with retry/discard when rejected', async () => {
    const pending: OutboxItem[] = [
      {
        key: 'k-wait',
        entry: { patient_id: 'patient-001', description: 'Offline entry', severity: 4, timestamp: '2026-12-08T08:00:00Z' },
        queuedAt: '2026-12-08T08:00:00Z',
        attempts: 1,
        status: 'pending',
      },
      {
        key: 'k-fail',
        entry: { patient_id: 'patient-001', description: 'Rejected entry', severity: 2, timestamp: '2026-12-09T08:00:00Z' },
        queuedAt: '2026-12-09T08:00:00Z',
        attempts: 1,
        status: 'failed',
        error: 'Timestamp cannot be in the future.',
      },
    ]
    const onRetry = vi.fn()
    const onDiscard = vi.fn()
    render(
      <SymptomTable
        logs={[makeLog({ id: 1, description: 'Saved early', timestamp: '2026-12-01T08:00:00Z' })]}
        pending={pending}
        onRetry={onRetry}
        onDiscard={onDiscard}
      />,
    )

    const rows = within(screen.getByRole('table')).getAllByRole('row').slice(1)
    expect(rows.map((r) => r.textContent)).toEqual([
      expect.stringContaining('Saved early'),
      expect.stringContaining('Offline entryWaiting to send'),
      expect.stringContaining('Rejected entryNot saved: Timestamp cannot be in the future.'),
    ])

    const user = userEvent.setup()
    await user.click(within(rows[2]!).getByRole('button', { name: 'Retry' }))
    await user.click(within(rows[2]!).getByRole('button', { name: 'Discard' }))
    expect(onRetry).toHaveBeenCalledWith('k-fail')
    expect(onDiscard).toHaveBeenCalledWith('k-fail')
  })
})
