/** Must match PATIENT_ID_PATTERN in backend/app/schemas.py. */
export const PATIENT_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/

export const DEFAULT_PATIENT_ID = 'patient-001'

export function isValidPatientId(value: string): boolean {
  return PATIENT_ID_PATTERN.test(value)
}
