import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { act } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { RecentSymptom } from '../lib/recent'
import type { NewSymptom, SymptomLog } from '../types'
import { SymptomForm } from './SymptomForm'

/** Minimal fake of the browser's SpeechRecognition. */
class FakeRecognition {
  static last: FakeRecognition | null = null
  lang = ''
  continuous = true
  interimResults = true
  onresult: ((event: unknown) => void) | null = null
  onerror: ((event: { error: string }) => void) | null = null
  onend: (() => void) | null = null
  start = vi.fn()
  stop = vi.fn(() => this.onend?.())
  constructor() {
    FakeRecognition.last = this
  }
  say(transcript: string) {
    this.onresult?.({ resultIndex: 0, results: [{ isFinal: true, 0: { transcript } }] })
    this.onend?.()
  }
}

function setup(recent: RecentSymptom[] = []) {
  const onSubmit = vi.fn<(entry: NewSymptom) => Promise<SymptomLog>>()
  render(<SymptomForm patientId="patient-001" onSubmit={onSubmit} recentSymptoms={recent} />)
  return { user: userEvent.setup(), description: screen.getByRole('textbox', { name: /what are you experiencing/i }) }
}

afterEach(() => {
  vi.unstubAllGlobals()
  FakeRecognition.last = null
})

describe('SymptomForm faster logging', () => {
  it('offers recent symptoms as one-tap chips', async () => {
    const { user, description } = setup([
      { description: 'Throbbing headache', bodyArea: 'head' },
      { description: 'Dizziness when standing up', bodyArea: 'general' },
    ])

    await user.click(screen.getByRole('button', { name: 'Throbbing headache' }))

    expect(description).toHaveValue('Throbbing headache')
    expect(description).toHaveFocus()
    // the chip also restores where it was felt
    expect(screen.getByRole('radio', { name: 'Head' })).toBeChecked()
  })

  it('shows no chips for a new patient', () => {
    setup([])

    expect(screen.queryByRole('group', { name: /recent symptom/i })).not.toBeInTheDocument()
  })

  it('hides the microphone where speech input is unsupported', () => {
    setup()

    expect(screen.queryByRole('button', { name: /dictate/i })).not.toBeInTheDocument()
  })

  it('dictates into the description and appends to existing text', async () => {
    vi.stubGlobal('webkitSpeechRecognition', FakeRecognition)
    const { user, description } = setup()

    await user.click(screen.getByRole('button', { name: 'Dictate' }))
    expect(FakeRecognition.last?.start).toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Stop' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('status')).toHaveTextContent(/speech service/i)

    act(() => FakeRecognition.last?.say('pounding headache'))
    expect(description).toHaveValue('Pounding headache')
    expect(screen.getByRole('button', { name: 'Dictate' })).toHaveAttribute('aria-pressed', 'false')

    await user.click(screen.getByRole('button', { name: 'Dictate' }))
    act(() => FakeRecognition.last?.say('worse in bright light'))
    expect(description).toHaveValue('Pounding headache worse in bright light')
  })

  it('explains a blocked microphone', async () => {
    vi.stubGlobal('webkitSpeechRecognition', FakeRecognition)
    const { user } = setup()

    await user.click(screen.getByRole('button', { name: 'Dictate' }))
    act(() => {
      FakeRecognition.last?.onerror?.({ error: 'not-allowed' })
      FakeRecognition.last?.onend?.()
    })

    expect(screen.getByRole('status')).toHaveTextContent('Microphone access was blocked.')
  })
})
