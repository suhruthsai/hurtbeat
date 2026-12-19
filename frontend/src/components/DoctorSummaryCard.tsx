import { useState } from 'react'

import { ApiError } from '../api/client'
import { symptomsApi } from '../api/symptoms'
import { browserTimeZone } from '../lib/format'
import type { SummaryResponse } from '../types'
import { Alert } from './Alert'

type State =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'success'; data: SummaryResponse }
  | { status: 'error'; error: ApiError }

interface DoctorSummaryCardProps {
  patientId: string
  /** Appends the suggested questions to the patient's own notes. */
  onUseQuestions?: (questions: string[]) => void
  /** Injectable for tests; defaults to the API. */
  load?: (patientId: string) => Promise<SummaryResponse>
}

const defaultLoad = (patientId: string) => symptomsApi.summary(patientId, { timeZone: browserTimeZone() })

/**
 * A short summary for the doctor, written on request. The server uses an AI model on Groq
 * when it's configured and fixed rules otherwise; the card always says which,
 * and never runs until the patient asks (the AI call costs money and sends
 * their entries to an external service).
 */
export function DoctorSummaryCard({ patientId, onUseQuestions, load = defaultLoad }: DoctorSummaryCardProps) {
  const [state, setState] = useState<State>({ status: 'idle' })
  const [questionsAdded, setQuestionsAdded] = useState(false)

  const generate = async () => {
    setState({ status: 'loading' })
    setQuestionsAdded(false)
    try {
      setState({ status: 'success', data: await load(patientId) })
    } catch (error) {
      setState({ status: 'error', error: error instanceof ApiError ? error : new ApiError('unknown', 'Something unexpected happened. Please try again.') })
    }
  }

  const loading = state.status === 'loading'
  const result = state.status === 'success' ? state.data : null
  const fromAi = result?.source === 'ai'

  return (
    <section
      className={`report__section doctor-summary${result ? '' : ' no-print'}`}
      aria-labelledby="report-ai-summary"
      aria-busy={loading}
    >
      <div className="doctor-summary__head">
        <h2 id="report-ai-summary">Summary for my doctor</h2>
        <button type="button" className="button button--secondary button--small no-print" onClick={generate} disabled={loading}>
          {loading ? 'Writing…' : result ? 'Write again' : 'Write summary'}
        </button>
      </div>

      {state.status === 'idle' && (
        <p className="report__muted">
          A few sentences a doctor can read in a minute. If AI summaries are turned on, your entries from the last 30 days
          (not your patient ID) are sent to Groq, an AI service, to write it; otherwise it’s built by fixed rules on this server.
        </p>
      )}

      {loading && <div className="skeleton skeleton--insights" role="status" aria-label="Writing summary" />}

      {state.status === 'error' && (
        <Alert
          tone="error"
          title="Couldn’t write the summary"
          action={
            state.error.retryable ? (
              <button type="button" className="button button--secondary button--small" onClick={generate}>
                Try again
              </button>
            ) : undefined
          }
        >
          {state.error.message}
        </Alert>
      )}

      {result && (
        <div className="doctor-summary__body">
          <p className="doctor-summary__source">
            <span className={`source-chip source-chip--${result.source}`}>
              {fromAi ? `AI summary · ${result.model ?? 'Groq'}` : 'Rule-based summary'}
            </span>
          </p>
          {result.notice && (
            <p className="doctor-summary__notice no-print" role="status">
              {result.notice}
            </p>
          )}
          <p className="doctor-summary__overview">{result.summary.overview}</p>

          {result.summary.patterns.length > 0 && (
            <>
              <h3>Patterns</h3>
              <ul>
                {result.summary.patterns.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </>
          )}
          {result.summary.notable_episodes.length > 0 && (
            <>
              <h3>Notable episodes</h3>
              <ul>
                {result.summary.notable_episodes.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </>
          )}
          {result.summary.questions_for_doctor.length > 0 && (
            <>
              <h3>Questions I could ask</h3>
              <ul>
                {result.summary.questions_for_doctor.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
              {onUseQuestions && (
                <button
                  type="button"
                  className="link-button no-print"
                  disabled={questionsAdded}
                  onClick={() => {
                    onUseQuestions(result.summary.questions_for_doctor)
                    setQuestionsAdded(true)
                  }}
                >
                  {questionsAdded ? 'Added to my notes' : 'Add these questions to my notes'}
                </button>
              )}
            </>
          )}

          <p className="report__muted">
            {fromAi
              ? 'Written by AI from the entries in this report. Check it against the full log below. It is not a diagnosis.'
              : 'Built by fixed rules from the entries in this report. It describes what was logged and is not a diagnosis.'}
          </p>
        </div>
      )}
    </section>
  )
}
