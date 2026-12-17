import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { ApiError, MESSAGES } from '../api/client'
import { makeLog } from '../test/fixtures'
import type { SymptomLog } from '../types'
import { SymptomForm, type SubmitOutcome, type TimedEntry } from './SymptomForm'

const saved = (log: SymptomLog): SubmitOutcome => ({ status: 'saved', log })

function setup(onSubmit = vi.fn<(entry: TimedEntry, key: string) => Promise<SubmitOutcome>>()) {
  const user = userEvent.setup()
  render(<SymptomForm patientId="patient-001" onSubmit={onSubmit} />)
  const description = screen.getByLabelText(/what are you experiencing/i)
  const save = screen.getByRole('button', { name: /save entry/i })
  return { user, onSubmit, description, save }
}

describe('SymptomForm', () => {
  it('submits a trimmed entry for the current patient', async () => {
    const { user, onSubmit, description, save } = setup()
    onSubmit.mockResolvedValue(saved(makeLog({ id: 7, description: 'Sore throat', severity: 3 })))

    await user.type(description, '  Sore throat  ')
    await user.click(screen.getByRole('radio', { name: /^3 —/ }))
    await user.click(save)

    expect(onSubmit).toHaveBeenCalledWith(
      { patient_id: 'patient-001', description: 'Sore throat', severity: 3, timestamp: expect.any(String) },
      expect.stringMatching(/^[0-9a-f-]{32,36}$/),
    )
    expect(await screen.findByText(/logged “sore throat”/i)).toBeInTheDocument()
    expect(description).toHaveValue('')

    // Typing the next entry clears the stale confirmation.
    await user.type(description, 'C')
    expect(screen.queryByText(/logged “sore throat”/i)).not.toBeInTheDocument()
  })

  it('blocks submission and explains what is missing', async () => {
    const { user, onSubmit, description, save } = setup()

    await user.type(description, '   ')
    await user.click(save)

    expect(onSubmit).not.toHaveBeenCalled()
    expect(screen.getByText(/describe the symptom/i)).toBeInTheDocument()
    expect(screen.getByText(/choose a severity/i)).toBeInTheDocument()
  })

  it('shows a network error, keeps the input, and retries successfully', async () => {
    const { user, onSubmit, description, save } = setup()
    onSubmit
      .mockRejectedValueOnce(new ApiError('network', MESSAGES.network))
      .mockResolvedValueOnce(saved(makeLog({ description: 'Nausea' })))

    await user.type(description, 'Nausea')
    await user.click(screen.getByRole('radio', { name: /^6 —/ }))
    await user.click(save)

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent(/couldn.t reach hurtbeat/i)
    expect(description).toHaveValue('Nausea') // nothing lost
    expect(screen.getByRole('radio', { name: /^6 —/ })).toBeChecked()

    await user.click(screen.getByRole('button', { name: /try again/i }))

    expect(onSubmit).toHaveBeenCalledTimes(2)
    // The retry is the same submission: same idempotency key and timestamp.
    const [first, retry] = onSubmit.mock.calls
    expect(retry![1]).toBe(first![1])
    expect(retry![0].timestamp).toBe(first![0].timestamp)
    expect(await screen.findByText(/logged “nausea”/i)).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('shows a server error with a retry option', async () => {
    const { user, onSubmit, description, save } = setup()
    onSubmit.mockRejectedValue(new ApiError('server', MESSAGES.server, { status: 500 }))

    await user.type(description, 'Rash')
    await user.click(screen.getByRole('radio', { name: /^2 —/ }))
    await user.click(save)

    expect(await screen.findByRole('alert')).toHaveTextContent(/server ran into a problem/i)
    expect(screen.getByRole('button', { name: /try again/i })).toBeInTheDocument()
  })

  it('shows server-side field errors next to the field, without a retry button', async () => {
    const { user, onSubmit, description, save } = setup()
    onSubmit.mockRejectedValue(
      new ApiError('validation', 'Some of the information provided is not valid.', {
        status: 422,
        fieldErrors: { description: 'Description must not be empty.' },
      }),
    )

    await user.type(description, 'x')
    await user.click(screen.getByRole('radio', { name: /^5 —/ }))
    await user.click(save)

    expect(await screen.findByText('Description must not be empty.')).toBeInTheDocument()
    expect(description).toHaveAttribute('aria-invalid', 'true')
    expect(screen.queryByRole('button', { name: /try again/i })).not.toBeInTheDocument()
  })

  it('prevents double submission while saving', async () => {
    const { user, onSubmit, description, save } = setup()
    onSubmit.mockReturnValue(new Promise(() => {})) // never settles

    await user.type(description, 'Fever')
    await user.click(screen.getByRole('radio', { name: /^8 —/ }))
    await user.click(save)

    expect(screen.getByRole('button', { name: /saving/i })).toBeDisabled()
    await user.click(screen.getByRole('button', { name: /saving/i }))
    expect(onSubmit).toHaveBeenCalledTimes(1)
  })

  it('sends an explicit timestamp for back-dated entries', async () => {
    const { user, onSubmit, description, save } = setup()
    onSubmit.mockResolvedValue(saved(makeLog()))

    await user.type(description, 'Dizziness')
    await user.click(screen.getByRole('radio', { name: /^4 —/ }))
    await user.click(screen.getByRole('button', { name: 'Earlier' }))
    const when = screen.getByLabelText(/date and time the symptom occurred/i)
    await user.clear(when)
    await user.type(when, '2026-12-01T09:30')
    await user.click(save)

    const sent = onSubmit.mock.calls[0]![0]
    expect(sent.timestamp).toBe(new Date('2026-12-01T09:30').toISOString())
  })

  it('includes the chosen body area, and omits it when none is chosen', async () => {
    const { user, onSubmit, description, save } = setup()
    onSubmit.mockResolvedValue(saved(makeLog()))

    await user.type(description, 'Lower back ache')
    await user.click(screen.getByRole('radio', { name: /^5 —/ }))
    await user.click(screen.getByRole('radio', { name: 'Lower back' }))
    await user.click(save)

    expect(onSubmit.mock.calls[0]![0]).toMatchObject({ body_area: 'lower_back' })
    // reset after saving
    expect(await screen.findByRole('radio', { name: 'Not specified' })).toBeChecked()
  })

  it('uses a new key once the draft is edited after a failure', async () => {
    const { user, onSubmit, description, save } = setup()
    onSubmit.mockRejectedValueOnce(new ApiError('network', MESSAGES.network)).mockResolvedValueOnce(saved(makeLog()))

    await user.type(description, 'Cough')
    await user.click(screen.getByRole('radio', { name: /^3 —/ }))
    await user.click(save)
    await screen.findByRole('alert')
    await user.type(description, ' at night') // now a different entry
    await user.click(save)

    const [first, second] = onSubmit.mock.calls
    expect(second![1]).not.toBe(first![1])
  })

  it('confirms when an entry was kept on the device, and clears the form', async () => {
    const { user, onSubmit, description, save } = setup()
    onSubmit.mockResolvedValue({ status: 'queued', error: new ApiError('network', MESSAGES.network) })

    await user.type(description, 'Wheezing')
    await user.click(screen.getByRole('radio', { name: /^6 —/ }))
    await user.click(save)

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Couldn’t reach Hurtbeat: saved on this device')
    expect(alert).toHaveTextContent('sent automatically when the connection is back')
    expect(description).toHaveValue('')
  })

  it('sends the time Save was pressed for "Just now" entries', async () => {
    const { user, onSubmit, description, save } = setup()
    onSubmit.mockResolvedValue(saved(makeLog()))
    const before = Date.now()

    await user.type(description, 'Hiccups')
    await user.click(screen.getByRole('radio', { name: /^1 —/ }))
    await user.click(save)

    const sentAt = Date.parse(onSubmit.mock.calls[0]![0].timestamp)
    expect(sentAt).toBeGreaterThanOrEqual(before - 1000)
    expect(sentAt).toBeLessThanOrEqual(Date.now())
  })
})
