import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { makeInsights } from '../test/fixtures'
import { InsightAlerts } from './InsightAlerts'
import { InsightList } from './InsightList'

describe('InsightList', () => {
  it('shows an empty state without data', () => {
    render(<InsightList insights={makeInsights()} />)

    expect(screen.getByText('No insights yet')).toBeInTheDocument()
  })

  it('announces the meaning of each colour marker to screen readers', () => {
    render(
      <InsightList
        insights={makeInsights({
          total_entries: 8,
          days_logged: 8,
          direction: { status: 'improving', recent_average: 3, previous_average: 6, change_percent: -50 },
        })}
      />,
    )

    expect(screen.getByText('Severity is down 50%').closest('p')).toHaveTextContent('Good sign: Severity is down 50%')
  })
})

describe('InsightAlerts', () => {
  it('renders nothing without alerts', () => {
    const { container } = render(<InsightAlerts alerts={[]} />)

    expect(container).toBeEmptyDOMElement()
  })

  it('announces urgent alerts immediately and warnings politely', () => {
    render(
      <InsightAlerts
        alerts={[
          { level: 'urgent', code: 'red_flag_symptom', message: 'Chest pain mentioned.' },
          { level: 'warning', code: 'repeated_severe_scores', message: 'Several severe scores.' },
        ]}
      />,
    )

    expect(screen.getByRole('alert')).toHaveTextContent('Chest pain mentioned.')
    expect(screen.getByRole('status')).toHaveTextContent('Several severe scores.')
  })
})
