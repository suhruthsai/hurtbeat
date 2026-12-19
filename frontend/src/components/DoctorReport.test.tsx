import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { ApiError, MESSAGES } from '../api/client'
import type { Resource } from '../hooks/usePatientData'
import { makeInsights, makeLog, makeSummary, makeTrend } from '../test/fixtures'
import type { Insights, SeverityTrend, SummaryResponse, SymptomLog } from '../types'
import { DoctorReport } from './DoctorReport'

const ok = <T,>(data: T): Resource<T> => ({ status: 'success', data })

const logs = [
  makeLog({ id: 1, description: 'Before the period', timestamp: '2026-10-01T09:00:00Z', severity: 2 }),
  makeLog({ id: 2, description: 'Morning headache', timestamp: '2026-12-01T09:00:00Z', severity: 4 }),
  makeLog({ id: 3, description: 'Dizziness when standing', timestamp: '2026-12-10T09:00:00Z', severity: 9 }),
]

const insights = makeInsights({
  start_date: '2026-11-17',
  total_entries: 2,
  days_logged: 2,
  severe_count: 1,
  direction: { status: 'improving', recent_average: 4, previous_average: 6, change_percent: -33.3 },
  top_symptoms: [{ symptom: 'Headache', count: 1, average_severity: 4 }],
  severe_episodes: [logs[2]!],
  alerts: [{ level: 'warning', code: 'repeated_severe_scores', message: 'You logged 3 severe scores.' }],
})

function setup(
  overrides: Partial<{
    logs: Resource<SymptomLog[]>
    trend: Resource<SeverityTrend>
    insights: Resource<Insights>
    loadSummary: (patientId: string) => Promise<SummaryResponse>
  }> = {},
) {
  const props = {
    patientId: 'patient-001',
    logs: ok(logs),
    trend: ok(makeTrend({ total_entries: 2, overall_average: 6.5 })),
    insights: ok(insights),
    onBack: vi.fn(),
    onRetry: vi.fn(),
    print: vi.fn(),
    ...overrides,
  }
  render(<DoctorReport {...props} />)
  return { ...props, user: userEvent.setup() }
}

const section = (name: RegExp) => screen.getByRole('heading', { name }).closest('section')!

describe('DoctorReport', () => {
  it('shows who and what period the report covers', () => {
    setup()

    expect(screen.getByRole('heading', { name: 'Symptom summary for my appointment' })).toBeInTheDocument()
    expect(screen.getByText('Patient ID').nextElementSibling).toHaveTextContent('patient-001')
    expect(screen.getByText('Timezone').nextElementSibling).toHaveTextContent('UTC')
  })

  it('includes observations, frequent symptoms, severe episodes and alerts', () => {
    setup()

    expect(within(section(/key observations/i)).getByText('Severity is down 33%')).toBeInTheDocument()
    expect(within(section(/most frequent symptoms/i)).getByRole('cell', { name: 'Headache' })).toBeInTheDocument()
    expect(within(section(/most severe episodes/i)).getByText('Dizziness when standing')).toBeInTheDocument()
    expect(screen.getByText('You logged 3 severe scores.').closest('[role="status"]')).toHaveClass('alert--warning')
  })

  it('lists only entries inside the reporting period, oldest first', () => {
    setup()

    const log = section(/full symptom log/i)
    expect(within(log).getByRole('heading')).toHaveTextContent('Full symptom log (2 entries, oldest first)')
    const rows = within(log).getAllByRole('row').slice(1)
    expect(rows.map((r) => within(r).getAllByRole('cell')[2]!.textContent)).toEqual([
      'Morning headache',
      'Dizziness when standing',
    ])
  })

  it('prints, carries notes into the printed copy, and goes back', async () => {
    const { user, print, onBack } = setup()

    await user.type(screen.getByRole('textbox', { name: 'Questions or notes for my doctor' }), 'Dizzy on tablets?')
    expect(screen.getByText('Dizzy on tablets?', { selector: '.print-only' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Print / Save as PDF' }))
    expect(print).toHaveBeenCalledOnce()

    await user.click(screen.getByRole('button', { name: /back to dashboard/i }))
    expect(onBack).toHaveBeenCalledOnce()
  })

  it('shows a placeholder while data loads and disables printing', () => {
    setup({ insights: { status: 'loading' } })

    expect(screen.getByLabelText('Preparing report')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Print / Save as PDF' })).toBeDisabled()
  })

  it('reports a load failure with a retry option', async () => {
    const { user, onRetry } = setup({ trend: { status: 'error', error: new ApiError('network', MESSAGES.network) } })

    expect(screen.getByRole('alert')).toHaveTextContent('Couldn’t prepare the report')
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    expect(onRetry).toHaveBeenCalledOnce()
  })

  it('handles a patient with nothing logged in the period', () => {
    setup({ insights: ok(makeInsights()), logs: ok([]) })

    expect(screen.getByText('Nothing logged in the last 30 days')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: /full symptom log/i })).not.toBeInTheDocument()
  })

  it('adds the suggested questions from the summary to the notes for the doctor', async () => {
    const { user } = setup({ loadSummary: () => Promise.resolve(makeSummary()) })
    const notes = screen.getByRole('textbox', { name: 'Questions or notes for my doctor' })
    await user.type(notes, 'My own question?')

    await user.click(screen.getByRole('button', { name: 'Write summary' }))
    await user.click(await screen.findByRole('button', { name: 'Add these questions to my notes' }))

    expect(notes).toHaveValue(['My own question?', ...makeSummary().summary.questions_for_doctor].join('\n'))
  })

  it('offers no summary when nothing was logged', () => {
    setup({ insights: ok(makeInsights({ total_entries: 0 })), logs: ok([]) })

    expect(screen.queryByRole('heading', { name: 'Summary for my doctor' })).not.toBeInTheDocument()
  })
})
