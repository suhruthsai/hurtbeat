import { useEffect, useId, useRef, useState, type FormEvent } from 'react'

import { ApiError, MESSAGES } from '../api/client'
import { useDictation } from '../hooks/useDictation'
import { areaPrefix, isOnlyAreaPrefix, swapAreaPrefix } from '../lib/bodyAreas'
import { clearDraft, readDraft, writeDraft } from '../lib/draft'
import { newRequestKey } from '../lib/ids'
import type { RecentSymptom } from '../lib/recent'
import { formatRelative, formatTime, fromDateTimeLocalValue, toDateTimeLocalValue } from '../lib/format'
import {
  DESCRIPTION_MAX_LENGTH,
  hasErrors,
  validateSymptomForm,
  type SymptomFormErrors,
} from '../lib/validation'
import type { BodyArea, NewSymptom, SymptomLog } from '../types'
import { Alert } from './Alert'
import { BodyMap } from './BodyMap'
import { SeverityScale } from './SeverityScale'

/** What happened to a submission: confirmed by the server, or kept on the device to send later. */
export type SubmitOutcome = { status: 'saved'; log: SymptomLog } | { status: 'queued'; error: ApiError }

export type TimedEntry = NewSymptom & { timestamp: string }

interface SymptomFormProps {
  patientId: string
  /**
   * Receives the entry and its idempotency key. The key (and timestamp) stay
   * the same when the patient retries the same draft, so a retry after a lost
   * response can never be saved twice.
   */
  onSubmit: (entry: TimedEntry, idempotencyKey: string) => Promise<SubmitOutcome>
  /** The patient's recent distinct symptoms, offered as one-tap chips. */
  recentSymptoms?: RecentSymptom[]
}

type SubmitState =
  | { status: 'idle' }
  | { status: 'submitting' }
  | { status: 'saved'; log: SymptomLog }
  | { status: 'queued'; error: ApiError }
  | { status: 'failed'; error: ApiError }

export function SymptomForm({ patientId, onSubmit, recentSymptoms = [] }: SymptomFormProps) {
  const ids = { description: useId(), when: useId(), whenError: useId(), descError: useId() }
  const descriptionRef = useRef<HTMLTextAreaElement>(null)

  const [submit, setSubmit] = useState<SubmitState>({ status: 'idle' })
  // The current draft's attempt: reused by retries, replaced when the draft changes.
  const attempt = useRef<{ fingerprint: string; key: string; timestamp: string } | null>(null)

  // A draft left by a reload, crash or closed tab is restored (the form is
  // keyed by patient, so each patient gets their own draft).
  const [restored] = useState(() => readDraft(patientId))
  const [draftNotice, setDraftNotice] = useState(restored !== null)
  const [description, setDescription] = useState(restored?.description ?? '')
  const [severity, setSeverity] = useState<number | null>(restored?.severity ?? null)
  const [bodyArea, setBodyArea] = useState<BodyArea | null>(restored?.bodyArea ?? null)
  const [backdate, setBackdate] = useState(restored?.backdate ?? false)
  const [occurredAt, setOccurredAt] = useState(() => restored?.occurredAt ?? toDateTimeLocalValue(new Date()))

  // Keep the draft on the device as the patient types (an external store, so an effect).
  useEffect(() => {
    writeDraft(patientId, { description, severity, bodyArea, backdate, occurredAt })
  }, [patientId, description, severity, bodyArea, backdate, occurredAt])

  function resetFields() {
    setDescription('')
    setSeverity(null)
    setBodyArea(null)
    setBackdate(false)
    setOccurredAt(toDateTimeLocalValue(new Date()))
    clearDraft(patientId)
  }

  function discardDraft() {
    resetFields()
    setDraftNotice(false)
    attempt.current = null
    descriptionRef.current?.focus()
  }
  const [errors, setErrors] = useState<SymptomFormErrors>({})

  const submitting = submit.status === 'submitting'

  function changeDescription(value: string) {
    setDescription(value)
    // Starting a new entry: the previous "Logged …" confirmation is stale.
    if (submit.status === 'saved' || submit.status === 'queued') setSubmit({ status: 'idle' })
  }

  const dictation = useDictation((text) => {
    setDescription((current) => {
      const spoken = current.trim() ? text : text.charAt(0).toUpperCase() + text.slice(1)
      return current.trim() ? `${current.trimEnd()} ${spoken}` : spoken
    })
    if (submit.status === 'saved') setSubmit({ status: 'idle' })
  })

  function pickRecent(recent: RecentSymptom) {
    changeDescription(recent.description)
    setBodyArea(recent.bodyArea)
    descriptionRef.current?.focus()
  }

  // Set when a tapped body part writes "Head: " into the box; the effect below
  // then moves the cursor after it, so the patient just keeps typing.
  const cursorToEnd = useRef(false)
  useEffect(() => {
    const box = descriptionRef.current
    if (!cursorToEnd.current || !box) return
    cursorToEnd.current = false
    box.focus()
    box.setSelectionRange(box.value.length, box.value.length)
  }, [description])

  /**
   * Tapping a body part starts the description for the patient ("Head: ") if
   * they haven't written anything yet. If what they wrote starts with an area
   * label, only that label is swapped ("Head: …" -> "Neck: …"); otherwise their
   * words are never changed. The area is also saved separately as structured data.
   */
  function chooseBodyArea(area: BodyArea | null, via: 'tap' | 'keyboard') {
    setBodyArea(area)
    const unwritten = !description.trim() || isOnlyAreaPrefix(description)
    const next = unwritten ? (area ? areaPrefix(area) : '') : area ? swapAreaPrefix(description, area) : null
    if (next === null || next === description) return
    // Keyboard users stay in the area list; only a tap on an empty box moves them to it.
    cursorToEnd.current = via === 'tap' && area !== null && unwritten
    changeDescription(next)
  }

  async function save() {
    const when = backdate ? fromDateTimeLocalValue(occurredAt) : null
    const clientErrors = validateSymptomForm({ description, severity, occurredAt: when })
    setErrors(clientErrors)
    if (hasErrors(clientErrors) || severity === null) {
      setSubmit({ status: 'idle' })
      return
    }

    const fingerprint = JSON.stringify([description.trim(), severity, bodyArea, when?.toISOString() ?? null])
    if (attempt.current?.fingerprint !== fingerprint) {
      // A new or edited draft: new key, and "now" means when Save was first pressed.
      attempt.current = { fingerprint, key: newRequestKey(), timestamp: (when ?? new Date()).toISOString() }
    }
    const { key, timestamp } = attempt.current

    setSubmit({ status: 'submitting' })
    try {
      const outcome = await onSubmit(
        {
          patient_id: patientId,
          description: description.trim(),
          severity,
          timestamp,
          ...(bodyArea ? { body_area: bodyArea } : {}),
        },
        key,
      )
      // Clear only once the entry is safe (on the server, or kept on the device).
      attempt.current = null
      resetFields()
      setDraftNotice(false)
      setSubmit(outcome.status === 'saved' ? { status: 'saved', log: outcome.log } : { status: 'queued', error: outcome.error })
      descriptionRef.current?.focus()
    } catch (error) {
      const apiError = error instanceof ApiError ? error : new ApiError('unknown', MESSAGES.unknown)
      const { fieldErrors } = apiError
      setErrors({
        description: fieldErrors.description,
        severity: fieldErrors.severity,
        timestamp: fieldErrors.timestamp,
        body_area: fieldErrors.body_area,
      })
      setSubmit({ status: 'failed', error: apiError })
    }
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (!submitting) void save()
  }

  const remaining = DESCRIPTION_MAX_LENGTH - description.length

  return (
    <form className="symptom-form" onSubmit={handleSubmit} noValidate aria-busy={submitting}>
      {draftNotice && restored && (
        <div className="draft-notice" role="status">
          <span>
            Draft restored from {formatRelative(restored.savedAt)}. Nothing was lost.
          </span>
          <button type="button" className="link-button" onClick={discardDraft}>
            Discard draft
          </button>
        </div>
      )}
      <div className={`field${errors.description ? ' field--invalid' : ''}`}>
        <div className="field__label-row">
          <label className="field__label" htmlFor={ids.description}>
            What are you experiencing? <span className="field__required">required</span>
          </label>
          {dictation.supported && (
            <button
              type="button"
              className={`dictate${dictation.listening ? ' is-listening' : ''}`}
              aria-pressed={dictation.listening}
              onClick={dictation.listening ? dictation.stop : dictation.start}
              disabled={submitting}
              title="Speak instead of typing. Audio is processed by your browser's speech service."
            >
              <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <rect x="9" y="3" width="6" height="11" rx="3" />
                <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
              </svg>
              {dictation.listening ? 'Stop' : 'Dictate'}
            </button>
          )}
        </div>
        <textarea
          id={ids.description}
          ref={descriptionRef}
          rows={3}
          value={description}
          maxLength={DESCRIPTION_MAX_LENGTH + 50}
          placeholder="e.g. Throbbing headache on the left side, worse in bright light"
          onChange={(e) => changeDescription(e.target.value)}
          aria-invalid={Boolean(errors.description)}
          aria-describedby={errors.description ? ids.descError : undefined}
          disabled={submitting}
        />
        <div className="field__meta">
          {errors.description ? (
            <p className="field__error" id={ids.descError}>
              {errors.description}
            </p>
          ) : (
            <span className="field__hint">Where it is, what it feels like, anything that triggered it.</span>
          )}
          <span className={`field__count${remaining < 0 ? ' field__count--over' : ''}`}>{remaining}</span>
        </div>
        {(dictation.listening || dictation.error) && (
          <p className={dictation.error ? 'field__error' : 'field__hint dictate__status'} role="status">
            {dictation.error ?? 'Listening… speak now. Audio is processed by your browser’s speech service.'}
          </p>
        )}
        {recentSymptoms.length > 0 && (
          <div className="recent" role="group" aria-label="Log a recent symptom again">
            <span className="recent__label">Recent:</span>
            {recentSymptoms.map((recent) => (
              <button
                key={recent.description}
                type="button"
                className="recent__chip"
                onClick={() => pickRecent(recent)}
                disabled={submitting}
                title={recent.description}
              >
                {recent.description}
              </button>
            ))}
          </div>
        )}
      </div>

      <SeverityScale value={severity} onChange={setSeverity} error={errors.severity} disabled={submitting} />

      <BodyMap value={bodyArea} onChange={chooseBodyArea} error={errors.body_area} disabled={submitting} />

      <div className={`field${errors.timestamp ? ' field--invalid' : ''}`}>
        <span className="field__label">When did it happen?</span>
        <div className="segmented" role="group" aria-label="When did it happen?">
          <button type="button" aria-pressed={!backdate} onClick={() => setBackdate(false)} disabled={submitting}>
            Just now
          </button>
          <button type="button" aria-pressed={backdate} onClick={() => setBackdate(true)} disabled={submitting}>
            Earlier
          </button>
        </div>
        {backdate && (
          <input
            id={ids.when}
            type="datetime-local"
            aria-label="Date and time the symptom occurred"
            value={occurredAt}
            onChange={(e) => setOccurredAt(e.target.value)}
            aria-invalid={Boolean(errors.timestamp)}
            aria-describedby={errors.timestamp ? ids.whenError : undefined}
            disabled={submitting}
          />
        )}
        {errors.timestamp && (
          <p className="field__error" id={ids.whenError}>
            {errors.timestamp}
          </p>
        )}
      </div>

      {submit.status === 'failed' && (
        <Alert
          tone="error"
          title={submit.error.kind === 'validation' ? 'Entry not saved' : 'Couldn’t save your entry'}
          action={
            submit.error.retryable ? (
              <button type="submit" className="button button--secondary button--small">
                Try again
              </button>
            ) : undefined
          }
        >
          {submit.error.message}
        </Alert>
      )}
      {submit.status === 'queued' && (
        <Alert
          tone="warning"
          title={submit.error.kind === 'server' ? 'The server had a problem: saved on this device' : 'Couldn’t reach Hurtbeat: saved on this device'}
        >
          Your entry is kept on this device and will be sent automatically
          {submit.error.kind === 'server' ? ' shortly' : ' when the connection is back'}. It is shown in your log as “Waiting
          to send”.
        </Alert>
      )}
      {submit.status === 'saved' && (
        <Alert tone="success">
          Logged “{submit.log.description}” at {formatTime(submit.log.timestamp)}.
        </Alert>
      )}

      <button type="submit" className="button button--primary button--block" disabled={submitting}>
        {submitting ? 'Saving…' : 'Save entry'}
      </button>
    </form>
  )
}
