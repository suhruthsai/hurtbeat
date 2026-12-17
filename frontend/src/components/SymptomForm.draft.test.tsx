import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { readDraft, writeDraft } from '../lib/draft'
import { makeLog } from '../test/fixtures'
import { SymptomForm, type SubmitOutcome, type TimedEntry } from './SymptomForm'

function renderForm(patientId = 'patient-001') {
  const onSubmit = vi.fn<(entry: TimedEntry, key: string) => Promise<SubmitOutcome>>()
  const view = render(<SymptomForm key={patientId} patientId={patientId} onSubmit={onSubmit} />)
  return { ...view, onSubmit, user: userEvent.setup(), description: () => screen.getByRole('textbox', { name: /what are you experiencing/i }) }
}

describe('SymptomForm drafts', () => {
  it('keeps what the patient types on the device as they type', async () => {
    const { user, description } = renderForm()

    await user.type(description(), 'Pins and needles')
    await user.click(screen.getByRole('radio', { name: /^4 —/ }))

    expect(readDraft('patient-001')).toMatchObject({ description: 'Pins and needles', severity: 4 })
  })

  it('restores a draft after a reload and says so', () => {
    writeDraft('patient-001', {
      description: 'Sharp pain behind left eye',
      severity: 7,
      bodyArea: 'head',
      backdate: false,
      occurredAt: '2026-12-16T09:30',
    })

    const { description } = renderForm()

    expect(description()).toHaveValue('Sharp pain behind left eye')
    expect(screen.getByRole('radio', { name: /^7 —/ })).toBeChecked()
    expect(screen.getByRole('radio', { name: 'Head' })).toBeChecked()
    expect(screen.getByText(/draft restored from just now/i)).toBeInTheDocument()
  })

  it('discarding a restored draft clears the form and the device', async () => {
    writeDraft('patient-001', { description: 'Old note', severity: 3, bodyArea: null, backdate: false, occurredAt: '' })
    const { user, description } = renderForm()

    await user.click(screen.getByRole('button', { name: 'Discard draft' }))

    expect(description()).toHaveValue('')
    expect(screen.queryByText(/draft restored/i)).not.toBeInTheDocument()
    expect(readDraft('patient-001')).toBeNull()
  })

  it('removes the draft once the entry is saved', async () => {
    const { user, description, onSubmit } = renderForm()
    onSubmit.mockResolvedValue({ status: 'saved', log: makeLog({ description: 'Cough' }) })

    await user.type(description(), 'Cough')
    await user.click(screen.getByRole('radio', { name: /^2 —/ }))
    await user.click(screen.getByRole('button', { name: /save entry/i }))

    await screen.findByText(/logged “cough”/i)
    expect(readDraft('patient-001')).toBeNull()
  })

  it('keeps separate drafts per patient', async () => {
    const first = renderForm('patient-001')
    await first.user.type(first.description(), 'For patient one')
    first.unmount()

    const second = renderForm('patient-002')

    expect(second.description()).toHaveValue('')
    expect(readDraft('patient-001')?.description).toBe('For patient one')
  })
})
