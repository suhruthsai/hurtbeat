import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { formatLongDay } from '../lib/format'
import type { TrendPoint } from '../types'
import { RhythmStrip } from './RhythmStrip'

const points: TrendPoint[] = [
  { date: '2026-12-14', average_severity: 2, entry_count: 1 },
  { date: '2026-12-15', average_severity: null, entry_count: 0 },
  { date: '2026-12-16', average_severity: 8.5, entry_count: 2 },
]

// Dates render in the runner's locale ("14 Dec" vs "Dec 14"), so build the
// expected labels with the app's own formatter instead of hard-coding them.
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const day = (iso: string, rest = '') => new RegExp(`^${escape(formatLongDay(iso))}${rest}`, 'i')

describe('RhythmStrip', () => {
  it('describes every day for screen readers, including unlogged ones', () => {
    render(<RhythmStrip points={points} onSelectDay={vi.fn()} />)

    expect(screen.getByRole('button', { name: day('2026-12-14', ': average 2\\.0, mild, 1 entry') })).toBeEnabled()
    expect(screen.getByRole('button', { name: day('2026-12-15', ': nothing logged') })).toBeDisabled()
    expect(screen.getByRole('button', { name: day('2026-12-16', ': average 8\\.5, severe, 2 entries') })).toBeEnabled()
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

    await user.click(screen.getByRole('button', { name: day('2026-12-16') }))
    expect(onSelectDay).toHaveBeenLastCalledWith('2026-12-16')

    rerender(<RhythmStrip points={points} selectedDay="2026-12-16" onSelectDay={onSelectDay} />)
    const selected = screen.getByRole('button', { name: day('2026-12-16') })
    expect(selected).toHaveAttribute('aria-pressed', 'true')

    await user.click(selected)
    expect(onSelectDay).toHaveBeenLastCalledWith(null)
  })

  it('renders a static strip without buttons for print', () => {
    render(<RhythmStrip points={points} />)

    expect(screen.queryByRole('button')).not.toBeInTheDocument()
    expect(screen.getByText(day('2026-12-16', '.*severe'))).toBeInTheDocument()
  })
})
