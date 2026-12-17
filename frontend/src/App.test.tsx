import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

import App from './App'
import { jsonResponse, makeInsights, makeLog, makeTrend } from './test/fixtures'

const fetchMock = vi.fn<typeof fetch>()
vi.stubGlobal('fetch', fetchMock)
afterEach(() => {
  fetchMock.mockReset()
  window.location.hash = ''
})

const existing = [
  makeLog({ id: 1, description: 'Morning headache', timestamp: '2026-12-01T08:00:00Z', severity: 4 }),
  makeLog({ id: 2, description: 'Light sensitivity', timestamp: '2026-12-03T08:00:00Z', severity: 6 }),
]

/** Minimal fake of the backend routes the app uses. */
function serve(handlers: { create?: () => Promise<Response> } = {}, insights = makeInsights()) {
  fetchMock.mockImplementation(async (input, init) => {
    const url = String(input)
    if (init?.method === 'POST' && handlers.create) return handlers.create()
    if (url.includes('/symptoms/trend')) return jsonResponse(makeTrend())
    if (url.includes('/insights')) return jsonResponse(insights)
    if (url.includes('/symptoms')) return jsonResponse({ patient_id: 'patient-001', count: 2, data: existing })
    return jsonResponse({}, 404)
  })
}

describe('App', () => {
  it('loads the patient log and appends a new entry at the bottom of the table', async () => {
    serve({
      create: async () =>
        jsonResponse(
          {
            message: 'Symptom logged successfully.',
            data: makeLog({ id: 3, description: 'Nausea after lunch', timestamp: '2026-12-16T12:00:00Z', severity: 5 }),
          },
          201,
        ),
    })
    const user = userEvent.setup()
    render(<App />)

    expect(await screen.findByRole('cell', { name: 'Morning headache' })).toBeInTheDocument()

    await user.type(screen.getByLabelText(/what are you experiencing/i), 'Nausea after lunch')
    await user.click(screen.getByRole('radio', { name: /^5 —/ }))
    await user.click(screen.getByRole('button', { name: /save entry/i }))

    await screen.findByText(/logged “nausea after lunch”/i)
    const rows = within(screen.getByRole('table')).getAllByRole('row').slice(1)
    expect(rows).toHaveLength(3)
    expect(rows.at(-1)).toHaveTextContent('Nausea after lunch')
  })

  it('shows an error with retry when the server is unreachable on load', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'))
    const user = userEvent.setup()
    render(<App />)

    expect(await screen.findByText(/couldn.t load your symptom log/i)).toBeInTheDocument()

    serve()
    await user.click(screen.getAllByRole('button', { name: /try again/i })[0]!)

    expect(await screen.findByRole('cell', { name: 'Morning headache' })).toBeInTheDocument()
  })

  it('keeps an entry on the device when the network fails, then sends it with the same key', async () => {
    let networkUp = false
    const posts: { key: string | null; body: Record<string, unknown> }[] = []
    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input)
      if (init?.method === 'POST') {
        posts.push({ key: new Headers(init.headers).get('Idempotency-Key'), body: JSON.parse(String(init.body)) })
        if (!networkUp) throw new TypeError('Failed to fetch')
        const body = posts.at(-1)!.body
        return jsonResponse({ message: 'Symptom logged successfully.', data: makeLog({ id: 99, ...body }) }, 201)
      }
      if (url.includes('/symptoms/trend')) return jsonResponse(makeTrend())
      if (url.includes('/insights')) return jsonResponse(makeInsights())
      return jsonResponse({ patient_id: 'patient-001', count: 2, data: existing })
    })
    const user = userEvent.setup()
    render(<App />)
    await screen.findByRole('cell', { name: 'Morning headache' })

    await user.type(screen.getByLabelText(/what are you experiencing/i), 'Chills')
    await user.click(screen.getByRole('radio', { name: /^7 —/ }))
    await user.click(screen.getByRole('button', { name: /save entry/i }))

    // Requirement 5: an error message is shown, and the entry is safe on the device.
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Couldn’t reach Hurtbeat: saved on this device')
    const pendingRow = screen.getByText('Waiting to send').closest('tr')!
    expect(pendingRow).toHaveTextContent('Chills')
    expect(within(screen.getByRole('table')).getAllByRole('row').at(-1)).toBe(pendingRow) // newest, at the bottom
    expect(window.localStorage.getItem('hurtbeat.outbox.patient-001')).toContain('Chills')

    // Connection returns: the outbox sends the same submission again.
    networkUp = true
    window.dispatchEvent(new Event('online'))

    await waitFor(() => expect(screen.queryByText('Waiting to send')).not.toBeInTheDocument())
    expect(screen.getByRole('cell', { name: 'Chills' })).toBeInTheDocument()
    expect(posts).toHaveLength(2)
    expect(posts[1]!.key).toBe(posts[0]!.key)
    expect(posts[1]!.body).toEqual(posts[0]!.body)
    expect(window.localStorage.getItem('hurtbeat.outbox.patient-001')).toBeNull()
  })

  it('switches patient, remembers the choice and loads that patient\'s data', async () => {
    serve()
    const user = userEvent.setup()
    render(<App />)
    await screen.findByRole('cell', { name: 'Morning headache' })

    await user.clear(screen.getByLabelText('Patient ID'))
    await user.type(screen.getByLabelText('Patient ID'), 'patient-002')
    await user.click(screen.getByRole('button', { name: 'Open' }))

    await screen.findByRole('cell', { name: 'Morning headache' })
    expect(window.localStorage.getItem('hurtbeat.patientId')).toBe('patient-002')
    expect(fetchMock.mock.calls.some(([url]) => String(url).includes('/api/patients/patient-002/symptoms'))).toBe(true)
  })

  it('restores the last patient from storage on load', async () => {
    window.localStorage.setItem('hurtbeat.patientId', 'patient-777')
    serve()
    render(<App />)

    expect(await screen.findByLabelText('Patient ID')).toHaveValue('patient-777')
  })

  it('renders the trend chart when there is data to plot', async () => {
    fetchMock.mockImplementation(async (input) => {
      const url = String(input)
      if (url.includes('/insights')) return jsonResponse(makeInsights())
      if (url.includes('/symptoms/trend')) {
        return jsonResponse(
          makeTrend({
            overall_average: 5,
            total_entries: 2,
            points: [
              { date: '2026-12-15', average_severity: 4, entry_count: 1 },
              { date: '2026-12-16', average_severity: 6, entry_count: 1 },
            ],
          }),
        )
      }
      return jsonResponse({ patient_id: 'patient-001', count: 2, data: existing })
    })
    render(<App />)

    // The chart is lazy-loaded; allow time for the Recharts chunk to import.
    expect(await screen.findByRole('figure', {}, { timeout: 12_000 })).toHaveAccessibleName(/2 days with entries/)
  })

  it('shows insights and urgent alerts on the dashboard', async () => {
    serve(
      {},
      makeInsights({
        total_entries: 6,
        days_logged: 5,
        direction: { status: 'worsening', recent_average: 7, previous_average: 5, change_percent: 40 },
        alerts: [{ level: 'urgent', code: 'red_flag_symptom', message: 'You recently described chest pain.' }],
      }),
    )
    render(<App />)

    expect(await screen.findByText('Severity is up 40%')).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('You recently described chest pain.')
  })

  it('opens the doctor report and returns to the dashboard', async () => {
    serve({}, makeInsights({ total_entries: 2, days_logged: 2, start_date: '2026-11-01' }))
    const user = userEvent.setup()
    render(<App />)
    await screen.findByRole('cell', { name: 'Morning headache' })

    await user.click(screen.getByRole('button', { name: 'Doctor report' }))

    expect(await screen.findByRole('heading', { name: 'Symptom summary for my appointment' })).toBeInTheDocument()
    expect(window.location.hash).toBe('#/report')
    expect(screen.getByRole('heading', { name: /full symptom log \(2 entries/i })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /back to dashboard/i }))

    expect(await screen.findByRole('heading', { name: 'Log a symptom' })).toBeInTheDocument()
    expect(window.location.hash).toBe('#/')
  })

  it('opens straight into the report when the URL points at it', async () => {
    window.location.hash = '#/report'
    serve()
    render(<App />)

    expect(await screen.findByRole('heading', { name: 'Symptom summary for my appointment' })).toBeInTheDocument()
  })

  it('toggles low-light mode from the header', async () => {
    serve()
    const user = userEvent.setup()
    render(<App />)
    const toggle = await screen.findByRole('button', { name: 'Low-light' })

    expect(toggle).toHaveAttribute('aria-pressed', 'false')
    await user.click(toggle)

    expect(toggle).toHaveAttribute('aria-pressed', 'true')
    expect(document.documentElement.dataset.theme).toBe('dark')
  })
})
