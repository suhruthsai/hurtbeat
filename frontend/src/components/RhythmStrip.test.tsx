import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import type { TrendPoint } from '../types'
import { RhythmStrip } from './RhythmStrip'

const points: TrendPoint[] = [
  { date: '2026-12-14', average_severity: 2, entry_count: 1 },
  { date: '2026-12-15', average_severity: null, entry_count: 0 },
  { date: '2026-12-16', average_severity: 8.5, entry_count: 2 },
]

describe('RhythmStrip', () => {
  it('describes every day for screen readers, including unlogged ones', () => {
    render(<RhythmStrip points={points} onSelectDay={vi.fn()} />)

    expect(screen.getByRole('button', { name: /14 dec.*average 2\.0, mild, 1 entry/i })).toBeEnabled()
    expect(screen.getByRole('button', { name: /15 dec.*nothing logged/i })).toBeDisabled()
    expect(screen.getByRole('button', { name: /16 dec.*average 8\.5, severe, 2 entries/i })).toBeEnabled()
  })

  it('scales bar height with severity', () => {
    const { container } = render(<RhythmStrip points={points} onSelectDay={vi.fn()} />)
    const heights = [...container.querySelectorAll<HTMLElement>('.rhythm__bar')].map((bar) => bar.style.height)

    expect(heights).toEqual(['20%', '0%', '85%'])
  })

  it('selects a day and toggles it off again', async () => {
    const onSelectDay = vi.fn()
    const user = userEvent.setup()
    const { rerender } = render(<RhythmStrip points={points} onSelectDay={onSelectDay} />)

    await user.click(screen.getByRole('button', { name: /16 dec/i }))
    expect(onSelectDay).toHaveBeenLastCalledWith('2026-12-16')

    rerender(<RhythmStrip points={points} selectedDay="2026-12-16" onSelectDay={onSelectDay} />)
    const selected = screen.getByRole('button', { name: /16 dec/i })
    expect(selected).toHaveAttribute('aria-pressed', 'true')

    await user.click(selected)
    expect(onSelectDay).toHaveBeenLastCalledWith(null)
  })

  it('renders a static strip without buttons for print', () => {
    render(<RhythmStrip points={points} />)

    expect(screen.queryByRole('button')).not.toBeInTheDocument()
    expect(screen.getByText(/16 dec.*severe/i)).toBeInTheDocument()
  })
})
