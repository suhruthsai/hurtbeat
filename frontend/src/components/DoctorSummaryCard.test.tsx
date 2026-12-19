import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { ApiError, MESSAGES } from '../api/client'
import { makeSummary } from '../test/fixtures'
import { DoctorSummaryCard } from './DoctorSummaryCard'

describe('DoctorSummaryCard', () => {
  it('does nothing until asked, and explains what will be sent', () => {
    const load = vi.fn()
    render(<DoctorSummaryCard patientId="p1" load={load} />)

    expect(load).not.toHaveBeenCalled()
    expect(screen.getByText(/not your patient ID/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Write summary' })).toBeEnabled()
  })

  it('shows an AI summary and labels it as AI', async () => {
    const user = userEvent.setup()
    const load = vi.fn().mockResolvedValue(makeSummary())
    render(<DoctorSummaryCard patientId="p1" load={load} />)

    await user.click(screen.getByRole('button', { name: 'Write summary' }))

    expect(load).toHaveBeenCalledWith('p1')
    expect(await screen.findByText('AI summary · openai/gpt-oss-120b')).toBeInTheDocument()
    expect(screen.getByText(/easing over the last two weeks/)).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Notable episodes' })).toBeInTheDocument()
    expect(screen.getByText(/Written by AI/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Write again' })).toBeEnabled()
  })

  it('labels a rule-based fallback and says why', async () => {
    const user = userEvent.setup()
    const notice = 'The AI service took too long to respond. Showing a summary built from rules instead.'
    const load = vi.fn().mockResolvedValue(
      makeSummary({ source: 'rules', model: null, notice, summary: { ...makeSummary().summary, patterns: [], notable_episodes: [], questions_for_doctor: [] } }),
    )
    render(<DoctorSummaryCard patientId="p1" load={load} />)

    await user.click(screen.getByRole('button', { name: 'Write summary' }))

    expect(await screen.findByText('Rule-based summary')).toBeInTheDocument()
    expect(screen.getByText(notice)).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Patterns' })).not.toBeInTheDocument()
    expect(screen.getByText(/Built by fixed rules/)).toBeInTheDocument()
  })

  it('disables the button while writing', async () => {
    const user = userEvent.setup()
    render(<DoctorSummaryCard patientId="p1" load={() => new Promise(() => {})} />)

    await user.click(screen.getByRole('button', { name: 'Write summary' }))

    expect(screen.getByRole('button', { name: 'Writing…' })).toBeDisabled()
    expect(screen.getByRole('status', { name: 'Writing summary' })).toBeInTheDocument()
  })

  it('shows a retryable error and recovers', async () => {
    const user = userEvent.setup()
    const load = vi
      .fn()
      .mockRejectedValueOnce(new ApiError('network', MESSAGES.network))
      .mockResolvedValueOnce(makeSummary())
    render(<DoctorSummaryCard patientId="p1" load={load} />)

    await user.click(screen.getByRole('button', { name: 'Write summary' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Couldn’t write the summary')

    await user.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('AI summary · openai/gpt-oss-120b')).toBeInTheDocument()
  })

  it('treats unexpected errors as non-retryable', async () => {
    const user = userEvent.setup()
    render(<DoctorSummaryCard patientId="p1" load={() => Promise.reject(new Error('boom'))} />)

    await user.click(screen.getByRole('button', { name: 'Write summary' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Something unexpected happened')
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument()
  })

  it('adds the suggested questions to the notes once', async () => {
    const user = userEvent.setup()
    const onUseQuestions = vi.fn()
    render(<DoctorSummaryCard patientId="p1" load={() => Promise.resolve(makeSummary())} onUseQuestions={onUseQuestions} />)

    await user.click(screen.getByRole('button', { name: 'Write summary' }))
    await user.click(await screen.findByRole('button', { name: 'Add these questions to my notes' }))

    expect(onUseQuestions).toHaveBeenCalledWith(makeSummary().summary.questions_for_doctor)
    expect(screen.getByRole('button', { name: 'Added to my notes' })).toBeDisabled()
  })
})
