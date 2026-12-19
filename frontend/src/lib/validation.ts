/**
 * Client-side checks that mirror the API's rules.
 *
 * They exist for fast feedback only; the server remains the source of truth
 * and its field errors are shown the same way if anything slips through.
 */
import { isOnlyAreaPrefix } from './bodyAreas'
import { SEVERITY_MAX, SEVERITY_MIN } from './severity'

export const DESCRIPTION_MAX_LENGTH = 500
const FUTURE_TOLERANCE_MS = 5 * 60 * 1000

export interface SymptomFormValues {
  description: string
  severity: number | null
  /** null = "right now"; otherwise a Date chosen by the patient. */
  occurredAt: Date | null
}

export type SymptomFormErrors = Partial<Record<'description' | 'severity' | 'timestamp' | 'body_area', string>>

export function validateSymptomForm(values: SymptomFormValues, now: Date = new Date()): SymptomFormErrors {
  const errors: SymptomFormErrors = {}

  const description = values.description.trim()
  if (!description) {
    errors.description = 'Describe the symptom you are experiencing.'
  } else if (isOnlyAreaPrefix(description)) {
    errors.description = `Describe what you feel, e.g. “${description} throbbing pain”.`
  } else if (description.length > DESCRIPTION_MAX_LENGTH) {
    errors.description = `Keep the description under ${DESCRIPTION_MAX_LENGTH} characters.`
  }

  if (values.severity === null) {
    errors.severity = `Choose a severity from ${SEVERITY_MIN} to ${SEVERITY_MAX}.`
  } else if (!Number.isInteger(values.severity) || values.severity < SEVERITY_MIN || values.severity > SEVERITY_MAX) {
    errors.severity = `Severity must be a whole number from ${SEVERITY_MIN} to ${SEVERITY_MAX}.`
  }

  if (values.occurredAt !== null) {
    if (Number.isNaN(values.occurredAt.getTime())) {
      errors.timestamp = 'Enter a valid date and time.'
    } else if (values.occurredAt.getTime() > now.getTime() + FUTURE_TOLERANCE_MS) {
      errors.timestamp = 'The time cannot be in the future.'
    }
  }

  return errors
}

export function hasErrors(errors: SymptomFormErrors): boolean {
  return Object.keys(errors).length > 0
}
