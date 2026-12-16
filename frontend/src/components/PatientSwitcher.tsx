import { useId, useState, type FormEvent } from 'react'

import { isValidPatientId } from '../lib/patient'

interface PatientSwitcherProps {
  patientId: string
  onChange: (patientId: string) => void
}

/**
 * Stand-in for authentication (out of scope for this build): the patient ID
 * is chosen explicitly so the demo can show more than one patient.
 */
export function PatientSwitcher({ patientId, onChange }: PatientSwitcherProps) {
  const inputId = useId()
  const [draft, setDraft] = useState(patientId)
  const [error, setError] = useState<string | null>(null)

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    const next = draft.trim()
    if (!isValidPatientId(next)) {
      setError("Use letters, digits, '-' or '_' (max 64).")
      return
    }
    setError(null)
    onChange(next)
  }

  return (
    <form className="patient-switcher" onSubmit={handleSubmit} noValidate>
      <label htmlFor={inputId}>Patient ID</label>
      <input
        id={inputId}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        spellCheck={false}
        autoComplete="off"
        aria-invalid={Boolean(error)}
        aria-describedby={error ? `${inputId}-error` : undefined}
      />
      <button type="submit" className="button button--secondary button--small" disabled={draft.trim() === patientId}>
        Open
      </button>
      {error && (
        <p className="patient-switcher__error" id={`${inputId}-error`} role="alert">
          {error}
        </p>
      )}
    </form>
  )
}
