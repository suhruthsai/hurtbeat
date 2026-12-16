import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

import App from './App'
import { jsonResponse, makeLog, makeTrend } from './test/fixtures'

const fetchMock = vi.fn<typeof fetch>()
vi.stubGlobal('fetch', fetchMock)
afterEach(() => fetchMock.mockReset())

const existing = [
  makeLog({ id: 1, description: 'Morning headache', timestamp: '2026-12-01T08:00:00Z', severity: 4 }),
  makeLog({ id: 2, description: 'Light sensitivity', timestamp: '2026-12-03T08:00:00Z', severity: 6 }),
]

/** Minimal fake of the backend routes the app uses. */
function serve(handlers: { create?: () => Promise<Response> } = {}) {
  fetchMock.mockImplementation(async (input, init) => {
    const url = String(input)
    if (init?.method === 'POST' && handlers.create) return handlers.create()
    if (url.includes('/symptoms/trend')) return jsonResponse(makeTrend())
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

    expect(await screen.findByText('Morning headache')).toBeInTheDocument()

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

    expect(await screen.findByText('Morning headache')).toBeInTheDocument()
  })

  it('reports a failed submission caused by the network', async () => {
    serve({ create: () => Promise.reject(new TypeError('Failed to fetch')) })
    const user = userEvent.setup()
    render(<App />)
    await screen.findByText('Morning headache')

    await user.type(screen.getByLabelText(/what are you experiencing/i), 'Chills')
    await user.click(screen.getByRole('radio', { name: /^7 —/ }))
    await user.click(screen.getByRole('button', { name: /save entry/i }))

    expect(await screen.findByRole('alert')).toHaveTextContent(/couldn.t reach healthtrack/i)
    expect(within(screen.getByRole('table')).getAllByRole('row')).toHaveLength(3) // header + 2, unchanged
  })
})
