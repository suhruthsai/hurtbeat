import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { PatientSwitcher } from './PatientSwitcher'

function setup() {
  const onChange = vi.fn<(id: string) => void>()
  const user = userEvent.setup()
  render(<PatientSwitcher patientId="patient-001" onChange={onChange} />)
  return { onChange, user, input: screen.getByLabelText('Patient ID'), open: screen.getByRole('button', { name: 'Open' }) }
}

describe('PatientSwitcher', () => {
  it('is disabled until the ID changes', () => {
    expect(setup().open).toBeDisabled()
  })

  it('switches to a valid, trimmed patient ID', async () => {
    const { onChange, user, input, open } = setup()

    await user.clear(input)
    await user.type(input, '  patient-042 ')
    await user.click(open)

    expect(onChange).toHaveBeenCalledWith('patient-042')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it.each(['../etc', 'has space', '-leading-dash', 'x'.repeat(65)])('rejects %j', async (value) => {
    const { onChange, user, input, open } = setup()

    await user.clear(input)
    await user.type(input, value)
    await user.click(open)

    expect(onChange).not.toHaveBeenCalled()
    expect(screen.getByRole('alert')).toHaveTextContent(/letters, digits/i)
    expect(input).toHaveAttribute('aria-invalid', 'true')
  })
})
