import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { SymptomForm } from './SymptomForm'

const part = (title: string) =>
  [...document.querySelectorAll('.body-map svg path')].find((p) => p.querySelector('title')?.textContent === title)!

function setup() {
  const user = userEvent.setup()
  const onSubmit = vi.fn()
  render(<SymptomForm patientId="patient-001" onSubmit={onSubmit} />)
  const description = screen.getByLabelText(/what are you experiencing/i) as HTMLTextAreaElement
  return { user, onSubmit, description }
}

describe('SymptomForm: tapping the body map starts the description', () => {
  beforeEach(() => localStorage.clear())

  it('writes "Head: " into an empty box and puts the cursor after it', async () => {
    const { user, description } = setup()

    await user.click(part('Head'))

    expect(description).toHaveValue('Head: ')
    expect(description).toHaveFocus()
    expect(description.selectionStart).toBe('Head: '.length)

    await user.keyboard('throbbing pain')
    expect(description).toHaveValue('Head: throbbing pain')
  })

  it('switching area before typing replaces the starter; deselecting removes it', async () => {
    const { user, description } = setup()

    await user.click(part('Head'))
    await user.click(part('Neck'))
    expect(description).toHaveValue('Neck: ')

    await user.click(part('Neck')) // tap again = deselect
    expect(description).toHaveValue('')
    expect(screen.getByRole('radio', { name: 'Not specified' })).toBeChecked()
  })

  it('after typing, switching area swaps only the label and keeps the words', async () => {
    const { user, description } = setup()

    await user.click(part('Head'))
    await user.keyboard('throbbing pain')
    await user.click(part('Chest'))

    expect(description).toHaveValue('Chest: throbbing pain')
    expect(screen.getByRole('radio', { name: 'Chest' })).toBeChecked()
  })

  it('never changes a description the patient wrote themselves', async () => {
    const { user, description } = setup()

    await user.type(description, 'Sharp pain when breathing in')
    await user.click(part('Chest'))

    expect(description).toHaveValue('Sharp pain when breathing in')
    expect(screen.getByRole('radio', { name: 'Chest' })).toBeChecked()
  })

  it('keyboard users get the starter but stay in the area list', async () => {
    const { user, description } = setup()

    await user.click(screen.getByRole('radio', { name: 'Not specified' }))
    await user.keyboard('{ArrowDown}')

    expect(screen.getByRole('radio', { name: 'Head' })).toHaveFocus()
    expect(description).toHaveValue('Head: ')
  })

  it('a starter on its own cannot be saved', async () => {
    const { user, onSubmit } = setup()

    await user.click(part('Head'))
    await user.click(screen.getByRole('radio', { name: /^5 —/ }))
    await user.click(screen.getByRole('button', { name: /save entry/i }))

    expect(onSubmit).not.toHaveBeenCalled()
    expect(screen.getByText('Describe what you feel, e.g. “Head: throbbing pain”.')).toBeInTheDocument()
  })
})
