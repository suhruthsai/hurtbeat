import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import type { OutboxItem } from '../lib/outbox'
import { OutboxBanner } from './OutboxBanner'

const item = (status: OutboxItem['status'], key = 'k1'): OutboxItem => ({
  key,
  entry: { patient_id: 'p', description: 'Cough', severity: 3, timestamp: '2026-12-16T08:00:00Z' },
  queuedAt: '2026-12-16T08:00:00Z',
  attempts: 0,
  status,
})

describe('OutboxBanner', () => {
  it('stays hidden when online with nothing waiting', () => {
    const { container } = render(<OutboxBanner online items={[]} syncing={false} onSyncNow={vi.fn()} />)

    expect(container).toBeEmptyDOMElement()
  })

  it('explains being offline, with or without waiting entries', () => {
    const { rerender } = render(<OutboxBanner online={false} items={[]} syncing={false} onSyncNow={vi.fn()} />)
    expect(screen.getByRole('status')).toHaveTextContent('You’re offline. You can keep logging')

    rerender(<OutboxBanner online={false} items={[item('pending'), item('pending', 'k2')]} syncing={false} onSyncNow={vi.fn()} />)
    expect(screen.getByRole('status')).toHaveTextContent('2 entries saved on this device will be sent automatically')
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('offers to send now when online, and reports progress', async () => {
    const onSyncNow = vi.fn()
    const { rerender } = render(<OutboxBanner online items={[item('pending')]} syncing={false} onSyncNow={onSyncNow} />)

    expect(screen.getByRole('status')).toHaveTextContent('1 entry saved on this device is waiting to be sent.')
    await userEvent.setup().click(screen.getByRole('button', { name: 'Send now' }))
    expect(onSyncNow).toHaveBeenCalledOnce()

    rerender(<OutboxBanner online items={[item('pending')]} syncing onSyncNow={onSyncNow} />)
    expect(screen.getByRole('status')).toHaveTextContent('Sending 1 entry saved on this device…')
  })

  it('points to failed entries', () => {
    render(<OutboxBanner online items={[item('failed')]} syncing={false} onSyncNow={vi.fn()} />)

    expect(screen.getByRole('status')).toHaveTextContent('1 entry could not be saved. See your symptom log.')
  })
})
